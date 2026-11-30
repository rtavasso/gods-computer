// The universe contract, simulation half. A universe is a program God wrote.
// This half is pure TypeScript: no DOM, no clock, no Math.random. It is all
// the computer needs to run a universe in the background or offline.
//
// The rendering half lives next to it (src/universes/<id>/view.ts) and only
// reads state and sends actions back. Only the open universe renders.
import type { Decimal } from './bignum.ts';
import type { LocalConstantDef, ResponseSpec } from './constants.ts';
import type { RngState } from './rng.ts';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface UniverseContext {
  /** Resolved values of this universe's local constants (from their settings). */
  readonly constants: Readonly<Record<string, number>>;
  /** Current shared-constant settings: the player's build. */
  readonly shared: Readonly<Record<string, number>>;
  /**
   * True when the player has this universe open. Open universes run their
   * full rules; in the background a universe may use a simpler rate model
   * (D-015), as long as big steps still match small ones.
   */
  readonly focused: boolean;
  /** Refactor version in use. */
  readonly version: number;
  /** Proficiencies God holds (D-018). Room in the contract only: always empty until that mechanic is designed. */
  readonly proficiencies: readonly string[];
  /** Another universe's stdout piped into this one, if any. */
  readonly stdin: { from: string; perSec: number } | null;
  /** This universe's own random stream. */
  readonly rng: RngState;
  /** Add a line to the computer's log (commit messages, bug reports). */
  log(text: string, kind?: LogKind): void;
}

export type LogKind = 'commit' | 'bug' | 'system' | 'universe';

export interface StepResult {
  /** Output delivered to the computer during this step, in the universe's unit. */
  output: Decimal;
}

export interface ActResult {
  ok: boolean;
  reason?: string;
  /** Output the action delivered to the computer (e.g. a keystroke finishing a line). */
  output?: Decimal;
}

/** A short status the computer shows for a universe in its process list. */
export interface UniverseStatus {
  /** Output per second at the current rates while running. */
  outputPerSec: Decimal;
  /** e.g. "running", "crashed", "fragile 64%" */
  health: 'ok' | 'fragile' | 'crashed';
  detail: string;
}

/** One Refactor version of a universe. `versions[0]` is v1. */
export interface VersionDef {
  version: number;
  /** Short name, e.g. "putchar". */
  name: string;
  /** What this version changes, in one line. */
  summary: string;
  /** Complexity this universe must reach in this version before God can refactor it. */
  refactorAt: number;
  /** The most complexity this version can hold. At least `refactorAt`. */
  cap: number;
}

export interface UniverseSim<S = unknown, A = unknown> {
  id: string;
  /** Display name, e.g. "Hello, World". */
  name: string;
  /** In the fiction, the source file God wrote. */
  file: string;
  tagline: string;
  /** A stand-in for wrapper work, not one of Riley's chosen games (D-017). */
  draft?: boolean;
  /** Simple (1) to complex (3+): later tiers unlock at higher complexity (D-014). */
  tier: number;
  /** What writing it takes: cycles, and God's complexity. */
  unlock: { cycles: number; complexity: number };
  /** Cycles to let it keep running when it isn't open, and offline. */
  backgroundCost: number;
  /** Memory it takes while running in the background. */
  memory: number;
  /** What this universe outputs to the computer, e.g. "lines". */
  outputUnit: string;
  /** Cycles compiled from one unit of output, before compiler upgrades. */
  cyclesPerOutput: number;
  /** Refactor versions implemented, v1 first. */
  versions: readonly VersionDef[];
  /** Shape version of S, for save migrations. */
  stateVersion: number;
  constants: readonly LocalConstantDef[];
  /** Response to each shared constant this universe reads. */
  sharedResponses: Readonly<Record<string, ResponseSpec>>;

  create(seed: number, version: number): S;
  /**
   * Advance by dt seconds. Must give the same result for one large step as for
   * many small ones (up to float error), so offline catch-up can take big steps.
   */
  simulate(state: S, dt: number, ctx: UniverseContext): StepResult;
  act(state: S, action: A, ctx: UniverseContext): ActResult;
  /** Optional flavour hook: the computer just changed one of this universe's constants. */
  onConstantChange?(state: S, constantId: string, value: number, ctx: UniverseContext): void;
  status(state: S, ctx: UniverseContext): UniverseStatus;
  /**
   * How much structure has emerged in this universe (D-013), on a shared
   * rough scale. Capped by version, so growing it takes new rules, not grinding.
   */
  complexity(state: S, ctx: UniverseContext): number;
  /** Validate an untrusted action payload (from UI or a replay file). */
  parseAction(raw: unknown): A | null;

  save(state: S): Json;
  /** Load saved data written at `fromStateVersion`, migrating to the current shape. */
  load(data: Json, fromStateVersion: number): S;
}
