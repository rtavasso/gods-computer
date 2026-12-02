// The loop after the opening (D-053, src/opening/sim.ts): generators throw
// Grain; a pressing condenser folds Rings into Liquid without losing any, and
// spending takes Rings before Liquid and gives change; seeds cost more each
// time; a garden's milestones pay the field; universes after the first have a
// price and come in two sizes.
import { describe, expect, it } from 'vitest';
import * as N from '../../src/opening/numbers.ts';
import { OPENING_SAMPLES } from '../../src/opening/samples.ts';
import {
  FREE,
  GRAIN,
  HELD,
  LIQUID,
  RINGS,
  buy,
  buyPress,
  canPress,
  catchUp,
  cost,
  createSim,
  fold,
  genBoost,
  machineR,
  milestones,
  patchWorth,
  paySeed,
  priceLabel,
  reach,
  reachCap,
  recipes,
  recount,
  room,
  seedCost,
  spend,
  step,
  universe,
  upgrade,
  upgradeCost,
  type Machine,
  type Sim,
} from '../../src/opening/sim.ts';

const CX = N.WORLD_W / 2;
const CY = N.WORLD_H / 2;

function machine(sim: Sim, kind: Machine['kind'], x: number, y: number): Machine {
  const m: Machine = { id: sim.nextId++, kind, x, y, level: 0, need: 1, got: 1, acc: 0, fill: 0, inflight: 0, order: 0, press: false, pressAcc: 0, glow: false };
  sim.machines.push(m);
  return m;
}

/** Fill a condenser's patch with Rings, slot by slot. */
function fillPatch(sim: Sim, c: Machine): void {
  const r = reach(c);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > r || d < N.CORE_R) continue;
      const i = (c.y + dy) * sim.w + c.x + dx;
      sim.state[i] = HELD;
      sim.tex[i] = RINGS;
      sim.owner[i] = c.id;
    }
  recount(sim);
}

function count(sim: Sim, tex: number): number {
  let n = 0;
  for (let i = 0; i < sim.state.length; i++) if (sim.state[i] === HELD && sim.tex[i] === tex) n++;
  return n;
}

describe('tiers', () => {
  it('a generator throws Grain', () => {
    const sim = createSim(5);
    machine(sim, 'gen', CX, CY);
    for (let k = 0; k < 200; k++) step(sim);
    let free = 0;
    for (let i = 0; i < sim.state.length; i++)
      if (sim.state[i] === FREE) {
        free++;
        expect(sim.tex[i]).toBe(GRAIN);
      }
    expect(free).toBeGreaterThan(0);
  });

  it('a fold turns five outer Rings and one inner Ring into one Liquid worth six, losing nothing', () => {
    const sim = createSim(5);
    const c = machine(sim, 'cond', CX, CY);
    fillPatch(sim, c);
    const before = sim.held;
    expect(room(sim, c)).toBe(0);
    expect(fold(sim, c, true)).toBe(true);
    expect(sim.held).toBe(before);
    expect(count(sim, LIQUID)).toBe(1);
    expect(room(sim, c)).toBe(N.LIQUID_WORTH - 1);
    expect(sim.motes.filter((m) => m.kind === 'fold')).toHaveLength(N.LIQUID_WORTH - 1);
    recount(sim);
    expect(sim.held).toBe(before);
  });

  it('a pressing condenser goes on taking structure once full', () => {
    const sim = createSim(5);
    const c = machine(sim, 'cond', CX, CY);
    machine(sim, 'gen', CX + 6, CY + 4);
    fillPatch(sim, c);
    const full = sim.held;
    for (let k = 0; k < 60 * 30; k++) step(sim);
    // without PRESS it stays at what its reach holds
    expect(patchWorth(sim, c)).toBe(full);
    c.press = true;
    for (let k = 0; k < 60 * 30; k++) step(sim);
    expect(patchWorth(sim, c)).toBeGreaterThan(full + 50);
    expect(count(sim, LIQUID)).toBeGreaterThan(10);
  });

  it('spends Rings before Liquid, and a Liquid cell spent for less gives its change back as Rings', () => {
    const sim = createSim(5);
    const c = machine(sim, 'cond', CX, CY);
    fillPatch(sim, c);
    for (let k = 0; k < 40; k++) fold(sim, c, false);
    const liquid = count(sim, LIQUID);
    const rings = count(sim, RINGS);
    const held = sim.held;
    expect(held).toBe(liquid * N.LIQUID_WORTH + rings);
    // all the Rings and two more: the third tier's first cell is broken for change
    expect(spend(sim, rings + 2, CX, CY - 40, -1)).toBe(true);
    expect(sim.held).toBe(held - rings - 2);
    expect(count(sim, LIQUID)).toBe(liquid - 1);
    expect(count(sim, RINGS)).toBe(N.LIQUID_WORTH - 2);
    recount(sim);
    expect(sim.held).toBe(held - rings - 2);
  });

  it('time away fills a pressing condenser past its reach, Liquid from the core out, up to six times what Rings would hold', () => {
    const sim = createSim(5);
    const c = machine(sim, 'cond', CX, CY);
    machine(sim, 'gen', CX + 6, CY + 4);
    fillPatch(sim, c);
    const full = sim.held;
    c.press = true;
    catchUp(sim, 300);
    expect(sim.held).toBeGreaterThan(full * 2);
    expect(sim.held).toBeLessThan(full * N.LIQUID_WORTH);
    // the innermost slot is Liquid, the rim is Rings
    expect(sim.tex[(CY) * sim.w + CX + N.CORE_R]).toBe(LIQUID);
    const r = reach(c);
    expect(sim.tex[CY * sim.w + CX + r]).toBe(RINGS);
    const held = sim.held;
    recount(sim);
    expect(sim.held).toBe(held);
    catchUp(sim, 3600);
    expect(sim.held).toBe(full * N.LIQUID_WORTH);
  });

  it('PRESS is on offer only once tier 2 is open, once per condenser', () => {
    const sim = createSim(5);
    const c = machine(sim, 'cond', CX, CY);
    fillPatch(sim, c);
    expect(canPress(sim, c)).toBe(false);
    sim.unlocked.tier2 = true;
    expect(canPress(sim, c)).toBe(true);
    expect(buyPress(sim, c.id)).toBe(true);
    expect(c.press).toBe(true);
    expect(canPress(sim, c)).toBe(false);
    expect(sim.bought.press).toBe(1);
  });
});

describe('seeds', () => {
  it('each costs more than the last, paid from the field', () => {
    const sim = createSim(5);
    const c = machine(sim, 'cond', CX, CY);
    fillPatch(sim, c);
    const u = machine(sim, 'universe', CX + 100, CY);
    const first = seedCost(sim);
    expect(first).toBe(N.SEED_COST);
    const held = sim.held;
    expect(paySeed(sim, u)).toBe(true);
    expect(sim.held).toBe(held - first);
    expect(seedCost(sim)).toBe(Math.round(N.SEED_COST * N.SEED_GROWTH));
  });

  it('cannot be paid for with too little', () => {
    const sim = createSim(5);
    const u = machine(sim, 'universe', CX, CY);
    expect(paySeed(sim, u)).toBe(false);
    expect(sim.bought.seeds).toBe(0);
  });
});

describe("a garden's milestones", () => {
  it('a quarter makes its universe glow: generators near it throw twice as fast', () => {
    const sim = createSim(5);
    const u = machine(sim, 'universe', CX, CY);
    const near = machine(sim, 'gen', CX + N.GLOW_R - 2, CY);
    const far = machine(sim, 'gen', CX + N.GLOW_R + 30, CY);
    u.order = N.MILESTONE_GLOW - 0.01;
    milestones(sim);
    expect(u.glow).toBe(false);
    u.order = N.MILESTONE_GLOW;
    milestones(sim);
    expect(u.glow).toBe(true);
    expect(sim.news).toEqual([{ kind: 'glow', id: u.id }]);
    expect(genBoost(sim, near)).toBe(N.GLOW_GEN);
    expect(genBoost(sim, far)).toBe(1);
  });

  it('a half opens tier 2, three quarters a longer reach, full the large universe, each once', () => {
    const sim = createSim(5);
    const u = machine(sim, 'universe', CX, CY);
    u.order = 1;
    expect(reachCap(sim)).toBe(N.MAX_REACH);
    expect(recipes(sim)).not.toContain('large');
    milestones(sim);
    milestones(sim);
    expect(sim.unlocked).toEqual({ tier2: true, reach96: true, large: true });
    expect(sim.news.map((n) => n.kind)).toEqual(['glow', 'tier2', 'reach', 'large']);
    expect(reachCap(sim)).toBe(N.MAX_REACH_2);
    expect(recipes(sim)).toContain('large');
  });

  it('a condenser can be raised past 64 only once a garden is three quarters grown', () => {
    const sim = createSim(5);
    const c = machine(sim, 'cond', CX, CY);
    c.level = Math.floor((N.MAX_REACH - N.REACH_BASE) / N.REACH_UP);
    fillPatch(sim, c);
    // a long-pressed patch: Liquid throughout
    for (let i = 0; i < sim.state.length; i++) if (sim.state[i] === HELD) sim.tex[i] = LIQUID;
    recount(sim);
    expect(sim.held).toBeGreaterThan(upgradeCost(c));
    expect(upgrade(sim, c.id)).toBe(false);
    sim.unlocked.reach96 = true;
    expect(upgrade(sim, c.id)).toBe(true);
    expect(reach(c)).toBeGreaterThan(N.MAX_REACH);
  });
});

describe('universes by size', () => {
  const built = OPENING_SAMPLES.find((s) => s.id === 'ordered')?.build();

  it('after the first, a small universe costs a price and takes only that', () => {
    expect(built).toBeDefined();
    if (!built) return;
    const sim = built.sim;
    expect(priceLabel(sim, 'universe')).toBe(String(N.SMALL_COST));
    sim.seen.more = true;
    expect(recipes(sim)).toContain('universe');
    // give the field enough
    const c = machine(sim, 'cond', 80, 300);
    c.level = 8;
    fillPatch(sim, c);
    expect(sim.free + sim.held).toBeGreaterThan(N.SMALL_COST);
    const before = sim.free + sim.held;
    const u = buy(sim, 'universe', 420, 300);
    expect(u).not.toBeNull();
    expect(sim.funnel).toBeNull();
    expect(sim.free + sim.held).toBe(before - N.SMALL_COST);
    expect(sim.bought.universe).toBe(2);
    expect(cost(sim, 'universe')).toBe(Math.round(N.SMALL_COST * N.UNIVERSE_GROWTH));
    for (let k = 0; k < 60 * 6; k++) step(sim);
    expect(u && u.got >= u.need).toBe(true);
    expect(universe(sim)?.id).not.toBe(u?.id);
  });

  it('a large universe is wider and costs more', () => {
    const sim = createSim(5);
    machine(sim, 'universe', 60, 60);
    sim.unlocked.large = true;
    const c = machine(sim, 'cond', CX, CY);
    c.level = 12;
    fillPatch(sim, c);
    for (let k = 0; k < 400; k++) fold(sim, c, false);
    expect(sim.held).toBeGreaterThan(N.LARGE_COST);
    expect(cost(sim, 'large')).toBe(N.LARGE_COST);
    const L = buy(sim, 'large', 420, 80);
    expect(L?.kind).toBe('large');
    expect(machineR('large')).toBeGreaterThan(machineR('universe'));
    expect(sim.wall[80 * sim.w + 420 + N.LARGE_R - 1]).toBe(1);
    expect(cost(sim, 'large')).toBe(Math.round(N.LARGE_COST * N.UNIVERSE_GROWTH));
  });
});
