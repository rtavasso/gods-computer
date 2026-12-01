// Shared test helpers.
import { Decimal } from '../src/core/bignum.ts';
import { SHARED_CONSTANTS } from '../src/core/build.ts';
import { faderId } from '../src/core/computer.ts';
import { TIER_FLOPS } from '../src/core/compute.ts';
import { bootCheck, dispatch, flops, flopsHeldNow, newGame, requirement, updatePeaks, type Action } from '../src/core/engine.ts';
import { CPU_FLOPS, TEST_BONUS, THREAD_RATE, ladderOf } from '../src/core/economy/defs.ts';
import { evaluate } from '../src/core/economy/kernel.ts';
import { universeById } from '../src/core/registry.ts';
import { fromSaveFile, toSaveFile } from '../src/core/save.ts';
import type { GameState } from '../src/core/state.ts';
import type { HelloState } from '../src/universes/hello-world/sim.ts';

export function hello(state: GameState): HelloState {
  return state.universes['hello-world']!.state as HelloState;
}

/**
 * Give the machine `n` FLOPS (D-042) as threads already running (spawned,
 * not bought), on top of the CPU, so prices and the CPU stay as they were.
 */
export function withFlops(state: GameState, n: number): GameState {
  const cpu = evaluate(CPU_FLOPS, state, undefined);
  const per = evaluate(THREAD_RATE, state, undefined);
  const tier = (state.computer.tiers.threads ??= { bought: 0, amount: 0 });
  tier.amount = Math.max(tier.bought, (n - cpu) / per);
  return state;
}

/**
 * Give the machine room for what runs now: FLOPS enough for every universe
 * open or in the background, at its current settings, and `spare` more.
 */
export function roomFor(state: GameState, spare = 0): GameState {
  return withFlops(state, flopsHeldNow(state) + spare);
}

/** FLOPS enough for every written universe to run at once, at its settings now (D-042), and `spare` more. */
export function roomForAll(state: GameState, spare = 0): GameState {
  let need = 0;
  for (const slot of Object.values(state.universes)) if (slot.unlocked) need += requirement(state, slot.id);
  return withFlops(state, Math.max(flops(state), need + spare));
}

/** Give the machine just the FLOPS it needs to boot `id` beside what keeps running (D-042). */
export function roomToBoot(state: GameState, id: string): GameState {
  const c = bootCheck(state, id);
  if (c.free < c.need) withFlops(state, flops(state) + (c.need - c.free));
  return state;
}

/** Write a universe on a machine given the FLOPS for it: the other gates (complexity, material) still apply. */
export function writeIn(state: GameState, id: string) {
  roomToBoot(state, id);
  return dispatch(state, { type: 'write', universe: id });
}

/** A game with hello.c written and open, on a machine with just the FLOPS it needs (as after the opening, D-042). */
export function startedGame(seed = 1): GameState {
  const s = newGame(seed);
  withFlops(s, TIER_FLOPS[0]!);
  const r = dispatch(s, { type: 'write', universe: 'hello-world' });
  if (!r.ok) throw new Error('could not write hello.c: ' + r.reason);
  return s;
}

/**
 * Everything earned progression gates (D-033), for tests about what it opens:
 * /bin, the workbench, god.conf with every fader, and every constant of every
 * universe exposed (written now or later).
 */
export function earnAll(state: GameState): GameState {
  for (const id of ['memory', 'bin', 'workbench', 'godconf']) state.computer.upgrades[id] = 1;
  for (const def of SHARED_CONSTANTS) state.computer.upgrades[faderId(def.id)] = 1;
  for (const slot of Object.values(state.universes)) slot.exposed = Object.keys(slot.constants).length;
  return state;
}

export function clone(state: GameState): GameState {
  return fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(state, 0)))).state;
}

export function typeKeys(state: GameState, count: number): void {
  for (let i = 0; i < count; i += 30) {
    dispatch(state, { type: 'universe', universe: 'hello-world', action: { type: 'type', count: Math.min(30, count - i) } });
  }
}

export function setConstant(state: GameState, id: string, level: number, setting = level): void {
  const c = state.universes['hello-world']!.constants[id]!;
  c.level = level;
  c.setting = setting;
}

export function act(state: GameState, action: Action) {
  return dispatch(state, action);
}

export function isFiniteDecimal(d: Decimal): boolean {
  return !Number.isNaN(d.mag) && !Number.isNaN(d.layer) && Number.isFinite(d.layer) && d.mag !== Infinity;
}

/**
 * Grow a written game's output this run to its `rungs`th milestone, so God's
 * complexity counts it (D-036): what a test needs to open later games.
 */
export function grow(state: GameState, id: string, rungs: number): GameState {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot) throw new Error(`no game ${id}`);
  const ladder = ladderOf(sim);
  const at = rungs <= 0 ? 0 : ladder[Math.min(rungs, ladder.length) - 1]!;
  if (slot.totalOutput.lt(at)) slot.totalOutput = new Decimal(at);
  updatePeaks(state);
  return state;
}

/** What the passing tests multiply every cycle by now (D-036: +1% each). */
export function testsMult(state: GameState): number {
  return 1 + TEST_BONUS * state.meta.tests.length;
}
