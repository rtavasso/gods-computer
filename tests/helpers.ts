// Shared test helpers.
import { Decimal } from '../src/core/bignum.ts';
import { SHARED_CONSTANTS } from '../src/core/build.ts';
import { faderId } from '../src/core/computer.ts';
import { dispatch, newGame, type Action } from '../src/core/engine.ts';
import { fromSaveFile, toSaveFile } from '../src/core/save.ts';
import type { GameState } from '../src/core/state.ts';
import type { HelloState } from '../src/universes/hello-world/sim.ts';

export function hello(state: GameState): HelloState {
  return state.universes['hello-world']!.state as HelloState;
}

/** A game with hello.c written and open. */
export function startedGame(seed = 1): GameState {
  const s = newGame(seed);
  s.computer.compute = new Decimal(5);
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
  for (const id of ['bin', 'workbench', 'godconf']) state.computer.upgrades[id] = 1;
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
