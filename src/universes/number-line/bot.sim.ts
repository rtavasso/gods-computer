// The timing bot (spec: "hits each note at its time plus a normal error, and
// drops notes when density outruns its reaction"). It plays only through
// `act`, pressing and releasing like a person on a keyboard: two keys in
// turn, holds kept down to their tail, taps under a hold on the other key.
//
// Its error is human-shaped, using the same per-note difficulty the star
// rating reads (off-beats, broken pulses, density, short previews): a note
// rated 1.3× harder gets 1.3× the σ. Each attempt also has a form, a
// lognormal factor on σ, so some runs are sharper than others and a hard
// track can take a few tries.
//
// A bot keeps no memory between calls: every random draw is a pure hash of
// its own seed, the attempt number and the note, so a run replays exactly.
import type { UniverseBot } from '../../core/bot.ts';
import { hashFloat, type RngState } from '../../core/rng.ts';
import type { UniverseContext } from '../../core/universe.ts';
import { dropChance, noteFactors, type Chart } from './chart.sim.ts';
import { noteTime, type Run } from './play.sim.ts';
import { chartFor, ratingRules } from './setlist.sim.ts';
import type { NLAction, NLState } from './sim.ts';

/** Spread of a bot's form between attempts (σ of log σ). */
export const FORM_SPREAD = 0.12;
/** Chance of a lapse: a note simply not pressed. */
export const LAPSE = 0.003;
/** A hold is let go this many σ after its tail, on average. */
const RELEASE_LATE_SIGMAS = 1.2;
/**
 * Practice: a bot is sloppier on a track it hasn't played much. Its σ is
 * σ × (1 + PRACTICE_GAIN × e^(−attempts before / PRACTICE_TAU)), so a first
 * try is 45% worse and the tenth is about as good as it gets.
 */
export const PRACTICE_GAIN = 0.45;
export const PRACTICE_TAU = 2.5;

/** The σ a bot plays with after `prior` attempts at a track, before its form. */
export function practicedSigma(sigma: number, prior: number): number {
  return sigma * (1 + PRACTICE_GAIN * Math.exp(-Math.max(0, prior) / PRACTICE_TAU));
}

export interface BotOptions {
  /** Timing error, real ms. */
  sigma: number;
  /** Which track to play; by default the first open track not yet cleared. */
  track?: number;
  /** Retry after a result (default true); else close it and pick again. */
  retry?: boolean;
}

/** A standard normal from two uniforms (Box–Muller). */
function gauss(u1: number, u2: number): number {
  return Math.sqrt(-2 * Math.log(Math.max(1e-12, u1))) * Math.cos(2 * Math.PI * u2);
}

/**
 * The bot's own seed: read from its rng without advancing it (so the
 * universe's stream is untouched), mixed with the setlist's seed so two
 * universes don't share one bot's errors note for note.
 */
function botKey(rng: RngState, seed: number): number {
  return (rng.a ^ Math.imul(rng.b, 0x9e3779b1) ^ rng.c ^ Math.imul(seed, 0x85ebca6b)) >>> 0;
}

interface Plan {
  /** Song seconds of each press, NaN for a dropped note. */
  pressAt: Float64Array;
  /** Song seconds each hold is let go. */
  releaseAt: Float64Array;
}

// Plans are pure functions of (bot key, attempt, sigma, chart, rules): cache the last few.
const planCache = new Map<string, Plan>();

function planFor(key: number, attempt: number, sigma: number, prior: number, chart: Chart, run: Run): Plan {
  const id = `${key}|${attempt}|${sigma}|${prior}|${run.track}|${run.rules.rate}|${run.rules.good}|${run.rules.approach}|${run.rules.gravity}|${run.rules.entropy}|${chart.notes.length}|${run.jitterSeed}`;
  const hit = planCache.get(id);
  if (hit) return hit;
  const n = chart.notes.length;
  const m = noteFactors(chart, ratingRules(run.rules));
  const form = Math.exp(FORM_SPREAD * gauss(hashFloat(key, attempt, 1), hashFloat(key, attempt, 2)));
  const s = practicedSigma(sigma, prior) * form;
  const pressAt = new Float64Array(n);
  const releaseAt = new Float64Array(n);
  const rate = run.rules.rate;
  for (let i = 0; i < n; i++) {
    const note = chart.notes[i]!;
    const gap = i > 0 ? ((note.t - chart.notes[i - 1]!.t) / rate) * 1000 : Infinity;
    const drop = hashFloat(key, attempt, i, 3) < dropChance(s, gap) || hashFloat(key, attempt, i, 4) < LAPSE;
    if (drop) {
      pressAt[i] = NaN;
      continue;
    }
    const err = s * m[i]! * gauss(hashFloat(key, attempt, i, 5), hashFloat(key, attempt, i, 6));
    pressAt[i] = noteTime(chart, run, i) + (err / 1000) * rate;
    if (note.hold) {
      const late = s * (RELEASE_LATE_SIGMAS * 0.5 + RELEASE_LATE_SIGMAS * gauss(hashFloat(key, attempt, i, 8), hashFloat(key, attempt, i, 9)));
      releaseAt[i] = note.end + (late / 1000) * rate;
    }
  }
  // Keep presses in order (a person can't press the next note before this one).
  let last = -Infinity;
  for (let i = 0; i < n; i++) {
    const p = pressAt[i]!;
    if (Number.isNaN(p)) continue;
    if (p < last) pressAt[i] = last;
    last = pressAt[i]!;
  }
  const plan = { pressAt, releaseAt };
  planCache.set(id, plan);
  if (planCache.size > 16) planCache.delete(planCache.keys().next().value!);
  return plan;
}

interface Pending {
  t: number;
  action: NLAction;
}

/** The track a bot plays next. */
function nextTrack(state: NLState, opts: BotOptions, open: (i: number) => boolean): number {
  if (opts.track !== undefined && open(opts.track)) return opts.track;
  for (let i = 0; i < state.records.length; i++) if (open(i) && state.records[i]!.clears === 0) return i;
  return 0;
}

export function timingBot(
  opts: BotOptions,
  isOpen: (state: NLState, i: number) => boolean,
): UniverseBot<NLState, NLAction> {
  return {
    id: `timing-${opts.sigma}ms${opts.track !== undefined ? `-t${opts.track}` : ''}`,
    label: `Timing bot, σ ${opts.sigma} ms${opts.track !== undefined ? `, track ${opts.track + 1}` : ''}`,
    decide(state, ctx: UniverseContext, rng, view) {
      if (state.crashed) return [{ action: { type: 'restart' } }];
      if (state.result) {
        if (opts.retry === false) return [{ action: { type: 'close' } }];
        return [{ action: { type: 'retry' } }];
      }
      const run = state.run;
      if (!run) return [{ action: { type: 'start', track: nextTrack(state, opts, (i) => isOpen(state, i)) } }];
      if (run.paused) return [{ action: { type: 'resume' } }];
      if (run.end || run.countdown > 0) return [];
      const chart = chartFor(state.seed, run.track, run.rules.entropy);
      const prior = Math.max(0, (state.records[run.track]?.attempts ?? 1) - 1);
      const plan = planFor(botKey(rng, state.seed), state.runs, opts.sigma, prior, chart, run);
      const from = run.t;
      const to = run.t + view.step * run.rules.rate;
      const out: Pending[] = [];
      // Presses for notes from the cursor on; overlapping taps go on the other key.
      const holdKey = run.hold?.key ?? -1;
      for (let i = run.cursor; i < chart.notes.length; i++) {
        const p = plan.pressAt[i]!;
        if (Number.isNaN(p)) continue;
        if (p >= to) break;
        if (p < from) continue;
        let k = i % 2;
        if (k === holdKey) k = 1 - k;
        out.push({ t: p, action: { type: 'press', key: k, t: p } });
        // Taps come back up at once; holds stay down.
        if (!chart.notes[i]!.hold) out.push({ t: p + 1e-6, action: { type: 'release', key: k, t: p + 1e-6 } });
      }
      if (run.hold) {
        const r = plan.releaseAt[run.hold.note]!;
        if (r < to) out.push({ t: Math.max(from, r), action: { type: 'release', key: run.hold.key, t: Math.max(from, r) } });
      }
      out.sort((a, b) => a.t - b.t);
      return out.map((p) => ({ action: p.action, at: Math.max(0, (p.t - from) / run.rules.rate) }));
    },
  };
}
