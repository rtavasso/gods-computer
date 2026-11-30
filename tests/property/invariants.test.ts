import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { advance, setPaused } from '../../src/core/engine.ts';
import { catchUp } from '../../src/core/offline.ts';
import { stateHash } from '../../src/core/save.ts';
import { clone, hello, isFiniteDecimal } from '../helpers.ts';
import { play, playArb, playNoPipesArb } from './arbitraries.ts';

const RUNS = { numRuns: 150 };
/** Random play now runs every game's rules, and some games are heavy: room on a busy CI runner. */
const PROPERTY_TIMEOUT = 60_000;

describe('invariants under random play', { timeout: PROPERTY_TIMEOUT }, () => {
  it('resources never go negative, NaN or infinite', () => {
    fc.assert(
      fc.property(playArb, ({ seed, startCycles, startLines, moves }) => {
        const s = play(seed, startCycles, moves, startLines);
        const h = hello(s);
        for (const d of [s.computer.compute, s.computer.totalCompute, h.bytes, h.chars, h.lines]) {
          expect(isFiniteDecimal(d)).toBe(true);
          expect(d.gte(0)).toBe(true);
        }
        expect(h.instability).toBeGreaterThanOrEqual(0);
        expect(h.instability).toBeLessThanOrEqual(100);
        expect(h.progress).toBeGreaterThanOrEqual(0);
        for (const slot of Object.values(s.universes)) {
          for (const c of Object.values(slot.constants)) {
            expect(c.setting).toBeLessThanOrEqual(c.level);
            expect(c.setting).toBeGreaterThanOrEqual(0);
          }
          expect(Number.isFinite(slot.peak) && slot.peak >= 0).toBe(true);
          expect(slot.corrupted).toBeGreaterThanOrEqual(0);
        }
        for (const slot of Object.values(s.universes)) {
          expect(isFiniteDecimal(slot.totalOutput) && slot.totalOutput.gte(0)).toBe(true);
          expect(slot.lag).toBeGreaterThanOrEqual(0);
          expect(slot.lag).toBeLessThan(1);
        }
        expect(s.recompile).toBeGreaterThanOrEqual(0);
        expect(s.meta.insight).toBeGreaterThanOrEqual(0);
        // Pipes never loop and each universe has at most one stdin.
        const tos = s.pipes.map((p) => p.to);
        expect(new Set(tos).size).toBe(tos.length);
        expect(s.pipes.every((p) => p.from !== p.to)).toBe(true);
      }),
      RUNS,
    );
  });

  it('the same seed and moves always give the same state (determinism)', () => {
    fc.assert(
      fc.property(playArb, ({ seed, startCycles, startLines, moves }) => {
        expect(stateHash(play(seed, startCycles, moves, startLines))).toBe(stateHash(play(seed, startCycles, moves, startLines)));
      }),
      { numRuns: 60 },
    );
  });

  it('saving and loading changes nothing, and play continues identically', () => {
    fc.assert(
      fc.property(playArb, fc.double({ min: 0, max: 300, noNaN: true }), ({ seed, startCycles, startLines, moves }, more) => {
        const a = play(seed, startCycles, moves, startLines);
        const b = clone(a);
        // Pause is session state, not saved (a loaded game starts unpaused),
        // so carry it across as the page would. Assigned directly: a's
        // universes already heard about the pause, and that is in the save.
        b.paused = a.paused;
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
      fc.property(playNoPipesArb, fc.double({ min: 1, max: 900, noNaN: true }), ({ seed, startCycles, startLines, moves }, seconds) => {
        const base = play(seed, startCycles, moves, startLines);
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
      fc.property(playNoPipesArb, fc.double({ min: 0, max: 20000, noNaN: true }), ({ seed, startCycles, startLines, moves }, away) => {
        const base = play(seed, startCycles, moves, startLines);
        const offline = clone(base);
        const live = clone(base);
        catchUp(offline, away);
        const paused = live.paused;
        setPaused(live, true);
        advance(live, away, 0.5);
        setPaused(live, paused);
        const x = offline.computer.compute.toNumber();
        const y = live.computer.compute.toNumber();
        expect(Math.abs(x - y) / Math.max(1, x, y)).toBeLessThan(1e-6);
        expect(offline.focus).toBe(base.focus);
      }),
      { numRuns: 80 },
    );
  });
});
