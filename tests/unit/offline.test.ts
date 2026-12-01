import { describe, expect, it } from 'vitest';
import { flops, newGame, yieldOf } from '../../src/core/engine.ts';
import { catchUp } from '../../src/core/offline.ts';
import { hello, setConstant, startedGame, testsMult } from '../helpers.ts';
import type { GameState } from '../../src/core/state.ts';

/** `base` cycles, times the passing tests: at least as many as passed before, at most as many as after (D-036). */
function expectCycles(got: number, base: number, before: number, s: GameState): void {
  expect(got).toBeGreaterThanOrEqual(base * before - 1e-6);
  expect(got).toBeLessThanOrEqual(base * testsMult(s) + 1e-6);
}

describe('offline progress', () => {
  it('only the computer idles at the start: away, hello.c holds nothing and every FLOP mines', () => {
    const s = startedGame();
    hello(s).loop = 5;
    const before = testsMult(s);
    const r = catchUp(s, 3600);
    expectCycles(r.cycles.toNumber(), flops(s) * 3600, before, s);
    expect(r.outputs).toEqual([]);
    expect(s.focus).toBe('hello-world'); // focus restored
  });

  it('background universes keep producing', () => {
    const s = startedGame();
    hello(s).loop = 13; // 1 line/s
    s.universes['hello-world']!.background = true;
    s.universes['hello-world']!.resident = true;
    const r = catchUp(s, 1000);
    expect(r.outputs[0]!.amount.toNumber()).toBeCloseTo(1000, 0);
    // Its output is kept as yield (D-043); it holds the machine's every FLOP, so nothing mines beside it (D-042).
    expect(yieldOf(s, 'hello-world').toNumber()).toBeCloseTo(1000, 0);
    expect(Math.abs(r.cycles.toNumber())).toBe(0);
  });

  it('caps time away', () => {
    const s = newGame(1);
    const r = catchUp(s, 10 * 24 * 3600, 3600);
    expect(r.capped).toBe(true);
    expect(r.simulatedSeconds).toBe(3600);
    expectCycles(r.cycles.toNumber(), 3600, 1, s);
  });

  it('reports a universe that crashed while you were away', () => {
    const s = startedGame();
    hello(s).loop = 1;
    s.universes['hello-world']!.background = true;
    s.universes['hello-world']!.resident = true;
    setConstant(s, 'PRINT_SPEED', 7);
    const r = catchUp(s, 600);
    expect(r.crashed).toEqual(['Hello, World']);
    expect(hello(s).crashed).toBe(true);
  });

  it('treats negative or broken time as zero', () => {
    const s = newGame(1);
    expect(catchUp(s, -500).simulatedSeconds).toBe(0);
    expect(catchUp(s, NaN).simulatedSeconds).toBe(0);
  });
});
