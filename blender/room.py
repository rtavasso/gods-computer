"""God's room: an adult's bedroom at night with a few cosmic oddities.

Gap 2 (what is in the room) is read as: a black hole kept in a jar on the
shelf, a nebula lava lamp, a brass orrery with a tiny sun, a framed galaxy
poster, a galaxy rug, and a window that looks out on deep space instead of a
street. The rest is an ordinary grown-up bedroom: double bed, nightstand and
lamp, dresser, bookcase, plant, coffee mug, a CRT on a plain desk.

Named nodes the game looks for: MonitorScreen, DoorGap, Accretion,
LavaBlob0..2, Orrery, SkyWindow.
"""

from __future__ import annotations

import math

from mathutils import Euler, Vector

from common import (MeshBuilder, box, box_minmax, disc, empty, frustum, hexrgb, image, mat, prism, quad,
                    rng, segment, solid, sphere, torus, xform)
from layout import (DESK_TOP, DESK_X0, DESK_X1, DESK_Y0, DESK_Y1, DOOR_HEIGHT, DOOR_Y0, DOOR_Y1, ROOM_H,
                    ROOM_X0, ROOM_X1, ROOM_Y0, ROOM_Y1, SCREEN_CENTER, SCREEN_H, SCREEN_W, WALL, WIN_X0, WIN_X1,
                    WIN_Z0, WIN_Z1)

# ------------------------------------------------------------------ textures


def tex_floor(seed: int):
    r = rng(seed)
    w, h = 16, 32
    browns = [hexrgb("#6a4029"), hexrgb("#5a3522"), hexrgb("#74482d"), hexrgb("#4e2e1d")]
    px = []
    plank_cols = [r.randrange(len(browns)) for _ in range(4)]
    offsets = [r.randrange(h) for _ in range(4)]
    for y in range(h):
        for x in range(w):
            p = x // 4
            c = browns[plank_cols[p]]
            if x % 4 == 3:
                c = hexrgb("#2e1a12")
            elif (y + offsets[p]) % h == 0:
                c = hexrgb("#2e1a12")
            elif r.random() < 0.06:
                c = tuple(v * 0.82 for v in c)
            px.append(c)
    return image("floor", w, h, px)


def tex_sky(seed: int):
    """Deep space with a nebula, for the window."""
    r = rng(seed)
    w, h = 48, 40
    # cheap value noise
    g = [[r.random() for _ in range(7)] for _ in range(6)]

    def noise(x: float, y: float) -> float:
        gx, gy = x / w * 6, y / h * 5
        x0, y0 = int(gx), int(gy)
        fx, fy = gx - x0, gy - y0
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        a = g[y0][x0] * (1 - fx) + g[y0][x0 + 1] * fx
        b = g[y0 + 1][x0] * (1 - fx) + g[y0 + 1][x0 + 1] * fx
        return a * (1 - fy) + b * fy

    deep = hexrgb("#0b0a1c")
    neb1 = hexrgb("#5a2a7a")
    neb2 = hexrgb("#c0408f")
    neb3 = hexrgb("#2f74a0")
    px = []
    for y in range(h):
        for x in range(w):
            n = noise(x, y)
            band = math.exp(-((y - 0.35 * h - 0.4 * x) / 9.0) ** 2)
            v = n * band
            if v > 0.55:
                c = neb2
            elif v > 0.38:
                c = neb1
            elif v > 0.26 and (x + y) % 2 == 0:
                c = neb1
            elif n > 0.82 and band < 0.2 and (x + y) % 2 == 0:
                c = neb3
            else:
                c = deep
            px.append(c)
    for _ in range(46):
        x, y = r.randrange(w), r.randrange(h)
        px[y * w + x] = hexrgb("#fff6c2") if r.random() < 0.25 else hexrgb("#b8afd0")
    for _ in range(4):  # a few bright crosses
        x, y = r.randrange(1, w - 1), r.randrange(1, h - 1)
        for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            px[(y + dy) * w + x + dx] = hexrgb("#ece8f4")
    return image("sky", w, h, px)


def tex_galaxy(seed: int, w: int, h: int, name: str, bg: str, arm_cols: list[str]):
    """A two-armed spiral galaxy, for the poster and the rug."""
    r = rng(seed)
    px = [hexrgb(bg)] * (w * h)
    cx, cy = (w - 1) / 2, (h - 1) / 2
    scale = min(w, h) / 2
    for i in range(900):
        arm = i % 2
        t = r.random() ** 0.7
        ang = arm * math.pi + t * 3.4 + r.gauss(0, 0.22)
        rad = (0.08 + t * 0.85) * scale
        x = int(round(cx + math.cos(ang) * rad))
        y = int(round(cy + math.sin(ang) * rad * 0.82))
        if 0 <= x < w and 0 <= y < h:
            col = arm_cols[min(len(arm_cols) - 1, int(t * len(arm_cols)))]
            px[y * w + x] = hexrgb(col)
    for y in range(h):
        for x in range(w):
            d = math.hypot(x - cx, (y - cy) / 0.82)
            if d < scale * 0.1:
                px[y * w + x] = hexrgb("#fff6c2")
            elif d < scale * 0.17 and (x + y) % 2 == 0:
                px[y * w + x] = hexrgb("#f2d04a")
    return image(name, w, h, px)


def tex_spines(seed: int):
    """Book spines: a strip of colours with a light band on each."""
    r = rng(seed)
    cols = ["#8c2030", "#2f74a0", "#3e7a4a", "#c8961e", "#33284f", "#b8794a", "#65558a", "#ece8f4", "#4a1424"]
    w, h = 32, 8
    px = []
    order = [r.choice(cols) for _ in range(w)]
    for y in range(h):
        for x in range(w):
            c = hexrgb(order[x // 2])
            if y in (1, 6):
                c = tuple(min(1.0, v * 1.4 + 0.08) for v in c)
            px.append(c)
    return image("spines", w, h, px)


# ------------------------------------------------------------------ build


def build() -> None:
    r = rng(1)

    wall = mat("wall", hexrgb("#5d5478"))
    wall_trim = mat("trim", hexrgb("#d8d0c4"))
    ceiling = mat("ceiling", hexrgb("#6a6384"))
    floor = mat("floor", (1, 1, 1), tex=tex_floor(11))
    hall_wall = mat("hall_wall", hexrgb("#c9a878"))
    hall_floor = mat("hall_floor", hexrgb("#7a4e30"))
    wood_dark = mat("wood_dark", hexrgb("#3a2418"))
    wood = mat("wood", hexrgb("#6e4630"))
    plastic = mat("beige", hexrgb("#bdb49a"))
    plastic_dark = mat("beige_dark", hexrgb("#8a8270"))
    black = mat("black", hexrgb("#16121e"))
    metal = mat("metal", hexrgb("#8f8da0"))
    brass = mat("brass", hexrgb("#c8961e"))
    white = mat("white", hexrgb("#e8e2d6"))
    duvet = mat("duvet", hexrgb("#2c4a66"))
    duvet_dark = mat("duvet_dark", hexrgb("#1f3550"))
    sheet = mat("sheet", hexrgb("#c8c2cc"))
    glass = mat("glass", hexrgb("#a6ecf0"), alpha=0.22)
    leaf = mat("leaf", hexrgb("#3e7a4a"))
    leaf_light = mat("leaf_light", hexrgb("#8fcf6a"))
    terracotta = mat("terracotta", hexrgb("#a65a3a"))
    red = mat("red", hexrgb("#b0303a"))
    glow_led = mat("glow_led", hexrgb("#8fcf6a"), emit=1.0)
    glow_warm = mat("glow_lampshade", hexrgb("#f6d6a8"), emit=1.0)
    glow_gap = mat("glow_gap", hexrgb("#f2d04a"), emit=1.0)
    glow_sun = mat("glow_sun", hexrgb("#fff6c2"), emit=1.0)
    glow_disk = mat("glow_disk", hexrgb("#f2a040"), emit=1.0)
    glow_disk_hot = mat("glow_disk_hot", hexrgb("#fff6c2"), emit=1.0)
    glow_lava = mat("glow_lava", hexrgb("#e0408f"), emit=1.0)
    glow_lava2 = mat("glow_lava2", hexrgb("#4fb3c8"), emit=1.0)
    glow_lavaglass = mat("glow_lavaglass", hexrgb("#4a2a6a"), emit=1.0)
    void = mat("glow_void", hexrgb("#000000"), emit=1.0)
    screen_mat = mat("glow_screen", hexrgb("#1d2440"), emit=1.0)
    sky = mat("glow_sky", (1, 1, 1), emit=1.0, tex=tex_sky(21))
    poster_img = mat("poster", (1, 1, 1), tex=tex_galaxy(31, 24, 32, "poster", "#0f1430",
                                                                       ["#ece8f4", "#a6ecf0", "#ff8ad0", "#65558a"]))
    rug_img = mat("rug", (1, 1, 1), tex=tex_galaxy(41, 32, 32, "rug", "#3a1a30",
                                                   ["#f2d04a", "#d03a3a", "#e0a878", "#8c2030"]))
    spines = mat("spines", (1, 1, 1), tex=tex_spines(51))

    # ---------------------------------------------------------- shell
    shell = MeshBuilder()
    x0, x1, y0, y1, H, T = ROOM_X0, ROOM_X1, ROOM_Y0, ROOM_Y1, ROOM_H, WALL
    # floor (textured) and ceiling
    shell.add(quad((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0),
                   uv=[(x0 * 1.2, y0 * 0.6), (x1 * 1.2, y0 * 0.6), (x1 * 1.2, y1 * 0.6), (x0 * 1.2, y1 * 0.6)]), floor)
    shell.add(box_minmax(x0 - T, y0 - T, H, x1 + T, y1 + T, H + T), ceiling)
    # west and south walls, whole
    shell.add(box_minmax(x0 - T, y0 - T, 0, x0, y1 + T, H), wall)
    shell.add(box_minmax(x0, y0 - T, 0, x1, y0, H), wall)
    # north wall with the window hole
    shell.add(box_minmax(x0, y1, 0, WIN_X0, y1 + T, H), wall)
    shell.add(box_minmax(WIN_X1, y1, 0, x1, y1 + T, H), wall)
    shell.add(box_minmax(WIN_X0, y1, 0, WIN_X1, y1 + T, WIN_Z0), wall)
    shell.add(box_minmax(WIN_X0, y1, WIN_Z1, WIN_X1, y1 + T, H), wall)
    # east wall with the door hole
    shell.add(box_minmax(x1, y0 - T, 0, x1 + T, DOOR_Y0, H), wall)
    shell.add(box_minmax(x1, DOOR_Y1, 0, x1 + T, y1 + T, H), wall)
    shell.add(box_minmax(x1, DOOR_Y0, DOOR_HEIGHT, x1 + T, DOOR_Y1, H), wall)
    # skirting boards
    for part in (box_minmax(x0, y0, 0, x0 + 0.015, y1, 0.09), box_minmax(x0, y0, 0, x1, y0 + 0.015, 0.09),
                 box_minmax(x0, y1 - 0.015, 0, x1, y1, 0.09), box_minmax(x1 - 0.015, y0, 0, x1, DOOR_Y0 - 0.06, 0.09),
                 box_minmax(x1 - 0.015, DOOR_Y1 + 0.06, 0, x1, y1, 0.09)):
        shell.add(part, wall_trim)
    # door casing on the room side
    shell.add(box_minmax(x1 - 0.02, DOOR_Y0 - 0.07, 0, x1 + 0.005, DOOR_Y0, DOOR_HEIGHT + 0.07), wall_trim)
    shell.add(box_minmax(x1 - 0.02, DOOR_Y1, 0, x1 + 0.005, DOOR_Y1 + 0.07, DOOR_HEIGHT + 0.07), wall_trim)
    shell.add(box_minmax(x1 - 0.02, DOOR_Y0, DOOR_HEIGHT, x1 + 0.005, DOOR_Y1, DOOR_HEIGHT + 0.07), wall_trim)
    # window frame and cross
    wy = y1 + 0.02
    shell.add(box_minmax(WIN_X0 - 0.05, y1 - 0.03, WIN_Z0 - 0.06, WIN_X1 + 0.05, y1 + 0.05, WIN_Z0), wall_trim)
    shell.add(box_minmax(WIN_X0 - 0.05, y1 - 0.02, WIN_Z1, WIN_X1 + 0.05, y1 + 0.05, WIN_Z1 + 0.05), wall_trim)
    shell.add(box_minmax(WIN_X0 - 0.05, y1 - 0.02, WIN_Z0, WIN_X0, y1 + 0.05, WIN_Z1), wall_trim)
    shell.add(box_minmax(WIN_X1, y1 - 0.02, WIN_Z0, WIN_X1 + 0.05, y1 + 0.05, WIN_Z1), wall_trim)
    mx = (WIN_X0 + WIN_X1) / 2
    shell.add(box_minmax(mx - 0.02, wy, WIN_Z0, mx + 0.02, wy + 0.03, WIN_Z1), wall_trim)
    mz = WIN_Z0 + (WIN_Z1 - WIN_Z0) * 0.55
    shell.add(box_minmax(WIN_X0, wy, mz - 0.02, WIN_X1, wy + 0.03, mz + 0.02), wall_trim)
    # hallway behind the door, so the doorway shows somewhere real
    hx0, hx1, hy0, hy1 = x1 + T, x1 + 1.9, -3.2, 0.3
    shell.add(box_minmax(hx0, hy0, -0.1, hx1, hy1, 0), hall_floor)
    shell.add(box_minmax(hx0, hy0, H, hx1, hy1, H + 0.1), hall_wall)
    shell.add(box_minmax(hx1, hy0, 0, hx1 + 0.1, hy1, H), hall_wall)
    shell.add(box_minmax(hx0, hy0 - 0.1, 0, hx1, hy0, H), hall_wall)
    shell.add(box_minmax(hx0, hy1, 0, hx1, hy1 + 0.1, H), hall_wall)
    # a picture frame in the hall
    shell.add(box_minmax(hx1 - 0.02, -1.75, 1.2, hx1, -1.2, 1.6), wood_dark)
    shell.build("Shell")

    # sill light under the door (lit while someone stands in the hall)
    solid("DoorGap", box_minmax(x1 - 0.005, DOOR_Y0 + 0.02, 0.0, x1 + 0.02, DOOR_Y1 - 0.02, 0.012), glow_gap)

    # the sky outside the window
    sx0, sx1, sz0, sz1, sy = WIN_X0 - 1.6, WIN_X1 + 1.6, WIN_Z0 - 1.2, WIN_Z1 + 1.2, y1 + 1.2
    solid("SkyWindow", quad((sx0, sy, sz0), (sx1, sy, sz0), (sx1, sy, sz1), (sx0, sy, sz1),
                            uv=[(0, 0), (1, 0), (1, 1), (0, 1)]), sky)
    # and the wall around it from outside stays dark (the void)
    solid("SkyVoid", box_minmax(sx0 - 1, sy + 0.01, sz0 - 1, sx1 + 1, sy + 0.05, sz1 + 1), void)

    # ---------------------------------------------------------- desk
    desk = MeshBuilder()
    desk.add(box_minmax(DESK_X0, DESK_Y0, DESK_TOP - 0.035, DESK_X1, DESK_Y1 - 0.01, DESK_TOP), wood_dark)
    desk.add(box_minmax(DESK_X0, DESK_Y0 + 0.03, 0, DESK_X0 + 0.035, DESK_Y1 - 0.02, DESK_TOP - 0.035), wood_dark)
    desk.add(box_minmax(DESK_X1 - 0.42, DESK_Y0 + 0.03, 0, DESK_X1, DESK_Y1 - 0.02, DESK_TOP - 0.035), wood_dark)
    for k in range(3):  # drawer fronts
        z0 = 0.05 + k * 0.22
        desk.add(box_minmax(DESK_X1 - 0.40, DESK_Y0 + 0.01, z0, DESK_X1 - 0.02, DESK_Y0 + 0.03, z0 + 0.19), wood)
        desk.add(box_minmax(DESK_X1 - 0.25, DESK_Y0 - 0.0, z0 + 0.12, DESK_X1 - 0.17, DESK_Y0 + 0.01, z0 + 0.14),
                 brass)
    desk.add(box_minmax(DESK_X0, DESK_Y1 - 0.04, 0.3, DESK_X1 - 0.42, DESK_Y1 - 0.02, DESK_TOP - 0.035), wood_dark)
    desk.build("Desk")

    # ---------------------------------------------------------- CRT monitor
    cx, cy, cz = SCREEN_CENTER
    front = cy + 0.012  # bezel front face
    crt = MeshBuilder()
    crt.add(box_minmax(cx - 0.17, front + 0.02, DESK_TOP, cx + 0.17, front + 0.30, DESK_TOP + 0.03), plastic_dark)
    crt.add(box_minmax(cx - 0.07, front + 0.10, DESK_TOP + 0.03, cx + 0.07, front + 0.24, DESK_TOP + 0.08),
            plastic_dark)
    bz0, bz1 = cz - SCREEN_H / 2 - 0.06, cz + SCREEN_H / 2 + 0.045
    bw = SCREEN_W + 0.09
    crt.add(box_minmax(cx - bw / 2, front, bz0, cx + bw / 2, front + 0.05, bz1), plastic)
    # tapered tube housing behind the bezel
    body = frustum(bw - 0.02, bz1 - bz0 - 0.02, 0.22, 0.19, 0.36, c=(0, 0, 0))
    v, f, _ = body
    # frustum is along +Z; lay it along +Y behind the bezel
    rot = Euler((-math.pi / 2, 0, 0)).to_matrix()
    v = [rot @ p for p in v]
    v = [Vector((p.x + cx, p.y + front + 0.04 + 0.0, p.z + (bz0 + bz1) / 2)) for p in v]
    crt.add((v, f, None), plastic)
    # inner dark recess frame around the glass
    crt.add(box_minmax(cx - SCREEN_W / 2 - 0.012, front - 0.004, cz - SCREEN_H / 2 - 0.012,
                       cx + SCREEN_W / 2 + 0.012, front + 0.001, cz + SCREEN_H / 2 + 0.012), black)
    # chin: buttons and power LED
    crt.add(box_minmax(cx + 0.12, front - 0.006, bz0 + 0.018, cx + 0.135, front, bz0 + 0.028), glow_led)
    for k in range(3):
        crt.add(box_minmax(cx - 0.15 + k * 0.03, front - 0.005, bz0 + 0.017, cx - 0.13 + k * 0.03, front,
                           bz0 + 0.03), plastic_dark)
    crt.build("Monitor")

    # the glass: a slightly bulged grid, facing -Y (into the room)
    nx, nz = 6, 4
    verts, faces, uvs = [], [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            u, w = i / nx, j / nz
            x = cx - SCREEN_W / 2 + u * SCREEN_W
            z = cz - SCREEN_H / 2 + w * SCREEN_H
            bulge = 0.012 * (1 - (2 * u - 1) ** 2) * (1 - (2 * w - 1) ** 2)
            verts.append(Vector((x, front - 0.006 - bulge, z)))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
            uvs.append(((i / nx, j / nz), ((i + 1) / nx, j / nz), ((i + 1) / nx, (j + 1) / nz), (i / nx, (j + 1) / nz)))
    solid("MonitorScreen", (verts, faces, uvs), screen_mat)

    # keyboard, mouse, mug
    kb = MeshBuilder()
    kx, ky = cx, DESK_Y0 + 0.14
    kb.add(frustum(0.44, 0.16, 0.44, 0.15, 0.025, c=(kx, ky, DESK_TOP), dy1=0.005), plastic)
    for row in range(4):
        kb.add(box_minmax(kx - 0.2, ky - 0.06 + row * 0.034, DESK_TOP + 0.025, kx + 0.2, ky - 0.04 + row * 0.034,
                          DESK_TOP + 0.034), plastic_dark)
    kb.add(box_minmax(kx + 0.3, ky - 0.06, DESK_TOP, kx + 0.52, ky + 0.12, DESK_TOP + 0.004), black)  # mouse mat
    kb.build("Keyboard")
    solid("Mouse", sphere(6, 4, 0.03, c=(kx + 0.40, ky + 0.0, DESK_TOP + 0.004), s=(1, 1.6, 0.6), zmin=0.0),
          plastic)
    mug = MeshBuilder()
    mug.add(prism(8, 0.04, 0.04, 0.1, c=(DESK_X1 - 0.17, DESK_Y1 - 0.25, DESK_TOP)), white)
    mug.add(prism(8, 0.041, 0.041, 0.02, c=(DESK_X1 - 0.17, DESK_Y1 - 0.25, DESK_TOP + 0.06), caps=False), red)
    mug.add(disc(8, 0.034, c=(DESK_X1 - 0.17, DESK_Y1 - 0.25, DESK_TOP + 0.092)), mat("coffee", hexrgb("#2e1a14")))
    mug.add(xform(torus(0.025, 0.008, 8, 4), loc=(DESK_X1 - 0.12, DESK_Y1 - 0.25, DESK_TOP + 0.05),
                  rot=(math.pi / 2, 0, 0)), white)
    mug.build("Mug")
    # a closed notebook and a pen by the keyboard (paperwork, not homework)
    solid("Notebook", box_minmax(DESK_X0 + 0.1, DESK_Y0 + 0.05, DESK_TOP, DESK_X0 + 0.32, DESK_Y0 + 0.33,
                                 DESK_TOP + 0.018), mat("notebook", hexrgb("#33284f")))

    # ---------------------------------------------------------- nebula lava lamp on the desk
    lx, ly = DESK_X0 + 0.12, DESK_Y1 - 0.16
    lamp = MeshBuilder()
    lamp.add(prism(8, 0.07, 0.045, 0.1, c=(lx, ly, DESK_TOP)), metal)
    lamp.add(prism(8, 0.045, 0.03, 0.05, c=(lx, ly, DESK_TOP + 0.32)), metal)
    lamp.build("LavaLamp")
    solid("LavaGlass", prism(8, 0.05, 0.034, 0.22, c=(lx, ly, DESK_TOP + 0.1)), glow_lavaglass)
    for k, (dz, rr, m) in enumerate(((0.05, 0.022, glow_lava), (0.13, 0.016, glow_lava2), (0.18, 0.012, glow_lava))):
        solid(f"LavaBlob{k}", sphere(6, 4, rr, s=(1, 1, 1.3)), m, loc=(lx, ly - 0.03, DESK_TOP + 0.1 + dz))

    # ---------------------------------------------------------- shelf over the desk, black hole in a jar
    shelf = MeshBuilder()
    sz = 1.58
    shelf.add(box_minmax(DESK_X0 + 0.05, DESK_Y1 - 0.24, sz - 0.03, DESK_X1 - 0.1, DESK_Y1, sz), wood)
    for bx in (DESK_X0 + 0.15, DESK_X1 - 0.2):
        shelf.add(box_minmax(bx - 0.015, DESK_Y1 - 0.2, sz - 0.16, bx + 0.015, DESK_Y1, sz - 0.03), metal)
    # books on the shelf (one block with a spine texture), a lying stack
    shelf.add(box_minmax(DESK_X1 - 0.5, DESK_Y1 - 0.2, sz, DESK_X1 - 0.12, DESK_Y1 - 0.03, sz + 0.22), spines, 6.0)
    shelf.add(box_minmax(DESK_X0 + 0.32, DESK_Y1 - 0.19, sz, DESK_X0 + 0.55, DESK_Y1 - 0.04, sz + 0.06), spines, 6.0)
    shelf.build("Shelf")
    jx, jy, jz = DESK_X0 + 0.16, DESK_Y1 - 0.11, sz
    jar = MeshBuilder()
    jar.add(prism(10, 0.072, 0.072, 0.012, c=(jx, jy, jz)), glass)
    jar.add(prism(10, 0.075, 0.068, 0.03, c=(jx, jy, jz + 0.19)), brass)  # lid
    jar.add(box_minmax(jx - 0.035, jy - 0.074, jz + 0.05, jx + 0.035, jy - 0.07, jz + 0.09), white)  # label
    jar.build("Jar")
    solid("JarGlass", prism(10, 0.07, 0.07, 0.19, c=(jx, jy, jz), caps=False), glass)
    solid("BlackHole", sphere(8, 6, 0.028), void, loc=(jx, jy, jz + 0.1))
    acc = MeshBuilder()
    # the disk: flat ring, hot inner edge, tilted toward the room
    for k in range(16):
        a0, a1 = 2 * math.pi * k / 16, 2 * math.pi * (k + 1) / 16
        for (r0, r1, m) in ((0.032, 0.042, glow_disk_hot), (0.042, 0.06, glow_disk)):
            p = [(math.cos(a0) * r0, math.sin(a0) * r0, 0), (math.cos(a1) * r0, math.sin(a1) * r0, 0),
                 (math.cos(a1) * r1, math.sin(a1) * r1, 0), (math.cos(a0) * r1, math.sin(a0) * r1, 0)]
            acc.add(quad(*p), m)
            acc.add(quad(*reversed(p)), m)
    # the lensed ring arching over the hole
    acc.add(xform(torus(0.036, 0.004, 16, 3), rot=(math.pi / 2, 0, 0)), glow_disk)
    acc_ob = acc.build("Accretion", loc=(jx, jy, jz + 0.1))
    acc_ob.rotation_euler = (0.32, 0.0, 0.0)

    # ---------------------------------------------------------- poster
    px0, px1, pz0, pz1 = 1.08, 1.68, 1.18, 1.98
    pst = MeshBuilder()
    pst.add(box_minmax(px0 - 0.03, y1 - 0.025, pz0 - 0.03, px1 + 0.03, y1, pz1 + 0.03), black)
    pst.build("PosterFrame")
    solid("Poster", quad((px0, y1 - 0.027, pz0), (px1, y1 - 0.027, pz0), (px1, y1 - 0.027, pz1),
                         (px0, y1 - 0.027, pz1), uv=[(0, 0), (1, 0), (1, 1), (0, 1)]), poster_img)

    # ---------------------------------------------------------- plant by the desk
    plant = MeshBuilder()
    ppx, ppy = 1.45, 2.12
    plant.add(prism(8, 0.11, 0.14, 0.3, c=(ppx, ppy, 0)), terracotta)
    plant.add(disc(8, 0.13, c=(ppx, ppy, 0.29)), mat("soil", hexrgb("#2e1a14")))
    for k in range(9):
        a = 2 * math.pi * k / 9 + r.uniform(-0.2, 0.2)
        h = r.uniform(0.45, 0.9)
        lean = r.uniform(0.05, 0.16)
        base = (ppx + math.cos(a) * 0.04, ppy + math.sin(a) * 0.04, 0.29)
        tip = (ppx + math.cos(a) * lean, ppy + math.sin(a) * lean, 0.29 + h)
        plant.add(segment(base, tip, 0.03, 0.002, n=3), leaf if k % 2 else leaf_light)
    plant.build("Plant")

    # ---------------------------------------------------------- bed, nightstand, lamp
    bx0, bx1, by0, by1 = ROOM_X0, ROOM_X0 + 1.45, -1.95, 0.15
    bed = MeshBuilder()
    bed.add(box_minmax(bx0 + 0.02, by0, 0.08, bx1, by1, 0.32), wood_dark)  # frame
    for (fx, fy) in ((bx0 + 0.06, by0 + 0.04), (bx1 - 0.06, by0 + 0.04), (bx1 - 0.06, by1 - 0.04)):
        bed.add(box_minmax(fx - 0.04, fy - 0.04, 0, fx + 0.04, fy + 0.04, 0.08), wood_dark)
    bed.add(box_minmax(bx0 + 0.04, by0 + 0.02, 0.32, bx1 - 0.02, by1 - 0.02, 0.5), sheet)  # mattress
    bed.add(box_minmax(bx0 + 0.02, by1, 0, bx1, by1 + 0.07, 1.05), wood_dark)  # headboard
    # duvet: folded back at the top, a little rumpled
    bed.add(frustum(1.47, 1.55, 1.42, 1.5, 0.1, c=((bx0 + bx1) / 2 + 0.01, by0 + 0.76, 0.46)), duvet)
    bed.add(box_minmax(bx0 + 0.0, by0 + 1.5, 0.46, bx1 + 0.02, by0 + 1.64, 0.6), duvet_dark)
    bed.add(box_minmax(bx1 - 0.005, by0 + 0.02, 0.2, bx1 + 0.02, by0 + 1.5, 0.56), duvet)  # hanging side
    for k in range(2):  # pillows
        cxp = bx0 + 0.38 + k * 0.68
        bed.add(xform(sphere(8, 4, 0.3, s=(1, 0.5, 0.25)), loc=(cxp, by1 - 0.2, 0.56)), white)
    bed.build("Bed")
    ns = MeshBuilder()
    nx0, ny0 = ROOM_X0 + 0.02, by1 + 0.1
    ns.add(box_minmax(nx0, ny0, 0, nx0 + 0.45, ny0 + 0.42, 0.55), wood)
    ns.add(box_minmax(nx0 + 0.44, ny0 + 0.04, 0.32, nx0 + 0.455, ny0 + 0.38, 0.5), wood_dark)
    ns.add(prism(8, 0.06, 0.05, 0.03, c=(nx0 + 0.22, ny0 + 0.25, 0.55)), brass)  # lamp base
    ns.add(segment((nx0 + 0.22, ny0 + 0.25, 0.58), (nx0 + 0.22, ny0 + 0.25, 0.82), 0.01, 0.01, n=4), brass)
    ns.add(box_minmax(nx0 + 0.05, ny0 + 0.03, 0.55, nx0 + 0.2, ny0 + 0.2, 0.62), mat("book", hexrgb("#8c2030")))
    ns.build("Nightstand")
    solid("LampShade", prism(8, 0.12, 0.07, 0.17, c=(nx0 + 0.22, ny0 + 0.25, 0.76), caps=False), glow_warm)

    # ---------------------------------------------------------- dresser with the orrery
    dr = MeshBuilder()
    dx0, dx1, dy0, dy1 = -0.7, 0.5, ROOM_Y0, ROOM_Y0 + 0.48
    dr.add(box_minmax(dx0, dy0, 0.06, dx1, dy1, 0.88), wood)
    for k in range(3):
        z0 = 0.1 + k * 0.26
        dr.add(box_minmax(dx0 + 0.03, dy1, z0, dx1 - 0.03, dy1 + 0.02, z0 + 0.22), wood_dark)
        for hx in (dx0 + 0.3, dx1 - 0.3):
            dr.add(box_minmax(hx - 0.04, dy1 + 0.02, z0 + 0.1, hx + 0.04, dy1 + 0.035, z0 + 0.12), brass)
    dr.build("Dresser")
    ox, oy, oz = dx0 + 0.75, dy0 + 0.24, 0.88
    orr_base = MeshBuilder()
    orr_base.add(prism(10, 0.12, 0.1, 0.03, c=(ox, oy, oz)), brass)
    orr_base.add(segment((ox, oy, oz + 0.03), (ox, oy, oz + 0.2), 0.01, 0.008, n=4), brass)
    orr_base.build("OrreryBase")
    orr = empty("Orrery", loc=(ox, oy, oz + 0.22))
    solid("OrrerySun", sphere(8, 6, 0.04), glow_sun, parent=orr)
    planets = [(0.09, 0.012, "#a6ecf0"), (0.14, 0.018, "#4fb3c8"), (0.2, 0.015, "#d03a3a"), (0.27, 0.026, "#e0a878")]
    om = MeshBuilder()
    for k, (rad, pr, col) in enumerate(planets):
        a = k * 2.1
        px_, py_ = math.cos(a) * rad, math.sin(a) * rad
        om.add(segment((0, 0, -0.005 - 0.006 * k), (px_, py_, -0.005 - 0.006 * k), 0.003, 0.003, n=3), brass)
        om.add(segment((px_, py_, -0.005 - 0.006 * k), (px_, py_, 0.0), 0.003, 0.003, n=3), brass)
        om.add(sphere(6, 4, pr, c=(px_, py_, 0.0)), mat(f"planet{k}", hexrgb(col)))
    om.add(xform(torus(0.038, 0.004, 10, 3), loc=(math.cos(6.3) * 0.27, math.sin(6.3) * 0.27, 0), rot=(0.5, 0, 0)),
           brass)
    om.build("OrreryArms", parent=orr)

    # ---------------------------------------------------------- bookcase in the south-west corner
    bc = MeshBuilder()
    cx0, cx1, cy0, cy1 = ROOM_X0 + 0.02, ROOM_X0 + 0.82, ROOM_Y0, ROOM_Y0 + 0.32
    bc.add(box_minmax(cx0, cy0, 0, cx0 + 0.03, cy1, 1.9), wood_dark)
    bc.add(box_minmax(cx1 - 0.03, cy0, 0, cx1, cy1, 1.9), wood_dark)
    for k in range(5):
        z = 0.02 + k * 0.46
        bc.add(box_minmax(cx0, cy0, z, cx1, cy1, z + 0.025), wood_dark)
        if k < 4:
            w = r.uniform(0.45, 0.72)
            bc.add(box_minmax(cx0 + 0.04, cy0 + 0.04, z + 0.025, cx0 + 0.04 + w, cy1 - 0.02,
                              z + 0.025 + r.uniform(0.22, 0.3)), spines, 6.0)
    bc.build("Bookcase")

    # ---------------------------------------------------------- rug
    rug = MeshBuilder()
    rug.add(disc(16, 0.95, c=(0.55, -0.45, 0.004), uv=True), rug_img)
    rug.build("Rug")

    # ---------------------------------------------------------- laundry basket by the bed foot
    lb = MeshBuilder()
    lb.add(prism(8, 0.2, 0.23, 0.45, c=(-0.35, -1.9, 0), caps=False), mat("wicker", hexrgb("#b8794a")))
    lb.add(disc(8, 0.2, c=(-0.35, -1.9, 0.005)), mat("wicker_in", hexrgb("#54301f")))
    lb.add(xform(sphere(6, 3, 0.19, s=(1, 1, 0.5), zmin=0.0), loc=(-0.35, -1.9, 0.38)), mat("shirt", hexrgb("#4f6e8a")))
    lb.add(box_minmax(-0.2, -1.95, 0.25, -0.12, -1.8, 0.46), mat("shirt2", hexrgb("#8c2030")))
    lb.build("Laundry")

    # ---------------------------------------------------------- ceiling light (off), a hook, a jacket on it
    solid("CeilingLight", xform(sphere(8, 4, 0.22, s=(1, 1, 0.35), zmax=0.0), loc=(0.2, -0.2, ROOM_H)),
          mat("milkglass", hexrgb("#b8afd0")))
    coat = MeshBuilder()
    coat.add(box_minmax(ROOM_X1 - 0.04, -0.62, 1.7, ROOM_X1, -0.58, 1.74), brass)
    denim = mat("jacket", hexrgb("#3f5f86"))
    jx = ROOM_X1 - 0.075
    coat.add(frustum(0.1, 0.42, 0.06, 0.14, 0.14, c=(jx, -0.6, 1.56)), denim)        # shoulders up to the hook
    coat.add(frustum(0.1, 0.38, 0.11, 0.42, 0.56, c=(jx, -0.6, 1.0)), denim)         # body
    coat.add(box_minmax(jx - 0.06, -0.66, 1.62, jx - 0.03, -0.54, 1.72), mat("jacket_collar", hexrgb("#2e1a14")))
    for s in (-1, 1):                                                                 # sleeves hang at the sides
        coat.add(segment((jx - 0.03, -0.6 + s * 0.2, 1.52), (jx - 0.05, -0.6 + s * 0.215, 1.06), 0.045, 0.04, n=5), denim)
    coat.build("Jacket")
