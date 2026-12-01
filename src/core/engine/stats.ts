// The computer's numbers, each worked out by the economy kernel from the
// declarations in src/core/economy/defs.ts, so what a number is made of can
// be explained term by term and drawn on the economy map.
// Part of the engine (src/core/engine.ts re-exports every module).
import type { Decimal } from '../bignum.ts';
import { COMPUTER_UPGRADES, type ComputerUpgradeDef } from '../computer.ts';
import type { LocalConstantDef } from '../constants.ts';
import { CONSTANT_COST, CYCLE_MULT, KNOWLEDGE, MEMORY, OFFLINE_CAP, PAIRED_COST, PIPE_LIMIT, RECOMPILE, UPGRADES, rangeOf } from '../economy/defs.ts';
import { chargedIn, evaluate, isShown, priceOf } from '../economy/kernel.ts';
import type { UniverseSim } from '../universe.ts';
import type { GameState, UniverseSlot } from '../state.ts';
import { upgradeLevel, yieldOf } from './read.ts';

/** Computer upgrades and installs the player can see now: each shows once the step before it is done (D-033). */
export function visibleUpgrades(state: GameState): readonly ComputerUpgradeDef[] {
  return COMPUTER_UPGRADES.filter((u) => isShown(UPGRADES.get(u.id)!, state, undefined));
}

/** What an upgrade's next level costs: an install God bought in an earlier run comes back cheaper. */
export function upgradeCost(state: GameState, def: ComputerUpgradeDef, level: number = upgradeLevel(state, def.id)): Decimal {
  return priceOf(UPGRADES.get(def.id)!.costs[0]!, state, { level });
}

/** Multiplier on every cycle the computer earns: THINKING_SPEED and the Clock. */
export function cycleMult(state: GameState): number {
  return evaluate(CYCLE_MULT, state, undefined);
}

export function memoryTotal(state: GameState): number {
  return evaluate(MEMORY, state, undefined);
}

/** What a local constant's next level costs in cycles, after the Toolchain. */
export function constantCost(state: GameState, def: LocalConstantDef, level: number): Decimal {
  return priceOf(CONSTANT_COST, state, { def, level });
}

/** A constant's next level in the rule shop (D-044): the levels open to it, and the other universe's yield its top levels cost. */
export interface ConstantTerms {
  /** Levels the computer can buy now, of `def.maxLevel`. */
  range: number;
  /** Its pair's yield the next level also costs, if it does. */
  paired: { from: string; amount: Decimal; have: Decimal } | null;
}

export function constantTerms(state: GameState, sim: UniverseSim, slot: UniverseSlot, def: LocalConstantDef, level: number): ConstantTerms {
  const at = { sim, slot, def, level };
  const currency = chargedIn(PAIRED_COST, state, at);
  const from = currency?.split(':').pop();
  return {
    range: rangeOf(state, sim, def),
    paired: currency && from ? { from, amount: priceOf(PAIRED_COST, state, at), have: yieldOf(state, from) } : null,
  };
}

/** How much time away counts (the Scheduler raises it). */
export function offlineCap(state: GameState): number {
  return evaluate(OFFLINE_CAP, state, undefined);
}

/** Knowledge: refactors this run plus INTUITION. Each point multiplies output. */
export function knowledge(state: GameState, slot: UniverseSlot): number {
  return evaluate(KNOWLEDGE, state, { slot });
}

/** How many pipes can run at once: one, and one more per Bus level. */
export function pipeLimit(state: GameState): number {
  return evaluate(PIPE_LIMIT, state, undefined);
}

/** Seconds a recompile takes now (Cooling shortens it). */
export function recompileSeconds(state: GameState): number {
  return evaluate(RECOMPILE, state, undefined);
}

/**
 * Could the next level of a constant be paid for now: inside its range, with
 * the cycles and any paired yield there (D-044)? FLOPS room is the buy's own
 * check, said when it is tried.
 */
export function constantAffordable(state: GameState, sim: UniverseSim, slot: UniverseSlot, def: LocalConstantDef): boolean {
  const level = slot.constants[def.id]?.level ?? 0;
  if (level >= def.maxLevel) return false;
  const t = constantTerms(state, sim, slot, def, level);
  if (level >= t.range) return false;
  if (t.paired && t.paired.have.lt(t.paired.amount)) return false;
  return state.computer.compute.gte(constantCost(state, def, level));
}
