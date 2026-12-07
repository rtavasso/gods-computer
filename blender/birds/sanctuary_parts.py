"""Parts for the sanctuary lot (sanctuary.glb): ground overlays, plan
markings, building shells, construction kit (framing, scaffolding, lumber,
a wheelbarrow, a mini excavator), trees and cutout plants.

Blender coordinates (Z up, metres). Every function returns a Part (verts,
faces, uvs-or-None, see yard_lib) placed in world space, or a list of
(Part, material) pairs; geometry is hand-written and seeded so a rebuild
gives the same file.
"""

from __future__ import annotations

import math
import random

import bpy  # noqa: F401  (loads mathutils)
from mathutils import Matrix, Vector

import yard_lib as L
from sanctuary_tex import PLANT_CELLS
from yard_scene import fbm3
from yard_tree import catmull

# ---------------------------------------------------------------- 2D helpers


def rot2(x: float, y: float, a: float) -> tuple[float, float]:
    c, s = math.cos(a), math.sin(a)
    return x * c - y * s, x * s + y * c


class Frame2:
    """A building's local frame on the ground: origin (x, y), turned by a
    (radians, counter-clockwise). Local +Y is the building's back, -Y its
    front."""

    def __init__(self, x: float, y: float, a: float = 0.0):
        self.x, self.y, self.a = x, y, a

    def p(self, u: float, v: float, z: float = 0.0) -> Vector:
        dx, dy = rot2(u, v, self.a)
        return Vector((self.x + dx, self.y + dy, z))

    def m(self) -> Matrix:
        return Matrix.Translation((self.x, self.y, 0.0)) @ Matrix.Rotation(self.a, 4, "Z")

    def put(self, part):
        return L.xmat(part, self.m())


def smooth(pts, per: int = 4) -> list[Vector]:
    """A smooth polyline through 2D or 3D points (Catmull-Rom)."""
    P = [Vector((p[0], p[1], p[2] if len(p) > 2 else 0.0)) for p in pts]
    if len(P) < 3:
        return P
    return catmull(P, per)


def blob(cx: float, cy: float, rx: float, ry: float, seed: int, n: int = 28, amp: float = 0.12, a: float = 0.0):
    """A closed, irregular outline (star-shaped about its centre)."""
    r = random.Random(seed)
    ph = [r.uniform(0, 6.28) for _ in range(3)]
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n
        k = 1 + amp * (0.6 * math.sin(2 * t + ph[0]) + 0.3 * math.sin(3 * t + ph[1]) + 0.2 * math.sin(5 * t + ph[2]))
        x, y = rot2(math.cos(t) * rx * k, math.sin(t) * ry * k, a)
        out.append((cx + x, cy + y))
    return out


def inside(poly, x: float, y: float) -> bool:
    n = len(poly)
    c = False
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi:
            c = not c
        j = i
    return c


# ---------------------------------------------------------------- ground overlays


def ribbon(pts, w: float, z: float = 0.0, tile: float = 1.0, per: int = 4, w_fn=None, edge_seed: int | None = None):
    """A flat strip along a smoothed polyline, `w` wide (w_fn(s) scales it),
    lifted to z; UVs are world planar (x, y) * tile, so overlapping strips
    and the ground they sit on line up."""
    P = smooth(pts, per)
    r = random.Random(edge_seed) if edge_seed is not None else None
    v: list[Vector] = []
    f = []
    uv = []
    s = 0.0
    for i, p in enumerate(P):
        if i:
            s += (P[i] - P[i - 1]).length
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])
        t.z = 0
        t.normalize()
        nrm = Vector((-t.y, t.x, 0))
        k = w_fn(s) if w_fn else 1.0
        jl = r.gauss(0, 0.05) if r else 0.0
        jr = r.gauss(0, 0.05) if r else 0.0
        a = p + nrm * (w / 2 * k + jl)
        b = p - nrm * (w / 2 * k + jr)
        v += [Vector((a.x, a.y, z)), Vector((b.x, b.y, z))]
    for i in range(len(P) - 1):
        q = (2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2)
        f.append(q)
        uv.append(tuple((v[k].x * tile, v[k].y * tile) for k in q))
    return v, f, uv


def fan(outline, z: float = 0.0, tile: float = 1.0, centre=None):
    """A flat polygon filled from its centre (outline star-shaped about it),
    world-planar UVs."""
    cx = sum(p[0] for p in outline) / len(outline) if centre is None else centre[0]
    cy = sum(p[1] for p in outline) / len(outline) if centre is None else centre[1]
    v = [Vector((cx, cy, z))] + [Vector((p[0], p[1], z)) for p in outline]
    n = len(outline)
    f = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    uv = [tuple((v[k].x * tile, v[k].y * tile) for k in face) for face in f]
    return v, f, uv


def rect(x0: float, y0: float, x1: float, y1: float, z: float = 0.0, tile: float = 1.0):
    return L.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z),
                  uv=((x0 * tile, y0 * tile), (x1 * tile, y0 * tile), (x1 * tile, y1 * tile), (x0 * tile, y1 * tile)))


def paint_line(a, b, w: float = 0.1, z: float = 0.012, dash: float = 0.0, gap: float = 0.0, seed: int = 0):
    """Marking paint sprayed on the ground from a to b, solid or dashed: a
    flat strip with slightly ragged ends."""
    r = random.Random(seed)
    a, b = Vector((a[0], a[1], z)), Vector((b[0], b[1], z))
    d = b - a
    Ln = d.length
    if Ln < 1e-6:
        return [], [], []
    t = d / Ln
    nrm = Vector((-t.y, t.x, 0)) * (w / 2)
    segs = [(0.0, Ln)] if dash <= 0 else []
    s = 0.0
    while dash > 0 and s < Ln:
        segs.append((s, min(Ln, s + dash)))
        s += dash + gap
    parts = []
    for s0, s1 in segs:
        j0, j1 = r.gauss(0, 0.015), r.gauss(0, 0.015)
        p0, p1 = a + t * (s0 + j0), a + t * (s1 + j1)
        wk = r.uniform(0.85, 1.15)
        parts.append(L.quad(p0 - nrm * wk, p1 - nrm * wk, p1 + nrm * wk, p0 + nrm * wk))
    return L.merge(*parts)


def paint_loop(outline, w: float = 0.1, z: float = 0.012, dash: float = 0.0, gap: float = 0.0, seed: int = 0):
    parts = []
    n = len(outline)
    for i in range(n):
        parts.append(paint_line(outline[i], outline[(i + 1) % n], w, z, dash, gap, seed + i))
    return L.merge(*[p for p in parts if p[0]])


# ---------------------------------------------------------------- small hardware


def stake(p, h: float = 0.5, w: float = 0.04, lean=(0.0, 0.0)) -> L.Part:
    """A pointed survey stake driven into the ground at p."""
    x, y = p[0], p[1]
    top = Vector((x + lean[0], y + lean[1], h))
    return L.board((x, y, -0.05), top, w, w * 0.5, up=(1, 0, 0))


def string_line(a, b, z: float = 0.35, t: float = 0.012) -> L.Part:
    """Mason's line pulled taut between two stakes (drawn a touch thick so
    it reads at a distance)."""
    return L.board((a[0], a[1], z), (b[0], b[1], z), t, t, up=(0, 0, 1))


def flag(p, h: float, seed: int) -> L.Part:
    """A strip of flagging tape tied near a stake's top, hanging off it."""
    r = random.Random(seed)
    a = r.uniform(0, 6.28)
    d = Vector((math.cos(a), math.sin(a), 0))
    q = Vector((p[0], p[1], h - 0.03))
    s = Vector((-d.y, d.x, 0)) * 0.025
    tip = q + d * 0.16 + Vector((0, 0, -0.12))
    return L.quad(q - s, q + s, tip + s, tip - s)


def plan_outline(outline, mats, seed: int, stakes_at=None, string: bool = True, dash: float = 0.0, gap: float = 0.0,
                 offset: float = 0.0):
    """The plan of a footprint: marking paint along the outline, stakes at
    its corners (or at stakes_at) with flagging, and a string line round
    them. Returns (part, material) pairs."""
    out = []
    out.append((paint_loop(outline, 0.11, 0.014, dash, gap, seed), mats.paint))
    pts = stakes_at if stakes_at is not None else outline
    r = random.Random(seed)
    sts, flags, lines = [], [], []
    tops = []
    for i, p in enumerate(pts):
        h = r.uniform(0.42, 0.55)
        sts.append(stake(p, h, lean=(r.gauss(0, 0.02), r.gauss(0, 0.02))))
        flags.append(flag(p, h, seed + 17 * i))
        tops.append(p)
    if string:
        n = len(tops)
        for i in range(n):
            lines.append(string_line(tops[i], tops[(i + 1) % n], 0.34))
    out.append((L.merge(*sts), mats.stake))
    out.append((L.merge(*flags), mats.flagging))
    if lines:
        out.append((L.merge(*lines), mats.string))
    return out


def rect_pts(fr: Frame2, sx: float, sy: float, inset: float = 0.0):
    hx, hy = sx / 2 - inset, sy / 2 - inset
    return [tuple(fr.p(u, v)[:2]) for u, v in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy))]


# ---------------------------------------------------------------- building shells


def wall(p0, p1, h: float, t: float = 0.16, z0: float = 0.0, openings=()) -> L.Part:
    """A straight wall from p0 to p1 (its outer face on the line's left),
    `h` tall from z0, with rectangular openings [(s0, s1, zb, zt)] along it
    (s from p0, z from z0). Faces carry no UVs (the builder projects)."""
    a = Vector((p0[0], p0[1], z0))
    b = Vector((p1[0], p1[1], z0))
    d = b - a
    Ln = d.length
    t_ = d / Ln
    nrm = Vector((-t_.y, t_.x, 0))  # outward
    # split the wall face into rectangles round the openings
    cuts = sorted({0.0, Ln, *[o[0] for o in openings], *[o[1] for o in openings]})
    pieces = []
    for i in range(len(cuts) - 1):
        s0, s1 = cuts[i], cuts[i + 1]
        if s1 - s0 < 1e-4:
            continue
        mid = (s0 + s1) / 2
        spans = [(0.0, h)]
        for o in openings:
            if o[0] <= mid <= o[1]:
                new = []
                for z0_, z1_ in spans:
                    if o[2] > z0_:
                        new.append((z0_, min(o[2], z1_)))
                    if o[3] < z1_:
                        new.append((max(o[3], z0_), z1_))
                spans = new
        for zb, zt in spans:
            if zt - zb > 1e-4:
                c = a + t_ * mid + nrm * (-t / 2) + Vector((0, 0, (zb + zt) / 2))
                pieces.append((c, s1 - s0, zt - zb))
    parts = []
    ang = math.atan2(t_.y, t_.x)
    for c, ln, hh in pieces:
        parts.append(L.xform(L.box(ln, t, hh), tuple(c), (0, 0, ang)))
    # reveals: the openings' sides, sill and head
    for s0, s1, zb, zt in openings:
        for s in (s0, s1):
            c = a + t_ * s + nrm * (-t / 2) + Vector((0, 0, (zb + zt) / 2))
            parts.append(L.xform(L.box(0.01, t, zt - zb), tuple(c), (0, 0, ang)))
    return L.merge(*parts)


def wedge(p0, p1, zb: float, h0: float, h1: float, t: float = 0.16) -> L.Part:
    """The sloped top of a wall from p0 to p1 (outer face on the line's
    left, as wall()): from zb up to h0 at p0 and h1 at p1."""
    a = Vector((p0[0], p0[1], 0))
    b = Vector((p1[0], p1[1], 0))
    t_ = (b - a).normalized()
    nrm = Vector((-t_.y, t_.x, 0))
    z = Vector((0, 0, 1))
    o = [a + z * zb, b + z * zb, b + z * h1, a + z * h0]
    i = [q - nrm * t for q in o]
    v = o + i
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (3, 7, 6, 2), (0, 4, 7, 3), (1, 2, 6, 5)]
    return v, f, None


def frame_opening(p0, p1, s0: float, s1: float, zb: float, zt: float, bars=(0, 0), t: float = 0.07, depth: float = 0.05,
                  z0: float = 0.0, out: float = 0.0) -> L.Part:
    """Trim round an opening in the wall p0-p1 (outer face), with `bars`
    (vertical, horizontal) glazing bars across it."""
    a = Vector((p0[0], p0[1], z0))
    d = Vector((p1[0], p1[1], z0)) - a
    t_ = d.normalized()
    nrm = Vector((-t_.y, t_.x, 0))
    f = a + nrm * (out + depth / 2)
    up = Vector((0, 0, 1))
    parts = []

    def P(s, z):
        return f + t_ * s + up * z

    parts.append(L.board(P(s0 - t / 2, zb), P(s1 + t / 2, zb), t, depth, up=nrm))
    parts.append(L.board(P(s0 - t / 2, zt), P(s1 + t / 2, zt), t, depth, up=nrm))
    parts.append(L.board(P(s0, zb), P(s0, zt), t, depth, up=nrm))
    parts.append(L.board(P(s1, zb), P(s1, zt), t, depth, up=nrm))
    nv, nh = bars
    for k in range(1, nv + 1):
        s = s0 + (s1 - s0) * k / (nv + 1)
        parts.append(L.board(P(s, zb), P(s, zt), t * 0.6, depth * 0.8, up=nrm))
    for k in range(1, nh + 1):
        z = zb + (zt - zb) * k / (nh + 1)
        parts.append(L.board(P(s0, z), P(s1, z), t * 0.6, depth * 0.8, up=nrm))
    return L.merge(*parts)


def pane(p0, p1, s0, s1, zb, zt, z0: float = 0.0, inset: float = 0.08) -> L.Part:
    """A pane of glass set `inset` into the wall p0-p1."""
    a = Vector((p0[0], p0[1], z0))
    t_ = (Vector((p1[0], p1[1], z0)) - a).normalized()
    nrm = Vector((-t_.y, t_.x, 0))
    g = a - nrm * inset
    up = Vector((0, 0, 1))
    return L.quad(g + t_ * s0 + up * zb, g + t_ * s1 + up * zb, g + t_ * s1 + up * zt, g + t_ * s0 + up * zt)


def gable_roof(fr: Frame2, sx: float, sy: float, eave: float, ridge: float, over: float = 0.4, ridge_along_x: bool = True,
               tile: float = 1.0, thick: float = 0.12):
    """Two roof planes (ridge along local x, or y) with a fascia thickness,
    and the gable triangles. Returns (roof_part, gable_part)."""
    if not ridge_along_x:
        fr2 = Frame2(fr.x, fr.y, fr.a + math.pi / 2)
        return gable_roof(fr2, sy, sx, eave, ridge, over, True, tile, thick)
    hx, hy = sx / 2 + over, sy / 2 + over
    drop = over * (ridge - eave) / (sy / 2)
    ze = eave - drop
    slope = math.hypot(hy, ridge - ze)
    planes = []
    for s in (-1, 1):
        q = [fr.p(-hx, s * hy, ze), fr.p(hx, s * hy, ze), fr.p(hx, 0, ridge), fr.p(-hx, 0, ridge)]
        uvq = ((0, 0), (2 * hx * tile, 0), (2 * hx * tile, slope * tile), (0, slope * tile))
        qd = L.quad(*q, uv=uvq)
        top = qd if s < 0 else L.flip(qd)
        planes.append(top)
        # underside and the fascia edge
        qq = [p + Vector((0, 0, -thick)) for p in q]
        und = L.quad(*qq, uv=uvq)
        planes.append(L.flip(und) if s < 0 else und)
        fas = L.quad(qq[0], qq[1], q[1], q[0], uv=((0, 0), (2 * hx * tile, 0), (2 * hx * tile, thick * tile), (0, thick * tile)))
        planes.append(fas if s < 0 else L.flip(fas))
    # verges (the gable ends of the roof boards)
    for e in (-1, 1):
        for s in (-1, 1):
            a = fr.p(e * hx, s * hy, ze)
            b = fr.p(e * hx, 0, ridge)
            vq = L.quad(a + Vector((0, 0, -thick)), b + Vector((0, 0, -thick)), b, a, uv=((0, 0), (slope * tile, 0), (slope * tile, thick * tile), (0, thick * tile)))
            planes.append(vq if (e * s) > 0 else L.flip(vq))
    gab = []
    for e in (-1, 1):
        tri = ([fr.p(e * sx / 2, -sy / 2, eave), fr.p(e * sx / 2, sy / 2, eave), fr.p(e * sx / 2, 0, ridge)], [(0, 1, 2) if e > 0 else (2, 1, 0)], None)
        gab.append(tri)
    return L.merge(*planes), L.merge(*gab)


def mono_roof(fr: Frame2, sx: float, sy: float, z_front: float, z_back: float, over: float = 0.5, tile: float = 1.0,
              thick: float = 0.14):
    """A single-pitch roof over a box sx by sy (front at local -y), low at
    the front, with a fascia all round."""
    hx, hy = sx / 2 + over, sy / 2 + over
    k = (z_back - z_front) / sy
    zf = z_front - over * k
    zb = z_back + over * k
    q = [fr.p(-hx, -hy, zf), fr.p(hx, -hy, zf), fr.p(hx, hy, zb), fr.p(-hx, hy, zb)]
    slope = math.hypot(2 * hy, zb - zf)
    uvq = ((0, 0), (2 * hx * tile, 0), (2 * hx * tile, slope * tile), (0, slope * tile))
    top = L.quad(*q, uv=uvq)
    qq = [p + Vector((0, 0, -thick)) for p in q]
    und = L.flip(L.quad(*qq, uv=uvq))
    edges = []
    for i in range(4):
        a, b = q[i], q[(i + 1) % 4]
        a2, b2 = qq[i], qq[(i + 1) % 4]
        ln = (b - a).length
        edges.append(L.quad(a2, b2, b, a, uv=((0, 0), (ln * tile, 0), (ln * tile, thick * tile), (0, thick * tile))))
    return L.merge(top, und, *edges)


def box_on(fr: Frame2, u: float, v: float, z: float, sx: float, sy: float, sz: float, a: float = 0.0) -> L.Part:
    """A box sx x sy x sz in the frame, its base centre at (u, v, z)."""
    c = fr.p(u, v, z + sz / 2)
    return L.xform(L.box(sx, sy, sz), tuple(c), (0, 0, fr.a + a))


# ---------------------------------------------------------------- construction kit


def studs(p0, p1, h: float, spacing: float = 0.6, w: float = 0.09, d: float = 0.045, z0: float = 0.0,
          openings=(), top_plate: bool = True) -> L.Part:
    """A framed wall: bottom plate, studs on `spacing` (left out of
    openings, which get a header), a doubled top plate."""
    a = Vector((p0[0], p0[1], z0))
    b = Vector((p1[0], p1[1], z0))
    t_ = (b - a)
    Ln = t_.length
    t_.normalize()
    parts = [L.board(a, b, w, d, up=(0, 0, 1))]
    if top_plate:
        parts.append(L.board(a + Vector((0, 0, h - d / 2)), b + Vector((0, 0, h - d / 2)), w, d, up=(0, 0, 1)))
        parts.append(L.board(a + Vector((0, 0, h + d / 2)), b + Vector((0, 0, h + d / 2)), w, d, up=(0, 0, 1)))
    n = max(1, int(Ln / spacing))
    for k in range(n + 1):
        s = min(Ln - d / 2, max(d / 2, k * Ln / n))
        if any(o[0] < s < o[1] for o in openings):
            continue
        p = a + t_ * s
        parts.append(L.board(p + Vector((0, 0, d)), p + Vector((0, 0, h - d)), w, d, up=(t_.x, t_.y, 0)))
    for s0, s1, zb, zt in openings:
        for s in (s0, s1):
            p = a + t_ * s
            parts.append(L.board(p + Vector((0, 0, d)), p + Vector((0, 0, h - d)), w, d, up=(t_.x, t_.y, 0)))
        parts.append(L.board(a + t_ * s0 + Vector((0, 0, zt + 0.1)), a + t_ * s1 + Vector((0, 0, zt + 0.1)), w, 0.2, up=(-t_.y, t_.x, 0)))
        if zb > 0.05:
            parts.append(L.board(a + t_ * s0 + Vector((0, 0, zb)), a + t_ * s1 + Vector((0, 0, zb)), w, d, up=(0, 0, 1)))
    return L.merge(*parts)


def rafters(fr: Frame2, sx: float, sy: float, eave: float, ridge: float, spacing: float = 0.6, upto: float = 1.0,
            w: float = 0.045, d: float = 0.18) -> L.Part:
    """Common rafters of a gable roof (ridge along local x) from one end,
    over `upto` of its length, with the ridge board."""
    parts = []
    n = int(sx / spacing)
    last = int(n * upto)
    for k in range(last + 1):
        u = -sx / 2 + sx * k / n
        for s in (-1, 1):
            parts.append(L.board(fr.p(u, s * (sy / 2 + 0.25), eave - 0.25 * (ridge - eave) / (sy / 2)), fr.p(u, 0, ridge),
                                 w, d, up=(math.cos(fr.a), math.sin(fr.a), 0)))
    u1 = -sx / 2 + sx * last / n
    parts.append(L.board(fr.p(-sx / 2, 0, ridge + 0.05), fr.p(u1, 0, ridge + 0.05), w, d + 0.05, up=(0, 0, 1)))
    return L.merge(*parts)


def plank_tops(ends, w: float, tile: float = 1 / 1.2) -> L.Part:
    """Deck boards as their top faces only (a dark frame under them shows in
    the gaps): one quad per (p0, p1) pair, `w` wide, grain along it."""
    parts = []
    for p0, p1 in ends:
        p0, p1 = Vector(p0), Vector(p1)
        ax = p1 - p0
        n = Vector((-ax.y, ax.x, 0)).normalized() * (w / 2)
        ln = ax.length * tile
        parts.append(L.quad(p0 - n, p0 + n, p1 + n, p1 - n, uv=((0, 0), (w * tile, 0), (w * tile, ln), (0, ln))))
    return L.merge(*parts)


def tube_bar(a, b, r: float = 0.024, n: int = 5) -> L.Part:
    return L.tube([a, b], r, n=n, caps=False)


def scaffold(p0, p1, h: float, out: float = 1.0, bay: float = 2.0, lift: float = 2.0, seed: int = 0):
    """Frame scaffolding along a wall line p0-p1, standing `out` from it
    (to the wall's outer side): standards, ledgers and transoms at each
    lift, a cross brace a bay, planks on the top lift. Returns
    (tubes, planks)."""
    a = Vector((p0[0], p0[1], 0))
    b = Vector((p1[0], p1[1], 0))
    t_ = (b - a)
    Ln = t_.length
    t_.normalize()
    nrm = Vector((-t_.y, t_.x, 0))
    nb = max(1, round(Ln / bay))
    lifts = [lift * (i + 1) for i in range(int(h / lift))] or [h]
    tubes = []
    planks = []
    rows = (0.25, 0.25 + 0.75)
    for i in range(nb + 1):
        s = Ln * i / nb
        for o in rows:
            p = a + t_ * s + nrm * (out * 0 + o)
            tubes.append(tube_bar(p, p + Vector((0, 0, lifts[-1] + 1.0))))
        for z in lifts:
            tubes.append(tube_bar(a + t_ * s + nrm * rows[0] + Vector((0, 0, z)), a + t_ * s + nrm * rows[1] + Vector((0, 0, z))))
    for o in rows:
        for z in lifts + [lifts[-1] + 1.0]:
            tubes.append(tube_bar(a + nrm * o + Vector((0, 0, z)), b + nrm * o + Vector((0, 0, z))))
    for i in range(nb):
        s0, s1 = Ln * i / nb, Ln * (i + 1) / nb
        o = rows[1]
        if i % 2 == 0:
            tubes.append(tube_bar(a + t_ * s0 + nrm * o + Vector((0, 0, 0.1)), a + t_ * s1 + nrm * o + Vector((0, 0, lifts[-1]))))
    # planks on the top lift (and a toe board)
    z = lifts[-1] + 0.04
    r = random.Random(seed)
    for k in range(3):
        o = rows[0] + 0.12 + k * 0.24
        sh = r.uniform(-0.15, 0.15)
        planks.append(L.board(a + nrm * o + t_ * (-0.2 + sh) + Vector((0, 0, z)), b + nrm * o + t_ * (0.2 + sh) + Vector((0, 0, z)), 0.22, 0.04))
    planks.append(L.board(a + nrm * (rows[1] - 0.02) + Vector((0, 0, z + 0.1)), b + nrm * (rows[1] - 0.02) + Vector((0, 0, z + 0.1)), 0.15, 0.03,
                          up=(nrm.x, nrm.y, 0)))
    return L.merge(*tubes), L.merge(*planks)


def lumber_pile(fr: Frame2, u: float, v: float, a: float, length: float = 3.6, layers: int = 4, per: int = 6,
                w: float = 0.14, t: float = 0.045, seed: int = 0) -> L.Part:
    """Sawn lumber stacked in layers on stickers, ends a little ragged."""
    r = random.Random(seed)
    parts = []
    z = 0.0
    m = fr.m() @ Matrix.Translation((u, v, 0)) @ Matrix.Rotation(a, 4, "Z")
    # bearers
    for x in (-length * 0.35, 0, length * 0.35):
        parts.append(L.xmat(L.box(0.09, per * (w + 0.01) + 0.1, 0.09, (x, 0, 0.045)), m))
    z = 0.09
    for k in range(layers):
        for j in range(per - (1 if k == layers - 1 and r.random() < 0.6 else 0)):
            y = (j - (per - 1) / 2) * (w + 0.008)
            sh = r.uniform(-0.08, 0.08)
            parts.append(L.xmat(L.box(length, w, t, (sh, y, z + t / 2)), m))
        z += t
        if k < layers - 1:
            for x in (-length * 0.35, 0, length * 0.35):
                parts.append(L.xmat(L.box(0.03, per * (w + 0.01), 0.02, (x, 0, z + 0.01)), m))
            z += 0.02
    return L.merge(*parts)


def sheet_pile(fr: Frame2, u: float, v: float, a: float, n: int = 6, sx: float = 2.44, sy: float = 1.22, t: float = 0.018) -> L.Part:
    """A stack of plywood sheets on two bearers."""
    m = fr.m() @ Matrix.Translation((u, v, 0)) @ Matrix.Rotation(a, 4, "Z")
    parts = [L.xmat(L.box(0.09, sy, 0.09, (x, 0, 0.045)), m) for x in (-sx * 0.35, sx * 0.35)]
    parts.append(L.xmat(L.box(sx, sy, n * t, (0, 0, 0.09 + n * t / 2)), m))
    return L.merge(*parts)


def wheelbarrow(p, a: float, load: bool = False):
    """A contractor's wheelbarrow (tray, wheel, handles, legs). Returns
    (tray, wheel, frame, load-or-None) parts."""
    m = Matrix.Translation((p[0], p[1], 0)) @ Matrix.Rotation(a, 4, "Z")
    # tray: a tapered tub, open top, front (+x) sloping
    top = [(-0.42, -0.36), (0.5, -0.32), (0.5, 0.32), (-0.42, 0.36)]
    bot = [(-0.3, -0.22), (0.22, -0.2), (0.22, 0.2), (-0.3, 0.22)]
    zt, zb = 0.62, 0.36
    v = [Vector((x, y, zb)) for x, y in bot] + [Vector((x, y, zt)) for x, y in top]
    f = [(3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    tray = L.xmat((v, f, None), m)
    # inside (so the open top reads from above)
    tray_in = L.xmat(L.flip(([Vector((x * 0.96, y * 0.96, zb + 0.02)) for x, y in bot] + [Vector((x * 0.97, y * 0.97, zt - 0.005)) for x, y in top],
                             f[1:] + [f[0]], None)), m)
    wheel = L.xmat(L.xform(L.prism(12, 0.2, 0.2, 0.09, (0, 0, -0.045)), (0.62, 0, 0.2), (math.pi / 2, 0, 0)), m)
    frame = []
    for s in (-1, 1):
        frame.append(L.xmat(L.tube([(0.62, s * 0.06, 0.2), (0.2, s * 0.24, 0.36), (-0.5, s * 0.28, 0.5), (-1.05, s * 0.3, 0.56)], 0.018, 5), m))
        frame.append(L.xmat(L.tube([(-0.3, s * 0.26, 0.42), (-0.36, s * 0.3, 0.0)], 0.015, 5), m))
    ld = None
    if load:
        ld = L.xmat(L.sphere(8, 4, 1.0, (0.02, 0, zt - 0.02), (0.42, 0.3, 0.14)), m)
    return L.merge(tray, tray_in), wheel, L.merge(*frame), ld


def sawhorse(p, a: float) -> L.Part:
    m = Matrix.Translation((p[0], p[1], 0)) @ Matrix.Rotation(a, 4, "Z")
    parts = [L.box(1.1, 0.09, 0.09, (0, 0, 0.72))]
    for x in (-0.45, 0.45):
        for s in (-1, 1):
            parts.append(L.board((x, 0, 0.7), (x, s * 0.28, 0.0), 0.08, 0.04, up=(1, 0, 0)))
    return L.xmat(L.merge(*parts), m)


def ladder(base, top, w: float = 0.42, rungs: float = 0.3) -> L.Part:
    """A straight ladder leaning from base to top."""
    b = Vector(base)
    t = Vector(top)
    ax = (t - b)
    Ln = ax.length
    axn = ax.normalized()
    side = axn.cross(Vector((0, 0, 1)))
    if side.length < 1e-3:
        side = Vector((1, 0, 0))
    side.normalize()
    parts = []
    for s in (-1, 1):
        parts.append(L.board(b + side * s * w / 2, t + side * s * w / 2, 0.06, 0.025, up=tuple(side.cross(axn))))
    k = rungs
    while k < Ln - 0.1:
        p = b + axn * k
        parts.append(L.board(p - side * w / 2, p + side * w / 2, 0.03, 0.03, up=(0, 0, 1)))
        k += rungs
    return L.merge(*parts)


def excavator(p, a: float, boom: float = 0.6, arm: float = -1.2, swing: float = 0.0):
    """A mini excavator (about a three-tonne machine, 4 m long with its arm
    out): rubber tracks, a swinging house with cab and counterweight, a
    boom, arm and bucket. Returns (body, dark, glass) parts."""
    m = Matrix.Translation((p[0], p[1], 0)) @ Matrix.Rotation(a, 4, "Z")
    dark = []
    body = []
    glass = []
    # tracks: rounded-ended blocks
    for s in (-1, 1):
        prof = []
        for i in range(9):
            t = math.pi / 2 + math.pi * i / 8
            prof.append((-0.82 + 0.25 * math.cos(t), 0.25 + 0.25 * math.sin(t)))
        for i in range(9):
            t = -math.pi / 2 + math.pi * i / 8
            prof.append((0.82 + 0.25 * math.cos(t), 0.25 + 0.25 * math.sin(t)))
        n = len(prof)
        y0, y1 = s * 0.55 - 0.16, s * 0.55 + 0.16
        v = [Vector((x, y0, z)) for x, z in prof] + [Vector((x, y1, z)) for x, z in prof]
        f = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
        for i in range(n):
            j = (i + 1) % n
            f.append((i, j, n + j, n + i))
        dark.append(L.xmat((v, f, None), m))
    # dozer blade at the front
    body.append(L.xmat(L.box(0.18, 1.5, 0.36, (1.22, 0, 0.3)), m))
    # the house: swings about z
    hm = m @ Matrix.Rotation(swing, 4, "Z")
    body.append(L.xmat(L.rounded_box(-0.75, -0.62, 0.5, 0.65, 0.62, 0.95, 0.12, 1), hm))
    body.append(L.xmat(L.rounded_box(-0.95, -0.6, 0.5, -0.6, 0.6, 1.0, 0.18, 1), hm))  # counterweight
    # cab: a frame with glass sides, a roof
    cab = (-0.55, -0.6, 0.95, 0.35, 0.05, 2.3)
    for x in (cab[0], cab[3]):
        for y in (cab[1], cab[4]):
            body.append(L.xmat(L.box(0.06, 0.06, cab[5] - cab[2], (x, y, (cab[2] + cab[5]) / 2)), hm))
    body.append(L.xmat(L.rounded_box(cab[0] - 0.05, cab[1] - 0.05, cab[5] - 0.06, cab[3] + 0.05, cab[4] + 0.05, cab[5] + 0.03, 0.03, 1), hm))
    glass.append(L.xmat(L.box(cab[3] - cab[0] - 0.04, cab[4] - cab[1] - 0.04, cab[5] - cab[2] - 0.1, ((cab[0] + cab[3]) / 2, (cab[1] + cab[4]) / 2, (cab[2] + cab[5]) / 2 - 0.02)), hm))
    dark.append(L.xmat(L.box(0.4, 0.4, 0.1, (-0.15, -0.25, 1.35)), hm))  # seat
    # boom, arm, bucket (in the house's x-z plane, offset to the right)
    y = 0.32
    pivot = Vector((0.6, y, 0.85))
    d1 = Vector((math.cos(boom), 0, math.sin(boom)))
    elbow = pivot + d1 * 1.75 + Vector((0, 0, 0.1))
    d2 = Vector((math.cos(boom + arm), 0, math.sin(boom + arm)))
    wrist = elbow + d2 * 1.2
    body.append(L.xmat(L.tube([pivot, pivot + d1 * 0.9 + Vector((0, 0, 0.2)), elbow], [0.1, 0.11, 0.08], 6), hm))
    body.append(L.xmat(L.tube([elbow, wrist], [0.075, 0.06], 6), hm))
    dark.append(L.xmat(L.tube([pivot + Vector((0.15, 0, -0.15)), pivot + d1 * 0.9 + Vector((0, 0, -0.02))], 0.04, 5), hm))
    bk = []
    for i in range(7):
        t = -0.2 + 2.2 * i / 6
        bk.append((math.cos(boom + arm + t) * 0.32, math.sin(boom + arm + t) * 0.32))
    for i, (bx, bz) in enumerate(bk[:-1]):
        nx, nz = bk[i + 1]
        dark.append(L.xmat(L.quad(wrist + Vector((bx, -0.22, bz)), wrist + Vector((nx, -0.22, nz)), wrist + Vector((nx, 0.22, nz)),
                                  wrist + Vector((bx, 0.22, bz))), hm))
    return L.merge(*body), L.merge(*dark), L.merge(*glass)


def bag(p, a: float, sx: float = 0.45, sy: float = 0.3, sz: float = 0.12) -> L.Part:
    """A sack (concrete, seed): a soft box lying flat."""
    return L.xform(L.rounded_box(-sx / 2, -sy / 2, 0, sx / 2, sy / 2, sz, 0.05, 1), (p[0], p[1], 0), (0, 0, a))


def bench(fr: Frame2, u: float, v: float, a: float = 0.0, length: float = 1.6, back: bool = True):
    """A park bench in weathered boards on two frames. Returns (wood, iron)."""
    m = fr.m() @ Matrix.Translation((u, v, 0)) @ Matrix.Rotation(a, 4, "Z")
    wood = []
    iron = []
    for k in range(3):
        y = -0.2 + k * 0.14
        wood.append(L.xmat(L.box(length, 0.12, 0.035, (0, y, 0.45)), m))
    if back:
        for k in range(2):
            z = 0.62 + k * 0.16
            wood.append(L.xmat(L.xform(L.box(length, 0.11, 0.03), (0, 0.16 + k * 0.03, z), (math.radians(-12), 0, 0)), m))
    for x in (-length / 2 + 0.15, length / 2 - 0.15):
        iron.append(L.xmat(L.box(0.05, 0.5, 0.05, (x, -0.06, 0.42)), m))
        iron.append(L.xmat(L.box(0.05, 0.05, 0.45, (x, -0.26, 0.22)), m))
        iron.append(L.xmat(L.box(0.05, 0.05, 0.45, (x, 0.12, 0.22)), m))
        if back:
            iron.append(L.xmat(L.xform(L.box(0.05, 0.05, 0.5), (x, 0.17, 0.68), (math.radians(-12), 0, 0)), m))
    return L.merge(*wood), L.merge(*iron)


def sign(fr: Frame2, u: float, v: float, a: float, w: float, h: float, z: float, uvr, posts: bool = True, post_h: float | None = None,
         thick: float = 0.05):
    """A sign board w x h with its bottom at z, facing local -y (turned by
    a), on two posts. uvr: the board's (u0, v0, u1, v1) in the sign atlas.
    Returns (board_face, board_edges, posts)."""
    m = fr.m() @ Matrix.Translation((u, v, 0)) @ Matrix.Rotation(a, 4, "Z")
    u0, v0, u1, v1 = uvr
    face = L.quad((-w / 2, -thick / 2, z), (w / 2, -thick / 2, z), (w / 2, -thick / 2, z + h), (-w / 2, -thick / 2, z + h),
                  uv=((u0, v0), (u1, v0), (u1, v1), (u0, v1)))
    back = L.flip(L.quad((-w / 2, thick / 2, z), (w / 2, thick / 2, z), (w / 2, thick / 2, z + h), (-w / 2, thick / 2, z + h)))
    edges = []
    for (x0, z0), (x1, z1) in (((-w / 2, z), (w / 2, z)), ((w / 2, z), (w / 2, z + h)), ((w / 2, z + h), (-w / 2, z + h)), ((-w / 2, z + h), (-w / 2, z))):
        edges.append(L.quad((x0, -thick / 2, z0), (x1, -thick / 2, z1), (x1, thick / 2, z1), (x0, thick / 2, z0)))
    pst = []
    if posts:
        ph = post_h if post_h is not None else z + h + 0.12
        for x in (-w / 2 + 0.06, w / 2 - 0.06):
            pst.append(L.box(0.1, 0.1, ph + 0.1, (x, 0.08, ph / 2 - 0.05)))
    return L.xmat(face, m), L.xmat(L.merge(back, *edges), m), (L.xmat(L.merge(*pst), m) if pst else ([], [], None))


# ---------------------------------------------------------------- trees and plants


def tree(base, h: float, crown_r: float, seed: int, lean=(0.0, 0.0), lumps: int = 5, crown_base: float = 0.42,
         nu: int = 9, nv: int = 6):
    """A broadleaf tree for the lot, as seen from above: a trunk forking
    into the crown, and a crown of lumpy masses. Returns (trunk, crown)."""
    r = random.Random(seed)
    b = Vector((base[0], base[1], 0))
    zc = h * crown_base
    top = b + Vector((lean[0] * h, lean[1] * h, zc + crown_r * 0.4))
    trunk_r = 0.06 + 0.035 * h
    trunk = [L.tube([b + Vector((0, 0, -0.1)), b + Vector((lean[0] * 0.3, lean[1] * 0.3, zc * 0.6)), top], [trunk_r * 1.2, trunk_r, trunk_r * 0.6], 7, caps=False,
                    uv_tile=1.2, u_rep=1)]
    for k in range(3):
        a = r.uniform(0, 6.28)
        p0 = b + Vector((lean[0] * 0.5, lean[1] * 0.5, zc * r.uniform(0.75, 0.95)))
        p1 = p0 + Vector((math.cos(a) * crown_r * 0.5, math.sin(a) * crown_r * 0.5, crown_r * 0.6))
        trunk.append(L.tube([p0, p1], [trunk_r * 0.55, trunk_r * 0.25], 5, caps=False, uv_tile=1.2))
    crown = []
    cc = b + Vector((lean[0] * h, lean[1] * h, h - crown_r * 0.95))
    for k in range(lumps):
        if k == 0:
            c = cc
            s = crown_r
        else:
            a = 2 * math.pi * k / (lumps - 1) + r.uniform(-0.4, 0.4)
            q = r.uniform(0.45, 0.7)
            c = cc + Vector((math.cos(a) * crown_r * q, math.sin(a) * crown_r * q, r.uniform(-0.45, 0.1) * crown_r))
            s = crown_r * r.uniform(0.55, 0.72)
        sd = seed * 7 + k

        def disp(d, sd=sd):
            return 1 + 0.16 * fbm3((d.x * 2.4, d.y * 2.4, d.z * 2.4), sd, 3, 1.0)

        v, f, _ = L.sphere(nu, nv, 1.0, (0, 0, 0), (1, 1, 1), disp)
        crown.append(([Vector((c.x + p.x * s, c.y + p.y * s, c.z + p.z * s * 0.82)) for p in v], f, None))
    return L.merge(*trunk), L.merge(*crown)


def conifer(base, h: float, r0: float, seed: int, n: int = 8):
    """A spruce or pine: a trunk and a stack of drooping cones."""
    r = random.Random(seed)
    b = Vector((base[0], base[1], 0))
    trunk = L.tube([b + Vector((0, 0, -0.1)), b + Vector((0, 0, h * 0.95))], [0.12 + 0.02 * h, 0.03], 6, caps=False, uv_tile=1.2)
    tiers = []
    k = 4
    z = h * 0.18
    while z < h * 0.9:
        t = (z - h * 0.18) / (h * 0.72)
        rr = r0 * (1 - t) ** 0.9 + 0.2
        tiers.append(L.lathe([(rr, 0.0), (rr * 0.55, h * 0.12), (0.05, h * 0.2)], n, (b.x + r.gauss(0, 0.05), b.y + r.gauss(0, 0.05), z),
                             phase=r.uniform(0, 1), close_bottom=True,
                             wobble=lambda a, zz, s=r.uniform(0, 6): 1 + 0.12 * math.sin(3 * a + s) + 0.08 * math.sin(7 * a + s)))
        z += h * 0.14
        k += 1
    return trunk, L.merge(*tiers)


def shrub(c, s, seed: int, nu: int = 10, nv: int = 6):
    """A lumpy shrub mass sitting on the ground."""
    def disp(d):
        return 1 + 0.18 * fbm3((d.x * 2.2, d.y * 2.2, d.z * 2.2), seed, 3, 1.0)
    v, f, _ = L.sphere(nu, nv, 1.0, (0, 0, 0), (1, 1, 1), disp)
    out = []
    for p in v:
        q = Vector((c[0] + p.x * s[0], c[1] + p.y * s[1], s[2] * 0.85 + p.z * s[2]))
        q.z = max(q.z, 0.0)
        out.append(q)
    return out, f, None


def clump(p, size: float, cell: str, seed: int, crossed: int = 2, lean: float = 0.0) -> L.Part:
    """Crossed upright cutout cards standing at p (a plant clump), sized to
    their atlas cell, spun at random."""
    r = random.Random(seed)
    u0, v0, u1, v1 = PLANT_CELLS[cell]
    e = 0.004
    uv = ((u0 + e, v0 + e), (u1 - e, v0 + e), (u1 - e, v1 - e), (u0 + e, v1 - e))
    parts = []
    a0 = r.uniform(0, math.pi)
    lx, ly = r.gauss(0, lean), r.gauss(0, lean)
    for k in range(crossed):
        a = a0 + math.pi * k / crossed
        d = Vector((math.cos(a), math.sin(a), 0)) * size / 2
        b = Vector((p[0], p[1], p[2] if len(p) > 2 else 0.0))
        top = Vector((lx * size, ly * size, size))
        parts.append(L.quad(b - d, b + d, b + d + top, b - d + top, uv=uv))
    return L.merge(*parts)
