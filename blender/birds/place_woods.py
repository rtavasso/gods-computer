"""The woods: you stand on a woodland trail in deep leaf litter. Trunks of
every age stand round you (a broad old oak, a smooth grey beech with low
limbs, maples and thin poles), the wood going on grey-green beyond; ferns
along the trail; a mossy log sawn through where the trail crosses it, and
an older one further in; a dead snag riddled with woodpecker holes; a
flowering dogwood's layered branches in the understory; and a young maple's
low limb reaching out toward your hand.

Blender coordinates (Z up): eyes at (0, 0, 1.6), looking +Y.

Perches: 'tree' the beech's low limbs and the snag's broken stubs, 'fence'
the logs' tops, 'hedge' the dogwood's layered branches, 'near' the young
maple's low limb about a metre from the hand, 'ground' the trail ahead.
Slot_product beside the trail, Slot_bag on a stump.
"""

from __future__ import annotations

import math
import random

from mathutils import Vector

import place_lib as P
import place_tex as PT
import yard_lib as L
import yard_tex as T
from place_lib import EYE
from yard_tree import Tree

TRAIL_W = 0.5  # half width
BEECH = Vector((2.75, 4.9, 0.0))
OAK = Vector((-2.9, 5.6, 0.0))
SNAG = Vector((1.35, 6.6, 0.0))
DOGWOOD = Vector((-1.95, 4.1, 0.0))
MAPLE = Vector((-1.75, 1.55, 0.0))  # the young maple whose low limb reaches to you
STUMP = Vector((-0.92, 2.75, 0.0))
LOG = (Vector((0.72, 3.05, 0.0)), Vector((2.7, 3.85, 0.0)), 0.21)
LOG2 = (Vector((-1.75, 6.95, 0.0)), Vector((-3.8, 6.35, 0.0)), 0.16)
PRODUCT = (0.36, 1.9)


def trail_x(y: float) -> float:
    """The trail's centre line: past you and bending away left."""
    return 0.05 + 0.02 * y - 0.035 * max(0.0, y - 3.0) ** 2


def on_trail(x: float, y: float, pad: float = 0.0) -> float:
    return TRAIL_W + pad - abs(x - trail_x(y))


def ground_h(x: float, y: float) -> float:
    h = 0.06 * P.fbm3((x * 0.35, y * 0.35, 11), 3, 2, 1.0) + 0.012 * max(0.0, y) + 0.03 * P.fbm3((x * 1.2, y * 1.2, 5), 2, 2, 1.0)
    inside = on_trail(x, y)
    if inside > -0.25:
        h -= 0.03 * min(1.0, (inside + 0.25) / 0.35)
    return h


class Mats(P.Mats):
    def __init__(self) -> None:
        super().__init__()
        atlas, self.cells = PT.woods_atlas()
        atlas = PT.shrink(atlas, 1536)
        self.plants = self.add("woods_plants", atlas, 66, rough=0.8, clip=True, img_name="woods_atlas")
        self.ground = self.add("leaf_litter", PT.shrink(PT.leaf_litter(1024), 512), 62, rough=1.0)
        self.trail = self.add("trail", PT.leaf_litter(512, 513, trail=True), 62, rough=1.0)
        self.oak = self.add("oak_bark", PT.oak_bark(512), 60, rough=0.95)
        self.beech = self.add("beech_bark", PT.beech_bark(384), 60, rough=0.85)
        self.maple = self.add("maple_bark", T.bark(384, 553, tone=(0.86, 0.82, 0.78)), 60, rough=0.95)
        self.snag = self.add("snag_wood", T.wood(384, 557, weathered=True), 62, rough=0.95)
        self.moss = self.add("mossy_bark", PT.mossy_bark(384), 60, rough=1.0)
        self.cut = self.add("log_end", None, color=(0.62, 0.5, 0.36), rough=0.95)
        self.hole = self.add("hole", None, color=(0.08, 0.06, 0.05), rough=1.0)


# ---------------------------------------------------------------- ground


def ground(M: Mats) -> None:
    xs = [-60, -40, -28, -20, -14, -10, -7] + [x * 0.5 for x in range(-12, 13)] + [7, 10, 14, 20, 28, 40, 60]
    ys = [-5, -2.5, -1, 0] + [0.5 + 0.45 * k for k in range(18)] + [9, 10.5, 12.5, 15, 18, 22, 27, 33, 40, 50, 62]
    P.grid_ground("Ground", M.ground, ground_h, xs, ys, 1 / 2.2)
    mb = L.MeshBuilder()
    ys2 = [-4 + 0.3 * k for k in range(30)] + [5.0 + 0.4 * k for k in range(25)] + [15.5 + 1.0 * k for k in range(10)]
    nx = 4
    tile = 1 / 1.6

    def pp(i, j):
        y = ys2[j]
        a = -1 + 2 * i / nx
        x = trail_x(y) + a * (TRAIL_W + 0.08)
        return (x, y, ground_h(x, y) + 0.008)

    mb.add(L.grid(nx, len(ys2) - 1, pp, lambda i, j: ((-1 + 2 * i / nx) * (TRAIL_W + 0.08) * tile, ys2[j] * tile)), M.trail)
    mb.build("Trail")


# ---------------------------------------------------------------- trunks


def trunk_part(base: Vector, rad: float, height: float, seed: int, lean=(0.0, 0.0), flare: float = 0.25, n: int = 10) -> L.Part:
    """A straight-ish tapering trunk with a root flare, UVs wrapped round."""
    r = random.Random(seed)
    rings = [z for z in (0.0, 0.12, 0.35, 0.8, 1.8, 3.5, 6.0) if z < height - 0.05] + [height]
    v, f, uv = [], [], []
    bend = Vector((r.gauss(0, 0.04), r.gauss(0, 0.04), 0))
    for k, z in enumerate(rings):
        t = z / height
        rr = rad * (1 - 0.35 * t) * (1 + flare * math.exp(-z / 0.28))
        c = base + Vector((lean[0] * z, lean[1] * z, z - 0.05)) + bend * (t * t * height)
        for j in range(n + 1):
            a = 2 * math.pi * (j % n) / n
            lump = 1 + 0.05 * math.sin(a * 3 + seed) * (1 + 2 * math.exp(-z / 0.3))
            v.append(c + Vector((math.cos(a) * rr * lump, math.sin(a) * rr * lump, 0)))
    reps = max(1, round(2 * math.pi * rad / 0.5))
    for k in range(len(rings) - 1):
        for j in range(n):
            a0 = k * (n + 1) + j
            f.append((a0, a0 + 1, a0 + n + 2, a0 + n + 1))
            uv.append(((j / n * reps, rings[k] / 1.0), ((j + 1) / n * reps, rings[k] / 1.0),
                       ((j + 1) / n * reps, rings[k + 1] / 1.0), (j / n * reps, rings[k + 1] / 1.0)))
    return v, f, uv


TRUNKS = [
    # x, y, radius, kind
    (6.6, 6.4, 0.3, "maple"), (-6.8, 4.8, 0.32, "oak"), (1.1, 9.2, 0.16, "maple"), (-1.5, 10.6, 0.2, "maple"),
    (3.7, 10.0, 0.22, "beech"), (-4.7, 8.4, 0.26, "maple"), (0.4, 13.8, 0.18, "maple"), (-3.3, 14.6, 0.3, "oak"),
    (5.6, 13.2, 0.2, "maple"), (-6.6, 11.6, 0.22, "beech"), (2.5, 17.2, 0.25, "maple"), (-1.1, 19.2, 0.2, "beech"),
    (8.6, 16.2, 0.3, "oak"), (-9.2, 17.0, 0.28, "maple"), (4.7, 22.0, 0.25, "maple"), (-5.2, 24.0, 0.3, "beech"),
    (1.2, 26.0, 0.22, "maple"), (-11.0, 9.0, 0.3, "maple"), (11.5, 10.5, 0.28, "beech"), (-2.4, 30.0, 0.3, "oak"),
    (7.5, 28.0, 0.26, "maple"), (-8.0, 29.0, 0.24, "maple"), (13.0, 22.0, 0.3, "maple"), (-14.0, 21.0, 0.3, "beech"),
    # poles: young trees, thin and straight
    (-0.75, 7.6, 0.055, "maple"), (2.0, 12.0, 0.07, "maple"), (-2.6, 12.4, 0.06, "beech"), (4.6, 7.2, 0.06, "maple"),
    (-4.1, 3.6, 0.07, "maple"), (3.3, 15.5, 0.06, "maple"),
]


def trunks(M: Mats) -> list:
    """Every standing trunk but the snag and the three trees with limbs,
    up out of the frame; returns (x, y, radius) for keeping cards off."""
    mbs = {"oak": L.MeshBuilder(), "beech": L.MeshBuilder(), "maple": L.MeshBuilder()}
    mats = {"oak": M.oak, "beech": M.beech, "maple": M.maple}
    out = []
    r = random.Random(61)
    for k, (x, y, rad, kind) in enumerate(TRUNKS + [(OAK.x, OAK.y, 0.4, "oak")]):
        base = Vector((x, y, ground_h(x, y)))
        hgt = 16.0 if rad > 0.1 else 9.0
        part = trunk_part(base, rad, hgt, 700 + k, lean=(r.gauss(0, 0.012), r.gauss(0, 0.012)),
                          flare=0.35 if kind == "oak" else 0.22, n=12 if rad > 0.28 else 9 if rad > 0.1 else 6)
        mbs[kind].add(part, mats[kind])
        out.append((x, y, rad))
    for kind, mb in mbs.items():
        mb.build({"oak": "Oaks", "beech": "Beeches", "maple": "Maples"}[kind])
    return out


def canopy(M: Mats, stems: list) -> None:
    """The lowest leaves of the trees round you, where the frame's top edge
    can see them: clusters of twig cards off the trunks at 4-9 m."""
    r = random.Random(71)
    leaves = []
    for x, y, rad in stems:
        d = math.hypot(x, y)
        if d < 7 or rad < 0.1:
            continue
        top_seen = EYE.z + d * math.tan(math.radians(14))
        for _ in range(3 if d < 20 else 2):
            a = r.uniform(0, 2 * math.pi)
            off = r.uniform(0.6, 2.4)
            c = Vector((x + math.cos(a) * off, y + math.sin(a) * off, r.uniform(max(4.2, top_seen - 3.0), top_seen + 1.0)))
            for _ in range(14):
                p = c + Vector((r.gauss(0, 0.8), r.gauss(0, 0.8), r.gauss(0, 0.35)))
                dd = Vector((r.gauss(0, 0.6), r.gauss(0, 0.6), r.gauss(-0.2, 0.4))).normalized()
                leaves.append((p, dd, r.uniform(0.7, 1.1), r.choice(["maple", "maple", "beech"])))
    mb = L.MeshBuilder()
    mb.add(P.cards(M.cells, leaves, 73), M.plants)
    mb.build("Canopy")


# ---------------------------------------------------------------- trees with limbs


def beech(M: Mats, perches: P.Perches) -> None:
    """A beech with low, near-level limbs reaching over the trail's edge."""
    t = Tree(7101, BEECH)
    r = t.r
    b = BEECH + Vector((0, 0, ground_h(BEECH.x, BEECH.y) - 0.05))
    t.limb([b, b + Vector((0.02, 0.0, 2.0)), b + Vector((0.05, 0.05, 5.0)), b + Vector((0.08, 0.1, 9.0))], 0.24, 0.12, depth=0, name="trunk", per=3)

    def at(x, y, z):
        return b + Vector((x, y, z))

    for name, pts, r0 in [
        ("l1", [at(-0.1, -0.05, 1.95), at(-0.8, -0.3, 2.05), at(-1.6, -0.5, 2.2), at(-2.2, -0.7, 2.45)], 0.07),
        ("l2", [at(-0.1, 0.05, 2.5), at(-0.7, 0.4, 2.65), at(-1.5, 0.7, 2.75), at(-2.1, 1.0, 3.0)], 0.06),
        ("l3", [at(0.05, -0.1, 2.25), at(0.3, -0.9, 2.4), at(0.2, -1.7, 2.55), at(0.0, -2.2, 2.8)], 0.06),
        ("l4", [at(0.1, 0.0, 3.1), at(0.8, -0.2, 3.3), at(1.5, -0.3, 3.6)], 0.055),
        ("l5", [at(-0.05, 0.1, 3.3), at(-0.6, -0.6, 3.4), at(-1.1, -1.2, 3.5)], 0.05),
    ]:
        t.limb(pts, r0, 0.012, 1, name, per=4)
    for lb in list(t.branches[1:]):
        t.ramify(lb, 1, 3, 0.75, 0.3, lambda p, d: (p + d * 0.3 - EYE).length < 2.4 or (p + d * 0.3).z < 1.4)
    chosen = P.tree_perches(t, perches, depth_max=2, zr=(1.7, 3.3), limit=8, near_side=lambda q: q.y < BEECH.y + 0.2)

    def keep_clear(p: Vector) -> bool:
        return any((p - q).length < 0.2 for q in chosen) or any(P.on_sight_line(p, q + Vector((0, 0, 0.05)), 0.3) for q in chosen)

    t.foliate(density=1.9, size=0.4, min_depth=2, keep_clear=keep_clear)
    wood, leaves = t.mesh_parts(0.3)
    mb = L.MeshBuilder()
    mb.add(wood, M.beech)
    mb.build("Beech")
    del r
    mb = L.MeshBuilder()
    mb.add(P.remap_tree_leaves(leaves, M.cells["beech"], M.cells["beech"]), M.plants, smooth=True)
    mb.build("BeechLeaves")


def dogwood(M: Mats, perches: P.Perches) -> None:
    """A flowering dogwood: a short trunk and its branches in level tiers,
    leaves along their tops; birds wait on the tiers (hedge)."""
    t = Tree(7203, DOGWOOD)
    b = DOGWOOD + Vector((0, 0, ground_h(DOGWOOD.x, DOGWOOD.y) - 0.04))
    t.limb([b, b + Vector((0.04, 0.02, 0.6)), b + Vector((0.0, 0.05, 1.1))], 0.07, 0.05, depth=0, name="trunk", per=3)
    fork = b + Vector((0.0, 0.05, 1.05))
    tiers = [(1.25, [(1.3, -0.5), (-1.0, -0.6), (0.2, 1.2), (-0.9, 0.8)]), (1.75, [(1.2, 0.1), (-0.4, -1.1), (-1.2, 0.3)]),
             (2.2, [(0.7, -0.6), (-0.8, 0.2), (0.3, 0.8)])]
    for z, dirs in tiers:
        for k, (dx, dy) in enumerate(dirs):
            e = b + Vector((dx, dy, z + 0.08))
            m = b + Vector((dx * 0.45, dy * 0.45, z - 0.05))
            t.limb([fork, m, e], 0.035, 0.01, 1, f"tier{z}_{k}", per=4)
    for lb in list(t.branches[1:]):
        t.ramify(lb, 1, 3, 1.3, 0.35, None, scale=0.6)
    # hedge perches: on the tiers' outer halves, in view
    cands = []
    for br in t.branches:
        if br.depth != 1:
            continue
        Lb = br.length()
        for s in (0.55, 0.75, 0.9):
            p, tg, rad = br.at(Lb * s)
            top = p + Vector((0, 0, rad))
            if P.in_view(top, 0.88) and P.stage_ok(top, "hedge") and top.y < DOGWOOD.y + 0.3:
                cands.append((top, tg))
    chosen = []
    for top, tg in cands:
        if any((top - q).length < 0.35 for q in chosen):
            continue
        chosen.append(top)
        perches.add(top, "hedge", P.across(tg, top, 0.4))

    def keep_clear(p: Vector) -> bool:
        return any((p - q).length < 0.18 for q in chosen) or any(P.on_sight_line(p, q + Vector((0, 0, 0.05)), 0.26) for q in chosen)

    t.foliate(density=2.0, size=0.34, min_depth=1, keep_clear=keep_clear)
    wood, leaves = t.mesh_parts(0.2)
    mb = L.MeshBuilder()
    mb.add(wood, M.maple)
    mb.build("Dogwood")
    mb = L.MeshBuilder()
    mb.add(P.remap_tree_leaves(leaves, M.cells["dogwood"], M.cells["dogwood"]), M.plants, smooth=True)
    mb.build("DogwoodLeaves")


def low_limb(M: Mats, perches: P.Perches) -> None:
    """A young maple at the trail's edge, its trunk going up out of the
    frame and one low limb reaching out toward you at hand height, ending
    about a metre from your palm (the 'near' perches)."""
    t = Tree(7307, MAPLE)
    b = MAPLE + Vector((0, 0, ground_h(MAPLE.x, MAPLE.y) - 0.04))
    t.limb([b, b + Vector((0.02, 0.03, 1.5)), b + Vector((0.05, 0.08, 4.0)), b + Vector((0.08, 0.12, 7.0))], 0.1, 0.05, depth=0,
           name="trunk", per=3)
    j = b + Vector((0.03, 0.03, 1.18))
    reach = t.limb([j, j + Vector((0.3, -0.06, 0.1)), j + Vector((0.62, -0.18, 0.14)), j + Vector((0.92, -0.3, 0.1)),
                    j + Vector((1.12, -0.42, 0.06))], 0.034, 0.008, 1, "reach", per=4)
    t.limb([b + Vector((0.0, 0.0, 2.3)), b + Vector((-0.4, 0.5, 2.6)), b + Vector((-0.9, 0.9, 3.1))], 0.03, 0.008, 1, "back", per=4)
    t.limb([b + Vector((0.02, 0.05, 2.9)), b + Vector((0.6, 0.6, 3.1)), b + Vector((1.0, 1.1, 3.4))], 0.03, 0.008, 1, "up", per=4)
    t.ramify(reach, 1, 2, 0.8, 0.3, lambda p, d: P.near_eye_line(p + d * 0.2, P.PALM, 16), scale=0.6)
    for lb in t.branches[2:4]:
        t.ramify(lb, 1, 2, 0.8, 0.3, None, scale=0.7)
    # near perches along the reach
    chosen = []
    Lb = reach.length()
    s = 0.2
    while s < Lb - 0.04:
        p, tg, rad = reach.at(s)
        s += 0.05
        top = p + Vector((0, 0, rad))
        if not P.stage_ok(top, "near") or not P.in_view(top, 0.95):
            continue
        if any((top - q).length < 0.2 for q in chosen):
            continue
        chosen.append(top)
        perches.add(top, "near", (P.toward_player(top) + (P.PALM - top).normalized()).normalized())

    def keep_clear(p: Vector) -> bool:
        return (P.near_eye_line(p, P.PALM, 14) or any((p - q).length < 0.16 for q in chosen)
                or any(P.on_sight_line(p, q + Vector((0, 0, 0.04)), 0.2) for q in chosen))

    t.foliate(density=1.7, size=0.32, min_depth=1, keep_clear=keep_clear)
    wood, leaves = t.mesh_parts(0.2)
    mb = L.MeshBuilder()
    mb.add(wood, M.maple)
    mb.build("YoungMaple")
    mb = L.MeshBuilder()
    mb.add(P.remap_tree_leaves(leaves, M.cells["maple"], M.cells["maple"]), M.plants, smooth=True)
    mb.build("YoungMapleLeaves")


# ---------------------------------------------------------------- the snag, the logs, the stump


def snag(M: Mats, perches: P.Perches) -> None:
    """A dead tree, its top long gone: grey wood, a few broken limb stubs,
    a column of woodpecker holes on the side facing you."""
    base = SNAG + Vector((0, 0, ground_h(SNAG.x, SNAG.y)))
    rad = 0.17
    height = 5.4
    v, f, uv = trunk_part(base, rad, height, 811, lean=(0.006, -0.004), flare=0.3, n=10)
    mb = L.MeshBuilder()
    mb.add((v, f, uv), M.snag)
    # a jagged broken top
    top = base + Vector((0.006 * height, -0.004 * height, height - 0.05))
    rt = rad * 0.65
    pts = []
    for k in range(10):
        a = 2 * math.pi * k / 10
        pts.append(top + Vector((math.cos(a) * rt, math.sin(a) * rt, 0)))
    tips = []
    rr = random.Random(5)
    for k in range(10):
        a = 2 * math.pi * (k + 0.5) / 10
        tips.append(top + Vector((math.cos(a) * rt * 0.6, math.sin(a) * rt * 0.6, rr.uniform(0.05, 0.6))))
    for k in range(10):
        mb.add(([pts[k], pts[(k + 1) % 10], tips[k]], [(0, 1, 2)], [((0, 0), (0.2, 0), (0.1, 0.5))]), M.snag)
    # stubs: where limbs broke off; birds stand on their tops
    tow = P.toward_player(base)
    for z, a, Ls in ((2.05, -1.1, 0.34), (2.55, 0.9, 0.3), (2.95, -0.2, 0.26), (1.75, 2.4, 0.28), (3.2, 1.9, 0.3)):
        d = Vector((math.cos(a), math.sin(a), 0.12)).normalized()
        o = base + Vector((0, 0, z))
        mb.add(L.tube([o, o + d * (rad * 0.9 + Ls * 0.5), o + d * (rad * 0.9 + Ls)], [0.045, 0.04, 0.032], n=6, caps=True,
                      uv_tile=3.0), M.snag)
        p = o + d * (rad * 0.9 + Ls * 0.6) + Vector((0, 0, 0.04))
        if P.in_view(p, 0.88) and P.stage_ok(p, "tree") and d.dot(tow) > -0.3:
            perches.add(p, "tree", P.across(d, p, 0.4))
    mb.build("Snag")
    # woodpecker holes: dark ovals on the side facing you, a pale rim of fresh chips
    mb = L.MeshBuilder()
    side = Vector((tow.x, tow.y, 0)).normalized()
    for z, turn, s in ((2.05, 0.2, 1.35), (2.5, -0.22, 1.1), (2.95, 0.08, 1.45), (1.7, -0.12, 1.0), (3.6, 0.3, 1.2)):
        n = P.rot_z(side, turn)
        rz = rad * (1 - 0.35 * z / height)
        c = base + Vector((0.006 * z, -0.004 * z, z)) + n * (rz * 1.04 + 0.004)
        up = Vector((0, 0, 1))
        x = up.cross(n).normalized()
        ring = []
        for k in range(12):
            a = 2 * math.pi * k / 12
            ring.append(c + x * math.cos(a) * 0.032 * s + up * math.sin(a) * 0.042 * s)
        mb.add(([c] + ring, [(0, 1 + k, 1 + (k + 1) % 12) for k in range(12)], [((0.5, 0.5), (0.5, 0.5), (0.5, 0.5))] * 12), M.hole)
    mb.build("SnagHoles")


def log(M: Mats, a: Vector, b: Vector, rad: float, seed: int, perches: P.Perches, cut_end: bool) -> list:
    """A fallen log, half sunk in the leaves, its top gone to moss; perches
    along its top."""
    r = random.Random(seed)
    pts = []
    radii = []
    n = 8
    for k in range(n + 1):
        t = k / n
        p = a + (b - a) * t
        p.z = ground_h(p.x, p.y) + rad * 0.55 + 0.02 * math.sin(t * 5 + seed)
        pts.append(p)
        radii.append(rad * (1 - 0.18 * t) * (1 + 0.06 * r.gauss(0, 1)))
    mb = L.MeshBuilder()
    mb.add(L.tube(pts, radii, n=10, caps=False, uv_tile=1.6, u_rep=2), M.moss)
    # the ends: a sawn face toward the trail, a broken one at the other end
    for end, rr, dirn in ((pts[0], radii[0], (pts[0] - pts[1]).normalized()), (pts[-1], radii[-1], (pts[-1] - pts[-2]).normalized())):
        ring = []
        up = Vector((0, 0, 1))
        x = dirn.cross(up).normalized()
        y2 = x.cross(dirn).normalized()
        for k in range(10):
            ang = 2 * math.pi * k / 10
            ring.append(end + x * math.cos(ang) * rr + y2 * math.sin(ang) * rr)
        c = end + dirn * (0.0 if cut_end else 0.04)
        mb.add(([c] + ring, [(0, 1 + (k + 1) % 10, 1 + k) for k in range(10)], [((0.5, 0.5),) * 3] * 10), M.cut)
    mb.build(f"Log{seed}")
    out = []
    for k in range(1, n):
        if k % 2:
            continue
        p = pts[k] + Vector((0, 0, radii[k] - 0.004))
        if P.in_view(p, 0.9) and P.stage_ok(p, "fence"):
            perches.add(p, "fence", P.across((b - a).normalized(), p, 0.35))
            out.append(p)
    return out


def stump(M: Mats) -> Vector:
    """A cut stump by the trail: the bag sits on it."""
    base = STUMP + Vector((0, 0, ground_h(STUMP.x, STUMP.y)))
    v, f, uv = trunk_part(base, 0.22, 0.48, 901, flare=0.4, n=10)
    mb = L.MeshBuilder()
    mb.add((v, f, uv), M.oak)
    top = base + Vector((0, 0, 0.43))
    rr = 0.22 * (1 - 0.35 * 0.43 / 0.48) * 1.0
    ring = [top + Vector((math.cos(2 * math.pi * k / 12) * rr, math.sin(2 * math.pi * k / 12) * rr, 0)) for k in range(12)]
    mb.add(([top] + ring, [(0, 1 + k, 1 + (k + 1) % 12) for k in range(12)], [((0.5, 0.5),) * 3] * 12), M.cut)
    mb.build("Stump")
    return top + Vector((0, 0, 0.002))


# ---------------------------------------------------------------- ferns and saplings


def understory(M: Mats, clear, logs: list) -> dict:
    """Ferns along the trail and round the logs and stumps, saplings and
    seedlings scattered through, the wood beyond as strips of cards."""
    r = random.Random(919)
    items = []

    def place(x, y, kind, size, lean=0.08):
        if on_trail(x, y, 0.05) > 0:
            return
        for tx, ty, rad in STEMS:
            if math.hypot(x - tx, y - ty) < rad + 0.1:
                return
        p = Vector((x, y, ground_h(x, y) - 0.03))
        d = Vector((r.gauss(0, lean), r.gauss(0, lean), 1)).normalized()
        if clear(p, d, size):
            return
        items.append((p, d, size, kind))

    for _ in range(900):
        y = r.uniform(-2.0, 16.0)
        side = 1 if r.random() < 0.5 else -1
        x = trail_x(y) + side * (TRAIL_W + abs(r.gauss(0.2, 1.4)))
        k = "fern" if r.random() < 0.45 else "fern2" if r.random() < 0.6 else "fern3"
        place(x, y, k, (0.68 if k != "fern3" else 0.55) * r.uniform(0.75, 1.25))
    for a, b in logs:
        for _ in range(26):
            t = r.random()
            p = a + (b - a) * t
            place(p.x + r.gauss(0, 0.5), p.y + r.gauss(0, 0.5), "fern" if r.random() < 0.5 else "fern3", r.uniform(0.48, 0.72))
    for _ in range(260):
        y = r.uniform(1.0, 24.0)
        x = r.uniform(-1, 1) * (3 + y * 0.9)
        place(x, y, "sapling", r.uniform(1.2, 2.4), lean=0.05)
    mb = L.MeshBuilder()
    mb.add(P.cards(M.cells, items, 515, face_player=0.45), M.plants)
    mb.build("Ferns")
    # the wood beyond, as strips facing you: two rows
    bands = []
    for row, (y0, y1, hh) in enumerate(((24.0, 30.0, 9.0), (34.0, 42.0, 12.0))):
        x = -48.0
        while x < 48.0:
            y = r.uniform(y0, y1)
            c = Vector((x, y, ground_h(x, y) - 0.2))
            tow = EYE - c
            tow.z = 0
            w = r.uniform(8.0, 11.0)
            bands.append(P.card_quad(c, Vector((0, 0, 1)), tow.normalized(), w, hh * r.uniform(0.9, 1.15),
                                     M.cells[["far", "far2", "far3"][int(r.random() * 3)]]))
            x += w * r.uniform(0.55, 0.8)
    mb = L.MeshBuilder()
    mb.add(L.merge(*bands), M.plants)
    mb.build("FarWoods")
    return {"cards": len(items), "bands": len(bands)}


STEMS: list = []


# ---------------------------------------------------------------- build


def build() -> dict:
    M = Mats()
    perches = P.Perches()
    ground(M)
    STEMS[:] = trunks(M) + [(BEECH.x, BEECH.y, 0.3), (SNAG.x, SNAG.y, 0.25), (DOGWOOD.x, DOGWOOD.y, 0.1),
                            (MAPLE.x, MAPLE.y, 0.12), (STUMP.x, STUMP.y, 0.3)]
    canopy(M, STEMS)
    beech(M, perches)
    dogwood(M, perches)
    low_limb(M, perches)
    snag(M, perches)
    log(M, LOG[0], LOG[1], LOG[2], 1, perches, True)
    log(M, LOG2[0], LOG2[1], LOG2[2], 2, perches, False)
    bag = stump(M)
    r = random.Random(1401)
    for y, off in ((2.3, -0.2), (2.6, 0.18), (3.0, -0.04), (3.4, 0.22), (3.8, -0.25)):
        # Step along the trail until the litter is low enough to read as open ground.
        for k in range(8):
            yy = y - 0.08 * k
            x = trail_x(yy) + off
            z = ground_h(x, yy) + 0.008
            if abs(z) < 0.036:
                break
        p = Vector((x, yy, z))
        perches.add(p, "ground", P.rot_z(P.toward_player(p), r.uniform(-0.6, 0.6)))
    product = Vector((PRODUCT[0], PRODUCT[1], ground_h(*PRODUCT) + 0.008))
    clear = P.sight_clear(perches.points() + [bag + Vector((0, 0, 0.05)), product + Vector((0, 0, 0.12))],
                          [(product, 0.35), (bag, 0.3)])
    info = understory(M, clear, [(LOG[0], LOG[1]), (LOG2[0], LOG2[1])])
    tr = P.Tracer(M)
    dropped = perches.prune(lambda p, st: P.stage_ok(p, st) and tr.bird_seen(p))
    P.slot("Slot_product", product)
    P.slot("Slot_bag", bag)
    counts = perches.write()
    return {"perches": counts, "dropped": dropped, "tris": L.count_tris(), **info}
