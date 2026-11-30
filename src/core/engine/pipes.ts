// Pipes (D-032 §3): one universe’s stdout tunes another’s constant.
// Part of the engine (src/core/engine.ts re-exports every module).
import { busMult } from '../parts.ts';
import { universeById } from '../registry.ts';
import type { GameState, Pipe } from '../state.ts';
import type { UniverseContext } from '../universe.ts';
import { partLevel, pipeFrom, pipeInto, pipesEnabled } from './read.ts';
import { defaultShared } from './setup.ts';
import { cyclesPerOutput, pipeLimit } from './stats.ts';
import { baseContext, contextFor, effectiveLevel, outputRate } from './universes.ts';

/**
 * Strength of a pipe (D-032 §3): it tunes its port by
 * floor(GRANT_K · Bus · log10(1 + cycles/s piped in)) levels.
 */
export const GRANT_K = 0.5;

/** A pipe's flow: the cycles its source would have compiled each second. */
export function pipeFlow(state: GameState, pipe: Pick<Pipe, 'from'>): number {
  const src = state.universes[pipe.from];
  const sim = universeById(pipe.from);
  if (!src || !sim) return 0;
  const f = outputRate(state, src).toNumber() * cyclesPerOutput(state, sim);
  return Number.isFinite(f) && f > 0 ? f : 0;
}

/** Levels a flow tunes its port by, before the port's own maximum: floor of {@link grantValue}. */
export function grantValue(state: GameState, flow: number): number {
  return GRANT_K * busMult(partLevel(state, 'bus')) * Math.log10(1 + Math.max(0, flow));
}

/**
 * Bring each pipe's tuning up to date with its flow. A grant rises as soon
 * as the flow reaches the next level, and falls only once it is clearly
 * below (a tenth of a level), so a flow sitting on a boundary doesn't flap.
 * The target hears about the change like any edit to its constants.
 */
export function updateGrants(state: GameState): void {
  // A recompile pauses the universes, not the tuning already compiled in.
  if (state.recompile > 0) return;
  for (const pipe of state.pipes) {
    const v = grantValue(state, pipeFlow(state, pipe));
    const up = Math.floor(v);
    const next = up > pipe.grant ? up : v < pipe.grant - 0.1 ? Math.floor(v + 0.1) : pipe.grant;
    if (next !== pipe.grant) setGrant(state, pipe, next);
  }
}

export function setGrant(state: GameState, pipe: Pipe, grant: number): void {
  const sim = universeById(pipe.to);
  const slot = state.universes[pipe.to];
  const def = sim?.constants.find((c) => c.id === pipe.port);
  const before = def ? effectiveLevel(state, pipe.to, def) : 0;
  pipe.grant = Math.max(0, grant);
  if (!sim || !slot || !def) return;
  const after = effectiveLevel(state, pipe.to, def);
  if (after !== before) sim.onConstantChange?.(slot.state, def.id, def.value(after), contextFor(state, slot));
}

/**
 * What a universe makes unattended under a build of shared constants, from
 * its own status, before anything from outside it (knowledge, stdin and
 * corruption multiply every build alike, so they drop out of a comparison).
 * Changes nothing: the game is asked as if it were idling, not focused.
 */
export function idleRateUnder(state: GameState, id: string, shared: Readonly<Record<string, number>>): number {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot) return 0;
  const ctx: UniverseContext = { ...baseContext(state, slot, null), shared: { ...shared }, focused: false, log: () => {} };
  const r = sim.status(slot.state, ctx).outputPerSec.toNumber();
  return Number.isFinite(r) && r > 0 ? r : 0;
}

/**
 * How a build changes a universe's unattended output against God's original
 * physics (D-032 §4): 1.4 makes 40% more, 0.6 makes 40% less. Null when it
 * makes nothing either way; Infinity when only the build makes it run.
 */
export function buildFit(state: GameState, id: string, build: Readonly<Record<string, number>>): number | null {
  const base = idleRateUnder(state, id, defaultShared());
  const under = idleRateUnder(state, id, build);
  if (base <= 0) return under > 0 ? Infinity : null;
  return under / base;
}

/**
 * What tuning one of a universe's constants by `grant` levels (past its
 * setting, as a pipe would) does to its unattended output: 1.3 makes 30%
 * more. Null when it makes nothing idle either way, or the constant is
 * unknown. Changes nothing.
 */
export function tuneFit(state: GameState, id: string, port: string, grant: number): number | null {
  const sim = universeById(id);
  const slot = state.universes[id];
  const def = sim?.constants.find((c) => c.id === port);
  if (!sim || !slot || !def) return null;
  const setting = slot.constants[def.id]?.setting ?? 0;
  const ctx = { ...baseContext(state, slot, null), focused: false, log: () => {} };
  const rate = (level: number) => {
    const r = sim.status(slot.state, { ...ctx, constants: { ...ctx.constants, [def.id]: def.value(Math.min(def.maxLevel, level)) } }).outputPerSec.toNumber();
    return Number.isFinite(r) && r > 0 ? r : 0;
  };
  const base = rate(setting);
  const tuned = rate(setting + Math.max(0, grant));
  if (base <= 0) return tuned > 0 ? Infinity : null;
  return tuned / base;
}

/** Why piping `from` into `to` isn't allowed, or null if it is. */
export function pipeProblem(state: GameState, from: string, to: string): string | null {
  if (!pipesEnabled(state)) return 'install /bin/sh first';
  if (from === to) return 'a universe can’t be piped into itself';
  if (!state.universes[from]?.unlocked || !state.universes[to]?.unlocked) return 'both universes must be written';
  const into = pipeInto(state, to);
  if (into && into.from !== from) return `${universeById(to)?.name ?? to} already has a stdin`;
  // No loops: following stdout from `to` must never reach `from`.
  let cur: string | undefined = to;
  for (let i = 0; cur && i < 16; i++) {
    if (cur === from) return 'that would make a loop';
    cur = pipeFrom(state, cur)?.to;
  }
  if (!pipeFrom(state, from) && state.pipes.length >= pipeLimit(state)) {
    return state.pipes.length === 1 ? 'the Bus carries one pipe: build it up for more' : `the Bus carries ${state.pipes.length} pipes: build it up for more`;
  }
  return null;
}

/** Take a universe's pipe out, if any; its target's constant drops back to the setting. */
export function unpipe(state: GameState, from: string): void {
  const pipe = pipeFrom(state, from);
  if (!pipe) return;
  setGrant(state, pipe, 0);
  state.pipes = state.pipes.filter((p) => p !== pipe);
}
