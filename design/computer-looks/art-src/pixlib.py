"""A tiny pixel-art kit: a numpy canvas, two bitmap fonts made for God's Computer,
dithering, sprites and a 7-segment readout. Everything is drawn pixel by pixel."""
import numpy as np
from PIL import Image

def hx(c):
    if isinstance(c, tuple):
        return c
    c = c.lstrip('#')
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))

def mix(a, b, t):
    a, b = hx(a), hx(b)
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))

BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]

# ------------------------------------------------------------------ fonts
# BIG: 5x7 caps, lowercase with ascenders and descenders; 9 rows, baseline under row 6.
BIG_SRC = r"""
A
.###.|#...#|#...#|#####|#...#|#...#|#...#
B
####.|#...#|#...#|####.|#...#|#...#|####.
C
.###.|#...#|#....|#....|#....|#...#|.###.
D
####.|#...#|#...#|#...#|#...#|#...#|####.
E
#####|#....|#....|####.|#....|#....|#####
F
#####|#....|#....|####.|#....|#....|#....
G
.###.|#...#|#....|#.###|#...#|#...#|.####
H
#...#|#...#|#...#|#####|#...#|#...#|#...#
I
###|.#.|.#.|.#.|.#.|.#.|###
J
..###|...#.|...#.|...#.|...#.|#..#.|.##..
K
#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#
L
#....|#....|#....|#....|#....|#....|#####
M
#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#
N
#...#|##..#|#.#.#|#..##|#...#|#...#|#...#
O
.###.|#...#|#...#|#...#|#...#|#...#|.###.
P
####.|#...#|#...#|####.|#....|#....|#....
Q
.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#
R
####.|#...#|#...#|####.|#.#..|#..#.|#...#
S
.###.|#...#|#....|.###.|....#|#...#|.###.
T
#####|..#..|..#..|..#..|..#..|..#..|..#..
U
#...#|#...#|#...#|#...#|#...#|#...#|.###.
V
#...#|#...#|#...#|#...#|#...#|.#.#.|..#..
W
#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#
X
#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#
Y
#...#|#...#|.#.#.|..#..|..#..|..#..|..#..
Z
#####|....#|...#.|..#..|.#...|#....|#####
a
.....|.....|.###.|....#|.####|#...#|.####
b
#....|#....|####.|#...#|#...#|#...#|####.
c
.....|.....|.###.|#....|#....|#....|.###.
d
....#|....#|.####|#...#|#...#|#...#|.####
e
.....|.....|.###.|#...#|#####|#....|.###.
f
..##|.#..|####|.#..|.#..|.#..|.#..
g
.....|.....|.####|#...#|#...#|#...#|.####|....#|.###.
h
#....|#....|####.|#...#|#...#|#...#|#...#
i
#|.|#|#|#|#|#
j
..#|...|..#|..#|..#|..#|..#|#.#|.#.
k
#...|#...|#..#|#.#.|##..|#.#.|#..#
l
#.|#.|#.|#.|#.|#.|.#
m
.....|.....|##.#.|#.#.#|#.#.#|#.#.#|#.#.#
n
.....|.....|####.|#...#|#...#|#...#|#...#
o
.....|.....|.###.|#...#|#...#|#...#|.###.
p
.....|.....|####.|#...#|#...#|#...#|####.|#....|#....
q
.....|.....|.####|#...#|#...#|#...#|.####|....#|....#
r
....|....|#.##|##..|#...|#...|#...
s
.....|.....|.####|#....|.###.|....#|####.
t
.#..|.#..|####|.#..|.#..|.#..|..##
u
.....|.....|#...#|#...#|#...#|#...#|.####
v
.....|.....|#...#|#...#|#...#|.#.#.|..#..
w
.....|.....|#...#|#...#|#.#.#|#.#.#|.#.#.
x
.....|.....|#...#|.#.#.|..#..|.#.#.|#...#
y
.....|.....|#...#|#...#|#...#|#...#|.####|....#|.###.
z
.....|.....|#####|...#.|..#..|.#...|#####
0
.###.|#...#|#..##|#.#.#|##..#|#...#|.###.
1
..#..|.##..|..#..|..#..|..#..|..#..|.###.
2
.###.|#...#|....#|...#.|..#..|.#...|#####
3
.###.|#...#|....#|..##.|....#|#...#|.###.
4
...#.|..##.|.#.#.|#..#.|#####|...#.|...#.
5
#####|#....|####.|....#|....#|#...#|.###.
6
..##.|.#...|#....|####.|#...#|#...#|.###.
7
#####|....#|...#.|..#..|.#...|.#...|.#...
8
.###.|#...#|#...#|.###.|#...#|#...#|.###.
9
.###.|#...#|#...#|.####|....#|...#.|.##..
.
.|.|.|.|.|.|#
,
..|..|..|..|..|..|.#|#.
:
.|.|#|.|.|.|#
;
..|..|.#|..|..|..|.#|#.
!
#|#|#|#|#|.|#
?
.###.|#...#|....#|...#.|..#..|.....|..#..
'
#|#
"
#.#|#.#
-
....|....|....|####
−
.....|.....|.....|#####
+
.....|..#..|..#..|#####|..#..|..#..
=
.....|.....|#####|.....|#####
/
....#|....#|...#.|..#..|.#...|#....|#....
(
..#|.#.|#..|#..|#..|.#.|..#
)
#..|.#.|..#|..#|..#|.#.|#..
%
##..#|##..#|...#.|..#..|.#...|#..##|#..##
×
.....|.....|#...#|.#.#.|..#..|.#.#.|#...#
·
..|..|..|##|##
★
...#...|...#...|#######|.#####.|..###..|.##.##.|##...##
→
......|...#..|....#.|######|....#.|...#..
←
......|..#...|.#....|######|.#....|..#...
↑
..#..|.###.|#.#.#|..#..|..#..|..#..|..#..
↓
..#..|..#..|..#..|..#..|#.#.#|.###.|..#..
≤
....#|..##.|##...|..##.|....#|.....|#####
≥
#....|.##..|...##|.##..|#....|.....|#####
±
..#..|..#..|#####|..#..|..#..|.....|#####
#
.#.#.|.#.#.|#####|.#.#.|#####|.#.#.|.#.#.
&
.##..|#..#.|#.#..|.#...|#.#.#|#..#.|.##.#
[
##|#.|#.|#.|#.|#.|##
]
##|.#|.#|.#|.#|.#|##
<
...#|..#.|.#..|#...|.#..|..#.|...#
>
#...|.#..|..#.|...#|..#.|.#..|#...
_
.....|.....|.....|.....|.....|.....|.....|#####
²
##.|..#|.#.|###
✓
......|.....#|....#.|#..#..|.##...|..#...
"""

TINY_SRC = r"""
0
###|#.#|#.#|#.#|###
1
.#.|##.|.#.|.#.|###
2
##.|..#|.#.|#..|###
3
##.|..#|.#.|..#|##.
4
#.#|#.#|###|..#|..#
5
###|#..|##.|..#|##.
6
.##|#..|###|#.#|###
7
###|..#|.#.|.#.|.#.
8
###|#.#|###|#.#|###
9
###|#.#|###|..#|##.
A
.#.|#.#|###|#.#|#.#
B
##.|#.#|##.|#.#|##.
C
.##|#..|#..|#..|.##
D
##.|#.#|#.#|#.#|##.
E
###|#..|##.|#..|###
F
###|#..|##.|#..|#..
G
.##|#..|#.#|#.#|.##
H
#.#|#.#|###|#.#|#.#
I
###|.#.|.#.|.#.|###
J
..#|..#|..#|#.#|.#.
K
#.#|#.#|##.|#.#|#.#
L
#..|#..|#..|#..|###
M
#...#|##.##|#.#.#|#...#|#...#
N
#..#|##.#|#.##|#..#|#..#
O
.#.|#.#|#.#|#.#|.#.
P
##.|#.#|##.|#..|#..
Q
.#.|#.#|#.#|##.|.##
R
##.|#.#|##.|#.#|#.#
S
.##|#..|.#.|..#|##.
T
###|.#.|.#.|.#.|.#.
U
#.#|#.#|#.#|#.#|###
V
#.#|#.#|#.#|#.#|.#.
W
#...#|#...#|#.#.#|##.##|#...#
X
#.#|#.#|.#.|#.#|#.#
Y
#.#|#.#|.#.|.#.|.#.
Z
###|..#|.#.|#..|###
+
...|.#.|###|.#.|...
−
...|...|###|...|...
-
..|..|##|..|..
.
.|.|.|.|#
,
.|.|.|#|#
:
.|#|.|#|.
×
...|#.#|.#.|#.#|...
/
..#|..#|.#.|#..|#..
%
#.#|..#|.#.|#..|#.#
·
.|.|#|.|.
★
..#..|#####|.###.|.#.#.|#...#
→
..#.|...#|####|...#|..#.
'
#|#|.|.|.
!
#|#|#|.|#
?
##.|..#|.#.|...|.#.
(
.#|#.|#.|#.|.#
)
#.|.#|.#|.#|#.
≤
..#|.#.|..#|...|###
"""

def _parse(src, rows):
    g = {}
    lines = [l for l in src.strip("\n").split("\n")]
    i = 0
    while i < len(lines):
        ch = lines[i]
        if ch == "":
            i += 1
            continue
        bits = lines[i + 1].split("|")
        w = max(len(b) for b in bits)
        bits = [b.ljust(w, ".") for b in bits] + ["." * w] * (rows - len(bits))
        g[ch] = (w, bits)
        i += 2
    return g

BIG = dict(glyphs=_parse(BIG_SRC, 9), rows=9, space=3, gap=1, line=11)
TINY = dict(glyphs=_parse(TINY_SRC, 5), rows=5, space=2, gap=1, line=7)
BIG["glyphs"][" "] = (BIG["space"], ["." * BIG["space"]] * 9)
TINY["glyphs"][" "] = (TINY["space"], ["." * TINY["space"]] * 5)

def text_width(t, font=BIG):
    w = 0
    for i, ch in enumerate(t):
        if ch not in font["glyphs"]:
            ch = ch.upper() if ch.upper() in font["glyphs"] else "?"
        w += font["glyphs"][ch][0] + (font["gap"] if i < len(t) - 1 else 0)
    return w

def wrap(t, width, font=BIG):
    words, lines, cur = t.split(" "), [], ""
    for w in words:
        trial = (cur + " " + w) if cur else w
        if text_width(trial, font) <= width:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines

# ------------------------------------------------------------------ canvas
class Canvas:
    def __init__(s, w, h, bg="#000000"):
        s.w, s.h = w, h
        s.a = np.zeros((h, w, 3), np.uint8)
        s.a[:] = hx(bg)

    def rect(s, x, y, w, h, c):
        x0, y0, x1, y1 = max(0, x), max(0, y), min(s.w, x + w), min(s.h, y + h)
        if x1 > x0 and y1 > y0:
            s.a[y0:y1, x0:x1] = hx(c)

    def px(s, x, y, c):
        if 0 <= x < s.w and 0 <= y < s.h:
            s.a[y, x] = hx(c)

    def hline(s, x, y, w, c):
        s.rect(x, y, w, 1, c)

    def vline(s, x, y, h, c):
        s.rect(x, y, 1, h, c)

    def frame(s, x, y, w, h, c):
        s.hline(x, y, w, c); s.hline(x, y + h - 1, w, c)
        s.vline(x, y, h, c); s.vline(x + w - 1, y, h, c)

    def rframe(s, x, y, w, h, c):
        """A frame with its corners knocked off."""
        s.hline(x + 1, y, w - 2, c); s.hline(x + 1, y + h - 1, w - 2, c)
        s.vline(x, y + 1, h - 2, c); s.vline(x + w - 1, y + 1, h - 2, c)

    def rrect(s, x, y, w, h, c):
        s.rect(x + 1, y, w - 2, h, c); s.rect(x, y + 1, w, h - 2, c)

    def panel(s, x, y, w, h, face, hi, lo, edge=None, inset=False):
        """A raised (or sunken) panel with a 1px bevel and an optional outline."""
        if edge:
            s.rrect(x, y, w, h, edge)
            x, y, w, h = x + 1, y + 1, w - 2, h - 2
        s.rect(x, y, w, h, face)
        a, b = (lo, hi) if inset else (hi, lo)
        s.hline(x, y, w - 1, a); s.vline(x, y, h - 1, a)
        s.hline(x + 1, y + h - 1, w - 1, b); s.vline(x + w - 1, y + 1, h - 1, b)

    def line(s, x0, y0, x1, y1, c):
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
        err = dx + dy
        while True:
            s.px(x0, y0, c)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy; x0 += sx
            if e2 <= dx:
                err += dx; y0 += sy

    def disc(s, cx, cy, r, c):
        for y in range(-r, r + 1):
            for x in range(-r, r + 1):
                if x * x + y * y <= r * r + r * 0.6:
                    s.px(cx + x, cy + y, c)

    def poly(s, pts, c):
        """Fill a polygon (scanline, pixel centres)."""
        ys = [p[1] for p in pts]
        for y in range(int(min(ys)), int(max(ys)) + 1):
            xs = []
            for i in range(len(pts)):
                (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % len(pts)]
                if (y0 <= y + .5 < y1) or (y1 <= y + .5 < y0):
                    xs.append(x0 + (y + .5 - y0) * (x1 - x0) / (y1 - y0))
            xs.sort()
            for a, b in zip(xs[::2], xs[1::2]):
                for x in range(int(round(a)), int(round(b))):
                    s.px(x, y, c)

    def ring(s, cx, cy, r, c):
        for y in range(-r, r + 1):
            for x in range(-r, r + 1):
                d = x * x + y * y
                if r * r - r * 1.2 <= d <= r * r + r * 0.6:
                    s.px(cx + x, cy + y, c)

    def dither(s, x, y, w, h, c, level):
        """Overlay colour c on a 4x4 Bayer pattern; level 0..16."""
        col = hx(c)
        for yy in range(max(0, y), min(s.h, y + h)):
            for xx in range(max(0, x), min(s.w, x + w)):
                if BAYER[yy % 4][xx % 4] < level:
                    s.a[yy, xx] = col

    def vgrad(s, x, y, w, h, stops):
        """Dithered vertical gradient through a list of colours."""
        n = len(stops) - 1
        for yy in range(h):
            t = yy / max(1, h - 1) * n
            i = min(n - 1, int(t))
            f = t - i
            s.rect(x, y + yy, w, 1, stops[i])
            lvl = int(f * 16)
            for xx in range(x, x + w):
                if 0 <= xx < s.w and 0 <= y + yy < s.h and BAYER[(y + yy) % 4][xx % 4] < lvl:
                    s.a[y + yy, xx] = hx(stops[i + 1])

    def text(s, x, y, t, c, font=BIG, shadow=None, sx=None):
        """Draw text with its top-left at (x, y); returns the width."""
        ox = x
        g = font["glyphs"]
        for i, ch in enumerate(t):
            if ch not in g:
                ch = ch.upper() if ch.upper() in g else "?"
            w, rows = g[ch]
            for ry, row in enumerate(rows):
                for rx, b in enumerate(row):
                    if b == "#":
                        if shadow:
                            s.px(x + rx + 1, y + ry + 1, shadow)
                        s.px(x + rx, y + ry, c)
            x += w + font["gap"]
        return x - ox - font["gap"]

    def ctext(s, cx, y, t, c, font=BIG, shadow=None):
        w = text_width(t, font)
        s.text(cx - w // 2, y, t, c, font, shadow)
        return w

    def rtext(s, rx, y, t, c, font=BIG, shadow=None):
        w = text_width(t, font)
        s.text(rx - w, y, t, c, font, shadow)
        return w

    def sprite(s, x, y, rows, pal):
        for ry, row in enumerate(rows):
            for rx, ch in enumerate(row):
                if ch in pal:
                    s.px(x + rx, y + ry, pal[ch])

    def blit(s, x, y, other):
        h, w = other.a.shape[:2]
        x0, y0 = max(0, x), max(0, y)
        x1, y1 = min(s.w, x + w), min(s.h, y + h)
        if x1 > x0 and y1 > y0:
            s.a[y0:y1, x0:x1] = other.a[y0 - y:y1 - y, x0 - x:x1 - x]

    def save(s, path, scale):
        im = Image.fromarray(s.a, "RGB")
        if scale != 1:
            im = im.resize((s.w * scale, s.h * scale), Image.NEAREST)
        im.save(path, optimize=True)

# ------------------------------------------------------------------ 7-segment
SEG = {"0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg",
       "7": "abc", "8": "abcdefg", "9": "abcdfg", "-": "g", "−": "g", " ": ""}

def seg_digit(cv, x, y, ch, on, off, w=5, h=9):
    m = (h - 3) // 2
    segs = {"a": (x + 1, y, w - 2, 1), "g": (x + 1, y + 1 + m, w - 2, 1), "d": (x + 1, y + h - 1, w - 2, 1),
            "f": (x, y + 1, 1, m), "b": (x + w - 1, y + 1, 1, m),
            "e": (x, y + 2 + m, 1, m), "c": (x + w - 1, y + 2 + m, 1, m)}
    lit = SEG.get(ch, "")
    for k, (a, b, c, d) in segs.items():
        cv.rect(a, b, c, d, on if k in lit else off)

def seg_text(cv, x, y, t, on, off, w=5, h=9):
    """A 7-segment readout. '.' sits after the previous digit; '+' draws a small plus."""
    for ch in t:
        if ch == ".":
            cv.px(x - 1, y + h - 1, on)
            x += 1
            continue
        if ch == "+":
            m = (h - 3) // 2
            cv.rect(x, y + 1 + m, 3, 1, on)
            cv.rect(x + 1, y + m, 1, 3, on)
            x += 5
            continue
        seg_digit(cv, x, y, ch, on, off, w, h)
        x += w + 2
    return x
