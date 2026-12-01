import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { COMPUTER_UPGRADES } from '../../src/core/computer.ts';
import { helloWorld } from '../../src/universes/hello-world/sim.ts';
import { advance, cyclesPerSec, dispatch, newGame, outputRate, parseAction, yieldOf } from '../../src/core/engine.ts';
import { hello, setConstant, startedGame, testsMult, typeKeys, withFlops } from '../helpers.ts';
import { tierFlops } from '../../src/core/compute.ts';

describe('the computer', () => {
  it('boots with nothing written and its one FLOP mines 1 cycle/s', () => {
    const s = newGame(1);
    expect(s.universes['hello-world']!.unlocked).toBe(false);
    advance(s, 10);
    expect(s.computer.compute.toNumber()).toBeCloseTo(10, 9);
    expect(cyclesPerSec(s).toNumber()).toBe(1);
  });

  it('writing hello.c waits for its FLOPS, costs no cycles, and opens it (D-042)', () => {
    const s = newGame(1);
    advance(s, 5);
    expect(dispatch(s, { type: 'write', universe: 'hello-world' }).ok).toBe(false);
    withFlops(s, tierFlops(0));
    expect(dispatch(s, { type: 'write', universe: 'hello-world' }).ok).toBe(true);
    expect(s.focus).toBe('hello-world');
    expect(s.computer.compute.toNumber()).toBeCloseTo(5, 6);
    expect(s.log.filter((e) => e.kind === 'commit').at(-1)!.text).toMatch(/\] add hello\.c/);
    // Its first test passes at once (D-036), and says so.
    expect(s.meta.tests).toContain('test:writes:hello-world');
    expect(s.log.some((e) => /^PASS {2}writes hello\.c {2}\(\d+ of \d+ tests passing/.test(e.text))).toBe(true);
  });

  it('CPU upgrades raise the idle rate and cost cycles', () => {
    const s = newGame(1);
    const cpu = COMPUTER_UPGRADES.find((u) => u.id === 'cpu')!;
    s.computer.compute = cpu.cost(0);
    expect(dispatch(s, { type: 'buyUpgrade', id: 'cpu' }).ok).toBe(true);
    expect(s.computer.compute.toNumber()).toBe(0);
    expect(cyclesPerSec(s).toNumber()).toBe(2);
    expect(dispatch(s, { type: 'buyUpgrade', id: 'cpu' }).ok).toBe(false);
  });

  it('buying a constant raises its level and setting; it can be dialled back down', () => {
    const s = startedGame();
    s.computer.compute = new Decimal(1e6);
    // Each level set asks 10% more FLOPS while it runs: no room, no sale.
    expect(dispatch(s, { type: 'buyConstant', universe: 'hello-world', constant: 'PRINT_SPEED' }).ok).toBe(false);
    withFlops(s, tierFlops(0) * 1.2);
    expect(dispatch(s, { type: 'buyConstant', universe: 'hello-world', constant: 'PRINT_SPEED' }).ok).toBe(true);
    expect(dispatch(s, { type: 'buyConstant', universe: 'hello-world', constant: 'PRINT_SPEED' }).ok).toBe(true);
    const c = s.universes['hello-world']!.constants.PRINT_SPEED!;
    expect(c).toEqual({ level: 2, setting: 2 });
    expect(dispatch(s, { type: 'setConstant', universe: 'hello-world', constant: 'PRINT_SPEED', setting: 0 }).ok).toBe(true);
    expect(c.setting).toBe(0);
    expect(dispatch(s, { type: 'setConstant', universe: 'hello-world', constant: 'PRINT_SPEED', setting: 3 }).ok).toBe(false);
    expect(s.log.filter((e) => e.kind === 'commit').length).toBe(4);
  });

  it('background running is free once memory is added, and switches off (D-037)', () => {
    const s = startedGame();
    s.computer.compute = new Decimal(50);
    expect(dispatch(s, { type: 'setBackground', universe: 'hello-world', on: true }).ok).toBe(false);
    s.computer.upgrades.memory = 1;
    expect(dispatch(s, { type: 'setBackground', universe: 'hello-world', on: true }).ok).toBe(true);
    expect(s.computer.compute.toNumber()).toBe(50);
    expect(dispatch(s, { type: 'setBackground', universe: 'hello-world', on: true }).ok).toBe(false);
    expect(dispatch(s, { type: 'setBackground', universe: 'hello-world', on: false }).ok).toBe(true);
    expect(s.universes['hello-world']!.background).toBe(false);
  });

  it('cannot act in a universe that is not written', () => {
    const s = newGame(1);
    s.computer.compute = new Decimal(1e9);
    expect(dispatch(s, { type: 'buyConstant', universe: 'hello-world', constant: 'PRINT_SPEED' }).ok).toBe(false);
    expect(dispatch(s, { type: 'focus', universe: 'hello-world' }).ok).toBe(false);
    expect(dispatch(s, { type: 'universe', universe: 'hello-world', action: { type: 'type', count: 1 } }).ok).toBe(false);
  });

  it('cycles per second is what spare FLOPS mine; a running universe sends up yield instead (D-043)', () => {
    const s = startedGame();
    hello(s).loop = 13; // 13 chars/s → 1 line/s of yield; hello.c holds every FLOP, so none mine
    expect(cyclesPerSec(s).toNumber()).toBe(0);
    expect(outputRate(s, s.universes['hello-world']!).toNumber()).toBeCloseTo(1, 9);
    dispatch(s, { type: 'focus', universe: null });
    // Closed, it holds nothing: all 200 FLOPS mine.
    expect(cyclesPerSec(s).toNumber()).toBeCloseTo(tierFlops(0) * testsMult(s), 9);
  });

  it('a scenario: type, upgrade, earn', () => {
    const s = startedGame();
    typeKeys(s, 26); // 2 lines → 2 yield
    expect(yieldOf(s, 'hello-world').toNumber()).toBeCloseTo(2, 9);
    setConstant(s, 'OUTPUT_RATE', 1);
    typeKeys(s, 13);
    expect(yieldOf(s, 'hello-world').toNumber()).toBeCloseTo(4, 9);
  });

  it('parseAction accepts valid actions and rejects junk', () => {
    expect(parseAction({ type: 'buyUpgrade', id: 'cpu' })).toEqual({ type: 'buyUpgrade', id: 'cpu' });
    expect(parseAction({ type: 'focus', universe: null })).toEqual({ type: 'focus', universe: null });
    expect(parseAction({ type: 'setConstant', universe: 'hello-world', constant: 'X', setting: NaN })).toBeNull();
    expect(parseAction({ type: 'nuke' })).toBeNull();
    expect(parseAction('buy')).toBeNull();
  });
});
