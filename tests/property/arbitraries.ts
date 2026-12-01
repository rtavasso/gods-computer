// fast-check generators for random play: actions interleaved with time.
import { writeIn } from '../helpers.ts';
import fc from 'fast-check';
import { SHARED_CONSTANTS } from '../../src/core/build.ts';
import { COMPUTER_UPGRADES } from '../../src/core/computer.ts';
import { advance, dispatch, newGame, type Action } from '../../src/core/engine.ts';
import { TIERS } from '../../src/core/machine.ts';
import { META_CONSTANTS } from '../../src/core/meta.ts';
import { UNIVERSES } from '../../src/core/registry.ts';
import type { GameState } from '../../src/core/state.ts';
import { playInComputer } from '../../src/core/bots.ts';
import { createRng } from '../../src/core/rng.ts';
import { useContract2 } from '../fixtures/universes.ts';
import { AUTOMATORS } from '../../src/core/engine.ts';

// Every registered universe, plus the test universes, so the invariants cover
// whatever games exist without naming them. Hello, World (core-owned) gets
// hand-written moves; every other universe is played by its own bots, and
// fuzzed with garbage actions its parseAction must refuse.
useContract2();
const HW = 'hello-world';
const IDS = UNIVERSES.map((u) => u.id);

const constantArb = fc.oneof(
  ...UNIVERSES.filter((u) => u.constants.length > 0).map((u) => fc.constantFrom(...u.constants.map((c) => c.id)).map((c) => ({ u: u.id, c }))),
);

const botMoves = UNIVERSES.flatMap((u) => (u.bots ?? []).map((_, i) => ({ u: u.id, i })));

const baseActions: fc.Arbitrary<Action>[] = [
  fc.constantFrom(...IDS).map((u): Action => ({ type: 'write', universe: u })),
  fc.constantFrom<string | null>(...IDS, null).map((u): Action => ({ type: 'focus', universe: u })),
  fc.boolean().map((on): Action => ({ type: 'pause', on })),
  fc.constantFrom(...COMPUTER_UPGRADES.map((u) => u.id)).map((id): Action => ({ type: 'buyUpgrade', id })),
  constantArb.map(({ u, c }): Action => ({ type: 'buyConstant', universe: u, constant: c })),
  fc.record({ k: constantArb, s: fc.integer({ min: -2, max: 16 }) }).map(({ k, s }): Action => ({ type: 'setConstant', universe: k.u, constant: k.c, setting: s })),
  fc.constantFrom(...IDS).map((u): Action => ({ type: 'setBackground', universe: u, on: true })),
  fc.record({ u: fc.constantFrom(...IDS), on: fc.boolean() }).map(({ u, on }): Action => ({ type: 'setBackground', universe: u, on })),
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
    .record({ u: fc.constantFrom(...IDS), action: fc.anything(), at: fc.double({ min: -1, max: 1, noNaN: true }) })
    .map(({ u, action, at }): Action => ({ type: 'universe', universe: u, action, at })),
  fc.constantFrom(0, 1, 50).map((value): Action => ({ type: 'universe', universe: 'pulse', action: { type: 'rate', value } })),
  fc.constant<Action>({ type: 'universe', universe: 'pulse', action: { type: 'crash' } }),
  fc.constantFrom(0, 3, 50).map((value): Action => ({ type: 'universe', universe: 'ledger', action: { type: 'rate', value } })),
  // The computer's systems (D-036): answering prayers, switching automators.
  fc.integer({ min: 0, max: 6 }).map((n): Action => ({ type: 'answer', n })),
  fc.record({ id: fc.constantFrom(...AUTOMATORS.map((a) => a.id)), on: fc.boolean() }).map(({ id, on }): Action => ({ type: 'setAutomator', id, on })),
  fc.constant<Action>({ type: 'clock' }),
  fc.constantFrom(...TIERS.map((t) => t.id)).map((id): Action => ({ type: 'buyTier', id })),
];

const pipeActions: fc.Arbitrary<Action>[] = [
  fc.record({ from: fc.constantFrom(...IDS), to: fc.constantFrom(...IDS) }).map(({ from, to }): Action => ({ type: 'pipe', from, to })),
  fc.constantFrom(...IDS).map((u): Action => ({ type: 'unpipe', from: u })),
];

export const actionArb: fc.Arbitrary<Action> = fc.oneof(...baseActions, ...pipeActions);
/** Without pipes: a crash mid-step changes a pipe's buff at a moment big steps can't see. */
export const actionNoPipesArb: fc.Arbitrary<Action> = fc.oneof(...baseActions);

export type Move =
  | { kind: 'act'; action: Action }
  | { kind: 'wait'; seconds: number }
  /** A universe's bot plays it for a few seconds, through the screen's actions. */
  | { kind: 'bot'; universe: string; bot: number; seconds: number; seed: number };

function moves(actions: fc.Arbitrary<Action>): fc.Arbitrary<Move> {
  const kinds: { weight: number; arbitrary: fc.Arbitrary<Move> }[] = [
    { weight: 3, arbitrary: actions.map((action): Move => ({ kind: 'act', action })) },
    { weight: 1, arbitrary: fc.double({ min: 0.05, max: 120, noNaN: true }).map((seconds): Move => ({ kind: 'wait', seconds })) },
  ];
  if (botMoves.length > 0) {
    kinds.push({
      weight: 1,
      arbitrary: fc
        .record({ m: fc.constantFrom(...botMoves), seconds: fc.double({ min: 0.1, max: 4, noNaN: true }), seed: fc.integer({ min: 1, max: 1000 }) })
        .map(({ m, seconds, seed }): Move => ({ kind: 'bot', universe: m.u, bot: m.i, seconds, seed })),
    });
  }
  return fc.oneof(...kinds);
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
    writeIn(s, HW);
    const h = s.universes[HW]!.state as { lines: GameState['computer']['compute'] };
    h.lines = h.lines.add(startLines);
    // Its output this run too, so its milestones open later games (D-036).
    s.universes[HW]!.totalOutput = s.universes[HW]!.totalOutput.add(startLines);
    advance(s, 0.1);
  }
  for (const m of moves) {
    if (m.kind === 'act') dispatch(s, m.action);
    else if (m.kind === 'wait') advance(s, m.seconds);
    else {
      const bot = UNIVERSES.find((u) => u.id === m.universe)?.bots?.[m.bot];
      if (bot) playInComputer(s, m.universe, bot, m.seconds, createRng(m.seed));
    }
  }
  return s;
}
