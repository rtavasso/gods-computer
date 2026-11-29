import { describe, expect, it } from 'vitest';
import { cloneRng, createRng, deriveSeed, hashFloat, nextFloat, nextInt, nextU32 } from '../../src/core/rng.ts';

describe('rng', () => {
  it('is deterministic for a seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 100; i++) expect(nextU32(a)).toBe(nextU32(b));
  });

  it('differs across nearby seeds', () => {
    expect(nextU32(createRng(1))).not.toBe(nextU32(createRng(2)));
  });

  it('floats are in [0,1) and roughly uniform', () => {
    const r = createRng(9);
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 100_000; i++) {
      const f = nextFloat(r);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      buckets[Math.floor(f * 10)]++;
    }
    for (const b of buckets) expect(Math.abs(b - 10_000)).toBeLessThan(500);
  });

  it('ints stay in range', () => {
    const r = createRng(3);
    for (let i = 0; i < 1000; i++) {
      const n = nextInt(r, 7);
      expect(Number.isInteger(n) && n >= 0 && n < 7).toBe(true);
    }
  });

  it('clones continue identically', () => {
    const r = createRng(5);
    nextU32(r);
    const c = cloneRng(r);
    expect(nextU32(c)).toBe(nextU32(r));
  });

  it('derived seeds are stable and label-dependent', () => {
    expect(deriveSeed(1, 'hello-world')).toBe(deriveSeed(1, 'hello-world'));
    expect(deriveSeed(1, 'hello-world')).not.toBe(deriveSeed(1, 'number-line'));
  });

  it('hashFloat is stable', () => {
    expect(hashFloat(1, 2, 3)).toBe(hashFloat(1, 2, 3));
    expect(hashFloat(1, 2, 3)).not.toBe(hashFloat(1, 2, 4));
  });
});
