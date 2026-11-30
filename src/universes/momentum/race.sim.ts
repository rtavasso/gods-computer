// One run of one track: countdown, the 120 Hz physics, gates and splits,
// falls and respawns, the finish. Pure and deterministic: a run is its track,
// seed, rules and the list of (tick, buttons) changes, so any run replays to
// the identical time. The universe sim, the bots and the view's ghosts all
// step runs through this file.
import { cloneRng, createRng, type RngState } from '../../core/rng.ts';
import { DT, HZ, TUNE, cloneRunner, newRunner, speedOf, step, type Rules, type Runner } from './physics.sim.ts';
import { guideProgress, type Track } from './track.sim.ts';

/** Countdown before the first try, and before an instant restart. */
export const COUNTDOWN_FIRST = 3 * HZ;
export const COUNTDOWN_RESTART = 1 * HZ;
/** Ticks frozen after falling out of the world, before the respawn. */
export const RESPAWN_TICKS = Math.round(0.6 * HZ);
/** Metres above the track's highest point that count as out of the world. */
export const SKY = 30;
/** A run that hasn't finished by this many seconds is a DNF. */
export const MAX_RUN_SECONDS = 240;

export interface Run {
  track: number;
  seed: number;
  rng: RngState;
  rules: Rules;
  /** Ticks since the run was created, countdown included. */
  tick: number;
  countdown: number;
  runner: Runner;
  /** Buttons held now. */
  held: number;
  /** Changes of held buttons: [tick, buttons, tick, buttons, ...]. */
  inputs: number[];
  /** Next gate to cross. */
  gate: number;
  /** Seconds at each gate crossed (the last is the finish). */
  splits: number[];
  /** Ticks left frozen after a fall. */
  respawn: number;
  falls: number;
  /** Finish time in seconds, or null. */
  finished: number | null;
  dnf: boolean;
  /** Guide progress, metres. */
  progress: number;
  topSpeed: number;
  clips: number;
  /** Metres run (output). */
  metres: number;
}

export function newRun(track: Track, index: number, seed: number, rules: Rules, countdown = COUNTDOWN_FIRST): Run {
  const [sx, sy] = track.data.start;
  const runner = newRunner(sx, sy);
  return {
    track: index,
    seed: seed >>> 0,
    rng: createRng(seed >>> 0),
    rules: { ...rules },
    tick: 0,
    countdown,
    runner,
    held: 0,
    inputs: [],
    gate: 0,
    splits: [],
    respawn: 0,
    falls: 0,
    finished: null,
    dnf: false,
    progress: 0,
    topSpeed: 0,
    clips: 0,
    metres: 0,
  };
}

export function cloneRun(r: Run): Run {
  return {
    ...r,
    rng: cloneRng(r.rng),
    rules: { ...r.rules },
    runner: cloneRunner(r.runner),
    inputs: r.inputs.slice(),
    splits: r.splits.slice(),
  };
}

/** Seconds on the run clock (0 at "go"; negative during the countdown). */
export function runTime(r: Run): number {
  return (r.tick - r.countdown) * DT;
}

export function isOver(r: Run): boolean {
  return r.finished !== null || r.dnf;
}

/** Hold these buttons from now on (recorded for the replay). */
export function press(r: Run, buttons: number): void {
  if (buttons === r.held || isOver(r)) return;
  r.held = buttons;
  const n = r.inputs.length;
  if (n >= 2 && r.inputs[n - 2] === r.tick) {
    // A second change in the same tick replaces the first; a change back to
    // what was held before it is no change at all (so a replay records the
    // same list).
    const before = n >= 4 ? r.inputs[n - 3]! : 0;
    if (buttons === before) r.inputs.length = n - 2;
    else r.inputs[n - 1] = buttons;
  } else r.inputs.push(r.tick, buttons);
}

/** Events from the last step, for the view (EV_* from physics). */
export interface StepInfo {
  events: number;
  gate: boolean;
  fell: boolean;
}

/** Advance one tick. */
export function stepRun(r: Run, track: Track): StepInfo {
  const info: StepInfo = { events: 0, gate: false, fell: false };
  if (isOver(r)) return info;
  r.tick += 1;
  if (r.tick <= r.countdown) {
    // Frozen at the start; buttons held at "go" carry into the first step.
    r.runner.held = 0;
    return info;
  }
  if (r.respawn > 0) {
    r.respawn -= 1;
    if (r.respawn === 0) respawnAt(r, track);
    return info;
  }
  const ru = r.runner;
  const px = ru.x;
  const before = ru.dist;
  info.events = step(ru, track, r.rules, r.held, r.rng);
  r.metres += ru.dist - before;
  const sp = speedOf(ru);
  if (sp > r.topSpeed) r.topSpeed = sp;
  r.clips = ru.clips;
  const gates = track.data.gates;
  while (r.gate < gates.length) {
    const g = gates[r.gate]!;
    if (!(px < g.x && ru.x >= g.x && ru.y >= g.y0 - 2 && ru.y <= g.y1 + 2)) break;
    // Time at the exact crossing inside this step.
    const frac = (g.x - px) / (ru.x - px);
    const t = (r.tick - 1 - r.countdown + frac) * DT;
    r.splits.push(t);
    r.gate += 1;
    info.gate = true;
    if (r.gate === gates.length) {
      r.finished = t;
      return info;
    }
  }
  // Below the kill plane, or so light a world the runner drifts off the top.
  if (ru.y < track.data.killY || ru.y > track.maxY + SKY || inPit(track, ru.x, ru.y)) {
    r.falls += 1;
    r.respawn = RESPAWN_TICKS;
    info.fell = true;
  }
  r.progress = guideProgress(track, ru.x, ru.y, r.progress);
  if (runTime(r) > MAX_RUN_SECONDS) r.dnf = true;
  return info;
}

/** Down a pit, past the point of no return. */
export function inPit(track: Track, x: number, y: number): boolean {
  const pits = track.data.pits;
  if (!pits) return false;
  for (const [x0, x1, py] of pits) if (y < py && x > x0 && x < x1) return true;
  return false;
}

/** Where a fall puts the runner back: the last gate crossed, or the start. */
export function respawnPoint(r: Run, track: Track): [number, number] {
  if (r.gate === 0) return track.data.start;
  const g = track.data.gates[r.gate - 1]!;
  return [g.x + 0.5, g.y0 + TUNE.radius + 0.6];
}

function respawnAt(r: Run, track: Track): void {
  const [x, y] = respawnPoint(r, track);
  const ru = newRunner(x, y);
  ru.held = r.held;
  ru.dist = r.runner.dist;
  ru.clips = r.runner.clips;
  r.runner = ru;
  r.progress = guideProgress(track, x, y);
}

/** Step until the run reaches `tick` (or ends). */
export function stepTo(r: Run, track: Track, tick: number): void {
  const limit = Math.min(tick, r.countdown + (MAX_RUN_SECONDS + 1) * HZ);
  while (r.tick < limit && !isOver(r)) stepRun(r, track);
}

/** Replay recorded inputs from a fresh run to the end (or `untilTick`). */
export function replay(track: Track, index: number, seed: number, rules: Rules, inputs: readonly number[], countdown: number, untilTick = Infinity): Run {
  const r = newRun(track, index, seed, rules, countdown);
  let i = 0;
  const end = Math.min(untilTick, countdown + (MAX_RUN_SECONDS + 1) * HZ);
  while (r.tick < end && !isOver(r)) {
    while (i < inputs.length && inputs[i]! <= r.tick) {
      press(r, inputs[i + 1]!);
      i += 2;
    }
    stepRun(r, track);
  }
  return r;
}
