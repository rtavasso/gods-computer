// The computer: the idle wrapper and an idle game of its own. It always runs.
// It earns cycles from its CPU, compiles each running universe's output into
// more cycles, and spends cycles on hardware, on writing universes, on letting
// them run in the background, and on editing their constants.
//
// All numbers here are provisional; balance/targets.json holds the pacing they
// are tuned against (run `npm run balance`).
import { Decimal } from './bignum.ts';
import { geometricCost } from './constants.ts';

/** What an upgrade can see to decide whether to show itself. */
export interface ComputerView {
  /** Universes written so far. */
  written: number;
}

export interface ComputerUpgradeDef {
  id: string;
  name: string;
  /** In the fiction, what God is doing to his machine. */
  description: string;
  cost(level: number): Decimal;
  maxLevel: number;
  /** Human-readable effect at a level, e.g. "+3 cycles/s". */
  effect(level: number): string;
  /** Hidden until it can matter. */
  visible?(view: ComputerView): boolean;
}

export const CPU_BASE = 1;

export const COMPUTER_UPGRADES: readonly ComputerUpgradeDef[] = [
  {
    id: 'cpu',
    name: 'Overclock CPU',
    description: 'More cycles per second, whether or not anything is running.',
    cost: geometricCost(15, 1.55),
    maxLevel: 200,
    effect: (level) => `${format1(cpuRate(level))} cycles/s`,
  },
  {
    id: 'compiler',
    name: 'Compiler optimizations',
    description: 'More cycles compiled from everything the universes output.',
    cost: geometricCost(60, 2),
    maxLevel: 200,
    effect: (level) => `×${format1(compileMult(level))} cycles from output`,
  },
  {
    id: 'ram',
    name: 'Install RAM',
    description: 'Room for one more universe to run in the background.',
    cost: geometricCost(40_000, 25),
    maxLevel: 12,
    effect: (level) => `${memoryFrom(level)} memory`,
    visible: (v) => v.written >= 2,
  },
  {
    id: 'profiler',
    name: 'Install a profiler',
    description: 'Shows how each universe responds to every setting of the build.',
    cost: () => new Decimal(250_000),
    maxLevel: 1,
    effect: (level) => (level > 0 ? 'curves shown' : 'curves hidden'),
    visible: (v) => v.written >= 2,
  },
  {
    id: 'shell',
    name: 'Install /bin/sh',
    description: 'Pipes: send one universe’s stdout into another universe as its stdin.',
    cost: () => new Decimal(1_000_000),
    maxLevel: 1,
    effect: (level) => (level > 0 ? 'pipes enabled' : 'no pipes'),
    visible: (v) => v.written >= 2,
  },
];

export function cpuRate(level: number): number {
  return CPU_BASE + level;
}

/** Multiplier on cycles compiled from universe output. */
export function compileMult(level: number): number {
  return 1 + 0.25 * level;
}

/** Background memory: one universe to start, one more per RAM level. */
export function memoryFrom(ramLevel: number): number {
  return 1 + ramLevel;
}

/** Offline time is capped (provisional) so a long absence doesn't skip the game. */
export const OFFLINE_CAP_SECONDS = 8 * 3600;

/** Seconds a recompile takes; running universes pause meanwhile. */
export const RECOMPILE_SECONDS = 8;

/**
 * A respec costs cycles (D-027, Riley: "Respecing shouldn't be free"): per
 * step any shared constant moves, this many seconds of the computer's
 * current income, and never less than RESPEC_MIN_PER_STEP. A small tweak is
 * cheap; tearing the build up costs minutes of earning. Provisional numbers.
 */
export const RESPEC_SECONDS_PER_STEP = 15;
export const RESPEC_MIN_PER_STEP = 25;

function format1(n: number): string {
  return n >= 100 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 100) / 100);
}
