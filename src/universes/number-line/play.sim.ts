// One play of one chart: judgement, combo, health, score and grades.
//
// Judging happens at "heard" time: song time less the device's audio lag
// (`run.lag`), so a player whose speakers are 80 ms late is judged against
// what they hear, and a note isn't swept as a miss before they've heard it.
//
// Time is song seconds (`run.t`), which runs `rules.rate` times faster than
// real time; every window is in real milliseconds, so a faster song is as
// strict per press but busier. Notes are judged strictly in order: a press
// judges the first unjudged note if it lands inside that note's window, and a
// note whose window has passed is a miss. Everything that happens inside a
// step (misses, holds ending, a crash) is processed in time order, so one big
// step gives the same run as many small ones.
import { hashFloat } from '../../core/rng.ts';
import type { Chart } from './chart.sim.ts';

/** 0 Perfect, 1 Great, 2 Good, 3 Miss. */
export type Judgement = 0 | 1 | 2 | 3;
export const JUDGEMENT_NAMES = ['Perfect', 'Great', 'Good', 'Miss'] as const;
/** Output weight per judgement (spec: Perfect 1, Great 0.6, Good 0.3). */
export const WEIGHTS = [1, 0.6, 0.3, 0] as const;
export const BASE_SCORE = [300, 180, 90, 0] as const;
/** A completed hold's tail scores like a Perfect. */
export const TAIL_SCORE = 300;

/** Great and Good windows as multiples of Perfect's. Good is 3.4× (spec: 3×), see docs/universes/number-line.md. */
export const GREAT_OF_PERFECT = 2;
export const GOOD_OF_PERFECT = 3.4;
/** A press this much earlier than Good (as a multiple of Good) still takes the note, as a miss. */
export const EARLY_MISS_OF_GOOD = 1.5;

/** Health: full is 1. A miss costs MISS_BASE, rising to MISS_MAX at a ×16 multiplier. */
export const MISS_BASE = 0.08;
export const MISS_MAX = 0.4;
/** Health back per hit, by judgement, and per completed tail. */
export const REGEN = [0.03, 0.024, 0.014] as const;
export const TAIL_REGEN = 0.03;
/** Combo per step of the multiplier. */
export const COMBO_PER_MULT = 10;
/** Real seconds of countdown after resuming a paused song. */
export const RESUME_SECONDS = 1.5;
/** Playback speed (TEMPO × 2^TIME) past which the scheduler starves, and how fast instability fills past it. */
export const SPEED_STABLE = 1.5;
/** Real seconds to crash at ×2.0. */
export const CRASH_SECONDS_AT_MAX = 40;
/** Note jitter, real ms, per 0.5× of speed past stable. */
export const JITTER_MS_PER_HALF = 40;
/** ENTROPY past which notes drift off the music, and the drift at ENTROPY 1, real ms. */
export const ENTROPY_STABLE = 0.6;
export const ENTROPY_DRIFT_MS = 60;
/** Song seconds after the last note before results. */
const TAIL_PAD = 0.6;
/** Real seconds of count-in before the first beat: at least 2, and long enough to see the first note travel. */
export const LEAD_IN_S = 2;
/** "No press yet" (kept finite so a run saves as plain JSON). */
export const NEVER = -1e9;

export interface Rules {
  /** TEMPO × 2^TIME. */
  rate: number;
  tempo: number;
  /** Windows either side, real ms. */
  perfect: number;
  great: number;
  good: number;
  /** Real ms early past which a press doesn't touch the next note. */
  early: number;
  /** Real seconds a note is visible before it lands. */
  approach: number;
  comboCap: number;
  /** Shared GRAVITY setting: notes accelerate toward 0, which makes them harder to read. */
  gravity: number;
  /** Shared ENTROPY setting: ghost notes in the chart. */
  entropy: number;
}

export function windows(perfect: number): Pick<Rules, 'perfect' | 'great' | 'good' | 'early'> {
  const good = perfect * GOOD_OF_PERFECT;
  return { perfect, great: perfect * GREAT_OF_PERFECT, good, early: good * EARLY_MISS_OF_GOOD };
}

/** What a run shows the player after its last judgement. */
export interface LastJudgement {
  /** 0..3 a head or tap; 4 a completed tail; 5 a broken hold; 6 an early miss. */
  kind: number;
  /** Song seconds. */
  t: number;
  /** Real ms, + is late. 0 for tails. */
  err: number;
}

export type RunEnd = 'cleared' | 'failed' | 'crashed';

export interface Run {
  track: number;
  rules: Rules;
  /** Seed for TEMPO jitter. */
  jitterSeed: number;
  /** Song seconds. */
  t: number;
  /** Real seconds played (not counting pauses). */
  played: number;
  /** First unjudged note. */
  cursor: number;
  /** A hold whose head was hit and whose tail is pending. */
  hold: { note: number; key: number } | null;
  /** Keys held down. */
  keys: number[];
  health: number;
  combo: number;
  maxCombo: number;
  score: number;
  /** Beats delivered: weight × multiplier per hit. */
  output: number;
  /** Heads and taps by judgement. */
  counts: [number, number, number, number];
  tails: number;
  broken: number;
  /** Sum of weights, for accuracy. */
  weight: number;
  /** Judgement units so far (heads, taps and tails). */
  judged: number;
  /** Timing error of every hit, real ms (+ late), to 0.01 ms. */
  errs: number[];
  strays: number;
  last: LastJudgement | null;
  /** Song time of the last press (presses are kept in order). */
  lastPress: number;
  paused: boolean;
  /** Real seconds left of the resume countdown. */
  countdown: number;
  /** 0..1; a crash at 1 (TEMPO past stable). */
  instability: number;
  end: RunEnd | null;
  /** No-fail practice: health can't run out, and the result doesn't count toward the setlist. */
  practice: boolean;
  /** The device's audio lag in song seconds: everything is judged at `t - lag`, what the player hears. */
  lag: number;
}

export interface Result {
  track: number;
  end: RunEnd;
  grade: Grade | null;
  /** 0..1 */
  accuracy: number;
  score: number;
  maxCombo: number;
  counts: [number, number, number, number];
  tails: number;
  broken: number;
  /** Real ms, + late. */
  meanErr: number;
  /** Hits per bin, HIST_BINS bins from −good to +good. */
  hist: number[];
  /** How far through the song it ended, 0..1. */
  progress: number;
  /** The chart's rating under the rules it was played at. */
  stars: number;
  output: number;
  /** Set by the setlist when it beats the track's best score. */
  best: boolean;
  practice: boolean;
}

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';
export const HIST_BINS = 11;

/** Song seconds a run starts before the first beat (it starts at minus this). */
export function leadIn(rules: Pick<Rules, 'rate' | 'approach'>): number {
  return Math.max(LEAD_IN_S, rules.approach + 0.6) * rules.rate;
}

/** Audio lag a run accepts, real ms. */
export const LAG_LIMIT_MS = 800;

export function startRun(track: number, rules: Rules, jitterSeed: number, practice = false, lagMs = 0): Run {
  const lag = (Math.max(-LAG_LIMIT_MS, Math.min(LAG_LIMIT_MS, Number.isFinite(lagMs) ? lagMs : 0)) / 1000) * rules.rate;
  return {
    track,
    rules,
    jitterSeed: jitterSeed >>> 0,
    t: -leadIn(rules),
    played: 0,
    cursor: 0,
    hold: null,
    keys: [],
    health: 1,
    combo: 0,
    maxCombo: 0,
    score: 0,
    output: 0,
    counts: [0, 0, 0, 0],
    tails: 0,
    broken: 0,
    weight: 0,
    judged: 0,
    errs: [],
    strays: 0,
    last: null,
    lastPress: NEVER,
    paused: false,
    countdown: 0,
    instability: 0,
    end: null,
    practice,
    lag,
  };
}

export function multiplier(run: Pick<Run, 'combo' | 'rules'>): number {
  return Math.min(run.rules.comboCap, 1 + Math.floor(run.combo / COMBO_PER_MULT));
}

/** Health a miss costs at a multiplier: 8% at ×1 up to 40% at ×16. */
export function missDamage(mult: number): number {
  return MISS_BASE + ((MISS_MAX - MISS_BASE) * Math.max(0, Math.min(15, mult - 1))) / 15;
}

/** Instability gained per real second at a playback speed (0 when stable). */
export function instabilityRate(rate: number): number {
  return rate > SPEED_STABLE + 1e-9 ? (rate - SPEED_STABLE) / 0.5 / CRASH_SECONDS_AT_MAX : 0;
}

/** How far notes may drift off the music, real ms: from speed past ×1.5 and ENTROPY past 0.6. */
export function driftMs(rules: Pick<Rules, 'rate' | 'entropy'>): number {
  const fast = Math.max(0, rules.rate - SPEED_STABLE);
  const noisy = Math.max(0, rules.entropy - ENTROPY_STABLE);
  return (JITTER_MS_PER_HALF * fast) / 0.5 + (ENTROPY_DRIFT_MS * noisy) / (1 - ENTROPY_STABLE);
}

/**
 * Where note `i` is judged, in song seconds. Past ×1.5 the scheduler starves
 * and notes drift off the music, up to ±40 ms per 0.5× over; past ENTROPY
 * 0.6 noise does the same. Never so far that two notes swap order.
 */
export function noteTime(chart: Chart, run: Pick<Run, 'rules' | 'jitterSeed'>, i: number): number {
  const n = chart.notes[i]!;
  const ms = driftMs(run.rules);
  if (ms <= 0) return n.t;
  const amp = (ms / 1000) * run.rules.rate;
  const prev = i > 0 ? n.t - chart.notes[i - 1]!.t : Infinity;
  const next = i + 1 < chart.notes.length ? chart.notes[i + 1]!.t - n.t : Infinity;
  const room = Math.min(amp, 0.4 * prev, 0.4 * next);
  return n.t + room * (2 * hashFloat(run.jitterSeed, i, 7) - 1);
}

/** Song seconds after which nothing is left to judge. */
export function runLength(chart: Chart, rules: Rules): number {
  const last = chart.notes[chart.notes.length - 1];
  const lastEnd = last ? last.end + (rules.good / 1000) * rules.rate : 0;
  return Math.max(chart.length, lastEnd) + TAIL_PAD * rules.rate;
}

function goodSong(rules: Rules): number {
  return (rules.good / 1000) * rules.rate;
}

function bump(run: Run, regen: number): void {
  run.health = Math.min(1, run.health + regen);
}

function hurt(run: Run, at: number): void {
  run.health -= missDamage(multiplier(run));
  run.combo = 0;
  if (run.practice) run.health = Math.max(0, run.health);
  else if (run.health <= 1e-12) {
    run.health = 0;
    run.end = 'failed';
    run.t = at + run.lag;
  }
}

function hit(run: Run, chart: Chart, i: number, j: Judgement, err: number, key: number, at: number): void {
  const note = chart.notes[i]!;
  run.cursor = i + 1;
  run.judged++;
  run.counts[j]++;
  if (j === 3) {
    hurt(run, at);
    run.last = { kind: err < 0 ? 6 : 3, t: at, err: 0 };
    // A missed head takes its tail with it.
    if (note.hold) run.judged++;
    return;
  }
  run.combo++;
  run.maxCombo = Math.max(run.maxCombo, run.combo);
  const mult = multiplier(run);
  run.weight += WEIGHTS[j];
  run.score += BASE_SCORE[j] * mult;
  run.output += WEIGHTS[j] * mult;
  run.errs.push(Math.round(err * 100) / 100);
  bump(run, REGEN[j]);
  run.last = { kind: j, t: at, err };
  if (note.hold) run.hold = { note: i, key };
}

function finishTail(run: Run, ok: boolean, at: number): void {
  run.hold = null;
  run.judged++;
  if (ok) {
    run.tails++;
    run.combo++;
    run.maxCombo = Math.max(run.maxCombo, run.combo);
    const mult = multiplier(run);
    run.weight += 1;
    run.score += TAIL_SCORE * mult;
    run.output += mult;
    bump(run, TAIL_REGEN);
    run.last = { kind: 4, t: at, err: 0 };
  } else {
    run.broken++;
    hurt(run, at);
    run.last = { kind: 5, t: at, err: 0 };
  }
}

/**
 * Judge everything due by song time `t`: notes whose window closed before
 * `t` are misses, and a hold still held when its tail arrives completes.
 * Stops early if the song fails.
 */
export function sweep(run: Run, chart: Chart, t: number): void {
  const g = goodSong(run.rules);
  while (!run.end) {
    const missAt = run.cursor < chart.notes.length ? noteTime(chart, run, run.cursor) + g : Infinity;
    const tailAt = run.hold ? chart.notes[run.hold.note]!.end : Infinity;
    if (tailAt <= missAt && tailAt <= t && Number.isFinite(tailAt)) {
      finishTail(run, true, tailAt);
      continue;
    }
    if (missAt < t) {
      hit(run, chart, run.cursor, 3, 1, -1, missAt);
      continue;
    }
    break;
  }
}

/** A press at heard time `t` (song time less the run's lag). */
export function press(run: Run, chart: Chart, key: number, t: number): void {
  if (run.end || run.paused || run.countdown > 0) return;
  const at = Math.max(t, run.lastPress);
  sweep(run, chart, at);
  if (run.end) return;
  run.lastPress = at;
  if (run.keys.includes(key)) return;
  run.keys.push(key);
  if (run.cursor >= chart.notes.length) {
    run.strays++;
    return;
  }
  const r = run.rules;
  const err = ((at - noteTime(chart, run, run.cursor)) / r.rate) * 1000;
  const a = Math.abs(err);
  const eps = 1e-6;
  if (a <= r.good + eps) {
    const j: Judgement = a <= r.perfect + eps ? 0 : a <= r.great + eps ? 1 : 2;
    hit(run, chart, run.cursor, j, err, key, at);
  } else if (err < 0 && a <= r.early + eps) {
    hit(run, chart, run.cursor, 3, err, key, at);
  } else {
    run.strays++;
  }
}

export function release(run: Run, chart: Chart, key: number, t: number): void {
  if (run.end || run.paused) return;
  const at = Math.max(t, run.lastPress);
  sweep(run, chart, at);
  if (run.end) return;
  run.lastPress = at;
  run.keys = run.keys.filter((k) => k !== key);
  if (run.hold && run.hold.key === key) {
    const end = chart.notes[run.hold.note]!.end;
    finishTail(run, at >= end - goodSong(run.rules) - 1e-9, at);
  }
}

/** Advance `dt` real seconds. */
export function advanceRun(run: Run, chart: Chart, dt: number): void {
  let left = dt;
  if (run.end || run.paused || !(left > 0)) return;
  if (run.countdown > 0) {
    const c = Math.min(run.countdown, left);
    run.countdown -= c;
    if (run.countdown < 1e-9) run.countdown = 0;
    left -= c;
    if (!(left > 1e-12)) return;
  }
  // A crash lands at the exact moment instability fills.
  const rate = instabilityRate(run.rules.rate);
  let crashAfter = Infinity;
  if (rate > 0) crashAfter = (1 - run.instability) / rate;
  const real = Math.min(left, crashAfter);
  const target = run.t + real * run.rules.rate;
  sweep(run, chart, target - run.lag);
  if (run.end) return;
  run.t = target;
  run.played += real;
  run.instability = Math.min(1, run.instability + rate * real);
  if (crashAfter <= left) {
    run.instability = 1;
    run.end = 'crashed';
    return;
  }
  if (run.t - run.lag >= runLength(chart, run.rules) && run.cursor >= chart.notes.length && !run.hold) run.end = 'cleared';
}

/** The player left: freeze the song. A hold in progress counts as completed, so leaving never costs a note. */
export function pauseRun(run: Run): void {
  if (run.end || run.paused) return;
  if (run.hold) finishTail(run, true, run.t - run.lag);
  run.keys = [];
  run.paused = true;
}

/** Back from a pause: the song waits out a short countdown, then plays on. */
export function resumeRun(run: Run): void {
  if (!run.paused || run.end) return;
  run.paused = false;
  run.countdown = RESUME_SECONDS;
}

export function accuracy(run: Pick<Run, 'weight' | 'judged'>): number {
  return run.judged > 0 ? run.weight / run.judged : 1;
}

export function gradeFor(acc: number, misses: number): Grade {
  if (acc >= 0.95 - 1e-12 && misses === 0) return 'S';
  if (acc >= 0.9 - 1e-12) return 'A';
  if (acc >= 0.8 - 1e-12) return 'B';
  if (acc >= 0.7 - 1e-12) return 'C';
  return 'D';
}

export const GRADE_ORDER: readonly Grade[] = ['D', 'C', 'B', 'A', 'S'];

export function gradeAtLeast(g: Grade | null, min: Grade): boolean {
  return g !== null && GRADE_ORDER.indexOf(g) >= GRADE_ORDER.indexOf(min);
}

/** Bin a timing error for the results histogram. */
export function histBin(err: number, good: number): number {
  const x = (err + good) / (2 * good);
  return Math.max(0, Math.min(HIST_BINS - 1, Math.floor(x * HIST_BINS)));
}

export function resultOf(run: Run, chart: Chart, stars: number): Result {
  const end = run.end ?? 'failed';
  const acc = accuracy(run);
  const misses = run.counts[3] + run.broken;
  const hist = new Array<number>(HIST_BINS).fill(0);
  let sum = 0;
  for (const e of run.errs) {
    hist[histBin(e, run.rules.good)]!++;
    sum += e;
  }
  const length = runLength(chart, run.rules);
  return {
    track: run.track,
    end,
    grade: end === 'cleared' ? gradeFor(acc, misses) : null,
    accuracy: Math.round(acc * 1e6) / 1e6,
    score: Math.round(run.score),
    maxCombo: run.maxCombo,
    counts: [...run.counts],
    tails: run.tails,
    broken: run.broken,
    meanErr: run.errs.length > 0 ? Math.round((sum / run.errs.length) * 100) / 100 : 0,
    hist,
    progress: end === 'cleared' ? 1 : Math.max(0, Math.min(1, (run.t - run.lag) / length)),
    stars,
    output: run.output,
    best: false,
    practice: run.practice,
  };
}
