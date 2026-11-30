// The computer's pixel-art kit, ported from the approved round 6 art
// (branch claude/project-thread-ok0jrp, design/computer-looks/art-src/pixlib.py
// and px_scene.py). Everything is drawn pixel by pixel into a small canvas at
// 1x and shown scaled up with `image-rendering: pixelated` (see Sprite.svelte).
import { BODY, HEAD, type PixelFont } from './glyphs.ts';

export { BODY, HEAD };

/** The palette of the cream console (px_scene.py P). */
export const P = {
  ink: '#2e241b',
  ink2: '#4a3c2c',
  cream_hi: '#fff8e6',
  cream: '#efe3c4',
  cream_md: '#ddcca4',
  cream_lo: '#bfa97f',
  cream_dk: '#8c7656',
  deck: '#e3d3ad',
  deck_hi: '#f6ead0',
  deck_lo: '#b9a47c',
  pit: '#2a241e',
  pit2: '#352e26',
  pit_hi: '#4a4136',
  pit_lo: '#1a1612',
  vfd_bg: '#0e1d1c',
  vfd_on: '#7ff5dc',
  vfd_off: '#152c29',
  vfd_glow: '#2f6b62',
  led_g: '#7dff9a',
  led_r: '#ff5a4f',
  led_a: '#ffc94a',
  led_off: '#5a4c3a',
  gold: '#f6c453',
  gold_lo: '#b8862e',
  wood_hi: '#b67a4e',
  wood: '#93603b',
  wood_lo: '#6f442a',
  wood_dk: '#4a2b1a',
  cork: '#c99d64',
  cork_lo: '#b0854f',
  cork_hi: '#dcb47c',
  paper: '#fffaf0',
  paper_lo: '#e6dcc6',
  paper_dk: '#c8bba0',
  paper_lock: '#ece5d4',
  sky: ['#3a4c9c', '#5068b8', '#7487d0', '#9fa6e0', '#c9bfe8', '#f0cfc8', '#f7dcc4'],
  cloud: '#fffaf3',
  cloud_md: '#e6def2',
  cloud_lo: '#c4bfe0',
  red: '#e0463c',
  red_hi: '#ff8a6e',
  red_lo: '#9e2a24',
} as const;

/** Each universe's cartridge colour. Unknown universes get a stable colour from their id. */
const GAME: Record<string, string> = {
  'hello-world': '#7fcf8e',
  'number-line': '#ff5a4f',
  momentum: '#4cc3e0',
  strata: '#e0a84a',
  cooldown: '#b07cf0',
  tickworld: '#5fbf6a',
};

export function gameColor(id: string): string {
  const known = GAME[id];
  if (known) return known;
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return hsl((h % 360) / 360, 0.55, 0.62);
}

type RGB = [number, number, number];

export function hex(c: string): RGB {
  const s = c.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function toHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

export function mix(a: string, b: string, t: number): string {
  const x = hex(a);
  const y = hex(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/** Darken towards dusk violet (k > 0) or lighten towards cream (k < 0). */
export function shade(c: string, k: number): string {
  return k > 0 ? mix(c, '#2a1f3d', k) : mix(c, '#fff6d8', -k);
}

function hsl(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return toHex([f(0), f(8), f(4)]);
}

export const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function glyph(font: PixelFont, ch: string): string[] {
  if (ch === ' ') return Array.from({ length: font.rows }, () => '.'.repeat(font.space));
  const g = font.glyphs[ch] ?? font.glyphs[ch.toUpperCase()] ?? font.glyphs['?']!;
  return g.split('|');
}

export function textWidth(t: string, font: PixelFont = BODY): number {
  let w = 0;
  const chars = [...t];
  chars.forEach((ch, i) => {
    w += glyph(font, ch)[0]!.length + (i < chars.length - 1 ? font.gap : 0);
  });
  return w;
}

/** Split text into lines that fit `width` pixels. */
export function wrap(t: string, width: number, font: PixelFont = BODY): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const word of t.split(' ')) {
    const trial = cur ? `${cur} ${word}` : word;
    if (textWidth(trial, font) <= width || !cur) cur = trial;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Drawing ops on a 1x canvas, all on whole pixels. */
export class Px {
  readonly g: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;

  constructor(g: CanvasRenderingContext2D, w: number, h: number) {
    this.g = g;
    this.w = w;
    this.h = h;
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    if (w <= 0 || h <= 0) return;
    this.g.fillStyle = c;
    this.g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  px(x: number, y: number, c: string): void {
    this.rect(x, y, 1, 1, c);
  }
  hline(x: number, y: number, w: number, c: string): void {
    this.rect(x, y, w, 1, c);
  }
  vline(x: number, y: number, h: number, c: string): void {
    this.rect(x, y, 1, h, c);
  }
  frame(x: number, y: number, w: number, h: number, c: string): void {
    this.hline(x, y, w, c);
    this.hline(x, y + h - 1, w, c);
    this.vline(x, y, h, c);
    this.vline(x + w - 1, y, h, c);
  }
  /** A filled rectangle with its corners knocked off. */
  rrect(x: number, y: number, w: number, h: number, c: string): void {
    this.rect(x + 1, y, w - 2, h, c);
    this.rect(x, y + 1, w, h - 2, c);
  }
  /** A raised (or sunken) panel with a 1px bevel and an optional outline. */
  panel(x: number, y: number, w: number, h: number, face: string, hi: string, lo: string, edge?: string, inset = false): void {
    if (edge) {
      this.rrect(x, y, w, h, edge);
      x += 1;
      y += 1;
      w -= 2;
      h -= 2;
    }
    this.rect(x, y, w, h, face);
    const [a, b] = inset ? [lo, hi] : [hi, lo];
    this.hline(x, y, w - 1, a);
    this.vline(x, y, h - 1, a);
    this.hline(x + 1, y + h - 1, w - 1, b);
    this.vline(x + w - 1, y + 1, h - 1, b);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: string): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.px(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }
  disc(cx: number, cy: number, r: number, c: string): void {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) this.px(cx + x, cy + y, c);
  }
  ring(cx: number, cy: number, r: number, c: string): void {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const d = x * x + y * y;
        if (r * r - r * 1.2 <= d && d <= r * r + r * 0.6) this.px(cx + x, cy + y, c);
      }
  }
  /** Fill a polygon (scanline, pixel centres). */
  poly(pts: [number, number][], c: string): void {
    const ys = pts.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i]!;
        const [x1, y1] = pts[(i + 1) % pts.length]!;
        if ((y0 <= y + 0.5 && y + 0.5 < y1) || (y1 <= y + 0.5 && y + 0.5 < y0)) xs.push(x0 + ((y + 0.5 - y0) * (x1 - x0)) / (y1 - y0));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) this.hline(Math.round(xs[i]!), y, Math.round(xs[i + 1]!) - Math.round(xs[i]!), c);
    }
  }
  /** Overlay colour c on a 4x4 Bayer pattern; level 0..16. */
  dither(x: number, y: number, w: number, h: number, c: string, level: number): void {
    for (let yy = Math.max(0, y); yy < Math.min(this.h, y + h); yy++)
      for (let xx = Math.max(0, x); xx < Math.min(this.w, x + w); xx++) if (BAYER[yy % 4]![xx % 4]! < level) this.px(xx, yy, c);
  }
  /** Dithered vertical gradient through a list of colours. */
  vgrad(x: number, y: number, w: number, h: number, stops: readonly string[]): void {
    const n = stops.length - 1;
    for (let yy = 0; yy < h; yy++) {
      const t = (yy / Math.max(1, h - 1)) * n;
      const i = Math.min(n - 1, Math.floor(t));
      const f = t - i;
      this.rect(x, y + yy, w, 1, stops[i]!);
      const lvl = Math.floor(f * 16);
      if (lvl <= 0) continue;
      this.g.fillStyle = stops[i + 1]!;
      for (let xx = x; xx < x + w; xx++) if (BAYER[(y + yy) % 4]![((xx % 4) + 4) % 4]! < lvl) this.g.fillRect(xx, y + yy, 1, 1);
    }
  }
  sprite(x: number, y: number, rows: readonly string[], pal: Readonly<Record<string, string>>): void {
    rows.forEach((row, ry) => {
      [...row].forEach((ch, rx) => {
        const c = pal[ch];
        if (c) this.px(x + rx, y + ry, c);
      });
    });
  }
  /** Draw text with its top-left at (x, y); returns the width. */
  text(x: number, y: number, t: string, c: string, font: PixelFont = BODY, shadow?: string): number {
    const ox = x;
    for (const ch of t) {
      const rows = glyph(font, ch);
      rows.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) {
          if (row[rx] !== '#') continue;
          if (shadow) this.px(x + rx + 1, y + ry + 1, shadow);
          this.px(x + rx, y + ry, c);
        }
      });
      x += rows[0]!.length + font.gap;
    }
    return x - ox - font.gap;
  }
  ctext(cx: number, y: number, t: string, c: string, font: PixelFont = BODY, shadow?: string): number {
    const w = textWidth(t, font);
    this.text(cx - Math.floor(w / 2), y, t, c, font, shadow);
    return w;
  }
}

/** A 1x canvas to draw into, or null where there is no canvas (tests, very old browsers). */
export function pxCanvas(canvas: HTMLCanvasElement, w: number, h: number): Px | null {
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  let g: CanvasRenderingContext2D | null = null;
  try {
    g = canvas.getContext('2d');
  } catch {
    g = null;
  }
  if (!g) return null;
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, canvas.width, canvas.height);
  return new Px(g, canvas.width, canvas.height);
}

/** A small seeded hash for textures that must look the same on every draw. */
export function hash2(x: number, y: number): number {
  let v = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ 0x5bd1e995) >>> 0;
  v = Math.imul(v ^ (v >>> 13), 1274126177) >>> 0;
  return (v & 0xffff) / 0xffff;
}
