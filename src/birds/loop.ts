// The bird game's controller: owns the clock, the fixed step, the input, the
// save and the time away. A view (the 3D scene in game.ts) calls frame() once
// per animation frame, draws `state`, hands Avian's taps to act() and the
// paper pages' taps to paperAct(), shows model() on the phone and paper() on
// the pages. Game time runs in in-game days (sim/days.ts): the wall clock
// only decides how long you were away.
//
// Everything outside the browser is injected (wall clock, storage), so tests
// can drive it; attachLifecycle() adds the page listeners (save on hide,
// catch up on return).
import { DT } from './numbers.ts';
import {
  AWAY_MIN_SECONDS, DEFAULT_ENV, SAVE_KEY, applyAction, applyPaperAction, applyPerchanceAction, catchUp, createAvianModelBuilder, createPaperModelBuilder,
  createPerchanceModelBuilder, dismissAway, emptyEvents, emptyInput, parse, serialize, startGame, step,
  type ActionResult, type AvianModelBuilder, type AwayReport, type BirdsState, type PaperModelBuilder, type PerchanceModelBuilder, type StepEnv,
  type StepEvents,
} from './sim/index.ts';
import type { AvianAction, AvianModel } from './avian/model.ts';
import type { InputMapper } from './input.ts';
import type { PaperAction, PaperModel, PerchanceAction, PerchanceModel } from './contract.ts';

export interface SaveStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LoopOptions {
  /** RNG seed for a new game (default: from the wall clock). */
  seed?: number;
  env?: StepEnv;
  /** Where the save lives (default localStorage; null: no saving). */
  storage?: SaveStore | null;
  /** Wall clock, ms (default Date.now). */
  now?: () => number;
  /** Seconds of wall time between autosaves (default 5). */
  autosaveEvery?: number;
  input?: InputMapper | null;
}

/** A frame longer than this is a hitch or a hidden tab, not play. */
const MAX_FRAME = 0.25;
/** A frame gap longer than this (a stalled tab, a debugger) counts as time away; a shorter slow frame just plays slower, hands still held. */
const AWAY_GAP = 5;

function defaultStorage(): SaveStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export class GameLoop {
  state: BirdsState;
  env: StepEnv;
  input: InputMapper | null;
  /** Fraction of a step since the last one (for a renderer that smooths between steps). */
  alpha = 0;
  /** Whether this session began from a save. */
  readonly loaded: boolean;

  private storage: SaveStore | null;
  private now: () => number;
  private autosaveEvery: number;
  private acc = 0;
  private lastWall: number | null = null;
  private sinceSave = 0;
  private builder: AvianModelBuilder = createAvianModelBuilder();
  private paperBuilder: PaperModelBuilder = createPaperModelBuilder();
  private perchanceBuilder: PerchanceModelBuilder = createPerchanceModelBuilder();
  private pending: StepEvents = emptyEvents();

  constructor(opts: LoopOptions = {}) {
    this.env = opts.env ?? DEFAULT_ENV;
    this.input = opts.input ?? null;
    this.storage = opts.storage === undefined ? defaultStorage() : opts.storage;
    this.now = opts.now ?? (() => Date.now());
    this.autosaveEvery = opts.autosaveEvery ?? 5;

    let raw: string | null = null;
    try {
      raw = this.storage?.getItem(SAVE_KEY) ?? null;
    } catch {
      this.storage = null; // storage blocked (a sandboxed page): play without saving
    }
    const file = parse(raw);
    if (file) {
      this.state = file.state;
      this.loaded = true;
      this.awayFor((this.now() - file.savedAt) / 1000);
    } else {
      // keep an unreadable save rather than write over it
      if (raw) this.storage?.setItem(`${SAVE_KEY}.unreadable`, raw);
      this.state = startGame(opts.seed ?? (this.now() % 2147483647 >>> 0));
      this.loaded = false;
    }
  }

  /** Time passed with nobody playing: a long gap is caught up (sim/offline.ts), a short one played through with the hand down. */
  awayFor(seconds: number): AwayReport | null {
    if (!(seconds > 0)) return null;
    this.input?.reset();
    this.acc = 0;
    if (seconds >= AWAY_MIN_SECONDS) {
      const r = catchUp(this.state, seconds, this.env);
      this.save();
      return r;
    }
    const idle = emptyInput();
    for (let i = 0; i < Math.round(seconds / DT); i++) step(this.state, idle, this.env, this.pending);
    return null;
  }

  /** Call once per animation frame. Returns what happened since the last frame. */
  frame(): StepEvents {
    const wall = this.now();
    const dt = this.lastWall === null ? 0 : (wall - this.lastWall) / 1000;
    this.lastWall = wall;
    if (dt > AWAY_GAP) this.awayFor(dt);
    else this.advance(Math.min(dt, MAX_FRAME));
    this.sinceSave += Math.min(dt, MAX_FRAME);
    if (this.sinceSave >= this.autosaveEvery) this.save();
    const ev = this.pending;
    this.pending = emptyEvents();
    return ev;
  }

  /** Play `seconds` at the fixed step with the current input. */
  advance(seconds: number): void {
    this.acc += Math.max(0, seconds);
    while (this.acc >= DT) {
      this.acc -= DT;
      const s = this.state;
      const inp = this.input ? this.input.step({ zoom: s.phone.zoom, raise: s.phone.raise, look: s.phone.look }) : emptyInput();
      const phase = s.day.phase;
      step(s, inp, this.env, this.pending);
      // dusk sent you in: the hands are down, so are the controls; save the day
      if (s.day.phase !== phase) {
        this.input?.reset();
        this.save();
      }
    }
    this.alpha = this.acc / DT;
  }

  /** Do what a tap in Avian asked. */
  act(a: AvianAction): ActionResult {
    const r = applyAction(this.state, a);
    if (r.removedPhotos) this.pending.dropped.push(...r.removedPhotos);
    return r;
  }

  /** The Avian app's model (the same object while nothing changed; its clock is the in-game time of day). */
  model(): AvianModel {
    return this.builder.build(this.state);
  }

  /** What the paper pages draw (contract.ts; the same object while nothing changed). */
  paper(): PaperModel {
    return this.paperBuilder.build(this.state);
  }

  /** Do what a tap on a paper page asked (start the day, go in, sleep, name a bird). Returns whether it did anything. */
  paperAct(a: PaperAction): boolean {
    const phase = this.state.day.phase;
    const ok = applyPaperAction(this.state, a);
    if (!ok) return false;
    // a new phase starts with the hands down and the controls let go
    if (this.state.day.phase !== phase) {
      this.input?.reset();
      this.acc = 0;
    }
    this.save();
    return true;
  }

  /** Step 6: the Perchance app's model (the same object while nothing changed; its clocks move in place). */
  perchance(): PerchanceModel {
    return this.perchanceBuilder.build(this.state);
  }

  /** Step 6: do what a tap in Perchance asked (a bet, marking results read). Returns whether it did anything; a bet is saved at once. */
  perchanceAct(a: PerchanceAction): boolean {
    const ok = applyPerchanceAction(this.state, a);
    if (ok && a.kind === 'bet') this.save();
    return ok;
  }

  /** The away report, until the view has shown it. */
  get away(): AwayReport | null {
    return this.state.away;
  }

  dismissAway(): void {
    dismissAway(this.state);
  }

  save(): void {
    this.sinceSave = 0;
    if (!this.storage) return;
    try {
      this.storage.setItem(SAVE_KEY, serialize(this.state, this.now()));
    } catch {
      // storage full or blocked: play on
    }
  }

  /** Start over (dev tools). */
  newGame(seed: number): void {
    this.state = startGame(seed);
    this.builder = createAvianModelBuilder();
    this.paperBuilder = createPaperModelBuilder();
    this.perchanceBuilder = createPerchanceModelBuilder();
    this.input?.reset();
    this.acc = 0;
    this.save();
  }

  /** Save when the page hides; catch up when it comes back. Returns a function that removes the listeners. */
  attachLifecycle(): () => void {
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') {
        this.save();
        this.lastWall = null;
        this.hiddenAt = this.now();
      } else if (this.hiddenAt !== null) {
        this.awayFor((this.now() - this.hiddenAt) / 1000);
        this.hiddenAt = null;
      }
    };
    const onPageHide = (): void => this.save();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }

  private hiddenAt: number | null = null;
}
