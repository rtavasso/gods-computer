// Burn-In: universe one (docs/brief.md, "Universe one: the circuit roguelike";
// docs/universes/burn-in.md). A run is eight rounds. Each round you draft parts,
// wire a board from IN to OUT, and run it against a forecast you can see in
// full: a surge, and from round two another stress (noise, a brownout, heat or a
// second surge). A board that holds is sealed into a chip, a single part you can
// build the next boards from, weaknesses included. A board that fails costs a
// fuse; three gone ends the run.
//
// Pure and deterministic: every random choice comes from the run's seed. The
// rules of the board itself are the circuit toy's (src/toys/circuit/sim.ts).
//
// Every number here is PROVISIONAL and untuned (D-050).
import {
  type Board,
  type Chip,
  COLS,
  E,
  emptyBoard,
  type Forecast,
  type Kind,
  outcome,
  type Outcome,
  type Part,
  type Pins,
  ROWS,
  runToEnd,
  type Run,
  type Shot,
  W,
} from '../toys/circuit/sim.ts';

export const ROUNDS = 8;
export const FUSES = 3;
/** The parts a draft can offer. Wire is free and never runs out. */
export type Drafted = Exclude<Kind, 'wire'>;
export const DRAFTED: readonly Drafted[] = ['splitter', 'resistor', 'capacitor', 'clamp'];
/** What every run starts with, beside unlimited wire. */
export const START_KIT: Readonly<Record<Drafted, number>> = { splitter: 0, resistor: 1, capacitor: 1, clamp: 1 };
/** Each round's draft: pick one of this many offers, each this many parts. */
export const OFFERS = 3;
export const OFFER_SIZE = 2;
/** The surge in each round. */
export const SURGES: readonly number[] = [8, 10, 12, 12, 14, 16, 18, 24];
/** Sealing hardens a board: its chip takes half again what the board took. */
export const HARDEN = 1.5;
/** Ticks in a round, as the toy. */
export const LENGTH = 96;

export type StressId = 'noise' | 'brownout' | 'heat' | 'twin' | 'rush';
export const STRESSES: Readonly<Record<StressId, { name: string; about: string }>> = {
  noise: { name: 'Noise', about: 'IN sends six stray pulses of 1 to 3 between its steady ones.' },
  brownout: { name: 'Brownout', about: 'From tick 60, IN sends only 1 at a time; OUT lights at 1.' },
  heat: { name: 'Heat', about: 'From tick 30, every part takes 2 less before it blows.' },
  twin: { name: 'Twin surge', about: 'A second surge as big as the first, 6 ticks after it.' },
  rush: { name: 'Rush', about: 'OUT must light by tick 24: a slow board fails however well it holds.' },
};
const STRESS_IDS: readonly StressId[] = ['noise', 'brownout', 'heat', 'twin', 'rush'];
export const RUSH = 24;
export const BROWNOUT = { from: 60, amp: 1 } as const;
export const HEAT = { from: 30, drop: 2 } as const;
export const NOISE = { shots: 6, min: 1, max: 3 } as const;
export const TWIN_GAP = 6;

export type MilestoneId = 'held' | 'chip' | 'round5' | 'nested' | 'clean' | 'final';

export interface Round {
  pins: Pins;
  forecast: Forecast;
  stresses: StressId[];
}

export type Phase = 'draft' | 'build' | 'over' | 'done';

export interface BurnIn {
  /** This run's seed: rounds and drafts come from it. */
  seed: number;
  /** The round being played, from 0; ROUNDS once the run is done. */
  round: number;
  phase: Phase;
  /** Drafted parts in hand (wire is unlimited and not counted). */
  stock: Record<Drafted, number>;
  /** Chips in hand. Chips on the board are on the board. */
  chips: Chip[];
  fuses: number;
  /** The board being built. */
  board: (Part | null)[];
  /** Chips sealed so far, in this universe: the next chip's number. */
  nextChip: number;
  /** Runs started in this universe. */
  runs: number;
  /** The most rounds held in one run. */
  best: number;
  /** Milestones earned in this universe, in the order they came. */
  earned: MilestoneId[];
}

/** What a finished round did. */
export interface Settled {
  outcome: Outcome;
  /** The chip a held board was sealed into. */
  sealed: Chip | null;
  /** Parts lost when the board failed: what blew. */
  lost: number;
  /** Milestones earned for the first time by this round. */
  earned: MilestoneId[];
}

// ---- randomness ----

/** mulberry32: small, fast and the same everywhere. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickOf = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;

// ---- rounds ----

const roundCache = new Map<number, Round[]>();

/** The eight rounds a seed makes: the same every time. */
export function roundsOf(seed: number): Round[] {
  const hit = roundCache.get(seed);
  if (hit) return hit;
  const r = rng(seed);
  const rounds: Round[] = [];
  let last: StressId | null = null;
  for (let i = 0; i < ROUNDS; i++) {
    const pins: Pins =
      i === 0 ? { in: { edge: W, at: 1 }, out: { edge: E, at: 4 } } : { in: { edge: W, at: Math.floor(r() * ROWS) }, out: { edge: E, at: Math.floor(r() * ROWS) } };
    const surgeAt = pickOf(r, [38, 42, 46, 50]);
    let stresses: StressId[] = [];
    if (i > 0 && i < ROUNDS - 1) {
      const pool = STRESS_IDS.filter((s) => s !== last);
      stresses = [pickOf(r, pool)];
    } else if (i === ROUNDS - 1) {
      const a = pickOf(r, STRESS_IDS);
      const b = pickOf(
        r,
        STRESS_IDS.filter((s) => s !== a),
      );
      stresses = [a, b];
    }
    last = stresses[stresses.length - 1] ?? null;
    rounds.push({ pins, stresses, forecast: forecastFor(r, SURGES[i]!, surgeAt, stresses) });
  }
  roundCache.set(seed, rounds);
  return rounds;
}

function forecastFor(r: () => number, surgeAmp: number, surgeAt: number, stresses: readonly StressId[]): Forecast {
  const f: Forecast = { period: 4, amp: 2, surgeAt, surgeAmp, length: LENGTH };
  const extra: Shot[] = [];
  if (stresses.includes('twin')) extra.push({ t: surgeAt + TWIN_GAP, amp: surgeAmp, surge: true });
  if (stresses.includes('noise')) {
    const taken = new Set([surgeAt, ...extra.map((x) => x.t)]);
    while (extra.filter((x) => !x.surge).length < NOISE.shots) {
      const t = 5 + 2 * Math.floor(r() * 42); // odd ticks, 5 to 87: never a steady pulse's
      if (taken.has(t)) continue;
      taken.add(t);
      extra.push({ t, amp: NOISE.min + Math.floor(r() * (NOISE.max - NOISE.min + 1)), surge: false });
    }
  }
  if (extra.length > 0) f.extra = extra.sort((a, b) => a.t - b.t);
  if (stresses.includes('brownout')) f.brownout = { ...BROWNOUT };
  if (stresses.includes('heat')) f.heat = { ...HEAT };
  if (stresses.includes('rush')) f.deadline = RUSH;
  return f;
}

/** The round being played (the last one once the run is done). */
export const roundOf = (b: BurnIn): Round => roundsOf(b.seed)[Math.min(b.round, ROUNDS - 1)]!;

/** The draft on offer in the current round: the same every time it is looked at. */
export function offersOf(b: BurnIn): Drafted[][] {
  const r = rng((b.seed ^ 0x9e3779b9) + b.round * 7919);
  return Array.from({ length: OFFERS }, () => Array.from({ length: OFFER_SIZE }, () => pickOf(r, DRAFTED)).sort());
}

// ---- a run ----

export function newBurnIn(seed: number): BurnIn {
  return {
    seed,
    round: 0,
    phase: 'draft',
    stock: { ...START_KIT },
    chips: [],
    fuses: FUSES,
    board: emptyBoard(),
    nextChip: 1,
    runs: 1,
    best: 0,
    earned: [],
  };
}

/** Start another run in the same universe: chips and parts go, the record and milestones stay. */
export function newRun(b: BurnIn, seed: number): void {
  b.seed = seed;
  b.round = 0;
  b.phase = 'draft';
  b.stock = { ...START_KIT };
  b.chips = [];
  b.fuses = FUSES;
  b.board = emptyBoard();
  b.runs += 1;
}

export function pick(b: BurnIn, i: number): boolean {
  if (b.phase !== 'draft') return false;
  const offer = offersOf(b)[i];
  if (!offer) return false;
  for (const k of offer) b.stock[k] += 1;
  b.phase = 'build';
  return true;
}

/** Take a part off the board and back into hand (blown or not). */
function giveBack(b: BurnIn, p: Part): void {
  if (p.kind === 'chip') b.chips.push(p.chip);
  else if (p.kind !== 'wire') b.stock[p.kind] += 1;
}

/** Can this part go on the board from what's in hand? */
export function inHand(b: BurnIn, p: Part): boolean {
  if (p.kind === 'wire') return true;
  if (p.kind === 'chip') return b.chips.some((c) => c.id === p.chip.id);
  return b.stock[p.kind] > 0;
}

/**
 * Put a part in a cell (or clear it with null), paying from hand and giving
 * back what was there. Turning a part in place costs nothing.
 */
export function setCell(b: BurnIn, i: number, p: Part | null): boolean {
  if (b.phase !== 'build' || i < 0 || i >= b.board.length) return false;
  const had = b.board[i] ?? null;
  const same = had && p && had.kind === p.kind && (had.kind !== 'chip' || (p.kind === 'chip' && had.chip.id === p.chip.id));
  if (same) {
    b.board[i] = p;
    return true;
  }
  if (had) giveBack(b, had);
  if (p && !inHand(b, p)) {
    if (had) take(b, had);
    return false;
  }
  if (p) take(b, p);
  b.board[i] = p;
  return true;
}

function take(b: BurnIn, p: Part): void {
  if (p.kind === 'chip') b.chips = b.chips.filter((c) => c.id !== p.chip.id);
  else if (p.kind !== 'wire') b.stock[p.kind] -= 1;
}

/** Clear the board, everything back into hand. */
export function clearBoard(b: BurnIn): void {
  if (b.phase !== 'build') return;
  for (let i = 0; i < b.board.length; i++) {
    const p = b.board[i];
    if (p) giveBack(b, p);
    b.board[i] = null;
  }
}

/** Run the board against this round's forecast. Doesn't change the run. */
export function runRound(b: BurnIn): Run {
  const round = roundOf(b);
  return runToEnd(b.board, round.forecast, round.pins);
}

const earn = (b: BurnIn, id: MilestoneId, out: MilestoneId[]) => {
  if (b.earned.includes(id)) return;
  b.earned.push(id);
  out.push(id);
};

/**
 * Settle the round with the run of its board: a held board is sealed into a
 * chip and the run moves on; a failed one costs a fuse and whatever blew.
 */
export function settle(b: BurnIn, run: Run): Settled {
  const result = outcome(run);
  const earned: MilestoneId[] = [];
  if (b.phase !== 'build') return { outcome: result, sealed: null, lost: 0, earned };
  if (result.held) {
    const round = roundOf(b);
    const sealed = seal(b.board, round.pins, b.nextChip);
    b.nextChip += 1;
    b.chips.push(sealed);
    const chipsIn = b.board.filter((p) => p?.kind === 'chip').length;
    b.board = emptyBoard();
    earn(b, 'held', earned);
    if (chipsIn >= 1) earn(b, 'chip', earned);
    if (chipsIn >= 2) earn(b, 'nested', earned);
    if (b.round === 4) earn(b, 'round5', earned);
    b.round += 1;
    b.best = Math.max(b.best, b.round);
    if (b.round >= ROUNDS) {
      b.phase = 'done';
      earn(b, 'final', earned);
      if (b.fuses === FUSES) earn(b, 'clean', earned);
    } else b.phase = 'draft';
    return { outcome: result, sealed, lost: 0, earned };
  }
  // Failed: a fuse goes, and so does every part that blew. The rest stay put.
  let lost = 0;
  run.parts.forEach((s, i) => {
    if (s.blown && b.board[i]) {
      b.board[i] = null;
      lost += 1;
    }
  });
  b.fuses -= 1;
  if (b.fuses <= 0) {
    b.phase = 'over';
    b.board = emptyBoard();
  }
  return { outcome: result, sealed: null, lost, earned };
}

// ---- sealing a board into a chip ----

/** The probes a sealed board is measured with: the same for every board, so chips compare. */
export const PROBE = {
  /** A lone pulse, to time the board. */
  ping: { period: 1000, amp: 2, surgeAt: -1, surgeAmp: 0, length: 60 } as Forecast,
  /** The steady signal alone, to see how much of it gets through. */
  steady: { period: 4, amp: 2, surgeAt: -1, surgeAmp: 0, length: 200 } as Forecast,
  /** Surges from 1 up to this, to find the largest the board takes with nothing blown. */
  most: 64,
  surgeAt: 42,
};

export interface Measure {
  delay: number;
  gain: number;
  cap: number;
  /** The largest surge the board takes with nothing blown, before sealing hardens it. */
  takes: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function measure(board: Board, pins: Pins): Measure {
  const ping = runToEnd(board, PROBE.ping, pins);
  const first = ping.out.find((o) => o.amp > 0);
  const parts = board.filter(Boolean).length;
  const delay = first ? Math.max(1, first.t - 1) : Math.max(1, parts);

  // Steady state: what reaches OUT over the second half, against what IN sent.
  const steady = runToEnd(board, PROBE.steady, pins);
  const from = 100;
  const to = PROBE.steady.length;
  let delivered = 0;
  for (const o of steady.out) if (o.t >= from && o.t < to) delivered += o.amp;
  let sent = 0;
  for (let t = from - delay; t < to - delay; t++) if (t >= 0 && t % PROBE.steady.period === 0) sent += PROBE.steady.amp;
  const gain = sent > 0 ? Math.max(0, Math.min(1, round2(delivered / sent))) : 0;

  let takes = 0;
  let cap = steady.out.reduce((m, o) => Math.max(m, o.amp), 0);
  for (let a = 1; a <= PROBE.most; a++) {
    const f: Forecast = { period: 4, amp: 2, surgeAt: PROBE.surgeAt, surgeAmp: a, length: LENGTH };
    const run = runToEnd(board, f, pins);
    const ok = !run.burnt && !run.events.some((e) => e.kind === 'blow') && outcome(run).held;
    if (!ok) break;
    takes = a;
    cap = Math.max(cap, run.out.reduce((m, o) => Math.max(m, o.amp), 0));
  }
  return { delay, gain, cap: round2(cap), takes };
}

/** Seal a board that held into a chip, numbered `id`. */
export function seal(board: Board, pins: Pins, id: number): Chip {
  const m = measure(board, pins);
  let depth = 1;
  let parts = 0;
  for (const p of board) {
    if (!p || p.kind === 'wire') continue;
    parts += 1;
    if (p.kind === 'chip') depth = Math.max(depth, p.chip.depth + 1);
  }
  return {
    id,
    pinIn: pins.in.edge,
    pinOut: pins.out.edge,
    delay: m.delay,
    gain: m.gain,
    cap: m.cap,
    tolerance: Math.floor(m.takes * HARDEN),
    parts,
    depth,
  };
}

/** A chip in a few words, as its card says it. */
export function chipLine(c: Chip): string {
  const pass = c.gain >= 1 ? 'passes all of it' : c.gain <= 0 ? 'passes nothing' : `passes ${Math.round(c.gain * 100)}%`;
  return `takes ${c.tolerance} · delay ${c.delay} · ${pass}, at most ${c.cap}`;
}

export { COLS, ROWS };
