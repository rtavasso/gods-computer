"""Texture images for the three habitats (the meadow, the pond, the woods),
painted with numpy and Pillow from seeded noise and hand-placed strokes,
in the same hand as yard_tex (whose helpers this reuses: periodic fbm,
blur, the wrapping Canvas, leaves, bleed). Albedo only. Each function
returns an sRGB uint8 array, rows from the top. Atlases are RGBA cutouts
whose cards grow from the middle of a cell's bottom edge.

    python3 blender/birds/place_tex.py [names...]   # previews to /tmp/place-tex
"""

from __future__ import annotations

import math

import numpy as np
from PIL import Image

import yard_tex as T
from yard_tex import Canvas, blur, bleed, col, fbm, lerp, norm01, sstep, to8

# ---------------------------------------------------------------- atlas plumbing


class Atlas:
    """A W x H RGBA atlas of named cells (pixel rects); `cells()` gives their
    UV rects (v up) for place_lib.cards, with '_aspect' = W / H."""

    def __init__(self, w: int, h: int, layout: dict[str, tuple[int, int, int, int]], ss: int = 2):
        self.w, self.h, self.ss = w, h, ss
        self.layout = layout  # name -> (x, y_top, w, h) in px
        self.cv = Canvas(w, h, (0, 0, 0, 0), ss=ss, mode="RGBA", wrap=False)
        self.done = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))

    def px(self, name: str):
        return self.layout[name]

    def close(self, name: str) -> None:
        x, y, w, h = (v * self.ss for v in self.layout[name])
        self.done.paste(self.cv.im.crop((x, y, x + w, y + h)), (x, y))
        self.cv.im.paste((0, 0, 0, 0), (0, 0, self.w * self.ss, self.h * self.ss))

    def cells(self) -> dict:
        out: dict = {"_aspect": self.w / self.h}
        for k, (x, y, w, h) in self.layout.items():
            out[k] = (x / self.w, 1 - (y + h) / self.h, (x + w) / self.w, 1 - y / self.h)
        return out

    def result(self, tone_seed: int = 5) -> np.ndarray:
        out = np.asarray(self.done.resize((self.w, self.h), Image.LANCZOS)).copy()
        nz = fbm(self.h, tone_seed, 0.6, lo=24, m=self.w) + 0.5 * fbm(self.h, tone_seed + 1, 1.2, lo=4, m=self.w)
        out[..., :3] = to8(out[..., :3].astype(np.float64) * (1 + 0.05 * nz)[..., None])
        return bleed(out)


def stroke_blade(cv: Canvas, x0, y0, a, Lb, bend, w0, colr, steps: int = 8):
    """A tapering blade from (x0, y0) at angle a (radians, image space), its
    tip curving by `bend`; returns its centreline."""
    pts = []
    for t in np.linspace(0, 1, steps):
        aa = a + bend * t * t
        if not pts:
            pts.append((x0, y0))
        else:
            px, py = pts[-1]
            pts.append((px + math.cos(aa) * Lb / (steps - 1), py + math.sin(aa) * Lb / (steps - 1)))
    left, right = [], []
    for i, (px, py) in enumerate(pts):
        t = i / (steps - 1)
        j = min(i, steps - 2)
        dx, dy = pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]
        dl = math.hypot(dx, dy) + 1e-6
        nx, ny = -dy / dl, dx / dl
        w = w0 * (1 - t) ** 0.7 / 2
        left.append((px + nx * w, py + ny * w))
        right.append((px - nx * w, py - ny * w))
    cv.poly(left + right[::-1], colr)
    return pts


def polyline(cv: Canvas, pts, w0, w1, colr):
    n = len(pts) - 1
    for i in range(n):
        cv.line([pts[i], pts[i + 1]], colr, w0 + (w1 - w0) * i / max(n, 1))


def curve(x0, y0, a, Lb, bend, steps=10):
    pts = [(x0, y0)]
    for k in range(1, steps + 1):
        t = k / steps
        aa = a + bend * t
        px, py = pts[-1]
        pts.append((px + math.cos(aa) * Lb / steps, py + math.sin(aa) * Lb / steps))
    return pts


GRASS_G = [(96, 122, 52), (112, 134, 60), (128, 146, 70), (84, 110, 46), (140, 150, 84)]
STRAW = [(176, 160, 104), (190, 172, 118), (160, 140, 92), (204, 188, 140)]


def grass_tuft(cv: Canvas, r, ox, oy, cw, ch, n=55, h0=0.45, h1=0.98, straw=0.25, heads=True, spread=0.22, widths=(2.6, 4.6)):
    """A tuft of meadow grass from the middle of the cell's bottom: blades
    in late-summer greens and straw, with a few seed heads on fine stems."""
    bx = ox + cw * 0.5
    by = oy + ch
    for k in range(n):
        g = STRAW[int(r.integers(0, len(STRAW)))] if r.random() < straw else GRASS_G[int(r.integers(0, len(GRASS_G)))]
        g = col(g, r.uniform(0.82, 1.1))
        a = -math.pi / 2 + r.normal(0, spread)
        stroke_blade(cv, bx + r.normal(0, cw * 0.07), by, a, ch * r.uniform(h0, h1) * 0.85, r.normal(0, 0.45),
                     r.uniform(*widths), (*g, 255))
    if heads:
        for k in range(int(n * 0.16)):
            a = -math.pi / 2 + r.normal(0, spread * 0.8)
            Ls = ch * r.uniform(0.75, 0.97)
            pts = curve(bx + r.normal(0, cw * 0.05), by, a, Ls, r.normal(0, 0.25), 12)
            sc = col((150, 136, 90), r.uniform(0.85, 1.1))
            polyline(cv, pts, 1.6, 1.0, (*sc, 255))
            # a nodding panicle: short spikelets off the last quarter
            tx, ty = pts[-1]
            for i in range(14):
                t = 0.75 + 0.25 * i / 14
                j = min(int(t * 12), 11)
                px, py = pts[j]
                side = 1 if i % 2 else -1
                aa = a + side * r.uniform(0.35, 0.8)
                L2 = r.uniform(6, 13) * (1.2 - t)
                c2 = col((182, 160, 108), r.uniform(0.8, 1.15))
                cv.line([(px, py), (px + math.cos(aa) * L2, py + math.sin(aa) * L2)], (*c2, 255), 1.0)
                cv.ellipse(px + math.cos(aa) * L2, py + math.sin(aa) * L2, 2.2, 1.0, (*c2, 255), aa, 6)


def leafy_stem(cv: Canvas, r, pts, leaf_col, n_leaves, leaf_len, leaf_w, shape="narrow", start=0.05, stop=0.8, droop=0.5):
    """Lance leaves alternating up a stem polyline."""
    m = len(pts) - 1
    for i in range(n_leaves):
        t = start + (stop - start) * (i + 0.5) / n_leaves
        j = min(int(t * m), m - 1)
        px, py = pts[j]
        dx, dy = pts[j + 1][0] - px, pts[j + 1][1] - py
        sa = math.atan2(dy, dx)
        side = 1 if i % 2 else -1
        ang = sa + side * r.uniform(0.6, 1.0) + side * droop * 0.3
        Ll = leaf_len * r.uniform(0.8, 1.15) * (1.15 - 0.4 * t)
        g = col(leaf_col, r.uniform(0.85, 1.12))
        T.draw_leaf(cv, px, py, ang, Ll, Ll * leaf_w, (*g, 255), r, shape=shape, serr=1, vein=True, fold=r.random())


# ---------------------------------------------------------------- meadow


def _goldenrod(cv: Canvas, r, ox, oy, cw, ch, stems=7):
    """Canada goldenrod: tall leafy stems ending in an arching pyramid of
    one-sided yellow plumes."""
    bx, by = ox + cw * 0.5, oy + ch
    for s in range(stems):
        a = -math.pi / 2 + r.normal(0, 0.12)
        Ls = ch * r.uniform(0.7, 0.96)
        pts = curve(bx + r.normal(0, cw * 0.08), by, a, Ls, r.normal(0, 0.12), 16)
        polyline(cv, pts, 3.0, 2.0, (*col((104, 120, 62), r.uniform(0.9, 1.1)), 255))
        leafy_stem(cv, r, pts, (88, 116, 52), 16, ch * 0.13, 0.2, stop=0.72)
        # the plume: branches off the top fifth arching out, florets on their upper side
        top = pts[int(len(pts) * 0.72):]
        for i, (px, py) in enumerate(top):
            for side in (-1, 1):
                if r.random() < 0.2:
                    continue
                Lb = cw * r.uniform(0.18, 0.32) * (1.1 - i / len(top) * 0.7)
                aa = -math.pi / 2 + side * r.uniform(0.6, 1.1)
                br = curve(px, py, aa, Lb, side * r.uniform(0.9, 1.5), 7)
                polyline(cv, br, 1.4, 0.8, (120, 128, 70, 255))
                for k, (qx, qy) in enumerate(br[1:]):
                    for _ in range(3):
                        y = col((226, 186, 40), r.uniform(0.82, 1.12))
                        cv.ellipse(qx + r.normal(0, 1.5), qy - r.uniform(0, 4), r.uniform(1.6, 2.8), r.uniform(1.4, 2.4), (*y, 255), 0, 6)
        for _ in range(26):
            px, py = top[-1]
            y = col((236, 198, 52), r.uniform(0.85, 1.1))
            cv.ellipse(px + r.normal(0, 5), py + r.normal(0, 6), 2.4, 2.0, (*y, 255), 0, 6)


def _coneflower(cv: Canvas, r, ox, oy, cw, ch, stems=6):
    """Purple coneflower: rough stems, a few lance leaves, each head a
    spiky orange-brown dome with drooping pink-purple rays."""
    bx, by = ox + cw * 0.5, oy + ch
    # basal leaves
    for k in range(9):
        a = -math.pi / 2 + r.normal(0, 0.7)
        T.draw_leaf(cv, bx + r.normal(0, 8), by - r.uniform(0, 12), a, ch * r.uniform(0.15, 0.22), ch * 0.045,
                    (*col((76, 100, 46), r.uniform(0.85, 1.1)), 255), r, shape="narrow", serr=1, vein=True, fold=r.random())
    for s in range(stems):
        a = -math.pi / 2 + r.normal(0, 0.18)
        Ls = ch * r.uniform(0.55, 0.92)
        pts = curve(bx + r.normal(0, cw * 0.06), by, a, Ls, r.normal(0, 0.15), 12)
        polyline(cv, pts, 2.6, 2.0, (*col((92, 106, 58), r.uniform(0.9, 1.1)), 255))
        leafy_stem(cv, r, pts, (80, 104, 50), 4, ch * 0.12, 0.24, stop=0.6)
        hx, hy = pts[-1]
        R = cw * r.uniform(0.11, 0.15)
        tilt = r.uniform(0.35, 0.65)
        # rays droop down from the cone's rim: long pink straps, notched tips
        for i in range(15):
            aa = math.pi * (-0.05 + 1.1 * i / 14) + r.normal(0, 0.05)
            c = col((198, 110, 162), r.uniform(0.85, 1.1))
            x1, y1 = hx + math.cos(aa) * R * 0.42, hy - R * 0.05 + abs(math.sin(aa)) * R * 0.12
            out = math.cos(aa)
            Lr = R * r.uniform(1.1, 1.45)
            dx, dy = out * 0.55, 0.85
            dl = math.hypot(dx, dy)
            dx, dy = dx / dl, dy / dl
            w = R * 0.2
            nx, ny = -dy, dx
            tip = (x1 + dx * Lr, y1 + dy * Lr)
            mid = (x1 + dx * Lr * 0.5 + out * R * 0.06, y1 + dy * Lr * 0.5)
            poly = [(x1 + nx * w * 0.35, y1 + ny * w * 0.35), (mid[0] + nx * w * 0.5, mid[1] + ny * w * 0.5),
                    (tip[0] + nx * w * 0.35, tip[1] + ny * w * 0.35), (tip[0], tip[1] - dy * w * 0.25),
                    (tip[0] - nx * w * 0.35, tip[1] - ny * w * 0.35), (mid[0] - nx * w * 0.5, mid[1] - ny * w * 0.5),
                    (x1 - nx * w * 0.35, y1 - ny * w * 0.35)]
            cv.poly(poly, (*c, 255))
            cv.line([(x1, y1), mid], (*col(c, 0.85), 255), 0.8)
        # the cone: a dome of orange-brown spines
        cv.ellipse(hx, hy - R * 0.1, R * 0.46, R * 0.46 * (0.55 + tilt * 0.5), (*col((150, 76, 30), 1.0), 255), 0, 14)
        for _ in range(40):
            a2 = r.uniform(math.pi, 2 * math.pi)
            q = math.sqrt(r.random())
            px = hx + math.cos(a2) * R * 0.42 * q
            py = hy - R * 0.1 + math.sin(a2) * R * 0.42 * q * 0.9
            c = col((196, 110, 40), r.uniform(0.75, 1.15))
            cv.ellipse(px, py, 1.6, 1.6, (*c, 255), 0, 5)


def _qal(cv: Canvas, r, ox, oy, cw, ch, stems=5):
    """Queen Anne's lace: bristly stems, ferny leaves low, each topped by a
    flat, lacy white umbel seen a little from the side, a dark floret in
    the middle of some."""
    bx, by = ox + cw * 0.5, oy + ch
    for k in range(10):
        a = -math.pi / 2 + r.normal(0, 0.6)
        Lf = ch * r.uniform(0.14, 0.22)
        pts = curve(bx + r.normal(0, 8), by, a, Lf, r.normal(0, 0.4), 6)
        polyline(cv, pts, 1.6, 0.8, (86, 110, 52, 255))
        for i, (px, py) in enumerate(pts[1:]):
            for sd in (-1, 1):
                aa = a + sd * 1.0
                for j in range(3):
                    l2 = Lf * 0.12 * (1 - i / 7)
                    cv.line([(px, py), (px + math.cos(aa + j * 0.3 * sd) * l2, py + math.sin(aa + j * 0.3 * sd) * l2)], (*col((90, 116, 54), r.uniform(0.85, 1.1)), 255), 1.4)
    for s in range(stems):
        a = -math.pi / 2 + r.normal(0, 0.16)
        Ls = ch * r.uniform(0.6, 0.95)
        pts = curve(bx + r.normal(0, cw * 0.06), by, a, Ls, r.normal(0, 0.12), 12)
        polyline(cv, pts, 2.2, 1.6, (*col((104, 120, 66), r.uniform(0.9, 1.1)), 255))
        hx, hy = pts[-1]
        R = cw * r.uniform(0.17, 0.23)
        tilt = r.uniform(0.22, 0.4)
        # rays of the umbel from the stem top up to the umbellets
        um = []
        for i in range(18):
            aa = 2 * math.pi * i / 18 + r.normal(0, 0.08)
            q = r.uniform(0.6, 1.0)
            ux, uy = hx + math.cos(aa) * R * q, hy - R * 0.25 + math.sin(aa) * R * q * tilt
            cv.line([(hx, hy + R * 0.15), (ux, uy)], (126, 140, 90, 255), 0.9)
            um.append((ux, uy))
        um.sort(key=lambda p: p[1])
        for ux, uy in um:
            for _ in range(9):
                c = col((246, 244, 232), r.uniform(0.86, 1.0))
                cv.ellipse(ux + r.normal(0, R * 0.07), uy + r.normal(0, R * 0.035), 2.0, 1.6, (*c, 255), 0, 6)
        if r.random() < 0.7:
            cv.ellipse(hx, hy - R * 0.25, 2.4, 2.0, (70, 34, 44, 255), 0, 8)


def _blackeyed(cv: Canvas, r, ox, oy, cw, ch, stems=8):
    bx, by = ox + cw * 0.5, oy + ch
    for k in range(10):
        a = -math.pi / 2 + r.normal(0, 0.7)
        T.draw_leaf(cv, bx + r.normal(0, 8), by - r.uniform(0, 10), a, ch * r.uniform(0.12, 0.18), ch * 0.05,
                    (*col((70, 96, 42), r.uniform(0.85, 1.1)), 255), r, shape="ovate", serr=0, vein=True, fold=r.random())
    for s in range(stems):
        a = -math.pi / 2 + r.normal(0, 0.22)
        pts = curve(bx + r.normal(0, cw * 0.06), by, a, ch * r.uniform(0.42, 0.72), r.normal(0, 0.2), 10)
        polyline(cv, pts, 2.0, 1.5, (86, 104, 52, 255))
        hx, hy = pts[-1]
        R = cw * r.uniform(0.09, 0.12)
        tilt = r.uniform(0.45, 0.75)
        for i in range(13):
            aa = 2 * math.pi * i / 13 + r.normal(0, 0.06)
            c = col((236, 176, 30), r.uniform(0.9, 1.08))
            px, py = math.cos(aa) * R * 0.6, math.sin(aa) * R * 0.6 * tilt
            cv.ellipse(hx + px, hy + py, R * 0.55, R * 0.18, (*c, 255), math.atan2(math.sin(aa) * tilt, math.cos(aa)), 8)
        cv.ellipse(hx, hy, R * 0.32, R * 0.3 * (0.6 + tilt * 0.4), (52, 30, 20, 255), 0, 10)


def _asters(cv: Canvas, r, ox, oy, cw, ch):
    """Fleabane and white asters: a bushy clump of tiny daisies."""
    bx, by = ox + cw * 0.5, oy + ch
    heads = []
    for s in range(9):
        a = -math.pi / 2 + r.normal(0, 0.3)
        pts = curve(bx + r.normal(0, cw * 0.06), by, a, ch * r.uniform(0.35, 0.7), r.normal(0, 0.3), 10)
        polyline(cv, pts, 1.6, 1.0, (92, 110, 58, 255))
        leafy_stem(cv, r, pts, (84, 108, 52), 6, ch * 0.07, 0.25, stop=0.7)
        for i in range(5):
            j = int(len(pts) * r.uniform(0.6, 1.0)) - 1
            px, py = pts[j]
            aa = a + r.normal(0, 0.9)
            L2 = r.uniform(8, 18)
            cv.line([(px, py), (px + math.cos(aa) * L2, py + math.sin(aa) * L2)], (96, 114, 62, 255), 0.9)
            heads.append((px + math.cos(aa) * L2, py + math.sin(aa) * L2))
    for hx, hy in heads:
        R = r.uniform(4.5, 6.5)
        for i in range(12):
            aa = 2 * math.pi * i / 12
            c = col((236, 232, 240) if r.random() < 0.6 else (212, 198, 232), r.uniform(0.92, 1.02))
            cv.ellipse(hx + math.cos(aa) * R * 0.5, hy + math.sin(aa) * R * 0.4, R * 0.45, R * 0.12, (*c, 255), aa, 6)
        cv.ellipse(hx, hy, R * 0.25, R * 0.22, (230, 190, 50, 255), 0, 6)


def _band(cv: Canvas, r, ox, oy, cw, ch, density=1.0, seed_off=0):
    """A strip of meadow seen from 10 to 40 m: a dense layered mass of grass
    with goldenrod plumes, purple, white and yellow specks over it, its top
    edge ragged with seedheads and stems."""
    for layer in range(3):
        k = int(900 * density) if layer < 2 else int(500 * density)
        for _ in range(k):
            x = ox + r.uniform(0, cw)
            hfr = r.uniform(0.35, 0.85) * (0.8 + 0.25 * layer)
            g = STRAW[int(r.integers(0, len(STRAW)))] if r.random() < 0.35 else GRASS_G[int(r.integers(0, len(GRASS_G)))]
            g = col(g, (0.62 + 0.18 * layer) * r.uniform(0.85, 1.1))
            stroke_blade(cv, x, oy + ch, -math.pi / 2 + r.normal(0, 0.18), ch * hfr, r.normal(0, 0.35), r.uniform(2.5, 4.5), (*g, 255), 6)
    # flowers: goldenrod plumes, coneflower and QAL dots, standing above the grass
    for _ in range(int(60 * density)):
        x = ox + r.uniform(0.02, 0.98) * cw
        y = oy + ch * r.uniform(0.12, 0.45)
        kind = r.choice(["gold", "gold", "gold", "pink", "white", "white", "yellow"])
        if kind == "gold":
            cv.line([(x, y + ch * 0.3), (x, y)], (110, 120, 66, 255), 1.4)
            for i in range(16):
                aa = -math.pi / 2 + r.normal(0, 0.7)
                Lq = r.uniform(4, 12)
                c = col((226, 186, 40), r.uniform(0.82, 1.12))
                cv.ellipse(x + math.cos(aa) * Lq, y + math.sin(aa) * Lq * 0.7, 2.4, 2.0, (*c, 255), 0, 6)
        elif kind == "pink":
            cv.line([(x, y + ch * 0.3), (x, y)], (100, 110, 60, 255), 1.2)
            cv.ellipse(x, y + 2, 6, 3.2, (*col((190, 104, 156), r.uniform(0.85, 1.1)), 255), 0, 8)
            cv.ellipse(x, y, 2.6, 2.2, (140, 70, 30, 255), 0, 6)
        elif kind == "white":
            cv.line([(x, y + ch * 0.3), (x, y)], (110, 124, 70, 255), 1.0)
            cv.ellipse(x, y, 8, 3.0, (*col((242, 240, 228), r.uniform(0.9, 1.0)), 255), 0, 10)
        else:
            cv.ellipse(x, y, 4, 2.4, (232, 176, 32, 255), 0, 8)
            cv.ellipse(x, y, 1.6, 1.4, (60, 34, 20, 255), 0, 6)


def meadow_atlas(seed: int = 301) -> tuple[np.ndarray, dict]:
    """2048 x 1024: the hawthorn's leafy twig and a spur cluster (square
    cells, for yard_tree's leaf cards), tall grass, goldenrod, coneflower,
    Queen Anne's lace, black-eyed Susan, asters, a fine grass, and two strips
    of distant meadow."""
    lay = {
        "haw_twig": (0, 0, 512, 512), "haw_spur": (512, 0, 512, 512),
        "tallgrass": (1024, 0, 256, 512), "goldenrod": (1280, 0, 256, 512),
        "coneflower": (1536, 0, 256, 512), "qal": (1792, 0, 256, 512),
        "band": (0, 512, 1024, 256), "band2": (0, 768, 1024, 256),
        "grass2": (1024, 512, 256, 512), "blackeyed": (1280, 512, 256, 512),
        "asters": (1536, 512, 256, 512), "bluestem": (1792, 512, 256, 512),
    }
    A = Atlas(2048, 1024, lay)
    r = np.random.default_rng(seed)
    cv = A.cv
    # hawthorn: a twig of small, deeply lobed leaves in alternate bunches, a few red haws
    for name in ("haw_twig", "haw_spur"):
        ox, oy, cw, ch = A.px(name)
        greens = [(70, 104, 44), (82, 116, 50), (62, 94, 40), (94, 124, 56)]
        if name == "haw_twig":
            stem_pts = [(ox + cw * 0.5 + math.sin(t * 2.4) * cw * 0.05, oy + ch - t * ch * 0.94) for t in np.linspace(0, 1, 18)]
            polyline(cv, stem_pts, 7, 2.5, (96, 82, 70, 255))
            nodes = [stem_pts[k] for k in range(2, 18, 2)]
            # side shoots, spreading the leaves across the square card
            for k in range(3, 16, 3):
                px, py = stem_pts[k]
                side = 1 if k % 2 else -1
                sh = curve(px, py, -math.pi / 2 + side * r.uniform(0.7, 1.1), cw * r.uniform(0.22, 0.34), -side * 0.4, 6)
                polyline(cv, sh, 3.5, 1.5, (98, 84, 72, 255))
                nodes += [sh[2], sh[4], sh[6]]
                # a thorn
                cv.line([(px, py), (px - side * 14, py - 6)], (80, 66, 56, 255), 2.0)
        else:
            cx, cy = ox + cw * 0.5, oy + ch * 0.62
            polyline(cv, [(ox + cw * 0.5, oy + ch), (cx, cy)], 8, 6, (92, 78, 66, 255))
            nodes = [(cx + r.normal(0, 70), cy + r.normal(-20, 60)) for _ in range(9)] + [(cx, cy)]
            for nx_, ny_ in nodes[:-1]:
                polyline(cv, [(cx, cy), (nx_, ny_)], 4, 2, (96, 82, 70, 255))
        for i, (px, py) in enumerate(nodes):
            k = 5 if name == "haw_spur" else 4
            for j in range(k):
                ang = -math.pi / 2 + r.normal(0, 1.0)
                Ll = ch * r.uniform(0.075, 0.11)
                g = greens[int(r.integers(0, len(greens)))]
                _lobed_leaf(cv, px, py, ang, Ll, (*col(g, r.uniform(0.9, 1.1)), 255), r)
            if r.random() < 0.55:
                # a cluster of haws
                for _ in range(int(r.integers(3, 7))):
                    hx, hy = px + r.normal(0, 12), py + r.normal(0, 10) + 10
                    cv.line([(px, py), (hx, hy)], (110, 90, 60, 255), 1.2)
                    cv.ellipse(hx, hy, 6.5, 7.0, (*col((178, 36, 30), r.uniform(0.85, 1.1)), 255), 0, 10)
                    cv.ellipse(hx - 2, hy - 2.5, 2.0, 1.6, (232, 120, 100, 255), 0, 6)
                    cv.ellipse(hx, hy + 6, 1.6, 1.2, (60, 30, 24, 255), 0, 5)
        A.close(name)
    ox, oy, cw, ch = A.px("tallgrass")
    grass_tuft(cv, r, ox, oy, cw, ch, n=70, h0=0.5, h1=0.97, straw=0.3)
    A.close("tallgrass")
    ox, oy, cw, ch = A.px("grass2")
    grass_tuft(cv, r, ox, oy, cw, ch, n=60, h0=0.3, h1=0.75, straw=0.15, heads=True, spread=0.35, widths=(2.2, 3.6))
    A.close("grass2")
    ox, oy, cw, ch = A.px("bluestem")
    # big bluestem: tall blue-green to bronze culms, three-fingered "turkey foot" heads
    bx, by = ox + cw * 0.5, oy + ch
    for k in range(40):
        g = col([(106, 122, 92), (124, 110, 80), (142, 104, 70), (96, 116, 80)][int(r.integers(0, 4))], r.uniform(0.85, 1.1))
        stroke_blade(cv, bx + r.normal(0, cw * 0.06), by, -math.pi / 2 + r.normal(0, 0.2), ch * r.uniform(0.3, 0.6), r.normal(0, 0.5), r.uniform(2.6, 4), (*g, 255))
    for k in range(9):
        pts = curve(bx + r.normal(0, cw * 0.05), by, -math.pi / 2 + r.normal(0, 0.1), ch * r.uniform(0.78, 0.97), r.normal(0, 0.12), 14)
        polyline(cv, pts, 2.2, 1.4, (*col((132, 92, 70), r.uniform(0.85, 1.1)), 255))
        tx, ty = pts[-1]
        for f in (-0.35, 0.0, 0.3):
            fp = curve(tx, ty, -math.pi / 2 + f + r.normal(0, 0.1), r.uniform(26, 40), f * 0.6, 6)
            polyline(cv, fp, 2.4, 1.2, (*col((120, 78, 66), r.uniform(0.85, 1.1)), 255))
    A.close("bluestem")
    for name, fn in (("goldenrod", _goldenrod), ("coneflower", _coneflower), ("qal", _qal), ("blackeyed", _blackeyed), ("asters", _asters)):
        ox, oy, cw, ch = A.px(name)
        fn(cv, r, ox, oy, cw, ch)
        A.close(name)
    for name, dens in (("band", 1.0), ("band2", 0.8)):
        ox, oy, cw, ch = A.px(name)
        _band(cv, r, ox, oy, cw, ch, dens)
        A.close(name)
    return A.result(seed + 9), A.cells()


def _lobed_leaf(cv: Canvas, x, y, ang, L, color, r):
    """A hawthorn leaf: a wedge-shaped base and three to five rounded lobes
    cut deep by narrow sinuses, a fine tooth on the lobe tips."""
    ca, sa = math.cos(ang), math.sin(ang)
    lobes = int(r.integers(1, 3)) * 2 + 1
    pts = [(x, y)]
    for i in range(61):
        th = (i / 60 - 0.5) * 2  # -1..1 across the blade
        a = th * math.pi * 0.62
        env = L * (0.25 + 0.75 * max(0.0, math.cos(a * 0.85)) ** 0.5)
        cut = 0.5 + 0.5 * math.cos(th * lobes * math.pi)
        rr = env * (1 - 0.42 * (1 - cut) ** 3) if abs(th) < 0.92 else env * 0.5
        rr *= 1 + 0.03 * math.sin(i * 2.7)
        px, py = rr * math.cos(a), rr * math.sin(a) * 0.8
        pts.append((x + px * ca - py * sa, y + px * sa + py * ca))
    cv.poly(pts, color)
    c2 = col(color[:3], 1.18) + (255,)
    cv.line([(x, y), (x + L * 0.85 * ca, y + L * 0.85 * sa)], c2, 1.0)
    for k in (-1, 1):
        a = k * math.pi * 0.3
        cv.line([(x + L * 0.15 * ca, y + L * 0.15 * sa), (x + L * 0.7 * (ca * math.cos(a) - sa * math.sin(a) * 0.8),
                 y + L * 0.7 * (sa * math.cos(a) + ca * math.sin(a) * 0.8))], c2, 0.7)


def meadow_ground(n: int = 1024, seed: int = 311) -> np.ndarray:
    """The meadow's floor between the plants, from above and at a slant:
    dense, matted thatch of last year's straw and this year's green, the
    odd flower dropped into it."""
    r = np.random.default_rng(seed)
    low = fbm(n, seed, 1.5, hi=10)
    base = lerp(np.array([92, 96, 56.0]), np.array([136, 128, 80.0]), norm01(low))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(base)).resize((n * 2, n * 2))
    from PIL import ImageDraw
    cv.d = ImageDraw.Draw(cv.im)
    patch = norm01(blur(r.standard_normal((n, n)), 28))
    nb = int(n * n * 0.03)
    for k in range(nb):
        layer = k / nb
        x, y = r.random() * n, r.random() * n
        pv = patch[int(y) % n, int(x) % n]
        a = r.normal(-math.pi / 2, 0.75)
        Lb = r.uniform(9, 22)
        g = STRAW[int(r.integers(0, len(STRAW)))] if r.random() < 0.3 + 0.3 * pv else GRASS_G[int(r.integers(0, len(GRASS_G)))]
        kk = 0.8 + 0.45 * layer + 0.1 * (pv - 0.5)
        stroke_blade(cv, x, y, a, Lb, r.normal(0, 0.5), r.uniform(1.2, 2.2), col(g, kk, 6, r), 5)
    # flowers fallen into it: goldenrod, white, purple specks
    for _ in range(int(n * n * 0.0012)):
        x, y = r.random() * n, r.random() * n
        c = [(224, 184, 40), (240, 236, 224), (184, 100, 150), (232, 176, 32)][int(r.integers(0, 4))]
        cv.ellipse(x, y, r.uniform(1.6, 3.0), r.uniform(1.2, 2.2), col(c, r.uniform(0.85, 1.1)), r.random() * 3, 6)
    return cv.result()


def mown_path(n: int = 512, seed: int = 321) -> np.ndarray:
    """A mown path through the meadow: short, uneven grass in yellow-greens,
    windrows of dried clippings, plantain and clover leaves, bare spots."""
    r = np.random.default_rng(seed)
    low = fbm(n, seed, 1.6, hi=12)
    base = lerp(np.array([70, 80, 40.0]), np.array([104, 106, 58.0]), norm01(low))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(base)).resize((n * 2, n * 2))
    from PIL import ImageDraw
    cv.d = ImageDraw.Draw(cv.im)
    greens = [(96, 122, 52), (110, 134, 58), (124, 142, 66), (88, 112, 44), (136, 148, 76)]
    for k in range(int(n * n * 0.04)):
        x, y = r.random() * n, r.random() * n
        a = r.uniform(0, 2 * math.pi)
        g = greens[int(r.integers(0, len(greens)))]
        stroke_blade(cv, x, y, a, r.uniform(4, 9), r.normal(0, 0.3), r.uniform(1.0, 1.7), col(g, r.uniform(0.75, 1.15), 6, r), 4)
    # plantain rosettes and clover
    for _ in range(int(n * n * 0.00012)):
        x, y = r.random() * n, r.random() * n
        for i in range(6):
            a = 2 * math.pi * i / 6 + r.normal(0, 0.2)
            T.draw_leaf(cv, x, y, a, r.uniform(12, 20), r.uniform(6, 9), col((74, 104, 46), r.uniform(0.85, 1.1)), r, shape="ovate", serr=0, vein=True)
    for _ in range(int(n * n * 0.0007)):
        x, y = r.random() * n, r.random() * n
        rot, s = r.random() * 6.28, r.uniform(2.0, 3.2)
        g = col((88, 124, 54), r.uniform(0.85, 1.15))
        for i in range(3):
            aa = rot + i * 2 * math.pi / 3
            cv.ellipse(x + math.cos(aa) * s, y + math.sin(aa) * s, s * 1.05, s * 0.9, g, aa, 10)
    # windrows of clippings: wavy bands of straw-coloured bits along the path (along v)
    for band in range(3):
        cx = n * (0.2 + 0.3 * band) + r.normal(0, 10)
        for _ in range(int(n * 1.1)):
            y = r.random() * n
            x = cx + 18 * math.sin(y / n * 2 * math.pi * 2 + band) + r.normal(0, 14)
            a = r.uniform(0, math.pi)
            c = STRAW[int(r.integers(0, len(STRAW)))]
            cv.line([(x, y), (x + math.cos(a) * r.uniform(4, 10), y + math.sin(a) * r.uniform(4, 10))], col(c, r.uniform(0.85, 1.15)), r.uniform(0.8, 1.4))
    return cv.result()


def stems_atlas(n: int = 512, seed: int = 331) -> tuple[np.ndarray, dict]:
    """Small textures for the near seedheads, as cells of one image: a dry
    teasel head's spines and bracts, a mullein spike's packed brown seed
    capsules, a dry tan stem (ridged, along v), a green stem."""
    r = np.random.default_rng(seed)
    h = n // 2
    out = np.zeros((n, n, 3))
    # teasel (top left): tan, rows of hooked spines in a diagonal lattice
    yy, xx = np.mgrid[0:h, 0:h] / h
    a = (xx * 9 + yy * 14) % 1.0
    b = (xx * 9 - yy * 14) % 1.0
    sp = np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b))
    spine = sstep(0.12, 0.02, sp)
    tone = 0.5 + 0.2 * fbm(h, seed, 1.2)
    c = lerp(np.array([150, 120, 80.0]), np.array([196, 170, 124.0]), np.clip(tone, 0, 1))
    c = lerp(c, np.array([92, 70, 46.0]), sstep(0.25, 0.1, sp) * 0.6)
    c = lerp(c, np.array([224, 206, 170.0]), spine * 0.8)
    out[:h, :h] = c
    # mullein (top right): knobbly dark brown capsules
    f1, f2, idx = T.worley(h, seed + 3, 260)
    cap = sstep(0.0, 6.0, f2 - f1)
    tone = np.random.default_rng(seed + 4).random(260)[idx]
    c = lerp(np.array([58, 42, 30.0]), np.array([112, 86, 58.0]), np.clip(0.3 + 0.5 * tone, 0, 1))
    c = c * (0.62 + 0.38 * cap)[..., None]
    out[:h, h:] = c
    # dry stem (bottom left): tan with fine ridges along v
    ridge = 0.5 + 0.5 * np.sin(xx * 2 * math.pi * 10 + 0.4 * fbm(h, seed + 5, 1.5, sx=1.0, sy=8.0))
    c = lerp(np.array([132, 110, 78.0]), np.array([182, 160, 118.0]), np.clip(0.4 + 0.4 * ridge + 0.15 * fbm(h, seed + 6, 1.0, sx=1.0, sy=6.0), 0, 1))
    out[h:, :h] = c
    # green stem (bottom right): green with fine hairs and darker ridges
    c = lerp(np.array([70, 94, 44.0]), np.array([104, 128, 62.0]), np.clip(0.4 + 0.4 * ridge + 0.15 * fbm(h, seed + 7, 1.0, sx=1.0, sy=6.0), 0, 1))
    out[h:, h:] = c
    cells = {"teasel": (0.0, 0.5, 0.5, 1.0), "mullein": (0.5, 0.5, 1.0, 1.0), "drystem": (0.0, 0.0, 0.5, 0.5), "greenstem": (0.5, 0.0, 1.0, 0.5)}
    return to8(out), cells


def stems(seed: int = 331) -> dict[str, np.ndarray]:
    """The four stem textures, 256 px each, each tiling on its own."""
    a, _ = stems_atlas(512, seed)
    return {"teasel": a[:256, :256], "mullein": a[:256, 256:], "drystem": a[256:, :256], "greenstem": a[256:, 256:]}


# ---------------------------------------------------------------- the pond

CAT_G = [(92, 118, 70), (104, 128, 76), (84, 108, 64), (118, 136, 82), (98, 122, 84)]
CAT_DRY = [(176, 156, 104), (160, 136, 88), (188, 170, 120)]


def _strap(cv: Canvas, r, x, y, a, Lb, w0, bend, colr, twist: float = 0.0):
    """A long flat leaf (cattail, iris): a strap that narrows only near its
    tip, with a pale midline where it twists to show its edge."""
    steps = 10
    pts = [(x, y)]
    for k in range(1, steps + 1):
        t = k / steps
        aa = a + bend * t * t
        px, py = pts[-1]
        pts.append((px + math.cos(aa) * Lb / steps, py + math.sin(aa) * Lb / steps))
    left, right = [], []
    for i, (px, py) in enumerate(pts):
        t = i / steps
        j = min(i, steps - 1)
        dx, dy = pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]
        dl = math.hypot(dx, dy) + 1e-6
        nx, ny = -dy / dl, dx / dl
        w = w0 * (1.0 if t < 0.7 else (1 - t) / 0.3) * (0.55 + 0.45 * abs(math.cos(twist + t * 2.2))) / 2
        left.append((px + nx * w, py + ny * w))
        right.append((px - nx * w, py - ny * w))
    cv.poly(left + right[::-1], colr)
    return pts


def _cattail_clump(cv: Canvas, r, ox, oy, cw, ch, spikes: int = 3, leaves: int = 26):
    """A clump of cattail seen side on: tall straps, the outer ones arching,
    a few gone straw at the tips; stiff stems with the brown spike and its
    thin tip above the leaves."""
    bx, by = ox + cw * 0.5, oy + ch
    stems = []
    for k in range(spikes):
        x0 = bx + r.normal(0, cw * 0.08)
        top = by - ch * r.uniform(0.6, 0.72)
        stems.append((x0, top))
    for layer in range(2):
        for k in range(leaves // 2):
            a = -math.pi / 2 + r.normal(0, 0.16 + 0.1 * layer)
            Lb = ch * r.uniform(0.55, 0.92)
            g = CAT_G[int(r.integers(0, len(CAT_G)))]
            g = col(g, r.uniform(0.82, 1.08) * (0.88 + 0.12 * layer))
            bend = math.copysign(r.uniform(0.1, 0.7), a + math.pi / 2) * (1 if r.random() < 0.8 else -1)
            pts = _strap(cv, r, bx + r.normal(0, cw * 0.06), by, a, Lb, r.uniform(7, 11), bend, (*g, 255), r.uniform(0, 3))
            if r.random() < 0.3:
                # the tip dried to straw
                tip = pts[7:]
                dc = CAT_DRY[int(r.integers(0, len(CAT_DRY)))]
                polyline(cv, tip, 5, 1.5, (*col(dc, r.uniform(0.9, 1.05)), 255))
    for x0, top in stems:
        stem = [(x0 + (bx - x0) * 0.2 * (1 - t), by - (by - top) * t) for t in np.linspace(0, 1, 8)]
        polyline(cv, stem, 4.0, 2.6, (*col((118, 128, 78), r.uniform(0.9, 1.05)), 255))
        sx, sy = stem[-1]
        sl = ch * r.uniform(0.11, 0.15)
        y0 = sy + ch * 0.05
        # the spike: dark brown, velvety, a highlight down one side
        cv.poly([(sx - 7.5, y0), (sx + 7.5, y0), (sx + 7, y0 - sl), (sx - 7, y0 - sl)], (*col((92, 62, 40), r.uniform(0.9, 1.1)), 255))
        cv.ellipse(sx, y0, 7.5, 4, (*col((88, 58, 38), 1.0), 255), 0, 10)
        cv.ellipse(sx, y0 - sl, 7, 4, (*col((96, 66, 44), 1.0), 255), 0, 10)
        cv.line([(sx - 3.5, y0 - 3), (sx - 3.5, y0 - sl + 3)], (128, 94, 66, 255), 2.2)
        # the bare tip
        cv.line([(sx, y0 - sl), (sx + r.normal(0, 2), y0 - sl - ch * 0.08)], (150, 132, 96, 255), 2.0)


def _reeds(cv: Canvas, r, ox, oy, cw, ch, stems: int = 9):
    """Common reed: tall straight canes with long leaves held out at angles,
    and soft purple-brown plumes nodding at the top."""
    bx, by = ox + cw * 0.5, oy + ch
    for k in range(stems):
        x0 = bx + r.normal(0, cw * 0.14)
        top = by - ch * r.uniform(0.7, 0.98)
        lean = r.normal(0, 0.06)
        pts = [(x0 + lean * (by - (by - (by - top) * t)) * 0.3, by - (by - top) * t) for t in np.linspace(0, 1, 12)]
        polyline(cv, pts, 3.2, 2.0, (*col((150, 150, 96), r.uniform(0.85, 1.05)), 255))
        for i in range(2, 10, 1):
            px, py = pts[i]
            side = 1 if (i + k) % 2 else -1
            a = -math.pi / 2 + side * r.uniform(0.6, 1.2)
            g = col((112, 130, 76), r.uniform(0.82, 1.1))
            stroke_blade(cv, px, py, a, ch * r.uniform(0.1, 0.18), side * r.uniform(0.3, 0.9), r.uniform(4, 6.5), (*g, 255), 7)
        # the plume
        tx, ty = pts[-1]
        for i in range(60):
            a = -math.pi / 2 + r.normal(0.35, 0.45)
            Lp = r.uniform(10, 34)
            c = col((128, 98, 96), r.uniform(0.85, 1.2))
            y0 = ty + r.uniform(0, 26)
            cv.line([(tx, y0), (tx + math.cos(a) * Lp * 0.6, y0 + math.sin(a) * Lp * 0.3 + Lp * 0.5)], (*c, 255), 1.4)


def _sedge(cv: Canvas, r, ox, oy, cw, ch, n: int = 80):
    """A fountain of fine arching sedge leaves from a tight base."""
    bx, by = ox + cw * 0.5, oy + ch
    for k in range(n):
        a = -math.pi / 2 + r.normal(0, 0.42)
        g = col(GRASS_G[int(r.integers(0, len(GRASS_G)))], r.uniform(0.8, 1.1))
        if r.random() < 0.12:
            g = col(STRAW[int(r.integers(0, len(STRAW)))], 0.95)
        stroke_blade(cv, bx + r.normal(0, cw * 0.03), by, a, ch * r.uniform(0.45, 0.95), math.copysign(r.uniform(0.4, 1.4), a + math.pi / 2),
                     r.uniform(2.4, 4.0), (*g, 255), 9)


def _rush(cv: Canvas, r, ox, oy, cw, ch, n: int = 40):
    """Soft rush: straight dark-green round stems, a few tufts of brown
    flowers partway up."""
    bx, by = ox + cw * 0.5, oy + ch
    for k in range(n):
        a = -math.pi / 2 + r.normal(0, 0.12)
        Lb = ch * r.uniform(0.55, 0.95)
        g = col((70, 102, 56), r.uniform(0.8, 1.15))
        x0 = bx + r.normal(0, cw * 0.05)
        pts = curve(x0, by, a, Lb, r.normal(0, 0.12), 8)
        polyline(cv, pts, 3.4, 1.4, (*g, 255))
        if r.random() < 0.3:
            px, py = pts[6]
            for _ in range(8):
                cv.ellipse(px + r.normal(4, 3), py + r.normal(0, 3), 2.2, 1.6, (*col((132, 104, 62), r.uniform(0.85, 1.1)), 255), 0, 6)


def _lance_leaf(cv: Canvas, x, y, ang, L, W, color, r):
    """A narrow willow leaf: long and pointed, a pale midrib."""
    pts = []
    for k in range(13):
        t = k / 12
        w = W * math.sin(math.pi * t ** 0.85) / 2
        pts.append((t * L, w))
    pts = pts + [(px, -py) for px, py in pts[::-1]]
    ca, sa = math.cos(ang), math.sin(ang)
    cv.poly([(x + px * ca - py * sa, y + px * sa + py * ca) for px, py in pts], color)
    mid = tuple(min(255, int(c * 1.22)) for c in color[:3])
    cv.line([(x, y), (x + L * 0.85 * ca, y + L * 0.85 * sa)], (*mid, 255), 1.0)


def _willow_twig(cv: Canvas, r, ox, oy, cw, ch, hanging: bool = False):
    """A willow twig with its narrow leaves (square cell, for yard_tree's
    leaf cards); `hanging` lets them fall like a weeping willow's."""
    greens = [(118, 140, 70), (132, 150, 80), (104, 128, 64), (146, 160, 98)]
    pts = [(ox + cw * 0.5 + math.sin(t * 3.0) * cw * 0.06, oy + ch - t * ch * 0.95) for t in np.linspace(0, 1, 16)]
    polyline(cv, pts, 5, 2, (124, 110, 70, 255))
    nodes = pts[1:]
    for k in (4, 8, 11):
        px, py = pts[k]
        side = 1 if k % 2 else -1
        sh = curve(px, py, -math.pi / 2 + side * r.uniform(0.6, 1.0), cw * r.uniform(0.2, 0.3), -side * 0.3, 6)
        polyline(cv, sh, 3, 1.3, (126, 112, 72, 255))
        nodes += sh[1:]
    for px, py in nodes:
        for j in range(2):
            if hanging:
                ang = math.pi / 2 + r.normal(0, 0.35)
            else:
                ang = -math.pi / 2 + r.normal(0, 0.9)
            g = greens[int(r.integers(0, len(greens)))]
            _lance_leaf(cv, px, py, ang, ch * r.uniform(0.13, 0.2), ch * r.uniform(0.025, 0.035), (*col(g, r.uniform(0.88, 1.12)), 255), r)


def _lilypads(cv: Canvas, r, ox, oy, cw, ch):
    """Water-lily pads seen from above: round, notched to the middle, veined,
    some edges turned up red; a white flower among them."""
    pads = []
    for _ in range(40):
        rad = r.uniform(0.07, 0.15) * cw
        x, y = ox + r.uniform(rad, cw - rad), oy + r.uniform(rad, ch - rad)
        if any(math.hypot(x - a, y - b) < (rad + c) * 0.78 for a, b, c in pads):
            continue
        pads.append((x, y, rad))
    for x, y, rad in pads:
        notch = r.uniform(0, 2 * math.pi)
        g = col([(70, 104, 52), (84, 116, 58), (62, 92, 48), (96, 118, 60)][int(r.integers(0, 4))], r.uniform(0.85, 1.1))
        pts = [(x, y)]
        for k in range(33):
            a = notch + 0.14 + (2 * math.pi - 0.28) * k / 32
            rr = rad * (1 + 0.03 * math.sin(a * 5))
            pts.append((x + math.cos(a) * rr, y + math.sin(a) * rr))
        cv.poly(pts, (*col((136, 70, 56), r.uniform(0.85, 1.1)), 255) if r.random() < 0.3 else (*col(g, 0.8), 255))
        inner = [(x, y)] + [(x + (px - x) * 0.94, y + (py - y) * 0.94) for px, py in pts[1:]]
        cv.poly(inner, (*g, 255))
        vc = tuple(min(255, int(c * 1.18)) for c in g)
        for k in range(9):
            a = notch + 0.4 + (2 * math.pi - 0.8) * k / 8
            cv.line([(x, y), (x + math.cos(a) * rad * 0.85, y + math.sin(a) * rad * 0.85)], (*vc, 255), 1.2)
    for _ in range(2):
        x, y = ox + r.uniform(0.2, 0.8) * cw, oy + r.uniform(0.2, 0.8) * ch
        for k in range(14):
            a = 2 * math.pi * k / 14 + r.normal(0, 0.05)
            cv.ellipse(x + math.cos(a) * 11, y + math.sin(a) * 11, 12, 4.5, (*col((246, 244, 236), r.uniform(0.92, 1.0)), 255), a, 10)
        cv.ellipse(x, y, 6, 6, (232, 196, 60, 255), 0, 10)


def _willow_tree(cv: Canvas, r, ox, oy, cw, ch):
    """A whole weeping willow seen from 20-30 m: a short leaning trunk
    forking into arching limbs, and curtains of hanging yellow-green strands
    down nearly to the water."""
    bx, by = ox + cw * 0.5, oy + ch
    trunk = curve(bx, by, -math.pi / 2 - 0.08, ch * 0.34, 0.12, 8)
    polyline(cv, trunk, 26, 15, (88, 80, 66, 255))
    tx, ty = trunk[-1]
    for k in range(7):
        a = -math.pi / 2 + (k - 3) * 0.36 + r.normal(0, 0.08)
        limb = curve(tx, ty, a, ch * r.uniform(0.25, 0.36), (k - 3) * 0.16, 8)
        polyline(cv, limb, 10, 3, (96, 88, 70, 255))
    # the crown: a dome, the strands hanging from all over it, longest at its
    # rim (reaching nearly to the water), darker in its depths
    cx, cy = bx, oy + ch * 0.4
    rx, ry = cw * 0.46, ch * 0.36
    greens = [(150, 164, 84), (138, 156, 76), (164, 172, 96), (124, 144, 70), (112, 132, 66)]
    for layer in range(4):
        for _ in range(420):
            a = r.uniform(math.pi, 2 * math.pi)
            rr = math.sqrt(r.uniform(0.05, 1.0))
            x0 = cx + math.cos(a) * rx * rr
            y0 = cy + math.sin(a) * ry * rr + r.normal(0, 6)
            rim = abs(math.cos(a)) * rr
            Ls = (by - ch * 0.04 - y0) * r.uniform(0.35, 0.6 + 0.38 * rim)
            g = col(greens[int(r.integers(0, len(greens)))], r.uniform(0.75, 1.05) * (0.62 + 0.14 * layer))
            pts = curve(x0, y0, math.pi / 2 + r.normal(0, 0.05) + 0.12 * math.cos(a), Ls, r.normal(0, 0.08), 7)
            polyline(cv, pts, 3.4, 1.4, (*g, 255))


def _shore_band(cv: Canvas, r, ox, oy, cw, ch, seed_off: int = 0):
    """The far shore at 15-40 m: a dense band of reeds and cattail and
    sedge, a few dark shrubs behind, its top edge ragged with plumes."""
    for _ in range(14):
        x = ox + r.uniform(0, cw)
        hh = ch * r.uniform(0.6, 0.95)
        c = col((74, 92, 56), r.uniform(0.75, 1.0))
        cv.ellipse(x, oy + ch - hh * 0.5, r.uniform(40, 90), hh * 0.5, (*c, 255), 0, 18)
    for layer in range(3):
        for _ in range(700):
            x = ox + r.uniform(0, cw)
            kind = r.random()
            hfr = r.uniform(0.35, 0.8) * (0.85 + 0.15 * layer)
            if kind < 0.5:
                g = col(CAT_G[int(r.integers(0, len(CAT_G)))], (0.7 + 0.15 * layer) * r.uniform(0.85, 1.1))
                stroke_blade(cv, x, oy + ch, -math.pi / 2 + r.normal(0, 0.12), ch * hfr, r.normal(0, 0.3), r.uniform(3, 5), (*g, 255), 6)
            elif kind < 0.8:
                g = col((150, 146, 96), (0.75 + 0.12 * layer) * r.uniform(0.85, 1.1))
                cv.line([(x, oy + ch), (x + r.normal(0, 3), oy + ch * (1 - hfr * 1.1))], (*g, 255), 1.6)
                if r.random() < 0.3:
                    cv.ellipse(x, oy + ch * (1 - hfr * 1.1), 3, 6, (*col((126, 96, 92), r.uniform(0.9, 1.1)), 255), 0, 6)
            else:
                g = col(GRASS_G[int(r.integers(0, len(GRASS_G)))], (0.7 + 0.15 * layer) * r.uniform(0.85, 1.1))
                stroke_blade(cv, x, oy + ch, -math.pi / 2 + r.normal(0, 0.4), ch * hfr * 0.6, r.normal(0, 0.6), r.uniform(2.5, 4), (*g, 255), 6)
    for _ in range(26):
        x = ox + r.uniform(0.02, 0.98) * cw
        y = oy + ch * r.uniform(0.15, 0.35)
        cv.poly([(x - 3, y), (x + 3, y), (x + 3, y - 16), (x - 3, y - 16)], (96, 66, 44, 255))


def pond_atlas(seed: int = 401) -> tuple[np.ndarray, dict]:
    """2048 x 1024: cattail clumps, reeds, sedge and rush cards; two willow
    twigs (square, for yard_tree's leaf cards); lily pads from above; a
    whole weeping willow; two strips of far shore."""
    lay = {
        "willow_twig": (0, 0, 512, 512), "willow_hang": (512, 0, 512, 512),
        "cattail": (1024, 0, 256, 512), "cattail2": (1280, 0, 256, 512),
        "reeds": (1536, 0, 256, 512), "sedge": (1792, 0, 256, 512),
        "lilypads": (0, 512, 512, 512), "willow_tree": (512, 512, 512, 512),
        "shore": (1024, 512, 1024, 256), "rush": (1024, 768, 256, 256),
        "shore2": (1280, 768, 768, 256),
    }
    A = Atlas(2048, 1024, lay)
    r = np.random.default_rng(seed)
    cv = A.cv
    _willow_twig(cv, r, *A.px("willow_twig"))
    A.close("willow_twig")
    _willow_twig(cv, r, *A.px("willow_hang"), hanging=True)
    A.close("willow_hang")
    _cattail_clump(cv, r, *A.px("cattail"), spikes=3)
    A.close("cattail")
    _cattail_clump(cv, r, *A.px("cattail2"), spikes=1, leaves=22)
    A.close("cattail2")
    _reeds(cv, r, *A.px("reeds"))
    A.close("reeds")
    _sedge(cv, r, *A.px("sedge"))
    A.close("sedge")
    _lilypads(cv, r, *A.px("lilypads"))
    A.close("lilypads")
    _willow_tree(cv, r, *A.px("willow_tree"))
    A.close("willow_tree")
    _shore_band(cv, r, *A.px("shore"))
    A.close("shore")
    _rush(cv, r, *A.px("rush"))
    A.close("rush")
    _shore_band(cv, r, *A.px("shore2"), seed_off=1)
    A.close("shore2")
    return A.result(403), A.cells()


def mud_bank(n: int = 512, seed: int = 411) -> np.ndarray:
    """The pond's edge and the wet ground under the marsh plants: dark
    olive-brown mud, a mat of fallen straw and sedge, a few pale shells of
    dead leaves."""
    r = np.random.default_rng(seed)
    low = fbm(n, seed, 1.5, hi=10)
    base = lerp(np.array([70, 64, 44.0]), np.array([104, 98, 66.0]), norm01(low))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(base)).resize((n * 2, n * 2))
    from PIL import ImageDraw
    cv.d = ImageDraw.Draw(cv.im)
    for k in range(int(n * n * 0.025)):
        x, y = r.random() * n, r.random() * n
        g = STRAW[int(r.integers(0, len(STRAW)))] if r.random() < 0.45 else GRASS_G[int(r.integers(0, len(GRASS_G)))]
        stroke_blade(cv, x, y, r.uniform(0, 2 * math.pi), r.uniform(8, 20), r.normal(0, 0.4), r.uniform(1.4, 2.4),
                     col(g, r.uniform(0.6, 0.95)), 5)
    return cv.result()


# ---------------------------------------------------------------- the woods


def _maple_leaf(cv: Canvas, x, y, ang, L, color, r):
    """A five-lobed maple leaf with pointed lobes, from its stalk at (x, y)."""
    pts = []
    lobes = [(0.0, 1.0), (0.85, 0.72), (1.55, 0.5), (-0.85, 0.72), (-1.55, 0.5)]
    order = [4, 2, 0, 1, 3]  # round from one side to the other through the tip
    base_r = L * 0.18
    seq = []
    for i in (3, 1, 0, 2, 4):
        a, k = lobes[i]
        seq.append((a, k))
    seq.sort(key=lambda q: q[0])
    pts.append((0.0, 0.0))
    for a, k in seq:
        for t, rr in ((-0.32, 0.42), (-0.12, 0.8), (0.0, 1.0), (0.12, 0.8), (0.32, 0.42)):
            aa = a + t
            R = L * k * rr
            pts.append((math.cos(aa) * R, math.sin(aa) * R))
    del order, base_r
    ca, sa = math.cos(ang), math.sin(ang)
    cv.poly([(x + px * ca - py * sa, y + px * sa + py * ca) for px, py in pts], color)
    vc = tuple(min(255, int(c * 1.15)) for c in color[:3])
    for a, k in lobes:
        cv.line([(x, y), (x + math.cos(ang + a) * L * k * 0.8, y + math.sin(ang + a) * L * k * 0.8)], (*vc, 255), 1.0)


def _leafy_twig(cv: Canvas, r, ox, oy, cw, ch, kind: str):
    """A twig with its leaves (square cell, for yard_tree's leaf cards):
    `maple` (lobed, in pairs) or `dogwood` (oval, curved veins, a few red
    berries) or `beech` (ovate, toothed, in flat sprays)."""
    greens = {"maple": [(84, 118, 52), (96, 128, 58), (74, 106, 46), (110, 136, 64)],
              "dogwood": [(76, 112, 56), (88, 122, 62), (66, 100, 50), (98, 126, 66)],
              "beech": [(108, 134, 60), (120, 142, 66), (96, 124, 54), (132, 150, 76)]}[kind]
    pts = [(ox + cw * 0.5 + math.sin(t * 2.6) * cw * 0.05, oy + ch - t * ch * 0.92) for t in np.linspace(0, 1, 14)]
    polyline(cv, pts, 5, 2, (96, 84, 70, 255))
    nodes = list(pts[2::2])
    for k in (3, 6, 9):
        px, py = pts[k]
        side = 1 if k % 2 else -1
        sh = curve(px, py, -math.pi / 2 + side * r.uniform(0.8, 1.2), cw * r.uniform(0.22, 0.32), -side * 0.3, 6)
        polyline(cv, sh, 3, 1.2, (98, 86, 72, 255))
        nodes += sh[2::2]
    for px, py in nodes:
        n = 2 if kind != "beech" else 3
        for j in range(n):
            ang = -math.pi / 2 + r.normal(0, 1.0)
            g = (*col(greens[int(r.integers(0, len(greens)))], r.uniform(0.88, 1.12)), 255)
            if kind == "maple":
                L = ch * r.uniform(0.09, 0.13)
                sx, sy = px + math.cos(ang) * L * 0.4, py + math.sin(ang) * L * 0.4
                cv.line([(px, py), (sx, sy)], (120, 96, 70, 255), 1.2)
                _maple_leaf(cv, sx, sy, ang, L, g, r)
            elif kind == "dogwood":
                T.draw_leaf(cv, px, py, ang, ch * r.uniform(0.13, 0.18), ch * r.uniform(0.07, 0.09), g, r, shape="ovate", serr=0)
            else:
                T.draw_leaf(cv, px, py, ang, ch * r.uniform(0.09, 0.13), ch * r.uniform(0.05, 0.065), g, r, shape="ovate", serr=1)
        if kind == "dogwood" and r.random() < 0.3:
            for _ in range(int(r.integers(2, 5))):
                bx, by = px + r.normal(0, 8), py + r.normal(-6, 6)
                cv.ellipse(bx, by, 5.5, 6.5, (*col((196, 40, 34), r.uniform(0.85, 1.1)), 255), 0, 10)


def _fern(cv: Canvas, r, ox, oy, cw, ch, fronds: int = 9):
    """A clump of fern (lady fern): arching fronds, each a midrib with
    paired pinnae tapering to the tip, finely cut."""
    bx, by = ox + cw * 0.5, oy + ch
    greens = [(96, 136, 60), (110, 148, 70), (86, 124, 54), (122, 156, 80)]
    for k in range(fronds):
        a = -math.pi / 2 + (k - fronds / 2) / fronds * 1.8 + r.normal(0, 0.12)
        Lf = ch * r.uniform(0.62, 0.95)
        bend = math.copysign(r.uniform(0.5, 1.1), a + math.pi / 2)
        pts = curve(bx + r.normal(0, 6), by, a, Lf, bend, 16)
        g = col(greens[int(r.integers(0, len(greens)))], r.uniform(0.85, 1.1))
        polyline(cv, pts, 2.4, 1.0, (*col(g, 0.8), 255))
        for i in range(2, 16):
            t = i / 16
            px, py = pts[i]
            dx, dy = pts[i + 1][0] - px, pts[i + 1][1] - py
            sa = math.atan2(dy, dx)
            pl = Lf * 0.17 * math.sin(math.pi * min(1.0, t * 1.15)) ** 0.8
            for side in (1, -1):
                pa = sa + side * 1.15
                tip = (px + math.cos(pa) * pl, py + math.sin(pa) * pl + pl * 0.15)
                # a pinna: a narrow toothed strip
                w = max(1.5, pl * 0.22)
                nx, ny = -math.sin(pa), math.cos(pa)
                cv.poly([(px + nx * w * 0.5, py + ny * w * 0.5), tip, (px - nx * w * 0.5, py - ny * w * 0.5)],
                        (*col(g, r.uniform(0.9, 1.1)), 255))


def _sapling(cv: Canvas, r, ox, oy, cw, ch):
    """A spindly understory sapling (maple, a metre or two): a thin stem,
    a few side twigs, leaves held out flat in tiers."""
    bx, by = ox + cw * 0.5, oy + ch
    stem = curve(bx, by, -math.pi / 2 + r.normal(0, 0.05), ch * 0.95, r.normal(0, 0.15), 10)
    polyline(cv, stem, 4, 1.5, (104, 90, 72, 255))
    greens = [(84, 118, 52), (96, 128, 58), (74, 106, 46), (110, 136, 64)]
    for i in range(3, 11):
        px, py = stem[i]
        for side in (1, -1):
            if r.random() < 0.35:
                continue
            tw = curve(px, py, -math.pi / 2 + side * r.uniform(0.9, 1.4), cw * r.uniform(0.12, 0.3) * (1.2 - i / 11), -side * 0.2, 4)
            polyline(cv, tw, 2, 1, (106, 92, 74, 255))
            for q in tw[1:]:
                g = (*col(greens[int(r.integers(0, 4))], r.uniform(0.88, 1.12)), 255)
                _maple_leaf(cv, q[0], q[1], -math.pi / 2 + r.normal(0, 0.8), ch * r.uniform(0.045, 0.07), g, r)


def _woods_far(cv: Canvas, r, ox, oy, cw, ch, light: float = 1.0):
    """The wood beyond 15 m, as one strip: grey-brown trunks of every
    width going up into a mass of shaded green, a lighter understory
    showing between them, the ground dark with leaves."""
    # foliage mass across the upper part
    for _ in range(160):
        x = ox + r.uniform(0, cw)
        y = oy + ch * r.uniform(0.0, 0.55)
        rr = r.uniform(18, 46)
        g = col([(70, 96, 50), (82, 106, 56), (60, 84, 44), (96, 116, 64)][int(r.integers(0, 4))], r.uniform(0.75, 1.0) * light)
        cv.ellipse(x, y, rr * 1.3, rr, (*g, 255), r.uniform(0, 3), 14)
    # understory: lighter, broken
    for _ in range(140):
        x = ox + r.uniform(0, cw)
        y = oy + ch * r.uniform(0.55, 0.85)
        rr = r.uniform(10, 26)
        g = col([(98, 124, 64), (110, 132, 70), (88, 112, 58)][int(r.integers(0, 3))], r.uniform(0.85, 1.05) * light)
        cv.ellipse(x, y, rr * 1.4, rr, (*g, 255), r.uniform(0, 3), 12)
    # trunks
    for _ in range(26):
        x = ox + r.uniform(0.02, 0.98) * cw
        w = r.choice([4, 5, 6, 8, 10, 14, 18])
        c = col([(112, 106, 96), (96, 88, 78), (128, 124, 116), (84, 76, 66)][int(r.integers(0, 4))], r.uniform(0.85, 1.05) * light)
        lean = r.normal(0, 4)
        cv.poly([(x - w / 2, oy + ch), (x + w / 2, oy + ch), (x + w * 0.35 + lean, oy + ch * 0.05), (x - w * 0.35 + lean, oy + ch * 0.05)],
                (*c, 255))
    # leaves on the ground
    for _ in range(300):
        x = ox + r.uniform(0, cw)
        y = oy + ch * r.uniform(0.9, 1.0)
        cv.ellipse(x, y, r.uniform(3, 7), r.uniform(1.5, 3), (*col((120, 92, 60), r.uniform(0.7, 1.0) * light), 255), 0, 8)


def woods_atlas(seed: int = 501) -> tuple[np.ndarray, dict]:
    """2048 x 1024: maple, dogwood and beech twigs (square, for yard_tree's
    leaf cards), three ferns (wider than tall, as a clump is), a sapling,
    and strips of the wood beyond."""
    lay = {
        "maple": (0, 0, 512, 512), "dogwood": (512, 0, 512, 512), "beech": (1024, 0, 512, 512),
        "fern": (1536, 0, 512, 256), "fern2": (1536, 256, 512, 256),
        "far": (0, 512, 1024, 256), "far2": (0, 768, 1024, 256),
        "sapling": (1024, 512, 256, 512), "far3": (1280, 512, 768, 256), "fern3": (1280, 768, 384, 256),
    }
    A = Atlas(2048, 1024, lay)
    r = np.random.default_rng(seed)
    cv = A.cv
    for k in ("maple", "dogwood", "beech"):
        _leafy_twig(cv, r, *A.px(k), kind=k)
        A.close(k)
    _fern(cv, r, *A.px("fern"))
    A.close("fern")
    _fern(cv, r, *A.px("fern2"), fronds=7)
    A.close("fern2")
    _fern(cv, r, *A.px("fern3"), fronds=11)
    A.close("fern3")
    _sapling(cv, r, *A.px("sapling"))
    A.close("sapling")
    _woods_far(cv, r, *A.px("far"))
    A.close("far")
    _woods_far(cv, r, *A.px("far2"), light=0.9)
    A.close("far2")
    _woods_far(cv, r, *A.px("far3"), light=1.08)
    A.close("far3")
    return A.result(503), A.cells()


def leaf_litter(n: int = 1024, seed: int = 511, trail: bool = False) -> np.ndarray:
    """The woodland floor: last autumn's leaves (oak, maple, beech) in
    browns and tans, twigs, a little green; `trail` for the path: packed
    earth worn through the leaves, fewer and broken leaves on it."""
    r = np.random.default_rng(seed)
    low = fbm(n, seed, 1.5, hi=10)
    if trail:
        base = lerp(np.array([112, 92, 66.0]), np.array([148, 126, 94.0]), norm01(low))
    else:
        base = lerp(np.array([84, 64, 44.0]), np.array([116, 92, 64.0]), norm01(low))
    cv = Canvas(n, n, (0, 0, 0), ss=2)
    cv.im = Image.fromarray(to8(base)).resize((n * 2, n * 2))
    from PIL import ImageDraw
    cv.d = ImageDraw.Draw(cv.im)
    browns = [(150, 104, 60), (132, 90, 52), (168, 124, 72), (118, 82, 50), (184, 146, 92), (104, 72, 46)]
    count = int(n * n * (0.0018 if trail else 0.0085))
    for k in range(count):
        x, y = r.random() * n, r.random() * n
        c = (*col(browns[int(r.integers(0, len(browns)))], r.uniform(0.8, 1.1) * (0.85 + 0.25 * k / count)), 255)
        L = r.uniform(10, 22) * (0.7 if trail else 1.0)
        a = r.uniform(0, 2 * math.pi)
        u = r.random()
        if u < 0.35:
            _maple_leaf(cv, x, y, a, L * 0.7, c, r)
        elif u < 0.7:
            T.draw_leaf(cv, x, y, a, L, L * 0.55, c, r, shape="ovate", serr=1)
        else:
            T.draw_leaf(cv, x, y, a, L * 1.1, L * 0.5, c, r, shape="narrow", serr=0)
    for _ in range(int(n * n * 0.00025)):
        x, y = r.random() * n, r.random() * n
        a = r.uniform(0, 2 * math.pi)
        L = r.uniform(20, 60)
        cv.line([(x, y), (x + math.cos(a) * L, y + math.sin(a) * L)], (*col((78, 64, 50), r.uniform(0.8, 1.1)), 255), r.uniform(1.5, 3))
    if not trail:
        for _ in range(int(n * n * 0.0004)):
            x, y = r.random() * n, r.random() * n
            stroke_blade(cv, x, y, r.uniform(0, 2 * math.pi), r.uniform(8, 16), r.normal(0, 0.4), 2.0, col(GRASS_G[int(r.integers(0, 5))], 0.85), 5)
    return cv.result()


def beech_bark(n: int = 512, seed: int = 521) -> np.ndarray:
    """Smooth grey beech bark: pale silver-grey, faint horizontal wrinkles,
    darker blotches and lichen spots."""
    base = fbm(n, seed, 1.2, sx=1.0, sy=1.6)
    fine = fbm(n, seed + 1, 0.5, lo=10)
    wr = fbm(n, seed + 2, 1.0, sx=0.2, sy=4.0, lo=8)
    c = lerp(np.array([128, 128, 122.0]), np.array([176, 176, 168.0]), np.clip(0.5 + 0.25 * base + 0.08 * fine, 0, 1))
    c = c * (1 - 0.08 * np.clip(wr, 0, None))[..., None]
    bl = sstep(1.0, 1.8, fbm(n, seed + 3, 1.4, lo=2))
    c = lerp(c, np.array([92, 94, 86.0]), bl * 0.5)
    li = sstep(1.5, 2.1, fbm(n, seed + 4, 0.9, lo=6))
    c = lerp(c, np.array([168, 178, 150.0]), li * 0.6)
    return to8(c)


def oak_bark(n: int = 512, seed: int = 531) -> np.ndarray:
    """An old oak's bark: deep vertical furrows between long blocky ridges,
    grey-brown, moss in the furrows near the ground side."""
    rid = 1 - np.abs(fbm(n, seed, 1.2, sx=1.0, sy=7.0, lo=3))
    base = fbm(n, seed + 1, 1.0, sx=1.0, sy=2.0)
    f1, f2, idx = T.worley(n, seed + 2, 60, stretch=(1.0, 5.0))
    plate = sstep(0.0, 4.0, f2 - f1)
    crack = np.maximum(sstep(0.7, 0.95, rid), (1 - plate) * 0.7)
    c = lerp(np.array([112, 104, 92.0]), np.array([146, 138, 124.0]), np.clip(0.5 + 0.25 * base, 0, 1))
    c = lerp(c, np.array([40, 34, 28.0]), crack)
    moss = sstep(0.5, 1.5, fbm(n, seed + 3, 1.3, lo=2)) * crack
    c = lerp(c, np.array([70, 84, 40.0]), moss * 0.7)
    return to8(c)


def mossy_bark(n: int = 512, seed: int = 541) -> np.ndarray:
    """A fallen log's top: soft bark half gone to moss, bright green cushions
    with paler tips, the dark bark showing in cracks."""
    c = T.bark(n, seed, tone=(0.8, 0.76, 0.7), lichen=0.3).astype(np.float64)
    m = fbm(n, seed + 1, 1.2, lo=2) + 0.4 * fbm(n, seed + 2, 0.5, lo=14)
    moss = sstep(-0.3, 0.6, m)
    tint = lerp(np.array([70, 98, 34.0]), np.array([118, 146, 58.0]), norm01(fbm(n, seed + 3, 0.4, lo=20)))
    c = lerp(c, tint, moss * 0.9)
    return to8(c)


def shrink(arr: np.ndarray, n: int) -> np.ndarray:
    """A texture painted at a larger size, scaled down to n (square) or to
    n wide (keeping its aspect), with its edges bled again if it has alpha."""
    h, w = arr.shape[:2]
    im = Image.fromarray(arr).resize((n, round(n * h / w)), Image.LANCZOS)
    out = np.asarray(im).copy()
    return bleed(out) if out.shape[2] == 4 else out


def far_trees(n: int = 768) -> np.ndarray:
    """The yard's distant-tree atlas at a smaller size (they're 25 m off)."""
    a = T.far_trees(1024)
    im = Image.fromarray(a).resize((n, n), Image.LANCZOS)
    return bleed(np.asarray(im).copy())


# ---------------------------------------------------------------- preview


if __name__ == "__main__":
    import os
    import sys
    out = "/tmp/place-tex"
    os.makedirs(out, exist_ok=True)
    fns = {
        "meadow_atlas": lambda: meadow_atlas()[0], "meadow_ground": meadow_ground, "mown_path": mown_path,
        "stems": lambda: stems_atlas()[0],
    }
    for k in sys.argv[1:] or list(fns):
        a = fns[k]()
        Image.fromarray(a).save(f"{out}/{k}.png")
        print(k, a.shape)
