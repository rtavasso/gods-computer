import { describe, expect, it } from 'vitest';
import { newGame } from '../../src/core/engine.ts';
import { catchUp } from '../../src/core/offline.ts';
import { hello, setConstant, startedGame } from '../helpers.ts';

describe('offline progress', () => {
  it('only the computer idles at the start', () => {
    const s = startedGame();
    hello(s).loop = 5;
    const r = catchUp(s, 3600);
    expect(r.cycles.toNumber()).toBeCloseTo(3600, 6);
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
    expect(r.cycles.toNumber()).toBeCloseTo(1000 + 2000, 0);
  });

  it('caps time away', () => {
    const s = newGame(1);
    const r = catchUp(s, 10 * 24 * 3600, 3600);
    expect(r.capped).toBe(true);
    expect(r.simulatedSeconds).toBe(3600);
    expect(r.cycles.toNumber()).toBeCloseTo(3600, 6);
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
