"""Pixel-art God's Computer: a cream console on God's desk, up in the sky."""
import math
from pixlib import *
from content import *

P = dict(
    ink="#2e241b", ink2="#4a3c2c",
    cream_hi="#fff8e6", cream="#efe3c4", cream_md="#ddcca4", cream_lo="#bfa97f", cream_dk="#8c7656",
    deck="#e3d3ad", deck_hi="#f6ead0", deck_lo="#b9a47c",
    pit="#2a241e", pit2="#352e26", pit_hi="#4a4136", pit_lo="#1a1612",
    vfd_bg="#0e1d1c", vfd_on="#7ff5dc", vfd_off="#152c29", vfd_glow="#2f6b62",
    led_g="#7dff9a", led_r="#ff5a4f", led_a="#ffc94a", led_off="#5a4c3a",
    gold="#f6c453", gold_lo="#b8862e",
    wood_hi="#b67a4e", wood="#93603b", wood_lo="#6f442a", wood_dk="#4a2b1a",
    cork="#c99d64", cork_lo="#b0854f", cork_hi="#dcb47c",
    paper="#fffaf0", paper_lo="#e6dcc6", paper_dk="#c8bba0", paper_lock="#ece5d4",
    sky=["#3a4c9c", "#5068b8", "#7487d0", "#9fa6e0", "#c9bfe8", "#f0cfc8", "#f7dcc4"],
    cloud="#fffaf3", cloud_md="#e6def2", cloud_lo="#c4bfe0",
    red="#e0463c", red_hi="#ff8a6e", red_lo="#9e2a24",
)

def shade(c, k):
    return mix(c, "#2a1f3d", k) if k > 0 else mix(c, "#fff6d8", -k)

# ------------------------------------------------------------------ sky and desk
def cloud(cv, x, y, w, seed=0):
    """A puffy pixel cloud made of overlapping discs, lit from the top."""
    bumps = []
    n = max(3, w // 10)
    for i in range(n):
        bx = x + int((i + .5) * w / n)
        r = 5 + ((i * 7 + seed * 3) % 5) + (3 if 0 < i < n - 1 else 0)
        bumps.append((bx, y - r // 2, r))
    for bx, by, r in bumps:
        cv.disc(bx, by + 2, r, P["cloud_lo"])
    for bx, by, r in bumps:
        cv.disc(bx, by + 1, r, P["cloud_md"])
    for bx, by, r in bumps:
        cv.disc(bx, by, r - 1, P["cloud"])
    cv.rect(x, y, w, 4, P["cloud_md"])
    cv.rect(x, y + 4, w, 2, P["cloud_lo"])

def sky(cv, h):
    cv.vgrad(0, 0, cv.w, h, P["sky"])
    # a few stars up high
    for i in range(60):
        x, y = (i * 97 + 13) % cv.w, (i * 53 + 7) % max(1, int(h * .35))
        cv.px(x, y, "#c9d2ff" if i % 3 else "#ffffff")

def desk(cv, top, front):
    cv.rect(0, top, cv.w, front - top, P["wood"])
    for y in range(top, front):
        if (y - top) % 6 == 0:
            cv.hline(0, y, cv.w, P["wood_lo"])
    for i in range(40):
        x, y = (i * 61 + 5) % cv.w, top + 2 + (i * 7) % max(1, front - top - 3)
        cv.hline(x, y, 6 + i % 9, P["wood_hi"])
    cv.hline(0, top, cv.w, P["wood_hi"])
    cv.rect(0, front, cv.w, cv.h - front, P["wood_lo"])
    cv.hline(0, front, cv.w, P["wood_dk"])
    cv.hline(0, front + 1, cv.w, P["wood_hi"])

# ------------------------------------------------------------------ label art for each cartridge
def art_hw(w, h):
    a = Canvas(w, h, "#f6faf4")
    for y in range(0, h, 8):
        a.rect(0, y, w, 4, "#d6ead1")
    for y in range(2, h, 5):
        a.px(1, y, "#a9bfa5"); a.px(w - 2, y, "#a9bfa5")
    lines = ["HELLO, WORLD!", "HELLO, WORLD!", "HELLO, WORLD!", "HELLO, WO"]
    for i, t in enumerate(lines):
        a.text(4, 3 + i * 7, t[: max(1, (w - 6) // 4)], "#2d4a2d", TINY)
    tw = text_width("HELLO, WO", TINY)
    a.rect(5 + tw, 3 + 3 * 7, 3, 5, "#2d4a2d")
    return a

def art_nl(w, h):
    a = Canvas(w, h, "#f2efe6")
    cy = h - 5
    a.hline(2, cy, w - 4, "#111111")
    u = (w - 8) // 6
    for b in range(7):
        x = 5 + b * u
        a.vline(x, cy - (3 if b == 0 else 1), 5 if b == 0 else 3, "#e0241b" if b == 0 else "#111111")
    a.frame(2, cy - 12, 7, 10, "#e0241b")
    for b, n in [(1, "1"), (2.6, "3"), (4.4, "4")]:
        x = 5 + int(b * u)
        a.text(x - 2, cy - 11, n, "#111111")
    a.text(3, 2, "37", "#111111")
    a.text(w - 3 - text_width("★5", TINY), 3, "★5", "#e0241b", TINY)
    return a

def art_mo(w, h):
    a = Canvas(w, h, "#f4e1ca")
    a.rect(0, int(h * .45), w, h, "#e8c2a1")
    for x in range(w):
        y = int(h * .42 + 3 * math.sin(x * .35) + 2 * math.sin(x * .9))
        a.vline(x, y, h, "#e8c2a1")
    for x in range(w):
        y = int(h * .6 + 2 * math.sin(x * .5 + 1) + 2 * math.sin(x * 1.3))
        a.vline(x, y, h, "#c98b66")
    g = "#2c1b16"
    a.rect(0, h - 8, int(w * .38), 8, g)
    a.rect(int(w * .66), h - 11, w, 11, g)
    # the jump: an orange arc over the gap
    for i in range(22):
        t = i / 21
        x = int(w * .3 + t * w * .42)
        y = int(h - 10 - 16 * 4 * t * (1 - t))
        a.px(x, y, "#d9541f")
    rx, ry = int(w * .72), h - 11
    a.sprite(rx - 2, ry - 8, [".##.", ".##.", "####", "#.##", ".##.", "#..#", "#..#", "#..."], {"#": "#140c0a"})
    # sign on the far ledge
    a.rect(w - 14, h - 19, 12, 5, "#d9541f")
    a.vline(w - 8, h - 14, 3, g)
    return a

def art_st(w, h):
    a = Canvas(w, h, "#2a3550")
    a.rect(0, 0, w, 5, "#3a3f63"); a.rect(0, 5, w, 4, "#8a5a5a")
    T = 3
    def hsh(x, y):
        v = (x * 73856093) ^ (y * 19349663) ^ 0x5bd1e995
        v = (v ^ (v >> 13)) * 1274126177 & 0xffffffff
        return (v & 0xffff) / 0xffff
    cols, rows = w // T + 1, h // T + 1
    for c in range(cols):
        top = 3 + (1 if hsh(c, 1) > .7 else 0)
        for r in range(rows):
            if r < top:
                continue
            d = r - top
            cave = 5 <= r <= 7 and 3 <= c <= 11
            if d == 0:
                col = "#5c9e3a"
            elif d < 2:
                col = "#7a5332" if hsh(c, r) > .2 else "#6a4729"
            else:
                col = "#5a5a60" if hsh(c, r) > .3 else "#4b4b52"
            if cave:
                col = "#17161b"
                dd = math.hypot(c - 7, r - 6)
                if dd < 4:
                    col = ["#5a4626", "#45361f", "#33291a", "#241e15"][int(dd)]
            elif d >= 2 and hsh(c * 3, r * 7) > .9:
                col = "#d8b48a"
            if not cave and r > 8 and hsh(c * 5, r * 11) > .95:
                col = "#6ee0e8"
            a.rect(c * T, r * T, T, T, col)
    a.rect(7 * T + 1, 6 * T - 2, 1, 4, "#8a6a3a"); a.rect(7 * T, 6 * T - 3, 3, 2, "#ffcf5a")
    a.rect(5 * T, 6 * T - 1, 2, 2, "#e8c9a0"); a.rect(5 * T, 6 * T + 1, 2, 3, "#2f6fb0")
    return a

ART = {"hw": art_hw, "nl": art_nl, "mo": art_mo, "st": art_st}

# ------------------------------------------------------------------ pieces of the machine
def cartridge(cv, x, y, k, w=58, h=66, label_h=34, name=True, inserted=False, small=False):
    col = GAME[k]
    edge, lo, md, hi = shade(col, .72), shade(col, .32), col, shade(col, -.35)
    cv.rrect(x, y, w, h, edge)
    cv.rect(x + 1, y + 1, w - 2, h - 2, md)
    cv.vline(x + 1, y + 1, h - 2, hi)
    cv.rect(x + w - 3, y + 1, 2, h - 2, lo)
    # grip ridges along the top
    for i in range(3):
        cv.hline(x + 4, y + 2 + i * 2, w - 8, lo)
    lx, ly = x + 4, y + 8
    lw = w - 8
    cv.rect(lx, ly, lw, label_h, edge)
    art = ART[k](lw - 2, label_h - 2)
    cv.blit(lx + 1, ly + 1, art)
    if name:
        t = NAMES[k].upper().replace(",", "")
        cv.ctext(x + w // 2, ly + label_h + 3, t, edge, TINY)
    # connector edge
    if not inserted:
        cv.rect(x + 3, y + h - 6, w - 6, 5, lo)
        for i in range(x + 5, x + w - 5, 3):
            cv.vline(i, y + h - 5, 3, shade(col, .5))

def led(cv, x, y, sign):
    c = {"+": P["led_g"], "−": P["led_r"], "±": P["led_a"]}[sign]
    cv.rect(x - 1, y, 5, 3, shade(c, .55)); cv.rect(x, y - 1, 3, 5, shade(c, .55))
    cv.rect(x, y, 3, 3, c)
    cv.px(x, y, mix(c, "#ffffff", .6))

def keycap(cv, x, y, t, font=TINY, face=None, w=None):
    face = face or P["cream_hi"]
    tw = text_width(t, font)
    w = w or tw + 8
    hh = font["rows"] + 6 if font is TINY else 13
    cv.rrect(x, y, w, hh + 1, P["ink"])
    cv.rect(x + 1, y + 1, w - 2, hh - 2, face)
    cv.hline(x + 1, y + hh - 1, w - 2, P["cream_lo"])
    cv.hline(x + 1, y + hh, w - 2, P["ink2"])
    cv.ctext(x + w // 2, y + 3, t, P["ink"], font)
    return w

def odometer(cv, x, y, digits, w_each=7):
    """Mechanical counter drums with white digits."""
    n = len(digits)
    W = n * w_each + 3
    cv.rect(x, y, W, 13, P["pit_lo"])
    cv.rect(x + 1, y + 1, W - 2, 11, "#141210")
    for i, ch in enumerate(digits):
        dx = x + 2 + i * w_each
        if ch == ",":
            cv.px(dx + 2, y + 9, P["cream_md"]); cv.px(dx + 1, y + 10, P["cream_md"])
            continue
        cv.rect(dx, y + 1, w_each - 1, 11, "#24201c")
        cv.hline(dx, y + 1, w_each - 1, "#3b342c")
        cv.hline(dx, y + 11, w_each - 1, "#0d0b0a")
        cv.text(dx + (w_each - 1 - text_width(ch)) // 2, y + 3, ch, P["cream_hi"])
    return W

def halo_logo(cv, x, y):
    """A little monitor wearing a halo: the machine's maker's mark."""
    cv.sprite(x + 1, y - 1, [".#########.", "#.........#", ".#########."], {"#": P["gold"]})
    cv.sprite(x + 2, y + 2, [".#######."], {"#": P["gold_lo"]})
    cv.rect(x - 1, y + 5, 15, 10, P["gold"])
    cv.rect(x + 1, y + 7, 11, 6, P["ink"])
    cv.hline(x + 2, y + 9, 4, P["vfd_on"])
    cv.hline(x + 2, y + 11, 2, P["vfd_on"])
    cv.rect(x + 4, y + 15, 5, 2, P["gold_lo"])
    cv.hline(x + 2, y + 17, 9, P["gold_lo"])

def fader(cv, x, y, b, w=66, track=64, cursor=False):
    """A vertical fader with a 7-segment readout and a coloured band per game."""
    lo, hi = b["lo"], b["hi"]
    ty0, ty1 = y + 18, y + 18 + track
    Y = lambda v: int(round(ty1 - (v - lo) / (hi - lo) * (ty1 - ty0)))
    cv.text(x + 3, y + 3, b["name"], P["ink"])
    # readout
    t = b["shown"]
    tw = sum(1 if c == "." else (5 if c == "+" else 6) for c in t) - 2
    rw = tw + 6
    cv.rect(x + w - rw - 1, y + 1, rw, 12, P["ink"])
    cv.rect(x + w - rw, y + 2, rw - 2, 10, P["vfd_bg"])
    seg_text(cv, x + w - rw + 2, y + 3, t, P["vfd_on"], P["vfd_off"], w=4, h=7)
    # scale labels and ticks
    for v, lab in b["labels"]:
        yy = Y(v)
        cv.rtext(x + 11, yy - 2, lab, P["cream_dk"], TINY)
        cv.hline(x + 13, yy, 3, P["cream_dk"])
    for i in range(9):
        v = lo + (hi - lo) * i / 8
        cv.px(x + 14, Y(v), P["cream_lo"])
    # the slot
    sx = x + 20
    cv.rect(sx - 1, ty0 - 2, 4, ty1 - ty0 + 5, P["deck_lo"])
    cv.rect(sx, ty0 - 1, 2, ty1 - ty0 + 3, P["pit_lo"])
    # lanes
    lx0 = x + 30
    for i, (k, ideal, wd) in enumerate(b["lanes"]):
        lx = lx0 + i * 6
        col = GAME[k]
        cv.rect(lx, ty0 - 1, 5, ty1 - ty0 + 3, P["pit"])
        a, z = max(lo, ideal - wd), min(hi, ideal + wd)
        cv.rect(lx + 1, Y(z), 3, Y(a) - Y(z) + 1, shade(col, .45))
        cv.rect(lx + 1, Y(z), 1, Y(a) - Y(z) + 1, shade(col, .2))
        cv.rect(lx, Y(ideal), 5, 1, mix(col, "#ffffff", .35))
        # a tiny cartridge above each lane says which game it is
        cv.rect(lx, ty0 - 7, 5, 5, shade(col, .6))
        cv.rect(lx + 1, ty0 - 6, 3, 3, col)
        fl = b.get("flag")
        if fl and fl[0] == k:
            fy = Y(fl[1])
            for yy in range(fy, ty1 + 2, 2):
                cv.px(lx + 2, yy, P["gold"])
            cv.sprite(lx + 6, fy - 4, ["#...", "###.", "####", "###.", "#...", "#..."], {"#": P["gold_lo"]})
            cv.sprite(lx + 7, fy - 3, ["##", "###", "##"], {"#": P["gold"]})
    # value line across the lanes
    vy = Y(b["v"])
    le = lx0 + len(b["lanes"]) * 6 - 1
    cv.hline(sx + 2, vy, le - sx - 1, P["ink"])
    cv.px(le + 1, vy, P["ink"]); cv.px(le + 2, vy, P["ink"])
    # where it was before this change
    if "was" in b:
        wy = Y(b["was"])
        for xx in range(sx - 6, le + 3, 2):
            cv.px(xx, wy, P["red_lo"])
        cv.text(le + 4, wy - 2, "was", P["red_lo"], TINY) if False else None
    # the cap
    cy = vy
    cv.rrect(sx - 6, cy - 4, 14, 9, P["ink"])
    cv.rect(sx - 5, cy - 3, 12, 7, "#3d362e")
    cv.hline(sx - 5, cy - 3, 12, "#6b6052")
    cv.hline(sx - 4, cy, 10, P["cream_hi"])
    cv.hline(sx - 5, cy + 3, 12, "#231f1b")
    if cursor:
        hand(cv, sx + 2, cy + 1)
    return Y

HAND = ["...##.....", "..#..#....", "..#..#....", "..#..###..", "..#..#..##", "###..#..#.#", "#.#.....#.#",
        "#.......#.#", "#.........#", ".#........#", "..#......#.", "...#.....#.", "...######.."]

def hand(cv, x, y):
    pal = {"#": P["ink"]}
    for ry, row in enumerate(HAND):
        inside = False
        for rx, ch in enumerate(row):
            pass
    # fill: draw white body then outline
    body = []
    for ry, row in enumerate(HAND):
        xs = [i for i, c in enumerate(row) if c == "#"]
        if len(xs) >= 2:
            for xx in range(xs[0] + 1, xs[-1]):
                cv.px(x + xx, y + ry, "#ffffff")
    cv.sprite(x, y, HAND, pal)

# ------------------------------------------------------------------ icons for the unlock cards (16x16)
ICONS = {
    "pick": ["................", ".....######.....", "...##......##...", "..#....##....#..", ".......##.......",
             ".......##.......", ".......##.......", ".......##.......", "....cccccccc....", "....c.c..c.c....",
             "...ccccccccccc..", "....c.c..c.c....", "....cccccccc....", ".......##.......", ".......##.......", "................"],
    "tag": ["................", ".......oooooooo.", "......o#######o.", ".....o########o.", "....o####oo###o.",
            "...o#####oo###o.", "..o###########o.", ".o###########o..", "o##o#o#o#o##o...", "o###########o...",
            ".o#########o....", "..o#######o.....", "...o#####o......", "....ooooo.......", "................", "................"],
    "coin": ["................", ".....oooooo.....", "...oo######oo...", "..o##########o..", "..o###o##o###o..",
             ".o####o##o####o.", ".o##oooooooo##o.", ".o####o##o####o.", ".o##oooooooo##o.", ".o####o##o####o.",
             "..o###o##o###o..", "..o##########o..", "...oo######oo...", ".....oooooo.....", "................", "................"],
    "clock": ["................", ".....oooooo.....", "...oo######oo...", "..o#####o####o..", "..o#####o####o..",
              ".o######o#####o.", ".o######o#####o.", ".o######oooo##o.", ".o############o.", ".o############o.",
              "..o##########o..", "..o##########o..", "...oo######oo...", ".....oooooo.....", "................", "................"],
    "sign": ["................", "..oooooooooooo..", "..o##########o..", "..o#o##o#o#o#o..", "..o#oo#o#o#o#o..",
             "..o#o##o#o#o#o..", "..o##########o..", "..oooooooooooo..", ".......oo.......", ".......oo.......",
             ".......oo.......", ".......oo.......", ".......oo.......", ".....oooooo.....", "................", "................"],
    "hook": ["........o.......", "........o.......", "........o.......", ".......ooo......", "......o#o#o.....",
             ".......ooo......", ".......o.o......", "..o....o.o....o.", "..oo...o.o...oo.", "...oo..o.o..oo..",
             "....oo.o.o.oo...", ".....ooo.ooo....", "......ooooo.....", ".......ooo......", "................", "................"],
    "sword": ["..............oo", ".............o#o", "............o#o.", "...........o#o..", "..........o#o...",
              ".........o#o....", "..o.....o#o.....", "...o...o#o......", "....o.o#o.......", ".....o#o........",
              "....o.oo........", "...o...o........", "..ooo...........", ".ooo............", ".oo.............", "................"],
}

def icon(cv, x, y, name, col):
    pal = {"o": P["ink"], "#": col, "c": shade(col, .4)}
    if name == "tag":
        pts = [(0, 8), (5, 2), (16, 2), (16, 14), (5, 14)]
        cv.poly([(x + a, y + b) for a, b in pts], P["ink"])
        cv.poly([(x + a, y + b) for a, b in [(2, 8), (6, 3), (15, 3), (15, 13), (6, 13)]], col)
        cv.hline(x + 6, y + 3, 9, mix(col, "#ffffff", .4))
        cv.disc(x + 6, y + 8, 1, P["ink"])
        cv.text(x + 9, y + 6, "%", P["ink"], TINY)
        return
    if name == "pick2":
        cv.line(x + 3, y + 14, x + 9, y + 4, P["ink"]); cv.line(x + 4, y + 14, x + 10, y + 4, "#9a6a3a")
        cv.line(x + 2, y + 14, x + 8, y + 4, P["ink"])
        cv.sprite(x, y, ["...oooooooooo...", ".oo##########oo.", "o###oooooooo###o", "o#oo........oo#o", "oo............oo"],
                  {"o": P["ink"], "#": "#c9ccd2"})
        cv.sprite(x + 9, y + 9, ["ooooo", "o###o", "o#c#o", "o###o", "ooooo"], {"o": P["ink"], "#": col, "c": "#ffffff"})
        return
    if name == "pick":
        pal = {"#": "#8a6a3a", ".": None, "c": "#6ee0e8"}
        pal = {k: v for k, v in pal.items() if v}
        rows = ICONS["pick"]
        cv.sprite(x, y, rows, pal)
        cv.sprite(x, y, ["................", ".....######.....", "...##......##...", "..#..........#.."],
                  {"#": "#9aa3ad"})
        return
    cv.sprite(x, y, ICONS[name], pal)

# ------------------------------------------------------------------ corkboard of unlocks
def pin(cv, x, y, col):
    cv.disc(x, y, 2, shade(col, .45))
    cv.rect(x - 1, y - 1, 2, 2, col)
    cv.px(x - 1, y - 1, mix(col, "#ffffff", .6))

def card(cv, x, y, w, h, item, tall=False):
    grp, k, name, badge, cond, prog, btn = item
    col = GAME.get(k, "#9a948a")
    locked = prog is not None
    face = P["paper_lock"] if locked else P["paper"]
    cv.rect(x + 1, y + 1, w, h, P["cork_lo"])
    cv.rect(x, y, w, h, face)
    cv.hline(x, y + h - 1, w, P["paper_lo"])
    if badge == "NEW":
        cv.frame(x - 1, y - 1, w + 2, h + 2, P["gold"])
        cv.frame(x - 2, y - 2, w + 4, h + 4, shade(P["gold"], .3))
    pin(cv, x + w // 2, y - 1, col)
    ic = {"st": "pick2", "hw": "tag", "nl": "clock", "mo": "sign", "": "sword"}[k]
    if name == "12 m grapple":
        ic = "hook"
    icon(cv, x + 3, y + (h - 16) // 2 + (1 if tall else 0), ic, col)
    tx = x + 22
    cv.text(tx, y + 3, name, P["ink"] if not locked else P["ink2"])
    if badge:
        bw = text_width(badge, TINY) + 4
        bx = x + w - bw - 3
        cv.rect(bx, y + 3, bw, 8, P["red"] if badge == "NEW" else "#4f8a4a")
        cv.text(bx + 2, y + 5, badge, P["paper"], TINY)
    cv.text(tx, y + 14, cond.upper(), P["cream_dk"], TINY)
    if prog:
        a, z, lab = prog
        bw = w - 26 - text_width(lab.upper(), TINY) - 4
        cv.rect(tx, y + 21, bw, 4, P["paper_dk"])
        cv.rect(tx, y + 21, max(1, int(bw * a / z)), 4, col if k else "#9a948a")
        cv.hline(tx, y + 21, max(1, int(bw * a / z)), mix(col if k else "#9a948a", "#ffffff", .4))
        cv.text(tx + bw + 3, y + 20, lab.upper(), P["ink2"], TINY)
    if btn:
        keycap(cv, tx, y + 22, btn.upper(), face=P["gold"])
        cv.text(tx + text_width(btn.upper(), TINY) + 12, y + 24, "1 OF 2 SLOTS", P["cream_dk"], TINY)

def corkboard(cv, x, y, w, h, legs_to=None):
    if legs_to:
        for lx in (x + 14, x + w - 18):
            cv.rect(lx, y + h - 2, 5, legs_to - (y + h) + 2, P["wood_lo"])
            cv.vline(lx, y + h - 2, legs_to - (y + h) + 2, P["wood_hi"])
    cv.rrect(x, y, w, h, P["wood_dk"])
    cv.rect(x + 1, y + 1, w - 2, h - 2, P["wood"])
    cv.hline(x + 1, y + 1, w - 2, P["wood_hi"]); cv.vline(x + 1, y + 1, h - 2, P["wood_hi"])
    cv.rect(x + 4, y + 4, w - 8, h - 8, P["cork"])
    cv.frame(x + 4, y + 4, w - 8, h - 8, P["cork_lo"])
    for i in range(int((w - 8) * (h - 8) / 9)):
        px_ = x + 5 + (i * 37 + (i * i) % 11) % (w - 10)
        py_ = y + 5 + (i * 23 + (i * 7) % 13) % (h - 10)
        cv.px(px_, py_, P["cork_lo"] if i % 3 else P["cork_hi"])

def paper_strip(cv, x, y, t, font=BIG, col=None, tilt=0):
    tw = text_width(t, font)
    hh = 13 if font is BIG else 9
    cv.rect(x + 1, y + 1, tw + 8, hh, P["cork_lo"])
    cv.rect(x, y, tw + 8, hh, P["paper"])
    cv.text(x + 4, y + 2, t, col or P["ink"], font)
    return tw + 8

# ------------------------------------------------------------------ desk things
def mug(cv, x, y):
    cv.rect(x, y, 14, 16, P["ink"])
    cv.rect(x + 1, y + 1, 12, 14, "#f4f1ea")
    cv.rect(x + 10, y + 1, 3, 14, "#d8d2c4")
    cv.rect(x + 14, y + 4, 4, 8, P["ink"]); cv.rect(x + 14, y + 6, 2, 4, P["wood"])
    cv.hline(x + 1, y + 1, 12, "#5a3a24")
    cv.ring(x + 6, y + 6, 3, P["gold"])
    for i, (dx, dy) in enumerate([(4, -4), (5, -6), (4, -8), (8, -5), (9, -7)]):
        cv.px(x + dx, y + dy, "#ffffff")

def floppy(cv, x, y, name, tag, col, active=False):
    w, h = 34, 32
    cv.rrect(x, y, w, h, P["ink"])
    cv.rect(x + 1, y + 1, w - 2, h - 2, col)
    cv.rect(x + 8, y + 1, 16, 9, "#c9ccd2"); cv.rect(x + 17, y + 2, 4, 7, "#5d636b")
    cv.rect(x + 3, y + 12, w - 6, h - 14, P["paper"])
    lines = name.upper().split(" ")
    for i, t in enumerate(lines[:2]):
        cv.ctext(x + w // 2, y + 13 + i * 6, t, P["ink"], TINY)
    tcol = P["red"] if tag == "24K" else (P["ink2"] if tag != "in use" else "#3f7a3a")
    cv.ctext(x + w // 2, y + 25, tag.upper(), tcol, TINY)
    if active:
        cv.frame(x - 1, y - 1, w + 2, h + 2, P["gold"])

PXFIT = {"hw": ("+", "Prints 1.4× faster"), "nl": ("−", "Too fast: beat stutters"),
         "mo": ("+", "God route open"), "st": ("±", "Quick smelts, short nights")}

# ------------------------------------------------------------------ the desktop scene
def desktop():
    W, H = 480, 300
    cv = Canvas(W, H)
    sky(cv, 262)
    cloud(cv, 330, 262, 150, 1)
    cloud(cv, -10, 266, 120, 2)
    cloud(cv, 200, 50, 60, 3)
    desk(cv, 262, 288)

    # ---- the machine
    mx, my, mw, mh = 6, 8, 322, 258
    cv.rect(mx + 3, my + 4, mw, mh - 4, shade(P["sky"][4], .35))  # shadow on the sky
    cv.rrect(mx, my, mw, mh, P["ink"])
    cv.rect(mx + 1, my + 1, mw - 2, mh - 2, P["cream"])
    cv.hline(mx + 1, my + 1, mw - 2, P["cream_hi"]); cv.vline(mx + 1, my + 1, mh - 2, P["cream_hi"])
    cv.vline(mx + mw - 2, my + 2, mh - 3, P["cream_lo"]); cv.hline(mx + 2, my + mh - 2, mw - 3, P["cream_lo"])
    # vents

    # ---- top strip: maker's plate, status display, counters
    ty = my + 5
    cv.panel(mx + 6, ty, 92, 30, P["ink"], "#4b3e30", "#1d1712")
    halo_logo(cv, mx + 11, ty + 6)
    cv.text(mx + 30, ty + 5, "GOD'S", P["gold"], shadow=P["gold_lo"])
    cv.text(mx + 30, ty + 16, "COMPUTER", P["gold"], shadow=P["gold_lo"])

    vx, vw = mx + 102, 124
    cv.panel(vx, ty, vw, 30, P["vfd_bg"], P["cream_lo"], P["cream_hi"], edge=P["ink"], inset=True)
    for yy in range(ty + 2, ty + 28, 2):
        cv.hline(vx + 2, yy, vw - 4, "#0b1716")
    cv.text(vx + 5, ty + 5, "Momentum paused", P["vfd_on"], shadow=P["vfd_glow"])
    cv.text(vx + 5, ty + 16, "at the gap.", P["vfd_on"], shadow=P["vfd_glow"])
    cv.text(vx + vw - 5 - text_width("▮", BIG) if False else vx + 72, ty + 16, "", P["vfd_on"])
    cv.rect(vx + 5 + text_width("at the gap.") + 2, ty + 16, 4, 7, P["vfd_on"])

    cx = mx + 232
    odometer(cv, cx, ty, "342")
    cv.text(cx + 27, ty + 1, "COMPLEXITY", P["ink"], TINY)
    cv.text(cx + 27, ty + 8, "GOD WANTS MORE", P["cream_dk"], TINY)
    odometer(cv, cx, ty + 16, "18,400")
    cv.text(cx + 46, ty + 17, "CYCLES", P["ink"], TINY)
    cv.text(cx + 46, ty + 24, "+62/S", P["cream_dk"], TINY)

    # ---- cartridge bay
    by, bh = my + 40, 111
    bx, bw = mx + 6, mw - 12
    cv.panel(bx, by, bw, bh, P["pit"], P["cream_lo"], P["cream_hi"], edge=P["ink"], inset=True)
    cv.rect(bx + 2, by + 2, bw - 4, 3, P["pit_lo"])
    slot_w = (bw - 4) // 4
    for i, k in enumerate(ORDER):
        sx = bx + 2 + i * slot_w
        if i:
            cv.vline(sx, by + 4, bh - 6, P["pit_lo"]); cv.vline(sx + 1, by + 4, bh - 6, P["pit_hi"])
        ins = k == "mo"
        cw = 58
        cxx = sx + (slot_w - cw) // 2 + 1
        cyy = by + 8 + (4 if ins else 0)
        if ins:
            # the slot it's plugged into, lit
            cartridge(cv, cxx, cyy, k, h=66, inserted=True)
            cv.rect(cxx - 4, by + 70, cw + 8, 5, "#0c0a09")
            cv.hline(cxx - 4, by + 69, cw + 8, P["gold_lo"])
            cv.hline(cxx - 4, by + 75, cw + 8, P["gold"])
            cv.hline(cxx - 3, by + 76, cw + 6, P["gold_lo"])
        else:
            cv.hline(cxx - 2, by + 75, cw + 4, P["pit_hi"])
            cartridge(cv, cxx, cyy, k)
        sign, line = PXFIT[k]
        led(cv, sx + 5, by + 82, sign)
        lines = wrap(line, slot_w - 14)
        for j, t in enumerate(lines[:3]):
            cv.text(sx + 11, by + 80 + j * 10, t, P["cream_hi"])
    cv.text(bx + 4, by + bh + 3, "COOLDOWN UNLOCKS AT COMPLEXITY 400.   TICKWORLD IS SEALED.", P["cream_dk"], TINY)

    # ---- deck: three faders
    dy = by + bh + 12
    dh = my + mh - 6 - dy
    cv.panel(mx + 6, dy, 210, dh, P["deck"], P["deck_hi"], P["deck_lo"], edge=P["ink"])
    for i, b in enumerate(BUILD):
        fx = mx + 8 + i * 69
        if i:
            cv.vline(fx - 2, dy + 4, dh - 16, P["deck_lo"]); cv.vline(fx - 1, dy + 4, dh - 16, P["deck_hi"])
        fader(cv, fx, dy + 2, b, w=66, track=dh - 34, cursor=(b["key"] == "GRAVITY"))
    cv.text(mx + 10, dy + dh - 9, "COLORED BANDS: WHERE EACH GAME PLAYS BEST", P["cream_dk"], TINY)

    # ---- recompile panel
    rx = mx + 220
    rw = mw - 226
    cv.panel(rx, dy, rw, dh, P["deck"], P["deck_hi"], P["deck_lo"], edge=P["ink"])
    cv.text(rx + 5, dy + 4, "Recompile", P["ink"])
    odometer(cv, rx + 5, dy + 16, "6,000")
    cv.text(rx + 46, dy + 17, "CYCLES", P["ink"], TINY)
    cv.text(rx + 46, dy + 24, "OF 18,400", P["cream_dk"], TINY)
    cv.text(rx + 5, dy + 34, "Gravity 1.0→0.7", P["ink"])
    cv.text(rx + 5, dy + 46, "PAID WHEN YOU JUMP IN", P["cream_dk"], TINY)
    # big button
    bcx, bcy = rx + 18, dy + dh - 20
    cv.disc(bcx, bcy + 2, 12, P["ink"])
    cv.disc(bcx, bcy + 1, 11, P["red_lo"])
    cv.disc(bcx, bcy, 10, P["ink"])
    cv.disc(bcx, bcy, 9, P["red"])
    cv.disc(bcx - 2, bcy - 3, 4, P["red_hi"])
    cv.text(bcx + 15, bcy - 11, "Resume", P["ink"])
    keycap(cv, bcx + 15, bcy + 1, "TAB")
    keycap(cv, rx + rw - 30, bcy + 1, "UNDO")

    # ---- unlocks on a corkboard
    kx, ky, kw, kh = 334, 6, 142, 246
    corkboard(cv, kx, ky, kw, kh, legs_to=268)
    paper_strip(cv, kx + 8, ky + 8, "Unlocks")
    y = ky + 26
    cur = None
    for it in UNLOCKS:
        if it[0] != cur:
            cur = it[0]
            lab = "FROM YOUR PLAY" if cur == "play" else "FROM THE COMPUTER"
            paper_strip(cv, kx + 8, y, lab, TINY, P["ink2"])
            y += 12
        tall = it[3] == "NEW"
        h = 33 if tall else 27
        card(cv, kx + 8, y + (1 if tall else 0), kw - 16, h, it, tall)
        y += h + 3 + (2 if tall else 0)

    # ---- desk things
    mug(cv, 14, 270)
    fx = 348
    for i, (n, t) in enumerate(SAVED):
        floppy(cv, fx + i * 40, 258, n, t, ["#3a5f8f", "#5a5f69", "#7a4a8a"][i], active=(i == 0))
    cv.rect(fx - 6, 290, 126, 10, P["wood_dk"])
    cv.rect(fx - 5, 291, 124, 9, "#5b3a26")
    cv.hline(fx - 5, 291, 124, "#7a5034")
    cv.ctext(fx + 57, 293, "SAVED BUILDS", P["cork_hi"], TINY)
    return cv

# ------------------------------------------------------------------ phone
PHFIT = {"hw": "PRINTS 1.4× FASTER", "nl": "BEAT STUTTERS", "mo": "GOD ROUTE OPEN", "st": "FAST SMELTS, SHORT NIGHTS"}

def machine_body(cv, x, y, w, h):
    cv.rect(x + 2, y + 3, w, h - 3, shade(P["sky"][4], .35))
    cv.rrect(x, y, w, h, P["ink"])
    cv.rect(x + 1, y + 1, w - 2, h - 2, P["cream"])
    cv.hline(x + 1, y + 1, w - 2, P["cream_hi"]); cv.vline(x + 1, y + 1, h - 2, P["cream_hi"])
    cv.vline(x + w - 2, y + 2, h - 3, P["cream_lo"]); cv.hline(x + 2, y + h - 2, w - 3, P["cream_lo"])

def phone_top(cv, mx, my, mw):
    ty = my + 4
    cv.panel(mx + 4, ty, 72, 26, P["ink"], "#4b3e30", "#1d1712")
    halo_logo(cv, mx + 8, ty + 5)
    cv.text(mx + 26, ty + 3, "GOD'S", P["gold"], shadow=P["gold_lo"])
    cv.text(mx + 26, ty + 14, "COMPUTER", P["gold"], shadow=P["gold_lo"])
    rx = mx + mw - 4
    w1 = text_width("COMPLEXITY", TINY)
    cv.rtext(rx, ty + 4, "COMPLEXITY", P["ink"], TINY)
    odometer(cv, rx - w1 - 26, ty, "342")
    w2 = text_width("CYCLES", TINY)
    cv.rtext(rx, ty + 17, "CYCLES", P["ink"], TINY)
    odometer(cv, rx - w2 - 47, ty + 14, "18,400")
    return ty + 26

def nav(cv, x, y, w, on):
    half = (w - 3) // 2
    for i, (lab, extra) in enumerate([("Computer", ""), ("Unlocks", "1 NEW")]):
        kx = x + i * (half + 3)
        pressed = (i == 0) == (on == "c")
        face = P["cream_hi"] if not pressed else P["cream_md"]
        cv.rrect(kx, y, half, 18, P["ink"])
        cv.rect(kx + 1, y + 1, half - 2, 15 if not pressed else 16, face)
        if not pressed:
            cv.hline(kx + 1, y + 15, half - 2, P["cream_lo"]); cv.hline(kx + 1, y + 16, half - 2, P["ink2"])
        tw = text_width(lab) + (text_width(extra, TINY) + 7 if extra else 0)
        tx = kx + (half - tw) // 2
        cv.text(tx, y + 4 + (1 if pressed else 0), lab, P["ink"])
        if extra:
            ex = tx + text_width(lab) + 4
            cv.rect(ex, y + 5 + (1 if pressed else 0), text_width(extra, TINY) + 4, 7, P["red"])
            cv.text(ex + 2, y + 6 + (1 if pressed else 0), extra, P["paper"], TINY)
        if pressed:
            cv.rect(kx + 4, y + 2, 3, 3, P["led_g"])

def phone():
    W, H = 195, 422
    cv = Canvas(W, H)
    sky(cv, H)
    mx, my, mw, mh = 3, 4, 189, 416
    machine_body(cv, mx, my, mw, mh)
    y = phone_top(cv, mx, my, mw) + 3
    # status display
    cv.panel(mx + 4, y, mw - 8, 15, P["vfd_bg"], P["cream_lo"], P["cream_hi"], edge=P["ink"], inset=True)
    for yy in range(y + 2, y + 13, 2):
        cv.hline(mx + 6, yy, mw - 12, "#0b1716")
    t = "Momentum paused at the gap."
    cv.text(mx + 8, y + 3, t, P["vfd_on"], shadow=P["vfd_glow"])
    cv.rect(mx + 8 + text_width(t) + 2, y + 3, 4, 7, P["vfd_on"])
    y += 18
    # cartridge bay
    bx, bw, bh = mx + 4, mw - 8, 92
    cv.panel(bx, y, bw, bh, P["pit"], P["cream_lo"], P["cream_hi"], edge=P["ink"], inset=True)
    sw = (bw - 4) // 4
    for i, k in enumerate(ORDER):
        sx = bx + 2 + i * sw
        if i:
            cv.vline(sx, y + 4, bh - 6, P["pit_lo"]); cv.vline(sx + 1, y + 4, bh - 6, P["pit_hi"])
        ins = k == "mo"
        cw = 38
        cx = sx + (sw - cw) // 2 + 1
        cy = y + 4 + (3 if ins else 0)
        cartridge(cv, cx, cy, k, w=cw, h=46, label_h=26, name=False, inserted=ins)
        if ins:
            cv.rect(cx - 3, y + 47, cw + 6, 4, "#0c0a09")
            cv.hline(cx - 3, y + 46, cw + 6, P["gold_lo"])
            cv.hline(cx - 3, y + 51, cw + 6, P["gold"])
        else:
            cv.hline(cx - 2, y + 51, cw + 4, P["pit_hi"])
        led(cv, cx + cw - 8, cy + 36, FIT[k][0])
        nm = {"hw": ["HELLO", "WORLD"], "nl": ["NUMBER", "LINE"], "mo": ["MOMENTUM"], "st": ["STRATA"]}[k]
        for j, ln in enumerate(nm):
            cv.ctext(sx + sw // 2 + 1, y + 55 + j * 7, ln, P["cream_hi"], TINY)
        for j, ln in enumerate(wrap(PHFIT[k], sw - 6, TINY)[:5 - len(nm)]):
            cv.ctext(sx + sw // 2 + 1, y + 55 + len(nm) * 7 + 2 + j * 7, ln, P["cream_md"], TINY)
    y += bh + 3
    # faders
    dh = 132
    cv.panel(mx + 4, y, mw - 8, dh, P["deck"], P["deck_hi"], P["deck_lo"], edge=P["ink"])
    fw = (mw - 12) // 3
    for i, b in enumerate(BUILD):
        fx = mx + 6 + i * fw
        if i:
            cv.vline(fx - 1, y + 4, dh - 18, P["deck_lo"]); cv.vline(fx, y + 4, dh - 18, P["deck_hi"])
        phone_fader(cv, fx + 1, y + 2, b, fw - 2, dh - 20, cursor=(b["key"] == "GRAVITY"))
    cv.ctext(mx + mw // 2, y + dh - 9, "BANDS: WHERE EACH GAME PLAYS BEST", P["cream_dk"], TINY)
    y += dh + 3
    # recompile and resume
    rh = 50
    cv.panel(mx + 4, y, mw - 8, rh, P["deck"], P["deck_hi"], P["deck_lo"], edge=P["ink"])
    cv.text(mx + 9, y + 3, "Recompile", P["ink"])
    odometer(cv, mx + 9, y + 14, "6,000")
    cv.text(mx + 50, y + 15, "CYCLES", P["ink"], TINY)
    cv.text(mx + 50, y + 22, "OF 18,400", P["cream_dk"], TINY)
    cv.text(mx + 9, y + 30, "Gravity 1.0→0.7", P["ink"])
    cv.text(mx + 9, y + 41, "PAID WHEN YOU JUMP IN", P["cream_dk"], TINY)
    bcx, bcy = mx + 128, y + 20
    cv.disc(bcx, bcy + 2, 13, P["ink"]); cv.disc(bcx, bcy + 1, 12, P["red_lo"])
    cv.disc(bcx, bcy, 11, P["ink"]); cv.disc(bcx, bcy, 10, P["red"]); cv.disc(bcx - 3, bcy - 3, 4, P["red_hi"])
    cv.ctext(bcx, bcy + 16, "RESUME", P["ink"], TINY)
    keycap(cv, mx + mw - 34, y + 33, "UNDO")
    y += rh + 3
    # saved builds as floppies in a tray
    cv.panel(mx + 4, y, mw - 8, 38, P["pit"], P["cream_lo"], P["cream_hi"], edge=P["ink"], inset=True)
    cv.text(mx + 9, y + 4, "SAVED", P["cream_md"], TINY); cv.text(mx + 9, y + 11, "BUILDS", P["cream_md"], TINY)
    for i, (n, t) in enumerate(SAVED):
        floppy(cv, mx + 40 + i * 47, y + 3, n, t, ["#3a5f8f", "#5a5f69", "#7a4a8a"][i], active=(i == 0))
    y += 41
    nav(cv, mx + 4, y, mw - 8, "c")
    return cv

def phone_fader(cv, x, y, b, w, track_total, cursor=False):
    lo, hi = b["lo"], b["hi"]
    cv.ctext(x + w // 2, y + 2, b["name"], P["ink"])
    t = b["shown"]
    tw = sum(1 if c == "." else (5 if c == "+" else 6) for c in t) - 2
    rw = tw + 6
    rx = x + (w - rw) // 2
    cv.rect(rx, y + 13, rw, 12, P["ink"]); cv.rect(rx + 1, y + 14, rw - 2, 10, P["vfd_bg"])
    seg_text(cv, rx + 3, y + 15, t, P["vfd_on"], P["vfd_off"], w=4, h=7)
    ty0, ty1 = y + 38, y + track_total - 4
    Y = lambda v: int(round(ty1 - (v - lo) / (hi - lo) * (ty1 - ty0)))
    for v, lab in b["labels"]:
        yy = Y(v)
        cv.rtext(x + 9, yy - 2, lab, P["cream_dk"], TINY)
        cv.hline(x + 11, yy, 2, P["cream_dk"])
    sx = x + 17
    cv.rect(sx - 1, ty0 - 2, 4, ty1 - ty0 + 5, P["deck_lo"])
    cv.rect(sx, ty0 - 1, 2, ty1 - ty0 + 3, P["pit_lo"])
    lx0 = x + 26
    for i, (k, ideal, wd) in enumerate(b["lanes"]):
        lx = lx0 + i * 7
        col = GAME[k]
        cv.rect(lx, ty0 - 1, 6, ty1 - ty0 + 3, P["pit"])
        a, z = max(lo, ideal - wd), min(hi, ideal + wd)
        cv.rect(lx + 1, Y(z), 4, Y(a) - Y(z) + 1, shade(col, .45))
        cv.rect(lx + 1, Y(z), 1, Y(a) - Y(z) + 1, shade(col, .2))
        cv.rect(lx, Y(ideal), 6, 1, mix(col, "#ffffff", .35))
        cv.rect(lx, ty0 - 8, 6, 5, shade(col, .6)); cv.rect(lx + 1, ty0 - 7, 4, 3, col)
        fl = b.get("flag")
        if fl and fl[0] == k:
            fy = Y(fl[1])
            for yy in range(fy, ty1 + 2, 2):
                cv.px(lx + 3, yy, P["gold"])
    vy = Y(b["v"])
    le = lx0 + len(b["lanes"]) * 7 - 1
    cv.hline(sx + 2, vy, le - sx, P["ink"])
    if "was" in b:
        wy = Y(b["was"])
        for xx in range(sx - 6, le + 2, 2):
            cv.px(xx, wy, P["red_lo"])
    cv.rrect(sx - 6, vy - 4, 14, 9, P["ink"])
    cv.rect(sx - 5, vy - 3, 12, 7, "#3d362e")
    cv.hline(sx - 5, vy - 3, 12, "#6b6052")
    cv.hline(sx - 4, vy, 10, P["cream_hi"])
    cv.hline(sx - 5, vy + 3, 12, "#231f1b")
    if cursor:
        hand(cv, sx + 2, vy + 1)

def phone_unlocks():
    W, H = 195, 422
    cv = Canvas(W, H)
    sky(cv, H)
    cloud(cv, -20, 420, 90, 2); cloud(cv, 120, 422, 100, 1)
    mx, my, mw, mh = 3, 4, 189, 410
    machine_body(cv, mx, my, mw, mh)
    y = phone_top(cv, mx, my, mw) + 4
    kh = mh - (y - my) - 30
    corkboard(cv, mx + 4, y, mw - 8, kh)
    paper_strip(cv, mx + 12, y + 8, "Unlocks")
    yy = y + 27
    cur = None
    for it in UNLOCKS:
        if it[0] != cur:
            cur = it[0]
            lab = "FROM YOUR PLAY" if cur == "play" else "FROM THE COMPUTER"
            paper_strip(cv, mx + 12, yy, lab, TINY, P["ink2"])
            yy += 13
        tall = it[3] == "NEW"
        h = 35 if tall else 30
        card(cv, mx + 12, yy + (1 if tall else 0), mw - 24, h, it, tall)
        yy += h + 5 + (2 if tall else 0)
    nav(cv, mx + 4, my + mh - 24, mw - 8, "u")
    return cv

if __name__ == "__main__":
    phone().save("px-phone.png", 4)
    phone_unlocks().save("px-phone-unlocks.png", 4)
    import sys
    cv = desktop()
    cv.save(sys.argv[1] if len(sys.argv) > 1 else "px-desktop.png", 3)
    cv.save("px-desktop-1x.png", 1)
    print("ok")
