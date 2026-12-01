// Base reality's rule shop (D-044): a universe's constants open only part of
// their levels until its range is widened with insight, and their top levels
// also cost another universe's yield.
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { constantCost, constantTerms, dispatch, parseAction } from '../../src/core/engine.ts';
import { pairOf, rangeOf } from '../../src/core/economy/defs.ts';
import { universeById } from '../../src/core/registry.ts';
import { RULE_PAIRS, WIDEN_MAX, openLevels, pairedFrom, widenCost } from '../../src/core/rules.ts';
import { fromSaveFile, toSaveFile } from '../../src/core/save.ts';
import type { GameState } from '../../src/core/state.ts';
import { UNIVERSES } from '../../src/core/registry.ts';
import { earnAll, roomForAll, setConstant, startedGame } from '../helpers.ts';

const HW = 'hello-world';
const NL = 'number-line';
const sim = universeById(HW)!;
const speed = sim.constants.find((c) => c.id === 'PRINT_SPEED')!;

/** hello.c written, every constant exposed, cycles and FLOPS to spare. */
function shop(): GameState {
  const s = earnAll(startedGame());
  s.computer.compute = new Decimal(1e30);
  roomForAll(s, 1e9);
  return s;
}

const buySpeed = (s: GameState) => dispatch(s, { type: 'buyConstant', universe: HW, constant: 'PRINT_SPEED' });

describe('ranges (D-044)', () => {
  it('open three quarters of a constant’s levels, and an eighth more with each widening', () => {
    expect(openLevels(14, 0)).toBe(11);
    expect(openLevels(14, 1)).toBe(13);
    expect(openLevels(14, 2)).toBe(14);
    expect(openLevels(1, 0)).toBe(1);
    expect(openLevels(60, WIDEN_MAX)).toBe(60);
    expect(openLevels(60, 99)).toBe(60);
  });

  it('a constant stops at its range until insight widens it', () => {
    const s = shop();
    s.materials[NL] = new Decimal(1e30);
    setConstant(s, 'PRINT_SPEED', rangeOf(s, sim, speed));
    expect(buySpeed(s)).toEqual({ ok: false, reason: 'widen Hello, World’s range first' });
    expect(dispatch(s, { type: 'widen', universe: HW })).toEqual({ ok: false, reason: 'not enough insight' });
    s.meta.insight = widenCost(sim.tier, 0);
    expect(dispatch(s, { type: 'widen', universe: HW }).ok).toBe(true);
    expect(s.meta.insight).toBe(0);
    expect(s.meta.widened[HW]).toBe(1);
    expect(s.log.some((e) => /hello\.c widened \(.*PRINT_SPEED 13\/14/.test(e.text))).toBe(true);
    expect(buySpeed(s).ok).toBe(true);
  });

  it('widening costs more each time, stops at the full range, and needs the universe written', () => {
    const s = shop();
    s.meta.insight = 1000;
    expect(dispatch(s, { type: 'widen', universe: NL })).toEqual({ ok: false, reason: 'not written yet' });
    expect(dispatch(s, { type: 'widen', universe: 'nowhere' })).toEqual({ ok: false, reason: 'unknown universe' });
    for (let n = 0; n < WIDEN_MAX; n++) {
      const before = s.meta.insight;
      expect(dispatch(s, { type: 'widen', universe: HW }).ok).toBe(true);
      expect(before - s.meta.insight).toBe(widenCost(sim.tier, n));
    }
    expect(widenCost(sim.tier, 1)).toBeGreaterThan(widenCost(sim.tier, 0));
    expect(dispatch(s, { type: 'widen', universe: HW })).toEqual({ ok: false, reason: 'its whole range is open' });
    expect(rangeOf(s, sim, speed)).toBe(speed.maxLevel);
  });

  it('a widening is kept through Reflection and in the save', () => {
    const s = shop();
    s.meta.insight = 100;
    dispatch(s, { type: 'widen', universe: HW });
    s.universes[HW]!.peak = 1e9;
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    expect(s.meta.widened[HW]).toBe(1);
    const back = fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(s, 0)))).state;
    expect(back.meta.widened).toEqual({ [HW]: 1 });
  });

  it('a hostile save’s widenings are clamped to what exists', () => {
    const s = shop();
    const file = JSON.parse(JSON.stringify(toSaveFile(s, 0)));
    file.game.meta.widened = { [HW]: 99, [NL]: -3, nowhere: 2, momentum: 'x', strata: 1.7 };
    const back = fromSaveFile(file).state;
    expect(back.meta.widened).toEqual({ [HW]: WIDEN_MAX, strata: 1 });
  });

  it('a level bought before ranges existed is kept', () => {
    const s = shop();
    setConstant(s, 'PRINT_SPEED', speed.maxLevel - 1);
    const back = fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(s, 0)))).state;
    expect(back.universes[HW]!.constants.PRINT_SPEED!.level).toBe(speed.maxLevel - 1);
  });

  it('parses, and refuses junk', () => {
    expect(parseAction({ type: 'widen', universe: HW })).toEqual({ type: 'widen', universe: HW });
    expect(parseAction({ type: 'widen', universe: 4 })).toBeNull();
  });
});

describe('paired yield (D-044)', () => {
  it('pairs go both ways and name real universes', () => {
    for (const [a, b] of Object.entries(RULE_PAIRS)) {
      expect(universeById(a)).toBeDefined();
      expect(universeById(b)).toBeDefined();
      expect(RULE_PAIRS[b]).toBe(a);
    }
    for (const u of UNIVERSES) expect(pairOf(u.id)).toBeDefined();
  });

  it('a constant’s bottom half costs only cycles', () => {
    const s = shop();
    setConstant(s, 'PRINT_SPEED', pairedFrom(speed.maxLevel) - 1);
    expect(constantTerms(s, sim, s.universes[HW]!, speed, pairedFrom(speed.maxLevel) - 1).paired).toBeNull();
    expect(buySpeed(s).ok).toBe(true);
  });

  it('its top half also costs the pair’s yield, worth the cycle price', () => {
    const s = shop();
    const level = pairedFrom(speed.maxLevel);
    setConstant(s, 'PRINT_SPEED', level);
    const t = constantTerms(s, sim, s.universes[HW]!, speed, level);
    expect(t.paired?.from).toBe(NL);
    const nl = universeById(NL)!;
    expect(t.paired!.amount.toNumber()).toBe(Math.ceil(constantCost(s, speed, level).toNumber() / nl.cyclesPerOutput));
    expect(buySpeed(s)).toEqual({ ok: false, reason: 'not enough beats' });
    s.materials[NL] = t.paired!.amount.add(5);
    s.computer.compute = constantCost(s, speed, level).add(7);
    expect(buySpeed(s).ok).toBe(true);
    expect(s.materials[NL]!.toNumber()).toBe(5);
    expect(s.computer.compute.toNumber()).toBe(7);
  });
});
