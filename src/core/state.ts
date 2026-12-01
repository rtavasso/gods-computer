// The whole game state. Everything that matters to the simulation lives here,
// including which universe is open (focus decides what runs), so that a state
// plus a list of actions replays exactly.
import type { Decimal } from './bignum.ts';
import type { LogKind } from './universe.ts';
import type { RngState } from './rng.ts';
import type { ActiveEffect, Arrival } from './economy/kernel.ts';

export interface ConstantSlot {
  /** Highest level bought. */
  level: number;
  /** Level in use; the player can dial back down to any level ≤ `level`. */
  setting: number;
}

export interface UniverseSlot {
  id: string;
  /** Written (unlocked) yet? */
  unlocked: boolean;
  /** Refactor version in use. */
  version: number;
  constants: Record<string, ConstantSlot>;
  /** How many of its local constants are exposed, in declaration order (D-033); the rest are hidden in its source. */
  exposed: number;
  /** Seconds it has run since it was written this run, open or in the background (surfaces its constants). */
  ran: number;
  /** Earned upgrade: may keep running when not open, and offline. */
  background: boolean;
  /** Kept in memory: with `background`, it runs when not open. */
  resident: boolean;
  /** Refactors this run, including patch refactors past the latest version. Each is a point of knowledge. */
  refactors: number;
  /** Best complexity reached since the last Reflection (D-013). */
  peak: number;
  /** Output milestones reached this run (D-036): how far up its ladder this run's output has climbed. */
  milestones: number;
  /** Seconds left of corruption leaked in from a crashed universe upstream. */
  corrupted: number;
  rng: RngState;
  /**
   * The game's own state, owned by its UniverseSim. The computer never
   * reads or edits it, and a Reflection keeps it (D-036): it is the game's
   * save, stored under its own key.
   */
  state: unknown;
  totalOutput: Decimal;
  /**
   * Output since this version began, this run (D-043): what its insight
   * milestones climb. A Refactor to a new version starts it again, so the
   * same ladder pays again, deeper; a Reflection starts it again too, but
   * pays nothing a version already paid.
   */
  versionOutput: Decimal;
  /** Realtime universes: seconds not yet simulated, less than one fine step. */
  lag: number;
}

export interface LogEntry {
  /** Sim time in seconds when it happened. */
  t: number;
  kind: LogKind;
  text: string;
}

export interface ComputerState {
  /** Cycles: the base idle currency, mined by spare FLOPS (D-042), spent on hardware and constants. */
  compute: Decimal;
  totalCompute: Decimal;
  /** Computer upgrade levels by id. */
  upgrades: Record<string, number>;
  /**
   * The machine's generator tiers (src/core/machine.ts): how many were
   * bought, and how many there are now (bought plus what the tier above
   * made). Cleared by a Reflection with the rest of the computer.
   */
  tiers: Record<string, { bought: number; amount: number }>;
}

/**
 * stdout of one universe piped into another's stdin (D-032 §3). The flow
 * tunes one of the target's constants, its port, past what has been bought.
 */
export interface Pipe {
  from: string;
  to: string;
  /** The target's local constant this pipe tunes. */
  port: string;
  /** Levels the flow adds to the port now; the engine keeps it current each step. */
  grant: number;
}

/** What survives a Reflection. */
export interface MetaState {
  /** Unspent insight: paid by each universe's milestones and by Reflections (D-043). */
  insight: number;
  /** Insight earned over all time. */
  insightTotal: number;
  /**
   * Insight milestones paid (D-043), by universe and version (`id@v2`): the
   * most rungs of that version's ladder that have paid. Each pays once, ever.
   */
  rungs: Record<string, number>;
  /** Meta-constant levels by id. */
  levels: Record<string, number>;
  /** How many times each universe's range has been widened (D-044), by universe id. */
  widened: Record<string, number>;
  /** Highest complexity God has ever reached. */
  bestComplexity: number;
  /** Installs and constants bought in an earlier run (progression.ts keys): they come back cheaper. */
  known: string[];
  /** Tests that have ever passed (D-036): achievements, kept forever. Sorted. */
  tests: string[];
}

/** What waits on the computer: prayers and bug reports from the games' inhabitants. */
export interface InboxState {
  /** Oldest first. */
  items: Arrival[];
  /** Per event id: sim time the next one arrives (or is checked for). Missing means now. */
  next: Record<string, number>;
  /** Serial for the next arrival. */
  serial: number;
}

export interface GameState {
  seed: number;
  /** Simulated seconds since the game started (not reset by Reflection). */
  time: number;
  /** Sim time this run began; a Reflection starts a new run. */
  runStarted: number;
  /** Timed effects running now (prayer boosts). */
  effects: ActiveEffect[];
  inbox: InboxState;
  /** Automator ticks done: they act every AUTOMATOR_TICK seconds of sim time. */
  ticks: number;
  /** Automators the player has switched off. */
  automatorsOff: string[];
  computer: ComputerState;
  universes: Record<string, UniverseSlot>;
  /** Shared constants: God's global config, the player's build. */
  shared: Record<string, number>;
  /** Seconds left of a recompile; running universes are paused meanwhile. */
  recompile: number;
  /** Saved builds. */
  presets: (Record<string, number> | null)[];
  pipes: Pipe[];
  /**
   * Yield (D-043): each universe's output, kept by the computer in that
   * universe's own unit, unless it is piped. It builds parts and writes later
   * universes. The field keeps its older name, materials, so saves load as
   * they were.
   */
  materials: Record<string, Decimal>;
  /** Levels of the computer's parts, built from materials (parts.ts). */
  parts: Record<string, number>;
  /** Proficiencies God holds (D-018). */
  proficiencies: string[];
  /** Universe currently open on screen, if any. */
  focus: string | null;
  /**
   * The player isn't looking (window blurred or hidden, or away): the open
   * universe counts as not focused. Not saved; a loaded game starts unpaused.
   */
  paused: boolean;
  rng: RngState;
  /** Newest last, capped. */
  log: LogEntry[];
  /** Monotonic counter for log ids / commit hashes. */
  commits: number;
  counters: {
    refactors: Record<string, number>;
    reflections: number;
    /** Prayers answered, over every run. */
    answered: number;
    /** CLOCK presses, over every run. */
    clocks: number;
  };
  meta: MetaState;
}

export const LOG_CAP = 200;
export const PRESET_SLOTS = 3;
