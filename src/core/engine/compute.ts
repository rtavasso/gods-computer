// Compute (D-042): FLOPS, what running universes hold, and the cycles the
// rest mines. Declarations in src/core/compute.ts and economy/defs.ts.
// Part of the engine (src/core/engine.ts re-exports every module).
import { BOOT_GATE, CPU_FLOPS, FLOPS, FLOPS_POOL, MINING, REQUIREMENT, THREAD_RATE } from '../economy/defs.ts';
import { evaluate, firstMissing, poolUsed } from '../economy/kernel.ts';
import { integrateTiers, threadsAfter } from '../machine.ts';
import { UNIVERSES, universeById } from '../registry.ts';
import type { GameState } from '../state.ts';
import { isRunning } from './read.ts';

/** The machine's live capacity now. */
export function flops(state: GameState): number {
  return evaluate(FLOPS, state, undefined);
}

/** FLOPS the CPU adds. */
export function cpuFlops(state: GameState): number {
  return evaluate(CPU_FLOPS, state, undefined);
}

/** A universe's FLOPS requirement at its current settings, or at minimum settings (every constant at level 0). */
export function requirement(state: GameState, id: string, atMinimum = false): number {
  const sim = universeById(id);
  if (!sim) return Infinity;
  return evaluate(REQUIREMENT, state, { sim, slot: atMinimum ? undefined : state.universes[id] });
}

/** FLOPS held by the universes that are open or in the background (what the gates count). */
export function flopsHeldNow(state: GameState): number {
  return poolUsed(FLOPS_POOL, state);
}

/** FLOPS held by the universes running this moment (an open one the player isn't watching doesn't run). */
export function flopsRunning(state: GameState): number {
  let total = 0;
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (slot && isRunning(state, slot)) total += evaluate(REQUIREMENT, state, { sim, slot });
  }
  return total;
}

/** FLOPS nothing holds: what mines cycles. */
export function spareFlops(state: GameState): number {
  const held = flopsRunning(state);
  const spare = flops(state) - held;
  // Rounding dust (a requirement of 220.00000000000003 on 220 FLOPS) is no FLOP.
  return spare <= 1e-9 * Math.max(1, held) ? 0 : spare;
}

/** Cycles one spare FLOP mines each second. */
export function miningPerFlop(state: GameState): number {
  return evaluate(MINING, state, undefined);
}

/** Cycles mined each second now. */
export function miningRate(state: GameState): number {
  return spareFlops(state) * miningPerFlop(state);
}

/** When universes hold more than there is (after a Reflection, or an old save), each runs at this share of its speed. */
export function throttle(state: GameState): number {
  const held = flopsRunning(state);
  const have = flops(state);
  return held > have * (1 + 1e-9) && held > 0 ? have / held : 1;
}

export interface BootCheck {
  ok: boolean;
  /** Its requirement at current settings. */
  need: number;
  /** FLOPS free for it: what isn't held by anything that keeps running once it's open. */
  free: number;
  missing: string | null;
}

/**
 * Can a written universe boot (open) now? It needs its requirement free,
 * counting everything that keeps running once it's open: the background,
 * but not the universe open now unless that one runs in the background.
 */
export function bootCheck(state: GameState, id: string): BootCheck {
  const sim = universeById(id);
  if (!sim) return { ok: false, need: Infinity, free: 0, missing: 'unknown universe' };
  const need = requirement(state, id);
  let held = 0;
  for (const x of FLOPS_POOL.shares(state)) {
    if (x.holder === id) continue;
    const slot = state.universes[x.holder]!;
    if (x.holder === state.focus && !(slot.background && slot.resident)) continue;
    held += x.amount;
  }
  const free = flops(state) - held;
  const missing = firstMissing(BOOT_GATE.requires, state, { sim, need, free });
  return { ok: missing === null, need, free, missing };
}

/**
 * Cycles mined over `dt` seconds, exactly: the FLOPS not `held` by running
 * universes, integrated while threads grow through the step (they only
 * grow, so FLOPS cross the held line at most once). Worked as the margin at
 * the step's start plus what growth adds, so a machine that exactly fits
 * what runs mines exactly nothing (no rounding dust in the save).
 */
export function minedOver(state: GameState, dt: number, held: number, rates: { r2: number; r3: number }, at: { t0: number; p0: number; c: number }): number {
  if (!(dt > 0)) return 0;
  const per = evaluate(THREAD_RATE, state, undefined);
  let margin = cpuFlops(state) + per * at.t0 - held;
  if (Math.abs(margin) <= 1e-9 * Math.max(1, held)) margin = 0;
  // FLOPS growth adds by `t`, and the FLOP-seconds it adds over [0, t].
  const grownBy = (t: number) => per * (threadsAfter(t, rates, at) - at.t0);
  const grownOver = (t: number) => per * (integrateTiers(t, rates, at).threadSeconds - at.t0 * t);
  let from = 0;
  if (margin < 0) {
    if (margin + grownBy(dt) <= 0) return 0;
    let lo = 0;
    let hi = dt;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (margin + grownBy(mid) < 0) lo = mid;
      else hi = mid;
    }
    from = hi;
  }
  const spare = margin * (dt - from) + grownOver(dt) - grownOver(from);
  return Math.max(0, spare) * miningPerFlop(state);
}
