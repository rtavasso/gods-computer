// The circuit toy: the first test of universe one (docs/brief.md, "Universe one:
// the circuit roguelike"). A 6x6 board, five kinds of part, pulses that move one
// cell a tick, and one surge the forecast shows coming. There is no goal: you
// wire IN to OUT, press RUN, and watch the board hold or blow.
//
// Pure and deterministic: no DOM, no clock, no randomness. The page steps a Run
// in real time and draws it; the tests and the screenshot frames step the same Run.
//
// Rules (every number here is the toy's, untuned):
// - A pulse moves one cell a tick. A part takes everything that arrives in a tick
//   at once, adds it up, and sends it out of its sides that had nothing arrive.
//   With two free sides it splits evenly; with none, the pulses collide and fizzle.
// - Each part takes so much in one tick. More and it blows, and from then on it is
//   a gap in the circuit.
// - A pulse that runs onto an empty cell, a side a part doesn't have, a blown part
//   or the edge of the board leaks away. Anything under 0.25 is lost as heat.
// - IN sends 2 every 4 ticks, and once, the surge: 12. OUT lights at 1 or more and
//   burns out above 4. The board holds if OUT never burns and still lights twice
//   in the last 24 ticks.

/** Sides of a cell: north, east, south, west. */
export type Side = 0 | 1 | 2 | 3;
export const N: Side = 0;
export const E: Side = 1;
export const S: Side = 2;
export const W: Side = 3;
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;
export const opposite = (s: Side): Side => ((s + 2) % 4) as Side;

export type Kind = 'wire' | 'splitter' | 'resistor' | 'capacitor' | 'clamp';
export const KINDS: readonly Kind[] = ['wire', 'splitter', 'resistor', 'capacitor', 'clamp'];

export interface PartSpec {
  name: string;
  /** The most it takes in one tick (a capacitor: the most charge it holds). */
  tolerance: number;
  /** How many ways it can be turned. */
  turns: number;
  /** One line for the parts tray. */
  about: string;
}

export const PARTS: Readonly<Record<Kind, PartSpec>> = {
  wire: { name: 'Wire', tolerance: 4, turns: 6, about: 'Carries a pulse through, straight or round a corner. Blows above 4.' },
  splitter: { name: 'Splitter', tolerance: 12, turns: 4, about: 'Splits a pulse between its two other legs, or joins two that arrive together. Blows above 12.' },
  resistor: { name: 'Resistor', tolerance: 12, turns: 2, about: 'Halves every pulse. Blows above 12.' },
  capacitor: { name: 'Capacitor', tolerance: 8, turns: 2, about: 'Soaks up a pulse and lets it out 2 a tick. Blows holding more than 8.' },
  clamp: { name: 'Clamp', tolerance: 6, turns: 2, about: 'Lets 2 through and sends the rest to ground. Blows above 6.' },
};

export const COLS = 6;
export const ROWS = 6;
/** Row of the IN pin (left edge) and the OUT pin (right edge). */
export const IN_ROW = 1;
export const OUT_ROW = 4;

export interface Forecast {
  /** IN sends `amp` every `period` ticks, all run long. */
  period: number;
  amp: number;
  /** The one surge. */
  surgeAt: number;
  surgeAmp: number;
  /** Ticks in a run. */
  length: number;
}

export const FORECAST: Forecast = { period: 4, amp: 2, surgeAt: 42, surgeAmp: 12, length: 96 };

/** OUT lights at this much in a tick, and burns out above `OUT_LIMIT`. */
export const LIT_AT = 1;
export const OUT_LIMIT = 4;
/** Pulses smaller than this are lost as heat. */
export const FLOOR = 0.25;
/** The board holds if OUT lit at least this often in the last `TAIL` ticks. */
export const TAIL = 24;
export const TAIL_LIGHTS = 2;
/** A clamp lets this much through; a capacitor lets out this much a tick. */
export const CLAMP_PASS = 2;
export const CAP_RATE = 2;

export interface Part {
  kind: Kind;
  /** 0 .. turns-1. */
  turn: number;
}

/** A board: ROWS x COLS cells, row by row. */
export type Board = readonly (Part | null)[];

export function emptyBoard(): (Part | null)[] {
  return Array.from({ length: COLS * ROWS }, () => null);
}

export const cellIndex = (x: number, y: number): number => y * COLS + x;

/** Wire turns: two straights, then the four corners. */
const WIRE_SIDES: readonly (readonly Side[])[] = [
  [W, E],
  [N, S],
  [N, E],
  [E, S],
  [S, W],
  [W, N],
];

/** The sides a part connects on. */
export function sides(part: Part): readonly Side[] {
  switch (part.kind) {
    case 'wire':
      return WIRE_SIDES[part.turn % 6]!;
    case 'splitter': {
      // A T: every side but the one the turn names.
      const missing = (part.turn % 4) as Side;
      return ([N, E, S, W] as Side[]).filter((s) => s !== missing);
    }
    default:
      return part.turn % 2 === 0 ? [W, E] : [N, S];
  }
}

export function turned(part: Part): Part {
  return { kind: part.kind, turn: (part.turn + 1) % PARTS[part.kind].turns };
}

/** A pulse on its way into cell (x, y) through side `from` of that cell. */
export interface Pulse {
  x: number;
  y: number;
  from: Side;
  amp: number;
  /** Came from the surge, so it is drawn hot. */
  surge: boolean;
}

export type EventKind =
  | 'blow' // a part took too much
  | 'leak' // a pulse ran off the circuit
  | 'ground' // a clamp grounded the excess
  | 'heat' // a resistor's half, or a pulse too small to go on
  | 'collide' // pulses met with nowhere to go
  | 'lit' // OUT lit
  | 'burn'; // OUT took too much

export interface RunEvent {
  t: number;
  kind: EventKind;
  /** The cell, or -1 / COLS for the pins. */
  x: number;
  y: number;
  amp: number;
  /** Which side of the cell it happened on, for leaks. */
  side?: Side;
}

export interface PartState {
  blown: boolean;
  blownAt: number | null;
  /** A capacitor's charge, and the side it lets it out of. */
  charge: number;
  outSide: Side | null;
  /** The charge came from the surge, so it is let out hot. */
  hot: boolean;
  /** The most this part took in one tick this run. */
  peak: number;
}

export interface Ledger {
  sent: number;
  delivered: number;
  leaked: number;
  grounded: number;
  heat: number;
  /** Lost inside parts that blew. */
  destroyed: number;
}

export interface Run {
  board: Board;
  forecast: Forecast;
  /** Ticks done. */
  t: number;
  /** Pulses in flight: each arrives at the next step. */
  pulses: Pulse[];
  parts: PartState[];
  /** OUT's total this run, per tick it received anything. */
  out: { t: number; amp: number }[];
  burnt: boolean;
  events: RunEvent[];
  ledger: Ledger;
}

export function startRun(board: Board, forecast: Forecast = FORECAST): Run {
  return {
    board: board.map((p) => (p ? { ...p } : null)),
    forecast,
    t: 0,
    pulses: [],
    parts: board.map(() => ({ blown: false, blownAt: null, charge: 0, outSide: null, hot: false, peak: 0 })),
    out: [],
    burnt: false,
    events: [],
    ledger: { sent: 0, delivered: 0, leaked: 0, grounded: 0, heat: 0, destroyed: 0 },
  };
}

export const finished = (run: Run): boolean => run.t >= run.forecast.length;

/** What IN sends at tick t. */
export function sentAt(f: Forecast, t: number): { amp: number; surge: boolean } | null {
  if (t === f.surgeAt) return { amp: f.surgeAmp, surge: true };
  if (t % f.period === 0) return { amp: f.amp, surge: false };
  return null;
}

interface Arrival {
  total: number;
  sides: Set<Side>;
  surge: boolean;
}

/** One tick: every pulse in flight arrives, the parts act, IN sends. */
export function step(run: Run): void {
  if (finished(run)) return;
  const t = run.t;
  const next = new Map<string, Pulse>();
  const send = (x: number, y: number, side: Side, amp: number, surge: boolean) => {
    // Out of cell (x, y) through `side`.
    if (amp < FLOOR) {
      run.ledger.heat += amp;
      if (amp > 0) run.events.push({ t, kind: 'heat', x, y, amp });
      return;
    }
    const nx = x + DX[side];
    const ny = y + DY[side];
    const key = `${nx},${ny},${side}`;
    const had = next.get(key);
    if (had) {
      had.amp += amp;
      had.surge ||= surge;
    } else next.set(key, { x: nx, y: ny, from: opposite(side), amp, surge });
  };

  // 1. Arrivals, grouped by cell.
  const arrivals = new Map<number, Arrival>();
  let outThisTick = 0;
  for (const p of run.pulses) {
    if (p.x === COLS && p.y === OUT_ROW && p.from === W) {
      outThisTick += p.amp;
      continue;
    }
    if (p.x < 0 || p.x >= COLS || p.y < 0 || p.y >= ROWS) {
      leak(run, t, p.x - DX[opposite(p.from)], p.y - DY[opposite(p.from)], opposite(p.from), p.amp);
      continue;
    }
    const i = cellIndex(p.x, p.y);
    const part = run.board[i];
    const state = run.parts[i]!;
    if (!part || state.blown || !sides(part).includes(p.from)) {
      leak(run, t, p.x, p.y, p.from, p.amp);
      continue;
    }
    const a = arrivals.get(i) ?? { total: 0, sides: new Set<Side>(), surge: false };
    a.total += p.amp;
    a.sides.add(p.from);
    a.surge ||= p.surge;
    arrivals.set(i, a);
  }

  // 2. OUT.
  if (outThisTick > 0) {
    run.ledger.delivered += outThisTick;
    run.out.push({ t, amp: outThisTick });
    if (outThisTick > OUT_LIMIT && !run.burnt) {
      run.burnt = true;
      run.events.push({ t, kind: 'burn', x: COLS, y: OUT_ROW, amp: outThisTick });
    } else if (outThisTick >= LIT_AT && !run.burnt) {
      run.events.push({ t, kind: 'lit', x: COLS, y: OUT_ROW, amp: outThisTick });
    }
  }

  // 3. Parts act, in board order, so a run is the same every time.
  for (let i = 0; i < run.board.length; i++) {
    const part = run.board[i];
    if (!part) continue;
    const state = run.parts[i]!;
    if (state.blown) continue;
    const x = i % COLS;
    const y = Math.floor(i / COLS);
    const a = arrivals.get(i);
    if (part.kind === 'capacitor') {
      if (a) {
        state.peak = Math.max(state.peak, a.total);
        state.charge += a.total;
        state.hot ||= a.surge;
        const free = sides(part).filter((s) => !a.sides.has(s));
        if (free.length === 1) state.outSide = free[0]!;
        if (state.charge > PARTS.capacitor.tolerance) {
          blow(run, t, i, x, y, state.charge);
          state.charge = 0;
          continue;
        }
      }
      if (state.charge > 0) {
        if (state.outSide === null) {
          // Charged from both sides at once: nowhere to let it out.
          run.ledger.heat += state.charge;
          run.events.push({ t, kind: 'collide', x, y, amp: state.charge });
          state.charge = 0;
          state.hot = false;
        } else {
          const amp = Math.min(state.charge, CAP_RATE);
          state.charge -= amp;
          send(x, y, state.outSide, amp, state.hot);
          if (state.charge === 0) state.hot = false;
        }
      }
      continue;
    }
    if (!a) continue;
    state.peak = Math.max(state.peak, a.total);
    if (a.total > PARTS[part.kind].tolerance) {
      blow(run, t, i, x, y, a.total);
      continue;
    }
    const free = sides(part).filter((s) => !a.sides.has(s));
    if (free.length === 0) {
      run.ledger.heat += a.total;
      run.events.push({ t, kind: 'collide', x, y, amp: a.total });
      continue;
    }
    let amp = a.total;
    if (part.kind === 'resistor') {
      run.ledger.heat += amp / 2;
      run.events.push({ t, kind: 'heat', x, y, amp: amp / 2 });
      amp /= 2;
    } else if (part.kind === 'clamp' && amp > CLAMP_PASS) {
      run.ledger.grounded += amp - CLAMP_PASS;
      run.events.push({ t, kind: 'ground', x, y, amp: amp - CLAMP_PASS });
      amp = CLAMP_PASS;
    }
    for (const s of free) send(x, y, s, amp / free.length, a.surge);
  }

  // 4. IN sends into the first cell of its row.
  const sent = sentAt(run.forecast, t);
  if (sent) {
    run.ledger.sent += sent.amp;
    send(-1, IN_ROW, E, sent.amp, sent.surge);
  }

  run.pulses = [...next.values()];
  run.t = t + 1;
}

function leak(run: Run, t: number, x: number, y: number, side: Side, amp: number): void {
  run.ledger.leaked += amp;
  run.events.push({ t, kind: 'leak', x, y, amp, side });
}

function blow(run: Run, t: number, i: number, x: number, y: number, amp: number): void {
  const state = run.parts[i]!;
  state.blown = true;
  state.blownAt = t;
  run.ledger.destroyed += amp;
  run.events.push({ t, kind: 'blow', x, y, amp });
}

/** Charge held in capacitors plus pulses in flight: what the ledger hasn't settled yet. */
export function unsettled(run: Run): number {
  let n = 0;
  for (const p of run.pulses) n += p.amp;
  for (const s of run.parts) n += s.charge;
  return n;
}

export function runToEnd(board: Board, forecast: Forecast = FORECAST): Run {
  const run = startRun(board, forecast);
  while (!finished(run)) step(run);
  return run;
}

/** A cell's name as the board's silkscreen prints it: columns A-F, rows 1-6. */
export const cellName = (x: number, y: number): string => `${String.fromCharCode(65 + x)}${y + 1}`;

export interface Outcome {
  held: boolean;
  headline: string;
  detail: string;
  /** First tick OUT lit, if it ever did. */
  firstLit: number | null;
}

export function outcome(run: Run): Outcome {
  const f = run.forecast;
  const lights = run.out.filter((o) => o.amp >= LIT_AT && o.amp <= OUT_LIMIT);
  const firstLit = lights[0]?.t ?? null;
  const late = lights.filter((o) => o.t >= f.length - TAIL).length;
  const blown = run.events.filter((e) => e.kind === 'blow');
  const first = blown[0];
  const firstName = first ? `the ${PARTS[run.board[cellIndex(first.x, first.y)]!.kind].name.toLowerCase()} at ${cellName(first.x, first.y)}` : '';
  if (run.burnt) {
    const burn = run.events.find((e) => e.kind === 'burn')!;
    return { held: false, headline: 'BLEW', detail: `OUT took ${fmt(burn.amp)} at once and burnt out; it takes ${OUT_LIMIT}.`, firstLit };
  }
  if (firstLit === null) {
    return { held: false, headline: 'NO SIGNAL', detail: first ? `Nothing reached OUT, and ${firstName} blew.` : 'Nothing reached OUT. Wire IN to OUT.', firstLit };
  }
  if (late < TAIL_LIGHTS) {
    return { held: false, headline: 'BLEW', detail: first ? `The surge broke the circuit: ${firstName} blew.` : 'The signal stopped reaching OUT.', firstLit };
  }
  const lost = blown.length > 0 ? ` It cost ${blown.length === 1 ? firstName : `${blown.length} parts`}, but the signal still gets through.` : '';
  return { held: true, headline: 'HELD', detail: `The board took the surge of ${fmt(f.surgeAmp)}.${lost}`, firstLit };
}

export function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}
