// Momentum: a 2D speed-racer. A small runner on a flat-vector course, built
// for speed that you keep: slopes, slides, a grapple and wall-jumps, raced
// against the clock and your own ghost. The physics is the game
// (physics.sim.ts); this file is the universe around it: tracks and medals,
// unlocks, runs that pause and replay exactly, and the idle model.
//
// Play: pick a track, race it, beat the medal times. Silver opens the next
// track. Every finish is a replay (seed, rules and the button changes), so a
// best time replays to the identical time.
//
// God's constants change the physics itself: FRICTION, AIR_CONTROL and
// GRAPPLE_LENGTH here, GRAVITY and TIME from the build. Medal times follow
// the rules (the bots set them under the rules you race with).
//
// Unattended, a runner keeps lapping: metres per second at a quarter of your
// best average speed. Past 40 m/s the physics starts to tunnel, and a
// background runner going that fast eventually clips out of the world and
// the universe crashes until you open it again.
import { Decimal } from '../../core/bignum.ts';
import { geometricCost, type LocalConstantDef } from '../../core/constants.ts';
import { hashFloat, nextU32 } from '../../core/rng.ts';
import type { ActResult, Json, UniverseContext, UniverseSim, UniverseStatus } from '../../core/universe.ts';
import { BOTS } from './bots.sim.ts';
import { DEV, GOLD, MEDAL_POINTS, MEDALS, SILVER, TRACK_COUNT, medalFor, trackAt, trackData, type Medal } from './medals.sim.ts';
import { BUTTONS, DEFAULT_RULES, EV_CLIP, HZ, clipChance, speedOf, type Rules } from './physics.sim.ts';
import { COUNTDOWN_FIRST, COUNTDOWN_RESTART, MAX_RUN_SECONDS, isOver, newRun, press, stepRun, type Run } from './race.sim.ts';

/** Ticks of "get ready" after resuming a paused run. */
export const RESUME_HOLD = Math.round(0.75 * HZ);
/** Background metres per second, per m/s of best average speed. */
export const IDLE_SHARE = 0.25;
/** Background crashes start above this average speed (where tunnelling starts). */
export const CRASH_FROM = 40;
/** Crash hazard per second at a tunnelling chance of 1. */
export const CRASH_RATE = 0.02;

export interface BestRun {
  time: number;
  splits: number[];
  /** Button changes from the run's start (countdown included). */
  inputs: number[];
  seed: number;
  countdown: number;
  rules: Rules;
  metres: number;
  topSpeed: number;
}

export interface TrackRecord {
  best: BestRun | null;
  /** Best medal earned (0 none .. 4 Developer). */
  medal: Medal;
  attempts: number;
  finishes: number;
  /** Best average speed over a finished run, m/s. */
  bestAvg: number;
}

export interface LastResult {
  track: number;
  /** Seconds, or null for a DNF. */
  time: number | null;
  /** Medal this run earned. */
  medal: Medal;
  /** The best medal on the track went up. */
  medalUp: boolean;
  newBest: boolean;
  prevBest: number | null;
  falls: number;
  topSpeed: number;
  metres: number;
  splits: number[];
  /** A new track opened. */
  unlocked: number | null;
}

export type Screen = 'select' | 'race' | 'results';

export interface MomentumState {
  version: number;
  seed: number;
  screen: Screen;
  /** Track of the current or last run. */
  track: number;
  run: Run | null;
  paused: boolean;
  /** Ticks of hold left after a resume. */
  hold: number;
  /** Physics ticks owed (TIME runs the physics at 2^TIME). */
  timeAcc: number;
  /** Inputs that happened later than the current tick: [tick, buttons, ...]. */
  queue: number[];
  records: TrackRecord[];
  idle: { exposure: number; crashes: number; crashed: boolean };
  last: LastResult | null;
  /** Metres run in total, raced and unattended. */
  metres: number;
  bugs: number;
  /** Events of the last physics tick (EV_*), for the view. Not saved. */
  events: number;
  /** A clip was already reported this run. Not saved. */
  clipLogged: boolean;
}

export type MomentumAction =
  | { type: 'start'; track: number }
  | { type: 'restart' }
  | { type: 'input'; b: number }
  | { type: 'resume' }
  | { type: 'menu' };

const fmt2 = (v: number): string => (Math.round(v * 100) / 100).toString();

export const CONSTANTS: readonly LocalConstantDef[] = [
  {
    id: 'FRICTION',
    name: 'FRICTION',
    description: 'How much the ground takes back. At 0 a slide never slows and a valley gives back every metre it took.',
    value: (level) => Math.round((1 - 0.1 * level) * 100) / 100,
    cost: geometricCost(600, 2.4),
    maxLevel: 10,
    display: (v) => fmt2(v),
  },
  {
    id: 'AIR_CONTROL',
    name: 'AIR_CONTROL',
    description: 'How much the runner can steer in the air. More is easier to land and lets a jump turn into a dive.',
    value: (level) => Math.round((0.3 + 0.1 * level) * 100) / 100,
    cost: geometricCost(400, 2.1),
    maxLevel: 12,
    display: (v) => fmt2(v),
  },
  {
    id: 'GRAPPLE_LENGTH',
    name: 'GRAPPLE_LENGTH',
    description: 'How far the grapple reaches, in metres. Longer ropes swing wider and fling harder.',
    value: (level) => 7 + 2 * level,
    cost: geometricCost(500, 2.2),
    maxLevel: 9,
    display: (v) => `${v}  /* m */`,
  },
];

type RulesCtx = Pick<UniverseContext, 'constants' | 'shared'>;

/** The physics a new run gets from God's settings. */
export function rulesFrom(ctx: RulesCtx): Rules {
  return {
    friction: ctx.constants.FRICTION ?? DEFAULT_RULES.friction,
    airControl: ctx.constants.AIR_CONTROL ?? DEFAULT_RULES.airControl,
    grappleLength: ctx.constants.GRAPPLE_LENGTH ?? DEFAULT_RULES.grappleLength,
    gravity: ctx.shared.GRAVITY ?? DEFAULT_RULES.gravity,
  };
}

/** Physics seconds per real second. */
export function clockSpeed(ctx: RulesCtx): number {
  return 2 ** (ctx.shared.TIME ?? 0);
}

export function unlocked(state: MomentumState, track: number): boolean {
  return track === 0 || (track > 0 && track < TRACK_COUNT && state.records[track - 1]!.medal >= SILVER);
}

/** Best average speed over any finished run. */
export function bestAvg(state: MomentumState): number {
  let best = 0;
  for (const r of state.records) if (r.bestAvg > best) best = r.bestAvg;
  return best;
}

/** Background metres per second (before the build's multipliers). */
export function idleRate(state: MomentumState, ctx: RulesCtx): number {
  return state.idle.crashed ? 0 : bestAvg(state) * IDLE_SHARE * clockSpeed(ctx);
}

/** Crash hazard per real second in the background. */
export function crashHazard(state: MomentumState, ctx: RulesCtx): number {
  const v = bestAvg(state);
  return v > CRASH_FROM ? clipChance(v) * CRASH_RATE * clockSpeed(ctx) : 0;
}

/** Exposure at which the next background crash happens: fixed by the seed, so offline catch-up is fair. */
function crashAt(state: MomentumState): number {
  return 0.5 + 1.5 * hashFloat(state.seed, 77, state.idle.crashes);
}

function emptyRecord(): TrackRecord {
  return { best: null, medal: 0, attempts: 0, finishes: 0, bestAvg: 0 };
}

function startRun(state: MomentumState, track: number, countdown: number, ctx: UniverseContext): void {
  state.track = track;
  state.run = newRun(trackAt(track), track, nextU32(ctx.rng), rulesFrom(ctx), countdown);
  state.screen = 'race';
  state.paused = false;
  state.hold = 0;
  state.timeAcc = 0;
  state.queue = [];
  state.events = 0;
  state.clipLogged = false;
  state.records[track]!.attempts += 1;
}

function finishRun(state: MomentumState, ctx: UniverseContext): void {
  const r = state.run!;
  const rec = state.records[r.track]!;
  const prevBest = rec.best ? rec.best.time : null;
  const time = r.finished;
  let medal: Medal = 0;
  let newBest = false;
  let medalUp = false;
  let opened: number | null = null;
  if (time !== null) {
    rec.finishes += 1;
    medal = medalFor(r.track, r.rules, time);
    if (prevBest === null || time < prevBest) {
      newBest = true;
      rec.best = {
        time,
        splits: r.splits.slice(),
        inputs: r.inputs.slice(),
        seed: r.seed,
        countdown: r.countdown,
        rules: { ...r.rules },
        metres: r.metres,
        topSpeed: r.topSpeed,
      };
    }
    const avg = time > 0 ? r.metres / time : 0;
    if (avg > rec.bestAvg) rec.bestAvg = avg;
    if (medal > rec.medal) {
      const wasOpen = unlocked(state, r.track + 1);
      rec.medal = medal;
      medalUp = true;
      if (!wasOpen && r.track + 1 < TRACK_COUNT && unlocked(state, r.track + 1)) opened = r.track + 1;
      const name = trackData(r.track).name;
      if (medal === DEV) ctx.log(`momentum.c: a runner matched the developer's line on ${name}.`, 'universe');
      else if (medal >= GOLD) ctx.log(`momentum.c: Gold on ${name}.`, 'universe');
    }
  }
  state.last = {
    track: r.track,
    time,
    medal,
    medalUp,
    newBest,
    prevBest,
    falls: r.falls,
    topSpeed: r.topSpeed,
    metres: r.metres,
    splits: r.splits.slice(),
    unlocked: opened,
  };
  state.screen = 'results';
  state.run = null;
  state.paused = false;
  state.queue = [];
}

function applyQueue(state: MomentumState, r: Run): void {
  if (state.queue.length === 0) return;
  let k = 0;
  while (k < state.queue.length && state.queue[k]! <= r.tick) {
    press(r, state.queue[k + 1]!);
    k += 2;
  }
  if (k > 0) state.queue.splice(0, k);
}

/** One physics tick of the open race. Returns metres run. */
function tick(state: MomentumState, ctx: UniverseContext): number {
  const r = state.run!;
  applyQueue(state, r);
  const before = r.metres;
  const info = stepRun(r, trackAt(r.track));
  state.events = info.events;
  if (info.events & EV_CLIP && !state.clipLogged) {
    state.clipLogged = true;
    state.bugs += 1;
    ctx.log(
      `BUG #${state.bugs}: runner tunnelled through a wall at ${Math.round(speedOf(r.runner))} m/s on ${trackData(r.track).name}. Won't fix: it's faster.`,
      'bug',
    );
  }
  const ran = r.metres - before;
  state.metres += ran;
  if (isOver(r)) finishRun(state, ctx);
  return ran;
}

function idle(state: MomentumState, dt: number, ctx: UniverseContext): number {
  if (state.idle.crashed) return 0;
  const rate = idleRate(state, ctx);
  if (rate <= 0) return 0;
  const hazard = crashHazard(state, ctx);
  let t = dt;
  if (hazard > 0) {
    const left = (crashAt(state) - state.idle.exposure) / hazard;
    if (left <= dt) {
      t = Math.max(0, left);
      state.idle.exposure = 0;
      state.idle.crashed = true;
      state.idle.crashes += 1;
      state.bugs += 1;
      ctx.log(`Segfault in momentum.c: a background runner at ${Math.round(bestAvg(state))} m/s clipped out of the world. Open it to restart.`, 'bug');
    } else state.idle.exposure += hazard * dt;
  }
  const ran = rate * t;
  state.metres += ran;
  return ran;
}

const ZERO = (): Decimal => new Decimal(0);
const momentumVersions = 1;

export const momentum: UniverseSim<MomentumState, MomentumAction> = {
  id: 'momentum',
  name: 'Momentum',
  file: 'momentum.c',
  tagline: 'A runner, a clock, and every metre per second you can keep.',
  tier: 1,
  unlock: { cycles: 5000, complexity: 12 },
  backgroundCost: 60000,
  memory: 1,
  outputUnit: 'metres',
  cyclesPerOutput: 1,
  versions: [{ version: 1, name: 'runner', summary: 'Six tracks: run, jump, slide, grapple and wall-jump.', refactorAt: 15, cap: 30 }],
  stateVersion: 1,
  realtime: { hz: HZ },
  bots: BOTS,
  constants: CONSTANTS,
  sharedEffects: {
    GRAVITY: {
      effect: 'Pulls the runner down at 9.8 × GRAVITY m/s². Lighter worlds jump higher and fly further; below 0.3 runners drift off the top of the world.',
      stable: { min: 0.3, max: 2 },
    },
    TIME: {
      effect: 'Races run at 2^TIME: everything comes at you faster, medal times count the universe’s own seconds, and an unattended runner laps faster.',
    },
  },

  create(seed, version): MomentumState {
    return {
      version: Math.min(momentumVersions, Math.max(1, Math.floor(version) || 1)),
      seed: seed >>> 0,
      screen: 'select',
      track: 0,
      run: null,
      paused: false,
      hold: 0,
      timeAcc: 0,
      queue: [],
      records: Array.from({ length: TRACK_COUNT }, emptyRecord),
      idle: { exposure: 0, crashes: 0, crashed: false },
      last: null,
      metres: 0,
      bugs: 0,
      events: 0,
      clipLogged: false,
    };
  },

  simulate(state, dt, ctx) {
    if (!(dt > 0)) return { output: ZERO() };
    if (!ctx.focused) {
      const ran = idle(state, dt, ctx);
      return { output: ran > 0 ? new Decimal(ran) : ZERO() };
    }
    if (state.screen !== 'race' || !state.run || state.paused) return { output: ZERO() };
    if (state.hold > 0) {
      state.hold -= 1;
      return { output: ZERO() };
    }
    state.timeAcc += clockSpeed(ctx);
    let ran = 0;
    let guard = 0;
    while (state.timeAcc >= 1 - 1e-9 && guard++ < 8 && state.screen === 'race') {
      state.timeAcc -= 1;
      ran += tick(state, ctx);
    }
    if (state.screen !== 'race') state.timeAcc = 0;
    return { output: ran > 0 ? new Decimal(ran) : ZERO() };
  },

  act(state, action, ctx): ActResult {
    switch (action.type) {
      case 'start': {
        const t = action.track;
        if (!(t >= 0 && t < TRACK_COUNT)) return { ok: false, reason: 'no such track' };
        if (!unlocked(state, t)) return { ok: false, reason: 'locked: Silver on the track before opens it' };
        startRun(state, t, COUNTDOWN_FIRST, ctx);
        return { ok: true };
      }
      case 'restart': {
        if (state.screen === 'select') return { ok: false, reason: 'no track picked' };
        startRun(state, state.track, COUNTDOWN_RESTART, ctx);
        return { ok: true };
      }
      case 'menu': {
        state.screen = 'select';
        state.run = null;
        state.paused = false;
        state.queue = [];
        return { ok: true };
      }
      case 'resume': {
        if (state.screen !== 'race' || !state.paused) return { ok: false, reason: 'not paused' };
        state.paused = false;
        state.hold = RESUME_HOLD;
        return { ok: true };
      }
      case 'input': {
        const r = state.run;
        if (state.screen !== 'race' || !r || isOver(r)) return { ok: false, reason: 'not racing' };
        if (state.paused) {
          state.paused = false;
          state.hold = RESUME_HOLD;
        }
        // The press happened `sinceStep` after this tick: that many physics ticks on.
        const ahead = Math.min(4, Math.floor(ctx.sinceStep * HZ * clockSpeed(ctx) + 1e-9));
        if (ahead <= 0 && state.queue.length === 0) press(r, action.b);
        else {
          const at = Math.max(r.tick + ahead, state.queue.length > 0 ? state.queue[state.queue.length - 2]! : 0);
          state.queue.push(at, action.b);
        }
        return { ok: true };
      }
    }
  },

  onFocusChange(state, focused) {
    if (!focused) {
      if (state.screen === 'race' && state.run && !isOver(state.run)) {
        state.queue = [];
        press(state.run, 0);
        state.paused = true;
      }
      return;
    }
    if (state.idle.crashed) {
      state.idle.crashed = false;
      state.idle.exposure = 0;
    }
  },

  onConstantChange(state, id, value, ctx) {
    const def = CONSTANTS.find((c) => c.id === id);
    const shown = def?.display ? def.display(value) : String(value);
    const racing = state.screen === 'race' && state.run !== null;
    ctx.log(`momentum.c patch notes: ${id} is now ${shown.trim()}.${racing ? ' Applies from the next run.' : ''}`, 'commit');
  },

  complexity(state): number {
    let c = 0;
    for (const r of state.records) c += MEDAL_POINTS[r.medal] ?? 0;
    return Math.min(momentum.versions[0]!.cap, c);
  },

  status(state, ctx): UniverseStatus {
    if (ctx.focused) {
      const r = state.run;
      const detail =
        state.screen === 'race' && r
          ? `${trackData(r.track).name}, ${Math.round(speedOf(r.runner))} m/s`
          : state.screen === 'results' && state.last
            ? `${trackData(state.last.track).name}: ${state.last.time === null ? 'DNF' : `${state.last.time.toFixed(2)} s`}`
            : 'picking a track';
      return { outputPerSec: ZERO(), health: 'ok', detail };
    }
    const rate = idleRate(state, ctx);
    if (state.idle.crashed) return { outputPerSec: ZERO(), health: 'crashed', detail: 'segfault: open it to restart the runner' };
    const avg = bestAvg(state);
    if (avg <= 0) return { outputPerSec: ZERO(), health: 'ok', detail: 'idle: no finished run to repeat yet' };
    return {
      outputPerSec: new Decimal(rate),
      health: avg > CRASH_FROM ? 'fragile' : 'ok',
      detail: `lapping at ${avg.toFixed(1)} m/s${avg > CRASH_FROM ? ', tunnelling' : ''}`,
    };
  },

  parseAction(raw): MomentumAction | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const a = raw as Record<string, unknown>;
    switch (a.type) {
      case 'start':
        return Number.isInteger(a.track) && (a.track as number) >= 0 && (a.track as number) < TRACK_COUNT ? { type: 'start', track: a.track as number } : null;
      case 'input':
        return Number.isInteger(a.b) && (a.b as number) >= 0 && ((a.b as number) & ~BUTTONS) === 0 ? { type: 'input', b: a.b as number } : null;
      case 'restart':
      case 'resume':
      case 'menu':
        return { type: a.type };
      default:
        return null;
    }
  },

  save(state): Json {
    const r = state.run;
    return {
      version: state.version,
      seed: state.seed,
      screen: state.screen,
      track: state.track,
      run: r ? { track: r.track, seed: r.seed, rules: saveRules(r.rules), countdown: r.countdown, inputs: r.inputs.slice(), tick: r.tick } : null,
      paused: state.paused,
      hold: state.hold,
      timeAcc: state.timeAcc,
      queue: state.queue.slice(),
      records: state.records.map((rec) => ({
        best: rec.best
          ? {
              time: rec.best.time,
              splits: rec.best.splits.slice(),
              inputs: rec.best.inputs.slice(),
              seed: rec.best.seed,
              countdown: rec.best.countdown,
              rules: saveRules(rec.best.rules),
              metres: rec.best.metres,
              topSpeed: rec.best.topSpeed,
            }
          : null,
        medal: rec.medal,
        attempts: rec.attempts,
        finishes: rec.finishes,
        bestAvg: rec.bestAvg,
      })),
      idle: { exposure: state.idle.exposure, crashes: state.idle.crashes, crashed: state.idle.crashed },
      last: state.last ? ({ ...state.last, splits: state.last.splits.slice() } as unknown as Json) : null,
      metres: state.metres,
      bugs: state.bugs,
    };
  },

  load(data): MomentumState {
    const d = obj(data);
    const s = momentum.create(int(d.seed) >>> 0, 1);
    s.seed = int(d.seed) >>> 0;
    s.track = Math.min(TRACK_COUNT - 1, int(d.track));
    const recs = Array.isArray(d.records) ? d.records : [];
    s.records = s.records.map((_, i) => loadRecord(recs[i]));
    const idleD = obj(d.idle);
    s.idle = { exposure: num(idleD.exposure), crashes: int(idleD.crashes), crashed: idleD.crashed === true };
    s.metres = num(d.metres);
    s.bugs = int(d.bugs);
    s.last = loadLast(d.last);
    const screen = d.screen === 'race' || d.screen === 'results' ? d.screen : 'select';
    s.screen = screen;
    if (screen === 'results' && !s.last) s.screen = 'select';
    if (screen === 'race') {
      const run = loadRun(d.run);
      if (!run) s.screen = 'select';
      else {
        s.run = run;
        s.track = run.track;
        s.paused = d.paused === true;
        s.hold = Math.min(RESUME_HOLD, int(d.hold));
        const acc = num(d.timeAcc);
        s.timeAcc = acc < 8 ? acc : 0;
        s.queue = pairs(d.queue, 64);
        if (isOver(run)) {
          s.screen = 'select';
          s.run = null;
        }
      }
    }
    if (s.screen !== 'race') {
      s.paused = false;
      s.hold = 0;
      s.timeAcc = 0;
      s.queue = [];
    }
    return s;
  },
};

function saveRules(r: Rules): Json {
  return [r.friction, r.airControl, r.grappleLength, r.gravity];
}

function loadRules(v: Json | undefined): Rules {
  const a = Array.isArray(v) ? v : [];
  const n = (i: number, lo: number, hi: number, dflt: number) => {
    const x = a[i];
    return typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : dflt;
  };
  return {
    friction: n(0, 0, 1, DEFAULT_RULES.friction),
    airControl: n(1, 0, 3, DEFAULT_RULES.airControl),
    grappleLength: n(2, 1, 40, DEFAULT_RULES.grappleLength),
    gravity: n(3, 0, 2, DEFAULT_RULES.gravity),
  };
}

function obj(v: Json | undefined): Record<string, Json> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {};
}
function num(v: Json | undefined, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
}
function int(v: Json | undefined, max = Number.MAX_SAFE_INTEGER): number {
  return Math.min(max, Math.floor(num(v)));
}

/** A list of (tick, buttons) pairs: ticks never go back, buttons valid. */
function pairs(v: Json | undefined, max = 20000): number[] {
  const a = Array.isArray(v) ? v : [];
  const out: number[] = [];
  let last = 0;
  for (let i = 0; i + 1 < a.length && out.length < max * 2; i += 2) {
    const t = a[i];
    const b = a[i + 1];
    if (typeof t !== 'number' || !Number.isInteger(t) || t < last || typeof b !== 'number' || !Number.isInteger(b) || b < 0 || (b & ~BUTTONS) !== 0) break;
    out.push(t, b);
    last = t;
  }
  return out;
}

const MAX_TICKS = COUNTDOWN_FIRST + (MAX_RUN_SECONDS + 1) * HZ;

/** Rebuild a run by replaying its inputs to its tick. */
export function rebuildRun(track: number, seed: number, rules: Rules, countdown: number, inputs: readonly number[], until: number): Run {
  const r = newRun(trackAt(track), track, seed, rules, countdown);
  const t = trackAt(track);
  let i = 0;
  for (;;) {
    while (i < inputs.length && inputs[i]! <= r.tick) {
      press(r, inputs[i + 1]!);
      i += 2;
    }
    if (r.tick >= until || isOver(r)) break;
    stepRun(r, t);
  }
  return r;
}

function loadRun(v: Json | undefined): Run | null {
  const d = obj(v);
  if (!('track' in d) || !('tick' in d)) return null;
  const track = int(d.track);
  if (track >= TRACK_COUNT) return null;
  const countdown = Math.min(COUNTDOWN_FIRST, int(d.countdown));
  const tick = Math.min(MAX_TICKS, int(d.tick));
  return rebuildRun(track, int(d.seed) >>> 0, loadRules(d.rules), countdown, pairs(d.inputs), tick);
}

function loadRecord(v: Json | undefined): TrackRecord {
  const d = obj(v);
  const rec = emptyRecord();
  rec.medal = Math.min(DEV, int(d.medal)) as Medal;
  rec.attempts = int(d.attempts);
  rec.finishes = int(d.finishes);
  rec.bestAvg = num(d.bestAvg);
  const b = obj(d.best);
  const time = num(b.time);
  if (time > 0) {
    rec.best = {
      time,
      splits: (Array.isArray(b.splits) ? b.splits : []).filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).slice(0, 64),
      inputs: pairs(b.inputs),
      seed: int(b.seed) >>> 0,
      countdown: Math.min(COUNTDOWN_FIRST, int(b.countdown)),
      rules: loadRules(b.rules),
      metres: num(b.metres),
      topSpeed: num(b.topSpeed),
    };
  }
  return rec;
}

function loadLast(v: Json | undefined): LastResult | null {
  const d = obj(v);
  if (!('track' in d)) return null;
  const track = int(d.track);
  if (track >= TRACK_COUNT) return null;
  const time = typeof d.time === 'number' && Number.isFinite(d.time) && d.time > 0 ? d.time : null;
  const prev = typeof d.prevBest === 'number' && Number.isFinite(d.prevBest) && d.prevBest > 0 ? d.prevBest : null;
  const opened = typeof d.unlocked === 'number' && Number.isInteger(d.unlocked) && d.unlocked > 0 && d.unlocked < TRACK_COUNT ? d.unlocked : null;
  return {
    track,
    time,
    medal: Math.min(DEV, int(d.medal)) as Medal,
    medalUp: d.medalUp === true,
    newBest: d.newBest === true,
    prevBest: prev,
    falls: int(d.falls),
    topSpeed: num(d.topSpeed),
    metres: num(d.metres),
    splits: (Array.isArray(d.splits) ? d.splits : []).filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).slice(0, 64),
    unlocked: opened,
  };
}

export { MEDALS };
