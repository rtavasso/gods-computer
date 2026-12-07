"""Helpers for the yard and its bought items (Birds universe).

Geometry is built from hand-written vertex lists with seeded randomness (no
bpy.ops modelling), so a rebuild gives the same files. Blender works Z up; the
glTF exporter turns that into three.js's Y up: Blender (x, y, z) -> glTF
(x, z, -y). Positions in the game's docs are glTF ones; `g2b` converts.

Textures are numpy arrays (sRGB, uint8) registered with `texture()`. The
exporter writes them as WebP, and `yard_pack.pack` re-encodes each one from
its array at the quality given here, and quantizes the vertex data.
"""

from __future__ import annotations

import math
import random

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

# ---------------------------------------------------------------- scene

TEXTURES: dict[str, tuple[np.ndarray, int]] = {}
_MATS: dict[str, bpy.types.Material] = {}
PACK_KEEP: list[str] = []  # node names whose meshes the packer leaves whole (see yard_pack)


def reset() -> None:
    """Start from an empty file."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _MATS.clear()
    TEXTURES.clear()
    PACK_KEEP.clear()


def rng(seed: int) -> random.Random:
    return random.Random(seed)


def g2b(p) -> Vector:
    """A glTF (Y up, -Z forward) point to Blender (Z up)."""
    return Vector((p[0], -p[2], p[1]))


def b2g(p) -> tuple[float, float, float]:
    return (p[0], p[2], -p[1])


# ---------------------------------------------------------------- textures and materials


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def texture(name: str, arr: np.ndarray, quality: int = 80) -> bpy.types.Image:
    """Register an sRGB uint8 image (rows from the top, RGB or RGBA) as a
    packed Blender image. The exported file gets it as WebP at `quality`
    (100 = lossless)."""
    arr = np.ascontiguousarray(arr)
    h, w, ch = arr.shape
    rgba = np.empty((h, w, 4), np.float32)
    rgba[..., :3] = arr[..., :3] / 255.0
    rgba[..., 3] = arr[..., 3] / 255.0 if ch == 4 else 1.0
    img = bpy.data.images.new(name, w, h, alpha=(ch == 4))
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(rgba[::-1].ravel())
    img.file_format = "PNG"
    img.pack()
    if ch == 4:
        img.alpha_mode = "STRAIGHT"
    TEXTURES[name] = (arr, quality)
    return img


def pbr(name: str, color=(1.0, 1.0, 1.0), tex: bpy.types.Image | None = None, rough: float = 0.85,
        metal: float = 0.0, clip: bool = False, alpha: float = 1.0, double: bool = False) -> bpy.types.Material:
    """A plain glTF PBR material. `color` is sRGB; with a texture it becomes
    the baseColorFactor (a tint). `clip` uses the texture's alpha as a mask
    (alphaMode MASK, double sided); `alpha` < 1 blends (alphaMode BLEND)."""
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    lin = (*[srgb_to_linear(c) for c in color], 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if tex is None:
        b.inputs["Base Color"].default_value = lin
    else:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = tex
        t.interpolation = "Linear"
        if any(abs(c - 1.0) > 1e-6 for c in color):
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs[7].default_value = lin
            nt.links.new(t.outputs["Color"], mix.inputs[6])
            nt.links.new(mix.outputs[2], b.inputs["Base Color"])
        else:
            nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
        if clip:
            g = nt.nodes.new("ShaderNodeMath")
            g.operation = "GREATER_THAN"
            g.inputs[1].default_value = 0.5
            nt.links.new(t.outputs["Alpha"], g.inputs[0])
            nt.links.new(g.outputs[0], b.inputs["Alpha"])
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
    m.use_backface_culling = not (clip or double or alpha < 1.0)
    _MATS[name] = m
    return m


# ---------------------------------------------------------------- geometry
# A part is (verts, faces, uvs-or-None). Faces are vertex-index tuples; uvs is
# one tuple of (u, v) per face corner.

Part = tuple


def box(sx, sy, sz, c=(0.0, 0.0, 0.0)) -> Part:
    x0, y0, z0 = c[0] - sx / 2, c[1] - sy / 2, c[2] - sz / 2
    x1, y1, z1 = x0 + sx, y0 + sy, z0 + sz
    v = [Vector(p) for p in [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
                             (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f, None


# copied from blender/common.py (shared file, not imported so this stays independent)
def rounded_box(x0, y0, z0, x1, y1, z1, r: float, seg: int = 2) -> Part:
    """A box with every edge and corner rounded to radius r, `seg` steps per
    45 degrees of each rounding. Vertices are shared, so it shades smooth."""
    h = ((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
    c = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    r = max(1e-4, min(r, *h))
    inner = tuple(max(0.0, a - r) for a in h)

    def samples(hh: float, ii: float) -> list[float]:
        pos = [ii + r * math.tan(math.pi / 4 * k / seg) for k in range(seg + 1)]
        pos[-1] = hh
        neg = [-p for p in reversed(pos)]
        return neg + pos[1:] if ii < 1e-6 else neg + pos

    S = [samples(h[a], inner[a]) for a in range(3)]
    n = [len(S[a]) for a in range(3)]
    index: dict[tuple[int, int, int], int] = {}
    verts: list[Vector] = []

    def vid(i: int, j: int, k: int) -> int:
        key = (i, j, k)
        if key not in index:
            q = (S[0][i], S[1][j], S[2][k])
            cl = tuple(max(-inner[a], min(inner[a], q[a])) for a in range(3))
            d = Vector(tuple(q[a] - cl[a] for a in range(3)))
            p = Vector(cl) + d.normalized() * r if d.length > 1e-9 else Vector(q)
            index[key] = len(verts)
            verts.append(p + Vector(c))
        return index[key]

    faces: list[tuple[int, ...]] = []
    nx, ny, nz = n
    for j in range(ny - 1):
        for k in range(nz - 1):
            faces.append((vid(0, j, k), vid(0, j, k + 1), vid(0, j + 1, k + 1), vid(0, j + 1, k)))
            faces.append((vid(nx - 1, j, k), vid(nx - 1, j + 1, k), vid(nx - 1, j + 1, k + 1), vid(nx - 1, j, k + 1)))
    for i in range(nx - 1):
        for k in range(nz - 1):
            faces.append((vid(i, 0, k), vid(i + 1, 0, k), vid(i + 1, 0, k + 1), vid(i, 0, k + 1)))
            faces.append((vid(i, ny - 1, k), vid(i, ny - 1, k + 1), vid(i + 1, ny - 1, k + 1), vid(i + 1, ny - 1, k)))
    for i in range(nx - 1):
        for j in range(ny - 1):
            faces.append((vid(i, j, 0), vid(i, j + 1, 0), vid(i + 1, j + 1, 0), vid(i + 1, j, 0)))
            faces.append((vid(i, j, nz - 1), vid(i + 1, j, nz - 1), vid(i + 1, j + 1, nz - 1), vid(i, j + 1, nz - 1)))
    return verts, faces, None


def board(p0, p1, w: float, t: float, up=(0, 0, 1), tile: float = 1.0, u0: float = 0.0, v0: float = 0.0) -> Part:
    """A plank from p0 to p1 (its length), `w` wide across `up`'s
    perpendicular, `t` thick along `up`. UVs run the grain (v) along the
    length, `tile` texture repeats per metre."""
    p0, p1 = Vector(p0), Vector(p1)
    ax = (p1 - p0)
    L = ax.length
    ax.normalize()
    upv = Vector(up)
    side = ax.cross(upv).normalized()
    nup = side.cross(ax).normalized()
    hw, ht = w / 2, t / 2
    corners = [(-hw, -ht), (hw, -ht), (hw, ht), (-hw, ht)]
    v: list[Vector] = []
    f: list[tuple[int, ...]] = []
    uv: list = []
    for end in (p0, p1):
        for a, b in corners:
            v.append(end + side * a + nup * b)
    # four long faces
    perim = [w, t, w, t]
    acc = 0.0
    for i in range(4):
        j = (i + 1) % 4
        f.append((i, j, 4 + j, 4 + i))
        ua, ub = u0 + acc * tile, u0 + (acc + perim[i]) * tile
        uv.append(((ua, v0), (ub, v0), (ub, v0 + L * tile), (ua, v0 + L * tile)))
        acc += perim[i]
    # end caps (end grain: use a small patch)
    f.append((3, 2, 1, 0))
    uv.append(((u0, v0), (u0 + w * tile, v0), (u0 + w * tile, v0 + t * tile), (u0, v0 + t * tile)))
    f.append((4, 5, 6, 7))
    uv.append(((u0, v0), (u0 + w * tile, v0), (u0 + w * tile, v0 + t * tile), (u0, v0 + t * tile)))
    return v, f, uv


def prism(n, r0, r1, h, c=(0.0, 0.0, 0.0), caps=True, phase=0.0, sx=1.0, sy=1.0) -> Part:
    cx, cy, cz = c
    v: list[Vector] = []
    for z, r in ((cz, r0), (cz + h, r1)):
        for i in range(n):
            a = phase + 2 * math.pi * i / n
            v.append(Vector((cx + math.cos(a) * r * sx, cy + math.sin(a) * r * sy, z)))
    f: list[tuple[int, ...]] = []
    for i in range(n):
        j = (i + 1) % n
        f.append((i, j, n + j, n + i))
    if caps:
        if r0 > 1e-6:
            f.append(tuple(reversed(range(n))))
        if r1 > 1e-6:
            f.append(tuple(range(n, 2 * n)))
    return v, f, None


def lathe(profile, n: int, c=(0.0, 0.0, 0.0), uv_scale: tuple[float, float] | None = None,
          phase: float = 0.0, close_top=False, close_bottom=False, wobble=None) -> Part:
    """Revolve a profile [(r, z), ...] (bottom to top) around Z. With uv_scale
    (repeats around, repeats per metre along the profile) the faces get
    UVs. `wobble(a, z)` can scale the radius for a hand-made look."""
    cx, cy, cz = c
    cols = n + 1
    v: list[Vector] = []
    s_along = [0.0]
    for k in range(1, len(profile)):
        (r0, z0), (r1, z1) = profile[k - 1], profile[k]
        s_along.append(s_along[-1] + math.hypot(r1 - r0, z1 - z0))
    for (r, z) in profile:
        for i in range(cols):
            a = phase + 2 * math.pi * (i % n) / n
            rr = r * (wobble(a, z) if wobble else 1.0)
            v.append(Vector((cx + math.cos(a) * rr, cy + math.sin(a) * rr, cz + z)))
    f: list[tuple[int, ...]] = []
    uv: list = []
    for k in range(len(profile) - 1):
        for i in range(n):
            a0, a1 = k * cols + i, k * cols + i + 1
            b0, b1 = (k + 1) * cols + i, (k + 1) * cols + i + 1
            f.append((a0, a1, b1, b0))
            if uv_scale:
                ru, rv = uv_scale
                uv.append(((i / n * ru, s_along[k] * rv), ((i + 1) / n * ru, s_along[k] * rv),
                           ((i + 1) / n * ru, s_along[k + 1] * rv), (i / n * ru, s_along[k + 1] * rv)))
    # weld the seam column: replace references to the duplicate column (i = n)
    # only when no UVs (UV seams need the split)
    if not uv_scale:
        remap = {k * cols + n: k * cols for k in range(len(profile))}
        f = [tuple(remap.get(i, i) for i in face) for face in f]
    if close_bottom and profile[0][0] > 1e-6:
        ci = len(v)
        v.append(Vector((cx, cy, cz + profile[0][1])))
        for i in range(n):
            f.append((ci, i + 1, i))
            if uv_scale:
                uv.append(((0.5, 0.5), (0.5 + 0.5 * math.cos(2 * math.pi * (i + 1) / n), 0.5 + 0.5 * math.sin(2 * math.pi * (i + 1) / n)),
                           (0.5 + 0.5 * math.cos(2 * math.pi * i / n), 0.5 + 0.5 * math.sin(2 * math.pi * i / n))))
    if close_top and profile[-1][0] > 1e-6:
        ci = len(v)
        v.append(Vector((cx, cy, cz + profile[-1][1])))
        base = (len(profile) - 1) * cols
        for i in range(n):
            f.append((ci, base + i, base + i + 1))
            if uv_scale:
                uv.append(((0.5, 0.5), (0.5 + 0.5 * math.cos(2 * math.pi * i / n), 0.5 + 0.5 * math.sin(2 * math.pi * i / n)),
                           (0.5 + 0.5 * math.cos(2 * math.pi * (i + 1) / n), 0.5 + 0.5 * math.sin(2 * math.pi * (i + 1) / n))))
    return v, f, (uv if uv_scale else None)


def sphere(nu, nv, r, c=(0.0, 0.0, 0.0), s=(1.0, 1.0, 1.0), disp=None, uv=False) -> Part:
    """A UV sphere with shared vertices (no seam unless uv). `disp(p)` scales
    each unit direction p (a Vector) for lumpy shapes."""
    cx, cy, cz = c
    v: list[Vector] = []
    rows: list[list[int]] = []
    cols = nu + 1 if uv else nu
    uvs: list[tuple[float, float]] = []
    for j in range(nv + 1):
        th = math.pi * j / nv
        z = -math.cos(th)
        rr = math.sin(th)
        if (j == 0 or j == nv) and not uv:
            d = Vector((0, 0, z))
            k = disp(d) if disp else 1.0
            v.append(Vector((cx, cy, cz + z * r * s[2] * k)))
            rows.append([len(v) - 1])
            continue
        row = []
        for i in range(cols):
            a = 2 * math.pi * (i % nu) / nu
            d = Vector((math.cos(a) * rr, math.sin(a) * rr, z))
            k = disp(d) if disp else 1.0
            v.append(Vector((cx + d.x * r * s[0] * k, cy + d.y * r * s[1] * k, cz + d.z * r * s[2] * k)))
            uvs.append((i / nu, j / nv))
            row.append(len(v) - 1)
        rows.append(row)
    f: list[tuple[int, ...]] = []
    fu: list = []
    for a, b in zip(rows, rows[1:]):
        if len(a) == 1:
            for i in range(nu):
                f.append((a[0], b[(i + 1) % nu], b[i]))
        elif len(b) == 1:
            for i in range(nu):
                f.append((a[i], a[(i + 1) % nu], b[0]))
        else:
            for i in range(nu):
                i1 = (i + 1) if uv else (i + 1) % nu
                f.append((a[i], a[i1], b[i1], b[i]))
                if uv:
                    fu.append((uvs[a[i]], uvs[a[i1]], uvs[b[i1]], uvs[b[i]]))
    return v, f, (fu if uv else None)


def tube(points, radii, n: int = 6, caps: bool = True, uv_tile: float | None = None,
         u_rep: int = 1, v0: float = 0.0, twist: float = 0.0) -> Part:
    """A round tube along a polyline (one radius per point) with shared
    vertices so it shades smooth. With uv_tile (repeats per metre along it),
    u runs round it u_rep times and v along its length."""
    pts = [Vector(p) for p in points]
    if isinstance(radii, (int, float)):
        radii = [float(radii)] * len(pts)
    cols = n + 1 if uv_tile else n
    v: list[Vector] = []
    f: list[tuple[int, ...]] = []
    uv: list = []
    prev_x = None
    s = v0
    vs: list[float] = []
    for k, p in enumerate(pts):
        if k == 0:
            t = (pts[1] - pts[0]).normalized()
        elif k == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = ((pts[k + 1] - pts[k]).normalized() + (pts[k] - pts[k - 1]).normalized()).normalized()
        if k > 0:
            s += (pts[k] - pts[k - 1]).length
        vs.append(s)
        ref = prev_x if prev_x is not None else (Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0)))
        x = (ref - t * ref.dot(t)).normalized()
        y = t.cross(x)
        prev_x = x
        for i in range(cols):
            a = 2 * math.pi * (i % n) / n + twist * k
            v.append(p + (x * math.cos(a) + y * math.sin(a)) * radii[k])
    for k in range(len(pts) - 1):
        for i in range(n):
            i1 = i + 1 if uv_tile else (i + 1) % n
            f.append((k * cols + i, k * cols + i1, (k + 1) * cols + i1, (k + 1) * cols + i))
            if uv_tile:
                uv.append(((i / n * u_rep, vs[k] * uv_tile), ((i + 1) / n * u_rep, vs[k] * uv_tile),
                           ((i + 1) / n * u_rep, vs[k + 1] * uv_tile), (i / n * u_rep, vs[k + 1] * uv_tile)))
    if caps:
        for idx, (k0, rev) in enumerate(((0, True), (len(pts) - 1, False))):
            if radii[k0] <= 1e-6:
                continue
            ring = [k0 * cols + i for i in range(n)]
            f.append(tuple(reversed(ring)) if rev else tuple(ring))
            if uv_tile:
                cu = [(0.5 + 0.5 * math.cos(2 * math.pi * i / n), 0.5 + 0.5 * math.sin(2 * math.pi * i / n)) for i in range(n)]
                cu = [(a * 0.3 + 0.1, b * 0.3 + 0.1) for a, b in cu]
                uv.append(tuple(reversed(cu)) if rev else tuple(cu))
    return v, f, (uv if uv_tile else None)


def quad(p0, p1, p2, p3, uv=((0, 0), (1, 0), (1, 1), (0, 1))) -> Part:
    return [Vector(p) for p in (p0, p1, p2, p3)], [(0, 1, 2, 3)], [tuple(uv)]


def grid(nu: int, nv: int, fn, uvfn=None) -> Part:
    """A grid surface: fn(i, j) -> point for i in 0..nu, j in 0..nv; uvfn(i, j)
    -> (u, v). Faces face along d/di x d/dj."""
    cols = nu + 1
    v = [Vector(fn(i, j)) for j in range(nv + 1) for i in range(cols)]
    f: list[tuple[int, ...]] = []
    uv: list = []
    for j in range(nv):
        for i in range(nu):
            f.append((j * cols + i, j * cols + i + 1, (j + 1) * cols + i + 1, (j + 1) * cols + i))
            if uvfn:
                uv.append((uvfn(i, j), uvfn(i + 1, j), uvfn(i + 1, j + 1), uvfn(i, j + 1)))
    return v, f, (uv if uvfn else None)


def merge(*parts: Part) -> Part:
    v: list[Vector] = []
    f: list[tuple[int, ...]] = []
    uvs: list = []
    has_uv = any(p[2] is not None for p in parts)
    for pv, pf, puv in parts:
        base = len(v)
        v.extend(pv)
        f.extend(tuple(base + i for i in face) for face in pf)
        if has_uv:
            uvs.extend(puv if puv is not None else [tuple((0.0, 0.0) for _ in face) for face in pf])
    return v, f, (uvs if has_uv else None)


def xform(part: Part, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0)) -> Part:
    v, f, uv = part
    m = Matrix.Translation(Vector(loc)) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1.0))
    return [m @ x for x in v], f, uv


def xmat(part: Part, m: Matrix) -> Part:
    v, f, uv = part
    return [m @ x for x in v], f, uv


def flip(part: Part) -> Part:
    v, f, uv = part
    return v, [tuple(reversed(x)) for x in f], ([tuple(reversed(u)) for u in uv] if uv else None)


def frame(origin, z_axis, y_hint=(0, 0, 1)) -> Matrix:
    """A 4x4 placing local +Z along z_axis (with local +Y near y_hint)."""
    z = Vector(z_axis).normalized()
    yh = Vector(y_hint)
    if abs(z.dot(yh.normalized())) > 0.99:
        yh = Vector((1, 0, 0)) if abs(z.x) < 0.9 else Vector((0, 1, 0))
    x = yh.cross(z).normalized()
    y = z.cross(x)
    m = Matrix.Identity(4)
    for r in range(3):
        m[r][0], m[r][1], m[r][2], m[r][3] = x[r], y[r], z[r], origin[r]
    return m


class MeshBuilder:
    """Accumulates parts with a material each, then builds one object."""

    def __init__(self) -> None:
        self.verts: list[Vector] = []
        self.faces: list[tuple[int, ...]] = []
        self.face_mat: list[int] = []
        self.face_uv: list = []
        self.face_smooth: list[bool] = []
        self.mats: list[bpy.types.Material] = []

    def add(self, part: Part, material, uv_scale: float | None = None, smooth: bool = True) -> "MeshBuilder":
        v, f, uv = part
        if material not in self.mats:
            self.mats.append(material)
        mi = self.mats.index(material)
        base = len(self.verts)
        self.verts.extend(v)
        for k, face in enumerate(f):
            self.faces.append(tuple(base + i for i in face))
            self.face_mat.append(mi)
            if uv is not None:
                self.face_uv.append(uv[k])
            elif uv_scale is not None:
                self.face_uv.append(box_uv([v[i] for i in face], uv_scale))
            else:
                self.face_uv.append(None)
            self.face_smooth.append(bool(smooth))
        return self

    def tris(self) -> int:
        return sum(len(f) - 2 for f in self.faces)

    def build(self, name: str, parent=None, loc=(0.0, 0.0, 0.0), sharp_angle: float | None = None):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        layer = me.uv_layers.new(name="UVMap")
        li = 0
        for poly, uv in zip(me.polygons, self.face_uv):
            for k in range(poly.loop_total):
                layer.data[li].uv = uv[k] if uv is not None else (0.0, 0.0)
                li += 1
        for m in self.mats:
            me.materials.append(m)
        me.polygons.foreach_set("material_index", self.face_mat)
        me.polygons.foreach_set("use_smooth", self.face_smooth)
        me.validate()
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        if parent is not None:
            ob.parent = parent
        ob.location = loc
        return ob


def box_uv(pts, s: float):
    n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
    ax = max(range(3), key=lambda i: abs(n[i]))
    out = []
    for p in pts:
        if ax == 0:
            out.append((p.y * s, p.z * s))
        elif ax == 1:
            out.append((p.x * s, p.z * s))
        else:
            out.append((p.x * s, p.y * s))
    return tuple(out)


def empty(name: str, loc=(0.0, 0.0, 0.0), parent=None):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = "ARROWS"
    ob.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    ob.location = loc
    return ob


def oriented_empty(name: str, pos, up=(0, 0, 1), face=(0, -1, 0)):
    """An empty at Blender point `pos` whose glTF local +Y is `up` and glTF
    local +Z is `face` (both Blender vectors). glTF +Y is Blender +Z and
    glTF +Z is Blender -Y, so the Blender basis is (X, -face, up)."""
    upv = Vector(up).normalized()
    fv = Vector(face)
    fv = (fv - upv * fv.dot(upv)).normalized()
    yb = -fv
    zb = upv
    xb = yb.cross(zb).normalized()
    m = Matrix.Identity(4)
    for r in range(3):
        m[r][0], m[r][1], m[r][2], m[r][3] = xb[r], yb[r], zb[r], pos[r]
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = "ARROWS"
    ob.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(ob)
    ob.matrix_world = m
    return ob


def count_tris() -> int:
    n = 0
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            n += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    return n


# ---------------------------------------------------------------- export


def export_glb(path: str) -> None:
    """Export every object in the scene to one binary glTF, then shrink it
    (see yard_pack)."""
    import yard_pack
    for ob in bpy.context.scene.objects:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="NONE",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_extras=False,
        export_image_format="WEBP",
        export_image_quality=90,
    )
    yard_pack.pack(path, TEXTURES, tuple(PACK_KEEP))
