// What is possible now: writing, exposing constants, refactoring, Reflection, parts.
// Part of the engine (src/core/engine.ts re-exports every module).
import { Decimal } from '../bignum.ts';
import type { LocalConstantDef } from '../constants.ts';
import { EXPOSE_COST, EXPOSE_GATE, PART_BUYS, REFACTOR_AT, REFACTOR_GATE, REFLECT_GATE, REQUIREMENT, WRITE_GATE, partCapOf } from '../economy/defs.ts';
import { evaluate, firstMissing, isShown, priceOf } from '../economy/kernel.ts';
import { PARTS, type PartDef } from '../parts.ts';
import { WRITE_MATERIAL, exposeAfter, exposeAt } from '../progression.ts';
import { universeById } from '../registry.ts';
import type { GameState } from '../state.ts';
import { godComplexity, rawComplexity, tierPoints } from './complexity.ts';
import { materialOf } from './read.ts';

export interface WriteCheck {
  ok: boolean;
  /** FLOPS it needs at minimum settings: the machine must have this many to write it (D-042). */
  flops: number;
  complexity: number;
  /** Material it takes from an older universe's bin, if any (D-033). */
  material: { from: string; amount: Decimal; have: Decimal } | null;
  /** What's missing, in words, if anything. */
  missing: string | null;
}

export function writeCheck(state: GameState, id: string): WriteCheck {
  const sim = universeById(id);
  const flops = sim ? evaluate(REQUIREMENT, state, { sim }) : Infinity;
  const complexity = sim?.unlock.complexity ?? Infinity;
  const need = WRITE_MATERIAL[id];
  const material = need ? { from: need.from, amount: new Decimal(need.amount), have: materialOf(state, need.from) } : null;
  const missing = sim ? firstMissing(WRITE_GATE.requires, state, { sim, god: godComplexity(state), material, flops }) : 'unknown universe';
  return { ok: missing === null, flops, complexity, material, missing };
}

/** A universe's local constants God can reach now (the rest are hidden in its source). */
export function exposedConstants(state: GameState, id: string): readonly LocalConstantDef[] {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot?.unlocked) return [];
  return sim.constants.slice(0, Math.max(1, slot.exposed));
}

export function isExposed(state: GameState, id: string, constant: string): boolean {
  return exposedConstants(state, id).some((c) => c.id === constant);
}

export interface ExposeCheck {
  ok: boolean;
  /** The next hidden constant, or null when all are exposed. */
  def: LocalConstantDef | null;
  /** Has it surfaced: run long enough, or grown enough? */
  surfaced: boolean;
  /** Seconds of running it surfaces after, and seconds run so far. */
  after: number;
  ran: number;
  /** Or the universe's complexity it surfaces at, and its complexity now. */
  at: number;
  have: number;
  cost: Decimal;
  missing: string | null;
}

/** The next constant hidden in a universe's source, and whether it can be exposed now. */
export function exposeCheck(state: GameState, id: string): ExposeCheck {
  const sim = universeById(id);
  const slot = state.universes[id];
  const none: ExposeCheck = { ok: false, def: null, surfaced: false, after: 0, ran: 0, at: 0, have: 0, cost: new Decimal(0), missing: 'nothing to expose' };
  if (!sim || !slot?.unlocked) return { ...none, missing: 'not written yet' };
  const index = Math.max(1, slot.exposed);
  const def = sim.constants[index] ?? null;
  if (!def) return none;
  const at = exposeAt(tierPoints(sim), index, sim.constants.length);
  const after = exposeAfter(sim.tier, index);
  const have = slot.peak;
  const surfaced = slot.ran >= after || have >= at;
  const cost = priceOf(EXPOSE_COST, state, { sim, def });
  const missing = firstMissing(EXPOSE_GATE.requires, state, { sim, surfaced, at, cost });
  return { ok: missing === null, def, surfaced, after, ran: slot.ran, at, have, cost, missing };
}

/** Complexity a universe must reach before God can refactor it again. */
export function refactorThreshold(state: GameState, id: string): number {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot) return Infinity;
  return evaluate(REFACTOR_AT, state, { sim, slot });
}

export function canRefactor(state: GameState, id: string): boolean {
  return refactorProblem(state, id) === null;
}

/** Why a universe can't be refactored now, or null if it can. */
export function refactorProblem(state: GameState, id: string): string | null {
  const slot = state.universes[id];
  if (!slot) return 'unknown universe';
  return firstMissing(REFACTOR_GATE.requires, state, { slot, raw: rawComplexity(state, id), at: refactorThreshold(state, id) });
}

export function canReflect(state: GameState): boolean {
  return firstMissing(REFLECT_GATE.requires, state, { god: godComplexity(state) }) === null;
}

/** How many levels a part can have now: one once its universe is written, up to all of them as it grows (D-032 §2). */
export function partCap(state: GameState, def: PartDef): number {
  return partCapOf(state, def);
}

/** What a part's next level costs: cycles, and its universe's material worth as many cycles. */
export function partCost(state: GameState, def: PartDef, level: number): { cycles: Decimal; material: Decimal } {
  const [cycles, material] = PART_BUYS.get(def.id)!.costs;
  return { cycles: priceOf(cycles!, state, { level }), material: priceOf(material!, state, { level }) };
}

/** The parts the player can see: once the case is open, those whose universe is written. */
export function visibleParts(state: GameState): readonly PartDef[] {
  return PARTS.filter((p) => isShown(PART_BUYS.get(p.id)!, state, undefined));
}
