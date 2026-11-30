// The machine: the CLOCK key and the generator tiers (src/core/machine.ts).
// Part of the engine (src/core/engine.ts re-exports every module).
//
// Rates are read once at the start of a step and the tiers are integrated in
// closed form over it, so a long step (time away, a test's big jump) makes
// exactly what many short steps would.
import { Decimal } from '../bignum.ts';
import { CLOCK_CYCLES, CORE_RATE, PROCESS_RATE, THREAD_RATE, TIER_BUYS } from '../economy/defs.ts';
import { evaluate, firstMissing } from '../economy/kernel.ts';
import { TIERS, integrateTiers, tierCost, tierById, type TierDef } from '../machine.ts';
import type { GameState } from '../state.ts';

/** How many of a tier run now (bought, plus what the tier above made). */
export function tierAmount(state: GameState, id: string): number {
  return state.computer.tiers[id]?.amount ?? 0;
}

/** How many of a tier were bought this run. */
export function tierBought(state: GameState, id: string): number {
  return state.computer.tiers[id]?.bought ?? 0;
}

/** What the next one of a tier costs, in cycles. */
export function tierPrice(state: GameState, def: TierDef): Decimal {
  return new Decimal(tierCost(def, tierBought(state, def.id)));
}

/** Why a tier can't be bought yet (God's complexity hasn't opened it), or null once it's open. */
export function tierLocked(state: GameState, def: TierDef): string | null {
  return firstMissing(TIER_BUYS.get(def.id)!.gates, state, undefined);
}

/** Each tier's rate per one of it, each second: cycles per thread, threads per process, processes per core. */
export function tierRates(state: GameState): { r1: number; r2: number; r3: number } {
  return { r1: evaluate(THREAD_RATE, state, undefined), r2: evaluate(PROCESS_RATE, state, undefined), r3: evaluate(CORE_RATE, state, undefined) };
}

/** What each tier makes each second at current rates (a tier's own output, not counting the tiers above it). */
export function tierOutput(state: GameState, id: string): number {
  const r = tierRates(state);
  if (id === 'threads') return r.r1 * tierAmount(state, 'threads');
  if (id === 'processes') return r.r2 * tierAmount(state, 'processes');
  if (id === 'cores') return r.r3 * tierAmount(state, 'cores');
  return 0;
}

/** Cycles the threads compute each second now. */
export function threadCyclesPerSec(state: GameState): number {
  return tierOutput(state, 'threads');
}

/** Cycles one press of CLOCK ticks. */
export function clockCycles(state: GameState): number {
  return evaluate(CLOCK_CYCLES, state, undefined);
}

/** Run the tiers for `dt` seconds: threads compute cycles, processes spawn threads, cores fork processes. */
export function stepTiers(state: GameState, dt: number): void {
  const t0 = tierAmount(state, 'threads');
  const p0 = tierAmount(state, 'processes');
  const c = tierAmount(state, 'cores');
  if (t0 <= 0 && p0 <= 0 && c <= 0) return;
  const made = integrateTiers(dt, tierRates(state), { t0, p0, c });
  if (made.cycles > 0) {
    const cycles = new Decimal(made.cycles);
    state.computer.compute = state.computer.compute.add(cycles);
    state.computer.totalCompute = state.computer.totalCompute.add(cycles);
  }
  if (made.threads > 0) grow(state, 'threads', made.threads);
  if (made.processes > 0) grow(state, 'processes', made.processes);
}

function grow(state: GameState, id: string, by: number): void {
  const tier = (state.computer.tiers[id] ??= { bought: 0, amount: 0 });
  tier.amount += by;
}

/** Every tier in order, for the machine screen. */
export function tiers(): readonly TierDef[] {
  return TIERS;
}

export { tierById };
