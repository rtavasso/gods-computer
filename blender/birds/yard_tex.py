"""Texture images for the yard and its bought items, painted with numpy and
Pillow from seeded noise and hand-placed strokes. Every texture tiles (all
noise is periodic and strokes wrap round the edges) unless it is an atlas.

Each function returns an sRGB uint8 array (rows from the top). Albedo only:
no baked light, though crevices carry a little occlusion, as photographed
surfaces do. Run this file to write previews to /tmp/yard-tex.
"""

from __future__ import annotations

import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# ---------------------------------------------------------------- noise


def fbm(n: int, seed: int, p: float = 1.1, sx: float = 1.0, sy: float = 1.0, lo: float = 1.0,
        hi: float | None = None, m: int | None = None) -> np.ndarray:
    """Periodic fractal noise (n rows x m cols) by spectral synthesis: zero
    mean, unit spread. Amplitude falls as f^-p. Frequencies are scaled by
    (sx, sy) first, so a big sy damps variation along y: features stretch
    vertically (along the image's height)."""
    m = m or n
    r = np.random.default_rng(seed)
    w = r.standard_normal((n, m))
    F = np.fft.fft2(w)
    fy = np.fft.fftfreq(n)[:, None] * n
    fx = np.fft.fftfreq(m)[None, :] * m
    f = np.sqrt((fx * sx) ** 2 + (fy * sy) ** 2)
    f[0, 0] = 1.0
    amp = f ** (-p)
    amp[f < lo] = 0.0
    if hi is not None:
        amp *= np.exp(-(f / hi) ** 2)
    amp[0, 0] = 0.0
    out = np.real(np.fft.ifft2(F * amp))
    out -= out.mean()
    out /= out.std() + 1e-9
    return out


def blur(a: np.ndarray, sigma: float) -> np.ndarray:
    """Periodic Gaussian blur of a 2D (or HxWxC) array."""
    if sigma <= 0:
        return a
    n, m = a.shape[:2]
    fy = np.fft.fftfreq(n)[:, None]
    fx = np.fft.fftfreq(m)[None, :]
    g = np.exp(-2 * (math.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))
    if a.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(a[..., c]) * g)) for c in range(a.shape[2])], -1)


def worley(n: int, seed: int, count: int, stretch=(1.0, 1.0), m: int | None = None):
    """Periodic cellular noise: distances to the nearest and second nearest
    of `count` random points (in pixels, after dividing x, y by stretch)."""
    m = m or n
    r = np.random.default_rng(seed)
    px = r.random(count) * m
    py = r.random(count) * n
    f1 = np.full((n, m), 1e9)
    f2 = np.full((n, m), 1e9)
    idx = np.zeros((n, m), np.int32)
    xs = np.arange(m)[None, :, None]
    for y0 in range(0, n, 32):
        ys = np.arange(y0, min(n, y0 + 32))[:, None, None]
        dx = np.abs(xs - px[None, None, :])
        dx = np.minimum(dx, m - dx) / stretch[0]
        dy = np.abs(ys - py[None, None, :])
        dy = np.minimum(dy, n - dy) / stretch[1]
        d = np.sqrt(dx * dx + dy * dy)
        part = np.partition(d, 1, axis=2)
        f1[y0:y0 + 32] = part[..., 0]
        f2[y0:y0 + 32] = part[..., 1]
        idx[y0:y0 + 32] = np.argmin(d, axis=2)
    return f1, f2, idx


def sstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    a = np.asarray(a, np.float64)
    b = np.asarray(b, np.float64)
    t = np.asarray(t, np.float64)
    if t.ndim == 2:
        t = t[..., None]
    return a + (b - a) * t


def to8(a: np.ndarray) -> np.ndarray:
    return np.clip(np.round(a), 0, 255).astype(np.uint8)


def norm01(a: np.ndarray) -> np.ndarray:
    lo, hi = np.percentile(a, 1), np.percentile(a, 99)
    return np.clip((a - lo) / (hi - lo + 1e-9), 0, 1)


# ---------------------------------------------------------------- drawing with wrap


class Canvas:
    """A Pillow canvas drawn at `ss` times the size and shrunk at the end, so
    strokes are smooth. With wrap, shapes near an edge are drawn again on
    the far side so the image tiles."""

    def __init__(self, w: int, h: int, bg, ss: int = 2, mode: str = "RGB", wrap: bool = True):
        self.w, self.h, self.ss, self.wrap = w, h, ss, wrap
        self.im = Image.new(mode, (w * ss, h * ss), bg)
        self.d = ImageDraw.Draw(self.im)

    def _offsets(self, pts):
        if not self.wrap:
            return [(0, 0)]
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        ox = [0]
        oy = [0]
        if min(xs) < 0:
            ox.append(self.w)
        if max(xs) > self.w:
            ox.append(-self.w)
        if min(ys) < 0:
            oy.append(self.h)
        if max(ys) > self.h:
            oy.append(-self.h)
        return [(a, b) for a in ox for b in oy]

    def poly(self, pts, fill):
        s = self.ss
        for ox, oy in self._offsets(pts):
            self.d.polygon([((x + ox) * s, (y + oy) * s) for x, y in pts], fill=fill)

    def line(self, pts, fill, width: float):
        s = self.ss
        for ox, oy in self._offsets(pts):
            self.d.line([((x + ox) * s, (y + oy) * s) for x, y in pts], fill=fill, width=max(1, int(round(width * s))))

    def ellipse(self, cx, cy, rx, ry, fill, ang: float = 0.0, seg: int = 12):
        pts = [(cx + math.cos(t) * rx * math.cos(ang) - math.sin(t) * ry * math.sin(ang),
                cy + math.cos(t) * rx * math.sin(ang) + math.sin(t) * ry * math.cos(ang))
               for t in (2 * math.pi * k / seg for k in range(seg))]
        self.poly(pts, fill)

    def result(self) -> np.ndarray:
        return np.asarray(self.im.resize((self.w, self.h), Image.LANCZOS)).copy()


def col(c, k: float = 1.0, jitter=None, r=None):
    """An (r, g, b) tuple scaled by k with optional per-channel jitter."""
    out = []
    for i, v in enumerate(c):
        j = 0.0
        if jitter is not None and r is not None:
            j = r.normal(0, jitter)
        out.append(int(max(0, min(255, v * k + j))))
    return tuple(out)


def bleed(rgba: np.ndarray, rounds: int = 6) -> np.ndarray:
    """Fill the colour of transparent pixels from their opaque neighbours, so
    mipmaps and filtering don't pull dark fringes into a cutout."""
    a = rgba[..., 3:4].astype(np.float64) / 255
    rgb = rgba[..., :3].astype(np.float64) * a
    w = a.copy()
    acc_rgb, acc_w = rgb.copy(), w.copy()
    for k in range(rounds):
        s = 2.0 ** k
        acc_rgb = acc_rgb + blur(rgb, s) * (1 - np.clip(acc_w, 0, 1))
        acc_w = acc_w + blur(w, s) * (1 - np.clip(acc_w, 0, 1))
    fill = acc_rgb / np.maximum(acc_w, 1e-6)
    out = rgba.copy()
    hard = rgba[..., 3] < 8
    out[..., :3][hard] = to8(fill)[hard]
    return out


# ---------------------------------------------------------------- bark


def bark(n: int = 512, seed: int = 11, tone=(1.0, 1.0, 1.0), lichen: float = 1.0) -> np.ndarray:
    """Grey-brown bark of a small fruit tree: scaly plates split by long
    fissures, pale lichen patches. Fissures run along the image's height
    (the length of a branch)."""
    base = fbm(n, seed, 1.0, sx=1.0, sy=3.0)
    fine = fbm(n, seed + 1, 0.6, sx=1.0, sy=2.5, lo=8)
    rid = 1 - np.abs(fbm(n, seed + 2, 1.15, sx=1.0, sy=6.0, lo=3))
    rid2 = 1 - np.abs(fbm(n, seed + 3, 1.0, sx=1.0, sy=3.5, lo=6))
    f1, f2, idx = worley(n, seed + 4, 90, stretch=(1.0, 4.0))
    edge = f2 - f1 + 2.5 * fbm(n, seed + 9, 0.8, lo=6)
    plates = sstep(0.0, 3.0, edge)
    crack = np.maximum(sstep(0.84, 0.97, rid), 0.55 * sstep(0.88, 0.98, rid2))
    crack = np.maximum(crack, (1 - plates) * 0.45 * sstep(0.2, 0.9, rid))
    ao = blur(crack, 3.0)
    cell = np.random.default_rng(seed + 5).random(90)[idx]
    light = np.array([150, 140, 128.0])
    mid = np.array([108, 99, 88.0])
    dark = np.array([46, 38, 32.0])
    t = np.clip(0.5 + 0.22 * base + 0.25 * (cell - 0.5) + 0.08 * fine, 0, 1)
    c = lerp(mid, light, t)
    c = c * (1 - 0.35 * np.clip(ao, 0, 1))[..., None]
    c = lerp(c, dark, crack * 0.95)
    # lichen: pale grey-green patches with speckled edges
    lm = fbm(n, seed + 6, 1.4, lo=2)
    sp = fbm(n, seed + 7, 0.3, lo=20)
    lich = sstep(1.1, 1.7, lm + 0.25 * sp) * (1 - crack) * lichen
    c = lerp(c, np.array([150, 158, 134.0]) + 8 * sp[..., None], lich * 0.7)
    # moss in the deepest cracks
    moss = sstep(0.4, 1.4, fbm(n, seed + 8, 1.3, lo=2)) * crack
    c = lerp(c, np.array([64, 72, 38.0]), moss * 0.6)
    c *= np.array(tone)
    return to8(c)


def bark_dark(n: int = 256, seed: int = 21) -> np.ndarray:
    """Rough dark-brown bark for the live edges of the bird house roof."""
    rid = 1 - np.abs(fbm(n, seed, 1.1, sx=1.0, sy=4.0, lo=3))
    base = fbm(n, seed + 1, 1.0)
    fine = fbm(n, seed + 2, 0.4, lo=12)
    crack = sstep(0.75, 0.95, rid)
    c = lerp(np.array([96, 70, 50.0]), np.array([128, 100, 74.0]), np.clip(0.5 + 0.25 * base + 0.1 * fine, 0, 1))
    c = lerp(c, np.array([38, 27, 20.0]), crack)
    return to8(c)


# ---------------------------------------------------------------- wood


def wood(n: int = 512, seed: int = 31, weathered: bool = True, lines: float = 22.0) -> np.ndarray:
    """Sawn wood, grain along the image's height. Weathered: silver grey with
    raised grain, checks, mildew specks and lichen. Fresh: warm cedar."""
    r = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n] / n
    warp = fbm(n, seed, 1.6, sx=1.0, sy=14.0, hi=5) * 0.5 + fbm(n, seed + 1, 1.2, sx=1.0, sy=8.0, lo=2, hi=12) * 0.06
    ph = xx * lines + warp * 1.6 + fbm(n, seed + 8, 2.0, sx=1.0, sy=30.0, hi=3) * 2.2
    ring = ph - np.floor(ph)
    late = sstep(0.72, 0.9, ring) * (1 - sstep(0.93, 1.0, ring))
    fibre = fbm(n, seed + 2, 0.7, sx=1.0, sy=45.0, lo=6)
    tone = fbm(n, seed + 3, 1.6, sx=1.0, sy=4.0)
    if weathered:
        light = np.array([166, 160, 148.0])
        mid = np.array([132, 125, 114.0])
        dark = np.array([78, 70, 62.0])
        c = lerp(mid, light, np.clip(0.55 + 0.2 * tone + 0.12 * fibre, 0, 1))
        c = lerp(c, dark, late * 0.55 + sstep(0.6, 2.5, -fibre) * 0.4)
        # brown where water sits
        stain = sstep(0.3, 1.6, fbm(n, seed + 4, 1.5, sx=1.0, sy=3.0))
        c = lerp(c, np.array([112, 96, 78.0]), stain * 0.5)
        img = Image.fromarray(to8(c))
        d = ImageDraw.Draw(img)
        # checks: long thin splits along the grain
        for _ in range(9):
            x = r.random() * n
            y = r.random() * n
            L = r.uniform(0.15, 0.6) * n
            pts = []
            for k in range(14):
                t = k / 13
                pts.append((x + r.normal(0, 0.6) + math.sin(t * 3 + x) * 2, y + t * L))
            for oy in (0, -n):
                for ox in (0, -n, n):
                    d.line([(px + ox, py + oy) for px, py in pts], fill=(48, 42, 37), width=int(r.integers(1, 3)))
        c = np.asarray(img).astype(np.float64)
        # mildew specks and lichen
        sp = r.random((n, n))
        c = np.where((sp > 0.9965)[..., None], c * 0.45, c)
        lich = sstep(1.3, 2.0, fbm(n, seed + 5, 1.3, lo=3) + 0.4 * fbm(n, seed + 6, 0.3, lo=20))
        c = lerp(c, np.array([172, 176, 150.0]), lich * 0.8)
    else:
        light = np.array([228, 162, 86.0])
        mid = np.array([198, 126, 58.0])
        dark = np.array([126, 70, 30.0])
        c = lerp(mid, light, np.clip(0.5 + 0.22 * tone + 0.1 * fibre + 0.3 * (ring - 0.5), 0, 1))
        c = lerp(c, dark, late * 0.78 + sstep(1.2, 3.0, -fibre) * 0.25)
        # a knot or two
        for _ in range(2):
            kx, ky = r.random() * n, r.random() * n
            dd = np.sqrt(np.minimum(np.abs(xx * n - kx), n - np.abs(xx * n - kx)) ** 2 * 1.0
                         + (np.minimum(np.abs(yy * n - ky), n - np.abs(yy * n - ky)) * 0.45) ** 2)
            c = lerp(c, np.array([96, 58, 34.0]), sstep(9, 3, dd))
        # weathering on the fresh wood: slight greying
        g = sstep(0.5, 2.0, fbm(n, seed + 7, 1.4, sx=1.0, sy=6.0))
        c = lerp(c, np.array([168, 140, 108.0]), g * 0.1)
    return to8(c)


# ---------------------------------------------------------------- ground


def lawn(n: int = 1024, seed: int = 41) -> np.ndarray:
    """Close-mown lawn seen from above and at a slant: thousands of blades in
    mixed greens over dark thatch, a little clover, a few dry blades."""
    r = np.random.default_rng(seed)
    low = fbm(n, seed, 1.6, hi=12)
    base = lerp(np.array([40, 52, 22.0]), np.array([56, 68, 30.0]), norm01(low))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(base)).resize((n * 2, n * 2))
    cv.d = ImageDraw.Draw(cv.im)
    patch = norm01(blur(r.standard_normal((n, n)), 30))
    greens = [(62, 92, 34), (76, 108, 40), (92, 124, 48), (104, 134, 56), (120, 146, 62), (84, 112, 38)]
    nblades = int(n * n * 0.034)
    for k in range(nblades):
        layer = k / nblades
        x, y = r.random() * n, r.random() * n
        pv = patch[int(y) % n, int(x) % n]
        a = r.normal(-math.pi / 2, 0.9)
        L = r.uniform(5, 13) * (0.8 + 0.4 * pv)
        w = r.uniform(0.9, 1.6)
        g = greens[int(r.integers(0, len(greens)))]
        kk = 0.7 + 0.45 * layer + 0.15 * (pv - 0.5)
        if r.random() < 0.035:
            g = (150, 146, 84)  # a dry blade
        if r.random() < 0.02:
            g = (40, 60, 24)
        cdx, cdy = math.cos(a), math.sin(a)
        bend = r.normal(0, 0.25)
        tip = (x + cdx * L + -cdy * bend * L, y + cdy * L + cdx * bend * L)
        nx, ny = -cdy * w / 2, cdx * w / 2
        mid = (x + cdx * L * 0.5 - cdy * bend * L * 0.3, y + cdy * L * 0.5 + cdx * bend * L * 0.3)
        cv.poly([(x + nx, y + ny), (mid[0] + nx * 0.8, mid[1] + ny * 0.8), tip,
                 (mid[0] - nx * 0.8, mid[1] - ny * 0.8), (x - nx, y - ny)], col(g, kk, 6, r))
    # clover: trefoils in a few patches
    cl = norm01(blur(r.standard_normal((n, n)), 50))
    for _ in range(int(n * n * 0.0012)):
        x, y = r.random() * n, r.random() * n
        if cl[int(y) % n, int(x) % n] < 0.72:
            continue
        rot = r.random() * 2 * math.pi
        s = r.uniform(2.2, 3.4)
        g = col((86, 122, 52), r.uniform(0.85, 1.15))
        for i in range(3):
            aa = rot + i * 2 * math.pi / 3
            cv.ellipse(x + math.cos(aa) * s, y + math.sin(aa) * s, s * 1.05, s * 0.9, g, aa, 10)
        cv.ellipse(x, y, 0.8, 0.8, (120, 150, 90), 0, 6)
    return cv.result()


def mulch(n: int = 512, seed: int = 51) -> np.ndarray:
    """Shredded bark mulch over dark soil, with the odd pebble and twig."""
    r = np.random.default_rng(seed)
    base = lerp(np.array([36, 27, 20.0]), np.array([58, 44, 32.0]), norm01(fbm(n, seed, 1.2)))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(base)).resize((n * 2, n * 2))
    cv.d = ImageDraw.Draw(cv.im)
    browns = [(92, 62, 40), (110, 76, 50), (128, 92, 62), (76, 52, 34), (140, 104, 72), (66, 46, 32)]
    count = int(n * n * 0.012)
    for k in range(count):
        x, y = r.random() * n, r.random() * n
        a = r.random() * math.pi
        L = r.uniform(4, 16)
        w = r.uniform(1.5, 4.5)
        g = col(browns[int(r.integers(0, len(browns)))], 0.75 + 0.45 * k / count, 6, r)
        ca, sa = math.cos(a), math.sin(a)
        pts = []
        for i in range(6):
            t = i / 5
            off = r.normal(0, 0.25)
            pts.append((x + ca * L * (t - 0.5) - sa * w * (0.5 + off), y + sa * L * (t - 0.5) + ca * w * (0.5 + off)))
        for i in range(5, -1, -1):
            t = i / 5
            off = r.normal(0, 0.25)
            pts.append((x + ca * L * (t - 0.5) + sa * w * (0.5 + off), y + sa * L * (t - 0.5) - ca * w * (0.5 + off)))
        cv.poly(pts, g)
        # a lit edge
        cv.line([pts[0], pts[5]], col(g, 1.25), 0.6)
    for _ in range(int(n * n * 0.0002)):
        x, y = r.random() * n, r.random() * n
        s = r.uniform(1.5, 3.5)
        g = col((128, 122, 112), r.uniform(0.8, 1.2))
        cv.ellipse(x, y, s, s * r.uniform(0.6, 0.95), g, r.random() * 3)
        cv.ellipse(x - s * 0.25, y - s * 0.25, s * 0.45, s * 0.35, col(g, 1.2), 0)
    return cv.result()


# ---------------------------------------------------------------- foliage


def _leaf_outline(L: float, W: float, serr: int, r, shape: str = "ovate"):
    """Points of a leaf from base (0,0) to tip (L,0) in leaf space."""
    pts_top = []
    pts_bot = []
    steps = 22
    for i in range(steps + 1):
        t = i / steps
        if shape == "ovate":
            wv = math.sin(math.pi * t ** 0.85) * (1 - 0.25 * t) * W / 2
        elif shape == "narrow":
            wv = math.sin(math.pi * t ** 0.7) * W / 2 * (1 - 0.4 * t)
        else:  # blade
            wv = W / 2 * (1 - t) ** 0.8
        if serr and 0.1 < t < 0.95:
            wv *= 1 + 0.06 * (1 if (i % 2) else -1)
        pts_top.append((t * L, wv))
        pts_bot.append((t * L, -wv))
    return pts_top, pts_bot


def draw_leaf(cv: Canvas, x, y, ang, L, W, color, r, shape="ovate", serr=1, vein=True, fold=0.0):
    top, bot = _leaf_outline(L, W, serr, r, shape)
    ca, sa = math.cos(ang), math.sin(ang)
    curl = r.normal(0, 0.08)

    def tr(p):
        px, py = p
        py += curl * px * px / max(L, 1e-3)
        return (x + px * ca - py * sa, y + px * sa + py * ca)

    light = col(color, 1.12 + fold * 0.1)
    dark = col(color, 0.86 - fold * 0.1)
    # two halves, one a touch lighter: the fold of the blade catching light
    cv.poly([tr(p) for p in top] + [tr((L - k * L / 22, 0)) for k in range(23)], light)
    cv.poly([tr(p) for p in bot] + [tr((L - k * L / 22, 0)) for k in range(23)], dark)
    if vein:
        cv.line([tr((0, 0)), tr((L * 0.9, 0))], col(color, 1.18), max(0.5, W * 0.03))
        for k in range(1, 7):
            t = k / 8.0
            wv = math.sin(math.pi * (t + 0.08) ** 0.85) * (1 - 0.25 * t) * W / 2
            for s in (1, -1):
                cv.line([tr((L * t, 0)), tr((L * t + L * 0.08, s * wv * 0.7))], col(color, 1.08 if s > 0 else 0.92), max(0.4, W * 0.015))


# atlas cells: name -> (u0, v0, u1, v1) in texture space (v up)
CELLS = {
    "twig": (0.0, 0.5, 0.5, 1.0),
    "spur": (0.5, 0.5, 1.0, 1.0),
    "privet": (0.0, 0.0, 0.25, 0.5),
    "grass": (0.25, 0.0, 0.5, 0.5),
    "salvia": (0.5, 0.0, 0.75, 0.5),
    "daisy": (0.75, 0.0, 1.0, 0.5),
}


def _cell_px(name: str, n: int):
    u0, v0, u1, v1 = CELLS[name]
    return u0 * n, (1 - v1) * n, (u1 - u0) * n, (v1 - v0) * n  # x, y (top), w, h


def leaf_atlas(n: int = 1024, seed: int = 61) -> np.ndarray:
    """RGBA atlas of cutout cards (see CELLS): a fresh-leaved twig of a small
    fruit tree and a spur cluster of its leaves (top), then a privet twig, a
    tuft of long grass, a clump of purple salvia and one of white daisies.
    Each card grows from the middle of its bottom edge."""
    r = np.random.default_rng(seed)
    cv = Canvas(n, n, (0, 0, 0, 0), ss=2, mode="RGBA", wrap=False)
    greens = [(104, 140, 52), (92, 128, 46), (118, 152, 60), (84, 118, 44), (128, 158, 66)]
    done = Image.new("RGBA", (2 * n, 2 * n), (0, 0, 0, 0))

    def close_cell(name):
        """Keep only what was drawn inside this cell, then clear the canvas."""
        x, y, w, h = (int(round(v * 2)) for v in _cell_px(name, n))
        done.paste(cv.im.crop((x, y, x + w, y + h)), (x, y))
        cv.im.paste((0, 0, 0, 0), (0, 0, 2 * n, 2 * n))

    def twig(pts, w0, w1, colr):
        seg = len(pts) - 1
        for i in range(seg):
            w = w0 + (w1 - w0) * i / seg
            cv.line([pts[i], pts[i + 1]], colr, w)

    def blade(x0, y0, a, Lb, bend, w0, colr):
        pts = []
        for t in np.linspace(0, 1, 8):
            aa = a + bend * t * t
            pts.append((x0 + math.cos(aa) * Lb * t, y0 + math.sin(aa) * Lb * t))
        left, right = [], []
        for i, (px, py) in enumerate(pts):
            t = i / 7
            j = min(i, 6)
            dx, dy = pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]
            dl = math.hypot(dx, dy) + 1e-6
            nx, ny = -dy / dl, dx / dl
            w = w0 * (1 - t) ** 0.7 / 2
            left.append((px + nx * w, py + ny * w))
            right.append((px - nx * w, py - ny * w))
        cv.poly(left + right[::-1], colr)
        return pts

    # twig with alternate leaves
    ox, oy, cw, ch = _cell_px("twig", n)
    stem = [(ox + cw * 0.5 + math.sin(t * 2.2) * cw * 0.04, oy + ch - t * ch * 0.92) for t in np.linspace(0, 1, 16)]
    twig(stem, 7, 2.5, (92, 74, 58, 255))
    for i, t in enumerate(np.linspace(0.12, 0.95, 9)):
        k = int(t * 15)
        px, py = stem[k]
        side = 1 if i % 2 else -1
        ang = -math.pi / 2 + side * r.uniform(0.6, 1.1)
        Ll = ch * r.uniform(0.26, 0.34) * (1.1 - 0.35 * t)
        cv.line([(px, py), (px + math.cos(ang) * 12, py + math.sin(ang) * 12)], (90, 100, 50, 255), 2)
        g = greens[int(r.integers(0, len(greens)))]
        draw_leaf(cv, px + math.cos(ang) * 10, py + math.sin(ang) * 10, ang, Ll, Ll * 0.52, (*g, 255), r, fold=r.random())
    draw_leaf(cv, stem[-1][0], stem[-1][1], -math.pi / 2 + r.normal(0, 0.2), ch * 0.2, ch * 0.11, (130, 162, 70, 255), r)

    close_cell("twig")
    # spur cluster: leaves fanning from a short spur
    ox, oy, cw, ch = _cell_px("spur", n)
    cx, cy = ox + cw * 0.5, oy + ch * 0.82
    twig([(ox + cw * 0.5, oy + ch), (cx, cy)], 8, 6, (88, 70, 56, 255))
    angs = np.linspace(-math.pi * 0.95, -math.pi * 0.05, 7) + r.normal(0, 0.08, 7)
    for a in angs:
        Ll = ch * r.uniform(0.34, 0.44) * (1 - 0.25 * abs(a + math.pi / 2))
        g = greens[int(r.integers(0, len(greens)))]
        draw_leaf(cv, cx, cy, a, Ll, Ll * 0.5, (*g, 255), r, fold=r.random())
    for a in np.linspace(-math.pi * 0.8, -math.pi * 0.2, 3):
        draw_leaf(cv, cx, cy - 6, a + r.normal(0, 0.1), ch * 0.28, ch * 0.14, (126, 160, 66, 255), r, fold=0.5)

    close_cell("spur")
    # privet: small opposite leaves on a few shoots
    ox, oy, cw, ch = _cell_px("privet", n)
    hg = [(52, 84, 34), (64, 96, 38), (78, 108, 44), (46, 74, 30), (88, 116, 48)]
    for b in range(4):
        ang0 = -math.pi / 2 + (b - 1.5) * 0.22 + r.normal(0, 0.05)
        L0 = ch * r.uniform(0.7, 0.92)
        pts = [(ox + cw * 0.5 + math.cos(ang0) * L0 * t + math.sin(t * 3 + b) * 4, oy + ch + math.sin(ang0) * L0 * t) for t in np.linspace(0, 1, 12)]
        twig(pts, 4, 1.5, (84, 72, 56, 255))
        for k in range(1, 12):
            px, py = pts[k]
            for sd in (1, -1):
                a = ang0 + sd * r.uniform(0.7, 1.2)
                Ll = ch * r.uniform(0.07, 0.095)
                g = hg[int(r.integers(0, len(hg)))]
                draw_leaf(cv, px, py, a, Ll, Ll * 0.45, (*g, 255), r, shape="narrow", serr=0, vein=False, fold=r.random())
        draw_leaf(cv, pts[-1][0], pts[-1][1], ang0, ch * 0.07, ch * 0.03, (96, 124, 52, 255), r, shape="narrow", serr=0, vein=False)

    close_cell("privet")
    # long grass
    ox, oy, cw, ch = _cell_px("grass", n)
    for k in range(60):
        g = col([(86, 116, 44), (104, 132, 52), (120, 140, 62), (72, 100, 38), (150, 150, 86)][int(r.integers(0, 5))], r.uniform(0.85, 1.1))
        blade(ox + cw * 0.5 + r.normal(0, cw * 0.06), oy + ch, -math.pi / 2 + r.normal(0, 0.22), ch * r.uniform(0.45, 0.95),
              r.normal(0, 0.3), r.uniform(3, 5), (*g, 255))

    close_cell("grass")
    # salvia: grey-green leaves low, violet flower spikes
    ox, oy, cw, ch = _cell_px("salvia", n)
    for k in range(14):
        a = -math.pi / 2 + r.normal(0, 0.5)
        g = col((92, 112, 70), r.uniform(0.85, 1.1))
        draw_leaf(cv, ox + cw * 0.5 + r.normal(0, 6), oy + ch - r.uniform(0, 30), a, ch * r.uniform(0.14, 0.22), ch * 0.06,
                  (*g, 255), r, shape="narrow", serr=1, vein=True, fold=r.random())
    for k in range(11):
        a = -math.pi / 2 + r.normal(0, 0.18)
        Ls = ch * r.uniform(0.55, 0.92)
        x0 = ox + cw * 0.5 + r.normal(0, cw * 0.08)
        pts = blade(x0, oy + ch, a, Ls, r.normal(0, 0.15), 3.0, (84, 96, 60, 255))
        # florets up the top third of the stem
        for i in range(26):
            t = 0.55 + 0.45 * i / 26
            j = min(int(t * 7), 6)
            fx = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * (t * 7 - j)
            fy = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * (t * 7 - j)
            c = col([(96, 70, 150), (112, 84, 170), (78, 56, 128), (126, 98, 184)][int(r.integers(0, 4))], r.uniform(0.9, 1.1))
            sz = 4.5 * (1.15 - 0.6 * (t - 0.55) / 0.45)
            for sd in (-1, 1):
                cv.ellipse(fx + sd * sz * 0.7, fy, sz, sz * 0.7, (*c, 255), sd * 0.6, 8)

    close_cell("salvia")
    # daisies: a leafy clump with white flowers on stems
    ox, oy, cw, ch = _cell_px("daisy", n)
    for k in range(16):
        a = -math.pi / 2 + r.normal(0, 0.6)
        g = col((70, 104, 44), r.uniform(0.85, 1.1))
        draw_leaf(cv, ox + cw * 0.5 + r.normal(0, 8), oy + ch - r.uniform(0, 20), a, ch * r.uniform(0.16, 0.26), ch * 0.05,
                  (*g, 255), r, shape="narrow", serr=1, vein=True, fold=r.random())
    heads = []
    for k in range(9):
        a = -math.pi / 2 + r.normal(0, 0.25)
        Ls = ch * r.uniform(0.45, 0.85)
        pts = blade(ox + cw * 0.5 + r.normal(0, cw * 0.06), oy + ch, a, Ls, r.normal(0, 0.2), 2.6, (78, 104, 48, 255))
        heads.append(pts[-1])
    for hx, hy in heads:
        R = r.uniform(15, 20)
        tilt = r.uniform(0.45, 0.8)  # seen a little from the side
        rot = r.uniform(-0.3, 0.3)
        for i in range(18):
            a = 2 * math.pi * i / 18 + r.normal(0, 0.05)
            px, py = math.cos(a) * R * 0.55, math.sin(a) * R * 0.55 * tilt
            c = col((244, 242, 232), r.uniform(0.9, 1.02))
            cv.ellipse(hx + px * math.cos(rot) - py * math.sin(rot), hy + px * math.sin(rot) + py * math.cos(rot),
                       R * 0.5, R * 0.12, (*c, 255), a + rot, 8)
        cv.ellipse(hx, hy, R * 0.26, R * 0.26 * tilt, (226, 176, 40, 255), rot, 12)
        cv.ellipse(hx - 1, hy - 1, R * 0.12, R * 0.1 * tilt, (246, 206, 80, 255), rot, 8)
    close_cell("daisy")
    out = np.asarray(done.resize((n, n), Image.LANCZOS)).copy()
    nz = fbm(n, seed + 5, 0.6, lo=24) + 0.5 * fbm(n, seed + 6, 1.2, lo=4)
    out[..., :3] = to8(out[..., :3].astype(np.float64) * (1 + 0.06 * nz)[..., None])
    return bleed(out)


FAR_CELLS = {"oak": (0.0, 0.5, 0.5, 1.0), "lime": (0.5, 0.5, 1.0, 1.0), "spruce": (0.0, 0.0, 0.5, 0.5), "birch": (0.5, 0.0, 1.0, 0.5)}


def far_trees(n: int = 1024, seed: int = 171) -> np.ndarray:
    """RGBA atlas of four whole trees as seen from 15 to 30 m, for cards in
    the distance: a broad oak, a rounder lime, a spruce and a pair of birches.
    Each stands on the middle of its cell's bottom edge."""
    r = np.random.default_rng(seed)
    cv = Canvas(n, n, (0, 0, 0, 0), ss=2, mode="RGBA", wrap=False)
    h = n // 2

    def branch(x, y, a, Lb, w, depth, colr):
        x1, y1 = x + math.cos(a) * Lb, y + math.sin(a) * Lb
        cv.line([(x, y), (x1, y1)], colr, w)
        if depth > 0:
            for k in range(2 if depth > 1 else 3):
                aa = a + r.normal(0, 0.45) + (0.35 if k % 2 else -0.35)
                branch(x1, y1, aa, Lb * r.uniform(0.6, 0.78), w * 0.62, depth - 1, colr)

    def crown(ox, oy, cx, cy, rx, ry, light, dark, k_clusters, dot, airy=0.0, droop=0.0):
        """Leaf masses in clumps: back clumps first and darker, each clump
        lit from the upper left, a ragged outline and sky holes."""
        cl = []
        tries = 0
        while len(cl) < k_clusters and tries < 20000:
            tries += 1
            a = r.uniform(0, 2 * math.pi)
            q = math.sqrt(r.random())
            env = 1 + 0.16 * math.sin(3 * a + 1.3) + 0.1 * math.sin(5 * a + 2.1) + 0.06 * math.sin(9 * a)
            if q > 0.8 and r.random() < 0.35:
                continue
            x = cx + math.cos(a) * rx * q * env
            y = cy + math.sin(a) * ry * q * env
            cl.append((x, y, r.uniform(0.07, 0.13) * rx * (1.2 - 0.4 * q), r.random() * 0.6 + 0.4 * (1 - q)))
        cl.sort(key=lambda c: c[3])
        for x, y, rad, depth in cl:
            m = int(rad * rad * 0.9 * (1 - 0.5 * airy))
            for _ in range(m):
                dx, dy = r.normal(0, rad * 0.55), r.normal(0, rad * 0.5)
                if dx * dx + dy * dy > 1.4 * rad * rad:
                    continue
                lit = (0.5 - 0.42 * (dy / rad) - 0.18 * (dx / rad) - 0.22 * ((y - cy) / ry) - 0.12 * ((x - cx) / rx)
                       + 0.35 * (depth - 0.5) + r.normal(0, 0.12))
                lit = min(1.0, max(0.0, lit))
                c = tuple(int(dark[i] + (light[i] - dark[i]) * lit) for i in range(3))
                sz = dot * r.uniform(0.6, 1.25)
                cv.ellipse(x + dx, y + dy + droop * abs(dx) * 0.35, sz, sz * 0.7, (*c, 255), r.uniform(0, 3), 6)

    # oak
    ox, oy = 0, 0
    cx = ox + h * 0.5
    cv.poly([(cx - 14, oy + h), (cx + 14, oy + h), (cx + 7, oy + h * 0.55), (cx - 7, oy + h * 0.55)], (74, 66, 58, 255))
    for a in (-2.3, -1.9, -1.5, -1.15, -0.8):
        branch(cx, oy + h * 0.56, a + r.normal(0, 0.1), h * 0.2, 7, 3, (70, 62, 54, 255))
    crown(ox, oy, cx, oy + h * 0.36, h * 0.44, h * 0.3, (122, 144, 66), (30, 46, 24), 260, 4.2)
    # lime: rounder, a lighter yellow-green
    ox = h
    cx = ox + h * 0.5
    cv.poly([(cx - 10, oy + h), (cx + 10, oy + h), (cx + 6, oy + h * 0.6), (cx - 6, oy + h * 0.6)], (80, 72, 62, 255))
    for a in (-2.0, -1.57, -1.1):
        branch(cx, oy + h * 0.6, a, h * 0.2, 6, 3, (76, 68, 58, 255))
    crown(ox, oy, cx, oy + h * 0.4, h * 0.36, h * 0.36, (124, 146, 70), (36, 54, 26), 230, 4.0)
    # spruce: tiers of drooping dark branches on a narrow cone
    ox, oy = 0, h
    cx = ox + h * 0.5
    cv.poly([(cx - 6, oy + h), (cx + 6, oy + h), (cx + 2, oy + h * 0.05), (cx - 2, oy + h * 0.05)], (60, 50, 42, 255))
    y = oy + h * 0.05
    while y < oy + h * 0.93:
        t = (y - oy) / h
        wdt = h * (0.03 + 0.36 * t ** 0.95) * r.uniform(0.8, 1.15)
        for sd in (-1, 1):
            # a drooping bough: a curve out and down, needles all along it
            Lb = wdt * r.uniform(0.75, 1.05)
            dro = r.uniform(0.25, 0.5)
            for k in range(int(30 + 260 * t)):
                u = r.random() ** 0.8
                x = cx + sd * u * Lb
                yy = y + (u * u) * Lb * dro + r.normal(0, 2.5 + 5 * u)
                lit = 0.45 + 0.35 * (1 - u) * 0.3 - 0.25 * ((yy - y) / max(Lb * dro, 1)) + 0.2 * (sd < 0) + r.normal(0, 0.15)
                c = col((44, 70, 56), 0.55 + 0.7 * max(0.0, min(1.0, lit)))
                cv.ellipse(x, yy, 3.6, 2.0, (*c, 255), sd * (0.3 + u * 0.5) + r.normal(0, 0.3), 6)
        y += h * r.uniform(0.022, 0.04)
    # birches: pale trunks, an airy light crown
    ox, oy = h, h
    for j, (dx, lean, hh) in enumerate(((-0.08, -0.04, 0.95), (0.1, 0.05, 0.82))):
        bx = ox + h * (0.5 + dx)
        top = oy + h * (1 - hh)
        pts = [(bx + lean * h * t * t, oy + h - (oy + h - top) * t) for t in np.linspace(0, 1, 10)]
        for i in range(9):
            w = 10 * (1 - i / 9) + 2
            cv.line([pts[i], pts[i + 1]], (226, 222, 210, 255), w)
            if r.random() < 0.7:
                mx = (pts[i][0] + pts[i + 1][0]) / 2
                my = (pts[i][1] + pts[i + 1][1]) / 2
                cv.line([(mx - w / 2, my), (mx + w / 2 * r.uniform(0, 1), my + r.uniform(-2, 2))], (40, 36, 32, 255), 2)
        for k in range(5):
            t = r.uniform(0.35, 0.8)
            i = int(t * 9)
            branch(pts[i][0], pts[i][1], -math.pi / 2 + r.choice((-1, 1)) * r.uniform(0.4, 0.9), h * 0.14, 3, 2, (90, 80, 70, 255))
        crown(ox, oy, bx + lean * h * 0.5, oy + h * (1 - hh * 0.62), h * 0.2, h * 0.3, (170, 186, 98), (60, 84, 40), 120, 3.2, airy=0.5, droop=1.0)
    out = cv.result()
    return bleed(out)


def hedge(n: int = 512, seed: int = 71, palette=None) -> np.ndarray:
    """Clipped privet seen from a few metres: small leaves in layers, dark
    gaps between, lighter leaves on top."""
    r = np.random.default_rng(seed)
    pal = palette or [(44, 70, 28), (56, 86, 34), (68, 98, 40), (82, 110, 46), (96, 124, 52), (60, 90, 30)]
    low = norm01(blur(r.standard_normal((n, n)), 40))
    clump = norm01(fbm(n, seed + 3, 1.6, lo=2, hi=10))
    cv = Canvas(n, n, (16, 24, 10), ss=2)
    count = int(n * n * 0.016)
    for k in range(count):
        layer = k / count
        x, y = r.random() * n, r.random() * n
        lv = low[int(y) % n, int(x) % n]
        cl = clump[int(y) % n, int(x) % n]
        if layer > 0.3 and cl < 0.25 + 0.5 * (layer - 0.3):
            continue  # hollows between clumps stay dark
        L = r.uniform(8, 15)
        W = L * r.uniform(0.38, 0.5)
        a = r.random() * 2 * math.pi
        g = pal[int(r.integers(0, len(pal)))]
        kk = 0.42 + 0.7 * layer ** 0.8 + 0.15 * (lv - 0.5) + 0.2 * (cl - 0.5)
        top, bot = _leaf_outline(L, W, 0, r, "narrow")
        ca, sa = math.cos(a), math.sin(a)
        pts = [(x + px * ca - py * sa, y + px * sa + py * ca) for px, py in top + bot[::-1]]
        cv.poly(pts, col(g, kk, 5, r))
        if layer > 0.6:
            cv.line([(x, y), (x + L * 0.8 * ca, y + L * 0.8 * sa)], col(g, kk * 1.2), 0.5)
    return cv.result()


# ---------------------------------------------------------------- stone, seeds, mesh


def concrete(n: int = 512, seed: int = 81) -> np.ndarray:
    """Cast stone of a garden bird bath: warm grey, sandy, pitted, darker
    and greener where water runs and sits."""
    r = np.random.default_rng(seed)
    base = fbm(n, seed, 1.3)
    sand = fbm(n, seed + 1, 0.2, lo=40)
    c = lerp(np.array([150, 145, 134.0]), np.array([186, 181, 168.0]), np.clip(0.5 + 0.2 * base + 0.1 * sand, 0, 1))
    # aggregate specks
    sp = r.random((n, n))
    c = np.where((sp > 0.985)[..., None], c * 0.72, c)
    c = np.where((sp < 0.008)[..., None], np.minimum(c * 1.18, 255), c)
    # pits
    pit = blur((r.random((n, n)) > 0.9975).astype(float), 1.0)
    c = c * (1 - np.clip(pit * 6, 0, 0.55))[..., None]
    # streaks down the height and green-black algae
    streak = sstep(0.4, 1.8, fbm(n, seed + 2, 1.2, sx=1.0, sy=12.0))
    c = lerp(c, np.array([104, 102, 90.0]), streak * 0.45)
    alg = sstep(1.0, 2.2, fbm(n, seed + 3, 1.4, lo=2) + 0.5 * fbm(n, seed + 6, 0.5, lo=24))
    c = lerp(c, np.array([96, 102, 74.0]), alg * 0.4)
    lich = sstep(1.8, 2.4, fbm(n, seed + 4, 1.0, lo=6) + 0.5 * fbm(n, seed + 5, 0.3, lo=30))
    c = lerp(c, np.array([196, 196, 172.0]), lich * 0.5)
    return to8(c)


SEED_KINDS = {
    "sunflower": [(26, 24, 24), (36, 34, 33)],
    "striped": [(70, 66, 60)],
    "millet": [(212, 186, 120), (226, 204, 140), (196, 166, 98)],
    "redmillet": [(150, 84, 52), (168, 98, 60)],
    "corn": [(226, 170, 50), (236, 186, 70)],
    "safflower": [(232, 228, 212)],
    "nyjer": [(30, 26, 22), (44, 38, 30)],
}


def draw_seed(cv: Canvas, x, y, kind: str, s: float, a: float, r):
    c = SEED_KINDS[kind][int(r.integers(0, len(SEED_KINDS[kind])))]
    c = col(c, r.uniform(0.85, 1.12))
    ca, sa = math.cos(a), math.sin(a)
    if kind in ("sunflower", "striped"):
        L, W = s * 2.6, s * 1.4
        pts = []
        for t in np.linspace(0, 2 * math.pi, 14, endpoint=False):
            px = math.cos(t) * L / 2
            py = math.sin(t) * W / 2 * (0.65 + 0.35 * (1 + math.cos(t)) / 2)
            pts.append((x + px * ca - py * sa, y + px * sa + py * ca))
        cv.poly(pts, c)
        stripe = (150, 146, 140) if kind == "striped" else (70, 68, 66)
        for o in (-0.22, 0.0, 0.22):
            p0 = (x - L * 0.38 * ca - o * W * sa, y - L * 0.38 * sa + o * W * ca)
            p1 = (x + L * 0.42 * ca - o * W * sa, y + L * 0.42 * sa + o * W * ca)
            cv.line([p0, p1], stripe, max(0.4, s * 0.16))
        cv.line([(x - L * 0.25 * ca + W * 0.18 * sa, y - L * 0.25 * sa - W * 0.18 * ca),
                 (x + L * 0.2 * ca + W * 0.18 * sa, y + L * 0.2 * sa - W * 0.18 * ca)], col(c, 2.2), max(0.4, s * 0.2))
    elif kind in ("millet", "redmillet", "safflower"):
        rr = s * (0.75 if kind != "safflower" else 1.0)
        cv.ellipse(x, y, rr, rr * 0.88, c, a, 10)
        cv.ellipse(x - rr * 0.3, y - rr * 0.3, rr * 0.35, rr * 0.3, col(c, 1.25), a, 8)
    elif kind == "corn":
        pts = [(x + math.cos(a + t) * s * r.uniform(0.6, 1.1), y + math.sin(a + t) * s * r.uniform(0.6, 1.1)) for t in np.linspace(0, 2 * math.pi, 6, endpoint=False)]
        cv.poly(pts, c)
    elif kind == "nyjer":
        L, W = s * 2.2, s * 0.8
        pts = [(x + math.cos(t) * L / 2 * ca - math.sin(t) * W / 2 * sa, y + math.cos(t) * L / 2 * sa + math.sin(t) * W / 2 * ca) for t in np.linspace(0, 2 * math.pi, 10, endpoint=False)]
        cv.poly(pts, c)
        cv.line([(x - L * 0.2 * ca, y - L * 0.2 * sa), (x + L * 0.25 * ca, y + L * 0.25 * sa)], col(c, 2.4), max(0.4, s * 0.15))


def seed_mix(n: int = 512, seed: int = 91, scale: float = 1.0, mix=None, bg=(70, 55, 38), density: float = 1.0) -> np.ndarray:
    """A heap of mixed birdseed from above."""
    r = np.random.default_rng(seed)
    mix = mix or {"sunflower": 0.3, "striped": 0.08, "millet": 0.35, "redmillet": 0.1, "corn": 0.1, "safflower": 0.07}
    kinds = list(mix)
    w = np.array([mix[k] for k in kinds])
    w /= w.sum()
    cv = Canvas(n, n, bg, ss=2)
    shadow = tuple(int(c * 0.55) for c in bg) if sum(bg) > 300 else (22, 18, 14)
    count = int(n * n * 0.03 * density / scale ** 2)
    for k in range(count):
        kind = kinds[int(r.choice(len(kinds), p=w))]
        x, y = r.random() * n, r.random() * n
        s = scale * (5.5 if kind in ("sunflower", "striped") else 4.2) * r.uniform(0.85, 1.15)
        # a shadow first, then the seed
        cv.ellipse(x + s * 0.3, y + s * 0.35, s * 1.1, s * 0.8, shadow, r.random() * 3)
        draw_seed(cv, x, y, kind, s, r.random() * math.pi * 2, r)
    return cv.result()


def nyjer_mesh(n: int = 512, seed: int = 101) -> np.ndarray:
    """The yellow metal mesh of a finch feeder, packed with nyjer seed: a
    square grid of thin powder-coated wires with dark seed behind each hole."""
    r = np.random.default_rng(seed)
    behind = seed_mix(n, seed, scale=0.55, mix={"nyjer": 1.0}, bg=(40, 34, 24), density=1.3)
    b = behind.astype(np.float64)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float64)
    pitch = n / 64.0  # 64 holes round the tube
    gx = (xx % pitch) / pitch
    gy = (yy % (pitch * 1.0)) / (pitch * 1.0)
    wire = 0.5
    dx = np.minimum(gx, 1 - gx)
    dy = np.minimum(gy, 1 - gy)
    mx = sstep(wire / 2 + 0.05, wire / 2 - 0.05, dx)  # vertical wires
    my = sstep(wire / 2 + 0.05, wire / 2 - 0.05, dy)  # horizontal wires
    m = np.maximum(mx, my)
    yellow = np.array([248, 202, 14.0])
    # round wires: lighter along their middle, darker at their sides
    shade_x = 1.0 + 0.18 * np.cos(np.clip(dx / (wire / 2), 0, 1) * math.pi / 2) - 0.12
    shade_y = 1.0 + 0.18 * np.cos(np.clip(dy / (wire / 2), 0, 1) * math.pi / 2) - 0.12
    shade = np.where(my > mx, shade_y, shade_x)
    wear = 1 + 0.05 * fbm(n, seed + 1, 1.2)
    wc = yellow * (shade * wear)[..., None]
    # holes: seed in shadow, darker near the wires
    hole_shade = 0.55 + 0.45 * sstep(0.0, 0.5, np.minimum(dx, dy) - wire / 2)
    hc = b * hole_shade[..., None] * 0.8 + np.array([96, 74, 12.0]) * 0.25
    c = lerp(hc, wc, m)
    return to8(c)


def peanut_butter(n: int = 512, seed: int = 111) -> np.ndarray:
    """Peanut butter pressed full of mixed seed: the coat of a pinecone feeder."""
    r = np.random.default_rng(seed)
    pb = lerp(np.array([192, 134, 66.0]), np.array([224, 168, 96.0]), norm01(fbm(n, seed, 1.3) + 0.3 * fbm(n, seed + 1, 0.5, lo=16)))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(pb)).resize((2 * n, 2 * n))
    cv.d = ImageDraw.Draw(cv.im)
    mix = {"millet": 0.62, "redmillet": 0.08, "sunflower": 0.1, "striped": 0.04, "corn": 0.1, "safflower": 0.06}
    kinds = list(mix)
    w = np.array([mix[k] for k in kinds])
    w /= w.sum()
    for k in range(int(n * n * 0.042)):
        kind = kinds[int(r.choice(len(kinds), p=w))]
        x, y = r.random() * n, r.random() * n
        s = (4.6 if kind in ("sunflower", "striped") else 3.8) * r.uniform(0.85, 1.15)
        cv.ellipse(x + s * 0.25, y + s * 0.3, s * 1.05, s * 0.85, (118, 74, 34), r.random() * 3)
        draw_seed(cv, x, y, kind, s, r.random() * math.pi * 2, r)
    return cv.result()


def pine_scale(n: int = 256, seed: int = 121) -> np.ndarray:
    """One pine cone scale, base at the bottom (v = 0) to the woody tip
    (v = 1) at the top: dark red-brown inside, a weathered grey-brown
    shield (apophysis) with its umbo at the tip."""
    yy, xx = np.mgrid[0:n, 0:n] / n
    v = 1 - yy
    f = fbm(n, seed, 0.9, sx=1.0, sy=0.3)
    inner = lerp(np.array([98, 58, 34.0]), np.array([128, 78, 44.0]), np.clip(0.5 + 0.25 * f, 0, 1))
    shield = lerp(np.array([126, 98, 70.0]), np.array([160, 130, 96.0]), np.clip(0.5 + 0.25 * fbm(n, seed + 1, 0.8), 0, 1))
    t = sstep(0.62, 0.8, v)
    c = lerp(inner, shield, t)
    keel = sstep(0.06, 0.0, np.abs(xx - 0.5)) * t
    c = lerp(c, np.array([92, 68, 46.0]), keel * 0.5)
    umbo = sstep(0.09, 0.03, np.sqrt((xx - 0.5) ** 2 + (v - 0.93) ** 2))
    c = lerp(c, np.array([62, 44, 30.0]), umbo)
    c = lerp(c, np.array([60, 34, 20.0]), sstep(0.25, 0.0, v))
    return to8(c)


def camo(n: int = 512, seed: int = 131) -> np.ndarray:
    """Woodland bark camouflage of a trail camera housing: grey-brown bark
    strips, twigs and leaf shapes in browns and olives. No marks."""
    r = np.random.default_rng(seed)
    base = lerp(np.array([128, 116, 92.0]), np.array([156, 144, 118.0]), norm01(fbm(n, seed, 1.2)))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(base)).resize((2 * n, 2 * n))
    cv.d = ImageDraw.Draw(cv.im)
    # bark strips
    for _ in range(26):
        x = r.random() * n
        y = r.random() * n
        L = r.uniform(80, 260)
        w = r.uniform(8, 26)
        pts_l, pts_r = [], []
        for t in np.linspace(0, 1, 10):
            xo = x + math.sin(t * 4 + x) * 6
            ww = w * (0.6 + 0.4 * math.sin(t * math.pi)) * r.uniform(0.8, 1.2)
            pts_l.append((xo - ww / 2, y + t * L))
            pts_r.append((xo + ww / 2, y + t * L))
        g = [(70, 58, 44), (92, 78, 60), (52, 44, 34), (110, 98, 78)][int(r.integers(0, 4))]
        cv.poly(pts_l + pts_r[::-1], g)
        for _k in range(3):
            xx = x + r.uniform(-w / 3, w / 3)
            cv.line([(xx, y + r.uniform(0, L / 2)), (xx + r.normal(0, 2), y + r.uniform(L / 2, L))], col(g, 0.7), 1.5)
    # twigs
    for _ in range(14):
        x, y = r.random() * n, r.random() * n
        a = r.random() * math.pi * 2
        L = r.uniform(40, 120)
        cv.line([(x, y), (x + math.cos(a) * L, y + math.sin(a) * L)], (62, 50, 38), r.uniform(2, 4))
    # leaves
    leafc = [(96, 98, 56), (120, 112, 64), (84, 72, 46), (140, 118, 76), (72, 80, 46)]
    for _ in range(60):
        x, y = r.random() * n, r.random() * n
        a = r.random() * math.pi * 2
        L = r.uniform(20, 46)
        g = leafc[int(r.integers(0, len(leafc)))]
        top, bot = _leaf_outline(L, L * r.uniform(0.35, 0.55), 0, r)
        ca, sa = math.cos(a), math.sin(a)
        cv.poly([(x + px * ca - py * sa, y + px * sa + py * ca) for px, py in top + bot[::-1]], g)
        cv.line([(x, y), (x + L * 0.9 * ca, y + L * 0.9 * sa)], col(g, 0.75), 1.2)
    return cv.result()


def siding(n: int = 256, seed: int = 141, paint=(118, 128, 108)) -> np.ndarray:
    """Painted board-and-batten siding of a garden shed, a little weathered."""
    yy, xx = np.mgrid[0:n, 0:n] / n
    g = fbm(n, seed, 1.2, sx=1.0, sy=8.0)
    c = lerp(np.array(paint) * 0.9, np.array(paint) * 1.08, np.clip(0.5 + 0.25 * g, 0, 1))
    bx = (xx * 4) % 1.0
    batt = sstep(0.06, 0.03, np.minimum(bx, 1 - bx))
    c = c * (1 - 0.25 * sstep(0.1, 0.06, np.minimum(bx, 1 - bx)) + 0.12 * batt)[..., None]
    dirt = sstep(0.6, 0.0, yy * 0 + (1 - yy)) * 0  # placeholder for no change
    c = lerp(c, np.array([92, 86, 70.0]), sstep(0.8, 1.0, yy) * 0.4 + dirt)
    return to8(c)


def shingles(n: int = 256, seed: int = 151, base=(74, 72, 70)) -> np.ndarray:
    """Asphalt shingle courses: tabs with dark gaps, gritty granules."""
    r = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float64)
    rows = 8
    rh = n / rows
    row = (yy // rh).astype(int)
    off = (row % 2) * 0.5
    tab = ((xx / n * 4 + off) % 1.0)
    gap = sstep(0.025, 0.0, np.minimum(tab, 1 - tab))
    ry = (yy % rh) / rh
    shadow = sstep(0.12, 0.0, ry)
    tint = np.random.default_rng(seed).uniform(0.88, 1.1, (rows, 9))
    tcol = tint[row % rows, ((xx / n * 4 + off).astype(int)) % 9]
    c = np.array(base, np.float64) * tcol[..., None]
    c = c * (1 + 0.12 * r.standard_normal((n, n)))[..., None]
    c = c * (1 - 0.5 * np.maximum(gap, shadow))[..., None]
    return to8(c)


def webbing(n: int = 64) -> np.ndarray:
    """Olive nylon webbing, a woven twill."""
    yy, xx = np.mgrid[0:n, 0:n]
    tw = ((xx + yy) % 4 < 2).astype(float)
    c = lerp(np.array([62, 64, 46.0]), np.array([78, 80, 58.0]), tw)
    return to8(c)


if __name__ == "__main__":
    import os
    import sys
    out = "/tmp/yard-tex"
    os.makedirs(out, exist_ok=True)
    which = sys.argv[1:] or ["far", "bark", "wood_w", "wood_f", "lawn", "mulch", "atlas", "hedge", "concrete", "seeds", "mesh", "pb", "scale", "camo", "siding", "shingles", "bark_dark"]
    fns = {"bark": bark, "wood_w": lambda: wood(weathered=True), "wood_f": lambda: wood(weathered=False),
           "lawn": lawn, "mulch": mulch, "atlas": leaf_atlas, "hedge": hedge, "concrete": concrete,
           "seeds": seed_mix, "mesh": nyjer_mesh, "pb": peanut_butter, "scale": pine_scale, "camo": camo,
           "siding": siding, "shingles": shingles, "bark_dark": bark_dark, "far": far_trees}
    for k in which:
        a = fns[k]()
        Image.fromarray(a).save(f"{out}/{k}.png")
        print(k, a.shape)
