// The computer’s numbers, each worked out by the economy kernel from src/core/economy/defs.ts.
// Part of the engine (src/core/engine.ts re-exports every module).
import { Decimal } from '../bignum.ts';
import { COMPUTER_UPGRADES, type ComputerUpgradeDef, OFFLINE_CAP_SECONDS, RECOMPILE_SECONDS, compileMult, cpuRate, isInstall } from '../computer.ts';
import type { LocalConstantDef } from '../constants.ts';
import { thinkingMult } from '../meta.ts';
import { awayHours, clockMult, coolingMult, memoryFrom, pipeSlots, toolchainMult } from '../parts.ts';
import { REMEMBERED, knownInstall } from '../progression.ts';
import type { GameState, UniverseSlot } from '../state.ts';
import type { UniverseSim } from '../universe.ts';
import { metaLevel, partLevel, sharedRead, upgradeLevel, writtenCount } from './read.ts';

/** Computer upgrades and installs the player can see now: each shows once the step before it is done (D-033). */
export function visibleUpgrades(state: GameState): readonly ComputerUpgradeDef[] {
  const view = { written: writtenCount(state), level: (id: string) => upgradeLevel(state, id), reads: (id: string) => sharedRead(state, id) };
  return COMPUTER_UPGRADES.filter((u) => upgradeLevel(state, u.id) > 0 || (u.visible?.(view) ?? true));
}

/** What an upgrade's next level costs: an install God bought in an earlier run comes back cheaper. */
export function upgradeCost(state: GameState, def: ComputerUpgradeDef, level: number = upgradeLevel(state, def.id)): Decimal {
  const base = def.cost(level);
  return isInstall(def) && state.meta.known.includes(knownInstall(def.id)) ? base.mul(REMEMBERED).ceil() : base;
}

/** Multiplier on every cycle the computer earns: THINKING_SPEED and the Clock. */
export function cycleMult(state: GameState): number {
  return thinkingMult(metaLevel(state, 'THINKING_SPEED')) * clockMult(partLevel(state, 'clock'));
}

export function cyclesPerSecFromCpu(state: GameState): number {
  return cpuRate(upgradeLevel(state, 'cpu')) * cycleMult(state);
}

/** Cycles compiled from one unit of a universe's output. */
export function cyclesPerOutput(state: GameState, sim: UniverseSim): number {
  return sim.cyclesPerOutput * compileMult(upgradeLevel(state, 'compiler')) * cycleMult(state);
}

export function memoryTotal(state: GameState): number {
  return memoryFrom(partLevel(state, 'ram')) + metaLevel(state, 'PARALLELISM');
}

/** What a local constant's next level costs in cycles, after the Toolchain. */
export function constantCost(state: GameState, def: LocalConstantDef, level: number): Decimal {
  return def.cost(level).mul(toolchainMult(partLevel(state, 'toolchain'))).floor();
}

/** How much time away counts (the Scheduler raises it). */
export function offlineCap(state: GameState): number {
  return Math.max(OFFLINE_CAP_SECONDS, awayHours(partLevel(state, 'scheduler')) * 3600);
}

/** Knowledge: refactors this run plus INTUITION. Each point multiplies output. */
export function knowledge(state: GameState, slot: UniverseSlot): number {
  return slot.refactors + metaLevel(state, 'INTUITION');
}

/** How many pipes can run at once: one, and one more per Bus level. */
export function pipeLimit(state: GameState): number {
  return pipeSlots(partLevel(state, 'bus'));
}

/** Seconds a recompile takes now (Cooling shortens it). */
export function recompileSeconds(state: GameState): number {
  return RECOMPILE_SECONDS * coolingMult(partLevel(state, 'cooling'));
}
