"""The sanctuary's buildings (sanctuary.glb), each in three top-level
variants the renderer picks between:

    Bldg_<id>      the finished thing
    Scaffold_<id>  under construction (footing, framing, scaffolding,
                   lumber, a wheelbarrow or an excavator, scaled to it)
    Plan_<id>      the plan: marking paint, stakes and string on the ground

for id in cam, meadow, hall, shop, pond, woods, center, banding (BuildingId
in src/birds/contract.ts). Each also gets an empty Site_<id> at the middle
of its footprint (on the ground) and a camera framing it (build_sanctuary).

Blender coordinates; the lot's layout is in sanctuary_lot.
"""

from __future__ import annotations

import math
import random

import bpy  # noqa: F401
from mathutils import Matrix, Vector

import sanctuary_parts as P
import sanctuary_tex as ST
import yard_lib as L
from sanctuary_lot import FEEDER, PATHS, POND, STREET_Y, STREET_Z, TRAIL, Builder, Mats

IDS = ["cam", "meadow", "hall", "shop", "pond", "woods", "center", "banding"]

# footprints (Frame2 origin = middle of the footprint; local -y is the front)
CAM_AT = (1.25, 13.0)
MEADOW = (2.2, 15.2, 11.2, 29.0)
HALL = P.Frame2(14.5, 6.4, 0.0)
HALL_SIZE = (9.0, 7.0)
SHOP = P.Frame2(6.6, 5.2, 0.0)
SHOP_SIZE = (5.0, 4.0)
CENTER = P.Frame2(31.0, 6.8, 0.0)
CENTER_SIZE = (13.0, 8.0)
SHED = P.Frame2(15.2, 28.4, 0.0)
SHED_SIZE = (3.2, 2.4)
LANE_Y = 31.9
LANE_X = (12.0, 24.4)
BUS_BAY = (25.0, 38.0, -5.9, STREET_Y - 0.15)


class Out:
    """Collects a variant's parts by material, then builds one mesh under
    the variant's top-level empty."""

    def __init__(self, M: Mats, name: str):
        self.M = M
        self.name = name
        self.root = L.empty(name)
        self.b = Builder(M)
        self.b_smooth = Builder(M)
        # the scene draws a plan's string and stakes as faint construction
        # lines; its marking paint is drawn crisp, in colour, so the outline
        # reads on the map, and the turf over the pond's hole in the yard's
        # hand like the lot round it (a mesh's own kind wins)
        self.kinds = {M.paint.name: ("Marking", "subject"), M.grass.name: ("Turf", "yard")} if name.startswith("Plan_") else {}
        self.b_kind = {k: Builder(M) for k in self.kinds}

    def add(self, part, mat, smooth: bool = False) -> "Out":
        (self.b_kind.get(mat.name) or (self.b_smooth if smooth else self.b)).add(part, mat)
        return self

    def pairs(self, pairs) -> "Out":
        for part, mat in pairs:
            self.add(part, mat)
        return self

    def done(self):
        self.b.build(self.name + "_mesh", self.root)
        self.b_smooth.build(self.name + "_soft", self.root)
        for m, (pre, kind) in self.kinds.items():
            # (named off the Plan_ prefix, which the scene marks 'far' on every node it starts)
            ob = self.b_kind[m].build(f"{pre}_{self.name.split('_', 1)[1]}", self.root)
            if ob is not None:
                ob["sketchKind"] = kind
        return self.root


# ---------------------------------------------------------------- shared construction pieces


def slab(o: Out, fr: P.Frame2, sx: float, sy: float, h: float = 0.2) -> None:
    o.add(P.box_on(fr, 0, 0, -0.05, sx + 0.1, sy + 0.1, h + 0.05), o.M.concrete)


def framed_walls(o: Out, fr: P.Frame2, sx: float, sy: float, h: float, z0: float, openings: dict, upto=(1, 1, 1, 1)) -> None:
    """Stud walls on the four sides (front, right, back, left); `upto`
    gives how much of each side is framed yet."""
    hx, hy = sx / 2 - 0.05, sy / 2 - 0.05
    sides = [((-hx, -hy), (hx, -hy)), ((hx, -hy), (hx, hy)), ((hx, hy), (-hx, hy)), ((-hx, hy), (-hx, -hy))]
    for k, ((u0, v0), (u1, v1)) in enumerate(sides):
        f = upto[k]
        if f <= 0:
            continue
        p0 = fr.p(u0, v0)
        p1 = fr.p(u0 + (u1 - u0) * f, v0 + (v1 - v0) * f)
        ln = (p1 - p0).length
        ops = [o_ for o_ in openings.get(k, []) if o_[1] < ln]
        o.add(P.studs(p0, p1, h, 0.6, z0=z0, openings=ops), o.M.lumber)


def site_kit(o: Out, fr: P.Frame2, items, seed: int) -> None:
    """Construction clutter round a site, at frame-local spots: ('lumber',
    u, v, a), ('sheets', ...), ('barrow', ...), ('horse', ...), ('bags', ...),
    ('tarp', ...), ('digger', u, v, a, boom, arm)."""
    M = o.M
    r = random.Random(seed)
    for it in items:
        kind, u, v, a = it[0], it[1], it[2], it[3]
        p = fr.p(u, v)
        if kind == "lumber":
            o.add(P.lumber_pile(fr, u, v, a, it[4] if len(it) > 4 else 3.6, 3 + r.randint(0, 2), 5 + r.randint(0, 2), seed=r.randint(0, 999)), M.lumber)
        elif kind == "sheets":
            o.add(P.sheet_pile(fr, u, v, a, 5 + r.randint(0, 5)), M.lumber)
        elif kind == "barrow":
            tray, wheel, frame, load = P.wheelbarrow(p, fr.a + a, load=len(it) > 4)
            o.add(tray, M.green_paint)
            o.add(wheel, M.black)
            o.add(frame, M.steel)
            if load is not None:
                o.add(load, it[4], True)
        elif kind == "horse":
            o.add(P.sawhorse(p, fr.a + a), M.lumber)
        elif kind == "bags":
            for k in range(it[4] if len(it) > 4 else 3):
                q = fr.p(u + (k % 2) * 0.47, v + (k // 2) * 0.32)
                o.add(P.bag(q, fr.a + a + r.gauss(0, 0.08)), M.bag, True)
        elif kind == "tarp":
            o.add(L.xform(L.rounded_box(-1.3, -0.7, 0, 1.3, 0.7, 0.5, 0.18, 1), tuple(p), (0, 0, fr.a + a)), M.tarp, True)
        elif kind == "digger":
            body, dark, glass = P.excavator(p, fr.a + a, it[4], it[5], it[6] if len(it) > 6 else 0.0)
            o.add(body, M.yellow)
            o.add(dark, M.black)
            o.add(glass, M.glass)
        elif kind == "ladder":
            o.add(P.ladder(fr.p(u, v), fr.p(it[4], it[5], it[6])), M.steel)


def stakes_line(o: Out, pts, seed: int, every: float = 2.5, h=(0.45, 0.6)) -> None:
    """Flagged stakes along a polyline."""
    r = random.Random(seed)
    P_ = P.smooth(pts, 4)
    s_next = 0.0
    acc = 0.0
    sts, fl = [], []
    for i in range(len(P_)):
        if i:
            acc += (P_[i] - P_[i - 1]).length
        if acc >= s_next:
            hh = r.uniform(*h)
            sts.append(P.stake(P_[i], hh, lean=(r.gauss(0, 0.02), r.gauss(0, 0.02))))
            fl.append(P.flag(P_[i], hh, seed + i))
            s_next = acc + every
    o.add(L.merge(*sts), o.M.stake)
    o.add(L.merge(*fl), o.M.flagging)


def plan_rect(o: Out, fr: P.Frame2, sx: float, sy: float, seed: int, extra=()) -> None:
    pts = P.rect_pts(fr, sx, sy)
    o.pairs(P.plan_outline(pts, o.M, seed))
    for outline, dash in extra:
        # a touch above the footprint's own paint, where the two share an edge
        o.add(P.paint_loop(outline, 0.08, 0.018, dash, dash * 0.8, seed + 7), o.M.paint)


def sign_on_wall(o: Out, fr: P.Frame2, u: float, v: float, z: float, w: float, h: float, name: str, a: float = 0.0) -> None:
    face, edges, _ = P.sign(fr, u, v, a, w, h, z, ST.sign_uv(name), posts=False, thick=0.04)
    o.add(face, o.M.signs)
    o.add(edges, o.M.trim_dark)


def windows_on(o: Out, p0, p1, ops, h_glass: bool = True, bars=(1, 1), trim=None) -> None:
    for s0, s1, zb, zt in ops:
        o.add(P.frame_opening(p0, p1, s0, s1, zb, zt, bars=bars), trim or o.M.trim)
        if h_glass:
            o.add(P.pane(p0, p1, s0, s1, zb, zt), o.M.glass)


def box_walls(o: Out, fr: P.Frame2, sx: float, sy: float, h: float, mat, openings: dict, t: float = 0.18) -> list:
    """Four walls round a footprint (sides in order front, right, back,
    left, each run clockwise seen from above so its outer face is on the
    left). Openings per side: [(s0, s1, zb, zt)] from the side's start.
    Returns the sides' (p0, p1) for trim."""
    hx, hy = sx / 2, sy / 2
    sides = [((hx, -hy), (-hx, -hy)), ((hx, hy), (hx, -hy)), ((-hx, hy), (hx, hy)), ((-hx, -hy), (-hx, hy))]
    out = []
    for k, ((u0, v0), (u1, v1)) in enumerate(sides):
        p0, p1 = fr.p(u0, v0), fr.p(u1, v1)
        o.add(P.wall(p0, p1, h, t, 0.0, openings.get(k, [])), mat)
        out.append((p0, p1))
    return out


# ---------------------------------------------------------------- cam


def cam(M: Mats) -> list:
    x, y = CAM_AT
    fx, fy = FEEDER
    aim = Vector((fx + 0.36 - x, fy - y, 1.7 - 2.75))
    yaw = math.atan2(aim.y, aim.x)
    pitch = math.atan2(aim.z, math.hypot(aim.x, aim.y))

    def housing(o: Out, at: Vector, yaw: float, pitch: float) -> None:
        m = Matrix.Translation(at) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(-pitch, 4, "Y")
        o.add(L.xmat(L.rounded_box(-0.16, -0.065, -0.065, 0.14, 0.065, 0.065, 0.025, 1), m), M.white, True)
        o.add(L.xmat(L.quad((-0.12, -0.085, 0.085), (0.22, -0.085, 0.085), (0.22, 0.085, 0.085), (-0.12, 0.085, 0.085)), m), M.white)
        o.add(L.xmat(L.prism(10, 0.04, 0.04, 0.01, (0, 0, 0)), m @ Matrix.Translation((0.145, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Y")), M.black)

    # built: pole, arm, camera, solar panel, battery box, a small sign
    o = Out(M, "Bldg_cam")
    o.add(L.prism(8, 0.05, 0.045, 3.2, (x, y, -0.1)), M.steel, True)
    o.add(L.prism(10, 0.22, 0.2, 0.08, (x, y, -0.02)), M.concrete)
    top = Vector((x, y, 2.75))
    d = Vector((math.cos(yaw), math.sin(yaw), 0))
    o.add(L.board(top - d * 0.02, top + d * 0.32, 0.04, 0.04), M.steel)
    housing(o, top + d * 0.38 + Vector((0, 0, -0.02)), yaw, pitch)
    # solar panel above, tilted to the south
    pm = Matrix.Translation((x, y + 0.05, 3.22)) @ Matrix.Rotation(math.radians(-35), 4, "X")
    o.add(L.xmat(L.quad((-0.3, -0.22, 0.02), (0.3, -0.22, 0.02), (0.3, 0.22, 0.02), (-0.3, 0.22, 0.02)), pm), M.solar)
    o.add(L.xmat(L.box(0.62, 0.46, 0.03, (0, 0, 0)), pm), M.steel)
    o.add(L.board((x, y, 3.08), (x, y, 3.2), 0.05, 0.05, up=(1, 0, 0)), M.steel)
    o.add(L.box(0.22, 0.14, 0.3, (x + 0.08, y + 0.02, 1.45)), M.white, False)
    o.add(L.tube([(x + 0.06, y, 1.6), (x + 0.04, y, 2.7)], 0.008, 4, caps=False), M.black)
    face, edges, _ = P.sign(P.Frame2(x, y, 0.0), 0.12, -0.08, math.radians(-90 + 90), 0.42, 0.14, 1.75, ST.sign_uv("cam"), posts=False, thick=0.02)
    o.add(face, M.signs)
    o.add(edges, M.trim_dark)
    built = o.done()

    # going up: the hole dug, the pole braced in it, a ladder, concrete
    o = Out(M, "Scaffold_cam")
    o.add(P.fan(P.blob(x, y, 0.55, 0.5, 31, 14, 0.1), 0.012, 1 / 2.0), M.soil)
    o.add(P.shrub((x + 1.0, y - 0.6), (0.5, 0.42, 0.28), 33), M.soil, True)
    o.add(L.prism(8, 0.05, 0.045, 3.2, (x, y, -0.1)), M.steel, True)
    for a in (0.7, 2.8):
        o.add(L.board((x + math.cos(a) * 1.3, y + math.sin(a) * 1.3, 0.0), (x + 0.05 * math.cos(a), y + 0.05 * math.sin(a), 1.6), 0.09, 0.04), M.lumber)
    o.add(P.ladder((x + 0.95, y - 0.35, 0.0), (x + 0.12, y - 0.04, 2.6)), M.steel)
    fr = P.Frame2(x, y, 0.0)
    site_kit(o, fr, [("barrow", 1.6, -1.6, 0.4, M.concrete), ("bags", 2.0, 0.6, 0.2, 2)], 41)
    housing(o, Vector((x + 0.9, y + 0.9, 0.08)), 0.3, 0.0)
    o.add(L.xform(L.box(0.62, 0.46, 0.03), (x + 1.4, y + 1.2, 0.05), (0, 0, 0.5)), M.solar)
    o.add(L.lathe([(0.24, 0.0), (0.24, 0.14), (0.08, 0.14)], 12, (x + 0.6, y + 1.7, 0), close_top=True), M.black, True)
    scaffold = o.done()

    # the plan: a painted ring and cross where the pole goes, a stake, and a
    # dashed line toward the feeder it will watch
    o = Out(M, "Plan_cam")
    ring = [(x + math.cos(t) * 0.45, y + math.sin(t) * 0.45) for t in [2 * math.pi * k / 16 for k in range(16)]]
    o.add(P.paint_loop(ring, 0.08, 0.014, 0, 0, 51), M.paint)
    o.add(P.paint_line((x - 0.4, y - 0.4), (x + 0.4, y + 0.4), 0.08, seed=52), M.paint)
    o.add(P.paint_line((x - 0.4, y + 0.4), (x + 0.4, y - 0.4), 0.08, seed=53), M.paint)
    k = (fy - y) / (fx - x)
    o.add(P.paint_line((x - 0.55, y - 0.55 * k), (0.25, y + (0.25 - x) * k), 0.07, dash=0.3, gap=0.25, seed=54), M.paint)
    o.add(P.stake((x + 0.55, y - 0.2), 0.6), M.stake)
    o.add(P.flag((x + 0.55, y - 0.2), 0.6, 55), M.flagging)
    plan = o.done()
    return [built, scaffold, plan]


# ---------------------------------------------------------------- meadow


def meadow(M: Mats) -> list:
    x0, y0, x1, y1 = MEADOW
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    plot = []
    for k in range(40):
        t = 2 * math.pi * k / 40
        # a rounded rectangle (superellipse) with a soft edge
        c, s = math.cos(t), math.sin(t)
        e = 0.25
        px = cx + (x1 - x0) / 2 * math.copysign(abs(c) ** e, c)
        py = cy + (y1 - y0) / 2 * math.copysign(abs(s) ** e, s)
        plot.append((px, py))
    # the mown path: in from the west path, an S through the plot to a bench
    path = [(8.0, 13.3), (8.2, 15.6), (6.2, 18.4), (5.0, 21.4), (6.6, 24.2), (8.4, 26.2)]
    bench_at = (8.9, 26.9)

    def on_path(px, py, w=0.9):
        Pp = P.smooth(path, 6)
        return min((Vector((px, py, 0)) - q).length for q in Pp) < w

    o = Out(M, "Bldg_meadow")
    o.add(P.fan(plot, 0.016, 1 / 3.0, (cx, cy)), M.wildflowers)
    o.add(P.ribbon(path, 1.1, 0.026, 1 / 2.4, 6, edge_seed=61), M.lawn)
    r = random.Random(62)
    cards = []
    for k in range(300):
        px, py = r.uniform(x0 + 0.3, x1 - 0.3), r.uniform(y0 + 0.3, y1 - 0.3)
        if not P.inside(plot, px, py) or on_path(px, py, 0.85):
            continue
        cell = "flowers" if r.random() < 0.66 else "grass"
        cards.append(P.clump((px, py), r.uniform(0.6, 1.05), cell, 6200 + k, lean=0.08))
    o.add(L.merge(*cards), M.plants)
    wood, iron = P.bench(P.Frame2(*bench_at, math.radians(200)), 0, 0)
    o.add(wood, M.deck)
    o.add(iron, M.trim_dark)
    # a little interpretive post where the path enters
    face, edges, posts = P.sign(P.Frame2(8.9, 14.6, math.radians(-10)), 0, 0, 0, 0.5, 0.36, 0.7, ST.sign_uv("spare"), True, 1.0)
    o.add(posts, M.deck)
    o.add(edges, M.deck)
    o.add(face, M.deck)
    built = o.done()

    # being sown: the plot turned over, string lines on its edges, seed
    # sacks, a barrow of compost, a rake
    o = Out(M, "Scaffold_meadow")
    o.add(P.fan(plot, 0.02, 1 / 2.0, (cx, cy)), M.soil)
    rows = []
    for k in range(int((y1 - y0) / 0.6)):
        yy = y0 + 0.4 + k * 0.6
        xs = [xx for xx in (x0 + 0.3, x1 - 0.3)]
        rows.append(P.ribbon([(xs[0], yy), (cx, yy + 0.05), (xs[1], yy)], 0.18, 0.03, 1 / 2.0, 1))
    o.add(L.merge(*rows), M.soil)
    o.pairs(P.plan_outline(P.rect_pts(P.Frame2(cx, cy, 0), x1 - x0 + 0.6, y1 - y0 + 0.6), M, 63))
    site_kit(o, P.Frame2(cx, cy, 0), [("barrow", 2.8, -6.3, 2.2, M.soil), ("bags", -3.6, -7.3, 0.0, 4)], 64)
    o.add(P.shrub((x1 - 1.2, y0 + 1.2), (0.9, 0.7, 0.5), 65), M.soil, True)
    o.add(L.board((cx + 3.6, cy - 6.6, 0.0), (cx + 3.1, cy - 5.4, 1.55), 0.03, 0.03), M.lumber)
    flats = [L.box(0.55, 0.28, 0.07, (cx - 1.0 + 0.6 * k, cy - 7.4, 0.035)) for k in range(3)]
    o.add(L.merge(*flats), M.black)
    o.add(L.merge(*[L.box(0.5, 0.24, 0.03, (cx - 1.0 + 0.6 * k, cy - 7.4, 0.085)) for k in range(3)]), M.lily)
    scaffold = o.done()

    o = Out(M, "Plan_meadow")
    o.pairs(P.plan_outline(P.rect_pts(P.Frame2(cx, cy, 0), x1 - x0, y1 - y0), M, 66))
    pp = [tuple(q[:2]) for q in P.smooth(path, 3)]
    for i in range(len(pp) - 1):
        o.add(P.paint_line(pp[i], pp[i + 1], 0.07, dash=0.35, gap=0.3, seed=67 + i), M.paint)
    plan = o.done()
    return [built, scaffold, plan]


# ---------------------------------------------------------------- hall


def hall(M: Mats) -> list:
    fr = HALL
    sx, sy = HALL_SIZE
    H, ridge = 3.4, 6.0
    # front (side 0 runs from the front-right corner to the front-left)
    front_ops = [(0.5, 3.4, 0.45, 2.65), (3.85, 5.15, 0.0, 2.4), (5.6, 8.5, 0.45, 2.65)]
    right_ops = [(1.0, 3.0, 0.45, 2.65), (4.0, 6.0, 0.45, 2.65)]
    back_ops = [(2.0, 3.2, 1.2, 2.4), (5.8, 7.0, 1.2, 2.4)]
    left_ops = [(2.5, 4.5, 0.45, 2.65)]
    ops = {0: front_ops, 1: right_ops, 2: back_ops, 3: left_ops}

    o = Out(M, "Bldg_hall")
    o.add(P.box_on(fr, 0, 0, -0.05, sx + 0.3, sy + 0.3, 0.2), M.concrete)
    sides = box_walls(o, fr, sx, sy, H, M.cedar, ops)
    for k, (p0, p1) in enumerate(sides):
        for s0, s1, zb, zt in ops[k]:
            door = zb < 0.05
            o.add(P.frame_opening(p0, p1, s0, s1, zb, zt, bars=(1, 0) if door else (2, 1), z0=0.15), M.trim_dark)
            if door:
                o.add(P.pane(p0, p1, s0, s1, zb, zt, 0.15, 0.1), M.glass)
    roof, gab = P.gable_roof(fr, sx, sy, H + 0.15, ridge, 0.55, tile=1.0)
    o.add(roof, M.roof_green)
    o.add(gab, M.cedar)
    # inside: a floor, a ceiling at the eaves, the inner walls dark, and two
    # free-standing exhibit panels behind the front windows hung with photos
    o.add(P.box_on(fr, 0, 0, 0.15, sx - 0.4, sy - 0.4, 0.02), M.floor)
    photos = []
    for side, uc in ((-1, -2.55), (1, 2.55)):
        pv = -sy / 2 + 1.25
        o.add(P.box_on(fr, uc, pv, 0.17, 2.7, 0.12, 2.3), M.panel)
        for k in range(3):
            pu = uc - 0.85 + 0.85 * k
            zb = 1.05 if k != 1 else 1.2
            fw, fh = 0.62, 0.48
            idx = (k + (0 if side < 0 else 3))
            u0, v0 = (idx % 3) / 3, 0.5 if idx < 3 else 0.0
            q = L.quad(fr.p(pu - fw / 2, pv - 0.07, zb), fr.p(pu + fw / 2, pv - 0.07, zb), fr.p(pu + fw / 2, pv - 0.07, zb + fh),
                       fr.p(pu - fw / 2, pv - 0.07, zb + fh), uv=((u0, v0), (u0 + 1 / 3, v0), (u0 + 1 / 3, v0 + 0.5), (u0, v0 + 0.5)))
            photos.append(q)
            o.add(P.frame_opening(fr.p(pu + 2, pv - 0.06), fr.p(pu - 2, pv - 0.06), 2 - fw / 2, 2 + fw / 2, zb, zb + fh, (0, 0), 0.05, 0.02,
                                  0.0, 0.0), M.trim_dark)
    o.add(L.merge(*photos), M.photos)
    # a bench inside between the panels, a sign over the door, a step
    o.add(P.box_on(fr, 0, -sy / 2 + 2.6, 0.17, 1.6, 0.4, 0.45), M.lumber)
    sign_on_wall(o, fr, 0, -sy / 2 - 0.02, 2.72, 2.9, 0.52, "hall")
    o.add(P.box_on(fr, 0, -sy / 2 - 0.6, -0.05, 2.2, 0.9, 0.16), M.concrete)
    built = o.done()

    o = Out(M, "Scaffold_hall")
    slab(o, fr, sx, sy)
    framed_walls(o, fr, sx, sy, H - 0.1, 0.15, {0: [(0.5, 3.4, 0.45, 2.65), (3.85, 5.15, 0.0, 2.4), (5.6, 8.5, 0.45, 2.65)]}, (1, 1, 1, 0.6))
    o.add(P.rafters(fr, sx, sy, H + 0.15, ridge, 0.6, 0.45), M.lumber)
    tubes, planks = P.scaffold(fr.p(sx / 2 + 0.3, -sy / 2), fr.p(-sx / 2 - 0.3, -sy / 2), 3.6, seed=71)
    o.add(tubes, M.steel)
    o.add(planks, M.lumber)
    site_kit(o, fr, [("lumber", -2.0, -sy / 2 - 3.0, 0.05, 4.2), ("sheets", 2.6, -sy / 2 - 2.9, -0.1), ("horse", 5.6, -1.4, 1.5),
                     ("horse", 5.7, 0.2, 1.6), ("barrow", 5.4, 2.6, 2.5), ("tarp", -5.6, 1.8, 1.6)], 72)
    scaffold = o.done()

    o = Out(M, "Plan_hall")
    plan_rect(o, fr, sx, sy, 73)
    plan = o.done()
    return [built, scaffold, plan]


# ---------------------------------------------------------------- shop


def plush(o: Out, at: Vector, a: float, body, accent, size: float = 0.16) -> None:
    """A round, cartoonish plush bird (a body, a head, a tail and a beak),
    sitting at `at`, facing a."""
    m = Matrix.Translation(at) @ Matrix.Rotation(a, 4, "Z")
    s = size
    o.add(L.xmat(L.sphere(8, 5, 1.0, (0, 0, s * 0.55), (s * 0.62, s * 0.52, s * 0.55)), m), body, True)
    o.add(L.xmat(L.sphere(8, 5, 1.0, (s * 0.38, 0, s * 1.08), (s * 0.34, s * 0.34, s * 0.34)), m), accent if accent is not None else body, True)
    o.add(L.xmat(L.xform(L.box(s * 0.5, s * 0.3, s * 0.08), (-s * 0.62, 0, s * 0.65), (0, math.radians(-25), 0)), m), body)
    o.add(L.xmat(L.xform(L.prism(4, s * 0.07, 0.0, s * 0.18, (0, 0, 0)), (s * 0.68, 0, s * 1.06), (0, math.pi / 2, 0)), m), o.M.plush_rust)


def shop(M: Mats) -> list:
    fr = SHOP
    sx, sy = SHOP_SIZE
    H, ridge = 2.8, 4.3
    front_ops = [(0.45, 1.7, 0.9, 2.1), (2.05, 3.05, 0.0, 2.15), (3.4, 4.55, 0.9, 2.1)]
    ops = {0: front_ops, 1: [(1.4, 2.6, 1.0, 2.0)], 2: [], 3: [(1.4, 2.6, 1.0, 2.0)]}

    o = Out(M, "Bldg_shop")
    o.add(P.box_on(fr, 0, 0, -0.05, sx + 0.3, sy + 0.3, 0.18), M.concrete)
    sides = box_walls(o, fr, sx, sy, H, M.shop_wall, ops, 0.16)
    for k, (p0, p1) in enumerate(sides):
        windows_on(o, p0, p1, ops[k], True, (1, 0))
    roof, gab = P.gable_roof(fr, sx, sy, H + 0.1, ridge, 0.4, tile=1.0)
    o.add(roof, M.shingle_red)
    o.add(gab, M.shop_wall)
    # the awning: striped canvas sloping out over the display, two posts
    za, zf, out = 2.45, 2.05, 1.45
    aw = L.quad(fr.p(-sx / 2 - 0.1, -sy / 2 - out, zf), fr.p(sx / 2 + 0.1, -sy / 2 - out, zf), fr.p(sx / 2 + 0.1, -sy / 2, za),
                fr.p(-sx / 2 - 0.1, -sy / 2, za), uv=((0, 0), (sx + 0.2, 0), (sx + 0.2, 1.5), (0, 1.5)))
    o.add(aw, M.awning)
    val = []
    for k in range(10):
        u0 = -sx / 2 - 0.1 + (sx + 0.2) * k / 10
        u1 = u0 + (sx + 0.2) / 10
        val.append(L.quad(fr.p(u0, -sy / 2 - out, zf - 0.22), fr.p(u1, -sy / 2 - out, zf - 0.22), fr.p(u1, -sy / 2 - out, zf),
                          fr.p(u0, -sy / 2 - out, zf), uv=((k / 10 * (sx + 0.2), 0), ((k + 1) / 10 * (sx + 0.2), 0), ((k + 1) / 10 * (sx + 0.2), 0.2), (k / 10 * (sx + 0.2), 0.2))))
    o.add(L.merge(*val), M.awning)
    for u in (-sx / 2 + 0.05, sx / 2 - 0.05):
        o.add(L.board(fr.p(u, -sy / 2 - out + 0.05, 0), fr.p(u, -sy / 2 - out + 0.05, zf), 0.07, 0.07, up=(1, 0, 0)), M.trim)
    # the display: a table and a stepped stand of plush birds by the door
    tu, tv = -1.05, -sy / 2 - 0.75
    o.add(P.box_on(fr, tu, tv, 0.72, 1.7, 0.7, 0.05), M.deck)
    for du in (-0.75, 0.75):
        for dv in (-0.28, 0.28):
            o.add(P.box_on(fr, tu + du, tv + dv, 0, 0.05, 0.05, 0.72), M.deck)
    o.add(P.box_on(fr, tu, tv + 0.12, 0.77, 1.5, 0.3, 0.16), M.deck)
    birds = [(M.plush_red, M.plush_dark), (M.plush_blue, M.plush_rust), (M.plush_yellow, M.plush_dark), (M.plush_grey, M.plush_dark),
             (M.plush_red, M.plush_red), (M.plush_blue, M.plush_blue), (M.plush_yellow, M.plush_yellow), (M.plush_grey, M.white)]
    for k, (b_, a_) in enumerate(birds):
        row = k // 4
        u = tu - 0.6 + 0.4 * (k % 4) + (0.15 if row else 0)
        v = tv - 0.15 + 0.27 * row
        z = 0.77 + (0.16 if row else 0)
        plush(o, fr.p(u, v, z), fr.a - math.pi / 2 + random.Random(k).gauss(0, 0.3), b_, a_, 0.17 if row else 0.15)
    # a big plush cardinal in the window, a sign over the awning
    plush(o, fr.p(-1.05, -sy / 2 + 0.25, 0.95), fr.a - math.pi / 2, M.plush_red, M.plush_dark, 0.32)
    sign_on_wall(o, fr, 0.0, -sy / 2 - 0.02, 2.5, 2.2, 0.34, "shop")
    built = o.done()

    o = Out(M, "Scaffold_shop")
    slab(o, fr, sx, sy, 0.18)
    framed_walls(o, fr, sx, sy, H - 0.1, 0.13, {0: [(0.45, 1.7, 0.9, 2.1), (2.05, 3.05, 0.0, 2.15), (3.4, 4.55, 0.9, 2.1)]}, (1, 1, 0.5, 1))
    o.add(P.rafters(fr, sx, sy, H + 0.1, ridge, 0.6, 0.35), M.lumber)
    site_kit(o, fr, [("lumber", 0.3, -sy / 2 - 2.0, 0.0, 3.0), ("horse", -3.4, -0.5, 1.5), ("barrow", -3.5, 1.4, 2.0)], 81)
    o.add(P.ladder(fr.p(1.4, -sy / 2 - 1.0, 0), fr.p(1.4, -sy / 2 - 0.05, 2.7)), M.steel)
    scaffold = o.done()

    o = Out(M, "Plan_shop")
    plan_rect(o, fr, sx, sy, 83, extra=[(P.rect_pts(P.Frame2(fr.x, fr.y - sy / 2 - 0.75, 0), sx, 1.5), 0.3)])
    plan = o.done()
    return [built, scaffold, plan]


# ---------------------------------------------------------------- pond


def pond_rings(scales, depths):
    """Concentric rings of the pond outline, scaled toward its centre."""
    cx = sum(p[0] for p in POND) / len(POND)
    cy = sum(p[1] for p in POND) / len(POND)
    rings = []
    for s, d in zip(scales, depths):
        rings.append([Vector((cx + (px - cx) * s, cy + (py - cy) * s, d)) for px, py in POND])
    return (cx, cy), rings


def ring_band(ra, rb, tile: float = 1 / 2.0):
    n = len(ra)
    v = ra + rb
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    uv = [tuple((v[k].x * tile, v[k].y * tile) for k in face) for face in f]
    return v, f, uv


def pond(M: Mats) -> list:
    (cx, cy), R = pond_rings([1.0, 0.95, 0.9, 0.84, 0.6], [0.0, -0.1, -0.24, -0.34, -0.6])
    water_z = -0.2
    o = Out(M, "Bldg_pond")
    o.add(ring_band(R[0], R[1], 1 / 3.0), M.grass, True)
    o.add(ring_band(R[1], R[2]), M.soil, True)
    o.add(ring_band(R[2], R[3]), M.soil, True)
    wl = [(cx + (p[0] - cx) * 0.915, cy + (p[1] - cy) * 0.915) for p in POND]
    o.add(P.fan(wl, water_z, 1 / 4.0, (cx, cy)), M.water)
    # reeds and cattails round the margins (thickest at the north end), lily pads
    r = random.Random(91)
    cards = []
    for k, (px, py) in enumerate(POND):
        if 0.2 < (k / len(POND)) < 0.42:
            continue  # leave the boardwalk's side open
        for j in range(2 if py > cy else 1):
            s = r.uniform(0.86, 1.0)
            q = (cx + (px - cx) * s + r.gauss(0, 0.15), cy + (py - cy) * s + r.gauss(0, 0.15), water_z if s < 0.92 else -0.05)
            cards.append(P.clump(q, r.uniform(0.9, 1.5), "reeds", 9100 + k * 3 + j, lean=0.06))
    o.add(L.merge(*cards), M.plants)
    pads = []
    for k in range(14):
        a = r.uniform(0, 6.28)
        q = r.uniform(0.3, 0.7)
        px, py = cx + math.cos(a) * 4.4 * q, cy + math.sin(a) * 2.6 * q
        if px < cx - 1.5 and abs(py - 18.8) < 1.6:
            continue
        rr = r.uniform(0.14, 0.26)
        pads.append(L.prism(9, rr, rr, 0.01, (px, py, water_z + 0.004), caps=True))
    o.add(L.merge(*pads), M.lily)
    # the boardwalk: from the east path out over the west shore to a landing
    bw = [(23.0, 18.9), (25.0, 18.8), (27.2, 18.6)]
    deck_z = 0.32
    boards, posts, rails = [], [], []
    a0, a1 = Vector((*bw[0], 0)), Vector((*bw[-1], 0))
    t_ = (a1 - a0).normalized()
    n_ = Vector((-t_.y, t_.x, 0))
    Lb = (a1 - a0).length
    k = 0.0
    while k < Lb:
        p = a0 + t_ * k
        boards.append(L.board(p - n_ * 0.6 + Vector((0, 0, deck_z)), p + n_ * 0.6 + Vector((0, 0, deck_z)), 0.14, 0.035, up=(0, 0, 1)))
        k += 0.16
    land = P.Frame2(28.3, 18.5, math.atan2(t_.y, t_.x))
    for u in [x * 0.16 for x in range(-7, 8)]:
        boards.append(L.board(land.p(u, -1.1, deck_z), land.p(u, 1.1, deck_z), 0.14, 0.035, up=(0, 0, 1)))
    for s in (-1, 1):
        boards.append(L.board(a0 + n_ * s * 0.55 + Vector((0, 0, deck_z - 0.1)), land.p(-1.2, s * 0.55, deck_z - 0.1), 0.06, 0.18, up=(0, 0, 1)))
    for k in range(5):
        p = a0 + t_ * (Lb * k / 4)
        for s in (-1, 1):
            posts.append(L.box(0.1, 0.1, 1.0, tuple(p + n_ * s * 0.6 + Vector((0, 0, deck_z - 0.5)))))
    for u in (-1.15, 1.15):
        for v in (-1.05, 1.05):
            posts.append(L.box(0.1, 0.1, 1.6, tuple(land.p(u, v, deck_z + 0.2))))
    # a rail round the landing's three open sides
    rail_pts = [land.p(-1.15, 1.05, deck_z + 0.95), land.p(1.15, 1.05, deck_z + 0.95), land.p(1.15, -1.05, deck_z + 0.95), land.p(-1.15, -1.05, deck_z + 0.95)]
    for i in range(3):
        rails.append(L.board(rail_pts[i], rail_pts[i + 1], 0.12, 0.05, up=(0, 0, 1)))
    o.add(L.merge(*boards), M.deck)
    o.add(L.merge(*posts, *rails), M.fence)
    built = o.done()

    # being dug: the bowl in raw earth, the spoil heaped beside it, a mini
    # excavator at the edge, the liner rolled up waiting
    (cx, cy), B = pond_rings([1.0, 0.93, 0.8, 0.6, 0.3], [0.0, -0.25, -0.62, -0.85, -0.9])
    o = Out(M, "Scaffold_pond")
    for i in range(4):
        o.add(ring_band(B[i], B[i + 1]), M.soil, True)
    o.add(P.fan([(p.x, p.y) for p in B[4]], -0.9, 1 / 2.0, (cx, cy)), M.soil)
    o.add(P.shrub((cx + 2.0, cy + 5.4), (3.0, 1.6, 1.1), 92), M.soil, True)
    o.add(P.shrub((cx + 5.6, cy + 3.6), (1.6, 1.3, 0.8), 93), M.soil, True)
    fr = P.Frame2(cx, cy, 0.0)
    site_kit(o, fr, [("digger", -4.6, 3.0, math.radians(-30), 0.25, -1.9, math.radians(-25)), ("barrow", -5.6, -1.4, 0.6, M.soil)], 94)
    o.add(L.xform(L.prism(12, 0.25, 0.25, 3.0, (0, 0, -1.5)), (cx + 1.0, cy - 4.0, 0.25), (0, math.pi / 2, 0.15)), M.liner, True)
    stakes_line(o, [(p[0], p[1]) for p in POND] + [POND[0]], 95, 3.0)
    scaffold = o.done()

    o = Out(M, "Plan_pond")
    o.add(P.fan(POND, 0.0, 1 / 3.0), M.grass)
    o.add(P.paint_loop(POND, 0.11, 0.014, 0.4, 0.3, 96), M.paint)
    pts = POND[::5]
    sts, fl = [], []
    for i, p in enumerate(pts):
        sts.append(P.stake(p, 0.5))
        fl.append(P.flag(p, 0.5, 970 + i))
    o.add(L.merge(*sts), M.stake)
    o.add(L.merge(*fl), M.flagging)
    plan = o.done()
    return [built, scaffold, plan]


# ---------------------------------------------------------------- woods


def woods(M: Mats) -> list:
    trail = TRAIL
    sign_fr = P.Frame2(26.2, 23.2, math.radians(-38))
    o = Out(M, "Bldg_woods")
    o.add(P.ribbon(trail, 1.3, 0.03, 1 / 1.2, 5, edge_seed=101), M.chips)
    # log edging both sides of the first stretch
    Pp = P.smooth(trail[:4], 5)
    logs = []
    r = random.Random(102)
    for i in range(0, len(Pp) - 2, 2):
        a, b = Pp[i], Pp[i + 2]
        t_ = (b - a).normalized()
        n_ = Vector((-t_.y, t_.x, 0))
        for s in (-1, 1):
            logs.append(L.tube([a + n_ * s * 0.78 + Vector((0, 0, 0.07)), b + n_ * s * 0.78 + Vector((0, 0, 0.07))], 0.08, 6, caps=True, uv_tile=1.0))
    o.add(L.merge(*logs), M.bark, True)
    face, edges, posts = P.sign(sign_fr, 0, 0, 0, 1.6, 0.42, 1.25, ST.sign_uv("woods"), True, 1.85, thick=0.07)
    o.add(face, M.signs)
    o.add(edges, M.cedar)
    o.add(posts, M.cedar)
    # a little gable cap over the sign
    capm = sign_fr.m() @ Matrix.Translation((0, 0, 1.9))
    for s in (-1, 1):
        o.add(L.xmat(L.xform(L.box(1.9, 0.32, 0.03), (0, s * 0.13, 0.06), (s * math.radians(28), 0, 0)), capm), M.shingle)
    wood, iron = P.bench(P.Frame2(25.0, 25.0, math.radians(-100)), 0, 0, length=1.8, back=False)
    o.add(wood, M.deck)
    o.add(iron, M.trim_dark)
    # two young trees planted by the trailhead, staked
    for i, (x, y) in enumerate(((24.6, 23.0), (28.8, 23.4))):
        tr, cr = P.tree((x, y), 3.4, 0.9, 1030 + i, lumps=3, crown_base=0.45, nu=8, nv=5)
        o.add(tr, M.bark, True)
        o.add(cr, M.canopy_b, True)
        o.add(P.stake((x + 0.35, y), 1.4), M.stake)
        o.add(P.fan(P.blob(x, y, 0.5, 0.5, 1040 + i, 12, 0.05), 0.02, 1 / 1.2), M.chips)
    built = o.done()

    o = Out(M, "Scaffold_woods")
    stakes_line(o, trail, 111, 2.2)
    o.add(P.ribbon(trail[:3], 1.2, 0.025, 1 / 2.0, 4, edge_seed=112), M.soil)
    o.add(P.shrub((25.2, 21.8), (1.3, 1.1, 0.7), 113), M.chips, True)
    site_kit(o, P.Frame2(25.0, 23.0, 0.0), [("barrow", 1.4, -0.6, 0.6, M.chips)], 114)
    _, _, posts = P.sign(sign_fr, 0, 0, 0, 1.6, 0.42, 1.25, ST.sign_uv("woods"), True, 1.85, thick=0.07)
    o.add(posts, M.cedar)
    for i in range(4):
        a = r.uniform(0, 6.28)
        p0 = Vector((27.8 + i * 0.4, 21.9 + r.uniform(-0.3, 0.3), 0.14))
        o.add(L.tube([p0, p0 + Vector((math.cos(a) * 1.4, math.sin(a) * 0.4, 0.0))], 0.12, 7, caps=True, uv_tile=1.0), M.bark, True)
    scaffold = o.done()

    o = Out(M, "Plan_woods")
    pp = [tuple(q[:2]) for q in P.smooth(trail, 3)]
    for i in range(len(pp) - 1):
        o.add(P.paint_line(pp[i], pp[i + 1], 0.1, dash=0.4, gap=0.3, seed=120 + i), M.paint)
    stakes_line(o, trail, 121, 3.5)
    o.add(P.paint_loop([(q[0], q[1]) for q in P.blob(25.6, 23.6, 1.6, 1.2, 122, 14, 0.05)], 0.08, 0.014, 0.25, 0.2, 123), M.paint)
    plan = o.done()
    return [built, scaffold, plan]


# ---------------------------------------------------------------- nature center


def bus_bay(o: Out, M: Mats, dashed: bool = False) -> None:
    """A yellow-painted bus bay along the curb in front of the center, with
    hatched ends and BUS painted in it."""
    x0, x1, y0, y1 = BUS_BAY
    z = STREET_Z + 0.006
    outline = [(x0, y1 - 0.05), (x0, y0), (x1, y0), (x1, y1 - 0.05)]
    d = (0.6, 0.45) if dashed else (0.0, 0.0)
    for i in range(3):
        o.add(P.paint_line(outline[i], outline[i + 1], 0.14, z, d[0], d[1], 130 + i), M.bus_paint)
    if dashed:
        return
    for end in (x0, x1 - 2.0):
        for k in range(5):
            a = (end + 0.3 + k * 0.4, y0 + 0.1)
            b = (end + 0.3 + k * 0.4 + 1.2, y1 - 0.2)
            o.add(P.paint_line(a, b, 0.1, z, seed=140 + k), M.bus_paint)
    # BUS, reading from the sidewalk
    hgt = 1.3
    w = ST.text_width("BUS", hgt)
    ox = (x0 + x1) / 2 - w / 2
    oy = (y0 + y1) / 2 - hgt / 2
    for ci, ch in enumerate("BUS"):
        for line in ST.GLYPHS[ch]:
            pts = [(ox + ci * hgt * 0.84 + px * hgt, oy + (1 - py) * hgt) for px, py in line]
            for i in range(len(pts) - 1):
                o.add(P.paint_line(pts[i], pts[i + 1], 0.16, z + 0.001, seed=150 + ci * 20 + i), M.bus_paint)


def center(M: Mats) -> list:
    fr = CENTER
    sx, sy = CENTER_SIZE
    Hf, Hb = 3.6, 4.4
    # side 0: front (south), 1: right (east), 2: back (north, the pond), 3: left (west)
    front_ops = [(0.8, 3.4, 0.6, 2.6), (4.0, 6.0, 0.6, 2.6), (6.0, 7.6, 0.0, 2.5), (8.2, 10.4, 0.6, 2.6), (11.0, 12.2, 0.6, 2.6)]
    back_ops = [(2.2, 10.8, 0.7, 3.5)]
    side_ops = [(2.0, 3.4, 0.9, 2.4), (4.6, 6.0, 0.9, 2.4)]
    ops = {0: front_ops, 1: side_ops, 2: back_ops, 3: side_ops}

    def walls_to_roof(o: Out, mat):
        hx, hy = sx / 2, sy / 2
        sides = [((hx, -hy), (-hx, -hy), Hf, Hf), ((hx, hy), (hx, -hy), Hb, Hf), ((-hx, hy), (hx, hy), Hb, Hb), ((-hx, -hy), (-hx, hy), Hf, Hb)]
        out = []
        for k, ((u0, v0), (u1, v1), h0, h1) in enumerate(sides):
            p0, p1 = fr.p(u0, v0), fr.p(u1, v1)
            o.add(P.wall(p0, p1, min(h0, h1), 0.2, 0.0, ops.get(k, [])), mat)
            if abs(h0 - h1) > 1e-3:
                o.add(P.wedge(p0, p1, min(h0, h1), h0, h1, 0.2), mat)
            out.append((p0, p1))
        return out

    o = Out(M, "Bldg_center")
    o.add(P.box_on(fr, 0, 0, -0.05, sx + 0.3, sy + 0.3, 0.2), M.concrete)
    sides = walls_to_roof(o, M.cedar_dark)
    for k, (p0, p1) in enumerate(sides):
        for s0, s1, zb, zt in ops[k]:
            door = zb < 0.05
            big = k == 2
            o.add(P.frame_opening(p0, p1, s0, s1, zb, zt, bars=(5, 0) if big else ((1, 0) if door else (1, 1)), z0=0.15,
                                  t=0.09 if big else 0.07), M.trim_dark)
            o.add(P.pane(p0, p1, s0, s1, zb, zt, 0.15, 0.1), M.glass)
    o.add(P.mono_roof(fr, sx, sy, Hf + 0.1, Hb + 0.1, 0.7, 1.0), M.roof_grey)
    # the entrance canopy, the sign, a bike rack and the walk to the bus bay
    can = P.Frame2(fr.x - 0.3, fr.y - sy / 2 - 1.1, 0.0)
    o.add(P.mono_roof(can, 3.4, 2.0, 2.75, 2.95, 0.05, 1.0, 0.1), M.roof_grey)
    for u in (-1.6, 1.6):
        o.add(P.box_on(can, u, -0.9, 0, 0.14, 0.14, 2.75), M.cedar_dark)
    sign_on_wall(o, fr, -0.3, -sy / 2 - 0.02, 3.05, 3.2, 0.42, "center")
    o.add(P.rect(fr.x - 1.5, STREET_Y, fr.x + 1.5, 1.0, 0.03, 1 / 2.0), M.concrete)
    # the deck on the pond side: boards on joists, a rail, steps, benches, a scope
    deck = P.Frame2(fr.x, fr.y + sy / 2 + 1.35, 0.0)
    dz = 0.55
    o.add(P.plank_tops([(deck.p(u, -1.35, dz), deck.p(u, 1.35, dz)) for u in [x * 0.16 - 5.2 for x in range(66)]], 0.14), M.deck)
    o.add(P.box_on(deck, 0, 0, 0, 10.5, 2.7, dz - 0.03), M.trim_dark)
    rail_z = dz + 0.95
    rp = [deck.p(-5.3, 1.35, rail_z), deck.p(5.3, 1.35, rail_z), deck.p(5.3, -1.35, rail_z)]
    rails = [L.board(rp[0], rp[1], 0.12, 0.05), L.board(rp[1], rp[2], 0.12, 0.05)]
    for k in range(12):
        rails.append(L.box(0.08, 0.08, 0.95, tuple(deck.p(-5.3 + 10.6 * k / 11, 1.35, dz + 0.47))))
    for k in range(3):
        rails.append(L.box(0.08, 0.08, 0.95, tuple(deck.p(5.3, -1.35 + 1.35 * k, dz + 0.47))))
    for k in range(22):
        rails.append(L.box(0.05, 0.05, 0.8, tuple(deck.p(-5.3 + 10.6 * (k + 0.5) / 22, 1.35, dz + 0.45))))
    o.add(L.merge(*rails), M.deck)
    for k in range(3):
        o.add(P.box_on(deck, -5.6 - 0.3 * k, -0.4, 0, 0.3, 1.4, dz - 0.18 * (k + 1)), M.deck)
    for u in (-2.6, 2.4):
        wood, iron = P.bench(deck, u, 0.5, math.radians(180), 1.6, back=False)
        o.add(L.xform(wood, (0, 0, dz)), M.deck)
        o.add(L.xform(iron, (0, 0, dz)), M.trim_dark)
    sc = deck.p(0.2, 0.7, dz)
    for a in (0.3, 2.4, 4.5):
        o.add(L.tube([sc + Vector((math.cos(a) * 0.3, math.sin(a) * 0.3, 0)), sc + Vector((0, 0, 1.25))], 0.012, 4, caps=False), M.black)
    o.add(L.tube([sc + Vector((0, -0.18, 1.33)), sc + Vector((0, 0.22, 1.36))], [0.035, 0.05], 8), M.trim_dark, True)
    bus_bay(o, M)
    built = o.done()

    o = Out(M, "Scaffold_center")
    slab(o, fr, sx, sy)
    hx, hy = sx / 2 - 0.1, sy / 2 - 0.1
    o.add(P.studs(fr.p(-hx, -hy), fr.p(hx, -hy), Hf - 0.1, z0=0.15, openings=[(0.8, 3.4, 0.6, 2.6), (6.0, 7.6, 0.0, 2.5), (8.2, 10.4, 0.6, 2.6)]), M.lumber)
    o.add(P.studs(fr.p(-hx, hy), fr.p(-hx, -hy), Hf - 0.1, z0=0.15), M.lumber)
    o.add(P.studs(fr.p(hx, -hy), fr.p(hx, -hy + 3.6), Hf - 0.1, z0=0.15, top_plate=False), M.lumber)
    tubes, planks = P.scaffold(fr.p(sx / 2 + 0.3, -sy / 2), fr.p(-sx / 2 - 0.3, -sy / 2), 3.8, seed=161)
    o.add(tubes, M.steel)
    o.add(planks, M.lumber)
    # the deck's footings dug, the lumber and sheets, a digger, a dumpster, a toilet
    for k in range(6):
        o.add(P.fan(P.blob(fr.x - 5.0 + 2.0 * k, fr.y + sy / 2 + 2.4, 0.35, 0.35, 170 + k, 10, 0.1), 0.015, 1 / 2.0), M.soil)
        o.add(L.prism(8, 0.13, 0.13, 0.1, (fr.x - 5.0 + 2.0 * k, fr.y + sy / 2 + 2.4, -0.05)), M.concrete)
    site_kit(o, fr, [("lumber", -2.0, sy / 2 + 1.4, 0.0, 4.8), ("lumber", 2.6, sy / 2 + 1.5, 0.02, 4.0), ("sheets", 5.5, sy / 2 + 1.6, 0.0),
                     ("digger", 6.4, sy / 2 + 2.4, math.radians(200), 0.5, -1.4, math.radians(30)), ("barrow", -7.4, -0.8, 1.1, M.soil),
                     ("horse", 4.0, -sy / 2 - 3.2, 0.1), ("bags", 6.8, -sy / 2 - 2.9, 0.0, 4)], 162)
    dm = P.Frame2(fr.x + sx / 2 + 2.2, fr.y + 0.5, math.radians(90))
    o.add(P.box_on(dm, 0, 0, 0.1, 4.2, 2.0, 1.3), M.green_paint)
    o.add(L.flip(P.box_on(dm, 0, 0, 0.25, 4.0, 1.8, 1.2)), M.black)
    o.add(P.box_on(P.Frame2(fr.x + sx / 2 + 1.4, fr.y - sy / 2 - 1.6, 0.0), 0, 0, 0, 1.1, 1.1, 2.3), M.plush_blue)
    o.add(P.shrub((fr.x - 9.0, fr.y + 5.6), (1.4, 1.1, 0.6), 163), M.soil, True)
    bus_bay(o, M, dashed=True)
    scaffold = o.done()

    o = Out(M, "Plan_center")
    deck_pts = P.rect_pts(P.Frame2(fr.x, fr.y + sy / 2 + 1.35, 0), 10.6, 2.7)
    plan_rect(o, fr, sx, sy, 171, extra=[(deck_pts, 0.35)])
    x0, x1, y0, y1 = BUS_BAY
    o.add(P.paint_loop([(x0, y1 - 0.05), (x0, y0), (x1, y0), (x1, y1 - 0.05)], 0.09, STREET_Z + 0.006, 0.5, 0.45, 172), M.paint)
    plan = o.done()
    return [built, scaffold, plan]


# ---------------------------------------------------------------- banding station


def banding(M: Mats) -> list:
    fr = SHED
    sx, sy = SHED_SIZE
    H, ridge = 2.3, 3.2
    ops = {0: [(0.4, 1.3, 0.0, 2.0), (1.9, 2.8, 1.0, 1.8)], 1: [(0.8, 1.6, 1.1, 1.7)], 2: [], 3: []}
    lane = [(LANE_X[0], LANE_Y), ((LANE_X[0] + LANE_X[1]) / 2, LANE_Y + 0.1), (LANE_X[1], LANE_Y)]
    poles_x = [LANE_X[0] + 0.4, (LANE_X[0] + LANE_X[1]) / 2, LANE_X[1] - 0.4]

    o = Out(M, "Bldg_banding")
    o.add(P.box_on(fr, 0, 0, -0.05, sx + 0.2, sy + 0.2, 0.15), M.concrete)
    sides = box_walls(o, fr, sx, sy, H, M.shed_wall, ops, 0.12)
    for k, (p0, p1) in enumerate(sides):
        windows_on(o, p0, p1, ops[k], True, (0, 0) if k == 0 else (1, 1))
    roof, gab = P.gable_roof(fr, sx, sy, H + 0.05, ridge, 0.3, tile=1.0)
    o.add(roof, M.roof_rust)
    o.add(gab, M.shed_wall)
    sign_on_wall(o, fr, 0, -sy / 2 - 0.02, 2.0, 2.2, 0.26, "banding")
    # the awning: a lean-to from the front wall on two posts, the banding
    # table under it (scale, band strings, the book), a chair, bird bags
    aw = P.Frame2(fr.x, fr.y - sy / 2 - 0.9, 0.0)
    o.add(P.mono_roof(aw, sx + 0.6, 1.8, 2.05, 2.28, 0.08, 1.0, 0.08), M.roof_rust)
    for u in (-sx / 2 - 0.15, sx / 2 + 0.15):
        o.add(P.box_on(aw, u, -0.82, 0, 0.1, 0.1, 2.05), M.lumber)
    o.add(P.box_on(aw, -0.2, -0.1, 0.74, 1.8, 0.75, 0.04), M.lumber)
    for du in (-0.8, 0.8):
        for dv in (-0.3, 0.3):
            o.add(P.box_on(aw, -0.2 + du, -0.1 + dv, 0, 0.04, 0.04, 0.74), M.steel)
    o.add(P.box_on(aw, -0.6, -0.1, 0.78, 0.18, 0.18, 0.06), M.white)
    o.add(P.box_on(aw, -0.6, -0.1, 0.84, 0.12, 0.12, 0.05), M.steel)
    o.add(P.box_on(aw, 0.2, 0.0, 0.78, 0.3, 0.22, 0.02), M.trim)
    o.add(L.tube([aw.p(-0.2, 0.05, 0.79), aw.p(0.0, 0.1, 0.79)], 0.008, 4), M.steel)
    o.add(P.box_on(aw, -0.25, -0.75, 0, 0.42, 0.42, 0.45), M.trim_dark)
    bags = []
    for k in range(5):
        pu = -sx / 2 - 0.1 + 0.3 + k * 0.32
        bags.append(L.rounded_box(0, 0, 0, 0.16, 0.02, 0.26, 0.04, 1))
        bags[-1] = L.xmat(bags[-1], Matrix.Translation(aw.p(pu, -0.82, 1.45)))
    o.add(L.merge(*bags), M.bag, True)
    o.add(L.board(aw.p(-sx / 2 - 0.15, -0.82, 1.72), aw.p(sx / 2 + 0.15, -0.82, 1.72), 0.01, 0.01), M.trim)
    # the net lane: mown, three poles with guys, two nets between them
    o.add(P.ribbon(lane, 1.8, 0.02, 1 / 2.4, 2, edge_seed=181), M.lawn)
    o.add(P.ribbon([(fr.x, fr.y + sy / 2), (fr.x + 0.2, LANE_Y - 0.9)], 1.0, 0.021, 1 / 2.4, 1), M.lawn)
    poles = []
    for x in poles_x:
        poles.append(L.prism(6, 0.035, 0.028, 2.9, (x, LANE_Y, -0.05)))
        for s in (-1, 1):
            poles.append(L.tube([(x, LANE_Y, 2.7), (x + 0.0, LANE_Y + s * 1.6, 0.0)], 0.006, 3, caps=False))
    o.add(L.merge(*poles), M.trim_dark)
    nets, shelves = [], []
    for i in range(2):
        a, b = poles_x[i], poles_x[i + 1]
        ln = b - a
        nets.append(L.quad((a + 0.03, LANE_Y, 0.35), (b - 0.03, LANE_Y, 0.35), (b - 0.03, LANE_Y + 0.02, 2.65), (a + 0.03, LANE_Y + 0.02, 2.65),
                           uv=((0, 0), (ln / 1.1, 0), (ln / 1.1, 2.1), (0, 2.1))))
        # the four shelf strings, each with its pocket of net sagging under it
        for z in (0.35, 0.92, 1.5, 2.08, 2.65):
            shelves.append(L.tube([(a + 0.03, LANE_Y + 0.01, z), ((a + b) / 2, LANE_Y + 0.03, z - 0.06), (b - 0.03, LANE_Y + 0.01, z)], 0.009, 3,
                                  caps=False))
    o.add(L.merge(*nets), M.net)
    o.add(L.merge(*shelves), M.black)
    built = o.done()

    o = Out(M, "Scaffold_banding")
    slab(o, fr, sx, sy, 0.15)
    framed_walls(o, fr, sx, sy, H - 0.05, 0.1, {0: [(0.4, 1.3, 0.0, 2.0)]}, (1, 1, 1, 1))
    o.add(P.rafters(fr, sx, sy, H + 0.05, ridge, 0.6, 1.0), M.lumber)
    for x in poles_x:
        o.add(P.fan(P.blob(x, LANE_Y, 0.25, 0.25, int(x * 10), 8, 0.1), 0.015, 1 / 2.0), M.soil)
    for k in range(3):
        o.add(L.xform(L.prism(6, 0.02, 0.02, 2.9, (0, 0, 0)), (14.0 + k * 0.12, LANE_Y - 0.6, 0.03), (0, math.pi / 2, 0.02 * k)), M.steel)
    stakes_line(o, [(LANE_X[0], LANE_Y - 0.9), (LANE_X[1], LANE_Y - 0.9)], 182, 2.4)
    stakes_line(o, [(LANE_X[0], LANE_Y + 0.9), (LANE_X[1], LANE_Y + 0.9)], 183, 2.4)
    site_kit(o, fr, [("lumber", 3.4, -1.6, 0.1, 2.8), ("barrow", -3.0, -1.6, 0.5), ("horse", 2.6, 0.6, 1.4)], 184)
    scaffold = o.done()

    o = Out(M, "Plan_banding")
    plan_rect(o, fr, sx, sy, 191, extra=[(P.rect_pts(P.Frame2(fr.x, fr.y - sy / 2 - 0.9, 0), sx + 0.6, 1.8), 0.25)])
    for s in (-1, 1):
        o.add(P.paint_line((LANE_X[0], LANE_Y + s * 0.9), (LANE_X[1], LANE_Y + s * 0.9), 0.08, dash=0.5, gap=0.4, seed=192 + s), M.paint)
    for x in poles_x:
        o.add(P.stake((x, LANE_Y), 0.6), M.stake)
        o.add(P.flag((x, LANE_Y), 0.6, int(x * 7)), M.flagging)
    plan = o.done()
    return [built, scaffold, plan]


# ---------------------------------------------------------------- all

BUILDERS = {"cam": cam, "meadow": meadow, "hall": hall, "shop": shop, "pond": pond, "woods": woods, "center": center, "banding": banding}

SITE_AT = {
    "cam": CAM_AT,
    "meadow": ((MEADOW[0] + MEADOW[2]) / 2, (MEADOW[1] + MEADOW[3]) / 2),
    "hall": (HALL.x, HALL.y),
    "shop": (SHOP.x, SHOP.y),
    "pond": (sum(p[0] for p in POND) / len(POND), sum(p[1] for p in POND) / len(POND)),
    "woods": (28.6, 25.6),
    "center": (CENTER.x, CENTER.y + 1.0),
    "banding": (SHED.x + 2.6, SHED.y + 1.2),
}


def build(M: Mats) -> dict:
    out = {}
    for k in IDS:
        out[k] = BUILDERS[k](M)
        x, y = SITE_AT[k]
        L.empty(f"Site_{k}", (x, y, 0.0))
    return out


# the paths a building's spot leaves the lot's gravel for (kept here so the plans line up)
_ = PATHS
