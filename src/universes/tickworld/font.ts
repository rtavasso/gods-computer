// "Tidewrite": Tickworld's own pixel typeface, drawn here glyph by glyph.
// Capitals stand 7 pixels tall, the small letters 5, with 2-pixel tails on
// g, j, p, q and y. Figures are all 4 wide so numbers never jitter.
import { Pix, c32, type AnyCanvas, type Ctx2D } from './px.ts';

/** Rows from the top of the capitals; '#' is ink. Glyphs shorter than 9 rows are padded below. */
const G: Record<string, string[]> = {
  A: ['.##.', '#..#', '#..#', '####', '#..#', '#..#', '#..#'],
  B: ['###.', '#..#', '#..#', '###.', '#..#', '#..#', '###.'],
  C: ['.###', '#...', '#...', '#...', '#...', '#...', '.###'],
  D: ['###.', '#..#', '#..#', '#..#', '#..#', '#..#', '###.'],
  E: ['####', '#...', '#...', '###.', '#...', '#...', '####'],
  F: ['####', '#...', '#...', '###.', '#...', '#...', '#...'],
  G: ['.###', '#...', '#...', '#.##', '#..#', '#..#', '.###'],
  H: ['#..#', '#..#', '#..#', '####', '#..#', '#..#', '#..#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  J: ['..##', '...#', '...#', '...#', '...#', '#..#', '.##.'],
  K: ['#..#', '#..#', '#.#.', '##..', '#.#.', '#..#', '#..#'],
  L: ['#...', '#...', '#...', '#...', '#...', '#...', '####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#..#', '##.#', '##.#', '#.##', '#.##', '#..#', '#..#'],
  O: ['.##.', '#..#', '#..#', '#..#', '#..#', '#..#', '.##.'],
  P: ['###.', '#..#', '#..#', '###.', '#...', '#...', '#...'],
  Q: ['.##.', '#..#', '#..#', '#..#', '#..#', '#.#.', '.#.#'],
  R: ['###.', '#..#', '#..#', '###.', '#.#.', '#..#', '#..#'],
  S: ['.###', '#...', '#...', '.##.', '...#', '...#', '###.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#..#', '#..#', '#..#', '#..#', '#..#', '#..#', '.##.'],
  V: ['#...#', '#...#', '#...#', '.#.#.', '.#.#.', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['####', '...#', '..#.', '.#..', '#...', '#...', '####'],
  a: ['....', '....', '.##.', '...#', '.###', '#..#', '.###'],
  b: ['#...', '#...', '###.', '#..#', '#..#', '#..#', '###.'],
  c: ['...', '...', '.##', '#..', '#..', '#..', '.##'],
  d: ['...#', '...#', '.###', '#..#', '#..#', '#..#', '.###'],
  e: ['....', '....', '.##.', '#..#', '####', '#...', '.###'],
  f: ['.##', '#..', '###', '#..', '#..', '#..', '#..'],
  g: ['....', '....', '.###', '#..#', '#..#', '#..#', '.###', '...#', '.##.'],
  h: ['#...', '#...', '###.', '#..#', '#..#', '#..#', '#..#'],
  i: ['#', '.', '#', '#', '#', '#', '#'],
  j: ['.#', '..', '.#', '.#', '.#', '.#', '.#', '.#', '#.'],
  k: ['#...', '#...', '#..#', '#.#.', '##..', '#.#.', '#..#'],
  l: ['#.', '#.', '#.', '#.', '#.', '#.', '.#'],
  m: ['.....', '.....', '####.', '#.#.#', '#.#.#', '#.#.#', '#.#.#'],
  n: ['....', '....', '###.', '#..#', '#..#', '#..#', '#..#'],
  o: ['....', '....', '.##.', '#..#', '#..#', '#..#', '.##.'],
  p: ['....', '....', '###.', '#..#', '#..#', '#..#', '###.', '#...', '#...'],
  q: ['....', '....', '.###', '#..#', '#..#', '#..#', '.###', '...#', '...#'],
  r: ['...', '...', '#.#', '##.', '#..', '#..', '#..'],
  s: ['....', '....', '.###', '#...', '.##.', '...#', '###.'],
  t: ['...', '#..', '###', '#..', '#..', '#..', '.##'],
  u: ['....', '....', '#..#', '#..#', '#..#', '#..#', '.###'],
  v: ['.....', '.....', '#...#', '#...#', '.#.#.', '.#.#.', '..#..'],
  w: ['.....', '.....', '#...#', '#...#', '#.#.#', '#.#.#', '.#.#.'],
  x: ['....', '....', '#..#', '#..#', '.##.', '#..#', '#..#'],
  y: ['....', '....', '#..#', '#..#', '#..#', '#..#', '.###', '...#', '.##.'],
  z: ['....', '....', '####', '...#', '.##.', '#...', '####'],
  '0': ['.##.', '#..#', '#.##', '##.#', '#..#', '#..#', '.##.'],
  '1': ['.#..', '##..', '.#..', '.#..', '.#..', '.#..', '###.'],
  '2': ['.##.', '#..#', '...#', '..#.', '.#..', '#...', '####'],
  '3': ['###.', '...#', '...#', '.##.', '...#', '...#', '###.'],
  '4': ['#..#', '#..#', '#..#', '####', '...#', '...#', '...#'],
  '5': ['####', '#...', '#...', '###.', '...#', '...#', '###.'],
  '6': ['.##.', '#...', '#...', '###.', '#..#', '#..#', '.##.'],
  '7': ['####', '...#', '...#', '..#.', '..#.', '.#..', '.#..'],
  '8': ['.##.', '#..#', '#..#', '.##.', '#..#', '#..#', '.##.'],
  '9': ['.##.', '#..#', '#..#', '.###', '...#', '...#', '.##.'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  ',': ['..', '..', '..', '..', '..', '..', '.#', '#.'],
  ':': ['.', '.', '.', '#', '.', '.', '#'],
  ';': ['..', '..', '..', '.#', '..', '..', '.#', '#.'],
  '!': ['#', '#', '#', '#', '#', '.', '#'],
  '?': ['.##.', '#..#', '...#', '..#.', '.#..', '....', '.#..'],
  "'": ['#', '#'],
  '"': ['#.#', '#.#'],
  '(': ['.#', '#.', '#.', '#.', '#.', '#.', '.#'],
  ')': ['#.', '.#', '.#', '.#', '.#', '.#', '#.'],
  '[': ['##', '#.', '#.', '#.', '#.', '#.', '##'],
  ']': ['##', '.#', '.#', '.#', '.#', '.#', '##'],
  '-': ['...', '...', '...', '###'],
  '+': ['...', '...', '.#.', '###', '.#.'],
  '=': ['...', '...', '###', '...', '###'],
  '/': ['..#', '..#', '.#.', '.#.', '.#.', '#..', '#..'],
  '%': ['##...', '##..#', '...#.', '..#..', '.#...', '#..##', '...##'],
  '×': ['...', '...', '#.#', '.#.', '#.#'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '#': ['.....', '.#.#.', '#####', '.#.#.', '.#.#.', '#####', '.#.#.'],
  '*': ['#.#', '.#.', '#.#'],
  '<': ['...', '...', '..#', '.#.', '#..', '.#.', '..#'],
  '→': ['.....', '.....', '...#.', '#####', '...#.'],
  '>': ['...', '...', '#..', '.#.', '..#', '.#.', '#..'],
  _: ['....', '....', '....', '....', '....', '....', '....', '####'],
  '·': ['.', '.', '.', '#'],
  '•': ['..', '..', '..', '##', '##'],
  '↑': ['..#..', '.###.', '#.#.#', '..#..', '..#..', '..#..', '..#..'],
  '▸': ['#..', '##.', '###', '##.', '#..'],
  '—': ['.....', '.....', '.....', '#####'],
  ' ': ['..'],
};
/** Letters from the wider world, drawn as their nearest island cousins. */
const ALIAS: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '…': '...', 'é': 'e', 'á': 'a', ' ': ' ' };

export const CAP = 7;
/** Height of a line of text including tails and the gap below. */
export const LINE = 11;

interface Glyph {
  w: number;
  rows: string[];
}
const GLYPHS = new Map<string, Glyph>();
for (const [ch, rows] of Object.entries(G)) GLYPHS.set(ch, { w: rows[0]!.length, rows });

function glyph(ch: string): Glyph {
  return GLYPHS.get(ch) ?? GLYPHS.get(ch.toUpperCase()) ?? GLYPHS.get('?')!;
}
function normal(text: string): string {
  let out = '';
  for (const ch of text) out += ALIAS[ch] ?? ch;
  return out;
}

/** Width in pixels of a line of text (one pixel between letters). */
export function measure(text: string): number {
  const t = normal(text);
  let w = 0;
  for (const ch of t) w += glyph(ch).w + 1;
  return Math.max(0, w - 1);
}

/** Break text into lines no wider than `max` pixels. */
export function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= max || !line) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

export interface TextStyle {
  /** Ink colour (palette key or #hex). */
  c?: string;
  /** A one-pixel shadow down and right, for text over the world. */
  shadow?: string | null;
  /** A full one-pixel outline instead of the shadow. */
  outline?: string | null;
}

const cache = new Map<string, AnyCanvas>();
/** A line of text as a picture (cached: every string is drawn once and reused). */
export function textImage(text: string, st: TextStyle = {}): AnyCanvas {
  const ink = st.c ?? 'paper0';
  const key = `${ink}|${st.shadow ?? ''}|${st.outline ?? ''}|${text}`;
  let cv = cache.get(key);
  if (cv) return cv;
  const t = normal(text);
  const pad = st.outline ? 1 : 0;
  const w = measure(t) + pad * 2 + (st.shadow ? 1 : 0);
  const h = 9 + pad * 2 + (st.shadow ? 1 : 0);
  const p = new Pix(Math.max(1, w), h);
  const fg = c32(ink);
  let x = pad;
  for (const ch of t) {
    const g = glyph(ch);
    g.rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '#') p.set(x + i, y + pad, fg);
    });
    x += g.w + 1;
  }
  if (st.outline) p.outline(c32(st.outline));
  else if (st.shadow) {
    const sh = c32(st.shadow);
    for (let y = h - 2; y >= 0; y--) for (let i = w - 2; i >= 0; i--) if (p.get(i, y) === fg && !p.get(i + 1, y + 1)) p.set(i + 1, y + 1, sh);
  }
  cv = p.canvas();
  if (cache.size > 600) cache.clear();
  cache.set(key, cv);
  return cv;
}

/** Draw a line of text with its top-left at (x, y); returns its width. `align` shifts it. */
export function text(g: Ctx2D, s: string, x: number, y: number, st: TextStyle = {}, align: 'left' | 'center' | 'right' = 'left', scale = 1): number {
  const img = textImage(s, st);
  const w = img.width * scale;
  const dx = align === 'center' ? Math.round(x - w / 2) : align === 'right' ? x - w : x;
  g.drawImage(img as CanvasImageSource, dx, y, w, img.height * scale);
  count();
  return w;
}

/** Draw calls this frame, for the performance check (≤150). */
export const stats = { calls: 0 };
export function count(n = 1): void {
  stats.calls += n;
}

/** Big numbers the island's way: 12,345 then 123K then 4.5M. */
export function short(n: number): string {
  if (!Number.isFinite(n)) return '?';
  const a = Math.abs(n);
  if (a < 100_000) return Math.floor(n).toLocaleString('en-US');
  if (a < 10_000_000) return `${Math.floor(n / 1000)}K`;
  if (a < 1e9) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  return `${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
}
