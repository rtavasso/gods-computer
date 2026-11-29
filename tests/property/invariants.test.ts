import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { advance } from '../../src/core/engine.ts';
import { catchUp } from '../../src/core/offline.ts';
import { stateHash } from '../../src/core/save.ts';
import { clone, hello, isFiniteDecimal } from '../helpers.ts';
import { play, playArb } from './arbitraries.ts';

const RUNS = { numRuns: 150 };

describe('invariants under random play', () => {
  it('resources never go negative, NaN or infinite', () => {
    fc.assert(
      fc.property(playArb, ({ seed, startCycles, moves }) => {
        const s = play(seed, startCycles, moves);
        const h = hello(s);
        for (const d of [s.computer.compute, s.computer.totalCompute, h.bytes, h.chars, h.lines]) {
          expect(isFiniteDecimal(d)).toBe(true);
          expect(d.gte(0)).toBe(true);
        }
        expect(h.instability).toBeGreaterThanOrEqual(0);
        expect(h.instability).toBeLessThanOrEqual(100);
        expect(h.progress).toBeGreaterThanOrEqual(0);
        for (const c of Object.values(s.universes['hello-world']!.constants)) {
          expect(c.setting).toBeLessThanOrEqual(c.level);
          expect(c.setting).toBeGreaterThanOrEqual(0);
        }
      }),
      RUNS,
    );
  });

  it('the same seed and moves always give the same state (determinism)', () => {
    fc.assert(
      fc.property(playArb, ({ seed, startCycles, moves }) => {
        expect(stateHash(play(seed, startCycles, moves))).toBe(stateHash(play(seed, startCycles, moves)));
      }),
      { numRuns: 60 },
    );
  });

  it('saving and loading changes nothing, and play continues identically', () => {
    fc.assert(
      fc.property(playArb, fc.double({ min: 0, max: 300, noNaN: true }), ({ seed, startCycles, moves }, more) => {
        const a = play(seed, startCycles, moves);
        const b = clone(a);
        expect(stateHash(b)).toBe(stateHash(a));
        advance(a, more);
        advance(b, more);
        expect(stateHash(b)).toBe(stateHash(a));
      }),
      RUNS,
    );
  });

  it('big steps match small steps (offline catch-up = playing through)', () => {
    fc.assert(
      fc.property(playArb, fc.double({ min: 1, max: 900, noNaN: true }), ({ seed, startCycles, moves }, seconds) => {
        const base = play(seed, startCycles, moves);
        const small = clone(base);
        const big = clone(base);
        advance(small, seconds, 0.1);
        advance(big, seconds, seconds); // one step
        const rel = (x: number, y: number) => Math.abs(x - y) / Math.max(1, Math.abs(x), Math.abs(y));
        expect(rel(small.computer.compute.toNumber(), big.computer.compute.toNumber())).toBeLessThan(1e-6);
        expect(rel(hello(small).chars.toNumber(), hello(big).chars.toNumber())).toBeLessThan(1e-6);
        // Whole lines can differ by one from float rounding at a line boundary.
        expect(Math.abs(hello(small).lines.toNumber() - hello(big).lines.toNumber())).toBeLessThanOrEqual(1);
        expect(hello(small).crashed).toBe(hello(big).crashed);
      }),
      RUNS,
    );
  });

  it('offline catch-up equals running the same time with nobody watching', () => {
    fc.assert(
      fc.property(playArb, fc.double({ min: 0, max: 20000, noNaN: true }), ({ seed, startCycles, moves }, away) => {
        const base = play(seed, startCycles, moves);
        const offline = clone(base);
        const live = clone(base);
        catchUp(offline, away);
        const focus = live.focus;
        live.focus = null;
        advance(live, away, 0.5);
        live.focus = focus;
        const x = offline.computer.compute.toNumber();
        const y = live.computer.compute.toNumber();
        expect(Math.abs(x - y) / Math.max(1, x, y)).toBeLessThan(1e-6);
        expect(offline.focus).toBe(base.focus);
      }),
      { numRuns: 80 },
    );
  });
});
