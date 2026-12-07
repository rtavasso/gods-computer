// Seeded, serializable randomness for the bird sim (sfc32 seeded through
// splitmix32, the same approach as src/core/rng.ts, copied so the game
// stands alone). Sim code never calls Math.random().

export interface Rng {
  a: number;
  b: number;
  c: number;
  d: number;
}

function splitmix32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
}

export function createRng(seed: number): Rng {
  const sm = splitmix32(seed);
  const r = { a: sm(), b: sm(), c: sm(), d: sm() };
  for (let i = 0; i < 12; i++) u32(r);
  return r;
}

export function u32(r: Rng): number {
  const t = (((r.a + r.b) >>> 0) + r.d) >>> 0;
  r.d = (r.d + 1) >>> 0;
  r.a = (r.b ^ (r.b >>> 9)) >>> 0;
  r.b = (r.c + (r.c << 3)) >>> 0;
  r.c = ((r.c << 21) | (r.c >>> 11)) >>> 0;
  r.c = (r.c + t) >>> 0;
  return t;
}

/** Uniform in [0, 1). */
export function rand(r: Rng): number {
  return u32(r) / 4294967296;
}

export function range(r: Rng, lo: number, hi: number): number {
  return lo + (hi - lo) * rand(r);
}

export function int(r: Rng, n: number): number {
  return Math.floor(rand(r) * n);
}

export function chance(r: Rng, p: number): boolean {
  return rand(r) < p;
}

/** Standard normal (Box–Muller; one draw per call, deterministic). */
export function normal(r: Rng): number {
  const u = Math.max(1e-12, rand(r));
  const v = rand(r);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Exponential with the given rate (per second). */
export function expo(r: Rng, rate: number): number {
  return -Math.log(Math.max(1e-12, 1 - rand(r))) / rate;
}

export function pickWeighted<T>(r: Rng, items: readonly T[], weights: readonly number[]): T | null {
  let total = 0;
  for (const w of weights) total += Math.max(0, w);
  if (total <= 0) return null;
  let x = rand(r) * total;
  for (let i = 0; i < items.length; i++) {
    x -= Math.max(0, weights[i] ?? 0);
    if (x < 0) return items[i] as T;
  }
  return items[items.length - 1] as T;
}

/** Stateless hash to [0, 1), for looks and seeds that must not consume the stream. */
export function hash01(...parts: number[]): number {
  let h = 0x9e3779b9;
  for (const p of parts) {
    h = Math.imul(h ^ (p >>> 0), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}
