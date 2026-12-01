import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { drawBoard, EXAMPLES, exampleById, parseBoard } from '../../src/toys/circuit/layouts.ts';
import {
  type Board,
  COLS,
  E,
  emptyBoard,
  FLOOR,
  type Forecast,
  FORECAST,
  KINDS,
  N,
  OUT_ROW,
  outcome,
  PARTS,
  type Part,
  ROWS,
  runToEnd,
  S,
  sides,
  startRun,
  step,
  toleranceAt,
  turned,
  unsettled,
  W,
} from '../../src/toys/circuit/sim.ts';

const board = (id: string): Board => parseBoard(exampleById(id)!.rows);
/** Steady pulses only: no surge in the run. */
const calm = (amp = 2, length = 60): Forecast => ({ period: 4, amp, surgeAt: -1, surgeAmp: 0, length });
const kinds = (run: ReturnType<typeof startRun>, kind: string) => run.events.filter((e) => e.kind === kind);

describe('the circuit toy: parts', () => {
  it('every part turns through its own shapes and back', () => {
    for (const kind of KINDS) {
      let p: Part = { kind, turn: 0 };
      const seen = new Set<string>();
      for (let i = 0; i < PARTS[kind].turns; i++) {
        seen.add(sides(p).join());
        p = turned(p);
      }
      expect(seen.size).toBe(PARTS[kind].turns);
      expect(p.turn).toBe(0);
    }
    expect(sides({ kind: 'splitter', turn: 0 })).toEqual([E, S, W]);
    expect(sides({ kind: 'wire', turn: 2 })).toEqual([N, E]);
  });

  it('a wire carries the signal from IN to OUT, a cell a tick', () => {
    const run = runToEnd(board('bare'), calm());
    // Nine cells from IN to OUT: sent at tick 0, OUT at tick 10.
    expect(run.out[0]).toEqual({ t: 10, amp: 2 });
    expect(kinds(run, 'blow')).toEqual([]);
    expect(outcome(run).firstLit).toBe(10);
  });

  it('a wire blows above 4 and leaves a gap that leaks', () => {
    const run = runToEnd(board('bare'));
    const [blow] = kinds(run, 'blow');
    expect(blow).toMatchObject({ x: 0, y: 1, amp: 12, t: FORECAST.surgeAt + 1 });
    expect(run.parts[COLS]!.blown).toBe(true);
    expect(kinds(run, 'leak').some((e) => e.x === 0 && e.y === 1 && e.t > blow!.t)).toBe(true);
    expect(outcome(run)).toMatchObject({ held: false, headline: 'BLEW' });
    expect(outcome(run).detail).toContain('wire at A2');
  });

  it('a resistor halves every pulse, and a clamp grounds all but 2', () => {
    const run = runToEnd(board('clamped'));
    expect(new Set(run.out.map((o) => o.amp))).toEqual(new Set([1, 2]));
    // The surge: 12, halved to 6, clamped to 2; the other 4 go to ground.
    expect(run.ledger.grounded).toBe(4);
    expect(kinds(run, 'blow')).toEqual([]);
    expect(outcome(run).held).toBe(true);
  });

  it('a splitter splits a pulse, and joins two that arrive together', () => {
    const run = runToEnd(board('split'));
    expect(run.out.every((o) => o.amp === 2 || o.amp === 4)).toBe(true);
    expect(run.out.some((o) => o.amp === 4)).toBe(true); // the two clamped halves of the surge, back together
    expect(run.burnt).toBe(false);
    expect(run.ledger.leaked).toBe(0);
    expect(outcome(run).held).toBe(true);
  });

  it('a capacitor soaks up a pulse and lets it out 2 a tick', () => {
    const run = runToEnd(board('reservoir'));
    // The surge halved to 6 comes out as three ticks of 2 in a row.
    const twos = run.out.filter((o) => o.amp === 2).map((o) => o.t);
    expect(twos).toHaveLength(3);
    expect(twos[2]! - twos[0]!).toBe(2);
    expect(outcome(run).held).toBe(true);
  });

  it('a capacitor blows holding more than 8', () => {
    const b = parseBoard(['......', 'C┐....', '.|....', '.|....', '.└----', '......']);
    const run = runToEnd(b);
    expect(kinds(run, 'blow')[0]).toMatchObject({ x: 0, y: 1 });
    expect(outcome(run).held).toBe(false);
  });

  it('pulses that meet with nowhere to go collide', () => {
    const b = emptyBoard();
    b[2 * COLS + 2] = { kind: 'wire', turn: 0 };
    const run = startRun(b, calm(0, 4));
    run.pulses = [
      { x: 2, y: 2, from: W, amp: 1, surge: false },
      { x: 2, y: 2, from: E, amp: 1, surge: false },
    ];
    step(run);
    expect(kinds(run, 'collide')).toEqual([{ t: 0, kind: 'collide', x: 2, y: 2, amp: 2 }]);
    expect(run.ledger.heat).toBe(2);
  });

  it('a pulse leaks onto an empty cell or a side a part lacks', () => {
    const b = emptyBoard();
    b[1 * COLS + 0] = { kind: 'wire', turn: 1 }; // up and down only: IN comes from the west
    const run = runToEnd(b, calm(2, 8));
    expect(kinds(run, 'leak')[0]).toMatchObject({ x: 0, y: 1, side: W });
    expect(outcome(runToEnd(emptyBoard())).headline).toBe('NO SIGNAL');
  });

  it('OUT burns out above 4', () => {
    const run = startRun(emptyBoard(), calm(0, 4));
    run.pulses = [{ x: COLS, y: OUT_ROW, from: W, amp: 5, surge: true }];
    step(run);
    expect(run.burnt).toBe(true);
    while (run.t < run.forecast.length) step(run);
    expect(outcome(run)).toMatchObject({ held: false, headline: 'BLEW' });
    expect(outcome(run).detail).toContain('burnt out');
  });
});

describe('the circuit toy: runs', () => {
  it('every example ends the way its note says', () => {
    const held = Object.fromEntries(EXAMPLES.map((e) => [e.id, outcome(runToEnd(parseBoard(e.rows))).held]));
    expect(held).toEqual({ bare: false, clamped: true, split: true, reservoir: true });
  });

  it('a run is the same every time', () => {
    const a = runToEnd(board('split'));
    const b = runToEnd(board('split'));
    expect(b.events).toEqual(a.events);
    expect(b.out).toEqual(a.out);
  });

  it('the board text reads back as itself', () => {
    for (const e of EXAMPLES) expect(drawBoard(parseBoard(e.rows))).toEqual(e.rows);
    expect(() => parseBoard(['......'])).toThrow();
    expect(() => parseBoard(['......', '..X...', '......', '......', '......', '......'])).toThrow(/unknown part/);
  });

  it('a run never changes the board it was given', () => {
    const b = board('bare');
    const before = JSON.stringify(b);
    runToEnd(b);
    expect(JSON.stringify(b)).toBe(before);
  });
});

const partArb: fc.Arbitrary<Part | null> = fc.oneof(
  { weight: 2, arbitrary: fc.constant(null) },
  { weight: 3, arbitrary: fc.constantFrom(...KINDS).chain((kind) => fc.nat({ max: PARTS[kind].turns - 1 }).map((turn) => ({ kind, turn }))) },
);
const boardArb = fc.array(partArb, { minLength: COLS * ROWS, maxLength: COLS * ROWS });

describe('the circuit toy: invariants on any board', () => {
  it('every unit IN sends is accounted for at every tick', () => {
    fc.assert(
      fc.property(boardArb, (b) => {
        const run = startRun(b);
        while (run.t < run.forecast.length) {
          step(run);
          const l = run.ledger;
          const settled = l.delivered + l.leaked + l.grounded + l.heat + l.destroyed + unsettled(run);
          expect(settled).toBeCloseTo(l.sent, 9);
          for (const p of run.pulses) expect(p.amp).toBeGreaterThanOrEqual(FLOOR);
          for (const s of run.parts) expect(s.charge).toBeGreaterThanOrEqual(0);
          // At most one pulse per side of every cell, plus OUT.
          expect(run.pulses.length).toBeLessThanOrEqual(4 * COLS * ROWS + 1);
        }
      }),
      { numRuns: 200 },
    );
  }, 30_000); // 200 random boards run to the end: slow on a CI runner

  it('a part that blew stays blown, and only a part that took too much blows', () => {
    fc.assert(
      fc.property(boardArb, (b) => {
        const run = runToEnd(b);
        for (const e of run.events.filter((x) => x.kind === 'blow')) {
          const part = b[e.y * COLS + e.x]!;
          expect(e.amp).toBeGreaterThan(toleranceAt(part, FORECAST, e.t));
          expect(run.parts[e.y * COLS + e.x]!.blown).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });
});
