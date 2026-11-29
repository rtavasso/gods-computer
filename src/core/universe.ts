// The universe contract, simulation half. A universe is a program God wrote.
// This half is pure TypeScript: no DOM, no clock, no Math.random. It is all
// the computer needs to run a universe in the background or offline.
//
// The rendering half lives next to it (src/universes/<id>/view.ts) and only
// reads state and sends actions back. Only the open universe renders.
import type { Decimal } from './bignum.ts';
import type { LocalConstantDef, ResponseCurve } from './constants.ts';
import type { RngState } from './rng.ts';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface UniverseContext {
  /** Resolved values of this universe's local constants (from their settings). */
  readonly constants: Readonly<Record<string, number>>;
  /** Current shared-constant settings: the player's build. */
  readonly shared: Readonly<Record<string, number>>;
  /** True when the player has this universe open. */
  readonly focused: boolean;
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

export interface UniverseSim<S = unknown, A = unknown> {
  id: string;
  /** Display name, e.g. "Hello, World". */
  name: string;
  /** In the fiction, the source file God wrote. */
  file: string;
  tagline: string;
  /** What this universe outputs to the computer, e.g. "lines". */
  outputUnit: string;
  /** Highest version (Refactor) implemented. */
  latestVersion: number;
  /** Shape version of S, for save migrations. */
  stateVersion: number;
  constants: readonly LocalConstantDef[];
  /** Response to each shared constant this universe reads. */
  sharedResponses: Readonly<Record<string, ResponseCurve>>;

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
  /** Validate an untrusted action payload (from UI or a replay file). */
  parseAction(raw: unknown): A | null;

  save(state: S): Json;
  /** Load saved data written at `fromStateVersion`, migrating to the current shape. */
  load(data: Json, fromStateVersion: number): S;
}
