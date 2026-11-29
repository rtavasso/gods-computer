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
  /** Earned upgrade: keeps running when not open, and offline. */
  background: boolean;
  rng: RngState;
  /** Universe-specific state, owned by its UniverseSim. */
  state: unknown;
  totalOutput: Decimal;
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

export interface GameState {
  seed: number;
  /** Simulated seconds since this run started. */
  time: number;
  computer: ComputerState;
  universes: Record<string, UniverseSlot>;
  /** Shared constants: God's global config, the player's build. */
  shared: Record<string, number>;
  /** Universe currently open on screen, if any. */
  focus: string | null;
  rng: RngState;
  /** Newest last, capped. */
  log: LogEntry[];
  /** Monotonic counter for log ids / commit hashes. */
  commits: number;
  counters: {
    refactors: Record<string, number>;
    reflections: number;
  };
}

export const LOG_CAP = 200;
