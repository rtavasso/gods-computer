// The bridge between the headless simulation and the screen. It owns the
// real-time loop (fixed 0.1 s ticks from requestAnimationFrame), autosave,
// offline catch-up on return, and export/import. Components read
// `game.state` and re-render when `game.frame` changes; they never mutate
// state, they call `game.act`.
import { advance, dispatch, newGame, TICK, type Action } from '../core/engine.ts';
import { catchUp, type OfflineReport } from '../core/offline.ts';
import { SaveError, decodeSave, encodeSave, fromSaveFile, toSaveFile } from '../core/save.ts';
import type { GameState } from '../core/state.ts';
import type { ActResult } from '../core/universe.ts';
import type { SaveStorage } from './storage.ts';

const AUTOSAVE_MS = 10_000;
/** A gap longer than this between frames (tab hidden, laptop asleep) counts as time away. */
const AWAY_THRESHOLD_S = 2;
/** Show the welcome-back summary only for real absences. */
const REPORT_THRESHOLD_S = 60;
const UI_HZ = 20;

export interface GameOptions {
  storage: SaveStorage;
  /** Start from this state instead of the save (gallery, tests). */
  state?: GameState;
  offline?: OfflineReport | null;
  /** No ticking and no saving: a still frame of a state (gallery, screenshots). */
  frozen?: boolean;
  now?: () => number;
}

export class Game {
  state: GameState;
  readonly frozen: boolean;
  readonly storage: SaveStorage;
  /** Bumped whenever the state changes; components depend on it. */
  frame = $state(0);
  offline = $state.raw<OfflineReport | null>(null);
  notice = $state<string | null>(null);
  lastSavedAt = $state<number | null>(null);

  private now: () => number;
  private raf = 0;
  private lastFrame = 0;
  private acc = 0;
  private lastUi = 0;
  private lastSave = 0;
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(opts: GameOptions) {
    this.storage = opts.storage;
    this.frozen = opts.frozen ?? false;
    this.now = opts.now ?? (() => Date.now());
    if (opts.state) {
      this.state = opts.state;
      this.offline = opts.offline ?? null;
    } else {
      const loaded = this.loadFromStorage();
      this.state = loaded ?? newGame(randomSeed());
    }
  }

  private loadFromStorage(): GameState | null {
    const text = this.storage.read();
    if (!text) return null;
    try {
      const { state, savedAt } = fromSaveFile(decodeSave(text));
      const away = savedAt > 0 ? (this.now() - savedAt) / 1000 : 0;
      if (away > AWAY_THRESHOLD_S) {
        const report = catchUp(state, away);
        if (away >= REPORT_THRESHOLD_S) this.offline = report;
      }
      return state;
    } catch (e) {
      console.warn('Could not load save; starting fresh.', e);
      this.flash(e instanceof SaveError ? `Save not loaded: ${e.message}` : 'Save not loaded; started fresh.');
      return null;
    }
  }

  start(): void {
    if (this.frozen || this.raf) return;
    this.lastFrame = performance.now();
    this.lastSave = this.lastFrame;
    this.raf = requestAnimationFrame(this.loop);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onHide);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onHide);
  }

  private loop = (t: number): void => {
    const dt = Math.max(0, (t - this.lastFrame) / 1000);
    this.lastFrame = t;
    if (dt > AWAY_THRESHOLD_S) {
      // Away (hidden tab, sleep): nobody was watching, so only background
      // universes ran. Same rules as reopening the game.
      const report = catchUp(this.state, dt);
      if (dt >= REPORT_THRESHOLD_S) this.offline = report;
      this.acc = 0;
      this.bump();
    } else {
      this.acc += dt;
      const ticks = Math.floor(this.acc / TICK);
      if (ticks > 0) {
        advance(this.state, ticks * TICK, TICK);
        this.acc -= ticks * TICK;
      }
      if (t - this.lastUi >= 1000 / UI_HZ) {
        this.lastUi = t;
        this.bump();
      }
    }
    if (t - this.lastSave >= AUTOSAVE_MS) {
      this.lastSave = t;
      this.save();
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private onVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.save();
  };

  private onHide = (): void => {
    this.save();
  };

  bump(): void {
    this.frame++;
  }

  /** Real seconds since the last simulation tick (for drawing between ticks). */
  sinceTick(): number {
    if (this.frozen || !this.raf) return 0;
    return Math.min(TICK * 2, this.acc + Math.max(0, (performance.now() - this.lastFrame) / 1000));
  }

  act(action: Action): ActResult {
    const result = dispatch(this.state, action);
    this.bump();
    return result;
  }

  save(): void {
    if (this.frozen) return;
    try {
      const at = this.now();
      this.storage.write(JSON.stringify(toSaveFile(this.state, at)));
      this.lastSavedAt = at;
    } catch (e) {
      console.warn('Save failed', e);
    }
  }

  exportText(): string {
    return encodeSave(toSaveFile(this.state, this.now()));
  }

  /** Replace the game with an imported save. Returns an error message, or null on success. */
  importText(text: string): string | null {
    try {
      const { state } = fromSaveFile(decodeSave(text));
      this.state = state;
      this.offline = null;
      this.save();
      this.bump();
      this.flash('Save imported.');
      return null;
    } catch (e) {
      return e instanceof SaveError ? e.message : 'That save could not be read.';
    }
  }

  reset(): void {
    this.state = newGame(randomSeed());
    this.offline = null;
    this.storage.clear();
    this.save();
    this.bump();
  }

  /** Dev tools: simulate time as if played with the current universe open. */
  warp(seconds: number): void {
    advance(this.state, seconds, Math.max(TICK, seconds / 20_000));
    this.bump();
  }

  /** Dev tools: simulate time away and show the welcome-back summary. */
  warpOffline(seconds: number): void {
    this.offline = catchUp(this.state, seconds);
    this.bump();
  }

  replaceState(state: GameState): void {
    this.state = state;
    this.bump();
  }

  flash(message: string): void {
    this.notice = message;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => (this.notice = null), 4000);
  }
}

function randomSeed(): number {
  // The only unseeded randomness in the game: picking a new run's seed.
  return (Math.random() * 2 ** 31) >>> 0 || 1;
}
