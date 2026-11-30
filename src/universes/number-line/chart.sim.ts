// Charts and star ratings. A chart is cut from a song's own onsets: each
// section follows its loudest voice (drums in the intro, bass or snare in the
// verse, the lead in the chorus, long lead notes in the break), thinned to a
// density and rhythmic grid set by the difficulty. Long notes become holds.
// ENTROPY adds quiet off-beat ghost snares to the music and to the chart.
//
// A star rating is the precision a player needs: the timing error (σ, in ms)
// at which a human-like player would hit 90% of the notes, and 80% of the
// hardest stretch. Halving that σ adds STARS_PER_DOUBLING stars. It reads
// the rules in play (window, tempo, preview), so an easier window lowers what
// a clear is worth and a faster tempo raises it.
import { hashFloat } from '../../core/rng.ts';
import { sectionAt, STEPS_PER_BAR, type SectionKind, type Song, type SongEvent, type Voice } from './song.sim.ts';

export interface ChartNote {
  /** Song seconds. */
  t: number;
  step: number;
  /** Song seconds the hold ends (equal to `t` for a tap). */
  end: number;
  hold: boolean;
  src: Voice;
  /** 0 on a beat, 1 on an eighth off-beat, 2 on a sixteenth. */
  metric: 0 | 1 | 2;
  /** Lands while an earlier hold is still held (needs a second finger). */
  overlap: boolean;
}

export interface Chart {
  notes: readonly ChartNote[];
  /** Ghost snares ENTROPY added to the music (also in `notes`). */
  ghosts: readonly SongEvent[];
  /** Judgement units: every note, plus one for each hold's tail. */
  units: number;
  /** Song seconds. */
  length: number;
  stepSec: number;
}

/** What the difficulty model reads from the rules in play. */
export interface RatingRules {
  /** Playback rate: TEMPO × 2^TIME. */
  rate: number;
  /** Good window either side, in real ms (the widest that still counts as a hit). */
  good: number;
  /** Seconds a note is visible before it lands. */
  approach: number;
  /** Shared GRAVITY: notes accelerate toward 0. 1 as first written. */
  gravity: number;
}

export const STARS_PER_DOUBLING = 2.1;
/** σ (ms) needed for a 1★ chart. */
export const SIGMA_ONE_STAR = 64;
/** Hit share a chart is rated at, over the whole song and its hardest stretch. */
export const RATE_AT = 0.9;
export const RATE_PEAK_AT = 0.8;
/** How much harder a note is to time, by where it falls and what surrounds it. */
const METRIC_FACTOR = [1, 1.15, 1.35] as const;
/** Same gap as the note before, two beats or less: the pulse carries you. */
const STEADY_FACTOR = 0.85;
/** On the beat after a note on the beat, a beat or two later: tapping along, even if the gap changed. */
const ON_PULSE_FACTOR = 0.8;
/** A gap that isn't the last one, doubled or halved: the rhythm turns. */
const CHANGE_FACTOR = 1.12;
/** More than two beats since the last note: no pulse to lean on. */
const ISOLATED_FACTOR = 1.1;
/** Taps while a hold is held need a second finger. */
const OVERLAP_FACTOR = 1.3;
/** Above this many notes per second, density makes every note harder. */
const DENSITY_FREE_NPS = 2.5;
const DENSITY_EXPONENT = 0.75;
/** Length of a rated stretch, in real seconds. */
const PEAK_WINDOW_S = 8;

// ------------------------------------------------------------------ chart

function metricOf(step: number): 0 | 1 | 2 {
  return step % 4 === 0 ? 0 : step % 2 === 0 ? 1 : 2;
}

const WEIGHTS: Record<SectionKind, Partial<Record<Voice, number>>> = {
  intro: { kick: 0.9, snare: 0.9, bass: 0.6, hat: 0.3, open: 0.5, ghost: 0.4 },
  verse: { bass: 0.95, snare: 0.85, kick: 0.8, lead: 0.7, hat: 0.3, open: 0.35, ghost: 0.45 },
  chorus: { lead: 1, snare: 0.8, kick: 0.75, bass: 0.6, hat: 0.28, open: 0.4, ghost: 0.45 },
  break: { lead: 1, kick: 0.7, bass: 0.5, hat: 0.2, ghost: 0.4 },
  outro: { kick: 0.9, snare: 0.9, bass: 0.6, open: 0.6, hat: 0.3, ghost: 0.4 },
};
const SECTION_DENSITY: Record<SectionKind, number> = { intro: 0.6, verse: 0.9, chorus: 1.15, break: 0.5, outro: 0.6 };
const METRIC_BONUS = [1, 0.85, 0.7] as const;

interface Candidate {
  step: number;
  sal: number;
  voice: Voice;
  len: number;
}

/** Notes per beat at the easy and hard end of each band, before the section factor. */
const PER_BEAT: readonly (readonly [number, number])[] = [
  [0.6, 1.0],
  [1.6, 2.4],
  [1.9, 2.6],
  [2.5, 3.6],
];

/** Knobs for a band and a difficulty within it (0..1). */
export function chartKnobs(band: number, d: number) {
  const b = Math.max(0, Math.min(3, band));
  const x = Math.max(0, Math.min(1, d));
  return {
    /** Notes per beat before the section factor. */
    perBeat: PER_BEAT[b]![0] + (PER_BEAT[b]![1] - PER_BEAT[b]![0]) * x,
    /** Allowed metric levels. */
    // Band 1 (the first songs anyone plays) stays on the beat: quarters and halves.
    grid: b === 0 ? 0 : b === 1 ? (x > 0.35 ? 2 : 1) : 2,
    /** Share of eighth off-beats kept when allowed. */
    eighths: 1,
    /** Longest run of adjacent sixteenths. */
    burst: b === 0 ? 0 : b === 1 ? 2 : b === 2 ? 2 + Math.round(x * 2) : 4 + Math.round(x * 4),
    /** Shortest hold in steps, and the chance a long enough note becomes one. */
    holdMin: [8, 6, 4, 4][b]!,
    holdChance: 0.45 + 0.12 * b,
    /** Taps allowed while a hold is held. */
    overlap: b === 3 && x > 0.3,
    /** Smallest gap between notes, in steps. */
    minGap: b === 0 ? 4 : b === 1 ? (x > 0.35 ? 1 : 2) : 1,
  } as const;
}

/** Cut a chart from a song. `d` is the difficulty within the song's band, 0..1. */
export function buildChart(song: Song, d: number, entropy: number): Chart {
  const k = chartKnobs(song.band, d);
  // Best candidate per step.
  const byStep = new Map<number, Candidate>();
  for (const ev of song.events) {
    if (ev.voice === 'pad') continue;
    const sec = sectionAt(song, ev.step);
    const w = WEIGHTS[sec.kind][ev.voice] ?? 0;
    if (w <= 0) continue;
    const m = metricOf(ev.step);
    if (m > k.grid) continue;
    if (song.band === 0 && m === 1 && hashFloat(song.seed, ev.step, 11) >= k.eighths) continue;
    const sal = w * (0.6 + 0.4 * ev.vel) * METRIC_BONUS[m];
    const prev = byStep.get(ev.step);
    if (!prev || sal > prev.sal) byStep.set(ev.step, { step: ev.step, sal, voice: ev.voice, len: ev.len });
  }
  // Per bar, the most salient onsets up to a budget, respecting gaps and bursts.
  const chosen = new Set<number>();
  const ok = (step: number) => {
    for (let g = 1; g < k.minGap; g++) if (chosen.has(step - g) || chosen.has(step + g)) return false;
    if (k.burst > 0 && k.minGap === 1) {
      let run = 1;
      for (let s = step - 1; chosen.has(s); s--) run++;
      for (let s = step + 1; chosen.has(s); s++) run++;
      if (run > k.burst) return false;
    } else if (k.minGap === 1) {
      if (chosen.has(step - 1) || chosen.has(step + 1)) return false;
    }
    return true;
  };
  for (let bar = 0; bar < song.bars; bar++) {
    const sec = sectionAt(song, bar * STEPS_PER_BAR);
    const noise = 0.85 + 0.3 * hashFloat(song.seed, bar, 3);
    const budget = Math.max(1, Math.round(k.perBeat * SECTION_DENSITY[sec.kind] * 4 * noise));
    const cands: Candidate[] = [];
    for (let i = 0; i < STEPS_PER_BAR; i++) {
      const c = byStep.get(bar * STEPS_PER_BAR + i);
      if (c) cands.push(c);
    }
    cands.sort((a, b) => b.sal - a.sal || a.step - b.step);
    let n = 0;
    for (const c of cands) {
      if (n >= budget) break;
      if (!ok(c.step)) continue;
      chosen.add(c.step);
      n++;
    }
  }
  // Holds from long melodic notes; what they cover is dropped (or kept as an
  // overlapping tap in the hardest band).
  const steps = [...chosen].sort((a, b) => a - b);
  const notes: ChartNote[] = [];
  let holdUntil = -1;
  for (let idx = 0; idx < steps.length; idx++) {
    const step = steps[idx]!;
    const c = byStep.get(step)!;
    const inHold = step <= holdUntil;
    if (inHold) {
      const drum = c.voice === 'kick' || c.voice === 'snare';
      if (!(k.overlap && drum && step < holdUntil - 1)) continue;
    }
    const next = steps[idx + 1] ?? Infinity;
    const melodic = c.voice === 'lead' || c.voice === 'bass';
    const sec = sectionAt(song, step).kind;
    let hold = false;
    let end = step;
    if (!inHold && melodic && sec !== 'intro' && sec !== 'outro' && c.len >= k.holdMin && hashFloat(song.seed, step, 5) < k.holdChance) {
      hold = true;
      end = step + c.len;
      // Leave room after the tail.
      if (!k.overlap && next <= end) end = Math.min(end, next - 2);
      if (end - step < k.holdMin) hold = false;
    }
    if (hold) holdUntil = end + 1;
    notes.push({
      t: step * song.stepSec,
      step,
      end: (hold ? end : step) * song.stepSec,
      hold,
      src: c.voice,
      metric: metricOf(step),
      overlap: inHold,
    });
  }
  // ENTROPY: ghost snares on off-beats, in the music and the chart.
  const ghosts: SongEvent[] = [];
  if (entropy > 0) {
    const room = song.band <= 1 ? 2 : 1;
    const taken = new Set<number>();
    for (const n of notes) {
      for (let s = n.step - room + 1; s <= (n.hold ? Math.round(n.end / song.stepSec) + 1 : n.step) + room - 1; s++) taken.add(s);
    }
    const p = Math.min(1, entropy) * 0.12;
    for (let step = STEPS_PER_BAR * 2; step < song.bars * STEPS_PER_BAR; step++) {
      if (metricOf(step) === 0 || taken.has(step)) continue;
      const kind = sectionAt(song, step).kind;
      if (kind === 'break' || kind === 'outro') continue;
      if (hashFloat(song.seed, step, 23) >= p) continue;
      for (let s = step - room + 1; s <= step + room - 1; s++) taken.add(s);
      const t = step * song.stepSec;
      ghosts.push({ t, step, len: 1, voice: 'ghost', pitch: 0, vel: 0.3 });
      notes.push({ t, step, end: t, hold: false, src: 'ghost', metric: metricOf(step), overlap: false });
    }
    notes.sort((a, b) => a.step - b.step);
  }
  const units = notes.length + notes.filter((n) => n.hold).length;
  return { notes, ghosts, units, length: song.length, stepSec: song.stepSec };
}

// ------------------------------------------------------------------ difficulty model

/**
 * How hard each note is to time, as a multiplier on a player's σ, for the
 * rules in play. Shared by the star rating and the bot, so both agree on
 * what makes a chart hard: off-beats, gaps that break the pulse, density,
 * taps under a held note, and short previews.
 */
export function noteFactors(chart: Chart, rules: RatingRules): Float64Array {
  const notes = chart.notes;
  const out = new Float64Array(notes.length);
  const read = Math.pow(1.2 / Math.max(0.2, rules.approach), 0.3) * gravityRead(rules.gravity);
  const beatReal = (chart.stepSec * 4) / rules.rate;
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i]!;
    const tr = n.t / rules.rate;
    while (lo < i && notes[lo]!.t / rules.rate < tr - 1) lo++;
    while (hi < notes.length && notes[hi]!.t / rules.rate <= tr + 1) hi++;
    const nps = (hi - lo) / 2;
    const ioi = i > 0 ? (n.t - notes[i - 1]!.t) / rules.rate : Infinity;
    const prevIoi = i > 1 ? (notes[i - 1]!.t - notes[i - 2]!.t) / rules.rate : Infinity;
    let m = METRIC_FACTOR[n.metric];
    const beats = ioi / beatReal;
    const onPulse = n.metric === 0 && i > 0 && notes[i - 1]!.metric === 0 && beats <= 2.01 && Math.abs(beats - Math.round(beats)) < 0.02;
    if (Number.isFinite(ioi) && Number.isFinite(prevIoi)) {
      const r = ioi / prevIoi;
      if (onPulse) m *= ON_PULSE_FACTOR;
      else if (Math.abs(r - 1) < 0.02 && ioi <= 2.01 * beatReal) m *= STEADY_FACTOR;
      else if (Math.abs(r - 2) > 0.04 && Math.abs(r - 0.5) > 0.01 && Math.abs(r - 1) >= 0.02) m *= CHANGE_FACTOR;
    } else if (onPulse) m *= ON_PULSE_FACTOR;
    if (ioi > 2 * beatReal) m *= ISOLATED_FACTOR;
    if (n.overlap) m *= OVERLAP_FACTOR;
    m *= Math.pow(Math.max(1, nps / DENSITY_FREE_NPS), DENSITY_EXPONENT);
    out[i] = m * read;
  }
  return out;
}

/**
 * Reading cost of GRAVITY: notes that rush in at the end are harder to time
 * than notes that glide at one speed. 0.9× with no pull, 1.11× at 2.
 */
export function gravityRead(gravity: number): number {
  return 2 ** (0.15 * (Math.max(0, Math.min(2, gravity)) - 1));
}

/** Fastest gap (ms) a player of this σ can keep up with. */
export function minGapMs(sigma: number): number {
  return 45 + 1.1 * sigma;
}

/** Chance a player of this σ can't get to a note this soon after the last one. */
export function dropChance(sigma: number, gapMs: number): number {
  const need = minGapMs(sigma);
  if (gapMs >= need) return 0;
  return Math.min(0.9, (1.5 * (need - gapMs)) / need);
}

/** erf, Abramowitz–Stegun 7.1.26 (|error| < 1.5e-7). */
export function erf(x: number): number {
  const s = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

/** Expected hit share over notes [from, to) for a player of this σ. */
function expectedHits(chart: Chart, rules: RatingRules, m: Float64Array, sigma: number, from = 0, to = chart.notes.length): number {
  let hits = 0;
  let units = 0;
  const notes = chart.notes;
  for (let i = from; i < to; i++) {
    const n = notes[i]!;
    const gap = i > 0 ? ((n.t - notes[i - 1]!.t) / rules.rate) * 1000 : Infinity;
    const p = (1 - dropChance(sigma, gap)) * erf(rules.good / (Math.SQRT2 * sigma * m[i]!));
    hits += p;
    units++;
    if (n.hold) {
      // The tail breaks when the hold is let go a Good window early.
      hits += p * (0.5 + 0.5 * erf(rules.good / (Math.SQRT2 * 1.2 * sigma)));
      units++;
    }
  }
  return units > 0 ? hits / units : 1;
}

/** The σ (ms) at which the expected hit share equals `target`. */
function sigmaFor(chart: Chart, rules: RatingRules, m: Float64Array, target: number, from = 0, to = chart.notes.length): number {
  let lo = Math.log(2);
  let hi = Math.log(400);
  if (expectedHits(chart, rules, m, Math.exp(lo), from, to) < target) return Math.exp(lo);
  if (expectedHits(chart, rules, m, Math.exp(hi), from, to) >= target) return Math.exp(hi);
  for (let it = 0; it < 28; it++) {
    const mid = (lo + hi) / 2;
    if (expectedHits(chart, rules, m, Math.exp(mid), from, to) >= target) lo = mid;
    else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}

/** The precision a chart needs: the smaller of the whole song's σ and its hardest stretch's. */
export function neededSigma(chart: Chart, rules: RatingRules): number {
  if (chart.notes.length === 0) return 400;
  const m = noteFactors(chart, rules);
  let sigma = sigmaFor(chart, rules, m, RATE_AT);
  // Hardest stretches: windows of PEAK_WINDOW_S real seconds, stepping by half a window.
  const notes = chart.notes;
  const span = PEAK_WINDOW_S * rules.rate;
  for (let start = 0; start < chart.length; start += span / 2) {
    let from = 0;
    while (from < notes.length && notes[from]!.t < start) from++;
    let to = from;
    while (to < notes.length && notes[to]!.t < start + span) to++;
    if (to - from < 6) continue;
    sigma = Math.min(sigma, sigmaFor(chart, rules, m, RATE_PEAK_AT, from, to));
  }
  return sigma;
}

/** Stars from needed precision. 0 for an empty chart. */
export function starsFor(chart: Chart, rules: RatingRules): number {
  if (chart.notes.length === 0) return 0;
  const s = 1 + STARS_PER_DOUBLING * Math.log2(SIGMA_ONE_STAR / neededSigma(chart, rules));
  return Math.max(0.1, Math.round(s * 100) / 100);
}
