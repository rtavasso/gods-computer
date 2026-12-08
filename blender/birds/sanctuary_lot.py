"""The sanctuary's lot (sanctuary.glb): the empty lot beside the player's
house, with the street in front, the corner of the house and the backyard
with its feeder over the split-rail fence on the west, an old stand of
trees in the north-east corner, scrub along the back, and a gravel path
tying the building sites together. Everything here is the top-level node
`Lot`, always drawn; the buildings (sanctuary_bldgs) stand on it.

Blender coordinates (Z up, metres): the lot runs x 0..40 (west to east),
y 0..34 (street to back); the street is at y < -3.5, the player's yard at
x < 0. The exported file is glTF Y up (x, z, -y).
"""

from __future__ import annotations

import math
import random

import bpy  # noqa: F401
import numpy as np
from mathutils import Vector

import sanctuary_parts as P
import sanctuary_tex as ST
import yard_lib as L
import yard_tex as T

# ---------------------------------------------------------------- layout

LOT = (0.0, 0.0, 40.0, 34.0)
STREET_Y = -3.5        # the curb line
WALK_Y = -1.8          # the sidewalk's inner edge
STREET_Z = -0.12
WALK_Z = 0.04
FENCE_X = 0.0          # the split-rail fence between the yard and the lot
HOUSE = (-15.0, 1.0, -6.0, 12.0)   # the player's house footprint
FEEDER = (-3.0, 13.8)  # the yard feeder on its pole (the cam's subject)
POND = P.blob(30.6, 18.4, 5.3, 3.3, seed=77, n=30, amp=0.14, a=math.radians(-8))
POND_BOX = (22.0, 12.0, 38.0, 24.0)  # grid cells over the pond that the collar replaces
TRAIL = [(27.4, 24.2), (28.6, 26.0), (30.6, 27.6), (32.2, 29.6), (33.6, 31.8), (34.4, 34.0)]

# the gravel paths (tied to the building sites in sanctuary_bldgs)
PATHS = {
    "entrance": [(21.0, -1.8), (21.0, 0.4), (21.0, 2.0)],
    "front": [(3.4, 1.7), (8.0, 1.85), (14.0, 1.75), (21.0, 2.0), (27.0, 1.8), (34.5, 1.7), (37.4, 1.9)],
    "spine": [(21.0, 2.0), (21.4, 7.5), (21.2, 12.8), (20.4, 17.5), (19.0, 21.5), (17.2, 24.6)],
    "west": [(21.2, 12.8), (17.0, 13.1), (12.5, 13.6), (8.0, 13.3), (4.5, 13.0), (2.2, 13.0)],
    "east": [(20.6, 15.8), (22.2, 19.4), (24.4, 22.6), (27.0, 24.0)],
    "deck": [(21.3, 11.6), (23.4, 11.9), (25.2, 12.0)],
}
PATH_W = 1.5

# the woods (part of the lot: an old stand the trail goes into)
WOODS = [(29.0, 27.4, 13.0, 3.4), (28.2, 31.2, 11.0, 3.0), (31.0, 32.6, 14.0, 3.8), (36.4, 31.0, 15.0, 4.0),
         (37.2, 28.2, 10.5, 3.0), (41.4, 24.6, 10.0, 2.8), (39.6, 35.6, 14.0, 3.6), (28.6, 36.4, 12.5, 3.4),
         (33.2, 37.8, 13.5, 3.6), (24.0, 34.2, 10.0, 2.6), (41.8, 29.6, 13.0, 3.4), (37.6, 39.8, 14.0, 3.8)]
CONIFERS = [(35.2, 26.8, 8.0, 1.8), (40.4, 26.4, 10.5, 2.2), (30.0, 34.8, 11.0, 2.3)]


class Mats:
    """The lot's materials (textures painted in sanctuary_tex and yard_tex)."""

    def __init__(self) -> None:
        tx = L.texture
        self.grass = L.pbr("lot_grass", tex=tx("lot_grass", ST.rough_grass(512), 58), rough=0.95)
        self.lawn = L.pbr("lawn", tex=tx("lawn", T.lawn(512), 56), rough=0.95)
        self.gravel = L.pbr("gravel", tex=tx("gravel", ST.gravel(512), 58), rough=0.95)
        self.asphalt = L.pbr("asphalt", tex=tx("asphalt", ST.asphalt(256), 62), rough=0.9)
        self.concrete = L.pbr("concrete", tex=tx("concrete", ST.concrete_slab(256), 64), rough=0.9)
        self.soil = L.pbr("soil", tex=tx("soil", ST.soil(256), 62), rough=1.0)
        self.chips = L.pbr("woodchips", tex=tx("woodchips", T.mulch(256), 62), rough=1.0)
        self.water = L.pbr("water", tex=tx("water", ST.water(256), 70), rough=0.4)  # matte enough for the pencil to shade it
        self.wildflowers = L.pbr("wildflowers", tex=tx("wildflowers", ST.wildflowers(512), 58), rough=0.9)
        wood_w = tx("wood_weathered", T.wood(256, weathered=True), 68)
        self.fence = L.pbr("wood_weathered", tex=wood_w, rough=0.92)
        self.deck = L.pbr("wood_deck", color=(1.06, 1.0, 0.92), tex=wood_w, rough=0.9)
        # new framing lumber: spruce-pine-fir, paler than the yard's cedar
        fresh = T.wood(256, weathered=False).astype(np.float32)
        fresh[..., :3] = fresh[..., :3] * 0.45 + np.array([232, 208, 166], np.float32) * 0.55
        wood_f = tx("wood_fresh", fresh.clip(0, 255).astype(np.uint8), 68)
        self.lumber = L.pbr("wood_fresh", tex=wood_f, rough=0.85)
        self.stake = L.pbr("stake", color=(0.95, 0.9, 0.82), tex=wood_f, rough=0.9)
        self.cedar = L.pbr("cedar", tex=tx("cedar", ST.board_batten(256, stain=(150, 104, 66)), 68), rough=0.85)
        self.cedar_dark = L.pbr("cedar_dark", tex=tx("cedar_dark", ST.board_batten(256, 372, stain=(104, 74, 52)), 68), rough=0.85)
        self.shop_wall = L.pbr("shop_siding", tex=tx("shop_siding", T.siding(256, 143, paint=(112, 132, 112)), 68), rough=0.9)
        self.shed_wall = L.pbr("shed_siding", tex=tx("shed_siding", T.siding(256, 147, paint=(150, 64, 48)), 68), rough=0.9)
        self.house = L.pbr("house_siding", tex=tx("house_siding", ST.lap_siding(256, paint=(198, 192, 170)), 68), rough=0.9)
        sh = tx("shingles", T.shingles(256), 64)
        self.shingle = L.pbr("roof_shingles", tex=sh, rough=0.95)
        self.shingle_red = L.pbr("roof_shingles_red", color=(1.5, 0.95, 0.8), tex=sh, rough=0.95)
        mr = tx("metal_roof", ST.metal_roof(256), 66)
        self.roof_green = L.pbr("roof_green", color=(0.42, 0.56, 0.46), tex=mr, rough=0.6)
        self.roof_grey = L.pbr("roof_grey", color=(0.62, 0.64, 0.66), tex=mr, rough=0.55)
        self.roof_rust = L.pbr("roof_rust", color=(0.74, 0.44, 0.32), tex=mr, rough=0.6)
        cn = tx("canopy", ST.canopy(256), 66)
        self.canopy = L.pbr("canopy", tex=cn, rough=0.85)
        self.canopy_b = L.pbr("canopy_b", color=(1.12, 1.08, 0.8), tex=cn, rough=0.85)
        self.canopy_c = L.pbr("canopy_c", color=(0.8, 0.92, 0.86), tex=cn, rough=0.85)
        self.conifer = L.pbr("conifer", color=(0.62, 0.78, 0.74), tex=cn, rough=0.85)
        self.scrub = L.pbr("scrub", color=(1.0, 1.05, 0.82), tex=cn, rough=0.85)
        self.bark = L.pbr("bark", tex=tx("bark", T.bark(256), 66), rough=0.95)
        self.plants = L.pbr("plants", tex=tx("plants", ST.plants(512), 72), rough=0.8, clip=True)
        self.photos = L.pbr("photos", tex=tx("photos", ST.photos(256), 74), rough=0.5)
        self.signs = L.pbr("signs", tex=tx("signs", ST.signs(512), 76), rough=0.8)
        self.awning = L.pbr("awning", tex=tx("awning", ST.stripes(64), 80), rough=0.9, double=True)
        self.solar = L.pbr("solar_cells", tex=tx("solar", ST.solar(64), 80), rough=0.25)
        self.net = L.pbr("mist_net", tex=tx("mist_net", ST.mist_net(128), 90), rough=0.9, clip=True)
        # plain colours
        self.trim = L.pbr("trim", color=(0.86, 0.85, 0.8), rough=0.8)
        self.trim_dark = L.pbr("trim_dark", color=(0.24, 0.22, 0.2), rough=0.8)
        self.glass = L.pbr("window_glass", color=(0.06, 0.08, 0.09), rough=0.12)
        self.interior = L.pbr("interior", color=(0.2, 0.18, 0.16), rough=0.9)
        self.panel = L.pbr("exhibit_panel", color=(0.86, 0.84, 0.78), rough=0.85)
        self.floor = L.pbr("floor", color=(0.55, 0.42, 0.3), rough=0.8)
        self.steel = L.pbr("steel", color=(0.62, 0.63, 0.64), metal=0.6, rough=0.45)
        self.black = L.pbr("black", color=(0.07, 0.07, 0.07), rough=0.6)
        self.white = L.pbr("white_plastic", color=(0.9, 0.9, 0.88), rough=0.5)
        self.yellow = L.pbr("machine_yellow", color=(0.93, 0.66, 0.1), rough=0.5)
        self.green_paint = L.pbr("barrow_green", color=(0.2, 0.42, 0.26), rough=0.5)
        self.paint = L.pbr("marking_paint", color=(0.95, 0.4, 0.16), rough=0.9)
        self.flagging = L.pbr("flagging", color=(0.96, 0.32, 0.56), rough=0.8, double=True)
        self.string = L.pbr("mason_line", color=(0.98, 0.84, 0.2), rough=0.8)
        self.tarp = L.pbr("tarp", color=(0.22, 0.4, 0.68), rough=0.8, double=True)
        self.liner = L.pbr("pond_liner", color=(0.12, 0.12, 0.13), rough=0.7)
        self.bag = L.pbr("sack", color=(0.78, 0.74, 0.64), rough=0.9)
        self.bus_paint = L.pbr("bus_paint", color=(0.95, 0.78, 0.16), rough=0.8)
        self.street_paint = L.pbr("street_paint", color=(0.92, 0.92, 0.88), rough=0.8)
        self.lily = L.pbr("lily_pads", color=(0.32, 0.5, 0.22), rough=0.6)
        self.plush_red = L.pbr("plush_red", color=(0.78, 0.12, 0.1), rough=1.0)
        self.plush_blue = L.pbr("plush_blue", color=(0.24, 0.42, 0.78), rough=1.0)
        self.plush_yellow = L.pbr("plush_yellow", color=(0.95, 0.78, 0.14), rough=1.0)
        self.plush_grey = L.pbr("plush_grey", color=(0.62, 0.62, 0.6), rough=1.0)
        self.plush_dark = L.pbr("plush_dark", color=(0.12, 0.11, 0.1), rough=1.0)
        self.plush_rust = L.pbr("plush_rust", color=(0.82, 0.46, 0.24), rough=1.0)
        self.brick = L.pbr("chimney", color=(0.42, 0.18, 0.13), rough=0.9)
        self.feeder_green = L.pbr("feeder_green", color=(0.16, 0.34, 0.2), rough=0.5)
        self.feeder_tube = L.pbr("feeder_tube", color=(0.7, 0.74, 0.7), rough=0.3)


# tiles (texture repeats per metre) for faces without their own UVs
def tiles(M: Mats) -> dict:
    return {M.cedar.name: 1 / 1.2, M.cedar_dark.name: 1 / 1.2, M.shop_wall.name: 1 / 1.2, M.shed_wall.name: 1 / 1.2,
            M.house.name: 1 / 2.0, M.lumber.name: 1 / 1.0, M.stake.name: 1 / 0.5, M.fence.name: 1 / 1.2, M.deck.name: 1 / 1.2,
            M.concrete.name: 1 / 2.0, M.soil.name: 1 / 2.0, M.canopy.name: 1 / 2.5, M.canopy_b.name: 1 / 2.5,
            M.canopy_c.name: 1 / 2.5, M.conifer.name: 1 / 2.0, M.scrub.name: 1 / 1.6, M.bark.name: 1 / 1.0,
            M.gravel.name: 1 / 1.5, M.grass.name: 1 / 3.0, M.lawn.name: 1 / 2.4, M.wildflowers.name: 1 / 3.0,
            M.water.name: 1 / 4.0, M.chips.name: 1 / 1.2, M.roof_green.name: 1 / 2.0, M.roof_grey.name: 1 / 2.0, M.roof_rust.name: 1 / 2.0,
            M.shingle.name: 1 / 1.0, M.shingle_red.name: 1 / 1.0, M.asphalt.name: 1 / 5.0, M.awning.name: 1 / 1.0}


class Builder:
    """A MeshBuilder that box-projects faces without UVs at their
    material's tile."""

    def __init__(self, M: Mats):
        self.mb = L.MeshBuilder()
        self.t = tiles(M)

    def add(self, part, mat, smooth: bool = False) -> "Builder":
        if part is None or not part[0]:
            return self
        self.mb.add(part, mat, uv_scale=self.t.get(mat.name, 1.0) if part[2] is None else None, smooth=smooth)
        return self

    def add_pairs(self, pairs, smooth: bool = False) -> "Builder":
        for part, mat in pairs:
            self.add(part, mat, smooth)
        return self

    def build(self, name: str, parent=None):
        if not self.mb.faces:
            return None
        return self.mb.build(name, parent=parent)


# ---------------------------------------------------------------- ground


def pond_collar_and_hole():
    """The ground's piece round the pond: from the box's edges to the pond
    outline (a ring of quads; the outline's inside is left open for the
    pond's variants to fill)."""
    x0, y0, x1, y1 = POND_BOX
    cx = sum(p[0] for p in POND) / len(POND)
    cy = sum(p[1] for p in POND) / len(POND)
    v = []
    f = []
    n = len(POND)
    for i, (px, py) in enumerate(POND):
        d = Vector((px - cx, py - cy, 0)).normalized()
        # where the ray from the centre through the outline meets the box
        ts = []
        if abs(d.x) > 1e-9:
            ts += [((x0 - cx) / d.x), ((x1 - cx) / d.x)]
        if abs(d.y) > 1e-9:
            ts += [((y0 - cy) / d.y), ((y1 - cy) / d.y)]
        t = min(t for t in ts if t > 0)
        v.append(Vector((px, py, 0.0)))
        v.append(Vector((cx + d.x * t, cy + d.y * t, 0.0)))
    for i in range(n):
        j = (i + 1) % n
        f.append((2 * i, 2 * i + 1, 2 * j + 1, 2 * j))
    # the box's four corners, so the ring's outer edge follows the box exactly
    corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    for qx, qy in corners:
        a = math.atan2(qy - cy, qx - cx)
        # the two outer vertices either side of the corner's angle
        best = None
        for i in range(n):
            j = (i + 1) % n
            ai = math.atan2(v[2 * i + 1].y - cy, v[2 * i + 1].x - cx)
            aj = math.atan2(v[2 * j + 1].y - cy, v[2 * j + 1].x - cx)
            span = (aj - ai) % (2 * math.pi)
            if (a - ai) % (2 * math.pi) <= span:
                best = (i, j)
                break
        i, j = best
        v.append(Vector((qx, qy, 0.0)))
        f.append((2 * i + 1, len(v) - 1, 2 * j + 1))
    uv = [tuple((v[k].x / 3.0, v[k].y / 3.0) for k in face) for face in f]
    return v, f, uv


def ground(M: Mats, lot) -> None:
    b = Builder(M)
    # the street, its curb and the sidewalk
    b.add(P.rect(-40, -16, 70, STREET_Y - 0.15, STREET_Z, 1 / 5.0), M.asphalt)
    b.add(L.box(110, 0.15, 0.2, (15, STREET_Y - 0.075, STREET_Z + 0.07)), M.concrete)
    b.add(P.rect(-40, STREET_Y, 70, WALK_Y, WALK_Z, 1 / 2.0), M.concrete)
    b.add(L.quad((-40, WALK_Y, WALK_Z), (70, WALK_Y, WALK_Z), (70, WALK_Y, -0.02), (-40, WALK_Y, -0.02)), M.concrete)
    # sidewalk joints
    joints = [L.box(0.025, abs(WALK_Y - STREET_Y), 0.004, (x, (WALK_Y + STREET_Y) / 2, WALK_Z + 0.001)) for x in range(-40, 71, 2)]
    b.add(L.merge(*joints), M.trim_dark)
    # the street's centre line, far side
    dashes = [L.box(3.0, 0.12, 0.004, (x, -9.8, STREET_Z + 0.002)) for x in range(-38, 70, 8)]
    b.add(L.merge(*dashes), M.street_paint)
    # the player's yard: lawn to the fence
    b.add(P.rect(-40, WALK_Y, FENCE_X, 60, 0.0, 1 / 2.4), M.lawn)
    # the lot (and beyond it, the neighbours' rough ground): four rectangles
    # round the pond's box, then the collar from the box to the pond outline
    x0, y0, x1, y1 = POND_BOX
    for rc in ((0, WALK_Y, 70, y0), (0, y1, 70, 60), (0, y0, x0, y1), (x1, y0, 70, y1)):
        b.add(P.rect(*rc, 0.0, 1 / 3.0), M.grass)
    b.add(pond_collar_and_hole(), M.grass)
    b.build("Ground", lot)
    # gravel paths
    g = Builder(M)
    # each strip at its own height (4 mm apart), so where two cross neither
    # flickers nor shades the other
    for i, (k, pts) in enumerate(PATHS.items()):
        w = PATH_W if k not in ("entrance",) else PATH_W + 0.4
        g.add(P.ribbon(pts, w, 0.02 + 0.004 * i, 1 / 1.5, 4, edge_seed=310 + 17 * i), M.gravel)
    # a little apron where the entrance meets the sidewalk
    g.add(P.fan(P.blob(21.0, 0.6, 2.0, 1.2, 5, 18, 0.06), 0.016, 1 / 1.5), M.gravel)
    g.build("Paths", lot)


# ---------------------------------------------------------------- the player's house and yard


def house(M: Mats, lot) -> None:
    """The player's house: a storey and a half in pale clapboard, the gable
    end to the street, a back porch step to the yard."""
    x0, y0, x1, y1 = HOUSE
    fr = P.Frame2((x0 + x1) / 2, (y0 + y1) / 2, 0.0)
    sx, sy = x1 - x0, y1 - y0
    b = Builder(M)
    eave, ridge = 5.2, 8.0
    # walls with window openings
    win = []
    E = [(fr.p(sx / 2, -sy / 2)[:2], fr.p(sx / 2, sy / 2)[:2]),   # east wall (faces the lot)
         (fr.p(-sx / 2, -sy / 2)[:2], fr.p(sx / 2, -sy / 2)[:2]),  # south (street)
         (fr.p(sx / 2, sy / 2)[:2], fr.p(-sx / 2, sy / 2)[:2]),    # north (yard)
         (fr.p(-sx / 2, sy / 2)[:2], fr.p(-sx / 2, -sy / 2)[:2])]
    ops = [[(1.4, 2.4, 1.0, 2.4), (4.6, 5.6, 1.0, 2.4), (8.2, 9.4, 1.0, 2.4), (1.4, 2.4, 3.6, 4.6), (8.2, 9.4, 3.6, 4.6)],
           [(1.6, 2.8, 1.0, 2.4), (6.2, 7.4, 1.0, 2.4), (3.7, 5.3, 3.4, 4.8)],
           [(1.2, 2.4, 1.0, 2.4), (3.6, 4.6, 0.05, 2.2), (6.0, 7.6, 1.0, 2.4)],
           []]
    for (p0, p1), op in zip(E, ops):
        # wall drawn clockwise seen from above, so its outer face is on the line's right: swap
        b.add(P.wall(p1, p0, eave, 0.2, 0.0, [(Vector(p1).__sub__(Vector(p0)).length - o[1], Vector(p1).__sub__(Vector(p0)).length - o[0], o[2], o[3]) for o in op]), M.house)
        for o in op:
            win.append(P.frame_opening(p1, p0, (Vector(p1) - Vector(p0)).length - o[1], (Vector(p1) - Vector(p0)).length - o[0], o[2], o[3],
                                       bars=(1, 1) if o[2] > 0.5 else (0, 0)))
            b.add(P.pane(p1, p0, (Vector(p1) - Vector(p0)).length - o[1], (Vector(p1) - Vector(p0)).length - o[0], o[2], o[3]), M.glass)
    b.add(L.merge(*win), M.trim)
    # the gables (ridge along y: the gable end faces the street)
    roof, gab = P.gable_roof(fr, sx, sy, eave, ridge, 0.45, ridge_along_x=False, tile=1.0)
    b.add(roof, M.shingle)
    b.add(gab, M.house)
    # corner boards, a chimney, a downspout and the back step
    for u, v in ((sx / 2, -sy / 2), (sx / 2, sy / 2), (-sx / 2, -sy / 2), (-sx / 2, sy / 2)):
        b.add(P.box_on(fr, u, v, 0, 0.26, 0.26, eave), M.trim)
    b.add(P.box_on(fr, -1.6, 2.0, 5.5, 0.8, 0.8, 3.4), M.brick)
    b.add(L.tube([fr.p(sx / 2 + 0.08, sy / 2 - 0.3, 5.0), fr.p(sx / 2 + 0.08, sy / 2 - 0.3, 0.05)], 0.045, 6, caps=False), M.trim)
    b.add(P.box_on(fr, 0.0, sy / 2 + 0.6, 0, 2.2, 1.2, 0.18), M.concrete)
    b.add(P.box_on(fr, 0.0, sy / 2 + 0.25, 0, 0.3, 0.3, 0.05), M.concrete)
    b.add(P.box_on(fr, -3.0, -sy / 2 - 0.8, 0, 2.0, 1.6, 0.16), M.concrete)  # front step
    b.build("House", lot)
    # the front walk from the sidewalk to the door, and the drive
    w = Builder(M)
    w.add(P.rect(-11.6, WALK_Y, -10.4, y0 - 0.4, 0.01, 1 / 2.0), M.concrete)
    w.add(P.rect(-21.0, WALK_Y, -16.6, 14.0, 0.012, 1 / 2.0), M.concrete)
    w.build("FrontWalk", lot)


def yard(M: Mats, lot) -> None:
    """The backyard's edge: the split-rail fence along the lot, the feeder
    on its pole, a crabapple, a bed along the fence, the privet hedge at
    the back."""
    r = random.Random(404)
    b = Builder(M)
    posts = [WALK_Y + 0.4 + 2.4 * k for k in range(15)]
    tops = []
    for y in posts:
        if y > 34.5:
            break
        h = 1.3 + r.gauss(0, 0.03)
        b.add(L.prism(8, 0.075, 0.07, h + 0.05, (FENCE_X + r.gauss(0, 0.02), y, -0.05), phase=0.3), M.fence)
        tops.append((FENCE_X, y, h))
    for i in range(len(tops) - 1):
        for z in (0.36, 0.74, 1.1):
            p0 = Vector((tops[i][0], tops[i][1] - 0.04, z + r.gauss(0, 0.02)))
            p1 = Vector((tops[i + 1][0], tops[i + 1][1] + 0.04, z + r.gauss(0, 0.02)))
            b.add(L.board(p0, p1, 0.1, 0.07, up=(0.25, 0, 1)), M.fence)
    b.build("Fence", lot)
    # the feeder: a tube feeder on a shepherd's-hook pole, a baffle under it
    fx, fy = FEEDER
    fb = Builder(M)
    fb.add(L.tube([(fx, fy, -0.2), (fx, fy, 2.0), (fx + 0.05, fy, 2.15), (fx + 0.25, fy, 2.2), (fx + 0.36, fy, 2.1)], 0.014, 6, caps=False), M.black)
    fb.add(L.lathe([(0.25, 1.15), (0.06, 1.38)], 12, (fx, fy, 0), close_bottom=False), M.black)
    fb.add(L.prism(10, 0.045, 0.045, 0.42, (fx + 0.36, fy, 1.5)), M.feeder_tube)
    fb.add(L.lathe([(0.11, 0.0), (0.02, 0.07)], 10, (fx + 0.36, fy, 1.92)), M.feeder_green)
    fb.add(L.lathe([(0.1, 0.0), (0.1, 0.02)], 10, (fx + 0.36, fy, 1.48), close_bottom=True), M.feeder_green)
    # seed spilled under it
    fb.add(P.fan(P.blob(fx + 0.3, fy, 0.6, 0.5, 9, 14, 0.15), 0.008, 1 / 2.0), M.soil)
    fb.build("YardFeeder", lot)
    # a crabapple by the back of the house, a bed along the fence, the hedge
    t = Builder(M)
    tr, cr = P.tree((-4.6, 19.0), 5.5, 2.0, 711, lean=(0.03, 0.0), lumps=5, crown_base=0.38)
    t.add(tr, M.bark, True)
    t.add(cr, M.canopy_b, True)
    hedge_parts = []
    for k in range(9):
        hedge_parts.append(P.shrub((-14.5 + k * 1.75, 34.6 + r.gauss(0, 0.1)), (1.1, 0.8, 0.85 + r.uniform(0, 0.1)), 900 + k))
    t.add(L.merge(*hedge_parts), M.scrub, True)
    bed = []
    for k in range(10):
        y = 15.0 + k * 1.7
        bed.append(P.clump((-0.7 + r.gauss(0, 0.1), y + r.gauss(0, 0.2)), r.uniform(0.6, 0.8), "flowers" if k % 3 else "grass", 1200 + k))
    t.add(L.merge(*bed), M.plants)
    t.build("YardPlants", lot)


# ---------------------------------------------------------------- trees, scrub


def woods(M: Mats, lot) -> None:
    """The old stand in the north-east corner, trees along the back and
    the east line, scrub along the back where the banding lane will go."""
    r = random.Random(808)
    t = Builder(M)
    trunks, crowns = [], {M.canopy.name: [], M.canopy_b.name: [], M.canopy_c.name: []}
    mats = [M.canopy, M.canopy_b, M.canopy_c]
    trees = list(WOODS)
    # the back line and the east line
    for k in range(9):
        x = 2.0 + k * 2.6 + r.uniform(-0.6, 0.6)
        # set back behind the banding lane, so its nets show over the scrub
        trees.append((x, (41.5 if 8.0 < x < 26.0 else 38.0) + r.uniform(-1.0, 1.5), r.uniform(10, 14), r.uniform(2.8, 3.6)))
    for k in range(4):
        trees.append((44.5 + r.uniform(-0.5, 1.0), 4.0 + k * 4.5 + r.uniform(-1, 1), r.uniform(9, 13), r.uniform(2.6, 3.4)))
    # an old stand: crowns broad and low enough to close over the trail
    for i, (x, y, h, cr) in enumerate(trees):
        tr, cw = P.tree((x, y), h * 0.9, cr * 1.3, 300 + i, lean=(r.gauss(0, 0.02), r.gauss(0, 0.02)), lumps=5 if h > 11 else 4,
                        nu=8, nv=5)
        trunks.append(tr)
        crowns[mats[i % 3].name].append(cw)
    for i, (x, y, h, cr) in enumerate(CONIFERS):
        tr, cw = P.conifer((x, y), h, cr, 600 + i)
        trunks.append(tr)
        t.add(cw, M.conifer, True)
    t.add(L.merge(*trunks), M.bark, True)
    for m in mats:
        if crowns[m.name]:
            t.add(L.merge(*crowns[m.name]), m, True)
    t.build("Trees", lot)
    # scrub: the back edge (both sides of where the mist-net lane goes),
    # under the trees, and along the east line
    s = Builder(M)
    lumps = []
    cards = []
    spots = [(x, 34.6 + r.uniform(-0.4, 0.6)) for x in [11.5 + 1.6 * k for k in range(9)]]
    spots += [(25.2 + r.uniform(-0.3, 0.3), 26.0 + 2.2 * k) for k in range(4)]
    spots += [(41.5, 9.0), (42.0, 15.0), (41.2, 20.0), (1.4, 31.0), (3.4, 32.6)]
    for i, (x, y) in enumerate(spots):
        sx, sy, sz = r.uniform(0.9, 1.4), r.uniform(0.7, 1.0), r.uniform(0.8, 1.3)
        lumps.append(P.shrub((x, y), (sx, sy, sz), 1500 + i))
        for k in range(3):
            a = r.uniform(0, 6.28)
            cards.append(P.clump((x + math.cos(a) * sx * 0.8, y + math.sin(a) * sy * 0.8), r.uniform(1.0, 1.6), "scrub", 1700 + i * 5 + k))
    # long grass where the mower never went: along the fence and the east line
    for k in range(40):
        y = r.uniform(0.5, 33.5)
        cards.append(P.clump((0.5 + r.uniform(0, 0.6), y), r.uniform(0.6, 0.9), "grass", 1900 + k))
    for k in range(30):
        cards.append(P.clump((r.uniform(39.5, 41.0), r.uniform(0.5, 33.0)), r.uniform(0.6, 0.9), "grass", 1950 + k))
    s.add(L.merge(*lumps), M.scrub, True)
    s.add(L.merge(*cards), M.plants)
    s.build("Scrub", lot)


def build(M: Mats):
    lot = L.empty("Lot")
    ground(M, lot)
    house(M, lot)
    yard(M, lot)
    woods(M, lot)
    return lot
