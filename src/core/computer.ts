// The computer: the idle wrapper and an idle game of its own. It always runs.
// It earns cycles from its CPU, compiles each running universe's output into
// more cycles, and spends cycles on hardware, on writing universes, on letting
// them run in the background, and on editing their constants.
//
// All numbers here are provisional; balance/targets.json holds the pacing they
// are tuned against (run `npm run balance`).
import { Decimal } from './bignum.ts';
import { geometricCost } from './constants.ts';

export interface ComputerUpgradeDef {
  id: string;
  name: string;
  /** In the fiction, what God is doing to his machine. */
  description: string;
  cost(level: number): Decimal;
  maxLevel: number;
  /** Human-readable effect at a level, e.g. "+3 cycles/s". */
  effect(level: number): string;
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
    description: 'More cycles compiled from every line of stdout.',
    cost: geometricCost(60, 2),
    maxLevel: 200,
    effect: (level) => `${format1(compileYield(level))} cycles per line`,
  },
];

export function cpuRate(level: number): number {
  return CPU_BASE + level;
}

/** Cycles compiled from one unit of universe output. */
export function compileYield(level: number): number {
  return 2 * (1 + 0.25 * level);
}

/** Cost to write (unlock) a universe. */
export const WRITE_COST: Record<string, number> = {
  'hello-world': 5,
};

/** Cost to let a universe keep running when it isn't open, and offline. */
export const BACKGROUND_COST: Record<string, number> = {
  'hello-world': 15000,
};

/** Offline time is capped (provisional) so a long absence doesn't skip the game. */
export const OFFLINE_CAP_SECONDS = 8 * 3600;

function format1(n: number): string {
  return n >= 100 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 10) / 10);
}
