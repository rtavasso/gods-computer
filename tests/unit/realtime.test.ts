// Fast games (D-023): fine steps while open, inputs stamped with their time,
// pausing when the player looks away, bots, and solo runs with replays.
import { describe, expect, it } from 'vitest';
import { playInComputer } from '../../src/core/bots.ts';
import { advance, dispatch, newGame, pausesOnBlur, stepSize, TICK } from '../../src/core/engine.ts';
import { catchUp } from '../../src/core/offline.ts';
import { createRng } from '../../src/core/rng.ts';
import { fromSaveFile, toSaveFile } from '../../src/core/save.ts';
import { Solo, replay, runBot } from '../../src/core/solo.ts';
import type { GameState } from '../../src/core/state.ts';
import { helloWorld } from '../../src/universes/hello-world/sim.ts';
import { pressBot, pulse, pulseRt, useFixtures, type PulseState } from '../fixtures/universes.ts';
import { roomForAll, startedGame } from '../helpers.ts';

useFixtures();
const RT = 'pulse-rt';
const H = 1 / 120;

/** A game with both test universes written, the realtime one open. */
function rtGame(seed = 1): GameState {
  const s = startedGame(seed);
  for (const id of ['pulse', RT]) s.universes[id]!.unlocked = true;
  roomForAll(s);
  dispatch(s, { type: 'focus', universe: RT });
  return s;
}

function pulseState(s: GameState, id = RT): PulseState {
  return s.universes[id]!.state as PulseState;
}

describe('fine steps for the open universe', () => {
  it('the computer steps at the open universe’s rate, 0.1 s otherwise', () => {
    const s = rtGame();
    expect(stepSize(s)).toBeCloseTo(H, 12);
    dispatch(s, { type: 'focus', universe: 'hello-world' });
    expect(stepSize(s)).toBe(TICK);
    dispatch(s, { type: 'focus', universe: RT });
    dispatch(s, { type: 'pause', on: true });
    expect(stepSize(s)).toBe(TICK);
  });

  it('while open, a realtime universe only ever sees its own step, however the computer steps', () => {
    const s = rtGame();
    pulseState(s).rate = 1;
    advance(s, 2, TICK);
    advance(s, 0.37, 0.013);
    const p = pulseState(s);
    expect(p.minFocusedDt).toBeCloseTo(H, 12);
    expect(p.maxFocusedDt).toBeCloseTo(H, 12);
    // Time isn't lost: what wasn't simulated yet waits in lag.
    expect(p.clock + s.universes[RT]!.lag).toBeCloseTo(2.37, 9);
    expect(s.universes[RT]!.lag).toBeLessThan(H);
  });

  it('carries the part of a step that is left over', () => {
    const s = rtGame();
    advance(s, 0.013, 0.013);
    expect(pulseState(s).clock).toBeCloseTo(H, 12);
    expect(s.universes[RT]!.lag).toBeCloseTo(0.013 - H, 12);
  });

  it('in the background it takes any step, like any universe', () => {
    const s = rtGame();
    s.universes[RT]!.background = true;
    s.universes[RT]!.resident = true;
    dispatch(s, { type: 'focus', universe: 'hello-world' });
    pulseState(s).rate = 1;
    advance(s, 5, 1);
    const p = pulseState(s);
    expect(p.clock).toBeCloseTo(5, 9);
    expect(s.universes[RT]!.lag).toBe(0);
  });
});

describe('inputs stamped with their time', () => {
  it('the universe sees how long after the last step an input came', () => {
    const s = rtGame();
    advance(s, 0.013, 0.013);
    const lag = s.universes[RT]!.lag;
    dispatch(s, { type: 'universe', universe: RT, action: { type: 'press' }, at: 0.004 });
    expect(pulseState(s).lastSinceStep).toBeCloseTo(lag + 0.004, 12);
  });

  it('a stamp is clamped to one step, and junk counts as no stamp', () => {
    const s = rtGame();
    dispatch(s, { type: 'universe', universe: RT, action: { type: 'press' }, at: 5 });
    expect(pulseState(s).lastSinceStep).toBeCloseTo(H, 12);
    dispatch(s, { type: 'universe', universe: RT, action: { type: 'press' }, at: -1 });
    expect(pulseState(s).lastSinceStep).toBe(0);
    dispatch(s, { type: 'universe', universe: RT, action: { type: 'press' }, at: Number.NaN });
    expect(pulseState(s).lastSinceStep).toBe(0);
  });

  it('a 0.1 s universe gets stamps up to its tick', () => {
    const s = rtGame();
    dispatch(s, { type: 'focus', universe: 'pulse' });
    dispatch(s, { type: 'universe', universe: 'pulse', action: { type: 'press' }, at: 0.07 });
    expect(pulseState(s, 'pulse').lastSinceStep).toBeCloseTo(0.07, 12);
  });
});

describe('pausing when the player looks away', () => {
  it('a pause stops the open universe and tells it; unpausing starts it again', () => {
    const s = rtGame();
    pulseState(s).rate = 10;
    expect(pulseState(s).focusChanges).toEqual([true]);
    dispatch(s, { type: 'pause', on: true });
    expect(pulseState(s).focusChanges).toEqual([true, false]);
    const before = s.universes[RT]!.totalOutput.toNumber();
    const clock = pulseState(s).clock;
    advance(s, 3, TICK);
    expect(s.universes[RT]!.totalOutput.toNumber()).toBe(before);
    expect(pulseState(s).clock).toBe(clock);
    expect(dispatch(s, { type: 'pause', on: true })).toEqual({ ok: false, reason: 'unchanged' });
    dispatch(s, { type: 'pause', on: false });
    expect(pulseState(s).focusChanges).toEqual([true, false, true]);
    advance(s, 1, TICK);
    expect(s.universes[RT]!.totalOutput.toNumber()).toBeGreaterThan(before);
  });

  it('switching universes tells both', () => {
    const s = rtGame();
    dispatch(s, { type: 'focus', universe: 'pulse' });
    expect(pulseState(s).focusChanges).toEqual([true, false]);
    expect(pulseState(s, 'pulse').focusChanges).toEqual([true]);
  });

  it('time away counts as looking away, and the pause is restored after', () => {
    const s = rtGame();
    catchUp(s, 600);
    expect(pulseState(s).focusChanges).toEqual([true, false, true]);
    expect(s.paused).toBe(false);
  });

  it('a pause is not saved: a loaded game is never paused', () => {
    const s = rtGame();
    dispatch(s, { type: 'pause', on: true });
    const loaded = fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(s, 0)))).state;
    expect(loaded.paused).toBe(false);
  });

  it('only fast games pause when the window loses focus', () => {
    expect(pausesOnBlur(pulseRt)).toBe(true);
    expect(pausesOnBlur(pulse)).toBe(true); // it has a focus hook
    expect(pausesOnBlur(helloWorld)).toBe(false);
  });
});

describe('bots', () => {
  it('play inside the computer through the same actions the screen sends', () => {
    const s = rtGame();
    const inputs = playInComputer(s, RT, pressBot, 2, createRng(9));
    expect(inputs).toBeGreaterThan(50);
    expect(pulseState(s).presses).toBe(inputs);
    expect(s.focus).toBe(RT);
  });

  it('the same bot seed plays the same game', () => {
    const a = rtGame();
    const b = rtGame();
    playInComputer(a, RT, pressBot, 3, createRng(4));
    playInComputer(b, RT, pressBot, 3, createRng(4));
    expect(JSON.stringify(toSaveFile(a, 0))).toBe(JSON.stringify(toSaveFile(b, 0)));
  });
});

describe('one universe alone', () => {
  it('a bot run replays exactly from its seed and stamped inputs', () => {
    for (const sim of [pulse, pulseRt]) {
      const setup = { seed: 5, levels: { GAIN: 2 }, shared: { TIME: -0.5 } };
      const run = runBot(sim, setup, pressBot, 4, 3);
      expect(run.inputs.length).toBeGreaterThan(5);
      const again = replay(sim, setup, run.inputs, 4);
      expect(JSON.stringify(again.save())).toBe(JSON.stringify(run.solo.save()));
      // Every input landed where it was made.
      for (const i of run.inputs) expect(i.t).toBeLessThan(4);
    }
  });

  it('a replay survives a round trip through JSON', () => {
    const setup = { seed: 8 };
    const run = runBot(pulseRt, setup, pressBot, 2, 1);
    const inputs = JSON.parse(JSON.stringify(run.inputs));
    expect(JSON.stringify(replay(pulseRt, setup, inputs, 2).save())).toBe(JSON.stringify(run.solo.save()));
  });

  it('steps like the computer: fine steps while focused, any step when not', () => {
    const solo = new Solo(pulseRt, { seed: 1 });
    solo.act({ type: 'rate', value: 2 });
    solo.advance(1);
    expect(solo.state.maxFocusedDt).toBeCloseTo(H, 12);
    expect(solo.output.toNumber()).toBeCloseTo(2, 6);
    solo.setFocused(false);
    expect(solo.state.focusChanges).toEqual([false]);
    solo.step(5);
    expect(solo.state.clock).toBeCloseTo(6, 6);
  });

  it('saves and loads', () => {
    const solo = new Solo(pulse, { seed: 2, version: 2, levels: { GAIN: 3 } });
    solo.act({ type: 'rate', value: 1 });
    solo.advance(3);
    const back = Solo.load(pulse, JSON.parse(JSON.stringify(solo.save())));
    expect(JSON.stringify(back.save())).toBe(JSON.stringify(solo.save()));
    expect(back.slot.version).toBe(2);
    expect(Solo.load(pulse, 'garbage').slot.version).toBe(1);
  });

  it('changing version starts that version over', () => {
    const solo = new Solo(pulse, { seed: 2 });
    solo.act({ type: 'press' });
    solo.setVersion(2);
    expect(solo.state.version).toBe(2);
    expect(solo.state.presses).toBe(0);
  });

  it('Hello, World plays alone too', () => {
    const solo = new Solo(helloWorld, { seed: 1 });
    for (let i = 0; i < 40; i++) solo.actRaw({ type: 'type', count: 30 });
    solo.advance(10);
    expect(solo.output.toNumber()).toBeGreaterThan(0);
    expect(solo.actRaw({ type: 'nonsense' }).ok).toBe(false);
  });
});

describe('a fresh game', () => {
  it('starts unpaused with no lag', () => {
    const s = newGame(1);
    expect(s.paused).toBe(false);
    for (const slot of Object.values(s.universes)) expect(slot.lag).toBe(0);
  });
});
