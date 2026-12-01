// Earned progression (D-033, Riley: "You have to earn unlocks and subsystems
// like constants and games and everything. Right now its all just handed to
// you"). A run starts with the CPU and hello.c; everything else is earned:
//
//  * Installs: the computer's subsystems are a chain of one-time purchases,
//    each shown once the step before it is done (computer.ts).
//  * Constants: a universe is written with its first local constant in
//    God's reach. The rest stay hidden in its source until it has run a
//    while (or grown), then cost cycles to expose.
//  * Universes: from the third on, writing one also takes material binned
//    from an older one, so the patch bay is how the ladder climbs.
//  * Memory: what God has bought before comes back cheaper after a
//    Reflection, so a second run climbs faster.
//
// All numbers are PROVISIONAL and tuned against scripts/whole-run.ts.
import { Decimal } from './bignum.ts';
import type { LocalConstantDef } from './constants.ts';

/** Yield a universe takes to write, from an older universe (D-043). */
export interface WriteMaterial {
  from: string;
  amount: number;
}

/** What each universe needs from an older one's yield to be written (none for the first two). */
export const WRITE_MATERIAL: Readonly<Record<string, WriteMaterial>> = {
  momentum: { from: 'number-line', amount: 400 },
  strata: { from: 'momentum', amount: 2_500 },
  cooldown: { from: 'hello-world', amount: 2_000 },
  tickworld: { from: 'cooldown', amount: 5_000 },
};

/**
 * A universe's constants surface as it runs: the i-th (from 0) shows after
 * i times its tier's EXPOSE_SECONDS of running this run (open or in the
 * background), or sooner, once the universe reaches a share of its tier's
 * complexity points (the last at EXPOSE_SHARE). Running always gets there,
 * so a universe whose growth needs a hidden constant never sticks.
 */
export const EXPOSE_SECONDS = [240, 360, 480, 720] as const;
export const EXPOSE_SHARE = 0.3;
/** Exposing a constant costs this many times its first level. */
export const EXPOSE_COST_MULT = 5;
/** And never less than this. */
export const EXPOSE_MIN_COST = 250;

/** Seconds of running after which a universe's i-th constant (from 0) shows. */
export function exposeAfter(tier: number, index: number): number {
  if (index <= 0) return 0;
  return EXPOSE_SECONDS[Math.max(0, Math.min(EXPOSE_SECONDS.length - 1, Math.floor(tier) || 0))]! * index;
}

/** The complexity at which a universe's i-th constant (from 0) shows, if it hasn't by running. */
export function exposeAt(points: number, index: number, count: number): number {
  if (index <= 0) return 0;
  return Math.ceil((points * EXPOSE_SHARE * index) / Math.max(1, count - 1));
}

/** Cycles to expose a constant, before memory's discount. */
export function exposeBaseCost(def: LocalConstantDef): Decimal {
  return Decimal.max(new Decimal(EXPOSE_MIN_COST), def.cost(0).mul(EXPOSE_COST_MULT)).floor();
}

/** What a thing God has bought in an earlier run costs, as a share of its price. */
export const REMEMBERED = 0.5;

/** Keys for what God remembers across Reflections. */
export function knownInstall(id: string): string {
  return `install:${id}`;
}
export function knownConstant(universe: string, constant: string): string {
  return `const:${universe}:${constant}`;
}
