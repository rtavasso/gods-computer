// The whole game state. Everything that matters to the simulation lives here,
// including which universe is open (focus decides what runs), so that a state
// plus a list of actions replays exactly.
import type { Decimal } from './bignum.ts';
import type { LogKind } from './universe.ts';
import type { RngState } from './rng.ts';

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
  /** Earned upgrade: may keep running when not open, and offline. */
  background: boolean;
  /** Kept in memory: with `background`, it runs when not open. */
  resident: boolean;
  /** Refactors this run, including patch refactors past the latest version. Each is a point of knowledge. */
  refactors: number;
  /** Best complexity reached since the last Reflection (D-013). */
  peak: number;
  /** Seconds left of corruption leaked in from a crashed universe upstream. */
  corrupted: number;
  rng: RngState;
  /** Universe-specific state, owned by its UniverseSim. */
  state: unknown;
  totalOutput: Decimal;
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
  /** Cycles: the base idle currency, spent to edit constants. */
  compute: Decimal;
  totalCompute: Decimal;
  /** Computer upgrade levels by id. */
  upgrades: Record<string, number>;
}

/** stdout of one universe piped into another's stdin. */
export interface Pipe {
  from: string;
  to: string;
}

/** What survives a Reflection. */
export interface MetaState {
  /** Unspent insight. */
  insight: number;
  /** Insight earned over all Reflections. */
  insightTotal: number;
  /** Meta-constant levels by id. */
  levels: Record<string, number>;
  /** Highest complexity God has ever reached. */
  bestComplexity: number;
}

export interface GameState {
  seed: number;
  /** Simulated seconds since the game started (not reset by Reflection). */
  time: number;
  computer: ComputerState;
  universes: Record<string, UniverseSlot>;
  /** Shared constants: God's global config, the player's build. */
  shared: Record<string, number>;
  /** Seconds left of a recompile; running universes are paused meanwhile. */
  recompile: number;
  /** Saved builds. */
  presets: (Record<string, number> | null)[];
  /** Per universe, per shared constant: how far Reflection has moved its ideal. */
  drift: Record<string, Record<string, number>>;
  pipes: Pipe[];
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
  };
  meta: MetaState;
}

export const LOG_CAP = 200;
export const PRESET_SLOTS = 3;
