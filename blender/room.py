"""God's room: an adult's bedroom at night, with a few cosmic oddities, that
is taller and stranger than a bedroom should be.

Gap 2 (what is in the room) is read as: a black hole kept in a jar on the
shelf, a nebula lava lamp, a brass orrery with a tiny sun, a framed galaxy
poster, a woven rug, and windows onto a dusk sky. The rest is an ordinary
grown-up bedroom: double bed, nightstand and lamp, dresser, bookcase, plants,
coffee mug, a CRT on a plain desk.

The art pass (soft, airy, surreal): stippled plaster walls that stand
straight to 2.3 m, then the west and south walls lean out and everything turns
over into a vault round an oculus at 5.4 m. A tall arched window left of the
desk, round windows high in the west and south walls, curtains, a monstera,
trailing pothos, a hanging plant. On the nightstand three small things in
another style (the game renders clean_* materials smooth and glossy at full
resolution): a glass octahedron, a chrome ball and a postcard. A rubber duck
hides on the shelf over the desk.

Named nodes the game looks for: MonitorScreen, DoorGap, Accretion,
LavaBlob0..2, Orrery, SkyWindow (the game swaps its glow_sky material for a
sky shader).
"""

from __future__ import annotations

import math

import bmesh
from mathutils import Euler, Matrix, Vector

from common import (MeshBuilder, box_minmax, disc, empty, flip, frustum, hexrgb, image, mat, merge, prism, quad,
                    rng, rounded_box, segment, solid, sphere, superellipsoid, surface, torus, tube, xform)
from layout import (DESK_TOP, DESK_X0, DESK_X1, DESK_Y0, DESK_Y1, DOOR_HEIGHT, DOOR_Y0, DOOR_Y1, ROOM_COVE_Z,
                    ROOM_FLARE, ROOM_FLARE_Z, ROOM_TOP, ROOM_X0, ROOM_X1, ROOM_Y0, ROOM_Y1, SCREEN_CENTER, SCREEN_H,
                    SCREEN_W, WALL, WIN_X0, WIN_X1, WIN_Z0, WIN_Z1)

# ------------------------------------------------------------------ textures
# Sampled nearest-neighbour in the game. The game renders at about 720 px on
# the long side, so a wall a few metres away shows about 150 px a metre; the
# big textures are drawn at about that density.


def _wrap_noise(r, n: int):
    """A smooth periodic value noise on an n x n lattice: f(x, y) for x, y in 0..1."""
    g = [[r.random() for _ in range(n)] for _ in range(n)]

    def f(x: float, y: float) -> float:
        gx, gy = (x % 1.0) * n, (y % 1.0) * n
        x0, y0 = int(gx) % n, int(gy) % n
        x1, y1 = (x0 + 1) % n, (y0 + 1) % n
        fx, fy = gx - int(gx), gy - int(gy)
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        a = g[y0][x0] * (1 - fx) + g[y0][x1] * fx
        b = g[y1][x0] * (1 - fx) + g[y1][x1] * fx
        return a * (1 - fy) + b * fy

    return f


def tex_stipple(seed: int, name: str, size: int, base: str, inks: list[tuple[str, float]], strokes: float,
                flow: float = 0.9):
    """Pointillist plaster: a tileable field of short dashes in many colours,
    laid along a gently swirling flow, over a two-tone base."""
    r = rng(seed)
    n1, n2, n3 = _wrap_noise(r, 4), _wrap_noise(r, 3), _wrap_noise(r, 6)
    b = hexrgb(base)
    dark = tuple(c * 0.86 for c in b)
    px = []
    for y in range(size):
        for x in range(size):
            px.append(b if n3(x / size, y / size) + r.random() * 0.35 < 0.72 else dark)
    total = sum(w for _, w in inks)
    cols = [(hexrgb(c), w / total) for c, w in inks]

    def pick():
        t = r.random()
        for c, w in cols:
            if t < w:
                return c
            t -= w
        return cols[-1][0]

    count = int(size * size * strokes / 2.6)
    for _ in range(count):
        x0, y0 = r.random() * size, r.random() * size
        ang = (n1(x0 / size, y0 / size) - 0.5) * 2 * math.pi * flow + (n2(x0 / size, y0 / size) - 0.5) * 1.2
        ang += r.gauss(0, 0.25)
        ln = r.choice((2, 2, 3, 3, 3, 4))
        c = pick()
        for k in range(ln):
            x = int(round(x0 + math.cos(ang) * k)) % size
            y = int(round(y0 + math.sin(ang) * k)) % size
            px[y * size + x] = c
    return image(name, size, size, px)


def tex_planks(seed: int):
    """Floorboards, 16 px wide and 100 px to the metre, running along the texture's v."""
    r = rng(seed)
    w = h = 128
    tones = [hexrgb(c) for c in ("#6e4630", "#62402e", "#7a4e34", "#5a3a2c", "#704a3a", "#664236")]
    seam = hexrgb("#2a1812")
    px = [(0.0, 0.0, 0.0)] * (w * h)
    for p in range(w // 16):
        # each column of planks is cut into boards of random lengths
        y = r.randrange(h)
        cuts = []
        while len(cuts) < 3:
            y = (y + r.randrange(34, 70)) % h
            cuts.append(y)
        grain = [r.random() for _ in range(16)]
        for yy in range(h):
            # which board along the column (for its own tone)
            board = sum(1 for c in cuts if c <= yy) % len(cuts)
            tone = tones[(p * 3 + board * 5 + seed) % len(tones)]
            for xx in range(16):
                x = p * 16 + xx
                c = tone
                if xx == 15 or yy in cuts:
                    c = seam
                else:
                    g = math.sin((yy * 0.11 + grain[xx] * 6.0) + math.sin(xx * 0.9 + p) * 1.6)
                    k = 1.0 + 0.07 * g + (0.05 if xx == 0 else 0.0)
                    if r.random() < 0.05:
                        k *= 0.88
                    c = tuple(min(1.0, v * k) for v in tone)
                px[yy * w + x] = c
        # a knot or two
        for _ in range(r.randrange(0, 2)):
            kx, ky = p * 16 + r.randrange(4, 12), r.randrange(h)
            for dy in range(-2, 3):
                for dx in range(-1, 2):
                    if abs(dx) + abs(dy) < 3:
                        q = ((ky + dy) % h) * w + kx + dx
                        px[q] = tuple(v * 0.7 for v in px[q])
    return image("planks", w, h, px)


def tex_spines(seed: int):
    """Book spines: a strip of books 2 to 4 px wide, each with bands and a title mark."""
    r = rng(seed)
    cols = ["#8c2030", "#2f74a0", "#3e7a4a", "#c8961e", "#33284f", "#b8794a", "#65558a", "#ece8f4", "#4a1424",
            "#c0408f", "#4fb3c8", "#d8d0c4"]
    w, h = 64, 16
    px = [hexrgb("#1a1424")] * (w * h)
    x = 0
    while x < w:
        bw = r.choice((2, 3, 3, 4))
        c = hexrgb(r.choice(cols))
        top = r.randrange(0, 4)
        light = tuple(min(1.0, v * 1.35 + 0.08) for v in c)
        for xx in range(x, min(w, x + bw)):
            for y in range(top, h):
                q = c
                if y in (top + 1, h - 3):
                    q = light
                elif top + 4 <= y <= top + 6 and xx == x + bw // 2:
                    q = light
                if xx == x + bw - 1:
                    q = tuple(v * 0.7 for v in q)
                px[y * w + xx] = q
        x += bw
    return image("spines", w, h, px)


def tex_rug(seed: int):
    """A round rag rug: wobbly rings of pastel colour, flecked like the walls."""
    r = rng(seed)
    n = _wrap_noise(r, 5)
    size = 64
    rings = [hexrgb(c) for c in ("#f2d04a", "#ff8ad0", "#4fb3c8", "#b8afd0", "#e0a878", "#c0408f", "#a6ecf0",
                                 "#65558a", "#ff8ad0", "#f6d6a8")]
    px = []
    for y in range(size):
        for x in range(size):
            dx, dy = (x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1
            d = math.hypot(dx, dy) + 0.06 * (n(x / size, y / size) - 0.5)
            band = int(d * 11) % len(rings)
            c = rings[band]
            if r.random() < 0.22:
                c = rings[(band + 1) % len(rings)]
            if (x + y * 3) % 7 == 0:
                c = tuple(v * 0.85 for v in c)
            px.append(c)
    return image("rug", size, size, px)


def tex_duvet(seed: int):
    """Deep blue quilting with a stitched diamond grid and a few small gold stars."""
    r = rng(seed)
    size = 64
    base, base2 = hexrgb("#2f4a7a"), hexrgb("#284068")
    stitch = hexrgb("#5a78a8")
    gold, pale = hexrgb("#f2d04a"), hexrgb("#a6ecf0")
    px = []
    for y in range(size):
        for x in range(size):
            c = base if (x // 2 + y // 2) % 2 or r.random() < 0.6 else base2
            if (x + y) % 16 == 0 or (x - y) % 16 == 0:
                c = stitch if (x + y) % 2 == 0 else base2
            px.append(c)
    for _ in range(9):
        cx, cy = r.randrange(size), r.randrange(size)
        col = gold if r.random() < 0.7 else pale
        for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            px[((cy + dy) % size) * size + (cx + dx) % size] = col
    return image("duvet", size, size, px)


def tex_sky_fallback():
    """A dusk gradient from top (v = 1) to below the horizon (v = 0), for the
    sky box until the game puts its own sky shader on it."""
    stops = [(0.0, "#1a1430"), (0.3, "#3a2a5a"), (0.42, "#e0a878"), (0.47, "#ff8ad0"), (0.6, "#7a5aa8"),
             (0.8, "#3a3478"), (1.0, "#1d2440")]
    h = 64
    px = []
    for y in range(h):
        v = 1.0 - (y + 0.5) / h
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= v <= b:
                k = (v - a) / (b - a)
                c0, c1 = hexrgb(ca), hexrgb(cb)
                c = tuple(c0[i] + (c1[i] - c0[i]) * k for i in range(3))
                break
        px.extend([c, c])
    return image("sky_dusk", 2, h, px)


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




# ------------------------------------------------------------------ the shell
# The walls, the vault and the floor are one lofted surface: rings of the
# rounded floor plan stacked from the floor (with a small cove) up the walls,
# then drawn in toward the oculus. Each ring has the same stations, so the
# rings join into one grid of quads; the windows and the door are cut out of
# that grid. Faces point into the room (the outside is never seen).

R0 = 0.2            # how round the corners are at the floor
COVE = 0.07         # the curve where the walls meet the floor
OCULUS = 0.28       # how far the vault draws in, as a fraction of the room at ROOM_COVE_Z
VAULT_C = (-0.25, -0.25)  # what the vault draws in toward (the oculus's middle)
OCULUS_R = 0.75     # the oculus's radius


def smoothstep(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def flare_at(z: float) -> float:
    """How far the west and south walls have leaned out at height z."""
    return ROOM_FLARE * smoothstep((z - ROOM_FLARE_Z) / (ROOM_COVE_Z - ROOM_FLARE_Z))


class Plan:
    """The rounded floor plan of the room at height z, inset by `inset`."""

    def __init__(self, z: float, inset: float = 0.0) -> None:
        d = flare_at(z)
        self.z, self.c = z, inset
        self.X0, self.X1, self.Y0, self.Y1 = ROOM_X0 - d, ROOM_X1, ROOM_Y0 - d, ROOM_Y1
        # radii grow with the lean, so the straight runs of the north and east
        # walls (and the window and door in them) never move
        self.R = {"se": R0 + d, "ne": R0, "nw": R0 + d, "sw": R0 + d}

    def at(self, st: tuple) -> tuple[float, float]:
        X0, X1, Y0, Y1, R, c = self.X0, self.X1, self.Y0, self.Y1, self.R, self.c
        k = st[0]
        if k == "S":
            return st[1], Y0 + c
        if k == "S0":
            return X0 + R["sw"], Y0 + c
        if k == "S1":
            return X1 - R["se"], Y0 + c
        if k == "E":
            return X1 - c, st[1]
        if k == "E0":
            return X1 - c, Y0 + R["se"]
        if k == "E1":
            return X1 - c, Y1 - R["ne"]
        if k == "N":
            return st[1], Y1 - c
        if k == "N0":
            return X1 - R["ne"], Y1 - c
        if k == "N1":
            return X0 + R["nw"], Y1 - c
        if k == "W":
            return X0 + c, st[1]
        if k == "W0":
            return X0 + c, Y1 - R["nw"]
        if k == "W1":
            return X0 + c, Y0 + R["sw"]
        rr = R[k]
        cx, cy, a0 = {"se": (X1 - rr, Y0 + rr, -math.pi / 2), "ne": (X1 - rr, Y1 - rr, 0.0),
                      "nw": (X0 + rr, Y1 - rr, math.pi / 2), "sw": (X0 + rr, Y0 + rr, math.pi)}[k]
        a = a0 + st[1] * math.pi / 2
        return cx + (rr - c) * math.cos(a), cy + (rr - c) * math.sin(a)


# Stations round the room, counter-clockwise seen from above: the south wall
# west to east, the east wall south to north, the north wall east to west, the
# west wall north to south, with four stations inside each rounded corner. The
# numbers on the straight walls are where the grid lines stand along them.
SIDE_STATIONS = {
    "S": [-1.6, -1.4, -1.2, -1.0, -0.8, -0.6, -0.45, -0.3, -0.15, 0.0, 0.15, 0.3, 0.45, 0.6, 0.8],
    "E": [-2.05, -1.9, -1.7, -1.475, -1.25, -1.05, -0.85, -0.6, -0.35, -0.1, 0.15, 0.4, 0.65, 0.9, 1.15, 1.4,
          1.65, 1.9, 2.05],
    "N": [1.65, 1.45, 1.25, 1.05, 0.85, 0.65, 0.45, 0.25, 0.05, -0.15, -0.35, -0.55, -0.68, -0.8, -0.95, -1.1,
          -1.25, -1.4, -1.55, -1.7],
    "W": [1.25, 1.05, 0.85, 0.65, 0.5, 0.35, 0.2, 0.05, -0.1, -0.3, -0.55, -0.8, -1.05, -1.3, -1.55, -1.8, -2.05],
}
CORNER_STEPS = (0.2, 0.4, 0.6, 0.8)


def stations() -> list[tuple]:
    out: list[tuple] = []
    for side, corner in (("S", "se"), ("E", "ne"), ("N", "nw"), ("W", "sw")):
        out.append((side + "0",))
        out.extend((side, a) for a in SIDE_STATIONS[side])
        out.append((side + "1",))
        out.extend((corner, f) for f in CORNER_STEPS)
    return out


def wall_rings() -> list[tuple[float, float]]:
    """(z, inset) of each ring from the floor to ROOM_COVE_Z."""
    rings = [(COVE * (1 - math.cos(b)), COVE * (1 - math.sin(b))) for b in
             (0.0, math.pi / 6, math.pi / 3, math.pi / 2)]
    for z in (0.35, WIN_Z0, 1.0, 1.35, 1.7, DOOR_HEIGHT, ROOM_FLARE_Z, 2.5, 2.7, 2.9, 3.1, 3.3, 3.5, ROOM_COVE_Z):
        rings.append((z, 0.0))
    return rings


def vault_rings() -> list[tuple[float, float]]:
    """(scale toward VAULT_C, z) of each ring above ROOM_COVE_Z, ending in the oculus's collar."""
    out = []
    n = 10
    for j in range(1, n + 1):
        phi = math.pi / 2 * j / n
        out.append((1 - (1 - OCULUS) * (1 - math.cos(phi)), ROOM_COVE_Z + (ROOM_TOP - ROOM_COVE_Z) * math.sin(phi)))
    out.append((OCULUS, ROOM_TOP + 0.14))
    out.append((OCULUS, ROOM_TOP + 0.34))
    return out


class Opening:
    """A convex hole in one straight wall, drawn in (a, z): a is x along the
    north and south walls, y along the east and west walls."""

    def __init__(self, side: str, poly: list[tuple[float, float]], jamb: float | None = None,
                 jamb_to: float | None = None, floor: bool = False) -> None:
        area = sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1]
                   for i in range(len(poly)))
        self.side, self.poly = side, (poly if area > 0 else list(reversed(poly)))
        self.jamb, self.jamb_to, self.floor = jamb, jamb_to, floor
        self.out = {"N": Vector((0, 1, 0)), "S": Vector((0, -1, 0)), "E": Vector((1, 0, 0)), "W": Vector((-1, 0, 0))}[side]


def arch_poly(a0: float, a1: float, z0: float, z1: float, n: int = 14) -> list[tuple[float, float]]:
    """A round-headed window: a rectangle with a half circle on top (convex, counter-clockwise)."""
    rad = (a1 - a0) / 2
    zs = z1 - rad
    pts = [(a0, z0), (a1, z0)]
    for k in range(n + 1):
        t = math.pi * k / n
        pts.append((a0 + rad + rad * math.cos(t), zs + rad * math.sin(t)))
    return pts


def circle_poly(a: float, z: float, rad: float, n: int = 28) -> list[tuple[float, float]]:
    return [(a + rad * math.cos(2 * math.pi * k / n), z + rad * math.sin(2 * math.pi * k / n)) for k in range(n)]


def rect_poly(a0, a1, z0, z1):
    return [(a0, z0), (a1, z0), (a1, z1), (a0, z1)]


def _clip(poly, a, b, c):
    """Keep the part of a polygon where a*x + b*y + c >= 0 (Sutherland-Hodgman)."""
    out = []
    n = len(poly)
    for i in range(n):
        p, q = poly[i], poly[(i + 1) % n]
        fp, fq = a * p[0] + b * p[1] + c, a * q[0] + b * q[1] + c
        if fp >= 0:
            out.append(p)
        if (fp >= 0) != (fq >= 0):
            t = fp / (fp - fq)
            out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out


def _area(poly) -> float:
    return 0.5 * sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1]
                     for i in range(len(poly)))


def _halfplanes(hole):
    """The inside half-planes (a, b, c) of a counter-clockwise convex polygon."""
    hp = []
    n = len(hole)
    for i in range(n):
        p, q = hole[i], hole[(i + 1) % n]
        hp.append((-(q[1] - p[1]), q[0] - p[0], (q[1] - p[1]) * p[0] - (q[0] - p[0]) * p[1]))
    return hp


def subtract_convex(rect, hole):
    """rect minus a convex hole, as convex pieces (both counter-clockwise)."""
    pieces = []
    keep = rect
    for (a, b, c) in _halfplanes(hole):
        piece = _clip(keep, -a, -b, -c)
        if len(piece) >= 3 and _area(piece) > 1e-7:
            pieces.append(piece)
        keep = _clip(keep, a, b, c)
        if len(keep) < 3:
            break
    return pieces, (keep if len(keep) >= 3 and _area(keep) > 1e-7 else None)


class Shell:
    """The lofted room surface, with openings cut out of it."""

    def __init__(self, openings: list[Opening]) -> None:
        self.st = stations()
        self.openings = openings
        self.rings = wall_rings()
        self.nw = len(self.rings)
        self.P: list[list[Vector]] = []
        for z, inset in self.rings:
            plan = Plan(z, inset)
            self.P.append([Vector((*plan.at(s), z)) for s in self.st])
        top = self.P[-1]
        c = Vector((VAULT_C[0], VAULT_C[1], 0.0))
        for sc, z in vault_rings():
            # the rings shrink toward VAULT_C and round off into a circle at the oculus
            w = ((1 - sc) / (1 - OCULUS)) ** 1.6
            ring = []
            for p in top:
                d = Vector((p.x - c.x, p.y - c.y, 0.0))
                q = c + d * (sc * (1 - w)) + d.normalized() * (OCULUS_R * sc / OCULUS * w)
                ring.append(Vector((q.x, q.y, z)))
            self.P.append(ring)
        # where each straight wall's fixed stations are, by side: (station index, a)
        self.side_idx: dict[str, list[tuple[int, float]]] = {s: [] for s in "SENW"}
        for i, s in enumerate(self.st):
            if s[0] in self.side_idx:
                self.side_idx[s[0]].append((i, s[1]))
        self.zs = [z for z, _ in self.rings]
        self._check()

    def _check(self) -> None:
        """Every fixed station stays inside its straight run at every height."""
        for k, (z, inset) in enumerate(self.rings):
            plan = Plan(z, inset)
            for side, axis in (("S", 0), ("E", 1), ("N", 0), ("W", 1)):
                lo, hi = sorted((plan.at((side + "0",))[axis], plan.at((side + "1",))[axis]))
                for _, a in self.side_idx[side]:
                    assert lo + 0.02 < a < hi - 0.02, (side, a, z, lo, hi)

    # -- the cell under a point of a wall (points just past the grid extrapolate the end cell)
    def cell(self, side: str, a: float, z: float):
        idx = self.side_idx[side]
        m = 0
        best = None
        for m in range(len(idx) - 1):
            (_, a0), (_, a1) = idx[m], idx[m + 1]
            if min(a0, a1) - 1e-9 <= a <= max(a0, a1) + 1e-9:
                best = m
                break
        if best is None:
            dist0 = abs(a - idx[0][1])
            dist1 = abs(a - idx[-1][1])
            assert min(dist0, dist1) < 0.1, (side, a)
            best = 0 if dist0 < dist1 else len(idx) - 2
        (i0, a0), (_, a1) = idx[best], idx[best + 1]
        k = 0
        for k in range(self.nw - 1):
            if self.zs[k] - 1e-9 <= z <= self.zs[k + 1] + 1e-9:
                break
        else:
            raise ValueError(f"{z} is off the wall's grid")
        u = (a - a0) / (a1 - a0)
        v = (z - self.zs[k]) / (self.zs[k + 1] - self.zs[k])
        return i0, k, u, v

    def bilinear(self, i: int, k: int, u: float, v: float) -> Vector:
        n = len(self.st)
        P00, P10 = self.P[k][i], self.P[k][(i + 1) % n]
        P01, P11 = self.P[k + 1][i], self.P[k + 1][(i + 1) % n]
        return P00 * ((1 - u) * (1 - v)) + P10 * (u * (1 - v)) + P01 * ((1 - u) * v) + P11 * (u * v)

    def on_wall(self, side: str, a: float, z: float) -> Vector:
        i, k, u, v = self.cell(side, a, z)
        return self.bilinear(i, k, u, v)

    def grid_lines(self, side: str) -> tuple[list[float], list[float]]:
        return [a for _, a in self.side_idx[side]], list(self.zs)

    # -- faces
    def faces(self, mb: MeshBuilder, m_wall, m_vault, uv_scale: float) -> None:
        n = len(self.st)
        side_of = {}
        for side, idx in self.side_idx.items():
            for (i0, a0), (i1, a1) in zip(idx, idx[1:]):
                side_of[i0] = (side, a0, a1)
        for k in range(len(self.P) - 1):
            m = m_wall if k < self.nw - 1 else m_vault
            for i in range(n):
                quad_pts = [self.P[k][i], self.P[k + 1][i], self.P[k + 1][(i + 1) % n], self.P[k][(i + 1) % n]]
                hit = None
                if k < self.nw - 1 and i in side_of:
                    side, a0, a1 = side_of[i]
                    z0, z1 = self.zs[k], self.zs[k + 1]
                    for op in self.openings:
                        if op.side != side:
                            continue
                        xs = [p[0] for p in op.poly]
                        zs = [p[1] for p in op.poly]
                        if max(xs) <= min(a0, a1) or min(xs) >= max(a0, a1) or max(zs) <= z0 or min(zs) >= z1:
                            continue
                        hit = (op, a0, a1, z0, z1)
                        break
                if hit is None:
                    mb.add((quad_pts, [(0, 1, 2, 3)], None), m, uv_scale)
                    continue
                op, a0, a1, z0, z1 = hit
                local = [((a - a0) / (a1 - a0), (z - z0) / (z1 - z0)) for a, z in op.poly]
                if _area(local) < 0:
                    local.reverse()
                rect = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
                pieces, _inside = subtract_convex(rect, local)
                for piece in pieces:
                    pts = [self.bilinear(i, k, u, v) for u, v in reversed(piece)]
                    mb.add((pts, [tuple(range(len(pts)))], None), m, uv_scale)

    def outline(self, op: Opening) -> list[tuple[float, float]]:
        """The opening's edge with a point wherever it crosses a grid line, so
        the jamb meets the cut wall exactly."""
        a_lines, z_lines = self.grid_lines(op.side)
        out = []
        n = len(op.poly)
        for j in range(n):
            p, q = op.poly[j], op.poly[(j + 1) % n]
            ts = [0.0]
            for g in a_lines:
                if (p[0] - g) * (q[0] - g) < 0:
                    ts.append((g - p[0]) / (q[0] - p[0]))
            for g in z_lines:
                if (p[1] - g) * (q[1] - g) < 0:
                    ts.append((g - p[1]) / (q[1] - p[1]))
            for t in sorted(ts):
                out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
        return out

    def jamb(self, mb: MeshBuilder, op: Opening, m, uv_scale: float) -> None:
        """The opening's reveal: its edge pushed straight out through the wall."""
        pts2 = self.outline(op)
        inner = [self.on_wall(op.side, a, z) for a, z in pts2]
        outer = []
        for p in inner:
            if op.jamb_to is not None:
                d = op.jamb_to - p.dot(op.out)
                outer.append(p + op.out * d)
            else:
                outer.append(p + op.out * op.jamb)
        cen = sum(inner, Vector()) / len(inner)
        n = len(inner)
        for j in range(n):
            j1 = (j + 1) % n
            if op.floor and pts2[j][1] < 1e-6 and pts2[j1][1] < 1e-6:
                continue
            quad_pts = [inner[j], inner[j1], outer[j1], outer[j]]
            nrm = (quad_pts[1] - quad_pts[0]).cross(quad_pts[3] - quad_pts[0])
            if nrm.dot(cen - quad_pts[0]) < 0:
                quad_pts.reverse()
            mb.add((quad_pts, [(0, 1, 2, 3)], None), m, uv_scale)

    def band(self, mb: MeshBuilder, op: Opening, outer2, inner2, depth: float, m) -> None:
        """A flat frame inside the reveal, `depth` in from the wall, between two
        loops of (a, z) points with the same count; it faces the room."""
        o3 = [self.on_wall(op.side, a, z) + op.out * depth for a, z in outer2]
        i3 = [self.on_wall(op.side, a, z) + op.out * depth for a, z in inner2]
        n = len(o3)
        for j in range(n):
            j1 = (j + 1) % n
            q = [o3[j], o3[j1], i3[j1], i3[j]]
            nrm = (q[1] - q[0]).cross(q[3] - q[0])
            if nrm.dot(-op.out) < 0:
                q.reverse()
            mb.add((q, [(0, 1, 2, 3)], None), m)

    def floor_outline(self) -> list[Vector]:
        return list(self.P[0])


def inward_quad(pts, inside) -> list[Vector]:
    """Four corners ordered so the face looks toward `inside`."""
    q = [Vector(p) for p in pts]
    nrm = (q[1] - q[0]).cross(q[3] - q[0])
    if nrm.dot(Vector(inside) - q[0]) < 0:
        q.reverse()
    return q


# ------------------------------------------------------------------ plants


def lathe(profile: list[tuple[float, float]], n: int, c=(0.0, 0.0, 0.0), scale: float = 1.0):
    """A turned shape round Z through c: profile is (radius, height) from the bottom up."""
    def fn(i, j):
        a = 2 * math.pi * i / n
        rr, z = profile[j]
        return (c[0] + math.cos(a) * rr * scale, c[1] + math.sin(a) * rr * scale, c[2] + z * scale)

    v, f, _ = surface(n, len(profile) - 1, fn, closed_u=True)
    return v, f + [tuple(reversed(range(n)))], None


def leaf_shape(L: float, W: float, slits: int = 0, seg: int = 8) -> list[tuple[list[tuple[float, float]], float]]:
    """A leaf in its own plane: (u across, v along the midrib, 0..L), as quads
    either side of the midrib. With slits, the edge is cut into lobes
    (a monstera). Returns [(corners, side)]."""
    vs = []
    if slits:
        lobes = slits + 1
        for k in range(lobes):
            a = k / lobes
            vs.append((a, False))
            if k < lobes - 1:
                vs.append((a + 0.8 / lobes, True))   # a slit starts here
        vs.append((1.0, False))
    else:
        vs = [(k / seg, False) for k in range(seg + 1)]

    def half(t: float) -> float:
        return W * (math.sin(math.pi * min(1.0, max(0.0, t)) ** 0.85) ** 0.8)

    out = []
    for side in (-1, 1):
        for (t0, cut0), (t1, _cut1) in zip(vs, vs[1:]):
            w0, w1 = half(t0), half(t1)
            if cut0:
                # the slit: only the part next to the midrib
                w0, w1 = w0 * 0.42, w1 * 0.42
            # the edge sweeps a little toward the tip
            out.append(([(0.0, t0 * L), (side * w0, t0 * L + 0.08 * L * (w0 / max(W, 1e-6))),
                         (side * w1, t1 * L + 0.08 * L * (w1 / max(W, 1e-6))), (0.0, t1 * L)], side))
    return out


def weld_part(part, eps: float = 1e-6):
    """Merge a part's vertices that sit on the same spot (so it shades smooth across them)."""
    v, f, uv = part
    key_of = {}
    nv: list[Vector] = []
    remap = []
    for p in v:
        k = (round(p.x / eps), round(p.y / eps), round(p.z / eps))
        if k not in key_of:
            key_of[k] = len(nv)
            nv.append(p)
        remap.append(key_of[k])
    return nv, [tuple(remap[i] for i in face) for face in f], uv


def place_leaf(base: Vector, heading: float, pitch: float, droop: float, L: float, W: float, slits: int,
               fold: float = 0.12, roll: float = 0.0, seg: int = 8):
    """A leaf from `base`, pointing along `heading` (radians about Z), rising at
    `pitch` and curling down by `droop` toward the tip. Two-sided."""
    d = Vector((math.cos(heading), math.sin(heading), 0.0))
    side = Vector((-math.sin(heading), math.cos(heading), 0.0))
    up = Vector((0, 0, 1))

    def mid(v: float) -> Vector:
        t = v / L
        ang = pitch - droop * t
        # integrate the midrib's angle along its length (a few steps)
        p = Vector(base)
        steps = 6
        for s in range(steps):
            a = pitch - droop * (t * (s + 0.5) / steps)
            p = p + (d * math.cos(a) + up * math.sin(a)) * (v / steps)
        return p

    parts = []
    for corners, sd in leaf_shape(L, W, slits, seg):
        pts = []
        for u, v in corners:
            m = mid(v)
            ang = pitch - droop * (v / L)
            nrm = (up * math.cos(ang) - d * math.sin(ang))
            sv = side * math.cos(roll) + nrm * math.sin(roll)
            pts.append(m + sv * u - nrm * (fold * abs(u)))
        if sd < 0:
            pts.reverse()
        parts.append((pts, [(0, 1, 2, 3)], None))
    leaf = weld_part(merge(*parts))
    return merge(leaf, flip(leaf))


def monstera(mb: MeshBuilder, x: float, y: float, r, pot_m, soil_m, leaf_ms, stem_m, scale: float = 1.0,
             leaves: int = 8, spread: tuple[float, float] = (0.0, 2 * math.pi)) -> None:
    """A potted monstera: a round pot and big split leaves on long stems."""
    mb.add(lathe([(0.1, 0.0), (0.15, 0.04), (0.17, 0.16), (0.165, 0.3), (0.18, 0.36), (0.155, 0.36),
                  (0.15, 0.33)], 16, (x, y, 0.0), scale), pot_m)
    mb.add(disc(16, 0.15 * scale, c=(x, y, 0.33 * scale)), soil_m)
    a0, a1 = spread
    for k in range(leaves):
        h = a0 + (a1 - a0) * (k + r.uniform(0.2, 0.8)) / leaves
        reach = r.uniform(0.25, 0.5) * scale
        lift = r.uniform(0.45, 1.05) * scale
        tip = Vector((x + math.cos(h) * reach, y + math.sin(h) * reach, 0.34 * scale + lift))
        stem = [Vector((x + math.cos(h) * 0.03, y + math.sin(h) * 0.03, 0.3 * scale))]
        for s in range(1, 6):
            t = s / 5
            stem.append(Vector((x + math.cos(h) * reach * t ** 1.6, y + math.sin(h) * reach * t ** 1.6,
                                0.3 * scale + lift * math.sin(t * math.pi / 2))))
        mb.add(tube(stem, [0.011 * scale] * len(stem), n=5), stem_m)
        L = r.uniform(0.32, 0.46) * scale
        mb.add(place_leaf(tip, h + r.uniform(-0.3, 0.3), r.uniform(0.25, 0.65), r.uniform(0.7, 1.2), L, L * 0.5,
                          slits=3, roll=r.uniform(-0.3, 0.3)), leaf_ms[k % len(leaf_ms)])


def snake_plant(mb: MeshBuilder, x: float, y: float, r, pot_m, soil_m, leaf_ms, blades: int = 11) -> None:
    """A tall, upright snake plant in a ribbed pot: it stands in a corner and keeps to itself."""
    mb.add(lathe([(0.1, 0.0), (0.135, 0.03), (0.15, 0.3), (0.16, 0.34), (0.14, 0.34), (0.135, 0.31)], 14,
                 (x, y, 0.0)), pot_m)
    mb.add(disc(14, 0.136, c=(x, y, 0.31)), soil_m)
    for k in range(blades):
        a = 2 * math.pi * k / blades + r.uniform(-0.3, 0.3)
        rad = r.uniform(0.0, 0.08)
        bx, by = x + math.cos(a) * rad, y + math.sin(a) * rad
        hgt = r.uniform(0.55, 1.0)
        lean = r.uniform(0.04, 0.16)
        w = r.uniform(0.035, 0.05)
        face = a + r.uniform(-0.6, 0.6)
        sx, sy = -math.sin(face), math.cos(face)

        def blade(i, j, a=a, bx=bx, by=by, hgt=hgt, lean=lean, w=w, sx=sx, sy=sy):
            t = j / 6
            u = (i / 2 - 0.5)
            ww = w * math.sin(math.pi * (0.15 + 0.85 * t)) ** 0.6 * (1 - t ** 3)
            cx = bx + math.cos(a) * lean * t * t
            cy = by + math.sin(a) * lean * t * t
            return (cx + sx * u * 2 * ww, cy + sy * u * 2 * ww, 0.3 + hgt * t + 0.012 * abs(u))

        part = surface(2, 6, blade)
        mb.add(merge(part, flip(part)), leaf_ms[k % len(leaf_ms)])


def pothos_vine(mb: MeshBuilder, start: Vector, drop: float, drift: Vector, r, leaf_ms, stem_m,
                leaves: int = 9) -> None:
    """A trailing vine hanging from `start`, `drop` metres down, with small heart leaves."""
    pts = []
    n = 10
    for s in range(n + 1):
        t = s / n
        sway = math.sin(t * 5.0 + r.random() * 6) * 0.025
        pts.append(start + Vector((drift.x * t + sway, drift.y * t, -drop * t ** 1.15)))
    mb.add(tube(pts, 0.0045, n=4, caps=False), stem_m)
    for k in range(leaves):
        t = (k + 0.6) / leaves
        i = min(n - 1, int(t * n))
        p = pts[i].lerp(pts[i + 1], t * n - i)
        h = r.uniform(0, 2 * math.pi)
        L = r.uniform(0.06, 0.09)
        mb.add(place_leaf(p, h, r.uniform(-0.6, 0.2), 0.5, L, L * 0.55, slits=0, fold=0.15, seg=3),
               leaf_ms[k % len(leaf_ms)])


# ------------------------------------------------------------------ small things


def uv_box(x0, y0, z0, x1, y1, z1, fn):
    """A box whose faces get UVs from fn(point, normal)."""
    v, f, _ = box_minmax(x0, y0, z0, x1, y1, z1)
    uvs = []
    for face in f:
        pts = [v[i] for i in face]
        n = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized()
        uvs.append(tuple(fn(p, n) for p in pts))
    return v, f, uvs


WALL_UV = 0.8   # repeats of the plaster texture per metre (about 100 texels a metre)
SPINE_W = 0.6  # metres of shelf that one width of the spine texture covers (about 100 px a metre)


def book_block(x0, y0, z0, x1, y1, z1, facing: int, off: float, lying: bool = False):
    """A row of books as one block, the spine texture on the face toward `facing`
    (-1: -y, +1: +y). Lying books stack their spines up the face instead."""
    dark = (0.5 / 64, 1 - 0.5 / 16)

    def fn(p, n):
        if n.y * facing > 0.9:
            if lying:
                return off + (p.z - z0) / SPINE_W, 0.12 + 0.88 * (p.x - x0) / (x1 - x0)
            return off - facing * (p.x - x0) / SPINE_W, (p.z - z0) / (z1 - z0)
        return dark

    return uv_box(x0, y0, z0, x1, y1, z1, fn)


def duck(mb: MeshBuilder, body_m, beak_m, eye_m) -> None:
    """A rubber duck about 8 cm tall, facing +x, sitting on z = 0."""
    mb.add(superellipsoid(14, 9, (0.045, 0.034, 0.028), c=(0.0, 0.0, 0.028)), body_m)
    mb.add(xform(superellipsoid(8, 5, (0.018, 0.016, 0.012)), loc=(-0.04, 0.0, 0.045), rot=(0.0, -0.6, 0.0)), body_m)
    mb.add(superellipsoid(12, 8, (0.022, 0.022, 0.021), c=(0.024, 0.0, 0.069)), body_m)
    mb.add(xform(superellipsoid(8, 5, (0.014, 0.012, 0.005)), loc=(0.047, 0.0, 0.064), rot=(0.0, 0.15, 0.0)), beak_m)
    for s in (-1, 1):
        mb.add(superellipsoid(6, 4, (0.0035, 0.0035, 0.0035), c=(0.041, s * 0.012, 0.076)), eye_m)


def octahedron(rad: float, zs: float = 1.0):
    """A faceted octahedron, stretched zs along Z (faces keep their own vertices)."""
    verts, faces = [], []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                a, b, c = Vector((sx * rad, 0, 0)), Vector((0, sy * rad, 0)), Vector((0, 0, sz * rad * zs))
                tri = [a, b, c] if sx * sy * sz > 0 else [a, c, b]
                base = len(verts)
                verts.extend(tri)
                faces.append((base, base + 1, base + 2))
    return verts, faces, None


def ceiling_z(shell: "Shell", x: float, y: float) -> float:
    """The height of the vault over (x, y) (the oculus's top if (x, y) is under it)."""
    top = shell.P[shell.nw - 1]
    cx, cy = VAULT_C
    dx, dy = x - cx, y - cy
    L = math.hypot(dx, dy)
    if L < 1e-6:
        return ROOM_TOP + 0.34
    ux, uy = dx / L, dy / L
    best = None
    n = len(top)
    for i in range(n):
        p, q = top[i], top[(i + 1) % n]
        ex, ey = q.x - p.x, q.y - p.y
        den = ux * ey - uy * ex
        if abs(den) < 1e-12:
            continue
        wx, wy = p.x - cx, p.y - cy
        t = (wx * ey - wy * ex) / den
        s = (wx * uy - wy * ux) / den
        if 0 <= s <= 1 and t > 0:
            best = t if best is None else min(best, t)
    sigma = L / best
    rings = [(1.0, ROOM_COVE_Z)] + [(sc, z) for sc, z in vault_rings() if sc > OCULUS + 1e-9 or z <= ROOM_TOP]
    for (s0, z0), (s1, z1) in zip(rings, rings[1:]):
        if s1 <= sigma <= s0:
            return z0 + (z1 - z0) * (s0 - sigma) / max(1e-9, s0 - s1)
    return ROOM_TOP + 0.34 if sigma < OCULUS else ROOM_COVE_Z


def curtain(x_out: float, x_in: float, top: float, bottom: float, tie_z: float, tie_frac: float, y_c: float, r,
            pleats: int = 5, nu: int = 20, below: int = 6, above: int = 10):
    """A curtain panel hanging from a rod at y_c. Its outer edge stays put; at
    tie_z it is gathered to tie_frac of its width toward the outer edge, and
    below that it falls loose. Two-sided."""
    W = x_in - x_out
    ph = r.uniform(0.0, 2 * math.pi)

    def width(z: float) -> float:
        if z >= tie_z:
            return tie_frac + (1 - tie_frac) * smoothstep((z - tie_z) / (top - tie_z)) ** 0.7
        return tie_frac + (0.8 - tie_frac) * smoothstep((tie_z - z) / (tie_z - bottom))

    def fn(i, j):
        u = i / nu
        z = bottom + (tie_z - bottom) * j / below if j <= below else tie_z + (top - tie_z) * (j - below) / above
        w = width(z)
        depth = 0.014 + 0.011 / w
        y = y_c - depth * math.sin(2 * math.pi * pleats * u + ph + 0.7 * math.sin(2.3 * z))
        x = x_out + W * u * w
        if z < bottom + 0.08:   # the hem kicks out a little onto the floor
            y -= 0.02 * (1 - (z - bottom) / 0.08)
        return x, y, z

    part = surface(nu, below + above, fn)
    return merge(part, flip(part))


def soften(ob, angle: float = 35.0) -> None:
    """Weld an object's coincident vertices so its smooth faces shade smooth
    across them, keeping edges sharper than `angle` degrees crisp."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    lim = math.radians(angle)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > lim:
            e.smooth = False
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


# ------------------------------------------------------------------ build


def build() -> None:
    r = rng(1)

    # ---------------------------------------------------------- materials
    # Dense, close-valued dashes read as painted plaster; a few warm and cool
    # accents keep it alive without turning to confetti.
    plaster = mat("soft_plaster", (1, 1, 1), tex=tex_stipple(
        5, "plaster", 256, "#6a62a4",
        [("#7a72b4", 34), ("#5c548f", 30), ("#8278b8", 16), ("#a07cb4", 4), ("#6f82c0", 10), ("#6094ac", 2),
         ("#968fcc", 8)], 0.5))
    vaultm = mat("soft_vault", (1, 1, 1), tex=tex_stipple(
        6, "vault", 256, "#5a5a98",
        [("#6a78c0", 26), ("#7672b8", 22), ("#4e4c88", 24), ("#8a72b0", 8), ("#5c9cb8", 4), ("#d8cc88", 1),
         ("#7058a0", 10)], 0.6, flow=1.4))
    trim = mat("trim", hexrgb("#d8d0c4"))
    soft_trim = mat("soft_trim", hexrgb("#d8d0c4"))
    floor = mat("floor", (1, 1, 1), tex=tex_planks(11))
    wood_dark = mat("wood_dark", hexrgb("#3a2418"))
    wood = mat("wood", hexrgb("#6e4630"))
    soft_wood = mat("soft_wood", hexrgb("#7a4e34"))
    soft_wood_dark = mat("soft_wood_dark", hexrgb("#3e2619"))
    plastic = mat("beige", hexrgb("#bdb49a"))
    plastic_dark = mat("beige_dark", hexrgb("#8a8270"))
    black = mat("black", hexrgb("#16121e"))
    metal = mat("metal", hexrgb("#8f8da0"))
    brass = mat("brass", hexrgb("#c8961e"))
    soft_brass = mat("soft_brass", hexrgb("#c8961e"))
    white = mat("white", hexrgb("#e8e2d6"))
    sheet = mat("soft_sheet", hexrgb("#c8c2d8"))
    pillow = mat("soft_pillow", hexrgb("#e4dcec"))
    duvet = mat("soft_duvet", (1, 1, 1), tex=tex_duvet(61))
    duvet_fold = mat("soft_duvet_fold", hexrgb("#3a5a8a"))
    velvet = mat("soft_velvet", hexrgb("#3f6f7a"))
    curtain_m = mat("soft_curtain", hexrgb("#b86a8e"))
    glass = mat("glass", hexrgb("#a6ecf0"), alpha=0.22)
    leaf = mat("soft_leaf", hexrgb("#4c9058"))
    leaf_light = mat("soft_leaf_light", hexrgb("#7cb25a"))
    leaf_dark = mat("soft_leaf_dark", hexrgb("#33704c"))
    stem = mat("soft_stem", hexrgb("#5a7a3a"))
    terracotta = mat("soft_terracotta", hexrgb("#b0623e"))
    pot_glaze = mat("soft_pot", hexrgb("#d8d0c4"))
    soil = mat("soil", hexrgb("#2e1a14"))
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
    sky = mat("glow_sky", (1, 1, 1), emit=1.0, tex=tex_sky_fallback())
    poster_img = mat("poster", (1, 1, 1), tex=tex_galaxy(31, 48, 64, "poster", "#0f1430",
                                                         ["#ece8f4", "#a6ecf0", "#ff8ad0", "#65558a"]))
    rug_img = mat("rug", (1, 1, 1), tex=tex_rug(41))
    spines = mat("spines", (1, 1, 1), tex=tex_spines(51))
    # the nightstand's three things and the duck: the game draws clean_* smooth, glossy and unpixelated
    c_glass = mat("clean_glass", hexrgb("#cfe8ff"))
    c_chrome = mat("clean_chrome", hexrgb("#d8dce8"))
    c_photo = mat("clean_photo", hexrgb("#ffffff"))
    c_frame = mat("clean_frame", hexrgb("#c8a050"))
    c_duck = mat("clean_duck", hexrgb("#f7d02a"))
    c_beak = mat("clean_beak", hexrgb("#ff8a2a"))
    c_eye = mat("clean_eye", hexrgb("#16121e"))

    # ---------------------------------------------------------- shell: walls, vault, floor
    x0, x1, y0, y1 = ROOM_X0, ROOM_X1, ROOM_Y0, ROOM_Y1
    win = Opening("N", arch_poly(WIN_X0, WIN_X1, WIN_Z0, WIN_Z1), jamb_to=y1 + 0.34)
    door = Opening("E", rect_poly(DOOR_Y0, DOOR_Y1, 0.0, DOOR_HEIGHT), jamb_to=x1 + WALL, floor=True)
    west_c, west_r = (0.7, 1.95), 0.55
    south_c, south_r = (-0.1, 2.5), 0.5
    west = Opening("W", circle_poly(*west_c, west_r), jamb=0.34)
    south = Opening("S", circle_poly(*south_c, south_r), jamb=0.34)
    shell = Shell([win, door, west, south])
    walls = MeshBuilder()
    shell.faces(walls, plaster, vaultm, WALL_UV)
    for op in (win, door, west, south):
        shell.jamb(walls, op, plaster, WALL_UV)
    shell_ob = walls.build("Shell")
    soften(shell_ob)

    # the floor: the room's outline at its foot, one face
    fl = shell.floor_outline()
    s = 1 / 1.28
    flr = MeshBuilder()
    flr.add((fl, [tuple(range(len(fl)))], [tuple((p.x * s, p.y * s) for p in fl)]), floor)
    # the threshold under the door, out to the hall's
    flr.add(quad((x1 - COVE - 0.01, DOOR_Y0, 0.0015), (x1 + 0.0, DOOR_Y0, 0.0015), (x1 + 0.0, DOOR_Y1, 0.0015),
                 (x1 - COVE - 0.01, DOOR_Y1, 0.0015)), wood)
    flr.build("Floor")

    # sill light under the door (lit while someone stands in the hall)
    solid("DoorGap", box_minmax(x1 - 0.005, DOOR_Y0 + 0.02, 0.0, x1 + 0.02, DOOR_Y1 - 0.02, 0.012), glow_gap)

    # ---------------------------------------------------------- window frames, door casing
    fr = MeshBuilder()
    # the arched window: a frame inside the reveal, glazing bars, a sill
    fd = 0.16
    a0, a1 = WIN_X0, WIN_X1
    shell.band(fr, win, arch_poly(a0 - 0.03, a1 + 0.03, WIN_Z0 - 0.03, WIN_Z1 + 0.03),
               arch_poly(a0 + 0.055, a1 - 0.055, WIN_Z0 + 0.055, WIN_Z1 - 0.055), fd, trim)
    yb = y1 + fd - 0.012
    mx = (a0 + a1) / 2
    rad = (a1 - a0) / 2
    zs = WIN_Z1 - rad
    fr.add(box_minmax(mx - 0.016, yb - 0.02, WIN_Z0 + 0.05, mx + 0.016, yb + 0.02, WIN_Z1 - 0.05), trim)
    for z in (1.5, 2.25, zs):
        fr.add(box_minmax(a0 + 0.05, yb - 0.02, z - 0.014, a1 - 0.05, yb + 0.02, z + 0.014), trim)
    for ang in (math.pi / 4, 3 * math.pi / 4):
        p0 = Vector((mx, yb, zs))
        p1 = Vector((mx + math.cos(ang) * (rad - 0.05), yb, zs + math.sin(ang) * (rad - 0.05)))
        fr.add(segment(p0, p1, 0.016, 0.016, n=4), trim)
    fr.add(rounded_box(a0 - 0.07, y1 - 0.11, WIN_Z0 - 0.05, a1 + 0.07, y1 + 0.03, WIN_Z0 + 0.004, 0.02, 1),
           soft_trim)
    # the round windows: a frame, eight spokes and a hub, like a ship's rose
    for op, (ca, cz), rr in ((west, west_c, west_r), (south, south_c, south_r)):
        fdr = 0.14
        shell.band(fr, op, circle_poly(ca, cz, rr + 0.03), circle_poly(ca, cz, rr - 0.055), fdr, trim)
        hub = shell.on_wall(op.side, ca, cz) + op.out * (fdr - 0.01)
        for k in range(8):
            a = 2 * math.pi * k / 8 + math.pi / 8
            rim = shell.on_wall(op.side, ca + math.cos(a) * (rr - 0.04), cz + math.sin(a) * (rr - 0.04)) \
                + op.out * (fdr - 0.01)
            fr.add(segment(hub, rim, 0.013, 0.013, n=4), trim)
        fr.add(xform(superellipsoid(10, 6, (0.055, 0.055, 0.03)), loc=hub,
                     rot=(0.0, math.pi / 2, 0.0) if op.side in "EW" else (math.pi / 2, 0.0, 0.0)), soft_trim)
    # the door's casing, deep enough to stand over the floor's cove
    for part in (rounded_box(x1 - COVE - 0.01, DOOR_Y0 - 0.075, 0.0, x1 + 0.006, DOOR_Y0, DOOR_HEIGHT + 0.075, 0.012, 1),
                 rounded_box(x1 - COVE - 0.01, DOOR_Y1, 0.0, x1 + 0.006, DOOR_Y1 + 0.075, DOOR_HEIGHT + 0.075, 0.012, 1),
                 rounded_box(x1 - 0.035, DOOR_Y0 - 0.075, DOOR_HEIGHT, x1 + 0.006, DOOR_Y1 + 0.075, DOOR_HEIGHT + 0.075,
                             0.012, 1)):
        fr.add(part, soft_trim)
    fr.build("Frames")

    # ---------------------------------------------------------- the sky outside every window
    # One inward-facing box round the room (open to the east, where the house
    # is). The game paints it with a sky shader by view direction; the dusk
    # gradient here is only its stand-in.
    SX0, SX1, SXS, SY0, SY1, SZ0, SZ1 = -10.0, 6.0, 2.3, -4.2, 5.5, -3.0, 10.0
    eye = Vector((0.0, 0.0, 1.5))
    skyb = MeshBuilder()

    def sky_face(c0, c1, c2, c3, n=6):
        corners = inward_quad((c0, c1, c2, c3), eye)
        for i in range(n):
            for j in range(n):
                def at(u, v):
                    a = corners[0].lerp(corners[1], u)
                    b = corners[3].lerp(corners[2], u)
                    return a.lerp(b, v)
                pts = [at(i / n, j / n), at((i + 1) / n, j / n), at((i + 1) / n, (j + 1) / n), at(i / n, (j + 1) / n)]
                uvs = []
                for p in pts:
                    d = p - eye
                    elev = math.atan2(d.z, math.hypot(d.x, d.y))
                    uvs.append((0.5, 0.5 + elev / math.pi))
                skyb.add((pts, [(0, 1, 2, 3)], [tuple(uvs)]), sky)

    sky_face((SX0, SY1, SZ0), (SX1, SY1, SZ0), (SX1, SY1, SZ1), (SX0, SY1, SZ1))     # north
    sky_face((SX0, SY0, SZ0), (SX0, SY1, SZ0), (SX0, SY1, SZ1), (SX0, SY0, SZ1))     # west
    sky_face((SX0, SY0, SZ0), (SXS, SY0, SZ0), (SXS, SY0, SZ1), (SX0, SY0, SZ1))     # south
    sky_face((SX0, SY0, SZ1), (SX1, SY0, SZ1), (SX1, SY1, SZ1), (SX0, SY1, SZ1))     # over
    sky_face((SX0, SY0, SZ0), (SXS, SY0, SZ0), (SXS, SY1, SZ0), (SX0, SY1, SZ0))     # under
    soften(skyb.build("SkyWindow"))

    # ---------------------------------------------------------- desk
    desk = MeshBuilder()
    desk.add(rounded_box(DESK_X0, DESK_Y0, DESK_TOP - 0.04, DESK_X1, DESK_Y1 - 0.01, DESK_TOP, 0.018, 2),
             soft_wood_dark)
    desk.add(rounded_box(DESK_X0, DESK_Y0 + 0.03, 0, DESK_X0 + 0.04, DESK_Y1 - 0.02, DESK_TOP - 0.04, 0.012, 1),
             soft_wood_dark)
    desk.add(rounded_box(DESK_X1 - 0.42, DESK_Y0 + 0.03, 0, DESK_X1, DESK_Y1 - 0.02, DESK_TOP - 0.04, 0.015, 1),
             soft_wood_dark)
    for k in range(3):  # drawer fronts
        z0 = 0.05 + k * 0.22
        desk.add(rounded_box(DESK_X1 - 0.40, DESK_Y0 + 0.005, z0, DESK_X1 - 0.02, DESK_Y0 + 0.035, z0 + 0.19,
                             0.01, 1), soft_wood)
        desk.add(xform(superellipsoid(8, 4, (0.04, 0.008, 0.008)), loc=(DESK_X1 - 0.21, DESK_Y0, z0 + 0.13)),
                 soft_brass)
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
    body = frustum(bw - 0.02, bz1 - bz0 - 0.02, 0.22, 0.19, 0.36, c=(0, 0, 0))
    v, f, _ = body
    rot = Euler((-math.pi / 2, 0, 0)).to_matrix()
    v = [rot @ p for p in v]
    v = [Vector((p.x + cx, p.y + front + 0.04 + 0.0, p.z + (bz0 + bz1) / 2)) for p in v]
    crt.add((v, f, None), plastic)
    crt.add(box_minmax(cx - SCREEN_W / 2 - 0.012, front - 0.004, cz - SCREEN_H / 2 - 0.012,
                       cx + SCREEN_W / 2 + 0.012, front + 0.001, cz + SCREEN_H / 2 + 0.012), black)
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
    shelf.add(rounded_box(DESK_X0 + 0.05, DESK_Y1 - 0.24, sz - 0.03, DESK_X1 - 0.1, DESK_Y1, sz, 0.01, 1), soft_wood)
    for bx in (DESK_X0 + 0.15, DESK_X1 - 0.2):
        shelf.add(box_minmax(bx - 0.015, DESK_Y1 - 0.2, sz - 0.16, bx + 0.015, DESK_Y1, sz - 0.03), metal)
    # books: a standing row and a lying stack
    shelf.add(book_block(DESK_X1 - 0.5, DESK_Y1 - 0.2, sz, DESK_X1 - 0.12, DESK_Y1 - 0.03, sz + 0.22, -1, 0.1), spines)
    shelf.add(book_block(DESK_X0 + 0.32, DESK_Y1 - 0.19, sz, DESK_X0 + 0.55, DESK_Y1 - 0.04, sz + 0.06, -1, 0.55,
                         lying=True), spines)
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
    for k in range(16):
        a0, a1 = 2 * math.pi * k / 16, 2 * math.pi * (k + 1) / 16
        for (r0, r1, m) in ((0.032, 0.042, glow_disk_hot), (0.042, 0.06, glow_disk)):
            p = [(math.cos(a0) * r0, math.sin(a0) * r0, 0), (math.cos(a1) * r0, math.sin(a1) * r0, 0),
                 (math.cos(a1) * r1, math.sin(a1) * r1, 0), (math.cos(a0) * r1, math.sin(a0) * r1, 0)]
            acc.add(quad(*p), m)
            acc.add(quad(*reversed(p)), m)
    acc.add(xform(torus(0.036, 0.004, 16, 3), rot=(math.pi / 2, 0, 0)), glow_disk)
    acc_ob = acc.build("Accretion", loc=(jx, jy, jz + 0.1))
    acc_ob.rotation_euler = (0.32, 0.0, 0.0)

    # the Easter egg: a rubber duck between the books, looking at God
    ShelfDuck = MeshBuilder()
    duck(ShelfDuck, c_duck, c_beak, c_eye)
    ShelfDuck.build("ShelfDucky", loc=(DESK_X0 + 0.76, DESK_Y1 - 0.12, sz)).rotation_euler = (0.0, 0.0, -1.95)

    # ---------------------------------------------------------- a high shelf over the poster, trailing pothos
    hs = MeshBuilder()
    hz, hx0, hx1 = 2.18, 0.98, 1.78
    hy = ROOM_Y1 - 0.09
    hs.add(rounded_box(hx0, hy, hz - 0.035, hx1, ROOM_Y1 - 0.005, hz, 0.012, 1), soft_wood)
    for bx in (hx0 + 0.04, hx1 - 0.04):
        hs.add(tube([(bx, ROOM_Y1 - 0.01, hz - 0.2), (bx, ROOM_Y1 - 0.05, hz - 0.12), (bx, hy + 0.01, hz - 0.035)],
                    0.008, n=5), soft_brass)
    for px_, s_ in ((1.1, 0.36), (1.66, 0.38)):
        hs.add(lathe([(0.1, 0.0), (0.14, 0.02), (0.16, 0.2), (0.17, 0.24), (0.15, 0.24), (0.145, 0.22)], 12,
                     (px_, ROOM_Y1 - 0.045, hz), s_), terracotta)
        hs.add(disc(12, 0.145 * s_, c=(px_, ROOM_Y1 - 0.045, hz + 0.22 * s_)), soil)
    hs.add(book_block(1.22, hy + 0.01, hz, 1.42, ROOM_Y1 - 0.015, hz + 0.07, -1, 0.3, lying=True), spines)
    hs.add(lathe([(0.03, 0.0), (0.035, 0.01), (0.035, 0.09), (0.012, 0.13), (0.01, 0.16), (0.013, 0.165)], 10,
                 (1.5, ROOM_Y1 - 0.045, hz)), glass)
    vines = [((1.05, -0.01), 0.78, (-0.08, 0.0)), ((1.13, 0.0), 0.42, (0.03, 0.0)),
             ((1.08, 0.01), 0.25, (0.0, 0.0)), ((1.71, -0.01), 0.9, (0.06, 0.0)),
             ((1.62, 0.0), 0.36, (-0.04, 0.0)), ((1.68, 0.01), 0.6, (0.03, 0.0))]
    for (vx, dy), drop, (dx, ddy) in vines:
        pothos_vine(hs, Vector((vx, ROOM_Y1 - 0.045 + dy, hz + 0.07)), drop, Vector((dx, ddy, 0.0)), r,
                    [leaf, leaf_light, leaf_dark], stem, leaves=int(5 + drop * 9))
    hs.build("HighShelf")

    # ---------------------------------------------------------- poster
    px0, px1, pz0, pz1 = 1.08, 1.68, 1.18, 1.98
    y1 = ROOM_Y1
    pst = MeshBuilder()
    pst.add(rounded_box(px0 - 0.035, y1 - 0.028, pz0 - 0.035, px1 + 0.035, y1, pz1 + 0.035, 0.008, 1), black)
    pst.build("PosterFrame")
    solid("Poster", quad((px0, y1 - 0.03, pz0), (px1, y1 - 0.03, pz0), (px1, y1 - 0.03, pz1),
                         (px0, y1 - 0.03, pz1), uv=[(0, 0), (1, 0), (1, 1), (0, 1)]), poster_img)

    # ---------------------------------------------------------- plants on the floor
    pl = MeshBuilder()
    # a monstera by the desk, leaning into the room (away from the walls and the poster)
    monstera(pl, 1.45, 2.12, r, pot_glaze, soil, [leaf, leaf_dark, leaf_light], stem, scale=1.0, leaves=9,
             spread=(math.radians(150), math.radians(330)))
    # a snake plant by the window
    snake_plant(pl, -1.76, 2.1, r, terracotta, soil, [leaf_dark, leaf, leaf_light], blades=12)
    # a second, bigger monstera by the bookcase
    monstera(pl, -1.6, -1.6, r, terracotta, soil, [leaf, leaf_light, leaf_dark], stem, scale=1.15, leaves=10,
             spread=(math.radians(-60), math.radians(150)))
    pl.build("Plants")

    # a hanging plant over the room, on a cord from the vault
    hx, hy, hzp = 0.95, 0.3, 2.95
    hp = MeshBuilder()
    hp.add(lathe([(0.0001, -0.02), (0.06, -0.015), (0.12, 0.03), (0.15, 0.1), (0.16, 0.14), (0.145, 0.14),
                  (0.14, 0.12)], 14, (hx, hy, hzp)), pot_glaze)
    hp.add(disc(14, 0.14, c=(hx, hy, hzp + 0.12)), soil)
    ring_z = hzp + 0.5
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.3
        hp.add(tube([(hx + math.cos(a) * 0.15, hy + math.sin(a) * 0.15, hzp + 0.13), (hx, hy, ring_z)], 0.004, n=3,
                    caps=False), soft_trim)
    hit, loc, _n, _i = shell_ob.ray_cast(Vector((hx, hy, ring_z)), Vector((0.0, 0.0, 1.0)))
    top_z = loc.z if hit else ceiling_z(shell, hx, hy)
    hp.add(tube([(hx, hy, ring_z), (hx, hy, top_z + 0.05)], 0.005, n=4, caps=False), soft_trim)
    hp.add(xform(torus(0.018, 0.005, 10, 4), loc=(hx, hy, ring_z)), soft_brass)
    for k in range(7):
        a = 2 * math.pi * k / 7 + r.uniform(-0.3, 0.3)
        start = Vector((hx + math.cos(a) * 0.13, hy + math.sin(a) * 0.13, hzp + 0.13))
        drop = r.uniform(0.18, 0.4)
        pothos_vine(hp, start, drop, Vector((math.cos(a) * 0.12, math.sin(a) * 0.12, 0.0)), r,
                    [leaf, leaf_light, leaf_dark], stem, leaves=int(4 + drop * 10))
    for k in range(8):
        a = 2 * math.pi * k / 8 + r.uniform(-0.3, 0.3)
        L = r.uniform(0.07, 0.1)
        hp.add(place_leaf(Vector((hx + math.cos(a) * 0.04, hy + math.sin(a) * 0.04, hzp + 0.13)), a,
                          r.uniform(0.6, 1.0), 1.4, L, L * 0.55, slits=0, fold=0.15, seg=4), [leaf, leaf_light][k % 2])
    hp.build("HangingPlant")

    # ---------------------------------------------------------- the bed: head to the north, a velvet headboard
    bx0, bx1, by0, by1 = -1.98, -0.64, -0.6, 1.37
    bed = MeshBuilder()
    bed.add(rounded_box(bx0, by0, 0.1, bx1, by1, 0.31, 0.04, 2), soft_wood_dark)
    for fx, fy in ((bx0 + 0.07, by0 + 0.07), (bx1 - 0.07, by0 + 0.07), (bx1 - 0.07, by1 - 0.07),
                   (bx0 + 0.07, by1 - 0.07)):
        bed.add(lathe([(0.03, 0.0), (0.04, 0.05), (0.045, 0.12)], 8, (fx, fy, 0.0)), soft_wood_dark)
    bed.add(rounded_box(bx0 + 0.02, by0 + 0.03, 0.29, bx1 - 0.04, by1 - 0.02, 0.5, 0.06, 2), sheet)
    # the headboard: a wooden back and seven channel-tufted velvet cushions, arched
    bed.add(rounded_box(bx0, by1 + 0.03, 0.0, bx1, by1 + 0.1, 0.96, 0.025, 1), soft_wood_dark)
    n_ch = 7
    cw = (bx1 - bx0) / n_ch
    for k in range(n_ch):
        t = (k + 0.5) / n_ch - 0.5
        top = 0.98 + 0.17 * math.cos(t * math.pi)
        bed.add(rounded_box(bx0 + k * cw + 0.004, by1 - 0.015, 0.36, bx0 + (k + 1) * cw - 0.004, by1 + 0.07, top,
                            0.045, 1), velvet)
    # the duvet: thrown over the mattress, hanging over the east side and the foot, rumpled
    noise = _wrap_noise(rng(71), 4)
    top = 0.535
    mx0, mx1, my0, my1 = bx0 + 0.02, bx1 - 0.05, by0 + 0.05, 1.0
    rho, hang = 0.07, 0.29
    arc = rho * math.pi / 2

    def over(e: float) -> tuple[float, float]:
        if e <= 0:
            return 0.0, 0.0
        if e <= arc:
            th = e / rho
            return rho * math.sin(th), rho * (1 - math.cos(th))
        return rho, rho + (e - arc)

    Xa, Xb, Ya, Yb = mx0, mx1 + arc + hang, my0 - arc - hang, my1
    nu_, nv_ = 20, 26

    def duvet_pt(i, j):
        X = Xa + (Xb - Xa) * i / nu_
        Y = Ya + (Yb - Ya) * j / nv_
        ex, ey = X - mx1, my0 - Y
        ox, dzx = over(ex)
        oy, dzy = over(ey)
        x = mx1 + ox if ex > 0 else X
        y = my0 - oy if ey > 0 else Y
        rumple = 0.022 * (noise(X * 0.45, Y * 0.35) - 0.5) + 0.008 * math.sin(X * 7.0 + Y * 3.0)
        if ex > arc:
            x += 0.014 * (math.sin(Y * 15.0) + 0.5 * math.sin(Y * 31.0)) * min(1.0, (ex - arc) / 0.15)
        if ey > arc:
            y -= 0.014 * (math.sin(X * 15.0) + 0.5 * math.sin(X * 29.0)) * min(1.0, (ey - arc) / 0.15)
        on_top = ex <= 0 and ey <= 0
        z = top - max(dzx, dzy) + (rumple if on_top else rumple * 0.3)
        # the free edge by the fold lifts a little
        z += 0.02 * max(0.0, (Y - (my1 - 0.15)) / 0.15)
        return x, y, z

    dv, df, _ = surface(nu_, nv_, duvet_pt)
    duv = []
    for face in df:
        out = []
        for q in face:
            ii, jj = q % (nu_ + 1), q // (nu_ + 1)
            X = Xa + (Xb - Xa) * ii / nu_
            Y = Ya + (Yb - Ya) * jj / nv_
            out.append((X * 1.6, Y * 1.6))
        duv.append(tuple(out))
    bed.add((dv, df, duv), duvet)
    # the turned-back top: a soft roll and the lining showing
    roll = [(mx0 - 0.005 + (mx1 + 0.03 - mx0) * k / 8, my1 + 0.01, top + 0.03 + 0.01 * math.sin(k * 1.7))
            for k in range(9)]
    bed.add(tube(roll, 0.032, n=6), duvet_fold)

    def cuff_pt(i, j):
        X = mx0 + (mx1 + 0.03 - mx0) * i / 12
        Y = my1 - 0.2 + 0.2 * j / 3
        return X, Y, top + 0.04 + 0.012 * (noise(X * 0.5 + 0.3, Y * 0.5) - 0.5) + 0.02 * (j / 3)

    bed.add(surface(12, 3, cuff_pt), duvet_fold)
    # pillows propped against the headboard, and a small velvet cushion
    for pxp, yaw in ((-1.62, 0.04), (-1.0, -0.05)):
        bed.add(xform(superellipsoid(14, 8, (0.29, 0.18, 0.07), e1=0.5, e2=0.3), loc=(pxp, 1.16, 0.6),
                      rot=(0.55, 0.0, yaw)), pillow)
    bed.add(xform(superellipsoid(12, 8, (0.15, 0.13, 0.06), e1=0.5, e2=0.45), loc=(-1.28, 1.02, 0.63),
                  rot=(1.1, 0.0, 0.12)), velvet)
    bed.build("Bed")

    # ---------------------------------------------------------- nightstand: a round drum with a mushroom lamp
    nsx, nsy = -0.37, 1.17
    ns = MeshBuilder()
    ns.add(lathe([(0.17, 0.0), (0.2, 0.02), (0.205, 0.06), (0.19, 0.3), (0.2, 0.46), (0.215, 0.5), (0.218, 0.535),
                  (0.21, 0.55)], 22, (nsx, nsy, 0.0)), soft_wood)
    ns.add(disc(22, 0.21, c=(nsx, nsy, 0.55)), soft_wood)
    ns.add(xform(torus(0.2, 0.006, 22, 4), loc=(nsx, nsy, 0.3)), soft_brass)
    ns.build("Nightstand")
    lpx, lpy = -0.45, 1.27
    lm = MeshBuilder()
    lm.add(lathe([(0.055, 0.0), (0.055, 0.01), (0.03, 0.03), (0.012, 0.04)], 10, (lpx, lpy, 0.55)), soft_brass)
    lm.add(tube([(lpx, lpy, 0.585), (lpx + 0.005, lpy, 0.7), (lpx, lpy, 0.8)], 0.009, n=6), soft_brass)
    lm.build("Lamp")
    solid("LampShade", sphere(14, 6, 0.115, c=(lpx, lpy, 0.79), s=(1, 1, 0.75), zmin=0.0), glow_warm, smooth=True)

    # the three things in another style: a glass octahedron, a chrome ball, a postcard
    st = MeshBuilder()
    ox_, oy_ = -0.47, 1.08
    st.add(lathe([(0.035, 0.0), (0.035, 0.008), (0.015, 0.014), (0.009, 0.03), (0.02, 0.036), (0.016, 0.04)], 10,
                 (ox_, oy_, 0.55)), soft_brass)
    st.build("CurioStand")
    solid("CurioGlass", xform(octahedron(0.052, 1.4), loc=(ox_, oy_, 0.55 + 0.033 + 0.052 * 1.4),
                              rot=(0.0, 0.0, 0.5)), c_glass, smooth=False)
    sx_, sy_ = -0.27, 1.06
    solid("CurioChrome", superellipsoid(18, 12, (0.036, 0.036, 0.036), c=(sx_, sy_, 0.55 + 0.012 + 0.034)), c_chrome)
    solid("CurioRing", xform(torus(0.02, 0.006, 14, 5), loc=(sx_, sy_, 0.556)), soft_brass)
    pc = MeshBuilder()
    pc.add(rounded_box(-0.07, -0.007, 0.0, 0.07, 0.007, 0.185, 0.006, 1), c_frame)
    pc.add(segment((0.0, 0.0, 0.12), (0.0, 0.07, 0.0), 0.004, 0.004, n=4), c_frame)
    pc.build("PostcardFrame", loc=(-0.26, 1.29, 0.55)).rotation_euler = (-0.2, 0.0, math.radians(40))
    solid("Postcard", quad((-0.055, -0.0085, 0.02), (0.055, -0.0085, 0.02), (0.055, -0.0085, 0.165),
                           (-0.055, -0.0085, 0.165), uv=[(0, 0), (1, 0), (1, 1), (0, 1)]), c_photo,
          loc=(-0.26, 1.29, 0.55)).rotation_euler = (-0.2, 0.0, math.radians(40))

    # ---------------------------------------------------------- curtains either side of the tall window
    cur = MeshBuilder()
    rod_z, rod_y = WIN_Z1 + 0.14, ROOM_Y1 - 0.075
    cur.add(tube([(WIN_X0 - 0.32, rod_y, rod_z), (WIN_X1 + 0.32, rod_y, rod_z)], 0.014, n=6), soft_brass)
    for xe in (WIN_X0 - 0.32, WIN_X1 + 0.32):
        cur.add(superellipsoid(8, 6, (0.028, 0.028, 0.028), c=(xe, rod_y, rod_z)), soft_brass)
        cur.add(tube([(xe + (0.04 if xe < -1 else -0.04), rod_y, rod_z), (xe + (0.04 if xe < -1 else -0.04),
                                                                           ROOM_Y1 - 0.002, rod_z)], 0.008, n=4),
                soft_brass)
    for x_out, x_in in ((WIN_X0 - 0.28, WIN_X0 + 0.16), (WIN_X1 + 0.28, WIN_X1 - 0.16)):
        cur.add(curtain(x_out, x_in, rod_z - 0.02, 0.01, 1.25, 0.42, rod_y, r), curtain_m)
        tie_x = x_out + (x_in - x_out) * 0.25
        cur.add(xform(torus(0.075, 0.012, 12, 4), loc=(tie_x, rod_y, 1.25), scale=(1.15, 0.6, 1.0)), soft_brass)
    cur.build("Curtains")

    # ---------------------------------------------------------- dresser with the orrery
    dr = MeshBuilder()
    dx0, dx1, dy0, dy1 = -0.7, 0.5, ROOM_Y0, ROOM_Y0 + 0.48
    dr.add(rounded_box(dx0, dy0 + 0.04, 0.06, dx1, dy1, 0.88, 0.035, 2), soft_wood)
    for fx in (dx0 + 0.06, dx1 - 0.06):
        dr.add(lathe([(0.025, 0.0), (0.03, 0.04), (0.035, 0.07)], 8, (fx, dy1 - 0.06, 0.0)), soft_wood_dark)
    for k in range(3):
        z0 = 0.1 + k * 0.26
        dr.add(rounded_box(dx0 + 0.03, dy1 - 0.01, z0, dx1 - 0.03, dy1 + 0.02, z0 + 0.22, 0.012, 1), soft_wood_dark)
        for hx_ in (dx0 + 0.3, dx1 - 0.3):
            dr.add(xform(superellipsoid(8, 4, (0.04, 0.008, 0.009)), loc=(hx_, dy1 + 0.024, z0 + 0.11)), soft_brass)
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
    cx0, cx1, cy0, cy1 = ROOM_X0 + 0.04, ROOM_X0 + 0.82, ROOM_Y0 + 0.04, ROOM_Y0 + 0.32
    bc.add(rounded_box(cx0, cy0, 0, cx0 + 0.035, cy1, 1.9, 0.01, 1), soft_wood_dark)
    bc.add(rounded_box(cx1 - 0.035, cy0, 0, cx1, cy1, 1.9, 0.01, 1), soft_wood_dark)
    bc.add(box_minmax(cx0, cy0, 0, cx1, cy0 + 0.015, 1.9), wood_dark)
    for k in range(5):
        z = 0.02 + k * 0.46
        bc.add(rounded_box(cx0, cy0, z, cx1, cy1, z + 0.028, 0.008, 1), soft_wood_dark)
        if k < 4:
            w = r.uniform(0.45, 0.72)
            bc.add(book_block(cx0 + 0.04, cy0 + 0.03, z + 0.028, cx0 + 0.04 + w, cy1 - 0.02,
                              z + 0.028 + r.uniform(0.24, 0.32), 1, r.random()), spines)
    bc.build("Bookcase")

    # ---------------------------------------------------------- rug: a wobbly oval rag rug
    rcx, rcy, rrx, rry, rang = 0.4, -0.5, 1.15, 0.85, 0.25
    rn = _wrap_noise(rng(43), 3)
    ca, sa = math.cos(rang), math.sin(rang)
    rv = [Vector((rcx, rcy, 0.004))]
    ruv = [(0.5, 0.5)]
    nr = 40
    for k in range(nr):
        a = 2 * math.pi * k / nr
        w = 1.0 + 0.07 * (rn(k / nr, 0.3) - 0.5) * 2
        lx_, ly_ = math.cos(a) * rrx * w, math.sin(a) * rry * w
        rv.append(Vector((rcx + lx_ * ca - ly_ * sa, rcy + lx_ * sa + ly_ * ca, 0.004)))
        ruv.append((0.5 + 0.5 * math.cos(a) * w, 0.5 + 0.5 * math.sin(a) * w))
    rf = [(0, 1 + k, 1 + (k + 1) % nr) for k in range(nr)]
    solid("Rug", (rv, rf, [(ruv[a], ruv[b], ruv[c]) for a, b, c in rf]), rug_img)

    # ---------------------------------------------------------- laundry basket by the dresser
    lbx, lby = -0.96, -1.97
    lb = MeshBuilder()
    lb.add(lathe([(0.18, 0.0), (0.2, 0.02), (0.22, 0.42), (0.23, 0.45), (0.21, 0.45), (0.2, 0.43)], 12,
                 (lbx, lby, 0.0)), mat("soft_wicker", hexrgb("#b8794a")))
    lb.add(disc(12, 0.2, c=(lbx, lby, 0.03)), mat("wicker_in", hexrgb("#54301f")))
    lb.add(xform(superellipsoid(10, 6, (0.19, 0.17, 0.09), e1=0.8), loc=(lbx, lby, 0.42)), mat("soft_shirt", hexrgb("#4f6e8a")))
    lb.add(xform(superellipsoid(8, 5, (0.05, 0.12, 0.035)), loc=(lbx + 0.16, lby + 0.05, 0.38), rot=(0.3, 0.9, 0.2)),
           mat("soft_shirt2", hexrgb("#8c2030")))
    lb.build("Laundry")

    # ---------------------------------------------------------- a hook by the door, a jacket on it
    coat = MeshBuilder()
    coat.add(box_minmax(ROOM_X1 - 0.04, -0.62, 1.7, ROOM_X1, -0.58, 1.74), brass)
    denim = mat("jacket", hexrgb("#3f5f86"))
    jkx = ROOM_X1 - 0.075
    coat.add(frustum(0.1, 0.42, 0.06, 0.14, 0.14, c=(jkx, -0.6, 1.56)), denim)
    coat.add(frustum(0.1, 0.38, 0.11, 0.42, 0.56, c=(jkx, -0.6, 1.0)), denim)
    coat.add(box_minmax(jkx - 0.06, -0.66, 1.62, jkx - 0.03, -0.54, 1.72), mat("jacket_collar", hexrgb("#2e1a14")))
    for s_ in (-1, 1):
        coat.add(segment((jkx - 0.03, -0.6 + s_ * 0.2, 1.52), (jkx - 0.05, -0.6 + s_ * 0.215, 1.06), 0.045, 0.04, n=5),
                 denim)
    coat.build("Jacket")
