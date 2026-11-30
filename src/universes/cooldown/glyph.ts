// Cooldown's lettering: a stroke typeface drawn here, on a 4 x 6 grid with
// chamfered corners, so titles, numbers and keys look like this game and no
// other. The same strokes draw in the DOM (as SVG) and on the lane's canvas.
// Body text stays in the reader's own sans; this is for display only.

/** Each glyph: its advance width in grid units and its strokes as an SVG path on the 4 x 6 grid. */
const G: Record<string, [number, string]> = {
  A: [4, 'M0 6V1L1 0H3L4 1V6M0 3.5H4'],
  B: [4, 'M0 3H3L4 2V1L3 0H0V6H3L4 5V4L3 3'],
  C: [4, 'M4 0H1L0 1V5L1 6H4'],
  D: [4, 'M0 0H3L4 1V5L3 6H0Z'],
  E: [4, 'M4 0H0V6H4M0 3H3'],
  F: [4, 'M4 0H0V6M0 3H3'],
  G: [4, 'M4 1L3 0H1L0 1V5L1 6H4V3.5H2.4'],
  H: [4, 'M0 0V6M4 0V6M0 3H4'],
  I: [2, 'M0 0H2M1 0V6M0 6H2'],
  J: [4, 'M4 0V5L3 6H1L0 5'],
  K: [4, 'M0 0V6M4 0L1 3H0M1 3L4 6'],
  L: [4, 'M0 0V6H4'],
  M: [5, 'M0 6V0L2.5 3L5 0V6'],
  N: [4, 'M0 6V0L4 6V0'],
  O: [4, 'M1 0H3L4 1V5L3 6H1L0 5V1Z'],
  P: [4, 'M0 6V0H3L4 1V2L3 3H0'],
  Q: [4, 'M1 0H3L4 1V5L3 6H1L0 5V1ZM2.6 4.6L4 6.2'],
  R: [4, 'M0 6V0H3L4 1V2L3 3H0M2 3L4 6'],
  S: [4, 'M4 1L3 0H1L0 1V2L1 3H3L4 4V5L3 6H1L0 5'],
  T: [4, 'M0 0H4M2 0V6'],
  U: [4, 'M0 0V5L1 6H3L4 5V0'],
  V: [4, 'M0 0L2 6L4 0'],
  W: [5, 'M0 0L1 6L2.5 2.6L4 6L5 0'],
  X: [4, 'M0 0L4 6M4 0L0 6'],
  Y: [4, 'M0 0L2 3L4 0M2 3V6'],
  Z: [4, 'M0 0H4L0 6H4'],
  '0': [4, 'M1 0H3L4 1V5L3 6H1L0 5V1ZM1.2 4.4L2.8 1.6'],
  '1': [3, 'M0.6 1L2 0V6M0.6 6H3'],
  '2': [4, 'M0 1L1 0H3L4 1V2L0 6H4'],
  '3': [4, 'M0 1L1 0H3L4 1V2L3 3H1.5M3 3L4 4V5L3 6H1L0 5'],
  '4': [4, 'M3 6V0L0 4H4'],
  '5': [4, 'M4 0H0V3H3L4 4V5L3 6H0'],
  '6': [4, 'M3.5 0H1L0 1V5L1 6H3L4 5V4L3 3H0'],
  '7': [4, 'M0 0H4V1L1.6 6'],
  '8': [4, 'M1 3L0 2V1L1 0H3L4 1V2L3 3ZM1 3L0 4V5L1 6H3L4 5V4L3 3'],
  '9': [4, 'M4 3H1L0 2V1L1 0H3L4 1V5L3 6H0.5'],
  ' ': [2.2, ''],
  ':': [1, 'M0.5 1.7V2.3M0.5 4.3V4.9'],
  '.': [1, 'M0.5 5.5V6'],
  ',': [1, 'M0.7 5.3L0.2 7'],
  "'": [1, 'M0.5 0V1.6'],
  '/': [3, 'M3 0L0 6'],
  '+': [4, 'M0 3H4M2 1V5'],
  '-': [3, 'M0 3H3'],
  '%': [4, 'M0 6L4 0M0.4 0.4V1.6M3.6 4.4V5.6'],
  '!': [1, 'M0.5 0V4M0.5 5.4V6'],
  '?': [4, 'M0 1L1 0H3L4 1V2L2 3.5V4.2M2 5.4V6'],
  '·': [1, 'M0.5 3V3.3'],
  x: [3, 'M0 2L3 6M3 2L0 6'],
};

export interface GlyphOpts {
  /** Cap height in px. */
  size: number;
  /** Stroke weight as a share of the cap height (0.1 light, 0.16 bold). */
  weight?: number;
  /** Extra space between letters, in grid units. */
  track?: number;
  color?: string;
  /** A gradient or other paint, as an SVG paint server id defined in `defs`. */
  paint?: string;
  defs?: string;
  cls?: string;
}

/** The whole string's path on the grid, with its width; unknown characters are skipped. */
export function glyphPath(text: string, track = 1.1): { d: string; width: number } {
  let x = 0;
  const parts: string[] = [];
  for (const raw of text) {
    const ch = raw === 'x' ? 'x' : raw.toUpperCase();
    const g = G[ch];
    if (!g) continue;
    if (g[1]) parts.push(shift(g[1], x));
    x += g[0] + track;
  }
  return { d: parts.join(''), width: Math.max(0, x - track) };
}

/** Moves a path's absolute x coordinates along by dx. Paths here use only M, L, H, V and Z. */
function shift(d: string, dx: number): string {
  if (dx === 0) return d;
  let out = '';
  const re = /([MLHVZ])([^MLHVZ]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const cmd = m[1]!;
    const nums = m[2]!.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (cmd === 'H') out += `H${r2(nums[0]! + dx)}`;
    else if (cmd === 'M' || cmd === 'L') out += `${cmd}${r2(nums[0]! + dx)} ${nums[1]}`;
    else if (cmd === 'V') out += `V${nums[0]}`;
    else out += 'Z';
  }
  return out;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

const escAttr = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Lettering as an inline SVG, labelled with its text for screen readers and tests. */
export function svgText(text: string, o: GlyphOpts): string {
  const weight = o.weight ?? 0.13;
  const { d, width } = glyphPath(text, o.track ?? 1.1);
  const sw = 6 * weight * 1.25;
  const pad = sw / 2 + 0.05;
  const vw = width + pad * 2;
  const vh = 6 + pad * 2 + (/[,Q]/.test(text.toUpperCase()) ? 1 : 0);
  const px = o.size / 6;
  const stroke = o.paint ? `url(#${o.paint})` : (o.color ?? 'currentColor');
  return `<svg class="gt${o.cls ? ` ${o.cls}` : ''}" role="img" aria-label="${escAttr(text)}" viewBox="${r2(-pad)} ${r2(-pad)} ${r2(vw)} ${r2(vh)}" width="${r2(vw * px)}" height="${r2(vh * px)}">${o.defs ? `<defs>${o.defs}</defs>` : ''}<title>${escAttr(text)}</title><path d="${d}" fill="none" stroke="${stroke}" stroke-width="${r2(sw)}" stroke-linecap="square" stroke-linejoin="miter" stroke-miterlimit="2"/></svg>`;
}

const pathCache = new Map<string, { p: Path2D; width: number }>();

/**
 * Lettering on a canvas, centred on x (or from x when align is 'left'), with y
 * the vertical middle. Outlined in `halo` so it reads over the lane.
 */
export function drawGlyphs(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  opts: { halo?: string; weight?: number; align?: 'center' | 'left' | 'right' } = {},
): number {
  if (typeof Path2D !== 'function') return 0;
  let hit = pathCache.get(text);
  if (!hit) {
    const { d, width } = glyphPath(text);
    hit = { p: new Path2D(d), width };
    if (pathCache.size > 400) pathCache.clear();
    pathCache.set(text, hit);
  }
  const k = size / 6;
  const w = hit.width * k;
  const x0 = opts.align === 'left' ? x : opts.align === 'right' ? x - w : x - w / 2;
  g.save();
  g.translate(x0, y - size / 2);
  g.scale(k, k);
  g.lineCap = 'square';
  g.lineJoin = 'miter';
  g.miterLimit = 2;
  const sw = 6 * (opts.weight ?? 0.15) * 1.25;
  if (opts.halo) {
    g.strokeStyle = opts.halo;
    g.lineWidth = sw + 2.4 / k;
    g.stroke(hit.p);
  }
  g.strokeStyle = color;
  g.lineWidth = sw;
  g.stroke(hit.p);
  g.restore();
  return w;
}
