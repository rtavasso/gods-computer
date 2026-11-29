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
  /** Whether the universe is running (open, or in the background). */
  running(): boolean;
  dispatch(action: unknown): ActResult;
  /** Gallery and screenshot mode: draw one still frame, no animation. */
  frozen: boolean;
}

export interface UniverseView {
  mount(host: HTMLElement, api: ViewApi): void;
  unmount(): void;
}

export type ViewLoader = () => Promise<{ default: () => UniverseView }>;

/** Views load lazily so each universe's renderer only downloads when opened. */
export const VIEWS: Record<string, ViewLoader> = {
  'hello-world': () => import('./hello-world/view.ts'),
};
