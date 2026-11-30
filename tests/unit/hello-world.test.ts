import { describe, expect, it } from 'vitest';
import { advance, dispatch } from '../../src/core/engine.ts';
import { INSTABILITY_RATE, TARGET, UPGRADES } from '../../src/universes/hello-world/sim.ts';
import { hello, setConstant, startedGame, testsMult, typeKeys } from '../helpers.ts';

describe('Hello, World v1', () => {
  it('13 keystrokes finish one line of "Hello, World!"', () => {
    const s = startedGame();
    expect(TARGET.length).toBe(13);
    typeKeys(s, 12);
    expect(hello(s).lines.toNumber()).toBe(0);
    expect(hello(s).progress).toBe(12);
    typeKeys(s, 1);
    expect(hello(s).lines.toNumber()).toBe(1);
    expect(hello(s).progress).toBe(0);
    expect(hello(s).bytes.toNumber()).toBe(13);
  });

  it('each finished line sends OUTPUT_RATE lines to the computer, compiled into cycles', () => {
    const s = startedGame();
    const before = s.computer.compute.toNumber();
    setConstant(s, 'OUTPUT_RATE', 2); // ×4
    typeKeys(s, 13);
    expect(s.universes['hello-world']!.totalOutput.toNumber()).toBe(4);
    // compiler level 0 yields 2 cycles per line, times the test writing hello.c passed
    expect(s.computer.compute.toNumber() - before).toBeCloseTo(8 * testsMult(s), 9);
  });

  it('LINE_LENGTH shortens the line', () => {
    const s = startedGame();
    setConstant(s, 'LINE_LENGTH', 12); // "H"
    typeKeys(s, 5);
    expect(hello(s).lines.toNumber()).toBe(5);
  });

  it('keyboard upgrade costs bytes and adds a character per keystroke', () => {
    const s = startedGame();
    typeKeys(s, 9);
    let r = dispatch(s, { type: 'universe', universe: 'hello-world', action: { type: 'buy', upgrade: 'keyboard' } });
    expect(r.ok).toBe(false);
    typeKeys(s, 1);
    r = dispatch(s, { type: 'universe', universe: 'hello-world', action: { type: 'buy', upgrade: 'keyboard' } });
    expect(r.ok).toBe(true);
    expect(hello(s).bytes.toNumber()).toBe(0);
    expect(UPGRADES.keyboard.cost(1).toNumber()).toBe(15);
    typeKeys(s, 1);
    expect(hello(s).chars.toNumber()).toBe(12);
  });

  it('PRINT_SPEED multiplies keystrokes and the loop', () => {
    const s = startedGame();
    setConstant(s, 'PRINT_SPEED', 2); // 3
    typeKeys(s, 1);
    expect(hello(s).chars.toNumber()).toBe(3);
    hello(s).loop = 2;
    advance(s, 10);
    expect(hello(s).chars.toNumber()).toBeCloseTo(3 + 2 * 3 * 10, 6);
  });

  it('the loop only runs while open, or in the background once earned', () => {
    const s = startedGame();
    hello(s).loop = 1;
    dispatch(s, { type: 'focus', universe: null });
    advance(s, 20);
    expect(hello(s).chars.toNumber()).toBe(0);
    s.universes['hello-world']!.background = true;
    s.universes['hello-world']!.resident = true;
    advance(s, 20);
    expect(hello(s).chars.toNumber()).toBeCloseTo(20, 6);
  });

  it('past the stable range it segfaults at a predictable time', () => {
    const s = startedGame();
    hello(s).loop = 1;
    setConstant(s, 'PRINT_SPEED', 6); // 7: one point past the edge
    const crashAt = 100 / INSTABILITY_RATE; // 20 s
    advance(s, crashAt - 0.5);
    expect(hello(s).crashed).toBe(false);
    expect(hello(s).instability).toBeCloseTo(100 - 0.5 * INSTABILITY_RATE, 6);
    advance(s, 1);
    expect(hello(s).crashed).toBe(true);
    // ran exactly until the crash: 7 chars/s for 20 s
    expect(hello(s).chars.toNumber()).toBeCloseTo(7 * crashAt, 6);
    expect(s.log.some((e) => e.kind === 'bug')).toBe(true);
    // crashed: typing does nothing, output stops
    const chars = hello(s).chars.toNumber();
    typeKeys(s, 5);
    advance(s, 5);
    expect(hello(s).chars.toNumber()).toBe(chars);
    const r = dispatch(s, { type: 'universe', universe: 'hello-world', action: { type: 'restart' } });
    expect(r.ok).toBe(true);
    expect(hello(s).crashed).toBe(false);
    expect(hello(s).instability).toBe(0);
  });

  it('instability drains inside the stable range', () => {
    const s = startedGame();
    hello(s).instability = 50;
    advance(s, 1);
    expect(hello(s).instability).toBeCloseTo(30, 6);
    advance(s, 10);
    expect(hello(s).instability).toBe(0);
  });

  it('rejects malformed actions', () => {
    const s = startedGame();
    for (const bad of [null, 5, {}, { type: 'type' }, { type: 'type', count: 'x' }, { type: 'buy', upgrade: 'rocket' }]) {
      expect(dispatch(s, { type: 'universe', universe: 'hello-world', action: bad }).ok).toBe(false);
    }
    // keystroke count is clamped
    dispatch(s, { type: 'universe', universe: 'hello-world', action: { type: 'type', count: 1e9 } });
    expect(hello(s).keystrokes).toBe(30);
  });
});
