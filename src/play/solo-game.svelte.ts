// The single-universe page's loop: one universe alone (Solo), stepped in
// real time by the same rules as inside God's Computer, saved on its own.
import { pausesOnBlur } from '../core/engine.ts';
import { Solo } from '../core/solo.ts';
import type { ActResult, UniverseSim } from '../core/universe.ts';

const AUTOSAVE_MS = 10_000;
/** A longer gap between frames (tab hidden, sleep) is dropped, not simulated: alone, a game waits for you. */
const MAX_FRAME_S = 0.25;
const UI_HZ = 10;

export const playSaveKey = (id: string) => `gods-computer.play.${id}`;

export interface PlayStore {
  read(): string | null;
  write(text: string): void;
  clear(): void;
}

export function browserPlayStore(id: string): PlayStore | null {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return null;
    const key = playSaveKey(id);
    return { read: () => ls.getItem(key), write: (t) => ls.setItem(key, t), clear: () => ls.removeItem(key) };
  } catch {
    return null;
  }
}

export class SoloGame {
  solo: Solo;
  readonly sim: UniverseSim;
  readonly frozen: boolean;
  /** Bumped when the page should re-read state (menus, the pause card). */
  frame = $state(0);

  private store: PlayStore | null;
  private raf = 0;
  private lastFrame = 0;
  private acc = 0;
  private lastUi = 0;
  private lastSave = 0;
  private away = false;
  private menu = false;
  private gameMenu = false;

  constructor(sim: UniverseSim, opts: { store: PlayStore | null; frozen?: boolean; seed?: number }) {
    this.sim = sim;
    this.store = opts.store;
    this.frozen = opts.frozen ?? false;
    this.solo = this.load() ?? new Solo(sim, { seed: opts.seed ?? randomSeed() });
  }

  private load(): Solo | null {
    const text = this.store?.read();
    if (!text) return null;
    try {
      return Solo.load(this.sim, JSON.parse(text));
    } catch {
      return null;
    }
  }

  save(): void {
    if (this.frozen) return;
    try {
      this.store?.write(JSON.stringify(this.solo.save()));
    } catch {
      // Storage full or blocked: this visit only.
    }
  }

  /** Start over: a fresh run of this universe at a version (keeps constants and build). */
  restart(version = this.solo.slot.version): void {
    const levels = Object.fromEntries(Object.entries(this.solo.slot.constants).map(([k, c]) => [k, c.setting]));
    const shared = { ...this.solo.shared };
    this.solo = new Solo(this.sim, { seed: randomSeed(), version, levels, shared });
    this.gameMenu = false;
    this.save();
    this.bump();
  }

  start(): void {
    if (this.frozen || this.raf) return;
    this.lastFrame = performance.now();
    this.lastSave = this.lastFrame;
    this.raf = requestAnimationFrame(this.loop);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onHide);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onFocus);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onHide);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onFocus);
  }

  private loop = (t: number): void => {
    const dt = Math.min(MAX_FRAME_S, Math.max(0, (t - this.lastFrame) / 1000));
    this.lastFrame = t;
    if (this.paused()) {
      this.acc = 0;
    } else {
      this.acc += dt;
      const h = this.solo.stepSize;
      const steps = Math.floor(this.acc / h + 1e-9);
      for (let i = 0; i < steps; i++) this.solo.step(h);
      this.acc = Math.max(0, this.acc - steps * h);
    }
    if (t - this.lastUi >= 1000 / UI_HZ) {
      this.lastUi = t;
      this.bump();
    }
    if (t - this.lastSave >= AUTOSAVE_MS) {
      this.lastSave = t;
      this.save();
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private onVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      this.setAway(true);
      this.save();
    } else if (document.hasFocus()) this.setAway(false);
  };
  private onHide = (): void => this.save();
  private onBlur = (): void => this.setAway(true);
  private onFocus = (): void => this.setAway(false);

  private setAway(on: boolean): void {
    this.away = on;
    this.updateFocus();
  }

  /** The page's own menu opened or closed over the game. */
  setMenu(on: boolean): void {
    this.menu = on;
    this.updateFocus();
    this.bump();
  }

  /** The game's own pause menu opened or closed. */
  setGameMenu(on: boolean): void {
    this.gameMenu = on;
    this.updateFocus();
    this.bump();
  }

  /** Fast games stop while the player looks away or at the menu; any game stops for its own pause menu. */
  paused(): boolean {
    return this.gameMenu || (pausesOnBlur(this.sim) && (this.away || this.menu));
  }

  pauseReason(): 'menu' | 'computer' | 'away' | null {
    if (!this.paused()) return null;
    return this.gameMenu ? 'menu' : this.menu ? 'computer' : 'away';
  }

  /** Tell the game when the player stops or starts looking at it (its focus hook). */
  private updateFocus(): void {
    const looking = !this.paused();
    if (this.solo.focused !== looking && pausesOnBlur(this.sim)) this.solo.setFocused(looking);
  }

  /** Real seconds since the last step, for stamping an input. */
  private sinceStep(): number {
    if (this.frozen || !this.raf || this.paused()) return 0;
    const h = this.solo.stepSize;
    return Math.min(h * 2, this.acc + Math.max(0, (performance.now() - this.lastFrame) / 1000));
  }

  /** Real seconds the universe's own clock is behind now, for drawing between steps. */
  sinceTick(): number {
    return this.paused() ? 0 : this.sinceStep() + this.solo.slot.lag;
  }

  act(raw: unknown): ActResult {
    const r = this.solo.actRaw(raw, this.sinceStep());
    this.bump();
    return r;
  }

  bump(): void {
    this.frame++;
  }
}

function randomSeed(): number {
  return (Math.random() * 2 ** 31) >>> 0 || 1;
}
