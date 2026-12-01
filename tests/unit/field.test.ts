// The noise field's rules (src/field/sim.ts; D-046, D-047): clicks, entropy,
// local paying, generators, upgrades, universes, saves and samples.
import { describe, expect, it } from 'vitest';
import { GAMES, GLOW, HALF_LIFE, PAY_RADIUS, SEED, SIZE, STEP, UNIVERSE, WEAVER } from '../../src/field/numbers.ts';
import { fmt, fmtRate } from '../../src/field/format.ts';
import { FIELD_SAMPLES } from '../../src/field/samples.ts';
import { loadField, saveField } from '../../src/field/save.ts';
import { newBurnIn } from '../../src/burnin/run.ts';
import {
  advance,
  baseOf,
  cloneField,
  createField,
  type Field,
  found,
  genPrice,
  glowCap,
  glowRate,
  heldTotal,
  nearSum,
  spendable,
  storedTotal,
  capacity,
  index,
  kernel,
  localSum,
  makingPerSec,
  place,
  quoteFound,
  quotePlace,
  raise,
  reachMilestone,
  runsOnItsOwn,
  universeAt,
  raiseAmount,
  step,
  total,
  upgrade,
} from '../../src/field/sim.ts';

const C = SIZE / 2;

function raised(times: number, x = C, y = C): Field {
  const f = createField();
  for (let i = 0; i < times; i++) raise(f, x, y);
  return f;
}

describe('kernels', () => {
  it('sum to 1 and are symmetric', () => {
    for (const r of [0, 1, 2, 5]) {
      const k = kernel(r);
      expect(k.reduce((s, t) => s + t.w, 0)).toBeCloseTo(1, 12);
      for (const t of k) expect(k.some((o) => o.dx === -t.dx && o.dy === -t.dy && Math.abs(o.w - t.w) < 1e-15)).toBe(true);
    }
  });
});

describe('a click', () => {
  it('raises exactly its amount, centred where it lands', () => {
    const f = raised(1);
    expect(total(f)).toBeCloseTo(raiseAmount(f), 10);
    const centre = f.cells[index(C, C)];
    expect(centre).toBeGreaterThan(f.cells[index(C + 2, C)]!);
    expect(f.cells[index(C + 5, C)]).toBe(0);
    expect(f.stats.clicks).toBe(1);
  });

  it('loses what falls off the edge', () => {
    const f = raised(1, 0, 0);
    expect(total(f)).toBeLessThan(raiseAmount(f));
    expect(total(f)).toBeGreaterThan(0);
  });

  it('does nothing outside the field', () => {
    const f = createField();
    expect(raise(f, -1, 3).ok).toBe(false);
    expect(total(f)).toBe(0);
  });
});

describe('entropy', () => {
  it('halves loose structure every half-life', () => {
    const f = raised(10);
    const before = total(f);
    advance(f, HALF_LIFE, STEP);
    expect(total(f) / before).toBeCloseTo(0.5, 6);
  });

  it('spreads structure without losing any to the spreading', () => {
    const f = raised(10);
    const peak = f.cells[index(C, C)];
    const before = total(f);
    advance(f, 5, STEP);
    expect(total(f)).toBeCloseTo(before * 0.5 ** (5 / HALF_LIFE), 8);
    expect(f.cells[index(C, C)]).toBeLessThan(peak! * 0.5 ** (5 / HALF_LIFE));
    expect(f.cells[index(C + 6, C)]).toBeGreaterThan(0);
  });

  it('never makes a cell negative, even in huge steps', () => {
    const f = raised(5);
    step(f, 1000);
    for (const c of f.cells) expect(c).toBeGreaterThanOrEqual(0);
  });
});

describe('placing generators', () => {
  it('needs enough structure near the spot, not just on the field', () => {
    const f = raised(5, 5, 5);
    expect(total(f)).toBeGreaterThan(genPrice(f, 'seed'));
    const far = quotePlace(f, 'seed', 50, 50);
    expect(far.ok).toBe(false);
    expect(far.reason).toBe('Not enough structure here.');
    expect(quotePlace(f, 'seed', 5, 5).ok).toBe(true);
  });

  it('pays from the cells within reach of the spot and leaves the rest', () => {
    const f = raised(5, 10, 10);
    for (let i = 0; i < 5; i++) raise(f, 40, 40);
    const farBefore = localSum(f, 40, 40);
    const nearBefore = localSum(f, 10, 10);
    const price = genPrice(f, 'seed');
    expect(place(f, 'seed', 10, 10).ok).toBe(true);
    expect(localSum(f, 10, 10)).toBeCloseTo(nearBefore - price, 8);
    expect(localSum(f, 40, 40)).toBeCloseTo(farBefore, 10);
    expect(f.gens).toHaveLength(1);
    expect(genPrice(f, 'seed')).toBeCloseTo(price * SEED.growth, 10);
  });

  it('one thing to a cell', () => {
    const f = raised(20);
    expect(place(f, 'seed', C, C).ok).toBe(true);
    const q = quotePlace(f, 'seed', C, C);
    expect(q.ok).toBe(false);
    expect(q.reason).toBe('Something already stands here.');
  });

  it('a seed settles its surroundings near 1.44 times its rate times the half-life', () => {
    const f = raised(5);
    place(f, 'seed', C, C);
    advance(f, HALF_LIFE * 20, 0.5);
    expect(makingPerSec(f)).toBe(SEED.rate);
    expect(total(f) / (SEED.rate * HALF_LIFE * 1.4427)).toBeGreaterThan(0.97);
    expect(total(f) / (SEED.rate * HALF_LIFE * 1.4427)).toBeLessThan(1.01);
  });

  it('weavers open after enough seeds and grow the seeds in reach', () => {
    const f = raised(400);
    for (let i = 0; i < WEAVER.opensAt - 1; i++) place(f, 'seed', C + i, C);
    expect(quotePlace(f, 'weaver', C, C + 2).reason).toContain('Opens once');
    place(f, 'seed', C - 1, C);
    for (let i = 0; i < 5; i++) raise(f, 2, 2);
    expect(place(f, 'seed', 2, 2).ok).toBe(true);
    for (let i = 0; i < 200; i++) raise(f, C, C + 2);
    expect(place(f, 'weaver', C, C + 2).ok).toBe(true);
    advance(f, 10, STEP);
    const near = f.gens.find((g) => g.x === C && g.y === C)!;
    const far = f.gens.find((g) => g.x === 2 && g.y === 2)!;
    expect(near.n).toBeCloseTo(1 + WEAVER.rate * 10, 6);
    expect(far.n).toBe(1);
  });
});

describe('upgrades', () => {
  it('pay from the whole field and change the hand and entropy', () => {
    const f = raised(20);
    const before = total(f);
    expect(upgrade(f, 'power').ok).toBe(true);
    expect(total(f)).toBeCloseTo(before - 30, 8);
    expect(raiseAmount(f)).toBe(10);
    const poor = createField();
    expect(upgrade(poor, 'reach').ok).toBe(false);
  });
});

describe('saves', () => {
  it('round-trip every sample', () => {
    for (const s of FIELD_SAMPLES) {
      const f = s.build();
      const back = loadField(JSON.parse(JSON.stringify(saveField(f, 1234)))).field;
      expect(back.gens).toEqual(f.gens.map((g) => ({ ...g, n: Number(g.n.toPrecision(7)) })));
      expect(back.up).toEqual(f.up);
      expect(back.bought).toEqual(f.bought);
      expect(total(back)).toBeCloseTo(total(f), 3);
      const rounded = (u: (typeof f.universes)[number]) => ({ ...u, value: Number(u.value.toPrecision(5)), glow: Number(u.glow.toPrecision(5)), stored: Number(u.stored.toPrecision(5)) });
      expect(back.universes.map(rounded)).toEqual(f.universes.map(rounded));
    }
  }, 30_000);

  it('load a version 1 save, from before universes, with none', () => {
    const v1 = { ...saveField(FIELD_SAMPLES[2]!.build(), 5), v: 1, universes: undefined };
    const back = loadField(JSON.parse(JSON.stringify(v1))).field;
    expect(back.gens).toHaveLength(4);
    expect(back.universes).toEqual([]);
  });

  it('drop universes that are malformed, off the field or on top of another', () => {
    const good = { x: 20, y: 20, r: 3, value: 50, game: 'burn-in', milestones: ['held', 'held', 'nope'], play: ['......'] };
    const back = loadField({
      v: 2,
      universes: [good, { ...good, x: 21 }, { ...good, x: 1 }, { ...good, x: 40, game: 'tetris' }, { ...good, x: 40, play: [3] }],
    }).field;
    // A version 2 save's play was the old toy's board: it starts fresh.
    expect(back.universes).toEqual([
      { ...good, glow: 0, stored: 0, play: null, milestones: ['held'] },
      { ...good, x: 40, glow: 0, stored: 0, play: null, milestones: ['held'] },
    ]);
  });

  it('fall back to a fresh field on anything malformed', () => {
    expect(loadField(null).field.gens).toEqual([]);
    expect(loadField({ v: 99 }).field.gens).toEqual([]);
    const bad = loadField({ v: 1, cells: [1, 2], gens: [['seed', 99, 1, 1], ['rock', 1, 1, 1], ['seed', 3, 3, -5]], up: { power: 999 } }).field;
    expect(bad.gens).toEqual([{ kind: 'seed', x: 3, y: 3, n: 1 }]);
    expect(bad.up.power).toBe(12);
    expect(total(bad)).toBe(0);
  });
});

/** A field with three seeds near (x, y) and enough raised there, by spread clicks, to found a universe. */
function readyToFound(x = C, y = C): Field {
  const f = createField();
  for (const [dx, dy] of [[6, 0], [-6, 0], [0, 6]] as const) {
    for (let i = 0; i < 50 && !quotePlace(f, 'seed', x + dx, y + dy).ok; i++) raise(f, x + dx, y + dy);
    place(f, 'seed', x + dx, y + dy);
  }
  const spots = [[0, 0], [4, 3], [0, 0], [-4, -3], [0, 0], [-4, 3], [0, 0], [4, -3]] as const;
  for (let i = 0; i < 400 && !quoteFound(f, x, y).ok; i++) {
    raise(f, x + spots[i % 8]![0], y + spots[i % 8]![1]);
    advance(f, 0.25, STEP);
  }
  return f;
}

describe('universes', () => {
  it('open with enough seeds, and say why a spot will not hold', () => {
    const f = createField();
    expect(quoteFound(f, C, C).reason).toBe('Opens once 3 seeds stand on the field.');
    const g = readyToFound();
    expect(quoteFound(g, C, C).ok).toBe(true);
    expect(quoteFound(g, 1, C).reason).toBe('Too near the edge of the field.');
    expect(quoteFound(g, C + 6, C).reason).toBe('Automata stand where it would go.');
    expect(quoteFound(g, 10, 50).reason).toBe('Not enough structure here for a pocket to form.');
    expect(quoteFound(g, C, C, 4).reason).toBe('A pocket this size opens with Burn-In\'s final forecast.');
    expect(quoteFound(g, C, C, 5).reason).toBe('Nothing can live in a pocket this size yet.');
  });

  it('need as much structure around the region as inside it', () => {
    const f = readyToFound();
    // Clicks only on the centre fill the region faster than the ring around it.
    for (let i = 0; i < 60; i++) raise(f, C, C);
    const q = quoteFound(f, C, C);
    expect(q.reason).toBe('Not enough structure around it to hold it.');
    expect(q.have).toBeLessThan(q.premium);
    expect(q.premium).toBeCloseTo(q.value * UNIVERSE.premium, 9);
  });

  it('bind what is inside and pay the premium from the ring around it, nothing further out', () => {
    const f = readyToFound();
    const far = f.cells[index(C - 12, C)]!;
    const before = total(f);
    const q = found(f, C, C);
    expect(q.ok).toBe(true);
    expect(heldTotal(f)).toBeCloseTo(q.value, 9);
    expect(total(f)).toBeCloseTo(before - q.value - q.premium, 6);
    expect(localSum(f, C, C, UNIVERSE.radius)).toBe(0);
    expect(f.cells[index(C - 12, C)]).toBe(far);
    expect(universeAt(f, C + 3, C)).toBe(f.universes[0]);
    expect(universeAt(f, C + 4, C)).toBeUndefined();
    expect(quotePlace(f, 'seed', C + 1, C).reason).toBe('A universe stands here.');
    expect(quoteFound(f, C + 7, C).reason).toBe('Too near another universe.');
  });

  it('never fade, and radiate structure around themselves', () => {
    const f = readyToFound();
    found(f, C, C);
    const held = heldTotal(f);
    f.gens = [];
    advance(f, 600, STEP);
    expect(heldTotal(f)).toBe(held);
    expect(makingPerSec(f)).toBeCloseTo(held * UNIVERSE.radiance, 9);
    // Alone, a universe holds the loose structure around it near 1.44 x what it radiates x the half-life.
    expect(total(f) / (held * UNIVERSE.radiance * HALF_LIFE * 1.4427)).toBeGreaterThan(0.97);
    expect(total(f) / (held * UNIVERSE.radiance * HALF_LIFE * 1.4427)).toBeLessThan(1.01);
  });

  it('grow once per milestone their game reaches', () => {
    const f = readyToFound();
    found(f, C, C);
    const u = f.universes[0]!;
    const v = u.value;
    expect(reachMilestone(f, u, 'held')).toBe(true);
    expect(u.value).toBeCloseTo(v * (1 + GAMES['burn-in'].milestones.held!.growth!), 9);
    expect(reachMilestone(f, u, 'held')).toBe(false);
    expect(reachMilestone(f, u, 'nonsense')).toBe(false);
    expect(u.milestones).toEqual(['held']);
  });
});

// D-051: once its game has been played far enough, a universe grows on its own,
// slowly, up to a ceiling set by how far its game has got.
describe('universes running on their own', () => {
  function played(best: number): { f: Field; u: Field['universes'][number]; base: number } {
    const f = readyToFound();
    found(f, C, C);
    f.gens = [];
    const u = f.universes[0]!;
    u.play = newBurnIn(1);
    u.play.best = best;
    return { f, u, base: u.value };
  }

  it('do not, until their game has held a round', () => {
    const { f, u, base } = played(3);
    expect(runsOnItsOwn(u)).toBe(false);
    expect(glowRate(u)).toBe(0);
    advance(f, 3600, 60);
    expect(u.value).toBe(base);
    expect(u.glow).toBe(0);
  });

  it('grow a share of what they held each hour, up to a ceiling set by their best run', () => {
    const { f, u } = played(1);
    reachMilestone(f, u, 'held');
    const base = u.value;
    expect(runsOnItsOwn(u)).toBe(true);
    expect(glowCap(u)).toBeCloseTo(base * GLOW.perRound, 9);
    advance(f, 600, 60);
    expect(u.glow).toBeCloseTo((base * GLOW.perHour * 600) / 3600, 9);
    expect(u.value).toBeCloseTo(base + u.glow, 9);
    expect(baseOf(u)).toBeCloseTo(base, 9);
    advance(f, 3 * 3600, 60);
    expect(u.glow).toBeCloseTo(base * GLOW.perRound, 9);
    expect(glowRate(u)).toBe(0);
  });

  it('grow again when a longer run raises the ceiling', () => {
    const { f, u } = played(1);
    reachMilestone(f, u, 'held');
    advance(f, 4 * 3600, 600);
    const base = baseOf(u);
    expect(glowRate(u)).toBe(0);
    u.play!.best = 4;
    expect(glowRate(u)).toBeCloseTo((base * GLOW.perHour) / 3600, 12);
    advance(f, 24 * 3600, 600);
    expect(u.glow).toBeCloseTo(base * GLOW.perRound * 4, 9);
  });

  it('grow the same in one long step as in many short ones', () => {
    const a = played(2);
    const b = played(2);
    reachMilestone(a.f, a.u, 'held');
    reachMilestone(b.f, b.u, 'held');
    for (const s of [0.5, 5400]) {
      advance(a.f, s, s);
      advance(b.f, s, 30);
      expect(a.u.glow).toBeCloseTo(b.u.glow, 6);
    }
  });

  it('keep their share of what they hold when a milestone grows it', () => {
    const { f, u } = played(2);
    reachMilestone(f, u, 'held');
    advance(f, 1800, 60);
    const share = u.glow / u.value;
    const id = Object.keys(GAMES['burn-in'].milestones).find((m) => m !== 'held' && GAMES['burn-in'].milestones[m]!.growth)!;
    expect(reachMilestone(f, u, id)).toBe(true);
    expect(u.glow / u.value).toBeCloseTo(share, 12);
  });

  it('keep what they grew through a save, and never more than they hold', () => {
    const { f, u } = played(2);
    reachMilestone(f, u, 'held');
    advance(f, 1800, 60);
    const back = loadField(JSON.parse(JSON.stringify(saveField(f, 0)))).field.universes[0]!;
    expect(back.glow).toBeCloseTo(u.glow, 3);
    const raw = JSON.parse(JSON.stringify(saveField(f, 0)));
    raw.universes[0].glow = raw.universes[0].value * 10;
    const clamped = loadField(raw).field.universes[0]!;
    expect(clamped.glow).toBe(clamped.value);
  });
});

// Building every sample runs minutes of field time, slower on CI's machines.
describe('reservoirs', () => {
  it('fill from what their universe radiates, never fade, and spill onto the field once full', () => {
    const f = readyToFound();
    found(f, C, C);
    f.gens = [];
    const u = f.universes[0]!;
    const rate = u.value * UNIVERSE.radiance;
    advance(f, 10, STEP);
    expect(u.stored).toBeGreaterThanOrEqual(10 * rate - 1e-6);
    advance(f, 12 * 3600, 5);
    expect(u.stored).toBeCloseTo(capacity(u), 6);
    expect(capacity(u)).toBeCloseTo(u.value * UNIVERSE.shelter, 9);
    // Full, it spills: the loose field around it settles as a seed's would.
    expect(total(f) / (rate * HALF_LIFE * 1.4427)).toBeGreaterThan(0.97);
  });

  it('take in loose structure that drifts into their region, while there is room', () => {
    const f = readyToFound();
    found(f, C, C);
    const u = f.universes[0]!;
    u.value = 1e-9; // Radiates nothing worth counting; shelters almost nothing.
    u.stored = 0;
    // Raise right beside the region: spreading carries some of it in.
    for (let i = 0; i < 10; i++) raise(f, C + 5, C);
    u.value = 50;
    advance(f, 2, STEP);
    expect(u.stored).toBeGreaterThan(1);
  });

  it('pay for things placed near them, and for upgrades', () => {
    const f = readyToFound();
    found(f, C, C);
    const u = f.universes[0]!;
    advance(f, 200, STEP);
    f.cells.fill(0);
    expect(spendable(f)).toBeCloseTo(storedTotal(f), 9);
    expect(nearSum(f, C + 5, C + 1)).toBeCloseTo(u.stored, 9);
    expect(nearSum(f, C + 12, C)).toBe(0);
    const before = u.stored;
    expect(place(f, 'seed', C + 5, C + 2).ok).toBe(before >= genPrice(f, 'seed'));
    expect(u.stored).toBeLessThan(before);
    const left = u.stored;
    expect(upgrade(f, 'power').ok).toBe(left >= 30);
  });
});

describe('samples', () => {
  it('build legitimately and deterministically', () => {
    for (const s of FIELD_SAMPLES) {
      const a = s.build();
      const b = s.build();
      // One expect per sample, not per cell: 4,096 cells each.
      expect(a.cells.every((c, i) => c === b.cells[i])).toBe(true);
      expect(a.cells.every((c) => Number.isFinite(c) && c >= 0)).toBe(true);
      expect(a.universes).toEqual(b.universes);
    }
    const seeds = FIELD_SAMPLES.find((s) => s.id === 'field-seeds')!.build();
    expect(seeds.gens.filter((g) => g.kind === 'seed')).toHaveLength(4);
    const weavers = FIELD_SAMPLES.find((s) => s.id === 'field-weavers')!.build();
    expect(weavers.gens.filter((g) => g.kind === 'weaver')).toHaveLength(2);
  }, 30_000);

  it('a clone shares nothing', () => {
    const f = FIELD_SAMPLES[2]!.build();
    const c = cloneField(f);
    raise(c, 1, 1);
    c.gens[0]!.n = 99;
    expect(f.gens[0]!.n).not.toBe(99);
    expect(total(c)).not.toBe(total(f));
    expect(PAY_RADIUS).toBeGreaterThan(0);
  });
});

describe('numbers on the field', () => {
  it('read short at every size', () => {
    expect(fmt(0)).toBe('0');
    expect(fmt(0.42)).toBe('0.4');
    expect(fmt(5)).toBe('5');
    expect(fmt(7.25)).toBe('7.2');
    expect(fmt(42.9)).toBe('42');
    expect(fmt(1250)).toBe('1,250');
    expect(fmt(12_500)).toBe('12.5K');
    expect(fmt(3_400_000)).toBe('3.40M');
    expect(fmt(-2)).toBe('-2');
    expect(fmtRate(2.5)).toBe('2.5/s');
  });
});
