"""The wildflower meadow (step 6's first habitat), late summer, early
morning: you stand in tall grass and flowers at the left edge of a mown path
that runs ahead and bends away left; dry teasel and mullein seedheads stand
near you (where a bird stops on its way to your hand), goldenrod, purple
coneflower, Queen Anne's lace, black-eyed Susan and asters through the
grass; an old zig-zag split-rail fence crosses the meadow at 6-7 m, broken
where the path goes through, a few lone weathered posts beyond it; a lone
hawthorn to the right with red haws; the meadow rises gently to a tree line.

Blender coordinates (Z up, +Y away from the player, eyes at (0, 0, 1.6)).
Empties: Perch_<stage>_<n> (tree: the hawthorn's limbs; fence: the rails'
tops and post tops; hedge: tall seedheads 3.5-6 m out; near: the teasel and
mullein heads about a metre from the hand; ground: the mown path in front
of you) and Slot_product (on the path, in view) and Slot_bag (a lone post's
top). The distant trees are FarTrees / FarTreeLine, like the yard's.
"""

from __future__ import annotations

import math
import random

from mathutils import Vector

import place_lib as P
import place_plants as PP
import place_tex as PT
import yard_lib as L
import yard_scene
import yard_tex as T
from yard_tree import Tree

EYE = P.EYE
PATH_W = 0.62  # half width
HAW = Vector((2.35, 5.6, 0.0))
BAG_POST = (0.86, 5.38)
PRODUCT = (0.52, 1.95)


def path_x(y: float) -> float:
    """The mown path's centre line: passes on your right and bends away left."""
    return 0.8 - 0.06 * y - 0.018 * max(0.0, y) ** 2


def on_path(x: float, y: float, pad: float = 0.0) -> float:
    """How far inside the path (x, y) is (negative outside)."""
    return PATH_W + pad - abs(x - path_x(y))


def ground_h(x: float, y: float) -> float:
    rise = 0.012 * max(0.0, y - 6.0) ** 1.25
    h = 0.03 * P.fbm3((x * 0.5, y * 0.5, 0), 3, 2, 1.0) + rise + 0.2 * max(0.0, y - 14) / 30 * P.fbm3((x * 0.05, y * 0.05, 3), 4, 2, 1.0)
    inside = on_path(x, y)
    if inside > -0.2:
        h -= 0.02 * min(1.0, (inside + 0.2) / 0.3)
    return h


class Mats(P.Mats):
    def __init__(self) -> None:
        super().__init__()
        atlas, self.cells = PT.meadow_atlas()
        atlas = PT.shrink(atlas, 1536)
        self.plants = self.add("meadow_plants", atlas, 66, rough=0.8, clip=True, img_name="meadow_atlas")
        self.ground = self.add("meadow_ground", PT.shrink(PT.meadow_ground(1024), 512), 62, rough=1.0)
        self.path = self.add("mown_path", PT.mown_path(512), 66, rough=1.0)
        st = PT.stems()
        self.stem = {
            "drystem": self.add("dry_stem", st["drystem"], 72, rough=0.9),
            "drystem_dark": self.add("dry_stem_dark", st["drystem"], 72, color=(0.62, 0.52, 0.42), rough=0.9, img_name="dry_stem"),
            "teasel": self.add("teasel_head", st["teasel"], 72, rough=0.9, double=True),
            "mullein": self.add("mullein_spike", st["mullein"], 72, rough=0.95),
            "greenstem": self.add("green_stem", st["greenstem"], 72, rough=0.8, double=True),
            "mullein_leaf": self.add("mullein_leaf", st["greenstem"], 72, color=(1.25, 1.22, 1.12), rough=0.95, double=True, img_name="green_stem"),
            "cone": self.add("coneflower_cone", None, color=(0.58, 0.3, 0.12), rough=0.9),
            "ray": self.add("coneflower_ray", None, color=(0.78, 0.44, 0.64), rough=0.7, double=True),
        }
        self.bark = self.add("hawthorn_bark", T.bark(512, 13, tone=(0.94, 0.92, 0.9)), 62, rough=0.95)
        self.fence = self.add("fence_wood", T.wood(512, 37, weathered=True), 72, rough=0.92, img_name="wood_weathered")
        far = PT.far_trees(512)
        self.far_mid = self.add("far_trees", far, 72, rough=0.9, clip=True)
        self.far_back = self.add("far_trees_hazy", far, 72, color=(0.86, 0.93, 1.0), rough=0.9, clip=True, img_name="far_trees")


# ---------------------------------------------------------------- ground


def ground(M: Mats) -> None:
    xs = [-90, -60, -40, -28, -20, -14, -10] + [x * 0.5 for x in range(-16, 17)] + [10, 14, 20, 28, 40, 60, 90]
    ys = [-4, -2, -0.5, 0.5] + [1.0 + 0.4 * k for k in range(20)] + [9.5, 11, 13, 16, 20, 25, 31, 38, 48, 60, 72, 88]
    P.grid_ground("Ground", M.ground, ground_h, xs, ys, 1 / 2.6)
    # the mown path: a ribbon over the ground, its edges tucked under the grass
    mb = L.MeshBuilder()
    ys2 = [-4 + 0.3 * k for k in range(30)] + [5.0 + 0.5 * k for k in range(20)] + [15.5 + 1.0 * k for k in range(16)]
    nx = 6
    tile = 1 / 1.4

    def pp(i, j):
        y = ys2[j]
        a = -1 + 2 * i / nx
        x = path_x(y) + a * (PATH_W + 0.05)
        return (x, y, ground_h(x, y) + 0.006)

    part = L.grid(nx, len(ys2) - 1, pp, lambda i, j: ((-1 + 2 * i / nx) * (PATH_W + 0.05) * tile, ys2[j] * tile))
    mb.add(part, M.path)
    mb.build("Path")


# ---------------------------------------------------------------- the old fence


def fence(M: Mats, perches: P.Perches) -> dict:
    """A zig-zag (worm) split-rail fence: panels of stacked rails resting on
    each other at the corners, sagging and gapped with age; broken where the
    path goes through. Right of the path, a few lone posts of a fence long
    gone."""
    r = random.Random(611)
    mb = L.MeshBuilder()
    a = Vector((-5.7, 7.2, 0))
    b = Vector((-0.95, 5.35, 0))
    dirv = (b - a).normalized()
    side = Vector((-dirv.y, dirv.x, 0))
    n = 4
    seg = (b - a).length / n
    corners = []
    for i in range(n + 1):
        c = a + dirv * (seg * i) + side * (0.42 if i % 2 else -0.42)
        corners.append(Vector((c.x, c.y, ground_h(c.x, c.y))))
    tops = []
    for i in range(n):
        c0, c1 = corners[i], corners[i + 1]
        levels = 5 if i not in (1,) else 3  # one panel has lost its upper rails
        for k in range(levels):
            z0 = 0.14 + 0.2 * k + (0.1 if i % 2 else 0.0)
            za = c0.z + z0 + r.gauss(0, 0.015)
            zb = c1.z + z0 + 0.1 * (1 if i % 2 == 0 else -1) * 0.5 + r.gauss(0, 0.015)
            ax = (c1 - c0).normalized()
            p0 = Vector((c0.x, c0.y, za)) - ax * 0.18
            p1 = Vector((c1.x, c1.y, zb)) + ax * 0.18
            v, f, uv, frm = yard_scene.split_rail(r, p0, p1, w=0.12 + r.uniform(-0.01, 0.02), t=0.085)
            mb.add((v, f, uv), M.fence)
            if k == levels - 1:
                tops.append((p0, p1, frm))
    # a fallen rail lying in the grass in front of the broken panel
    c0, c1 = corners[1], corners[2]
    p0 = c0 + (c1 - c0) * 0.1 + Vector((0, -0.4, 0.05))
    p1 = c0 + (c1 - c0) * 0.85 + Vector((0, -0.2, 0.3))
    v, f, uv, _ = yard_scene.split_rail(r, p0, p1, w=0.11, t=0.08)
    mb.add((v, f, uv), M.fence)
    # lone posts right of the path
    posts = [BAG_POST, (1.7, 5.5), (3.55, 5.2), (5.6, 4.6)]
    post_tops = []
    for k, (x, y) in enumerate(posts):
        z0 = ground_h(x, y)
        h = (1.12 if k == 0 else 1.0 + r.uniform(0.0, 0.25))
        lean = (r.gauss(0, 0.03), r.gauss(0, 0.03))
        prof = []
        rings = 5
        nn = 8
        radii = [0.065 * (1 + r.gauss(0, 0.13)) for _ in range(nn)]
        v, f, uv = [], [], []
        for kk in range(rings + 1):
            z = -0.05 + (h + 0.05) * kk / rings
            for j in range(nn + 1):
                aa = 2 * math.pi * (j % nn) / nn + 0.2
                rr = radii[j % nn] * (1.0 - 0.05 * kk / rings)
                v.append(Vector((x + math.cos(aa) * rr + lean[0] * z, y + math.sin(aa) * rr + lean[1] * z, z0 + z)))
        for kk in range(rings):
            for j in range(nn):
                a0 = kk * (nn + 1) + j
                f.append((a0, a0 + 1, a0 + nn + 2, a0 + nn + 1))
                uv.append(((j / nn * 2, kk / rings * h * 3.3), ((j + 1) / nn * 2, kk / rings * h * 3.3),
                           ((j + 1) / nn * 2, (kk + 1) / rings * h * 3.3), (j / nn * 2, (kk + 1) / rings * h * 3.3)))
        top = [rings * (nn + 1) + j for j in range(nn)]
        # a weathered, rounded top
        ctr = Vector((x + lean[0] * h, y + lean[1] * h, z0 + h + 0.012))
        ci = len(v)
        v.append(ctr)
        for j in range(nn):
            f.append((top[j], top[(j + 1) % nn], ci))
            uv.append(((0.5, 0.5), (0.6, 0.5), (0.55, 0.6)))
        del prof
        mb.add((v, f, uv), M.fence)
        post_tops.append((Vector((x + lean[0] * h, y + lean[1] * h, z0 + h + 0.012)), k))
    mb.build("Fence")
    # perches: top rails (where they're whole) and lone post tops (not the bag's)
    for p0, p1, (sec, sd, up) in tops:
        top = max(bb for aa, bb in sec)
        for s in (0.2, 0.5, 0.8):
            p = p0 + (p1 - p0) * s + up * (top - 0.004)
            p.z -= 0.01 * math.sin(math.pi * s)
            if P.in_view(p, 0.92):
                perches.add(p, "fence", P.across((p1 - p0).normalized(), p, 0.3))
    for p, k in post_tops:
        if k == 0:
            continue
        if P.in_view(p, 0.92):
            perches.add(p + Vector((0, 0, 0.004)), "fence")
    return {"bag_post": post_tops[0][0], "fence_line": (a, b)}


# ---------------------------------------------------------------- the hawthorn


def hawthorn(M: Mats, perches: P.Perches) -> None:
    t = Tree(4407, HAW)
    r = t.r
    b = HAW + Vector((0, 0, ground_h(HAW.x, HAW.y) - 0.04))

    def wob(v, a=0.06):
        return Vector((v[0] + r.gauss(0, a), v[1] + r.gauss(0, a), v[2] + r.gauss(0, a * 0.6)))

    # the limbs were drawn round (3.05, 4.25); `o` moves them with the tree
    o = Vector((HAW.x - 3.05, HAW.y - 4.25, 0.0))

    def at(x, y, z, w=0.0):
        return (wob((x, y, z), w) if w else Vector((x, y, z))) + o

    t.limb([b + Vector((0, 0, -0.05)), b + Vector((-0.03, 0.02, 0.4)), b + Vector((-0.05, 0.0, 0.72))], 0.13, 0.1, depth=0, name="trunk", per=3)
    fork = b + Vector((-0.05, 0.0, 0.7))
    t.limb([fork, at(2.55, 4.05, 1.12), at(2.05, 3.86, 1.44), at(1.6, 3.74, 1.62), at(1.25, 3.68, 1.74)],
           0.055, 0.008, 1, "reach", per=3)
    t.limb([fork, at(3.1, 4.3, 1.9, 0.06), at(3.2, 4.45, 3.0, 0.06), at(3.05, 4.5, 4.1)], 0.08, 0.014, 1, "up", per=4)
    t.limb([fork, at(3.5, 4.9, 1.7, 0.06), at(3.9, 5.5, 2.6, 0.06), at(4.15, 5.9, 3.4)], 0.06, 0.01, 1, "back", per=4)
    t.limb([fork, at(3.8, 4.1, 1.25, 0.06), at(4.5, 3.95, 1.85, 0.06), at(5.0, 3.85, 2.4)], 0.06, 0.01, 1, "right", per=4)
    t.limb([fork + Vector((0, 0, 0.1)), at(2.95, 3.6, 1.4, 0.06), at(2.78, 3.05, 1.9, 0.06), at(2.7, 2.75, 2.35)], 0.05, 0.009, 1, "front", per=4)
    t.limb([fork + Vector((0, 0, 0.12)), at(2.65, 4.45, 1.95, 0.06), at(2.15, 4.65, 2.75, 0.06), at(1.55, 4.85, 3.35)], 0.055, 0.01, 1, "over", per=4)
    t.limb([fork + Vector((0, 0, 0.05)), at(3.4, 4.0, 1.6, 0.06), at(3.7, 3.4, 2.3, 0.06), at(3.8, 3.0, 3.0)], 0.05, 0.009, 1, "front2", per=4)

    def open_middle(q: Vector) -> bool:
        return q.x < 0.5 + 0.25 * max(0.0, q.z - 2.4) and q.z < 2.9

    def avoid(p: Vector, d: Vector) -> bool:
        q = p + d * 0.3
        return open_middle(q) or (q - EYE).length < 2.0

    for lb in list(t.branches[1:]):
        t.ramify(lb, 1, 3, 0.8, 0.16, avoid)
    # perches on top of branches, across them, turned your way
    cands = []
    for br in t.branches:
        if br.depth > 3:
            continue
        Lb = br.length()
        s = 0.12
        while s < Lb - 0.05:
            p, tg, rad = br.at(s)
            s += 0.04
            if not (0.007 <= rad <= 0.035) or abs(tg.z) > 0.42 or not (1.2 < p.z < 3.0):
                continue
            top = p + Vector((0, 0, rad))
            # the crown's near side: the far side is behind its own leaves
            if not P.in_view(top, 0.86) or p.y > HAW.y + 0.15 or not P.stage_ok(top, "tree"):
                continue
            face = P.across(tg, top, 0.4)
            score = (1 - abs(tg.z)) - 0.15 * abs(p.z - 1.8) + (0.3 if br.depth <= 2 else 0) + (0.4 if br.name == "reach" else 0)
            cands.append((score, top, face))
    cands.sort(key=lambda c: -c[0])
    chosen: list[Vector] = []
    for score, top, face in cands:
        if any((top - q).length < 0.3 for q in chosen):
            continue
        chosen.append(top)
        perches.add(top, "tree", face)
        if len(chosen) >= 16:
            break

    def keep_clear(p: Vector) -> bool:
        return (open_middle(p) or any((p - q).length < 0.17 for q in chosen)
                or any(P.on_sight_line(p, q + Vector((0, 0, 0.05)), 0.3) for q in chosen))

    t.foliate(density=1.3, size=0.32, min_depth=2, keep_clear=keep_clear)
    wood, leaves = t.mesh_parts(0.2)
    mb = L.MeshBuilder()
    mb.add(wood, M.bark)
    mb.build("Hawthorn")
    if leaves:
        mb = L.MeshBuilder()
        mb.add(P.remap_tree_leaves(leaves, M.cells["haw_twig"], M.cells["haw_spur"]), M.plants, smooth=True)
        mb.build("HawthornLeaves")


# ---------------------------------------------------------------- seedheads


def seedheads(M: Mats, perches: P.Perches) -> list:
    """Teasel and mullein, near you and standing out of the meadow."""
    parts: list = []
    near_tops: list = []
    hedge_tops: list = []
    spots = []
    gh = ground_h
    # near: about a metre from the hand, left of it, at its height
    for x, y, h, kind, seed, role in [
        (-0.72, 1.48, 1.28, "teasel", 11, "near"),
        (-0.92, 1.66, 1.34, "mullein", 12, "near"),
        (-0.46, 1.9, 1.36, "teasel", 13, "near"),
        # hedge: tall stems standing out of the meadow, 3.5-6 m off
        (-2.45, 3.95, 1.78, "mullein", 21, "hedge"),
        (-1.35, 4.75, 1.62, "teasel", 22, "hedge"),
        (-3.3, 5.5, 1.72, "teasel", 23, "hedge"),
        (1.75, 3.35, 1.52, "teasel", 24, "hedge"),
        (-0.55, 6.6, 1.7, "mullein", 25, "hedge"),
        # just for the look: more about the meadow, some out of the frame
        (1.85, 1.55, 1.2, "mullein", 32, ""),
        (-2.3, 2.5, 1.55, "teasel", 33, ""),
        (2.6, 2.2, 1.35, "teasel", 34, ""),
        (4.4, 6.4, 1.6, "teasel", 36, ""),
        (-5.4, 8.2, 1.7, "teasel", 37, ""),
    ]:
        base = Vector((x, y, gh(x, y) - 0.02))
        lod = 0 if role == "near" else 1
        if kind == "teasel":
            ps, tops = PP.teasel(base, h, seed, heads=3 if role else 2, lod=lod)
        else:
            ps, tops = PP.mullein(base, h, seed, branches=1 if seed % 2 else 0, lod=lod)
        parts += ps
        spots.append(base)
        for p, ax in tops:
            if role == "near":
                near_tops.append(p)
            elif role == "hedge":
                hedge_tops.append(p)
    for p in near_tops:
        d = (p - P.PALM).length
        if 0.85 < d < 1.55 and abs(p.z - P.PALM.z) < 0.3 and p.x < P.PALM.x - 0.15:
            perches.add(p + Vector((0, 0, 0.002)), "near", (P.toward_player(p) + (P.PALM - p).normalized()).normalized())
    for p in hedge_tops:
        if p.z > 1.2 and P.in_view(p, 0.88):
            perches.add(p + Vector((0, 0, 0.002)), "hedge")
    mb = L.MeshBuilder()
    for part, key in parts:
        mb.add(part, M.stem[key])
    # a few purple coneflowers close by, in 3D
    r = random.Random(77)
    for k in range(6):
        x, y = r.uniform(-1.6, -0.25), r.uniform(0.7, 2.2)
        if (Vector((x, y, 0)) - Vector((P.PALM.x, P.PALM.y, 0))).length < 0.35:
            continue
        for part, key in PP.coneflower(Vector((x, y, gh(x, y))), r.uniform(0.62, 0.95), 100 + k):
            mb.add(part, M.stem[key])
        spots.append(Vector((x, y, 0)))
    mb.build("Seedheads")
    return spots


# ---------------------------------------------------------------- the meadow's plants


KINDS = [("tallgrass", 1.15, 7), ("grass2", 0.8, 4), ("bluestem", 1.45, 2), ("goldenrod", 1.2, 1.4), ("coneflower", 0.85, 1),
         ("qal", 0.95, 1), ("blackeyed", 0.7, 1), ("asters", 0.75, 1)]


def meadow_cards(M: Mats, clear) -> dict:
    """Clumps of grass and flowers all through the meadow, densest near you,
    in drifts (goldenrod and coneflower patches); strips of meadow beyond 14
    m; nothing on the path."""
    r = random.Random(909)
    items = []

    def drift(x, y, seed):
        return P.fbm3((x * 0.35, y * 0.35, seed), seed, 2, 1.0)

    def pick(x, y):
        g = drift(x, y, 5)
        c = drift(x, y, 9)
        q = drift(x, y, 13)
        w = {k: wt for k, _, wt in KINDS}
        w["goldenrod"] *= 1 + 3 * max(0.0, g)
        w["coneflower"] *= 1 + 5 * max(0.0, c - 0.1)
        w["qal"] *= 1 + 3 * max(0.0, q)
        w["blackeyed"] *= 1 + 3 * max(0.0, -c)
        tot = sum(w.values())
        u = r.random() * tot
        for k, wt in w.items():
            u -= wt
            if u <= 0:
                return k
        return "tallgrass"

    sizes = {k: s for k, s, _ in KINDS}

    def place(x, y):
        if on_path(x, y, 0.02) > 0:
            return
        k = pick(x, y)
        size = sizes[k] * r.uniform(0.78, 1.2)
        p = Vector((x, y, ground_h(x, y) - 0.03))
        d = Vector((r.gauss(0, 0.06), r.gauss(0, 0.06), 1)).normalized()
        # lean out over the path a little at its edges
        if on_path(x, y, 0.35) > 0:
            d = (d + Vector((math.copysign(0.25, path_x(y) - x), 0, 0))).normalized()
        if clear(p, d, size):
            return
        items.append((p, d, size, k))

    # near you (0.3-3 m): dense
    for _ in range(1400):
        a = r.uniform(-math.radians(80), math.radians(80))
        dist = 0.35 + 2.7 * math.sqrt(r.random())
        place(math.sin(a) * dist, math.cos(a) * dist)
    # the low layer under it all, so the ground between stems reads as more
    # grass, not a hole
    for _ in range(900):
        a = r.uniform(-math.radians(75), math.radians(70))
        dist = 0.3 + 3.4 * math.sqrt(r.random())
        x, y = math.sin(a) * dist, math.cos(a) * dist
        if on_path(x, y, 0.0) > 0:
            continue
        p = Vector((x, y, ground_h(x, y) - 0.02))
        d = Vector((r.gauss(0, 0.12), r.gauss(0, 0.12), 1)).normalized()
        size = r.uniform(0.32, 0.55)
        if clear(p, d, size):
            continue
        items.append((p, d, size, "grass2" if r.random() < 0.75 else "tallgrass"))
    # beside and behind you, for wide and portrait views
    for _ in range(140):
        x, y = r.uniform(-3.5, 3.5), r.uniform(-1.5, 0.4)
        if abs(x) < 0.35 and y > -0.6:
            continue
        place(x, y)
    # out to 14 m
    for _ in range(1500):
        y = 3.0 + 11.0 * r.random() ** 1.2
        x = r.uniform(-1, 1) * (2.5 + y * 1.25)
        place(x, y)
    mb = L.MeshBuilder()
    mb.add(P.cards(M.cells, items, 515, face_player=0.55), M.plants)
    mb.build("Meadow")
    # beyond: strips of meadow facing you, rows staggered up the rise
    bands = []
    y = 12.5
    row = 0
    while y < 62:
        x = -(4 + y * 0.95) + r.uniform(0, 2.5)
        while x < 4 + y * 0.95:
            w = r.uniform(3.6, 5.0) * (1 + max(0.0, y - 30) / 30)
            hh = 1.05 * r.uniform(0.85, 1.15) * (1 + (y - 12) / 40)
            c = Vector((x, y + r.uniform(-0.6, 0.6), 0))
            c.z = ground_h(c.x, c.y) - 0.15
            if on_path(c.x, c.y, 0.3) < 0:
                tow = EYE - c
                tow.z = 0
                n = tow.normalized()
                bands.append(P.card_quad(c, Vector((0, 0, 1)), n, w, hh,
                                         M.cells["band" if (row + int(x)) % 2 else "band2"]))
            x += w * r.uniform(0.55, 0.8)
        y += 1.2 + y * 0.08
        row += 1
    mb = L.MeshBuilder()
    mb.add(L.merge(*bands), M.plants)
    mb.build("MeadowBands")
    return {"cards": len(items), "bands": len(bands)}


# ---------------------------------------------------------------- build


def build() -> dict:
    M = Mats()
    perches = P.Perches()
    ground(M)
    info = fence(M, perches)
    hawthorn(M, perches)
    seedheads(M, perches)
    # the ground perches: on the mown path in front of you
    r = random.Random(1201)
    for y, off in ((2.35, -0.18), (2.55, 0.22), (3.0, -0.05), (3.45, 0.28), (3.75, -0.3)):
        x = path_x(y) + off
        p = Vector((x, y, ground_h(x, y) + 0.006))
        tow = P.toward_player(p)
        perches.add(p, "ground", P.rot_z(tow, r.uniform(-0.6, 0.6)))
    product = Vector((PRODUCT[0], PRODUCT[1], ground_h(*PRODUCT) + 0.006))
    bag = info["bag_post"]
    pts = perches.points()

    def clear(p: Vector, d: Vector, size: float) -> bool:
        """No card over the hand, on a perch, in front of a perch, on the slots."""
        top = p + d * size
        mid = p + d * size * 0.55
        if P.near_eye_line(mid, P.PALM, 13) or P.near_eye_line(top, P.PALM, 13):
            return True
        if (Vector((p.x, p.y, 0)) - Vector((product.x, product.y, 0))).length < 0.4:
            return True
        for q in pts + [bag + Vector((0, 0, 0.05)), product + Vector((0, 0, 0.12))]:
            if (Vector((p.x, p.y, 0)) - Vector((q.x, q.y, 0))).length < 0.28 and top.z > q.z - 0.3:
                return True
            # the sight line from the eyes to q, where it passes the card
            e2q = q - EYE
            dist = e2q.length
            t = (p - EYE).dot(e2q) / (dist * dist)
            if 0.05 < t < 1.0:
                c = EYE + e2q * t
                lateral = math.hypot(c.x - p.x, c.y - p.y)
                if lateral < size * 0.45 + 0.08 and c.z < top.z + 0.08:
                    return True
        return False

    meadow_cards(M, clear)
    P.far_line(M.far_back, M.far_mid, T.FAR_CELLS,
               [(-31.0, 44.0, 12.5, "oak"), (27.0, 52.0, 13.5, "lime"), (-12.0, 58.0, 11.0, "oak")],
               seed=313, x_range=(-72.0, 72.0), y_range=(68.0, 80.0), h_range=(9.0, 17.0),
               kinds=("oak", "lime", "birch", "oak", "lime", "oak", "lime"), step=(3.0, 5.5),
               base_z=lambda x, y: ground_h(x, y) - 0.4)
    # a lower, nearer row along the foot of the tree line, hiding its trunks
    P.far_line(M.far_mid, M.far_mid, T.FAR_CELLS, [], seed=317, x_range=(-66.0, 66.0), y_range=(61.0, 66.0),
               h_range=(4.0, 8.0), kinds=("lime", "oak", "birch", "oak", "lime"), step=(2.2, 4.2),
               names=("FarUnused", "FarFront"), base_z=lambda x, y: ground_h(x, y) - 0.3)
    # perches must be in plain sight from the eyes
    tr = P.Tracer(M)
    dropped = perches.prune(lambda p, st: P.stage_ok(p, st) and tr.bird_seen(p))
    P.slot("Slot_product", product)
    P.slot("Slot_bag", bag)
    counts = perches.write()
    return {"perches": counts, "dropped": dropped, "tris": L.count_tris()}
