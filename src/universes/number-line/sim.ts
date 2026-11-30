// Number Line (line.c): God's first universe with a clock in it. A one-lane
// rhythm game: notes are numbers counting down a number line to zero, and
// the player hits each one as it lands. The universe composes every song
// itself (song.sim.ts), cuts charts from the music (chart.sim.ts), and
// judges each press to the millisecond (play.sim.ts).
//
// Open, it runs at 100 Hz and judges every press at its own time (the view
// sends the song time it measured; otherwise the step plus ctx.sinceStep).
// In the background it plays its setlist to itself: notes per second of the
// best band cleared × the average accuracy there × 0.25. Past TEMPO's stable
// range instability fills, and a run crashes at the exact moment it's full.
//
// Rules as numbers, and where they differ from the spec: docs/universes/number-line.md.
import { Decimal } from '../../core/bignum.ts';
import { geometricCost, type LocalConstantDef } from '../../core/constants.ts';
import { deriveSeed, pick } from '../../core/rng.ts';
import type { Json, UniverseContext, UniverseSim } from '../../core/universe.ts';
import { timingBot } from './bot.sim.ts';
import { CLEARS_TO_OPEN, TRACK_COUNT, TRACKS_PER_BAND, bandOf, chartFor, notesPerSecond, starsUnder, titles } from './setlist.sim.ts';
import {
  advanceRun,
  gradeAtLeast,
  driftMs,
  instabilityRate,
  pauseRun,
  press,
  release,
  resultOf,
  resumeRun,
  startRun,
  windows,
  ENTROPY_STABLE,
  NEVER,
  SPEED_STABLE,
  HIST_BINS,
  type Grade,
  type Result,
  type Rules,
  type Run,
} from './play.sim.ts';

export const ID = 'number-line';
/** Real steps per second while open. */
export const HZ = 100;
/** Background output: this share of what playing the best band would give, before the multiplier. */
export const IDLE_SHARE = 0.25;
/** Instability drains this fast (per real second) once TEMPO is back in its stable range. */
const INSTABILITY_DRAIN = 1 / 40;
/** How far a stamped press may sit from the song's own clock, in real seconds. */
export const STAMP_SLACK = 0.25;
/** TIME stays stable up to here with TEMPO at ×1 (2^TIME = ×1.5). */
export const STABLE_TIME = Math.floor(Math.log2(SPEED_STABLE) * 4) / 4;
/** Most key ids an input can use (keyboard keys and touch points). */
export const KEY_LIMIT = 64;
/** Calibration: taps asked for, taps needed to give an offset, and the most kept. */
export const CAL_TAPS = 16;
export const CAL_MIN_TAPS = 8;
export const CAL_KEEP = 32;
/** Calibration taps further than this from a beat are ignored, ms. */
export const CAL_LIMIT = 400;

export interface TrackRecord {
  attempts: number;
  clears: number;
  bestScore: number;
  /** 0..1 */
  bestAcc: number;
  bestGrade: Grade | null;
  bestCombo: number;
  /** Best rating of a clear at grade A or better, under the rules it was played at. 0 if none. */
  starsA: number;
}

export interface NLState {
  /** Setlist seed: a Refactor reseeds and the universe composes a new setlist. */
  seed: number;
  version: number;
  run: Run | null;
  /** The last run's results, shown until the player retries, picks again or closes. */
  result: Result | null;
  records: TrackRecord[];
  /** Runs started, ever (seeds each run's jitter and the bots' error). */
  runs: number;
  crashed: boolean;
  crashes: number;
  /** Background instability, 0..1. */
  instability: number;
  /** Real seconds spent playing. */
  played: number;
  /** Last track picked, for the select screen's cursor. */
  lastTrack: number;
  /** Calibration under way: each tap's distance from its beat, real ms (+ late). */
  calib: number[] | null;
}

export type NLAction =
  /** `practice`: no-fail, and the result doesn't count. `lagMs`: the device's audio lag (from the view). */
  | { type: 'start'; track: number; practice?: boolean; lagMs?: number }
  /** `t`: song seconds the view measured; without it, the step plus ctx.sinceStep. */
  | { type: 'press'; key: number; t?: number }
  | { type: 'release'; key: number; t?: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'quit' }
  | { type: 'retry'; lagMs?: number }
  | { type: 'close' }
  | { type: 'restart' }
  /**
   * Calibration: start, record one tap (ms from where its click was heard),
   * stop. The offset it finds is the device's, not the save's: the view
   * keeps it with the device's settings (a phone's speakers and a laptop's
   * are different) and sends presses already corrected.
   */
  | { type: 'calibrate' }
  | { type: 'calTap'; ms: number }
  | { type: 'calStop' };

export const WINDOW_LEVELS = [25, 30, 36, 44, 54, 66, 80, 100, 120] as const;
export const TEMPO_LEVELS = [1, 1.125, 1.25, 1.375, 1.5, 1.625, 1.75, 1.875, 2] as const;
export const APPROACH_LEVELS = [1.2, 1.4, 1.6, 1.8, 2] as const;
export const COMBO_LEVELS = [2, 3, 4, 6, 8, 12, 16] as const;

function level(levels: readonly number[], l: number): number {
  return levels[Math.max(0, Math.min(levels.length - 1, Math.floor(l) || 0))]!;
}

export const CONSTANTS: readonly LocalConstantDef[] = [
  {
    id: 'TIMING_WINDOW',
    name: 'TIMING_WINDOW',
    description: 'The Perfect window either side of the beat, in ms (Great is twice it, Good 3.4×). Wider is easier, and every rating drops.',
    value: (l) => level(WINDOW_LEVELS, l),
    cost: geometricCost(400, 3),
    maxLevel: WINDOW_LEVELS.length - 1,
    display: (v) => `${v}  /* ms */`,
  },
  {
    id: 'TEMPO',
    name: 'TEMPO',
    description: 'Every song faster: more notes a second, higher ratings. Stable to ×1.5 (with TIME); past it notes drift off the beat and the scheduler crashes.',
    value: (l) => level(TEMPO_LEVELS, l),
    cost: geometricCost(600, 3.2),
    maxLevel: TEMPO_LEVELS.length - 1,
    stable: { min: 1, max: 1.5 },
    display: (v) => `×${v}`,
  },
  {
    id: 'APPROACH',
    name: 'APPROACH',
    description: 'Seconds a note is in view before it lands. Longer is easier to read, and every rating drops.',
    value: (l) => level(APPROACH_LEVELS, l),
    cost: geometricCost(300, 3),
    maxLevel: APPROACH_LEVELS.length - 1,
    display: (v) => `${v}  /* s */`,
  },
  {
    id: 'COMBO_CAP',
    name: 'COMBO_CAP',
    description: 'The highest score multiplier a combo reaches (one step per 10 hits). A miss at a high multiplier costs more health: 40% at ×16.',
    value: (l) => level(COMBO_LEVELS, l),
    cost: geometricCost(1500, 4),
    maxLevel: COMBO_LEVELS.length - 1,
    display: (v) => `×${v}`,
  },
];

// ------------------------------------------------------------------ rules and records

function finite(v: number | undefined, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

/** The rules a song starts under, from the constants and the build. */
export function rulesFrom(ctx: Pick<UniverseContext, 'constants' | 'shared'>): Rules {
  const c = ctx.constants;
  const tempo = finite(c.TEMPO, 1);
  const time = finite(ctx.shared.TIME, 0);
  return {
    rate: Math.max(0.25, Math.min(8, tempo * 2 ** time)),
    tempo,
    ...windows(finite(c.TIMING_WINDOW, 25)),
    approach: finite(c.APPROACH, 1.2),
    comboCap: Math.max(1, finite(c.COMBO_CAP, 2)),
    gravity: Math.max(0, Math.min(2, finite(ctx.shared.GRAVITY, 1))),
    entropy: Math.max(0, Math.min(1, finite(ctx.shared.ENTROPY, 0.3))),
  };
}

function freshRecord(): TrackRecord {
  return { attempts: 0, clears: 0, bestScore: 0, bestAcc: 0, bestGrade: null, bestCombo: 0, starsA: 0 };
}

/** Tracks cleared in a band. */
export function clearedIn(state: NLState, band: number): number {
  let n = 0;
  for (let i = band * TRACKS_PER_BAND; i < (band + 1) * TRACKS_PER_BAND; i++) if ((state.records[i]?.clears ?? 0) > 0) n++;
  return n;
}

/** Band 0 is open from the start; each band after opens at two clears in the one before. */
export function bandOpen(state: NLState, band: number): boolean {
  return band <= 0 || clearedIn(state, band - 1) >= CLEARS_TO_OPEN;
}

export function trackOpen(state: NLState, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < TRACK_COUNT && bandOpen(state, bandOf(index));
}

/** The highest band with a clear, or -1. */
export function bestBand(state: NLState): number {
  let b = -1;
  state.records.forEach((r, i) => {
    if (r.clears > 0) b = Math.max(b, bandOf(i));
  });
  return b;
}

/** Background beats per second: the best band's notes a second × the average best accuracy there × 0.25. */
export function idleRate(state: NLState, rules: Pick<Rules, 'rate' | 'entropy'>): number {
  const band = bestBand(state);
  if (band < 0) return 0;
  let nps = 0;
  let acc = 0;
  let n = 0;
  for (let i = band * TRACKS_PER_BAND; i < (band + 1) * TRACKS_PER_BAND; i++) {
    const r = state.records[i]!;
    if (r.clears === 0) continue;
    nps += notesPerSecond(state.seed, i, rules);
    acc += r.bestAcc;
    n++;
  }
  return n > 0 ? (nps / n) * (acc / n) * IDLE_SHARE : 0;
}

/** The rating the hardest A-or-better clear holds under the rules in play now (never more than it was cleared at). */
export function complexityOf(state: NLState, rules: Rules): number {
  let best = 0;
  state.records.forEach((r, i) => {
    if (r.starsA <= 0) return;
    best = Math.max(best, Math.min(r.starsA, starsUnder(state.seed, i, rules)));
  });
  return best;
}

// ------------------------------------------------------------------ the fiction

const LINES: Record<string, readonly string[]> = {
  TIMING_WINDOW: [
    'Ticket #{n} from line.c: "the beat feels loose. Everyone is on time now, which means nobody is."',
    'An inhabitant of line.c reports that 0 is now a neighbourhood, not a point.',
    'Patch note, line.c: "TIMING_WINDOW changed. Ratings recomputed. Some of us are less impressive than we were."',
  ],
  TEMPO: [
    'line.c: the metronome has been asked to hurry. It filed a complaint, in 7/8.',
    'Patch note, line.c: "TEMPO changed. Every song plays at the new speed. Please hold on to something."',
    'An inhabitant of line.c counts down 3, 2, 1 and arrives early.',
  ],
  APPROACH: [
    'line.c: the numbers can see further down the line. They seem calmer about it.',
    'Patch note, line.c: "APPROACH changed. Notes set out from a different distance. Ratings recomputed."',
  ],
  COMBO_CAP: [
    'line.c: the score has discovered multiplication. Health has discovered fear.',
    'Patch note, line.c: "COMBO_CAP changed. Streaks pay more. Falling off one hurts more."',
  ],
};

const CRASH_LINES: readonly string[] = [
  'segfault in line.c: the scheduler starved past ×1.5 and the beat fell through.',
  'line.c crashed: notes arrived before they were sent. Restart needed.',
  'Bug filed by an inhabitant of line.c: "the clock ran out of clock."',
];

// ------------------------------------------------------------------ actions

function crash(state: NLState, ctx: UniverseContext): void {
  state.crashed = true;
  state.crashes++;
  state.instability = 1;
  ctx.log(pick(ctx.rng, CRASH_LINES), 'bug');
}

function finishRun(state: NLState, ctx: UniverseContext): void {
  const run = state.run;
  if (!run || !run.end) return;
  const chart = chartFor(state.seed, run.track, run.rules.entropy);
  const result = resultOf(run, chart, starsUnder(state.seed, run.track, run.rules));
  const rec = state.records[run.track]!;
  if (run.end === 'cleared' && !run.practice) {
    rec.clears++;
    if (result.score > rec.bestScore) {
      rec.bestScore = result.score;
      result.best = true;
    }
    rec.bestAcc = Math.max(rec.bestAcc, result.accuracy);
    rec.bestCombo = Math.max(rec.bestCombo, result.maxCombo);
    if (result.grade && (!rec.bestGrade || gradeAtLeast(result.grade, rec.bestGrade))) rec.bestGrade = result.grade;
    if (gradeAtLeast(result.grade, 'A')) rec.starsA = Math.max(rec.starsA, result.stars);
  }
  if (run.end === 'crashed') crash(state, ctx);
  state.played += run.played;
  state.result = result;
  state.run = null;
}

/** Song time of a press: the view's stamp (kept near the song's clock), or the step plus sinceStep. */
export function pressTime(run: Pick<Run, 't' | 'rules'>, t: number | undefined, sinceStep: number): number {
  const r = run.rules.rate;
  return t === undefined ? run.t + Math.max(0, sinceStep) * r : Math.max(run.t - STAMP_SLACK * r, Math.min(run.t + STAMP_SLACK * r, t));
}

/** The offset a calibration gives: the median tap (robust to a stray tap or two). */
export function calibratedOffset(taps: readonly number[]): number {
  if (taps.length === 0) return 0;
  const s = [...taps].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function begin(state: NLState, track: number, ctx: UniverseContext, practice = false, lagMs = 0): void {
  state.run = startRun(track, rulesFrom(ctx), deriveSeed(state.seed, `run:${state.runs}`), practice, lagMs);
  state.runs++;
  if (!practice) state.records[track]!.attempts++;
  state.result = null;
  state.calib = null;
  state.lastTrack = track;
  if (!ctx.focused) pauseRun(state.run);
}

// ------------------------------------------------------------------ save and load

function num(v: unknown, d = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}
function int(v: unknown, d = 0, lo = -Infinity, hi = Infinity): number {
  return Math.max(lo, Math.min(hi, Math.floor(num(v, d))));
}
function obj(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
const GRADES: readonly Grade[] = ['S', 'A', 'B', 'C', 'D'];
function grade(v: unknown): Grade | null {
  return typeof v === 'string' && (GRADES as readonly string[]).includes(v) ? (v as Grade) : null;
}
function endOf(v: unknown): Run['end'] {
  return v === 'cleared' || v === 'failed' || v === 'crashed' ? v : null;
}

function loadRecord(v: unknown): TrackRecord {
  const r = obj(v);
  if (!r) return freshRecord();
  return {
    attempts: int(r.attempts, 0, 0),
    clears: int(r.clears, 0, 0),
    bestScore: Math.max(0, num(r.bestScore)),
    bestAcc: Math.max(0, Math.min(1, num(r.bestAcc))),
    bestGrade: grade(r.bestGrade),
    bestCombo: int(r.bestCombo, 0, 0),
    starsA: Math.max(0, Math.min(12, num(r.starsA))),
  };
}

function loadRules(v: unknown): Rules | null {
  const r = obj(v);
  if (!r) return null;
  const perfect = num(r.perfect, NaN);
  const rate = num(r.rate, NaN);
  if (!(perfect > 0) || !(rate > 0)) return null;
  return {
    rate: Math.max(0.25, Math.min(8, rate)),
    tempo: Math.max(1, Math.min(4, num(r.tempo, 1))),
    ...windows(Math.min(500, perfect)),
    approach: Math.max(0.2, Math.min(5, num(r.approach, 1.2))),
    comboCap: Math.max(1, Math.min(64, num(r.comboCap, 2))),
    gravity: Math.max(0, Math.min(2, num(r.gravity, 1))),
    entropy: Math.max(0, Math.min(1, num(r.entropy, 0.3))),
  };
}

function loadRun(v: unknown, seed: number): Run | null {
  const r = obj(v);
  if (!r) return null;
  const rules = loadRules(r.rules);
  const track = int(r.track, -1);
  if (!rules || track < 0 || track >= TRACK_COUNT) return null;
  const notes = chartFor(seed, track, rules.entropy).notes;
  const run = startRun(track, rules, int(r.jitterSeed, 0, 0, 2 ** 32 - 1), r.practice === true, (num(r.lag) / rules.rate) * 1000);
  const counts = Array.isArray(r.counts) ? r.counts : [];
  const hold = obj(r.hold);
  const holdNote = hold ? int(hold.note, -1) : -1;
  const last = obj(r.last);
  Object.assign(run, {
    t: num(r.t),
    played: Math.max(0, num(r.played)),
    cursor: int(r.cursor, 0, 0, notes.length),
    hold: hold && holdNote >= 0 && holdNote < notes.length && notes[holdNote]!.hold ? { note: holdNote, key: int(hold.key, 0, 0, KEY_LIMIT - 1) } : null,
    keys: Array.isArray(r.keys) ? [...new Set(r.keys.map((k) => int(k, 0, 0, KEY_LIMIT - 1)))] : [],
    health: Math.max(0, Math.min(1, num(r.health, 1))),
    combo: int(r.combo, 0, 0),
    maxCombo: int(r.maxCombo, 0, 0),
    score: Math.max(0, num(r.score)),
    output: Math.max(0, num(r.output)),
    counts: [0, 1, 2, 3].map((i) => int(counts[i], 0, 0)) as Run['counts'],
    tails: int(r.tails, 0, 0),
    broken: int(r.broken, 0, 0),
    weight: Math.max(0, num(r.weight)),
    judged: int(r.judged, 0, 0),
    errs: Array.isArray(r.errs) ? r.errs.map((e) => num(e)) : [],
    strays: int(r.strays, 0, 0),
    last: last ? { kind: int(last.kind, 0, 0, 6), t: num(last.t), err: num(last.err) } : null,
    lastPress: num(r.lastPress, NEVER),
    paused: r.paused === true,
    countdown: Math.max(0, Math.min(10, num(r.countdown))),
    instability: Math.max(0, Math.min(1, num(r.instability))),
    end: endOf(r.end),
  });
  return run;
}

function loadResult(v: unknown): Result | null {
  const r = obj(v);
  if (!r) return null;
  const track = int(r.track, -1);
  if (track < 0 || track >= TRACK_COUNT) return null;
  const end = endOf(r.end) ?? 'failed';
  const counts = Array.isArray(r.counts) ? r.counts : [];
  const hist = Array.isArray(r.hist) ? r.hist : [];
  return {
    track,
    end,
    grade: end === 'cleared' ? grade(r.grade) : null,
    accuracy: Math.max(0, Math.min(1, num(r.accuracy))),
    score: Math.max(0, num(r.score)),
    maxCombo: int(r.maxCombo, 0, 0),
    counts: [0, 1, 2, 3].map((i) => int(counts[i], 0, 0)) as Result['counts'],
    tails: int(r.tails, 0, 0),
    broken: int(r.broken, 0, 0),
    meanErr: num(r.meanErr),
    hist: Array.from({ length: HIST_BINS }, (_, i) => int(hist[i], 0, 0)),
    progress: Math.max(0, Math.min(1, num(r.progress))),
    stars: Math.max(0, num(r.stars)),
    output: Math.max(0, num(r.output)),
    best: r.best === true,
    practice: r.practice === true,
  };
}

// ------------------------------------------------------------------ the universe

/** The spec's four timing bots: σ 10, 20, 40 and 70 ms. */
export const BOTS = [10, 20, 40, 70].map((sigma) => timingBot({ sigma }, trackOpen));

export const numberLine: UniverseSim<NLState, NLAction> = {
  id: ID,
  name: 'Number Line',
  file: 'line.c',
  tagline: 'A one-dimensional universe with a heartbeat.',
  tier: 1,
  unlock: { cycles: 3000, complexity: 10 },
  backgroundCost: 60000,
  memory: 1,
  outputUnit: 'beats',
  cyclesPerOutput: 6,
  // Complexity is in stars (D-022): the rating of the hardest A clear.
  versions: [{ version: 1, name: 'one line', summary: 'One lane, taps and holds, 12 tracks in four bands.', refactorAt: 2.2, cap: 5 }],
  stateVersion: 1,
  realtime: { hz: HZ },
  bots: BOTS,
  constants: CONSTANTS,
  // D-025: the build is physics here, not a multiplier.
  sharedEffects: {
    TIME: {
      effect: 'Songs play at 2^TIME speed: more notes a second, higher ratings. Past ×1.5 in all (with TEMPO), notes drift and the scheduler crashes.',
      stable: { min: -2, max: STABLE_TIME },
    },
    ENTROPY: {
      effect: 'Ghost notes: quiet off-beat snares in the music and the chart. Past 0.6 the line comes apart and notes drift off the beat.',
      stable: { min: 0, max: ENTROPY_STABLE },
    },
    GRAVITY: {
      effect: 'Notes accelerate toward 0. More pull makes them rush in late: harder to read, and worth more stars.',
    },
  },

  create(seed) {
    return {
      seed: seed >>> 0,
      version: 1,
      run: null,
      result: null,
      records: Array.from({ length: TRACK_COUNT }, freshRecord),
      runs: 0,
      crashed: false,
      crashes: 0,
      instability: 0,
      played: 0,
      lastTrack: 0,
      calib: null,
    };
  },

  simulate(state, dt, ctx) {
    if (!(dt > 0)) return { output: new Decimal(0) };
    const run = state.run;
    if (ctx.focused) {
      if (state.crashed || !run || run.paused || run.end) return { output: new Decimal(0) };
      const chart = chartFor(state.seed, run.track, run.rules.entropy);
      const before = run.output;
      advanceRun(run, chart, dt);
      const out = run.output - before;
      if (run.end) finishRun(state, ctx);
      return { output: new Decimal(Math.max(0, out)) };
    }
    // Unattended: an open song waits; the universe plays its setlist to itself.
    if (run && !run.paused && !run.end) pauseRun(run);
    if (state.crashed) return { output: new Decimal(0) };
    const rules = rulesFrom(ctx);
    const rate = idleRate(state, rules);
    const grow = instabilityRate(rules.rate);
    if (grow > 0) {
      const fillIn = (1 - state.instability) / grow;
      if (fillIn <= dt) {
        const out = rate * fillIn;
        crash(state, ctx);
        return { output: new Decimal(out) };
      }
      state.instability = Math.min(1, state.instability + grow * dt);
    } else {
      state.instability = Math.max(0, state.instability - INSTABILITY_DRAIN * dt);
    }
    return { output: new Decimal(rate * dt) };
  },

  act(state, action, ctx) {
    const run = state.run;
    switch (action.type) {
      case 'start': {
        if (state.crashed) return { ok: false, reason: 'crashed' };
        if (!trackOpen(state, action.track)) return { ok: false, reason: 'locked' };
        if (run && !run.end) return { ok: false, reason: 'playing' };
        begin(state, action.track, ctx, action.practice === true, action.lagMs ?? 0);
        return { ok: true };
      }
      case 'retry': {
        if (state.crashed) return { ok: false, reason: 'crashed' };
        const track = run?.track ?? state.result?.track ?? state.lastTrack;
        const practice = run?.practice ?? state.result?.practice ?? false;
        if (!trackOpen(state, track)) return { ok: false, reason: 'locked' };
        // Retrying mid-song abandons it: an attempt, no result.
        if (run) state.played += run.played;
        state.run = null;
        const lagMs = action.lagMs ?? (run ? (run.lag / run.rules.rate) * 1000 : 0);
        begin(state, track, ctx, practice, lagMs);
        return { ok: true };
      }
      case 'press':
      case 'release': {
        if (!run || run.end || run.paused || run.countdown > 0) return { ok: false, reason: 'not playing' };
        const chart = chartFor(state.seed, run.track, run.rules.entropy);
        const before = run.output;
        const t = pressTime(run, action.t, ctx.sinceStep) - run.lag;
        if (action.type === 'press') press(run, chart, action.key, t);
        else release(run, chart, action.key, t);
        const out = run.output - before;
        if (run.end) finishRun(state, ctx);
        return out > 0 ? { ok: true, output: new Decimal(out) } : { ok: true };
      }
      case 'pause': {
        if (!run || run.end || run.paused) return { ok: false, reason: 'not playing' };
        pauseRun(run);
        return { ok: true };
      }
      case 'resume': {
        if (!run || !run.paused) return { ok: false, reason: 'not paused' };
        resumeRun(run);
        return { ok: true };
      }
      case 'quit': {
        if (!run) return { ok: false, reason: 'not playing' };
        state.played += run.played;
        state.run = null;
        return { ok: true };
      }
      case 'close': {
        if (!state.result) return { ok: false, reason: 'no results' };
        state.result = null;
        return { ok: true };
      }
      case 'restart': {
        if (!state.crashed) return { ok: false, reason: 'not crashed' };
        state.crashed = false;
        state.instability = 0;
        state.run = null;
        ctx.log('$ ./line  (restarted)', 'system');
        return { ok: true };
      }
      case 'calibrate': {
        if (run && !run.end && !run.paused) return { ok: false, reason: 'playing' };
        state.calib = [];
        return { ok: true };
      }
      case 'calTap': {
        if (!state.calib) return { ok: false, reason: 'not calibrating' };
        if (Math.abs(action.ms) > CAL_LIMIT) return { ok: false, reason: 'off the beat' };
        state.calib.push(Math.round(action.ms * 100) / 100);
        if (state.calib.length > CAL_KEEP) state.calib.shift();
        return { ok: true };
      }
      case 'calStop': {
        if (!state.calib) return { ok: false, reason: 'not calibrating' };
        state.calib = null;
        return { ok: true };
      }
    }
  },

  onFocusChange(state, focused) {
    if (!focused && state.run) pauseRun(state.run);
  },

  onConstantChange(state, id, value, ctx) {
    const lines = LINES[id];
    if (!lines) return;
    ctx.log(pick(ctx.rng, lines).replace('{n}', String(1000 + state.runs + Math.round(value * 10))), 'universe');
  },

  status(state, ctx) {
    if (state.crashed) return { outputPerSec: new Decimal(0), health: 'crashed', detail: 'segfault: restart needed' };
    const rules = rulesFrom(ctx);
    const fragile = state.instability > 0 || instabilityRate(rules.rate) > 0 || driftMs(rules) > 0;
    const health = fragile ? 'fragile' : 'ok';
    const run = state.run;
    if (ctx.focused && run && !run.paused) {
      const rate = run.played > 0 ? run.output / run.played : 0;
      return { outputPerSec: new Decimal(Math.max(0, rate)), health, detail: `playing ${titles(state.seed)[run.track]}` };
    }
    const rate = idleRate(state, rules);
    const detail = fragile ? `instability ${Math.round(state.instability * 100)}%` : rate > 0 ? 'playing its setlist to itself' : 'no track cleared yet';
    return { outputPerSec: new Decimal(rate), health, detail };
  },

  complexity(state, ctx) {
    return Math.min(numberLine.versions[0]!.cap, complexityOf(state, rulesFrom(ctx)));
  },

  parseAction(raw) {
    const a = obj(raw);
    if (!a || typeof a.type !== 'string') return null;
    const key = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < KEY_LIMIT ? v : null);
    switch (a.type) {
      case 'start': {
        const t = a.track;
        if (!(typeof t === 'number' && Number.isInteger(t) && t >= 0 && t < TRACK_COUNT)) return null;
        const out: NLAction = { type: 'start', track: t };
        if (a.practice === true) out.practice = true;
        if (a.lagMs !== undefined) {
          if (typeof a.lagMs !== 'number' || !Number.isFinite(a.lagMs)) return null;
          out.lagMs = a.lagMs;
        }
        return out;
      }
      case 'press':
      case 'release': {
        const k = key(a.key);
        if (k === null) return null;
        if (a.t === undefined) return { type: a.type, key: k };
        return typeof a.t === 'number' && Number.isFinite(a.t) ? { type: a.type, key: k, t: a.t } : null;
      }
      case 'retry':
        if (a.lagMs === undefined) return { type: 'retry' };
        return typeof a.lagMs === 'number' && Number.isFinite(a.lagMs) ? { type: 'retry', lagMs: a.lagMs } : null;
      case 'pause':
      case 'resume':
      case 'quit':
      case 'close':
      case 'restart':
        return { type: a.type };
      case 'calTap':
        return typeof a.ms === 'number' && Number.isFinite(a.ms) ? { type: 'calTap', ms: a.ms } : null;
      case 'calibrate':
      case 'calStop':
        return { type: a.type };
      default:
        return null;
    }
  },

  save(state) {
    return JSON.parse(JSON.stringify(state)) as Json;
  },

  load(data) {
    const d = obj(data) ?? {};
    const s = numberLine.create(int(d.seed, 1, 0, 2 ** 32 - 1), 1);
    if (Array.isArray(d.records)) s.records = Array.from({ length: TRACK_COUNT }, (_, i) => loadRecord((d.records as unknown[])[i]));
    s.run = loadRun(d.run, s.seed);
    s.result = loadResult(d.result);
    s.runs = int(d.runs, 0, 0);
    s.crashed = d.crashed === true;
    s.crashes = int(d.crashes, 0, 0);
    s.instability = Math.max(0, Math.min(1, num(d.instability)));
    s.played = Math.max(0, num(d.played));
    s.lastTrack = int(d.lastTrack, 0, 0, TRACK_COUNT - 1);
    s.calib = Array.isArray(d.calib)
      ? d.calib.slice(-CAL_KEEP).map((v) => Math.max(-CAL_LIMIT, Math.min(CAL_LIMIT, num(v))))
      : null;
    return s;
  },
};
