// The paper and the pencil's raw material, generated in code at startup and
// deterministic (a seeded RNG, no images, no clock): the same bytes on every
// machine, so a drawing looks the same everywhere and tests can pin it.
//
// - Paper tooth: a tileable height field of the sheet's grain (peaks = 1),
//   a pebbly cellular tooth over fine noise with a few pressed fibres,
//   histogram-equalised so a pencil pressure p catches on a share p of it.
// - Noise: four tileable value-noise octaves, one per channel (R coarse ...
//   A fine), for the slow mottling of the paper and pressure along strokes.
//
// The pure functions return plain byte arrays (tested in node); the
// THREE wrappers turn them into repeating textures.
import * as THREE from 'three';

/** Mulberry32: a small, fast, seeded PRNG returning floats in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise on a `cells` x `cells` lattice over a `size` x `size` image, smoothstepped. */
export function valueNoise(size: number, cells: number, seed: number): Float32Array {
  const r = rng(seed);
  const lat = new Float32Array(cells * cells);
  for (let i = 0; i < lat.length; i++) lat[i] = r();
  const out = new Float32Array(size * size);
  const k = cells / size;
  for (let y = 0; y < size; y++) {
    const fy = y * k;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    const r0 = (y0 % cells) * cells;
    const r1 = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const fx = x * k;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const sx = tx * tx * (3 - 2 * tx);
      const c0 = x0 % cells;
      const c1 = (x0 + 1) % cells;
      const a = lat[r0 + c0]! + (lat[r0 + c1]! - lat[r0 + c0]!) * sx;
      const b = lat[r1 + c0]! + (lat[r1 + c1]! - lat[r1 + c0]!) * sx;
      out[y * size + x] = a + (b - a) * sy;
    }
  }
  return out;
}

/**
 * Tileable cellular (Worley F1) noise: 1 at each cell's feature point, falling
 * to 0 at about a cell's width. `cells` cells across the tile.
 */
export function cellNoise(size: number, cells: number, seed: number): Float32Array {
  const r = rng(seed);
  const fx = new Float32Array(cells * cells);
  const fy = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) {
    fx[i] = r();
    fy[i] = r();
  }
  const out = new Float32Array(size * size);
  const k = cells / size;
  for (let y = 0; y < size; y++) {
    const py = (y + 0.5) * k;
    const cy = Math.floor(py);
    for (let x = 0; x < size; x++) {
      const px = (x + 0.5) * k;
      const cx = Math.floor(px);
      let best = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const gx = cx + i;
          const gy = cy + j;
          const idx = (((gy % cells) + cells) % cells) * cells + (((gx % cells) + cells) % cells);
          const dx = gx + fx[idx]! - px;
          const dy = gy + fy[idx]! - py;
          const d = dx * dx + dy * dy;
          if (d < best) best = d;
        }
      }
      out[y * size + x] = Math.max(0, 1 - Math.sqrt(best) * 1.15);
    }
  }
  return out;
}

/** Map values to their rank in [0, 1] (histogram equalisation), ties broken by index. */
export function equalise(v: Float32Array): Float32Array {
  const idx = new Uint32Array(v.length);
  for (let i = 0; i < idx.length; i++) idx[i] = i;
  idx.sort((a, b) => v[a]! - v[b]! || a - b);
  const out = new Float32Array(v.length);
  const n = Math.max(1, v.length - 1);
  for (let r = 0; r < idx.length; r++) out[idx[r]!] = r / n;
  return out;
}

export const PAPER_SIZE = 512;
export const NOISE_SIZE = 256;
export const PAPER_SEED = 0x5eed_b12d;

/**
 * The paper's tooth as bytes (size x size, one channel, tileable): 255 on the
 * peaks the pencil catches first, 0 in the pits it reaches last.
 */
export function paperTooth(size = PAPER_SIZE, seed = PAPER_SEED): Uint8Array {
  // pebbly tooth: two cell sizes; fine grain on top; a slow swell
  const coarse = cellNoise(size, size / 7, seed ^ 0x1111);
  const fine = cellNoise(size, size / 3.2, seed ^ 0x2222);
  const grain = valueNoise(size, size / 2, seed ^ 0x3333);
  const swell = valueNoise(size, 16, seed ^ 0x4444);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) {
    h[i] = 0.5 * coarse[i]! + 0.32 * fine[i]! + 0.22 * grain[i]! + 0.12 * swell[i]!;
  }
  // pressed fibres: short, gently curving lines, slightly raised
  const r = rng(seed ^ 0x5555);
  const fibres = Math.round((size * size) / 2600);
  for (let f = 0; f < fibres; f++) {
    let x = r() * size;
    let y = r() * size;
    let a = r() * Math.PI * 2;
    const len = 8 + r() * 34;
    const lift = (r() < 0.75 ? 1 : -1) * (0.08 + r() * 0.12);
    const bend = (r() - 0.5) * 0.12;
    for (let s = 0; s < len; s += 0.5) {
      const ix = ((Math.floor(x) % size) + size) % size;
      const iy = ((Math.floor(y) % size) + size) % size;
      const fade = Math.sin((s / len) * Math.PI);
      h[iy * size + ix] = h[iy * size + ix]! + lift * fade;
      x += Math.cos(a) * 0.5;
      y += Math.sin(a) * 0.5;
      a += bend;
    }
  }
  const eq = equalise(h);
  const out = new Uint8Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(eq[i]! * 255);
  return out;
}

/** Four tileable value-noise octaves as RGBA bytes (R 8 cells, G 16, B 32, A 64 across). */
export function noiseRGBA(size = NOISE_SIZE, seed = PAPER_SEED ^ 0xabcd): Uint8Array {
  const chans = [8, 16, 32, 64].map((c, i) => valueNoise(size, c, seed + i * 977));
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    for (let c = 0; c < 4; c++) out[i * 4 + c] = Math.round(chans[c]![i]! * 255);
  }
  return out;
}

/** FNV-1a over bytes: a fingerprint for tests. */
export function fingerprint(bytes: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function repeatTexture(data: Uint8Array, size: number, format: THREE.PixelFormat): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, format, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface SketchTextures {
  paper: THREE.DataTexture;
  noise: THREE.DataTexture;
  dispose(): void;
}

export function createSketchTextures(): SketchTextures {
  const paper = repeatTexture(paperTooth(), PAPER_SIZE, THREE.RedFormat);
  const noise = repeatTexture(noiseRGBA(), NOISE_SIZE, THREE.RGBAFormat);
  return {
    paper,
    noise,
    dispose() {
      paper.dispose();
      noise.dispose();
    },
  };
}
