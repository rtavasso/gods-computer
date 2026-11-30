// The cartridges' lamps read back what the build does to each game (D-032 §4).
import { describe, expect, it } from 'vitest';
import { buildFit, defaultShared, idleRateUnder } from '../../src/core/engine.ts';
import { sampleById } from '../../src/core/samples.ts';
import type { GameState } from '../../src/core/state.ts';
import { cartridges, fmtFit } from '../../src/ui/computer/view.ts';
import { clone } from '../helpers.ts';

function twoWritten(profiler: boolean): GameState {
  const s = sampleById('two-universes')!.build().state;
  s.computer.upgrades.profiler = profiler ? 1 : 0;
  return s;
}

const build = (over: Record<string, number>) => ({ ...defaultShared(), ...over });
const hello = (s: GameState, b: Record<string, number>) => cartridges(s, b).find((c) => c.id === 'hello-world')!;

describe('measuring a build', () => {
  it("compares a game's unattended output under the build with God's original physics", () => {
    const s = twoWritten(true);
    expect(idleRateUnder(s, 'hello-world', defaultShared())).toBeGreaterThan(0);
    expect(buildFit(s, 'hello-world', defaultShared())).toBeCloseTo(1, 9);
    // Hello, World's for loop types at 2^TIME and ENTROPY garbles characters.
    expect(buildFit(s, 'hello-world', build({ TIME: 1 }))).toBeCloseTo(2, 6);
    expect(buildFit(s, 'hello-world', build({ ENTROPY: 0.6 }))!).toBeLessThan(1);
  });

  it('changes nothing in the game it asks', () => {
    const s = twoWritten(true);
    const before = JSON.stringify(clone(s).universes);
    buildFit(s, 'hello-world', build({ TIME: 1, ENTROPY: 1 }));
    expect(JSON.stringify(clone(s).universes)).toBe(before);
  });

  it('has nothing to measure when a game makes nothing idle', () => {
    const s = twoWritten(true);
    s.universes['hello-world']!.state = sampleById('first-program')!.build().state.universes['hello-world']!.state;
    expect(buildFit(s, 'hello-world', build({ TIME: 1 }))).toBeNull();
  });
});

describe('the lamps', () => {
  it('says only STABLE or past the edge until the profiler measures', () => {
    const s = twoWritten(false);
    expect(hello(s, build({ TIME: 1 }))).toMatchObject({ verdict: 'STABLE', lamp: 'green', fit: null });
    expect(hello(s, build({ TIME: 1.5 }))).toMatchObject({ verdict: 'MIXED', lamp: 'amber' });
    expect(hello(s, build({ TIME: 1.5, ENTROPY: 0.8 }))).toMatchObject({ verdict: 'PAST EDGE', lamp: 'red' });
  });

  it('reads HELPS, HURTS or UNTOUCHED from the measured idle output once the profiler is in', () => {
    const s = twoWritten(true);
    expect(hello(s, build({ TIME: 1 }))).toMatchObject({ verdict: 'HELPS', lamp: 'green', note: 'idle ×2' });
    expect(hello(s, build({ TIME: -1 }))).toMatchObject({ verdict: 'HURTS', lamp: 'red', note: 'idle ×0.5' });
    expect(hello(s, defaultShared())).toMatchObject({ verdict: 'UNTOUCHED', lamp: 'off' });
  });

  it('shows what the build on the faders does against the one running now', () => {
    const s = twoWritten(true);
    s.shared = build({ TIME: 1 });
    expect(hello(s, build({ TIME: -1 })).note).toBe('idle ×0.5 (now ×2)');
    expect(hello(s, defaultShared()).note).toBe('Idles as God first wrote it (now ×2)');
  });

  it('still warns past a stable edge, and says what the extra output lasts until', () => {
    const s = twoWritten(true);
    const c = hello(s, build({ TIME: 1.5 }));
    expect(c.verdict).toBe('MIXED');
    expect(c.note).toContain('until it breaks');
  });

  it('prints a fit short', () => {
    expect(fmtFit(1.414)).toBe('idle ×1.4');
    expect(fmtFit(0.5)).toBe('idle ×0.5');
    expect(fmtFit(0.333)).toBe('idle ×0.33');
    expect(fmtFit(12.4)).toBe('idle ×12');
    expect(fmtFit(Infinity)).toBe('starts it idling');
  });
});
