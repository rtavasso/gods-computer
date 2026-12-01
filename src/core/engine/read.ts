// Plain reads of the state: levels, what is installed, where output goes, the log.
// Part of the engine (src/core/engine.ts re-exports every module).
import { Decimal } from '../bignum.ts';
import { faderId } from '../computer.ts';
import { type SharedEffect, pastEdge } from '../constants.ts';
import { UNIVERSES, universeById } from '../registry.ts';
import { nextU32 } from '../rng.ts';
import { type GameState, LOG_CAP, type UniverseSlot } from '../state.ts';
import { TICK, stepSizeFor } from '../stepping.ts';
import type { LogKind, UniverseSim } from '../universe.ts';

export function upgradeLevel(state: GameState, id: string): number {
  return state.computer.upgrades[id] ?? 0;
}

export function metaLevel(state: GameState, id: string): number {
  return state.meta.levels[id] ?? 0;
}

/** Universes written so far this run. */
export function writtenCount(state: GameState): number {
  return Object.values(state.universes).filter((s) => s.unlocked).length;
}

/** Does a written universe read this shared constant? */
export function sharedRead(state: GameState, id: string): boolean {
  return UNIVERSES.some((sim) => state.universes[sim.id]?.unlocked && sharedEffectsOf(sim)[id] !== undefined);
}

export function partLevel(state: GameState, id: string): number {
  return state.parts[id] ?? 0;
}

export function memoryUsed(state: GameState): number {
  let used = 0;
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (slot?.unlocked && slot.background && slot.resident) used += sim.memory;
  }
  return used;
}

/** Is god.conf written, so the build can be set at all? */
export function godConfWritten(state: GameState): boolean {
  return upgradeLevel(state, 'godconf') > 0;
}

/** Is a shared constant's fader installed in god.conf (D-033)? */
export function sharedUnlocked(state: GameState, id: string): boolean {
  return godConfWritten(state) && upgradeLevel(state, faderId(id)) > 0;
}

export function profilerInstalled(state: GameState): boolean {
  return upgradeLevel(state, 'profiler') > 0;
}

export function pipesEnabled(state: GameState): boolean {
  return upgradeLevel(state, 'shell') > 0;
}

/** The patch bay opens with /bin/sh, the install that makes pipes (D-043: with no compiler to route to, pipes are all it patches). */
export function patchBayOpen(state: GameState): boolean {
  return pipesEnabled(state);
}

/** Parts can be built once the case is open, an install (D-033). */
export function workbenchOpen(state: GameState): boolean {
  return upgradeLevel(state, 'workbench') > 0;
}

/** Where a universe's stdout goes (D-043): down its pipe, or up to the computer as its yield. */
export function routeOf(state: GameState, id: string): 'yield' | 'pipe' {
  return pipeFrom(state, id) ? 'pipe' : 'yield';
}

/** A universe's yield, kept by the computer in its own unit (D-043). */
export function yieldOf(state: GameState, id: string): Decimal {
  return state.materials[id] ?? new Decimal(0);
}

/** The shared constants a universe reads, with what each does there (D-025). */
export function sharedEffectsOf(sim: UniverseSim): Readonly<Record<string, SharedEffect>> {
  return sim.sharedEffects ?? {};
}

/**
 * Universes the build (default: the current one) pushes past their stable
 * range, with how far, for god.conf and the profiler. What breaks is up to
 * each universe's own rules.
 */
export function pastStableEdge(state: GameState, shared: Record<string, number> = state.shared): { universe: string; constant: string; by: number }[] {
  const out: { universe: string; constant: string; by: number }[] = [];
  for (const sim of UNIVERSES) {
    if (!state.universes[sim.id]?.unlocked) continue;
    for (const [id, effect] of Object.entries(sharedEffectsOf(sim))) {
      const by = pastEdge(effect, shared[id] ?? 0);
      if (by > 0) out.push({ universe: sim.id, constant: id, by });
    }
  }
  return out;
}

export function log(state: GameState, text: string, kind: LogKind = 'system'): void {
  state.log.push({ t: state.time, kind, text });
  if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
}

export function commit(state: GameState, message: string): void {
  state.commits += 1;
  const hash = nextU32(state.rng).toString(16).padStart(8, '0').slice(0, 7);
  log(state, `[${hash}] ${message}`, 'commit');
}

/** The universe the player is looking at: open, and the window has focus. */
export function focusedId(state: GameState): string | null {
  return state.paused ? null : state.focus;
}

/** A universe runs when it is open and watched, or in the background once earned and in memory. */
export function isRunning(state: GameState, slot: UniverseSlot): boolean {
  return slot.unlocked && (focusedId(state) === slot.id || (slot.background && slot.resident));
}

/** Fast games (fine steps, or a focus hook) pause when the window loses focus. */
export function pausesOnBlur(sim: Pick<UniverseSim, 'realtime' | 'onFocusChange'>): boolean {
  return !!(sim.realtime || sim.onFocusChange);
}

/** Real seconds per step right now: the open universe's own (finer for a realtime one, while watched), or 0.1 s. */
export function stepSize(state: GameState): number {
  const id = focusedId(state);
  const sim = id ? universeById(id) : undefined;
  return sim ? stepSizeFor(sim) : TICK;
}

export function pipeFrom(state: GameState, id: string) {
  return state.pipes.find((p) => p.from === id);
}

export function pipeInto(state: GameState, id: string) {
  return state.pipes.find((p) => p.to === id);
}
