"""Flat-shaded illustration of God's Computer: a walnut cabinet with brass and cream
enamel on a marble desk, at dusk above the clouds. Drawn with Pillow at 3x and
scaled down; all lettering is the stroke font in strokefont.py."""
import math
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import strokefont as F
from content import *

SS = 3
C = dict(
    sky=["#2c2862", "#3d3274", "#573f86", "#7b4f93", "#a76192", "#d27a8d", "#ec9786", "#f6b68b", "#fad09a"],
    sun="#ffe0a0", sun2="#ffcb85", sun3="#fbb37a",
    cl_hi="#ffe7d6", cl="#f6c2b2", cl_lo="#d99aa6", cl_dk="#b47d98",
    wal_hi="#a0603d", wal="#7c442a", wal_md="#6a3822", wal_lo="#4d2617", wal_dk="#30160d",
    en_hi="#fff7e6", en="#f2e5c9", en_md="#e0cca5", en_lo="#c3aa7f",
    br_hi="#ffe7a6", br="#e2b456", br_md="#c99a3e", br_lo="#9c6f25", br_dk="#5e4014",
    ink="#2b1a12", ink2="#5a4031",
    bak="#2a2321", bak_hi="#52463f", bak_sp="#9a8a80",
    glass="#123430", glass_hi="#1d4a43", phos="#b4ffe4", phos_glow="#3fe0b0",
    nix_bg="#1b1210", nix="#ffb057", nix_glow="#ff7a1a",
    marble_hi="#f6f2f8", marble="#e6dfec", marble_lo="#cbc1d8", vein="#b6aac8",
    red="#d8443a", red_hi="#ff7b5e", red_lo="#93261f", green="#4f9a52",
    paper="#fbf4e4", paper_lo="#e9dcc2", pencil="#6d6a72",
)

def hx(c):
    c = c.lstrip("#")
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))

def mix(a, b, t):
    a, b = hx(a), hx(b)
    return "#%02x%02x%02x" % tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))

def dark(c, t):
    return mix(c, "#24123a", t)

def light(c, t):
    return mix(c, "#fff4dc", t)

class Ill:
    def __init__(s, w, h, bg="#000000"):
        s.W, s.H = w, h
        s.im = Image.new("RGB", (w * SS, h * SS), bg)
        s.d = ImageDraw.Draw(s.im)
        s.glow = Image.new("RGB", (w * SS, h * SS), "#000000")
        s.gd = ImageDraw.Draw(s.glow)

    def P(s, pts):
        return [(x * SS, y * SS) for x, y in pts]

    def poly(s, pts, fill, d=None):
        (d or s.d).polygon(s.P(pts), fill=fill)

    def rect(s, x, y, w, h, fill, d=None):
        (d or s.d).rectangle([x * SS, y * SS, (x + w) * SS - 1, (y + h) * SS - 1], fill=fill)

    def rrect(s, x, y, w, h, r, fill, d=None):
        (d or s.d).rounded_rectangle([x * SS, y * SS, (x + w) * SS - 1, (y + h) * SS - 1], radius=r * SS, fill=fill)

    def ell(s, cx, cy, rx, ry, fill, d=None):
        (d or s.d).ellipse([(cx - rx) * SS, (cy - ry) * SS, (cx + rx) * SS, (cy + ry) * SS], fill=fill)

    def line(s, pts, fill, w, d=None, caps=True):
        d = d or s.d
        d.line(s.P(pts), fill=fill, width=max(1, int(w * SS)), joint="curve")
        if caps:
            for x, y in (pts[0], pts[-1]):
                s.ell(x, y, w / 2, w / 2, fill, d)

    def text(s, x, y, t, size, w, fill, anchor="l", track=0.6, glow=None):
        F.draw(s.d, x * SS, y * SS, t, size * SS, w * SS, fill, track=track, anchor=anchor)
        if glow:
            F.draw(s.gd, x * SS, y * SS, t, size * SS, (w + 2.5) * SS, glow, track=track, anchor=anchor)

    def tw(s, t, size, track=0.6):
        return F.measure(t, size, track)

    def sector(s, cx, cy, r0, r1, a0, a1, fill, n=None):
        """An annular sector between radii r0 < r1, angles in degrees (0 = right, 90 = down)."""
        n = n or max(8, int(abs(a1 - a0) / 3))
        outer = [(cx + r1 * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r1 * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
        inner = [(cx + r0 * math.cos(math.radians(a1 - (a1 - a0) * i / n)), cy + r0 * math.sin(math.radians(a1 - (a1 - a0) * i / n))) for i in range(n + 1)]
        s.poly(outer + inner, fill)

    def facet_box(s, x, y, w, h, b, top, face, side, bot, left=None):
        """A chamfered panel: four bevel facets around a flat face, lit from the top left."""
        s.poly([(x, y), (x + w, y), (x + w - b, y + b), (x + b, y + b)], top)
        s.poly([(x + w, y), (x + w, y + h), (x + w - b, y + h - b), (x + w - b, y + b)], side)
        s.poly([(x, y + h), (x + w, y + h), (x + w - b, y + h - b), (x + b, y + h - b)], bot)
        s.poly([(x, y), (x, y + h), (x + b, y + h - b), (x + b, y + b)], left or top)
        s.rect(x + b, y + b, w - 2 * b, h - 2 * b, face)

    def screw(s, x, y, r=4):
        s.ell(x, y, r, r, C["br_lo"])
        s.ell(x - .6, y - .6, r - 1.2, r - 1.2, C["br"])
        s.line([(x - r + 1.6, y + r - 1.6), (x + r - 1.6, y - r + 1.6)], C["br_lo"], 1.1, caps=False)

    def plate(s, x, y, w, h, screws=True):
        s.facet_box(x, y, w, h, 3, C["br_hi"], C["br"], C["br_lo"], C["br_md"])
        if screws and h >= 16:
            for sx in (x + 9, x + w - 9):
                s.screw(sx, y + h / 2, 3.2)

    def finish(s, out_w=None, out_h=None):
        g = s.glow.filter(ImageFilter.GaussianBlur(7 * SS))
        g2 = s.glow.filter(ImageFilter.GaussianBlur(2 * SS))
        im = ImageChops.add(s.im, ImageChops.multiply(g, Image.new("RGB", g.size, (200, 200, 200))))
        im = ImageChops.add(im, ImageChops.multiply(g2, Image.new("RGB", g.size, (90, 90, 90))))
        return im.resize((out_w or s.W, out_h or s.H), Image.LANCZOS)

# ------------------------------------------------------------------ sky, clouds, desk
def sky(il, h):
    n = len(C["sky"])
    for i, c in enumerate(C["sky"]):
        y0 = h * (i / n) ** 0.9
        y1 = h * ((i + 1) / n) ** 0.9
        il.rect(0, y0, il.W, y1 - y0 + 1, c)
    for i in range(70):
        x, y = (i * 211 + 37) % il.W, (i * 89 + 11) % int(h * .3)
        r = .9 if i % 4 else 1.5
        il.ell(x, y, r, r, "#fff4e8" if i % 3 else "#ffd9c4")

def sun(il, cx, cy, r):
    for k, c in [(1.55, "#f9a983"), (1.3, C["sun3"]), (1.12, C["sun2"]), (1.0, C["sun"])]:
        il.ell(cx, cy, r * k, r * k, c)

def moon(il, cx, cy, r):
    il.ell(cx, cy, r * 1.9, r * 1.9, "#4a3a80")
    il.ell(cx, cy, r, r, "#fff1cf")
    il.ell(cx + r * .45, cy - r * .3, r * .92, r * .92, C["sky"][0])

def cloud(il, x, y, w, h, seed=0):
    """A low-poly cloud: a row of faceted lumps with lit tops."""
    import random
    rnd = random.Random(seed)
    n = max(3, int(w / (h * .9)))
    lumps = []
    for i in range(n):
        cx = x + (i + .5) * w / n + rnd.uniform(-8, 8)
        r = h * rnd.uniform(.55, .9) * (1.15 if 0 < i < n - 1 else .85)
        lumps.append((cx, y - r * .25, r))
    for cx, cy, r in lumps:
        pts = [(cx + r * math.cos(math.radians(a)), cy + r * .8 * math.sin(math.radians(a))) for a in range(180, 361, 30)]
        il.poly(pts + [(cx + r, y + h * .35), (cx - r, y + h * .35)], C["cl"])
        top = [(cx + r * math.cos(math.radians(a)), cy + r * .8 * math.sin(math.radians(a))) for a in range(200, 341, 35)]
        il.poly(top + [(cx + r * .45, cy - r * .1), (cx - r * .6, cy - r * .05)], C["cl_hi"])
    il.poly([(x - 10, y + h * .2), (x + w + 10, y + h * .2), (x + w - 10, y + h * .45), (x + 10, y + h * .45)], C["cl_lo"])

def marble_desk(il, top, front, x0=0, x1=None):
    x1 = x1 or il.W
    il.rect(x0, top, x1 - x0, front - top, C["marble_hi"])
    il.rect(x0, front, x1 - x0, il.H - front, C["marble"])
    il.rect(x0, front, x1 - x0, 3, C["marble_lo"])
    import random
    rnd = random.Random(4)
    for i in range(9):
        xx = rnd.uniform(x0, x1)
        pts = [(xx, front + 4)]
        for k in range(5):
            xx += rnd.uniform(-30, 50)
            pts.append((xx, front + 4 + (k + 1) * (il.H - front) / 5))
        il.line(pts, C["vein"], .9, caps=False)

# ------------------------------------------------------------------ cartridge label art (vector)
def label_hw(il, x, y, w, h):
    il.rect(x, y, w, h, "#f4f9f1")
    for yy in range(0, int(h), 12):
        il.rect(x, y + yy, w, 6, "#d5e9cf")
    for yy in range(4, int(h), 9):
        il.ell(x + 4, y + yy, 1.8, 1.8, "#aac2a5"); il.ell(x + w - 4, y + yy, 1.8, 1.8, "#aac2a5")
    for i, t in enumerate(["HELLO, WORLD!"] * 4 + ["HELLO, WO"]):
        il.text(x + 10, y + 5 + i * 11.5, t, 6, .9, "#2f5030", track=.4)
    il.rect(x + 10 + il.tw("HELLO, WO", 6, .4) + 2, y + 5 + 4 * 11.5, 4, 7, "#2f5030")

def label_nl(il, x, y, w, h):
    il.rect(x, y, w, h, "#f3efe4")
    cy = y + h - 14
    il.line([(x + 6, cy), (x + w - 6, cy)], "#111111", 2.2, caps=False)
    u = (w - 22) / 6
    for b in range(7):
        xx = x + 13 + b * u
        hh = 6 if b == 0 else 3.5
        il.line([(xx, cy - hh), (xx, cy + hh)], "#e0241b" if b == 0 else "#111111", 2 if b == 0 else 1.2, caps=False)
    il.rect(x + 5, cy - 26, 17, 21, "#e0241b"); il.rect(x + 7, cy - 24, 13, 17, "#f3efe4")
    for b, n in [(1.3, "1"), (2.8, "3"), (4.5, "4")]:
        il.text(x + 13 + b * u, cy - 23, n, 15, 2.6, "#111111", anchor="m")
    il.text(x + 6, y + 6, "37", 13, 2.4, "#111111")
    il.text(x + w - 6, y + 7, "★5", 10, 1.6, "#e0241b", anchor="r")

def label_mo(il, x, y, w, h):
    il.rect(x, y, w, h, "#f6e3cb")
    pts = [(x + w * i / 10, y + h * .5 - 6 * math.sin(i * .9) - 3 * math.sin(i * 2.1)) for i in range(11)]
    il.poly(pts + [(x + w, y + h), (x, y + h)], "#e9c3a2")
    pts = [(x + w * i / 8, y + h * .66 - 5 * math.sin(i * 1.3 + 1)) for i in range(9)]
    il.poly(pts + [(x + w, y + h), (x, y + h)], "#cc8d68")
    g = "#2c1b16"
    il.rect(x, y + h - 14, w * .36, 14, g)
    il.rect(x + w * .66, y + h - 20, w * .34, 20, g)
    arcp = []
    for i in range(24):
        t = i / 23
        arcp.append((x + w * .3 + t * w * .42, y + h - 18 - 34 * 4 * t * (1 - t)))
    for i in range(0, 23, 2):
        il.line([arcp[i], arcp[i + 1]], "#d9541f", 2, caps=False)
    rx, ry = x + w * .74, y + h - 20
    il.line([(rx, ry - 9), (rx + 5, ry - 19)], "#140c0a", 4.4)
    il.line([(rx, ry - 9), (rx - 5, ry)], "#140c0a", 3)
    il.line([(rx, ry - 9), (rx + 6, ry - 2)], "#140c0a", 3)
    il.line([(rx + 4, ry - 17), (rx + 12, ry - 21)], "#140c0a", 2.6)
    il.ell(rx + 7, ry - 23, 3.4, 3.4, "#140c0a")
    il.rect(x + w - 30, y + h - 36, 26, 10, "#d9541f")
    il.line([(x + w - 17, y + h - 26), (x + w - 17, y + h - 20)], g, 2, caps=False)

def label_st(il, x, y, w, h):
    T = 7.0
    il.rect(x, y, w, h, "#2a3550")
    il.rect(x, y, w, 12, "#3a3f63"); il.rect(x, y + 12, w, 9, "#8a5a5a")
    def hsh(a, b):
        v = (a * 73856093) ^ (b * 19349663) ^ 0x5bd1e995
        v = (v ^ (v >> 13)) * 1274126177 & 0xffffffff
        return (v & 0xffff) / 0xffff
    cols, rows = int(w // T) + 1, int(h // T) + 1
    for c in range(cols):
        top = 3 + (1 if hsh(c, 1) > .7 else 0)
        for r in range(rows):
            if r < top:
                continue
            dd = r - top
            cave = 5 <= r <= 7 and 3 <= c <= 10
            col = "#5c9e3a" if dd == 0 else ("#7a5332" if dd < 2 else ("#5a5a60" if hsh(c, r) > .3 else "#4b4b52"))
            if cave:
                q = math.hypot(c - 7, r - 6)
                col = ["#5a4626", "#45361f", "#33291a", "#241e15", "#17161b"][min(4, int(q))]
            elif dd >= 2 and hsh(c * 3, r * 7) > .9:
                col = "#d8b48a"
            if not cave and r > 8 and hsh(c * 5, r * 11) > .93:
                col = "#6ee0e8"
            ww = min(T, x + w - (x + c * T)); hh = min(T, y + h - (y + r * T))
            if ww > 0 and hh > 0:
                il.rect(x + c * T, y + r * T, ww, hh, col)
    il.rect(x + 7 * T + 2.5, y + 6 * T - 4, 2, 8, "#8a6a3a"); il.rect(x + 7 * T + 1, y + 6 * T - 7, 5, 4, "#ffcf5a")

LABELS = {"hw": label_hw, "nl": label_nl, "mo": label_mo, "st": label_st}

def cartridge(il, x, y, w, h, k, name=True):
    col = GAME[k]
    hi, md, lo, dk = light(col, .35), col, dark(col, .3), dark(col, .55)
    b = 7
    il.facet_box(x, y, w, h, b, hi, md, lo, dk, left=light(col, .15))
    # grip ridges, as facets
    for i in range(3):
        yy = y + b + 4 + i * 7
        il.poly([(x + b + 6, yy), (x + w - b - 6, yy), (x + w - b - 9, yy + 3), (x + b + 9, yy + 3)], lo)
    lx, ly, lw, lh = x + b + 5, y + b + 27, w - 2 * b - 10, h * .5
    il.rect(lx - 3, ly - 3, lw + 6, lh + 6, dk)
    sc = max(1.0, 100.0 / lw)
    if sc > 1.01:
        off = Ill(int(round(lw * sc)), int(round(lh * sc)))
        LABELS[k](off, 0, 0, off.W, off.H)
        img = off.im.resize((int(round(lw * SS)), int(round(lh * SS))), Image.LANCZOS)
        il.im.paste(img, (int(round(lx * SS)), int(round(ly * SS))))
    else:
        LABELS[k](il, lx, ly, lw, lh)
    if name:
        il.text(x + w / 2, ly + lh + 9, NAMES[k].upper().replace(",", ""), 9, 1.7, dk, anchor="m", track=.9)

def lamp(il, cx, cy, sign, r=7):
    col = {"+": "#6dff8e", "−": "#ff5a4f", "±": "#ffc24a"}[sign]
    il.ell(cx, cy, r + 3, r + 3, C["br_lo"])
    il.ell(cx, cy, r + 1.5, r + 1.5, C["br"])
    il.ell(cx, cy, r, r, dark(col, .25))
    il.ell(cx - r * .15, cy - r * .15, r * .78, r * .78, col)
    il.ell(cx - r * .35, cy - r * .4, r * .3, r * .25, light(col, .8))
    il.ell(cx, cy, r * 1.5, r * 1.5, dark(col, .55), il.gd)

def odometer(il, x, y, digits, dh=34, dw=22):
    n = len([c for c in digits if c != ","])
    W = n * dw + digits.count(",") * 8 + 10
    il.facet_box(x, y, W, dh + 10, 4, C["br_hi"], C["br_dk"], C["br_lo"], C["br_md"])
    xx = x + 5
    for ch in digits:
        if ch == ",":
            il.ell(xx + 4, y + 5 + dh - 6, 1.8, 1.8, C["en_hi"])
            il.line([(xx + 4.8, y + 5 + dh - 5), (xx + 3, y + 5 + dh - 1)], C["en_hi"], 1.6)
            xx += 8
            continue
        il.rect(xx, y + 5, dw - 2, dh, "#1e1a18")
        il.rect(xx, y + 5, dw - 2, dh * .18, "#151210")
        il.rect(xx, y + 5 + dh * .82, dw - 2, dh * .18, "#0f0c0b")
        il.text(xx + (dw - 2) / 2, y + 5 + dh * .2, ch, dh * .55, dh * .075, C["en_hi"], anchor="m", track=0)
        xx += dw
    return W

def nixies(il, x, y, t, tw=24, th=42):
    """Glowing nixie tubes; a dot rides on the tube before it."""
    xx = x
    tubes = []
    for ch in t:
        tubes.append(["·" if ch == "." else ch, False])
    for ch, dot in tubes:
        if ch == "·":
            il.rrect(xx - 1, y + th * .55, 10, th * .45, 4, "#3a2a22")
            il.rrect(xx + 1, y + th * .55 + 2, 6, th * .45 - 4, 3, C["nix_bg"])
            il.ell(xx + 4, y + th * .22 + th * .52, 2.4, 2.4, C["nix"])
            il.ell(xx + 4, y + th * .22 + th * .52, 3.5, 3.5, C["nix_glow"], il.gd)
            xx += 11
            continue
        il.rrect(xx, y, tw, th, tw * .45, "#3a2a22")
        il.rrect(xx + 2, y + 2, tw - 4, th - 4, tw * .4, C["nix_bg"])
        for k in range(1, 4):
            il.line([(xx + 4, y + k * th / 4), (xx + tw - 4, y + k * th / 4)], "#2a1c17", .6, caps=False)
        il.text(xx + tw / 2, y + th * .22, ch, th * .52, 2.1, C["nix"], anchor="m", track=0, glow=C["nix_glow"])
        if dot:
            il.ell(xx + tw - 4, y + th * .22 + th * .52, 1.8, 1.8, C["nix"])
        xx += tw + 3
    return xx - x

def bakelite_knob(il, cx, cy, r):
    il.ell(cx + 1.5, cy + 2.5, r, r, "#140f0d")
    il.ell(cx, cy, r, r, C["bak"])
    pts = [(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a))) for a in range(180, 300, 15)]
    il.poly(pts + [(cx, cy)], C["bak_hi"])
    il.ell(cx - r * .38, cy - r * .42, r * .22, r * .18, C["bak_sp"])

def dial(il, x0, y0, w, b, cursor=False):
    """A brass-rimmed dial with a lever. Lanes are concentric arcs, one per game."""
    lo, hi = b["lo"], b["hi"]
    cx, cy = x0 + w / 2, y0 + 218
    R = 92
    A0, A1 = 135, 405  # 270 degree sweep, clockwise from bottom left
    ang = lambda v: A0 + (v - lo) / (hi - lo) * (A1 - A0)
    # header plate: name and nixie readout
    il.plate(x0, y0, w, 52)
    il.text(x0 + 14, y0 + 18, b["name"].upper(), 15, 2.4, C["br_dk"], track=1.1)
    t = b["shown"]
    nt = len(t.replace(".", ""))
    il_w = nt * 22 + (nt - 1) * 3 + t.count(".") * 11
    nixies(il, x0 + w - 12 - il_w, y0 + 6, t, tw=22, th=40)
    # enamel face with brass rim
    il.ell(cx, cy, R + 14, R + 14, C["br_lo"])
    il.ell(cx - 1, cy - 1, R + 11, R + 11, C["br"])
    il.sector(cx, cy, R + 8, R + 13, 200, 320, C["br_hi"])
    il.ell(cx, cy, R + 6, R + 6, C["en_lo"])
    il.ell(cx, cy, R + 4, R + 4, C["en"])
    # ticks and labels
    for i in range(17):
        v = lo + (hi - lo) * i / 16
        a = math.radians(ang(v))
        r0 = R - (8 if i % 4 == 0 else 4)
        il.line([(cx + r0 * math.cos(a), cy + r0 * math.sin(a)), (cx + R * math.cos(a), cy + R * math.sin(a))], C["ink2"], 1.6 if i % 4 == 0 else 1, caps=False)
    for v, lab in b["labels"]:
        a = math.radians(ang(v))
        rr = R - 22
        il.text(cx + rr * math.cos(a), cy + rr * math.sin(a) - 5, lab, 10, 1.6, C["ink2"], anchor="m", track=.3)
    # lanes
    lanes = b["lanes"]
    rr0 = R - 34
    for i, (k, ideal, wd) in enumerate(lanes):
        r1 = rr0 - i * 11
        r0 = r1 - 8
        col = GAME[k]
        il.sector(cx, cy, r0, r1, A0, A1, C["en_md"])
        a, z = max(lo, ideal - wd), min(hi, ideal + wd)
        il.sector(cx, cy, r0, r1, ang(a), ang(z), mix(col, "#ffffff", .15))
        il.sector(cx, cy, r0 - 2, r1 + 2, ang(ideal) - 1.2, ang(ideal) + 1.2, dark(col, .45))
        fl = b.get("flag")
        if fl and fl[0] == k:
            il.sector(cx, cy, r0 + 2.5, r1 - 2.5, A0, ang(fl[1]), C["br"])
    # where it was before this change
    if "was" in b:
        a = math.radians(ang(b["was"]))
        for k2 in range(0, 22):
            if k2 % 2 == 0:
                p0 = (cx + (14 + k2 * 4.6) * math.cos(a), cy + (14 + k2 * 4.6) * math.sin(a))
                p1 = (cx + (14 + (k2 + 1) * 4.6) * math.cos(a), cy + (14 + (k2 + 1) * 4.6) * math.sin(a))
                il.line([p0, p1], C["red_lo"], 2.2, caps=False)
        il.text(cx + 30, cy - R - 30, "WAS 1.0", 10, 1.7, "#ffc4ad", anchor="l", track=.8)
    # the lever
    a = math.radians(ang(b["v"]))
    tip = (cx + (R + 16) * math.cos(a), cy + (R + 16) * math.sin(a))
    il.line([(cx + 2, cy + 3), (tip[0] + 2, tip[1] + 3)], "#3a2418", 8)
    il.line([(cx, cy), tip], C["br_md"], 7)
    il.line([(cx - 1.2, cy - 1.2), (tip[0] - 1.2, tip[1] - 1.2)], C["br_hi"], 2.4)
    il.ell(cx, cy, 17, 17, C["br_lo"]); il.ell(cx - 1, cy - 1, 15, 15, C["br"]); il.ell(cx - 4, cy - 4, 6, 6, C["br_hi"])
    bakelite_knob(il, tip[0], tip[1], 15)
    if cursor:
        hand(il, tip[0] + 6, tip[1] + 4)
    return cx, cy

def hand(il, x, y, k=1.0):
    """A white glove pointer, flat-shaded."""
    pts = [(0, 0), (6, 0), (6, 14), (9, 13), (16, 15), (22, 18), (24, 30), (20, 40), (6, 40), (-2, 30), (-6, 20), (-4, 17), (0, 21)]
    P = [(x + px * k, y + py * k) for px, py in pts]
    il.poly([(px + 2, py + 2) for px, py in P], "#3b2a2a")
    il.poly(P, "#fbf7f2")
    il.poly([(x + 0 * k, y + 21 * k), (x - 4 * k, y + 17 * k), (x - 6 * k, y + 20 * k), (x - 2 * k, y + 30 * k), (x + 6 * k, y + 40 * k), (x + 9 * k, y + 40 * k), (x + 2 * k, y + 28 * k)], "#ddd3ce")
    for a, b2 in [((6, 14), (6, 24)), ((16, 15), (15, 25))]:
        il.line([(x + a[0] * k, y + a[1] * k), (x + b2[0] * k, y + b2[1] * k)], "#bdb1ab", 1.2, caps=False)

def mushroom(il, cx, cy, r):
    il.ell(cx, cy + 6, r + 12, r + 9, C["br_lo"])
    il.ell(cx, cy + 3, r + 10, r + 8, C["br"])
    il.ell(cx + 2, cy + 6, r, r * .9, "#5c160f")
    il.ell(cx, cy, r, r * .9, C["red"])
    pts = [(cx + r * math.cos(math.radians(a)), cy + r * .9 * math.sin(math.radians(a))) for a in range(190, 300, 10)]
    il.poly(pts + [(cx - r * .1, cy - r * .1)], C["red_hi"])
    il.ell(cx - r * .45, cy - r * .5, r * .18, r * .12, "#ffd9c8")

def toggle(il, cx, cy):
    il.ell(cx, cy, 16, 16, C["br_lo"]); il.ell(cx - 1, cy - 1, 14, 14, C["br"]); il.ell(cx, cy, 7, 7, C["br_dk"])
    il.line([(cx, cy), (cx - 8, cy - 26)], "#cfd3d8", 5)
    il.ell(cx - 8, cy - 26, 5, 5, "#e8ebee")

# ------------------------------------------------------------------ unlock tags
def tag_shape(x, y, w, h, c=14):
    return [(x + c, y), (x + w, y), (x + w, y + h), (x + c, y + h), (x, y + h - c), (x, y + c)]

def icon(il, kind, cx, cy, col, s=1.0):
    ink = C["ink"]
    if kind == "pick":
        il.line([(cx - 13 * s, cy + 15 * s), (cx + 6 * s, cy - 8 * s)], "#8a5a34", 4 * s)
        pts = F.arc(cx + 4 * s, cy + 6 * s, 20 * s, 18 * s, -150, -40, p=2)
        il.line(pts, "#9aa4ad", 5 * s)
        il.ell(cx + 12 * s, cy + 12 * s, 7 * s, 7 * s, col)
        il.ell(cx + 12 * s, cy + 12 * s, 3 * s, 3 * s, light(col, .8))
    elif kind == "tag":
        il.poly([(cx - 16 * s, cy), (cx - 6 * s, cy - 11 * s), (cx + 16 * s, cy - 11 * s), (cx + 16 * s, cy + 11 * s), (cx - 6 * s, cy + 11 * s)], dark(col, .35))
        il.poly([(cx - 13 * s, cy), (cx - 5 * s, cy - 8.5 * s), (cx + 13.5 * s, cy - 8.5 * s), (cx + 13.5 * s, cy + 8.5 * s), (cx - 5 * s, cy + 8.5 * s)], col)
        il.ell(cx - 5 * s, cy, 2.6 * s, 2.6 * s, C["paper"])
        il.text(cx + 5 * s, cy - 5 * s, "%", 10 * s, 1.6 * s, dark(col, .6), anchor="m", track=0)
    elif kind == "clock":
        il.ell(cx, cy, 16 * s, 16 * s, dark(col, .4)); il.ell(cx, cy, 13 * s, 13 * s, C["paper"])
        il.line([(cx, cy), (cx, cy - 9 * s)], ink, 2.4 * s); il.line([(cx, cy), (cx - 7 * s, cy + 3 * s)], col, 2.4 * s)
        il.line([(cx - 9 * s, cy - 18 * s), (cx - 15 * s, cy - 12 * s)], dark(col, .4), 3 * s)
    elif kind == "sign":
        il.line([(cx, cy - 4 * s), (cx, cy + 18 * s)], C["wal_lo"], 3 * s)
        il.poly([(cx - 17 * s, cy - 16 * s), (cx + 12 * s, cy - 16 * s), (cx + 18 * s, cy - 9 * s), (cx + 12 * s, cy - 2 * s), (cx - 17 * s, cy - 2 * s)], "#d9541f")
        il.text(cx - 1 * s, cy - 12.5 * s, "GOD", 7 * s, 1.3 * s, "#fff3e0", anchor="m", track=.4)
    elif kind == "hook":
        il.line([(cx, cy - 18 * s), (cx, cy + 8 * s)], "#7d868f", 3 * s)
        il.line(F.arc(cx - 8 * s, cy + 6 * s, 8 * s, 8 * s, 0, 160, p=2), "#7d868f", 3 * s)
        il.line(F.arc(cx + 8 * s, cy + 6 * s, 8 * s, 8 * s, 180, 20, p=2), "#7d868f", 3 * s)
        il.line([(cx, cy - 18 * s), (cx + 14 * s, cy - 22 * s)], "#b9a58a", 1.4 * s, caps=False)
    elif kind == "lanes":
        for i, c in enumerate(["#7fb0d8", "#d8a07f", "#9fd87f"]):
            il.rect(cx - 15 * s, cy - 13 * s + i * 9 * s, 30 * s, 6 * s, c)
        il.poly([(cx + 4 * s, cy - 16 * s), (cx + 9 * s, cy - 16 * s), (cx - 2 * s, cy + 16 * s), (cx - 7 * s, cy + 16 * s)], ink)

def tag(il, x, y, w, h, item, hook_x):
    grp, k, name, badge, cond, prog, btn = item
    col = GAME.get(k, "#9a948a")
    # string from the hook to the eyelet
    ey = y + h / 2
    il.line([(hook_x, y - 6), (x + 10, ey)], "#d9cbb0", 1.4, caps=False)
    il.poly([(px + 3, py + 4) for px, py in tag_shape(x, y, w, h)], "#24120a")
    il.poly(tag_shape(x, y, w, h), C["paper"] if not prog else "#efe6d2")
    il.poly([(x + 14, y + h - 5), (x + w, y + h - 5), (x + w, y + h), (x + 14, y + h)], C["paper_lo"])
    il.ell(x + 10, ey, 6, 6, C["br"]); il.ell(x + 10, ey, 3, 3, C["wal_lo"])
    kind = {"st": "pick", "hw": "tag", "nl": "clock", "mo": "sign", "": "lanes"}[k]
    if name == "12 m grapple":
        kind = "hook"
    icon(il, kind, x + 46, y + h / 2, col)
    tx = x + 78
    il.text(tx, y + 14, name.upper(), 15, 2.3, C["ink"], track=.8)
    il.text(tx, y + 40, cond.upper(), 10, 1.5, C["ink2"], track=.6)
    if badge:
        bw = il.tw(badge, 10, 1) + 16
        bx, by = x + w - bw - 12, y + 10
        bc = C["red"] if badge == "NEW" else C["green"]
        il.rrect(bx, by, bw, 22, 4, bc)
        il.rrect(bx + 2, by + 2, bw - 4, 18, 3, light(bc, .1))
        il.text(bx + bw / 2, by + 6, badge, 10, 1.7, "#fff6ea", anchor="m", track=1)
    if prog:
        a, z, lab = prog
        lw = il.tw(lab.upper(), 10, .5)
        bw = w - (tx - x) - lw - 26
        by = y + h - 26
        il.rect(tx, by, bw, 9, C["paper_lo"])
        fw = max(2, bw * a / z)
        il.rect(tx, by, fw, 9, col if k else "#a39a8c")
        for xx in range(0, int(fw), 6):
            il.line([(tx + xx, by + 9), (tx + xx + 5, by)], dark(col if k else "#a39a8c", .2), 1, caps=False)
        il.text(tx + bw + 10, by, lab.upper(), 10, 1.5, C["ink"], track=.5)
    if btn:
        by = y + h - 32
        bw = il.tw(btn.upper(), 11, 1) + 24
        il.facet_box(tx, by, bw, 24, 3, C["br_hi"], C["br"], C["br_lo"], C["br_md"])
        il.text(tx + bw / 2, by + 7, btn.upper(), 11, 1.8, C["br_dk"], anchor="m", track=1)
        note = "USES 1 OF 2 SLOTS" if tx + bw + 12 + il.tw("USES 1 OF 2 SLOTS", 9, .5) < x + w - 8 else "1 OF 2 SLOTS"
        il.text(tx + bw + 12, by + 8, note, 9, 1.4, C["ink2"], track=.5)

def tag_board(il, x, y, w, h, title=True):
    il.facet_box(x, y, w, h, 8, C["wal_hi"], C["wal"], C["wal_lo"], C["wal_dk"], left=C["wal_md"])
    for i in range(7):
        yy = y + 20 + i * h / 7
        il.line([(x + 12, yy), (x + w - 12, yy + 6)], C["wal_md"], 1, caps=False)

def tags_column(il, x, y, w, items, tag_h=92, gap=10, hdr=26):
    cur = None
    for it in items:
        if it[0] != cur:
            cur = it[0]
            lab = "FROM YOUR PLAY" if cur == "play" else "FROM THE COMPUTER"
            lw = il.tw(lab, 11, 1.2) + 30
            il.plate(x + 34, y, lw, hdr, screws=False)
            il.text(x + 34 + lw / 2, y + 7, lab, 11, 1.8, C["br_dk"], anchor="m", track=1.2)
            y += hdr + 10
        hx_ = x + 14
        il.ell(hx_, y + 2, 5, 5, C["br_lo"]); il.ell(hx_ - 1, y + 1, 4, 4, C["br"])
        tag(il, x + 26, y + 6, w - 34, tag_h, it, hx_)
        y += tag_h + gap + 6
    return y

# ------------------------------------------------------------------ punch cards for saved builds
def punch_card(il, x, y, w, h, name, price, active=False):
    pts = [(x + 12, y), (x + w, y), (x + w, y + h), (x, y + h), (x, y + 12)]
    il.poly([(px + 2, py + 3) for px, py in pts], "#3a2418")
    il.poly(pts, C["paper"] if name != "Slow songs" else "#f1e3e0")
    import random
    rnd = random.Random(hash(name) % 1000)
    for col in range(int((w - 24) / 7)):
        for row in range(3):
            if rnd.random() > .55:
                il.rect(x + 14 + col * 7, y + 8 + row * 7, 3, 5, "#3a2418")
    il.text(x + 12, y + 34, name.upper(), 12, 1.9, C["ink"], track=.8)
    pc = C["red"] if price == "24K" else (C["green"] if price == "in use" else C["ink2"])
    il.text(x + 12, y + 54, price.upper(), 10, 1.6, pc, track=.8)
    if active:
        il.line([(x + w - 30, y + 54), (x + w - 22, y + 62), (x + w - 8, y + 44)], C["green"], 3)

def mug(il, x, y):
    il.ell(x + 46, y + 18, 13, 16, "#e9e3da"); il.ell(x + 46, y + 18, 7, 10, C["marble_hi"])
    il.rect(x, y, 46, 60, "#f7f3ee")
    il.rect(x + 30, y, 16, 60, "#ddd6cc")
    il.ell(x + 23, y, 23, 6, "#e9e3da"); il.ell(x + 23, y, 19, 4.5, "#5a3522")
    il.ell(x + 23, y + 26, 10, 3.5, C["br"]); il.ell(x + 23, y + 26, 7, 2, "#f7f3ee")
    for i in range(3):
        il.line(F.arc(x + 14 + i * 9, y - 20, 4, 10, -90, 90, p=2), "#fff3ea", 1.8)

# ------------------------------------------------------------------ desktop
ILFIT = {"hw": ["PRINTS 1.4×", "FASTER"], "nl": ["TOO FAST:", "THE BEAT", "STUTTERS"], "mo": ["GOD ROUTE", "OPEN"], "st": ["FAST SMELTS,", "SHORT NIGHTS"]}
VERDICT = {"+": "HELPS", "−": "HURTS", "±": "MIXED"}

def desktop():
    il = Ill(1440, 900)
    sky(il, 900)
    moon(il, 986, 44, 15)
    cloud(il, 960, 180, 260, 46, 3)
    cloud(il, -40, 760, 380, 70, 1)
    cloud(il, 1080, 800, 420, 80, 2)
    marble_desk(il, 790, 818)

    # ---- walnut cabinet
    cx0, cy0, cw, ch = 26, 238, 970, 568
    il.poly([(cx0 + 18, cy0 - 14), (cx0 + cw - 18, cy0 - 14), (cx0 + cw, cy0), (cx0, cy0)], C["wal_hi"])
    il.facet_box(cx0, cy0, cw, ch, 12, C["wal_md"], C["wal"], C["wal_lo"], C["wal_dk"], left=C["wal_md"])
    for i in range(9):
        yy = cy0 + 30 + i * 60
        il.line([(cx0 + 14, yy), (cx0 + cw * .4, yy + 8), (cx0 + cw - 14, yy + 2)], C["wal_md"], 1.2, caps=False)

    # ---- monitor on top, left
    mx, my, mw, mh = 44, 36, 286, 196
    il.poly([(mx + 10, my + mh), (mx + mw - 10, my + mh), (mx + mw - 30, my + mh + 12), (mx + 30, my + mh + 12)], C["en_lo"])
    il.facet_box(mx, my, mw, mh, 14, C["en_hi"], C["en"], C["en_lo"], C["en_md"])
    il.rrect(mx + 24, my + 22, mw - 48, mh - 64, 26, "#0b211e")
    il.rrect(mx + 28, my + 26, mw - 56, mh - 72, 22, C["glass"])
    il.rrect(mx + 34, my + 30, mw - 110, 16, 8, C["glass_hi"])
    for i, t in enumerate(["MOMENTUM", "PAUSED AT", "THE GAP."]):
        il.text(mx + 48, my + 44 + i * 26, t, 17, 2.4, C["phos"], track=1.2, glow=C["phos_glow"])
    il.rect(mx + 48 + il.tw("THE GAP.", 17, 1.2) + 8, my + 44 + 52, 10, 17, C["phos"])
    il.rect(mx + 48 + il.tw("THE GAP.", 17, 1.2) + 8, my + 44 + 52, 10, 17, C["phos_glow"], il.gd)
    il.plate(mx + 34, my + mh - 36, mw - 68, 24, screws=False)
    halo_x = mx + 54
    il.line(F.arc(halo_x, my + mh - 29, 9, 3, 0, 360, p=2), C["br_dk"], 1.8, caps=False)
    il.text(mx + 72, my + mh - 30, "GOD'S COMPUTER", 11, 1.8, C["br_dk"], track=1.2)

    # ---- cartridges standing in sockets on the cabinet's top
    cxs = [380, 530, 680, 830]
    for k, xx in zip(ORDER, cxs):
        ins = k == "mo"
        top = 96 if ins else 66
        il.poly([(xx - 8, cy0 - 14), (xx + 138, cy0 - 14), (xx + 132, cy0 - 4), (xx - 2, cy0 - 4)], C["wal_dk"])
        cartridge(il, xx, top, 130, cy0 - 10 - top, k)
        if ins:
            il.rect(xx - 10, cy0 - 18, 150, 8, C["br"])
            il.rect(xx - 10, cy0 - 18, 150, 3, C["br_hi"])
            il.rect(xx - 10, cy0 - 22, 150, 6, "#ffd36b", il.gd)

    # ---- row 1: counters under the monitor, plates under the cartridges
    ry = cy0 + 24
    il.plate(44, ry, 286, 92)
    odometer(il, 60, ry + 10, "342", dh=30, dw=20)
    il.text(136, ry + 14, "COMPLEXITY", 12, 1.9, C["br_dk"], track=1)
    il.text(136, ry + 31, "WHAT GOD WANTS", 9, 1.4, "#7a5418", track=.8)
    odometer(il, 60, ry + 50, "18,400", dh=30, dw=20)
    il.text(194, ry + 54, "CYCLES", 12, 1.9, C["br_dk"], track=1)
    il.text(194, ry + 71, "+62 A SECOND", 9, 1.4, "#7a5418", track=.8)
    for k, xx in zip(ORDER, cxs):
        il.plate(xx - 6, ry, 142, 92, screws=False)
        sign = FIT[k][0]
        lamp(il, xx + 14, ry + 18, sign)
        il.text(xx + 32, ry + 12, VERDICT[sign], 12, 2.1, C["br_dk"], track=1.4)
        il.line([(xx + 4, ry + 34), (xx + 126, ry + 34)], C["br_lo"], 1, caps=False)
        for j, ln in enumerate(ILFIT[k]):
            il.text(xx + 4, ry + 42 + j * 16, ln, 10, 1.6, "#6e4a12", track=.6)

    # ---- row 2: three dials
    dy = ry + 108
    for i, b in enumerate(BUILD):
        dial(il, 44 + i * 222, dy, 210, b, cursor=(b["key"] == "GRAVITY"))
    il.plate(44, dy + 362, 654, 24, screws=False)
    il.text(371, dy + 369, "COLORED ARCS: WHERE EACH GAME PLAYS BEST", 10, 1.7, C["br_dk"], anchor="m", track=1.2)

    # ---- recompile
    rx, rw = 716, 266
    il.plate(rx, dy, rw, 52)
    il.text(rx + rw / 2, dy + 17, "RECOMPILE", 17, 2.6, C["br_dk"], anchor="m", track=1.6)
    il.facet_box(rx, dy + 62, rw, 284, 6, C["en_hi"], C["en"], C["en_lo"], C["en_md"])
    odometer(il, rx + 22, dy + 80, "6,000", dh=40, dw=26)
    il.text(rx + 150, dy + 86, "CYCLES", 12, 1.9, C["ink"], track=1)
    il.text(rx + 150, dy + 104, "OF 18,400", 10, 1.6, C["ink2"], track=.8)
    il.text(rx + 22, dy + 146, "GRAVITY 1.0 → 0.7", 13, 2.1, C["ink"], track=1)
    il.text(rx + 22, dy + 170, "PAID WHEN YOU JUMP IN", 10, 1.6, C["ink2"], track=.9)
    mushroom(il, rx + 80, dy + 250, 46)
    il.text(rx + 80, dy + 316, "RESUME", 12, 2, C["ink"], anchor="m", track=1.4)
    toggle(il, rx + 206, dy + 262)
    il.text(rx + 206, dy + 290, "UNDO", 11, 1.8, C["ink"], anchor="m", track=1.2)

    # ---- saved builds: punch cards on the desk
    mug(il, 52, 826)
    il.poly([(150, 836), (318, 830), (320, 858), (152, 864)], C["paper"])
    il.poly([(150, 860), (320, 855), (320, 858), (152, 864)], C["paper_lo"])
    il.text(160, 839, "SAVED BUILDS", 11, 1.6, C["pencil"], track=1)
    for i, (n, p) in enumerate(SAVED):
        punch_card(il, 340 + i * 210, 806 + (i % 2) * 6, 190, 72, n, p, active=(i == 0))

    # ---- unlock tags on a walnut board
    bx, by, bw, bh = 1014, 22, 404, 772
    il.poly([(bx + 40, by + bh), (bx + 60, by + bh), (bx + 50, 812)], C["wal_dk"])
    il.poly([(bx + bw - 60, by + bh), (bx + bw - 40, by + bh), (bx + bw - 50, 812)], C["wal_dk"])
    tag_board(il, bx, by, bw, bh)
    il.plate(bx + 24, by + 18, bw - 48, 38)
    il.text(bx + bw / 2, by + 28, "UNLOCKS", 18, 2.8, C["br_dk"], anchor="m", track=2)
    tags_column(il, bx + 14, by + 70, bw - 24, UNLOCKS, tag_h=94, gap=4, hdr=26)
    return il

# ------------------------------------------------------------------ phone (390 x 844, drawn at 2x)
PH_FIT = {"hw": "PRINTS 1.4× FASTER", "nl": "BEAT STUTTERS", "mo": "GOD ROUTE OPEN", "st": "FAST SMELTS, SHORT NIGHTS"}
PH_NAME = {"hw": ["HELLO", "WORLD"], "nl": ["NUMBER", "LINE"], "mo": ["MOMENTUM"], "st": ["STRATA"]}

def phone_body(il):
    sky(il, il.H)
    il.rrect(6, 6, il.W - 12, il.H - 12, 22, C["wal_dk"])
    il.rrect(8, 8, il.W - 16, il.H - 16, 20, C["wal"])
    il.poly([(30, 8), (il.W - 30, 8), (il.W - 34, 14), (34, 14)], C["wal_hi"])
    for i in range(14):
        yy = 40 + i * 58
        il.line([(14, yy), (il.W * .45, yy + 6), (il.W - 14, yy + 1)], C["wal_md"], 1, caps=False)

def phone_top(il, y=14):
    x, w = 16, il.W - 32
    il.plate(x, y, w, 54, screws=False)
    il.line(F.arc(x + 20, y + 20, 9, 3, 0, 360, p=2), C["br_dk"], 1.8, caps=False)
    il.text(x + 36, y + 11, "GOD'S", 12, 2, C["br_dk"], track=1.2)
    il.text(x + 36, y + 29, "COMPUTER", 12, 2, C["br_dk"], track=1.2)
    ox = x + w - 196
    odometer(il, ox, y + 5, "342", dh=17, dw=13)
    il.text(ox + 52, y + 9, "COMPLEXITY", 9, 1.6, C["br_dk"], track=.8)
    odometer(il, ox, y + 29, "18,400", dh=17, dw=13)
    il.text(ox + 92, y + 33, "CYCLES", 9, 1.6, C["br_dk"], track=.8)
    il.text(ox + 92, y + 45, "+62/S", 7, 1.2, "#7a5418", track=.8)
    return y + 54

def phone_nav(il, on):
    y, h = il.H - 50, 34
    x, w = 16, il.W - 32
    half = (w - 8) / 2
    for i, (lab, extra) in enumerate([("COMPUTER", ""), ("UNLOCKS", "1 NEW")]):
        kx = x + i * (half + 8)
        pressed = (i == 0) == (on == "c")
        if pressed:
            il.facet_box(kx, y + 2, half, h - 2, 4, C["en_lo"], C["en_md"], C["en_hi"], C["en_lo"])
        else:
            il.rect(kx + 2, y + 4, half, h, "#24120a")
            il.facet_box(kx, y, half, h, 4, C["en_hi"], C["en"], C["en_lo"], C["en_md"])
        tw = il.tw(lab, 11, 1.2) + (il.tw(extra, 8, .8) + 16 if extra else 0)
        tx = kx + (half - tw) / 2 + (6 if pressed else 0)
        ty = y + 12 + (2 if pressed else 0)
        il.text(tx, ty, lab, 11, 1.9, C["ink"], track=1.2)
        if extra:
            ex = tx + il.tw(lab, 11, 1.2) + 8
            ew = il.tw(extra, 8, .8) + 10
            il.rrect(ex, ty - 2, ew, 15, 3, C["red"])
            il.text(ex + ew / 2, ty + 1.5, extra, 8, 1.4, "#fff6ea", anchor="m", track=.8)
        if pressed:
            il.ell(kx + 14, y + h / 2 + 1, 4, 4, "#6dff8e")
            il.ell(kx + 14, y + h / 2 + 1, 6, 6, "#1c6a2c", il.gd)

def slider(il, x, y, w, b, cursor=False):
    lo, hi = b["lo"], b["hi"]
    # header: engraved name on the walnut, nixies on the right
    il.text(x + 2, y + 6, b["name"].upper(), 12, 2.1, C["en"], track=1.2)
    t = b["shown"]
    nt = len(t.replace(".", ""))
    nw = nt * 14 + (nt - 1) * 3 + t.count(".") * 11
    nixies(il, x + w - nw, y, t, tw=14, th=24)
    if "was" in b:
        il.text(x + 106, y + 8, "WAS 1.0", 9, 1.6, "#ffc4ad", track=.8)
    top = y + 28
    lanes = b["lanes"]
    fh = 31 + len(lanes) * 7
    il.facet_box(x, top, w, fh, 4, C["en_hi"], C["en"], C["en_lo"], C["en_md"])
    x0, x1 = x + 18, x + w - 18
    X = lambda v: x0 + (v - lo) / (hi - lo) * (x1 - x0)
    for v, lab in b["labels"]:
        il.text(X(v), top + 6, lab, 8, 1.4, C["ink2"], anchor="m", track=.3)
    for i in range(17):
        xx = x0 + (x1 - x0) * i / 16
        il.line([(xx, top + 16 - (2 if i % 4 == 0 else 0)), (xx, top + 19)], C["ink2"], 1.2 if i % 4 == 0 else .8, caps=False)
    il.rrect(x0 - 6, top + 20, x1 - x0 + 12, 6, 3, "#3a2418")
    for i, (k, ideal, wd) in enumerate(lanes):
        ly = top + 29 + i * 7
        col = GAME[k]
        il.rect(x0, ly, x1 - x0, 5, C["en_md"])
        a, z = max(lo, ideal - wd), min(hi, ideal + wd)
        il.rect(X(a), ly, X(z) - X(a), 5, mix(col, "#ffffff", .1))
        il.rect(X(ideal) - 1, ly - 1, 2, 7, dark(col, .45))
    if "was" in b:
        wx = X(b["was"])
        for yy in range(0, int(fh - 24), 6):
            il.line([(wx, top + 18 + yy), (wx, top + 21 + yy)], C["red"], 1.6, caps=False)
    vx = X(b["v"])
    il.line([(vx, top + 24), (vx, top + fh - 4)], C["ink"], 1.6, caps=False)
    il.rrect(vx - 5, top + 15, 10, 16, 3, C["br_lo"])
    bakelite_knob(il, vx, top + 15, 10)
    if cursor:
        hand(il, vx + 4, top + 16, .72)
    return top + fh

def phone():
    il = Ill(390, 844)
    phone_body(il)
    y = phone_top(il) + 8
    # screen
    il.facet_box(16, y, 358, 42, 6, C["en_hi"], C["en"], C["en_lo"], C["en_md"])
    il.rrect(24, y + 7, 342, 28, 9, C["glass"])
    il.rrect(30, y + 10, 140, 6, 3, C["glass_hi"])
    t = "MOMENTUM PAUSED AT THE GAP."
    il.text(36, y + 15, t, 11, 1.8, C["phos"], track=.9, glow=C["phos_glow"])
    il.rect(36 + il.tw(t, 11, .9) + 5, y + 15, 7, 11, C["phos"])
    y += 50
    # cartridge bay
    bh = 196
    il.facet_box(16, y, 358, bh, 6, C["wal_dk"], "#3a1d10", C["wal_hi"], C["wal_md"], left=C["wal_dk"])
    sw = 346 / 4
    for i, k in enumerate(ORDER):
        sx = 22 + i * sw
        ins = k == "mo"
        cw, chh = 66, 92
        cx = sx + (sw - cw) / 2
        cy = y + 8 + (10 if ins else 0)
        cartridge(il, cx, cy, cw, chh - (10 if ins else 0), k, name=False)
        il.rect(cx - 4, y + 100, cw + 8, 5, C["br"] if ins else "#24100a")
        if ins:
            il.rect(cx - 4, y + 98, cw + 8, 6, "#ffd36b", il.gd)
        for j, ln in enumerate(PH_NAME[k]):
            il.text(sx + sw / 2, y + 112 + j * 12, ln, 9, 1.6, C["en"], anchor="m", track=.8)
        ny = y + 112 + len(PH_NAME[k]) * 12 + 4
        sign = FIT[k][0]
        lamp(il, sx + 14, ny + 6, sign, r=5)
        il.text(sx + 24, ny + 2, VERDICT[sign], 8, 1.5, C["en_hi"], track=.8)
        for j, ln in enumerate(F.wrap(PH_FIT[k], 7.5, sw - 10, .5)[:4]):
            il.text(sx + 5, ny + 17 + j * 11, ln, 7.5, 1.25, C["en_lo"], track=.5)
    y += bh + 8
    # the build: three slide rules
    il.facet_box(16, y, 358, 300, 6, C["wal_hi"], C["wal_md"], C["wal_lo"], C["wal_dk"])
    yy = y + 10
    for b in BUILD:
        yy = slider(il, 26, yy, 338, b, cursor=(b["key"] == "GRAVITY")) + 9
    il.text(195, yy + 1, "COLORED BARS: WHERE EACH GAME PLAYS BEST", 7, 1.2, C["en_md"], anchor="m", track=.8)
    y += 308
    # recompile
    rh = 104
    il.facet_box(16, y, 358, rh, 5, C["en_hi"], C["en"], C["en_lo"], C["en_md"])
    il.text(28, y + 11, "RECOMPILE", 13, 2.2, C["ink"], track=1.4)
    odometer(il, 28, y + 32, "6,000", dh=22, dw=16)
    il.text(120, y + 36, "CYCLES", 9, 1.6, C["ink"], track=.8)
    il.text(120, y + 49, "OF 18,400", 8, 1.4, C["ink2"], track=.6)
    il.text(28, y + 70, "GRAVITY 1.0 → 0.7", 10, 1.7, C["ink"], track=.8)
    il.text(28, y + 86, "PAID WHEN YOU JUMP IN", 8, 1.4, C["ink2"], track=.8)
    mushroom(il, 258, y + 44, 26)
    il.text(258, y + 90, "RESUME", 9, 1.6, C["ink"], anchor="m", track=1.2)
    toggle(il, 340, y + 56)
    il.text(340, y + 80, "UNDO", 8, 1.4, C["ink"], anchor="m", track=1)
    y += rh + 8
    # saved builds
    il.text(20, y + 8, "SAVED", 8, 1.4, C["en_md"], track=1)
    il.text(20, y + 21, "BUILDS", 8, 1.4, C["en_md"], track=1)
    for i, (n, pr) in enumerate(SAVED):
        small_card(il, 78 + i * 100, y, 94, 40, n, pr, active=(i == 0))
    phone_nav(il, "c")
    return il

def small_card(il, x, y, w, h, name, price, active=False):
    pts = [(x + 8, y), (x + w, y), (x + w, y + h), (x, y + h), (x, y + 8)]
    il.poly([(px + 2, py + 2) for px, py in pts], "#24100a")
    il.poly(pts, C["paper"] if name != "Slow songs" else "#f1e3e0")
    import random
    rnd = random.Random(len(name) * 7)
    for c in range(int((w - 16) / 5)):
        if rnd.random() > .5:
            il.rect(x + 10 + c * 5, y + 5, 2, 4, "#3a2418")
    il.text(x + 7, y + 14, name.upper(), 8, 1.4, C["ink"], track=.6)
    pc = C["red"] if price == "24K" else (C["green"] if price == "in use" else C["ink2"])
    il.text(x + 7, y + 27, price.upper(), 7, 1.2, pc, track=.6)
    if active:
        il.line([(x + w - 18, y + 30), (x + w - 13, y + 35), (x + w - 5, y + 25)], C["green"], 2)

def phone_unlocks():
    il = Ill(390, 844)
    phone_body(il)
    y = phone_top(il) + 8
    bx, bw, bh = 16, 358, il.H - 58 - y - 8
    tag_board(il, bx, y, bw, bh)
    il.plate(bx + 20, y + 12, bw - 40, 34)
    il.text(bx + bw / 2, y + 21, "UNLOCKS", 16, 2.6, C["br_dk"], anchor="m", track=2)
    tags_column(il, bx + 4, y + 58, bw - 8, UNLOCKS, tag_h=86, gap=2, hdr=24)
    phone_nav(il, "u")
    return il

if __name__ == "__main__":
    import sys
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    desktop().finish().save(out + "/il-desktop.png")
    phone().finish(780, 1688).save(out + "/il-phone.png")
    phone_unlocks().finish(780, 1688).save(out + "/il-phone-unlocks.png")
    print("ok")
