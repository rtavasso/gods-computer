// The universe contract, rendering half. A view draws one universe and turns
// input into actions. It never changes state directly: everything goes
// through `dispatch`, so the simulation stays the single source of truth.
// Only the open universe is mounted; unmount must free canvases, listeners
// and GPU memory.
import type { ActResult, Json } from '../core/universe.ts';
import type { UniverseSlot } from '../core/state.ts';
import type { SharedAudio } from '../ui/audio.ts';

export type { SharedAudio } from '../ui/audio.ts';

export interface ViewApi {
  /** The universe's slot (its state object is `slot.state`). Read fresh each frame. */
  slot(): UniverseSlot;
  /** Resolved local-constant values. */
  constants(): Readonly<Record<string, number>>;
  /** The player's build: shared-constant settings (TIME, ENTROPY, ...). */
  shared(): Readonly<Record<string, number>>;
  /** Whether the universe is running (open, or in the background). */
  running(): boolean;
  /**
   * Why the universe isn't advancing right now, or null: 'recompiling' (a
   * new build), 'away' (the window lost focus), 'computer' (the computer
   * screen is over the game) or 'menu' (the game's own pause menu, below).
   */
  paused(): 'recompiling' | 'away' | 'computer' | 'menu' | null;
  /**
   * The game's own pause menu opened or closed. While it's open the universe
   * stops (if it isn't running in the background), even after the player
   * comes back to the window, until the game calls this with false.
   */
  setPaused(on: boolean): void;
  /**
   * Leave the game for God's Computer (on the single-universe page: the
   * page's own menu). A game with its own pause menu puts this in it, as
   * "Back to God's Computer".
   */
  toComputer(): void;
  /**
   * Real seconds since the simulation last stepped, so a view can draw
   * between steps. 0 when paused or frozen. (Inputs are stamped for you.)
   */
  sinceTick(): number;
  /**
   * False while something covers the view (the computer screen opened over
   * it): ignore keys then, and skip drawing if you like. The universe may
   * still be running.
   */
  visible(): boolean;
  /** Send an input. It is stamped with its exact time (D-023). */
  dispatch(action: unknown): ActResult;
  /**
   * The page's shared audio, or null where there's none (tests, still
   * frames). Connect to `out`; schedule with `latency()` in mind.
   */
  audio(): SharedAudio | null;
  /** The device's calibrated audio offset in ms (already inside `audio().latency()`). */
  audioOffsetMs(): number;
  /** This universe's own settings on this device (control scheme and the like), never in the save. */
  settings(): Readonly<Record<string, Json>>;
  setSettings(patch: Record<string, Json>): void;
  /**
   * 'computer' inside God's Computer, 'solo' on the single-universe page.
   * A game plays the same in both; this is only for wording.
   */
  host: 'computer' | 'solo';
  /** Gallery and screenshot mode: draw one still frame, no animation. */
  frozen: boolean;
}

/**
 * Screen space a view without its own pause menu leaves alone: the host
 * draws one small button there (the way back to the computer, or the solo
 * page's menu). Escape does the same, unless the view calls preventDefault
 * on that key event.
 */
export const HOST_CORNER = { side: 'top-left', size: 48 } as const;

export interface UniverseView {
  mount(host: HTMLElement, api: ViewApi): void;
  unmount(): void;
  /**
   * The game draws its own pause button and pause menu, with a way back to
   * God's Computer (`api.toComputer`), and handles Escape itself. Without
   * this, the host draws one quiet button in the top-left corner
   * (HOST_CORNER) that goes back to the computer, and Escape does the same.
   */
  ownsPause?: boolean;
}

export type ViewLoader = () => Promise<{ default: () => UniverseView }>;

/**
 * Views load lazily so each universe's renderer only downloads when opened.
 * Every `src/universes/<id>/view.ts` is found by itself: a new universe needs
 * no edit here, so builders working in parallel don't collide on this file.
 */
const found = import.meta.glob<{ default: () => UniverseView }>('./*/view.ts');

export const VIEWS: Record<string, ViewLoader> = Object.fromEntries(
  Object.entries(found)
    .map(([path, load]) => [path.split('/')[1]!, load] as const)
    .filter(([id]) => !id.startsWith('_'))
    .sort(([a], [b]) => a.localeCompare(b)),
);
