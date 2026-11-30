// Test-only universes. Core tests use these (and Hello, World) instead of the
// games, so a builder replacing a game never breaks a shared test. Register
// them at the top of a test file with `useFixtures()`: vitest runs each file
// in its own module graph, so they never leak into another file or the app.
import { Decimal } from '../../src/core/bignum.ts';
import { geometricCost } from '../../src/core/constants.ts';
import { UNIVERSES } from '../../src/core/registry.ts';
import type { UniverseBot } from '../../src/core/bot.ts';
import { nextFloat } from '../../src/core/rng.ts';
import type { Json, UniverseSim } from '../../src/core/universe.ts';

export interface PulseState {
  version: number;
  clock: number;
  /** Output per second, focused or not. */
  rate: number;
  presses: number;
  crashed: boolean;
  /** Hooks and inputs seen, for tests to inspect. */
  focusChanges: boolean[];
  lastSinceStep: number;
  /** Smallest and largest dt seen while focused. */
  minFocusedDt: number;
  maxFocusedDt: number;
}

export type PulseAction = { type: 'press' } | { type: 'rate'; value: number } | { type: 'crash' } | { type: 'restart' };

/** GAIN, slowed by fast time (the build is a rule here, not a multiplier from outside). */
function pulseScale(ctx: { constants: Readonly<Record<string, number>>; shared: Readonly<Record<string, number>> }): number {
  return (ctx.constants.GAIN ?? 1) * 2 ** -(ctx.shared.TIME ?? 0);
}

function makePulse(id: string, realtime?: { hz: number }): UniverseSim<PulseState, PulseAction> {
  const sim: UniverseSim<PulseState, PulseAction> = {
    id,
    name: id === 'pulse' ? 'Pulse' : 'Pulse (realtime)',
    file: `${id}.c`,
    tagline: 'A test universe that outputs at a set rate.',
    draft: true,
    tier: 1,
    unlock: { cycles: 3000, complexity: 10 },
    backgroundCost: 60000,
    memory: 1,
    outputUnit: 'pulses',
    cyclesPerOutput: 1,
    versions: [
      { version: 1, name: 'one', summary: 'First.', refactorAt: 4, cap: 6 },
      { version: 2, name: 'two', summary: 'Second.', refactorAt: 8, cap: 10 },
    ],
    stateVersion: 1,
    ...(realtime ? { realtime } : {}),
    constants: [{ id: 'GAIN', name: 'GAIN', description: 'More output.', value: (l) => 1 + l, cost: geometricCost(10, 2), maxLevel: 10 }],
    // Prefers time slow, unlike Hello, World: each pulse takes 2^TIME as long.
    sharedEffects: { TIME: { effect: 'Each pulse takes longer when time runs fast.', stable: { min: -2, max: 0.5 } } },
    create: (_seed, version) => ({
      version: Math.max(1, Math.min(2, Math.floor(version) || 1)),
      clock: 0,
      rate: 0,
      presses: 0,
      crashed: false,
      focusChanges: [],
      lastSinceStep: 0,
      minFocusedDt: Infinity,
      maxFocusedDt: 0,
    }),
    simulate(state, dt, ctx) {
      if (!(dt > 0)) return { output: new Decimal(0) };
      state.clock += dt;
      if (ctx.focused) {
        state.minFocusedDt = Math.min(state.minFocusedDt, dt);
        state.maxFocusedDt = Math.max(state.maxFocusedDt, dt);
      }
      if (state.crashed) return { output: new Decimal(0) };
      return { output: new Decimal(state.rate * dt * pulseScale(ctx)) };
    },
    act(state, action, ctx) {
      state.lastSinceStep = ctx.sinceStep;
      switch (action.type) {
        case 'press':
          if (state.crashed) return { ok: false, reason: 'crashed' };
          state.presses += 1;
          return { ok: true, output: new Decimal(1) };
        case 'rate':
          state.rate = action.value;
          return { ok: true };
        case 'crash':
          state.crashed = true;
          return { ok: true };
        case 'restart':
          state.crashed = false;
          return { ok: true };
      }
    },
    onFocusChange(state, focused) {
      state.focusChanges.push(focused);
    },
    status(state, ctx) {
      return {
        outputPerSec: new Decimal(state.crashed ? 0 : state.rate * pulseScale(ctx)),
        health: state.crashed ? 'crashed' : 'ok',
        detail: state.crashed ? 'crashed' : `${state.rate}/s`,
      };
    },
    complexity(state) {
      return Math.min(sim.versions[state.version - 1]!.cap, Math.log2(1 + state.presses));
    },
    parseAction(raw) {
      if (typeof raw !== 'object' || raw === null) return null;
      const a = raw as Record<string, unknown>;
      if (a.type === 'press' || a.type === 'crash' || a.type === 'restart') return { type: a.type };
      if (a.type === 'rate' && typeof a.value === 'number' && Number.isFinite(a.value) && a.value >= 0 && a.value <= 1e6) return { type: 'rate', value: a.value };
      return null;
    },
    save: (s) => ({ version: s.version, clock: s.clock, rate: s.rate, presses: s.presses, crashed: s.crashed }),
    load(data) {
      const d = (typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {}) as Record<string, Json>;
      const n = (v: Json | undefined) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
      const s = sim.create(0, n(d.version) || 1);
      s.clock = n(d.clock);
      s.rate = Math.min(1e6, n(d.rate));
      s.presses = Math.floor(n(d.presses));
      s.crashed = d.crashed === true;
      return s;
    },
  };
  sim.bots = [pressBot];
  return sim;
}

/** Presses about half the steps, halfway through the step. */
export const pressBot: UniverseBot<PulseState, PulseAction> = {
  id: 'presser',
  label: 'Presses about every other step',
  decide(state, _ctx, rng, view) {
    if (state.crashed) return [{ action: { type: 'restart' } }];
    return nextFloat(rng) < 0.5 ? [{ action: { type: 'press' }, at: view.step / 2 }] : [];
  },
};

export const pulse = makePulse('pulse');
export const pulseRt = makePulse('pulse-rt', { hz: 120 });

// ---------------------------------------------------------------- a contract-2 game

export interface LedgerState {
  /** Entries written: its output, and its own progress. */
  entries: number;
  /** Entries per second it writes. */
  rate: number;
  /** Times simulate() ran, so tests can see it isn't stepped in the background. */
  stepped: number;
}

export type LedgerAction = { type: 'rate'; value: number } | { type: 'write' };

/**
 * A stub game written against contract 2 (D-036): it declares its own output
 * milestones, two tests it signals when passed, and the `rate` idle model,
 * so unopened it isn't stepped at all. Core tests use it, never a real game.
 */
export const ledger: UniverseSim<LedgerState, LedgerAction> = {
  id: 'ledger',
  name: 'Ledger',
  file: 'ledger.c',
  tagline: 'A test game that declares contract 2.',
  draft: true,
  contract: 2,
  tier: 1,
  unlock: { cycles: 100, complexity: 0 },
  backgroundCost: 100,
  memory: 1,
  outputUnit: 'entries',
  cyclesPerOutput: 1,
  versions: [{ version: 1, name: 'one', summary: 'First.', refactorAt: 4, cap: 6 }],
  stateVersion: 1,
  constants: [{ id: 'INK', name: 'INK', description: 'More entries.', value: (l) => 1 + l, cost: geometricCost(10, 2), maxLevel: 4 }],
  milestones: [10, 100, 1000],
  tests: [
    { id: 'first', name: 'first entry', about: 'Write one entry.' },
    { id: 'hundred', name: 'a hundred entries', about: 'Write a hundred entries.' },
  ],
  signals: (state) => [...(state.entries >= 1 ? ['first'] : []), ...(state.entries >= 100 ? ['hundred'] : [])],
  idle: { model: 'rate', perSec: (state, ctx) => new Decimal(state.rate * (ctx.constants.INK ?? 1)) },
  create: () => ({ entries: 0, rate: 0, stepped: 0 }),
  simulate(state, dt, ctx) {
    state.stepped += 1;
    const made = state.rate * (ctx.constants.INK ?? 1) * dt;
    state.entries += made;
    return { output: new Decimal(made) };
  },
  act(state, action) {
    if (action.type === 'rate') {
      state.rate = action.value;
      return { ok: true };
    }
    state.entries += 1;
    return { ok: true, output: new Decimal(1) };
  },
  status: (state, ctx) => ({ outputPerSec: new Decimal(state.rate * (ctx.constants.INK ?? 1)), health: 'ok', detail: `${state.rate}/s` }),
  complexity: (state) => Math.min(6, Math.log10(1 + state.entries)),
  parseAction(raw) {
    if (typeof raw !== 'object' || raw === null) return null;
    const a = raw as Record<string, unknown>;
    if (a.type === 'write') return { type: 'write' };
    if (a.type === 'rate' && typeof a.value === 'number' && Number.isFinite(a.value) && a.value >= 0 && a.value <= 1e6) return { type: 'rate', value: a.value };
    return null;
  },
  save: (s) => ({ entries: s.entries, rate: s.rate }),
  load(data) {
    const d = (typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {}) as Record<string, Json>;
    const n = (v: Json | undefined) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
    return { entries: n(d.entries), rate: Math.min(1e6, n(d.rate)), stepped: 0 };
  },
};

/** Add the test universes to the registry for this test file. */
export function useFixtures(): void {
  const list = UNIVERSES as UniverseSim[];
  for (const u of [pulse, pulseRt] as UniverseSim[]) if (!list.includes(u)) list.push(u);
}

/** Add the contract-2 stub too (after the others, so older tests see the registry they expect). */
export function useContract2(): void {
  useFixtures();
  const list = UNIVERSES as UniverseSim[];
  if (!list.includes(ledger as UniverseSim)) list.push(ledger as UniverseSim);
}
