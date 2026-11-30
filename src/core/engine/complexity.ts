// Complexity: what each game adds to God's, and the wiring's (D-013, D-022, D-036).
// Part of the engine (src/core/engine.ts re-exports every module).
//
// A game adds complexity by reaching fixed milestones of its own output this
// run: rungs ×5 apart, each worth a share of its tier's points (D-036). The
// game's own complexity(), in its own unit, still decides when it can be
// refactored and how far each version goes.
import { BEST, PART_COMPLEXITY, PEAK, PIPE_COMPLEXITY, gameComplexity, godComplexityOf, tierPointsOf } from '../economy/defs.ts';
import { updateRecord } from '../economy/kernel.ts';
import { PARTS } from '../parts.ts';
import { UNIVERSES, universeById } from '../registry.ts';
import type { GameState } from '../state.ts';
import type { UniverseSim } from '../universe.ts';
import { partLevel } from './read.ts';
import { baseContext } from './universes.ts';

/** COMPLEXITY_POINTS: God's complexity from a game of each tier that reaches every milestone. */
export { COMPLEXITY_POINTS, PART_COMPLEXITY, PIPE_COMPLEXITY } from '../economy/defs.ts';

/** A game's complexity in its own unit, within its version's cap: what refactoring waits on. */
export function rawComplexity(state: GameState, id: string): number {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot || !slot.unlocked) return 0;
  const c = sim.complexity(slot.state, baseContext(state, slot, null));
  const cap = sim.versions[Math.min(sim.versions.length, slot.version) - 1]?.cap ?? 0;
  return Number.isFinite(c) && c > 0 ? Math.min(c, cap) : 0;
}

/** God's points per unit of a game's own complexity at its last version's cap: scales its refactor and expose thresholds. */
export function complexityScale(sim: UniverseSim): number {
  const finalCap = sim.versions[sim.versions.length - 1]?.cap ?? 0;
  return finalCap > 0 ? tierPointsOf(sim) / finalCap : 0;
}

/** A game's complexity to God now: the output milestones it has reached this run. */
export function universeComplexity(state: GameState, id: string): number {
  const slot = state.universes[id];
  return slot ? gameComplexity(state, slot) : 0;
}

/** The games' part of God's complexity: the best each has reached since the last Reflection. */
export function universesComplexity(state: GameState): number {
  let total = 0;
  for (const slot of Object.values(state.universes)) total += slot.peak;
  return total;
}

/** The computer's own part: its built parts and its pipes, as they stand now. */
export function wiringComplexity(state: GameState): { parts: number; pipes: number } {
  let parts = 0;
  for (const def of PARTS) parts += partLevel(state, def.id) * PART_COMPLEXITY;
  let pipes = 0;
  for (const p of state.pipes) pipes += PIPE_COMPLEXITY * (1 + Math.max(0, p.grant));
  return { parts, pipes };
}

/** God's complexity: what his games have reached, and what he has wired them into. */
export function godComplexity(state: GameState): number {
  return godComplexityOf(state);
}

/** Raise the records: each game's best this run, and God's best ever. */
export function updatePeaks(state: GameState): void {
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (slot?.unlocked) updateRecord(PEAK, state, { slot });
  }
  updateRecord(BEST, state, undefined);
}

/** God's complexity from a game of this one's tier that reaches every milestone. */
export function tierPoints(sim: UniverseSim): number {
  return tierPointsOf(sim);
}
