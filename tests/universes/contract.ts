// The universe contract as one suite, run against any universe. The
// registry's universes get it in contract.test.ts, and the template in
// template.test.ts, so a universe passes it before it is registered.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { SHARED_CONSTANTS } from '../../src/core/build.ts';
import { Solo, replay, runBot } from '../../src/core/solo.ts';
import { stepSizeFor } from '../../src/core/stepping.ts';
import type { Json, UniverseContext, UniverseSim } from '../../src/core/universe.ts';

export type AnySim = UniverseSim<unknown, unknown>;

/** A context for `sim` with chosen constants, build and focus (no registry needed). */
function ctxFor(sim: AnySim, opts: { levels?: number[]; shared?: Record<string, number>; focused?: boolean; version?: number } = {}): {
  ctx: UniverseContext;
} {
  const levels = Object.fromEntries(sim.constants.map((def, i) => [def.id, opts.levels?.[i] ?? 0]));
  const solo = new Solo(sim, { seed: 11, version: opts.version ?? 1, levels, ...(opts.shared ? { shared: opts.shared } : {}), focused: opts.focused ?? false });
  return { ctx: { ...solo.context(), log: () => {} } };
}

/**
 * Simulate `dt` as the computer would: a realtime universe that's open only
 * ever gets its own fine step (D-023), so long open spans are cut short.
 */
function simulateAs(sim: AnySim, s: unknown, dt: number, ctx: UniverseContext): Decimal {
  if (!sim.realtime || !ctx.focused) return sim.simulate(s, dt, ctx).output;
  const h = stepSizeFor(sim);
  const n = Math.max(1, Math.min(240, Math.round(dt / h)));
  let out = new Decimal(0);
  for (let i = 0; i < n; i++) out = out.add(sim.simulate(s, h, ctx).output);
  return out;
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

/**
 * Property runs over a whole game: a big world (Strata) takes a few seconds
 * here and more on a busy CI runner, which is the game's real cost, not a
 * hang. Generous, so a heavy game never makes the shared suite flaky.
 */
const CONTRACT_TIMEOUT = 60_000;

/** Every rule a universe must keep to drop into the computer. */
export function contractSuite(sim: AnySim): void {
  describe('metadata', { timeout: CONTRACT_TIMEOUT }, () => {
    it('has the fields the computer shows', () => {
      for (const k of ['name', 'file', 'tagline', 'outputUnit'] as const) expect(sim[k].length).toBeGreaterThan(0);
      expect(Number.isInteger(sim.tier) && sim.tier >= 0).toBe(true);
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

    it('declares each shared constant it reads: what it does here, and a stable range inside the setting range (D-025)', () => {
      for (const [id, e] of Object.entries(sim.sharedEffects ?? {})) {
        const def = SHARED_CONSTANTS.find((c) => c.id === id);
        expect(def, `${id} is not a shared constant`).toBeDefined();
        expect(e.effect.trim().length, `${id} effect`).toBeGreaterThan(8);
        if (e.stable) {
          expect(e.stable.min).toBeLessThanOrEqual(e.stable.max);
          // A stable range that covers every setting says nothing: leave it out.
          expect(e.stable.min > def!.min || e.stable.max < def!.max, `${id} stable range covers every setting`).toBe(true);
          // The default build is stable everywhere.
          expect(def!.default >= e.stable.min && def!.default <= e.stable.max, `${id} default is past the edge`).toBe(true);
        }
      }
    });

    // Undeclared constants must change nothing, so god.conf never hides an
    // effect from the player. Played by the first bot where there is one.
    it('an undeclared shared constant changes nothing in play', () => {
      const declared = new Set(Object.keys(sim.sharedEffects ?? {}));
      const bot = sim.bots?.[0];
      const final = sim.versions.length;
      const play = (shared: Record<string, number>, version: number) => {
        const setup = { seed: 21, version, shared };
        if (bot) return JSON.stringify(runBot(sim, setup, bot, 15, 3).solo.save());
        const solo = new Solo(sim, setup);
        solo.advance(15);
        return JSON.stringify(solo.save());
      };
      const base = Object.fromEntries(SHARED_CONSTANTS.map((c) => [c.id, c.default]));
      for (const c of SHARED_CONSTANTS) {
        if (declared.has(c.id)) continue;
        for (const version of new Set([1, final])) {
          const strip = (j: string) => {
            const d = JSON.parse(j) as Record<string, Json>;
            delete d.shared;
            return JSON.stringify(d);
          };
          const ref = strip(play(base, version));
          for (const v of [c.min, c.max]) {
            expect(strip(play({ ...base, [c.id]: v }, version)), `${c.id}=${v} at v${version} changed the game but isn't in sharedEffects`).toBe(ref);
          }
        }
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

  describe('state', { timeout: CONTRACT_TIMEOUT }, () => {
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
            simulateAs(sim, s, 0.1, ctx);
          }
          expect(sim.save(sim.load(sim.save(s), sim.stateVersion))).toEqual(sim.save(s));
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('running', { timeout: CONTRACT_TIMEOUT }, () => {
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
            for (const dt of dts) simulateAs(sim, s, dt, ctx);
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
              expect(finiteNonNeg(simulateAs(sim, s, dt, ctx))).toBe(true);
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

    it('a realtime step rate is a sensible number', () => {
      if (!sim.realtime) return;
      expect(Number.isFinite(sim.realtime.hz) && sim.realtime.hz >= 10 && sim.realtime.hz <= 240).toBe(true);
    });

    it('never reads a proficiency yet (D-018: room in the contract only)', () => {
      const { ctx } = ctxFor(sim);
      expect(ctx.proficiencies).toEqual([]);
    });
  });

  describe('bots', { timeout: CONTRACT_TIMEOUT }, () => {
    const bots = sim.bots ?? [];
    it('bot ids are unique and labelled', () => {
      const ids = bots.map((b) => b.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const b of bots) {
        expect(b.id).toMatch(/^[a-z][a-z0-9-]*$/);
        expect(b.label.length).toBeGreaterThan(0);
      }
    });

    it.each(bots.map((b) => [b.id, b] as const))('%s plays only valid actions, and its run replays exactly from JSON', (_bid, bot) => {
      for (const version of [1, sim.versions.length]) {
        const setup = { seed: 3, version };
        const run = runBot(sim, setup, bot, 20, 7);
        const stored = JSON.parse(JSON.stringify(run.inputs)) as { t: number; action: unknown }[];
        for (const input of stored) expect(sim.parseAction(input.action), JSON.stringify(input.action)).not.toBeNull();
        const parsed = stored.map((i) => ({ t: i.t, action: sim.parseAction(i.action) }));
        const again = replay(sim, setup, parsed, 20);
        expect(JSON.stringify(again.save())).toBe(JSON.stringify(run.solo.save()));
      }
    });
  });
}
