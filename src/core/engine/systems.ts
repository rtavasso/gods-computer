// The computer's systems that run on its tick (D-036): prayers arriving and
// being answered, timed effects, tests passing, output milestones, and the
// automators the Reflection milestones open. Anything that changes a rate
// happens on a tick or in an action, never part-way through a step, so big
// steps still match small ones and a replay stays exact.
// Part of the engine (src/core/engine.ts re-exports every module).
import { Decimal, format } from '../bignum.ts';
import { COMPUTER_UPGRADES } from '../computer.ts';
import { tierById } from '../machine.ts';
import {
  BLESSING,
  COMPUTER_TESTS,
  CYCLES,
  EVENTS,
  REFLECTION_MILESTONES,
  gameTestKey,
  gameTests,
  ladderOf,
  rungInsight,
  rungKey,
  rungPoints,
  rungsReached,
  type TestDef,
} from '../economy/defs.ts';
import { firstMissing, reachedIt, startEffect, type Automator, type EventDef, type Reward } from '../economy/kernel.ts';
import { UNIVERSES, universeById } from '../registry.ts';
import { nextFloat, nextInt } from '../rng.ts';
import type { GameState } from '../state.ts';
import type { ActResult, GameTest, UniverseSim } from '../universe.ts';
import type { Action } from './actions.ts';
import { dispatch } from './actions.ts';
import { exposedConstants, refactorProblem } from './progress.ts';
import { tierLocked, tierPrice } from './machine.ts';
import { log } from './read.ts';
import { upgradeCost, visibleUpgrades } from './stats.ts';
import { cyclesPerSec } from './time.ts';
import { baseContext, contextFor, effectiveLevel } from './universes.ts';

/** Seconds of sim time between the computer's ticks. */
export const AUTOMATOR_TICK = 10;

/** What an automator may do: the computer's own actions. Never play, focus or pause. */
export type ComputerAction = Exclude<Action, { type: 'universe' } | { type: 'focus' } | { type: 'pause' }>;

// ---------------------------------------------------------------- tests

/** A test as the screen shows it: the computer's, or one a game declared. */
export interface TestView {
  id: string;
  name: string;
  about: string;
  /** The game it's about, if any. */
  game: string | null;
  passed: boolean;
}

const perGame = new WeakMap<UniverseSim, TestDef[]>();
function testsOf(sim: UniverseSim): TestDef[] {
  let t = perGame.get(sim);
  if (!t) perGame.set(sim, (t = gameTests(sim)));
  return t;
}

/** A game-declared test's id on the computer. */
export function gameTestId(sim: UniverseSim, test: GameTest): string {
  return gameTestKey(sim.id, test.id);
}

/** What a written game's signals say passes now. A game that throws reports nothing. */
function signalsOf(state: GameState, sim: UniverseSim): ReadonlySet<string> {
  const slot = state.universes[sim.id];
  if (!sim.signals || !slot?.unlocked) return new Set();
  try {
    return new Set(sim.signals(slot.state, baseContext(state, slot, null)));
  } catch {
    return new Set();
  }
}

/** Every test there is, passed or not, the computer's first. */
export function allTests(state: GameState): TestView[] {
  const passed = new Set(state.meta.tests);
  const out: TestView[] = COMPUTER_TESTS.map((t) => ({ id: t.id, name: t.name, about: t.about, game: null, passed: passed.has(t.id) }));
  for (const sim of UNIVERSES) {
    for (const t of testsOf(sim)) out.push({ id: t.id, name: t.name, about: t.about, game: sim.id, passed: passed.has(t.id) });
    for (const t of sim.tests ?? []) {
      const id = gameTestId(sim, t);
      out.push({ id, name: t.name, about: t.about, game: sim.id, passed: passed.has(id) });
    }
  }
  return out;
}

/** Record every test that passes now and hadn't before; each says so in the log. */
export function checkTests(state: GameState): string[] {
  const have = new Set(state.meta.tests);
  const fresh: { id: string; name: string }[] = [];
  const consider = (id: string, name: string, passes: () => boolean) => {
    if (!have.has(id) && passes()) {
      have.add(id);
      fresh.push({ id, name });
    }
  };
  for (const t of COMPUTER_TESTS) consider(t.id, t.name, () => t.passes(state));
  for (const sim of UNIVERSES) {
    for (const t of testsOf(sim)) consider(t.id, t.name, () => t.passes(state));
    if (!sim.tests?.length) continue;
    const signals = signalsOf(state, sim);
    for (const t of sim.tests) consider(gameTestId(sim, t), `${sim.file}: ${t.name}`, () => signals.has(t.id));
  }
  if (fresh.length === 0) return [];
  state.meta.tests = [...have].sort();
  const total = allTests(state).length;
  for (const f of fresh) log(state, `PASS  ${f.name}  (${state.meta.tests.length} of ${total} tests passing, +1% cycles each)`, 'system');
  return fresh.map((f) => f.id);
}

// ---------------------------------------------------------------- output milestones

/**
 * Say each rung reached since the last tick, and pay insight for each rung a
 * version climbs for the first time (D-043). Complexity counts this run's
 * output; insight counts the output since the version began, once per
 * version, ever, so a Reflection can't farm it and a Refactor pays again.
 */
function announceRungs(state: GameState): void {
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot?.unlocked) continue;
    const ladder = ladderOf(sim);
    const rungs = rungsReached(sim, slot.totalOutput);
    const key = rungKey(sim.id, slot.version);
    const paid = state.meta.rungs[key] ?? 0;
    const climbed = rungsReached(sim, slot.versionOutput);
    if (rungs <= slot.milestones && climbed <= paid) continue;
    const per = rungInsight(slot.version);
    const fresh = new Set<number>();
    for (let r = paid + 1; r <= climbed; r++) fresh.add(r);
    for (let r = slot.milestones + 1; r <= rungs; r++) {
      const gain = rungPoints(sim, r) - rungPoints(sim, r - 1);
      const insight = fresh.delete(r) ? ` +${per} insight.` : '';
      log(state, `${sim.name}: ${format(ladder[r - 1]!)} ${sim.outputUnit} this run, milestone ${r} of ${ladder.length}. God’s complexity +${format(gain)}.${insight}`, 'universe');
    }
    for (const r of fresh) log(state, `${sim.name} v${slot.version}: ${format(ladder[r - 1]!)} ${sim.outputUnit} since v${slot.version}, milestone ${r} of ${ladder.length} again. +${per} insight.`, 'universe');
    slot.milestones = Math.max(slot.milestones, rungs);
    if (climbed > paid) {
      const gained = (climbed - paid) * per;
      state.meta.insight += gained;
      state.meta.insightTotal += gained;
      state.meta.rungs[key] = climbed;
    }
  }
}

// ---------------------------------------------------------------- events (prayers)

function nextArrival(state: GameState, ev: EventDef): number {
  return state.inbox.next[ev.id] ?? state.time;
}

/** Arrive, if it's time and there's room; then schedule the next. Draws from the computer's own random stream. */
function tickEvent(state: GameState, ev: EventDef): void {
  const [lo, hi] = ev.every;
  // A new game's first look comes a short wait in, not at once.
  if (state.inbox.next[ev.id] === undefined) {
    state.inbox.next[ev.id] = state.time + lo;
    return;
  }
  if (state.time + 1e-9 < nextArrival(state, ev)) return;
  if (firstMissing(ev.shows, state, undefined) !== null) {
    state.inbox.next[ev.id] = state.time + lo;
    return;
  }
  const written = UNIVERSES.filter((sim) => state.universes[sim.id]?.unlocked);
  const waiting = state.inbox.items.filter((x) => x.event === ev.id).length;
  if (written.length > 0 && waiting < ev.waits) {
    const from = written[nextInt(state.rng, written.length)]!;
    const reward = nextInt(state.rng, ev.rewards.length);
    state.inbox.items.push({ n: state.inbox.serial++, event: ev.id, from: from.id, reward });
  }
  state.inbox.next[ev.id] = state.time + lo + (hi - lo) * nextFloat(state.rng);
}

/** What an arrival says, in the inhabitants' voice. */
export function arrivalText(state: GameState, n: number): { title: string; reward: string } | null {
  const item = state.inbox.items.find((x) => x.n === n);
  const ev = item && EVENTS.find((e) => e.id === item.event);
  const sim = item && universeById(item.from);
  if (!item || !ev || !sim) return null;
  const reward = ev.rewards[item.reward] ?? ev.rewards[0]!;
  const title =
    reward.kind === 'effect'
      ? `The people of ${sim.name} pray for a sign.`
      : reward.kind === 'burst'
        ? `Bug report from ${sim.name}: something in ${sim.file} misbehaves.`
        : `${sim.name}’s inhabitants ask for a better world.`;
  return { title, reward: reward.label };
}

/** The exposed constant a prayer would raise: the lowest, first declared on ties. */
function constantToRaise(state: GameState, id: string): string | null {
  const slot = state.universes[id];
  if (!slot) return null;
  let best: { id: string; level: number } | null = null;
  for (const def of exposedConstants(state, id)) {
    const level = slot.constants[def.id]?.level ?? 0;
    if (level >= def.maxLevel) continue;
    if (!best || level < best.level) best = { id: def.id, level };
  }
  return best?.id ?? null;
}

function pay(state: GameState, reward: Reward, from: UniverseSim): string {
  if (reward.kind === 'effect') {
    startEffect(state, reward.effect);
    return reward.label;
  }
  if (reward.kind === 'constant') {
    const slot = state.universes[from.id];
    const cid = constantToRaise(state, from.id);
    const def = from.constants.find((c) => c.id === cid);
    const cslot = cid ? slot?.constants[cid] : undefined;
    if (slot && def && cslot) {
      const before = def.value(effectiveLevel(state, from.id, def));
      const atTop = cslot.setting === cslot.level;
      cslot.level += 1;
      if (atTop) cslot.setting = cslot.level;
      const after = def.value(effectiveLevel(state, from.id, def));
      from.onConstantChange?.(slot.state, def.id, after, contextFor(state, slot));
      return `${def.name} → level ${cslot.level}`;
    }
    // Nothing left to raise: a burst instead.
  }
  const seconds = reward.kind === 'burst' ? reward.seconds : 120;
  const cycles = cyclesPerSec(state).mul(seconds);
  state.computer.compute = state.computer.compute.add(cycles);
  state.computer.totalCompute = state.computer.totalCompute.add(cycles);
  return `+${format(cycles)} cycles`;
}

/** Answer a waiting prayer or bug report. */
export function answer(state: GameState, n: number): ActResult {
  const i = state.inbox.items.findIndex((x) => x.n === n);
  if (i < 0) return { ok: false, reason: 'nothing to answer' };
  const item = state.inbox.items[i]!;
  const ev = EVENTS.find((e) => e.id === item.event);
  const sim = universeById(item.from);
  state.inbox.items.splice(i, 1);
  if (!ev || !sim) return { ok: false, reason: 'nobody is waiting' };
  const reward = ev.rewards[item.reward] ?? ev.rewards[0]!;
  const what = pay(state, reward, sim);
  state.counters.answered += 1;
  log(state, `God answered ${sim.name}: ${what}.`, 'universe');
  return { ok: true };
}

// ---------------------------------------------------------------- automators

const CRON_UPGRADES = ['cpu'];

/** Rules the Reflection milestones open. Each does at most one computer action a tick. */
export const AUTOMATORS: readonly Automator<ComputerAction>[] = [
  {
    kind: 'automator',
    id: 'auto:refactor',
    label: 'cron: refactor',
    about: 'Refactors any game that’s ready, unless it’s the one on screen.',
    shows: [reachedIt(REFLECTION_MILESTONES[2]!)],
    reads: ['gate:refactor'],
    next: (s) => {
      for (const sim of UNIVERSES) {
        const slot = s.universes[sim.id];
        if (slot?.unlocked && s.focus !== sim.id && refactorProblem(s, sim.id) === null) return { type: 'refactor', universe: sim.id };
      }
      return null;
    },
  },
  {
    kind: 'automator',
    id: 'auto:cron',
    label: 'cron: upgrade',
    about: 'Overclocks the CPU, or buys a thread, whenever one is affordable.',
    shows: [reachedIt(REFLECTION_MILESTONES[4]!)],
    reads: ['upgrade:cpu', 'tier:threads', CYCLES],
    next: (s) => {
      const visible = visibleUpgrades(s);
      for (const id of CRON_UPGRADES) {
        const def = COMPUTER_UPGRADES.find((u) => u.id === id);
        if (!def || !visible.includes(def)) continue;
        const level = s.computer.upgrades[id] ?? 0;
        if (level < def.maxLevel && s.computer.compute.gte(upgradeCost(s, def))) return { type: 'buyUpgrade', id };
      }
      const threads = tierById('threads');
      if (threads && tierLocked(s, threads) === null && s.computer.compute.gte(tierPrice(s, threads))) return { type: 'buyTier', id: 'threads' };
      return null;
    },
  },
];

/** Is this automator there (its milestone reached), and switched on? */
export function automatorOn(state: GameState, id: string): { open: boolean; on: boolean } {
  const a = AUTOMATORS.find((x) => x.id === id);
  const open = !!a && firstMissing(a.shows, state, undefined) === null;
  return { open, on: open && !state.automatorsOff.includes(id) };
}

export function setAutomator(state: GameState, id: string, on: boolean): ActResult {
  const a = AUTOMATORS.find((x) => x.id === id);
  if (!a) return { ok: false, reason: 'unknown automator' };
  if (!automatorOn(state, id).open) return { ok: false, reason: 'not yet' };
  state.automatorsOff = on ? state.automatorsOff.filter((x) => x !== id) : [...new Set([...state.automatorsOff, id])].sort();
  return { ok: true };
}

function runAutomators(state: GameState): void {
  for (const a of AUTOMATORS) {
    if (!automatorOn(state, a.id).on) continue;
    const act = a.next(state);
    if (act) dispatch(state, act);
  }
}

// ---------------------------------------------------------------- the tick

/** Sim time of the next tick. */
export function nextTickAt(state: GameState): number {
  return (state.ticks + 1) * AUTOMATOR_TICK;
}

/** Seconds until a system changes something by itself: a tick, an arrival, an effect ending. */
export function timeToNextSystem(state: GameState): number {
  let t = nextTickAt(state) - state.time;
  for (const ev of EVENTS) t = Math.min(t, nextArrival(state, ev) - state.time);
  for (const x of state.effects) t = Math.min(t, x.left);
  return Math.max(0, t);
}

/** Run whatever is due at the end of a step. */
export function runSystems(state: GameState): void {
  for (const ev of EVENTS) tickEvent(state, ev);
  // A state whose clock was set by hand (a sample, an old save) skips to its last tick rather than running a burst.
  const due = Math.floor(state.time / AUTOMATOR_TICK + 1e-9);
  if (due > state.ticks + 1) state.ticks = due - 1;
  while (state.time >= nextTickAt(state) - 1e-9) {
    state.ticks += 1;
    runAutomators(state);
    announceRungs(state);
    checkTests(state);
  }
}

export { BLESSING };
