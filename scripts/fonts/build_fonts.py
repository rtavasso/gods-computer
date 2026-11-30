"""Build God's Computer's two pixel fonts as web fonts.

    python3 -m pip install fonttools brotli   # once
    python3 scripts/fonts/build_fonts.py

Writes src/ui/fonts/gc-body.woff2 and gc-head.woff2 from the glyphs in
sources.py, and src/ui/px/glyphs.ts with the same glyphs for drawing text
into canvas art. One pixel of a glyph is 100 font units, so at a font size of
11 px (body) or 13 px (heading) times the screen's pixel scale, every glyph
pixel lands on whole pixels of the screen's art.

- Body: 5x7 with lowercase, 9 rows, baseline under row 6. Line 11 pixels.
- Heading: heavy caps with 2-pixel stems, 11 rows, baseline under row 8.
  Line 13 pixels. Lowercase maps to the capitals.
"""
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

from sources import BODY_SRC, HEAD_SRC

UNIT = 100
FIXED_TIME = 3_847_000_000  # font timestamps count seconds from 1904; fixed so builds repeat
OUT = Path(__file__).resolve().parents[2] / "src" / "ui" / "fonts"


def parse(src, rows):
    glyphs = {}
    lines = src.strip("\n").split("\n")
    i = 0
    while i < len(lines):
        ch = lines[i]
        if ch == "":
            i += 1
            continue
        bits = lines[i + 1].split("|")
        w = max(len(b) for b in bits)
        bits = [b.ljust(w, ".") for b in bits] + ["." * w] * (rows - len(bits))
        glyphs[ch] = (w, bits)
        i += 2
    return glyphs


def outline(bits, top_row_y):
    """Trace the lit pixels into closed outlines (clockwise, fill on the right),
    so neighbouring pixels share no inner edges and nothing seams when drawn."""
    edges = {}  # start point -> list of end points

    def add(a, b):
        back = edges.get(b)
        if back and a in back:  # the neighbour's opposite edge: an inner edge, drop both
            back.remove(a)
            if not back:
                del edges[b]
            return
        edges.setdefault(a, []).append(b)

    for r, row in enumerate(bits):
        y = top_row_y - r - 1  # bottom of this row, in pixels
        for x, c in enumerate(row):
            if c != "#":
                continue
            add((x, y), (x, y + 1))          # up the left side
            add((x, y + 1), (x + 1, y + 1))  # along the top
            add((x + 1, y + 1), (x + 1, y))  # down the right side
            add((x + 1, y), (x, y))          # back along the bottom

    def turn(prev, cur, nxt):
        """Cross product sign: negative is a right turn."""
        ax, ay = cur[0] - prev[0], cur[1] - prev[1]
        bx, by = nxt[0] - cur[0], nxt[1] - cur[1]
        return ax * by - ay * bx

    pen = TTGlyphPen(None)
    while edges:
        start = min(edges)
        loop = [start]
        cur = edges[start].pop(0)
        if not edges[start]:
            del edges[start]
        prev = start
        while cur != start:
            loop.append(cur)
            outs = edges[cur]
            nxt = min(outs, key=lambda n: turn(prev, cur, n)) if len(outs) > 1 else outs[0]
            outs.remove(nxt)
            if not outs:
                del edges[cur]
            prev, cur = cur, nxt
        # drop points in the middle of straight runs
        pts = [p for i, p in enumerate(loop) if turn(loop[i - 1], p, loop[(i + 1) % len(loop)]) != 0]
        pen.moveTo((pts[0][0] * UNIT, pts[0][1] * UNIT))
        for px, py in pts[1:]:
            pen.lineTo((px * UNIT, py * UNIT))
        pen.closePath()
    return pen.glyph()


def build(family, style, src, rows, cap_rows, space, gap, upm, ascent, descent, lower_to_upper, out):
    glyphs = parse(src, rows)
    names = {".notdef": None, "space": " "}
    cmap = {32: "space"}
    for ch in glyphs:
        name = "uni%04X" % ord(ch)
        names[name] = ch
        cmap[ord(ch)] = name
    if lower_to_upper:
        for c in range(ord("a"), ord("z") + 1):
            up = chr(c).upper()
            if up in glyphs and c not in cmap:
                cmap[c] = "uni%04X" % ord(up)
    order = list(names)

    fb = FontBuilder(upm, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    top = cap_rows  # row 0's top edge sits cap_rows pixels above the baseline
    outlines, metrics = {}, {}
    empty = TTGlyphPen(None).glyph()
    for name in order:
        ch = names[name]
        if ch is None:  # .notdef: an empty box the width of a space
            outlines[name] = empty
            metrics[name] = ((space + gap) * UNIT, 0)
        elif ch == " ":
            outlines[name] = empty
            metrics[name] = ((space + gap) * UNIT, 0)
        else:
            w, bits = glyphs[ch]
            outlines[name] = outline(bits, top)
            metrics[name] = ((w + gap) * UNIT, 0)
    fb.setupGlyf(outlines)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=ascent, descent=-descent, lineGap=0)
    fb.setupNameTable({"familyName": family, "styleName": style, "psName": family.replace(" ", "") + "-" + style})
    fb.setupOS2(
        sTypoAscender=ascent,
        sTypoDescender=-descent,
        sTypoLineGap=0,
        usWinAscent=ascent,
        usWinDescent=descent,
        sCapHeight=cap_rows * UNIT,
        sxHeight=5 * UNIT,
        fsType=0,
    )
    fb.setupPost(isFixedPitch=0)
    fb.updateHead(created=FIXED_TIME, modified=FIXED_TIME)  # same bytes on every build
    fb.font.flavor = "woff2"
    OUT.mkdir(parents=True, exist_ok=True)
    fb.save(str(OUT / out))
    print(f"{out}: {len(glyphs)} glyphs, {(OUT / out).stat().st_size} bytes")


def write_ts():
    import json
    body, head = parse(BODY_SRC, 9), parse(HEAD_SRC, 11)
    def table(g):
        return "{\n" + "".join(f"    {json.dumps(ch, ensure_ascii=False)}: {json.dumps('|'.join(bits))},\n" for ch, (w, bits) in g.items()) + "  }"
    ts = (
        "// Generated by scripts/fonts/build_fonts.py from scripts/fonts/sources.py. Do not edit.\n"
        "// Each glyph's rows joined by '|' ('#' lit). The same glyphs as the web fonts.\n"
        "export interface PixelFont { rows: number; base: number; space: number; gap: number; line: number; glyphs: Readonly<Record<string, string>> }\n\n"
        f"export const BODY: PixelFont = {{\n  rows: 9,\n  base: 7,\n  space: 3,\n  gap: 1,\n  line: 11,\n  glyphs: {table(body)},\n}};\n\n"
        f"export const HEAD: PixelFont = {{\n  rows: 11,\n  base: 9,\n  space: 4,\n  gap: 1,\n  line: 13,\n  glyphs: {table(head)},\n}};\n"
    )
    out = OUT.parent / "px" / "glyphs.ts"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(ts, encoding="utf-8")
    print(f"{out.name}: {len(body)} + {len(head)} glyphs")


if __name__ == "__main__":
    write_ts()
    # Body: 9 rows, 7 above the baseline; line 11 = 8 up + 3 down.
    build("GC Body", "Regular", BODY_SRC, 9, 7, 3, 1, 1100, 800, 300, False, "gc-body.woff2")
    # Heading: 11 rows, 9 above the baseline; line 13 = 10 up + 3 down.
    build("GC Head", "Regular", HEAD_SRC, 11, 9, 4, 1, 1300, 1000, 300, True, "gc-head.woff2")
