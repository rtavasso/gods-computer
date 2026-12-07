"""The garden the player stands at the edge of, early on a late-spring
morning: lawn and a planted bed in front, two small crabapples framing the
view left and right with limbs reaching in, a weathered split-rail fence at
4 m, a privet hedge and shrubs behind it, a shed roof, a distant tree line
and a neighbour's roof; near you, a young serviceberry at the front left
reaching towards your hand and bare, seed-strewn patches in the lawn
(yard_near).

Blender coordinates throughout (Z up, +Y away from the player; the player's
eyes are at (0, 0, 1.6)). The exported file is Y up with the player looking
down -Z. Empties: Perch_<stage>_<n> (stages tree, fence, hedge, near,
ground; numbered left to right), and Slot_tube,
Slot_pinecone, Slot_house, Slot_bath, Slot_cam where bought items go (glTF
local +Y up, +Z the way the item faces: towards the player, or for the
camera towards the feeders).
"""

from __future__ import annotations

import math
import random

import bpy  # noqa: F401  (loads mathutils)
from mathutils import Vector

import yard_lib as L
import yard_near
import yard_tex as T
from yard_tree import Tree

EYE = Vector((0.0, 0.0, 1.6))
PITCH = math.radians(8.0)
VFOV = math.radians(55.0)
ASPECT = 1.6

# where things are (Blender coordinates)
# where the bought items go (glTF; the hanging ones are moved onto the
# nearest branch): spread across the view so none hides another
TUBE_AT = (0.88, 1.70, -2.72)
CONE_AT = (-1.15, 1.85, -2.39)
HOUSE_AT = (-0.5, 1.42, -3.7)
BATH_AT = (0.55, 0.0, -3.05)
LOOP_R = 0.03   # the hanging loop of feeder-tube / feeder-pinecone (yard_items.LOOP_R)
FENCE_Y = 4.2
POSTS_X = [-7.4, -5.0, -2.6, -0.2, 2.2, 4.6, 7.0, 9.4]
CAM_POST = 2.2   # the trail camera is strapped to this one, clear of the tube feeder
CAM_AT = (2.2, 1.24, -4.1)   # roughly where it ends up (glTF), kept clear of leaves
POST_H = 1.36
RAILS_Z = [0.36, 0.74, 1.1]
HEDGE_Y = 5.55
HEDGE_H = 1.42
TREE_L = Vector((-2.15, 2.75, 0.0))
TREE_R = Vector((2.35, 3.3, 0.0))


# ---------------------------------------------------------------- noise


def _hash(ix: int, iy: int, iz: int, seed: int) -> float:
    h = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791) ^ (seed * 2654435761)
    h &= 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def vnoise(x: float, y: float, z: float, seed: int = 0) -> float:
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - ix, y - iy, z - iz
    ux, uy, uz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
    out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (ux if dx else 1 - ux) * (uy if dy else 1 - uy) * (uz if dz else 1 - uz)
                out += w * _hash(ix + dx, iy + dy, iz + dz, seed)
    return out * 2 - 1


def fbm3(p, seed: int = 0, octaves: int = 3, freq: float = 1.0) -> float:
    a, f, s = 1.0, freq, 0.0
    for o in range(octaves):
        s += a * vnoise(p[0] * f, p[1] * f, p[2] * f, seed + o * 17)
        a *= 0.5
        f *= 2.03
    return s


# ---------------------------------------------------------------- view


def project(p: Vector, aspect: float = ASPECT, vfov: float = VFOV):
    """Screen position of p for the game camera: (x, y) in -1..1 across the
    frame, and depth; None if behind."""
    f = Vector((0, math.cos(PITCH), -math.sin(PITCH)))
    u = Vector((0, math.sin(PITCH), math.cos(PITCH)))
    d = p - EYE
    z = d.dot(f)
    if z <= 0.05:
        return None
    th = math.tan(vfov / 2)
    return d.x / z / (th * aspect), d.dot(u) / z / th, z


def in_view(p: Vector, margin: float = 0.9, aspect: float = ASPECT) -> bool:
    s = project(p, aspect)
    return s is not None and abs(s[0]) < margin and abs(s[1]) < margin


# ---------------------------------------------------------------- materials


class Mats:
    def __init__(self) -> None:
        self.lawn = L.pbr("lawn", tex=L.texture("lawn", T.lawn(1024), 57), rough=0.95)
        self.mulch = L.pbr("mulch", tex=L.texture("mulch", T.mulch(512), 66), rough=1.0)
        bark = L.texture("bark", T.bark(512), 74)
        self.bark = L.pbr("bark", tex=bark, rough=0.95)
        # the near serviceberry's young stems: the same bark, smoother and greyer
        self.bark_young = L.pbr("bark_young", color=(0.86, 0.88, 0.92), tex=bark, rough=0.9)
        self.bare_earth = L.pbr("bare_earth", tex=L.texture("bare_earth", yard_near.bare_earth(512), 70), rough=1.0,
                                clip=True)
        self.fence = L.pbr("fence_wood", tex=L.texture("wood_weathered", T.wood(512, weathered=True), 74), rough=0.92)
        self.leaves = L.pbr("leaves", tex=L.texture("leaves", T.leaf_atlas(1024), 76), rough=0.7, clip=True)
        far = L.texture("far_trees", T.far_trees(1024), 73)
        self.far_mid = L.pbr("far_trees", tex=far, rough=0.9, clip=True)
        self.far_back = L.pbr("far_trees_hazy", color=(0.86, 0.93, 1.0), tex=far, rough=0.9, clip=True)
        hedge_img = L.texture("hedge", T.hedge(512), 72)
        self.hedge = L.pbr("hedge", tex=hedge_img, rough=0.85)
        self.shrub = L.pbr("shrub", color=(1.12, 1.1, 0.86), tex=hedge_img, rough=0.85)
        self.shrub_dark = L.pbr("shrub_dark", color=(0.82, 0.9, 0.86), tex=hedge_img, rough=0.85)
        self.box = L.pbr("box_ball", color=(0.95, 1.0, 0.9), tex=hedge_img, rough=0.85)
        self.siding = L.pbr("shed_siding", tex=L.texture("siding", T.siding(256), 70), rough=0.9)
        self.shingle = L.pbr("roof_shingles", tex=L.texture("shingles", T.shingles(256), 70), rough=0.95)
        self.house = L.pbr("house_wall", color=(0.58, 0.55, 0.48), rough=0.9)
        self.trim = L.pbr("trim", color=(0.78, 0.77, 0.74), rough=0.8)
        self.glass = L.pbr("window_glass", color=(0.035, 0.045, 0.055), rough=0.15)
        self.brick = L.pbr("chimney", color=(0.26, 0.07, 0.045), rough=0.9)


def bpy_img(name: str):
    import bpy
    return bpy.data.images[name]


# ---------------------------------------------------------------- ground and bed


def bed_front(x: float) -> float:
    """The bed's front edge (its y) at x: a long curve along the fence that
    swells forward round both tree bases."""
    return (3.78 - 1.5 * math.exp(-((x - TREE_L.x) / 0.8) ** 2) - 0.86 * math.exp(-((x - TREE_R.x) / 0.72) ** 2)
            + 0.08 * math.sin(1.3 * x + 0.4))


def bed_height(x: float, y: float) -> float:
    """Mulch surface height: mounded a little, highest mid-bed."""
    yf = bed_front(x)
    t = max(0.0, min(1.0, (y - yf) / 0.45))
    return 0.035 * math.sin(t * math.pi / 2) + 0.012 * fbm3((x, y, 0), 5, 2, 3.0)


def lawn_h(x: float, y: float) -> float:
    """The lawn's height at (x, y): small bumps, rising a little far off.
    Between grid points the mesh interpolates, so it's within a few mm."""
    far = max(0.0, (y - 7.5) / 10)
    return 0.02 * fbm3((x, y, 0), 3, 2, 0.6) + far * 0.6 * fbm3((x, y, 1), 4, 2, 0.08)


def ground(M: Mats) -> None:
    mb = L.MeshBuilder()
    tile = 1 / 2.4
    xs = [-40, -24, -14, -9] + [x * 0.5 for x in range(-16, 17)] + [9, 14, 24, 40]
    ys = [-3, -1, 0.5] + [1.5 + 0.35 * k for k in range(18)] + [8.0, 10, 14, 20, 30, 45]
    h = lawn_h

    part = L.grid(len(xs) - 1, len(ys) - 1, lambda i, j: (xs[i], ys[j], h(xs[i], ys[j])),
                  lambda i, j: (xs[i] * tile, ys[j] * tile))
    mb.add(part, M.lawn)
    mb.build("Lawn")

    # the bed: a strip from its curved front edge back past the fence
    bm = L.MeshBuilder()
    nx, ny = 96, 7
    x0, x1 = -10.0, 10.0
    yb = FENCE_Y + 0.55

    def bp(i, j):
        x = x0 + (x1 - x0) * i / nx
        yf = bed_front(x)
        y = yf + (yb - yf) * (j / ny) ** 1.3
        return (x, y, bed_height(x, y))

    bm.add(L.grid(nx, ny, bp, lambda i, j: (bp(i, j)[0] / 1.2, bp(i, j)[1] / 1.2)), M.mulch)
    # the spade-cut edge: a dark lip of soil down to the lawn
    lip = []
    for i in range(nx):
        xa, xb = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
        ya, yb2 = bed_front(xa), bed_front(xb)
        lip.append(L.quad((xa, ya - 0.012, -0.03), (xb, yb2 - 0.012, -0.03), (xb, yb2, bed_height(xb, yb2) + 0.004),
                          (xa, ya, bed_height(xa, ya) + 0.004), uv=((xa, 0), (xb, 0), (xb, 0.05), (xa, 0.05))))
    bm.add(L.merge(*lip), M.mulch)
    bm.build("Bed")


# ---------------------------------------------------------------- fence


def split_rail(r: random.Random, p0: Vector, p1: Vector, w: float = 0.11, t: float = 0.08):
    """A split log rail: an irregular wedge-shaped section, a slight sag."""
    n = 7
    ax = (p1 - p0)
    Lr = ax.length
    ax.normalize()
    side = ax.cross(Vector((0, 0, 1))).normalized()
    up = side.cross(ax).normalized()
    # section: a wedge (split from a log), corners jittered
    sec = [(-0.5, -0.5), (0.0, -0.55), (0.5, -0.45), (0.42, 0.1), (0.12, 0.5), (-0.2, 0.42), (-0.5, 0.0)]
    sec = [(a * w + r.gauss(0, 0.005), b * t + r.gauss(0, 0.004)) for a, b in sec]
    if r.random() < 0.5:
        sec = [(-a, b) for a, b in reversed(sec)]
    rings = 6
    v = []
    f = []
    uv = []
    perim = [0.0]
    for k in range(n):
        a, b = sec[k], sec[(k + 1) % n]
        perim.append(perim[-1] + math.hypot(a[0] - b[0], a[1] - b[1]))
    tile = 1 / 0.3
    twist = r.gauss(0, 0.08)
    for i in range(rings + 1):
        s = i / rings
        sag = -0.015 * math.sin(math.pi * s)
        c = p0 + ax * (Lr * s) + up * sag
        ang = twist * (s - 0.5)
        ca, sa = math.cos(ang), math.sin(ang)
        for k in range(n + 1):
            a, b = sec[k % n]
            a, b = a * ca - b * sa, a * sa + b * ca
            v.append(c + side * a + up * b)
    for i in range(rings):
        for k in range(n):
            a0 = i * (n + 1) + k
            f.append((a0, a0 + 1, a0 + n + 2, a0 + n + 1))
            uv.append(((perim[k] * tile, i / rings * Lr * tile), (perim[k + 1] * tile, i / rings * Lr * tile),
                       (perim[k + 1] * tile, (i + 1) / rings * Lr * tile), (perim[k] * tile, (i + 1) / rings * Lr * tile)))
    # end caps
    for i, rev in ((0, True), (rings, False)):
        ring = [i * (n + 1) + k for k in range(n)]
        f.append(tuple(reversed(ring)) if rev else tuple(ring))
        cu = [(0.5 + sec[k][0] / w * 0.5, 0.5 + sec[k][1] / t * 0.25) for k in range(n)]
        uv.append(tuple(reversed(cu)) if rev else tuple(cu))
    return v, f, uv, (sec, side, up)


def fence(M: Mats, perches: list) -> dict:
    r = random.Random(404)
    mb = L.MeshBuilder()
    post_tops = {}
    for i, x in enumerate(POSTS_X):
        y = FENCE_Y + r.gauss(0, 0.03)
        lean = (r.gauss(0, 0.02), r.gauss(0, 0.02))
        h = POST_H + r.gauss(0, 0.03)
        # a split post: an irregular octagon, top cut on a slant
        n = 8
        radii = [0.07 * (1 + r.gauss(0, 0.12)) for _ in range(n)]
        prof = []
        rings = 5
        v = []
        f = []
        uv = []
        for k in range(rings + 1):
            z = -0.05 + (h + 0.05) * k / rings
            for j in range(n + 1):
                a = 2 * math.pi * (j % n) / n + 0.3
                rr = radii[j % n] * (1.0 - 0.04 * k / rings)
                v.append(Vector((x + math.cos(a) * rr + lean[0] * z, y + math.sin(a) * rr + lean[1] * z, z)))
        for k in range(rings):
            for j in range(n):
                a0 = k * (n + 1) + j
                f.append((a0, a0 + 1, a0 + n + 2, a0 + n + 1))
                uv.append(((j / n * 2, k / rings * h * 3.3), ((j + 1) / n * 2, k / rings * h * 3.3),
                           ((j + 1) / n * 2, (k + 1) / rings * h * 3.3), (j / n * 2, (k + 1) / rings * h * 3.3)))
        # slanted top cap
        top = [rings * (n + 1) + j for j in range(n)]
        tilt = r.uniform(0.02, 0.05)
        ta = r.uniform(0, 6.28)
        for j in top:
            p = v[j]
            p.z += tilt * math.cos(math.atan2(p.y - y, p.x - x) - ta)
        f.append(tuple(top))
        uv.append(tuple((0.5 + 0.4 * math.cos(2 * math.pi * j / n), 0.5 + 0.4 * math.sin(2 * math.pi * j / n)) for j in range(n)))
        mb.add((v, f, uv), M.fence)
        ctop = Vector((x + lean[0] * h, y + lean[1] * h, h))
        post_tops[x] = (ctop, Vector((x, y, 0)))
    # rails between posts (each pair), ends tucked into the posts
    rails = []
    for i in range(len(POSTS_X) - 1):
        xa, xb = POSTS_X[i], POSTS_X[i + 1]
        for k, z in enumerate(RAILS_Z):
            za = z + r.gauss(0, 0.02)
            zb = z + r.gauss(0, 0.02)
            ya = post_tops[xa][1].y + r.gauss(0, 0.01)
            yb = post_tops[xb][1].y + r.gauss(0, 0.01)
            p0 = Vector((xa - 0.04, ya, za))
            p1 = Vector((xb + 0.04, yb, zb))
            v, f, uv, frm = split_rail(r, p0, p1, w=0.1 + r.uniform(-0.01, 0.015), t=0.075)
            mb.add((v, f, uv), M.fence)
            rails.append((p0, p1, frm, k))
    mb.build("Fence")
    # perches: on top of the top and middle rails, and on post tops in view
    for p0, p1, (sec, side, up), k in rails:
        if k == 0:
            continue
        top = max(b for a, b in sec)
        for s in (0.3, 0.68):
            p = p0 + (p1 - p0) * s + up * (top - 0.004) + Vector((0, 0, -0.015 * math.sin(math.pi * s)))
            if in_view(p, 0.92):
                perches.append((p, Vector((0, 0, 1)), Vector((0, -1, 0)), f"rail{k}"))
    for x, (ctop, base) in post_tops.items():
        p = ctop + Vector((0, 0, 0.02))
        if in_view(p, 0.92):
            perches.append((p, Vector((0, 0, 1)), Vector((0, -1, 0)), "post"))
    return post_tops


# ---------------------------------------------------------------- trees


def make_trees(M: Mats, slots: dict, perches: list) -> None:
    feeders = [L.g2b(TUBE_AT), L.g2b(CONE_AT)]

    def near_feeder(p: Vector, rad: float = 0.32) -> bool:
        for fz in feeders:
            if math.hypot(p.x - fz.x, p.y - fz.y) < rad and fz.z - 0.85 < p.z < fz.z + 0.1:
                return True
        return False

    def open_middle(q: Vector) -> bool:
        """The middle of the view stays clear for birds flying in."""
        return abs(q.x) < 0.75 - 0.15 * max(0.0, q.z - 2.0) and q.z < 2.35 and q.y < 4.0

    def avoid(p: Vector, d: Vector) -> bool:
        q = p + d * 0.35
        return near_feeder(q, 0.36) or near_feeder(p, 0.2) or open_middle(q) or (q - EYE).length < 1.7

    def wob(r: random.Random, v, a=0.05):
        return Vector((v[0] + r.gauss(0, a), v[1] + r.gauss(0, a), v[2] + r.gauss(0, a * 0.6)))

    trees = []
    # ---- left tree: a crabapple leaning a little into the garden
    t = Tree(1201, TREE_L)
    r = t.r
    b = TREE_L
    t.limb([b + Vector((0, 0, -0.05)), b + Vector((0.03, 0.0, 0.45)), b + Vector((0.07, 0.02, 0.85)), b + Vector((0.08, 0.05, 1.18))],
           0.085, 0.066, depth=0, name="trunk", per=3)
    tr = t.branches[-1]
    tr.radii[0], tr.radii[1], tr.radii[2] = 0.135, 0.1, 0.088
    fork = b + Vector((0.08, 0.05, 1.14))
    reach = t.limb([fork, Vector((-1.68, 2.62, 1.52)), Vector((-1.36, 2.46, 1.82)), Vector((-1.02, 2.34, 1.9)),
                    Vector((-0.74, 2.26, 2.02)), Vector((-0.5, 2.2, 2.0)), Vector((-0.26, 2.16, 2.14)), Vector((-0.1, 2.1, 2.34))],
                   0.05, 0.007, 1, "reach", per=3)
    t.limb([fork, wob(r, (-2.24, 2.92, 1.85)), wob(r, (-2.38, 3.08, 2.6)), wob(r, (-2.48, 3.2, 3.3)), (-2.42, 3.28, 3.95)],
           0.062, 0.012, 1, "up", per=4)
    t.limb([fork + Vector((0, 0, 0.1)), wob(r, (-1.86, 2.98, 2.0)), wob(r, (-1.42, 3.12, 2.7)), (-0.9, 3.28, 3.22), (-0.38, 3.42, 3.55)],
           0.045, 0.009, 1, "over", per=4)
    t.limb([fork + Vector((0, 0, 0.04)), wob(r, (-1.85, 3.36, 1.82)), wob(r, (-1.62, 3.86, 2.36)), (-1.45, 4.18, 2.9)],
           0.045, 0.01, 1, "back", per=4)
    t.limb([fork + Vector((0, 0, -0.14)), wob(r, (-2.66, 2.56, 1.38)), wob(r, (-3.16, 2.42, 1.72)), (-3.6, 2.34, 2.08)],
           0.046, 0.01, 1, "out", per=4)
    t.limb([fork + Vector((0, 0, 0.12)), wob(r, (-2.0, 2.36, 1.74)), wob(r, (-1.86, 1.98, 2.08)), (-1.8, 1.74, 2.38)],
           0.038, 0.008, 1, "front", per=4)
    for lb in list(t.branches[1:]):
        t.ramify(lb, 1, 3, 1.15, 0.16, avoid)
    trees.append((t, reach))

    # ---- right tree
    t = Tree(2207, TREE_R)
    r = t.r
    b = TREE_R
    t.limb([b + Vector((0, 0, -0.05)), b + Vector((-0.03, 0.01, 0.5)), b + Vector((-0.06, 0.03, 0.9)), b + Vector((-0.07, 0.03, 1.2))],
           0.09, 0.07, depth=0, name="trunk", per=3)
    tr = t.branches[-1]
    tr.radii[0], tr.radii[1], tr.radii[2] = 0.145, 0.108, 0.094
    fork = b + Vector((-0.07, 0.03, 1.16))
    reach = t.limb([fork, Vector((1.92, 3.14, 1.44)), Vector((1.58, 2.98, 1.66)), Vector((1.22, 2.86, 1.7)),
                    Vector((0.9, 2.74, 1.79)), Vector((0.62, 2.66, 1.78)), Vector((0.36, 2.6, 1.92)), Vector((0.18, 2.56, 2.12))],
                   0.055, 0.007, 1, "reach", per=3)
    t.limb([fork, wob(r, (2.42, 3.42, 2.1)), wob(r, (2.52, 3.52, 3.0)), (2.44, 3.62, 3.95)], 0.07, 0.014, 1, "up", per=4)
    t.limb([fork + Vector((0, 0, 0.12)), wob(r, (2.06, 3.46, 2.1)), wob(r, (1.62, 3.56, 2.8)), (1.02, 3.7, 3.3), (0.42, 3.82, 3.6)],
           0.048, 0.009, 1, "over", per=4)
    t.limb([fork + Vector((0, 0, -0.08)), wob(r, (2.9, 3.2, 1.52)), wob(r, (3.45, 3.1, 1.92)), (3.9, 3.0, 2.28)],
           0.05, 0.01, 1, "out", per=4)
    t.limb([fork + Vector((0, 0, 0.06)), wob(r, (1.98, 3.86, 1.95)), wob(r, (1.6, 4.34, 2.55)), (1.32, 4.72, 3.0)],
           0.048, 0.01, 1, "back", per=4)
    t.limb([fork + Vector((0, 0, 0.1)), wob(r, (2.26, 2.76, 1.86)), wob(r, (2.14, 2.32, 2.2)), (2.06, 2.0, 2.5)],
           0.042, 0.009, 1, "front", per=4)
    for lb in list(t.branches[1:]):
        t.ramify(lb, 1, 3, 1.15, 0.16, avoid)
    trees.append((t, reach))

    # hanging points: under the reach limbs, near the asked-for spots
    for (t, reach), key, want in ((trees[1], "tube", feeders[0]), (trees[0], "pinecone", feeders[1])):
        best = None
        Lr = reach.length()
        s = 0.0
        while s < Lr:
            p, tg, rad = reach.at(s)
            d = abs(p.x - want.x) + (1.0 if rad > LOOP_R - 0.003 else 0.0)  # thin enough for the loop
            if best is None or d < best[0]:
                best = (d, s, p, tg, rad)
            s += 0.01
        _, s, p, tg, rad = best
        # the item's loop (radius LOOP_R, centred LOOP_R above its origin)
        # hangs from the branch's top
        slots[key] = (p + Vector((0, 0, rad - 2 * LOOP_R)), tg, rad)

    chosen: list[Vector] = []

    cam_dir = (L.g2b(CAM_AT) - EYE).normalized()

    def hides_cam(p: Vector) -> bool:
        """Leaves between the eye and the trail camera's post."""
        d = p - EYE
        return d.length < 4.0 and d.normalized().dot(cam_dir) > math.cos(math.radians(5.5))

    def keep_clear(p: Vector) -> bool:
        if near_feeder(p, 0.3) or open_middle(p) or hides_cam(p):
            return True
        return any((p - q).length < 0.2 for q in chosen)

    # perches on top of branches, across them, facing the player's side
    for t, reach in trees:
        cands = []
        for br in t.branches:
            if br.depth > 3:
                continue
            Lb = br.length()
            s = 0.1
            while s < Lb - 0.05:
                p, tg, rad = br.at(s)
                s += 0.04
                if not (0.006 <= rad <= 0.035):
                    continue
                if abs(tg.z) > 0.42 or not (1.25 < p.z < 2.65):
                    continue
                top = p + Vector((0, 0, rad))
                if not in_view(top, 0.86) or near_feeder(top, 0.25):
                    continue
                face = tg.cross(Vector((0, 0, 1)))
                if face.length < 1e-3:
                    continue
                face.normalize()
                tow = EYE - top
                tow.z = 0
                if face.dot(tow) < 0:
                    face = -face
                score = (1 - abs(tg.z)) + 0.3 * face.dot(tow.normalized()) - 0.15 * abs(p.z - 1.9) + (0.3 if br.depth <= 2 else 0)
                cands.append((score, top, face))
        cands.sort(key=lambda c: -c[0])
        n = 0
        for score, top, face in cands:
            if any((top - q).length < 0.32 for q in chosen):
                continue
            chosen.append(top)
            perches.append((top, Vector((0, 0, 1)), face, "branch"))
            n += 1
            if n >= 7:
                break
    for t, reach in trees:
        t.foliate(density=1.0, size=0.36, min_depth=2, keep_clear=keep_clear)
    wood_parts = []
    leaf_parts = []
    for t, _ in trees:
        w, lf = t.mesh_parts(0.22)
        wood_parts.append(w)
        if lf:
            leaf_parts.append(lf)
    mb = L.MeshBuilder()
    mb.add(L.merge(*wood_parts), M.bark)
    mb.build("Trees")
    mb = L.MeshBuilder()
    mb.add(L.merge(*leaf_parts), M.leaves, smooth=True)
    mb.build("TreeLeaves")


# ---------------------------------------------------------------- hedge, shrubs, far


def lumpy(c: Vector, s: tuple, seed: int, nu: int = 16, nv: int = 10, amp: float = 0.12, freq: float = 2.2,
          flat_bottom: float | None = None, tile: float = 1.0):
    """A lumpy ellipsoid (a shrub's mass) with front-projected UVs (x, z),
    which keeps every vertex shared."""
    def disp(d):
        return 1 + amp * fbm3((d.x * freq, d.y * freq, d.z * freq), seed, 3, 1.0)
    v, f, _ = L.sphere(nu, nv, 1.0, (0, 0, 0), (1, 1, 1), disp)
    out = []
    for p in v:
        q = Vector((c.x + p.x * s[0], c.y + p.y * s[1], c.z + p.z * s[2]))
        if flat_bottom is not None and q.z < flat_bottom:
            q.z = flat_bottom
        out.append(q)
    uv = [tuple(((out[i].x + 0.37 * out[i].y) * tile, out[i].z * tile) for i in face) for face in f]
    return out, f, uv


def hedge_top(x: float) -> float:
    """The hedge's height at x as a fraction of HEDGE_H (its bumpy top)."""
    return 1.0 + 0.05 * fbm3((x * 0.35, 0, 0), 9, 2, 1.0) + 0.03 * fbm3((x * 1.3, 0, 2), 10, 2, 1.0)


def hedge_y(x: float) -> float:
    """The hedge's centre line (its y) at x."""
    return HEDGE_Y + 0.12 * math.sin(x * 0.21)


def hedge_crest(x: float) -> float:
    """The height of the hedge's clipped top along its centre line, bumps
    included (the mesh's top row; between its vertices, within a cm)."""
    z = HEDGE_H * hedge_top(x)
    return z + 0.07 * fbm3((x, hedge_y(x) * 0.7, z), 13, 3, 1.8)


def hedge(M: Mats, cards: list) -> None:
    """An informal privet hedge just below eye height, bumpy along its top."""
    r = random.Random(77)
    nu = 72
    x0, x1 = -12.0, 12.0
    prof = [(-0.46, 0.0), (-0.47, 0.3), (-0.46, 0.75), (-0.42, 1.08), (-0.34, 1.3), (-0.19, HEDGE_H - 0.02),
            (0.0, HEDGE_H), (0.19, HEDGE_H - 0.02), (0.34, 1.3), (0.42, 1.08), (0.46, 0.75), (0.47, 0.3), (0.46, 0.0)]
    acc = [0.0]
    for k in range(1, len(prof)):
        acc.append(acc[-1] + math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]))

    top_h = hedge_top

    def pt(i, j):
        x = x0 + (x1 - x0) * i / nu
        a, z = prof[j]
        y = HEDGE_Y + 0.12 * math.sin(x * 0.21) + a
        z = z * top_h(x)
        n = Vector((0, a, z - HEDGE_H * 0.5)).normalized()
        d = 0.07 * fbm3((x, y * 0.7, z), 13, 3, 1.8)
        return (x, y + n.y * d, z + n.z * d)

    tile = 1 / 1.2
    part = L.grid(nu, len(prof) - 1, pt, lambda i, j: ((x0 + (x1 - x0) * i / nu) * tile, acc[j] * tile))
    mb = L.MeshBuilder()
    mb.add(L.flip(part), M.hedge)
    mb.build("Hedge")
    # sprigs breaking its outline (none in front of where a bird waits on top)
    for k in range(190):
        x = r.uniform(x0, x1)
        side = r.choice((-1, 1))
        y = HEDGE_Y + 0.12 * math.sin(x * 0.21) + side * r.uniform(0.0, 0.3)
        z = HEDGE_H * top_h(x) - r.uniform(0.04, 0.12)
        d = Vector((r.gauss(0, 0.3), side * r.uniform(0.0, 0.5), 1.0)).normalized()
        size = r.uniform(0.22, 0.34)
        if side < 0 and any(abs(x - px) < 0.2 for px in yard_near.HEDGE_PERCH_X):
            continue
        cards.append((Vector((x, y, z)), d, size, "privet"))
    for k in range(110):
        x = r.uniform(x0, x1)
        z = r.uniform(0.25, HEDGE_H - 0.2)
        y = HEDGE_Y + 0.12 * math.sin(x * 0.21) - 0.45
        d = Vector((r.gauss(0, 0.6), -0.6, r.uniform(-0.2, 0.8))).normalized()
        cards.append((Vector((x, y, z)), d, r.uniform(0.2, 0.3), "privet"))


def shrubs(M: Mats, cards: list) -> None:
    r = random.Random(55)
    mb = L.MeshBuilder()
    # free-growing shrubs between the fence and the hedge, some above it
    specs = [((-4.7, 4.95), (0.95, 0.7, 1.05), M.shrub, 1), ((3.3, 4.9), (0.85, 0.62, 0.95), M.shrub, 2),
             ((-7.4, 5.0), (1.05, 0.72, 1.25), M.shrub_dark, 3), ((7.0, 5.05), (1.0, 0.62, 1.1), M.shrub_dark, 4),
             ((-0.2, 5.0), (0.75, 0.55, 0.82), M.shrub, 5)]
    for (x, y), s, mat, sd in specs:
        c = Vector((x, y, s[2] * 0.95))
        mb.add(lumpy(c, s, sd * 31, 18, 11, 0.16, 2.0, flat_bottom=0.0, tile=1 / 1.0), mat)
        for k in range(34):
            a = r.uniform(0, 2 * math.pi)
            e = r.uniform(-0.1, 1.0)
            d = Vector((math.cos(a) * math.cos(e * 1.2), math.sin(a) * math.cos(e * 1.2), math.sin(e * 1.2)))
            p = Vector((c.x + d.x * s[0] * 0.92, c.y + d.y * s[1] * 0.92, c.z + d.z * s[2] * 0.92))
            if p.z < 0.15:
                continue
            cards.append((p, d, r.uniform(0.24, 0.34), "privet"))
    # two clipped box balls at the front of the bed
    for k, (x, rad) in enumerate(((-3.55, 0.3), (1.25, 0.26))):
        y = bed_front(x) + rad + 0.08
        mb.add(lumpy(Vector((x, y, rad * 0.85)), (rad, rad * 0.95, rad * 0.88), 300 + k, 14, 9, 0.06, 3.0,
                     flat_bottom=0.02, tile=1 / 0.5), M.box)
    mb.build("Shrubs")

    # long grass along the fence line, thicker at the posts
    for k in range(150):
        x = r.uniform(-11, 11)
        y = FENCE_Y + r.gauss(0.05, 0.18)
        d = Vector((r.gauss(0, 0.25), r.gauss(0, 0.25), 1)).normalized()
        cards.append((Vector((x, y, 0.0)), d, r.uniform(0.26, 0.46), "grass"))
    for x in POSTS_X:
        for k in range(4):
            a = r.uniform(0, 6.28)
            cards.append((Vector((x + math.cos(a) * 0.12, FENCE_Y + math.sin(a) * 0.12, 0)),
                          Vector((math.cos(a) * 0.3, math.sin(a) * 0.3, 1)).normalized(), r.uniform(0.32, 0.48), "grass"))
    # the bed: clumps of salvia, daisies and grasses along its length
    x = -9.6
    k = 0
    while x < 9.6:
        kind = ("salvia", "daisy", "grass", "salvia", "daisy")[k % 5]
        k += 1
        y = bed_front(x) + r.uniform(0.3, 0.55)
        if abs(x - TREE_L.x) < 0.45 or abs(x - TREE_R.x) < 0.45 or abs(x + 1.32) < 0.3:
            x += 0.5
            continue
        n = {"salvia": 7, "daisy": 6, "grass": 9}[kind]
        size = {"salvia": 0.5, "daisy": 0.52, "grass": 0.55}[kind]
        for j in range(n):
            a = 2 * math.pi * j / n + r.gauss(0, 0.25)
            cards.append((Vector((x + math.cos(a) * 0.06 + r.gauss(0, 0.04), y + math.sin(a) * 0.06, 0.03)),
                          Vector((math.cos(a) * 0.3, math.sin(a) * 0.3, 1)).normalized(), size * r.uniform(0.8, 1.15), kind))
        x += r.uniform(0.55, 0.95)


def cards_mesh(M: Mats, cards: list, name: str) -> None:
    """Upright cutout cards: each grows from p along d, spun at random about
    d, sized to its atlas cell's shape."""
    r = random.Random(808)
    parts = []
    for p, d, size, cell in cards:
        u0, v0, u1, v1 = T.CELLS[cell]
        aspect = (u1 - u0) / (v1 - v0)
        n = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1)))
        n = n - d * n.dot(d)
        if n.length < 1e-3:
            n = Vector((1, 0, 0))
        n.normalize()
        x = d.cross(n).normalized()
        w = size * aspect
        pts = [p - x * w / 2, p + x * w / 2, p + x * w / 2 + d * size, p - x * w / 2 + d * size]
        e = 0.002
        uv = ((u0 + e, v0 + e), (u1 - e, v0 + e), (u1 - e, v1 - e), (u0 + e, v1 - e))
        parts.append(L.quad(*pts, uv=uv))
    mb = L.MeshBuilder()
    mb.add(L.merge(*parts), M.leaves)
    mb.build(name)


def distant(M: Mats) -> None:
    """The neighbours' trees: whole-tree cards facing the player in two
    layers, a nearer one at 11-17 m and a hazier line at 24-34 m. The
    player never moves, so flat cards hold up."""
    r = random.Random(99)
    mid = [(-17.5, 15.0, 10.5, "spruce"), (-12.6, 13.6, 12.5, "oak"), (-6.4, 15.6, 11.0, "lime"), (-2.6, 12.5, 9.0, "birch"),
           (2.3, 15.8, 13.0, "oak"), (6.4, 12.8, 9.5, "spruce"), (10.6, 14.6, 12.0, "lime"), (15.4, 13.6, 11.5, "oak")]
    far = []
    x = -36.0
    k = 0
    while x < 36:
        far.append((x, r.uniform(25, 33), r.uniform(10, 15), ("oak", "lime", "spruce", "oak", "lime")[k % 5]))
        x += r.uniform(3.2, 5.0)
        k += 1
    for name, trees, mat in (("FarTrees", mid, M.far_mid), ("FarTreeLine", far, M.far_back)):
        parts = []
        for x, y, h, cell in trees:
            u0, v0, u1, v1 = T.FAR_CELLS[cell]
            base = Vector((x, y, -0.3))
            tow = EYE - base
            tow.z = 0
            tow.normalize()
            side = Vector((0, 0, 1)).cross(tow).normalized()
            w = h
            mirror = r.random() < 0.5
            ua, ub = (u1, u0) if mirror else (u0, u1)
            parts.append(L.quad(base - side * w / 2, base + side * w / 2, base + side * w / 2 + Vector((0, 0, h)),
                                base - side * w / 2 + Vector((0, 0, h)), uv=((ua, v0), (ub, v0), (ub, v1), (ua, v1))))
        mb = L.MeshBuilder()
        mb.add(L.merge(*parts), mat)
        mb.build(name)


def window(parts: list, M: Mats, c: Vector, w: float, h: float, normal: Vector, bars: bool = True) -> None:
    """A window on a wall: dark glass, a white frame and glazing bars."""
    side = Vector((0, 0, 1)).cross(normal).normalized()
    up = Vector((0, 0, 1))
    g = c + normal * 0.01
    parts.append((L.quad(g - side * w / 2 - up * h / 2, g + side * w / 2 - up * h / 2, g + side * w / 2 + up * h / 2,
                         g - side * w / 2 + up * h / 2), M.glass))
    t = 0.07
    f = c + normal * 0.03
    for dz in (-h / 2, h / 2):
        parts.append((L.board(f - side * (w / 2 + t / 2) + up * dz, f + side * (w / 2 + t / 2) + up * dz, t, 0.04, up=normal), M.trim))
    for dx in (-w / 2, w / 2):
        parts.append((L.board(f + side * dx - up * h / 2, f + side * dx + up * h / 2, t, 0.04, up=normal), M.trim))
    if bars:
        parts.append((L.board(f - up * h / 2, f + up * h / 2, 0.03, 0.03, up=normal), M.trim))
        parts.append((L.board(f - side * w / 2, f + side * w / 2, 0.03, 0.03, up=normal), M.trim))


def gable_house(M: Mats, w, d, wall, ridge, over, wall_mat, roof_mat, tile_wall, tile_roof) -> list:
    """A box with a pitched roof, centred on the origin, ridge along X (the
    gable ends face +-X). Returns (part, material) pairs."""
    parts = [(L.box(w, d, wall, (0, 0, wall / 2)), wall_mat)]
    slope = math.hypot(d / 2 + over, ridge - wall + 0.05)
    for s in (-1, 1):
        p0 = (-w / 2 - over, s * (d / 2 + over), wall - 0.05)
        p1 = (w / 2 + over, s * (d / 2 + over), wall - 0.05)
        p2 = (w / 2 + over, 0, ridge)
        p3 = (-w / 2 - over, 0, ridge)
        q = L.quad(p0, p1, p2, p3, uv=((0, 0), ((w + 2 * over) * tile_roof, 0), ((w + 2 * over) * tile_roof, slope * tile_roof), (0, slope * tile_roof)))
        parts.append((q if s < 0 else L.flip(q), roof_mat))
        parts.append((L.board((p0[0], p0[1], p0[2] - 0.03), (p1[0], p1[1], p1[2] - 0.03), 0.06, 0.06), M.trim))
    for s in (-1, 1):
        x = s * w / 2
        parts.append((([Vector((x, -d / 2, wall)), Vector((x, d / 2, wall)), Vector((x, 0, ridge))],
                       [(0, 1, 2) if s > 0 else (2, 1, 0)], None), wall_mat))
    return parts


def place(mb: L.MeshBuilder, parts: list, loc, rot_z: float, tiles: dict) -> None:
    for part, mat in parts:
        mb.add(L.xform(part, loc, (0, 0, rot_z)), mat, uv_scale=tiles.get(mat.name) if part[2] is None else None)


def buildings(M: Mats) -> None:
    tiles = {M.siding.name: 1 / 1.2, M.house.name: 1 / 3.0, M.brick.name: 1.0}
    # the garden shed behind the hedge, right; its gable end and a window face us
    mb = L.MeshBuilder()
    shed = gable_house(M, 2.4, 1.9, 2.05, 2.75, 0.14, M.siding, M.shingle, 1 / 1.2, 1 / 1.0)
    window(shed, M, Vector((1.205, 0.35, 1.5)), 0.55, 0.45, Vector((1, 0, 0)))
    place(mb, shed, (4.7, 8.0, 0), math.radians(-90), tiles)
    mb.build("Shed")
    # the neighbour's house, far left: roof, upper windows and a chimney over the hedge
    hb = L.MeshBuilder()
    house = gable_house(M, 9.5, 7.0, 5.6, 8.8, 0.4, M.house, M.shingle, 1 / 3.0, 1 / 2.0)
    for wx in (-2.6, 0.2, 2.8):
        window(house, M, Vector((wx, -3.51, 4.2)), 1.0, 1.25, Vector((0, -1, 0)))
    house.append((L.box(0.7, 0.7, 2.4, (2.4, 1.2, 8.5)), M.brick))
    place(hb, house, (-9.8, 20.0, 0), 0.0, tiles)
    hb.build("House")


# ---------------------------------------------------------------- build


def build() -> dict:
    M = Mats()
    perches: list = []
    slots: dict = {}
    cards: list = []
    ground(M)
    posts = fence(M, perches)
    make_trees(M, slots, perches)
    hedge(M, cards)
    near = yard_near.near_shrub(M, perches, lawn_h)
    yard_near.ground_patches(M, perches, lawn_h)
    shrubs(M, cards)
    cards_mesh(M, cards, "Plants")
    distant(M)
    buildings(M)
    # last, so it can check that nothing built hides a bird there
    yard_near.hedge_perches(perches, hedge_y, hedge_crest, in_view)

    def toward_player(p: Vector) -> Vector:
        d = EYE - p
        d.z = 0
        return d.normalized()

    def across_branch(p: Vector, tg: Vector) -> Vector:
        """Level and square to the branch (so the loop's axis lies along it),
        turned towards the player."""
        t = Vector((tg.x, tg.y, 0)).normalized()
        f = Vector((-t.y, t.x, 0))
        return f if f.dot(toward_player(p)) >= 0 else -f

    for key, name in (("tube", "Slot_tube"), ("pinecone", "Slot_pinecone")):
        hook, tg, rad = slots[key]
        L.oriented_empty(name, hook, (0, 0, 1), across_branch(hook, tg))
        print(f"[yard] {name}: branch radius {rad * 100:.1f} cm (loop fits {LOOP_R * 100:.1f} cm)")
    house = L.g2b(HOUSE_AT)
    L.oriented_empty("Slot_house", house, (0, 0, 1), toward_player(house))
    bath = L.g2b(BATH_AT)
    L.oriented_empty("Slot_bath", bath, (0, 0, 1), toward_player(bath))
    # the trail camera: strapped to a fence post, facing the feeders
    ctop, base = posts[CAM_POST]
    zc = 1.24
    centre = base + (ctop - base) * (zc / ctop.z)
    look = (L.g2b(TUBE_AT) + L.g2b(CONE_AT) + house + bath) / 4 - centre
    look.z = 0
    look.normalize()
    # the camera's back is a strap's width off the post (its strap wraps a
    # post 7.2 cm in radius centred that far behind its origin)
    cam = centre + look * 0.072
    L.oriented_empty("Slot_cam", cam, (0, 0, 1), look)

    # Perch_<stage>_<n>: the stage a bird reaches on its way in (tree, fence,
    # hedge, near, ground), numbered from 1, left to right
    stage_of = {"branch": "tree", "rail1": "fence", "rail2": "fence", "post": "fence"}
    by_stage: dict = {}
    for p, up, face, kind in perches:
        by_stage.setdefault(stage_of.get(kind, kind), []).append((p, up, face))
    for stage, ps in by_stage.items():
        ps.sort(key=lambda q: (round(q[0].x, 3), q[0].y))
        for i, (p, up, face) in enumerate(ps):
            L.oriented_empty(f"Perch_{stage}_{i + 1}", p, up, face)
    return {"perches": {k: len(v) for k, v in by_stage.items()}, "tris": L.count_tris(), "near": near}
