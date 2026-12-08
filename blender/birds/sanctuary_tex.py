"""Texture images for the sanctuary lot (sanctuary.glb), painted with numpy
and Pillow from seeded noise and hand-placed strokes, in the yard's manner
(yard_tex): albedo only, every texture tiles unless it is an atlas.

Each function returns an sRGB uint8 array (rows from the top). Run this file
to write previews to /tmp/sanctuary-tex.
"""

from __future__ import annotations

import math

import numpy as np
from PIL import Image, ImageDraw

from yard_tex import Canvas, bleed, blur, col, fbm, lerp, norm01, sstep, to8, worley

# ---------------------------------------------------------------- ground


def rough_grass(n: int = 512, seed: int = 301) -> np.ndarray:
    """An empty lot's unmown grass from above: tufts of long blades in mixed
    greens and straw, flattened in places, clover and the odd bare patch."""
    r = np.random.default_rng(seed)
    low = norm01(fbm(n, seed, 1.7, hi=10))
    base = lerp(np.array([58, 64, 30.0]), np.array([86, 88, 44.0]), low)
    soil = sstep(0.82, 0.95, norm01(fbm(n, seed + 9, 1.9, hi=8)))
    base = lerp(base, np.array([104, 88, 62.0]), soil * 0.8)
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(base)).resize((n * 2, n * 2))
    cv.d = ImageDraw.Draw(cv.im)
    dry = norm01(blur(r.standard_normal((n, n)), 26))
    greens = [(70, 92, 36), (86, 106, 42), (100, 118, 50), (118, 130, 58), (78, 98, 34), (132, 138, 70)]
    straw = [(168, 150, 96), (184, 166, 110), (150, 132, 84)]
    # tufts: blades fanning from a crown, lying over in one direction
    ntuft = int(n * n * 0.009)
    for k in range(ntuft):
        layer = k / ntuft
        x, y = r.random() * n, r.random() * n
        dv = dry[int(y) % n, int(x) % n]
        if soil[int(y) % n, int(x) % n] > 0.5 and r.random() < 0.85:
            continue
        lean = r.normal(-0.6, 0.5)
        for b in range(int(r.integers(4, 9))):
            a = lean + r.normal(0, 0.75)
            L = r.uniform(7, 19)
            w = r.uniform(0.9, 1.7)
            if r.random() < 0.06 + 0.3 * dv:
                g = straw[int(r.integers(0, len(straw)))]
            else:
                g = greens[int(r.integers(0, len(greens)))]
            kk = 0.62 + 0.5 * layer + r.normal(0, 0.06)
            ca, sa = math.cos(a), math.sin(a)
            bend = r.normal(0, 0.22)
            tip = (x + ca * L - sa * bend * L, y + sa * L + ca * bend * L)
            mid = (x + ca * L * 0.5 - sa * bend * L * 0.3, y + sa * L * 0.5 + ca * bend * L * 0.3)
            nx, ny = -sa * w / 2, ca * w / 2
            cv.poly([(x + nx, y + ny), (mid[0] + nx * 0.7, mid[1] + ny * 0.7), tip, (mid[0] - nx * 0.7, mid[1] - ny * 0.7),
                     (x - nx, y - ny)], col(g, kk, 7, r))
    # clover and plantain rosettes
    for _ in range(int(n * n * 0.0003)):
        x, y = r.random() * n, r.random() * n
        rot = r.random() * 6.28
        if r.random() < 0.6:
            s = r.uniform(2.0, 3.0)
            g = col((84, 118, 50), r.uniform(0.85, 1.1))
            for i in range(3):
                aa = rot + i * 2.09
                cv.ellipse(x + math.cos(aa) * s, y + math.sin(aa) * s, s, s * 0.85, g, aa, 8)
        else:
            for i in range(6):
                aa = rot + i * 1.047
                cv.ellipse(x + math.cos(aa) * 4, y + math.sin(aa) * 4, 5, 2.2, col((72, 104, 44), r.uniform(0.85, 1.15)), aa, 10)
    # a few dandelion and clover flowers
    for _ in range(int(n * n * 0.00012)):
        x, y = r.random() * n, r.random() * n
        c = (232, 196, 40) if r.random() < 0.6 else (236, 232, 220)
        cv.ellipse(x, y, 1.8, 1.8, c, 0, 8)
    return cv.result()


def wildflowers(n: int = 512, seed: int = 311) -> np.ndarray:
    """A sown wildflower meadow in early summer from above: dense grass and
    leaves, drifts of coneflower, black-eyed Susan, yarrow and blue vervain."""
    r = np.random.default_rng(seed)
    base = lerp(np.array([44, 58, 26.0]), np.array([70, 84, 36.0]), norm01(fbm(n, seed, 1.5, hi=12)))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(base)).resize((n * 2, n * 2))
    cv.d = ImageDraw.Draw(cv.im)
    greens = [(66, 92, 38), (82, 108, 44), (96, 122, 52), (58, 80, 32), (110, 128, 60)]
    for k in range(int(n * n * 0.03)):
        x, y = r.random() * n, r.random() * n
        a = r.random() * 6.28
        L = r.uniform(5, 12)
        g = col(greens[int(r.integers(0, len(greens)))], 0.7 + 0.5 * r.random(), 6, r)
        ca, sa = math.cos(a), math.sin(a)
        cv.poly([(x, y), (x + ca * L - sa * 1.2, y + sa * L + ca * 1.2), (x + ca * L * 1.05, y + sa * L * 1.05)], g)
    # drifts: each species gathers in soft patches
    kinds = [((196, 78, 142), (236, 140, 186), 3.4, 0.0016),    # purple coneflower
             ((236, 178, 28), (250, 214, 70), 2.8, 0.0018),     # black-eyed Susan
             ((238, 234, 222), (250, 248, 240), 1.4, 0.0022),   # yarrow (flat white heads)
             ((96, 88, 178), (130, 122, 210), 1.2, 0.0016),     # blue vervain spikes
             ((226, 104, 40), (246, 140, 70), 2.2, 0.0007)]     # butterfly weed
    for i, (dark, light, s, dens) in enumerate(kinds):
        drift = norm01(blur(r.standard_normal((n, n)), 22))
        for _ in range(int(n * n * dens)):
            x, y = r.random() * n, r.random() * n
            if drift[int(y) % n, int(x) % n] < 0.45 + 0.1 * r.random():
                continue
            if i == 1:  # black-eyed Susan: gold rays, a dark eye
                cv.ellipse(x, y, s * 1.2, s * 1.2, col(light, r.uniform(0.9, 1.05)), 0, 10)
                cv.ellipse(x, y, s * 0.42, s * 0.42, (54, 34, 20), 0, 8)
            elif i == 0:
                cv.ellipse(x, y, s, s, col(dark, r.uniform(0.88, 1.08)), 0, 10)
                cv.ellipse(x, y, s * 0.45, s * 0.45, (122, 70, 30), 0, 8)
            elif i == 3:
                a = r.random() * 6.28
                cv.line([(x, y), (x + math.cos(a) * 5, y + math.sin(a) * 5)], col(dark, r.uniform(0.9, 1.15)), s * 1.4)
            else:
                for j in range(5):
                    cv.ellipse(x + r.normal(0, s), y + r.normal(0, s), s, s, col(light if j % 2 else dark, r.uniform(0.92, 1.05)), 0, 6)
    return cv.result()


def gravel(n: int = 512, seed: int = 321) -> np.ndarray:
    """A crushed-stone path, compacted: angular chips in warm greys and buff
    over fines, lighter where feet have worn it."""
    r = np.random.default_rng(seed)
    fines = lerp(np.array([138, 128, 112.0]), np.array([170, 160, 142.0]), norm01(fbm(n, seed, 1.4, hi=16)))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(fines)).resize((n * 2, n * 2))
    cv.d = ImageDraw.Draw(cv.im)
    tones = [(124, 120, 114), (150, 144, 134), (176, 168, 152), (196, 186, 166), (112, 104, 96), (162, 146, 122), (138, 120, 98)]
    for k in range(int(n * n * 0.045)):
        x, y = r.random() * n, r.random() * n
        s = r.uniform(2.4, 5.6)
        m = int(r.integers(4, 7))
        a0 = r.random() * 6.28
        pts = []
        for i in range(m):
            a = a0 + 2 * math.pi * i / m + r.normal(0, 0.25)
            rr = s * r.uniform(0.6, 1.1)
            pts.append((x + math.cos(a) * rr, y + math.sin(a) * rr * 0.85))
        g = col(tones[int(r.integers(0, len(tones)))], 0.82 + 0.3 * r.random(), 5, r)
        # a shadow on the lower right, the stone, a lit facet
        cv.poly([(px + 0.8, py + 0.9) for px, py in pts], col(g, 0.55))
        cv.poly(pts, g)
        cv.poly([pts[0], pts[1], (x, y)], col(g, 1.16))
    return cv.result()


def asphalt(n: int = 256, seed: int = 331) -> np.ndarray:
    """An old residential street: grey-black asphalt, pale aggregate, a few
    sealed cracks."""
    r = np.random.default_rng(seed)
    c = lerp(np.array([62, 62, 64.0]), np.array([84, 84, 84.0]), norm01(fbm(n, seed, 1.2)))
    sp = r.random((n, n))
    c = np.where((sp > 0.97)[..., None], np.minimum(c * 1.6, 255), c)
    c = np.where((sp < 0.02)[..., None], c * 0.7, c)
    img = Image.fromarray(to8(c))
    d = ImageDraw.Draw(img)
    for _ in range(3):
        x, y = r.random() * n, r.random() * n
        pts = [(x, y)]
        a = r.random() * 6.28
        for k in range(12):
            a += r.normal(0, 0.5)
            x += math.cos(a) * 9
            y += math.sin(a) * 9
            pts.append((x, y))
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                d.line([(px + ox, py + oy) for px, py in pts], fill=(44, 44, 46), width=2)
    return np.asarray(img).copy()


def soil(n: int = 256, seed: int = 341) -> np.ndarray:
    """Freshly dug subsoil: brown clods and crumbs with pale stones."""
    r = np.random.default_rng(seed)
    c = lerp(np.array([84, 62, 42.0]), np.array([122, 94, 64.0]), norm01(fbm(n, seed, 1.5)))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(c)).resize((n * 2, n * 2))
    cv.d = ImageDraw.Draw(cv.im)
    for k in range(int(n * n * 0.03)):
        x, y = r.random() * n, r.random() * n
        s = r.uniform(1.0, 3.5)
        g = col((112, 84, 58), r.uniform(0.82, 1.15), 5, r)
        cv.ellipse(x + 0.6, y + 0.8, s, s * 0.8, col(g, 0.75), r.random() * 3, 8)
        cv.ellipse(x, y, s, s * 0.8, g, r.random() * 3, 8)
    for k in range(int(n * n * 0.0015)):
        x, y = r.random() * n, r.random() * n
        cv.ellipse(x, y, 1.6, 1.2, col((176, 168, 150), r.uniform(0.85, 1.1)), 0, 6)
    return cv.result()


def water(n: int = 256, seed: int = 351) -> np.ndarray:
    """A small pond from above: dark olive-brown water, the sky's pale light
    in soft streaks, a little duckweed."""
    r = np.random.default_rng(seed)
    deep = norm01(fbm(n, seed, 1.8, hi=6))
    c = lerp(np.array([34, 46, 40.0]), np.array([58, 74, 64.0]), deep)
    sky = sstep(0.6, 1.8, fbm(n, seed + 1, 1.4, sx=1.0, sy=5.0))
    c = lerp(c, np.array([128, 146, 150.0]), sky * 0.45)
    duck = sstep(1.4, 2.1, fbm(n, seed + 2, 1.2, lo=2) + 0.5 * fbm(n, seed + 3, 0.4, lo=20))
    c = lerp(c, np.array([104, 132, 48.0]), duck * 0.85)
    return to8(c)


# ---------------------------------------------------------------- walls and roofs


def lap_siding(n: int = 256, seed: int = 361, paint=(196, 188, 164)) -> np.ndarray:
    """Painted clapboard of the player's house: eight courses a tile, each
    lap's lower edge in shadow."""
    yy, xx = np.mgrid[0:n, 0:n] / n
    g = fbm(n, seed, 1.2, sx=8.0, sy=1.0)
    c = lerp(np.array(paint) * 0.92, np.array(paint) * 1.04, np.clip(0.5 + 0.25 * g, 0, 1))
    ry = (yy * 8) % 1.0
    c = c * (1 - 0.32 * sstep(0.88, 1.0, ry) + 0.05 * sstep(0.2, 0.0, ry))[..., None]
    return to8(c)


def board_batten(n: int = 256, seed: int = 371, stain=(150, 104, 66)) -> np.ndarray:
    """Stained cedar board-and-batten: wide boards with the grain running up,
    narrow battens over every joint (four boards a tile)."""
    from yard_tex import wood
    w = wood(n, seed, weathered=False, lines=14).astype(np.float64)
    tint = np.array(stain, np.float64) / np.array([198, 126, 58.0])
    c = w * tint
    yy, xx = np.mgrid[0:n, 0:n] / n
    bx = (xx * 4) % 1.0
    d = np.minimum(bx, 1 - bx)
    batten = sstep(0.07, 0.05, d)
    edge = sstep(0.085, 0.07, d) * (1 - batten)
    c = c * (1 + 0.1 * batten - 0.4 * edge)[..., None]
    return to8(c)


def metal_roof(n: int = 256, seed: int = 381) -> np.ndarray:
    """Standing-seam metal roofing (neutral; the material tints it): flat
    pans, raised seams every quarter tile, a soft sheen down each pan."""
    yy, xx = np.mgrid[0:n, 0:n] / n
    px = (xx * 4) % 1.0
    d = np.minimum(px, 1 - px)
    seam = sstep(0.035, 0.012, d)
    sheen = 0.9 + 0.12 * np.sin(px * math.pi) + 0.03 * fbm(n, seed, 1.4, sx=1.0, sy=6.0)
    c = np.full((n, n, 3), 170.0) * sheen[..., None]
    c = c * (1 + 0.25 * seam - 0.3 * sstep(0.05, 0.035, d) * (1 - seam))[..., None]
    return to8(c)


def concrete_slab(n: int = 256, seed: int = 391) -> np.ndarray:
    """A new poured slab or a sidewalk: pale, even, a few trowel marks."""
    r = np.random.default_rng(seed)
    c = lerp(np.array([170, 168, 160.0]), np.array([196, 194, 186.0]), norm01(fbm(n, seed, 1.1)))
    sp = r.random((n, n))
    c = np.where((sp > 0.99)[..., None], c * 0.8, c)
    sw = sstep(0.8, 1.6, fbm(n, seed + 1, 1.0, sx=6.0, sy=1.0))
    c = lerp(c, np.array([150, 148, 140.0]), sw * 0.3)
    return to8(c)


def canopy(n: int = 256, seed: int = 401) -> np.ndarray:
    """A tree's crown from above and the side: leaf clusters lit on their
    upper faces, dark gaps between (tinted per tree by its material)."""
    r = np.random.default_rng(seed)
    clump = norm01(fbm(n, seed + 3, 1.6, lo=2, hi=8))
    cv = Canvas(n, n, (20, 30, 14), ss=2)
    pal = [(60, 88, 34), (74, 102, 40), (88, 116, 48), (102, 128, 54), (52, 78, 30)]
    count = int(n * n * 0.03)
    for k in range(count):
        layer = k / count
        x, y = r.random() * n, r.random() * n
        cl = clump[int(y) % n, int(x) % n]
        if layer > 0.25 and cl < 0.2 + 0.55 * (layer - 0.25):
            continue
        a = r.random() * 6.28
        L = r.uniform(5, 9)
        g = pal[int(r.integers(0, len(pal)))]
        kk = 0.5 + 0.75 * layer ** 0.8 + 0.2 * (cl - 0.5)
        ca, sa = math.cos(a), math.sin(a)
        cv.poly([(x, y), (x + ca * L * 0.5 - sa * L * 0.22, y + sa * L * 0.5 + ca * L * 0.22), (x + ca * L, y + sa * L),
                 (x + ca * L * 0.5 + sa * L * 0.22, y + sa * L * 0.5 - ca * L * 0.22)], col(g, kk, 6, r))
    return cv.result()


# ---------------------------------------------------------------- cutout plants


# atlas cells: name -> (u0, v0, u1, v1) in texture space (v up)
PLANT_CELLS = {
    "flowers": (0.0, 0.5, 0.5, 1.0),
    "grass": (0.5, 0.5, 1.0, 1.0),
    "reeds": (0.0, 0.0, 0.5, 0.5),
    "scrub": (0.5, 0.0, 1.0, 0.5),
}


def plants(n: int = 512, seed: int = 411) -> np.ndarray:
    """RGBA atlas of upright cutout clumps, each standing on its cell's
    bottom edge: wildflowers, tall grass, cattails and reeds, a scrubby
    shrub (dogwood and sumac at a field's edge)."""
    r = np.random.default_rng(seed)
    h = n // 2
    cv = Canvas(n, n, (0, 0, 0, 0), ss=2, mode="RGBA", wrap=False)

    def blade(x0, y0, L, a, w, c):
        ca, sa = math.cos(a), math.sin(a)
        bend = r.normal(0, 0.12)
        tip = (x0 + ca * L - sa * bend * L, y0 + sa * L + ca * bend * L)
        mid = (x0 + ca * L * 0.5 - sa * bend * L * 0.25, y0 + sa * L * 0.5 + ca * bend * L * 0.25)
        nx, ny = -sa * w / 2, ca * w / 2
        cv.poly([(x0 + nx, y0 + ny), (mid[0] + nx * 0.7, mid[1] + ny * 0.7), tip, (mid[0] - nx * 0.7, mid[1] - ny * 0.7),
                 (x0 - nx, y0 - ny)], (*c, 255))
        return tip

    # wildflowers: leafy stems, flower heads near the top
    ox, oy = 0, 0
    for k in range(110):
        x = ox + h * 0.5 + r.normal(0, h * 0.14)
        L = h * r.uniform(0.45, 0.92)
        a = -math.pi / 2 + r.normal(0, 0.18)
        blade(x, oy + h, L, a, r.uniform(2, 4), col((84, 122, 46), r.uniform(0.8, 1.2)))
    # asters, black-eyed Susans, daisies and yarrow, bergamot, a few coneflowers
    heads = [((206, 78, 150), 9.0), ((244, 190, 30), 9.0), ((244, 190, 30), 9.0), ((244, 240, 228), 7.5), ((244, 240, 228), 7.5),
             ((120, 106, 204), 6.5), ((120, 106, 204), 6.5), ((236, 112, 40), 7.0)]
    for k in range(115):
        x = ox + h * 0.5 + r.normal(0, h * 0.16)
        y = oy + h * (1 - r.uniform(0.45, 0.95))
        c, s = heads[int(r.integers(0, len(heads)))]
        cv.line([(x, y), (x + r.normal(0, 3), oy + h)], (70, 96, 40, 255), 1.5)
        cv.ellipse(x, y, s, s * 0.75, (*col(c, r.uniform(0.9, 1.06)), 255), 0, 10)
        if c[0] == 240 and c[1] == 186:
            cv.ellipse(x, y - 1, s * 0.35, s * 0.35, (50, 32, 20, 255), 0, 8)
        if c[0] == 200:
            cv.ellipse(x, y - 1.5, s * 0.4, s * 0.4, (130, 74, 34, 255), 0, 8)
    # tall grass: a fountain of blades, seed heads
    ox, oy = h, 0
    for k in range(120):
        x = ox + h * 0.5 + r.normal(0, h * 0.06)
        L = h * r.uniform(0.5, 0.95)
        a = -math.pi / 2 + r.normal(0, 0.32)
        c = (132, 136, 70) if r.random() < 0.3 else (86, 110, 46)
        tip = blade(x, oy + h, L, a, r.uniform(2.5, 4.5), col(c, r.uniform(0.75, 1.2)))
        if r.random() < 0.2:
            cv.ellipse(tip[0], tip[1] + 6, 2.2, 8, (176, 156, 104, 255), a + math.pi / 2, 8)
    # cattails and reeds
    ox, oy = 0, h
    for k in range(80):
        x = ox + h * 0.5 + r.normal(0, h * 0.15)
        L = h * r.uniform(0.55, 0.98)
        a = -math.pi / 2 + r.normal(0, 0.1)
        blade(x, oy + h, L, a, r.uniform(3, 6), col((96, 118, 52), r.uniform(0.75, 1.2)))
    for k in range(14):
        x = ox + h * 0.5 + r.normal(0, h * 0.13)
        top = oy + h * (1 - r.uniform(0.62, 0.9))
        cv.line([(x, oy + h), (x, top)], (88, 104, 50, 255), 2)
        cv.ellipse(x, top + 14, 4.5, 14, (92, 60, 34, 255), 0, 12)
        cv.line([(x, top), (x, top - 10)], (110, 104, 70, 255), 1.4)
    # scrub: twiggy stems, rounded leaf masses
    ox, oy = h, h
    for k in range(9):
        x = ox + h * 0.5 + r.normal(0, h * 0.08)
        a = -math.pi / 2 + r.normal(0, 0.35)
        L = h * r.uniform(0.4, 0.8)
        cv.line([(x, oy + h), (x + math.cos(a) * L, oy + h + math.sin(a) * L)], (96, 62, 52, 255), 3)
    for k in range(900):
        a = r.uniform(0, 2 * math.pi)
        q = math.sqrt(r.random())
        x = ox + h * 0.5 + math.cos(a) * h * 0.42 * q
        y = oy + h * 0.5 + math.sin(a) * h * 0.38 * q - h * 0.02
        lit = 0.55 - 0.35 * (y - oy - h * 0.5) / (h * 0.4) * -1 * -1 + r.normal(0, 0.15)
        lit = 0.5 - 0.3 * ((y - oy - h * 0.5) / (h * 0.4)) + r.normal(0, 0.15)
        c = col((70, 98, 40), 0.6 + 0.6 * max(0.0, min(1.0, lit)))
        cv.ellipse(x, y, 5, 3, (*c, 255), r.uniform(0, 3), 6)
    return bleed(cv.result())


# ---------------------------------------------------------------- pictures and signs


def photos(n: int = 256, seed: int = 421) -> np.ndarray:
    """Six framed bird photos for the Hall of Birds' panels (2 rows x 3),
    each a soft background with a perched bird: cardinal, bluebird,
    goldfinch, chickadee, painted bunting, nuthatch."""
    r = np.random.default_rng(seed)
    cw, ch = n // 3, n // 2
    out = np.zeros((n, n, 3), np.uint8)
    birds = [((178, 34, 30), (60, 40, 30), (168, 178, 120)), ((70, 110, 190), (196, 120, 70), (170, 190, 200)),
             ((236, 200, 40), (30, 30, 30), (150, 170, 110)), ((150, 150, 146), (24, 24, 24), (200, 196, 180)),
             ((60, 90, 190), (200, 40, 40), (130, 160, 100)), ((110, 124, 150), (220, 210, 196), (170, 150, 120))]
    for i, (body, accent, bg) in enumerate(birds):
        gx, gy = (i % 3) * cw, (i // 3) * ch
        yy, xx = np.mgrid[0:ch, 0:cw] / max(cw, ch)
        b = lerp(np.array(bg, np.float64) * 0.85, np.array(bg, np.float64) * 1.1, norm01(blur(r.standard_normal((ch, cw)), 10)))
        img = Image.fromarray(to8(b))
        d = ImageDraw.Draw(img)
        # a branch, then the bird on it
        by = ch * 0.68
        d.line([(0, by + 6), (cw, by - 4)], fill=(80, 60, 44), width=5)
        cx, cy = cw * 0.5, ch * 0.5
        d.ellipse([cx - 16, cy - 12, cx + 14, cy + 14], fill=body)
        d.ellipse([cx + 4, cy - 22, cx + 22, cy - 4], fill=body)
        d.polygon([(cx - 14, cy + 4), (cx - 34, cy + 22), (cx - 26, cy + 24), (cx - 8, cy + 10)], fill=body)
        d.polygon([(cx + 21, cy - 15), (cx + 30, cy - 12), (cx + 21, cy - 9)], fill=accent)
        if i in (0, 2, 3):
            d.ellipse([cx + 6, cy - 20, cx + 16, cy - 8], fill=accent)  # mask or cap
        d.ellipse([cx + 14, cy - 17, cx + 17, cy - 14], fill=(10, 10, 10))
        if i == 1 or i == 4:
            d.ellipse([cx - 4, cy - 2, cx + 14, cy + 14], fill=accent)  # breast
        out[gy:gy + ch, gx:gx + cw] = np.asarray(img.filter(__import__("PIL.ImageFilter", fromlist=["x"]).GaussianBlur(0.8)))
    return out


# a hand-made stroke alphabet for routed and painted signs: each letter is
# polylines in a box 0..0.62 wide, 0..1 tall (y down)
def _arc(cx, cy, rx, ry, a0, a1, k=8):
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / k)), cy + ry * math.sin(math.radians(a0 + (a1 - a0) * i / k)))
            for i in range(k + 1)]


GLYPHS = {
    "A": [[(0, 1), (0.31, 0), (0.62, 1)], [(0.12, 0.62), (0.5, 0.62)]],
    "B": [[(0, 0), (0, 1)], [(0, 0)] + _arc(0.3, 0.25, 0.26, 0.25, -90, 90) + [(0, 0.5)], [(0, 0.5)] + _arc(0.32, 0.75, 0.3, 0.25, -90, 90) + [(0, 1)]],
    "C": [_arc(0.34, 0.5, 0.32, 0.5, -40, -320, 12)],
    "D": [[(0, 0), (0, 1)], [(0, 0)] + _arc(0.2, 0.5, 0.42, 0.5, -90, 90, 10) + [(0, 1)]],
    "E": [[(0.6, 0), (0, 0), (0, 1), (0.6, 1)], [(0, 0.5), (0.45, 0.5)]],
    "F": [[(0.6, 0), (0, 0), (0, 1)], [(0, 0.5), (0.45, 0.5)]],
    "G": [_arc(0.34, 0.5, 0.32, 0.5, -40, -360, 12) + [(0.66, 0.5), (0.4, 0.5)]],
    "H": [[(0, 0), (0, 1)], [(0.6, 0), (0.6, 1)], [(0, 0.5), (0.6, 0.5)]],
    "I": [[(0.3, 0), (0.3, 1)]],
    "L": [[(0, 0), (0, 1), (0.56, 1)]],
    "M": [[(0, 1), (0, 0), (0.31, 0.6), (0.62, 0), (0.62, 1)]],
    "N": [[(0, 1), (0, 0), (0.6, 1), (0.6, 0)]],
    "O": [_arc(0.31, 0.5, 0.31, 0.5, 0, 360, 14)],
    "P": [[(0, 1), (0, 0)] + _arc(0.28, 0.27, 0.3, 0.27, -90, 90) + [(0, 0.54)]],
    "R": [[(0, 1), (0, 0)] + _arc(0.28, 0.27, 0.3, 0.27, -90, 90) + [(0, 0.54)], [(0.24, 0.54), (0.6, 1)]],
    "S": [_arc(0.31, 0.25, 0.29, 0.25, -20, -270, 8) + _arc(0.31, 0.75, 0.29, 0.25, -90, 160, 8)],
    "T": [[(0, 0), (0.62, 0)], [(0.31, 0), (0.31, 1)]],
    "U": [[(0, 0), (0, 0.66)] + _arc(0.3, 0.68, 0.3, 0.32, 180, 0, 8) + [(0.6, 0)]],
    "W": [[(0, 0), (0.16, 1), (0.31, 0.4), (0.46, 1), (0.62, 0)]],
    "Y": [[(0, 0), (0.31, 0.5), (0.62, 0)], [(0.31, 0.5), (0.31, 1)]],
    "K": [[(0, 0), (0, 1)], [(0.58, 0), (0, 0.6)], [(0.2, 0.45), (0.6, 1)]],
}


def lettering(d: ImageDraw.ImageDraw, text: str, x: float, y: float, hgt: float, fill, width: float,
              shadow=None) -> float:
    """Draw `text` in the stroke alphabet with its top-left at (x, y); returns the width."""
    adv = hgt * 0.84
    sp = hgt * 0.5
    cx = x
    for chr_ in text:
        if chr_ == " ":
            cx += sp
            continue
        for line in GLYPHS.get(chr_, []):
            pts = [(cx + px * hgt, y + py * hgt) for px, py in line]
            if shadow is not None:
                d.line([(px + width * 0.45, py + width * 0.45) for px, py in pts], fill=shadow, width=int(width), joint="curve")
            d.line(pts, fill=fill, width=int(width), joint="curve")
        cx += adv
    return cx - x - (adv - hgt * 0.62)


def text_width(text: str, hgt: float) -> float:
    w = 0.0
    for chr_ in text:
        w += hgt * 0.5 if chr_ == " " else hgt * 0.84
    return w - hgt * 0.22


# signs: name -> (row of the atlas, text, board colour, letter colour)
SIGNS = [
    ("woods", "WOODS TRAIL", (150, 104, 62), (58, 38, 24)),     # routed into stained cedar
    ("hall", "HALL OF BIRDS", (226, 220, 204), (52, 70, 52)),
    ("shop", "GIFT SHOP", (60, 84, 64), (236, 228, 204)),
    ("center", "NATURE CENTER", (126, 88, 56), (236, 226, 196)),
    ("banding", "BANDING STATION", (214, 208, 190), (46, 46, 44)),
    ("bus", "BUS", (64, 64, 66), (236, 196, 40)),
    ("cam", "BIRD CAM", (232, 230, 222), (40, 40, 40)),
    ("spare", "", (150, 104, 62), (58, 38, 24)),
]


def signs(w: int = 512, rows: int = 8, seed: int = 431) -> np.ndarray:
    """Every sign board in one atlas, one per row (SIGNS order), each with
    a little wood grain and its lettering centred."""
    from yard_tex import wood
    r = np.random.default_rng(seed)
    rh = w // rows * 1  # rows of w/8 px
    grain = wood(w, seed, weathered=False, lines=10).astype(np.float64)
    grain = np.rot90(grain).copy()
    out = np.zeros((rh * rows, w, 3), np.uint8)
    for i, (_, text, board, ink) in enumerate(SIGNS):
        g = grain[i * rh:(i + 1) * rh] / np.array([198, 126, 58.0])
        b = np.clip(np.array(board, np.float64) * (0.82 + 0.18 * g.mean(-1, keepdims=True)), 0, 255)
        img = Image.fromarray(to8(b))
        d = ImageDraw.Draw(img, "RGB")
        img2 = img.resize((w * 2, rh * 2))
        d = ImageDraw.Draw(img2)
        if text:
            hgt = rh * 2 * 0.52
            tw = text_width(text, hgt)
            if tw > w * 2 * 0.9:
                hgt *= w * 2 * 0.9 / tw
                tw = text_width(text, hgt)
            shadow = tuple(int(c * 0.6) for c in board) if i == 0 else None
            lettering(d, text, (w * 2 - tw) / 2, (rh * 2 - hgt) / 2, hgt, ink, max(3, hgt * 0.14), shadow)
        # a painted border on the painted boards
        if i in (1, 2, 4, 6):
            d.rectangle([6, 6, w * 2 - 7, rh * 2 - 7], outline=ink, width=4)
        out[i * rh:(i + 1) * rh] = np.asarray(img2.resize((w, rh), Image.LANCZOS))
    return out


def sign_uv(name: str, rows: int = 8):
    """(u0, v0, u1, v1) of a sign's row in the atlas (v up)."""
    i = [s[0] for s in SIGNS].index(name)
    return (0.0, 1 - (i + 1) / rows, 1.0, 1 - i / rows)


def stripes(n: int = 64, a=(46, 96, 70), b=(232, 226, 204)) -> np.ndarray:
    """An awning's canvas stripes (four a tile), along the image's width."""
    yy, xx = np.mgrid[0:n, 0:n] / n
    t = ((xx * 4) % 1.0) < 0.5
    c = np.where(t[..., None], np.array(a, np.float64), np.array(b, np.float64))
    c = c * (0.94 + 0.06 * fbm(n, 5, 1.2, sx=1.0, sy=4.0))[..., None]
    return to8(c)


def solar(n: int = 64) -> np.ndarray:
    """A small solar panel: blue-black cells in a 4 x 6 grid, silver bus lines."""
    yy, xx = np.mgrid[0:n, 0:n] / n
    gx = (xx * 4) % 1.0
    gy = (yy * 6) % 1.0
    gap = (np.minimum(gx, 1 - gx) < 0.04) | (np.minimum(gy, 1 - gy) < 0.05)
    c = np.where(gap[..., None], np.array([170, 176, 184.0]), np.array([30, 40, 70.0]))
    c = c + (12 * np.sin(yy * 30))[..., None] * (~gap)[..., None]
    return to8(c)


def mist_net(n: int = 128) -> np.ndarray:
    """A mist net's black nylon: a fine diamond mesh, a little slack, and the
    taut shelf strings across it (RGBA, alpha cut)."""
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float64)
    p = n / 16
    a = ((xx + yy) % p) / p
    b = ((xx - yy) % p) / p
    mesh = (np.minimum(a, 1 - a) < 0.09) | (np.minimum(b, 1 - b) < 0.09)
    shelf = np.abs((yy % (n / 2)) - 1) < 1.2
    alpha = (mesh | shelf).astype(np.float64)
    out = np.zeros((n, n, 4), np.uint8)
    out[..., :3] = np.where(shelf[..., None], 40, 26)
    out[..., 3] = to8(alpha * 255)
    return bleed(out)


if __name__ == "__main__":
    import os
    import sys
    out = "/tmp/sanctuary-tex"
    os.makedirs(out, exist_ok=True)
    fns = {"rough_grass": rough_grass, "wildflowers": wildflowers, "gravel": gravel, "asphalt": asphalt, "soil": soil,
           "water": water, "lap_siding": lap_siding, "board_batten": board_batten, "metal_roof": metal_roof,
           "slab": concrete_slab, "canopy": canopy, "plants": plants, "photos": photos, "signs": signs,
           "stripes": stripes, "solar": solar, "mist_net": mist_net}
    for k in (sys.argv[1:] or list(fns)):
        a = fns[k]()
        Image.fromarray(a).save(f"{out}/{k}.png")
        print(k, a.shape)
