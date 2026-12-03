"""The worlds behind the wrong doors (scenes 6 and 7): partial panoramas that
the game shows through Mom's door, the linen closet and the bathroom door,
in a style that is the opposite of the pixel-art house (photographic,
painterly, glowing).

    python3 blender/worlds.py                       # writes public/worlds/<name>.webp
    python3 blender/worlds.py --only=mom --scale=0.25   # quick look
    python3 blender/worlds.py --check               # verify the panorama mapping

  mom     a golden-hour peak over a dark valley, a meadow with a red-roofed
          cabin, the peak burning orange in a still lake (Mom's full form
          floats in front of it like a second sun);
  closet  a dark misty forest corridor running to a white-violet light
          tunnel, nested frames of rainbow dots receding into it and an
          iridescent path on the ground (the towels float in it);
  bath    a pastel grove of slender leaning trunks, the sun low behind
          them, rays, lens ghosts and fine grain (the bath and the duck sit
          in front of it).

Each image is a partial equirectangular panorama from an eye 1.6 m above the
world's ground, looking forward (+Y here, Z up):
  2560 x 1760 px, 16 px per degree;
  column u (0..1, left to right) is yaw = -80 + 160 u degrees, yaw measured
    from forward, positive turning right (+X here);
  row v (0..1, top to bottom) is pitch = 60 - 110 v degrees (horizon at v = 0.545).
The game samples it by view direction, as if infinitely far away, so nothing
is placed closer than about 4 m except the ground itself.

Everything is built from seeded numpy geometry (no bpy.ops modelling),
rendered with Cycles on the CPU (scene-linear EXR with a depth pass), then
finished in numpy: tone, mist, glow, flares, frames, grain.
"""

from __future__ import annotations

import math
import os
import struct
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

import common  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "public", "worlds")
WORK = "/tmp/worlds-work"

W, H = 2560, 1760
YAW0, YAW1 = -80.0, 80.0
PITCH_TOP, PITCH_BOTTOM = 60.0, -50.0
EYE = 1.6
WEBP_QUALITY = 82
MAX_BYTES = 900 * 1024
WORLDS: dict = {}  # name -> build(scale)


# ====================================================================== noise (numpy)


class Noise:
    """Seeded 2D/3D gradient noise in numpy (roughly -1..1), with fbm and
    ridged sums. Deterministic for a seed."""

    def __init__(self, seed: int) -> None:
        r = np.random.RandomState(seed)
        p = r.permutation(256)
        self.perm = np.concatenate([p, p]).astype(np.int64)
        a = r.uniform(0, 2 * np.pi, 256)
        self.g2 = np.stack([np.cos(a), np.sin(a)], -1)
        v = r.normal(size=(256, 3))
        self.g3 = v / np.linalg.norm(v, axis=1, keepdims=True)

    @staticmethod
    def _fade(t):
        return t * t * t * (t * (t * 6 - 15) + 10)

    def n2(self, x, y):
        x = np.asarray(x, np.float64)
        y = np.asarray(y, np.float64)
        xi, yi = np.floor(x), np.floor(y)
        xf, yf = x - xi, y - yi
        xi = xi.astype(np.int64) & 255
        yi = yi.astype(np.int64) & 255
        P, G = self.perm, self.g2

        def grad(ix, iy, dx, dy):
            g = G[P[P[ix] + iy]]
            return g[..., 0] * dx + g[..., 1] * dy

        u, v = self._fade(xf), self._fade(yf)
        n00 = grad(xi, yi, xf, yf)
        n10 = grad(xi + 1, yi, xf - 1, yf)
        n01 = grad(xi, yi + 1, xf, yf - 1)
        n11 = grad(xi + 1, yi + 1, xf - 1, yf - 1)
        a = n00 + u * (n10 - n00)
        b = n01 + u * (n11 - n01)
        return (a + v * (b - a)) * 1.41

    def fbm(self, x, y, octaves=5, lac=2.0, gain=0.5):
        s = np.zeros(np.broadcast(x, y).shape)
        amp, f, norm = 1.0, 1.0, 0.0
        for k in range(octaves):
            s += amp * self.n2(x * f + 17.3 * k, y * f - 9.1 * k)
            norm += amp
            amp *= gain
            f *= lac
        return s / norm

    def ridged(self, x, y, octaves=5, lac=2.0, gain=0.5):
        """Ridged multifractal-ish: sharp crests (1) and soft valleys (0)."""
        s = np.zeros(np.broadcast(x, y).shape)
        amp, f, norm, w = 1.0, 1.0, 0.0, 1.0
        for k in range(octaves):
            n = 1.0 - np.abs(self.n2(x * f + 31.7 * k, y * f + 4.3 * k))
            n = n * n
            s += amp * n * w
            w = np.clip(n * 1.6, 0, 1)
            norm += amp
            amp *= gain
            f *= lac
        return s / norm


# ====================================================================== geometry (numpy -> bpy)


def np_mesh_poly(name: str, verts, loops, sizes, materials, mat_idx=None, smooth=True, attrs=None,
                 camera=True, shadow=True, glossy=True, diffuse=True, transmission=True):
    """A mesh from numpy arrays: verts (N, 3), loops (flat vertex indices), sizes
    (corners per face). attrs: {name: (N, 4) float colour per point}."""
    verts = np.ascontiguousarray(verts, np.float32).reshape(-1, 3)
    loops = np.ascontiguousarray(loops, np.int32).ravel()
    sizes = np.asarray(sizes, np.int64)
    m = len(sizes)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(verts))
    me.vertices.foreach_set("co", verts.ravel())
    me.loops.add(len(loops))
    me.loops.foreach_set("vertex_index", loops)
    me.polygons.add(m)
    me.polygons.foreach_set("loop_start", np.concatenate([[0], np.cumsum(sizes)[:-1]]).astype(np.int32))
    for mt in materials:
        me.materials.append(mt)
    if mat_idx is not None:
        me.polygons.foreach_set("material_index", np.ascontiguousarray(mat_idx, np.int32))
    me.polygons.foreach_set("use_smooth", np.full(m, bool(smooth)))
    for an, data in (attrs or {}).items():
        a = me.color_attributes.new(an, "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", np.ascontiguousarray(data, np.float32).ravel())
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.visible_camera = camera
    ob.visible_shadow = shadow
    ob.visible_glossy = glossy
    ob.visible_diffuse = diffuse
    ob.visible_transmission = transmission
    return ob


def np_mesh(name: str, verts, faces, materials, mat_idx=None, smooth=True, **kw):
    """A mesh whose faces (M, k) all have k corners."""
    faces = np.asarray(faces, np.int64)
    return np_mesh_poly(name, verts, faces.ravel(), np.full(len(faces), faces.shape[1]), materials, mat_idx,
                        smooth, **kw)


def grid_faces(nr: int, nc: int, closed=False):
    """Quads of an nr x nc vertex grid (row-major)."""
    cols = nc if closed else nc - 1
    r, c = np.meshgrid(np.arange(nr - 1), np.arange(cols), indexing="ij")
    a = r * nc + c
    b = r * nc + (c + 1) % nc
    return np.stack([a, b, b + nc, a + nc], -1).reshape(-1, 4)


class Parts:
    """Accumulates small parts (verts, faces of 3 or 4 corners) with a material
    each, then builds one mesh."""

    def __init__(self) -> None:
        self.v: list = []
        self.loops: list = []
        self.sizes: list = []
        self.mi: list = []
        self.n = 0
        self.mats: list = []

    def add(self, verts, faces, material) -> None:
        verts = np.asarray(verts, np.float64).reshape(-1, 3)
        if material not in self.mats:
            self.mats.append(material)
        k = self.mats.index(material)
        for f in faces:
            self.loops.extend(int(i) + self.n for i in f)
            self.sizes.append(len(f))
            self.mi.append(k)
        self.v.append(verts)
        self.n += len(verts)

    def add_np(self, verts, faces, material) -> None:
        """Faster add for a uniform (M, k) face array."""
        verts = np.asarray(verts, np.float64).reshape(-1, 3)
        faces = np.asarray(faces, np.int64)
        if material not in self.mats:
            self.mats.append(material)
        k = self.mats.index(material)
        self.loops.extend((faces + self.n).ravel().tolist())
        self.sizes.extend([faces.shape[1]] * len(faces))
        self.mi.extend([k] * len(faces))
        self.v.append(verts)
        self.n += len(verts)

    def build(self, name: str, smooth=True, **kw):
        return np_mesh_poly(name, np.concatenate(self.v), np.array(self.loops), np.array(self.sizes), self.mats,
                            np.array(self.mi), smooth, **kw)


def cone_part(base, h, r, n=7, rng=None, tilt=(0.0, 0.0)):
    """A conifer: a trunk stub and three stacked jagged cones. Returns (verts, faces)."""
    bx, by, bz = base
    verts, faces = [], []

    def ring(z, rad, phase, jag):
        out = []
        for i in range(n):
            a = phase + 2 * math.pi * i / n
            rr = rad * (1.0 + (jag * (rng.random() - 0.5) if rng else 0.0))
            out.append((bx + math.cos(a) * rr + tilt[0] * z, by + math.sin(a) * rr + tilt[1] * z, bz + z))
        return out

    tiers = [(0.18, 1.0), (0.42, 0.72), (0.64, 0.45)]
    for k, (z0, s) in enumerate(tiers):
        i0 = len(verts)
        verts.extend(ring(h * z0, r * s, k * 0.7, 0.35))
        top = h if k == 2 else h * (z0 + 0.45)
        verts.append((bx + tilt[0] * top, by + tilt[1] * top, bz + top))
        apex = len(verts) - 1
        for i in range(n):
            faces.append((i0 + i, i0 + (i + 1) % n, apex))
        faces.append(tuple(i0 + (n - 1 - i) for i in range(n)))
    # trunk
    i0 = len(verts)
    for z in (0.0, h * 0.2):
        for i in range(4):
            a = 2 * math.pi * i / 4
            verts.append((bx + math.cos(a) * r * 0.08 + tilt[0] * z, by + math.sin(a) * r * 0.08 + tilt[1] * z, bz + z))
    for i in range(4):
        j = (i + 1) % 4
        faces.append((i0 + i, i0 + j, i0 + 4 + j))
        faces.append((i0 + i, i0 + 4 + j, i0 + 4 + i))
    return verts, faces


# ====================================================================== shader helpers


def new_mat(name: str):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    nt.nodes.clear()
    return m, nt


def _set(nt, sock, v):
    if isinstance(v, bpy.types.NodeSocket):
        nt.links.new(v, sock)
    elif isinstance(v, bpy.types.Node):
        nt.links.new(v.outputs[0], sock)
    else:
        if sock.type == "RGBA" and len(v) == 3:
            v = (*v, 1.0)
        sock.default_value = v


def nd(nt, kind: str, inputs: dict | None = None, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    for k, v in (inputs or {}).items():
        sock = n.inputs[k] if isinstance(k, int) else n.inputs[k]
        _set(nt, sock, v)
    return n


def math_(nt, op: str, a, b=0.0, clamp=False):
    n = nd(nt, "ShaderNodeMath", operation=op, use_clamp=clamp)
    _set(nt, n.inputs[0], a)
    _set(nt, n.inputs[1], b)
    return n.outputs[0]


def mixc(nt, fac, a, b, blend="MIX"):
    """Mix two colours."""
    n = nd(nt, "ShaderNodeMix", data_type="RGBA", blend_type=blend)
    _set(nt, n.inputs[0], fac)
    _set(nt, n.inputs[6], a)
    _set(nt, n.inputs[7], b)
    return n.outputs[2]


def mixf(nt, fac, a, b):
    n = nd(nt, "ShaderNodeMix", data_type="FLOAT")
    _set(nt, n.inputs[0], fac)
    _set(nt, n.inputs[2], a)
    _set(nt, n.inputs[3], b)
    return n.outputs[0]


def ramp(nt, fac, stops, interp="LINEAR"):
    """A colour ramp: stops = [(pos, (r, g, b)), ...] in linear colour."""
    n = nd(nt, "ShaderNodeValToRGB")
    n.color_ramp.interpolation = interp
    el = n.color_ramp.elements
    while len(el) > 2:
        el.remove(el[-1])
    for i, (p, c) in enumerate(stops):
        e = el[i] if i < 2 else el.new(p)
        e.position = p
        e.color = (*c, 1.0) if len(c) == 3 else c
    _set(nt, n.inputs[0], fac)
    return n.outputs[0]


def noise_tex(nt, vec=None, scale=1.0, detail=4.0, rough=0.5, dims="3D", distortion=0.0, out="Fac"):
    n = nd(nt, "ShaderNodeTexNoise", noise_dimensions=dims)
    if vec is not None:
        _set(nt, n.inputs["Vector"], vec)
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    n.inputs["Distortion"].default_value = distortion
    return n.outputs[out]


def vmap(nt, vec, scale=(1, 1, 1), loc=(0, 0, 0)):
    n = nd(nt, "ShaderNodeMapping")
    _set(nt, n.inputs["Vector"], vec)
    n.inputs["Scale"].default_value = scale
    n.inputs["Location"].default_value = loc
    return n.outputs[0]


def lin(hexs: str):
    return tuple(common.srgb_to_linear(c) for c in common.hexrgb(hexs))


def output(nt, shader, volume=None):
    o = nd(nt, "ShaderNodeOutputMaterial")
    _set(nt, o.inputs["Surface"], shader)
    if volume is not None:
        _set(nt, o.inputs["Volume"], volume)
    return o


def principled(nt, color, rough=0.8, **extra):
    b = nd(nt, "ShaderNodeBsdfPrincipled")
    _set(nt, b.inputs["Base Color"], color)
    _set(nt, b.inputs["Roughness"], rough)
    for k, v in extra.items():
        _set(nt, b.inputs[k.replace("_", " ")], v)
    return b


def bump(nt, height, strength=0.3, distance=1.0, normal=None):
    b = nd(nt, "ShaderNodeBump")
    _set(nt, b.inputs["Height"], height)
    b.inputs["Strength"].default_value = strength
    b.inputs["Distance"].default_value = distance
    if normal is not None:
        _set(nt, b.inputs["Normal"], normal)
    return b.outputs[0]


# ====================================================================== scene, camera, render


def setup_scene(samples: int, scale: float, seed: int):
    common.reset()
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.device = "CPU"
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.02
    cy.use_denoising = True
    cy.denoiser = "OPENIMAGEDENOISE"
    cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    cy.denoising_prefilter = "ACCURATE"
    cy.seed = seed
    cy.max_bounces = 6
    cy.diffuse_bounces = 3
    cy.glossy_bounces = 3
    cy.transmission_bounces = 6
    cy.transparent_max_bounces = 24
    cy.volume_bounces = 0
    cy.sample_clamp_indirect = 8.0
    cy.film_exposure = 1.0
    cy.pixel_filter_type = "BLACKMAN_HARRIS"
    cy.filter_width = 1.5
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 4
    sc.render.resolution_x = max(8, round(W * scale))
    sc.render.resolution_y = max(8, round(H * scale))
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"
    vl = sc.view_layers[0]
    vl.use_pass_z = True
    sc.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
    sc.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
    sc.render.image_settings.exr_codec = "NONE"
    sc.render.image_settings.color_depth = "32"
    # the panoramic camera
    cd = bpy.data.cameras.new("Pano")
    cd.type = "PANO"
    cd.panorama_type = "EQUIRECTANGULAR"
    cd.longitude_min, cd.longitude_max = math.radians(YAW0), math.radians(YAW1)
    cd.latitude_min, cd.latitude_max = math.radians(PITCH_BOTTOM), math.radians(PITCH_TOP)
    cd.clip_start = 0.05
    cd.clip_end = 1.0e6
    cam = bpy.data.objects.new("Pano", cd)
    sc.collection.objects.link(cam)
    # a camera turned to look along +Y with Z up: the panorama's centre is +Y,
    # its right half +X (checked by --check)
    cam.rotation_euler = (math.pi / 2, 0.0, 0.0)
    cam.location = (0.0, 0.0, EYE)
    sc.camera = cam
    world = bpy.data.worlds.new("World")
    sc.world = world
    return sc


def render_exr(sc, name: str) -> dict:
    os.makedirs(WORK, exist_ok=True)
    path = os.path.join(WORK, f"{name}.exr")
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"[worlds] {name}: rendered {sc.render.resolution_x}x{sc.render.resolution_y} "
          f"in {time.time() - t0:.1f} s", flush=True)
    return read_exr(path)


def read_exr(path: str) -> dict:
    """A minimal reader for the uncompressed scanline EXR Blender writes
    (OPEN_EXR_MULTILAYER, codec NONE; single- or multi-part).
    Returns {channel: (h, w) float32}, top row first."""
    with open(path, "rb") as f:
        data = f.read()
    assert data[:4] == b"\x76\x2f\x31\x01", "not an EXR"
    flags = struct.unpack_from("<I", data, 4)[0]
    multipart = bool(flags & 0x1000)
    p = 8

    def header(p):
        attrs = {}
        while True:
            e = data.index(b"\0", p)
            name = data[p:e].decode()
            p = e + 1
            if not name:
                return attrs, p
            e = data.index(b"\0", p)
            p = e + 1
            size = struct.unpack_from("<i", data, p)[0]
            p += 4
            attrs[name] = data[p:p + size]
            p += size

    headers = []
    while True:
        a, p = header(p)
        headers.append(a)
        if not multipart or data[p] == 0:
            p += 1 if multipart else 0
            break
    parts = []
    for a in headers:
        raw, q, ch = a["channels"], 0, []
        while raw[q] != 0:
            e = raw.index(b"\0", q)
            nm = raw[q:e].decode()
            q = e + 1
            ch.append((nm, struct.unpack_from("<i", raw, q)[0]))
            q += 16
        xmin, ymin, xmax, ymax = struct.unpack("<4i", a["dataWindow"])
        assert a["compression"][0] == 0, "expected an uncompressed EXR"
        h = ymax - ymin + 1
        n = struct.unpack("<i", a["chunkCount"])[0] if "chunkCount" in a else h
        parts.append((ch, xmax - xmin + 1, h, ymin, n))
    offsets = []
    for ch, w, h, ymin, n in parts:
        offsets.append(np.frombuffer(data, dtype="<u8", count=n, offset=p))
        p += 8 * n
    out = {}
    for k, (ch, w, h, ymin, n) in enumerate(parts):
        bufs = {nm: np.zeros((h, w), np.float32) for nm, _ in ch}
        for o in offsets[k]:
            o = int(o)
            if multipart:
                o += 4
            y = struct.unpack_from("<i", data, o)[0]
            o += 8
            for nm, pt in ch:
                dt, nb = ("<f2", 2) if pt == 1 else ("<f4", 4)
                bufs[nm][y - ymin] = np.frombuffer(data, dtype=dt, count=w, offset=o)
                o += w * nb
        out.update(bufs)
    return out


def passes(exr: dict):
    """Combined RGB (h, w, 3) and depth (h, w) from a multilayer EXR."""
    def find(suffix):
        for k in exr:
            if k.endswith(suffix):
                return exr[k]
        raise KeyError(suffix)
    rgb = np.stack([find("Combined.R"), find("Combined.G"), find("Combined.B")], -1)
    try:
        z = find("Depth.Z")
    except KeyError:
        z = find(".Z")
    return rgb, z


# ====================================================================== post toolkit


def dirs(h: int, w: int):
    """Per-pixel yaw, pitch (degrees) and unit direction (x right, y forward, z up)."""
    u = (np.arange(w) + 0.5) / w
    v = (np.arange(h) + 0.5) / h
    yaw = YAW0 + (YAW1 - YAW0) * u
    pitch = PITCH_TOP + (PITCH_BOTTOM - PITCH_TOP) * v
    Y, P = np.meshgrid(np.radians(yaw), np.radians(pitch))
    d = np.stack([np.sin(Y) * np.cos(P), np.cos(Y) * np.cos(P), np.sin(P)], -1)
    return np.degrees(Y), np.degrees(P), d


def to_px(yaw, pitch, h, w):
    """Pixel coordinates (x, y, continuous, pixel centres at +0.5) of a direction."""
    x = (np.asarray(yaw) - YAW0) / (YAW1 - YAW0) * w
    y = (PITCH_TOP - np.asarray(pitch)) / (PITCH_TOP - PITCH_BOTTOM) * h
    return x, y


def resize(img, w, h):
    """Resize a float image (h, w[, c]) with PIL's bicubic filter, channel by channel."""
    if img.ndim == 2:
        return np.asarray(Image.fromarray(img.astype(np.float32), "F").resize((w, h), Image.BICUBIC))
    return np.stack([resize(img[..., c], w, h) for c in range(img.shape[2])], -1)


def box_blur(a, r: int, axis: int):
    if r <= 0:
        return a
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r + 1, r)
    c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis, dtype=np.float64)
    n = a.shape[axis]
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, np.arange(0, n), axis=axis)
    return ((hi - lo) / (2 * r + 1)).astype(np.float32)


def blur(a, sigma: float):
    """Gaussian-ish blur (three box passes per axis). Fast for any radius."""
    if sigma < 0.3:
        return a
    # box radius for 3 passes approximating sigma
    r = max(1, int(round(math.sqrt(12 * sigma * sigma / 3 + 1) / 2 - 0.5)))
    out = a.astype(np.float32)
    for axis in (0, 1):
        for _ in range(3):
            out = box_blur(out, r, axis)
    return out


def blur_big(a, sigma: float):
    """A wide blur done at a lower resolution."""
    h, w = a.shape[:2]
    f = max(1, int(sigma // 6))
    if f <= 1:
        return blur(a, sigma)
    small = resize(a, max(2, w // f), max(2, h // f))
    small = blur(small, sigma / f)
    return resize(small, w, h)


def bloom(rgb, threshold: float, levels=((4, 0.5), (16, 0.35), (60, 0.25))):
    """Glow from everything brighter than threshold, at a few radii."""
    lum = luminance(rgb)
    k = np.clip((lum - threshold) / max(threshold, 1e-4), 0, None)[..., None]
    bright = rgb * np.minimum(k, 4.0) / (1.0 + np.minimum(k, 4.0))
    out = np.zeros_like(rgb)
    for s, wgt in levels:
        out += wgt * blur_big(bright, s)
    return out


def luminance(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def sample_bilinear(img, x, y):
    """Sample img (h, w[, c]) at continuous pixel coords (pixel centres at +0.5)."""
    h, w = img.shape[:2]
    x = np.clip(x - 0.5, 0, w - 1.001)
    y = np.clip(y - 0.5, 0, h - 1.001)
    x0 = np.floor(x).astype(np.int64)
    y0 = np.floor(y).astype(np.int64)
    fx, fy = x - x0, y - y0
    if img.ndim == 3:
        fx, fy = fx[..., None], fy[..., None]
    a = img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx
    b = img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


def radial_rays(src, cx, cy, length=0.6, steps=48, decay=0.965):
    """Crepuscular rays: smear src along lines toward (cx, cy) (pixel coords).
    Each pixel gathers samples on its way toward the light."""
    h, w = src.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    xs += 0.5
    ys += 0.5
    dx = (cx - xs) * length / steps
    dy = (cy - ys) * length / steps
    acc = np.zeros_like(src)
    wsum = 0.0
    wt = 1.0
    px, py = xs.copy(), ys.copy()
    for _ in range(steps):
        acc += wt * sample_bilinear(src, px, py)
        wsum += wt
        wt *= decay
        px += dx
        py += dy
    return acc / wsum


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def hsv2rgb(h, s, v):
    """Vectorised HSV (h in 0..1) to RGB."""
    h = np.asarray(h) % 1.0
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p = v * (1 - s)
    q = v * (1 - f * s)
    t = v * (1 - (1 - f) * s)
    r = np.choose(i, [v, q, p, p, t, v])
    g = np.choose(i, [t, v, v, q, p, p])
    b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], -1)


def aces(x):
    """Narkowicz's ACES fit (per channel), scene-linear in, display-linear out."""
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    return np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)


def srgb_encode(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def saturate(rgb, amount):
    l = luminance(rgb)[..., None]
    return l + (rgb - l) * amount


def grain(shape, seed: int, sigma_px=0.7, amount=0.02, mono=0.6):
    """Film grain: slightly clumped gaussian noise, part shared by the channels."""
    r = np.random.RandomState(seed)
    h, w = shape[:2]
    g = r.normal(size=(h, w, 3)).astype(np.float32)
    m = r.normal(size=(h, w, 1)).astype(np.float32)
    n = mono * m + (1 - mono) * g
    if sigma_px > 0:
        n = blur(n, sigma_px) * (1.0 + sigma_px)
    return n * amount


def chroma_shift(rgb, cx, cy, k=0.0015):
    """Lateral chromatic aberration: red scaled out, blue scaled in, about (cx, cy)."""
    h, w = rgb.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    xs += 0.5
    ys += 0.5
    out = rgb.copy()
    for c, s in ((0, 1.0 + k), (2, 1.0 - k)):
        out[..., c] = sample_bilinear(rgb[..., c], cx + (xs - cx) / s, cy + (ys - cy) / s)
    return out


def ghost(h, w, cx, cy, radius, color, soft=0.25, ring=0.0, chroma=0.06):
    """A lens ghost: a soft disc (or ring) at pixel (cx, cy), with rainbow edges."""
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.hypot(xs + 0.5 - cx, ys + 0.5 - cy) / radius
    out = np.zeros((h, w, 3), np.float32)
    for c, off in enumerate((chroma, 0.0, -chroma)):
        dd = d * (1.0 + off)
        disc = 1.0 - smoothstep(1.0 - soft, 1.0, dd)
        if ring > 0:
            disc = disc * (0.35 + 0.65 * smoothstep(1.0 - soft - ring, 1.0 - soft * 0.3, dd))
        out[..., c] = disc * color[c]
    return out


def save_webp(rgb8: np.ndarray, path: str) -> int:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img = Image.fromarray(rgb8, "RGB")
    q = WEBP_QUALITY
    while True:
        img.save(path, "WEBP", quality=q, method=6)
        size = os.path.getsize(path)
        if size <= MAX_BYTES or q <= 60:
            break
        q -= 3
    print(f"[worlds] wrote {path}  {size / 1024:.0f} KB  (quality {q})", flush=True)
    return size


def perspective(pano: np.ndarray, yaw: float, pitch: float, hfov: float, w: int, h: int):
    """A pinhole view (w x h, horizontal fov hfov degrees) into the panorama,
    looking at (yaw, pitch): what a doorway shows."""
    ph, pw = pano.shape[:2]
    f = (w / 2) / math.tan(math.radians(hfov) / 2)
    xs, ys = np.meshgrid(np.arange(w) + 0.5 - w / 2, h / 2 - (np.arange(h) + 0.5))
    d = np.stack([xs, np.full_like(xs, f), ys], -1)
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    cp, sp = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    cyw, syw = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    # pitch about X, then yaw about Z (clockwise from above for positive yaw)
    y1 = d[..., 1] * cp - d[..., 2] * sp
    z1 = d[..., 1] * sp + d[..., 2] * cp
    x1 = d[..., 0]
    x2 = x1 * cyw + y1 * syw
    y2 = -x1 * syw + y1 * cyw
    yw = np.degrees(np.arctan2(x2, y2))
    pt = np.degrees(np.arcsin(np.clip(z1, -1, 1)))
    px, py = to_px(yw, pt, ph, pw)
    return sample_bilinear(pano.astype(np.float32), px, py)


# ====================================================================== the mapping check


def check_mapping(scale: float = 0.25) -> None:
    """Render emissive markers at known directions and find them in the image."""
    sc = setup_scene(16, scale, 1)
    sc.cycles.use_denoising = False
    sc.cycles.use_adaptive_sampling = False
    _, nt = None, sc.world.node_tree
    nt.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
    marks = [(-60, 0), (0, 0), (45, 0), (0, 30), (-60, 30), (45, -30), (20, 45), (-75, -45), (70, 55)]
    for k, (yw, pt) in enumerate(marks):
        m, mnt = new_mat(f"mark{k}")
        e = nd(mnt, "ShaderNodeEmission", {"Color": (1.0, (k + 1) / 16, 0.0), "Strength": 1.0})
        output(mnt, e)
        d = np.array([math.sin(math.radians(yw)) * math.cos(math.radians(pt)),
                      math.cos(math.radians(yw)) * math.cos(math.radians(pt)), math.sin(math.radians(pt))])
        c = np.array([0, 0, EYE]) + d * 40.0
        # a small octahedron
        v = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) * 0.5 + c
        f = np.array([[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]])
        np_mesh(f"mark{k}", v, f, [m])
    rgb, z = passes(render_exr(sc, "check"))
    h, w = rgb.shape[:2]
    worst = 0.0
    for k, (yw, pt) in enumerate(marks):
        R, G = rgb[..., 0], rgb[..., 1]
        mask = (R > 0.2) & (np.round(16 * G / np.maximum(R, 1e-6)) == k + 1)
        ys, xs = np.nonzero(mask)
        if len(xs) == 0:
            print(f"[check] yaw {yw:4} pitch {pt:4}: NOT FOUND")
            worst = 99
            continue
        wt = R[ys, xs]
        cx = (xs * wt).sum() / wt.sum() + 0.5
        cy = (ys * wt).sum() / wt.sum() + 0.5
        u, v = cx / w, cy / h
        gy, gp = YAW0 + (YAW1 - YAW0) * u, PITCH_TOP + (PITCH_BOTTOM - PITCH_TOP) * v
        ex, ey = to_px(yw, pt, h, w)
        err = math.hypot(gy - yw, gp - pt)
        worst = max(worst, err)
        print(f"[check] yaw {yw:4} pitch {pt:4}: expected px ({ex:7.1f},{ey:7.1f}) found ({cx:7.1f},{cy:7.1f})"
              f" -> yaw {gy:7.2f} pitch {gp:7.2f}  error {err:.3f} deg")
    print(f"[check] {w}x{h}: worst error {worst:.3f} deg ({worst * w / 160:.2f} px)")


# ====================================================================== shared world pieces


def interp_deg(theta_deg, table):
    """Piecewise-linear lookup of a value by yaw (degrees): table = [(yaw, value), ...]."""
    xs = np.array([t[0] for t in table], np.float64)
    ys = np.array([t[1] for t in table], np.float64)
    return np.interp(theta_deg, xs, ys)


def polar_grid(yaw0, yaw1, dyaw, r0, r1, ratio):
    """A polar grid around the eye: rings at geometric radii, columns at equal yaw."""
    th = np.radians(np.arange(yaw0, yaw1 + 1e-9, dyaw))
    n = int(math.ceil(math.log(r1 / r0) / math.log(ratio))) + 1
    r = r0 * ratio ** np.arange(n)
    R, T = np.meshgrid(r, th, indexing="ij")
    return R, T


def conifers(rng: np.random.RandomState, pos, heights, n_side=7, slim=0.24):
    """Many conifers at once: three stacked jagged cones and a trunk each.
    pos (N, 3) bases, heights (N,). Returns verts (V, 3), tris (F, 3)."""
    N = len(pos)
    tiers = [(0.12, 1.0, 0.5), (0.36, 0.74, 0.42), (0.58, 0.48, 0.42)]
    verts, faces = [], []
    base = 0
    for k, (z0, rs, hz) in enumerate(tiers):
        ang = rng.uniform(0, 2 * np.pi, (N, 1)) + 2 * np.pi * np.arange(n_side)[None, :] / n_side
        rad = heights[:, None] * slim * rs * rng.uniform(0.75, 1.2, (N, n_side))
        droop = heights[:, None] * rng.uniform(-0.03, 0.03, (N, n_side))
        ring = np.stack([np.cos(ang) * rad, np.sin(ang) * rad, heights[:, None] * z0 + droop], -1)
        top = 1.0 if k == 2 else z0 + hz
        apex = np.stack([np.zeros(N), np.zeros(N), heights * top], -1)[:, None, :]
        v = np.concatenate([ring, apex], 1) + pos[:, None, :]
        verts.append(v)
        i = np.arange(n_side)
        f = np.stack([i, (i + 1) % n_side, np.full(n_side, n_side)], -1)
        cap = np.stack([np.zeros(n_side - 2, int), np.arange(2, n_side), np.arange(1, n_side - 1)], -1)
        faces.append((np.concatenate([f, cap]), n_side + 1))
    # trunk: a thin square column
    ang = np.pi / 4 + np.pi / 2 * np.arange(4)
    tr = (heights * 0.025)[:, None]
    ring0 = np.stack([np.cos(ang)[None, :] * tr, np.sin(ang)[None, :] * tr, np.full((N, 4), -0.5)], -1)
    ring1 = ring0.copy()
    ring1[..., 2] = (heights * 0.2)[:, None]
    verts.append(np.concatenate([ring0, ring1], 1) + pos[:, None, :])
    i = np.arange(4)
    ft = np.concatenate([np.stack([i, (i + 1) % 4, 4 + (i + 1) % 4], -1), np.stack([i, 4 + (i + 1) % 4, 4 + i], -1)])
    faces.append((ft, 8))
    allv, allf = [], []
    offset = 0
    per_tree = sum(nv for _, nv in faces)
    starts = []
    for (f, nv), v in zip(faces, verts):
        starts.append(offset)
        offset += nv
    tree_base = np.arange(N) * per_tree
    vv = np.concatenate([v for v in verts], 1).reshape(-1, 3)  # (N * per_tree, 3) in tree-major order
    for (f, nv), st in zip(faces, starts):
        allf.append((f[None, :, :] + st + tree_base[:, None, None]).reshape(-1, 3))
    return vv, np.concatenate(allf)


def sky_world(sc, sky_fn, ambient=1.0):
    """World shader: sky_fn(nt, dir_socket) -> colour socket. `ambient` scales
    what diffuse rays see of it (the fill light), camera and glossy rays see it as is."""
    nt = sc.world.node_tree
    nt.nodes.clear()
    tc = nd(nt, "ShaderNodeTexCoord")
    col = sky_fn(nt, tc.outputs["Generated"])
    lp = nd(nt, "ShaderNodeLightPath")
    strength = mixf(nt, lp.outputs["Is Diffuse Ray"], 1.0, ambient)
    bg = nd(nt, "ShaderNodeBackground", {"Color": col, "Strength": strength})
    o = nd(nt, "ShaderNodeOutputWorld")
    _set(nt, o.inputs["Surface"], bg)


def sun_lamp(name, yaw_deg, elev_deg, strength, color, angle_deg=0.55):
    ld = bpy.data.lights.new(name, "SUN")
    ld.energy = strength
    ld.color = color
    ld.angle = math.radians(angle_deg)
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    # a sun shines along its local -Z; point -Z away from the sun's direction
    yw, el = math.radians(yaw_deg), math.radians(elev_deg)
    d = np.array([math.sin(yw) * math.cos(el), math.cos(yw) * math.cos(el), math.sin(el)])  # toward the sun
    from mathutils import Vector
    ob.rotation_euler = Vector(d).to_track_quat("Z", "Y").to_euler()
    return ob, d


def view_dir(yaw_deg, pitch_deg):
    yw, pt = math.radians(yaw_deg), math.radians(pitch_deg)
    return np.array([math.sin(yw) * math.cos(pt), math.cos(yw) * math.cos(pt), math.sin(pt)])


def finish(name: str, rgb_display: np.ndarray, scale: float, seed: int):
    """Encode (display-linear 0..1) to sRGB, dither, write the webp and the review images."""
    h, w = rgb_display.shape[:2]
    r = np.random.RandomState(seed + 999)
    s = srgb_encode(rgb_display) * 255.0 + r.uniform(-0.5, 0.5, rgb_display.shape)
    rgb8 = np.clip(np.round(s), 0, 255).astype(np.uint8)
    if scale >= 0.999:
        size = save_webp(rgb8, os.path.join(OUT, f"{name}.webp"))
    else:
        size = save_webp(rgb8, os.path.join(WORK, f"{name}_s{scale:g}.webp"))
    review(name, rgb8)
    return size


def review(name: str, rgb8: np.ndarray) -> None:
    """Perspective crops as through a doorway, and a small copy of the whole panorama."""
    os.makedirs("/tmp/worlds-out", exist_ok=True)
    h, w = rgb8.shape[:2]
    Image.fromarray(rgb8).resize((1280, 880), Image.LANCZOS).save(f"/tmp/worlds-out/{name}_pano.png")
    pano = rgb8.astype(np.float32)
    for tag, yaw, pitch, hfov, vw, vh in (("door", 0, -10, 55, 560, 840), ("wide", 0, -5, 80, 1200, 760),
                                          ("left", -25, -8, 55, 560, 840), ("right", 25, -8, 55, 560, 840)):
        v = perspective(pano, yaw, pitch, hfov, vw, vh)
        Image.fromarray(np.clip(v, 0, 255).astype(np.uint8)).save(f"/tmp/worlds-out/{name}_{tag}.png")


# ====================================================================== mom: the golden-hour peak

MOM_SUN = (152.0, 7.0)  # yaw, elevation of the sun (behind the eye, to the right)
MOM_WATER = -0.35        # the lake's surface; the bank the eye stands on is at 0
MOM_PEAK = (-6.0, 3000.0, 25.0)  # yaw, distance (m), summit pitch (deg): big enough to fill the reflection


def mom_sky(nt, d):
    """A deep, saturated blue sky: dark at the zenith, paler at the horizon,
    warm low toward the sun, a faint pink band opposite it."""
    sep = nd(nt, "ShaderNodeSeparateXYZ", {"Vector": d})
    z = sep.outputs["Z"]
    base = ramp(nt, z, [(0.0, lin("#a9c9e6")), (0.04, lin("#7fb0e2")), (0.12, lin("#4a86d2")),
                        (0.3, lin("#245fbe")), (0.6, lin("#1748a6")), (1.0, lin("#0f3488"))])
    sy, se = math.radians(MOM_SUN[0]), math.radians(MOM_SUN[1])
    sdir = (math.sin(sy), math.cos(sy), 0.0)
    dot = nd(nt, "ShaderNodeVectorMath", {0: d, 1: sdir}, operation="DOT_PRODUCT").outputs["Value"]
    toward = math_(nt, "MAXIMUM", dot, 0.0)
    away = math_(nt, "MAXIMUM", math_(nt, "MULTIPLY", dot, -1.0), 0.0)
    low = math_(nt, "EXPONENT", math_(nt, "MULTIPLY", math_(nt, "MAXIMUM", z, 0.0), -9.0))
    warm = math_(nt, "MULTIPLY", math_(nt, "POWER", toward, 3.0), low)
    c1 = mixc(nt, math_(nt, "MULTIPLY", warm, 0.8), base, lin("#ffc08a"), "MIX")
    # pink band opposite the sun, ~4..14 degrees up
    zb = math_(nt, "SUBTRACT", z, 0.14)
    band = math_(nt, "EXPONENT", math_(nt, "MULTIPLY", math_(nt, "MULTIPLY", zb, zb), -180.0))
    pink = math_(nt, "MULTIPLY", math_(nt, "MULTIPLY", math_(nt, "POWER", away, 1.5), band), 0.35)
    c2 = mixc(nt, pink, c1, lin("#e6a6b8"), "MIX")
    # below the horizon (seen only in reflections of distant things): a dark haze
    below = math_(nt, "LESS_THAN", z, 0.0)
    c3 = mixc(nt, below, c2, lin("#33507a"), "MIX")
    return mixc(nt, 1.0, c3, (0.8, 0.8, 0.8), "MULTIPLY")


def mom_heights(x, y, nz: Noise):
    """The valley: height (m) and a zone mix (grass, forest, rock, scrub) at x, y."""
    r = np.hypot(x, y) + 1e-6
    th = np.degrees(np.arctan2(x, y))
    WL = MOM_WATER
    # the bank the eye stands on and the near shore
    s = 1.15 + 30.0 * (np.clip(np.abs(th) - 52.0, 0, None) / 28.0) ** 2.0 * (1.0 + 0.35 * nz.fbm(th / 7.0, 3.1, 3))
    bank = np.where(r < s, 0.06 * nz.fbm(x * 0.5, y * 0.5, 3) + WL + 0.3 * smoothstep(0.0, 2.5, s - r),
                    WL - 0.2 * (r - s) + 0.05 * nz.fbm(x * 0.7, y * 0.7, 3))
    # the far shore and the meadow rising from it, steeper to the right
    f = interp_deg(th, [(-110, 300), (-80, 290), (-50, 250), (-25, 190), (-8, 150), (2, 125), (10, 100),
                        (20, 70), (35, 48), (55, 36), (80, 30), (110, 30)])
    f = f * (1.0 + 0.12 * nz.fbm(th / 12.0, 7.7, 3))
    slope = interp_deg(th, [(-110, 0.035), (-40, 0.04), (-10, 0.06), (10, 0.10), (25, 0.15), (40, 0.19),
                            (110, 0.22)])
    rise = r - f
    meadow = WL + rise * slope + np.where(rise > 0, 1.0, 0.0) * (
        2.2 * nz.fbm(x / 70.0, y / 70.0, 4) * smoothstep(0, 60, rise) + 0.25 * nz.fbm(x / 9.0, y / 9.0, 3))
    valley = np.maximum(np.maximum(bank, meadow), -3.0)
    # the dark ridge: its crest runs from high on the right to low on the left
    rc = interp_deg(th, [(-110, 3400), (-80, 3000), (-40, 2300), (-10, 1500), (10, 1050), (40, 640), (80, 380),
                         (110, 330)])
    pc = interp_deg(th, [(-110, 1.6), (-80, 1.9), (-40, 2.6), (-10, 4.6), (10, 6.2), (40, 9.0), (80, 13.5),
                         (110, 16.0)])
    rc = rc * (1.0 + 0.05 * nz.fbm(th / 6.0, 1.3, 3))
    zc = EYE + rc * np.tan(np.radians(pc)) * (1.0 + 0.06 * nz.fbm(th / 4.0, 5.5, 4))
    foot = rc * 0.55
    t = np.clip((r - foot) / (rc - foot), 0, 1)
    lo = WL - 8.0
    face = lo + (zc - lo) * (t * t * (3 - 2 * t)) ** 0.85
    back = zc * (1.0 - 0.35 * smoothstep(0, 1, (r - rc) / (0.8 * rc)))
    ridge = np.where(r < rc, face, back)
    gul = nz.ridged(x / 220.0, y / 220.0, 5)
    ridge = ridge + 0.16 * zc * (gul - 0.55) * np.sin(np.pi * np.clip(t, 0, 1)) ** 0.7
    # the peak: a four-faced pyramid with an arete toward the eye
    pyaw, pdist, ppitch = MOM_PEAK
    cx, cy = view_dir(pyaw, 0)[0] * pdist, view_dir(pyaw, 0)[1] * pdist
    Hs = EYE + pdist * math.tan(math.radians(ppitch))
    ps = pdist / 4600.0
    dx, dy = x - cx, y - cy
    faces = []
    for ang, k in ((45.0, 1.05), (135.0, 0.78), (225.0, 0.92), (315.0, 0.85)):
        a = math.radians(ang)
        faces.append((dx * math.sin(a) + dy * math.cos(a)) * k)
    pyr = Hs - np.max(np.stack(faces), 0) * 1.0
    # a lower shoulder on the right flank
    sx, sy = dx - 1150.0 * ps, dy + 300.0 * ps
    shoulder = Hs * 0.66 - np.maximum(np.abs(sx) * 0.95, np.abs(sy) * 0.8) - 0.25 * np.abs(sx + sy)
    pyr = np.maximum(pyr, shoulder)
    ero = nz.ridged(dx / 260.0, dy / 260.0, 7)
    fade = np.clip(1.0 - pyr / Hs, 0, 1) ** 0.5
    peak = pyr - 230.0 * (1.0 - ero) * fade - 40.0 * nz.fbm(dx / 100.0, dy / 100.0, 5) * fade
    # far ranges round the valley
    far = -60.0 + 1010.0 * nz.ridged(x / 3200.0 + 3.0, y / 3200.0 - 2.0, 6) ** 1.8 * smoothstep(4500, 8000, r)
    far = far + 300.0 * smoothstep(9000, 15000, r)
    h = np.maximum(np.maximum(valley, ridge), np.maximum(peak, far))
    # zones
    grass = (valley >= np.maximum(ridge, np.maximum(peak, far)) - 0.5).astype(np.float64)
    forest = ((ridge >= np.maximum(peak, far)) & (ridge > valley - 0.5)).astype(np.float64)
    # the peak's lower slopes are dark forest in the valley's shade, only its upper half catches the sun
    peak_dom = (peak >= np.maximum(np.maximum(valley, ridge), far)) & (grass < 0.5)
    treeline = 0.36 * Hs + 90.0 * nz.fbm(x / 500.0, y / 500.0, 4)
    forest = np.maximum(forest, (peak_dom & (h < treeline)).astype(np.float64))
    rocky = 1.0 - np.clip(grass + forest, 0, 1)
    # the near banks lie in the shade too, a dark frame at the foot of the view
    unlit = (ridge > valley + 0.5) | (peak_dom & (r < 0.7 * pdist)) | (r < s + 1.0)
    return h, grass, forest, rocky, unlit


def build_mom_scene(sc):
    nz = Noise(201)
    rng = np.random.RandomState(202)
    # ------------------------------------------------------------ terrain
    R, T = polar_grid(-104.0, 104.0, 0.2, 0.7, 26000.0, 1.0055)
    X, Y = R * np.sin(T), R * np.cos(T)
    h, grass, forest, rocky, on_ridge = mom_heights(X, Y, nz)
    # slope from finite differences on the grid (steepness in 0..1)
    dzr = np.gradient(h, axis=0) / np.maximum(np.gradient(R, axis=0), 1e-3)
    dzt = np.gradient(h, axis=1) / np.maximum(R * np.radians(0.2), 1e-3)
    steep = np.clip(np.hypot(dzr, dzt), 0, 3)
    alt = h
    # scrub (olive) on the peak's lower faces and the far hills; rock up high and on steep ground
    scrub = rocky * (1.0 - smoothstep(380, 760, alt + 120 * nz.fbm(X / 400, Y / 400, 3))) * (steep < 1.25)
    rock = rocky * (1.0 - scrub)
    zone = np.stack([grass, forest, rock, scrub], -1).reshape(-1, 4)
    V = np.stack([X, Y, h], -1).reshape(-1, 3)
    F = grid_faces(*R.shape)
    terr = terrain_material_mom()
    # split: the ridge's faces get no sun (light linking), the rest do
    fr = on_ridge.reshape(-1)
    ridge_face = fr[F].mean(1) > 0.5
    ob_land = np_mesh("Land", V, F[~ridge_face], [terr], smooth=True, attrs={"zone": zone})
    ob_ridge = np_mesh("Ridge", V, F[ridge_face], [terr], smooth=True, attrs={"zone": zone})
    print(f"[mom] terrain {len(V)} verts, {len(F)} faces", flush=True)

    # ------------------------------------------------------------ conifers on the ridge and round the meadow
    n = 26000
    th = rng.uniform(-100, 100, n)
    rr = np.exp(rng.uniform(math.log(150), math.log(3600), n))
    tx, ty = rr * np.sin(np.radians(th)), rr * np.cos(np.radians(th))
    th_, g_, f_, r_, ridge_ = mom_heights(tx, ty, nz)
    dens = nz.fbm(tx / 160.0, ty / 160.0, 3)
    keep = (f_ > 0.5) & (th_ > MOM_WATER + 1.0) & (dens > -0.35)
    # some on the meadow's upper edge, in clumps
    edge = (g_ > 0.5) & (th_ > 6.0) & (dens > 0.25) & (rr > 220)
    keep = keep | edge
    tx, ty, tz, rr = tx[keep], ty[keep], th_[keep], rr[keep]
    ht = rng.uniform(13, 26, len(tx)) * (1.0 + 0.25 * (rr / 3600))
    pos = np.stack([tx, ty, tz - 0.6], -1)
    tv, tf = conifers(rng, pos, ht)
    trees_m = tree_material_mom()
    ob_trees = np_mesh("Conifers", tv, tf, [trees_m], smooth=False)
    print(f"[mom] {len(tx)} conifers", flush=True)

    # ------------------------------------------------------------ the lake
    Rw, Tw = polar_grid(-110.0, 110.0, 2.0, 0.5, 12000.0, 1.25)
    Vw = np.stack([Rw * np.sin(Tw), Rw * np.cos(Tw), np.full_like(Rw, MOM_WATER)], -1).reshape(-1, 3)
    ob_water = np_mesh("Lake", Vw, grid_faces(*Rw.shape), [water_material_mom()], smooth=True, shadow=False,
                       diffuse=False)

    # ------------------------------------------------------------ the cabin on the meadow
    cab = build_cabin(nz)

    # ------------------------------------------------------------ light
    sky_world(sc, mom_sky, ambient=1.3)
    sun, sd = sun_lamp("Sun", MOM_SUN[0], MOM_SUN[1], 8.0, (1.0, 0.5, 0.22), 0.6)
    lit = bpy.data.collections.new("SunLit")
    for ob in (ob_land, ob_water, cab, ob_trees):
        lit.objects.link(ob)
    sun.light_linking.receiver_collection = lit
    blockers = bpy.data.collections.new("SunBlockers")
    for ob in (ob_land, cab):
        blockers.objects.link(ob)
    sun.light_linking.blocker_collection = blockers
    # a shadow-only wall that keeps the lower half of the peak in the ridge's shade
    pc = view_dir(MOM_PEAK[0], 0) * MOM_PEAK[1]
    toward = np.array([sd[0], sd[1], 0.0])
    toward /= np.linalg.norm(toward)
    side = np.array([-toward[1], toward[0], 0.0])
    c = pc[:2] + toward[:2] * 1600
    xs = np.linspace(-5200, 5200, 120)
    top = 660 + 150 * nz.fbm(xs / 700.0, 4.4, 4)
    vb = []
    for xx, tt in zip(xs, top):
        p = c + side[:2] * xx
        vb.append((p[0], p[1], -50.0))
        vb.append((p[0], p[1], tt))
    vb = np.array(vb)
    fb = np.array([[2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1] for i in range(len(xs) - 1)])
    blockers.objects.link(np_mesh("PeakShade", vb, fb, [terr], smooth=False, camera=False, glossy=False,
                                  diffuse=False, transmission=False))
    return sd


def terrain_material_mom():
    m, nt = new_mat("terrain_mom")
    attr = nd(nt, "ShaderNodeAttribute", attribute_name="zone", attribute_type="GEOMETRY")
    sep = nd(nt, "ShaderNodeSeparateColor", {"Color": attr.outputs["Color"]})
    g_w, f_w, r_w, s_w = sep.outputs[0], sep.outputs[1], sep.outputs[2], nd(nt, "ShaderNodeMath").outputs[0]
    nt.nodes.remove(s_w.node)
    s_w = attr.outputs["Alpha"]
    tc = nd(nt, "ShaderNodeTexCoord").outputs["Object"]
    # grass: bright and fresh, mottled; tufts as fine bump
    gn = noise_tex(nt, tc, 0.08, 6, 0.6)
    gcol = ramp(nt, gn, [(0.3, lin("#457e1e")), (0.5, lin("#67a82c")), (0.7, lin("#9cbe3c"))])
    gfine = noise_tex(nt, tc, 3.0, 4, 0.7)
    gcol = mixc(nt, math_(nt, "MULTIPLY", gfine, 0.35), gcol, lin("#2c6a14"), "MULTIPLY")
    # forest: almost black green with crowns
    vor = nd(nt, "ShaderNodeTexVoronoi", {"Vector": tc, "Scale": 0.12}).outputs["Distance"]
    fcol = ramp(nt, vor, [(0.0, lin("#1d3322")), (0.6, lin("#0c1810"))])
    # rock: warm sandstone with strata, grey in the cracks
    sep2 = nd(nt, "ShaderNodeSeparateXYZ", {"Vector": tc})
    strata_in = math_(nt, "ADD", math_(nt, "MULTIPLY", sep2.outputs["Z"], 0.045),
                      math_(nt, "MULTIPLY", noise_tex(nt, tc, 0.004, 3, 0.5), 3.0))
    strata = math_(nt, "SINE", strata_in)
    rn = noise_tex(nt, tc, 0.02, 8, 0.62)
    rcol = ramp(nt, rn, [(0.25, lin("#5e3a2c")), (0.5, lin("#b45f36")), (0.72, lin("#d9874e"))])
    rcol = mixc(nt, math_(nt, "MULTIPLY", math_(nt, "ADD", strata, 1.0), 0.22), rcol, lin("#6e4030"), "MIX")
    # scrub: olive, patchy
    sn = noise_tex(nt, tc, 0.03, 5, 0.6)
    scol = ramp(nt, sn, [(0.35, lin("#4a4a22")), (0.65, lin("#6e6a30"))])
    col = mixc(nt, r_w, mixc(nt, s_w, mixc(nt, f_w, gcol, fcol), scol), rcol)
    # the lake bed: pebbles and silt, fading into deep teal with depth
    zpos = nd(nt, "ShaderNodeSeparateXYZ", {"Vector": tc}).outputs["Z"]
    depth = math_(nt, "MAXIMUM", math_(nt, "SUBTRACT", MOM_WATER + 0.02, zpos), 0.0)
    peb = nd(nt, "ShaderNodeTexVoronoi", {"Vector": tc, "Scale": 9.0, "Randomness": 0.9})
    pc = ramp(nt, noise_tex(nt, tc, 6.0, 3, 0.6), [(0.3, lin("#5a5040")), (0.7, lin("#8a7a5c"))])
    pc = mixc(nt, math_(nt, "MULTIPLY", peb.outputs["Distance"], 1.6), lin("#2c2a20"), pc)
    murk = math_(nt, "EXPONENT", math_(nt, "MULTIPLY", depth, -1.6))
    bed = mixc(nt, murk, lin("#06141a"), pc)
    under = math_(nt, "GREATER_THAN", depth, 0.0)
    col = mixc(nt, under, col, bed)
    rough = 0.92
    # bump: rock gets the large-scale noise, grass the fine
    hb = math_(nt, "ADD", math_(nt, "MULTIPLY", rn, r_w), math_(nt, "MULTIPLY", math_(nt, "MULTIPLY", gfine, 0.4), g_w))
    hb = math_(nt, "ADD", hb, math_(nt, "MULTIPLY", vor, f_w))
    b = principled(nt, col, rough, Normal=bump(nt, hb, 0.35, 2.0))
    output(nt, b)
    return m


def tree_material_mom():
    m, nt = new_mat("conifer_mom")
    tc = nd(nt, "ShaderNodeTexCoord").outputs["Object"]
    n = noise_tex(nt, tc, 0.6, 3, 0.5)
    col = ramp(nt, n, [(0.3, lin("#0f2416")), (0.7, lin("#1c3a20"))])
    b = principled(nt, col, 0.9, Normal=bump(nt, noise_tex(nt, tc, 4.0, 3, 0.6), 0.6, 1.0))
    output(nt, b)
    return m


def water_material_mom():
    m, nt = new_mat("lake_mom")
    tc = nd(nt, "ShaderNodeTexCoord").outputs["Object"]
    # long, low ripples (stretched across the view) and a breath of wind farther out
    v = vmap(nt, tc, scale=(0.05, 0.6, 1.0))
    rip = noise_tex(nt, v, 0.8, 1, 0.4)
    nrm = bump(nt, rip, 0.02, 0.2)
    b = principled(nt, (0.86, 0.95, 0.94), 0.006, IOR=1.333, Normal=nrm)
    b.inputs["Transmission Weight"].default_value = 1.0
    # a stiller, more mirror-like lake than real water, so the peak's reflection carries down to the eye's feet
    g = nd(nt, "ShaderNodeBsdfGlossy", {"Color": (0.82, 0.88, 0.9, 1.0), "Roughness": 0.004, "Normal": nrm})
    lw = nd(nt, "ShaderNodeLayerWeight", {"Blend": 0.5, "Normal": nrm}).outputs["Fresnel"]
    fac = math_(nt, "ADD", 0.42, math_(nt, "MULTIPLY", lw, 0.5))
    mix = nd(nt, "ShaderNodeMixShader", {0: fac, 1: b.outputs[0], 2: g.outputs[0]})
    output(nt, mix)
    return m


def build_cabin(nz: Noise):
    """A small cabin with pale walls and a red tin roof, long side to the lake."""
    yaw, dist = 15.5, 138.0
    c = view_dir(yaw, 0) * dist
    hz, *_ = mom_heights(np.array([c[0]]), np.array([c[1]]), nz)
    base = np.array([c[0], c[1], float(hz[0]) - 0.4])
    rot = math.radians(yaw - 12.0)  # turned a little toward the eye's right
    L, D, Hw, Hr, ov = 9.0, 5.4, 2.9, 5.0, 0.5
    wall_m, wnt = new_mat("cabin_wall")
    tc = nd(wnt, "ShaderNodeTexCoord").outputs["Object"]
    boards = math_(wnt, "SINE", math_(wnt, "MULTIPLY", nd(wnt, "ShaderNodeSeparateXYZ", {"Vector": tc}).outputs["Z"], 18.0))
    wc = mixc(wnt, math_(wnt, "MULTIPLY", noise_tex(wnt, tc, 2.0, 3, 0.5), 0.3), lin("#d8c890"), lin("#b4a272"))
    output(wnt, principled(wnt, wc, 0.85, Normal=bump(wnt, boards, 0.15, 0.05)))
    roof_m, rnt = new_mat("cabin_roof")
    tc = nd(rnt, "ShaderNodeTexCoord").outputs["Object"]
    sx = nd(rnt, "ShaderNodeSeparateXYZ", {"Vector": tc}).outputs["X"]
    corr = math_(rnt, "SINE", math_(rnt, "MULTIPLY", sx, 9.0))
    rc = mixc(rnt, math_(rnt, "MULTIPLY", noise_tex(rnt, tc, 1.5, 4, 0.55), 0.35), lin("#c8141c"), lin("#8e0e14"))
    output(rnt, principled(rnt, rc, 0.42, Metallic=0.25, Normal=bump(rnt, corr, 0.25, 0.05)))
    dark_m, dnt = new_mat("cabin_dark")
    output(dnt, principled(dnt, lin("#1a1410"), 0.6))
    trim_m, tnt = new_mat("cabin_trim")
    output(tnt, principled(tnt, lin("#f4f0e4"), 0.7))
    P = Parts()

    def box(x0, y0, z0, x1, y1, z1, m):
        v = np.array([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
                      (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])
        P.add(v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)

    box(-L / 2, -D / 2, -0.8, L / 2, D / 2, Hw, wall_m)
    # gable ends
    for xg in (-L / 2, L / 2):
        v = np.array([(xg, -D / 2, Hw), (xg, D / 2, Hw), (xg, 0, Hr)])
        P.add(v, [(0, 1, 2) if xg > 0 else (0, 2, 1)], wall_m)
    # roof: two slabs with an overhang
    for sgn in (-1, 1):
        y_out = sgn * (D / 2 + ov)
        z_out = Hw - ov * (Hr - Hw) / (D / 2)
        a = np.array([(-L / 2 - ov, y_out, z_out), (L / 2 + ov, y_out, z_out), (L / 2 + ov, 0, Hr + 0.05),
                      (-L / 2 - ov, 0, Hr + 0.05)])
        b = a + np.array([0, 0, 0.12])
        v = np.concatenate([a, b])
        fs = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (3, 2, 6, 7), (0, 3, 7, 4)]
        if sgn > 0:
            fs = [tuple(reversed(f)) for f in fs]
        P.add(v, fs, roof_m)
    # door and windows on the side facing the lake (-y), white trim
    box(-0.6, -D / 2 - 0.06, 0.0, 0.4, -D / 2 + 0.01, 2.05, dark_m)
    for wx in (-2.9, 2.2):
        box(wx - 0.62, -D / 2 - 0.08, 1.0, wx + 0.62, -D / 2 + 0.01, 2.0, trim_m)
        box(wx - 0.5, -D / 2 - 0.1, 1.1, wx + 0.5, -D / 2 + 0.02, 1.9, dark_m)
    box(1.8, 0.6, Hr - 1.0, 2.4, 1.2, Hr + 0.9, dark_m)  # chimney
    ob = P.build("Cabin", smooth=False)
    ob.location = tuple(base)
    ob.rotation_euler = (0, 0, -rot)
    return ob


def post_mom(rgb, z, seed: int):
    h, w = rgb.shape[:2]
    yaw, pitch, d = dirs(h, w)
    sky = ~np.isfinite(z) | (z > 1e9)
    zz = np.where(sky, 1e7, z)
    # aerial haze: distant ground fades toward a pale blue, warmer on the sun's side
    haze_col = np.array([0.36, 0.52, 0.78], np.float32)
    t = 1.0 - np.exp(-np.clip(zz, 0, 60000) / 48000.0)
    t = np.where(sky, 0.0, t)
    out = rgb * (1 - t[..., None] * 0.85) + haze_col * (t[..., None] * 0.85) * 0.55
    # exposure and a filmic shoulder; then the Velvia push: saturation and contrast
    out = out * 1.35
    out = out + bloom(out, 1.2, ((3, 0.25), (14, 0.18), (48, 0.12)))
    # halation: a red-orange fringe round the brightest parts, as on slide film
    hal = blur_big(np.clip(luminance(out) - 1.4, 0, None), 10)[..., None] * np.array([0.5, 0.16, 0.04])
    out = out + hal * 0.6
    disp = aces(out)
    disp = saturate(disp, 1.22)
    disp = np.clip(disp, 0, 1)
    disp = disp + grain(disp.shape, seed, 0.6, 0.012) * (0.4 + 0.6 * np.sqrt(np.clip(disp, 0, 1)))
    return np.clip(disp, 0, 1)


def world_mom(scale: float):
    samples = int(arg("samples", "120"))
    sc = setup_scene(samples, scale, 31)
    build_mom_scene(sc)
    rgb, z = passes(render_exr(sc, f"mom_s{scale:g}"))
    disp = post_mom(rgb, z, 31)
    return finish("mom", disp, scale, 31)


WORLDS["mom"] = world_mom


# ====================================================================== closet: the forest corridor and the light tunnel

CL_AXIS = 6.0            # yaw (deg) the corridor runs toward: a little right, where the doorway shows most
CL_PORTAL = 64.0         # distance to the light at its end
CL_PORTAL_W, CL_PORTAL_H = 6.0, 9.5


def cl_axis():
    a = math.radians(CL_AXIS)
    fwd = np.array([math.sin(a), math.cos(a), 0.0])
    right = np.array([math.cos(a), -math.sin(a), 0.0])
    return fwd, right


def cl_path_x(Y):
    """The path's centre line, sideways (m) from the axis, at distance Y along it."""
    return 0.5 * np.sin(Y / 10.0 + 0.6) * smoothstep(2.0, 14.0, Y) * (1.0 - smoothstep(40.0, 60.0, Y))


def trunk(points, radii, nside=12):
    """A trunk as a tube along points with radii; returns (verts, quads)."""
    pts = np.asarray(points, np.float64)
    n = len(pts)
    t = np.gradient(pts, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    ref = np.array([1.0, 0.0, 0.0])
    xa = ref - t * (t @ ref)[:, None]
    xa /= np.linalg.norm(xa, axis=1, keepdims=True)
    ya = np.cross(t, xa)
    ang = 2 * np.pi * np.arange(nside) / nside
    rr = np.asarray(radii)[:, None]
    v = pts[:, None, :] + rr[..., None] * (np.cos(ang)[None, :, None] * xa[:, None, :] + np.sin(ang)[None, :, None] * ya[:, None, :])
    f = grid_faces(n, nside, closed=True)
    return v.reshape(-1, 3), f


def build_closet_scene(sc, scale):
    nz = Noise(301)
    rng = np.random.RandomState(302)
    fwd, right = cl_axis()

    def world_pt(X, Y, Z=0.0):
        return right * X + fwd * Y + np.array([0, 0, Z])

    # ------------------------------------------------------------ the ground
    R, T = polar_grid(-100.0, 100.0, 0.4, 0.5, 900.0, 1.012)
    X, Y = R * np.sin(T), R * np.cos(T)
    # path coordinates
    Xa = X * right[0] + Y * right[1]
    Ya = X * fwd[0] + Y * fwd[1]
    off = Xa - cl_path_x(Ya)
    h = 0.25 * nz.fbm(X / 6.0, Y / 6.0, 4) + 0.05 * nz.fbm(X * 1.5, Y * 1.5, 3)
    h = h * smoothstep(0.6, 2.5, np.abs(off)) - 0.04 * (1 - smoothstep(0.5, 1.6, np.abs(off)))
    h = h * smoothstep(1.0, 4.0, R)
    V = np.stack([X, Y, h], -1).reshape(-1, 3)
    pathw = (1.0 - smoothstep(0.7, 1.5, np.abs(off))).reshape(-1)
    zone = np.stack([pathw, np.zeros_like(pathw), np.zeros_like(pathw), np.ones_like(pathw)], -1)
    np_mesh("Floor", V, grid_faces(*R.shape), [floor_material_closet()], smooth=True, attrs={"zone": zone})

    # ------------------------------------------------------------ trunks
    bark = bark_material_closet()
    P = Parts()
    trees = []
    # the corridor's own trees, alternating sides, closing in toward the light
    y = 4.6
    side = 1
    while y < CL_PORTAL - 3:
        gap = 2.6 + 1.0 * (1 - smoothstep(10, 55, y)) + rng.uniform(-0.3, 0.5)
        trees.append((side * (gap + rng.uniform(0, 1.0)) + cl_path_x(y), y, rng.uniform(0.3, 0.5)))
        y += rng.uniform(2.6, 4.6) * (0.6 + 0.4 * smoothstep(0, 40, y))
        side = -side if rng.random() < 0.8 else side
    # the forest round it, denser away from the path
    for _ in range(1500):
        Ya_ = rng.uniform(-30, 200)
        Xa_ = rng.choice([-1, 1]) * (4.0 + rng.exponential(11.0))
        d = math.hypot(Xa_, Ya_)
        if d < 5.0:
            continue
        if Ya_ > CL_PORTAL - 6 and abs(Xa_) < CL_PORTAL_W * 0.75:
            continue
        trees.append((Xa_ + cl_path_x(max(Ya_, 0)), Ya_, rng.uniform(0.14, 0.42)))
    for (xa, ya, rad) in trees:
        b = world_pt(xa, ya)
        lean = rng.normal(0, 0.03, 2)
        hgt = rng.uniform(26, 34)
        zs = np.linspace(-0.3, hgt, 14)
        bend = nz.fbm(np.full(14, xa * 0.1), zs / 9.0 + ya * 0.07, 2) * 0.35
        pts = np.stack([b[0] + lean[0] * zs + bend, b[1] + lean[1] * zs + bend * 0.5, zs], -1)
        flare = 1.0 + 0.9 * np.exp(-np.clip(zs, 0, None) / 0.45)
        radii = rad * flare * (1.0 - 0.45 * zs / hgt)
        v, f = trunk(pts, radii, 12 if math.hypot(xa, ya) < 40 else 7)
        P.add_np(v, f, bark)
        # a few dead side branches, low down, reaching up
        for _ in range(rng.randint(0, 4)):
            z0 = rng.uniform(3.0, 11.0)
            a = rng.uniform(0, 2 * np.pi)
            ln = rng.uniform(1.0, 3.2)
            p0 = np.array([b[0] + lean[0] * z0, b[1] + lean[1] * z0, z0])
            p1 = p0 + np.array([math.cos(a) * ln, math.sin(a) * ln, ln * rng.uniform(0.3, 0.9)])
            v, f = trunk(np.linspace(p0, p1, 4), np.linspace(rad * 0.22, 0.015, 4), 5)
            P.add_np(v, f, bark)
    P.build("Trunks", smooth=True)
    print(f"[closet] {len(trees)} trunks", flush=True)

    # ------------------------------------------------------------ the canopy and the undergrowth: leaves in clusters
    leaf = leaf_material_closet()
    L = Parts()
    clusters = []
    for _ in range(900):
        Ya_ = rng.uniform(-10, 160)
        Xa_ = rng.normal(0, 18)
        z = rng.uniform(9.0, 26.0)
        if abs(Xa_ - cl_path_x(max(Ya_, 0))) < 2.5 + 2.0 * rng.random() and z < 13:
            continue
        clusters.append((Xa_, Ya_, z, rng.uniform(1.4, 3.0), 700))
    for _ in range(1100):  # ferns and low shrubs, hugging the ground, kept off the path
        Ya_ = rng.uniform(4, 200)
        Xa_ = rng.choice([-1, 1]) * rng.uniform(3.0, 30.0) + cl_path_x(Ya_)
        if math.hypot(Xa_, Ya_) < 5.0:
            continue
        clusters.append((Xa_, Ya_, rng.uniform(0.02, 0.15), rng.uniform(0.5, 1.2), 90))
    allv, allf = [], []
    nbase = 0
    for (xa, ya, z, rad, n) in clusters:
        c = world_pt(xa, ya, z)
        pts = rng.normal(0, 1, (n, 3)) * np.array([rad, rad, rad * (0.5 if z > 2 else 0.25)])
        if z < 2:
            pts[:, 2] = np.abs(pts[:, 2])
        pts += c
        sz = rng.uniform(0.18, 0.42, n) * (1.0 if z > 2 else 0.55)
        a = rng.uniform(0, 2 * np.pi, n)
        tilt = rng.uniform(-1, 1, (n, 3))
        u = np.stack([np.cos(a), np.sin(a), rng.uniform(-0.5, 0.5, n)], -1)
        u /= np.linalg.norm(u, axis=1, keepdims=True)
        w = np.cross(u, tilt)
        w /= np.linalg.norm(w, axis=1, keepdims=True) + 1e-9
        p0 = pts - u * sz[:, None]
        p1 = pts + w * sz[:, None] * 0.38
        p2 = pts + u * sz[:, None]
        p3 = pts - w * sz[:, None] * 0.38
        v = np.stack([p0, p1, p2, p3], 1).reshape(-1, 3)
        f = (np.arange(n)[:, None] * 4 + np.arange(4)[None, :]) + nbase
        allv.append(v)
        allf.append(f)
        nbase += len(v)
    np_mesh("Leaves", np.concatenate(allv), np.concatenate(allf), [leaf], smooth=False)
    print(f"[closet] {nbase // 4} leaves", flush=True)

    # ------------------------------------------------------------ the light at the end
    pm, pnt = new_mat("portal")
    tc = nd(pnt, "ShaderNodeTexCoord").outputs["Object"]
    sep = nd(pnt, "ShaderNodeSeparateXYZ", {"Vector": tc})
    ex = math_(pnt, "DIVIDE", sep.outputs["X"], CL_PORTAL_W / 2)
    ez = math_(pnt, "DIVIDE", math_(pnt, "SUBTRACT", sep.outputs["Z"], CL_PORTAL_H * 0.45), CL_PORTAL_H / 2)
    rr = math_(pnt, "SQRT", math_(pnt, "ADD", math_(pnt, "MULTIPLY", ex, ex), math_(pnt, "MULTIPLY", ez, ez)))
    col = ramp(pnt, rr, [(0.0, (0.94, 0.96, 1.0)), (0.5, (0.74, 0.76, 1.0)), (1.0, (0.6, 0.44, 1.0))])
    em = nd(pnt, "ShaderNodeEmission", {"Color": col, "Strength": 13.0})
    output(pnt, em)
    # a rounded arch: straight sides, a round top
    outline = []
    hw, hh = CL_PORTAL_W / 2, CL_PORTAL_H
    for k in range(25):
        a = math.pi * k / 24
        outline.append((hw * math.cos(a), hh - hw + hw * math.sin(a)))
    outline = [(hw, -0.5)] + outline + [(-hw, -0.5)]
    pts = np.array([right * x + fwd * CL_PORTAL + np.array([0, 0, z]) for x, z in outline])
    c = right * 0 + fwd * (CL_PORTAL + 0.01) + np.array([0, 0, hh * 0.45])
    V = np.concatenate([pts, c[None, :]])
    nc = len(pts)
    F = np.array([[i, (i + 1) % nc, nc] for i in range(nc)])
    ob = np_mesh("Portal", V, F, [pm], smooth=False)
    # flip toward the eye if needed (emission is two-sided in Cycles, so only for tidiness)

    # a deep, dark wall of forest behind the light
    bm, bnt = new_mat("deep")
    output(bnt, principled(bnt, (0.004, 0.004, 0.006), 1.0))

    # ------------------------------------------------------------ light
    def sky(nt, d):
        sep = nd(nt, "ShaderNodeSeparateXYZ", {"Vector": d})
        return ramp(nt, sep.outputs["Z"], [(0.0, lin("#1a2a3a")), (0.4, lin("#141c34")), (1.0, lin("#0a0c1e"))])

    sky_world(sc, sky, ambient=1.0)
    # a soft cold light from high in front, as from the sky over the light tunnel
    ld = bpy.data.lights.new("Glow", "AREA")
    ld.shape = "DISK"
    ld.size = 14.0
    ld.energy = 2.6e4
    ld.color = (0.78, 0.72, 1.0)
    lo = bpy.data.objects.new("Glow", ld)
    sc.collection.objects.link(lo)
    lo.location = tuple(fwd * (CL_PORTAL - 2) + np.array([0, 0, 9.0]))
    from mathutils import Vector
    lo.rotation_euler = Vector(tuple(-fwd + np.array([0, 0, -0.06]))).to_track_quat("-Z", "Y").to_euler()


def floor_material_closet():
    m, nt = new_mat("floor_closet")
    attr = nd(nt, "ShaderNodeAttribute", attribute_name="zone", attribute_type="GEOMETRY")
    path = nd(nt, "ShaderNodeSeparateColor", {"Color": attr.outputs["Color"]}).outputs[0]
    tc = nd(nt, "ShaderNodeTexCoord").outputs["Object"]
    n1 = noise_tex(nt, tc, 0.7, 6, 0.6)
    vor = nd(nt, "ShaderNodeTexVoronoi", {"Vector": tc, "Scale": 14.0}).outputs["Distance"]
    litter = ramp(nt, n1, [(0.3, lin("#100e0a")), (0.5, lin("#1e1a12")), (0.7, lin("#2a2618"))])
    moss = ramp(nt, noise_tex(nt, tc, 0.25, 4, 0.5), [(0.45, lin("#1c2a14")), (0.6, lin("#2e3a1c"))])
    ground = mixc(nt, math_(nt, "MULTIPLY", noise_tex(nt, tc, 0.12, 3, 0.5), 0.8), litter, moss)
    earth = ramp(nt, noise_tex(nt, tc, 2.0, 4, 0.5), [(0.3, lin("#201e18")), (0.7, lin("#2c2a22"))])
    col = mixc(nt, path, ground, earth)
    hb = math_(nt, "ADD", math_(nt, "MULTIPLY", vor, 0.15), n1)
    b = principled(nt, col, 0.7, Normal=bump(nt, hb, 0.12, 0.1))
    output(nt, b)
    return m


def bark_material_closet():
    m, nt = new_mat("bark_closet")
    tc = nd(nt, "ShaderNodeTexCoord").outputs["Object"]
    v = vmap(nt, tc, scale=(3.0, 3.0, 0.35))
    n = noise_tex(nt, v, 4.0, 6, 0.65)
    # long furrows running up the trunk, darker in the grooves
    fur = noise_tex(nt, vmap(nt, tc, scale=(1.0, 1.0, 0.06)), 6.0, 3, 0.5)
    n = math_(nt, "ADD", math_(nt, "MULTIPLY", n, 0.6), math_(nt, "MULTIPLY", fur, 0.4))
    zz = nd(nt, "ShaderNodeSeparateXYZ", {"Vector": tc}).outputs["Z"]
    col = ramp(nt, n, [(0.32, lin("#0c0b0a")), (0.5, lin("#24201c")), (0.7, lin("#46403a"))])
    moss = math_(nt, "MULTIPLY", math_(nt, "SUBTRACT", 1.0, smooth_(nt, zz, 0.2, 2.2)), noise_tex(nt, tc, 2.0, 3, 0.5))
    col = mixc(nt, math_(nt, "MULTIPLY", moss, 1.2), col, lin("#2c3a1c"))
    b = principled(nt, col, 0.85, Normal=bump(nt, n, 1.0, 0.08))
    output(nt, b)
    return m


def smooth_(nt, x, e0, e1):
    n = nd(nt, "ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
    _set(nt, n.inputs["Value"], x)
    n.inputs["From Min"].default_value = e0
    n.inputs["From Max"].default_value = e1
    return n.outputs[0]


def leaf_material_closet():
    m, nt = new_mat("leaf_closet")
    tc = nd(nt, "ShaderNodeTexCoord").outputs["Object"]
    n = noise_tex(nt, tc, 0.4, 3, 0.5)
    col = ramp(nt, n, [(0.3, lin("#0c160e")), (0.7, lin("#16261a"))])
    b = principled(nt, col, 1.0)
    b.inputs["Specular IOR Level"].default_value = 0.0
    t = nd(nt, "ShaderNodeBsdfTranslucent", {"Color": mixc(nt, 1.0, col, (0.5, 0.7, 0.45), "MULTIPLY")})
    mx = nd(nt, "ShaderNodeMixShader", {0: 0.25, 1: b, 2: t})
    output(nt, mx)
    return m


def cl_frames(h, w, d, depth, seed):
    """Nested frames of rainbow dots around the corridor, receding into the light.
    Returns an additive emission image (h, w, 3)."""
    rng = np.random.RandomState(seed)
    fwd, right = cl_axis()
    dy = d @ fwd
    dx = d @ right
    dz = d[..., 2]
    out = np.zeros((h, w, 3), np.float32)
    pix = math.radians(160.0 / w)  # radians per pixel
    hw, z0, z1 = 3.2, -EYE + 0.02, 6.0 - EYE
    nl = 4           # lines per band
    gap = 0.055      # between lines (m)
    pitch_dot = 0.09  # dot spacing along a line (m)
    dists = 4.8 * 1.19 ** np.arange(16)
    for k, D in enumerate(dists):
        D = float(D)
        t = D / np.maximum(dy, 1e-4)          # distance along the ray to the frame's plane
        ok = (dy > 0.05) & (t < depth * 1.02 + 0.3)
        X = dx * t
        Z = dz * t
        foot = pix * t                        # metres per pixel on the plane
        hue_off = rng.uniform(0, 1)
        for j in range(nl):
            o = j * gap
            # distance (m) to the band's j-th line: a rectangle inset by o
            ax, az = np.abs(X), Z
            dside = np.abs(ax - (hw - o))
            dtop = np.abs(az - (z1 - o))
            dbot = np.abs(az - (z0 + o))
            inside_v = (az > z0 + o - 0.02) & (az < z1 - o + 0.02)
            inside_h = ax < hw - o + 0.02
            dl = np.minimum(np.where(inside_v, dside, 9.0), np.minimum(np.where(inside_h, dtop, 9.0),
                                                                    np.where(inside_h, dbot, 9.0)))
            # position along the line, for the dots
            along = np.where(dside <= np.minimum(dtop, dbot), Z, X)
            ph = (along / pitch_dot + 0.5 * (j % 2)) % 1.0
            dd = np.hypot(dl, (np.abs(ph - 0.5)) * pitch_dot)
            rdot = 0.014
            cover = np.clip((rdot + foot * 0.7 - dd) / (foot * 1.4 + 1e-6), 0, 1)
            # far away the dots melt into a line: keep them from shimmering
            cover = np.maximum(cover * (foot < 0.05), np.clip((0.02 - dl) / (foot + 1e-6), 0, 1) * 0.35 * (foot >= 0.03))
            hue = (j / nl * 0.85 + hue_off + 0.08 * np.sin(along * 0.6)) % 1.0
            col = hsv2rgb(hue, 0.85, 1.0)
            # gaps: the band breaks up here and there
            brk = (np.sin(along * 1.7 + k * 3.1 + j) + 0.25 * np.sin(along * 7.3 + j)) > -0.75
            a = cover * ok * brk
            out += col * a[..., None] * (0.8 / (1.0 + 0.03 * D)) * (1.0 - smoothstep(30.0, 58.0, D))
    return out


def hash2(i, j, k=0.0):
    """A cheap deterministic hash of integer grids to 0..1."""
    return (np.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453) % 1.0


def cl_path(h, w, d, depth):
    """The iridescent path on the ground: lanes of rainbow dots flowing out of the
    tunnel and fanning toward the eye, with loose sparks. Returns (dots, glow on the ground)."""
    fwd, right = cl_axis()
    dz = d[..., 2]
    down = dz < -1e-3
    t = EYE / np.maximum(-dz, 1e-3)
    P = d * t[..., None]
    Xa = P @ right
    Ya = P @ fwd
    off = Xa - cl_path_x(Ya)
    vis = (down & (np.abs(t - depth) < 0.06 * t + 0.05) & (Ya > 0)).astype(np.float32)
    pix = math.radians(160.0 / w)
    foot_x = pix * t
    foot_y = pix * t / np.maximum(-dz, 0.02)
    out = np.zeros((h, w, 3), np.float32)
    # lanes: K dotted lines across the path, wider apart near the eye, gently waving
    K = 15
    lane_w = 0.075 + 0.11 * np.exp(-Ya / 4.0)
    wave = 0.06 * np.sin(Ya * 0.55) + 0.03 * np.sin(Ya * 1.7 + 1.3)
    u = (off - wave) / lane_w
    ci = np.round(u)
    inside = (np.abs(ci) <= (K - 1) / 2).astype(np.float32)
    sp = 0.13
    cj = np.round((Ya + 0.37 * ci) / sp)
    py = cj * sp - 0.37 * ci
    rad = 0.016
    ex = np.maximum(rad, foot_x * 0.7)
    ey = np.maximum(rad * 1.6, foot_y * 0.7)
    q = ((u - ci) * lane_w / ex) ** 2 + ((Ya - py) / ey) ** 2
    energy = (rad / ex) * (rad * 1.6 / ey)
    spot = np.exp(-q * 2.0) * energy
    # far off, the dots merge into a band: blend to their average brightness
    mean = (math.pi * rad * rad * 1.6 / 2.0) / (lane_w * sp)
    lod = smoothstep(0.4, 1.6, np.maximum(foot_x / lane_w, foot_y / sp))
    lum = spot * (1 - lod) + mean * lod
    hue = (ci / (K - 1) + 0.5) * 0.85 + 0.035 * Ya + 0.06 * np.sin(Ya * 0.3)
    flick = 0.55 + 0.45 * hash2(ci, cj, 3.0)
    out += hsv2rgb(hue % 1.0, 0.72, 1.0) * (lum * inside * flick)[..., None] * 1.6
    # loose sparks either side
    for layer, (cx, cy, rad2, stretch, amp) in enumerate(((0.09, 0.2, 0.011, 2.0, 0.8),
                                                          (0.05, 0.11, 0.007, 1.5, 0.6))):
        cI = np.floor(off / cx)
        cJ = np.floor(Ya / cy)
        r1 = hash2(cI, cJ, layer)
        r2 = hash2(cI + 17, cJ - 3, layer)
        r3 = hash2(cI - 5, cJ + 11, layer)
        px = (cI + 0.2 + 0.6 * r2) * cx
        pyy = (cJ + 0.2 + 0.6 * r3) * cy
        dens = np.exp(-(px / 1.4) ** 2) * 0.5
        present = (r1 < dens).astype(np.float32)
        ex2 = np.maximum(rad2, foot_x * 0.7)
        ey2 = np.maximum(rad2 * stretch, foot_y * 0.7)
        q2 = ((off - px) / ex2) ** 2 + ((Ya - pyy) / ey2) ** 2
        spot2 = np.exp(-q2 * 2.0) * (rad2 / ex2) * (rad2 * stretch / ey2)
        col = hsv2rgb((0.5 + 0.4 * np.clip(px, -1, 1) + 0.2 * r1) % 1.0, 0.7, 1.0)
        out += col * (spot2 * present * amp * (0.5 + r2))[..., None]
    fade = (1.0 - smoothstep(34.0, CL_PORTAL - 2, Ya)) * smoothstep(0.0, 0.6, Ya)
    out = out * (vis * fade)[..., None] * 2.0
    glow_ground = np.exp(-(off / 1.1) ** 2) * (vis * smoothstep(0.0, 1.0, Ya))
    hue_g = (np.clip(off / 1.1, -1, 1) * 0.5 + 0.5) * 0.85 + 0.035 * Ya
    halo = glow_ground[..., None] * (0.5 * hsv2rgb(hue_g % 1.0, 0.5, 1.0) + 0.5 * np.array([0.3, 0.26, 0.5])) * 0.06
    return out, halo


def cl_rim(h, w, d, depth):
    """Neon rainbow rims round the mouth of the light tunnel."""
    fwd, right = cl_axis()
    df = d @ fwd
    out = np.zeros((h, w, 3), np.float32)
    pix = math.radians(160.0 / w)
    for dist, sc_, amp in ((CL_PORTAL - 0.6, 1.0, 1.0), (CL_PORTAL - 4.0, 1.12, 0.55), (CL_PORTAL - 8.0, 1.25, 0.3)):
        t = dist / np.maximum(df, 1e-3)
        x = (d @ right) * t
        zr = EYE + d[..., 2] * t
        hw, hh = CL_PORTAL_W / 2 * sc_, CL_PORTAL_H * sc_
        top = hh - hw
        dist_arch = np.where(zr < top, np.abs(x) - hw, np.hypot(x, zr - top) - hw)
        # position along the outline (0 at the right foot, 1 at the left) for the hue
        ang = np.arctan2(zr - top, x)
        s_ = np.where(zr < top, np.where(x > 0, zr / top * 0.3, 1.0 - zr / top * 0.3), 0.3 + 0.4 * ang / math.pi)
        wdt = np.maximum(0.1, pix * t * 1.1)
        line = np.exp(-(dist_arch / wdt) ** 2) * (0.1 / wdt)
        ok = ((df > 0) & (zr > -0.2) & (depth > t - 2.5)).astype(np.float32)
        col = hsv2rgb((s_ * 0.9 + 0.95) % 1.0, 0.8, 1.0)
        out += col * (line * ok * amp)[..., None] * 6.0
    return out


def post_closet(rgb, z, seed: int):
    h, w = rgb.shape[:2]
    yaw, pitch, d = dirs(h, w)
    fwd, right = cl_axis()
    sky = ~np.isfinite(z) | (z > 1e9)
    zz = np.where(sky, 5000.0, z)
    # the light's direction and how close each pixel looks to it
    pc = fwd * CL_PORTAL + np.array([0, 0, CL_PORTAL_H * 0.45 - EYE])
    pdir = pc / np.linalg.norm(pc)
    cosang = np.clip(d @ pdir, -1, 1)
    ang = np.degrees(np.arccos(cosang))
    # height fog: thick low down, thinner up; lit violet-white toward the light
    Hf = 9.0
    rho = 1.0 / 34.0
    sp = d[..., 2]
    dist = np.minimum(zz, 400.0)
    with np.errstate(divide="ignore", invalid="ignore"):
        od = np.where(np.abs(sp) > 1e-3,
                      rho * Hf * np.exp(-EYE / Hf) * (1 - np.exp(-dist * sp / Hf)) / sp,
                      rho * np.exp(-EYE / Hf) * dist)
    T = np.exp(-np.clip(od, 0, 50))[..., None]
    glow = np.exp(-(ang / 4.5) ** 2) * 1.2 + np.exp(-(ang / 16.0) ** 2) * 0.45 + np.exp(-(ang / 40.0) ** 2) * 0.3 + 0.3
    fogc = np.array([0.12, 0.155, 0.25], np.float32)[None, None, :] * glow[..., None] + \
        np.array([0.5, 0.45, 0.75], np.float32) * (np.exp(-(ang / 2.0) ** 2) * 0.5)[..., None]
    src = rgb * 4.0
    src = src / (1.0 + np.maximum(luminance(src) - 4.0, 0)[..., None] / 4.0)  # tame the light's raw glare
    out = src * T + fogc * (1 - T)
    # the ground path and its glow
    path, halo = cl_path(h, w, d, zz)
    out = out + halo + path * 0.9 + cl_rim(h, w, d, zz)
    # rays from the light through the trunks
    bright = np.clip(luminance(out) - 0.6, 0, None)[..., None] * out / np.maximum(luminance(out)[..., None], 1e-4)
    small = resize(bright, w // 2, h // 2)
    cx, cy = to_px(math.degrees(math.atan2(pdir[0], pdir[1])), math.degrees(math.asin(pdir[2])), h // 2, w // 2)
    rays = radial_rays(small, float(cx), float(cy), length=0.85, steps=56, decay=0.975)
    out = out + resize(rays, w, h) * 0.55
    # the frames of dots
    frames = cl_frames(h, w, d, zz, seed)
    out = out + frames
    out = out + bloom(out, 1.0, ((2, 0.3), (8, 0.22), (30, 0.16), (90, 0.12)))
    # tone: a soft shoulder, a violet-teal grade
    disp = aces(out * 1.0)
    disp = disp ** np.array([1.0, 0.97, 0.92])
    disp = np.clip(disp, 0, 1)
    # glitch: a few horizontal slices shifted, with the channels torn apart
    r = np.random.RandomState(seed + 5)
    cxp, cyp = to_px(CL_AXIS, 0, h, w)
    disp = chroma_shift(disp, float(cxp), float(cyp), 0.0025)
    for _ in range(9):
        y0 = r.randint(0, h - 40)
        hh = r.randint(2, max(3, h // 60))
        sh = r.randint(-w // 80, w // 80)
        band = disp[y0:y0 + hh].copy()
        band[..., 0] = np.roll(band[..., 0], sh + r.randint(2, 6), axis=1)
        band[..., 2] = np.roll(band[..., 2], sh - r.randint(2, 6), axis=1)
        band[..., 1] = np.roll(band[..., 1], sh, axis=1)
        disp[y0:y0 + hh] = band
    # scanlines, very light
    rows = (np.arange(h) % 3 == 0).astype(np.float32)[:, None, None]
    disp = disp * (1.0 - 0.07 * rows)
    disp = disp + grain(disp.shape, seed, 0.5, 0.018, mono=0.3) * (0.3 + 0.7 * np.sqrt(np.clip(disp, 0, 1)))
    return np.clip(disp, 0, 1)


def world_closet(scale: float):
    samples = int(arg("samples", "64"))
    sc = setup_scene(samples, scale, 41)
    build_closet_scene(sc, scale)
    rgb, z = passes(render_exr(sc, f"closet_s{scale:g}"))
    disp = post_closet(rgb, z, 41)
    return finish("closet", disp, scale, 41)


WORLDS["closet"] = world_closet


# ====================================================================== bath: the pastel grove

BATH_SUN = (-7.0, 6.0)    # yaw, pitch of the sun: low, between the trunks, left of where the duck sits
BATH_CENTRE = (0.0, -9.0)  # where the "lens" looks: the ghosts line up through here


def bath_sky(nt, d):
    """A hazy pastel sky: cream and gold round the sun, lavender-blue away from it."""
    sep = nd(nt, "ShaderNodeSeparateXYZ", {"Vector": d})
    z = sep.outputs["Z"]
    base = ramp(nt, z, [(-0.1, lin("#e8e0c8")), (0.0, lin("#f2e6cc")), (0.08, lin("#e6dcd8")),
                        (0.3, lin("#c8d0e6")), (1.0, lin("#a8b8e0"))])
    sd = view_dir(*BATH_SUN)
    dot = nd(nt, "ShaderNodeVectorMath", {0: d, 1: tuple(float(v) for v in sd)}, operation="DOT_PRODUCT").outputs["Value"]
    near = math_(nt, "POWER", math_(nt, "MAXIMUM", dot, 0.0), 6.0)
    c = mixc(nt, near, base, lin("#fff0c8"))
    core = math_(nt, "POWER", math_(nt, "MAXIMUM", dot, 0.0), 300.0)
    c = mixc(nt, 1.0, c, mixc(nt, core, (0, 0, 0), (6.0, 5.2, 3.8)), "ADD")
    return c


def build_bath_scene(sc):
    nz = Noise(401)
    rng = np.random.RandomState(402)
    # ------------------------------------------------------------ the meadow
    R, T = polar_grid(-100.0, 100.0, 0.3, 0.5, 6000.0, 1.01)
    X, Y = R * np.sin(T), R * np.cos(T)
    h = 0.6 * nz.fbm(X / 25.0, Y / 25.0, 4) * smoothstep(3, 25, R) + 0.04 * nz.fbm(X * 1.2, Y * 1.2, 3)
    h += 60.0 * (nz.fbm(X / 900.0 + 4, Y / 900.0, 4) * 0.5 + 0.5) * smoothstep(250, 1500, R)
    h -= 0.02 * R * smoothstep(80, 2000, R) * 0.0
    V = np.stack([X, Y, h], -1).reshape(-1, 3)
    np_mesh("Meadow", V, grid_faces(*R.shape), [grass_material_bath()], smooth=True)

    # ------------------------------------------------------------ the grove
    bark = bark_material_bath()
    P = Parts()
    tops = []
    trees = []
    # a few that frame the sun, then the grove round them, thinning out
    for yw, dist in ((-19.0, 8.5), (2.5, 10.0), (-31.0, 13.0), (14.0, 15.5), (-4.0, 21.0), (27.0, 11.5),
                     (-47.0, 9.5), (40.0, 18.0)):
        trees.append((yw, dist))
    for _ in range(140):
        yw = rng.uniform(-95, 95)
        dist = 9.0 + rng.exponential(28.0)
        if any(abs(yw - a) < 4 and abs(dist - b) < 3 for a, b in trees):
            continue
        trees.append((yw, dist))
    for (yw, dist) in trees:
        b = view_dir(yw, 0) * dist
        b[2] = 0.0
        hgt = rng.uniform(7.5, 11.0) * (1.0 + 0.1 * rng.normal())
        lean = rng.normal(0, 1, 2)
        lean = lean / np.linalg.norm(lean) * rng.uniform(0.12, 0.42)
        zs = np.linspace(-0.3, hgt, 12)
        s_ = zs / hgt
        bend = 0.4 * np.sin(s_ * np.pi * rng.uniform(0.6, 1.2)) * rng.uniform(-1, 1)
        pts = np.stack([b[0] + lean[0] * zs + bend, b[1] + lean[1] * zs, zs], -1)
        rad = rng.uniform(0.11, 0.2)
        radii = rad * (1.0 + 0.6 * np.exp(-np.clip(zs, 0, None) / 0.35)) * (1.0 - 0.55 * s_)
        v, f = trunk(pts, radii, 10 if dist < 30 else 6)
        P.add_np(v, f, bark)
        # branches up into the crown
        top = pts[-1]
        crowns = [top]
        for _ in range(rng.randint(2, 5)):
            z0 = hgt * rng.uniform(0.55, 0.85)
            k = int(np.argmin(np.abs(zs - z0)))
            p0 = pts[k]
            a = rng.uniform(0, 2 * np.pi)
            ln = rng.uniform(1.2, 2.6)
            p1 = p0 + np.array([math.cos(a) * ln * 0.8, math.sin(a) * ln * 0.8, ln * 0.9])
            v, f = trunk(np.linspace(p0, p1, 4), np.linspace(radii[k] * 0.55, 0.02, 4), 5)
            P.add_np(v, f, bark)
            crowns.append(p1)
        tops.append((crowns, dist))
    P.build("Trunks", smooth=True)

    # ------------------------------------------------------------ the crowns: pink blossom, mint leaves, cream
    mats = [leaf_material_bath("blossom", "#f2b6cc", "#ffd8e6"), leaf_material_bath("mint", "#a8d8a8", "#d8f0c0"),
            leaf_material_bath("cream", "#f6e8d0", "#fff4dc")]
    L = Parts()
    for crowns, dist in tops:
        for c in crowns:
            n = 1100 if dist < 40 else 320
            rad = rng.uniform(0.85, 1.45)
            pts = rng.normal(0, 1, (n, 3)) * np.array([rad, rad, rad * 0.55]) + c + np.array([0, 0, 0.4])
            sz = rng.uniform(0.1, 0.2, n)
            a = rng.uniform(0, 2 * np.pi, n)
            u = np.stack([np.cos(a), np.sin(a), rng.uniform(-0.6, 0.6, n)], -1)
            u /= np.linalg.norm(u, axis=1, keepdims=True)
            tilt = rng.normal(0, 1, (n, 3))
            w = np.cross(u, tilt)
            w /= np.linalg.norm(w, axis=1, keepdims=True) + 1e-9
            quads = np.stack([pts - u * sz[:, None], pts + w * sz[:, None] * 0.55, pts + u * sz[:, None],
                              pts - w * sz[:, None] * 0.55], 1)
            which = rng.choice(3, n, p=[0.5, 0.35, 0.15])
            for k in range(3):
                sel = which == k
                if sel.any():
                    m = int(sel.sum())
                    L.add_np(quads[sel].reshape(-1, 3), np.arange(m * 4).reshape(m, 4), mats[k])
    L.build("Crowns", smooth=False)
    print(f"[bath] {len(trees)} trees", flush=True)

    # ------------------------------------------------------------ light
    sky_world(sc, bath_sky, ambient=1.0)
    sun, sd = sun_lamp("Sun", BATH_SUN[0], BATH_SUN[1], 5.5, (1.0, 0.86, 0.66), 1.2)
    return sd


def grass_material_bath():
    m, nt = new_mat("grass_bath")
    tc = nd(nt, "ShaderNodeTexCoord").outputs["Object"]
    n1 = noise_tex(nt, tc, 0.18, 5, 0.6)
    n2 = noise_tex(nt, vmap(nt, tc, scale=(6.0, 6.0, 1.0)), 1.0, 4, 0.7)
    col = ramp(nt, n1, [(0.3, lin("#72ac44")), (0.5, lin("#96c454")), (0.7, lin("#bcd670"))])
    col = mixc(nt, math_(nt, "MULTIPLY", n2, 0.4), col, lin("#5e9a40"), "MIX")
    # specks of tiny flowers
    vor = nd(nt, "ShaderNodeTexVoronoi", {"Vector": tc, "Scale": 2.2, "Randomness": 1.0})
    speck = math_(nt, "LESS_THAN", vor.outputs["Distance"], 0.06)
    fl = mixc(nt, math_(nt, "GREATER_THAN", vor.outputs["Color"], 0.5), lin("#ffffff"), lin("#ffb0d0"))
    col = mixc(nt, math_(nt, "MULTIPLY", speck, 0.8), col, fl)
    b = principled(nt, col, 0.85, Normal=bump(nt, n2, 0.25, 0.1))
    b.inputs["Sheen Weight"].default_value = 0.35
    b.inputs["Sheen Tint"].default_value = (1.0, 0.95, 0.8, 1.0)
    output(nt, b)
    return m


def bark_material_bath():
    m, nt = new_mat("bark_bath")
    tc = nd(nt, "ShaderNodeTexCoord").outputs["Object"]
    v = vmap(nt, tc, scale=(4.0, 4.0, 0.5))
    n = noise_tex(nt, v, 3.0, 5, 0.6)
    col = ramp(nt, n, [(0.3, lin("#6e6058")), (0.55, lin("#9a8c80")), (0.8, lin("#c4b6a8"))])
    b = principled(nt, col, 0.8, Normal=bump(nt, n, 0.4, 0.05))
    output(nt, b)
    return m


def leaf_material_bath(name, front, glow):
    m, nt = new_mat(f"leaf_{name}")
    tc = nd(nt, "ShaderNodeTexCoord").outputs["Object"]
    n = noise_tex(nt, tc, 0.8, 3, 0.5)
    col = mixc(nt, math_(nt, "MULTIPLY", n, 0.5), lin(front), lin(glow))
    b = principled(nt, col, 0.9)
    b.inputs["Specular IOR Level"].default_value = 0.1
    t = nd(nt, "ShaderNodeBsdfTranslucent", {"Color": lin(glow)})
    mx = nd(nt, "ShaderNodeMixShader", {0: 0.45, 1: b, 2: t})
    output(nt, mx)
    return m


def post_bath(rgb, z, seed: int):
    h, w = rgb.shape[:2]
    yaw, pitch, d = dirs(h, w)
    sky = ~np.isfinite(z) | (z > 1e9)
    zz = np.where(sky, 1e5, z)
    sd = view_dir(*BATH_SUN)
    ang = np.degrees(np.arccos(np.clip(d @ sd, -1, 1)))
    # a warm haze that thickens with distance; brighter toward the sun
    T = np.exp(-np.minimum(zz, 3000.0) / 95.0)[..., None]
    T = np.where(sky[..., None], 1.0, T)
    hazec = np.array([0.95, 0.88, 0.86], np.float32) * (0.78 + 1.0 * np.exp(-(ang / 16.0) ** 2))[..., None]
    out = rgb * T + hazec * (1 - T) * 0.85
    # the sun's glare and rays through the trunks
    sx, sy = to_px(*BATH_SUN, h, w)
    bright = np.clip(luminance(out) - 1.4, 0, None)[..., None] * np.array([1.0, 0.9, 0.75], np.float32)
    small = resize(bright, w // 2, h // 2)
    rays = radial_rays(small, float(sx) / 2, float(sy) / 2, length=0.9, steps=64, decay=0.975)
    out = out + resize(rays, w, h) * 2.2
    out = out + bloom(out, 1.1, ((3, 0.35), (14, 0.35), (50, 0.35), (140, 0.3)))
    veil = np.exp(-(ang / 6.0) ** 2) * 0.9 + np.exp(-(ang / 22.0) ** 2) * 0.12
    out = out + veil[..., None] * np.array([1.0, 0.88, 0.72], np.float32)
    # a starburst on the sun
    dx_, dy_ = (np.arange(w)[None, :] + 0.5 - sx), (np.arange(h)[:, None] + 0.5 - sy)
    theta = np.arctan2(dy_, dx_)
    rr = np.hypot(dx_, dy_) / (w / 160.0)  # degrees
    star = (np.abs(np.cos(theta * 3.0 + 0.3)) ** 60 + 0.6 * np.abs(np.cos(theta * 3.0 + 0.3 + np.pi / 6)) ** 90)
    out = out + (star * np.exp(-rr / 9.0) * 1.4)[..., None] * np.array([1.0, 0.92, 0.8], np.float32)
    # pastel tone: soft shoulder, lifted and tinted shadows, mint and rose
    disp = aces(out * 0.85)
    disp = saturate(disp, 1.45)
    lift = np.array([0.07, 0.05, 0.08], np.float32)
    disp = lift + disp * (1.0 - lift * 0.9)
    disp = disp ** np.array([0.98, 1.0, 1.03])
    disp = np.clip(disp, 0, 1)
    # lens ghosts on the line from the sun through the centre, laid over the picture like on film:
    # rose and gold discs and rings, a cool one behind the sun
    cx, cy = to_px(*BATH_CENTRE, h, w)
    for t, rad_deg, col, ring, soft in ((0.42, 2.0, (1.0, 0.78, 0.35), 0.0, 0.5),
                                        (0.85, 5.5, (1.0, 0.5, 0.68), 0.2, 0.2),
                                        (1.22, 3.2, (1.0, 0.82, 0.3), 0.0, 0.35),
                                        (1.65, 9.5, (1.0, 0.62, 0.8), 0.14, 0.14),
                                        (2.35, 15.0, (0.95, 0.68, 0.88), 0.0, 0.4),
                                        (-0.5, 2.6, (0.45, 0.8, 0.95), 0.0, 0.4)):
        gx = sx + (cx - sx) * t
        gy = sy + (cy - sy) * t
        a = ghost(h, w, gx, gy, rad_deg * (w / 160.0), np.ones(3) * 0.42, soft, ring, 0.06)
        # tint toward the ghost's colour (it shows on a bright picture), lifting it a little
        disp = disp * (1.0 - a) + np.clip(np.array(col) * (0.55 + 0.5 * disp), 0, 1) * a
    # airbrush: a little softness, then a fine coloured grain like a print
    disp = disp * 0.65 + blur(disp, 1.2 * w / 2560) * 0.35
    disp = disp + grain(disp.shape, seed, 0.45, 0.03, mono=0.25)
    return np.clip(disp, 0, 1)


def world_bath(scale: float):
    samples = int(arg("samples", "64"))
    sc = setup_scene(samples, scale, 51)
    build_bath_scene(sc)
    rgb, z = passes(render_exr(sc, f"bath_s{scale:g}"))
    disp = post_bath(rgb, z, 51)
    return finish("bath", disp, scale, 51)


WORLDS["bath"] = world_bath


# ====================================================================== main


def arg(name: str, default=None):
    for a in sys.argv:
        if a.startswith(f"--{name}="):
            return a.split("=", 1)[1]
    return default


def main() -> None:
    scale = float(arg("scale", "1.0"))
    if "--check" in sys.argv:
        check_mapping(scale)
        return
    only = arg("only")
    names = only.split(",") if only else list(WORLDS)
    for name in names:
        t0 = time.time()
        WORLDS[name](scale)
        print(f"[worlds] {name}: done in {time.time() - t0:.1f} s", flush=True)


if __name__ == "__main__":
    main()
