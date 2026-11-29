// fast-check generators for random play: actions interleaved with time.
import fc from 'fast-check';
import { COMPUTER_UPGRADES } from '../../src/core/computer.ts';
import { advance, dispatch, newGame, type Action } from '../../src/core/engine.ts';
import type { GameState } from '../../src/core/state.ts';
import { CONSTANTS } from '../../src/universes/hello-world/sim.ts';

const U = 'hello-world';

export const actionArb: fc.Arbitrary<Action> = fc.oneof(
  fc.constant<Action>({ type: 'write', universe: U }),
  fc.constantFrom<string | null>(U, null).map((u): Action => ({ type: 'focus', universe: u })),
  fc.constantFrom(...COMPUTER_UPGRADES.map((u) => u.id)).map((id): Action => ({ type: 'buyUpgrade', id })),
  fc.constantFrom(...CONSTANTS.map((c) => c.id)).map((c): Action => ({ type: 'buyConstant', universe: U, constant: c })),
  fc
    .record({ c: fc.constantFrom(...CONSTANTS.map((c) => c.id)), s: fc.integer({ min: -2, max: 16 }) })
    .map(({ c, s }): Action => ({ type: 'setConstant', universe: U, constant: c, setting: s })),
  fc.constant<Action>({ type: 'buyBackground', universe: U }),
  fc.integer({ min: 1, max: 30 }).map((n): Action => ({ type: 'universe', universe: U, action: { type: 'type', count: n } })),
  fc.constantFrom('keyboard', 'loop').map((u): Action => ({ type: 'universe', universe: U, action: { type: 'buy', upgrade: u } })),
  fc.constant<Action>({ type: 'universe', universe: U, action: { type: 'restart' } }),
);

export type Move = { kind: 'act'; action: Action } | { kind: 'wait'; seconds: number };

export const moveArb: fc.Arbitrary<Move> = fc.oneof(
  { weight: 3, arbitrary: actionArb.map((action): Move => ({ kind: 'act', action })) },
  { weight: 1, arbitrary: fc.double({ min: 0.05, max: 120, noNaN: true }).map((seconds): Move => ({ kind: 'wait', seconds })) },
);

export const playArb = fc.record({
  seed: fc.integer({ min: 1, max: 2 ** 31 - 1 }),
  startCycles: fc.constantFrom(0, 10, 1000, 1e6, 1e12),
  moves: fc.array(moveArb, { maxLength: 60 }),
});

export function play(seed: number, startCycles: number, moves: Move[]): GameState {
  const s = newGame(seed);
  s.computer.compute = s.computer.compute.add(startCycles);
  for (const m of moves) {
    if (m.kind === 'act') dispatch(s, m.action);
    else advance(s, m.seconds);
  }
  return s;
}
