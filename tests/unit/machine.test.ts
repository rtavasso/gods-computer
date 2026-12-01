// The machine's own subsystems: the CLOCK key and the generator tiers
// (src/core/machine.ts, src/core/engine/machine.ts). Threads add FLOPS,
// processes spawn threads, cores fork processes (D-042). Threads are open
// from the start, processes after ten threads, cores at God's complexity.
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { cpuRate } from '../../src/core/computer.ts';
import {
  advance,
  clockCycles,
  cpuFlops,
  cyclesPerSec,
  dispatch,
  flops,
  miningPerFlop,
  newGame,
  parseAction,
  tierLocked,
  tierPrice,
} from '../../src/core/engine.ts';
import { TIERS, integrateTiers, tierById, tierCost } from '../../src/core/machine.ts';
import { REFLECT_AT } from '../../src/core/meta.ts';
import { fromSaveFile, toSaveFile } from '../../src/core/save.ts';
import type { GameState } from '../../src/core/state.ts';
import { clone, startedGame } from '../helpers.ts';

const HW = 'hello-world';
const threads = tierById('threads')!;
const processes = tierById('processes')!;
const cores = tierById('cores')!;

/** A computer with nothing written, so every FLOP mines. */
function bare(tiers: Partial<Record<'threads' | 'processes' | 'cores', number>>): GameState {
  const s = newGame(7);
  for (const [id, n] of Object.entries(tiers)) s.computer.tiers[id] = { bought: n, amount: n };
  return s;
}

function rel(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
}

describe('the generator tiers', () => {
  it('each tier makes the one below it: processes spawn threads, cores fork processes', () => {
    const s = bare({ processes: 1, cores: 1 });
    advance(s, 10);
    // One core forks 0.05 processes a second; one process spawns 0.1 threads a second.
    expect(s.computer.tiers.processes!.amount).toBeCloseTo(1 + 0.05 * 10, 9);
    expect(s.computer.tiers.threads!.amount).toBeCloseTo(0.1 * 10 + (0.1 * 0.05 * 100) / 2, 9);
    expect(s.computer.tiers.cores!.amount).toBe(1);
    expect(s.computer.tiers.processes!.bought).toBe(1);
  });

  it('threads add FLOPS to the CPU’s, and with nothing running every FLOP mines', () => {
    const s = bare({ threads: 5 });
    const cpu = cpuFlops(s);
    expect(flops(s)).toBeCloseTo(cpu + 5 * threads.rate, 9);
    expect(cyclesPerSec(s).toNumber()).toBeCloseTo((cpu + 5 * threads.rate) * miningPerFlop(s), 9);
    advance(s, 4);
    expect(s.computer.compute.toNumber()).toBeCloseTo((cpu + 5 * threads.rate) * miningPerFlop(s) * 4, 6);
    expect(s.computer.totalCompute.toNumber()).toBeCloseTo(s.computer.compute.toNumber(), 9);
  });

  it('one big step makes what many small ones do (the closed form)', () => {
    const a = bare({ threads: 3, processes: 2, cores: 1 });
    const b = clone(a);
    advance(a, 60, 60);
    advance(b, 60, 0.05);
    expect(rel(a.computer.compute.toNumber(), b.computer.compute.toNumber())).toBeLessThan(1e-9);
    for (const t of TIERS) expect(rel(a.computer.tiers[t.id]!.amount, b.computer.tiers[t.id]!.amount)).toBeLessThan(1e-9);
  });

  it('the closed form matches the tiers stepped by hand, a millisecond at a time', () => {
    const r = { r2: 0.1, r3: 0.05 };
    let t = 3;
    let p = 2;
    const c = 1;
    let threadSeconds = 0;
    const h = 0.001;
    for (let i = 0; i < 20_000; i++) {
      // Midpoint stepping, accurate to the step squared.
      const pm = p + (r.r3 * c * h) / 2;
      const tm = t + (r.r2 * (p + pm)) / 2 * (h / 2);
      threadSeconds += tm * h;
      t += r.r2 * pm * h;
      p += r.r3 * c * h;
    }
    const made = integrateTiers(20, r, { t0: 3, p0: 2, c: 1 });
    expect(rel(made.processes, p - 2)).toBeLessThan(1e-9);
    expect(rel(made.threads, t - 3)).toBeLessThan(1e-6);
    expect(rel(made.threadSeconds, threadSeconds)).toBeLessThan(1e-6);
  });

  it('nothing runs until a tier is bought, and nothing breaks with none', () => {
    const s = newGame(7);
    advance(s, 30);
    expect(s.computer.tiers).toEqual({});
  });
});

describe('buying a tier', () => {
  it('threads are open from the start, processes after ten threads, cores at God’s complexity', () => {
    const s = newGame(7);
    s.computer.compute = new Decimal(1e12);
    expect(tierLocked(s, threads)).toBeNull();
    expect(tierLocked(s, processes)).toBe('needs 10 threads first');
    expect(dispatch(s, { type: 'buyTier', id: 'processes' })).toEqual({ ok: false, reason: 'needs 10 threads first' });
    for (let i = 0; i < 10; i++) expect(dispatch(s, { type: 'buyTier', id: 'threads' }).ok).toBe(true);
    expect(s.computer.tiers.threads).toEqual({ bought: 10, amount: 10 });
    expect(tierLocked(s, processes)).toBeNull();
    const at = (cores.opens as { complexity: number }).complexity;
    expect(tierLocked(s, cores)).toBe(`needs complexity ${at}`);
    const g = startedGame();
    g.universes[HW]!.peak = at;
    expect(tierLocked(g, cores)).toBeNull();
  });

  it('costs cycles, dearer each time; a short purse says so and changes nothing', () => {
    const s = newGame(7);
    s.computer.compute = new Decimal(tierCost(threads, 0) + tierCost(threads, 1) - 1);
    expect(tierPrice(s, threads).toNumber()).toBe(tierCost(threads, 0));
    expect(dispatch(s, { type: 'buyTier', id: 'threads' }).ok).toBe(true);
    expect(tierPrice(s, threads).toNumber()).toBe(tierCost(threads, 1));
    expect(s.computer.compute.toNumber()).toBe(tierCost(threads, 1) - 1);
    const r = dispatch(s, { type: 'buyTier', id: 'threads' });
    expect(r.ok).toBe(false);
    expect(s.computer.tiers.threads).toEqual({ bought: 1, amount: 1 });
    expect(dispatch(s, { type: 'buyTier', id: 'nope' })).toEqual({ ok: false, reason: 'unknown tier' });
  });

  it('a bought one adds to those the tier above made', () => {
    const s = newGame(7);
    s.computer.compute = new Decimal(1e12);
    s.computer.tiers.threads = { bought: 0, amount: 2.5 };
    dispatch(s, { type: 'buyTier', id: 'threads' });
    expect(s.computer.tiers.threads).toEqual({ bought: 1, amount: 3.5 });
  });
});

describe('the CLOCK key', () => {
  it('ticks a second of the CPU’s FLOPS, mined, by hand, and never less than one cycle', () => {
    const s = newGame(7);
    s.computer.upgrades.cpu = 0;
    expect(clockCycles(s)).toBe(Math.max(1, cpuFlops(s) * miningPerFlop(s)));
    const before = s.computer.compute.toNumber();
    expect(dispatch(s, { type: 'clock' }).ok).toBe(true);
    expect(s.computer.compute.toNumber()).toBeCloseTo(before + Math.max(1, cpuFlops(s) * miningPerFlop(s)), 9);
    s.computer.upgrades.cpu = 12;
    expect(clockCycles(s)).toBeCloseTo(cpuRate(12) * miningPerFlop(s), 9);
    expect(clockCycles(s)).toBeGreaterThan(cpuRate(0));
    // Threads add FLOPS but not to CLOCK: it is the CPU's own second.
    s.computer.tiers.threads = { bought: 50, amount: 50 };
    expect(clockCycles(s)).toBeCloseTo(cpuRate(12) * miningPerFlop(s), 9);
  });

  it('counts presses over every run, and a hundred pass a test', () => {
    const s = startedGame();
    for (let i = 0; i < 99; i++) dispatch(s, { type: 'clock' });
    expect(s.counters.clocks).toBe(99);
    expect(s.meta.tests).not.toContain('test:clock:100');
    dispatch(s, { type: 'clock' });
    expect(s.meta.tests).toContain('test:clock:100');
  });

  it('parses from untrusted input', () => {
    expect(parseAction({ type: 'clock' })).toEqual({ type: 'clock' });
    expect(parseAction({ type: 'buyTier', id: 'threads' })).toEqual({ type: 'buyTier', id: 'threads' });
    expect(parseAction({ type: 'buyTier', id: 4 })).toBeNull();
  });
});

describe('saves and Reflection', () => {
  it('a save keeps the tiers and the CLOCK count', () => {
    const s = bare({ threads: 4, processes: 1 });
    s.computer.tiers.threads!.amount = 6.25;
    s.counters.clocks = 31;
    const back = clone(s);
    expect(back.computer.tiers).toEqual({ threads: { bought: 4, amount: 6.25 }, processes: { bought: 1, amount: 1 } });
    expect(back.counters.clocks).toBe(31);
  });

  it('a save from before the machine loads with no tiers and no presses', () => {
    const file = toSaveFile(newGame(3), 0) as unknown as { game: { computer: Record<string, unknown>; counters: Record<string, unknown> } };
    delete file.game.computer.tiers;
    delete file.game.counters.clocks;
    const { state } = fromSaveFile(JSON.parse(JSON.stringify(file)));
    expect(state.computer.tiers).toEqual({});
    expect(state.counters.clocks).toBe(0);
  });

  it('a bad save can’t make a tier run fewer than were bought, or go negative', () => {
    const file = toSaveFile(bare({ threads: 3 }), 0) as unknown as { game: { computer: { tiers: Record<string, unknown> } } };
    file.game.computer.tiers = { threads: { bought: 3, amount: -5 }, cores: { bought: 'x', amount: 2 }, bogus: { bought: 1, amount: 1 } };
    const { state } = fromSaveFile(JSON.parse(JSON.stringify(file)));
    expect(state.computer.tiers).toEqual({ threads: { bought: 3, amount: 3 }, cores: { bought: 0, amount: 2 } });
  });

  it('a Reflection clears the tiers with the rest of the computer, and keeps the presses', () => {
    const s = startedGame();
    s.computer.tiers = { threads: { bought: 3, amount: 9 } };
    s.counters.clocks = 12;
    s.universes[HW]!.peak = REFLECT_AT;
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    expect(s.computer.tiers).toEqual({});
    expect(s.counters.clocks).toBe(12);
  });
});
