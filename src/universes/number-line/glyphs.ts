// Number Line's own numerals: a heavy geometric face drawn in code, so the
// notes, counts, scores and grades look the same on every device and belong
// to this game alone. Each glyph is a few centre lines on a 100-unit cap
// height, stroked at a chosen weight with square ends, like a rule drawn
// with a broad pen. The same outlines draw on the play canvas and, as inline
// SVG, on the setlist and results.
//
// Coordinates: x right, y down, the cap height from y 0 to y 100. A glyph's
// centre lines sit half a stroke inside its box at the default weight.

/** A stroke: points, and whether it closes on itself. */
interface Stroke {
  pts: readonly (readonly [number, number])[];
  closed: boolean;
}

interface Glyph {
  /** Advance, units. */
  w: number;
  strokes: readonly Stroke[];
  /** Square blocks [x, y, w, h], for dots. */
  blocks?: readonly (readonly [number, number, number, number])[];
}

/** The weight the outlines are drawn for: centre lines sit this far in, halved. */
export const BASE_WEIGHT = 17;
/** Space between glyphs, units. */
export const TRACK = 9;

const H = BASE_WEIGHT / 2;
const TOP = H;
const BOT = 100 - H;
const D = 62; // digit advance

type P = readonly [number, number];

/** Points along an elliptical arc, angles in degrees, 0 at 3 o'clock, clockwise (y down). */
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): P[] {
  const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) / 6));
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}

/** Points along a quadratic curve. */
function quad(p0: P, c: P, p1: P, n = 14): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]);
  }
  return out;
}

/** Points along a cubic curve. */
function cubic(p0: P, c0: P, c1: P, p1: P, n = 18): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * c0[0] + 3 * u * t * t * c1[0] + t * t * t * p1[0],
      u * u * u * p0[1] + 3 * u * u * t * c0[1] + 3 * u * t * t * c1[1] + t * t * t * p1[1],
    ]);
  }
  return out;
}

const open = (...parts: P[][]): Stroke => ({ pts: parts.flat(), closed: false });
const shut = (...parts: P[][]): Stroke => ({ pts: parts.flat(), closed: true });
const pts = (...p: P[]): P[] => p;

const L = H; // left edge of a digit's centre lines
const R = D - H; // right edge
const CX = D / 2;
const RX = (R - L) / 2;

const GLYPHS: Record<string, Glyph> = {
  // A stadium: straight sides, round ends.
  '0': { w: D, strokes: [shut(arc(CX, TOP + RX, RX, RX, 180, 360), arc(CX, BOT - RX, RX, RX, 0, 180))] },
  '1': { w: D, strokes: [open(pts([12, 30], [37, TOP], [37, BOT]))] },
  '2': {
    w: D,
    strokes: [open(arc(CX, TOP + 21, RX, 21, 192, 360), cubic([R, TOP + 21], [R, 52], [30, 62], [L, BOT]), pts([R + 3, BOT]))],
  },
  '3': {
    w: D,
    strokes: [
      open(arc(CX - 1, TOP + 20, RX - 2, 20, 200, 450), pts([22, TOP + 40])),
      open(pts([24, TOP + 40]), arc(CX, BOT - 22, RX, 22, 270, 520)),
    ],
  },
  '4': { w: D, strokes: [open(pts([42, BOT], [42, TOP], [L - 1, 67], [R + 3, 67]))] },
  '5': {
    w: D,
    strokes: [open(pts([R - 1, TOP], [15, TOP], [13, 49]), arc(CX, 66, RX, BOT - 66, 222, 505))],
  },
  '6': {
    w: D,
    strokes: [
      shut(arc(CX, 67, RX, BOT - 67, 0, 360)),
      open(quad([L + 0.3, 64], [L + 2, 18], [47, TOP])),
    ],
  },
  '7': { w: D, strokes: [open(pts([L - 1, TOP], [R, TOP], [24, BOT]))] },
  '8': {
    w: D,
    strokes: [shut(arc(CX, TOP + 20, RX - 3.5, 20, 0, 360)), shut(arc(CX, BOT - 22, RX, 22, 0, 360))],
  },
  '9': {
    w: D,
    strokes: [
      shut(arc(CX, 33, RX, 33 - TOP, 0, 360)),
      open(quad([R - 0.3, 36], [R - 2, 82], [15, BOT])),
    ],
  },
  S: {
    w: D,
    strokes: [
      open(
        cubic([R - 1, 22], [R - 6, 11], [42, TOP], [CX, TOP]),
        cubic([CX, TOP], [16, TOP], [L, 15], [L, 28]).slice(1),
        cubic([L, 28], [L, 42], [20, 46], [CX, 49]).slice(1),
        cubic([CX, 49], [44, 52], [R, 57], [R, 71]).slice(1),
        cubic([R, 71], [R, 85], [46, BOT], [CX, BOT]).slice(1),
        cubic([CX, BOT], [16, BOT], [L + 1, 88], [L - 1, 77]).slice(1),
      ),
    ],
  },
  A: { w: 66, strokes: [open(pts([6, BOT + 0.5], [33, TOP], [60, BOT + 0.5])), open(pts([16, 67], [50, 67]))] },
  B: {
    w: D,
    strokes: [
      open(pts([12, 50]), pts([34, 50]), arc(34, 71, RX - 1.5, BOT - 71, 270, 450).slice(1), pts([12, BOT], [12, TOP], [31, TOP]), arc(31, 29.5, 20, 21, 270, 450).slice(1), pts([12, 50])),
    ],
  },
  C: { w: D, strokes: [open(arc(CX, TOP + RX, RX, RX, 325, 180), arc(CX, BOT - RX, RX, RX, 180, 35))] },
  D: { w: D, strokes: [shut(pts([12, TOP], [29, TOP]), arc(29, TOP + 23, R - 29, 23, 270, 360), arc(29, BOT - 23, R - 29, 23, 0, 90), pts([12, BOT]))] },
  F: { w: 58, strokes: [open(pts([51, TOP], [12, TOP], [12, BOT])), open(pts([12, 50], [45, 50]))] },
  E: { w: 56, strokes: [open(pts([49, TOP], [12, TOP], [12, BOT], [50, BOT])), open(pts([12, 50], [44, 50]))] },
  G: {
    w: D,
    strokes: [open(arc(CX, TOP + RX, RX, RX, 325, 180), arc(CX, BOT - RX, RX, RX, 180, 0), pts([R, 56], [CX + 3, 56]))],
  },
  H: { w: 60, strokes: [open(pts([H, TOP - H], [H, 100])), open(pts([60 - H, TOP - H], [60 - H, 100])), open(pts([H, 50], [60 - H, 50]))] },
  I: { w: 17, strokes: [open(pts([H, 0], [H, 100]))] },
  J: { w: 52, strokes: [open(pts([52 - H, 0], [52 - H, 70]), arc(26, 70, 26 - H, BOT - 70, 0, 165))] },
  K: { w: 60, strokes: [open(pts([H, 0], [H, 100])), open(pts([55, 0.5], [H, 66])), open(pts([25, 47], [57, 99.5]))] },
  L: { w: 50, strokes: [open(pts([12, 0], [12, BOT], [49, BOT]))] },
  M: { w: 76, strokes: [open(pts([H, 100], [H, TOP], [38, 72], [76 - H, TOP], [76 - H, 100]))] },
  N: { w: 62, strokes: [open(pts([H, 100], [H, TOP], [62 - H, BOT], [62 - H, 0]))] },
  O: { w: 68, strokes: [shut(arc(34, TOP + 25.5, 25.5, 25.5, 180, 360), arc(34, BOT - 25.5, 25.5, 25.5, 0, 180))] },
  P: { w: 60, strokes: [open(pts([12, 100], [12, TOP], [30, TOP]), arc(30, 30, 21.5, 30 - TOP, 270, 450).slice(1), pts([12, 51.5]))] },
  Q: { w: 68, strokes: [shut(arc(34, TOP + 25.5, 25.5, 25.5, 180, 360), arc(34, BOT - 25.5, 25.5, 25.5, 0, 180)), open(pts([40, 70], [64, 102]))] },
  R: {
    w: 62,
    strokes: [open(pts([12, 100], [12, TOP], [30, TOP]), arc(30, 30, 21.5, 30 - TOP, 270, 450).slice(1), pts([12, 51.5])), open(pts([30, 51.5], [56, 100]))],
  },
  T: { w: 58, strokes: [open(pts([0, TOP], [58, TOP])), open(pts([29, TOP], [29, 100]))] },
  U: { w: D, strokes: [open(pts([L, 0], [L, BOT - RX]), arc(CX, BOT - RX, RX, RX, 180, 0).slice(1), pts([R, 0]))] },
  V: { w: 64, strokes: [open(pts([3, -1], [32, BOT], [61, -1]))] },
  W: { w: 92, strokes: [open(pts([3, -1], [24, BOT], [46, 26], [68, BOT], [89, -1]))] },
  X: { w: 62, strokes: [open(pts([5, -1], [57, 101])), open(pts([57, -1], [5, 101]))] },
  Y: { w: 62, strokes: [open(pts([4, -1], [31, 50])), open(pts([58, -1], [31, 50], [31, 100]))] },
  Z: { w: 58, strokes: [open(pts([6, TOP], [51, TOP], [8, BOT], [53, BOT]))] },
  "'": { w: 22, strokes: [open(pts([11, 0], [11, 24], [5, 38]))] },
  '!': { w: 28, strokes: [open(pts([14, 0], [14, 66]))], blocks: [[5.5, 100 - BASE_WEIGHT, BASE_WEIGHT, BASE_WEIGHT]] },
  '?': {
    w: 56,
    strokes: [open(arc(28, 27, 19.5, 18.5, 195, 385), quad([46.3, 34.8], [30, 42], [30, 54]).slice(1), pts([30, 66]))],
    blocks: [[21.5, 100 - BASE_WEIGHT, BASE_WEIGHT, BASE_WEIGHT]],
  },
  '/': { w: 50, strokes: [open(pts([44, -2], [6, 102]))] },
  '↑': { w: 58, strokes: [open(pts([29, 100], [29, 10])), open(pts([5, 34], [29, 10], [53, 34]))] },
  '↓': { w: 58, strokes: [open(pts([29, 0], [29, 90])), open(pts([5, 66], [29, 90], [53, 66]))] },
  '·': { w: 28, strokes: [], blocks: [[5.5, 50 - H, BASE_WEIGHT, BASE_WEIGHT]] },
  '+': { w: D, strokes: [open(pts([CX, 28], [CX, 76])), open(pts([7, 52], [55, 52]))] },
  '±': { w: D, strokes: [open(pts([CX, 14], [CX, 58])), open(pts([7, 36], [55, 36])), open(pts([7, BOT], [55, BOT]))] },
  '-': { w: 52, strokes: [open(pts([8, 52], [44, 52]))] },
  '×': { w: D, strokes: [open(pts([13, 33], [49, 71])), open(pts([49, 33], [13, 71]))] },
  '.': { w: 28, strokes: [], blocks: [[5, 100 - BASE_WEIGHT, BASE_WEIGHT, BASE_WEIGHT]] },
  ',': { w: 28, strokes: [open(pts([14, 100 - BASE_WEIGHT], [14, 100], [7, 116]))] },
  ':': { w: 28, strokes: [], blocks: [[5, 26, BASE_WEIGHT, BASE_WEIGHT], [5, 100 - BASE_WEIGHT, BASE_WEIGHT, BASE_WEIGHT]] },
  '%': {
    w: 74,
    strokes: [open(pts([60, TOP], [14, BOT]))],
    blocks: [
      [0, 0, 22, 22],
      [52, 78, 22, 22],
    ],
  },
  ' ': { w: 30, strokes: [] },
};
GLYPHS['−'] = GLYPHS['-']!;
GLYPHS['’'] = GLYPHS["'"]!;

/** Whether every character of `text` has a glyph. */
export function canSet(text: string): boolean {
  for (const ch of text) if (!GLYPHS[ch]) return false;
  return true;
}

function glyphOf(ch: string): Glyph {
  return GLYPHS[ch] ?? GLYPHS[' ']!;
}

/** Width of `text` set at cap height `size` px. */
export function measure(text: string, size: number, tracking = TRACK): number {
  let w = 0;
  let n = 0;
  for (const ch of text) {
    w += glyphOf(ch).w;
    n++;
  }
  return ((w + Math.max(0, n - 1) * tracking) * size) / 100;
}

export interface SetOptions {
  /** Stroke weight in units (17 is the face's own). */
  weight?: number;
  align?: 'left' | 'center' | 'right';
  tracking?: number;
}

/**
 * Set `text` on a canvas with its baseline (the bottom of the caps) at `y`.
 * Uses the context's current fillStyle for both strokes and dots.
 */
export function drawGlyphs(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, opts: SetOptions = {}): number {
  const weight = opts.weight ?? BASE_WEIGHT;
  const tracking = opts.tracking ?? TRACK;
  const width = measure(text, size, tracking);
  const s = size / 100;
  let gx = opts.align === 'center' ? x - width / 2 : opts.align === 'right' ? x - width : x;
  c.save();
  c.strokeStyle = c.fillStyle;
  c.lineCap = 'butt';
  c.lineJoin = 'miter';
  c.miterLimit = 2.2;
  c.lineWidth = weight * s;
  c.beginPath();
  for (const ch of text) {
    const gl = glyphOf(ch);
    const ox = gx;
    const oy = y - size;
    for (const st of gl.strokes) {
      const p = st.pts;
      c.moveTo(ox + p[0]![0] * s, oy + p[0]![1] * s);
      for (let i = 1; i < p.length; i++) c.lineTo(ox + p[i]![0] * s, oy + p[i]![1] * s);
      if (st.closed) c.closePath();
    }
    gx += (gl.w + tracking) * s;
  }
  c.stroke();
  gx = opts.align === 'center' ? x - width / 2 : opts.align === 'right' ? x - width : x;
  for (const ch of text) {
    const gl = glyphOf(ch);
    const grow = (weight - BASE_WEIGHT) / 2;
    for (const b of gl.blocks ?? []) c.fillRect(gx + (b[0] - grow) * s, y - size + (b[1] - grow) * s, (b[2] + 2 * grow) * s, (b[3] + 2 * grow) * s);
    gx += (gl.w + tracking) * s;
  }
  c.restore();
  return width;
}

const f = (n: number) => (Math.round(n * 10) / 10).toString();

/** The centre-line path of `text` in units, starting at x = 0, and its width. */
export function glyphPath(text: string, tracking = TRACK): { d: string; blocks: string; width: number } {
  let gx = 0;
  const d: string[] = [];
  const blocks: string[] = [];
  let n = 0;
  for (const ch of text) {
    const gl = glyphOf(ch);
    for (const st of gl.strokes) {
      d.push(`M${st.pts.map((p) => `${f(gx + p[0])} ${f(p[1])}`).join('L')}${st.closed ? 'Z' : ''}`);
    }
    for (const b of gl.blocks ?? []) blocks.push(`M${f(gx + b[0])} ${f(b[1])}h${f(b[2])}v${f(b[3])}h${f(-b[2])}Z`);
    gx += gl.w + tracking;
    n++;
  }
  return { d: d.join(''), blocks: blocks.join(''), width: Math.max(0, gx - (n > 0 ? tracking : 0)) };
}

/**
 * `text` as an inline SVG, `size` px of cap height, coloured by currentColor.
 * Labelled for screen readers (the glyphs themselves are only lines); an
 * empty label hides it from them, for numerals a parent already names.
 */
export function glyphSvg(text: string, size: number, opts: { weight?: number; label?: string; cls?: string; tracking?: number } = {}): string {
  const weight = opts.weight ?? BASE_WEIGHT;
  const { d, blocks, width } = glyphPath(text, opts.tracking ?? TRACK);
  const pad = Math.max(0, weight / 2 - H) + 1;
  const vw = width + 2 * pad;
  const vh = 100 + 2 * pad + (text.includes(',') ? 16 : 0);
  const px = (u: number) => f((u * size) / 100);
  const label = (opts.label ?? text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return (
    `<svg class="nl-gl${opts.cls ? ` ${opts.cls}` : ''}" width="${px(vw)}" height="${px(vh)}" viewBox="${f(-pad)} ${f(-pad)} ${f(vw)} ${f(vh)}" ${a11y}>` +
    (d ? `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${weight}" stroke-linecap="butt" stroke-linejoin="miter" stroke-miterlimit="2.2"/>` : '') +
    (blocks ? `<path d="${blocks}" fill="currentColor"/>` : '') +
    '</svg>'
  );
}
