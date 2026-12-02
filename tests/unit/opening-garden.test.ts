// The garden inside the first universe (src/opening/garden.ts) and the
// opening's save (src/opening/save.ts): the garden is deterministic given its
// seed and where the seeds went; a save round-trips, exports as a string, and
// lands everything in flight without touching the live field.
import { describe, expect, it } from 'vitest';
import { advance, createGarden, order, plant, population } from '../../src/opening/garden.ts';
import * as N from '../../src/opening/numbers.ts';
import { OPENING_SAMPLES } from '../../src/opening/samples.ts';
import { awaySeconds, decodeGarden, decodeSim, encode, exportSave, importSave, validate } from '../../src/opening/save.ts';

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

  it('grows from three seeds to fill much of the disc, and orders the universe', () => {
    const g = createGarden(20261202);
    for (const [x, y] of SPOTS) plant(g, x, y);
    expect(order(g)).toBeLessThan(0.1);
    advance(g, N.GARDEN_RETURN_MIN);
    expect(population(g)).toBeGreaterThan(g.area * 0.35);
    expect(order(g)).toBe(1);
  });

  it('stays inside its disc', () => {
    const g = grown(3, 300);
    for (let i = 0; i < g.cells.length; i++) if (g.cells[i]) expect(g.mask[i]).toBe(1);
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
    const save = encode('field', sim, garden, 1000);
    // the live field is untouched
    expect(sim.motes.length).toBe(inFlight);
    expect(sim.free).toBe(freeBefore);
    const back = decodeSim(save);
    expect(back.machines.map((m) => [m.kind, m.x, m.y, m.level])).toEqual(sim.machines.map((m) => [m.kind, m.x, m.y, m.level]));
    const u = back.machines.find((m) => m.kind === 'universe');
    expect(u && u.got >= u.need).toBe(true);
    expect(back.motes.length).toBe(0);
    expect(back.seen).toEqual(sim.seen);
    const g = decodeGarden(save);
    expect(g && Array.from(g.cells)).toEqual(Array.from(garden.cells));
    expect(g?.gen).toBe(120);
  });

  it('exports and imports as a string, and refuses junk', () => {
    if (!sample) return;
    const save = encode('garden', sample.build().sim, null, 5000);
    const text = exportSave(save);
    expect(typeof text).toBe('string');
    expect(importSave(text)).toEqual(save);
    expect(importSave('not a save')).toBeNull();
    expect(validate({ v: 2 })).toBeNull();
  });

  it('counts time away from the save, never backwards', () => {
    if (!sample) return;
    const save = encode('field', sample.build().sim, null, 10_000);
    expect(awaySeconds(save, 70_000)).toBe(60);
    expect(awaySeconds(save, 0)).toBe(0);
  });
});
