// A stand-in for the field game's canvas, shown on God's monitor until the
// real field is passed in: the script's "dim grain" background. Fine grain
// over slow dark clouds, low in contrast, the grain refreshing a few times a
// second. Stylized, not raw television static. With complexity above 0 it
// stands in for a universe that grew while God was away (scene 7): glowing
// filaments, stars and spiral galaxies over the grain.
import { createBuf, hash2, type PixBuf } from './pixbuf.ts';

export interface PlaceholderField {
  readonly canvas: HTMLCanvasElement;
  /** Redraw for time t (seconds). Cheap to call every frame. */
  draw(t: number): void;
  /** 0 = the empty grain, 1 = a full universe. Takes effect on the next draw. */
  setComplexity(c: number): void;
}

const GRAIN_HZ = 4;
const CLOUD_HZ = 10;

/** Smooth value noise on a lattice, 0..1. */
function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

/** Paint the dim grain into a pixel buffer. Pure, so tests and previews can call it. */
export function paintGrain(buf: PixBuf, t: number, seed = 1): void {
  const { w, h, data } = buf;
  const grainFrame = Math.floor(t * GRAIN_HZ);
  const drift = t * 0.018;
  const cell = Math.max(24, Math.round(Math.min(w, h) / 5));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / cell;
      const v = y / cell;
      const n =
        0.65 * valueNoise(u + drift, v - drift * 0.6, seed) +
        0.35 * valueNoise(u * 2.1 - drift * 1.7, v * 2.1 + drift, seed + 7);
      // clouds: deep blue-black to a dull violet-grey, kept low in contrast
      const cloud = Math.max(0, Math.min(1, (n - 0.3) * 1.6));
      const g = hash2(x, y, grainFrame * 31 + seed) - 0.5;
      const grain = g * 18;
      const i = (y * w + x) * 4;
      data[i] = 9 + cloud * 20 + grain;
      data[i + 1] = 9 + cloud * 18 + grain;
      data[i + 2] = 15 + cloud * 26 + grain;
      data[i + 3] = 255;
    }
  }
}

/** Paint over the grain what a universe grows: filaments, stars, spiral galaxies. Pure. */
export function paintUniverse(buf: PixBuf, t: number, complexity: number, seed = 1): void {
  const c = Math.max(0, Math.min(1, complexity));
  if (c <= 0) return;
  const { w, h, data } = buf;
  const cell = Math.max(30, Math.round(Math.min(w, h) / 3.2));
  const n = Math.round(2 + c * 12);
  const gal: { x: number; y: number; r: number; spin: number; hue: number }[] = [];
  for (let k = 0; k < n; k++) {
    gal.push({
      x: hash2(k, 1, seed + 50) * w,
      y: hash2(k, 2, seed + 50) * h,
      r: (4 + hash2(k, 3, seed + 50) * 14) * (0.6 + 0.6 * c) * (Math.min(w, h) / 300),
      spin: hash2(k, 4, seed + 50) > 0.5 ? 1 : -1,
      hue: hash2(k, 5, seed + 50),
    });
  }
  const twinkle = Math.floor(t * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let r = data[i] ?? 0;
      let g = data[i + 1] ?? 0;
      let b = data[i + 2] ?? 0;
      // the cosmic web: ridges of noise, teal and magenta
      const nv = valueNoise(x / cell + t * 0.01, y / cell, seed + 90);
      const ridge = Math.pow(Math.max(0, 1 - Math.abs(2 * nv - 1) * 3.2), 2) * c;
      const tint = valueNoise(x / (cell * 2.3), y / (cell * 2.3), seed + 91);
      r += ridge * (40 + 120 * tint);
      g += ridge * (70 - 30 * tint);
      b += ridge * (110 + 40 * (1 - tint));
      // galaxies
      for (const q of gal) {
        const dx = x - q.x;
        const dy = y - q.y;
        const d = Math.hypot(dx, dy);
        if (d > q.r * 3) continue;
        const a = Math.atan2(dy, dx);
        const arm = 0.5 + 0.5 * Math.cos(2 * a - q.spin * (d / q.r) * 3.5 + t * 0.4 * q.spin);
        const fall = Math.exp(-d / (q.r * 0.6));
        const core = Math.exp(-d / (q.r * 0.15));
        const k = fall * (0.25 + 0.75 * arm) + core;
        r += k * (q.hue > 0.5 ? 210 : 150);
        g += k * (q.hue > 0.5 ? 160 : 170);
        b += k * (q.hue > 0.5 ? 110 : 230);
      }
      // stars
      if (hash2(x, y, seed + 70) > 1 - 0.006 * c && hash2(x, y, twinkle + seed) > 0.25) {
        r += 160;
        g += 160;
        b += 170;
      }
      data[i] = Math.min(255, r);
      data[i + 1] = Math.min(255, g);
      data[i + 2] = Math.min(255, b);
    }
  }
}

export function createPlaceholderField(width = 480, height = 300, seed = 1): PlaceholderField {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const buf = createBuf(width, height);
  const image = ctx ? ctx.createImageData(width, height) : null;
  let last = -1;
  let complexity = 0;
  return {
    canvas,
    draw(t: number) {
      const q = Math.floor(t * CLOUD_HZ);
      if (q === last || !ctx || !image) return;
      last = q;
      paintGrain(buf, q / CLOUD_HZ, seed);
      paintUniverse(buf, q / CLOUD_HZ, complexity, seed);
      image.data.set(buf.data);
      ctx.putImageData(image, 0, 0);
    },
    setComplexity(c: number) {
      if (c !== complexity) last = -1;
      complexity = c;
    },
  };
}
