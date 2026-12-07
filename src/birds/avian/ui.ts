// The app's own UI state and the pieces every screen is built from: laid-out
// nodes with draw functions and hit areas, the environment a screen is built
// in, and small animation helpers (count-ups, pops, floating hearts).

import type { AvianAction, AvianModel } from './model.ts';
import type { G } from './draw.ts';
import type { TextKit } from './text.ts';

export type Tab = 'home' | 'shop' | 'post' | 'deals' | 'profile';
export const TABS: readonly Tab[] = ['home', 'shop', 'post', 'deals', 'profile'];

/** A screen pushed over a tab's root. */
export type Sub =
  | { kind: 'compose'; photoId: string }
  | { kind: 'activity' }
  | { kind: 'post'; postId: string };

export type Sheet =
  | { kind: 'species'; speciesId: string }
  | { kind: 'confirmDelete'; photoId: string };

export interface ComposeState {
  photoId: string;
  caption: number;
  tags: Set<number>;
}

export interface UiState {
  tab: Tab;
  /** Pushed screens per tab. */
  stack: Partial<Record<Tab, Sub[]>>;
  profileSeg: 'posts' | 'lifelist';
  compose: ComposeState | null;
  sheet: Sheet | null;
  /** Others' posts the player liked (local only). */
  liked: Set<string>;
  /** Photo ids already in the roll the last time the Post tab was open. */
  rollSeen: Set<string>;
  /** A toast message and when it was shown. */
  toast: { text: string; at: number } | null;
  /** A buy button armed by a first tap (second tap buys). */
  confirm: { id: string; at: number } | null;
  /** The night whose 'While you slept' card was dismissed. */
  nightSeen: number | null;
}

export function newUiState(): UiState {
  return { tab: 'home', stack: {}, profileSeg: 'posts', compose: null, sheet: null, liked: new Set(), rollSeen: new Set(), toast: null, confirm: null, nightSeen: null };
}

export interface Hit {
  id: string;
  /** Sent to the game on tap. */
  action?: AvianAction;
  /** UI-only effect on tap (runs after the action is queued). */
  run?: () => void;
  /** Double tap (e.g. like a photo). */
  double?: () => void;
  /** How the press shows: scale the node, darken it, or nothing (the node draws its own). */
  press?: 'scale' | 'fade' | 'none';
  /** Corner radius of the fade overlay. */
  r?: number;
  /** Disabled hit areas swallow taps without acting. */
  disabled?: boolean;
}

export interface Node {
  x: number;
  y: number;
  w: number;
  h: number;
  draw?: (g: G, pressed: boolean) => void;
  hit?: Hit;
}

export interface Screen {
  key: string;
  /** Height of the scrolling content. */
  height: number;
  nodes: Node[];
  /** Drawn over the content, fixed to the viewport (y from the content top). */
  fixed?: Node[];
  /** Viewport space taken at the bottom by fixed nodes. */
  bottomInset?: number;
  /** Header title (null for the home wordmark). */
  title?: string | null;
  /** Show a back arrow in the header. */
  back?: boolean;
  /** Extra header nodes (y from the header's top edge). */
  header?: Node[];
}

export interface Env {
  model: AvianModel;
  ui: UiState;
  text: TextKit;
  anim: Anim;
  /** Width of the screen (logical px). */
  width: number;
  /** Height available for content (between header and tab bar). */
  viewportH: number;
  emit(a: AvianAction): void;
  go(tab: Tab): void;
  push(sub: Sub): void;
  back(): void;
  /** Relayout and redraw. */
  invalidate(): void;
  /** Show a toast. */
  toast(text: string): void;
}

interface Tween {
  v: number;
  target: number;
}

interface Particle {
  key: string;
  t0: number;
  dx: number;
  life: number;
}

/** Small animation state shared by the screens. Time is app seconds. */
export class Anim {
  t = 0;
  private tweens = new Map<string, Tween>();
  private pops = new Map<string, number>();
  private parts: Particle[] = [];
  private lastSpawn = new Map<string, number>();
  private seed = 1;

  /** A number that counts up (or down) smoothly toward `target`. First sight shows the target. */
  num(key: string, target: number): number {
    let tw = this.tweens.get(key);
    if (!tw) {
      tw = { v: target, target };
      this.tweens.set(key, tw);
    }
    if (tw.target !== target) {
      const rise = target - tw.target;
      tw.target = target;
      if (rise > 0) this.onRise(key);
    }
    return tw.v;
  }

  /** Start a value from somewhere other than its target (e.g. a new post counts up from 0). */
  seedNum(key: string, from: number): void {
    if (!this.tweens.has(key)) this.tweens.set(key, { v: from, target: from });
  }

  private onRise(key: string): void {
    const last = this.lastSpawn.get(key) ?? -1;
    if (this.t - last > 0.22) {
      this.lastSpawn.set(key, this.t);
      this.seed = (this.seed * 16807) % 2147483647;
      this.parts.push({ key, t0: this.t, dx: ((this.seed % 1000) / 1000 - 0.5) * 18, life: 1.3 });
      this.pop(key);
    }
  }

  /** Mark a pop (heart beat, button bounce). */
  pop(key: string): void {
    this.pops.set(key, this.t);
  }

  /** Scale for a pop: 1 at rest, springs up and back over ~0.45 s. */
  popScale(key: string, amount = 0.35): number {
    const t0 = this.pops.get(key);
    if (t0 === undefined) return 1;
    const u = this.t - t0;
    if (u > 0.6) return 1;
    return 1 + amount * Math.exp(-u * 7) * Math.sin(u * 16) * (u < 0.05 ? u / 0.05 : 1) + amount * 0.6 * Math.max(0, 1 - u * 6);
  }

  /** Seconds since a pop, or Infinity. */
  since(key: string): number {
    const t0 = this.pops.get(key);
    return t0 === undefined ? Infinity : this.t - t0;
  }

  /** Floating hearts for a key: progress 0..1 and sideways drift. */
  particles(key: string): { u: number; dx: number }[] {
    const out: { u: number; dx: number }[] = [];
    for (const p of this.parts) if (p.key === key) out.push({ u: (this.t - p.t0) / p.life, dx: p.dx });
    return out;
  }

  /** Advance; returns true while anything is still animating. */
  step(dt: number): boolean {
    this.t += dt;
    let busy = false;
    const k = 1 - Math.exp(-dt * 4.5);
    for (const tw of this.tweens.values()) {
      if (tw.v === tw.target) continue;
      const d = tw.target - tw.v;
      const stepv = d * k;
      // At least a little each frame so long counts finish.
      tw.v += Math.abs(stepv) < 0.4 ? Math.sign(d) * Math.min(Math.abs(d), 0.4) : stepv;
      if (Math.abs(tw.target - tw.v) < 0.5) tw.v = tw.target;
      busy = true;
    }
    this.parts = this.parts.filter((p) => this.t - p.t0 < p.life);
    if (this.parts.length > 0) busy = true;
    for (const t0 of this.pops.values()) if (this.t - t0 < 0.6) busy = true;
    return busy;
  }
}
