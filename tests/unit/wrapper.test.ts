// The wrapper systems: complexity, writing more universes, memory, the
// build, pipes and interference, Refactor and Reflection.
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { RECOMPILE_SECONDS, RESPEC_MIN_PER_STEP, RESPEC_SECONDS_PER_STEP } from '../../src/core/computer.ts';
import { pastEdge } from '../../src/core/constants.ts';
import {
  COMPLEXITY_POINTS,
  CORRUPTION_MULT,
  CORRUPTION_SECONDS,
  GRANT_K,
  constantValues,
  complexityScale,
  rawComplexity,
  advance,
  canRefactor,
  cyclesPerSec,
  dispatch,
  godComplexity,
  memoryTotal,
  newGame,
  outputMult,
  outputRate,
  pastStableEdge,
  refactorThreshold,
  respecPlan,
  universeStatus,
  universeComplexity,
  miningRate,
  requirement,
  yieldOf,
} from '../../src/core/engine.ts';
import { insightFor, REFLECT_AT } from '../../src/core/meta.ts';
import { fromSaveFile, SAVE_SCHEMA, stateHash } from '../../src/core/save.ts';
import type { GameState } from '../../src/core/state.ts';
import { helloWorld, PRINTF_CHARS } from '../../src/universes/hello-world/sim.ts';
import { pulse, useFixtures, type PulseState } from '../fixtures/universes.ts';
import { earnAll, grow, hello, startedGame, typeKeys, withFlops, writeIn } from '../helpers.ts';
import { ladderOf } from '../../src/core/economy/defs.ts';

const HW = 'hello-world';
// A test universe stands in for a second game, so this file never depends on one.
useFixtures();
const NL = 'pulse';

/**
 * hello.c written with enough lines for its own complexity `c` (what
 * refactoring waits on), and its first output milestone reached this run, so
 * God's complexity (12.5) opens the next game (D-036).
 */
function withComplexity(c: number, seed = 1): GameState {
  const s = startedGame(seed);
  hello(s).lines = new Decimal(2 ** c - 1);
  grow(s, HW, 1);
  advance(s, 0.1);
  return s;
}

function twoUniverses(seed = 1): GameState {
  const s = earnAll(withComplexity(10, seed));
  s.computer.compute = new Decimal(1e12);
  const r = writeIn(s, NL);
  if (!r.ok) throw new Error(r.reason);
  // Room for both to run at once (D-042).
  withFlops(s, requirement(s, HW) + requirement(s, NL));
  return s;
}

describe('complexity: what God wants (D-013)', () => {
  it('a game’s own complexity grows with what it has made, capped by its version (what refactoring waits on)', () => {
    const s = startedGame();
    expect(rawComplexity(s, HW)).toBe(0);
    hello(s).lines = new Decimal(1023);
    expect(rawComplexity(s, HW)).toBeCloseTo(10, 9);
    hello(s).lines = new Decimal(1e30);
    expect(rawComplexity(s, HW)).toBe(16);
    expect(complexityScale(helloWorld) * helloWorld.versions.at(-1)!.cap).toBeCloseTo(COMPLEXITY_POINTS[0], 9);
    // God's complexity doesn't read it: it reads output milestones (D-036).
    expect(universeComplexity(s, HW)).toBe(0);
  });

  it('God’s complexity comes from fixed output milestones, each an equal share of the tier (D-036)', () => {
    const s = startedGame();
    const ladder = ladderOf(helloWorld);
    expect(ladder).toEqual([1000, 5000, 25000, 125000, 625000, 3125000, 15625000, 78125000]);
    const slot = s.universes[HW]!;
    slot.totalOutput = new Decimal(999);
    expect(universeComplexity(s, HW)).toBe(0);
    slot.totalOutput = new Decimal(1000);
    expect(universeComplexity(s, HW)).toBeCloseTo(COMPLEXITY_POINTS[0] / 8, 9);
    slot.totalOutput = new Decimal(30000);
    expect(universeComplexity(s, HW)).toBeCloseTo((COMPLEXITY_POINTS[0] * 3) / 8, 9);
    slot.totalOutput = new Decimal(1e30);
    expect(universeComplexity(s, HW)).toBeCloseTo(COMPLEXITY_POINTS[0], 9);
    // Each rung reached is said once, on the computer's tick.
    slot.totalOutput = new Decimal(5000);
    advance(s, 10);
    expect(s.log.filter((e) => /Hello, World: .* this run, milestone \d of 8/.test(e.text)).map((e) => e.text.match(/milestone (\d)/)![1])).toEqual(['1', '2']);
  });

  it('God keeps the best each universe reached this run, through crashes and refactors', () => {
    const s = withComplexity(16);
    grow(s, HW, 4);
    const best = (COMPLEXITY_POINTS[0] * 4) / 8;
    expect(godComplexity(s)).toBeCloseTo(best, 9);
    expect(dispatch(s, { type: 'refactor', universe: HW }).ok).toBe(true);
    // A refactor is the game's New Game+; its output this run still counts.
    expect(godComplexity(s)).toBeCloseTo(best, 9);
  });

  it('later universes need complexity as well as cycles', () => {
    const s = startedGame();
    s.computer.compute = new Decimal(1e9);
    const r = writeIn(s, NL);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/complexity 10/);
    grow(s, HW, 1);
    expect(writeIn(s, NL).ok).toBe(true);
    expect(s.focus).toBe(NL);
  });
});

describe('memory', () => {
  it('needs memory; then has room for one background universe, and RAM adds room (D-037)', () => {
    const s = twoUniverses();
    delete s.computer.upgrades.memory;
    expect(memoryTotal(s)).toBe(1);
    expect(dispatch(s, { type: 'setBackground', universe: HW, on: true }).reason).toBe('add memory first');
    s.computer.upgrades.memory = 1;
    expect(dispatch(s, { type: 'setBackground', universe: HW, on: true }).ok).toBe(true);
    expect(s.universes[HW]!.resident).toBe(true);
    expect(dispatch(s, { type: 'setBackground', universe: NL, on: true }).reason).toBe('out of memory');
    expect(dispatch(s, { type: 'setBackground', universe: HW, on: false }).ok).toBe(true);
    expect(dispatch(s, { type: 'setBackground', universe: NL, on: true }).ok).toBe(true);
    s.parts.ram = 1;
    expect(memoryTotal(s)).toBe(2);
    expect(dispatch(s, { type: 'setBackground', universe: HW, on: true }).ok).toBe(true);
  });

  it('a background universe that is not in memory stops when closed', () => {
    const s = startedGame();
    s.computer.compute = new Decimal(1e6);
    hello(s).loop = 10;
    s.computer.upgrades.memory = 1;
    dispatch(s, { type: 'setBackground', universe: HW, on: true });
    dispatch(s, { type: 'setBackground', universe: HW, on: false });
    dispatch(s, { type: 'focus', universe: null });
    const before = hello(s).chars.toNumber();
    advance(s, 10);
    expect(hello(s).chars.toNumber()).toBe(before);
  });
});

describe('the build: shared constants (brief: Shared constants)', () => {
  it('stays locked until god.conf and the constant’s fader are installed (D-033)', () => {
    const s = startedGame();
    expect(dispatch(s, { type: 'setBuild', values: { TIME: 1 } }).ok).toBe(false);
    s.computer.upgrades.godconf = 1;
    expect(dispatch(s, { type: 'setBuild', values: { TIME: 1 } }).ok).toBe(false);
    s.computer.upgrades['fader:TIME'] = 1;
    s.computer.compute = new Decimal(1e6);
    expect(dispatch(s, { type: 'setBuild', values: { TIME: 1 } }).ok).toBe(true);
    const t = twoUniverses();
    expect(dispatch(t, { type: 'setBuild', values: { TIME: 1 } }).ok).toBe(true);
    expect(t.shared.TIME).toBe(1);
  });

  it('clamps to range and step; unchanged builds are refused', () => {
    const s = twoUniverses();
    dispatch(s, { type: 'setBuild', values: { TIME: 9, ENTROPY: 0.333 } });
    expect(s.shared.TIME).toBe(2);
    expect(s.shared.ENTROPY).toBe(0.35);
    expect(dispatch(s, { type: 'setBuild', values: { TIME: 2 } }).ok).toBe(false);
    s.computer.upgrades['fader:GRAVITY'] = 0;
    expect(dispatch(s, { type: 'setBuild', values: { GRAVITY: 1.5 } }).ok).toBe(false); // its fader isn't installed
  });

  it('a respec costs cycles, by how far the build moves and what the computer earns (D-027)', () => {
    const s = twoUniverses();
    s.computer.compute = new Decimal(0);
    // Nothing to pay with: refused, and the build is unchanged.
    expect(dispatch(s, { type: 'setBuild', values: { TIME: 1 } })).toEqual({ ok: false, reason: 'not enough cycles' });
    expect(s.shared.TIME).toBe(0);
    const plan = respecPlan(s, { TIME: 1 });
    expect(plan.steps).toBe(4); // 0 → 1 in steps of 0.25
    const perStep = Math.max(RESPEC_MIN_PER_STEP, cyclesPerSec(s).toNumber() * RESPEC_SECONDS_PER_STEP);
    expect(plan.cost.toNumber()).toBe(Math.ceil(4 * perStep));
    // A small tweak costs less than a big one.
    expect(respecPlan(s, { TIME: 0.25 }).cost.lt(plan.cost)).toBe(true);
    s.computer.compute = plan.cost;
    expect(dispatch(s, { type: 'setBuild', values: { TIME: 1 } }).ok).toBe(true);
    expect(s.computer.compute.toNumber()).toBe(0);
    // Loading a preset is a respec too.
    s.presets[0] = { ...s.shared, TIME: 0 };
    expect(dispatch(s, { type: 'loadPreset', slot: 0 })).toEqual({ ok: false, reason: 'not enough cycles' });
  });

  it('a recompile pauses every universe but not the CPU', () => {
    const s = twoUniverses();
    dispatch(s, { type: 'focus', universe: HW });
    hello(s).loop = 50;
    dispatch(s, { type: 'setBuild', values: { TIME: 1 } });
    expect(s.recompile).toBe(RECOMPILE_SECONDS);
    expect(cyclesPerSec(s).toNumber()).toBeCloseTo(miningRate(s), 12);
    const chars = hello(s).chars.toNumber();
    advance(s, RECOMPILE_SECONDS - 0.5);
    expect(hello(s).chars.toNumber()).toBe(chars);
    advance(s, 1);
    expect(s.recompile).toBe(0);
    expect(hello(s).chars.toNumber()).toBeGreaterThan(chars);
    expect(s.log.some((e) => e.text.startsWith('Recompiled'))).toBe(true);
  });

  it('the build acts through each universe\'s own rules, so one setting is a tradeoff (D-025)', () => {
    const s = twoUniverses();
    hello(s).loop = 3;
    (s.universes[NL]!.state as PulseState).rate = 2;
    for (const id of [HW, NL]) Object.assign(s.universes[id]!, { background: true, resident: true });
    const rateAt = (id: string, TIME: number) => {
      const was = s.shared;
      s.shared = { ...was, TIME };
      const r = outputRate(s, s.universes[id]!).toNumber();
      s.shared = was;
      return r;
    };
    // Hello, World's loop runs on its clock; Pulse's pulses take longer.
    expect(rateAt(HW, 0)).toBeGreaterThan(0);
    expect(rateAt(HW, 1)).toBeCloseTo(rateAt(HW, 0) * 2, 6);
    expect(rateAt(NL, 1)).toBeCloseTo(rateAt(NL, 0) / 2, 6);
    // No multiplier from outside: at the default build only knowledge, pipes and corruption touch output.
    expect(outputMult(s, s.universes[HW]!)).toBe(1);
  });

  it('pushing the build past a universe\'s edge makes it unstable, by its own rules', () => {
    const s = twoUniverses();
    expect(pastStableEdge(s)).toEqual([]);
    s.shared = { ...s.shared, ENTROPY: 0.9 };
    expect(pastStableEdge(s).map((p) => p.universe)).toContain(HW);
    expect(pastEdge(helloWorld.sharedEffects!.ENTROPY, 0.9)).toBeCloseTo(0.2, 9);
    expect(universeStatus(s, HW)!.health).toBe('fragile');
  });

  it('saves and loads presets; loading one recompiles', () => {
    const s = twoUniverses();
    dispatch(s, { type: 'setBuild', values: { TIME: 1, ENTROPY: 0.1 } });
    advance(s, RECOMPILE_SECONDS);
    expect(dispatch(s, { type: 'savePreset', slot: 0 }).ok).toBe(true);
    dispatch(s, { type: 'setBuild', values: { TIME: -1 } });
    advance(s, RECOMPILE_SECONDS);
    expect(dispatch(s, { type: 'loadPreset', slot: 0 }).ok).toBe(true);
    expect(s.shared.TIME).toBe(1);
    expect(s.recompile).toBe(RECOMPILE_SECONDS);
    expect(dispatch(s, { type: 'loadPreset', slot: 2 }).ok).toBe(false);
  });
});

describe('pipes and interference (brief: How universes connect)', () => {
  function piped(): GameState {
    const s = twoUniverses();
    s.computer.upgrades.shell = 1;
    s.computer.upgrades.memory = 1;
    s.parts.ram = 1;
    dispatch(s, { type: 'setBackground', universe: HW, on: true });
    dispatch(s, { type: 'setBackground', universe: NL, on: true });
    dispatch(s, { type: 'focus', universe: null });
    // A flow of a few hundred cycles/s tunes one level.
    hello(s).loop = 5000;
    (s.universes[NL]!.state as PulseState).rate = 6;
    return s;
  }

  it('need /bin/sh, and refuse self-pipes, loops and a second stdin', () => {
    const s = twoUniverses();
    expect(dispatch(s, { type: 'pipe', from: HW, to: NL }).reason).toMatch(/bin\/sh/);
    s.computer.upgrades.shell = 1;
    expect(dispatch(s, { type: 'pipe', from: HW, to: HW }).ok).toBe(false);
    expect(dispatch(s, { type: 'pipe', from: HW, to: NL }).ok).toBe(true);
    expect(dispatch(s, { type: 'pipe', from: NL, to: HW }).reason).toMatch(/loop/);
  });

  it('piped stdout stops being kept as yield and tunes a constant downstream (D-032 §3, D-043)', () => {
    const s = piped();
    const nlBefore = outputRate(s, s.universes[NL]!).toNumber();
    const hwFlow = outputRate(s, s.universes[HW]!).toNumber();
    expect(dispatch(s, { type: 'pipe', from: HW, to: NL }).ok).toBe(true);
    const pipe = s.pipes[0]!;
    expect(pipe).toMatchObject({ from: HW, to: NL, port: 'GAIN' });
    expect(pipe.grant).toBe(Math.floor(GRANT_K * Math.log10(1 + hwFlow)));
    expect(pipe.grant).toBeGreaterThan(0);
    // GAIN runs past what was bought, so Pulse makes more by its own rules.
    expect(constantValues(s, NL).GAIN).toBe(1 + pipe.grant);
    expect(outputRate(s, s.universes[NL]!).toNumber()).toBeCloseTo(nlBefore * (1 + pipe.grant), 6);
    // hello.c's yield stops growing; Pulse's still grows. Cycles come only from mining.
    const hwYield = yieldOf(s, HW);
    const nlYield = yieldOf(s, NL);
    const cycles = s.computer.totalCompute;
    const hwOut = s.universes[HW]!.totalOutput;
    advance(s, 10);
    expect(s.universes[HW]!.totalOutput.gt(hwOut)).toBe(true);
    expect(yieldOf(s, HW).eq(hwYield)).toBe(true);
    expect(yieldOf(s, NL).gt(nlYield)).toBe(true);
    const gained = s.computer.totalCompute.sub(cycles).toNumber();
    expect(gained).toBeCloseTo(cyclesPerSec(s).toNumber() * 10, 0);
    expect(cyclesPerSec(s).toNumber()).toBeCloseTo(miningRate(s), 9);
  });

  it('manual play is still kept as yield when stdout is piped', () => {
    const s = piped();
    dispatch(s, { type: 'pipe', from: HW, to: NL });
    dispatch(s, { type: 'focus', universe: HW });
    const before = yieldOf(s, HW);
    typeKeys(s, 26);
    expect(yieldOf(s, HW).gt(before)).toBe(true);
  });

  it('a crash leaks corruption downstream for a while, and the tuning stops', () => {
    const s = piped();
    dispatch(s, { type: 'pipe', from: HW, to: NL });
    expect(s.pipes[0]!.grant).toBeGreaterThan(0);
    const c = s.universes[HW]!.constants.PRINT_SPEED!;
    c.level = 10;
    c.setting = 10;
    const clean = outputMult(s, s.universes[NL]!);
    advance(s, 5, 0.5);
    expect(hello(s).crashed).toBe(true);
    expect(s.log.some((e) => e.kind === 'bug' && e.text.includes('leaked'))).toBe(true);
    const nl = s.universes[NL]!;
    expect(nl.corrupted).toBeGreaterThan(0);
    expect(nl.corrupted).toBeLessThanOrEqual(CORRUPTION_SECONDS);
    expect(outputMult(s, nl)).toBeCloseTo(clean * CORRUPTION_MULT, 9);
    // A crashed source sends nothing, so it tunes nothing.
    expect(s.pipes[0]!.grant).toBe(0);
    advance(s, CORRUPTION_SECONDS);
    expect(nl.corrupted).toBe(0);
    expect(outputMult(s, nl)).toBeCloseTo(clean, 9);
  });

  it('unpiping restores compiling, and the constant drops back to its setting', () => {
    const s = piped();
    dispatch(s, { type: 'pipe', from: HW, to: NL });
    expect(constantValues(s, NL).GAIN).toBeGreaterThan(1);
    expect(dispatch(s, { type: 'unpipe', from: HW }).ok).toBe(true);
    expect(s.pipes).toEqual([]);
    expect(constantValues(s, NL).GAIN).toBe(1);
  });
});

describe('Refactor: prestige a universe into its next version (D-019)', () => {
  it('needs the version’s complexity, then resets progress and constants', () => {
    const s = withComplexity(15);
    expect(canRefactor(s, HW)).toBe(false);
    hello(s).lines = new Decimal(2 ** 16);
    s.universes[HW]!.constants.OUTPUT_RATE = { level: 3, setting: 3 };
    expect(dispatch(s, { type: 'refactor', universe: HW }).ok).toBe(true);
    const slot = s.universes[HW]!;
    expect(slot.version).toBe(2);
    expect(slot.refactors).toBe(1);
    expect(hello(s).lines.toNumber()).toBe(0);
    expect(slot.constants.OUTPUT_RATE).toEqual({ level: 0, setting: 0 });
    expect(s.log.some((e) => e.text.includes('v1 → v2 "printf"'))).toBe(true);
  });

  it('v2 printf prints a word per keystroke; v3 also runs the loop', () => {
    const s = startedGame();
    const slot = s.universes[HW]!;
    slot.version = 2;
    slot.state = helloWorld.create(1, 2);
    typeKeys(s, 1);
    expect(hello(s).chars.toNumber()).toBe(PRINTF_CHARS);
    slot.version = 3;
    slot.state = helloWorld.create(1, 3);
    hello(s).loop = 5;
    typeKeys(s, 1);
    expect(hello(s).chars.toNumber()).toBe(PRINTF_CHARS + 5);
  });

  it('each refactor is knowledge: more output', () => {
    const s = startedGame();
    const before = outputMult(s, s.universes[HW]!);
    hello(s).lines = new Decimal(2 ** 16);
    dispatch(s, { type: 'refactor', universe: HW });
    expect(outputMult(s, s.universes[HW]!)).toBeCloseTo(before * 1.25, 9);
  });

  it('past the last version, patch refactors keep going at rising thresholds', () => {
    const s = startedGame();
    const slot = s.universes[HW]!;
    slot.version = 3;
    slot.refactors = 2;
    slot.state = helloWorld.create(1, 3);
    const t0 = refactorThreshold(s, HW);
    expect(t0).toBe(44);
    hello(s).lines = new Decimal(1e30);
    expect(dispatch(s, { type: 'refactor', universe: HW }).ok).toBe(true);
    expect(slot.version).toBe(3);
    expect(refactorThreshold(s, HW)).toBe(Math.ceil(44 * 1.25));
    expect(s.log.some((e) => e.text.includes('patch 3.1'))).toBe(true);
  });
});

describe('Reflection: God starts over, wiser', () => {
  it('needs complexity, pays insight, resets the run and moves the ideals', () => {
    const s = twoUniverses(5);
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(false);
    s.universes[HW]!.peak = REFLECT_AT;
    s.universes[NL]!.peak = 100;
    const insight = insightFor(godComplexity(s));
    expect(insight).toBeGreaterThan(0);
    expect(godComplexity(s)).toBeGreaterThanOrEqual(REFLECT_AT);
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    expect(s.meta.insight).toBe(insight);
    expect(s.counters.reflections).toBe(1);
    expect(s.universes[HW]!.unlocked).toBe(false);
    expect(s.computer.compute.toNumber()).toBe(0);
    expect(godComplexity(s)).toBe(0);
    expect(s.meta.bestComplexity).toBeGreaterThanOrEqual(REFLECT_AT + 100);
    // Every game keeps its own save (D-036): rewritten, it carries on where it was.
    expect(hello(s).lines.toNumber()).toBe(2 ** 10 - 1);
    expect(s.universes[HW]!.totalOutput.toNumber()).toBe(0);
  });

  it('meta-constants survive and change the next run', () => {
    const s = newGame(1);
    s.meta.insight = 100;
    expect(dispatch(s, { type: 'buyMeta', id: 'THINKING_SPEED' }).ok).toBe(true);
    expect(cyclesPerSec(s).toNumber()).toBe(1.5);
    expect(dispatch(s, { type: 'buyMeta', id: 'PARALLELISM' }).ok).toBe(true);
    expect(memoryTotal(s)).toBe(2);
    expect(dispatch(s, { type: 'buyMeta', id: 'FORESIGHT' }).ok).toBe(true);
    expect(s.computer.upgrades.profiler).toBe(1);
    expect(dispatch(s, { type: 'buyMeta', id: 'FORESIGHT' }).ok).toBe(false);
    expect(dispatch(s, { type: 'buyMeta', id: 'HABIT' }).ok).toBe(true);
    expect(refactorThreshold(s, HW)).toBe(Math.ceil(16 * 0.85));
    expect(dispatch(s, { type: 'buyMeta', id: 'INTUITION' }).ok).toBe(true);
    s.computer.compute = new Decimal(5);
    writeIn(s, HW);
    expect(outputMult(s, s.universes[HW]!)).toBeCloseTo(1.25, 9);
    s.meta.insight = 0;
    expect(dispatch(s, { type: 'buyMeta', id: 'HABIT' }).reason).toBe('not enough insight');
  });
});

describe('save schemas', () => {
  it('migrates a schema 1 save: background universes keep running', () => {
    const v1 = {
      format: 'gods-computer-save',
      schema: 1,
      savedAt: 10,
      game: {
        seed: 3,
        time: 100,
        computer: { compute: '500', totalCompute: '900', upgrades: { cpu: 2, compiler: 1 } },
        universes: {
          'hello-world': {
            unlocked: true,
            version: 1,
            constants: { PRINT_SPEED: { level: 1, setting: 1 } },
            background: true,
            stateVersion: 1,
            state: { bytes: '10', chars: '100', lines: '7', progress: 9, keyboard: 1, loop: 2, instability: 0, crashed: false, crashes: 0, keystrokes: 40 },
            totalOutput: '7',
          },
        },
        shared: {},
        focus: null,
        log: [],
        commits: 2,
        counters: { refactors: {}, reflections: 0 },
      },
    };
    expect(SAVE_SCHEMA).toBe(5);
    const { state } = fromSaveFile(v1);
    const slot = state.universes[HW]!;
    expect(slot.background).toBe(true);
    expect(slot.resident).toBe(true);
    expect(hello(state).version).toBe(1);
    expect(hello(state).loop).toBe(2);
    expect(state.pipes).toEqual([]);
    expect(state.meta.insight).toBe(0);
    expect(stateHash(state)).toMatch(/^[0-9a-f]{8}$/);
  });

  it('drops pipes from a hostile save that would loop', () => {
    const s = twoUniverses();
    const file = JSON.parse(JSON.stringify({ format: 'gods-computer-save', schema: 2, savedAt: 0, game: {} }));
    const { toSaveFile } = require_save();
    file.game = toSaveFile(s, 0).game;
    file.game.pipes = [
      { from: HW, to: NL },
      { from: NL, to: HW },
      { from: HW, to: HW },
    ];
    const { state } = fromSaveFile(file);
    expect(state.pipes).toEqual([{ from: HW, to: NL, port: 'GAIN', grant: 0 }]);
  });
});

import * as saveModule from '../../src/core/save.ts';
function require_save() {
  return saveModule;
}
