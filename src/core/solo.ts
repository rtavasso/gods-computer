// One universe on its own, without the computer: the single-universe page,
// bot runs, chart ratings and replays all use this. It follows the same
// stepping rules as the computer (stepping.ts), so a game plays the same
// alone and inside God's Computer.
//
// A replay is the setup (seed, version, constants, build) plus each input
// with its time; `replay` reproduces the run exactly.
import { Decimal } from './bignum.ts';
import { SHARED_CONSTANTS } from './build.ts';
import type { BotInput, UniverseBot } from './bot.ts';
import { OFFLINE_CAP_SECONDS } from './computer.ts';
import { createRng, deriveSeed, type RngState } from './rng.ts';
import type { UniverseSlot } from './state.ts';
import { TICK, simulateUniverse, sinceStepFor, stepSizeFor } from './stepping.ts';
import type { ActResult, Json, LogKind, UniverseContext, UniverseSim } from './universe.ts';

/** Most steps a catch-up takes (as offline.ts), so a long absence loads fast. */
const CATCH_UP_STEPS = 20_000;

export interface SoloSetup {
  seed: number;
  /** Refactor version, 1 by default. */
  version?: number;
  /** Local constant levels by id (0 by default). */
  levels?: Record<string, number>;
  /** Shared-constant settings (defaults otherwise). */
  shared?: Record<string, number>;
  /** Whether the player is looking at it. True by default. */
  focused?: boolean;
}

/** One input of a replay: what happened and when, in real seconds from the start. */
export interface SoloInput<A = unknown> {
  t: number;
  action: A;
}

export interface SoloLogEntry {
  t: number;
  kind: LogKind;
  text: string;
}

const LOG_CAP = 200;

function defaultShared(): Record<string, number> {
  return Object.fromEntries(SHARED_CONSTANTS.map((c) => [c.id, c.default]));
}

export class Solo<S = unknown, A = unknown> {
  readonly sim: UniverseSim<S, A>;
  readonly seed: number;
  /** Shaped like the computer's slot, so a view can't tell the difference. */
  readonly slot: UniverseSlot;
  shared: Record<string, number>;
  focused: boolean;
  /** Real seconds simulated. */
  time = 0;
  /** Output delivered (the computer would keep this as the universe's yield). */
  output = new Decimal(0);
  readonly log: SoloLogEntry[] = [];

  constructor(sim: UniverseSim<S, A>, setup: SoloSetup) {
    this.sim = sim;
    this.seed = setup.seed >>> 0;
    const version = Math.max(1, Math.min(sim.versions.length, Math.floor(setup.version ?? 1) || 1));
    const uSeed = deriveSeed(this.seed, sim.id);
    const constants: UniverseSlot['constants'] = {};
    for (const c of sim.constants) {
      const level = Math.max(0, Math.min(c.maxLevel, Math.floor(setup.levels?.[c.id] ?? 0)));
      constants[c.id] = { level, setting: level };
    }
    this.slot = {
      id: sim.id,
      unlocked: true,
      version,
      constants,
      exposed: sim.constants.length,
      ran: 0,
      background: false,
      resident: false,
      refactors: 0,
      peak: 0,
      milestones: 0,
      corrupted: 0,
      rng: createRng(uSeed),
      state: sim.create(uSeed, version),
      totalOutput: new Decimal(0),
      versionOutput: new Decimal(0),
      lag: 0,
    };
    this.shared = { ...defaultShared(), ...(setup.shared ?? {}) };
    this.focused = setup.focused ?? true;
  }

  get state(): S {
    return this.slot.state as S;
  }

  /** Real seconds per step right now. */
  get stepSize(): number {
    return this.focused ? stepSizeFor(this.sim) : TICK;
  }

  constants(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const c of this.sim.constants) out[c.id] = c.value(this.slot.constants[c.id]?.setting ?? 0);
    return out;
  }

  context(sinceStep = 0): UniverseContext {
    return {
      constants: this.constants(),
      shared: this.shared,
      focused: this.focused,
      version: this.slot.version,
      proficiencies: [],
      stdin: null,
      sinceStep,
      rng: this.slot.rng,
      log: (text, kind = 'universe') => {
        this.log.push({ t: this.time, kind, text });
        if (this.log.length > LOG_CAP) this.log.splice(0, this.log.length - LOG_CAP);
      },
    };
  }

  /** Advance `dt` real seconds as one step (realtime universes split it into fine steps while focused). */
  step(dt: number): void {
    if (!(dt > 0)) return;
    const out = simulateUniverse(this.sim as UniverseSim, this.slot, dt, this.context());
    this.addOutput(out);
    this.time += dt;
    this.updatePeak();
  }

  /** Advance `seconds` in steps of the current step size. */
  advance(seconds: number): void {
    let left = seconds;
    while (left > 1e-12) {
      const dt = Math.min(this.stepSize, left);
      this.step(dt);
      left -= dt;
    }
  }

  /** An input `at` real seconds after the last step. Returns the universe's answer. */
  act(action: A, at = 0): ActResult {
    const ctx = this.context(sinceStepFor(this.sim as UniverseSim, this.slot, this.focused, at));
    const result = this.sim.act(this.state, action, ctx);
    if (result.output) this.addOutput(result.output);
    this.updatePeak();
    return result;
  }

  /** Validate an untrusted action (from a view or a replay file), then act. */
  actRaw(raw: unknown, at = 0): ActResult {
    const a = this.sim.parseAction(raw);
    return a === null ? { ok: false, reason: 'bad action' } : this.act(a, at);
  }

  /**
   * Time away played unattended (the single-universe page, `awayProgress`):
   * capped like the computer's offline time, in at most 20,000 steps, with
   * the universe unfocused and then focused again so it can report.
   */
  catchUp(awaySeconds: number, cap = OFFLINE_CAP_SECONDS): { simulated: number; capped: boolean; output: Decimal } {
    const away = Number.isFinite(awaySeconds) ? Math.max(0, awaySeconds) : 0;
    const simulated = Math.min(away, cap);
    const before = this.output;
    if (simulated > 0) {
      const was = this.focused;
      this.setFocused(false);
      const h = Math.max(TICK, simulated / CATCH_UP_STEPS);
      let left = simulated;
      while (left > 1e-9) {
        const dt = Math.min(h, left);
        this.step(dt);
        left -= dt;
      }
      this.setFocused(was);
    }
    return { simulated, capped: away > cap, output: this.output.sub(before) };
  }

  setFocused(on: boolean): void {
    if (this.focused === on) return;
    this.focused = on;
    this.sim.onFocusChange?.(this.state, on, this.context());
  }

  /** Set a local constant to a level (its setting follows). */
  setLevel(id: string, level: number): void {
    const def = this.sim.constants.find((c) => c.id === id);
    if (!def) return;
    const l = Math.max(0, Math.min(def.maxLevel, Math.floor(level)));
    this.slot.constants[id] = { level: l, setting: l };
    this.sim.onConstantChange?.(this.state, id, def.value(l), this.context());
  }

  setShared(values: Record<string, number>): void {
    for (const def of SHARED_CONSTANTS) {
      const v = values[def.id];
      if (v !== undefined && Number.isFinite(v)) this.shared[def.id] = Math.max(def.min, Math.min(def.max, v));
    }
  }

  /** Start over at a version (a Refactor, minus the computer's bookkeeping). */
  setVersion(version: number): void {
    const v = Math.max(1, Math.min(this.sim.versions.length, Math.floor(version) || 1));
    this.slot.version = v;
    this.slot.state = this.sim.create(deriveSeed(this.seed, `${this.sim.id}:v${v}`), v);
    this.slot.lag = 0;
    this.slot.peak = 0;
  }

  /** The universe's complexity in its own unit. */
  complexity(): number {
    const c = this.sim.complexity(this.state, this.context());
    return Number.isFinite(c) && c > 0 ? c : 0;
  }

  save(): Json {
    return {
      seed: this.seed,
      version: this.slot.version,
      levels: Object.fromEntries(Object.entries(this.slot.constants).map(([k, c]) => [k, c.setting])),
      shared: { ...this.shared },
      time: this.time,
      lag: this.slot.lag,
      output: this.output.toString(),
      peak: this.slot.peak,
      stateVersion: this.sim.stateVersion,
      state: this.sim.save(this.state),
    };
  }

  /** Restore a `save()`; anything unreadable falls back to a fresh start. */
  static load<S, A>(sim: UniverseSim<S, A>, data: unknown): Solo<S, A> {
    const d = (typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
    const num = (v: unknown, f = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : f);
    const levels: Record<string, number> = {};
    if (typeof d.levels === 'object' && d.levels !== null) {
      for (const [k, v] of Object.entries(d.levels as Record<string, unknown>)) levels[k] = num(v);
    }
    const shared: Record<string, number> = {};
    if (typeof d.shared === 'object' && d.shared !== null) {
      for (const [k, v] of Object.entries(d.shared as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v)) shared[k] = v;
    }
    const solo = new Solo(sim, { seed: num(d.seed, 1), version: num(d.version, 1), levels });
    solo.setShared(shared);
    if ('state' in d) solo.slot.state = sim.load((d.state ?? null) as Json, num(d.stateVersion, sim.stateVersion));
    solo.time = Math.max(0, num(d.time));
    solo.slot.lag = Math.min(1, Math.max(0, num(d.lag)));
    solo.slot.peak = Math.max(0, num(d.peak));
    try {
      const out = new Decimal(String(d.output ?? 0));
      solo.output = Number.isNaN(out.mag) || out.lt(0) ? new Decimal(0) : out;
    } catch {
      solo.output = new Decimal(0);
    }
    return solo;
  }

  private addOutput(out: Decimal): void {
    if (out.gt(0)) {
      this.output = this.output.add(out);
      this.slot.totalOutput = this.slot.totalOutput.add(out);
    }
  }

  private updatePeak(): void {
    const c = this.complexity();
    if (c > this.slot.peak) this.slot.peak = c;
  }
}

/**
 * Replay a run: the same setup and inputs give the same state, exactly.
 * Inputs are applied in time order, each after the step boundary before it.
 */
export function replay<S, A>(sim: UniverseSim<S, A>, setup: SoloSetup, inputs: readonly SoloInput<A>[], seconds: number): Solo<S, A> {
  const solo = new Solo(sim, setup);
  const queue = [...inputs].filter((i) => Number.isFinite(i.t) && i.t >= 0).sort((a, b) => a.t - b.t);
  let next = 0;
  while (solo.time < seconds - 1e-9) {
    const h = Math.min(solo.stepSize, seconds - solo.time);
    // An input belongs to the step it falls inside. The margin is relative
    // to the step, so float rounding in long runs can't move an input.
    while (next < queue.length && queue[next]!.t < solo.time + h * (1 - 1e-7)) {
      const input = queue[next++]!;
      solo.act(input.action, Math.max(0, input.t - solo.time));
    }
    solo.step(h);
  }
  return solo;
}

export interface BotRun<S, A> {
  solo: Solo<S, A>;
  /** Every input the bot made, ready for `replay`. */
  inputs: SoloInput<A>[];
}

/** Let a bot play a universe alone for `seconds`. The same `botSeed` gives the same run. */
export function runBot<S, A>(
  sim: UniverseSim<S, A>,
  setup: SoloSetup,
  bot: UniverseBot<S, A>,
  seconds: number,
  botSeed = 1,
  until?: (solo: Solo<S, A>) => boolean,
): BotRun<S, A> {
  const solo = new Solo(sim, setup);
  const rng = createRng(deriveSeed(botSeed, `bot:${bot.id}`));
  const inputs: SoloInput<A>[] = [];
  while (solo.time < seconds - 1e-9) {
    const h = Math.min(solo.stepSize, seconds - solo.time);
    for (const input of botInputs(bot, solo.state, solo.context(), rng, h, solo.time)) {
      // Act on exactly the offset a replay will compute from the stored time.
      const t = solo.time + input.at;
      inputs.push({ t, action: input.action });
      solo.act(input.action, Math.max(0, t - solo.time));
    }
    solo.step(h);
    if (until?.(solo)) break;
  }
  return { solo, inputs };
}

/** A bot's inputs for the coming step, valid and in time order. */
export function botInputs<S, A>(
  bot: UniverseBot<S, A>,
  state: S,
  ctx: UniverseContext,
  rng: RngState,
  step: number,
  elapsed: number,
): { action: A; at: number }[] {
  const raw: BotInput<A>[] = bot.decide(state, ctx, rng, { step, elapsed });
  return raw
    .map((i) => ({ action: i.action, at: Number.isFinite(i.at) ? Math.min(step * (1 - 1e-6), Math.max(0, i.at ?? 0)) : 0 }))
    .sort((a, b) => a.at - b.at);
}
