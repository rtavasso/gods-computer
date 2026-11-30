// Strata's world generator: terrain, caves, ore, sand and trees from a seed
// and the ENTROPY setting. Pure and deterministic; numbers in
// docs/universes/strata.md ("World"). Settling sand and computing light
// happen in world.sim.ts.
import { createRng, deriveSeed, hashFloat, nextFloat, nextInt, nextU32, type RngState } from '../../core/rng.ts';
import { H, T, W } from './tiles.sim.ts';

export const SPAWN_X = 200;

export interface Terrain {
  tiles: Uint8Array;
  /** y of the top solid tile in each column at generation. */
  surface: Int16Array;
  spawnX: number;
  /** Row of the ground tile under spawn; the player stands on top of it. */
  spawnY: number;
}

/** ENTROPY rounded to its 0.05 step, as an integer 0–20: the generator's input. */
export function entropyKey(entropy: number): number {
  const e = Number.isFinite(entropy) ? entropy : 0.3;
  return Math.max(0, Math.min(20, Math.round(e * 20)));
}

/** 2D value noise in [0, 1). */
function noise2(seed: number, x: number, y: number, wavelength: number): number {
  const px = x / wavelength;
  const py = y / wavelength;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hashFloat(seed, ix, iy);
  const b = hashFloat(seed, ix + 1, iy);
  const c = hashFloat(seed, ix, iy + 1);
  const d = hashFloat(seed, ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function noise(seed: number, x: number, wavelength: number): number {
  const p = x / wavelength;
  const i = Math.floor(p);
  const f = p - i;
  const a = hashFloat(seed, i);
  const b = hashFloat(seed, i + 1);
  const t = f * f * (3 - 2 * f);
  return a + (b - a) * t;
}

export function generate(seed: number, ekey: number): Terrain {
  const E = ekey / 20;
  const rng = createRng(deriveSeed(seed >>> 0, `strata:gen:${ekey}`));
  const seeds = Array.from({ length: 8 }, () => nextU32(rng));
  const tiles = new Uint8Array(W * H);
  const surface = new Int16Array(W);

  // Height: three octaves of value noise, flattened around spawn.
  const rough = 6 + 14 * E;
  for (let x = 0; x < W; x++) {
    const n = 1.2 * (noise(seeds[0]!, x, 64) - 0.5) + 0.6 * (noise(seeds[1]!, x, 24) - 0.5) + 0.2 * (noise(seeds[2]!, x, 8) - 0.5);
    surface[x] = Math.round(58 + n * rough);
  }
  const hs = surface[SPAWN_X]!;
  for (let x = 0; x < W; x++) {
    const d = Math.abs(x - SPAWN_X);
    if (d <= 6) surface[x] = hs;
    else if (d < 14) surface[x] = Math.round(hs + ((surface[x]! - hs) * (d - 6)) / 8);
    surface[x] = Math.max(40, Math.min(80, surface[x]!));
  }

  // Bands.
  for (let x = 0; x < W; x++) {
    const h = surface[x]!;
    const dirt = h + 3 + Math.min(3, Math.floor(noise(seeds[3]!, x, 16) * 4));
    const stoneEnd = 110 + Math.round((noise(seeds[4]!, x, 40) - 0.5) * 12);
    const slateEnd = 160 + Math.round((noise(seeds[5]!, x, 40) - 0.5) * 10);
    for (let y = 0; y < H; y++) {
      let t: number = T.AIR;
      if (y < h) t = T.AIR;
      else if (y === h) t = T.GRASS;
      else if (y <= dirt) t = T.DIRT;
      else if (y < stoneEnd) t = T.STONE;
      else if (y < slateEnd) t = T.SLATE;
      else if (y < 198) t = T.BASALT;
      else if (y === 198) t = hashFloat(seeds[6]!, x) < 0.5 ? T.BEDROCK : T.BASALT;
      else t = T.BEDROCK;
      tiles[y * W + x] = t;
    }
  }

  carveCaves(tiles, surface, rng, 0.38 + 0.14 * E, seeds[7]!);
  worms(tiles, surface, rng, 6 + Math.round(6 * E));

  // Ore veins.
  veins(tiles, rng, 70, 4, 9, (x) => surface[x]! + 5, () => 112, [T.STONE], T.COAL);
  veins(tiles, rng, 45, 3, 7, () => 85, () => 158, [T.STONE, T.SLATE], T.IRON);
  veins(tiles, rng, 30, 2, 5, () => 158, () => 194, [T.BASALT], T.CRYSTAL);

  // Sand and gravel pockets.
  blobs(tiles, rng, 25, 2, (x) => surface[x]! + 2, () => 100, [T.DIRT, T.STONE], T.SAND);
  blobs(tiles, rng, 30, 2, (x) => surface[x]! + 4, () => 150, [T.STONE, T.SLATE], T.GRAVEL);

  // A beach: a stretch of sand on top.
  const width = 20 + nextInt(rng, 21);
  let cx = 0;
  for (let tries = 0; tries < 20; tries++) {
    cx = 15 + nextInt(rng, W - 30);
    if (Math.abs(cx - SPAWN_X) >= 30 + width / 2) break;
  }
  const beach0 = Math.max(0, Math.round(cx - width / 2));
  const beach1 = Math.min(W - 1, Math.round(cx + width / 2));
  if (Math.abs(cx - SPAWN_X) >= 30 + width / 2) {
    for (let x = beach0; x <= beach1; x++) {
      const depth = 3 + Math.floor(hashFloat(seeds[7]!, x) * 3);
      for (let y = surface[x]!; y <= surface[x]! + depth; y++) {
        const i = y * W + x;
        if (tiles[i] === T.GRASS || tiles[i] === T.DIRT) tiles[i] = T.SAND;
      }
    }
  }

  plantTrees(tiles, surface, rng);
  return { tiles, surface, spawnX: SPAWN_X, spawnY: hs };
}

function carveCaves(tiles: Uint8Array, surface: Int16Array, rng: RngState, openP: number, maskSeed: number): void {
  // rock: 1 rock, 0 open. Cells outside the cave zone stay rock.
  const rock = new Uint8Array(W * H).fill(1);
  const zone = new Uint8Array(W * H);
  for (let x = 1; x < W - 1; x++) {
    const nearSpawn = Math.abs(x - SPAWN_X) <= 5;
    const top = surface[x]! + (nearSpawn ? 14 : 6);
    for (let y = top; y < 197; y++) {
      const i = y * W + x;
      zone[i] = 1;
      // Caves cluster: a slow noise raises and lowers the chance of open rock.
      const p = openP + 0.3 * (noise2(maskSeed, x, y, 22) - 0.5);
      rock[i] = nextFloat(rng) < p ? 0 : 1;
    }
  }
  const next = new Uint8Array(W * H);
  let y0 = H;
  for (let x = 1; x < W - 1; x++) y0 = Math.min(y0, surface[x]! + 6);
  y0 = Math.max(1, y0);
  for (let iter = 0; iter < 5; iter++) {
    next.set(rock);
    for (let y = y0; y < H - 1; y++) {
      const row = y * W;
      for (let x = 1; x < W - 1; x++) {
        const i = row + x;
        if (!zone[i]) continue;
        const n =
          rock[i - W - 1]! + rock[i - W]! + rock[i - W + 1]! + rock[i - 1]! + rock[i + 1]! + rock[i + W - 1]! + rock[i + W]! + rock[i + W + 1]!;
        next[i] = rock[i] ? (n >= 4 ? 1 : 0) : n >= 5 ? 1 : 0;
      }
    }
    rock.set(next);
  }
  // Fill pockets under 12 cells.
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const region = new Int32Array(W * H);
  for (let i = y0 * W; i < W * H; i++) {
    if (rock[i] || seen[i]) continue;
    let sp = 0;
    let rn = 0;
    stack[sp++] = i;
    seen[i] = 1;
    while (sp > 0) {
      const c = stack[--sp]!;
      region[rn++] = c;
      const cx = c % W;
      if (c >= W && !rock[c - W] && !seen[c - W]) {
        seen[c - W] = 1;
        stack[sp++] = c - W;
      }
      if (c + W < W * H && !rock[c + W] && !seen[c + W]) {
        seen[c + W] = 1;
        stack[sp++] = c + W;
      }
      if (cx > 0 && !rock[c - 1] && !seen[c - 1]) {
        seen[c - 1] = 1;
        stack[sp++] = c - 1;
      }
      if (cx < W - 1 && !rock[c + 1] && !seen[c + 1]) {
        seen[c + 1] = 1;
        stack[sp++] = c + 1;
      }
    }
    if (rn < 12) continue;
    for (let k = 0; k < rn; k++) {
      const c = region[k]!;
      if (tiles[c] !== T.BEDROCK) tiles[c] = T.AIR;
    }
  }
}

/** Long winding tunnels, so caves connect and lead somewhere. */
function worms(tiles: Uint8Array, surface: Int16Array, rng: RngState, count: number): void {
  for (let k = 0; k < count; k++) {
    let x = 10 + nextInt(rng, W - 20);
    if (Math.abs(x - SPAWN_X) < 12) x += 24;
    let y = surface[Math.min(W - 1, x)]! + 10 + nextInt(rng, 100);
    let dir = nextFloat(rng) * Math.PI * 2;
    const len = 60 + nextInt(rng, 90);
    for (let step = 0; step < len; step++) {
      const r = 1 + nextFloat(rng) * 0.9;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dy * dy > r * r) continue;
          const xx = Math.round(x + dx);
          const yy = Math.round(y + dy);
          if (xx < 1 || xx >= W - 1 || yy >= 197) continue;
          if (yy < surface[xx]! + 5) continue;
          if (Math.abs(xx - SPAWN_X) <= 5 && yy < surface[xx]! + 14) continue;
          tiles[yy * W + xx] = T.AIR;
        }
      }
      dir += (nextFloat(rng) - 0.5) * 0.7;
      // Keep tunnels mostly level, drifting down.
      const dy = Math.sin(dir) * 0.6 + 0.15;
      x += Math.cos(dir);
      y += dy;
      if (y > 194) dir = -Math.abs(dir);
      if (x < 2 || x > W - 3) break;
    }
  }
}

function veins(
  tiles: Uint8Array,
  rng: RngState,
  count: number,
  min: number,
  max: number,
  top: (x: number) => number,
  bottom: (x: number) => number,
  hosts: readonly number[],
  ore: number,
): void {
  for (let v = 0; v < count; v++) {
    let x = 0;
    let y = 0;
    let found = false;
    for (let tries = 0; tries < 12 && !found; tries++) {
      x = 2 + nextInt(rng, W - 4);
      const t0 = top(x);
      const b0 = bottom(x);
      if (b0 <= t0) continue;
      y = t0 + nextInt(rng, b0 - t0);
      found = hosts.includes(tiles[y * W + x]!);
    }
    if (!found) continue;
    const n = min + nextInt(rng, max - min + 1);
    let placed = 0;
    for (let step = 0; step < n * 4 && placed < n; step++) {
      const i = y * W + x;
      if (hosts.includes(tiles[i]!)) {
        tiles[i] = ore;
        placed++;
      }
      const d = nextInt(rng, 4);
      if (d === 0 && x > 1) x--;
      else if (d === 1 && x < W - 2) x++;
      else if (d === 2 && y > 1) y--;
      else if (d === 3 && y < H - 3) y++;
    }
  }
}

function blobs(
  tiles: Uint8Array,
  rng: RngState,
  count: number,
  radius: number,
  top: (x: number) => number,
  bottom: (x: number) => number,
  hosts: readonly number[],
  fill: number,
): void {
  for (let b = 0; b < count; b++) {
    const x = 3 + nextInt(rng, W - 6);
    const t0 = top(x);
    const b0 = bottom(x);
    if (b0 <= t0) continue;
    const y = t0 + nextInt(rng, b0 - t0);
    const r = radius + nextInt(rng, 2);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        if ((dx * dx) / ((r + 1) * (r + 1)) + (dy * dy) / (r * r) > 1) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || xx >= W || yy < 0 || yy >= H - 2) continue;
        const i = yy * W + xx;
        if (hosts.includes(tiles[i]!)) tiles[i] = fill;
      }
    }
  }
}

function plantTree(tiles: Uint8Array, x: number, ground: number, height: number): boolean {
  if (x < 3 || x > W - 4) return false;
  if (tiles[ground * W + x] !== T.GRASS) return false;
  for (let k = 1; k <= height + 2; k++) if (tiles[(ground - k) * W + x] !== T.AIR) return false;
  for (let k = 1; k <= height; k++) tiles[(ground - k) * W + x] = T.TRUNK;
  const ty = ground - height;
  for (let dy = -2; dy <= 1; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dy * dy > 5) continue;
      const i = (ty + dy) * W + x + dx;
      if (tiles[i] === T.AIR) tiles[i] = T.LEAVES;
    }
  }
  return true;
}

function plantTrees(tiles: Uint8Array, surface: Int16Array, rng: RngState): void {
  let near = 0;
  for (let x = 4 + nextInt(rng, 6); x < W - 4; x += 6 + nextInt(rng, 7)) {
    if (Math.abs(x - SPAWN_X) <= 3) continue;
    if (plantTree(tiles, x, surface[x]!, 4 + nextInt(rng, 4)) && Math.abs(x - SPAWN_X) <= 20) near++;
  }
  for (const x of [SPAWN_X + 7, SPAWN_X - 8, SPAWN_X + 13, SPAWN_X - 14]) {
    if (near >= 2) break;
    if (plantTree(tiles, x, surface[x]!, 5)) near++;
  }
}
