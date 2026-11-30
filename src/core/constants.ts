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
//    It is physics, not a bonus (D-025): each universe reads the value in its
//    own rules (TIME runs its clock, ENTROPY adds its noise), so whether a
//    setting helps or hurts comes out of play and stability. A universe
//    declares a SharedEffect for each one it reads: what it does there, in a
//    line, and the range it stays stable in.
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
  /**
   * Cycles to put its fader into /etc/god.conf (an install, D-033). Until
   * then every universe reads the default.
   */
  cost: number;
  display?(value: number): string;
}

/**
 * What one shared constant does inside one universe (D-025). The universe's
 * own rules read the value; this only describes it, for the computer and the
 * player. There is no hidden multiplier: if a setting is good for a universe,
 * it's because its game plays better (or produces more) under it.
 */
export interface SharedEffect {
  /**
   * What the setting does here, in one line God can read in god.conf, e.g.
   * "Notes come faster and the timing window shrinks."
   */
  effect: string;
  /**
   * Settings this universe stays stable in. Outside, its own rules decide
   * what breaks (glitches, instability, a crash); the computer marks it as
   * past the edge. Leave out if no setting breaks it.
   */
  stable?: { min: number; max: number };
}

/** How far a setting is past a universe's stable range, in setting units (0 inside it). */
export function pastEdge(effect: SharedEffect | undefined, value: number): number {
  const r = effect?.stable;
  if (!r) return 0;
  return value > r.max ? value - r.max : value < r.min ? r.min - value : 0;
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
