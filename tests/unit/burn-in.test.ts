// Burn-In, universe one: the rounds a seed makes, chips in the simulation,
// the stresses, a run's hand and fuses, sealing, milestones and the save.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { autoPlay, draftBest, fronts, layPath } from '../../src/burnin/auto.ts';
import {
  BROWNOUT,
  type BurnIn,
  clearBoard,
  FUSES,
  HARDEN,
  HEAT,
  measure,
  newBurnIn,
  newRun,
  NOISE,
  offersOf,
  OFFERS,
  OFFER_SIZE,
  pick,
  roundOf,
  ROUNDS,
  roundsOf,
  runRound,
  RUSH,
  seal,
  setCell,
  settle,
  START_KIT,
  SURGES,
  TWIN_GAP,
} from '../../src/burnin/run.ts';
import { loadBurnIn } from '../../src/burnin/save.ts';
import {
  type Chip,
  COLS,
  E,
  emptyBoard,
  FLOOR,
  type Forecast,
  KINDS,
  outcome,
  PARTS,
  type Part,
  type Pins,
  ROWS,
  runToEnd,
  S,
  sentAt,
  sides,
  startRun,
  step,
  toleranceAt,
  TOY_PINS,
  unsettled,
  W,
} from '../../src/toys/circuit/sim.ts';

/** IN and OUT both on the top row: a straight line of six cells joins them. */
const TOP: Pins = { in: { edge: W, at: 0 }, out: { edge: E, at: 0 } };
const calm = (extra: Partial<Forecast> = {}): Forecast => ({ period: 4, amp: 2, surgeAt: -1, surgeAmp: 0, length: 60, ...extra });
const wire: Part = { kind: 'wire', turn: 0 };
const chip = (c: Partial<Chip> = {}): Chip => ({ id: 1, pinIn: W, pinOut: E, delay: 1, gain: 1, cap: 10, tolerance: 10, parts: 1, depth: 1, ...c });
/** The top row: `first` at A1, wire after it to OUT. */
function row(first: Part): (Part | null)[] {
  const b = emptyBoard();
  b[0] = first;
  for (let x = 1; x < COLS; x++) b[x] = wire;
  return b;
}
const firstOut = (b: (Part | null)[], f: Forecast = calm(), pins: Pins = TOP) => runToEnd(b, f, pins).out.find((o) => o.amp > 0)?.t ?? null;

describe('burn-in: chips in the simulation', () => {
  it('a chip lets a pulse out `delay` ticks after it took it', () => {
    const plain = firstOut(row(wire))!;
    expect(plain).not.toBeNull();
    for (const delay of [1, 3, 9]) expect(firstOut(row({ kind: 'chip', turn: 0, chip: chip({ delay }) }))).toBe(plain + delay - 1);
  });

  it('a chip passes its share and never more than its cap', () => {
    const half = runToEnd(row({ kind: 'chip', turn: 0, chip: chip({ gain: 0.5 }) }), calm(), TOP);
    expect(half.out.every((o) => o.amp === 1)).toBe(true);
    expect(half.ledger.heat).toBeGreaterThan(0);
    const capped = runToEnd(row({ kind: 'chip', turn: 0, chip: chip({ cap: 0.75 }) }), calm(), TOP);
    expect(capped.out.every((o) => o.amp === 0.75)).toBe(true);
    // 1.25 of every pulse it took went to ground (one is still inside it at the end).
    const taken = capped.ledger.grounded / 1.25;
    expect(taken).toBeCloseTo(Math.round(taken), 9);
    expect(taken).toBeGreaterThanOrEqual(capped.out.length);
  });

  it('a chip blows above its tolerance, and what it held goes with it', () => {
    const f = calm({ surgeAt: 21, surgeAmp: 6 });
    const run = runToEnd(row({ kind: 'chip', turn: 0, chip: chip({ tolerance: 5, delay: 6 }) }), f, TOP);
    const blow = run.events.find((e) => e.kind === 'blow')!;
    expect(blow).toMatchObject({ x: 0, y: 0, t: 22, amp: 6 });
    expect(run.parts[0]!.blown).toBe(true);
    // The pulses IN sent at ticks 16 and 20 were still inside it.
    expect(run.ledger.destroyed).toBe(6 + 2 + 2);
    expect(outcome(run).headline).toBe('BLEW');
  });

  it('heat lowers what every part takes, chips too', () => {
    const p: Part = { kind: 'chip', turn: 0, chip: chip({ tolerance: 3 }) };
    const f = calm({ heat: { from: 10, drop: 2 } });
    expect(toleranceAt(p, f, 9)).toBe(3);
    expect(toleranceAt(p, f, 10)).toBe(1);
    expect(toleranceAt({ kind: 'clamp', turn: 0 }, f, 10)).toBe(PARTS.clamp.tolerance - 2);
    const run = runToEnd(row(p), f, TOP);
    expect(run.events.find((e) => e.kind === 'blow')!.t).toBe(13);
  });

  it('a chip is one-way: in at its dot only, and it turns four ways', () => {
    let p: Part = { kind: 'chip', turn: 0, chip: chip() };
    const seen = new Set<string>();
    for (let k = 0; k < 4; k++) {
      seen.add(sides(p).join());
      p = { kind: 'chip', turn: (k + 1) % 4, chip: p.chip };
    }
    expect(seen.size).toBe(4);
    const backwards = runToEnd(row({ kind: 'chip', turn: 2, chip: chip() }), calm(), TOP);
    expect(backwards.out).toEqual([]);
    expect(backwards.ledger.leaked).toBeGreaterThan(0);
    // A chip sealed with its pins at right angles bends the signal.
    const bend = chip({ pinIn: W, pinOut: S });
    expect(sides({ kind: 'chip', turn: 0, chip: bend })).toEqual([W, S]);
  });

  it('every unit IN sends is accounted for, with chips holding pulses', () => {
    const partArb: fc.Arbitrary<Part | null> = fc.oneof(
      { weight: 2, arbitrary: fc.constant(null) },
      { weight: 3, arbitrary: fc.constantFrom(...KINDS).chain((kind) => fc.nat({ max: PARTS[kind].turns - 1 }).map((turn) => ({ kind, turn }))) },
      {
        weight: 1,
        arbitrary: fc
          .record({ delay: fc.integer({ min: 1, max: 12 }), gain: fc.double({ min: 0, max: 1, noNaN: true }), cap: fc.integer({ min: 0, max: 8 }), tolerance: fc.integer({ min: 1, max: 20 }), turn: fc.nat({ max: 3 }) })
          .map(({ turn, ...c }) => ({ kind: 'chip' as const, turn, chip: chip(c) })),
      },
    );
    const forecastArb = fc.record({ heat: fc.boolean(), brownout: fc.boolean(), twin: fc.boolean() }).map(
      ({ heat, brownout, twin }): Forecast => ({
        period: 4,
        amp: 2,
        surgeAt: 42,
        surgeAmp: 12,
        length: 96,
        ...(heat ? { heat: { ...HEAT } } : {}),
        ...(brownout ? { brownout: { ...BROWNOUT } } : {}),
        ...(twin ? { extra: [{ t: 42 + TWIN_GAP, amp: 12, surge: true }] } : {}),
      }),
    );
    fc.assert(
      fc.property(fc.array(partArb, { minLength: COLS * ROWS, maxLength: COLS * ROWS }), forecastArb, (b, f) => {
        const run = startRun(b, f, TOP);
        while (run.t < f.length) {
          step(run);
          const l = run.ledger;
          expect(l.delivered + l.leaked + l.grounded + l.heat + l.destroyed + unsettled(run)).toBeCloseTo(l.sent, 9);
          for (const p of run.pulses) expect(p.amp).toBeGreaterThanOrEqual(FLOOR);
        }
      }),
      { numRuns: 150 },
    );
  }, 30_000);
});

describe('burn-in: what IN sends, and where the pins are', () => {
  it('pins move where IN sends from and where OUT listens', () => {
    expect(firstOut(row(wire), calm(), TOP)).not.toBeNull();
    expect(firstOut(row(wire), calm(), TOY_PINS)).toBeNull();
  });

  it('noise, a second surge and a brownout change what IN sends', () => {
    const f = calm({ surgeAt: 20, surgeAmp: 9, extra: [{ t: 7, amp: 3, surge: false }, { t: 26, amp: 9, surge: true }], brownout: { from: 40, amp: 1 } });
    expect(sentAt(f, 7)).toEqual({ amp: 3, surge: false });
    expect(sentAt(f, 20)).toEqual({ amp: 9, surge: true });
    expect(sentAt(f, 26)).toEqual({ amp: 9, surge: true });
    expect(sentAt(f, 36)).toEqual({ amp: 2, surge: false });
    expect(sentAt(f, 40)).toEqual({ amp: 1, surge: false });
    expect(sentAt(f, 41)).toBeNull();
  });

  it('a board that lights after the deadline is late, however well it holds', () => {
    const slow = row({ kind: 'chip', turn: 0, chip: chip({ delay: 30 }) });
    const o = outcome(runToEnd(slow, calm({ length: 96, deadline: RUSH }), TOP));
    expect(o.held).toBe(false);
    expect(o.headline).toBe('LATE');
    expect(outcome(runToEnd(row(wire), calm({ length: 96, deadline: RUSH }), TOP)).held).toBe(true);
  });

  it('a brownout can starve a board that halves the signal', () => {
    const halved = row({ kind: 'resistor', turn: 0 });
    const o = outcome(runToEnd(halved, calm({ length: 96, brownout: { ...BROWNOUT } }), TOP));
    expect(o.headline).toBe('FADED');
    expect(o.detail).toContain('dropped to 1');
  });
});

describe('burn-in: the rounds a seed makes', () => {
  it('are the same every time, with stresses where the rules put them', () => {
    for (let seed = 1; seed < 60; seed++) {
      const rounds = roundsOf(seed);
      expect(JSON.stringify(rounds)).toBe(JSON.stringify(structuredClone(roundsOf(seed))));
      expect(rounds).toHaveLength(ROUNDS);
      expect(rounds[0]!.stresses).toEqual([]);
      expect(rounds[0]!.pins).toEqual(TOY_PINS);
      expect(rounds[ROUNDS - 1]!.stresses).toHaveLength(2);
      expect(new Set(rounds[ROUNDS - 1]!.stresses).size).toBe(2);
      rounds.forEach((r, i) => {
        expect(r.forecast.surgeAmp).toBe(SURGES[i]);
        expect([38, 42, 46, 50]).toContain(r.forecast.surgeAt);
        if (i > 0 && i < ROUNDS - 1) expect(r.stresses).toHaveLength(1);
        // No stress twice running in the middle rounds.
        if (i > 1 && i < ROUNDS - 1) expect(r.stresses[0]).not.toBe(rounds[i - 1]!.stresses[0]);
        const noise = r.forecast.extra?.filter((x) => !x.surge) ?? [];
        expect(noise.length).toBe(r.stresses.includes('noise') ? NOISE.shots : 0);
        for (const x of noise) {
          expect(x.t % 2).toBe(1);
          expect(x.amp).toBeGreaterThanOrEqual(NOISE.min);
          expect(x.amp).toBeLessThanOrEqual(NOISE.max);
        }
        expect(r.forecast.deadline !== undefined).toBe(r.stresses.includes('rush'));
        expect(r.forecast.heat !== undefined).toBe(r.stresses.includes('heat'));
        expect(r.forecast.brownout !== undefined).toBe(r.stresses.includes('brownout'));
      });
    }
  });

  it('offer the same draft every time it is looked at', () => {
    const b = newBurnIn(7);
    const offers = offersOf(b);
    expect(offers).toHaveLength(OFFERS);
    for (const o of offers) expect(o).toHaveLength(OFFER_SIZE);
    expect(offersOf(structuredClone(b))).toEqual(offers);
  });
});

describe('burn-in: a run', () => {
  it('starts in the draft with the start kit, and a pick adds its parts', () => {
    const b = newBurnIn(3);
    expect(b.phase).toBe('draft');
    expect(b.stock).toEqual(START_KIT);
    expect(b.fuses).toBe(FUSES);
    const offer = offersOf(b)[1]!;
    expect(pick(b, 1)).toBe(true);
    expect(b.phase).toBe('build');
    const added = Object.fromEntries(Object.keys(START_KIT).map((k) => [k, offer.filter((x) => x === k).length]));
    for (const [k, n] of Object.entries(START_KIT)) expect(b.stock[k as keyof typeof START_KIT]).toBe(n + added[k]!);
    expect(pick(b, 0)).toBe(false);
  });

  it('pays for a part from hand, gives it back when it comes off, and turns it for nothing', () => {
    const b = newBurnIn(3);
    pick(b, 0);
    const clamps = b.stock.clamp;
    expect(setCell(b, 0, { kind: 'clamp', turn: 0 })).toBe(true);
    expect(b.stock.clamp).toBe(clamps - 1);
    expect(setCell(b, 0, { kind: 'clamp', turn: 1 })).toBe(true);
    expect(b.stock.clamp).toBe(clamps - 1);
    expect(setCell(b, 0, wire)).toBe(true);
    expect(b.stock.clamp).toBe(clamps);
    // Nothing left in hand: the cell keeps what it had.
    b.stock.resistor = 0;
    expect(setCell(b, 0, { kind: 'resistor', turn: 0 })).toBe(false);
    expect(b.board[0]).toEqual(wire);
    // A chip goes from hand to the board and back.
    const c = chip({ id: 9 });
    b.chips = [c];
    expect(setCell(b, 1, { kind: 'chip', turn: 0, chip: c })).toBe(true);
    expect(b.chips).toEqual([]);
    expect(setCell(b, 2, { kind: 'chip', turn: 0, chip: c })).toBe(false);
    clearBoard(b);
    expect(b.chips).toEqual([c]);
    expect(b.stock.clamp).toBe(clamps);
    expect(b.board.every((p) => p === null)).toBe(true);
  });

  it('seals a board that holds into a chip, and moves on to the next draft', () => {
    const b = newBurnIn(1);
    pick(b, 0);
    expect(layPath(b, [{ kind: 'capacitor', turn: 0 }])).toBe(true);
    const run = runRound(b);
    expect(outcome(run).held).toBe(true);
    const m = measure(b.board, roundOf(b).pins);
    const s = settle(b, run);
    expect(s.sealed).toMatchObject({ id: 1, delay: m.delay, gain: m.gain, cap: m.cap, tolerance: Math.floor(m.takes * HARDEN), depth: 1, parts: 1 });
    expect(s.earned).toEqual(['held']);
    expect(b.round).toBe(1);
    expect(b.phase).toBe('draft');
    expect(b.chips.map((c) => c.id)).toEqual([1]);
    expect(b.board.every((p) => p === null)).toBe(true);
    expect(b.best).toBe(1);
    // A chip sealed from a board takes more than the board did.
    expect(s.sealed!.tolerance).toBeGreaterThan(m.takes);
  });

  it('a board that fails costs a fuse and what blew; the last fuse ends the run', () => {
    const b = newBurnIn(1);
    pick(b, 0);
    layPath(b, []); // bare wire: the surge burns OUT
    const run = runRound(b);
    expect(outcome(run).held).toBe(false);
    let s = settle(b, run);
    expect(b.fuses).toBe(FUSES - 1);
    expect(b.phase).toBe('build');
    expect(b.round).toBe(0);
    expect(s.sealed).toBeNull();
    for (let k = 1; k < FUSES; k++) s = settle(b, runRound(b));
    expect(b.fuses).toBe(0);
    expect(b.phase).toBe('over');
    expect(settle(b, runRound(b)).sealed).toBeNull();
    // Another run keeps the record and the milestones, not the hand.
    b.earned = ['held'];
    newRun(b, 99);
    expect(b).toMatchObject({ phase: 'draft', round: 0, fuses: FUSES, chips: [], runs: 2, earned: ['held'], stock: START_KIT });
  });

  it('a part that blows on a failed board is lost', () => {
    const b = newBurnIn(1);
    pick(b, 0);
    layPath(b, [{ kind: 'clamp', turn: 0 }]); // the first surge is 8; a clamp takes 6
    const run = runRound(b);
    const blown = run.parts.filter((p) => p.blown).length;
    expect(blown).toBeGreaterThan(0);
    expect(b.fuses).toBe(FUSES);
    const s = settle(b, run);
    expect(s.lost).toBe(blown);
    expect(b.board.filter(Boolean).length).toBe(run.board.filter(Boolean).length - blown);
  });

  it('a chip on a board that holds is a milestone; two make a chip of chips', () => {
    const b = newBurnIn(1);
    draftBest(b);
    layPath(b, [{ kind: 'capacitor', turn: 0 }]);
    settle(b, runRound(b));
    draftBest(b);
    let s = null;
    for (const front of fronts(b).filter((f) => f.length === 1 && f[0]!.kind === 'chip')) {
      const t = structuredClone(b);
      layPath(t, front);
      if (!outcome(runRound(t)).held) continue;
      layPath(b, front);
      s = settle(b, runRound(b));
      break;
    }
    expect(s?.earned).toEqual(['chip']);
    expect(s?.sealed?.depth).toBe(2);
  });

  it('a whole run, played by the simple player, ends done or over with its milestones in order', () => {
    let done = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const b = newBurnIn(seed);
      autoPlay(b, 40);
      expect(['done', 'over']).toContain(b.phase);
      if (b.phase === 'done') {
        done += 1;
        expect(b.round).toBe(ROUNDS);
        expect(b.earned).toContain('final');
        expect(b.earned.includes('clean')).toBe(b.fuses === FUSES);
      } else expect(b.earned).not.toContain('final');
      if (b.earned.includes('round5')) expect(b.best).toBeGreaterThanOrEqual(5);
      expect(new Set(b.earned).size).toBe(b.earned.length);
      expect(b.earned[0] ?? 'held').toBe('held');
    }
    // The simple player can finish some runs and not all: the game has room either side.
    expect(done).toBeGreaterThan(0);
    expect(done).toBeLessThan(40);
  });
});

describe('burn-in: sealing', () => {
  it('measures a bare wire as instant, whole and taking what its weakest part takes', () => {
    const m = measure(row(wire), TOP);
    expect(m.gain).toBe(1);
    expect(m.delay).toBeGreaterThanOrEqual(1);
    const c = seal(row(wire), TOP, 4);
    expect(c).toMatchObject({ id: 4, pinIn: W, pinOut: E, parts: 0, depth: 1 });
  });
});

describe('burn-in: the save', () => {
  it('reads back a run as it was', () => {
    const b = newBurnIn(5);
    autoPlay(b, 3);
    if (b.phase === 'draft') draftBest(b);
    if (b.phase === 'build') layPath(b, fronts(b)[0] ?? []);
    const back = loadBurnIn(JSON.parse(JSON.stringify(b)));
    expect(back).toEqual(b);
  });

  it('starts fresh on anything malformed or inconsistent', () => {
    const b: BurnIn = newBurnIn(5);
    const good = JSON.parse(JSON.stringify(b));
    expect(loadBurnIn(good)).toEqual(b);
    const bad: unknown[] = [
      null,
      [],
      { ...good, seed: -1 },
      { ...good, phase: 'won' },
      { ...good, phase: 'done' },
      { ...good, fuses: 0 },
      { ...good, stock: { ...good.stock, clamp: -1 } },
      { ...good, board: good.board.slice(1) },
      { ...good, board: [{ kind: 'rock', turn: 0 }, ...good.board.slice(1)] },
      { ...good, chips: [chip({ id: 3 })], nextChip: 2 },
      { ...good, chips: [chip(), chip()], nextChip: 5 },
      { ...good, chips: [chip({ pinIn: E, pinOut: E })], nextChip: 5 },
      { ...good, chips: [chip()], nextChip: 5, board: [{ kind: 'chip', turn: 0, chip: chip() }, ...good.board.slice(1)] },
    ];
    for (const raw of bad) expect(loadBurnIn(raw)).toBeNull();
    expect(loadBurnIn({ ...good, earned: ['held', 'held', 'nope', 'final'] })!.earned).toEqual(['held', 'final']);
  });
});
