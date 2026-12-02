// A small RGBA pixel buffer and the hard-edged primitives the cutscene's 2D
// layers are drawn with: no anti-aliasing, whole pixels only. Pure (no DOM),
// so the page, the dialogue box and the placeholder field can be drawn and
// checked outside a browser; the room copies a buffer into a canvas with
// putImageData.
import { hexToRgb, type Rgb } from './palette.ts';

export interface PixBuf {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8ClampedArray;
}

export type Ink = string | Rgb;

const cache = new Map<string, Rgb>();
function rgb(ink: Ink): Rgb {
  if (typeof ink !== 'string') return ink;
  let c = cache.get(ink);
  if (!c) {
    c = hexToRgb(ink);
    cache.set(ink, c);
  }
  return c;
}

export function createBuf(w: number, h: number): PixBuf {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}

/** Fill the whole buffer, or make it transparent with null. */
export function clear(buf: PixBuf, ink: Ink | null): void {
  if (ink === null) {
    buf.data.fill(0);
    return;
  }
  const [r, g, b] = rgb(ink);
  const d = buf.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    d[i + 3] = 255;
  }
}

export function px(buf: PixBuf, x: number, y: number, ink: Ink): void {
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || y < 0 || x >= buf.w || y >= buf.h) return;
  const [r, g, b] = rgb(ink);
  const i = (y * buf.w + x) * 4;
  buf.data[i] = r;
  buf.data[i + 1] = g;
  buf.data[i + 2] = b;
  buf.data[i + 3] = 255;
}

export function rect(buf: PixBuf, x: number, y: number, w: number, h: number, ink: Ink): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(buf.w, Math.floor(x + w));
  const y1 = Math.min(buf.h, Math.floor(y + h));
  const [r, g, b] = rgb(ink);
  const d = buf.data;
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * buf.w + x0) * 4;
    for (let xx = x0; xx < x1; xx++, i += 4) {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  }
}

/** A one-pixel outline. */
export function frame(buf: PixBuf, x: number, y: number, w: number, h: number, ink: Ink): void {
  rect(buf, x, y, w, 1, ink);
  rect(buf, x, y + h - 1, w, 1, ink);
  rect(buf, x, y, 1, h, ink);
  rect(buf, x + w - 1, y, 1, h, ink);
}

/** Two inks in a checkerboard, the field's "screen of dark dots". */
export function checker(buf: PixBuf, x: number, y: number, w: number, h: number, a: Ink, b: Ink): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(buf.w, Math.floor(x + w));
  const y1 = Math.min(buf.h, Math.floor(y + h));
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) px(buf, xx, yy, (xx + yy) % 2 === 0 ? a : b);
}

export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/** 0..1 threshold of the 4x4 ordered-dither matrix at a pixel. */
export function bayer(x: number, y: number): number {
  return ((BAYER4[(y & 3) * 4 + (x & 3)] ?? 0) + 0.5) / 16;
}

/** Fill with `b` where the ordered dither says so at level t (0 = all a, 1 = all b). */
export function ditherRect(buf: PixBuf, x: number, y: number, w: number, h: number, a: Ink, b: Ink, t: number): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(buf.w, Math.floor(x + w));
  const y1 = Math.min(buf.h, Math.floor(y + h));
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) px(buf, xx, yy, bayer(xx, yy) < t ? b : a);
}

/** A vertical two-ink dithered gradient from a (top) to b (bottom). */
export function ditherV(buf: PixBuf, x: number, y: number, w: number, h: number, a: Ink, b: Ink): void {
  for (let yy = 0; yy < h; yy++) ditherRect(buf, x, y + yy, w, 1, a, b, h <= 1 ? 1 : yy / (h - 1));
}

export function line(buf: PixBuf, x0: number, y0: number, x1: number, y1: number, ink: Ink): void {
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let n = 0; n < 4096; n++) {
    px(buf, x0, y0, ink);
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

/** A filled ellipse (or circle when ry is omitted), centred on a pixel centre. */
export function disc(buf: PixBuf, cx: number, cy: number, rx: number, ink: Ink, ry = rx): void {
  const x0 = Math.floor(cx - rx);
  const x1 = Math.ceil(cx + rx);
  const y0 = Math.floor(cy - ry);
  const y1 = Math.ceil(cy + ry);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) px(buf, x, y, ink);
    }
}

/** An ellipse outline of the given pixel thickness. */
export function ring(buf: PixBuf, cx: number, cy: number, rx: number, ry: number, ink: Ink, thick = 1): void {
  const x0 = Math.floor(cx - rx - 1);
  const x1 = Math.ceil(cx + rx + 1);
  const y0 = Math.floor(cy - ry - 1);
  const y1 = Math.ceil(cy + ry + 1);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      const d = Math.sqrt(dx * dx + dy * dy);
      const edge = thick / Math.min(rx, ry);
      if (d <= 1 && d > 1 - edge) px(buf, x, y, ink);
    }
}

/** Copy src into dst at (dx, dy), skipping transparent pixels. */
export function blit(dst: PixBuf, src: PixBuf, dx: number, dy: number): void {
  dx = Math.floor(dx);
  dy = Math.floor(dy);
  for (let y = 0; y < src.h; y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= dst.h) continue;
    for (let x = 0; x < src.w; x++) {
      const tx = x + dx;
      if (tx < 0 || tx >= dst.w) continue;
      const si = (y * src.w + x) * 4;
      if ((src.data[si + 3] ?? 0) === 0) continue;
      const di = (ty * dst.w + tx) * 4;
      dst.data[di] = src.data[si] ?? 0;
      dst.data[di + 1] = src.data[si + 1] ?? 0;
      dst.data[di + 2] = src.data[si + 2] ?? 0;
      dst.data[di + 3] = 255;
    }
  }
}

/** A tiny deterministic hash, 0..1, for grain and broken borders. */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
