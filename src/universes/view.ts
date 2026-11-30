// The universe contract, rendering half. A view draws one universe and turns
// input into actions. It never changes state directly: everything goes
// through `dispatch`, so the simulation stays the single source of truth.
// Only the open universe is mounted; unmount must free canvases, listeners
// and GPU memory.
import type { ActResult } from '../core/universe.ts';
import type { UniverseSlot } from '../core/state.ts';

export interface ViewApi {
  /** The universe's slot (its state object is `slot.state`). Read fresh each frame. */
  slot(): UniverseSlot;
  /** Resolved local-constant values. */
  constants(): Readonly<Record<string, number>>;
  /** The player's build: shared-constant settings (TIME, ENTROPY, ...). */
  shared(): Readonly<Record<string, number>>;
  /** Whether the universe is running (open, or in the background). */
  running(): boolean;
  /** Why the universe isn't advancing right now (e.g. a recompile), or null. */
  paused(): string | null;
  /**
   * Real seconds since the simulation last stepped, so a view can draw (and
   * time input) between 0.1 s ticks. 0 when paused or frozen.
   */
  sinceTick(): number;
  dispatch(action: unknown): ActResult;
  /** Gallery and screenshot mode: draw one still frame, no animation. */
  frozen: boolean;
}

export interface UniverseView {
  mount(host: HTMLElement, api: ViewApi): void;
  unmount(): void;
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
