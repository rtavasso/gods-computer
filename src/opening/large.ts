// Inside a large universe (D-053): every universe of this size plays Burn-In,
// the circuit game already built (docs/universes/burn-in.md). It is mounted
// over the opening's canvas, which runs on beneath, with a BACK key and Escape
// to leave. Loaded only when a large universe is entered, so the opening's
// first load stays small.
import { mount, unmount } from 'svelte';
import BurnInGame from '../burnin/BurnIn.svelte';
import { newBurnIn, ROUNDS, type BurnIn } from '../burnin/run.ts';
import { loadBurnIn } from '../burnin/save.ts';
import './large.css';

export interface LargeOptions {
  /** The large universe's id on the field. */
  id: number;
  /** Its Burn-In as last saved, or nothing for a fresh run. */
  saved: unknown;
  seed: number;
  /** The run changed: keep it, and the universe's order (how ordered it looks from the field). */
  onchange(state: BurnIn, order: number): void;
  onback(): void;
}

export interface Large {
  id(): number;
  state(): BurnIn;
  order(): number;
  dispose(): void;
}

/** How ordered a large universe looks from the field: the most rounds one run has held. */
export function playOrder(b: BurnIn): number {
  return Math.max(0, Math.min(1, b.best / ROUNDS));
}

export function mountLarge(host: HTMLElement, o: LargeOptions): Large {
  let state: BurnIn = loadBurnIn(o.saved) ?? newBurnIn(o.seed);
  const root = document.createElement('div');
  root.className = 'gc-large';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Inside a large universe: Burn-In');
  root.dataset.testid = 'large';
  const bar = document.createElement('div');
  bar.className = 'gc-large-bar';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'gc-large-back';
  back.dataset.testid = 'large-back';
  back.textContent = '< BACK';
  back.addEventListener('click', () => o.onback());
  const line = document.createElement('span');
  line.className = 'gc-large-line';
  line.textContent = 'A LARGE UNIVERSE. ITS GAME IS BURN-IN.';
  bar.append(back, line);
  const body = document.createElement('div');
  body.className = 'gc-large-body';
  root.append(bar, body);
  host.appendChild(root);

  const game = mount(BurnInGame, {
    target: body,
    props: {
      state,
      onchange(b: BurnIn) {
        state = b;
        o.onchange(b, playOrder(b));
      },
    },
  });

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      o.onback();
    }
  }
  window.addEventListener('keydown', onKey);
  back.focus({ preventScroll: true });

  return {
    id: () => o.id,
    state: () => state,
    order: () => playOrder(state),
    dispose() {
      window.removeEventListener('keydown', onKey);
      void unmount(game);
      root.remove();
    },
  };
}
