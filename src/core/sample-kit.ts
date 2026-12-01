// Building blocks for sample states (gallery screens and test fixtures).
// Every sample is built from a fresh game through the real engine, so it
// stays in step with the state shape. Universes keep their own samples in
// src/universes/<id>/samples.ts; src/core/samples.ts collects them.
import { Decimal } from './bignum.ts';
import { SHARED_CONSTANTS } from './build.ts';
import { faderId } from './computer.ts';
import { advance, dispatch, flops, flopsHeldNow, newGame, sharedRead } from './engine.ts';
import { CPU_FLOPS, THREAD_RATE, ladderOf, rungPoints } from './economy/defs.ts';
import { evaluate } from './economy/kernel.ts';
import { tierFlops } from './compute.ts';
import { UNIVERSES, universeById } from './registry.ts';
import type { OfflineReport } from './offline.ts';
import type { GameState } from './state.ts';

export interface Sample {
  id: string;
  title: string;
  /** What the gallery reviewer should check on this screen. */
  checks: string;
  /** The universe this sample is about, if any. */
  universe?: string;
  build(): { state: GameState; offline?: OfflineReport };
}

/**
 * Threads enough for the machine to have at least `n` FLOPS (D-042): a
 * few bought, the rest as if spawned by processes since, so thread prices
 * stay those of an early run.
 */
export function giveFlops(s: GameState, n: number): void {
  const cpu = evaluate(CPU_FLOPS, s, undefined);
  const per = evaluate(THREAD_RATE, s, undefined);
  const t = (s.computer.tiers.threads ??= { bought: 0, amount: 0 });
  t.amount = Math.max(t.amount, (n - cpu) / per);
  t.bought = Math.max(t.bought, Math.min(Math.floor(t.amount), 20));
}

/** Room for what runs (the open universe and the background, at their settings) and a quarter more to mine with. */
export function fitFlops(s: GameState, spare = 0.25): void {
  const held = flopsHeldNow(s);
  if (held > 0 && flops(s) < held * (1 + spare)) giveFlops(s, held * (1 + spare));
}

/**
 * A game with these universes written (gating skipped), the first one open.
 * Skipping the gates also gives what earning them would have (D-033): every
 * constant of a written universe exposed and, with two or more written, the
 * patch bay, the workbench and god.conf with the faders a written universe
 * reads (GRAVITY's with three). Pass `earned: false` to leave all of that to be earned.
 */
export function withUniverses(ids: string[], seed = 7, { earned = true }: { earned?: boolean } = {}): GameState {
  const s = newGame(seed);
  ids.forEach((id, i) => {
    if (i === 0 && id === 'hello-world') {
      giveFlops(s, tierFlops(0));
      dispatch(s, { type: 'write', universe: id });
      return;
    }
    const slot = s.universes[id];
    if (!slot) throw new Error(`no universe ${id}`);
    slot.unlocked = true;
  });
  if (earned) {
    for (const sim of UNIVERSES) {
      const slot = s.universes[sim.id]!;
      if (slot.unlocked) slot.exposed = sim.constants.length;
    }
    if (ids.length >= 2) {
      for (const id of ['bin', 'workbench', 'godconf']) s.computer.upgrades[id] = 1;
      // The faders as they used to open: TIME and ENTROPY with two universes, GRAVITY with three.
      for (const def of SHARED_CONSTANTS) if (sharedRead(s, def.id) && ids.length >= (def.id === 'GRAVITY' ? 3 : 2)) s.computer.upgrades[faderId(def.id)] = 1;
    }
  }
  s.focus = ids[0] ?? null;
  fitFlops(s);
  return s;
}

export function setConst(s: GameState, universe: string, id: string, level: number, setting = level): void {
  const c = s.universes[universe]!.constants[id]!;
  c.level = level;
  c.setting = setting;
}

export function runInBackground(s: GameState, universe: string): void {
  const slot = s.universes[universe]!;
  s.computer.upgrades.memory = 1;
  slot.background = true;
  slot.resident = true;
}

/** A game that has made enough this run to reach `rungs` of its output milestones (and a bit toward the next). */
export function reachRungs(s: GameState, universe: string, rungs: number): void {
  const sim = universeById(universe)!;
  const slot = s.universes[universe]!;
  const ladder = ladderOf(sim);
  const at = ladder[Math.min(ladder.length, rungs) - 1] ?? 0;
  const next = ladder[rungs];
  slot.totalOutput = new Decimal(next !== undefined ? at + (next - at) * 0.4 : at);
  slot.milestones = Math.min(ladder.length, rungs);
  slot.peak = rungPoints(sim, slot.milestones);
}

export { Decimal, advance, dispatch, newGame };
