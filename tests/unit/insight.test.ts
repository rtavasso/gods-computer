// Insight from a universe's milestones (D-043): each rung of a version's
// ladder pays once, ever; a refactor to a new version climbs it again, deeper.
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { advance, dispatch } from '../../src/core/engine.ts';
import { AUTOMATOR_TICK } from '../../src/core/engine/systems.ts';
import { INSIGHT_PER_RUNG, ladderOf, rungInsight, rungKey } from '../../src/core/economy/defs.ts';
import { REFLECT_AT } from '../../src/core/meta.ts';
import { universeById } from '../../src/core/registry.ts';
import type { GameState } from '../../src/core/state.ts';
import { hello, startedGame } from '../helpers.ts';

const HW = 'hello-world';
const ladder = ladderOf(universeById(HW)!);

/** Sends `rungs` of hello.c's ladder up since its version began, then lets the systems run. */
function climb(s: GameState, rungs: number): void {
  const slot = s.universes[HW]!;
  const at = new Decimal(ladder[rungs - 1]!);
  slot.versionOutput = at;
  if (slot.totalOutput.lt(at)) slot.totalOutput = at;
  advance(s, AUTOMATOR_TICK);
}

describe('insight from milestones (D-043)', () => {
  it('pays one per rung at v1, and says so in the log', () => {
    const s = startedGame();
    expect(s.meta.insight).toBe(0);
    climb(s, 2);
    expect(s.meta.insight).toBe(2 * INSIGHT_PER_RUNG);
    expect(s.meta.insightTotal).toBe(2 * INSIGHT_PER_RUNG);
    expect(s.meta.rungs[rungKey(HW, 1)]).toBe(2);
    expect(s.log.some((e) => /milestone 2 of \d+\. .*\+1 insight\./.test(e.text))).toBe(true);
  });

  it('pays each rung once: staying there, or reaching it again, pays nothing more', () => {
    const s = startedGame();
    climb(s, 2);
    const paid = s.meta.insight;
    advance(s, AUTOMATOR_TICK * 3);
    expect(s.meta.insight).toBe(paid);
    climb(s, 3);
    expect(s.meta.insight).toBe(paid + rungInsight(1));
  });

  it('does not pay again after a Reflection: the version keeps what it paid', () => {
    const s = startedGame();
    climb(s, 3);
    s.universes[HW]!.peak = REFLECT_AT;
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    const after = s.meta.insight;
    expect(s.universes[HW]!.version).toBe(1);
    climb(s, 3);
    expect(s.meta.insight).toBe(after);
    expect(s.meta.rungs[rungKey(HW, 1)]).toBe(3);
  });

  it('a refactor to a new version climbs the ladder again, each rung worth more', () => {
    const s = startedGame();
    hello(s).lines = new Decimal(2 ** 16 - 1);
    climb(s, 4);
    const v1 = s.meta.insight;
    expect(s.meta.rungs[rungKey(HW, 1)]).toBe(4);
    expect(dispatch(s, { type: 'refactor', universe: HW }).ok).toBe(true);
    expect(s.universes[HW]!.version).toBe(2);
    expect(s.universes[HW]!.versionOutput.toNumber()).toBe(0);
    // Its output this run still counts for God; only the climb for insight starts over.
    advance(s, AUTOMATOR_TICK);
    expect(s.meta.insight).toBe(v1);
    climb(s, 1);
    expect(s.meta.insight).toBe(v1 + rungInsight(2));
    expect(rungInsight(2)).toBe(2 * rungInsight(1));
    expect(s.log.some((e) => /v2: .* since v2, milestone 1 of \d+ again\. \+2 insight\./.test(e.text))).toBe(true);
  });
});
