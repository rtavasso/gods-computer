// The idle layer for the beta (D-032): materials on cables, parts built from
// them, pipes that tune constants.
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { OFFLINE_CAP_SECONDS, RECOMPILE_SECONDS } from '../../src/core/computer.ts';
import {
  GRANT_K,
  advance,
  constantCost,
  constantValues,
  cyclesPerSec,
  dispatch,
  grantValue,
  materialOf,
  memoryTotal,
  offlineCap,
  outputMult,
  parseAction,
  partCap,
  partCost,
  pipeFlow,
  pipeLimit,
  recompileSeconds,
  respecPlan,
  routeOf,
  visibleParts,
  miningPerFlop,
} from '../../src/core/engine.ts';
import { COMPLEXITY_POINTS } from '../../src/core/engine.ts';
import { PARTS, clockMult, partById } from '../../src/core/parts.ts';
import { REFLECT_AT } from '../../src/core/meta.ts';
import { SAVE_SCHEMA, fromSaveFile, toSaveFile } from '../../src/core/save.ts';
import type { GameState } from '../../src/core/state.ts';
import { pulse, useFixtures, type PulseState } from '../fixtures/universes.ts';
import { earnAll, grow, hello, roomForAll, startedGame, testsMult, typeKeys, writeIn } from '../helpers.ts';

useFixtures();
const HW = 'hello-world';
const P = 'pulse';

/** hello.c and Pulse written, both idling, plenty of cycles. */
function bay(): GameState {
  const s = earnAll(startedGame());
  hello(s).lines = new Decimal(2 ** 10 - 1);
  grow(s, HW, 2);
  advance(s, 0.1);
  s.computer.compute = new Decimal(1e12);
  expect(writeIn(s, P).ok).toBe(true);
  roomForAll(s);
  s.parts.ram = 1;
  dispatch(s, { type: 'setBackground', universe: HW, on: true });
  dispatch(s, { type: 'setBackground', universe: P, on: true });
  dispatch(s, { type: 'focus', universe: null });
  hello(s).loop = 5000;
  pulseState(s).rate = 6;
  return s;
}

function pulseState(s: GameState): PulseState {
  return s.universes[P]!.state as PulseState;
}

describe('cables: where each universe’s output goes (D-032 §1)', () => {
  it('opens with mkdir /bin, an install; until then hello.c just compiles', () => {
    const s = startedGame();
    expect(routeOf(s, HW)).toBe('compiler');
    expect(dispatch(s, { type: 'route', universe: HW, to: 'bin' }).reason).toMatch(/mkdir \/bin/);
    s.computer.upgrades.bin = 1;
    expect(dispatch(s, { type: 'route', universe: HW, to: 'bin' }).ok).toBe(true);
  });

  it('the bin keeps output as material instead of cycles', () => {
    const s = bay();
    const withHello = cyclesPerSec(s).toNumber();
    expect(dispatch(s, { type: 'route', universe: HW, to: 'bin' }).ok).toBe(true);
    expect(routeOf(s, HW)).toBe('bin');
    expect(cyclesPerSec(s).toNumber()).toBeLessThan(withHello);
    const lines = s.universes[HW]!.totalOutput;
    const cycles = s.computer.totalCompute;
    advance(s, 10);
    const made = s.universes[HW]!.totalOutput.sub(lines);
    expect(made.gt(0)).toBe(true);
    expect(materialOf(s, HW).toNumber()).toBeCloseTo(made.toNumber(), 6);
    // Only the CPU and Pulse earned cycles.
    expect(s.computer.totalCompute.sub(cycles).toNumber()).toBeCloseTo(cyclesPerSec(s).toNumber() * 10, 0);
    expect(dispatch(s, { type: 'route', universe: HW, to: 'bin' }).reason).toBe('unchanged');
    expect(dispatch(s, { type: 'route', universe: HW, to: 'compiler' }).ok).toBe(true);
    expect(cyclesPerSec(s).toNumber()).toBeCloseTo(withHello, 6);
  });

  it('output from playing follows the cable too', () => {
    const s = bay();
    dispatch(s, { type: 'focus', universe: HW });
    dispatch(s, { type: 'route', universe: HW, to: 'bin' });
    const cycles = s.computer.compute;
    typeKeys(s, 26);
    expect(materialOf(s, HW).gt(0)).toBe(true);
    expect(s.computer.compute.eq(cycles)).toBe(true);
  });

  it('a pipe takes the cable out of the bin, and the bin takes it off the pipe', () => {
    const s = bay();
    s.computer.upgrades.shell = 1;
    dispatch(s, { type: 'route', universe: HW, to: 'bin' });
    dispatch(s, { type: 'pipe', from: HW, to: P });
    expect(routeOf(s, HW)).toBe('pipe');
    expect(s.bins).toEqual([]);
    dispatch(s, { type: 'route', universe: HW, to: 'bin' });
    expect(s.pipes).toEqual([]);
    expect(routeOf(s, HW)).toBe('bin');
  });
});

describe('parts: the computer built from what the universes make (D-032 §2)', () => {
  it('a part shows once the case is open and its universe is written', () => {
    const s = startedGame();
    expect(visibleParts(s)).toEqual([]);
    expect(dispatch(s, { type: 'buyPart', id: 'toolchain' }).reason).toBe('open the case first');
    s.computer.upgrades.workbench = 1;
    expect(visibleParts(s).map((p) => p.id)).toEqual(['toolchain']);
    s.universes['strata']!.unlocked = true;
    expect(visibleParts(s).map((p) => p.id)).toEqual(['toolchain', 'ram']);
  });

  it('costs cycles and its universe’s own material', () => {
    const s = bay();
    const def = partById('toolchain')!;
    const { cycles, material } = partCost(s, def, 0);
    expect(cycles.toNumber()).toBe(def.cost(0).toNumber());
    expect(material.toNumber()).toBe(def.material(0).toNumber());
    expect(dispatch(s, { type: 'buyPart', id: 'toolchain' }).reason).toBe('not enough lines');
    s.materials[HW] = material;
    const before = s.computer.compute;
    expect(dispatch(s, { type: 'buyPart', id: 'toolchain' }).ok).toBe(true);
    expect(s.parts.toolchain).toBe(1);
    expect(materialOf(s, HW).toNumber()).toBe(0);
    expect(before.sub(s.computer.compute).toNumber()).toBe(cycles.toNumber());
  });

  it('can only go as high as its universe has grown this run', () => {
    const s = bay();
    const def = partById('toolchain')!;
    const slot = s.universes[HW]!;
    slot.peak = 0;
    expect(partCap(s, def)).toBe(1);
    slot.peak = COMPLEXITY_POINTS[0] / 2;
    expect(partCap(s, def)).toBe(1 + Math.floor((def.maxLevel - 1) / 2));
    slot.peak = COMPLEXITY_POINTS[0];
    expect(partCap(s, def)).toBe(def.maxLevel);
    slot.peak = 0;
    s.parts.toolchain = 1;
    s.materials[HW] = new Decimal(1e30);
    expect(dispatch(s, { type: 'buyPart', id: 'toolchain' }).reason).toMatch(/grow more/);
    expect(dispatch(s, { type: 'buyPart', id: 'clock' }).reason).toMatch(/write/);
  });

  it('Toolchain: constants cost fewer cycles', () => {
    const s = bay();
    const gain = pulse.constants[0]!;
    const full = constantCost(s, gain, 3);
    s.parts.toolchain = 2;
    expect(constantCost(s, gain, 3).toNumber()).toBe(Math.floor(full.toNumber() * 0.85 ** 2));
    // Room for the level to run (D-042).
    roomForAll(s, 1000);
    const before = s.computer.compute;
    expect(dispatch(s, { type: 'buyConstant', universe: P, constant: 'GAIN' }).ok).toBe(true);
    expect(before.sub(s.computer.compute).toNumber()).toBe(constantCost(s, gain, 0).toNumber());
  });

  it('Clock: every cycle is multiplied', () => {
    const s = bay();
    const mined = miningPerFlop(s);
    const all = cyclesPerSec(s).toNumber();
    s.parts.clock = 5;
    expect(clockMult(5)).toBeGreaterThan(2);
    expect(miningPerFlop(s)).toBeCloseTo(mined * clockMult(5), 9);
    expect(cyclesPerSec(s).toNumber()).toBeCloseTo(all * clockMult(5), 6);
  });

  it('RAM: one more universe in the background per level, and memory is 1 before it', () => {
    const s = startedGame();
    expect(memoryTotal(s)).toBe(1);
    s.parts.ram = 3;
    expect(memoryTotal(s)).toBe(4);
  });

  it('Cooling: recompiles cost less and finish sooner', () => {
    const s = bay();
    const plan = respecPlan(s, { TIME: 1 });
    s.parts.cooling = 2;
    expect(recompileSeconds(s)).toBeCloseTo(RECOMPILE_SECONDS * 0.64, 9);
    // Both are rounded up to whole cycles, so they can differ by one.
    expect(Math.abs(respecPlan(s, { TIME: 1 }).cost.toNumber() - plan.cost.toNumber() * 0.64)).toBeLessThanOrEqual(1);
    expect(dispatch(s, { type: 'setBuild', values: { TIME: 1 } }).ok).toBe(true);
    expect(s.recompile).toBeCloseTo(RECOMPILE_SECONDS * 0.64, 9);
  });

  it('Scheduler: time away counts for longer, and unopened universes run faster', () => {
    const s = bay();
    expect(offlineCap(s)).toBe(OFFLINE_CAP_SECONDS);
    const bg = outputMult(s, s.universes[P]!);
    s.parts.scheduler = 3;
    expect(offlineCap(s)).toBe(14 * 3600);
    expect(outputMult(s, s.universes[P]!)).toBeCloseTo(bg * 1.3, 9);
    dispatch(s, { type: 'focus', universe: P });
    expect(outputMult(s, s.universes[P]!)).toBeCloseTo(bg, 9);
  });

  it('every part names a universe on the ladder, and a real effect at each level', () => {
    for (const p of PARTS) {
      expect(p.effect(0)).not.toBe(p.effect(1));
      expect(p.cost(1).gt(p.cost(0))).toBe(true);
    }
  });
});

describe('pipes tune constants (D-032 §3)', () => {
  function piped(): GameState {
    const s = bay();
    s.computer.upgrades.shell = 1;
    return s;
  }

  it('tune the port the player picks, more with a stronger flow and a better Bus', () => {
    const s = piped();
    expect(dispatch(s, { type: 'pipe', from: HW, to: P, port: 'NOPE' }).reason).toMatch(/no constant/);
    expect(dispatch(s, { type: 'pipe', from: HW, to: P, port: 'GAIN' }).ok).toBe(true);
    const g1 = s.pipes[0]!.grant;
    expect(g1).toBeGreaterThan(0);
    s.parts.bus = 4;
    advance(s, 0.1);
    expect(s.pipes[0]!.grant).toBeGreaterThanOrEqual(g1 * 2);
    hello(s).loop *= 1000;
    advance(s, 0.1);
    expect(s.pipes[0]!.grant).toBeGreaterThan(g1 * 2);
  });

  it('never tune past the constant’s maximum, and can push it past its stable range', () => {
    const s = piped();
    s.parts.bus = 10;
    hello(s).loop = 1e12;
    dispatch(s, { type: 'pipe', from: HW, to: P });
    advance(s, 0.1);
    expect(s.pipes[0]!.grant).toBeGreaterThan(10);
    expect(constantValues(s, P).GAIN).toBe(pulse.constants[0]!.value(10));
  });

  it('the Bus sets how many pipes can run at once', () => {
    const s = piped();
    s.universes['strata']!.unlocked = true;
    expect(pipeLimit(s)).toBe(1);
    expect(dispatch(s, { type: 'pipe', from: HW, to: P }).ok).toBe(true);
    expect(dispatch(s, { type: 'pipe', from: P, to: 'strata' }).reason).toMatch(/Bus/);
    // Re-pointing an existing pipe is fine.
    expect(dispatch(s, { type: 'pipe', from: HW, to: 'strata', port: 'REACH' }).ok).toBe(true);
    s.parts.bus = 1;
    expect(dispatch(s, { type: 'pipe', from: P, to: HW }).ok).toBe(true);
  });

  it('tell the target when its constant changes, as any edit does', () => {
    const s = piped();
    const seen: number[] = [];
    const sim = pulse as typeof pulse & { onConstantChange?: unknown };
    const hook = sim.onConstantChange;
    sim.onConstantChange = (_st: PulseState, _id: string, value: number) => void seen.push(value);
    try {
      dispatch(s, { type: 'pipe', from: HW, to: P });
      expect(seen).toEqual([1 + s.pipes[0]!.grant]);
      dispatch(s, { type: 'unpipe', from: HW });
      expect(seen.at(-1)).toBe(1);
    } finally {
      sim.onConstantChange = hook as typeof sim.onConstantChange;
    }
  });

  it('a grant doesn’t flap on a boundary', () => {
    const s = piped();
    dispatch(s, { type: 'pipe', from: HW, to: P });
    const pipe = s.pipes[0]!;
    // Set hello.c's loop so the flow tunes exactly `v` levels (its flow is proportional to the loop).
    const tuneTo = (v: number) => {
      for (let i = 0; i < 4; i++) {
        const want = 10 ** (v / GRANT_K) - 1;
        hello(s).loop = Math.max(1, Math.round(hello(s).loop * (want / pipeFlow(s, pipe))));
      }
      expect(grantValue(s, pipeFlow(s, pipe))).toBeCloseTo(v, 1);
      advance(s, 0.1);
    };
    tuneTo(3.05);
    expect(pipe.grant).toBe(3);
    tuneTo(2.95);
    expect(pipe.grant).toBe(3);
    tuneTo(2.8);
    expect(pipe.grant).toBe(2);
    tuneTo(2.95);
    expect(pipe.grant).toBe(2);
  });

  it('hold their tuning through a recompile', () => {
    const s = piped();
    dispatch(s, { type: 'pipe', from: HW, to: P });
    const g = s.pipes[0]!.grant;
    dispatch(s, { type: 'setBuild', values: { TIME: -1 } });
    advance(s, 1);
    expect(s.pipes[0]!.grant).toBe(g);
  });
});

describe('Reflection and saves', () => {
  it('Reflection resets materials, parts, bins and pipes', () => {
    const s = bay();
    dispatch(s, { type: 'route', universe: HW, to: 'bin' });
    s.materials[HW] = new Decimal(500);
    s.parts.toolchain = 2;
    s.universes[HW]!.peak = REFLECT_AT;
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    expect(s.bins).toEqual([]);
    expect(s.materials).toEqual({});
    expect(s.parts).toEqual({});
    expect(s.pipes).toEqual([]);
  });

  it('round-trips materials, parts, bins and tuned pipes', () => {
    const s = bay();
    s.computer.upgrades.shell = 1;
    dispatch(s, { type: 'pipe', from: HW, to: P });
    dispatch(s, { type: 'route', universe: P, to: 'bin' });
    s.materials[P] = new Decimal('1.5e40');
    s.parts.toolchain = 3;
    s.parts.ram = 2;
    const { state } = fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(s, 0))));
    expect(state.pipes).toEqual(s.pipes);
    expect(state.bins).toEqual([P]);
    expect(materialOf(state, P).eq(new Decimal('1.5e40'))).toBe(true);
    expect(state.parts).toEqual({ toolchain: 3, ram: 2 });
  });

  it('migrates a schema 2 save: RAM keeps its level as a part; pipes get a port', () => {
    const s = bay();
    const file = JSON.parse(JSON.stringify(toSaveFile(s, 0)));
    file.schema = 2;
    delete file.game.parts;
    delete file.game.materials;
    delete file.game.bins;
    file.game.computer.upgrades.ram = 2;
    file.game.pipes = [{ from: HW, to: P }];
    expect(SAVE_SCHEMA).toBe(5);
    const { state } = fromSaveFile(file);
    expect(state.parts.ram).toBe(2);
    expect(state.computer.upgrades.ram).toBeUndefined();
    expect(state.pipes).toEqual([{ from: HW, to: P, port: 'GAIN', grant: 0 }]);
    expect(state.bins).toEqual([]);
  });

  it('drops a bin or part a hostile save can’t have', () => {
    const s = bay();
    const file = JSON.parse(JSON.stringify(toSaveFile(s, 0)));
    file.game.bins = ['strata', HW, HW, 7];
    file.game.parts = { toolchain: 999, nope: 3, clock: -2 };
    file.game.materials = { [HW]: '-50', [P]: 'garbage' };
    const { state } = fromSaveFile(file);
    expect(state.bins).toEqual([HW]);
    expect(state.parts).toEqual({ toolchain: partById('toolchain')!.maxLevel });
    expect(state.materials).toEqual({});
  });

  it('parses the new actions and refuses bad ones', () => {
    expect(parseAction({ type: 'route', universe: HW, to: 'bin' })).toEqual({ type: 'route', universe: HW, to: 'bin' });
    expect(parseAction({ type: 'route', universe: HW, to: 'moon' })).toBeNull();
    expect(parseAction({ type: 'buyPart', id: 'clock' })).toEqual({ type: 'buyPart', id: 'clock' });
    expect(parseAction({ type: 'pipe', from: HW, to: P, port: 'GAIN' })).toEqual({ type: 'pipe', from: HW, to: P, port: 'GAIN' });
    expect(parseAction({ type: 'pipe', from: HW, to: P, port: 3 })).toBeNull();
  });
});
