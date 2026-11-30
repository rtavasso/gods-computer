// What is possible now: writing, exposing constants, refactoring, Reflection, parts.
// Part of the engine (src/core/engine.ts re-exports every module).
import { Decimal, format } from '../bignum.ts';
import type { LocalConstantDef } from '../constants.ts';
import { REFLECT_AT, refactorMult } from '../meta.ts';
import { PARTS, type PartDef } from '../parts.ts';
import { REMEMBERED, WRITE_MATERIAL, exposeAfter, exposeAt, exposeBaseCost, knownConstant } from '../progression.ts';
import { universeById } from '../registry.ts';
import type { GameState } from '../state.ts';
import { godComplexity, rawComplexity, tierPoints } from './complexity.ts';
import { materialOf, metaLevel, workbenchOpen } from './read.ts';

export interface WriteCheck {
  ok: boolean;
  cycles: Decimal;
  complexity: number;
  /** Material it takes from an older universe's bin, if any (D-033). */
  material: { from: string; amount: Decimal; have: Decimal } | null;
  /** What's missing, in words, if anything. */
  missing: string | null;
}

export function writeCheck(state: GameState, id: string): WriteCheck {
  const sim = universeById(id);
  const cycles = new Decimal(sim?.unlock.cycles ?? Infinity);
  const complexity = sim?.unlock.complexity ?? Infinity;
  const need = WRITE_MATERIAL[id];
  const material = need ? { from: need.from, amount: new Decimal(need.amount), have: materialOf(state, need.from) } : null;
  const fromSim = need ? universeById(need.from) : undefined;
  let missing: string | null = null;
  if (!sim) missing = 'unknown universe';
  else if (state.universes[id]?.unlocked) missing = 'already written';
  else if (godComplexity(state) < complexity) missing = `needs complexity ${complexity}`;
  else if (material && !state.universes[material.from]?.unlocked) missing = `needs ${fromSim?.name ?? material.from} written first`;
  else if (material && material.have.lt(material.amount)) missing = `needs ${format(material.amount)} ${fromSim?.outputUnit ?? ''} from ${fromSim?.name ?? material.from}'s bin`.replace('  ', ' ');
  else if (state.computer.compute.lt(cycles)) missing = 'not enough cycles';
  return { ok: missing === null, cycles, complexity, material, missing };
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
  const base = exposeBaseCost(def);
  const cost = state.meta.known.includes(knownConstant(sim.id, def.id)) ? base.mul(REMEMBERED).ceil() : base;
  let missing: string | null = null;
  if (!surfaced) missing = `${sim.name} must run longer, or reach complexity ${at}`;
  else if (state.computer.compute.lt(cost)) missing = 'not enough cycles';
  return { ok: missing === null, def, surfaced, after, ran: slot.ran, at, have, cost, missing };
}

/** Complexity a universe must reach before God can refactor it again. */
export function refactorThreshold(state: GameState, id: string): number {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot) return Infinity;
  const latest = sim.versions.length;
  const v = sim.versions[Math.min(slot.version, latest) - 1]!;
  const patches = Math.max(0, slot.refactors - (latest - 1));
  const patchFactor = slot.version >= latest ? 1.25 ** patches : 1;
  return Math.ceil(v.refactorAt * patchFactor * refactorMult(metaLevel(state, 'HABIT')));
}

export function canRefactor(state: GameState, id: string): boolean {
  const slot = state.universes[id];
  return !!slot?.unlocked && rawComplexity(state, id) >= refactorThreshold(state, id);
}

export function canReflect(state: GameState): boolean {
  return godComplexity(state) >= REFLECT_AT;
}

/** How many levels a part can have now: one once its universe is written, up to all of them as it grows (D-032 §2). */
export function partCap(state: GameState, def: PartDef): number {
  const sim = universeById(def.universe);
  const slot = state.universes[def.universe];
  if (!sim || !slot?.unlocked) return 0;
  const share = Math.min(1, slot.peak / tierPoints(sim));
  return Math.min(def.maxLevel, 1 + Math.floor((def.maxLevel - 1) * share + 1e-9));
}

/** What a part's next level costs: cycles, and its universe's material worth as many cycles. */
export function partCost(state: GameState, def: PartDef, level: number): { cycles: Decimal; material: Decimal } {
  return { cycles: def.cost(level), material: def.material(level) };
}

/** The parts the player can see: once the case is open, those whose universe is written. */
export function visibleParts(state: GameState): readonly PartDef[] {
  if (!workbenchOpen(state)) return [];
  return PARTS.filter((p) => state.universes[p.universe]?.unlocked);
}
