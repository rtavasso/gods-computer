"""A monoline stroke lettering for God's Computer, drawn as polylines.
Caps height is 6 units; glyphs are mostly 4 units wide. Used engraved on brass,
printed on labels and glowing on the screen."""
import math

SUPER = 3.4  # squareness of the rounds: 2 is an ellipse

def _se(v, p):
    return math.copysign(abs(v) ** (2.0 / p), v)

def arc(cx, cy, rx, ry, a0, a1, n=None, p=None):
    p = p or SUPER
    n = n or max(10, int(abs(a1 - a0) / 6))
    out = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        out.append((cx + rx * _se(math.cos(a), p), cy + ry * _se(math.sin(a), p)))
    return out

def ell(cx, cy, rx, ry):
    return arc(cx, cy, rx, ry, 0, 360, 72)

G = {}
def g(ch, w, *strokes):
    G[ch] = (w, [list(s) for s in strokes])

g("A", 4, [(0, 6), (2, 0), (4, 6)], [(0.75, 3.9), (3.25, 3.9)])
g("B", 3.8, [(0, 3), (0, 0), (2.3, 0)] + arc(2.3, 1.5, 1.4, 1.5, -90, 90) + [(0, 3), (2.4, 3)] + arc(2.4, 4.5, 1.4, 1.5, -90, 90) + [(0, 6), (0, 3)])
g("C", 4, arc(2.1, 3, 2.1, 3, -40, -320))
g("D", 4, [(0, 0), (0, 6), (1.6, 6)] + arc(1.6, 3, 2.4, 3, 90, -90) + [(0, 0)])
g("E", 3.6, [(3.6, 0), (0, 0), (0, 6), (3.6, 6)], [(0, 3), (2.8, 3)])
g("F", 3.6, [(3.6, 0), (0, 0), (0, 6)], [(0, 3), (2.8, 3)])
g("G", 4.1, arc(2.1, 3, 2.1, 3, -40, -360) + [(2.3, 3)])
g("H", 4, [(0, 0), (0, 6)], [(4, 0), (4, 6)], [(0, 3), (4, 3)])
g("I", 0, [(0, 0), (0, 6)])
g("J", 3.2, [(3.2, 0), (3.2, 4.4)] + arc(1.6, 4.4, 1.6, 1.6, 0, 180))
g("K", 3.8, [(0, 0), (0, 6)], [(3.8, 0), (0, 3.8)], [(1.3, 2.7), (3.8, 6)])
g("L", 3.4, [(0, 0), (0, 6), (3.4, 6)])
g("M", 5, [(0, 6), (0, 0), (2.5, 4.2), (5, 0), (5, 6)])
g("N", 4, [(0, 6), (0, 0), (4, 6), (4, 0)])
g("O", 4.4, ell(2.2, 3, 2.2, 3))
g("P", 3.8, [(0, 6), (0, 0), (2.3, 0)] + arc(2.3, 1.6, 1.5, 1.6, -90, 90) + [(0, 3.2)])
g("Q", 4.4, ell(2.2, 3, 2.2, 3), [(2.6, 4.4), (4.5, 6.4)])
g("R", 3.8, [(0, 6), (0, 0), (2.3, 0)] + arc(2.3, 1.6, 1.5, 1.6, -90, 90) + [(0, 3.2)], [(2.0, 3.2), (3.8, 6)])
g("S", 3.8, arc(1.95, 1.55, 1.8, 1.55, -25, -270) + arc(1.9, 4.5, 1.95, 1.5, -90, 150))
g("T", 4, [(0, 0), (4, 0)], [(2, 0), (2, 6)])
g("U", 4, [(0, 0), (0, 4)] + arc(2, 4, 2, 2, 180, 0) + [(4, 0)])
g("V", 4, [(0, 0), (2, 6), (4, 0)])
g("W", 5.4, [(0, 0), (1.35, 6), (2.7, 1.6), (4.05, 6), (5.4, 0)])
g("X", 4, [(0, 0), (4, 6)], [(4, 0), (0, 6)])
g("Y", 4, [(0, 0), (2, 3.1), (4, 0)], [(2, 3.1), (2, 6)])
g("Z", 4, [(0, 0), (4, 0), (0, 6), (4, 6)])
g("0", 3.6, ell(1.8, 3, 1.8, 3))
g("1", 2.2, [(0, 1.3), (1.6, 0), (1.6, 6)])
g("2", 3.6, arc(1.8, 1.75, 1.8, 1.75, -170, 20) + [(0, 6), (3.6, 6)])
g("3", 3.6, arc(1.75, 1.5, 1.7, 1.5, -160, 90) + arc(1.75, 4.45, 1.85, 1.55, -90, 160))
g("4", 3.8, [(2.9, 6), (2.9, 0), (0, 4.2), (3.8, 4.2)])
g("5", 3.6, [(3.3, 0), (0.5, 0), (0.25, 3.05)] + arc(1.8, 4.15, 1.8, 1.85, -145, 150))
g("6", 3.6, ell(1.8, 4.2, 1.8, 1.8), arc(3.6, 4.2, 3.6, 4.2, -100, -180))
g("7", 3.6, [(0, 0), (3.6, 0), (1.2, 6)])
g("8", 3.6, ell(1.8, 1.5, 1.5, 1.5), ell(1.8, 4.4, 1.8, 1.6))
g("9", 3.6, ell(1.8, 1.8, 1.8, 1.8), arc(0, 1.8, 3.6, 4.2, 0, 80))
g(".", 0, [(0, 6)])
g(",", 0.8, [(0.8, 5.6), (0, 7)])
g(":", 0, [(0, 2.6)], [(0, 6)])
g("'", 0, [(0, 0), (0, 1.8)])
g("-", 2.4, [(0, 3.3), (2.4, 3.3)])
g("−", 3.2, [(0, 3.3), (3.2, 3.3)])
g("+", 3.2, [(0, 3.3), (3.2, 3.3)], [(1.6, 1.7), (1.6, 4.9)])
g("×", 2.8, [(0, 2), (2.8, 4.8)], [(2.8, 2), (0, 4.8)])
g("/", 3, [(3, 0), (0, 6)])
g("(", 1.6, arc(3.6, 3, 3.6, 3.6, -145, -215))
g(")", 1.6, arc(-2, 3, 3.6, 3.6, -35, 35))
g("%", 4.6, ell(1, 1.3, 1, 1.3), [(4.2, 0), (0.4, 6)], ell(3.6, 4.7, 1, 1.3))
g("·", 0, [(0, 3.3)])
g("→", 4, [(0, 3.3), (4, 3.3)], [(2.4, 1.7), (4, 3.3), (2.4, 4.9)])
g("≤", 3.2, [(3.2, 0.6), (0, 2.7), (3.2, 4.8)], [(0, 6), (3.2, 6)])
g("!", 0, [(0, 0), (0, 4.2)], [(0, 6)])
g("=", 3.2, [(0, 2.5), (3.2, 2.5)], [(0, 4.1), (3.2, 4.1)])
g("?", 3.4, arc(1.7, 1.6, 1.7, 1.6, -170, 60) + [(1.7, 4.2)], [(1.7, 6)])
g("#", 4, [(1.3, 0.5), (0.8, 5.5)], [(3.2, 0.5), (2.7, 5.5)], [(0.2, 2), (4, 2)], [(0, 4), (3.8, 4)])
star = []
for i in range(11):
    r = 3.3 if i % 2 == 0 else 1.35
    a = math.radians(-90 + i * 36)
    star.append((3.1 + r * math.cos(a), 3.5 + r * math.sin(a)))
g("★", 6.2, star)
g(" ", 2.2)

def measure(t, size, track=0.0):
    s = size / 6.0
    w = 0.0
    for i, ch in enumerate(t):
        gw, _ = G.get(ch, G.get(ch.upper(), G["?"]))
        w += gw * s + (1.6 + track) * s if i < len(t) - 1 else gw * s
    return w

def draw(d, x, y, t, size, width, fill, track=0.0, anchor="l"):
    """Draw caps text with the cap top at y. size = cap height in px."""
    s = size / 6.0
    if anchor != "l":
        tw = measure(t, size, track)
        x -= tw / 2 if anchor == "m" else tw
    r = width / 2
    for ch in t:
        gw, strokes = G.get(ch, G.get(ch.upper(), G["?"]))
        for st in strokes:
            pts = [(x + px * s, y + py * s) for px, py in st]
            if len(pts) == 1:
                (px, py), = pts
                d.ellipse([px - r * 1.15, py - r * 1.15, px + r * 1.15, py + r * 1.15], fill=fill)
                continue
            d.line(pts, fill=fill, width=max(1, int(round(width))), joint="curve")
            for px, py in (pts[0], pts[-1]):
                d.ellipse([px - r, py - r, px + r, py + r], fill=fill)
        x += gw * s + (1.6 + track) * s
    return x

def wrap(t, size, maxw, track=0.0):
    words, lines, cur = t.split(" "), [], ""
    for w in words:
        trial = (cur + " " + w) if cur else w
        if measure(trial, size, track) <= maxw:
            cur = trial
        else:
            lines.append(cur); cur = w
    if cur:
        lines.append(cur)
    return lines
