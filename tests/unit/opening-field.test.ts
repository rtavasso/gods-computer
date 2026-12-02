// The opening's field (src/opening/sim.ts; script draft 4, D-052): free
// structure wears from its edges, more of it lasts longer, a condenser holds
// only within its reach, spending takes free structure before held, and the
// first universe takes everything while the machines stay.
import { describe, expect, it } from 'vitest';
import * as N from '../../src/opening/numbers.ts';
import { createView } from '../../src/opening/render.ts';
import { OPENING_SAMPLES } from '../../src/opening/samples.ts';
import {
  EMPTY,
  FREE,
  GRAIN,
  HELD,
  addCell,
  buy,
  catchUp,
  createSim,
  press,
  rand,
  reach,
  release,
  room,
  spend,
  step,
  universe,
  type Machine,
  type Sim,
} from '../../src/opening/sim.ts';

const CX = N.WORLD_W / 2;
const CY = N.WORLD_H / 2;

/** An Eden blob of n free cells grown from the middle. */
function blob(sim: Sim, n: number, cx = CX, cy = CY): void {
  addCell(sim, cx, cy, GRAIN);
  const front: [number, number][] = [[cx, cy]];
  let count = 1;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  const mine = new Set<number>([cy * sim.w + cx]);
  for (let tries = 0; count < n && tries < n * 60; tries++) {
    const p = front[Math.floor(rand(sim) * front.length)] ?? [cx, cy];
    const d = dirs[Math.floor(rand(sim) * 4)] ?? dirs[0];
    const x = p[0] + d[0];
    const y = p[1] + d[1];
    const i = y * sim.w + x;
    if (addCell(sim, x, y, GRAIN)) {
      count++;
      mine.add(i);
      front.push([x, y]);
    } else if (!mine.has(i) && x >= 0 && y >= 0 && x < sim.w && y < sim.h && sim.state[i]) {
      // grow on through structure that was already there
      mine.add(i);
      front.push([x, y]);
    }
  }
}

function lifetime(n: number, seed: number): number {
  const sim = createSim(seed);
  blob(sim, n);
  let t = 0;
  while (sim.free > 0 && t < 120) {
    step(sim);
    t += N.DT;
  }
  return t;
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** A built condenser, placed by hand (no purchase). */
function condenser(sim: Sim, x: number, y: number): Machine {
  const m: Machine = { id: sim.nextId++, kind: 'cond', x, y, level: 0, need: 1, got: 1, acc: 0, fill: 0, inflight: 0, order: 0, press: false, pressAcc: 0, glow: false };
  sim.machines.push(m);
  return m;
}

describe('erosion', () => {
  it('takes free cells only from edges', () => {
    const sim = createSim(3);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) addCell(sim, CX + x, CY + y, GRAIN);
    for (let k = 0; k < 10; k++) {
      const before = sim.state.slice();
      step(sim);
      for (let i = 0; i < before.length; i++) {
        if (before[i] !== FREE || sim.state[i] !== EMPTY) continue;
        const open = !before[i - 1] || !before[i + 1] || !before[i - sim.w] || !before[i + sim.w];
        expect(open).toBe(true);
      }
    }
    // the middle of the square is still there after half a second
    expect(sim.state[(CY + 6) * sim.w + CX + 6]).toBe(FREE);
  });

  it('lets more structure last longer: a speck about 2 s, 800 cells 15 to 20 s', () => {
    const speck = mean([1, 2, 3, 4, 5, 6, 7, 8].map((s) => lifetime(4, s)));
    const small = mean([1, 2, 3, 4].map((s) => lifetime(100, s)));
    const big = mean([1, 2, 3, 4].map((s) => lifetime(800, s)));
    expect(speck).toBeGreaterThan(1);
    expect(speck).toBeLessThan(3.5);
    expect(small).toBeGreaterThan(speck);
    expect(big).toBeGreaterThan(small);
    expect(big).toBeGreaterThanOrEqual(14);
    expect(big).toBeLessThanOrEqual(21);
  });

  it('never touches held structure', () => {
    const sim = createSim(4);
    const c = condenser(sim, CX, CY);
    press(sim, CX + 4, CY);
    for (let k = 0; k < 20; k++) step(sim);
    release(sim);
    const held = sim.held;
    expect(held).toBeGreaterThan(0);
    for (let k = 0; k < 200; k++) step(sim);
    expect(sim.held).toBe(held);
    expect(reach(c)).toBe(N.REACH_BASE);
  });
});

describe('the hand', () => {
  it('grows by holding and by clicking', () => {
    const sim = createSim(5);
    press(sim, CX, CY);
    expect(sim.free).toBeGreaterThanOrEqual(N.CLICK_BURST);
    for (let k = 0; k < 20; k++) step(sim);
    release(sim);
    expect(sim.free).toBeGreaterThan(50);
    expect(sim.seen.loose).toBe(true);
  });
});

describe('a condenser', () => {
  it('holds only within its reach', () => {
    const sim = createSim(6);
    const c = condenser(sim, CX, CY);
    blob(sim, 400, CX + 20, CY);
    for (let k = 0; k < 200; k++) step(sim);
    expect(sim.held).toBeGreaterThan(50);
    const r = reach(c);
    for (let i = 0; i < sim.state.length; i++) {
      if (sim.state[i] !== HELD) continue;
      const x = i % sim.w;
      const y = Math.floor(i / sim.w);
      expect(Math.hypot(x - c.x, y - c.y)).toBeLessThanOrEqual(r + 1e-9);
    }
  });

  it('holds hand-grown structure inside its reach and not outside', () => {
    const sim = createSim(7);
    condenser(sim, CX, CY);
    expect(addCell(sim, CX + 5, CY, GRAIN)).toBe(true);
    expect(sim.state[CY * sim.w + CX + 5]).toBe(HELD);
    expect(addCell(sim, CX + 40, CY, GRAIN)).toBe(true);
    expect(sim.state[CY * sim.w + CX + 40]).toBe(FREE);
  });

  it('stops pulling when its patch is full', () => {
    const sim = createSim(8);
    const c = condenser(sim, CX, CY);
    const cap = room(sim, c);
    for (let k = 0; k < 20; k++) {
      blob(sim, 300, CX + 18, CY + 4);
      for (let j = 0; j < 100; j++) step(sim);
    }
    expect(sim.held).toBe(cap);
    expect(room(sim, c)).toBe(0);
  });
});

describe('spending', () => {
  it('takes free structure first, then held', () => {
    const sim = createSim(9);
    const c = condenser(sim, CX, CY);
    for (let k = 0; k < 60; k++) addCell(sim, CX + 3 + (k % 6), CY - 3 + Math.floor(k / 6), GRAIN);
    expect(sim.held).toBe(60);
    for (let k = 0; k < 40; k++) addCell(sim, CX + 60 + (k % 8), CY + Math.floor(k / 8), GRAIN);
    expect(sim.free).toBe(40);
    expect(spend(sim, 30, CX + 60, CY, -1)).toBe(true);
    expect(sim.free).toBe(10);
    expect(sim.held).toBe(60);
    expect(spend(sim, 25, CX + 60, CY, -1)).toBe(true);
    expect(sim.free).toBe(0);
    expect(sim.held).toBe(45);
    expect(spend(sim, 1000, CX, CY, -1)).toBe(false);
    expect(reach(c)).toBe(N.REACH_BASE);
  });

  it('builds a machine as its cells arrive, and prices rise', () => {
    const sim = createSim(10);
    blob(sim, 300);
    sim.seen.recipes = true;
    const g = buy(sim, 'gen', CX - 40, CY);
    expect(g).not.toBeNull();
    if (!g) return;
    expect(g.got).toBe(0);
    expect(sim.free).toBe(300 - N.GEN_COST);
    for (let k = 0; k < 60; k++) step(sim);
    expect(g.got).toBe(g.need);
    expect(sim.seen.condenser).toBe(true);
    expect(sim.bought.gen).toBe(1);
  });
});

describe('the first universe', () => {
  it('takes all free and held structure; the machines stay', () => {
    const sim = createSim(11);
    const c = condenser(sim, CX - 60, CY);
    for (let k = 0; k < 300; k++) addCell(sim, CX - 60 + (k % 20) - 10, CY + Math.floor(k / 20) - 8, GRAIN);
    blob(sim, 1700, CX + 40, CY);
    step(sim);
    expect(sim.seen.prompt).toBe(true);
    expect(sim.held).toBeGreaterThan(0);
    const u = buy(sim, 'universe', CX + 40, CY - 80);
    expect(u).not.toBeNull();
    for (let k = 0; k < 120; k++) step(sim);
    expect(sim.free + sim.held).toBe(0);
    const v = universe(sim);
    expect(v && v.got >= v.need).toBe(true);
    expect(sim.machines).toContain(c);
  });
});

describe('time away', () => {
  it('wears loose structure away and fills condensers fed by generators', () => {
    const sample = OPENING_SAMPLES.find((s) => s.id === 'condenser');
    expect(sample).toBeDefined();
    if (!sample) return;
    const { sim } = sample.build();
    const before = sim.held;
    catchUp(sim, 3600);
    expect(sim.free).toBe(0);
    expect(sim.held).toBeGreaterThan(before);
    for (const m of sim.machines) if (m.kind === 'cond') expect(room(sim, m)).toBe(0);
  });
});

describe('samples and the view', () => {
  it.each(OPENING_SAMPLES.map((s) => s.id))('%s builds by playing', (id) => {
    const s = OPENING_SAMPLES.find((x) => x.id === id);
    expect(() => s?.build()).not.toThrow();
  });

  it('draws 2 CSS pixels a field pixel on phones and 3 on desktops, never past the world', () => {
    expect(createView(360, 760).scale).toBe(3);
    expect(createView(1366, 820).scale).toBe(4);
    expect(createView(1920, 1080).scale).toBe(6);
    const big = createView(2560, 1440);
    expect(big.bw).toBeLessThanOrEqual(N.WORLD_W);
    expect(big.bh).toBeLessThanOrEqual(N.WORLD_H);
  });
});
