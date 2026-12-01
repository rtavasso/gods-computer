// The computer: the idle wrapper and an idle game of its own. It always runs.
// It earns cycles from its CPU, compiles each running universe's output into
// more cycles, and spends cycles on hardware, on writing universes, on letting
// them run in the background, and on editing their constants. The parts built
// from the universes' own materials (RAM among them) are in parts.ts.
//
// All numbers here are provisional; balance/targets.json holds the pacing they
// are tuned against (run `npm run balance`).
import { Decimal } from './bignum.ts';
import { SHARED_CONSTANTS } from './build.ts';
import { geometricCost } from './constants.ts';

/**
 * One thing an upgrade waits for before it shows (D-033), as data so the
 * economy map can draw the chain: a number of games written, an install,
 * or a shared constant some written game reads.
 */
export type Unlock =
  | { written: number }
  | { installed: string }
  | { reads: string }
  /** God's complexity now, from every world together: what gates the computer's big steps (D-036). */
  | { complexity: number }
  /** A game has reached this many of its output milestones this run: its progress opens the computer's. */
  | { game: string; rungs: number }
  /** A test a game declared has passed (kept for good): its own progression opens the computer's. */
  | { game: string; test: string };

export interface ComputerUpgradeDef {
  id: string;
  name: string;
  /** In the fiction, what God is doing to his machine. */
  description: string;
  cost(level: number): Decimal;
  maxLevel: number;
  /** Human-readable effect at a level, e.g. "+3 cycles/s". */
  effect(level: number): string;
  /**
   * Hidden until it can matter: each install shows once the step before it
   * is done (D-033), so the computer grows a piece at a time. All must hold.
   */
  shows?: readonly Unlock[];
}

export const CPU_BASE = 1;

/** An install's id for a shared constant's fader in god.conf. */
export function faderId(shared: string): string {
  return `fader:${shared}`;
}

/** A one-time install, bought once (maxLevel 1). */
function install(def: Omit<ComputerUpgradeDef, 'cost' | 'maxLevel' | 'effect'> & { price: number; on: string; off: string }): ComputerUpgradeDef {
  const { price, on, off, ...rest } = def;
  return { ...rest, cost: () => new Decimal(price), maxLevel: 1, effect: (level) => (level > 0 ? on : off) };
}

/**
 * Everything the computer can buy with cycles: two dials that climb (the CPU
 * and the compiler) and a chain of installs, each shown once the one before
 * it is bought (D-033: "You have to earn unlocks and subsystems"). The
 * order, by what each needs:
 *
 *   CPU ─ (hello.c) ─ compiler
 *                   └ memory (background running, D-037)
 *   (a second universe) ─ /bin ─ the workbench (parts)
 *                       │      └ (a third universe) ─ /bin/sh (pipes)
 *                       └ god.conf ─ a fader for each shared constant a
 *                                    written universe reads ─ the profiler
 *
 * PROVISIONAL prices, tuned by `npm run whole-run`.
 */
export const COMPUTER_UPGRADES: readonly ComputerUpgradeDef[] = [
  {
    id: 'cpu',
    name: 'Overclock CPU',
    description: 'More FLOPS: the machine’s live capacity. What no universe holds mines cycles.',
    cost: geometricCost(15, 1.55),
    maxLevel: 200,
    effect: (level) => `${format1(cpuRate(level))} FLOPS`,
  },
  {
    id: 'compiler',
    name: 'Compiler optimizations',
    description: 'More cycles compiled from everything the universes output.',
    cost: geometricCost(60, 2),
    maxLevel: 200,
    effect: (level) => `×${format1(compileMult(level))} cycles from output`,
    shows: [{ written: 1 }],
  },
  install({
    id: 'memory',
    name: 'Add memory',
    description: 'Memory for games that keep running when they aren’t open. Each game gets a background switch on its own screen; RAM, a part, adds more.',
    price: 12_000,
    on: 'games can run in the background',
    off: 'only the open game runs',
    shows: [{ written: 1 }],
  }),
  install({
    id: 'bin',
    name: 'mkdir /bin',
    description: 'A patch bay: send a universe’s stdout to a bin, where it piles up as material instead of compiling into cycles.',
    price: 3_000,
    on: 'bins open',
    off: 'no bins',
    shows: [{ written: 2 }],
  }),
  install({
    id: 'workbench',
    name: 'Open the case',
    description: 'A workbench: build parts for the computer from the material in the bins.',
    price: 8_000,
    on: 'parts can be built',
    off: 'case closed',
    shows: [{ installed: 'bin' }],
  }),
  install({
    id: 'godconf',
    name: 'Write /etc/god.conf',
    description: 'One config every universe reads. Each of its faders is installed on its own.',
    price: 5_000,
    on: 'god.conf written',
    off: 'no god.conf',
    shows: [{ written: 2 }],
  }),
  ...SHARED_CONSTANTS.map((def) =>
    install({
      id: faderId(def.id),
      name: `The ${def.name} fader`,
      description: `Puts ${def.name} in god.conf, for you to set. ${def.description}`,
      price: def.cost,
      on: `${def.name} is yours to set`,
      off: `${def.name} fixed at its default`,
      shows: [{ installed: 'godconf' }, { reads: def.id }],
    }),
  ),
  install({
    id: 'profiler',
    name: 'Install a profiler',
    description: 'Shows how each universe responds to every setting of the build.',
    price: 60_000,
    on: 'curves shown',
    off: 'curves hidden',
    shows: [{ installed: 'godconf' }],
  }),
  install({
    id: 'shell',
    name: 'Install /bin/sh',
    description: 'Pipes: send one universe’s stdout into another universe as its stdin.',
    price: 120_000,
    on: 'pipes enabled',
    off: 'no pipes',
    shows: [{ installed: 'bin' }, { written: 3 }],
  }),
];

/** Is this a one-time install (as opposed to a dial that climbs)? */
export function isInstall(def: ComputerUpgradeDef): boolean {
  return def.maxLevel === 1;
}

export function cpuRate(level: number): number {
  return CPU_BASE + level;
}

/** Multiplier on cycles compiled from universe output. */
export function compileMult(level: number): number {
  return 1 + 0.25 * level;
}

/**
 * Offline time is capped (provisional) so a long absence doesn't skip the
 * game. The Scheduler part raises it (D-032); see offlineCap in the engine.
 */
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
