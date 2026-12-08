// The in-game clock (Riley's doc: days, not wall time). A day is a morning
// page, about ten minutes of yard from dawn to dusk, an evening, a night.
// The clock reads 6:30 on the morning page, runs 7:00 → 18:00 through the
// yard, and 18:30 → 22:00 through the evening.
import { DAY } from '../numbers.ts';
import type { BirdsState } from './state.ts';

const H = 3600;
/** Yard: in-game seconds per sim second (11 hours over DAY.yardLen). */
export const YARD_SPEED = (11 * H) / DAY.yardLen;

/** In-game seconds since midnight. */
export function clockOf(s: BirdsState): number {
  const d = s.day;
  switch (d.phase) {
    case 'morning':
      return 6.5 * H + Math.min(0.45 * H, d.t * 3);
    case 'yard':
      return d.t <= DAY.yardLen ? 7 * H + d.t * YARD_SPEED : 18 * H + Math.min(0.45 * H, (d.t - DAY.yardLen) * 30);
    case 'evening':
      return 18.5 * H + Math.min(3.5 * H, d.t * 20);
    case 'night':
      return 23 * H;
  }
}

/** 0 dawn … 1 dusk (the yard's light); the morning page is dawn, the evening dusk. */
export function dayLight(s: BirdsState): number {
  const d = s.day;
  if (d.phase === 'yard') return Math.max(0, Math.min(1, d.t / DAY.yardLen));
  return d.phase === 'morning' ? 0 : 1;
}

/** Yard seconds left before dusk (the whole day on the morning page, none after). */
export function timeLeft(s: BirdsState): number {
  const d = s.day;
  if (d.phase === 'yard') return Math.max(0, DAY.yardLen - d.t);
  return d.phase === 'morning' ? DAY.yardLen : 0;
}

/** Sim time the yard began today (s.t − day.t while in the yard). */
export function yardStart(s: BirdsState): number {
  return s.t - s.day.t;
}

/** Which hour of the yard it is. */
export function hourOf(t: number): 'early' | 'midday' | 'late' {
  return t < DAY.earlyEnd ? 'early' : t < DAY.lateFrom ? 'midday' : 'late';
}

/** Daylight seconds a deal has left: today's rest plus its later days (contract: shown as days and a bar). */
export function daylightUntil(s: BirdsState, endDay: number): number {
  const later = Math.max(0, endDay - s.day.n) * DAY.yardLen;
  return later + (endDay >= s.day.n ? timeLeft(s) : 0);
}
