// What a universe sees of the computer, and what multiplies its output.
// Part of the engine (src/core/engine.ts re-exports every module).
import { Decimal } from '../bignum.ts';
import type { LocalConstantDef } from '../constants.ts';
import { OUTPUT_MULT } from '../economy/defs.ts';
import { evaluate } from '../economy/kernel.ts';
import { universeById } from '../registry.ts';
import type { GameState, UniverseSlot } from '../state.ts';
import type { UniverseContext, UniverseStatus } from '../universe.ts';
import { focusedId, isRunning, log, pipeInto } from './read.ts';

export { CORRUPTION_MULT, CORRUPTION_SECONDS } from '../economy/defs.ts';

/**
 * The level a local constant runs at: its setting, plus whatever a pipe into
 * this universe tunes it by (D-032 §3), up to its maximum.
 */
export function effectiveLevel(state: GameState, universeId: string, def: LocalConstantDef): number {
  const setting = state.universes[universeId]?.constants[def.id]?.setting ?? 0;
  const pipe = pipeInto(state, universeId);
  const grant = pipe && pipe.port === def.id ? pipe.grant : 0;
  return Math.min(def.maxLevel, setting + grant);
}

/** Resolved local-constant values for a universe, from each constant's setting and any pipe tuning it. */
export function constantValues(state: GameState, universeId: string): Record<string, number> {
  const sim = universeById(universeId);
  const slot = state.universes[universeId];
  const out: Record<string, number> = {};
  if (!sim || !slot) return out;
  for (const c of sim.constants) out[c.id] = c.value(effectiveLevel(state, universeId, c));
  return out;
}

export function contextFor(state: GameState, slot: UniverseSlot): UniverseContext {
  const pipe = pipeInto(state, slot.id);
  let stdin: UniverseContext['stdin'] = null;
  if (pipe) {
    const src = state.universes[pipe.from];
    stdin = { from: pipe.from, perSec: src ? outputRate(state, src).toNumber() : 0 };
  }
  return baseContext(state, slot, stdin);
}

export function baseContext(state: GameState, slot: UniverseSlot, stdin: UniverseContext['stdin'], sinceStep = 0): UniverseContext {
  return {
    constants: constantValues(state, slot.id),
    shared: state.shared,
    focused: focusedId(state) === slot.id,
    version: slot.version,
    proficiencies: state.proficiencies,
    stdin,
    sinceStep,
    rng: slot.rng,
    log: (text, kind = 'universe') => log(state, text, kind),
  };
}

/**
 * Output multiplier for a universe from everything outside it: knowledge,
 * corruption, and the Scheduler while it runs unopened. Not the build:
 * shared constants act through each universe's own rules (D-025). Not stdin
 * either: a pipe tunes one of its constants, so it acts through its rules
 * too (D-032 §3).
 */
export function outputMult(state: GameState, slot: UniverseSlot): number {
  if (!universeById(slot.id)) return 0;
  return evaluate(OUTPUT_MULT, state, { slot });
}

/** A universe's output per second, after every multiplier, while running. */
export function outputRate(state: GameState, slot: UniverseSlot): Decimal {
  const sim = universeById(slot.id);
  if (!sim || !isRunning(state, slot)) return new Decimal(0);
  const ctx = baseContext(state, slot, null);
  const raw = sim.idle?.model === 'rate' && !ctx.focused ? sim.idle.perSec(slot.state, ctx) : sim.status(slot.state, ctx).outputPerSec;
  return raw.mul(outputMult(state, slot));
}

export function universeStatus(state: GameState, id: string): UniverseStatus | null {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot) return null;
  return sim.status(slot.state, contextFor(state, slot));
}
