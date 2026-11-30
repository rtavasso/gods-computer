// fast-check generators for random play: actions interleaved with time.
import fc from 'fast-check';
import { SHARED_CONSTANTS } from '../../src/core/build.ts';
import { COMPUTER_UPGRADES } from '../../src/core/computer.ts';
import { advance, dispatch, newGame, type Action } from '../../src/core/engine.ts';
import { META_CONSTANTS } from '../../src/core/meta.ts';
import type { GameState } from '../../src/core/state.ts';
import { CONSTANTS as HW_CONSTANTS } from '../../src/universes/hello-world/sim.ts';
import { CONSTANTS as NL_CONSTANTS } from '../../src/universes/number-line/sim.ts';

const HW = 'hello-world';
const NL = 'number-line';
const IDS = [HW, NL];

const constantArb = fc.oneof(
  fc.constantFrom(...HW_CONSTANTS.map((c) => c.id)).map((c) => ({ u: HW, c })),
  fc.constantFrom(...NL_CONSTANTS.map((c) => c.id)).map((c) => ({ u: NL, c })),
);

const baseActions: fc.Arbitrary<Action>[] = [
  fc.constantFrom(...IDS).map((u): Action => ({ type: 'write', universe: u })),
  fc.constantFrom<string | null>(HW, NL, null).map((u): Action => ({ type: 'focus', universe: u })),
  fc.constantFrom(...COMPUTER_UPGRADES.map((u) => u.id)).map((id): Action => ({ type: 'buyUpgrade', id })),
  constantArb.map(({ u, c }): Action => ({ type: 'buyConstant', universe: u, constant: c })),
  fc.record({ k: constantArb, s: fc.integer({ min: -2, max: 16 }) }).map(({ k, s }): Action => ({ type: 'setConstant', universe: k.u, constant: k.c, setting: s })),
  fc.constantFrom(...IDS).map((u): Action => ({ type: 'buyBackground', universe: u })),
  fc.record({ u: fc.constantFrom(...IDS), on: fc.boolean() }).map(({ u, on }): Action => ({ type: 'setResident', universe: u, on })),
  fc
    .record({ id: fc.constantFrom(...SHARED_CONSTANTS.map((c) => c.id)), v: fc.double({ min: -3, max: 3, noNaN: true }) })
    .map(({ id, v }): Action => ({ type: 'setBuild', values: { [id]: v } })),
  fc.record({ t: fc.constantFrom('savePreset' as const, 'loadPreset' as const), slot: fc.integer({ min: -1, max: 3 }) }).map(({ t, slot }): Action => ({ type: t, slot })),
  fc.constantFrom(...IDS).map((u): Action => ({ type: 'refactor', universe: u })),
  fc.constant<Action>({ type: 'reflect' }),
  fc.constantFrom(...META_CONSTANTS.map((m) => m.id)).map((id): Action => ({ type: 'buyMeta', id })),
  fc.integer({ min: 1, max: 30 }).map((n): Action => ({ type: 'universe', universe: HW, action: { type: 'type', count: n } })),
  fc.constantFrom('keyboard', 'loop').map((u): Action => ({ type: 'universe', universe: HW, action: { type: 'buy', upgrade: u } })),
  fc.constant<Action>({ type: 'universe', universe: HW, action: { type: 'restart' } }),
  fc
    .record({ lane: fc.integer({ min: -1, max: 3 }), t: fc.double({ min: 0, max: 5000, noNaN: true }) })
    .map(({ lane, t }): Action => ({ type: 'universe', universe: NL, action: { type: 'hit', lane, t } })),
  fc.constantFrom('metronome', 'headphones').map((u): Action => ({ type: 'universe', universe: NL, action: { type: 'buy', upgrade: u } })),
];

const pipeActions: fc.Arbitrary<Action>[] = [
  fc.record({ from: fc.constantFrom(...IDS), to: fc.constantFrom(...IDS) }).map(({ from, to }): Action => ({ type: 'pipe', from, to })),
  fc.constantFrom(...IDS).map((u): Action => ({ type: 'unpipe', from: u })),
];

export const actionArb: fc.Arbitrary<Action> = fc.oneof(...baseActions, ...pipeActions);
/** Without pipes: a crash mid-step changes a pipe's buff at a moment big steps can't see. */
export const actionNoPipesArb: fc.Arbitrary<Action> = fc.oneof(...baseActions);

export type Move = { kind: 'act'; action: Action } | { kind: 'wait'; seconds: number };

function moves(actions: fc.Arbitrary<Action>): fc.Arbitrary<Move> {
  return fc.oneof(
    { weight: 3, arbitrary: actions.map((action): Move => ({ kind: 'act', action })) },
    { weight: 1, arbitrary: fc.double({ min: 0.05, max: 120, noNaN: true }).map((seconds): Move => ({ kind: 'wait', seconds })) },
  );
}

function plays(actions: fc.Arbitrary<Action>) {
  return fc.record({
    seed: fc.integer({ min: 1, max: 2 ** 31 - 1 }),
    startCycles: fc.constantFrom(0, 10, 1000, 1e6, 1e12),
    /** Lines typed up front, so later universes can be written. */
    startLines: fc.constantFrom(0, 1023, 1e6),
    moves: fc.array(moves(actions), { maxLength: 60 }),
  });
}

export const playArb = plays(actionArb);
export const playNoPipesArb = plays(actionNoPipesArb);

export function play(seed: number, startCycles: number, moves: Move[], startLines = 0): GameState {
  const s = newGame(seed);
  s.computer.compute = s.computer.compute.add(startCycles);
  if (startLines > 0) {
    s.computer.compute = s.computer.compute.add(5);
    dispatch(s, { type: 'write', universe: HW });
    const h = s.universes[HW]!.state as { lines: GameState['computer']['compute'] };
    h.lines = h.lines.add(startLines);
    advance(s, 0.1);
  }
  for (const m of moves) {
    if (m.kind === 'act') dispatch(s, m.action);
    else advance(s, m.seconds);
  }
  return s;
}
