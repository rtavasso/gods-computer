"""The rest of God's house, for scenes 6 and 7: a short hall, three wrong doors
and the kitchen at the end, where dinner is on the table.

Gap 20 is read as small: one hall about seven metres long, three doors off
it, the kitchen at the end. It is an ordinary family house with a few
cosmic oddities: star-print wallpaper, a bowl of tiny planets on the hall
table, a window onto a ringed planet, a clock whose hands race, a galaxy
simmering in a pot, a glass of milk that is the Milky Way, meatballs that
are planets. Behind the wrong doors (gap 21):
  - Mom's room: a plain bedroom, where Mom waits in her full form;
  - the linen closet: one shelf of towels, then a neon grid void with a
    wireframe cube (God lives in a hyperdimensional space; reference 17);
  - the bathroom: a giant rubber duck with a halo, in the bath.

Named nodes the game moves: DoorMom, DoorCloset, DoorBath (hinges), Food,
Meatball0..2, Milk, PotSwirl, ClockHand, Duck, DuckHead, VoidCube,
Towel0..2.
"""

from __future__ import annotations

import math

from mathutils import Vector

from common import (MeshBuilder, box_minmax, disc, empty, frustum, hexrgb, image, mat, prism, quad, rng,
                    segment, solid, sphere, torus, xform)
from door import slab as door_slab
from door import T as DOOR_T
from layout import (BATH_X0, BATH_X1, BATH_Y1, BATHDOOR_W, BATHDOOR_X, CLOSET_W, CLOSET_X, DOOR_HEIGHT, DOOR_Y0,
                    DOOR_Y1, HALL_X0, HALL_X1, HALL_Y0, HALL_Y1, KITCHEN_X0, KITCHEN_X1, KITCHEN_Y0, KITCHEN_Y1,
                    MOMDOOR_W, MOMDOOR_X, MOMROOM_X0, MOMROOM_X1, MOMROOM_Y1, PLATE, ROOM_H, TABLE_C, TABLE_D,
                    TABLE_TOP, TABLE_W)
from room import tex_galaxy, tex_sky

H = ROOM_H
W = 0.1  # wall thickness
DH = DOOR_HEIGHT

# ------------------------------------------------------------------ textures


def tex_planks(seed: int, name: str, cols: list[str], seam: str):
    r = rng(seed)
    w, h = 16, 32
    browns = [hexrgb(c) for c in cols]
    px = []
    plank_cols = [r.randrange(len(browns)) for _ in range(4)]
    offsets = [r.randrange(h) for _ in range(4)]
    for y in range(h):
        for x in range(w):
            p = x // 4
            c = browns[plank_cols[p]]
            if x % 4 == 3 or (y + offsets[p]) % h == 0:
                c = hexrgb(seam)
            elif r.random() < 0.06:
                c = tuple(v * 0.85 for v in c)
            px.append(c)
    return image(name, w, h, px)


def tex_wallpaper():
    """Warm striped wallpaper with a tiny four-point star in every other stripe,
    low in contrast so it reads as pattern, not noise, once dithered."""
    base, stripe, star = hexrgb("#b89470"), hexrgb("#a8845e"), hexrgb("#d8b88a")
    w = h = 16
    px = []
    for y in range(h):
        for x in range(w):
            c = stripe if x < 5 else base
            if (x, y) in ((10, 3), (9, 4), (10, 4), (11, 4), (10, 5)) or (x, y) in ((10, 11), (9, 12), (10, 12), (11, 12), (10, 13)):
                c = star
            px.append(c)
    return image("wallpaper", w, h, px)


def tex_runner():
    """The hall runner: a red field with a gold border and a row of diamonds."""
    w, h = 8, 32
    red, dark, gold, cream = hexrgb("#8c2030"), hexrgb("#4a1424"), hexrgb("#c8961e"), hexrgb("#e0a878")
    px = []
    for y in range(h):
        for x in range(w):
            c = red
            if x in (0, 7):
                c = dark
            elif x in (1, 6):
                c = gold
            else:
                d = abs(x - 3.5) + abs((y % 8) - 3.5)
                if d < 1.6:
                    c = cream
                elif d < 2.6:
                    c = dark
            px.append(c)
    return image("runner", w, h, px)


def tex_checker(name: str, a: str, b: str, n: int = 2):
    w = h = n * 2
    px = []
    for y in range(h):
        for x in range(w):
            px.append(hexrgb(a) if ((x // n) + (y // n)) % 2 == 0 else hexrgb(b))
    return image(name, w, h, px)


def tex_tiles():
    """Small bathroom tiles with grout lines."""
    w = h = 8
    tile, grout = hexrgb("#a6ecf0"), hexrgb("#ece8f4")
    px = []
    for y in range(h):
        for x in range(w):
            px.append(grout if x % 4 == 3 or y % 4 == 3 else tile)
    return image("tiles", w, h, px)


def tex_family():
    """A family photo: Mom (a gold wheel of eyes) beside a small person, on blue."""
    w, h = 16, 12
    px = [hexrgb("#2f74a0")] * (w * h)
    for y in range(h):
        for x in range(w):
            if y >= 9:
                px[y * w + x] = hexrgb("#3e7a4a")
    for y in range(h):
        for x in range(w):
            d = math.hypot(x - 5.0, y - 4.5)
            if 2.2 <= d < 3.4:
                px[y * w + x] = hexrgb("#f2d04a")
            elif d < 1.2:
                px[y * w + x] = hexrgb("#fff6c2")
    for (x, y) in ((5, 2), (3, 4), (7, 4), (4, 6), (6, 6)):
        px[y * w + x] = hexrgb("#07060d")
    # the boy: a round head and a red shirt
    for y in range(5, 11):
        for x in range(10, 13):
            px[y * w + x] = hexrgb("#d03a3a") if y >= 7 else hexrgb("#e0a878")
    px[4 * w + 11] = hexrgb("#e0a878")
    px[3 * w + 11] = hexrgb("#f2d04a")  # a little halo
    px[3 * w + 10] = hexrgb("#f2d04a")
    px[3 * w + 12] = hexrgb("#f2d04a")
    return image("family", w, h, px)


def tex_planet_window(seed: int):
    """A ringed planet over stars, for the kitchen window."""
    r = rng(seed)
    w, h = 32, 24
    px = [hexrgb("#0b0a1c")] * (w * h)
    for _ in range(30):
        px[r.randrange(h) * w + r.randrange(w)] = hexrgb("#b8afd0")
    cx, cy, R = 19.5, 13.5, 6.5
    for y in range(h):
        for x in range(w):
            d = math.hypot(x - cx, y - cy)
            # the ring, tilted
            ex = (x - cx) * math.cos(0.35) + (y - cy) * math.sin(0.35)
            ey = -(x - cx) * math.sin(0.35) + (y - cy) * math.cos(0.35)
            rr = math.hypot(ex / 1.0, ey / 0.28)
            front = ey > 0
            if 8.5 < rr < 11 and (front or d > R):
                px[y * w + x] = hexrgb("#e0a878") if rr < 9.7 else hexrgb("#b8794a")
            elif d < R:
                band = int((y - cy + R) / 2.2) % 3
                px[y * w + x] = [hexrgb("#d03a3a"), hexrgb("#e0a878"), hexrgb("#b8794a")][band]
                if x - cx > R * 0.45 and (x + y) % 2 == 0:
                    px[y * w + x] = hexrgb("#54301f")
    return image("planet_window", w, h, px)


def tex_clock():
    """A clock face: cream with twelve marks and a spiral (no hands; those turn)."""
    w = h = 16
    px = []
    for y in range(h):
        for x in range(w):
            d = math.hypot(x - 7.5, y - 7.5)
            c = hexrgb("#f6d6a8")
            if d > 7.2:
                c = hexrgb("#54301f")
            elif d > 6.0:
                a = math.atan2(y - 7.5, x - 7.5)
                if (a / (2 * math.pi) * 12) % 1 < 0.25:
                    c = hexrgb("#2e1a14")
            elif d > 1.0:
                a = math.atan2(y - 7.5, x - 7.5)
                if (a + d * 0.9) % (math.pi) < 0.35:
                    c = hexrgb("#b8afd0")
            px.append(c)
    return image("clockface", w, h, px)


# ------------------------------------------------------------------ helpers


def wall_x(mb: MeshBuilder, x0: float, x1: float, y0: float, y1: float, gaps: list[tuple[float, float]],
           m, uv: float | None = None, z1: float = H) -> None:
    """A wall running along X from x0 to x1 (y0..y1 thick) with door gaps
    (x from, x to) cut out up to the door height."""
    xs = [x0]
    for g0, g1 in sorted(gaps):
        mb.add(box_minmax(xs[-1], y0, 0, g0, y1, z1), m, uv)
        mb.add(box_minmax(g0, y0, DH, g1, y1, z1), m, uv)
        xs.append(g1)
    mb.add(box_minmax(xs[-1], y0, 0, x1, y1, z1), m, uv)


def wall_y(mb: MeshBuilder, x0: float, x1: float, y0: float, y1: float, gaps: list[tuple[float, float]],
           m, uv: float | None = None, z1: float = H, gap_h: float = DH) -> None:
    """A wall running along Y (x0..x1 thick) with gaps (y from, y to)."""
    ys = [y0]
    for g0, g1 in sorted(gaps):
        mb.add(box_minmax(x0, ys[-1], 0, x1, g0, z1), m, uv)
        mb.add(box_minmax(x0, g0, gap_h, x1, g1, z1), m, uv)
        ys.append(g1)
    mb.add(box_minmax(x0, ys[-1], 0, x1, y1, z1), m, uv)


def floor_quad(mb: MeshBuilder, x0, y0, x1, y1, m, s: float, z: float = 0.0) -> None:
    mb.add(quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z),
                uv=[(x0 * s, y0 * s), (x1 * s, y0 * s), (x1 * s, y1 * s), (x0 * s, y1 * s)]), m)


def casing_x(mb: MeshBuilder, cx: float, w: float, y: float, side: float, m) -> None:
    """Door trim on a wall that runs along X, on the face at y, sticking out toward `side`."""
    d = 0.02 * side
    y0, y1 = min(y, y + d), max(y, y + d)
    mb.add(box_minmax(cx - w / 2 - 0.07, y0, 0, cx - w / 2, y1, DH + 0.07), m)
    mb.add(box_minmax(cx + w / 2, y0, 0, cx + w / 2 + 0.07, y1, DH + 0.07), m)
    mb.add(box_minmax(cx - w / 2, y0, DH, cx + w / 2, y1, DH + 0.07), m)


def make_door(name: str, hinge, rot_z: float, w: float, paint, panel, brass) -> None:
    root = empty(name, loc=hinge)
    root.rotation_euler = (0.0, 0.0, rot_z)
    mb = MeshBuilder()
    door_slab(mb, w, DH - 0.02, paint, panel, brass)
    mb.build(f"{name}Slab", parent=root)


def lamp_shade(name: str, c, m_shade, m_metal) -> None:
    """A flush ceiling light: a glowing dome under a brass rim."""
    mb = MeshBuilder()
    mb.add(xform(sphere(8, 4, 0.2, s=(1, 1, 0.4), zmax=0.0), loc=c), m_shade)
    mb.add(prism(8, 0.21, 0.21, 0.02, c=(c[0], c[1], c[2] - 0.01)), m_metal)
    mb.build(name)


# ------------------------------------------------------------------ build


def build() -> None:
    r = rng(2)

    paper = mat("wallpaper", (1, 1, 1), tex=tex_wallpaper())
    wainscot = mat("wainscot", hexrgb("#6e4630"))
    trim = mat("trim", hexrgb("#d8d0c4"))
    ceiling = mat("ceiling_warm", hexrgb("#d8c8a8"))
    hall_floor = mat("hall_floor", (1, 1, 1), tex=tex_planks(12, "hall_planks",
                                                              ["#82502e", "#74482d", "#8a5a34", "#6a4029"], "#3a2418"))
    runner = mat("runner", (1, 1, 1), tex=tex_runner())
    wood = mat("wood", hexrgb("#6e4630"))
    wood_dark = mat("wood_dark", hexrgb("#3a2418"))
    brass = mat("brass", hexrgb("#c8961e"))
    paint = mat("door_paint", hexrgb("#d8d0c4"))
    panel = mat("door_panel", hexrgb("#c4bba8"))
    white = mat("white", hexrgb("#e8e2d6"))
    black = mat("black", hexrgb("#16121e"))
    glow_lamp = mat("glow_lamp", hexrgb("#fff6c2"), emit=1.0)
    glow_warm = mat("glow_lampshade", hexrgb("#f6d6a8"), emit=1.0)
    family = mat("family", (1, 1, 1), tex=tex_family())
    poster2 = mat("poster2", (1, 1, 1), tex=tex_galaxy(61, 16, 12, "landscape", "#33284f",
                                                        ["#ff8ad0", "#f2d04a", "#a6ecf0"]))

    # ---------------------------------------------------------- the hall
    hx0, hx1, hy0, hy1 = HALL_X0, HALL_X1, HALL_Y0, HALL_Y1
    mom_gap = (MOMDOOR_X - MOMDOOR_W / 2, MOMDOOR_X + MOMDOOR_W / 2)
    bath_gap = (BATHDOOR_X - BATHDOOR_W / 2, BATHDOOR_X + BATHDOOR_W / 2)
    closet_gap = (CLOSET_X - CLOSET_W / 2, CLOSET_X + CLOSET_W / 2)
    hall = MeshBuilder()
    floor_quad(hall, hx0, hy0, hx1 + W, hy1, hall_floor, 1.2)
    hall.add(box_minmax(hx0, hy0 - W, H, hx1, hy1 + W, H + W), ceiling)
    # thresholds under every door, across the wall's thickness
    hall.add(box_minmax(hx0 - W - 0.01, DOOR_Y0, -0.01, hx0, DOOR_Y1, 0.004), wood)
    for (g0, g1), (ya, yb) in ((mom_gap, (hy1, hy1 + W)), (bath_gap, (hy1, hy1 + W)), (closet_gap, (hy0 - W, hy0))):
        hall.add(box_minmax(g0, ya - 0.005, -0.01, g1, yb + 0.005, 0.004), wood)
    # north wall (doors to Mom's room and the bathroom), south wall (the closet)
    wall_x(hall, hx0, hx1, hy1, hy1 + W, [mom_gap, bath_gap], paper, 2.0)
    wall_x(hall, hx0, hx1, hy0 - W, hy0, [closet_gap], paper, 2.0)
    # the west end is God's room's wall: face it with wallpaper, leaving his door
    wall_y(hall, hx0, hx0 + 0.01, hy0, hy1, [(DOOR_Y0, DOOR_Y1)], paper, 2.0)
    # wainscoting and a chair rail along both long walls
    for (y0, y1, gaps) in ((hy1 - 0.012, hy1, [mom_gap, bath_gap]), (hy0, hy0 + 0.012, [closet_gap])):
        xs = [hx0]
        for g0, g1 in gaps:
            hall.add(box_minmax(xs[-1], y0, 0, g0 - 0.07, y1, 0.9), wainscot)
            hall.add(box_minmax(xs[-1], y0 - 0.006, 0.9, g0 - 0.07, y1 + 0.006, 0.94), trim)
            xs.append(g1 + 0.07)
        hall.add(box_minmax(xs[-1], y0, 0, hx1, y1, 0.9), wainscot)
        hall.add(box_minmax(xs[-1], y0 - 0.006, 0.9, hx1, y1 + 0.006, 0.94), trim)
    hall.add(box_minmax(hx0, hy0, 0, hx0 + 0.012, DOOR_Y0 - 0.07, 0.9), wainscot)
    hall.add(box_minmax(hx0, DOOR_Y1 + 0.07, 0, hx0 + 0.012, hy1, 0.9), wainscot)
    # door casings on the hall side
    casing_x(hall, MOMDOOR_X, MOMDOOR_W, hy1, -1, trim)
    casing_x(hall, BATHDOOR_X, BATHDOOR_W, hy1, -1, trim)
    casing_x(hall, CLOSET_X, CLOSET_W, hy0, 1, trim)
    hall.add(box_minmax(hx0, DOOR_Y0 - 0.07, 0, hx0 + 0.025, DOOR_Y0, DH + 0.07), trim)
    hall.add(box_minmax(hx0, DOOR_Y1, 0, hx0 + 0.025, DOOR_Y1 + 0.07, DH + 0.07), trim)
    hall.add(box_minmax(hx0, DOOR_Y0, DH, hx0 + 0.025, DOOR_Y1, DH + 0.07), trim)
    # the runner down the middle
    rx0, rx1 = hx0 + 0.35, hx1 - 0.25
    hall.add(quad((rx0, -1.95, 0.006), (rx1, -1.95, 0.006), (rx1, -1.0, 0.006), (rx0, -1.0, 0.006),
                  uv=[(0, 0), (1, 0), (1, (rx1 - rx0) / 0.95 / 4), (0, (rx1 - rx0) / 0.95 / 4)]), runner)
    # an arch into the kitchen: casing round the open end
    hall.add(box_minmax(hx1 - 0.05, hy0 - W, DH + 0.15, hx1, hy1 + W, H), paper, 2.0)
    hall.add(box_minmax(hx1 - 0.07, hy0 - 0.02, DH + 0.1, hx1 + W + 0.02, hy1 + 0.02, DH + 0.17), trim)
    hall.add(box_minmax(hx1 - 0.07, hy0, 0, hx1 + W + 0.02, hy0 + 0.06, DH + 0.15), trim)
    hall.add(box_minmax(hx1 - 0.07, hy1 - 0.06, 0, hx1 + W + 0.02, hy1, DH + 0.15), trim)
    hall.build("Hall")

    # pictures, a console table with a bowl of tiny planets, the hall lights
    deco = MeshBuilder()
    for (x0, x1, z0, z1, m) in ((4.75, 5.35, 1.35, 1.8, family), (6.15, 6.85, 1.3, 1.82, poster2)):
        deco.add(box_minmax(x0 - 0.03, hy1 - 0.025, z0 - 0.03, x1 + 0.03, hy1, z1 + 0.03), wood_dark)
        deco.add(quad((x0, hy1 - 0.027, z0), (x1, hy1 - 0.027, z0), (x1, hy1 - 0.027, z1), (x0, hy1 - 0.027, z1),
                      uv=[(0, 0), (1, 0), (1, 1), (0, 1)]), m)
    tx0, tx1 = 7.05, 8.15
    deco.add(box_minmax(tx0, hy0, 0.78, tx1, hy0 + 0.34, 0.82), wood)
    for lx in (tx0 + 0.04, tx1 - 0.08):
        for ly in (hy0 + 0.02, hy0 + 0.28):
            deco.add(box_minmax(lx, ly, 0, lx + 0.04, ly + 0.04, 0.78), wood_dark)
    bx, by = 7.6, hy0 + 0.17
    deco.add(sphere(8, 3, 0.15, c=(bx, by, 0.9), s=(1, 1, 0.55), zmax=0.0), mat("bowl", hexrgb("#4fb3c8")))
    planet_cols = ["#d03a3a", "#e0a878", "#4fb3c8", "#8fcf6a", "#ff8ad0", "#f2d04a"]
    for k in range(6):
        a = k * 1.1
        deco.add(sphere(6, 4, 0.035, c=(bx + math.cos(a) * 0.07, by + math.sin(a) * 0.06, 0.88 + (k % 2) * 0.03)),
                 mat(f"planet_marble{k}", hexrgb(planet_cols[k])))
    deco.add(xform(torus(0.05, 0.006, 10, 3), loc=(bx + 0.07, by, 0.91), rot=(0.5, 0, 0)), brass)
    # a mirror over the console
    deco.add(box_minmax(7.25, hy0, 1.15, 7.95, hy0 + 0.03, 1.85), brass)
    deco.add(box_minmax(7.29, hy0 + 0.03, 1.19, 7.91, hy0 + 0.035, 1.81), mat("mirror", hexrgb("#8a7cab")))
    # light switches by the doors
    for sx in (MOMDOOR_X - MOMDOOR_W / 2 - 0.2, BATHDOOR_X + BATHDOOR_W / 2 + 0.2):
        deco.add(box_minmax(sx - 0.035, hy1 - 0.012, 1.18, sx + 0.035, hy1, 1.3), white)
    deco.build("HallDeco")
    lamp_shade("HallLamp0", (4.6, -1.475, H), glow_lamp, brass)
    lamp_shade("HallLamp1", (8.0, -1.475, H), glow_lamp, brass)

    # ---------------------------------------------------------- the three doors (hinged; the game opens them)
    make_door("DoorMom", (mom_gap[0] + 0.005, hy1 + 0.09, 0.0), -math.pi / 2, MOMDOOR_W - 0.01, paint, panel, brass)
    make_door("DoorBath", (bath_gap[0] + 0.005, hy1 + 0.09, 0.0), -math.pi / 2, BATHDOOR_W - 0.01, paint, panel, brass)
    make_door("DoorCloset", (closet_gap[0] + 0.005, hy0 - 0.01, 0.0), -math.pi / 2, CLOSET_W - 0.01, paint, panel,
              brass)

    build_mom_room(wood, wood_dark, brass, trim, white)
    build_bathroom(trim, white, brass)
    build_void()
    build_kitchen(trim, wood, wood_dark, brass, white, black, glow_warm)
    _ = r


def build_mom_room(wood, wood_dark, brass, trim, white) -> None:
    """A plain bedroom: a made bed, a vanity, a wardrobe. Mom fills it."""
    x0, x1, y0, y1 = MOMROOM_X0, MOMROOM_X1, HALL_Y1 + W, MOMROOM_Y1
    rose = mat("rose_wall", hexrgb("#b8794a"))
    carpet = mat("carpet", hexrgb("#65558a"))
    quilt = mat("quilt", (1, 1, 1), tex=tex_checker("quilt", "#e0408f", "#f6d6a8", 1))
    mb = MeshBuilder()
    floor_quad(mb, x0, y0, x1, y1, carpet, 1.0)
    mb.add(box_minmax(x0 - W, y0, H, x1 + W, y1 + W, H + W), mat("ceiling_rose", hexrgb("#e0a878")))
    mb.add(box_minmax(x0 - W, y0, 0, x0, y1 + W, H), rose)
    mb.add(box_minmax(x1, y0, 0, x1 + W, y1 + W, H), rose)
    mb.add(box_minmax(x0, y1, 0, x1, y1 + W, H), rose)
    # the bed against the north wall, a little to the west
    bx0, bx1 = x0 + 0.25, x0 + 1.75
    mb.add(box_minmax(bx0, y1 - 2.0, 0.1, bx1, y1, 0.42), wood)
    mb.add(box_minmax(bx0 + 0.03, y1 - 1.97, 0.42, bx1 - 0.03, y1 - 0.05, 0.56), quilt, 4.0)
    mb.add(box_minmax(bx0, y1 - 0.08, 0, bx1, y1, 1.1), wood_dark)
    for k in range(2):
        mb.add(xform(sphere(8, 4, 0.28, s=(1, 0.5, 0.25)), loc=(bx0 + 0.4 + k * 0.7, y1 - 0.3, 0.62)), white)
    # vanity with a round mirror on the east wall
    vx = x1 - 0.45
    mb.add(box_minmax(vx, 0.6, 0, x1, 1.6, 0.75), wood)
    mb.add(xform(prism(12, 0.34, 0.34, 0.02), loc=(x1 - 0.02, 1.1, 1.35), rot=(0, math.pi / 2, 0)), brass)
    mb.add(xform(prism(12, 0.3, 0.3, 0.025), loc=(x1 - 0.03, 1.1, 1.35), rot=(0, math.pi / 2, 0)),
           mat("mirror_rose", hexrgb("#ece8f4")))
    # door trim on the room side
    casing_x(mb, MOMDOOR_X, MOMDOOR_W, y0, 1, trim)
    mb.build("MomRoom")


def build_bathroom(trim, white, brass) -> None:
    """Tiles, a toilet, a sink, a bath, and the duck."""
    x0, x1, y0, y1 = BATH_X0, BATH_X1, HALL_Y1 + W, BATH_Y1
    tiles = mat("tiles", (1, 1, 1), tex=tex_tiles())
    floor_m = mat("bath_floor", (1, 1, 1), tex=tex_checker("bath_check", "#ece8f4", "#4a3b6b", 1))
    porcelain = mat("porcelain", hexrgb("#ece8f4"))
    water = mat("glow_water", hexrgb("#4fb3c8"), emit=1.0)
    mb = MeshBuilder()
    floor_quad(mb, x0, y0, x1, y1, floor_m, 4.0)
    mb.add(box_minmax(x0 - W, y0, H, x1 + W, y1 + W, H + W), mat("ceiling_bath", hexrgb("#ece8f4")))
    for part in (box_minmax(x0 - W, y0, 0, x0, y1 + W, H), box_minmax(x1, y0, 0, x1 + W, y1 + W, H),
                 box_minmax(x0, y1, 0, x1, y1 + W, H)):
        mb.add(part, tiles, 6.0)
    # the bath along the north wall
    tb0 = y1 - 0.78
    mb.add(box_minmax(x0, tb0, 0, x1, y1, 0.55), porcelain)
    mb.add(box_minmax(x0 + 0.08, tb0 + 0.08, 0.4, x1 - 0.08, y1 - 0.08, 0.5), water)
    mb.add(segment((x1 - 0.2, y1 - 0.04, 0.9), (x1 - 0.2, y1 - 0.2, 0.85), 0.02, 0.015, n=4), brass)  # tap
    # toilet in the south-west corner, sink on the east wall
    tx, ty = x0 + 0.32, y0 + 0.75
    mb.add(prism(8, 0.18, 0.2, 0.4, c=(tx, ty, 0), sy=1.25), porcelain)
    mb.add(box_minmax(x0, ty - 0.22, 0.4, x0 + 0.2, ty + 0.22, 0.8), porcelain)
    mb.add(box_minmax(x1 - 0.45, 0.25, 0.8, x1, 0.75, 0.9), porcelain)
    mb.add(box_minmax(x1 - 0.35, 0.4, 0, x1 - 0.1, 0.6, 0.8), porcelain)
    mb.add(box_minmax(x1 - 0.02, 0.2, 1.1, x1, 0.8, 1.8), mat("mirror_bath", hexrgb("#b8afd0")))
    casing_x(mb, BATHDOOR_X, BATHDOOR_W, y0, 1, trim)
    mb.build("Bathroom")

    # the duck: sitting in the bath side-on, facing east; its head turns to the door
    duck_y = y1 - 0.4
    yellow = mat("duck", hexrgb("#f2d04a"))
    yellow_dark = mat("duck_shade", hexrgb("#c8961e"))
    beak = mat("beak", hexrgb("#e0703a"))
    duck = empty("Duck", loc=((x0 + x1) / 2 - 0.1, duck_y, 0.45))
    body = MeshBuilder()
    body.add(sphere(10, 6, 1.0, c=(0, 0, 0.35), s=(0.85, 0.55, 0.5)), yellow)
    body.add(xform(frustum(0.5, 0.36, 0.06, 0.08, 0.45), loc=(-0.72, 0, 0.45), rot=(0, -0.9, 0)), yellow)  # tail
    for s in (-1, 1):  # wings
        body.add(sphere(8, 4, 1.0, c=(-0.05, s * 0.5, 0.45), s=(0.45, 0.1, 0.26)), yellow_dark)
    body.build("DuckBody", parent=duck)
    head = empty("DuckHead", parent=duck, loc=(0.42, 0, 0.75))
    hd = MeshBuilder()
    hd.add(sphere(10, 6, 0.36, c=(0, 0, 0.32)), yellow)
    hd.add(xform(sphere(8, 4, 1.0, s=(0.24, 0.17, 0.07)), loc=(0.36, 0, 0.26)), beak)
    hd.add(xform(sphere(8, 4, 1.0, s=(0.2, 0.15, 0.05)), loc=(0.33, 0, 0.19)), beak)
    for s in (-1, 1):
        hd.add(sphere(6, 4, 0.06, c=(0.22, s * 0.22, 0.42)), mat("duck_eye", hexrgb("#07060d")))
        hd.add(sphere(4, 2, 0.02, c=(0.26, s * 0.26, 0.45)), mat("duck_glint", hexrgb("#ece8f4")))
    hd.add(torus(0.22, 0.025, 16, 4, c=(0, 0, 0.82)), mat("glow_halo", hexrgb("#f2d04a"), emit=1.0))
    hd.build("DuckHeadMesh", parent=head)


def build_void() -> None:
    """Behind the linen closet: one shelf of towels, then a neon grid void
    going on further than the house does, with a wireframe cube in it."""
    gx0, gx1 = CLOSET_X - 3.2, CLOSET_X + 3.2
    gy0, gy1 = -11.0, HALL_Y0 - W - 0.002
    fz, cz = -1.4, 4.6
    black = mat("glow_void", hexrgb("#07060d"), emit=1.0)
    grid = [mat("glow_grid0", hexrgb("#ff8ad0"), emit=1.0), mat("glow_grid1", hexrgb("#e0408f"), emit=1.0),
            mat("glow_grid2", hexrgb("#8c2030"), emit=1.0)]
    wallgrid = [mat("glow_wgrid0", hexrgb("#4fb3c8"), emit=1.0), mat("glow_wgrid1", hexrgb("#2f74a0"), emit=1.0),
                mat("glow_wgrid2", hexrgb("#1d4470"), emit=1.0)]
    road = mat("glow_road", hexrgb("#ff8ad0"), emit=1.0)
    mb = MeshBuilder()
    # the black box itself, inside faces
    mb.add(box_minmax(gx0, gy0, fz - 0.1, gx1, gy1, fz), black)
    mb.add(box_minmax(gx0, gy0, cz, gx1, gy1, cz + 0.1), black)
    mb.add(box_minmax(gx0 - 0.1, gy0, fz, gx0, gy1, cz), black)
    mb.add(box_minmax(gx1, gy0, fz, gx1 + 0.1, gy1, cz), black)
    mb.add(box_minmax(gx0, gy0 - 0.1, fz, gx1, gy0, cz), black)

    def tier(d: float) -> int:
        return 0 if d < 3.0 else (1 if d < 6.0 else 2)

    def floor_line(xa, ya, xb, yb, m) -> None:  # a flat strip on the floor, facing up
        z = fz + 0.003
        mb.add(quad((xa, ya, z), (xb, ya, z), (xb, yb, z), (xa, yb, z)), m)

    def back_line(xa, za, xb, zb, m) -> None:  # on the back wall, facing the door (+Y)
        y = gy0 + 0.003
        mb.add(quad((xb, y, za), (xa, y, za), (xa, y, zb), (xb, y, zb)), m)

    def side_line(x, ya, za, yb, zb, m, face: int) -> None:  # on a side wall, facing in
        pts = [(x, ya, za), (x, yb, za), (x, yb, zb), (x, ya, zb)]
        mb.add(quad(*(pts if face > 0 else list(reversed(pts)))), m)

    lw = 0.035
    step = 0.6
    # floor grid: lines along y (receding), in three tiers that dim with distance, and across x
    x = gx0
    while x <= gx1 + 1e-6:
        for (ya, yb) in ((gy1 - 3.0, gy1), (gy1 - 6.0, gy1 - 3.0), (gy0, gy1 - 6.0)):
            floor_line(x - lw / 2, ya, x + lw / 2, yb, grid[tier(gy1 - yb + 0.01)])
        x += step
    y = gy1 - 0.3
    while y >= gy0:
        floor_line(gx0, y - lw / 2, gx1, y + lw / 2, grid[tier(gy1 - y)])
        y -= step
    # the pink road down the middle, toward the back
    mb.add(quad((CLOSET_X - 0.35, gy1, fz + 0.006), (CLOSET_X - 0.08, gy0, fz + 0.006),
                (CLOSET_X + 0.08, gy0, fz + 0.006), (CLOSET_X + 0.35, gy1, fz + 0.006)), road)
    # the back wall and the side walls: a blue grid
    z = fz
    while z <= cz + 1e-6:
        back_line(gx0, z - lw / 2, gx1, z + lw / 2, wallgrid[2])
        side_line(gx0 + 0.003, gy0, z - lw / 2, gy1, z + lw / 2, wallgrid[1], 1)
        side_line(gx1 - 0.003, gy0, z - lw / 2, gy1, z + lw / 2, wallgrid[1], -1)
        z += step
    x = gx0
    while x <= gx1 + 1e-6:
        back_line(x - lw / 2, fz, x + lw / 2, cz, wallgrid[2])
        x += step
    y = gy1
    while y >= gy0:
        side_line(gx0 + 0.003, y - lw / 2, fz, y + lw / 2, cz, wallgrid[tier(gy1 - y)], 1)
        side_line(gx1 - 0.003, y - lw / 2, fz, y + lw / 2, cz, wallgrid[tier(gy1 - y)], -1)
        y -= step
    mb.build("Void")

    # the closet's one shelf of towels, just inside the door, high up
    sh = MeshBuilder()
    sy0 = HALL_Y0 - W - 0.42
    sh.add(box_minmax(CLOSET_X - CLOSET_W / 2 - 0.05, sy0, 1.8, CLOSET_X + CLOSET_W / 2 + 0.05, HALL_Y0 - W, 1.83),
           mat("shelf", hexrgb("#d8d0c4")))
    cols = ["#ff8ad0", "#a6ecf0", "#f6d6a8"]
    for k in range(3):
        z0 = 1.83 + k * 0.065
        sh.add(box_minmax(CLOSET_X - 0.22, sy0 + 0.04, z0, CLOSET_X + 0.22, sy0 + 0.36, z0 + 0.06),
               mat(f"towel{k}", hexrgb(cols[k])))
    sh.build("ClosetShelf")

    # the wireframe cube, standing on a corner, and three towels drifting
    cube = empty("VoidCube", loc=(CLOSET_X + 0.15, -6.0, 0.85))
    cm = MeshBuilder()
    e = 0.5
    edge = mat("glow_cube", hexrgb("#a6ecf0"), emit=1.0)
    corners = [Vector((sx * e, sy * e, sz * e)) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    # tip the cube onto a corner: turn so (1,1,1) points up
    q = Vector((1, 1, 1)).normalized().rotation_difference(Vector((0, 0, 1)))
    corners = [q @ c for c in corners]
    for i in range(8):
        for j in range(i + 1, 8):
            diff = sum(1 for a, b in zip((i >> 2, (i >> 1) & 1, i & 1), (j >> 2, (j >> 1) & 1, j & 1)) if a != b)
            if diff == 1:
                cm.add(segment(corners[i], corners[j], 0.03, 0.03, n=4), edge)
    glassy = mat("glow_cubeglass", hexrgb("#2f74a0"), emit=1.0, alpha=0.35)
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    for f in faces:
        cm.add((list(corners), [f], None), glassy)
    cm.build("VoidCubeMesh", parent=cube)
    for k, (tx, ty, tz, col) in enumerate(((CLOSET_X - 1.3, -4.2, 0.6, "#ff8ad0"), (CLOSET_X + 1.5, -5.0, 1.9, "#a6ecf0"),
                                           (CLOSET_X - 0.6, -8.0, 2.4, "#f6d6a8"))):
        towel = empty(f"Towel{k}", loc=(tx, ty, tz))
        tm = MeshBuilder()
        tm.add(box_minmax(-0.3, -0.2, -0.04, 0.3, 0.2, 0.04), mat(f"floating_towel{k}", hexrgb(col)))
        tm.add(box_minmax(-0.31, -0.2, -0.045, -0.27, 0.2, 0.045), mat(f"floating_towel_hem{k}", hexrgb("#ece8f4")))
        tm.build(f"TowelMesh{k}", parent=towel)


def build_kitchen(trim, wood, wood_dark, brass, white, black, glow_warm) -> None:
    x0, x1, y0, y1 = KITCHEN_X0, KITCHEN_X1, KITCHEN_Y0, KITCHEN_Y1
    lino = mat("lino", (1, 1, 1), tex=tex_checker("lino", "#f6d6a8", "#2f74a0", 1))
    kwall = mat("kitchen_wall", hexrgb("#e0a878"))
    kceil = mat("kitchen_ceiling", hexrgb("#f6d6a8"))
    cabinet = mat("cabinet", hexrgb("#8fcf6a"))
    cabinet_dark = mat("cabinet_dark", hexrgb("#3e7a4a"))
    counter = mat("counter", hexrgb("#ece8f4"))
    steel = mat("steel", hexrgb("#b8afd0"))
    fridge_m = mat("fridge", hexrgb("#ece8f4"))
    window_m = mat("glow_planet", (1, 1, 1), emit=1.0, tex=tex_planet_window(71))
    clock_m = mat("clockface", (1, 1, 1), tex=tex_clock())
    mb = MeshBuilder()
    floor_quad(mb, x0, y0, x1, y1, lino, 2.5)
    mb.add(box_minmax(x0 - W, y0 - W, H, x1 + W, y1 + W, H + W), kceil)
    # west wall, open to the hall in the middle
    wall_y(mb, x0 - W, x0, y0, y1, [(HALL_Y0, HALL_Y1)], kwall, gap_h=DH + 0.15)
    mb.add(box_minmax(x0, y1, 0, x1, y1 + W, H), kwall)               # north
    mb.add(box_minmax(x0, y0 - W, 0, x1, y0, H), kwall)               # south
    # east wall with a window over the sink
    wy0, wy1, wz0, wz1 = -2.15, -0.8, 1.05, 1.9
    mb.add(box_minmax(x1, y0, 0, x1 + W, wy0, H), kwall)
    mb.add(box_minmax(x1, wy1, 0, x1 + W, y1, H), kwall)
    mb.add(box_minmax(x1, wy0, 0, x1 + W, wy1, wz0), kwall)
    mb.add(box_minmax(x1, wy0, wz1, x1 + W, wy1, H), kwall)
    for part in (box_minmax(x1 - 0.04, wy0 - 0.05, wz0 - 0.05, x1 + 0.01, wy1 + 0.05, wz0),
                 box_minmax(x1 - 0.03, wy0 - 0.05, wz1, x1 + 0.01, wy1 + 0.05, wz1 + 0.05),
                 box_minmax(x1 - 0.03, wy0 - 0.05, wz0, x1 + 0.01, wy0, wz1),
                 box_minmax(x1 - 0.03, wy1, wz0, x1 + 0.01, wy1 + 0.05, wz1),
                 box_minmax(x1 - 0.02, (wy0 + wy1) / 2 - 0.02, wz0, x1, (wy0 + wy1) / 2 + 0.02, wz1)):
        mb.add(part, trim)
    mb.add(quad((x1 + 1.0, wy0 - 0.9, wz0 - 0.7), (x1 + 1.0, wy1 + 0.9, wz0 - 0.7), (x1 + 1.0, wy1 + 0.9, wz1 + 0.7),
                (x1 + 1.0, wy0 - 0.9, wz1 + 0.7), uv=[(0, 0), (1, 0), (1, 1), (0, 1)]), window_m)
    # skirting
    for part in (box_minmax(x0, y1 - 0.015, 0, x1, y1, 0.09), box_minmax(x0, y0, 0, x1, y0 + 0.015, 0.09)):
        mb.add(part, trim)

    # counters along the north wall with the stove; along the east wall with the sink
    cz = 0.9
    mb.add(box_minmax(x0 + 0.6, y1 - 0.62, 0, x1 - 0.85, y1, cz - 0.04), cabinet)
    mb.add(box_minmax(x0 + 0.58, y1 - 0.65, cz - 0.04, x1 - 0.83, y1, cz), counter)
    mb.add(box_minmax(x1 - 0.62, y0 + 1.2, 0, x1, y1 - 0.85, cz - 0.04), cabinet)
    mb.add(box_minmax(x1 - 0.65, y0 + 1.18, cz - 0.04, x1, y1 - 0.83, cz), counter)
    # cabinet doors and handles
    xx = x0 + 0.65
    while xx + 0.45 <= x1 - 0.9:
        mb.add(box_minmax(xx, y1 - 0.64, 0.08, xx + 0.42, y1 - 0.62, cz - 0.1), cabinet_dark)
        mb.add(box_minmax(xx + 0.18, y1 - 0.655, cz - 0.22, xx + 0.24, y1 - 0.64, cz - 0.19), brass)
        xx += 0.46
    yy = y0 + 1.25
    while yy + 0.45 <= y1 - 0.9:
        mb.add(box_minmax(x1 - 0.64, yy, 0.08, x1 - 0.62, yy + 0.42, cz - 0.1), cabinet_dark)
        yy += 0.46
    # the sink under the window
    mb.add(box_minmax(x1 - 0.55, wy0 + 0.25, cz - 0.15, x1 - 0.1, wy1 - 0.25, cz + 0.005), steel)
    mb.add(segment((x1 - 0.08, (wy0 + wy1) / 2, cz), (x1 - 0.08, (wy0 + wy1) / 2, cz + 0.3), 0.015, 0.015, n=4), steel)
    mb.add(segment((x1 - 0.08, (wy0 + wy1) / 2, cz + 0.3), (x1 - 0.3, (wy0 + wy1) / 2, cz + 0.26), 0.015, 0.012, n=4),
           steel)
    # upper cabinets on the north wall
    mb.add(box_minmax(x0 + 0.6, y1 - 0.35, 1.5, x1 - 0.85, y1, 2.25), cabinet)
    xx = x0 + 0.65
    while xx + 0.45 <= x1 - 0.9:
        mb.add(box_minmax(xx, y1 - 0.37, 1.55, xx + 0.42, y1 - 0.35, 2.2), cabinet_dark)
        xx += 0.46
    # the stove in the north counter, with a pot
    sx0, sx1 = 11.55, 12.25
    mb.add(box_minmax(sx0, y1 - 0.63, 0, sx1, y1, cz + 0.005), mat("stove", hexrgb("#ece8f4")))
    mb.add(box_minmax(sx0 + 0.05, y1 - 0.64, 0.12, sx1 - 0.05, y1 - 0.63, 0.6), black)
    for (bx, by) in ((sx0 + 0.18, y1 - 0.45), (sx1 - 0.18, y1 - 0.45), (sx0 + 0.18, y1 - 0.18), (sx1 - 0.18, y1 - 0.18)):
        mb.add(prism(8, 0.08, 0.08, 0.01, c=(bx, by, cz + 0.005)), black)
    px_, py_ = sx0 + 0.18, y1 - 0.45
    mb.add(prism(10, 0.13, 0.13, 0.16, c=(px_, py_, cz + 0.015), caps=False), steel)
    mb.add(disc(10, 0.13, c=(px_, py_, cz + 0.016)), steel)
    mb.add(segment((px_ + 0.13, py_, cz + 0.14), (px_ + 0.32, py_, cz + 0.15), 0.012, 0.012, n=4), black)
    # the fridge in the north-east corner
    fx0, fy0 = x1 - 0.8, y1 - 0.75
    mb.add(box_minmax(fx0, fy0, 0, x1, y1, 1.85), fridge_m)
    mb.add(box_minmax(fx0 - 0.005, fy0 + 0.02, 1.2, fx0, y1 - 0.02, 1.22), steel)
    mb.add(box_minmax(fx0 - 0.04, fy0 + 0.08, 0.85, fx0 - 0.01, fy0 + 0.11, 1.15), steel)
    mb.add(box_minmax(fx0 - 0.04, fy0 + 0.08, 1.3, fx0 - 0.01, fy0 + 0.11, 1.55), steel)
    # magnets and a drawing on the fridge door
    mb.add(box_minmax(fx0 - 0.004, fy0 + 0.22, 1.32, fx0, fy0 + 0.52, 1.62), mat("drawing", (1, 1, 1),
                                                                               tex=tex_galaxy(81, 8, 8, "drawing",
                                                                                              "#ece8f4", ["#d03a3a",
                                                                                                          "#2f74a0"])))
    for k, col in enumerate(("#d03a3a", "#f2d04a", "#4fb3c8")):
        mb.add(sphere(6, 3, 0.025, c=(fx0 - 0.01, fy0 + 0.25 + k * 0.12, 1.63 - (k % 2) * 0.33), s=(0.5, 1, 1)),
               mat(f"magnet{k}", hexrgb(col)))
    # a hutch on the south wall, a clock above it
    mb.add(box_minmax(10.5, y0, 0, 12.6, y0 + 0.45, 0.9), wood)
    mb.add(box_minmax(10.48, y0, 0.9, 12.62, y0 + 0.48, 0.94), wood_dark)
    mb.add(box_minmax(10.6, y0, 0.94, 12.5, y0 + 0.3, 1.85), wood)
    for k in range(3):
        for j in range(4):
            mb.add(xform(prism(10, 0.11, 0.11, 0.015), loc=(10.85 + j * 0.45, y0 + 0.26, 1.1 + k * 0.25),
                         rot=(math.pi / 2 - 0.15, 0, 0)), white)
    mb.add(xform(prism(14, 0.22, 0.22, 0.04), loc=(11.55, y0 + 0.02, 2.2), rot=(-math.pi / 2, 0, 0)), wood_dark)
    mb.add(quad((11.55 - 0.18, y0 + 0.065, 2.02), (11.55 + 0.18, y0 + 0.065, 2.02), (11.55 + 0.18, y0 + 0.065, 2.38),
                (11.55 - 0.18, y0 + 0.065, 2.38), uv=[(0, 0), (1, 0), (1, 1), (0, 1)]), clock_m)
    mb.build("Kitchen")
    hand = MeshBuilder()
    hand.add(box_minmax(-0.008, -0.004, -0.01, 0.008, 0.004, 0.15), black)
    hand.add(box_minmax(-0.01, -0.004, -0.01, 0.01, 0.004, 0.1), black)
    hand.build("ClockHand", loc=(11.55, y0 + 0.075, 2.2))
    swirl = MeshBuilder()
    swirl.add(disc(12, 0.12, uv=True), mat("glow_soup", (1, 1, 1), emit=1.0,
                                           tex=tex_galaxy(91, 12, 12, "soup", "#33284f", ["#fff6c2", "#ff8ad0",
                                                                                          "#a6ecf0"])))
    swirl.build("PotSwirl", loc=(px_, py_, cz + 0.13))

    # the table, its chairs, and the lamp over it
    tcx, tcy = TABLE_C
    tx0, tx1 = tcx - TABLE_W / 2, tcx + TABLE_W / 2
    ty0, ty1 = tcy - TABLE_D / 2, tcy + TABLE_D / 2
    tb = MeshBuilder()
    cloth = mat("tablecloth", (1, 1, 1), tex=tex_checker("cloth", "#ece8f4", "#d03a3a", 1))
    tb.add(box_minmax(tx0, ty0, TABLE_TOP - 0.04, tx1, ty1, TABLE_TOP), cloth, 6.0)
    for (lx, ly) in ((tx0 + 0.06, ty0 + 0.06), (tx1 - 0.06, ty0 + 0.06), (tx0 + 0.06, ty1 - 0.06), (tx1 - 0.06, ty1 - 0.06)):
        tb.add(box_minmax(lx - 0.035, ly - 0.035, 0, lx + 0.035, ly + 0.035, TABLE_TOP - 0.04), wood)
    for (ccx, ccy, face) in ((tcx - 0.3, ty1 + 0.32, -1), (tcx + 0.35, ty1 + 0.32, -1), (tcx, ty0 - 0.32, 1),
                             (tx1 + 0.35, tcy, 0)):
        tb.add(box_minmax(ccx - 0.21, ccy - 0.21, 0.44, ccx + 0.21, ccy + 0.21, 0.48), wood)
        for (lx, ly) in ((-0.17, -0.17), (0.17, -0.17), (-0.17, 0.17), (0.17, 0.17)):
            tb.add(box_minmax(ccx + lx - 0.02, ccy + ly - 0.02, 0, ccx + lx + 0.02, ccy + ly + 0.02, 0.44), wood_dark)
        if face == 0:
            tb.add(box_minmax(ccx + 0.17, ccy - 0.2, 0.48, ccx + 0.21, ccy + 0.2, 0.98), wood)
        else:
            by_ = ccy - face * 0.19
            tb.add(box_minmax(ccx - 0.2, min(by_, by_ - face * 0.04), 0.48, ccx + 0.2, max(by_, by_ - face * 0.04), 0.98),
                   wood)
    # place settings for the others, empty
    for (ex, ey) in ((tcx - 0.3, ty1 - 0.2), (tcx + 0.35, ty1 - 0.2), (tcx, ty0 + 0.2), (tx1 - 0.2, tcy)):
        tb.add(prism(12, 0.11, 0.11, 0.012, c=(ex, ey, TABLE_TOP)), white)
    # God's plate at the west end, a fork, the milk glass
    pxx, pyy = PLATE
    tb.add(prism(12, 0.15, 0.13, 0.018, c=(pxx, pyy, TABLE_TOP)), white)
    tb.add(box_minmax(pxx - 0.02, pyy - 0.24, TABLE_TOP, pxx + 0.13, pyy - 0.225, TABLE_TOP + 0.008), steel)
    gx, gy = pxx + 0.12, pyy + 0.25
    tb.add(prism(8, 0.04, 0.045, 0.13, c=(gx, gy, TABLE_TOP), caps=False), mat("glass_k", hexrgb("#a6ecf0"), alpha=0.35))
    tb.build("Table")
    milk = MeshBuilder()
    milk.add(prism(8, 0.037, 0.042, 0.1, c=(0, 0, 0.002)), white)
    milk.add(disc(8, 0.042, c=(0, 0, 0.103), uv=True), mat("glow_milkyway", (1, 1, 1), emit=1.0,
                                                           tex=tex_galaxy(101, 10, 10, "milkyway", "#ece8f4",
                                                                          ["#4a3b6b", "#2f74a0", "#ff8ad0"])))
    milk.build("Milk", loc=(gx, gy, TABLE_TOP))
    # dinner: a mound of spaghetti and three planet meatballs (one ringed, one a little sun)
    noodle = mat("noodle", hexrgb("#f6d6a8"))
    noodle2 = mat("noodle_shade", hexrgb("#e0a878"))
    sauce = mat("sauce", hexrgb("#d03a3a"))
    food = MeshBuilder()
    food.add(sphere(10, 4, 1.0, s=(0.12, 0.11, 0.06), zmin=0.0), noodle)
    for k in range(5):
        a = k * 1.3
        food.add(xform(torus(0.05, 0.007, 10, 3), loc=(math.cos(a) * 0.04, math.sin(a) * 0.04, 0.03 + k * 0.006),
                       rot=(0.3 * math.sin(a), 0.3 * math.cos(a), 0)), noodle2)
    food.add(sphere(8, 3, 1.0, c=(0, 0, 0.045), s=(0.07, 0.065, 0.025), zmin=0.0), sauce)
    food.build("Food", loc=(pxx, pyy, TABLE_TOP + 0.02))
    balls = [((0.05, 0.03, 0.065), 0.03, "#82502e", None), ((-0.04, 0.05, 0.06), 0.028, "#4fb3c8", "ring"),
             ((0.0, -0.05, 0.06), 0.027, "#fff6c2", "sun")]
    for k, (pos, rad, col, kind) in enumerate(balls):
        mb_ = MeshBuilder()
        m = mat("glow_meatsun", hexrgb(col), emit=1.0) if kind == "sun" else mat(f"meatball{k}", hexrgb(col))
        mb_.add(sphere(8, 5, rad), m)
        if kind == "ring":
            mb_.add(xform(torus(rad * 1.7, 0.005, 12, 3), rot=(0.5, 0.2, 0)), mat("ring_tan", hexrgb("#e0a878")))
        mb_.build(f"Meatball{k}", loc=(pxx + pos[0], pyy + pos[1], TABLE_TOP + 0.02 + pos[2]))

    lamp = MeshBuilder()
    lamp.add(segment((tcx, tcy, H), (tcx, tcy, 2.0), 0.008, 0.008, n=4), black)
    lamp.add(prism(10, 0.3, 0.1, 0.2, c=(tcx, tcy, 1.8), caps=False), mat("lamp_shade_k", hexrgb("#d03a3a")))
    lamp.build("KitchenLampShade")
    solid("KitchenBulb", sphere(8, 4, 0.07, c=(tcx, tcy, 1.82)), glow_warm)
