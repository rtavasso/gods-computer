// The universe contract, simulation half. A universe is a program God wrote.
// This half is pure TypeScript: no DOM, no clock, no Math.random. It is all
// the computer needs to run a universe in the background or offline.
//
// Each universe is meant to become a whole game someone could play on its
// own (D-036), so the computer treats it as a black box: it sees only what
// the game declares (output, tests that pass, knobs with safe ranges, how it
// earns unopened) and never reads or edits the game's state. A Reflection
// keeps the game's state; only a Refactor, which the game declares through
// its versions, starts it over.
//
// The rendering half lives next to it (src/universes/<id>/view.ts) and only
// reads state and sends actions back. Only the open universe renders.
import type { Decimal } from './bignum.ts';
import type { LocalConstantDef, SharedEffect } from './constants.ts';
import type { RngState } from './rng.ts';
import type { UniverseBot } from './bot.ts';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface UniverseContext {
  /** Resolved values of this universe's local constants (from their settings). */
  readonly constants: Readonly<Record<string, number>>;
  /**
   * Current shared-constant settings: the player's build. Physics, not a
   * bonus (D-025): read the ones you declare in `sharedEffects` in your own
   * rules (TIME as your clock's speed, ENTROPY as your noise, ...).
   */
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
  /**
   * In `act` only: real seconds between this universe's last `simulate` step
   * and the moment the input happened (the shell stamps every input). A
   * rhythm game judges a press at its own clock plus this; a replay is the
   * seed, constants and each input with its time. 0 outside `act`.
   */
  readonly sinceStep: number;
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

/** The contract version this file describes. 2 added tests, signals, milestones and the idle model (D-036). */
export const CONTRACT_VERSION = 2;

/** An achievement a game declares (D-036): the computer keeps it once `signals` reports it passing. */
export interface GameTest {
  /** Stable id, unique within the game. */
  id: string;
  /** Short, like a test name: "clears track 3 at S rank". */
  name: string;
  /** One line on what it takes. */
  about: string;
}

/**
 * How a game earns while it isn't open (D-036). A real game can't always run
 * its rules with nobody playing, so it declares a model:
 *  - `simulate`: its rules run unattended (`simulate` with `ctx.focused`
 *    false), as today's games do. The default.
 *  - `rate`: the computer credits `perSec` output each second and doesn't
 *    call `simulate` at all while it's unopened, e.g. a rate from the
 *    player's best run. It must not change while unopened.
 */
export type IdleModel<S> = { model: 'simulate' } | { model: 'rate'; perSec(state: S, ctx: UniverseContext): Decimal };

export interface UniverseSim<S = unknown, A = unknown> {
  /** The contract version this game was written against. Leave out for 1. */
  contract?: number;
  id: string;
  /** Display name, e.g. "Hello, World". */
  name: string;
  /** In the fiction, the source file God wrote. */
  file: string;
  tagline: string;
  /** A stand-in for wrapper work, not one of Riley's chosen games (D-017). */
  draft?: boolean;
  /**
   * Simple to complex (D-014): 0 is the tutorial, then 1, 2, 3. Later tiers
   * unlock at higher complexity, and a tier sets how much complexity a fully
   * grown universe adds to God's (see COMPLEXITY_POINTS in engine.ts).
   */
  tier: number;
  /**
   * What writing it takes: God's complexity. `cycles` is no longer charged
   * (D-042): writing needs the FLOPS its tier asks for at minimum settings
   * (TIER_FLOPS in compute.ts), and is otherwise free.
   */
  unlock: { cycles: number; complexity: number };
  /**
   * @deprecated D-037: running in the background is a free switch once the
   * computer has memory; nothing reads this any more. Kept optional so older
   * games still type-check.
   */
  backgroundCost?: number;
  /** Memory it takes while running in the background. */
  memory: number;
  /** What this universe outputs to the computer, e.g. "lines". */
  outputUnit: string;
  /**
   * What one unit of its output is worth in cycles, to the bots and balance
   * scripts that weigh yield against cycles (D-043). The computer itself
   * never turns output into cycles: output is kept as yield.
   */
  cyclesPerOutput: number;
  /** Refactor versions implemented, v1 first. */
  versions: readonly VersionDef[];
  /** Shape version of S, for save migrations. */
  stateVersion: number;
  /**
   * Fast games (D-023): while the universe is open, `simulate` is called
   * with dt = 1/hz exactly and the computer steps at that rate. Unattended
   * (in the background, offline) it gets any dt, as usual. A universe with
   * this or `onFocusChange` pauses when the window loses focus. Leave out
   * for 0.1 s steps.
   */
  realtime?: { hz: number };
  /**
   * On its own page (play.html), keep running while the player is away: on
   * return the time away (capped like the computer's offline time) is played
   * unattended, as background running would inside God's Computer, and then
   * `onFocusChange(true)` lets the universe report it. Leave out for games
   * that wait for the player, like a song or a race.
   */
  awayProgress?: boolean;
  /**
   * Bot players, playing only through `act` (balance scripts, CI, e2e,
   * ratings). Their runs must replay exactly; the contract test checks.
   */
  bots?: readonly UniverseBot<S, A>[];
  constants: readonly LocalConstantDef[];
  /**
   * Every shared constant this universe's rules read, with what it does here
   * and the range it stays stable in (D-025). The rules read `ctx.shared`
   * directly; there is no multiplier on output from the build, so a setting
   * helps or hurts only through what it does to play. Leave out a constant
   * the universe ignores. The contract test checks that an undeclared one
   * changes nothing.
   */
  sharedEffects?: Readonly<Record<string, SharedEffect>>;

  create(seed: number, version: number): S;
  /**
   * Advance by dt seconds. Unattended (`ctx.focused` false), one large step
   * must give the same result as many small ones (up to float error), so
   * offline catch-up can take big steps. Open, a realtime universe only ever
   * gets its own fine step.
   */
  simulate(state: S, dt: number, ctx: UniverseContext): StepResult;
  act(state: S, action: A, ctx: UniverseContext): ActResult;
  /**
   * The player opened or left this universe (closing it, switching away, or
   * the window losing focus). A song, race or match pauses here. Called
   * after the change; `ctx.focused` is the new value.
   */
  onFocusChange?(state: S, focused: boolean, ctx: UniverseContext): void;
  /** Optional flavour hook: the computer just changed one of this universe's constants. */
  onConstantChange?(state: S, constantId: string, value: number, ctx: UniverseContext): void;
  /** Called every step: keep it cheap. */
  status(state: S, ctx: UniverseContext): UniverseStatus;
  /**
   * How much structure has emerged in this universe (D-013), in the game's
   * own unit (stars, skill levels, ...), at most the version's `cap`. Capped
   * by version, so growing it takes new rules, not grinding. The computer
   * scales it to God's complexity by tier and the last version's cap. Called
   * every step: keep it cheap.
   */
  complexity(state: S, ctx: UniverseContext): number;
  /** Validate an untrusted action payload (from UI or a replay file). */
  parseAction(raw: unknown): A | null;

  /**
   * Output milestones this run, in the game's own unit, smallest first
   * (D-036). Each is worth an equal share of the tier's complexity. Leave
   * out for the computer's default ladder.
   */
  milestones?: readonly number[];
  /** Achievements this game declares (D-036). */
  tests?: readonly GameTest[];
  /**
   * Ids of the declared tests that pass now. Called on the computer's tick,
   * so keep it cheap. Once reported, a test stays passed for good, even if a
   * later call leaves it out.
   */
  signals?(state: S, ctx: UniverseContext): readonly string[];
  /** How it earns while unopened. Leave out for `simulate`. */
  idle?: IdleModel<S>;

  save(state: S): Json;
  /** Load saved data written at `fromStateVersion`, migrating to the current shape. */
  load(data: Json, fromStateVersion: number): S;
}
