// Golden ledgers: every number the computer works out, for a fixed set of
// states, written to a snapshot. A change to one system shows up as a diff
// in exactly the numbers it touches, and a refactor that should change
// nothing must leave the snapshot as it is.
//
// The states are the gallery's samples plus a fixed sample of random play
// (fast-check, fixed seed), which reaches pipes, bins, corruption and
// Reflection. Regenerate on purpose with `npx vitest run -u` and read the diff.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { COMPUTER_UPGRADES } from '../../src/core/computer.ts';
import {
  canReflect,
  clockCycles,
  constantCost,
  constantTerms,
  cycleMult,
  cyclesPerSec,
  effectiveLevel,
  exposeCheck,
  godComplexity,
  grantValue,
  knowledge,
  memoryTotal,
  memoryUsed,
  offlineCap,
  outputMult,
  outputRate,
  partCap,
  partCost,
  pipeFlow,
  pipeLimit,
  rawComplexity,
  recompileSeconds,
  refactorThreshold,
  tierAmount,
  tierBought,
  tierLocked,
  tierPrice,
  upgradeCost,
  upgradeLevel,
  universeComplexity,
  visibleParts,
  visibleUpgrades,
  wiringComplexity,
  writeCheck,
  flops,
  flopsHeldNow,
  miningRate,
  yieldOf,
} from '../../src/core/engine.ts';
import { TIERS } from '../../src/core/machine.ts';
import { META_CONSTANTS } from '../../src/core/meta.ts';
import { PARTS } from '../../src/core/parts.ts';
import { UNIVERSES } from '../../src/core/registry.ts';
import { SAMPLES } from '../../src/core/samples.ts';
import { stateHash } from '../../src/core/save.ts';
import type { GameState } from '../../src/core/state.ts';
import { Decimal } from '../../src/core/bignum.ts';
import { advance, dispatch } from '../../src/core/engine.ts';
import { runInBackground, withUniverses } from '../../src/core/sample-kit.ts';
import { play, playArb } from '../property/arbitraries.ts';

/** The real universes (the property arbitraries also register test ones). */
const REAL = ['hello-world', 'number-line', 'momentum', 'strata', 'cooldown', 'tickworld'];

/** A number as text that keeps every digit, so the snapshot sees the last bit. */
function n(v: number | { toString(): string }): string {
  return typeof v === 'number' ? (Number.isFinite(v) ? v.toPrecision(17) : String(v)) : v.toString();
}

/** Every number the computer works out from a state. */
export function ledger(s: GameState): Record<string, unknown> {
  const out: Record<string, unknown> = {
    hash: stateHash(s),
    cyclesPerSec: n(cyclesPerSec(s)),
    flops: `${n(flops(s))} held ${n(flopsHeldNow(s))} mining ${n(miningRate(s))}`,
    cycleMult: n(cycleMult(s)),
    memory: `${memoryUsed(s)}/${memoryTotal(s)}`,
    offlineCap: n(offlineCap(s)),
    recompile: n(recompileSeconds(s)),
    pipeLimit: pipeLimit(s),
    complexity: n(godComplexity(s)),
    wiring: wiringComplexity(s),
    canReflect: canReflect(s),
    tests: `${s.meta.tests.length} passing`,
    insight: `${s.meta.insight} of ${s.meta.insightTotal}; rungs ${Object.entries(s.meta.rungs).map(([k, v]) => `${k}:${v}`).join(' ')}; widened ${Object.entries(s.meta.widened).map(([k, v]) => `${k}:${v}`).join(' ')}`,
    inbox: s.inbox.items.map((x) => `${x.n} ${x.event} from ${x.from} reward ${x.reward}`),
    effects: s.effects.map((x) => `${x.id} ${n(x.left)}`),
    upgrades: Object.fromEntries(
      COMPUTER_UPGRADES.map((u) => [u.id, `${upgradeLevel(s, u.id)} ${visibleUpgrades(s).includes(u) ? 'shown' : 'hidden'} ${n(upgradeCost(s, u))}`]),
    ),
    parts: Object.fromEntries(
      PARTS.map((p) => {
        const level = s.parts[p.id] ?? 0;
        const c = partCost(s, p, level);
        return [p.id, `${level}/${partCap(s, p)} ${visibleParts(s).includes(p) ? 'shown' : 'hidden'} ${n(c.cycles)}+${n(c.material)}`];
      }),
    ),
    meta: Object.fromEntries(META_CONSTANTS.map((m) => [m.id, `${s.meta.levels[m.id] ?? 0} ${m.cost(s.meta.levels[m.id] ?? 0)}`])),
    machine: {
      clock: `${s.counters.clocks} presses, ${n(clockCycles(s))} each`,
      ...Object.fromEntries(TIERS.map((t) => [t.id, `${tierBought(s, t.id)} bought ${n(tierAmount(s, t.id))} running ${n(tierPrice(s, t))} next ${tierLocked(s, t) ?? 'open'}`])),
    },
    pipes: s.pipes.map((p) => `${p.from}>${p.to}:${p.port} grant ${p.grant} flow ${n(pipeFlow(s, p))} value ${n(grantValue(s, pipeFlow(s, p)))}`),
    universes: {} as Record<string, unknown>,
  };
  for (const sim of UNIVERSES) {
    const slot = s.universes[sim.id];
    if (!slot) continue;
    const w = writeCheck(s, sim.id);
    const e = exposeCheck(s, sim.id);
    (out.universes as Record<string, unknown>)[sim.id] = {
      write: `${w.ok} ${n(w.flops)} FLOPS c${w.complexity} ${w.missing ?? ''}`,
      expose: `${e.ok} ${n(e.cost)} at ${e.at} after ${e.after} ${e.missing ?? ''}`,
      ...(slot.unlocked
        ? {
            outputMult: n(outputMult(s, slot)),
            outputRate: n(outputRate(s, slot)),
            yield: n(yieldOf(s, sim.id)),
            versionOutput: n(slot.versionOutput),
            knowledge: knowledge(s, slot),
            raw: n(rawComplexity(s, sim.id)),
            complexity: n(universeComplexity(s, sim.id)),
            refactorAt: n(refactorThreshold(s, sim.id)),
            constants: sim.constants.map((c) => {
              const level = slot.constants[c.id]?.level ?? 0;
              const t = constantTerms(s, sim, slot, c, level);
              const paired = t.paired ? ` + ${n(t.paired.amount)} ${t.paired.from}` : '';
              return `${c.id} ${effectiveLevel(s, sim.id, c)} ${n(constantCost(s, c, level))}${paired} open ${t.range}/${c.maxLevel}`;
            }),
          }
        : {}),
    };
  }
  return out;
}

describe('golden ledgers', () => {
  it('every sample screen', { timeout: 60_000 }, () => {
    const all: Record<string, unknown> = {};
    for (const sample of SAMPLES) all[sample.id] = ledger(sample.build().state);
    expect(all).toMatchSnapshot();
  });

  it('deep states: parts, God’s constants, pipes, yield, background, corruption, Reflection', { timeout: 60_000 }, () => {
    const all: Record<string, unknown> = {};
    for (const seed of [3, 11]) {
      const s = withUniverses(REAL, seed);
      s.computer.compute = new Decimal(1e15);
      s.computer.upgrades.cpu = 40;
      s.computer.upgrades.compiler = 12;
      s.computer.upgrades.shell = 1;
      s.computer.upgrades.profiler = 1;
      PARTS.forEach((p, i) => (s.parts[p.id] = 1 + ((i + seed) % 4)));
      s.meta.levels = { THINKING_SPEED: 2, PARALLELISM: 1, HABIT: 2, INTUITION: 1, BLUEPRINTS: 1 };
      s.meta.known = ['install:bin', 'install:godconf'];
      s.universes['number-line']!.refactors = 2;
      s.universes['momentum']!.refactors = 1;
      // hello.c far enough along to print, so the pipe out of it carries flow.
      const h = s.universes['hello-world']!.state as { keyboard: number; loop: number; lines: Decimal; chars: Decimal; bytes: Decimal };
      h.keyboard = 18 + seed;
      h.loop = 5000;
      h.lines = new Decimal(80_000);
      h.chars = new Decimal(1.2e6);
      h.bytes = new Decimal(9000);
      for (const sim of UNIVERSES) {
        if (!REAL.includes(sim.id)) continue;
        for (const c of sim.constants.slice(0, 2)) dispatch(s, { type: 'buyConstant', universe: sim.id, constant: c.id });
      }
      dispatch(s, { type: 'pipe', from: 'hello-world', to: 'number-line' });
      dispatch(s, { type: 'pipe', from: 'strata', to: 'momentum' });
      for (const id of ['number-line', 'momentum', 'strata']) dispatch(s, { type: 'setBackground', universe: id, on: true });
      runInBackground(s, 'hello-world');
      runInBackground(s, 'cooldown');
      s.universes['momentum']!.corrupted = 12;
      dispatch(s, { type: 'focus', universe: 'hello-world' });
      advance(s, 45);
      all[`seed ${seed}, running`] = ledger(s);
      dispatch(s, { type: 'pause', on: true });
      all[`seed ${seed}, paused`] = ledger(s);
      for (const id of REAL) s.universes[id]!.peak = 90;
      all[`seed ${seed}, ready to reflect`] = ledger(s);
      dispatch(s, { type: 'reflect' });
      advance(s, 5);
      all[`seed ${seed}, after Reflection`] = ledger(s);
    }
    expect(all).toMatchSnapshot();
  });

  it('a fixed sample of random play', { timeout: 60_000 }, () => {
    const plays = fc.sample(playArb, { seed: 20261130, numRuns: 40 });
    const all = plays.map(({ seed, startCycles, startLines, moves }) => ledger(play(seed, startCycles, moves, startLines)));
    expect(all).toMatchSnapshot();
  });
});
