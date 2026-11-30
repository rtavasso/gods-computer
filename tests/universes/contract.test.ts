// The universe contract, checked for every universe in the registry. A new
// universe passes this file without editing it: that is what "drops in" means.
// The rules themselves are in contract.ts; universe-specific rules belong in
// tests/universes/<id>.test.ts.
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { UNIVERSES } from '../../src/core/registry.ts';
import { contractSuite, type AnySim } from './contract.ts';

const ROOT = resolve(import.meta.dirname, '../../src/universes');
const ID = /^[a-z][a-z0-9-]*$/;
const sims = UNIVERSES as readonly AnySim[];

describe('registry', () => {
  it('ids are unique and well formed', () => {
    const ids = sims.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(ID);
  });

  it('every universe folder with a sim is registered, and every registered universe has its files', () => {
    const folders = readdirSync(ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(resolve(ROOT, d.name, 'sim.ts')))
      .map((d) => d.name)
      .sort();
    expect(sims.map((s) => s.id).sort()).toEqual(folders);
    for (const sim of sims) {
      for (const file of ['sim.ts', 'view.ts', 'samples.ts']) expect(existsSync(resolve(ROOT, sim.id, file)), `${sim.id}/${file}`).toBe(true);
    }
  });
});

describe.each(sims.map((s) => [s.id, s] as const))('%s', (_id, sim) => contractSuite(sim));
