// Tickworld's own acceptance checks (the contract file checks what every
// universe shares). Numbers come from the spec's first-playable list; the
// rules behind them are in docs/universes/tickworld.md.
import { describe, expect, it } from 'vitest';
import { Solo, replay, runBot } from '../../src/core/solo.ts';
import { ITEMS, levelFor } from '../../src/universes/tickworld/data.sim.ts';
import type { TwState } from '../../src/universes/tickworld/rules.sim.ts';
import { tickworld } from '../../src/universes/tickworld/sim.ts';
import { COVE, N, SPAWN, blocked, findPath, idx, reachable } from '../../src/universes/tickworld/world.sim.ts';

const WOODCUTTING = 4;
const bot = (id: string) => tickworld.bots!.find((b) => b.id === id)!;
const wc = (s: TwState) => s.xp[WOODCUTTING]!;
const lvl = (s: TwState, i: number) => levelFor(s.xp[i]!, 30);
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
const saved = (s: Solo) => JSON.stringify(tickworld.save(s.state as TwState));

describe('tickworld', () => {
  it('check 1: a seed and its tick-stamped clicks give the same world after 2 hours', () => {
    const run = runBot(tickworld, { seed: 7 }, bot('plan'), 2 * 3600, 7);
    expect(run.inputs.length).toBeGreaterThan(200);
    expect((run.solo.state as TwState).quest).toBeGreaterThanOrEqual(4);
    const again = replay(tickworld, { seed: 7 }, run.inputs, 2 * 3600);
    expect(saved(again)).toBe(saved(run.solo));
    // The same clicks stamped part-way through their ticks, as fingers land.
    const stamped = run.inputs.map((input, k) => ({ ...input, t: input.t + 0.013 * (k % 7) }));
    const a = replay(tickworld, { seed: 7 }, stamped, 2 * 3600);
    const b = replay(tickworld, { seed: 7 }, stamped, 2 * 3600);
    expect(hash(saved(a))).toBe(hash(saved(b)));
    expect(saved(a)).toBe(saved(b));
    // A different seed is a different world.
    expect(hash(saved(replay(tickworld, { seed: 8 }, run.inputs, 2 * 3600)))).not.toBe(hash(saved(run.solo)));
  }, 60_000);

  it('check 2: the AFK rate model is within 2% of playing it out (chop pine and bank)', () => {
    const compare = (hours: number, seeds: number) => {
      let played = 0;
      let modelled = 0;
      for (let seed = 1; seed <= seeds; seed++) {
        played += wc(runBot(tickworld, { seed }, bot('afk-chop'), hours * 3600, seed).solo.state as TwState);
        const m = new Solo(tickworld, { seed });
        m.act({ t: 'afk', task: { k: 'gather', res: 'pine', mode: 'bank' } }, 0);
        m.focused = false;
        for (let k = 0; k < hours * 60; k++) m.step(60);
        modelled += wc(m.state as TwState);
      }
      return modelled / played;
    };
    // Averaged over seeds: one run of the real thing swings a few percent on luck alone.
    expect(Math.abs(compare(1, 8) - 1)).toBeLessThan(0.02);
    expect(Math.abs(compare(8, 3) - 1)).toBeLessThan(0.02);
  }, 120_000);

  it('check 3: the plan bot finishes the quest and kills the Brinewyrm inside 3 hours on 20 seeds', () => {
    const slow: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const run = runBot(tickworld, { seed }, bot('plan'), 3 * 3600, seed, (solo) => ((solo.state as TwState).kills.wyrm ?? 0) > 0);
      const s = run.solo.state as TwState;
      if (s.quest < 4 || !s.kills.wyrm) slow.push(`seed ${seed}: quest ${s.quest}, levels ${s.xp.map((x) => levelFor(x, 30)).join('/')}`);
    }
    expect(slow).toEqual([]);
  }, 180_000);

  it('check 4: a woodcutter at XP_RATE ×1 reaches level 10 in 8–15 minutes and 30 in 2–4 hours', () => {
    for (let seed = 1; seed <= 4; seed++) {
      let at10 = -1;
      const run = runBot(tickworld, { seed }, bot('woodcutter'), 4.5 * 3600, seed, (solo) => {
        const s = solo.state as TwState;
        if (at10 < 0 && lvl(s, WOODCUTTING) >= 10) at10 = solo.time;
        return lvl(s, WOODCUTTING) >= 30;
      });
      expect(at10 / 60, `seed ${seed} level 10`).toBeGreaterThanOrEqual(8);
      expect(at10 / 60, `seed ${seed} level 10`).toBeLessThanOrEqual(15);
      expect(lvl(run.solo.state as TwState, WOODCUTTING), `seed ${seed}`).toBe(30);
      expect(run.solo.time / 3600, `seed ${seed} level 30`).toBeGreaterThanOrEqual(2);
      expect(run.solo.time / 3600, `seed ${seed} level 30`).toBeLessThanOrEqual(4);
    }
  }, 120_000);

  it('check 5: striking on the beat earns at least 1.4× the XP of clicking when things finish', () => {
    let afk = 0;
    let tick = 0;
    for (let seed = 1; seed <= 3; seed++) {
      afk += wc(runBot(tickworld, { seed }, bot('afk-chop'), 3600, seed).solo.state as TwState);
      tick += wc(runBot(tickworld, { seed }, bot('tick-chop'), 3600, seed).solo.state as TwState);
    }
    expect(tick / afk).toBeGreaterThanOrEqual(1.4);
  }, 60_000);

  it('check 6: every walkable tile can be reached from spawn, and a path takes under 2 ms', () => {
    const before = reachable(SPAWN.x, SPAWN.y, false);
    const after = reachable(SPAWN.x, SPAWN.y, true);
    const stranded: string[] = [];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (!blocked(x, y, true) && !after[idx(x, y)]) stranded.push(`${x},${y}`);
        // Before the beacon, only the tide cove is shut off.
        if (!blocked(x, y, false) && !before[idx(x, y)] && !COVE.has(idx(x, y))) stranded.push(`${x},${y} (fog)`);
      }
    }
    expect(stranded).toEqual([]);
    // Path queries between far-apart walkable tiles.
    const open: [number, number][] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (after[idx(x, y)]) open.push([x, y]);
    let seed = 12345;
    const pick = () => open[(seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) % open.length]!;
    const times: number[] = [];
    for (let k = 0; k < 400; k++) {
      const [ax, ay] = pick();
      const [bx, by] = pick();
      const t0 = performance.now();
      const p = findPath(ax, ay, { x: bx, y: by, reach: 0 }, true);
      times.push(performance.now() - t0);
      expect(p).not.toBeNull();
    }
    times.sort((a, b) => a - b);
    // The 95th percentile, so a GC pause on a busy CI machine can't fail it.
    expect(times[Math.floor(times.length * 0.95)]!).toBeLessThan(2);
  });

  it('check 8: a long save stays under 50 KB, and a stuffed one too', () => {
    const run = runBot(tickworld, { seed: 3 }, bot('plan'), 3 * 3600, 3);
    expect(saved(run.solo).length).toBeLessThan(50_000);
    // Worst case: the biggest pack, full of different things, and a bank of everything.
    const s = tickworld.create(1, 1);
    const items = Object.keys(ITEMS);
    s.inv = Array.from({ length: 112 }, (_, i) => ({ id: items[i % items.length]!, n: 1_000_000 + i }));
    for (const id of items) s.bank[id] = 123_456_789;
    expect(JSON.stringify(tickworld.save(s)).length).toBeLessThan(50_000);
  }, 60_000);
});
