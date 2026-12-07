// Hand-drawn marks as SVG paths: pencil underlines, loops around a chosen
// word, arrows, small stars, ticks, watercolour blobs. Every mark is seeded
// by a key, so it's drawn the same way every time.
import { rng, signed } from './rand.ts';

const NS = 'http://www.w3.org/2000/svg';

type Pt = [number, number];

export function svg(tag: string, attrs: Record<string, string | number> = {}): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

const f = (n: number): string => (Math.round(n * 10) / 10).toString();

/** A smooth path through points (Catmull–Rom as cubic Béziers). */
export function smooth(pts: Pt[], closed = false): string {
  if (pts.length < 2) return '';
  const p = closed ? [pts[pts.length - 1]!, ...pts, pts[0]!, pts[1]!] : [pts[0]!, ...pts, pts[pts.length - 1]!];
  let d = `M${f(p[1]![0])} ${f(p[1]![1])}`;
  for (let i = 1; i < p.length - 2; i++) {
    const [x0, y0] = p[i - 1]!;
    const [x1, y1] = p[i]!;
    const [x2, y2] = p[i + 1]!;
    const [x3, y3] = p[i + 2]!;
    const c1x = x1 + (x2 - x0) / 6;
    const c1y = y1 + (y2 - y0) / 6;
    const c2x = x2 - (x3 - x1) / 6;
    const c2y = y2 - (y3 - y1) / 6;
    d += ` C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(x2)} ${f(y2)}`;
  }
  return closed ? d + ' Z' : d;
}

/** A pencil underline under a word w px wide, drawn from y = 0 (slightly rising, sometimes a second pass). */
export function underline(w: number, key: string, passes = 1): string {
  const r = rng(`u:${key}`);
  let d = '';
  for (let pass = 0; pass < passes; pass++) {
    const n = Math.max(3, Math.round(w / 60));
    const lift = signed(r) * 2.5;
    const pts: Pt[] = [];
    const x0 = -4 + signed(r) * 3 + pass * 6;
    const x1 = w + 4 + signed(r) * 4 - pass * 8;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([x0 + (x1 - x0) * t, lift * t + Math.sin(t * Math.PI) * (0.8 + r()) + signed(r) * 0.6 + pass * 3.2]);
    }
    d += (d ? ' ' : '') + smooth(pts);
  }
  return d;
}

/**
 * A loop drawn around a w × h box (its centre at w/2, h/2), as a hand circles
 * a word: one stroke that goes a little past where it began.
 */
export function loop(w: number, h: number, key: string): string {
  const r = rng(`l:${key}`);
  const cx = w / 2 + signed(r) * 2;
  const cy = h / 2 + signed(r) * 1.5;
  const rx = w / 2 + 12 + r() * 6;
  const ry = h / 2 + 8 + r() * 4;
  const a0 = -2.4 + signed(r) * 0.4;
  const sweep = Math.PI * 2 + 0.45 + r() * 0.3;
  const n = 22;
  const tilt = signed(r) * 0.05;
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 + sweep * t;
    // the stroke spirals slightly outward, so the overlap doesn't close on itself
    const grow = 1 + t * 0.07;
    const wob = 1 + signed(r) * 0.018;
    const x = Math.cos(a) * rx * grow * wob;
    const y = Math.sin(a) * ry * grow * wob;
    pts.push([cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  return smooth(pts);
}

/** An arrow from (0, 0) toward (len, 0) with a slight curve, and its two-stroke head. */
export function arrow(len: number, key: string, bend = 0.12): string {
  const r = rng(`a:${key}`);
  const b = bend * len * (0.7 + r() * 0.6);
  const pts: Pt[] = [
    [0, signed(r) * 1.5],
    [len * 0.35, -b * 0.8],
    [len * 0.7, -b * 0.6],
    [len, 0],
  ];
  const head = 9 + r() * 4;
  const ang = Math.atan2(pts[3]![1] - pts[2]![1], pts[3]![0] - pts[2]![0]);
  const h1: Pt = [len - Math.cos(ang - 0.5) * head, -Math.sin(ang - 0.5) * head];
  const h2: Pt = [len - Math.cos(ang + 0.5) * head, -Math.sin(ang + 0.5) * head];
  return `${smooth(pts)} M${f(h1[0])} ${f(h1[1])} L${f(len)} 0 L${f(h2[0])} ${f(h2[1])}`;
}

/** A five-pointed star drawn in one stroke, centred on (0, 0). */
export function star(size: number, key: string): string {
  const r = rng(`s:${key}`);
  const pts: Pt[] = [];
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5 + signed(r) * 0.06;
    pts.push([Math.cos(a) * size * (1 + signed(r) * 0.08), Math.sin(a) * size * (1 + signed(r) * 0.08)]);
  }
  return `M${pts.map((p) => `${f(p[0])} ${f(p[1])}`).join(' L')}`;
}

/** A small tick, about s px tall, its foot at (0, 0). */
export function tick(s: number, key: string): string {
  const r = rng(`t:${key}`);
  return smooth([
    [-s * 0.45, -s * 0.45 + signed(r)],
    [-s * 0.2, -s * 0.1],
    [0, 0],
    [s * 0.35, -s * 0.6],
    [s * 0.65, -s * (1 + r() * 0.15)],
  ]);
}

/** A closed, irregular blob filling about w × h: the shape of a watercolour wash. */
export function blob(w: number, h: number, key: string): string {
  const r = rng(`b:${key}`);
  const n = 14;
  const pts: Pt[] = [];
  const ph = r() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.86 + 0.14 * Math.sin(a * 2 + ph) + signed(r) * 0.07;
    pts.push([w / 2 + Math.cos(a) * (w / 2) * k, h / 2 + Math.sin(a) * (h / 2) * k]);
  }
  return smooth(pts, true);
}

/** A short wavy dash, for list bullets. */
export function dash(w: number, key: string): string {
  const r = rng(`d:${key}`);
  return smooth([
    [0, signed(r)],
    [w * 0.5, signed(r) * 1.4],
    [w, signed(r)],
  ]);
}
