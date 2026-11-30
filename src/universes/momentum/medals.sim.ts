// Tracks as the game uses them, the bots' lines, and medal times.
//
// Medal times come from the bots: the perfect follower of the expert's line
// sets the developer time under the rules a run is raced with, and Gold,
// Silver and Bronze are shares of it measured offline per track
// (tools/build-par.ts): Gold the mid bot's one-in-five time, Silver its
// median, Bronze the novice's median. So when God
// changes the physics, the medals move with it and stay as hard to earn.
// Pure and cached.
import { DEFAULT_RULES, type Rules } from './physics.sim.ts';
import { follow, marksFrom, PERFECT, type Mark } from './route.sim.ts';
import { compileTrack, type Track, type TrackData } from './track.sim.ts';
import { TRACKS } from './tracks/data.ts';
import { PAR } from './tracks/par.ts';

export const MEDALS = ['none', 'Bronze', 'Silver', 'Gold', 'Developer'] as const;
export type Medal = 0 | 1 | 2 | 3 | 4;
export const NONE = 0;
export const BRONZE = 1;
export const SILVER = 2;
export const GOLD = 3;
export const DEV = 4;
/** Complexity points a medal is worth on a track. */
export const MEDAL_POINTS = [0, 1, 2, 3, 5];
/** A track's par: medal times over the developer's, and the stretches each bot takes the safe line through. */
export interface Par {
  gold: number;
  silver: number;
  bronze: number;
  safeIn: Record<string, number[]>;
}
/** Until tools/build-par.ts has measured a track. */
const DEFAULT_PAR: Par = { gold: 1.4, silver: 1.7, bronze: 2.3, safeIn: {} };

/** Medal times over the developer's for a track (from the mid and novice bots' times). */
export function parOf(index: number): Par {
  return PAR[Math.max(0, Math.min(TRACK_COUNT - 1, Math.floor(index)))] ?? DEFAULT_PAR;
}

export const TRACK_COUNT = TRACKS.length;

const compiled: (Track | undefined)[] = [];
export function trackAt(index: number): Track {
  const i = Math.max(0, Math.min(TRACK_COUNT - 1, Math.floor(index)));
  return (compiled[i] ??= compileTrack(TRACKS[i]!));
}

export function trackData(index: number): TrackData {
  return TRACKS[Math.max(0, Math.min(TRACK_COUNT - 1, Math.floor(index)))]!;
}

export type Line = 'expert' | 'safe' | 'secret';

const markCache = new Map<string, Mark[]>();
/** Marks of a track's recorded line (the secret's under its own gravity). */
export function lineMarks(index: number, line: Line): Mark[] {
  const key = `${index}:${line}`;
  let m = markCache.get(key);
  if (!m) {
    const data = trackData(index);
    const inputs = data.routes?.[line] ?? [];
    const rules = line === 'secret' && data.secret ? { ...DEFAULT_RULES, gravity: data.secret.gravity } : DEFAULT_RULES;
    m = marksFrom(trackAt(index), inputs, rules);
    markCache.set(key, m);
  }
  return m;
}

export function rulesKey(r: Rules): string {
  return `${r.friction},${r.airControl},${r.grappleLength},${r.gravity}`;
}

export interface MedalTimes {
  /** Seconds, by medal index (index 0 unused). */
  times: [number, number, number, number, number];
}

const medalCache = new Map<string, number[]>();

function round2up(t: number): number {
  return Math.ceil(t * 100 - 1e-6) / 100;
}

/** Developer time under these rules: the perfect follower of the expert line (default rules if it can't finish). */
export function devTime(index: number, rules: Rules): number {
  const r = follow(trackAt(index), index, lineMarks(index, 'expert'), rules, PERFECT);
  if (r.finished !== null) return r.finished;
  if (rulesKey(rules) === rulesKey(DEFAULT_RULES)) return 60;
  return devTime(index, DEFAULT_RULES);
}

/** Times to beat for Developer, Gold, Silver, Bronze (index by medal). */
export function medalTimes(index: number, rules: Rules): number[] {
  const key = `${index}|${rulesKey(rules)}`;
  let t = medalCache.get(key);
  if (!t) {
    const dev = round2up(devTime(index, rules));
    const p = parOf(index);
    t = [Infinity, round2up(dev * p.bronze), round2up(dev * p.silver), round2up(dev * p.gold), dev];
    medalCache.set(key, t);
    if (medalCache.size > 200) medalCache.delete(medalCache.keys().next().value!);
  }
  return t;
}

/** The medal a finish time earns under these rules. */
export function medalFor(index: number, rules: Rules, time: number): Medal {
  const t = medalTimes(index, rules);
  for (let m = DEV; m >= BRONZE; m--) if (time <= t[m]! + 1e-9) return m as Medal;
  return NONE;
}
