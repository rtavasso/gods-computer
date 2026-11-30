// Complexity: a universe’s own, scaled to God’s, and the wiring’s (D-013, D-022).
// Part of the engine (src/core/engine.ts re-exports every module).
import { PARTS } from '../parts.ts';
import { UNIVERSES, universeById } from '../registry.ts';
import type { GameState } from '../state.ts';
import type { UniverseSim } from '../universe.ts';
import { partLevel } from './read.ts';
import { baseContext } from './universes.ts';

/**
 * God's complexity from a fully grown universe of each tier (tier 0 is the
 * tutorial). A universe's own complexity, in its own unit, is scaled by its
 * last version's cap, so builders choose units and the computer stays fair.
 * PROVISIONAL (D-022).
 */
export const COMPLEXITY_POINTS = [100, 150, 250, 400] as const;

/** A universe's complexity in its own unit, within its version's cap. */
export function rawComplexity(state: GameState, id: string): number {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot || !slot.unlocked) return 0;
  const c = sim.complexity(slot.state, baseContext(state, slot, null));
  const cap = sim.versions[Math.min(sim.versions.length, slot.version) - 1]?.cap ?? 0;
  return Number.isFinite(c) && c > 0 ? Math.min(c, cap) : 0;
}

/** How much of God's complexity one unit of a universe's own complexity is worth. */
export function complexityScale(sim: UniverseSim): number {
  const tier = Math.max(0, Math.min(COMPLEXITY_POINTS.length - 1, Math.floor(sim.tier) || 0));
  const finalCap = sim.versions[sim.versions.length - 1]?.cap ?? 0;
  return finalCap > 0 ? COMPLEXITY_POINTS[tier]! / finalCap : 0;
}

/** A universe's complexity now, scaled to God's (D-022). */
export function universeComplexity(state: GameState, id: string): number {
  const sim = universeById(id);
  return sim ? rawComplexity(state, id) * complexityScale(sim) : 0;
}

/** Complexity each built part level adds to God's (D-032 §5: the computer is part of what he made). */
export const PART_COMPLEXITY = 8;

/** Complexity each pipe adds, and again for each constant level it tunes: connections are complexity. */
export const PIPE_COMPLEXITY = 15;

/** The universes' part of God's complexity: the best each has reached since the last Reflection. */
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

/** God's complexity: what his universes have reached, and what he has wired them into. */
export function godComplexity(state: GameState): number {
  const w = wiringComplexity(state);
  return universesComplexity(state) + w.parts + w.pipes;
}

export function updatePeaks(state: GameState): void {
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot?.unlocked) continue;
    const c = universeComplexity(state, sim.id);
    if (c > slot.peak) slot.peak = c;
  }
  const god = godComplexity(state);
  if (god > state.meta.bestComplexity) state.meta.bestComplexity = god;
}

/** God's complexity from a fully grown universe of this one's tier. */
export function tierPoints(sim: UniverseSim): number {
  const tier = Math.max(0, Math.min(COMPLEXITY_POINTS.length - 1, Math.floor(sim.tier) || 0));
  return COMPLEXITY_POINTS[tier]!;
}
