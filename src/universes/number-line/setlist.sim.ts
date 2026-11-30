// The setlist: 12 tracks in 4 bands, generated from the universe's seed.
// Each track is a song plus a difficulty within its band, chosen so the
// track lands near its target rating at the default build. Tracks are made
// lazily and cached by seed (a song and its chart are pure functions of the
// seed), so creating a universe costs nothing until a track is played.
import { deriveSeed } from '../../core/rng.ts';
import { buildChart, starsFor, type Chart, type RatingRules } from './chart.sim.ts';
import { composeSong, type Song } from './song.sim.ts';
import type { Rules } from './play.sim.ts';

export const BANDS = 4;
export const TRACKS_PER_BAND = 3;
export const TRACK_COUNT = BANDS * TRACKS_PER_BAND;
/** Clears in a band that open the next one. */
export const CLEARS_TO_OPEN = 2;

/** Ratings each track aims for at the default build (ENTROPY 0.3, base constants). */
export const TARGET_STARS: readonly number[] = [1.0, 1.05, 1.1, 1.6, 1.9, 2.25, 2.85, 3.05, 3.2, 3.7, 4.05, 4.4];
/** Rules the targets are set under. */
export const TARGET_RULES: RatingRules & { entropy: number } = { rate: 1, good: 85, approach: 1.2, gravity: 1, entropy: 0.3 };
/** Difficulties tried for each song, and songs tried for each track. */
const D_STEPS = 9;
const SONG_TRIES = 4;
/** Close enough to a target to stop looking. */
const TARGET_SLACK = 0.12;

export const TITLES: readonly string[] = [
  'Off by One',
  'Carry the One',
  'Hello, Beat',
  'Rounding Error',
  'Integer Overflow',
  'Floating Point',
  'Null Pointer',
  'Divide by Zero',
  'Stack Overflow',
  'Race Condition',
  'Infinite Loop',
  'Heisenbug',
  'Segfault Waltz',
  'Two’s Complement',
  'Big Endian',
  'Tail Call',
  'Busy Wait',
  'Little Endian',
  'Fencepost',
  'Bit Flip',
  'Cache Miss',
  'Kernel Panic',
  'Not a Number',
  'Undefined Behaviour',
];

export interface TrackInfo {
  index: number;
  band: number;
  title: string;
  song: Song;
  /** Difficulty within the band, 0..1. */
  d: number;
}

interface Cached {
  info: TrackInfo;
  charts: Map<string, Chart>;
  stars: Map<string, number>;
}

const CACHE_LIMIT = 8;
const cache = new Map<number, Map<number, Cached>>();
const titleCache = new Map<number, string[]>();

function seedCache(seed: number): Map<number, Cached> {
  let m = cache.get(seed);
  if (!m) {
    m = new Map();
    cache.set(seed, m);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  }
  return m;
}

/** Twelve distinct titles for a seed (cheap, no songs made). */
export function titles(seed: number): readonly string[] {
  let t = titleCache.get(seed);
  if (!t) {
    const pool = [...TITLES];
    t = [];
    for (let i = 0; i < TRACK_COUNT; i++) {
      const j = Math.floor(((deriveSeed(seed, `title:${i}`) >>> 0) / 4294967296) * pool.length);
      t.push(pool.splice(j, 1)[0]!);
    }
    titleCache.set(seed, t);
    if (titleCache.size > 64) titleCache.delete(titleCache.keys().next().value!);
  }
  return t;
}

export function bandOf(index: number): number {
  return Math.floor(index / TRACKS_PER_BAND);
}

function entropyKey(e: number): string {
  return (Math.round(Math.max(0, Math.min(1, e)) * 20) / 20).toFixed(2);
}

function make(seed: number, index: number): Cached {
  const band = bandOf(index);
  const target = TARGET_STARS[index]!;
  let best: { song: Song; d: number; err: number } | null = null;
  for (let tryNo = 0; tryNo < SONG_TRIES; tryNo++) {
    const song = composeSong(deriveSeed(seed, `track:${index}:${tryNo}`), band);
    for (let k = 0; k < D_STEPS; k++) {
      const d = k / (D_STEPS - 1);
      const s = starsFor(buildChart(song, d, TARGET_RULES.entropy), TARGET_RULES);
      const err = Math.abs(s - target);
      if (!best || err < best.err - 1e-9) best = { song, d, err };
    }
    if (best && best.err <= TARGET_SLACK) break;
  }
  return { info: { index, band, title: titles(seed)[index]!, song: best!.song, d: best!.d }, charts: new Map(), stars: new Map() };
}

function cached(seed: number, index: number): Cached {
  const m = seedCache(seed);
  let c = m.get(index);
  if (!c) {
    c = make(seed, index);
    m.set(index, c);
  }
  return c;
}

export function track(seed: number, index: number): TrackInfo {
  return cached(seed, index).info;
}

/** The track's chart with ENTROPY's ghost notes (cached per 0.05 of ENTROPY). */
export function chartFor(seed: number, index: number, entropy: number): Chart {
  const c = cached(seed, index);
  const key = entropyKey(entropy);
  let chart = c.charts.get(key);
  if (!chart) {
    chart = buildChart(c.info.song, c.info.d, Number(key));
    c.charts.set(key, chart);
  }
  return chart;
}

export function ratingRules(rules: Pick<Rules, 'rate' | 'good' | 'approach' | 'gravity'>): RatingRules {
  return { rate: rules.rate, good: rules.good, approach: rules.approach, gravity: rules.gravity };
}

/** The track's star rating under these rules (cached). */
export function starsUnder(seed: number, index: number, rules: Pick<Rules, 'rate' | 'good' | 'approach' | 'gravity' | 'entropy'>): number {
  const c = cached(seed, index);
  const key = `${rules.rate.toFixed(4)}|${rules.good.toFixed(3)}|${rules.approach.toFixed(3)}|${rules.gravity.toFixed(3)}|${entropyKey(rules.entropy)}`;
  let s = c.stars.get(key);
  if (s === undefined) {
    s = starsFor(chartFor(seed, index, rules.entropy), ratingRules(rules));
    c.stars.set(key, s);
    if (c.stars.size > 256) c.stars.delete(c.stars.keys().next().value!);
  }
  return s;
}

/** Notes per real second over the whole track. */
export function notesPerSecond(seed: number, index: number, rules: Pick<Rules, 'rate' | 'entropy'>): number {
  const chart = chartFor(seed, index, rules.entropy);
  return chart.length > 0 ? (chart.notes.length * rules.rate) / chart.length : 0;
}
