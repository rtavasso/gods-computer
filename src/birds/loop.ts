// The bird game's controller: owns the clock, the fixed step, the input, the
// save and the time away. A view (the 3D scene, or the stand-in in game.ts)
// calls frame() once per animation frame, draws `state`, hands Avian's taps
// to act(), and shows model() on the phone.
//
// Everything outside the browser is injected (wall clock, storage), so tests
// can drive it; attachLifecycle() adds the page listeners (save on hide,
// catch up on return).
import { DT } from './numbers.ts';
import {
  AWAY_MIN_SECONDS, DEFAULT_ENV, SAVE_KEY, applyAction, applyPaperAction, buildPaperModel, catchUp, createAvianModelBuilder, dismissAway, emptyEvents,
  emptyInput, parse, serialize, startGame, step,
  type ActionResult, type AvianModelBuilder, type AwayReport, type BirdsState, type StepEnv, type StepEvents,
} from './sim/index.ts';
import type { AvianAction, AvianModel } from './avian/model.ts';
import type { InputMapper } from './input.ts';
import type { PaperAction, PaperModel } from './contract.ts';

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
  private pending: StepEvents = emptyEvents();

  constructor(opts: LoopOptions = {}) {
    this.env = opts.env ?? DEFAULT_ENV;
    this.input = opts.input ?? null;
    this.storage = opts.storage === undefined ? defaultStorage() : opts.storage;
    this.now = opts.now ?? (() => Date.now());
    this.autosaveEvery = opts.autosaveEvery ?? 5;

    const raw = this.storage?.getItem(SAVE_KEY) ?? null;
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

  /** Time passed with nobody playing: a long gap is caught up, a short one played through with the hand down. */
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
    if (dt > MAX_FRAME) this.awayFor(dt);
    else this.advance(dt);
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
      const inp = this.input ? this.input.step(this.state.phone.zoom) : emptyInput();
      step(this.state, inp, this.env, this.pending);
    }
    this.alpha = this.acc / DT;
  }

  /** Do what a tap in Avian asked. */
  act(a: AvianAction): ActionResult {
    const r = applyAction(this.state, a);
    if (r.removedPhotos) this.pending.dropped.push(...r.removedPhotos);
    return r;
  }

  /** The Avian app's model (the same object while nothing changed). */
  model(): AvianModel {
    const m = this.builder.build(this.state);
    const d = new Date(this.now());
    m.timeOfDay = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
    return m;
  }

  /** What the paper pages draw (contract.ts). */
  paper(): PaperModel {
    return buildPaperModel(this.state);
  }

  /** Do what a tap on a paper page asked. */
  paperAct(a: PaperAction): void {
    applyPaperAction(this.state, a);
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
