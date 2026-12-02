// The garden inside a small universe (src/opening/garden.ts) and the
// opening's save (src/opening/save.ts): the garden is deterministic given its
// seed and where the seeds went, and grows only where seeds made the ground
// fertile; a save round-trips, exports as a string, lands everything in flight
// without touching the live field, and reads a version 1 save.
import { describe, expect, it } from 'vitest';
import { advance, coverage, createGarden, fertileShare, order, plant, population } from '../../src/opening/garden.ts';
import * as N from '../../src/opening/numbers.ts';
import { OPENING_SAMPLES } from '../../src/opening/samples.ts';
import { awaySeconds, decodeGardens, decodeSim, encode, exportSave, importSave, validate, type SaveV1 } from '../../src/opening/save.ts';

const SPOTS: [number, number][] = [
  [22, 30],
  [40, 24],
  [34, 42],
];

function grown(seed: number, gens = 200) {
  const g = createGarden(seed);
  for (const [x, y] of SPOTS) plant(g, x, y);
  advance(g, gens);
  return g;
}

describe('the garden', () => {
  it('is deterministic given its seed and its seeds', () => {
    const a = grown(7);
    const b = grown(7);
    expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
    expect(a.gen).toBe(200);
    const c = grown(8);
    expect(Array.from(c.cells)).not.toEqual(Array.from(a.cells));
  });

  it("grows over the ground its three seeds made fertile: past a quarter of the disc, short of a half", () => {
    const g = createGarden(20261202);
    for (const [x, y] of SPOTS) plant(g, x, y);
    expect(order(g)).toBeLessThan(0.1);
    advance(g, N.GARDEN_RETURN_MIN);
    expect(fertileShare(g)).toBeGreaterThan(0.25);
    expect(fertileShare(g)).toBeLessThan(0.4);
    // a maze fills about half of fertile ground
    expect(population(g) / (fertileShare(g) * g.area)).toBeGreaterThan(0.45);
    expect(order(g)).toBeGreaterThanOrEqual(N.MILESTONE_GLOW);
    expect(order(g)).toBeLessThan(N.MILESTONE_TIER2);
  });

  it('is born only on fertile ground, inside its disc', () => {
    const g = grown(3, 300);
    for (let i = 0; i < g.cells.length; i++)
      if (g.cells[i]) {
        expect(g.mask[i]).toBe(1);
        expect(g.fertile[i]).toBe(1);
      }
  });

  it('fills its disc as more seeds go in, wider ones sooner', () => {
    const narrow = createGarden(9);
    const wide = createGarden(9);
    const spots: [number, number][] = [];
    for (let y = 10; y < 60; y += 12) for (let x = 10; x < 60; x += 12) spots.push([x, y]);
    for (const [x, y] of spots) {
      plant(narrow, x, y, N.SEED_REACH);
      plant(wide, x, y, N.SEED_REACH + 2 * N.SEED_REACH_UP);
    }
    advance(narrow, 120);
    advance(wide, 120);
    expect(coverage(wide)).toBe(1);
    expect(coverage(narrow)).toBeGreaterThan(0.75);
    expect(fertileShare(wide)).toBeGreaterThan(fertileShare(narrow));
  });

  it('opens the whole disc for a version 1 garden', () => {
    const g = createGarden(4, undefined, N.GARDEN_N, true);
    expect(fertileShare(g)).toBe(1);
  });
});

describe('the save', () => {
  const sample = OPENING_SAMPLES.find((s) => s.id === 'funnel');

  it('round-trips the field and the garden, landing what was in flight', () => {
    expect(sample).toBeDefined();
    if (!sample) return;
    const { sim } = sample.build();
    const garden = grown(5, 120);
    const inFlight = sim.motes.length;
    const freeBefore = sim.free;
    expect(inFlight).toBeGreaterThan(0);
    const uid = sim.machines.find((m) => m.kind === 'universe')?.id ?? -1;
    const save = encode('field', sim, new Map([[uid, garden]]), 1000, new Map([[99, { seed: 3 }]]));
    // the live field is untouched
    expect(sim.motes.length).toBe(inFlight);
    expect(sim.free).toBe(freeBefore);
    const back = decodeSim(save);
    expect(back.machines.map((m) => [m.kind, m.x, m.y, m.level])).toEqual(sim.machines.map((m) => [m.kind, m.x, m.y, m.level]));
    const u = back.machines.find((m) => m.kind === 'universe');
    expect(u && u.got >= u.need).toBe(true);
    expect(back.motes.length).toBe(0);
    expect(back.seen).toEqual(sim.seen);
    expect(back.bought).toEqual(sim.bought);
    expect(back.unlocked).toEqual(sim.unlocked);
    const g = decodeGardens(save).get(uid);
    expect(g && Array.from(g.cells)).toEqual(Array.from(garden.cells));
    expect(g && Array.from(g.fertile)).toEqual(Array.from(garden.fertile));
    expect(g?.gen).toBe(120);
    expect(save.plays).toEqual([{ id: 99, state: { seed: 3 } }]);
  });

  it('reads a version 1 save: its garden belongs to its universe, fertile throughout', () => {
    if (!sample) return;
    const { sim } = sample.build();
    const garden = grown(5, 120);
    const uid = sim.machines.find((m) => m.kind === 'universe')?.id ?? -1;
    const v2 = encode('free', sim, new Map(), 1000);
    const f = v2.field;
    const v1: SaveV1 = {
      v: 1,
      at: 1000,
      stage: 'free',
      field: {
        ...f,
        machines: f.machines.map(({ id, kind, x, y, level, need, got, order: o }) => ({ id, kind, x, y, level, need, got, order: o })),
        seen: { loose: true, recipes: true, condenser: true, held: true, prompt: true, more: false },
        bought: { gen: 3, cond: 2 },
      },
      garden: { seed: garden.seed, rule: garden.rule.name, gen: garden.gen, plants: garden.plants, cells: Array.from(garden.cells) },
    };
    // a version 1 save kept its cells as plain run-length pairs; one run per cell reads back the same
    v1.garden = { ...v1.garden!, cells: Array.from(garden.cells).flatMap((c) => [1, c]) };
    const read = validate(JSON.parse(JSON.stringify(v1)));
    expect(read?.v).toBe(2);
    if (!read) return;
    const back = decodeSim(read);
    expect(back.bought).toEqual({ gen: 3, cond: 2, universe: 1, large: 0, press: 0, seeds: 0 });
    expect(back.machines.every((m) => !m.press && !m.glow)).toBe(true);
    const g = decodeGardens(read).get(uid);
    expect(g && fertileShare(g)).toBe(1);
    expect(g && Array.from(g.cells)).toEqual(Array.from(garden.cells));
  });

  it('exports and imports as a string, and refuses junk', () => {
    if (!sample) return;
    const save = encode('garden', sample.build().sim, new Map(), 5000);
    const text = exportSave(save);
    expect(typeof text).toBe('string');
    expect(importSave(text)).toEqual(save);
    expect(importSave('not a save')).toBeNull();
    expect(validate({ v: 2 })).toBeNull();
    expect(validate({ v: 3, at: 1, stage: 'field', field: save.field, gardens: [], plays: [] })).toBeNull();
  });

  it('counts time away from the save, never backwards', () => {
    if (!sample) return;
    const save = encode('field', sample.build().sim, new Map(), 10_000);
    expect(awaySeconds(save, 70_000)).toBe(60);
    expect(awaySeconds(save, 0)).toBe(0);
  });
});
