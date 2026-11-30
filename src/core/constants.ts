// The constant schema: what the computer can edit inside a universe.
//
// Two kinds, kept apart on purpose (brief: "the constant schema should
// separate shared constants from constants that belong to one universe"):
//
//  * LocalConstantDef: belongs to one universe. Bought in levels with cycles;
//    a simple upgrade. May have a stable range: pushing past it gives more
//    output but makes the universe fragile (fine-tuning pushback).
//  * SharedConstantDef: God's global config, read by several universes. A
//    setting the player chooses (their "build"), not a level that only climbs.
//    Each universe declares a ResponseSpec for each shared constant it reads.
//    Specs are data, not functions, so the profiler can draw them, Reflection
//    can move them, and balance scripts can search builds.
import { Decimal } from './bignum.ts';

export interface LocalConstantDef {
  id: string;
  /** Shown in the config file, e.g. PRINT_SPEED. */
  name: string;
  description: string;
  /** Value at a level. Level 0 is the universe as God first wrote it. */
  value(level: number): number;
  /** Cycle cost to go from `level` to `level + 1`. */
  cost(level: number): Decimal;
  maxLevel: number;
  /** Values outside [min, max] are past the edge of the stable range. */
  stable?: { min: number; max: number };
  /** How the value is written in the config file. */
  display?(value: number): string;
}

export interface SharedConstantDef {
  id: string;
  name: string;
  description: string;
  min: number;
  max: number;
  default: number;
  step: number;
  /** Editable once this many universes have been written. */
  unlockAt: number;
  display?(value: number): string;
}

/**
 * How well a universe runs at a setting of a shared constant, as a multiplier
 * on its output. A bell around `ideal` from `floor` up to `peak`, plus an
 * optional cliff: past `cliff.at` on one side, output is also multiplied by
 * `cliff.mult`. Non-linear by design, so averaging ideals isn't the best build.
 */
export interface ResponseSpec {
  ideal: number;
  /** Distance from the ideal at which the bonus has fallen to about a third. */
  width: number;
  /** Multiplier at the ideal. Default 1.5. */
  peak?: number;
  /** Multiplier far from the ideal. Default 0.5. */
  floor?: number;
  cliff?: { at: number; side: 'above' | 'below'; mult: number };
}

/** Changes to a spec, e.g. from Reflection drift. */
export interface ResponseMods {
  /** Added to the ideal. */
  shift?: number;
  /** Width is multiplied by this (bigger = more forgiving). */
  widen?: number;
}

export function responseAt(spec: ResponseSpec, value: number, mods: ResponseMods = {}): number {
  const peak = spec.peak ?? 1.5;
  const floor = spec.floor ?? 0.5;
  const ideal = spec.ideal + (mods.shift ?? 0);
  const width = Math.max(1e-6, spec.width * (mods.widen ?? 1));
  let m = floor + (peak - floor) * Math.exp(-(((value - ideal) / width) ** 2));
  const c = spec.cliff;
  if (c && ((c.side === 'above' && value > c.at) || (c.side === 'below' && value < c.at))) m *= c.mult;
  return m;
}

export function isStable(def: LocalConstantDef, value: number): boolean {
  if (!def.stable) return true;
  return value >= def.stable.min && value <= def.stable.max;
}

/** Geometric cost curve: base * growth^level. */
export function geometricCost(base: number, growth: number): (level: number) => Decimal {
  return (level) => new Decimal(growth).pow(level).mul(base).floor();
}

/** Clamp a shared-constant setting to its range and step. */
export function clampShared(def: SharedConstantDef, value: number): number {
  const clamped = Math.min(def.max, Math.max(def.min, value));
  const steps = Math.round((clamped - def.min) / def.step);
  return Number((def.min + steps * def.step).toFixed(6));
}

/** Every setting of a shared constant, in order (for the optimizer and the UI). */
export function sharedSettings(def: SharedConstantDef): number[] {
  const out: number[] = [];
  const n = Math.round((def.max - def.min) / def.step);
  for (let i = 0; i <= n; i++) out.push(Number((def.min + i * def.step).toFixed(6)));
  return out;
}
