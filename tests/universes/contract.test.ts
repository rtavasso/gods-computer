// The universe contract, checked for every universe in the registry. A new
// universe passes this file without editing it: that is what "drops in" means.
// Universe-specific rules belong in tests/universes/<id>.test.ts.
import fc from 'fast-check';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { SHARED_CONSTANTS } from '../../src/core/build.ts';
import { contextFor, newGame } from '../../src/core/engine.ts';
import { UNIVERSES } from '../../src/core/registry.ts';
import type { GameState } from '../../src/core/state.ts';
import type { Json, UniverseContext, UniverseSim } from '../../src/core/universe.ts';

const ROOT = resolve(import.meta.dirname, '../../src/universes');
const ID = /^[a-z][a-z0-9-]*$/;

type AnySim = UniverseSim<unknown, unknown>;
const sims = UNIVERSES as readonly AnySim[];

/** A context for `sim` with chosen constants, build and focus, from a real game. */
function ctxFor(sim: AnySim, opts: { levels?: number[]; shared?: Record<string, number>; focused?: boolean; version?: number } = {}): {
  state: GameState;
  ctx: UniverseContext;
} {
  const state = newGame(11);
  const slot = state.universes[sim.id]!;
  slot.unlocked = true;
  slot.version = opts.version ?? 1;
  sim.constants.forEach((def, i) => {
    const level = Math.min(def.maxLevel, Math.max(0, opts.levels?.[i] ?? 0));
    slot.constants[def.id] = { level, setting: level };
  });
  if (opts.shared) Object.assign(state.shared, opts.shared);
  state.focus = opts.focused ? sim.id : null;
  return { state, ctx: { ...contextFor(state, slot), log: () => {} } };
}

const sharedArb = fc.record(
  Object.fromEntries(
    SHARED_CONSTANTS.map((c) => [c.id, fc.integer({ min: 0, max: Math.round((c.max - c.min) / c.step) }).map((k) => c.min + k * c.step)]),
  ) as Record<string, fc.Arbitrary<number>>,
);

function levelsArb(sim: AnySim): fc.Arbitrary<number[]> {
  return fc.tuple(...sim.constants.map((c) => fc.integer({ min: 0, max: c.maxLevel }))) as fc.Arbitrary<number[]>;
}

/** Numbers equal to relative 1e-6; everything else equal. Decimal strings compare as Decimals. */
function approxEqual(a: Json, b: Json, path = '$'): string | null {
  if (typeof a === 'number' && typeof b === 'number') {
    const tol = 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
    return Math.abs(a - b) <= tol ? null : `${path}: ${a} vs ${b}`;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    if (a === b) return null;
    const da = new Decimal(a);
    const db = new Decimal(b);
    if (Number.isNaN(da.mag) || Number.isNaN(db.mag)) return `${path}: ${a} vs ${b}`;
    const diff = da.sub(db).abs();
    const scale = Decimal.max(Decimal.max(da.abs(), db.abs()), 1);
    return diff.lte(scale.mul(1e-6)) ? null : `${path}: ${a} vs ${b}`;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${path}: length ${a.length} vs ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const r = approxEqual(a[i]!, b[i]!, `${path}[${i}]`);
      if (r) return r;
    }
    return null;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      const r = approxEqual(a[k] ?? null, b[k] ?? null, `${path}.${k}`);
      if (r) return r;
    }
    return null;
  }
  return a === b ? null : `${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`;
}

function finiteNonNeg(d: Decimal): boolean {
  return !Number.isNaN(d.mag) && Number.isFinite(d.mag) && d.gte(0);
}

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

describe.each(sims.map((s) => [s.id, s] as const))('%s', (_id, sim) => {
  describe('metadata', () => {
    it('has the fields the computer shows', () => {
      for (const k of ['name', 'file', 'tagline', 'outputUnit'] as const) expect(sim[k].length).toBeGreaterThan(0);
      expect(Number.isInteger(sim.tier) && sim.tier >= 1).toBe(true);
      expect(sim.unlock.cycles).toBeGreaterThanOrEqual(0);
      expect(sim.unlock.complexity).toBeGreaterThanOrEqual(0);
      expect(sim.backgroundCost).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(sim.memory) && sim.memory >= 1).toBe(true);
      expect(sim.cyclesPerOutput).toBeGreaterThan(0);
      expect(Number.isInteger(sim.stateVersion) && sim.stateVersion >= 1).toBe(true);
    });

    it('versions are numbered from 1, each refactorable within its cap', () => {
      expect(sim.versions.length).toBeGreaterThanOrEqual(1);
      sim.versions.forEach((v, i) => {
        expect(v.version).toBe(i + 1);
        expect(v.name.length).toBeGreaterThan(0);
        expect(v.refactorAt).toBeGreaterThan(0);
        expect(v.refactorAt).toBeLessThanOrEqual(v.cap);
        if (i > 0) expect(v.cap).toBeGreaterThanOrEqual(sim.versions[i - 1]!.cap);
      });
    });

    it('reads only shared constants that exist, with sane response curves', () => {
      const known = new Set(SHARED_CONSTANTS.map((c) => c.id));
      for (const [id, spec] of Object.entries(sim.sharedResponses)) {
        expect(known.has(id), id).toBe(true);
        expect(spec.width).toBeGreaterThan(0);
        expect(spec.peak ?? 1.5).toBeGreaterThanOrEqual(spec.floor ?? 0.5);
        expect(spec.floor ?? 0.5).toBeGreaterThan(0);
      }
    });

    it('local constants have finite values and positive costs at every level', () => {
      const ids = sim.constants.map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const c of sim.constants) {
        expect(c.id).toMatch(/^[A-Z][A-Z0-9_]*$/);
        expect(Number.isInteger(c.maxLevel) && c.maxLevel >= 1).toBe(true);
        for (let l = 0; l <= c.maxLevel; l++) expect(Number.isFinite(c.value(l)), `${c.id}@${l}`).toBe(true);
        for (let l = 0; l < c.maxLevel; l++) {
          const cost = c.cost(l);
          expect(finiteNonNeg(cost) && cost.gt(0), `${c.id} cost@${l}`).toBe(true);
        }
      }
    });
  });

  describe('state', () => {
    it.each(sim.versions.map((v) => v.version))('v%i: create, save and load round-trip, as plain JSON', (version) => {
      const s = sim.create(5, version);
      const saved = sim.save(s);
      expect(JSON.parse(JSON.stringify(saved))).toEqual(saved);
      const again = sim.save(sim.load(saved, sim.stateVersion));
      expect(again).toEqual(saved);
    });

    it('load survives garbage and gives a usable state', () => {
      const { ctx } = ctxFor(sim);
      fc.assert(
        fc.property(fc.jsonValue(), (junk) => {
          const s = sim.load(junk as Json, sim.stateVersion);
          sim.simulate(s, 1, ctx);
          const c = sim.complexity(s, ctx);
          expect(Number.isFinite(c) && c >= 0).toBe(true);
          expect(finiteNonNeg(sim.status(s, ctx).outputPerSec)).toBe(true);
          expect(sim.save(sim.load(sim.save(s), sim.stateVersion))).toEqual(sim.save(s));
        }),
        { numRuns: 200 },
      );
    });

    it('parseAction survives garbage, and parsed actions never break the state', () => {
      fc.assert(
        fc.property(fc.array(fc.anything(), { maxLength: 20 }), fc.boolean(), (raws, focused) => {
          const { ctx } = ctxFor(sim, { focused });
          const s = sim.create(3, 1);
          for (const raw of raws) {
            const a = sim.parseAction(raw);
            if (a !== null) {
              const r = sim.act(s, a, ctx);
              expect(typeof r.ok).toBe('boolean');
              if (r.output) expect(finiteNonNeg(r.output)).toBe(true);
            }
            sim.simulate(s, 0.1, ctx);
          }
          expect(sim.save(sim.load(sim.save(s), sim.stateVersion))).toEqual(sim.save(s));
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('running', () => {
    it('a step of zero seconds does nothing', () => {
      const { ctx } = ctxFor(sim);
      const s = sim.create(1, 1);
      const before = sim.save(s);
      expect(sim.simulate(s, 0, ctx).output.eq(0)).toBe(true);
      expect(sim.save(s)).toEqual(before);
    });

    it('same seed, same steps, same state (determinism)', () => {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 2 ** 31 }), fc.array(fc.double({ min: 0.01, max: 30, noNaN: true }), { maxLength: 20 }), fc.boolean(), (seed, dts, focused) => {
          const run = () => {
            const { ctx } = ctxFor(sim, { focused });
            const s = sim.create(seed, 1);
            for (const dt of dts) sim.simulate(s, dt, ctx);
            return sim.save(s);
          };
          expect(run()).toEqual(run());
        }),
        { numRuns: 80 },
      );
    });

    it('unattended, one big step matches many small ones (so offline catch-up is fair)', () => {
      fc.assert(
        fc.property(
          levelsArb(sim),
          sharedArb,
          fc.integer({ min: 1, max: sim.versions.length }),
          fc.double({ min: 1, max: 600, noNaN: true }),
          fc.integer({ min: 2, max: 50 }),
          (levels, shared, version, seconds, pieces) => {
            const { ctx } = ctxFor(sim, { levels, shared, version });
            const a = sim.create(9, version);
            const b = sim.create(9, version);
            const outA = sim.simulate(a, seconds, ctx).output;
            let outB = new Decimal(0);
            for (let i = 0; i < pieces; i++) outB = outB.add(sim.simulate(b, seconds / pieces, ctx).output);
            expect(approxEqual(outA.toString(), outB.toString())).toBeNull();
            expect(approxEqual(sim.save(a), sim.save(b))).toBeNull();
          },
        ),
        { numRuns: 120 },
      );
    });

    it('complexity and status stay finite, non-negative and within the version cap', () => {
      fc.assert(
        fc.property(
          levelsArb(sim),
          sharedArb,
          fc.integer({ min: 1, max: sim.versions.length }),
          fc.array(fc.tuple(fc.double({ min: 0.01, max: 3600, noNaN: true }), fc.boolean()), { maxLength: 12 }),
          (levels, shared, version, steps) => {
            const s = sim.create(4, version);
            const cap = sim.versions[version - 1]!.cap;
            for (const [dt, focused] of steps) {
              const { ctx } = ctxFor(sim, { levels, shared, version, focused });
              expect(finiteNonNeg(sim.simulate(s, dt, ctx).output)).toBe(true);
              const c = sim.complexity(s, ctx);
              expect(Number.isFinite(c) && c >= 0 && c <= cap + 1e-9).toBe(true);
              const st = sim.status(s, ctx);
              expect(finiteNonNeg(st.outputPerSec)).toBe(true);
              expect(['ok', 'fragile', 'crashed']).toContain(st.health);
            }
          },
        ),
        { numRuns: 120 },
      );
    });

    it('never reads a proficiency yet (D-018: room in the contract only)', () => {
      const { ctx } = ctxFor(sim);
      expect(ctx.proficiencies).toEqual([]);
    });
  });
});
