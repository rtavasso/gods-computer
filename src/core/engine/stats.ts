// The computer's numbers, each worked out by the economy kernel from the
// declarations in src/core/economy/defs.ts, so what a number is made of can
// be explained term by term and drawn on the economy map.
// Part of the engine (src/core/engine.ts re-exports every module).
import type { Decimal } from '../bignum.ts';
import { COMPUTER_UPGRADES, type ComputerUpgradeDef } from '../computer.ts';
import type { LocalConstantDef } from '../constants.ts';
import { CONSTANT_COST, CPU_RATE, CYCLE_MULT, CYCLES_PER_OUTPUT, KNOWLEDGE, MEMORY, OFFLINE_CAP, PIPE_LIMIT, RECOMPILE, UPGRADES } from '../economy/defs.ts';
import { evaluate, isShown, priceOf } from '../economy/kernel.ts';
import type { GameState, UniverseSlot } from '../state.ts';
import type { UniverseSim } from '../universe.ts';
import { upgradeLevel } from './read.ts';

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

export function cyclesPerSecFromCpu(state: GameState): number {
  return evaluate(CPU_RATE, state, undefined);
}

/** Cycles compiled from one unit of a universe's output. */
export function cyclesPerOutput(state: GameState, sim: UniverseSim): number {
  return evaluate(CYCLES_PER_OUTPUT, state, { sim });
}

export function memoryTotal(state: GameState): number {
  return evaluate(MEMORY, state, undefined);
}

/** What a local constant's next level costs in cycles, after the Toolchain. */
export function constantCost(state: GameState, def: LocalConstantDef, level: number): Decimal {
  return priceOf(CONSTANT_COST, state, { def, level });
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
