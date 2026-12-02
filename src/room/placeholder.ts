// A stand-in for the field game's canvas, shown on God's monitor until the
// real field is passed in: the script's "dim grain" background. Fine grain
// over slow dark clouds, low in contrast, the grain refreshing a few times a
// second. Stylized, not raw television static.
import { createBuf, hash2, type PixBuf } from './pixbuf.ts';

export interface PlaceholderField {
  readonly canvas: HTMLCanvasElement;
  /** Redraw for time t (seconds). Cheap to call every frame. */
  draw(t: number): void;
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

export function createPlaceholderField(width = 480, height = 300, seed = 1): PlaceholderField {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const buf = createBuf(width, height);
  const image = ctx ? ctx.createImageData(width, height) : null;
  let last = -1;
  return {
    canvas,
    draw(t: number) {
      const q = Math.floor(t * CLOUD_HZ);
      if (q === last || !ctx || !image) return;
      last = q;
      paintGrain(buf, q / CLOUD_HZ, seed);
      image.data.set(buf.data);
      ctx.putImageData(image, 0, 0);
    },
  };
}
