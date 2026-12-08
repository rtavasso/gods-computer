"""The pond: you stand on a weathered boardwalk with a rail on its left, at
the edge of a still pond. Cattails stand in the water just past the rail,
an arm's length from your hand; more cattail, reed and sedge crowd the
shore on your right where the boardwalk bends away; lily pads lie on the
open water; a dead snag stands in the shallows; across the pond a weeping
willow leans over the far bank under a line of trees, all of it mirrored in
the water (a baked reflection: the sketch renderer draws the water's colour,
so the reflection is painted into it, ray-traced from the mirrored eye).

Blender coordinates (Z up): eyes at (0, 0, 1.6), looking +Y; the deck's top
at z = 0, the water at WATER_Z.

Perches: 'tree' the snag's limbs and a shrub willow's on the right shore,
'fence' the boardwalk's top rail and post tops, 'hedge' the cattail spikes
3-6 m off, 'near' the cattails past the rail, 'ground' the planks ahead.
Slot_product on the planks, Slot_bag on a rail post.
"""

from __future__ import annotations

import math
import random

import numpy as np
from mathutils import Vector

import place_lib as P
import place_plants as PP
import place_tex as PT
import yard_lib as L
import yard_tex as T
from place_lib import EYE
from yard_tree import Tree

WATER_Z = -0.42
DECK_W = 0.65  # half width
RAIL_OFF = 0.69  # the rail's posts, left of the centre line
RAIL_TOP = 1.06
POSTS = [-2.9, -1.1, 0.7, 2.5, 4.3, 6.1, 7.9, 9.7, 11.5]  # along y, before the bend straightens out
BAG_POST = 4.3
PRODUCT_Y = 1.95
SNAG = Vector((-2.65, 6.3, WATER_Z))
SHRUB = Vector((3.55, 6.7, 0.0))


def bw_x(y: float) -> float:
    """The boardwalk's centre line: straight past you, bending right ahead."""
    return 0.05 + 0.06 * max(0.0, y - 3.0) ** 2


def bw_frame(y: float):
    """(centre, along, left) of the boardwalk at y."""
    c = Vector((bw_x(y), y, 0.0))
    t = Vector((0.12 * max(0.0, y - 3.0), 1.0, 0.0)).normalized()
    left = Vector((-t.y, t.x, 0.0))
    return c, t, left


def shore_x(y: float) -> float:
    """The right shore's edge (land to the right of it)."""
    return 0.95 + 0.33 * max(-2.0, y) + 0.15 * math.sin(y * 0.9)


def far_y(x: float) -> float:
    """The far bank's edge across the pond (land beyond it)."""
    return 25.0 + 2.5 * math.sin(x * 0.09 + 0.6) + 0.006 * x * x


def ground_h(x: float, y: float) -> float:
    """The pond's floor and its banks: under water out in the pond, rising
    through the shallows to a low marshy bank on the right and across."""
    d1 = (x - shore_x(y)) * 0.95
    d2 = (y - far_y(x)) * 0.9
    d = max(d1, d2)
    t = min(1.0, max(0.0, (d + 1.2) / 2.6))
    t = t * t * (3 - 2 * t)
    h = -0.75 + 0.95 * t + 0.02 * max(0.0, d - 1.4) + 0.05 * P.fbm3((x * 0.4, y * 0.4, 7), 3, 2, 1.0)
    return h


class Mats(P.Mats):
    def __init__(self) -> None:
        super().__init__()
        atlas, self.cells = PT.pond_atlas()
        atlas = PT.shrink(atlas, 1536)
        self.plants = self.add("pond_plants", atlas, 66, rough=0.8, clip=True, img_name="pond_atlas")
        self.bank = self.add("mud_bank", PT.mud_bank(512), 62, rough=1.0)
        self.deck = self.add("boardwalk", T.wood(512, 47, weathered=True), 70, rough=0.9, img_name="boardwalk_wood")
        self.pile = self.add("boardwalk_dark", T.wood(512, 47, weathered=True), 70, color=(0.6, 0.58, 0.52), rough=0.9,
                             img_name="boardwalk_wood")
        self.snag = self.add("snag_wood", T.bark(512, 23, tone=(0.95, 0.94, 0.96), lichen=0.5), 62, rough=0.95)
        self.willow_bark = self.add("willow_bark", T.bark(512, 29, tone=(0.86, 0.8, 0.7)), 62, rough=0.95)
        self.cat = {
            "cattail_leaf": self.add("cattail_leaf", None, color=(0.42, 0.52, 0.32), rough=0.75, double=True),
            "cattail_stem": self.add("cattail_stem", None, color=(0.5, 0.54, 0.34), rough=0.8),
            "cattail_spike": self.add("cattail_spike", None, color=(0.36, 0.24, 0.15), rough=1.0),
        }
        far = PT.far_trees(512)
        self.far_mid = self.add("far_trees", far, 72, rough=0.9, clip=True)
        self.far_back = self.add("far_trees_hazy", far, 72, color=(0.86, 0.93, 1.0), rough=0.9, clip=True, img_name="far_trees")


# ---------------------------------------------------------------- banks


def banks(M: Mats) -> None:
    """The ground above the waterline (and just under it at the edges),
    as one height field; quads wholly under water are left out."""
    xs = [-70, -50, -36, -26, -19, -14, -10, -7] + [x * 0.6 for x in range(-10, 21)] + [13, 16, 20, 26, 34, 46, 70]
    ys = [-6, -3, -1] + [0.0 + 0.6 * k for k in range(24)] + [15, 17, 19, 20.5, 22, 23, 24, 25, 26, 27, 28.5, 30, 33, 38, 46, 58, 75]
    v, f, uv = [], [], []
    idx = {}
    tile = 1 / 2.2

    def vid(i, j):
        k = (i, j)
        if k not in idx:
            x, y = xs[i], ys[j]
            idx[k] = len(v)
            v.append(Vector((x, y, ground_h(x, y))))
        return idx[k]

    for j in range(len(ys) - 1):
        for i in range(len(xs) - 1):
            hs = [ground_h(xs[a], ys[b]) for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            if max(hs) < WATER_Z - 0.06:
                continue
            q = (vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1))
            f.append(q)
            uv.append(tuple((v[k].x * tile, v[k].y * tile) for k in q))
    mb = L.MeshBuilder()
    mb.add((v, f, uv), M.bank)
    mb.build("Banks")


# ---------------------------------------------------------------- the boardwalk


def boardwalk(M: Mats, perches: P.Perches) -> dict:
    """Planks across two stringers on piles, a 2x6 top rail on 4x4 posts
    along the left edge with a lower rail inside, from behind you to where
    the walk bends away right onto the shore."""
    r = random.Random(503)
    mb = L.MeshBuilder()
    y = -4.0
    k = 0
    while y < 13.5:
        c, t, left = bw_frame(y)
        w = 0.14
        p0 = c + left * DECK_W + Vector((0, 0, -0.02))
        p1 = c - left * DECK_W + Vector((0, 0, -0.02))
        # a plank, its ends a little ragged, the odd one sagging or skewed
        sk = r.gauss(0, 0.012)
        p0 += t * sk + left * r.uniform(-0.03, 0.01)
        p1 -= t * sk - left * r.uniform(-0.03, 0.01) * -1
        sag = r.uniform(0, 0.008) if r.random() < 0.15 else 0.0
        p0.z -= sag
        p1.z -= sag
        v, f, uv, _ = _board(p0, p1, t, w, 0.04, r.random(), r.random())
        mb.add((v, f, uv), M.deck)
        y += (w + r.uniform(0.008, 0.016)) * t.y
        k += 1
    # stringers and piles under the deck's edges
    for side in (-1, 1):
        pts = []
        for yy in np.linspace(-4.0, 13.4, 30):
            c, t, left = bw_frame(float(yy))
            pts.append(c + left * (DECK_W - 0.1) * side + Vector((0, 0, -0.1)))
        for a, b in zip(pts[:-1], pts[1:]):
            v, f, uv, _ = _board(a, b, (b - a).normalized(), 0.05, 0.14, r.random(), r.random(), vertical=True)
            mb.add((v, f, uv), M.pile)
    for yy in POSTS[:-1]:
        for side in (-1, 1):
            c, t, left = bw_frame(yy)
            p = c + left * (DECK_W - 0.1) * side
            mb.add(L.xform(L.prism(6, 0.075, 0.07, 0.9, c=(0, 0, 0), caps=False), loc=(p.x, p.y, WATER_Z - 0.55)), M.pile)
    # the rail: posts, a 2x6 laid flat on top, a 2x4 lower rail on the inside
    tops = []
    post_tops = []
    for k, yy in enumerate(POSTS):
        c, t, left = bw_frame(yy)
        p = c + left * RAIL_OFF
        h = RAIL_TOP - 0.035 + r.gauss(0, 0.006)
        post = L.rounded_box(-0.045, -0.045, -0.5, 0.045, 0.045, h, 0.008, 1)
        ang = math.atan2(t.y, t.x) - math.pi / 2
        mb.add(L.xform(post, loc=(p.x, p.y, 0.0), rot=(0, 0, ang + r.gauss(0, 0.02))), M.deck)
        post_tops.append((p + Vector((0, 0, RAIL_TOP)), yy))
    for a, b in zip(POSTS[:-1], POSTS[1:]):
        ys = np.linspace(a, b, 4)
        segs = []
        for ya, yb in zip(ys[:-1], ys[1:]):
            ca, ta, la = bw_frame(float(ya))
            cb, tb, lb = bw_frame(float(yb))
            pa = ca + la * RAIL_OFF + Vector((0, 0, RAIL_TOP - 0.02))
            pb = cb + lb * RAIL_OFF + Vector((0, 0, RAIL_TOP - 0.02))
            segs.append((pa, pb))
            v, f, uv, _ = _board(pa - (pb - pa).normalized() * 0.005, pb, (pb - pa).normalized(), 0.14, 0.04, r.random(), r.random())
            mb.add((v, f, uv), M.deck)
            qa = ca + la * (RAIL_OFF - 0.06) + Vector((0, 0, 0.52))
            qb = cb + lb * (RAIL_OFF - 0.06) + Vector((0, 0, 0.52))
            v, f, uv, _ = _board(qa, qb, (qb - qa).normalized(), 0.04, 0.09, r.random(), r.random(), vertical=True)
            mb.add((v, f, uv), M.deck)
        tops.append(segs)
    mb.build("Boardwalk")
    # perches along the top rail between the posts, and on the post tops
    for segs in tops:
        pts = [s[0] for s in segs] + [segs[-1][1]]
        for s in (0.33, 0.66):
            q = pts[0] + (pts[-1] - pts[0]) * s
            # back onto the rail's curve
            yy = q.y
            c, t, left = bw_frame(yy)
            p = c + left * RAIL_OFF + Vector((0, 0, RAIL_TOP + 0.002))
            if P.in_view(p, 0.9) and (p - EYE).length > 1.7:
                perches.add(p, "fence", P.across(t, p, 0.35))
    bag = None
    for p, yy in post_tops:
        if abs(yy - BAG_POST) < 1e-6:
            bag = p + Vector((0, 0, 0.002))
            continue
        if P.in_view(p, 0.9) and (p - EYE).length > 1.7:
            perches.add(p + Vector((0, 0, 0.002)), "fence")
    return {"bag": bag}


def _board(p0: Vector, p1: Vector, t: Vector, w: float, th: float, u0: float, v0: float, vertical: bool = False):
    """A board from p0 to p1 (its top face's centre line), w wide and th
    thick; `vertical` stands it on edge. UVs: grain along its length."""
    up = Vector((0, 0, 1))
    side = t.cross(up).normalized() if not vertical else up
    nrm = up if not vertical else t.cross(up).normalized()
    if vertical:
        w, th = th, w
    hw = w / 2
    corners = []
    for p in (p0, p1):
        c = p if not vertical else p
        corners.append([c + side * hw, c - side * hw, c - side * hw - nrm * th, c + side * hw - nrm * th])
    v = corners[0] + corners[1]
    f = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (3, 2, 1, 0), (4, 5, 6, 7)]
    Lb = (p1 - p0).length
    s = 1 / 0.9
    uv = []
    for face in f:
        uv.append(tuple((u0 + (0.0 if k in (0, 3, 4, 7) else w) * s, v0 + (0.0 if k < 4 else Lb) * s) for k in face))
    return v, f, uv, None


# ---------------------------------------------------------------- the snag and the shrub willow


def snag(M: Mats, perches: P.Perches) -> None:
    """A dead tree standing in the shallows: grey, barkless in patches, its
    top broken off, a few stout bare limbs and some broken stubs."""
    t = Tree(5101, SNAG)
    r = t.r
    b = SNAG + Vector((0, 0, -0.4))

    def at(x, y, z):
        return Vector((x, y, z)) + Vector((SNAG.x, SNAG.y, 0))

    trunk = t.limb([b, at(0.02, 0.0, 0.6), at(0.06, 0.04, 2.0), at(0.02, 0.08, 3.4), at(-0.04, 0.1, 4.3)],
                   0.15, 0.08, depth=0, name="trunk", per=4)
    limbs = [
        ("l1", [at(0.04, 0.02, 1.55), at(0.55, -0.2, 1.75), at(1.05, -0.35, 1.78), at(1.45, -0.5, 1.92)], 0.05, 0.02),
        ("l2", [at(-0.02, 0.04, 2.05), at(-0.6, -0.1, 2.2), at(-1.1, -0.15, 2.5)], 0.045, 0.016),
        ("l3", [at(0.05, 0.06, 2.55), at(0.6, 0.15, 2.75), at(1.0, 0.0, 3.05), at(1.25, -0.15, 3.1)], 0.04, 0.014),
        ("l4", [at(0.0, 0.08, 3.1), at(-0.45, 0.0, 3.3), at(-0.7, -0.2, 3.7)], 0.035, 0.012),
        ("l5", [at(0.03, 0.04, 1.2), at(-0.35, -0.25, 1.25), at(-0.62, -0.4, 1.4)], 0.04, 0.02),
    ]
    for name, pts, r0, r1 in limbs:
        t.limb(pts, r0, r1, 1, name, per=4)
    for lb in list(t.branches[1:]):
        t.ramify(lb, 1, 2, 0.6, 0.35, None, scale=0.7)
    # broken stubs on the trunk
    for z, a in ((0.95, 2.0), (2.8, -1.2), (3.7, 0.8)):
        p = SNAG + Vector((0, 0, z - SNAG.z))
        d = Vector((math.cos(a), math.sin(a), 0.3)).normalized()
        t.limb([p, p + d * 0.22], 0.035, 0.028, 1, "stub", per=2)
    P.tree_perches(t, perches, depth_max=2, zr=(1.25, 3.1), limit=9)
    wood, _ = t.mesh_parts(0.2)
    mb = L.MeshBuilder()
    mb.add(wood, M.snag)
    mb.build("Snag")


def shrub_willow(M: Mats, perches: P.Perches) -> None:
    """A many-stemmed shrub willow on the right shore, its narrow leaves
    leaving the perches on its limbs in the open."""
    t = Tree(5203, SHRUB)
    b = SHRUB + Vector((0, 0, ground_h(SHRUB.x, SHRUB.y) - 0.05))
    for k, (dx, dy, tx, ty, tz) in enumerate([(-0.1, 0.0, -1.2, -0.4, 3.0), (0.1, 0.05, 0.4, -0.6, 3.6), (0.0, 0.1, 1.1, 0.6, 3.2),
                                               (-0.05, -0.08, -0.4, 0.8, 3.4)]):
        base = b + Vector((dx, dy, 0))
        top = b + Vector((tx, ty, tz))
        mid = base + (top - base) * 0.45 + Vector((t.r.gauss(0, 0.15), t.r.gauss(0, 0.15), 0))
        t.limb([base, mid, top], 0.07, 0.012, 1, f"stem{k}", per=5)
    for lb in list(t.branches):
        t.ramify(lb, 1, 3, 0.85, 0.3, lambda p, d: (p + d * 0.3 - EYE).length < 2.5)
    chosen = P.tree_perches(t, perches, depth_max=3, zr=(1.3, 3.0), limit=6)

    def keep_clear(p: Vector) -> bool:
        return any((p - q).length < 0.2 for q in chosen) or any(P.on_sight_line(p, q + Vector((0, 0, 0.05)), 0.3) for q in chosen)

    t.foliate(density=1.2, size=0.3, min_depth=2, keep_clear=keep_clear)
    wood, leaves = t.mesh_parts(0.2)
    mb = L.MeshBuilder()
    mb.add(wood, M.willow_bark)
    mb.build("Willow")
    if leaves:
        mb = L.MeshBuilder()
        mb.add(P.remap_tree_leaves(leaves, M.cells["willow_twig"], M.cells["willow_hang"]), M.plants, smooth=True)
        mb.build("WillowLeaves")


# ---------------------------------------------------------------- cattails, reeds, pads


def marsh(M: Mats, perches: P.Perches) -> list:
    """3D cattails by the rail and in a few clumps 3-6 m off (their spikes
    are perches); returns their base points (for keeping cards off them)."""
    parts: list = []
    bases = []
    near_tops, hedge_tops = [], []
    r = random.Random(611)
    # near: just past the rail, an arm's length from your hand
    for x, y, h, seed in [(-0.96, 1.22, 1.86, 1), (-1.2, 1.62, 1.98, 2), (-0.84, 1.62, 1.8, 3), (-1.3, 1.16, 1.74, 4),
                          (-1.02, 1.86, 1.92, 5)]:
        base = Vector((x, y, WATER_Z - 0.08))
        ps, tops = PP.cattail(base, h, seed, leaf=(0.55, 0.82))
        parts += ps
        bases.append(base)
        near_tops += [p for p, _ in tops]
        # leaves without spikes round each, kept below the spikes
        for k in range(2):
            a = r.uniform(0, 2 * math.pi)
            b2 = base + Vector((math.cos(a) * 0.14, math.sin(a) * 0.14, 0))
            parts += PP.cattail(b2, h * r.uniform(0.7, 0.85), seed * 10 + k, spike=False, leaf=(0.6, 0.9))[0]
    # hedge: clumps in the water on the left and along the right shore
    clumps = [(-2.0, 3.3, 3), (-3.1, 4.6, 3), (-1.7, 5.2, 2), (1.75, 3.0, 3), (2.4, 4.4, 3), (-4.2, 6.9, 2), (1.25, 1.2, 2)]
    for cx, cy, n in clumps:
        for k in range(n):
            x, y = cx + r.gauss(0, 0.22), cy + r.gauss(0, 0.22)
            gz = max(WATER_Z, ground_h(x, y))
            base = Vector((x, y, gz - 0.08))
            ps, tops = PP.cattail(base, r.uniform(1.85, 2.2), 100 + len(bases))
            parts += ps
            bases.append(base)
            hedge_tops += [p for p, _ in tops]
            for kk in range(2):
                a = r.uniform(0, 2 * math.pi)
                parts += PP.cattail(base + Vector((math.cos(a) * 0.15, math.sin(a) * 0.15, 0)), r.uniform(1.3, 1.8),
                                    500 + len(bases) * 3 + kk, spike=False)[0]
    for p in near_tops:
        d = (p - P.PALM).length
        if 0.85 < d < 1.55 and abs(p.z - P.PALM.z) < 0.3 and p.x < P.PALM.x - 0.15 and P.in_view(p, 0.95):
            perches.add(p + Vector((0, 0, 0.002)), "near", (P.toward_player(p) + (P.PALM - p).normalized()).normalized())
    for p in hedge_tops:
        if 1.0 < p.z < 2.2 and P.in_view(p, 0.88) and (p - EYE).length > 2.6:
            perches.add(p + Vector((0, 0, 0.002)), "hedge")
    mb = L.MeshBuilder()
    for part, key in parts:
        mb.add(part, M.cat[key])
    mb.build("Cattails")
    return bases


def marsh_cards(M: Mats, clear, bases: list) -> dict:
    """Cattail, reed, sedge and rush cards: thick along the right shore and
    the walk's edges, in patches in the shallows on the left, thinning out;
    lily pads lying on the open water; strips of far shore."""
    r = random.Random(919)
    items = []

    def on_walk(x, y, pad=0.0):
        c, t, left = bw_frame(y)
        return abs((Vector((x, y, 0)) - c).dot(left)) < DECK_W + pad and -4.2 < y < 13.6

    def place(x, y, kind, size):
        if on_walk(x, y, 0.08):
            return
        gz = ground_h(x, y)
        z = max(WATER_Z, gz) - 0.05
        p = Vector((x, y, z))
        d = Vector((r.gauss(0, 0.05), r.gauss(0, 0.05), 1)).normalized()
        if clear(p, d, size):
            return
        items.append((p, d, size, kind))

    def kind_at(x, y, wet):
        u = r.random()
        if wet:
            return "cattail" if u < 0.45 else "cattail2" if u < 0.75 else "reeds" if u < 0.9 else "rush"
        return "sedge" if u < 0.35 else "reeds" if u < 0.55 else "cattail" if u < 0.75 else "rush" if u < 0.88 else "cattail2"

    sizes = {"cattail": 1.9, "cattail2": 1.75, "reeds": 2.3, "sedge": 0.75, "rush": 0.85}
    # the right shore, from behind you to where the walk meets it
    for _ in range(1100):
        y = r.uniform(-3.0, 16.0)
        x = shore_x(y) + r.gauss(0.6, 1.3)
        if x < bw_x(y) + DECK_W:
            continue
        wet = ground_h(x, y) < WATER_Z + 0.05
        k = kind_at(x, y, wet)
        place(x, y, k, sizes[k] * r.uniform(0.75, 1.15))
    # beside the walk on the right, between it and the shore: lower stuff
    for _ in range(220):
        y = r.uniform(-2.0, 5.0)
        x = bw_x(y) + DECK_W + r.uniform(0.05, 1.2)
        k = "sedge" if r.random() < 0.5 else "rush" if r.random() < 0.5 else kind_at(x, y, True)
        place(x, y, k, sizes[k] * r.uniform(0.7, 1.05))
    # in the shallows on the left: a few cards round the 3D clumps only, the
    # water open between them
    for _ in range(150):
        b = bases[int(r.random() * len(bases))]
        x, y = b.x + r.gauss(0, 0.35), b.y + r.gauss(0, 0.35)
        k = kind_at(x, y, True)
        place(x, y, k, sizes[k] * r.uniform(0.7, 1.0))
    # the far bank's foot: a row of reeds and cattail between 20 and 30 m
    for _ in range(200):
        x = r.uniform(-30, 26)
        y = far_y(x) + r.uniform(-1.4, 0.6)
        k = kind_at(x, y, True)
        place(x, y, k, sizes[k] * r.uniform(0.9, 1.25))
    mb = L.MeshBuilder()
    mb.add(P.cards(M.cells, items, 515, face_player=0.4), M.plants)
    mb.build("Marsh")
    # strips of far shore facing you
    bands = []
    for x0 in np.arange(-44.0, 44.0, 5.2):
        x = float(x0) + r.uniform(-0.8, 0.8)
        y = far_y(x) + r.uniform(0.6, 1.6)
        c = Vector((x, y, max(WATER_Z, ground_h(x, y)) - 0.1))
        tow = EYE - c
        tow.z = 0
        bands.append(P.card_quad(c, Vector((0, 0, 1)), tow.normalized(), r.uniform(6.5, 8.0), r.uniform(1.7, 2.3),
                                 M.cells["shore" if r.random() < 0.5 else "shore2"]))
    mb = L.MeshBuilder()
    mb.add(L.merge(*bands), M.plants)
    mb.build("ShoreBands")
    # lily pads: flat cards on the open water in loose rafts
    pads = []
    for cx, cy, n in [(-1.9, 2.6, 4), (-3.4, 3.9, 6), (-1.4, 7.6, 7), (-5.5, 8.5, 6), (-3.8, 11.5, 8), (0.6, 10.5, 5),
                      (-8.0, 13.0, 6), (-0.6, 15.5, 6), (-11, 17, 5)]:
        for _ in range(n):
            x, y = cx + r.gauss(0, 0.55 + cy * 0.04), cy + r.gauss(0, 0.5)
            if on_walk(x, y, 0.2) or ground_h(x, y) > WATER_Z - 0.05:
                continue
            s = r.uniform(0.7, 1.1)
            a = r.uniform(0, 2 * math.pi)
            p = Vector((x, y, WATER_Z + 0.004))
            pads.append(P.card_quad(p - Vector((math.cos(a), math.sin(a), 0)) * s / 2, Vector((math.cos(a), math.sin(a), 0)),
                                    Vector((0, 0, 1)), s, s, M.cells["lilypads"]))
    mb = L.MeshBuilder()
    mb.add(L.merge(*pads), M.plants)
    mb.build("LilyPads")
    return {"cards": len(items), "bands": len(bands), "pads": len(pads)}


def willows_far(M: Mats) -> None:
    """Weeping willows on the far bank, leaning over the water."""
    r = random.Random(77)
    parts = []
    for x, h in ((-16.0, 8.0), (8.5, 7.0), (-32.0, 7.5)):
        y = far_y(x) + 2.5
        base = Vector((x, y, ground_h(x, y) - 0.2))
        tow = EYE - base
        tow.z = 0
        u0, v0, u1, v1 = M.cells["willow_tree"]
        parts.append(P.card_quad(base, Vector((r.gauss(0, 0.03), 0, 1)).normalized(), tow.normalized(), h * 1.05, h,
                                 (u1, v0, u0, v1) if r.random() < 0.5 else (u0, v0, u1, v1)))
    mb = L.MeshBuilder()
    mb.add(L.merge(*parts), M.plants)
    mb.build("FarWillows")


# ---------------------------------------------------------------- the water


ELEV_MAX = math.radians(62.0)
AZ_MAX = math.radians(80.0)


def water_uv(p: Vector) -> tuple[float, float]:
    """Where the reflection seen at water point p sits in the baked image:
    the ray from the mirrored eye through p, by its bearing (u) and its
    elevation (v)."""
    e2 = Vector((EYE.x, EYE.y, 2 * WATER_Z - EYE.z))
    d = p - e2
    az = math.atan2(d.x, d.y)
    el = math.atan2(d.z, math.hypot(d.x, d.y))
    return 0.5 + 0.5 * az / AZ_MAX, min(1.0, el / ELEV_MAX)


def water_mesh(M: Mats, mat) -> None:
    """The pond's surface: a fan of quads round you (fine near, coarse far),
    bearing-aligned so the reflection's coordinates interpolate cleanly;
    left out where the bank stands above it."""
    radii = [0.6 * 1.13 ** k for k in range(36)]
    radii = [r for r in radii if r < 75]
    angs = [math.radians(a) for a in np.arange(-76.0, 76.1, 3.0)]
    v, f, uv = [], [], []
    grid = {}
    for i, rr in enumerate(radii):
        for j, a in enumerate(angs):
            p = Vector((math.sin(a) * rr, math.cos(a) * rr, WATER_Z))
            grid[(i, j)] = len(v)
            v.append(p)
    for i in range(len(radii) - 1):
        for j in range(len(angs) - 1):
            q = [grid[(i, j)], grid[(i, j + 1)], grid[(i + 1, j + 1)], grid[(i + 1, j)]]
            if all(ground_h(v[k].x, v[k].y) > WATER_Z + 0.12 for k in q):
                continue
            f.append(tuple(q))
            uv.append(tuple(water_uv(v[k]) for k in q))
    mb = L.MeshBuilder()
    mb.add((v, f, uv), mat, smooth=False)
    mb.build("Water")


def bake_water(M: Mats, w: int = 448, h: int = 320, seed: int = 431) -> np.ndarray:
    """The water's colour: for each bearing and elevation from the mirrored
    eye, what the reflected ray meets (alpha-aware, unlit albedo) or the
    sky, mixed with the dark of the water by how glancing the view is
    (Schlick), with a slow wobble and a few wind streaks."""
    tr = P.Tracer(M)
    e2 = Vector((EYE.x, EYE.y, 2 * WATER_Z - EYE.z))
    wob = T.fbm(h, seed, 1.3, sx=4.0, sy=1.0, lo=2, m=w)
    streak = T.fbm(h, seed + 1, 1.0, sx=8.0, sy=1.0, lo=6, m=w)
    out = np.zeros((h, w, 3))
    # a pond is dark looking down into it and holds the sky only at a slant;
    # kept a little below the real sky so the pencil still tones the water
    deep = np.array([30.0, 37.0, 30.0])
    sky_lo = np.array([178.0, 182.0, 176.0])
    sky_hi = np.array([142.0, 160.0, 180.0])
    for row in range(h):
        vv = 1.0 - (row + 0.5) / h
        el = vv * ELEV_MAX
        for col in range(w):
            uu = (col + 0.5) / w
            az = (uu - 0.5) * 2 * AZ_MAX
            az2 = az + 0.004 * wob[row, col]
            el2 = max(1e-3, el + 0.003 * wob[row, col])
            d = Vector((math.sin(az2) * math.cos(el2), math.cos(az2) * math.cos(el2), math.sin(el2)))
            # where this ray crosses the water, and how the real eye sees that spot
            tw = (WATER_Z - e2.z) / d.z
            wpt = e2 + d * tw
            hit = tr.cast(wpt + d * 0.01, d, 300.0)
            if hit is None:
                k = min(1.0, max(0.0, (el - 0.05) / 0.6))
                refl = sky_lo * (1 - k) + sky_hi * k
            else:
                refl = np.array(hit[2]) * 0.8
            cos_i = (EYE.z - WATER_Z) / max((EYE - wpt).length, 1e-6)
            F = 0.04 + 0.96 * (1 - cos_i) ** 5
            F = min(1.0, F * 1.6 + 0.08)
            c = deep * (1 - F) + refl * F
            c = c * (1 + 0.08 * streak[row, col])
            out[row, col] = c
    return T.to8(out)


# ---------------------------------------------------------------- build


def build() -> dict:
    M = Mats()
    perches = P.Perches()
    banks(M)
    info = boardwalk(M, perches)
    snag(M, perches)
    shrub_willow(M, perches)
    bases = marsh(M, perches)
    # the ground perches: on the planks ahead
    r = random.Random(1301)
    for y, off in ((2.45, -0.22), (2.7, 0.2), (3.05, -0.02), (3.4, 0.26), (3.75, -0.28)):
        c, t, left = bw_frame(y)
        p = c - left * off + Vector((0, 0, 0.002))
        perches.add(p, "ground", P.rot_z(P.toward_player(p), r.uniform(-0.6, 0.6)))
    c, t, left = bw_frame(PRODUCT_Y)
    product = c - left * 0.36 + Vector((0, 0, 0.002))
    bag = info["bag"]
    clear = P.sight_clear(perches.points() + [bag + Vector((0, 0, 0.05)), product + Vector((0, 0, 0.12))])
    cinfo = marsh_cards(M, clear, bases)
    willows_far(M)
    P.far_line(M.far_back, M.far_mid, T.FAR_CELLS,
               [(-22.0, 34.0, 12.0, "oak"), (16.0, 36.0, 13.0, "lime"), (-3.0, 40.0, 11.5, "birch")],
               seed=413, x_range=(-70.0, 70.0), y_range=(58.0, 70.0), h_range=(10.0, 16.0),
               kinds=("oak", "lime", "birch", "oak", "lime", "birch", "oak"), step=(3.0, 5.5),
               base_z=lambda x, y: ground_h(x, y) - 0.3)
    P.far_line(M.far_mid, M.far_mid, T.FAR_CELLS, [], seed=419, x_range=(-60.0, 60.0), y_range=(31.0, 36.0),
               h_range=(4.0, 7.5), kinds=("lime", "oak", "birch", "oak"), step=(2.4, 4.4),
               names=("FarUnused", "FarFront"), base_z=lambda x, y: ground_h(x, y) - 0.3)
    # perches must be in plain sight from the eyes
    tr = P.Tracer(M)
    dropped = perches.prune(lambda p, st: P.stage_ok(p, st) and tr.bird_seen(p))
    # the water last, its reflection baked from everything above it
    # rough enough that the sketch's highlight-to-paper leaves the water drawn
    wmat = M.add("pond_water", bake_water(M), 74, rough=0.7, img_name="pond_water")
    water_mesh(M, wmat)
    P.slot("Slot_product", product)
    P.slot("Slot_bag", bag)
    counts = perches.write()
    return {"perches": counts, "dropped": dropped, "tris": L.count_tris(), **cinfo}
