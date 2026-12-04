"""Shared helpers for the headless Blender asset scripts.

Everything is built from hand-written vertex lists (no bpy.ops modelling
operators), so a rebuild gives the same files byte for byte. Blender works
Z-up; the glTF exporter turns that into three.js's Y-up (x, y, z) -> (x, z, -y).
"""

from __future__ import annotations

import math
import random

import bpy
from mathutils import Euler, Matrix, Vector

# ---------------------------------------------------------------- scene


def reset() -> None:
    """Start from an empty file."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _MATS.clear()


def rng(seed: int) -> random.Random:
    return random.Random(seed)


# ---------------------------------------------------------------- materials

_MATS: dict[str, bpy.types.Material] = {}


def mat(name: str, rgb: tuple[float, float, float], emit: float = 0.0,
        alpha: float = 1.0, tex: bpy.types.Image | None = None) -> bpy.types.Material:
    """A flat material. Colours are given in sRGB (as picked by eye) and stored
    linear, which is what glTF wants. `emit` > 0 makes it glow in its own
    colour; three.js renders those unlit. Names starting with 'glow_' are
    treated as unlit by the game as well."""
    key = name
    if key in _MATS:
        return _MATS[key]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True  # deprecated in 5.x (always on), harmless
    except Exception:
        pass
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    lin = tuple(srgb_to_linear(c) for c in rgb)
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Metallic"].default_value = 0.0
    if emit > 0:
        bsdf.inputs["Emission Color"].default_value = (*lin, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
        try:
            m.blend_method = "BLEND"
        except Exception:
            pass
    if tex is not None:
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = tex
        node.interpolation = "Closest"
        nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
        if emit > 0:
            nt.links.new(node.outputs["Color"], bsdf.inputs["Emission Color"])
    _MATS[key] = m
    return m


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def image(name: str, w: int, h: int, pixels: list[tuple[float, float, float]]) -> bpy.types.Image:
    """A tiny packed texture. `pixels` are sRGB rows from the TOP row down
    (as you would draw them); Blender stores rows bottom-up."""
    img = bpy.data.images.new(name, w, h, alpha=False)
    flat: list[float] = []
    for row in range(h - 1, -1, -1):
        for col in range(w):
            r, g, b = pixels[row * w + col]
            flat.extend((r, g, b, 1.0))
    img.pixels.foreach_set(flat)
    img.file_format = "PNG"
    img.pack()
    return img


def hexrgb(h: str) -> tuple[float, float, float]:
    h = h.lstrip("#")
    return (int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255)


# ---------------------------------------------------------------- geometry
# A part is (verts, faces, uvs-or-None). Faces are vertex-index tuples.

Part = tuple[list[Vector], list[tuple[int, ...]], "list[tuple[tuple[float, float], ...]] | None"]


def box(sx: float, sy: float, sz: float, c=(0.0, 0.0, 0.0)) -> Part:
    x0, y0, z0 = c[0] - sx / 2, c[1] - sy / 2, c[2] - sz / 2
    x1, y1, z1 = x0 + sx, y0 + sy, z0 + sz
    v = [Vector(p) for p in [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
                             (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f, None


def box_minmax(x0, y0, z0, x1, y1, z1) -> Part:
    return box(x1 - x0, y1 - y0, z1 - z0, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))


def frustum(w0, d0, w1, d1, h, c=(0.0, 0.0, 0.0), dy1: float = 0.0) -> Part:
    """A box tapering from a w0 x d0 bottom to a w1 x d1 top (Z up),
    top shifted by dy1 along Y."""
    cx, cy, cz = c
    v = [Vector(p) for p in [
        (cx - w0 / 2, cy - d0 / 2, cz), (cx + w0 / 2, cy - d0 / 2, cz),
        (cx + w0 / 2, cy + d0 / 2, cz), (cx - w0 / 2, cy + d0 / 2, cz),
        (cx - w1 / 2, cy + dy1 - d1 / 2, cz + h), (cx + w1 / 2, cy + dy1 - d1 / 2, cz + h),
        (cx + w1 / 2, cy + dy1 + d1 / 2, cz + h), (cx - w1 / 2, cy + dy1 + d1 / 2, cz + h)]]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f, None


def prism(n: int, r0: float, r1: float, h: float, c=(0.0, 0.0, 0.0), caps=True,
          phase: float = 0.0, sx: float = 1.0, sy: float = 1.0) -> Part:
    """An n-sided cylinder/cone along +Z from c."""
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


def segment(p0, p1, r0: float, r1: float, n: int = 6) -> Part:
    """A tapered prism from point p0 to point p1."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    ln = d.length
    v, f, _ = prism(n, r0, r1, ln, phase=math.pi / n)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return [q @ x + p0 for x in v], f, None


def sphere(nu: int, nv: int, r: float, c=(0.0, 0.0, 0.0), s=(1.0, 1.0, 1.0),
           zmin: float = -1.0, zmax: float = 1.0) -> Part:
    """A low-poly UV sphere, optionally cut to a band of rings between
    zmin and zmax (in -1..1 of the radius, along Z)."""
    cx, cy, cz = c
    rings: list[float] = []
    for j in range(nv + 1):
        z = -math.cos(math.pi * j / nv)
        rings.append(z)
    rings = [z for z in rings if zmin - 1e-6 <= z <= zmax + 1e-6]
    v: list[Vector] = []
    f: list[tuple[int, ...]] = []
    rows: list[list[int]] = []
    for z in rings:
        rr = math.sqrt(max(0.0, 1 - z * z))
        if rr < 1e-6:
            v.append(Vector((cx, cy, cz + z * r * s[2])))
            rows.append([len(v) - 1])
            continue
        row = []
        for i in range(nu):
            a = 2 * math.pi * i / nu
            v.append(Vector((cx + math.cos(a) * rr * r * s[0], cy + math.sin(a) * rr * r * s[1], cz + z * r * s[2])))
            row.append(len(v) - 1)
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        if len(a) == 1:
            for i in range(nu):
                f.append((a[0], b[(i + 1) % nu], b[i]))
        elif len(b) == 1:
            for i in range(nu):
                f.append((a[i], a[(i + 1) % nu], b[0]))
        else:
            for i in range(nu):
                f.append((a[i], a[(i + 1) % nu], b[(i + 1) % nu], b[i]))
    # cap an open cut
    if rows and len(rows[0]) > 1:
        f.append(tuple(reversed(rows[0])))
    if rows and len(rows[-1]) > 1:
        f.append(tuple(rows[-1]))
    return v, f, None


def torus(R: float, r: float, nu: int = 16, nv: int = 5, c=(0.0, 0.0, 0.0)) -> Part:
    """A torus in the XY plane (axis Z)."""
    v: list[Vector] = []
    f: list[tuple[int, ...]] = []
    for i in range(nu):
        a = 2 * math.pi * i / nu
        for j in range(nv):
            b = 2 * math.pi * j / nv
            rr = R + r * math.cos(b)
            v.append(Vector((c[0] + rr * math.cos(a), c[1] + rr * math.sin(a), c[2] + r * math.sin(b))))
    for i in range(nu):
        for j in range(nv):
            a0 = i * nv + j
            a1 = ((i + 1) % nu) * nv + j
            b1 = ((i + 1) % nu) * nv + (j + 1) % nv
            b0 = i * nv + (j + 1) % nv
            f.append((a0, a1, b1, b0))
    return v, f, None


def disc(n: int, r: float, c=(0.0, 0.0, 0.0), uv=False) -> Part:
    """A flat n-gon in the XY plane facing +Z."""
    v = [Vector((c[0] + math.cos(2 * math.pi * i / n) * r, c[1] + math.sin(2 * math.pi * i / n) * r, c[2]))
         for i in range(n)]
    f = [tuple(range(n))]
    uvs = None
    if uv:
        uvs = [tuple((0.5 + 0.5 * math.cos(2 * math.pi * i / n), 0.5 + 0.5 * math.sin(2 * math.pi * i / n))
                     for i in range(n))]
    return v, f, uvs


def quad(p0, p1, p2, p3, uv=None) -> Part:
    """One face from four corners (counter-clockwise seen from the front)."""
    v = [Vector(p) for p in (p0, p1, p2, p3)]
    return v, [(0, 1, 2, 3)], ([tuple(uv)] if uv else None)


def tri(p0, p1, p2) -> Part:
    return [Vector(p0), Vector(p1), Vector(p2)], [(0, 1, 2)], None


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


def superellipsoid(nu: int, nv: int, s=(1.0, 1.0, 1.0), e1: float = 1.0, e2: float = 1.0,
                   c=(0.0, 0.0, 0.0)) -> Part:
    """A rounded blob: a sphere with exponents. e1 (along Z) and e2 (around Z)
    of 1 give an ellipsoid; smaller values square it off (pillows, cushions)."""

    def sp(x: float, e: float) -> float:
        return math.copysign(abs(x) ** e, x)

    v: list[Vector] = [Vector((c[0], c[1], c[2] - s[2]))]
    for j in range(1, nv):
        lat = -math.pi / 2 + math.pi * j / nv
        for i in range(nu):
            lon = 2 * math.pi * i / nu
            v.append(Vector((c[0] + s[0] * sp(math.cos(lat), e1) * sp(math.cos(lon), e2),
                             c[1] + s[1] * sp(math.cos(lat), e1) * sp(math.sin(lon), e2),
                             c[2] + s[2] * sp(math.sin(lat), e1))))
    v.append(Vector((c[0], c[1], c[2] + s[2])))
    top = len(v) - 1
    f: list[tuple[int, ...]] = []
    for i in range(nu):
        f.append((0, 1 + (i + 1) % nu, 1 + i))
    for j in range(nv - 2):
        a, b = 1 + j * nu, 1 + (j + 1) * nu
        for i in range(nu):
            i1 = (i + 1) % nu
            f.append((a + i, a + i1, b + i1, b + i))
    last = 1 + (nv - 2) * nu
    for i in range(nu):
        f.append((last + i, last + (i + 1) % nu, top))
    return v, f, None


def surface(nu: int, nv: int, fn, closed_u: bool = False, uv: bool = False) -> Part:
    """A grid surface: fn(i, j) gives the point for i in 0..nu, j in 0..nv
    (with closed_u, i = nu wraps to 0). Faces face along d/di x d/dj.
    With uv, faces get (i / nu, j / nv) texture coordinates."""
    cols = nu if closed_u else nu + 1
    v = [Vector(fn(i, j)) for j in range(nv + 1) for i in range(cols)]
    f: list[tuple[int, ...]] = []
    uvs: list[tuple[tuple[float, float], ...]] = []
    for j in range(nv):
        for i in range(nu):
            i1 = (i + 1) % cols
            f.append((j * cols + i, j * cols + i1, (j + 1) * cols + i1, (j + 1) * cols + i))
            if uv:
                uvs.append(((i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)))
    return v, f, (uvs if uv else None)


def tube(points, radii, n: int = 6, caps: bool = True) -> Part:
    """A round tube along a polyline (one radius per point), with shared
    vertices so it can shade smooth: stems, vines, rods, cords."""
    pts = [Vector(p) for p in points]
    if isinstance(radii, (int, float)):
        radii = [float(radii)] * len(pts)
    v: list[Vector] = []
    f: list[tuple[int, ...]] = []
    prev_x = None
    for k, p in enumerate(pts):
        if k == 0:
            t = (pts[1] - pts[0]).normalized()
        elif k == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = ((pts[k + 1] - pts[k]).normalized() + (pts[k] - pts[k - 1]).normalized()).normalized()
        ref = prev_x if prev_x is not None else (Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0)))
        x = (ref - t * ref.dot(t)).normalized()
        y = t.cross(x)
        prev_x = x
        for i in range(n):
            a = 2 * math.pi * i / n
            v.append(p + (x * math.cos(a) + y * math.sin(a)) * radii[k])
    for k in range(len(pts) - 1):
        for i in range(n):
            i1 = (i + 1) % n
            f.append((k * n + i, k * n + i1, (k + 1) * n + i1, (k + 1) * n + i))
    if caps:
        if radii[0] > 1e-6:
            f.append(tuple(reversed(range(n))))
        if radii[-1] > 1e-6:
            last = (len(pts) - 1) * n
            f.append(tuple(range(last, last + n)))
    return v, f, None


def merge(*parts: Part) -> Part:
    """Several parts as one (no shared vertices between them)."""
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
    """Scale, then rotate (XYZ Euler, radians), then translate."""
    v, f, uv = part
    m = Matrix.Translation(Vector(loc)) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1.0))
    return [m @ x for x in v], f, uv


def flip(part: Part) -> Part:
    v, f, uv = part
    return v, [tuple(reversed(x)) for x in f], ([tuple(reversed(u)) for u in uv] if uv else None)


# ---------------------------------------------------------------- mesh builder


class MeshBuilder:
    """Accumulates parts with a material each, then builds one object."""

    def __init__(self) -> None:
        self.verts: list[Vector] = []
        self.faces: list[tuple[int, ...]] = []
        self.face_mat: list[int] = []
        self.face_uv: list[tuple[tuple[float, float], ...] | None] = []
        self.face_smooth: list[bool] = []
        self.mats: list[bpy.types.Material] = []

    def add(self, part: Part, material: bpy.types.Material, uv_scale: float | None = None,
            smooth: bool | None = None) -> "MeshBuilder":
        """Add a part. With uv_scale, faces get box-projected UVs
        (uv_scale texture repeats per metre). Faces are flat-shaded unless
        `smooth` is True; left as None, a material named soft_* or clean_*
        makes them smooth (the game shades those smooth too)."""
        if smooth is None:
            smooth = is_smooth_material(material)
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
                self.face_uv.append(_box_uv([v[i] for i in face], uv_scale))
            else:
                self.face_uv.append(None)
            self.face_smooth.append(bool(smooth))
        return self

    def build(self, name: str, parent: bpy.types.Object | None = None,
              loc=(0.0, 0.0, 0.0)) -> bpy.types.Object:
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        if any(u is not None for u in self.face_uv):
            layer = me.uv_layers.new(name="UVMap")
            li = 0
            for poly, uv in zip(me.polygons, self.face_uv):
                for k in range(poly.loop_total):
                    layer.data[li].uv = uv[k] if uv is not None else (0.0, 0.0)
                    li += 1
        for m in self.mats:
            me.materials.append(m)
        me.polygons.foreach_set("material_index", self.face_mat)
        for p, sm in zip(me.polygons, self.face_smooth):
            p.use_smooth = sm
        me.validate()
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        if parent is not None:
            ob.parent = parent
            ob.matrix_parent_inverse = Matrix.Identity(4)
        ob.location = loc
        return ob


def _box_uv(pts: list[Vector], s: float) -> tuple[tuple[float, float], ...]:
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


def solid(name: str, part: Part, material: bpy.types.Material, parent=None, loc=(0.0, 0.0, 0.0),
          uv_scale: float | None = None, smooth: bool | None = None) -> bpy.types.Object:
    return MeshBuilder().add(part, material, uv_scale, smooth).build(name, parent, loc)


def is_smooth_material(material: bpy.types.Material) -> bool:
    """soft_* and clean_* materials are shaded smooth in the game (see MeshBuilder.add)."""
    return material.name.startswith(("soft_", "clean_"))


def empty(name: str, parent=None, loc=(0.0, 0.0, 0.0)) -> bpy.types.Object:
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
        ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.location = loc
    return ob


# ---------------------------------------------------------------- export


def export_glb(path: str) -> None:
    """Export every object in the scene to one binary glTF."""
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
        export_vertex_color="ACTIVE",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_extras=True,
        export_image_format="AUTO",
    )
