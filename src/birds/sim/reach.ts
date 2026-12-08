// The market you can reach (step 6; Riley's doc: TAM, the total addressable
// market, caps followers, and awareness buildings raise it). Avian reckons
// how many bird people your posts can reach: a base, plus what each open
// building adds. Overnight growth slows as you near it; you never lose
// followers to it.
import { TAM } from '../numbers.ts';
import { buildingById } from '../buildings.ts';
import type { BirdsState } from './state.ts';

/** Bird people your posts can reach: the base plus every open building's awareness. */
export function tamOf(s: BirdsState): number {
  let t: number = TAM.base;
  for (const id of s.sanctuary.open) t += buildingById(id).tam;
  return t;
}

/** The share of a post's followers that still find you: max(0, 1 − F / TAM). */
export function headroom(s: BirdsState, followers = s.followers): number {
  return Math.max(0, 1 - followers / tamOf(s));
}

/** 15000 → '15,000' (no locale: the same everywhere). */
export function commas(n: number): string {
  const x = Math.round(Math.abs(n));
  const s = String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return n < 0 ? `-${s}` : s;
}
