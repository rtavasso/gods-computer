// Small deterministic randomness for hand-drawn wobble: the same key always
// draws the same stroke, so a page re-rendered for a new model doesn't jitter.

export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: uniform 0 … 1. */
export function rng(seed: number | string): () => number {
  let a = (typeof seed === 'string' ? hash(seed) : seed >>> 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** −1 … 1. */
export function signed(r: () => number): number {
  return r() * 2 - 1;
}
