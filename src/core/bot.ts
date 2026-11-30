// Bot players. A bot plays a universe the way a person would, only through
// `act`, so balance scripts, CI checks and chart ratings can use it. Each
// game ships the bots its spec names on `UniverseSim.bots`; the runners in
// solo.ts (one universe alone) and engine-level helpers (inside the
// computer) drive them.
import type { RngState } from './rng.ts';
import type { UniverseContext } from './universe.ts';

/** One input a bot makes during the coming step. */
export interface BotInput<A = unknown> {
  action: A;
  /**
   * Real seconds into the coming step at which the input happens, from 0 up
   * to (not including) the step size. The universe sees it as
   * `ctx.sinceStep`. Default 0.
   */
  at?: number;
}

/** What a bot knows besides the universe's state. */
export interface BotView {
  /** Real seconds per step while the universe is open: 1/hz for realtime universes, else 0.1. */
  readonly step: number;
  /** Real seconds this bot has been playing. */
  readonly elapsed: number;
}

export interface UniverseBot<S = unknown, A = unknown> {
  /** e.g. "timing-20ms". */
  id: string;
  /** e.g. "Timing bot, σ 20 ms". */
  label: string;
  /**
   * Called before every step while the universe is open: return the inputs
   * the player makes during that step, in any order. A bot may read the whole
   * state (it's a tool, not a fair player); skill comes from its own error
   * model. Use `rng` for every random choice, never Math.random and never the
   * universe's own `ctx.rng`, so a bot run is reproducible and doesn't change
   * the universe's random stream.
   */
  decide(state: Readonly<S>, ctx: UniverseContext, rng: RngState, view: BotView): BotInput<A>[];
}
