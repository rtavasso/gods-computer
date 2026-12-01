// The noise field's rules (src/field/sim.ts; D-046): clicks, entropy, local
// paying, generators, upgrades, saves and samples.
import { describe, expect, it } from 'vitest';
import { HALF_LIFE, PAY_RADIUS, SEED, SIZE, STEP, WEAVER } from '../../src/field/numbers.ts';
import { fmt, fmtRate } from '../../src/field/format.ts';
import { FIELD_SAMPLES } from '../../src/field/samples.ts';
import { loadField, saveField } from '../../src/field/save.ts';
import {
  advance,
  cloneField,
  createField,
  type Field,
  genPrice,
  index,
  kernel,
  localSum,
  makingPerSec,
  place,
  quotePlace,
  raise,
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
    }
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

describe('samples', () => {
  it('build legitimately and deterministically', () => {
    for (const s of FIELD_SAMPLES) {
      const a = s.build();
      const b = s.build();
      expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
      for (const c of a.cells) expect(Number.isFinite(c) && c >= 0).toBe(true);
    }
    const seeds = FIELD_SAMPLES.find((s) => s.id === 'field-seeds')!.build();
    expect(seeds.gens.filter((g) => g.kind === 'seed')).toHaveLength(4);
    const weavers = FIELD_SAMPLES.find((s) => s.id === 'field-weavers')!.build();
    expect(weavers.gens.filter((g) => g.kind === 'weaver')).toHaveLength(2);
  });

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
