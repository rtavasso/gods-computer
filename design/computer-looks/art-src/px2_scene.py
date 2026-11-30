"""Pixel-art God's Computer, round 6: the same cream console at a higher
resolution (desktop 720x450 shown at 2x, phone 260x563 shown at 1.5x), with the
5x7 font for reading and a heavy 9-pixel font for headings. No 3x5 text."""
import math
from pixlib import *
from headfont import HEAD
from content import *
from px_scene import P, shade, sky, desk, cloud, ICONS, HAND, icon, pin, led

# ------------------------------------------------------------------ label art, drawn for the bigger cartridges
def art_hw(w, h):
    a = Canvas(w, h, "#f6faf4")
    for y in range(0, h, 11):
        a.rect(0, y, w, 5, "#d6ead1")
    for y in range(3, h, 6):
        a.px(1, y, "#a9bfa5"); a.px(w - 2, y, "#a9bfa5")
    for i in range(4):
        t = "Hello, world!" if i < 3 else "Hello, wo"
        a.text(5, 2 + i * 11, t, "#2d4a2d")
    a.rect(6 + text_width("Hello, wo"), 2 + 3 * 11, 4, 7, "#2d4a2d")
    return a

def art_nl(w, h):
    a = Canvas(w, h, "#f2efe6")
    if h < 40:
        cy = h - 5
        a.hline(2, cy, w - 4, "#111111")
        u = (w - 10) / 6
        for b in range(7):
            x = 5 + int(b * u)
            a.vline(x, cy - (3 if b == 0 else 2), 7 if b == 0 else 5, "#e0241b" if b == 0 else "#111111")
        a.frame(1, cy - 13, 9, 11, "#e0241b"); a.frame(2, cy - 12, 7, 9, "#e0241b")
        for b, n in [(2, "3"), (5, "4")]:
            x = 5 + int(b * u)
            a.text(x - 2, cy - 12, n, "#111111")
        a.text(2, 2, "37", "#111111")
        a.text(w - 2 - text_width("★5"), 2, "★5", "#e0241b")
        return a
    cy = h - 8
    a.hline(3, cy, w - 6, "#111111")
    u = (w - 12) / 6
    for b in range(7):
        x = 7 + int(b * u)
        a.vline(x, cy - (4 if b == 0 else 2), 9 if b == 0 else 5, "#e0241b" if b == 0 else "#111111")
    a.frame(2, cy - 15, 10, 12, "#e0241b"); a.frame(3, cy - 14, 8, 10, "#e0241b")
    for b, n in [(1, "1"), (2.6, "3"), (4.4, "4")]:
        x = 7 + int(b * u)
        a.text(x - 2, cy - 13, n, "#111111", HEAD)
    a.text(3, 3, "37", "#111111", HEAD)
    a.text(w - 3 - text_width("★5"), 3, "★5", "#e0241b")
    return a

def art_mo(w, h):
    a = Canvas(w, h, "#f4e1ca")
    for x in range(w):
        y = int(h * .40 + 4 * math.sin(x * .25) + 2 * math.sin(x * .7))
        a.vline(x, y, h, "#e8c2a1")
    for x in range(w):
        y = int(h * .58 + 3 * math.sin(x * .33 + 1) + 2 * math.sin(x * 1.1))
        a.vline(x, y, h, "#c98b66")
    a.dither(0, int(h * .35), w, 6, "#e8c2a1", 6)
    g = "#2c1b16"
    a.rect(0, h - 11, int(w * .36), 11, g)
    a.rect(int(w * .66), h - 15, w, 15, g)
    for i in range(34):
        t = i / 33
        x = int(w * .3 + t * w * .42)
        y = int(h - 14 - 24 * 4 * t * (1 - t))
        if i % 3 != 2:
            a.px(x, y, "#d9541f"); a.px(x, y + 1, "#d9541f")
    rx, ry = int(w * .74), h - 15
    a.sprite(rx - 3, ry - 12, ["..##..", "..##..", ".####.", "#.##.#", "..##..", "..##..", ".#..#.", ".#..#.", "#....#", "#....#", "#.....", "......"], {"#": "#140c0a"})
    a.rect(w - 19, h - 27, 16, 7, "#d9541f"); a.hline(w - 18, h - 25, 14, "#ff9a62")
    a.vline(w - 11, h - 20, 5, g)
    return a

def art_st(w, h):
    a = Canvas(w, h, "#2a3550")
    a.rect(0, 0, w, 7, "#3a3f63"); a.rect(0, 7, w, 5, "#8a5a5a")
    for i in range(12):
        a.px((i * 29 + 3) % w, (i * 5) % 6, "#c9d2ff")
    T = 4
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
            cave = 5 <= r <= 8 and 4 <= c <= 13
            if d == 0:
                col = "#5c9e3a"
            elif d < 2:
                col = "#7a5332" if hsh(c, r) > .2 else "#6a4729"
            else:
                col = "#5a5a60" if hsh(c, r) > .3 else "#4b4b52"
            if cave:
                dd = math.hypot(c - 8.5, (r - 6.5) * 1.6)
                col = ["#6a5430", "#54421f", "#3d3019", "#2a2216", "#1b1813"][min(4, int(dd / 1.3))]
            elif d >= 2 and hsh(c * 3, r * 7) > .9:
                col = "#d8b48a"
            if not cave and r > 9 and hsh(c * 5, r * 11) > .93:
                col = "#6ee0e8"
            a.rect(c * T, r * T, T, T, col)
            if not cave and d >= 0:
                a.hline(c * T, r * T, T, shade(col, -.15))
    # a torch and the player in the cave
    a.rect(9 * T + 1, 7 * T - 3, 2, 6, "#8a6a3a"); a.rect(9 * T, 7 * T - 6, 4, 3, "#ffcf5a"); a.px(9 * T + 1, 7 * T - 7, "#fff3b0")
    a.rect(6 * T + 1, 7 * T - 4, 3, 3, "#e8c9a0"); a.rect(6 * T, 7 * T - 1, 5, 5, "#2f6fb0"); a.rect(6 * T + 1, 7 * T + 4, 3, 3, "#3a3a50")
    return a

ART = {"hw": art_hw, "nl": art_nl, "mo": art_mo, "st": art_st}

# ------------------------------------------------------------------ machine parts
def cartridge(cv, x, y, k, w=86, h=96, label_h=52, name=True, inserted=False):
    col = GAME[k]
    edge, lo, md, hi = shade(col, .72), shade(col, .32), col, shade(col, -.35)
    cv.rrect(x, y, w, h, edge)
    cv.rect(x + 1, y + 1, w - 2, h - 2, md)
    cv.rect(x + 1, y + 1, 2, h - 2, hi)
    cv.rect(x + w - 4, y + 1, 3, h - 2, lo)
    cv.hline(x + 1, y + 1, w - 2, hi)
    for i in range(3):
        cv.hline(x + 6, y + 3 + i * 2, w - 12, lo)
    lx, ly, lw = x + 5, y + 11, w - 10
    cv.rect(lx, ly, lw, label_h, edge)
    cv.blit(lx + 1, ly + 1, ART[k](lw - 2, label_h - 2))
    cv.hline(lx, ly + label_h, lw, hi)
    if name:
        t = NAMES[k].upper().replace(",", "")
        cv.ctext(x + w // 2, ly + label_h + 4, t, edge)
    if not inserted:
        cv.rect(x + 4, y + h - 9, w - 8, 7, lo)
        for i in range(x + 7, x + w - 7, 4):
            cv.rect(i, y + h - 8, 2, 5, shade(col, .55))

def big_led(cv, x, y, sign):
    c = {"+": P["led_g"], "−": P["led_r"], "±": P["led_a"]}[sign]
    cv.disc(x + 3, y + 3, 4, shade(c, .6))
    cv.disc(x + 3, y + 3, 3, c)
    cv.rect(x + 1, y + 1, 2, 2, mix(c, "#ffffff", .7))

VERDICT = {"+": "HELPS", "−": "HURTS", "±": "MIXED"}
LEDC = {"+": P["led_g"], "−": P["led_r"], "±": P["led_a"]}

def keycap(cv, x, y, t, face=None, w=None):
    face = face or P["cream_hi"]
    tw = text_width(t)
    w = w or tw + 12
    cv.rrect(x, y, w, 16, P["ink"])
    cv.rect(x + 1, y + 1, w - 2, 12, face)
    cv.hline(x + 1, y + 13, w - 2, shade(face, .2))
    cv.hline(x + 1, y + 14, w - 2, P["ink2"])
    cv.hline(x + 2, y + 1, w - 4, shade(face, -.4))
    cv.ctext(x + w // 2, y + 3, t, P["ink"])
    return w

def odometer(cv, x, y, digits, w_each=9, h=17):
    n = len(digits)
    W = sum(4 if c == "," else w_each for c in digits) + 3
    cv.rect(x, y, W, h, P["pit_lo"])
    cv.rect(x + 1, y + 1, W - 2, h - 2, "#141210")
    dx = x + 2
    for ch in digits:
        if ch == ",":
            cv.px(dx + 1, y + h - 5, P["cream_md"]); cv.px(dx + 1, y + h - 4, P["cream_md"]); cv.px(dx, y + h - 3, P["cream_md"])
            dx += 4
            continue
        cv.rect(dx, y + 1, w_each - 1, h - 2, "#26211d")
        cv.hline(dx, y + 1, w_each - 1, "#3b342c"); cv.hline(dx, y + 2, w_each - 1, "#312b25")
        cv.hline(dx, y + h - 3, w_each - 1, "#151210"); cv.hline(dx, y + h - 2, w_each - 1, "#0d0b0a")
        cv.text(dx + (w_each - 1 - text_width(ch)) // 2, y + (h - 7) // 2, ch, P["cream_hi"])
        dx += w_each
    return W

def halo_logo(cv, x, y):
    """A little monitor wearing a halo: the machine's maker's mark (22x26)."""
    cv.sprite(x + 2, y, ["...##########...", ".##..........##.", "#..............#", ".##..........##.", "...##########..."], {"#": P["gold"]})
    cv.rrect(x, y + 7, 20, 14, P["gold"])
    cv.rect(x + 2, y + 9, 16, 10, P["ink"])
    cv.hline(x + 4, y + 11, 6, P["vfd_on"]); cv.hline(x + 4, y + 13, 9, P["vfd_on"]); cv.hline(x + 4, y + 15, 3, P["vfd_on"])
    cv.rect(x + 7, y + 21, 6, 2, P["gold_lo"]); cv.hline(x + 4, y + 23, 12, P["gold_lo"])

def hand(cv, x, y):
    for ry, row in enumerate(HAND):
        xs = [i for i, c in enumerate(row) if c == "#"]
        if len(xs) >= 2:
            for xx in range(xs[0] + 1, xs[-1]):
                cv.px(x + xx, y + ry, "#ffffff")
    cv.sprite(x, y, HAND, {"#": P["ink"]})

SEG2 = {"0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg",
        "7": "abc", "8": "abcdefg", "9": "abcdfg", "-": "g", "−": "g"}

def seg2_text(cv, x, y, t, on, off, w=7, h=13):
    """A chunky 7-segment readout with 2-pixel segments, a real plus and a square point."""
    m = (h - 2) // 2
    for ch in t:
        if ch == ".":
            cv.rect(x, y + h - 2, 2, 2, on)
            x += 4
            continue
        if ch == "+":
            cv.rect(x, y + m, 6, 2, on); cv.rect(x + 2, y + m - 2, 2, 6, on)
            x += 8
            continue
        segs = {"a": (x + 1, y, w - 2, 2), "g": (x + 1, y + m, w - 2, 2), "d": (x + 1, y + h - 2, w - 2, 2),
                "f": (x, y + 1, 2, m), "b": (x + w - 2, y + 1, 2, m),
                "e": (x, y + m + 1, 2, h - m - 2), "c": (x + w - 2, y + m + 1, 2, h - m - 2)}
        lit = SEG2.get(ch, "")
        for k, r in segs.items():
            if k not in lit:
                cv.rect(*r, off)
        for k, r in segs.items():
            if k in lit:
                cv.rect(*r, on)
        x += w + 2
    return x

def seven_w(t, w=7):
    return sum(4 if c == "." else (8 if c == "+" else w + 2) for c in t) - 2 + 10

def seven(cv, x, y, t, w=7, h=13):
    """7-segment readout in a dark window; returns its width."""
    rw = seven_w(t, w)
    cv.rect(x, y, rw, h + 6, P["ink"])
    cv.rect(x + 1, y + 1, rw - 2, h + 4, P["vfd_bg"])
    seg2_text(cv, x + 5, y + 3, t, P["vfd_on"], P["vfd_off"], w=w, h=h)
    return rw

def fader(cv, x, y, b, w, h, cursor=False, compact=False):
    """A vertical fader: name, 7-segment readout, a scale, and one lane per game."""
    lo, hi = b["lo"], b["hi"]
    if compact:
        cv.ctext(x + w // 2, y + 3, b["name"].upper(), P["ink"], HEAD)
        rw = seven_w(b["shown"])
        seven(cv, x + (w - rw) // 2, y + 15, b["shown"])
        top = y + 42
    else:
        cv.text(x + 4, y + 4, b["name"].upper(), P["ink"], HEAD)
        rw = seven_w(b["shown"])
        seven(cv, x + w - rw - 3, y + 1, b["shown"])
        top = y + 30
    ty0, ty1 = top + 8, y + h - 6
    Y = lambda v: int(round(ty1 - (v - lo) / (hi - lo) * (ty1 - ty0)))
    for v, lab in b["labels"]:
        yy = Y(v)
        cv.rtext(x + 15, yy - 3, lab, P["cream_dk"])
        cv.hline(x + 17, yy, 3, P["cream_dk"])
    for i in range(9):
        cv.px(x + 18, Y(lo + (hi - lo) * i / 8), P["cream_lo"])
    sx = x + 25
    cv.rect(sx - 1, ty0 - 2, 5, ty1 - ty0 + 5, P["deck_lo"])
    cv.rect(sx, ty0 - 1, 3, ty1 - ty0 + 3, P["pit_lo"])
    lx0 = x + (36 if compact else 37)
    lw = 6 if compact else 7
    for i, (k, ideal, wd) in enumerate(b["lanes"]):
        lx = lx0 + i * (lw + 1)
        col = GAME[k]
        cv.rect(lx, ty0 - 1, lw, ty1 - ty0 + 3, P["pit"])
        a, z = max(lo, ideal - wd), min(hi, ideal + wd)
        cv.rect(lx + 1, Y(z), lw - 2, Y(a) - Y(z) + 1, shade(col, .4))
        cv.rect(lx + 1, Y(z), 2, Y(a) - Y(z) + 1, shade(col, .1))
        cv.rect(lx, Y(ideal), lw, 1, mix(col, "#ffffff", .45))
        cv.rect(lx, ty0 - 9, lw, 6, shade(col, .6)); cv.rect(lx + 1, ty0 - 8, lw - 2, 4, col)
        cv.hline(lx + 1, ty0 - 8, lw - 2, shade(col, -.4))
        fl = b.get("flag")
        if fl and fl[0] == k:
            fy = Y(fl[1])
            for yy in range(fy, ty1 + 2, 2):
                cv.px(lx + 3, yy, P["gold"])
    vy = Y(b["v"])
    le = lx0 + len(b["lanes"]) * (lw + 1) - 1
    cv.hline(sx + 3, vy, le - sx, P["ink"])
    if "was" in b:
        wy = Y(b["was"])
        for xx in range(sx - 7, le + (1 if compact else 3), 2):
            cv.px(xx, wy, P["red_lo"])
        cv.text(le + (2 if compact else 4), wy - 3, "was", P["red_lo"])
    cv.rrect(sx - 8, vy - 5, 19, 11, P["ink"])
    cv.rect(sx - 7, vy - 4, 17, 9, "#3d362e")
    cv.hline(sx - 7, vy - 4, 17, "#6b6052")
    cv.hline(sx - 6, vy, 15, P["cream_hi"])
    cv.hline(sx - 7, vy + 4, 17, "#231f1b")
    if cursor:
        hand(cv, sx + 3, vy + 2)

def card(cv, x, y, w, h, item):
    grp, k, name, badge, cond, prog, btn = item
    col = GAME.get(k, "#9a948a")
    locked = prog is not None
    face = P["paper_lock"] if locked else P["paper"]
    cv.rect(x + 2, y + 2, w, h, P["cork_lo"])
    cv.rect(x, y, w, h, face)
    cv.hline(x, y + h - 1, w, P["paper_lo"])
    if badge == "NEW":
        cv.frame(x - 1, y - 1, w + 2, h + 2, P["gold"])
        cv.frame(x - 2, y - 2, w + 4, h + 4, shade(P["gold"], .3))
    pin(cv, x + w // 2, y - 1, col)
    ic = {"st": "pick2", "hw": "tag", "nl": "clock", "mo": "sign", "": "sword"}[k]
    if name == "12 m grapple":
        ic = "hook"
    icon(cv, x + 5, y + (h - 16) // 2, ic, col)
    tx = x + 27
    cv.text(tx, y + 5, name, P["ink"])
    if badge:
        bw = text_width(badge) + 6
        bx = x + w - bw - 4
        cv.rect(bx, y + 3, bw, 11, P["red"] if badge == "NEW" else "#4f8a4a")
        cv.hline(bx, y + 3, bw, mix(P["red"] if badge == "NEW" else "#4f8a4a", "#ffffff", .3))
        cv.text(bx + 3, y + 5, badge, P["paper"])
    cv.text(tx, y + 17, cond, P["ink2"])
    if prog:
        a, z, lab = prog
        lw = text_width(lab)
        bw = w - (tx - x) - lw - 10
        by = y + h - 12
        cv.rect(tx, by, bw, 6, P["paper_dk"])
        fw = max(1, int(bw * a / z))
        cv.rect(tx, by, fw, 6, col if k else "#9a948a")
        cv.hline(tx, by, fw, mix(col if k else "#9a948a", "#ffffff", .4))
        cv.text(tx + bw + 5, by - 1, lab, P["ink2"])
    if btn:
        kw = keycap(cv, tx, y + h - 19, btn.upper(), face=P["gold"])
        cv.text(tx + kw + 6, y + h - 15, "1 of 2 slots", P["cream_dk"])

def corkboard(cv, x, y, w, h, legs_to=None):
    if legs_to:
        for lx in (x + 18, x + w - 25):
            cv.rect(lx, y + h - 2, 7, legs_to - (y + h) + 2, P["wood_lo"])
            cv.vline(lx, y + h - 2, legs_to - (y + h) + 2, P["wood_hi"])
    cv.rrect(x, y, w, h, P["wood_dk"])
    cv.rect(x + 1, y + 1, w - 2, h - 2, P["wood"])
    cv.rect(x + 1, y + 1, w - 2, 2, P["wood_hi"]); cv.rect(x + 1, y + 1, 2, h - 2, P["wood_hi"])
    cv.rect(x + 6, y + 6, w - 12, h - 12, P["cork"])
    cv.frame(x + 6, y + 6, w - 12, h - 12, P["cork_lo"])
    for i in range(int((w - 12) * (h - 12) / 8)):
        px_ = x + 7 + (i * 37 + (i * i) % 11) % (w - 14)
        py_ = y + 7 + (i * 23 + (i * 7) % 13) % (h - 14)
        cv.px(px_, py_, P["cork_lo"] if i % 3 else P["cork_hi"])

def paper_strip(cv, x, y, t, font=BIG, col=None):
    tw = text_width(t, font)
    hh = 17 if font is HEAD else 13
    cv.rect(x + 2, y + 2, tw + 12, hh, P["cork_lo"])
    cv.rect(x, y, tw + 12, hh, P["paper"])
    cv.text(x + 6, y + (4 if font is HEAD else 3), t, col or P["ink"], font)
    return tw + 12

def unlock_list(cv, x, y, w, items, card_h=44, gap=6):
    cur = None
    for it in items:
        if it[0] != cur:
            cur = it[0]
            lab = "FROM YOUR PLAY" if cur == "play" else "FROM THE COMPUTER"
            paper_strip(cv, x, y, lab, BIG, P["ink2"])
            y += 19
        tall = it[3] == "NEW"
        h = card_h + (4 if tall else 0)
        card(cv, x, y + 2, w, h, it)
        y += h + gap + 2
    return y

def mug(cv, x, y):
    cv.rect(x, y, 20, 23, P["ink"])
    cv.rect(x + 1, y + 1, 18, 21, "#f4f1ea")
    cv.rect(x + 14, y + 1, 5, 21, "#d8d2c4")
    cv.rect(x + 20, y + 5, 6, 12, P["ink"]); cv.rect(x + 20, y + 8, 3, 6, P["wood"])
    cv.hline(x + 1, y + 1, 18, "#5a3a24"); cv.hline(x + 1, y + 2, 18, "#6d4a30")
    cv.ring(x + 9, y + 11, 4, P["gold"])
    for dx, dy in [(5, -4), (6, -6), (5, -8), (6, -10), (11, -5), (12, -7), (11, -9)]:
        cv.px(x + dx, y + dy, "#ffffff")

def floppy(cv, x, y, name, tag, col, active=False, w=50, h=48):
    cv.rrect(x, y, w, h, P["ink"])
    cv.rect(x + 1, y + 1, w - 2, h - 2, col)
    cv.vline(x + 1, y + 1, h - 2, shade(col, -.3))
    cv.rect(x + 12, y + 1, 24, 12, "#c9ccd2"); cv.rect(x + 26, y + 3, 6, 8, "#5d636b")
    cv.rect(x + 4, y + 16, w - 8, h - 19, P["paper"])
    cv.hline(x + 4, y + 16, w - 8, P["red"])
    lines = name.split(" ")
    for i, t in enumerate(lines[:2]):
        cv.ctext(x + w // 2, y + 18 + i * 9, t, P["ink"])
    tcol = P["red"] if tag == "24K" else (P["ink2"] if tag != "in use" else "#3f7a3a")
    cv.ctext(x + w // 2, y + 37, tag, tcol)
    if active:
        cv.frame(x - 1, y - 1, w + 2, h + 2, P["gold"])
        cv.frame(x - 2, y - 2, w + 4, h + 4, P["gold_lo"])

def machine_body(cv, x, y, w, h):
    cv.rect(x + 3, y + 4, w, h - 4, shade(P["sky"][4], .35))
    cv.rrect(x, y, w, h, P["ink"])
    cv.rect(x + 1, y + 1, w - 2, h - 2, P["cream"])
    cv.rect(x + 1, y + 1, w - 2, 2, P["cream_hi"]); cv.rect(x + 1, y + 1, 2, h - 2, P["cream_hi"])
    cv.rect(x + w - 3, y + 2, 2, h - 3, P["cream_lo"]); cv.rect(x + 2, y + h - 3, w - 3, 2, P["cream_lo"])

def vfd(cv, x, y, w, h, lines):
    cv.panel(x, y, w, h, P["vfd_bg"], P["cream_lo"], P["cream_hi"], edge=P["ink"], inset=True)
    for yy in range(y + 2, y + h - 2, 2):
        cv.hline(x + 2, yy, w - 4, "#0b1716")
    ty = y + (h - len(lines) * 11 + 4) // 2
    for i, t in enumerate(lines):
        cv.text(x + 7, ty + i * 11, t, P["vfd_on"], shadow=P["vfd_glow"])
    cv.rect(x + 7 + text_width(lines[-1]) + 2, ty + (len(lines) - 1) * 11, 5, 7, P["vfd_on"])

def resume_button(cv, cx, cy, r=14):
    cv.disc(cx, cy + 3, r + 2, P["ink"])
    cv.disc(cx, cy + 2, r + 1, P["red_lo"])
    cv.disc(cx, cy, r + 1, P["ink"])
    cv.disc(cx, cy, r, P["red"])
    cv.disc(cx - 3, cy - 4, r // 2, P["red_hi"])
    cv.rect(cx - r // 2 - 1, cy - r // 2 - 3, 3, 2, "#ffd9cc")

# ------------------------------------------------------------------ desktop, 720 x 450
def desktop():
    W, H = 720, 450
    cv = Canvas(W, H)
    sky(cv, 392)
    cloud(cv, 290, 60, 90, 3)
    cloud(cv, -14, 398, 170, 2)
    cloud(cv, 470, 396, 240, 1)
    desk(cv, 392, 436)

    mx, my, mw, mh = 9, 12, 484, 386
    machine_body(cv, mx, my, mw, mh)

    # ---- top strip: maker's plate, status display, counters
    ty, th = my + 8, 46
    cv.panel(mx + 9, ty, 146, th, P["ink"], "#4b3e30", "#1d1712")
    halo_logo(cv, mx + 18, ty + 10)
    cv.text(mx + 48, ty + 10, "GOD'S", P["gold"], HEAD, shadow=P["gold_lo"])
    cv.text(mx + 48, ty + 25, "COMPUTER", P["gold"], HEAD, shadow=P["gold_lo"])
    vfd(cv, mx + 161, ty, 168, th, ["Momentum paused", "at the gap."])
    cx = mx + 336
    odometer(cv, cx, ty + 1, "342")
    cv.text(cx + 34, ty + 2, "COMPLEXITY", P["ink"])
    cv.text(cx + 34, ty + 11, "God wants more", P["cream_dk"])
    w2 = odometer(cv, cx, ty + 26, "18,400")
    cv.text(cx + w2 + 5, ty + 27, "CYCLES", P["ink"])
    cv.text(cx + w2 + 5, ty + 36, "+62/s", P["cream_dk"])

    # ---- cartridge bay
    by, bh = ty + th + 7, 162
    bx, bw = mx + 9, mw - 18
    cv.panel(bx, by, bw, bh, P["pit"], P["cream_lo"], P["cream_hi"], edge=P["ink"], inset=True)
    cv.rect(bx + 2, by + 2, bw - 4, 4, P["pit_lo"])
    slot_w = (bw - 4) // 4
    for i, k in enumerate(ORDER):
        sx = bx + 2 + i * slot_w
        if i:
            cv.vline(sx, by + 5, bh - 8, P["pit_lo"]); cv.vline(sx + 1, by + 5, bh - 8, P["pit_hi"])
        ins = k == "mo"
        cw = 86
        cxx = sx + (slot_w - cw) // 2 + 1
        base = by + 106
        if ins:
            cartridge(cv, cxx, by + 16, k, h=base - by - 14, inserted=True)
            cv.rect(cxx - 5, base, cw + 10, 6, "#0c0a09")
            cv.hline(cxx - 5, base - 1, cw + 10, P["gold_lo"])
            cv.hline(cxx - 5, base + 6, cw + 10, P["gold"])
            cv.hline(cxx - 4, base + 7, cw + 8, P["gold_lo"])
        else:
            cartridge(cv, cxx, by + 9, k)
            cv.hline(cxx - 3, base + 1, cw + 6, P["pit_hi"])
        sign, line = FIT[k]
        lx = sx + 7
        big_led(cv, lx, by + 115, sign)
        cv.text(lx + 11, by + 115, VERDICT[sign], LEDC[sign])
        for j, t in enumerate(wrap(line, slot_w - 12)[:3]):
            cv.text(lx, by + 128 + j * 11, t, P["cream_hi"])
    cv.text(bx + 2, by + bh + 5, "Cooldown unlocks at complexity 400.  Tickworld is sealed.", P["ink2"])

    # ---- deck: three faders
    dy = by + bh + 19
    dh = my + mh - 9 - dy
    dw = 318
    cv.panel(mx + 9, dy, dw, dh, P["deck"], P["deck_hi"], P["deck_lo"], edge=P["ink"])
    fw = (dw - 4) // 3
    for i, b in enumerate(BUILD):
        fx = mx + 11 + i * fw
        if i:
            cv.vline(fx - 1, dy + 5, dh - 20, P["deck_lo"]); cv.vline(fx, dy + 5, dh - 20, P["deck_hi"])
        fader(cv, fx + 1, dy + 2, b, fw - 2, dh - 16, cursor=(b["key"] == "GRAVITY"))
    cv.text(mx + 15, dy + dh - 12, "Colored bands: where each game plays best", P["cream_dk"])

    # ---- recompile
    rx = mx + 9 + dw + 6
    rw = mx + mw - 9 - rx
    cv.panel(rx, dy, rw, dh, P["deck"], P["deck_hi"], P["deck_lo"], edge=P["ink"])
    cv.text(rx + 7, dy + 6, "RECOMPILE", P["ink"], HEAD)
    ow = odometer(cv, rx + 7, dy + 22, "6,000")
    cv.text(rx + ow + 12, dy + 23, "CYCLES", P["ink"])
    cv.text(rx + ow + 12, dy + 32, "of 18,400", P["cream_dk"])
    cv.text(rx + 7, dy + 47, "Gravity 1.0 → 0.7", P["ink"])
    cv.text(rx + 7, dy + 58, "Paid when you jump in", P["cream_dk"])
    bcx, bcy = rx + 24, dy + dh - 26
    resume_button(cv, bcx, bcy)
    cv.text(bcx + 22, bcy - 15, "RESUME", P["ink"], HEAD)
    keycap(cv, bcx + 22, bcy - 1, "TAB")
    keycap(cv, rx + rw - 48, bcy - 1, "UNDO")

    # ---- unlocks on a corkboard
    kx, ky, kw, kh = 501, 9, 212, 366
    corkboard(cv, kx, ky, kw, kh, legs_to=398)
    paper_strip(cv, kx + 12, ky + 12, "UNLOCKS", HEAD)
    unlock_list(cv, kx + 12, ky + 36, kw - 24, UNLOCKS, card_h=42, gap=5)

    # ---- desk things
    mug(cv, 26, 404)
    fx = 527
    for i, (n, t) in enumerate(SAVED):
        floppy(cv, fx + i * 58, 384, n, t, ["#3a5f8f", "#5a5f69", "#7a4a8a"][i], active=(i == 0))
    cv.rect(fx - 8, 435, 180, 15, P["wood_dk"])
    cv.rect(fx - 7, 436, 178, 14, "#5b3a26")
    cv.hline(fx - 7, 436, 178, "#7a5034")
    cv.ctext(fx + 82, 439, "SAVED BUILDS", P["cork_hi"])
    return cv

# ------------------------------------------------------------------ phone, 260 x 563 shown at 1.5x
PH_FIT = {"hw": "prints 1.4× faster", "nl": "the beat stutters", "mo": "God route open", "st": "faster smelts, short nights"}

def phone_top(cv, mx, my, mw):
    ty = my + 7
    cv.panel(mx + 7, ty, 112, 38, P["ink"], "#4b3e30", "#1d1712")
    halo_logo(cv, mx + 13, ty + 6)
    cv.text(mx + 41, ty + 6, "GOD'S", P["gold"], HEAD, shadow=P["gold_lo"])
    cv.text(mx + 41, ty + 20, "COMPUTER", P["gold"], HEAD, shadow=P["gold_lo"])
    rx = mx + mw - 8
    w1 = text_width("COMPLEXITY")
    cv.rtext(rx, ty + 5, "COMPLEXITY", P["ink"])
    odometer(cv, rx - w1 - 4 - 30, ty, "342")
    w2 = text_width("CYCLES")
    cv.rtext(rx, ty + 26, "CYCLES", P["ink"])
    odometer(cv, rx - w2 - 4 - 54, ty + 21, "18,400")
    return ty + 38

def nav(cv, x, y, w, on):
    half = (w - 4) // 2
    for i, (lab, extra) in enumerate([("Computer", ""), ("Unlocks", "1 NEW")]):
        kx = x + i * (half + 4)
        pressed = (i == 0) == (on == "c")
        face = P["cream_md"] if pressed else P["cream_hi"]
        cv.rrect(kx, y, half, 22, P["ink"])
        if pressed:
            cv.rect(kx + 1, y + 1, half - 2, 20, face)
            cv.hline(kx + 1, y + 1, half - 2, P["cream_lo"])
        else:
            cv.rect(kx + 1, y + 1, half - 2, 17, face)
            cv.hline(kx + 1, y + 18, half - 2, P["cream_lo"]); cv.rect(kx + 1, y + 19, half - 2, 2, P["ink2"])
        tw = text_width(lab) + (text_width(extra) + 10 if extra else 0)
        tx = kx + (half - tw) // 2 + (4 if pressed else 0)
        ty = y + 6 + (1 if pressed else 0)
        cv.text(tx, ty, lab, P["ink"])
        if extra:
            ex = tx + text_width(lab) + 5
            cv.rect(ex, ty - 2, text_width(extra) + 6, 11, P["red"])
            cv.text(ex + 3, ty, extra, P["paper"])
        if pressed:
            big_led(cv, kx + 6, y + 8, "+")

def phone():
    W, H = 260, 563
    cv = Canvas(W, H)
    sky(cv, H)
    mx, my, mw, mh = 4, 5, 252, 553
    machine_body(cv, mx, my, mw, mh)
    y = phone_top(cv, mx, my, mw) + 6
    vfd(cv, mx + 7, y, mw - 14, 21, ["Momentum paused at the gap."])
    y += 27
    # cartridge bay: cartridges with a lamp each, then what the build does to each game
    bx, bw, bh = mx + 7, mw - 14, 146
    cv.panel(bx, y, bw, bh, P["pit"], P["cream_lo"], P["cream_hi"], edge=P["ink"], inset=True)
    sw = (bw - 4) // 4
    base = y + 70
    for i, k in enumerate(ORDER):
        sx = bx + 2 + i * sw
        if i:
            cv.vline(sx, y + 4, 84, P["pit_lo"]); cv.vline(sx + 1, y + 4, 84, P["pit_hi"])
        ins = k == "mo"
        cw = 50
        cx = sx + (sw - cw) // 2 + 1
        if ins:
            cartridge(cv, cx, y + 11, k, w=cw, h=base - y - 9, label_h=36, name=False, inserted=True)
            cv.rect(cx - 3, base, cw + 6, 4, "#0c0a09")
            cv.hline(cx - 3, base - 1, cw + 6, P["gold_lo"]); cv.hline(cx - 3, base + 4, cw + 6, P["gold"])
        else:
            cartridge(cv, cx, y + 5, k, w=cw, h=64, label_h=36, name=False)
            cv.hline(cx - 2, base + 1, cw + 4, P["pit_hi"])
        sign = FIT[k][0]
        word = VERDICT[sign]
        tw = 10 + text_width(word)
        lx = sx + (sw - tw) // 2 + 1
        big_led(cv, lx, y + 77, sign)
        cv.text(lx + 10, y + 77, word, LEDC[sign])
    fy = y + 96
    cv.hline(bx + 4, fy - 5, bw - 8, P["pit_hi"])
    for j, k in enumerate(ORDER):
        ly = fy + j * 12
        nm = NAMES[k].replace(",", "")
        cv.text(bx + 6, ly, nm, GAME[k])
        cv.text(bx + 6 + text_width(nm) + 5, ly, PH_FIT[k], P["cream_hi"])
    y += bh + 6
    # faders
    dh = 148
    cv.panel(mx + 7, y, mw - 14, dh, P["deck"], P["deck_hi"], P["deck_lo"], edge=P["ink"])
    fw = (mw - 18) // 3
    for i, b in enumerate(BUILD):
        fx = mx + 9 + i * fw
        if i:
            cv.vline(fx - 1, y + 5, dh - 22, P["deck_lo"]); cv.vline(fx, y + 5, dh - 22, P["deck_hi"])
        fader(cv, fx + 1, y + 2, b, fw - 2, dh - 18, cursor=(b["key"] == "GRAVITY"), compact=True)
    cv.ctext(mx + mw // 2, y + dh - 13, "Bands: where each game plays best", P["cream_dk"])
    y += dh + 6
    # recompile
    rh = 64
    cv.panel(mx + 7, y, mw - 14, rh, P["deck"], P["deck_hi"], P["deck_lo"], edge=P["ink"])
    cv.text(mx + 14, y + 6, "RECOMPILE", P["ink"], HEAD)
    ow = odometer(cv, mx + 14, y + 20, "6,000")
    cv.text(mx + 14 + ow + 5, y + 21, "CYCLES", P["ink"])
    cv.text(mx + 14 + ow + 5, y + 30, "of 18,400", P["cream_dk"])
    cv.text(mx + 14, y + 41, "Gravity 1.0 → 0.7", P["ink"])
    cv.text(mx + 14, y + 52, "Paid when you jump in", P["cream_dk"])
    bcx, bcy = mx + 172, y + 24
    resume_button(cv, bcx, bcy, 13)
    cv.ctext(bcx, y + 45, "RESUME", P["ink"], HEAD)
    keycap(cv, mx + mw - 54, y + 18, "UNDO")
    y += rh + 6
    # saved builds
    cv.panel(mx + 7, y, mw - 14, 56, P["pit"], P["cream_lo"], P["cream_hi"], edge=P["ink"], inset=True)
    cv.text(mx + 13, y + 18, "SAVED", P["cream_md"]); cv.text(mx + 13, y + 28, "BUILDS", P["cream_md"])
    for i, (n, t) in enumerate(SAVED):
        floppy(cv, mx + 60 + i * 60, y + 4, n, t, ["#3a5f8f", "#5a5f69", "#7a4a8a"][i], active=(i == 0))
    y += 64
    nav(cv, mx + 7, my + mh - 30, mw - 14, "c")
    return cv

def phone_unlocks():
    W, H = 260, 563
    cv = Canvas(W, H)
    sky(cv, H)
    mx, my, mw, mh = 4, 5, 252, 553
    machine_body(cv, mx, my, mw, mh)
    y = phone_top(cv, mx, my, mw) + 7
    kh = my + mh - 38 - y
    corkboard(cv, mx + 7, y, mw - 14, kh)
    paper_strip(cv, mx + 19, y + 12, "UNLOCKS", HEAD)
    unlock_list(cv, mx + 19, y + 38, mw - 38, UNLOCKS, card_h=50, gap=10)
    nav(cv, mx + 7, my + mh - 30, mw - 14, "u")
    return cv

if __name__ == "__main__":
    import sys
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    cv = desktop()
    cv.save(out + "/px2-desktop.png", 1)
    cv.save("px2-desktop-2x.png", 2)
    phone().save(out + "/px2-phone.png", 1)
    phone().save("px2-phone-3x.png", 3)
    phone_unlocks().save(out + "/px2-phone-unlocks.png", 1)
    phone_unlocks().save("px2-phone-unlocks-3x.png", 3)
    print("ok")
