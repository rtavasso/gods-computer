// Subsystems (D-032 §2): God's computer is built from what the universes
// make. Each written universe opens one part of the machine. A part's levels
// cost cycles and that universe's own material (its output, kept in the bin
// instead of compiled), and how many levels can be built depends on how far
// that universe has grown this run: getting good at Number Line is how the
// Clock goes higher.
//
// All numbers are provisional, like everything in balance.
import { Decimal } from './bignum.ts';
import { geometricCost } from './constants.ts';

export interface PartDef {
  id: string;
  name: string;
  /** The universe whose material builds it, and whose growth caps its levels. */
  universe: string;
  /** In the fiction, what this part of God's machine does. */
  description: string;
  maxLevel: number;
  /** Cycles to go from `level` to `level + 1`. */
  cost(level: number): Decimal;
  /**
   * Material to go from `level` to `level + 1`, in the universe's own unit.
   * Level 1 is about five minutes of playing that universe (measured with its
   * bots, whole-run harness); each level after needs more.
   */
  material(level: number): Decimal;
  /** What it does at a level, in a few words. */
  effect(level: number): string;
}

/** Levels every part can reach once its universe is complete. */
export const PART_MAX = 10;

/** How much more material each level of a part needs than the one before. */
export const MATERIAL_GROWTH = 2.2;

export const PARTS: readonly PartDef[] = [
  {
    id: 'toolchain',
    name: 'Toolchain',
    universe: 'hello-world',
    description: 'Every universe’s constants cost fewer cycles to edit.',
    maxLevel: PART_MAX,
    cost: geometricCost(2_000, 3),
    material: geometricCost(400, MATERIAL_GROWTH),
    effect: (l) => `constants ×${round2(toolchainMult(l))} cycles`,
  },
  {
    id: 'clock',
    name: 'Clock',
    universe: 'number-line',
    description: 'Every cycle the computer earns is multiplied.',
    maxLevel: PART_MAX,
    cost: geometricCost(8_000, 3),
    material: geometricCost(600, MATERIAL_GROWTH),
    effect: (l) => `×${round2(clockMult(l))} cycles`,
  },
  {
    id: 'bus',
    name: 'Bus',
    universe: 'momentum',
    description: 'More pipes at once, and each pipe tunes harder.',
    maxLevel: PART_MAX,
    cost: geometricCost(15_000, 3),
    material: geometricCost(3_000, MATERIAL_GROWTH),
    effect: (l) => `${pipeSlots(l)} ${pipeSlots(l) === 1 ? 'pipe' : 'pipes'}, tuning ×${round2(busMult(l))}`,
  },
  {
    id: 'ram',
    name: 'RAM',
    universe: 'strata',
    description: 'Room for one more universe to run in the background.',
    maxLevel: PART_MAX,
    cost: geometricCost(20_000, 4),
    material: geometricCost(150, MATERIAL_GROWTH),
    effect: (l) => `${memoryFrom(l)} memory`,
  },
  {
    id: 'cooling',
    name: 'Cooling',
    universe: 'cooldown',
    description: 'Recompiles cost fewer cycles and finish sooner.',
    maxLevel: PART_MAX,
    cost: geometricCost(30_000, 3),
    material: geometricCost(3_000, MATERIAL_GROWTH),
    effect: (l) => `recompile ×${round2(coolingMult(l))}`,
  },
  {
    id: 'scheduler',
    name: 'Scheduler',
    universe: 'tickworld',
    description: 'Time away counts for longer, and universes run faster in the background.',
    maxLevel: PART_MAX,
    cost: geometricCost(250_000, 3),
    material: geometricCost(800, MATERIAL_GROWTH),
    effect: (l) => `${awayHours(l)} h away, background ×${round2(backgroundMult(l))}`,
  },
];

export function partById(id: string): PartDef | undefined {
  return PARTS.find((p) => p.id === id);
}

/** Toolchain: multiplier on what a universe's constants cost. */
export function toolchainMult(level: number): number {
  return 0.85 ** level;
}

/** Clock: multiplier on every cycle earned, from the CPU and compiled. */
export function clockMult(level: number): number {
  return 1.25 ** level;
}

/** Bus: how many pipes can run at once. */
export function pipeSlots(level: number): number {
  return 1 + level;
}

/** Bus: multiplier on how many levels a pipe tunes. */
export function busMult(level: number): number {
  return 1 + 0.25 * level;
}

/** RAM: background memory, one universe to start and one more per level. */
export function memoryFrom(level: number): number {
  return 1 + level;
}

/** Cooling: multiplier on a recompile's cycles and its seconds. */
export function coolingMult(level: number): number {
  return 0.8 ** level;
}

/** Scheduler: hours of time away that count. */
export function awayHours(level: number): number {
  return 8 + 2 * level;
}

/** Scheduler: multiplier on a universe's output while it runs unopened. */
export function backgroundMult(level: number): number {
  return 1 + 0.1 * level;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
