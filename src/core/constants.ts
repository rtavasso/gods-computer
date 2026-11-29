// The constant schema: what the computer can edit inside a universe.
//
// Two kinds, kept apart on purpose (brief: "the constant schema should
// separate shared constants from constants that belong to one universe"):
//
//  * LocalConstantDef: belongs to one universe. Bought in levels with compute;
//    a simple upgrade. May have a stable range: pushing past it gives more
//    output but makes the universe fragile (fine-tuning pushback).
//  * SharedConstantDef: God's global config, read by several universes. A
//    setting the player chooses (their "build"), not a level that only climbs.
//    Each universe declares a ResponseCurve for each shared constant it reads,
//    so balance scripts can search builds before players do.
import { Decimal } from './bignum.ts';

export interface LocalConstantDef {
  id: string;
  /** Shown in the config file, e.g. PRINT_SPEED. */
  name: string;
  description: string;
  /** Value at a level. Level 0 is the universe as God first wrote it. */
  value(level: number): number;
  /** Compute cost to go from `level` to `level + 1`. */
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
  display?(value: number): string;
}

/**
 * How well a universe runs at a given setting of a shared constant, as a
 * multiplier on its performance (1 = as written). Non-linear by design:
 * peaks, cliffs and thresholds are what make builds worth searching.
 */
export type ResponseCurve = (value: number) => number;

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

/** Gaussian bump around an ideal setting: a building block for response curves. */
export function bump(ideal: number, width: number, floor = 0): ResponseCurve {
  return (v) => floor + (1 - floor) * Math.exp(-(((v - ideal) / width) ** 2));
}
