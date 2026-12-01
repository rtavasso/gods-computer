// The economy's declarations (src/core/economy): the map is sound, the
// generated docs/economy.md is up to date, and every stat explains itself
// term by term to the same number the engine uses.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { CYCLES, CYCLES_PER_OUTPUT, GRANT, KNOWLEDGE, OUTPUT_MULT, PURCHASABLES, REFACTOR_AT, REQUIREMENT, STATS } from '../../src/core/economy/defs.ts';
import { checkGraph, economyDoc, economyGraph, type EconomyGraph } from '../../src/core/economy/graph.ts';
import { by, cost, costRound, costTimes, evaluate, explain, fixed, onlyWhen, priceOf, quote, source, stat, type Purchasable, type Stat } from '../../src/core/economy/kernel.ts';
import { UNIVERSES } from '../../src/core/registry.ts';
import { SAMPLES } from '../../src/core/samples.ts';
import type { GameState } from '../../src/core/state.ts';
import { newGame } from '../../src/core/engine.ts';

describe('the economy map', () => {
  it('is sound: every read declared, every currency made and spent, no unlock deadlock', () => {
    expect(checkGraph()).toEqual([]);
  });

  it('docs/economy.md is up to date (run `npm run economy` after changing defs.ts)', () => {
    const file = readFileSync(join(import.meta.dirname, '..', '..', 'docs', 'economy.md'), 'utf8');
    expect(file).toBe(economyDoc());
  });

  it('has every stat and purchasable as a node', () => {
    const ids = new Set(economyGraph().nodes.map((n) => n.id));
    for (const s of STATS) expect(ids.has(s.id)).toBe(true);
    for (const p of PURCHASABLES) expect(ids.has(p.id)).toBe(true);
  });

  describe('its checks catch', () => {
    const base = (): EconomyGraph => ({
      nodes: [
        { id: 'currency:a', kind: 'currency', label: 'A', about: '' },
        { id: 'gen:a', kind: 'generator', label: 'makes A', about: '' },
        { id: 'buy:x', kind: 'purchasable', label: 'X', about: '' },
        { id: 'buy:y', kind: 'purchasable', label: 'Y', about: '' },
      ],
      edges: [
        { from: 'gen:a', to: 'currency:a', kind: 'makes' },
        { from: 'currency:a', to: 'buy:x', kind: 'pays' },
        { from: 'buy:x', to: 'buy:y', kind: 'opens' },
      ],
    });

    it('nothing wrong in a small sound map', () => {
      expect(checkGraph(base())).toEqual([]);
    });

    it('a read of something undeclared', () => {
      const g = base();
      g.edges.push({ from: 'part:ghost', to: 'buy:y', kind: 'reads' });
      expect(checkGraph(g)).toContain('buy:y reads part:ghost, which isn’t declared'.replace('’', "'"));
    });

    it('a currency nothing spends', () => {
      const g = base();
      g.edges = g.edges.filter((e) => e.kind !== 'pays');
      expect(checkGraph(g)).toContain('nothing spends A');
    });

    it('a currency nothing makes', () => {
      const g = base();
      g.edges = g.edges.filter((e) => e.kind !== 'makes');
      expect(checkGraph(g)).toContain('nothing makes A');
    });

    it('two things that each wait on the other', () => {
      const g = base();
      g.edges.push({ from: 'buy:y', to: 'buy:x', kind: 'opens' });
      expect(checkGraph(g).some((p) => p.startsWith('unlock deadlock: '))).toBe(true);
    });

    it('a node joined to nothing', () => {
      const g = base();
      g.nodes.push({ id: 'stat:alone', kind: 'stat', label: 'Alone', about: '' });
      expect(checkGraph(g)).toContain('stat:alone is joined to nothing');
    });
  });
});

describe('the kernel', () => {
  const s = newGame(1);
  const level = source('upgrade:x', 'X', () => 3);
  const flag = source('source:flag', 'Flag', () => 0);

  it('applies steps left to right, so the declaration is the arithmetic', () => {
    const st = stat('stat:t', 'T', '', by('base', 'x', level, (l) => 1 + l), fixed('mul', 'half', 0.5), fixed('add', 'one', 1), fixed('max', 'at least', 10), fixed('min', 'at most', 9.5));
    expect(evaluate(st, s, undefined)).toBe(9.5);
  });

  it('skips a step whose condition doesn’t hold, and says so by leaving it out', () => {
    const st = stat('stat:t', 'T', '', fixed('base', 'two', 2), onlyWhen(fixed('mul', 'ten', 10), flag));
    expect(evaluate(st, s, undefined)).toBe(2);
    expect(explain(st, s, undefined).map((t) => t.label)).toEqual(['two']);
  });

  it('names what each step reads from the same source it reads', () => {
    const st = stat('stat:t', 'T', '', by('base', 'x', level), onlyWhen(fixed('mul', 'ten', 10), flag));
    expect([...st.base.reads, ...st.steps.flatMap((x) => x.reads)]).toEqual(['upgrade:x', 'source:flag']);
  });

  it('prices a cost in order, rounding where told', () => {
    const c = cost<{ level: number }>(CYCLES, 'c', [], (_s, a) => new Decimal(10 + a.level), costTimes('a third off', 2 / 3), costRound('ceil'));
    expect(priceOf(c, s, { level: 1 }).toNumber()).toBe(8);
  });

  it('quotes a purchase: shows, gates, the max level, caps, then each cost, first failure wins', () => {
    const p: Purchasable = {
      kind: 'purchasable',
      id: 'buy:x',
      label: 'X',
      store: 'upgrades',
      shows: [{ label: 'shown', reads: [], ok: () => true, missing: () => 'hidden' }],
      gates: [],
      caps: [{ label: 'cap', reads: [], ok: () => false, missing: () => 'capped' }],
      costs: [cost(CYCLES, 'c', [], () => new Decimal(5))],
      level: () => 0,
      maxLevel: () => 1,
    };
    expect(quote(p, s, undefined, () => new Decimal(100), () => 'poor')).toEqual({ ok: false, reason: 'capped' });
    expect(quote({ ...p, caps: [] }, s, undefined, () => new Decimal(1), () => 'poor')).toEqual({ ok: false, reason: 'poor' });
    expect(quote({ ...p, caps: [], level: () => 1 }, s, undefined, () => new Decimal(100), () => 'poor')).toEqual({ ok: false, reason: 'max level' });
    const ok = quote({ ...p, caps: [] }, s, undefined, () => new Decimal(100), () => 'poor');
    expect(ok.ok && ok.paid[0]!.amount.toNumber()).toBe(5);
  });
});

describe('every stat explains itself', () => {
  const states: [string, GameState][] = SAMPLES.map((x) => [x.id, x.build().state]);

  function check<A>(st: Stat<A>, s: GameState, a: A) {
    const terms = explain(st, s, a);
    expect(terms.at(-1)!.result).toBe(evaluate(st, s, a));
    expect(terms[0]!.op).toBe('base');
  }

  it.each(states)('%s', (_id, s) => {
    for (const st of STATS) {
      if (st === CYCLES_PER_OUTPUT) for (const sim of UNIVERSES) check(CYCLES_PER_OUTPUT, s, { sim });
      else if (st === OUTPUT_MULT || st === KNOWLEDGE) for (const slot of Object.values(s.universes)) check(st as Stat<{ slot: typeof slot }>, s, { slot });
      else if (st === REFACTOR_AT) for (const sim of UNIVERSES) check(REFACTOR_AT, s, { sim, slot: s.universes[sim.id]! });
      else if (st === REQUIREMENT) for (const sim of UNIVERSES) check(REQUIREMENT, s, { sim, slot: s.universes[sim.id] });
      else if (st === GRANT) for (const flow of [0, 9, 1e6]) check(GRANT, s, { flow });
      else check(st as Stat<undefined>, s, undefined);
    }
  });
});
