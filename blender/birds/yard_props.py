"""The sponsor props (Birds universe): sponsor-props.glb.

Three objects a deal can put in the scene, each with a mesh named `Label`
(UV 0..1, the whole image) that the game letters with the sponsor's brand on
a 512 x 256 canvas (scene/world.ts), and its origin where it rests:

- `Watch`: a cheap fitness band for the left wrist, worn face in on the palm
  side so the player can read it over the seed. Its origin and axes are the
  hand's `Wrist` empty (hand-left.glb): +Y out of the palm side, +Z along the
  forearm toward the hand. The band is fitted to the forearm there, so
  rebuild this file after the hand changes.
- `Can`: an energy drink, 12 oz (12.2 cm tall, 6.6 cm across), origin at the
  bottom centre, its label facing +Z.
- `SeedBag`: a small kraft-paper stand-up bag (14 x 8 x 20 cm) with a folded
  top and a tin tie, origin at the bottom centre, its label facing +Z.

Each label's image reads upright to a viewer facing it (for the watch: the
player, looking down the forearm at the palm side), u to the right and v
down, as the canvas draws it (flipY false). The labels ship with a plain
printed placeholder in the game's colours; the canvas replaces it.

Geometry is computed (seeded, no modelling operators) and positions are in
glTF axes here, turned into Blender's at the end (yard_lib.g2b).
"""

from __future__ import annotations

import math
import os

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import yard_lib as L
import yard_perches as YP

HAND = os.path.join(YP.MODELS, "hand-left.glb")
TAU = 2 * math.pi


# ---------------------------------------------------------------- helpers


def g2b_part(part: L.Part) -> L.Part:
    v, f, uv = part
    return [L.g2b(p) for p in v], f, uv


def gl_uv(u: float, v: float) -> tuple[float, float]:
    """A glTF texture coordinate (v down from the image's top) as Blender's (v up)."""
    return (u, 1.0 - v)


def smoothstep(e0: float, e1: float, x):
    t = np.clip((np.asarray(x, np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def value_noise(seed: int, shape: tuple[int, int], cells: tuple[int, int]) -> np.ndarray:
    """Smooth tiling noise in 0..1 (bicubic-ish interpolation of a random lattice)."""
    rng = np.random.default_rng(seed)
    h, w = shape
    ch, cw = cells
    lat = rng.random((ch, cw))
    y = np.arange(h) / h * ch
    x = np.arange(w) / w * cw
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    fy, fx = y - y0, x - x0
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a = lat[y0 % ch][:, x0 % cw]
    b = lat[y0 % ch][:, (x0 + 1) % cw]
    c = lat[(y0 + 1) % ch][:, x0 % cw]
    d = lat[(y0 + 1) % ch][:, (x0 + 1) % cw]
    top = a + (b - a) * fx[None, :]
    bot = c + (d - c) * fx[None, :]
    return top + (bot - top) * fy[:, None]


def rgb(hexs: str) -> np.ndarray:
    return np.array([int(hexs[i:i + 2], 16) for i in (1, 3, 5)], np.float64)


def label_placeholder(kind: str) -> np.ndarray:
    """256 x 128, the canvas label's colours and layout without the brand's letters."""
    h, w = 128, 256
    yy, xx = np.mgrid[0:h, 0:w]
    if kind == "can":
        t = (xx / w + yy / h) / 2
        img = rgb("#1d1d24")[None, None, :] * (1 - t[..., None]) + rgb("#2b2a3a")[None, None, :] * t[..., None]
        bar = (yy >= 89) & (yy < 94) & (xx >= 20) & (xx < 236)
        img[bar] = rgb("#c8f03a")
        # a lime lightning stroke where the name would be
        s = np.abs((xx - 128) * 0.5 + (yy - 52) * 0.9) < 3.5
        s &= np.abs(yy - 52) < 22
        img[s] = rgb("#c8f03a")
    else:
        n = value_noise(41 if kind == "watch" else 43, (h, w), (8, 16))
        img = rgb("#f3ecdc")[None, None, :] * (0.96 + 0.06 * n[..., None])
        band = (yy < 23) | (yy >= 105)
        img[band] = rgb("#b8452e")
        # a graphite rule where the brand would be
        img[(yy >= 66) & (yy < 70) & (xx >= 64) & (xx < 192)] = rgb("#3a3a40")
    return np.clip(img, 0, 255).astype(np.uint8)


# ---------------------------------------------------------------- the wrist, from the exported hand


class WristSection:
    """The forearm's section around the hand's Wrist empty, in that empty's frame (glTF axes, metres).

    Rays from outside find the skin at NT angles in NZ slices across the band; each slice is wrapped in its
    convex hull (a band spans the hollows between tendons) and smoothed. r(theta, z) is the hull's radius,
    theta from +X toward +Y (the palm side is theta = 90 degrees)."""

    NT = 144

    def __init__(self, path: str = HAND, z_half: float = 0.014, nz: int = 15) -> None:
        bpy.ops.import_scene.gltf(filepath=path)
        wrist = YP.world_nodes(YP.read_json(path))[0]["Wrist"]
        wi = np.linalg.inv(wrist)
        dg = bpy.context.evaluated_depsgraph_get()
        trees = {}
        for ob in list(bpy.context.scene.objects):
            if ob.type != "MESH":
                continue
            ev = ob.evaluated_get(dg)
            me = ev.to_mesh()
            m = np.array(ev.matrix_world)
            p = np.array([v.co[:] for v in me.vertices]) @ m[:3, :3].T + m[:3, 3]
            g = np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)
            loc = g @ wi[:3, :3].T + wi[:3, 3]
            polys = [tuple(pl.vertices) for pl in me.polygons]
            ev.to_mesh_clear()
            trees[ob.name.split(".")[0]] = BVHTree.FromPolygons([tuple(x) for x in loc], polys)
        skin = trees["HandSkin"]
        self.th = np.arange(self.NT) * TAU / self.NT
        self.zs = np.linspace(-z_half, z_half, nz)
        self.r = np.zeros((nz, self.NT))
        for k, z in enumerate(self.zs):
            raw = self._cast(skin, z)
            self.r[k] = self._hull(raw)
        for _ in range(2):
            self.r = 0.25 * np.roll(self.r, 1, 1) + 0.5 * self.r + 0.25 * np.roll(self.r, -1, 1)
        # remove the imported hand
        for ob in list(bpy.data.objects):
            bpy.data.objects.remove(ob, do_unlink=True)

    def _cast(self, tree: BVHTree, z: float, missing: float | None = None) -> np.ndarray:
        out = np.zeros(self.NT)
        for i, t in enumerate(self.th):
            c, s = math.cos(t), math.sin(t)
            hit = tree.ray_cast(Vector((0.09 * c, 0.09 * s, z)), Vector((-c, -s, 0.0)), 0.09)
            out[i] = (0.09 - hit[3]) if hit[0] is not None else np.nan
        bad = np.isnan(out)
        if bad.any():
            if missing is not None:
                out[bad] = missing
            else:
                good = np.where(~bad)[0]
                out[bad] = np.interp(np.where(bad)[0], good, out[good], period=self.NT)
        return out

    def _hull(self, r: np.ndarray) -> np.ndarray:
        """Each slice's convex hull, as a radius at each angle."""
        pts = np.stack([r * np.cos(self.th), r * np.sin(self.th)], 1)
        order = sorted(range(len(pts)), key=lambda i: (pts[i, 0], pts[i, 1]))

        def cross(o, a, b):
            return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

        lower: list[int] = []
        for i in order:
            while len(lower) >= 2 and cross(pts[lower[-2]], pts[lower[-1]], pts[i]) <= 0:
                lower.pop()
            lower.append(i)
        upper: list[int] = []
        for i in reversed(order):
            while len(upper) >= 2 and cross(pts[upper[-2]], pts[upper[-1]], pts[i]) <= 0:
                upper.pop()
            upper.append(i)
        hull = pts[lower[:-1] + upper[:-1]]
        out = np.zeros(self.NT)
        for k, t in enumerate(self.th):
            d = np.array([math.cos(t), math.sin(t)])
            best = 0.0
            for a, b in zip(hull, np.roll(hull, -1, 0)):
                e = b - a
                den = d[0] * (-e[1]) - d[1] * (-e[0])
                if abs(den) < 1e-12:
                    continue
                # solve s*d = a + u*e
                s = (a[0] * (-e[1]) - a[1] * (-e[0])) / den
                u = (d[0] * a[1] - d[1] * a[0]) / den
                if -1e-9 <= u <= 1 + 1e-9 and s > best:
                    best = s
            out[k] = best
        return out

    def radius(self, t: float, z: float) -> float:
        tt = (t % TAU) / TAU * self.NT
        i0 = int(math.floor(tt)) % self.NT
        i1 = (i0 + 1) % self.NT
        ft = tt - math.floor(tt)
        zz = float(np.clip((z - self.zs[0]) / (self.zs[-1] - self.zs[0]), 0, 1)) * (len(self.zs) - 1)
        k0 = min(int(zz), len(self.zs) - 2)
        fz = zz - k0
        r0 = self.r[k0, i0] * (1 - ft) + self.r[k0, i1] * ft
        r1 = self.r[k0 + 1, i0] * (1 - ft) + self.r[k0 + 1, i1] * ft
        return r0 * (1 - fz) + r1 * fz

    def point(self, t: float, z: float, off: float = 0.0) -> Vector:
        """On the hull at (theta, z), pushed `off` out along the section's normal."""
        r = self.radius(t, z)
        dr = (self.radius(t + 1e-3, z) - self.radius(t - 1e-3, z)) / 2e-3
        c, s = math.cos(t), math.sin(t)
        tx, ty = dr * c - r * s, dr * s + r * c
        n = math.hypot(tx, ty)
        return Vector((r * c + off * ty / n, r * s - off * tx / n, z))

    def arc_thetas(self, t0: float, half: float, n: int = 400) -> tuple[np.ndarray, np.ndarray]:
        """Angles around t0 and their signed arc length along the z = 0 hull (for laying out by length)."""
        ts = np.linspace(t0 - 1.2, t0 + 1.2, n)
        p = np.array([self.point(t, 0.0)[:2] for t in ts])
        s = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        s -= np.interp(t0, ts, s)
        assert s[0] < -half and s[-1] > half, "the arc is longer than the sampled span"
        return ts, s


# ---------------------------------------------------------------- the watch


BAND_HALF = 0.009      # the strap is 1.8 cm wide
BAND_T = 0.0024        # and 2.4 mm thick
GAP = 0.0004           # off the skin
POD_HALF = (0.021, 0.0105)   # the case: 4.2 cm around the wrist, 2.1 cm along it
POD_T = 0.0082
POD_FLAT = 0.86        # the case's top is flat out to this fraction of its superellipse, then rounds over
SCREEN_HALF = (0.016, 0.008)  # 3.2 x 1.6 cm (2:1, the canvas's shape)


def _rounded_rect_loop(w: float, t: float, rc: float, per_corner: int = 4) -> list[tuple[float, float]]:
    """A strap's section in (z, off), off out from the skin: the outer face from -w to +w, down the +w edge,
    the inner face back, up the -w edge, with rounded corners."""
    out: list[tuple[float, float]] = []
    for cz, co, a0, a1 in ((-w + rc, t - rc, 180, 90), (w - rc, t - rc, 90, 0),
                           (w - rc, rc, 0, -90), (-w + rc, rc, -90, -180)):
        for k in range(per_corner + 1):
            a = math.radians(a0 + (a1 - a0) * k / per_corner)
            out.append((cz + rc * math.cos(a), co + rc * math.sin(a)))
    return out


def build_watch(sec: WristSection) -> tuple[L.MeshBuilder, L.Part]:
    t_c = math.pi / 2
    ts, ss = sec.arc_thetas(t_c, POD_HALF[0])

    def theta_at(s: float) -> float:
        return float(np.interp(s, ss, ts))

    band_m = L.pbr("watch_band", color=(0.17, 0.18, 0.2), rough=0.72)
    case_m = L.pbr("watch_case", color=(0.08, 0.08, 0.09), rough=0.32)
    metal_m = L.pbr("watch_buckle", color=(0.72, 0.73, 0.75), rough=0.3, metal=0.6)
    mb = L.MeshBuilder()

    # the strap, all the way round, fitted to each slice of the forearm
    loop = _rounded_rect_loop(BAND_HALF, BAND_T, 0.0009, 2)
    nt = 72
    verts: list[Vector] = []
    for i in range(nt + 1):
        t = t_c + TAU * (i % nt) / nt
        for z, off in loop:
            verts.append(sec.point(t, z, GAP + off))
    cols = len(loop)
    faces = []
    for i in range(nt):
        for k in range(cols):
            k1 = (k + 1) % cols
            faces.append((i * cols + k, (i + 1) * cols + k, (i + 1) * cols + k1, i * cols + k1))
    mb.add(g2b_part((verts, faces, None)), band_m)

    # the case: a flat-topped pillow over the palm side, its sides diving into the strap and the skin
    na, nb = 40, 22
    A = np.sin(np.linspace(-1, 1, na + 1) * math.pi / 2)
    B = np.sin(np.linspace(-1, 1, nb + 1) * math.pi / 2)

    def case_off(a: float, b: float) -> float:
        q = (abs(a) ** 6 + abs(b) ** 6) ** (1 / 6)
        if q > 1.0:
            return -0.0015
        e = 1.0 if q <= POD_FLAT else math.sqrt(max(0.0, 1 - ((q - POD_FLAT) / (1 - POD_FLAT)) ** 2))
        return GAP + POD_T * e

    def case_pt(a: float, b: float, extra: float = 0.0) -> Vector:
        return sec.point(theta_at(a * POD_HALF[0]), b * POD_HALF[1], case_off(a, b) + extra)

    part = L.grid(na, nb, lambda i, j: case_pt(A[i], B[j]))
    mb.add(g2b_part(part), case_m)

    # a side button on the case's end toward the little finger (-X, the player's right)
    s_btn = POD_HALF[0] * 0.985
    base = sec.point(theta_at(s_btn), 0.0, GAP + POD_T * 0.5)
    tang = (sec.point(theta_at(s_btn + 1e-4), 0.0, GAP + POD_T * 0.5) - base).normalized()
    btn = L.tube([base - tang * 0.0004, base + tang * 0.0011], 0.0013, n=10)
    mb.add(g2b_part(btn), metal_m)

    # the buckle, on the back of the wrist: a rounded wire frame across the strap
    t_b = t_c + math.pi
    tb_s, sb_s = sec.arc_thetas(t_b, 0.01)
    half_s, half_z, rc = 0.0055, BAND_HALF + 0.0012, 0.0016
    path = []
    for cs, cz, a0 in ((half_s - rc, half_z - rc, 0), (-half_s + rc, half_z - rc, 90),
                       (-half_s + rc, -half_z + rc, 180), (half_s - rc, -half_z + rc, 270)):
        for k in range(5):
            a = math.radians(a0 + 90 * k / 4)
            s = cs + rc * math.cos(a)
            z = cz + rc * math.sin(a)
            path.append(sec.point(float(np.interp(s, sb_s, tb_s)), z, GAP + BAND_T + 0.0009))
    path.append(path[0])
    mb.add(g2b_part(L.tube(path, 0.00075, n=6, caps=False)), metal_m)
    # its tongue, along the strap
    tongue = [sec.point(float(np.interp(s, sb_s, tb_s)), 0.0, GAP + BAND_T + 0.0007) for s in (-half_s + 0.0008, half_s + 0.0016)]
    mb.add(g2b_part(L.tube(tongue, 0.00055, n=6)), metal_m)

    # the screen: the label, a hair above the case's flat top; u toward -X (the player's right), image top
    # toward the hand (+Z)
    ns_a, ns_b = 24, 12
    ka, kb = SCREEN_HALF[0] / POD_HALF[0], SCREEN_HALF[1] / POD_HALF[1]

    def scr(i: int, j: int) -> Vector:
        a = -ka + 2 * ka * i / ns_a
        b = -kb + 2 * kb * j / ns_b
        return case_pt(a, b, 0.00025)

    def scr_uv(i: int, j: int):
        return gl_uv(i / ns_a, 1.0 - j / ns_b)

    label = g2b_part(L.grid(ns_a, ns_b, scr, scr_uv))
    return mb, label


# ---------------------------------------------------------------- the can

CAN_R = 0.033
CAN_H = 0.122
CAN_N = 42
LABEL_SEGS = 24          # of CAN_N: 205.7 degrees round the front


def build_can() -> tuple[L.MeshBuilder, L.Part]:
    paint = L.pbr("can_paint", color=(0.12, 0.12, 0.15), rough=0.3, metal=0.35)
    alu = L.pbr("can_alu", color=(0.8, 0.81, 0.83), rough=0.26, metal=0.55)
    mb = L.MeshBuilder()
    # Blender axes here (Z up, -Y is glTF +Z, the front). The label is centred on -Y.
    step = TAU / CAN_N
    phase = -math.pi / 2 - LABEL_SEGS / 2 * step
    arc = CAN_R * LABEL_SEGS * step
    lh = arc / 2
    z0 = 0.054 - lh / 2
    z1 = z0 + lh
    # the bottom: a domed base on a stand ring, rising into the body
    bottom = [(0.0, 0.0105), (0.017, 0.0074), (0.0236, 0.0012), (0.0262, 0.0), (0.0292, 0.0022),
              (0.0318, 0.0076), (0.033, 0.0128)]
    body_lo = [(CAN_R, 0.0128), (CAN_R, z0)]
    body_hi = [(CAN_R, z1), (CAN_R, 0.1055)]
    top = [(CAN_R, 0.1055), (0.0322, 0.1095), (0.0302, 0.1142), (0.0283, 0.1176), (0.028, 0.1203),
           (0.0285, 0.122), (0.0276, 0.1225), (0.0268, 0.1205), (0.0262, 0.1178), (0.024, 0.1176), (0.0, 0.1176)]
    mb.add(L.lathe(bottom, CAN_N, phase=phase), alu)
    mb.add(L.lathe(body_lo, CAN_N, phase=phase), paint)
    mb.add(L.lathe(body_hi, CAN_N, phase=phase), paint)
    mb.add(L.lathe(top, CAN_N, phase=phase), alu)

    def ring(i: int, z: float) -> Vector:
        a = phase + TAU * (i % CAN_N) / CAN_N
        return Vector((math.cos(a) * CAN_R, math.sin(a) * CAN_R, z))

    nz = 6
    zs = [z0 + (z1 - z0) * j / nz for j in range(nz + 1)]
    # the painted back of the label band
    back = L.grid(CAN_N - LABEL_SEGS, nz, lambda i, j: ring(LABEL_SEGS + i, zs[j]))
    mb.add(back, paint)
    # the tab: a flat stadium with a finger hole, on a rivet at the lid's centre, ring end toward the back
    tab = _tab_part()
    mb.add(tab, alu)
    rivet = L.lathe([(0.0019, 0.1176), (0.0019, 0.1186), (0.0013, 0.1191), (0.0, 0.1192)], 14)
    mb.add(rivet, alu)
    # the mouth's score on the lid, a raised teardrop toward the front
    mouth = _mouth_part()
    mb.add(mouth, alu)
    # the label: u to the right of a viewer at the front (+X), image top at the top
    label = L.grid(LABEL_SEGS, nz, lambda i, j: ring(i, zs[j]),
                   lambda i, j: gl_uv(i / LABEL_SEGS, 1.0 - j / nz))
    return mb, label


def _stadium(cy: float, half_len: float, r: float, n: int) -> list[tuple[float, float]]:
    """A stadium along Y (centre cy), counter-clockwise from +X, n points."""
    pts = []
    for k in range(n):
        a = TAU * k / n
        x, y = math.cos(a), math.sin(a)
        pts.append((r * x, cy + y * r + math.copysign(half_len, y)))
    return pts


def _tab_part() -> L.Part:
    zt = 0.11785
    th = 0.0006
    n = 32
    outer = _stadium(0.0055, 0.0045, 0.0062, n)
    inner = _stadium(0.0088, 0.0016, 0.0031, n)
    v: list[Vector] = []
    for (x, y) in outer:
        v.append(Vector((x, y, zt + th)))
    for (x, y) in inner:
        v.append(Vector((x, y, zt + th)))
    for (x, y) in outer:
        v.append(Vector((x, y, zt)))
    for (x, y) in inner:
        v.append(Vector((x, y, zt)))
    f = []
    for k in range(n):
        k1 = (k + 1) % n
        f.append((k, k1, n + k1, n + k))                    # top, between the loops
        f.append((2 * n + k, 3 * n + k, 3 * n + k1, 2 * n + k1))  # underside
        f.append((2 * n + k, 2 * n + k1, k1, k))            # outer wall
        f.append((n + k, n + k1, 3 * n + k1, 3 * n + k))    # the hole's wall
    return v, f, None


def _mouth_part() -> L.Part:
    """The opening's scored panel: a low teardrop bump toward the front (-Y)."""
    n = 28
    zt = 0.1176
    pts = []
    for k in range(n):
        a = TAU * k / n
        x = 0.0085 * math.sin(a) * (0.75 + 0.25 * math.cos(a))
        y = -0.0115 + 0.0075 * math.cos(a)
        pts.append((x, y))
    cx = sum(p[0] for p in pts) / n
    cy = sum(p[1] for p in pts) / n
    v = [Vector((x, y, zt + 0.0002)) for x, y in pts] + [Vector((x, y, zt - 0.0002)) for x, y in pts]
    v.append(Vector((cx, cy, zt + 0.0004)))
    c = len(v) - 1
    f = []
    # the outline runs clockwise seen from above (sin first): the fan (c, k+1, k) faces up, the wall out
    for k in range(n):
        k1 = (k + 1) % n
        f.append((c, k1, k))
        f.append((k, k1, n + k1, n + k))
    return v, f, None


# ---------------------------------------------------------------- the seed bag

BAG_W, BAG_D, BAG_H = 0.14, 0.08, 0.2
BAG_LABEL = (0.12, 0.06, 0.077)  # width, height (2:1), centre height
FLAP = 0.034                     # the folded top's depth down the front


def bag_shape(z: float) -> tuple[float, float, float]:
    """The section's half width, half depth and superellipse exponent at height z."""
    t = z / BAG_H
    a = BAG_W / 2 * (1 + 0.025 * math.sin(math.pi * t) + 0.035 * float(smoothstep(0.7, 1.0, t)))
    b = BAG_D / 2 * (1 - 0.9 * float(smoothstep(0.5, 0.97, t))) + 0.0006
    n = 6.0 - 3.0 * float(smoothstep(0.45, 1.0, t))
    if z < 0.007:  # the rounded bottom edge
        k = math.sqrt(max(0.0, 1 - (1 - z / 0.007) ** 2))
        a *= 0.9 + 0.1 * k
        b *= 0.86 + 0.14 * k
    return a, b, n


def bag_dent(p: Vector) -> float:
    """Soft dents in the paper, by position (shared by the bag and its label)."""
    x, y, z = p
    return (0.0011 * math.sin(41 * x + 23 * z + 1.3) * math.sin(17 * z - 7 * x + 0.4) +
            0.0007 * math.sin(63 * z + 11 * x + 2.1) + 0.0005 * math.sin(90 * x - 38 * z + 0.7))


def bag_point(phi: float, z: float, off: float = 0.0) -> Vector:
    a, b, n = bag_shape(z)
    c, s = math.cos(phi), math.sin(phi)
    x = a * math.copysign(abs(c) ** (2 / n), c)
    y = b * math.copysign(abs(s) ** (2 / n), s)
    p = Vector((x, y, z))
    # the outward normal of the section (z ignored), from the implicit |x/a|^n + |y/b|^n = 1
    gx = math.copysign(abs(x / a) ** (n - 1), x) / a if x else 0.0
    gy = math.copysign(abs(y / b) ** (n - 1), y) / b if y else 0.0
    nrm = Vector((gx, gy, 0.0))
    nrm = nrm.normalized() if nrm.length > 1e-9 else Vector((c, s, 0.0))
    return p + nrm * (bag_dent(p) * float(smoothstep(0.0, 0.012, z)) + off)


def phi_for_x(x: float, z: float) -> float:
    """The front's (-Y) angle whose point has this x."""
    a, _, n = bag_shape(z)
    c = math.copysign(min(1.0, abs(x) / a) ** (n / 2), x)
    return -math.acos(max(-1.0, min(1.0, c)))


def kraft_texture() -> np.ndarray:
    h, w = 256, 256
    n1 = value_noise(51, (h, w), (6, 6))
    n2 = value_noise(52, (h, w), (24, 24))
    fib = value_noise(53, (h, w), (128, 8))  # long fibres up the bag
    base = rgb("#b48a5c")
    img = base[None, None, :] * (0.9 + 0.1 * n1[..., None] + 0.06 * (n2[..., None] - 0.5) + 0.07 * (fib[..., None] - 0.5))
    # the gussets' centre folds, up the sides' upper half (u = 0 and 0.5 are the sides)
    yy, xx = np.mgrid[0:h, 0:w]
    v = 1 - yy / h
    for uc in (0.0, 0.5, 1.0):
        d = np.abs(xx / w - uc) * w
        crease = np.exp(-(d / 1.2) ** 2) * smoothstep(0.48, 0.7, v)
        img *= 1 - 0.22 * crease[..., None]
    # the folds round the bottom edge
    img *= 1 - 0.18 * np.exp(-((v - 0.03) / 0.012) ** 2)[..., None]
    return np.clip(img, 0, 255).astype(np.uint8)


def _strip(path, zc: float, hz: float, th: float) -> L.Part:
    """A flat strip hz tall and th thick, swept along a level path [(x, y)], capped at both ends."""
    v: list[Vector] = []
    f: list[tuple[int, ...]] = []
    P = [Vector((x, y, zc)) for x, y in path]
    for k, p in enumerate(P):
        t = (P[min(k + 1, len(P) - 1)] - P[max(k - 1, 0)]).normalized()
        nrm = Vector((-t.y, t.x, 0.0))  # left of the path, so (path, left, up) is right-handed
        for sn, sz in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
            v.append(p + nrm * (sn * th / 2) + Vector((0, 0, sz * hz / 2)))
    for k in range(len(P) - 1):
        for c in range(4):
            c1 = (c + 1) % 4
            f.append((4 * k + c, 4 * k + c1, 4 * (k + 1) + c1, 4 * (k + 1) + c))
    f.append((3, 2, 1, 0))
    e = 4 * (len(P) - 1)
    f.append((e, e + 1, e + 2, e + 3))
    return v, f, None


def build_bag() -> tuple[L.MeshBuilder, L.Part]:
    kraft = L.texture("bag_kraft", kraft_texture(), 70)
    paper = L.pbr("bag_paper", tex=kraft, rough=0.92)
    flap_m = L.pbr("bag_flap", tex=kraft, color=(0.9, 0.88, 0.86), rough=0.92)
    tie_m = L.pbr("bag_tie", color=(0.74, 0.74, 0.76), rough=0.35, metal=0.55)
    mb = L.MeshBuilder()
    nphi, nz = 40, 22
    top = BAG_H - 0.001
    zs = sorted(set([0.0, 0.0012, 0.003, 0.0052] + [top * j / nz for j in range(1, nz + 1)]))
    nzz = len(zs) - 1
    # angles evenly spaced along the perimeter (a superellipse's angle crowds its points into the corners and
    # leaves the flat front coarse, where the chords would cut across the dents and through the label)
    fine = np.linspace(-math.pi, math.pi, 2001)
    pts = np.array([bag_point(float(a), 0.4 * BAG_H)[:2] for a in fine])
    arc = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    phis = np.interp(np.linspace(0, arc[-1], nphi + 1), arc, fine)
    phis[0], phis[-1] = -math.pi, math.pi
    body = L.grid(nphi, nzz, lambda i, j: bag_point(float(phis[i]), zs[j]),
                  lambda i, j: (i / nphi, zs[j] / BAG_H))
    mb.add(body, paper)
    # the base
    ring = [bag_point(float(phis[i]), 0.0) for i in range(nphi)]
    v = ring + [Vector((0.0, 0.0, 0.0005))]
    c = len(v) - 1
    mb.add((v, [(c, (i + 1) % nphi, i) for i in range(nphi)], [((0.25, 0.01), (0.25, 0.01), (0.25, 0.01))] * nphi), paper)
    # the crimped top seam: close the last ring with a thin ridge
    tr = [bag_point(float(phis[i]), zs[-1]) for i in range(nphi)]
    v = tr + [Vector((0.0, 0.0, BAG_H))]
    c = len(v) - 1
    mb.add((v, [(c, i, (i + 1) % nphi) for i in range(nphi)], [((0.25, 0.99),) * 3] * nphi), paper)
    # the folded top: the top FLAP of the bag turned down over the front, two layers thick
    nfx, nfz = 20, 6
    fx = BAG_W / 2 * 1.04

    def flap_pt(i: int, j: int, out: float) -> Vector:
        x = -fx + 2 * fx * i / nfx
        z = BAG_H - FLAP * j / nfz
        y = -max(bag_shape(z)[1] * 0.92, 0.003) - 0.0026 - out
        return Vector((x, y - 0.0012 * math.sin(math.pi * i / nfx), z))

    front = L.grid(nfx, nfz, lambda i, j: flap_pt(i, j, 0.0012), lambda i, j: (0.05 + i / nfx * 0.4, 0.9 - j / nfz * 0.15))
    mb.add(L.flip(front), flap_m)
    lip = L.grid(nfx, 1, lambda i, j: flap_pt(i, nfz, 0.0012 * (1 - j)), lambda i, j: (0.05 + i / nfx * 0.4, 0.75))
    mb.add(L.flip(lip), flap_m)

    # its top edge, rolled over the seam from just behind it to the flap's front
    def roll_pt(i: int, j: int) -> Vector:
        f = flap_pt(i, 0, 0.0012)
        y0 = 0.0018
        k = (1 - math.cos(math.pi * j / 6)) / 2
        return Vector((f.x, y0 + (f.y - y0) * k, BAG_H + 0.0024 * math.sin(math.pi * j / 6)))

    roll = L.grid(nfx, 6, roll_pt, lambda i, j: (0.05 + i / nfx * 0.4, 0.92))
    mb.add(L.flip(roll), flap_m)
    # the tin tie across the flap, its ends bent back round the sides: a flat strip swept along a path
    zt = BAG_H - 0.012
    yf = flap_pt(nfx // 2, round(nfz * 0.012 / FLAP), 0.0012).y - 0.0012
    path = [(fx + 0.003, yf + 0.009), (fx + 0.0055, yf + 0.004), (fx + 0.004, yf + 0.0008), (fx - 0.003, yf),
            (-fx + 0.003, yf), (-fx - 0.004, yf + 0.0008), (-fx - 0.0055, yf + 0.004), (-fx - 0.003, yf + 0.009)]
    mb.add(_strip(path, zt, 0.0055, 0.0009), tie_m)
    # the label on the front: u to a viewer's right (+X), image top up
    lw, lh, lc = BAG_LABEL
    nlx, nlz = 28, 12

    def lab(i: int, j: int) -> Vector:
        z = lc - lh / 2 + lh * j / nlz
        x = -lw / 2 + lw * i / nlx
        return bag_point(phi_for_x(x, z), z, 0.0005)

    label = L.grid(nlx, nlz, lab, lambda i, j: gl_uv(i / nlx, 1.0 - j / nlz))
    return mb, label


# ---------------------------------------------------------------- the file


def build() -> dict:
    sec = WristSection()
    L.reset()
    L.PACK_KEEP.append("Label")
    out = {}
    spots = {"Watch": (0.0, 0.0, 0.0), "Can": (0.15, 0.0, 0.0), "SeedBag": (0.32, 0.0, 0.0)}
    makers = {"Watch": lambda: build_watch(sec), "Can": build_can, "SeedBag": build_bag}
    names = {"Watch": "WatchBody", "Can": "CanBody", "SeedBag": "BagBody"}
    looks = {"Watch": "watch", "Can": "can", "SeedBag": "bag"}
    for name, make in makers.items():
        root = L.empty(name, L.g2b(spots[name]))
        mb, label = make()
        mb.build(names[name], parent=root)
        tex = L.texture(f"label_{looks[name]}", label_placeholder(looks[name]), 82)
        lm = L.pbr(f"label_{looks[name]}", tex=tex, rough=0.22 if name == "Watch" else 0.4)
        lb = L.MeshBuilder().add(label, lm)
        lb.build("Label", parent=root)
        out[name] = mb.tris() + lb.tris()
    return {"tris": out}
