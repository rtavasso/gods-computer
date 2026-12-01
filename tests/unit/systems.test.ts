// The computer's systems (D-036) and the kernel primitives under them:
// achievements as tests, prayers, output milestones, Reflection milestones and
// their automators, the idle model, and the two-way loop between games and
// the computer. Run against stub games only (tests/fixtures), never a real one.
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import {
  BLESSING,
  BLESSING_MULT,
  EVENTS,
  MEMORY_POOL,
  PEAK,
  REFLECTION_MILESTONES,
  REFLECTION_RESET,
  TEST_BONUS,
  complexityAtLeast,
  gamePassed,
  gameReaches,
} from '../../src/core/economy/defs.ts';
import {
  RUN_TIME,
  anyOf,
  elapsed,
  evaluate,
  firstMissing,
  fits,
  fixed,
  keepsOf,
  not,
  poolFree,
  requirement,
  softcap,
  startEffect,
  stat,
  tickEffects,
  updateRecord,
} from '../../src/core/economy/kernel.ts';
import {
  AUTOMATOR_TICK,
  advance,
  allTests,
  automatorOn,
  cycleMult,
  cyclesPerSec,
  dispatch,
  gameTestId,
  outputRate,
  parseAction,
  miningPerFlop,
} from '../../src/core/engine.ts';
import { REFLECT_AT } from '../../src/core/meta.ts';
import { SAVE_SCHEMA, fromSaveFile, stateHash, toSaveFile } from '../../src/core/save.ts';
import type { GameState } from '../../src/core/state.ts';
import { ledger, useContract2, type LedgerState } from '../fixtures/universes.ts';
import { grow, hello, roomForAll, startedGame, testsMult, writeIn } from '../helpers.ts';

useContract2();
const HW = 'hello-world';
const L = 'ledger';

function book(s: GameState): LedgerState {
  return s.universes[L]!.state as LedgerState;
}

/** hello.c and the Ledger written, the Ledger closed, plenty of cycles. */
function twoGames(seed = 1): GameState {
  const s = startedGame(seed);
  s.computer.compute = new Decimal(1e12);
  s.computer.upgrades.memory = 1;
  const r = writeIn(s, L);
  if (!r.ok) throw new Error(r.reason);
  roomForAll(s);
  dispatch(s, { type: 'focus', universe: HW });
  return s;
}

describe('kernel primitives (D-036)', () => {
  it('softcap: past its value, growth is raised to its power', () => {
    const s = startedGame();
    const capped = stat('stat:test', 'test', 'test', fixed('base', 'raw', 100), softcap('softcap', 10, 0.5));
    expect(evaluate(capped, s, undefined)).toBeCloseTo(10 * Math.sqrt(10), 9);
    const under = stat('stat:test', 'test', 'test', fixed('base', 'raw', 8), softcap('softcap', 10, 0.5));
    expect(evaluate(under, s, undefined)).toBe(8);
  });

  it('not, anyOf and elapsed compose requirements', () => {
    const s = startedGame();
    const yes = requirement('yes', [], () => true, 'never');
    const no = requirement('no', [], () => false, 'needs no');
    expect(firstMissing([not(yes, 'not yes', 'was yes')], s, undefined)).toBe('was yes');
    expect(firstMissing([anyOf('either', [no, yes])], s, undefined)).toBeNull();
    expect(firstMissing([anyOf('either', [no, no])], s, undefined)).toBe('needs no');
    expect(RUN_TIME.read(s, undefined)).toBe(0);
    expect(firstMissing([elapsed(30)], s, undefined)).not.toBeNull();
    advance(s, 30);
    expect(firstMissing([elapsed(30)], s, undefined)).toBeNull();
  });

  it('timed effects restart without stacking, and end by themselves', () => {
    const s = startedGame();
    startEffect(s, BLESSING);
    tickEffects(s, 20);
    startEffect(s, BLESSING);
    expect(s.effects).toEqual([{ id: BLESSING.id, left: BLESSING.lasts }]);
    tickEffects(s, BLESSING.lasts);
    expect(s.effects).toEqual([]);
  });

  it('a record only rises; a pool says what fits', () => {
    const s = twoGames();
    const slot = s.universes[HW]!;
    slot.totalOutput = new Decimal(5000);
    expect(updateRecord(PEAK, s, { slot })).toBe(true);
    const best = slot.peak;
    slot.totalOutput = new Decimal(0);
    expect(updateRecord(PEAK, s, { slot })).toBe(false);
    expect(slot.peak).toBe(best);
    expect(poolFree(MEMORY_POOL, s)).toBe(1);
    const room = fits<{ n: number }>(MEMORY_POOL, (a) => a.n, 'out of memory');
    expect(firstMissing([room], s, { n: 1 })).toBeNull();
    expect(firstMissing([room], s, { n: 2 })).toBe('out of memory');
  });

  it('a reset keeps more as its milestones are reached', () => {
    const s = startedGame();
    expect([...keepsOf(REFLECTION_RESET, s, REFLECTION_MILESTONES)].sort()).toEqual(['games', 'insight', 'tests']);
    s.counters.reflections = 4;
    expect(keepsOf(REFLECTION_RESET, s, REFLECTION_MILESTONES)).toEqual(new Set(['games', 'insight', 'tests', 'upgrade:cpu', 'tier:threads', 'installs']));
  });
});

describe('tests: achievements, +1% cycles each (D-036)', () => {
  it('a game’s declared tests pass when its signals say so, once, and stay through a Reflection', () => {
    const s = twoGames();
    const first = gameTestId(ledger, ledger.tests![0]!);
    const hundred = gameTestId(ledger, ledger.tests![1]!);
    expect(s.meta.tests).not.toContain(first);
    dispatch(s, { type: 'universe', universe: L, action: { type: 'write' } });
    expect(s.meta.tests).toContain(first);
    expect(s.meta.tests).not.toContain(hundred);
    expect(s.log.some((e) => e.text.startsWith('PASS  ledger.c: first entry'))).toBe(true);
    book(s).entries = 100;
    advance(s, AUTOMATOR_TICK);
    expect(s.meta.tests).toContain(hundred);
    // Listed with the game it belongs to.
    expect(allTests(s).find((t) => t.id === hundred)).toMatchObject({ game: L, passed: true });
    s.universes[HW]!.peak = REFLECT_AT;
    const passed = s.meta.tests.length;
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    expect(s.meta.tests.length).toBeGreaterThanOrEqual(passed);
  });

  it('each passing test multiplies every cycle the computer earns by 1% more', () => {
    const s = twoGames();
    expect(cycleMult(s)).toBeCloseTo(1 + TEST_BONUS * s.meta.tests.length, 12);
    const before = miningPerFlop(s);
    s.meta.tests = [...s.meta.tests, 'test:made-up'];
    expect(miningPerFlop(s)).toBeCloseTo((before / (1 + TEST_BONUS * (s.meta.tests.length - 1))) * (1 + TEST_BONUS * s.meta.tests.length), 12);
  });
});

describe('prayers: random bonuses that wait on the computer (D-036)', () => {
  it('wait until two games are written, then arrive every few minutes, three at most', () => {
    const one = startedGame();
    advance(one, 3600, 5);
    expect(one.inbox.items).toEqual([]);
    const s = twoGames();
    advance(s, 3 * 360 + 200, 5);
    expect(s.inbox.items.length).toBe(3);
    advance(s, 3600, 5);
    expect(s.inbox.items.length).toBe(3);
    for (const item of s.inbox.items) expect([HW, L]).toContain(item.from);
  });

  it('arrive at the same moments, from the same games, however big the steps', () => {
    const a = twoGames(7);
    const b = twoGames(7);
    advance(a, 1500);
    advance(b, 1500, 60);
    expect(a.inbox.items.length).toBeGreaterThan(0);
    expect(b.inbox).toEqual(a.inbox);
    expect(b.ticks).toBe(a.ticks);
  });

  it('answering pays the computer: a blessing, a burst of cycles, or a free constant level', () => {
    const s = twoGames();
    const ev = EVENTS[0]!;
    s.inbox.items.push({ n: 1, event: ev.id, from: L, reward: 0 }, { n: 2, event: ev.id, from: L, reward: 1 }, { n: 3, event: ev.id, from: L, reward: 2 });
    const plain = cyclesPerSec(s).toNumber();
    expect(dispatch(s, { type: 'answer', n: 1 }).ok).toBe(true);
    expect(cyclesPerSec(s).toNumber()).toBeCloseTo(plain * BLESSING_MULT * (testsMult(s) / (testsMult(s) - TEST_BONUS)), 6);
    advance(s, BLESSING.lasts);
    expect(s.effects).toEqual([]);
    const before = s.computer.compute;
    const rate = cyclesPerSec(s);
    expect(dispatch(s, { type: 'answer', n: 2 }).ok).toBe(true);
    expect(s.computer.compute.sub(before).toNumber()).toBeCloseTo(rate.mul(120).toNumber(), 3);
    expect(dispatch(s, { type: 'answer', n: 3 }).ok).toBe(true);
    expect(s.universes[L]!.constants.INK).toEqual({ level: 1, setting: 1 });
    expect(s.counters.answered).toBe(3);
    expect(dispatch(s, { type: 'answer', n: 3 })).toEqual({ ok: false, reason: 'nothing to answer' });
    expect(parseAction({ type: 'answer', n: 2.7 })).toEqual({ type: 'answer', n: 2 });
  });
});

describe('Reflection milestones and automators (D-036)', () => {
  function reflectReady(s: GameState): GameState {
    s.universes[HW]!.peak = REFLECT_AT;
    return s;
  }

  it('every game keeps its own save; the computer forgets what it did to them', () => {
    const s = reflectReady(twoGames());
    book(s).entries = 42;
    book(s).rate = 3;
    s.universes[L]!.constants.INK = { level: 2, setting: 2 };
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    const slot = s.universes[L]!;
    expect(book(s)).toMatchObject({ entries: 42, rate: 3 });
    expect(slot.unlocked).toBe(false);
    expect(slot.constants.INK).toEqual({ level: 0, setting: 0 });
    expect(slot.totalOutput.toNumber()).toBe(0);
    expect(s.runStarted).toBe(s.time);
    s.computer.compute = new Decimal(1e6);
    expect(writeIn(s, L).ok).toBe(true);
    expect(book(s).entries).toBe(42);
  });

  it('the first Reflection’s milestone keeps the CPU through the next one', () => {
    const s = reflectReady(twoGames());
    s.computer.upgrades.cpu = 5;
    dispatch(s, { type: 'reflect' });
    expect(s.computer.upgrades.cpu).toBe(0);
    expect(s.log.some((e) => e.text === REFLECTION_MILESTONES[0]!.line)).toBe(true);
    s.computer.upgrades.cpu = 6;
    s.computer.compute = new Decimal(1e12);
    writeIn(s, HW);
    reflectReady(s);
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    expect(s.computer.upgrades.cpu).toBe(6);
  });

  it('the second Reflection’s milestone keeps the threads you spawned (D-043)', () => {
    const s = reflectReady(twoGames());
    s.counters.reflections = 1;
    s.computer.tiers = { threads: { bought: 7, amount: 9 } };
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    // Reached by this Reflection, so it keeps them from the next one on.
    expect(s.computer.tiers).toEqual({});
    s.computer.tiers = { threads: { bought: 7, amount: 9 } };
    s.computer.compute = new Decimal(1e12);
    writeIn(s, HW);
    reflectReady(s);
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    expect(s.computer.tiers).toEqual({ threads: { bought: 7, amount: 7 } });
  });

  it('automators open with their milestone, act on the tick, and can be switched off', () => {
    const s = twoGames();
    expect(automatorOn(s, 'auto:cron')).toEqual({ open: false, on: false });
    expect(dispatch(s, { type: 'setAutomator', id: 'auto:cron', on: true }).ok).toBe(false);
    s.counters.reflections = 5;
    expect(automatorOn(s, 'auto:cron')).toEqual({ open: true, on: true });
    const cpu = s.computer.upgrades.cpu ?? 0;
    advance(s, AUTOMATOR_TICK);
    expect(s.computer.upgrades.cpu).toBe(cpu + 1);
    expect(dispatch(s, { type: 'setAutomator', id: 'auto:cron', on: false }).ok).toBe(true);
    advance(s, AUTOMATOR_TICK * 3);
    expect(s.computer.upgrades.cpu).toBe(cpu + 1);
  });

  it('the refactor cron refactors a ready game, but never the one on screen', () => {
    const s = twoGames();
    s.counters.reflections = 3;
    book(s).entries = 1e5;
    dispatch(s, { type: 'focus', universe: L });
    advance(s, AUTOMATOR_TICK);
    expect(s.counters.refactors[L] ?? 0).toBe(0);
    dispatch(s, { type: 'focus', universe: HW });
    advance(s, AUTOMATOR_TICK);
    expect(s.counters.refactors[L]).toBe(1);
  });
});

describe('the idle model (D-036)', () => {
  it('a rate game isn’t stepped while closed: it makes its declared rate', () => {
    const s = twoGames();
    book(s).rate = 4;
    const stepped = book(s).stepped;
    advance(s, 10);
    expect(book(s).stepped).toBe(stepped);
    expect(s.universes[L]!.ran).toBe(0);
    dispatch(s, { type: 'setBackground', universe: L, on: true });
    dispatch(s, { type: 'setBackground', universe: HW, on: false });
    dispatch(s, { type: 'setBackground', universe: L, on: true });
    expect(outputRate(s, s.universes[L]!).toNumber()).toBeGreaterThan(0);
    const out = s.universes[L]!.totalOutput.toNumber();
    advance(s, 10);
    expect(book(s).stepped).toBe(stepped);
    expect(s.universes[L]!.totalOutput.toNumber() - out).toBeCloseTo(outputRate(s, s.universes[L]!).toNumber() * 10, 6);
    dispatch(s, { type: 'focus', universe: L });
    advance(s, 1);
    expect(book(s).stepped).toBeGreaterThan(stepped);
  });
});

describe('the two-way loop (D-036)', () => {
  it('a game’s progress opens the computer’s: its milestones, its tests, and every world’s complexity together', () => {
    const s = twoGames();
    const rungs = gameReaches(L, 2);
    const passed = gamePassed(L, 'hundred');
    const big = complexityAtLeast(30);
    expect(firstMissing([big], s, undefined)).toBe('needs complexity 30');
    expect(firstMissing([rungs], s, undefined)).toMatch(/Ledger to reach output milestone 2/);
    grow(s, L, 1);
    expect(firstMissing([big], s, undefined)).toBeNull();
    grow(s, L, 2);
    expect(firstMissing([rungs], s, undefined)).toBeNull();
    expect(firstMissing([passed], s, undefined)).toMatch(/a hundred entries/);
    book(s).entries = 100;
    advance(s, AUTOMATOR_TICK);
    expect(firstMissing([passed], s, undefined)).toBeNull();
  });
});

describe('saves (schema 5)', () => {
  it('round-trip the systems, and keep each game’s save under its own key', () => {
    const s = twoGames();
    s.counters.reflections = 5;
    advance(s, 1000);
    startEffect(s, BLESSING);
    dispatch(s, { type: 'setAutomator', id: 'auto:refactor', on: false });
    const file = JSON.parse(JSON.stringify(toSaveFile(s, 0)));
    expect(file.game.games[L]).toEqual({ stateVersion: 1, state: { entries: book(s).entries, rate: 0 }, rng: expect.any(Array), version: 1, refactors: 0 });
    expect(file.game.universes[L].state).toBeUndefined();
    const back = fromSaveFile(file).state;
    expect(stateHash(back)).toBe(stateHash(s));
    expect(back.inbox).toEqual(s.inbox);
    expect(back.effects).toEqual(s.effects);
    expect(back.automatorsOff).toEqual(['auto:refactor']);
  });

  it('migrates a schema 4 save: each game’s save moves to its own key, and the tick catches up', () => {
    const s = twoGames();
    book(s).entries = 7;
    const file = JSON.parse(JSON.stringify(toSaveFile(s, 0)));
    for (const [id, own] of Object.entries(file.game.games as Record<string, Record<string, unknown>>)) Object.assign(file.game.universes[id], own);
    delete file.game.games;
    file.game.time = 125;
    file.schema = 4;
    expect(SAVE_SCHEMA).toBe(5);
    const back = fromSaveFile(file).state;
    expect(book(back).entries).toBe(7);
    expect(back.ticks).toBe(12);
    expect(back.meta.tests).toEqual([]);
  });
});
