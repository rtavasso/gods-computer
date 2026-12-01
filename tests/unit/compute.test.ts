// Compute (D-042): FLOPS are the machine's live capacity. A universe holds
// its requirement while it is open or in the background; whatever nothing
// running holds mines cycles. Writing needs the requirement at minimum
// settings, booting needs it free, and so does turning a constant up.
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { REQUIREMENT_PER_LEVEL, TIER_FLOPS, TIER_FLOPS_GROWTH, installedMult, tierFlops } from '../../src/core/compute.ts';
import {
  advance,
  bootCheck,
  cyclesPerSec,
  dispatch,
  flops,
  flopsHeldNow,
  flopsRunning,
  miningPerFlop,
  minedOver,
  miningRate,
  newGame,
  requirement,
  spareFlops,
  stepTiers,
  throttle,
  tierCounts,
  tierRates,
  writeCheck,
} from '../../src/core/engine.ts';
import { universeById } from '../../src/core/registry.ts';
import type { GameState } from '../../src/core/state.ts';
import { clone, earnAll, grow, startedGame, withFlops } from '../helpers.ts';

const HW = 'hello-world';
const NL = 'number-line';

function rel(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
}

/** hello.c and number-line written, with `spare` FLOPS beyond both their requirements. */
function twoWritten(spare = 0): GameState {
  const s = startedGame();
  grow(s, HW, 3);
  const need = universeById(NL)!.unlock.complexity;
  if (s.universes[HW]!.peak < need) s.universes[HW]!.peak = need;
  withFlops(s, requirement(s, HW) + requirement(s, NL, true) + spare);
  expect(dispatch(s, { type: 'write', universe: NL }).ok).toBe(true);
  return s;
}

describe('the requirement', () => {
  it('is its tier’s base times 1 + 0.1 × each constant’s setting', () => {
    expect(tierFlops(0)).toBe(TIER_FLOPS[0]);
    expect(tierFlops(TIER_FLOPS.length)).toBe(TIER_FLOPS[TIER_FLOPS.length - 1]! * TIER_FLOPS_GROWTH);
    expect(installedMult([0, 0])).toBe(1);
    expect(installedMult([2, 1])).toBeCloseTo((1 + 2 * REQUIREMENT_PER_LEVEL) * (1 + REQUIREMENT_PER_LEVEL), 12);
    const s = startedGame();
    expect(requirement(s, HW)).toBe(tierFlops(universeById(HW)!.tier));
    const c = s.universes[HW]!.constants.PRINT_SPEED!;
    c.level = 3;
    c.setting = 2;
    expect(requirement(s, HW)).toBeCloseTo(tierFlops(0) * (1 + 2 * REQUIREMENT_PER_LEVEL), 9);
    // At minimum settings, whatever is owned.
    expect(requirement(s, HW, true)).toBe(tierFlops(0));
  });
});

describe('writing and booting', () => {
  it('writing costs no cycles: it waits for the FLOPS, then opens the universe', () => {
    const s = newGame(1);
    s.computer.compute = new Decimal(1e9);
    expect(writeCheck(s, HW).ok).toBe(false);
    expect(writeCheck(s, HW).missing).toBe(`needs ${tierFlops(0)} FLOPS`);
    expect(dispatch(s, { type: 'write', universe: HW }).ok).toBe(false);
    withFlops(s, tierFlops(0));
    expect(writeCheck(s, HW).ok).toBe(true);
    expect(dispatch(s, { type: 'write', universe: HW }).ok).toBe(true);
    expect(s.computer.compute.toNumber()).toBe(1e9);
    expect(s.focus).toBe(HW);
    expect(flopsHeldNow(s)).toBe(tierFlops(0));
  });

  it('switching to another universe needs its requirement free, counting the background but not the one it replaces', () => {
    const s = twoWritten();
    expect(s.focus).toBe(NL);
    // Exactly enough for both, so either can be open while the other is not.
    expect(bootCheck(s, HW).ok).toBe(true);
    withFlops(s, requirement(s, NL) + requirement(s, HW) - 1);
    // hello.c in the background holds its share, so number-line no longer fits beside it.
    earnAll(s);
    s.computer.upgrades.memory = 1;
    dispatch(s, { type: 'focus', universe: HW });
    withFlops(s, requirement(s, NL) + requirement(s, HW));
    expect(dispatch(s, { type: 'setBackground', universe: HW, on: true }).ok).toBe(true);
    withFlops(s, requirement(s, NL) + requirement(s, HW) - 1);
    const check = bootCheck(s, NL);
    expect(check.ok).toBe(false);
    expect(check.free).toBeCloseTo(requirement(s, NL) - 1, 9);
    expect(dispatch(s, { type: 'focus', universe: NL }).ok).toBe(false);
    expect(s.focus).toBe(HW);
    withFlops(s, requirement(s, NL) + requirement(s, HW));
    expect(dispatch(s, { type: 'focus', universe: NL }).ok).toBe(true);
  });

  it('a universe going to the background needs its FLOPS free when it isn’t the open one', () => {
    const s = twoWritten();
    earnAll(s);
    s.computer.upgrades.memory = 1;
    s.computer.upgrades.ram = 4;
    // Number-line is open; hello.c is not. Room for one of them only.
    withFlops(s, requirement(s, NL));
    expect(dispatch(s, { type: 'setBackground', universe: HW, on: true }).reason).toMatch(/FLOPS free/);
    withFlops(s, requirement(s, NL) + requirement(s, HW));
    const r = dispatch(s, { type: 'setBackground', universe: HW, on: true });
    if (!r.ok) expect(r.reason).not.toMatch(/FLOPS/);
  });

  it('turning a constant up while it runs needs the room; turning it down never does', () => {
    const s = startedGame();
    const c = s.universes[HW]!.constants.PRINT_SPEED!;
    c.level = 2;
    c.setting = 0;
    expect(dispatch(s, { type: 'setConstant', universe: HW, constant: 'PRINT_SPEED', setting: 1 }).reason).toMatch(/more FLOPS free/);
    withFlops(s, tierFlops(0) * (1 + REQUIREMENT_PER_LEVEL));
    expect(dispatch(s, { type: 'setConstant', universe: HW, constant: 'PRINT_SPEED', setting: 1 }).ok).toBe(true);
    expect(dispatch(s, { type: 'setConstant', universe: HW, constant: 'PRINT_SPEED', setting: 2 }).ok).toBe(false);
    expect(dispatch(s, { type: 'setConstant', universe: HW, constant: 'PRINT_SPEED', setting: 0 }).ok).toBe(true);
    // Not running: anything goes, and booting it then needs the room.
    dispatch(s, { type: 'focus', universe: null });
    expect(dispatch(s, { type: 'setConstant', universe: HW, constant: 'PRINT_SPEED', setting: 2 }).ok).toBe(true);
    expect(bootCheck(s, HW).ok).toBe(false);
  });
});

describe('mining', () => {
  it('spare FLOPS mine cycles; what running universes hold doesn’t', () => {
    const s = startedGame();
    withFlops(s, tierFlops(0) + 50);
    expect(flopsRunning(s)).toBe(tierFlops(0));
    expect(spareFlops(s)).toBeCloseTo(50, 9);
    expect(miningRate(s)).toBeCloseTo(50 * miningPerFlop(s), 9);
    // Closed, hello.c holds nothing and every FLOP mines.
    dispatch(s, { type: 'focus', universe: null });
    expect(flopsHeldNow(s)).toBe(0);
    expect(miningRate(s)).toBeCloseTo(flops(s) * miningPerFlop(s), 9);
  });

  it('an open universe that is paused holds its FLOPS but mines nothing and runs nothing', () => {
    const s = startedGame();
    withFlops(s, tierFlops(0) + 10);
    dispatch(s, { type: 'pause', on: true });
    expect(flopsHeldNow(s)).toBe(tierFlops(0));
    expect(flopsRunning(s)).toBe(0);
    // Paused, nothing runs, so it isn't holding back mining.
    expect(miningRate(s)).toBeCloseTo(flops(s) * miningPerFlop(s), 9);
  });

  it('one big step mines what many small ones do, while threads grow across the line', () => {
    const s = newGame(3);
    withFlops(s, 150);
    s.computer.tiers.processes = { bought: 4, amount: 4 };
    s.computer.tiers.cores = { bought: 1, amount: 1 };
    // Hold more than there is: mining starts only once the threads grow past it.
    const held = 180;
    const a = clone(s);
    const b = clone(s);
    // Stand-in for a running universe: hold `held` by hand through the engine's own integrator.
    const big = minedBy(a, 120, held, 1);
    const small = minedBy(b, 120, held, 2000);
    expect(big).toBeGreaterThan(0);
    expect(rel(big, small)).toBeLessThan(1e-6);
  });

  it('cyclesPerSec counts mining with what the universes compile', () => {
    const s = startedGame();
    withFlops(s, tierFlops(0) + 30);
    const before = s.computer.totalCompute.toNumber();
    const rate = cyclesPerSec(s).toNumber();
    expect(rate).toBeGreaterThanOrEqual(miningRate(s));
    advance(s, 1, 1);
    expect(s.computer.totalCompute.toNumber() - before).toBeGreaterThanOrEqual(miningRate(s) * 0.999);
  });
});

describe('over-allocated', () => {
  it('when universes hold more than there is, each runs at the share there is', () => {
    const s = startedGame();
    expect(throttle(s)).toBe(1);
    withFlops(s, tierFlops(0) / 2);
    expect(throttle(s)).toBeCloseTo(0.5, 9);
    expect(miningRate(s)).toBe(0);
  });
});

/** Mine `seconds` with `held` FLOPS held, in `steps` equal steps, growing the tiers between them. */
function minedBy(s: GameState, seconds: number, held: number, steps: number): number {
  const h = seconds / steps;
  let total = 0;
  for (let i = 0; i < steps; i++) {
    const rates = tierRates(s);
    total += minedOver(s, h, held, rates, tierCounts(s));
    stepTiers(s, h);
  }
  return total;
}
