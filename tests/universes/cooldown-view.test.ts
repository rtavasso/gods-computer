// @vitest-environment happy-dom
// Cooldown's view on a page: the screens render, the buttons send the right
// actions, nothing reads "undefined" or "NaN", and it cleans up after itself.
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch } from '../../src/core/engine.ts';
import type { GameState } from '../../src/core/state.ts';
import type { ViewApi } from '../../src/universes/view.ts';
import createCooldownView from '../../src/universes/cooldown/view.ts';
import { samples } from '../../src/universes/cooldown/samples.ts';
import type { CooldownState } from '../../src/universes/cooldown/sim.ts';
import type { Json } from '../../src/core/universe.ts';

const ID = 'cooldown';

function sample(id: string): GameState {
  const s = samples.find((x) => x.id === id);
  if (!s) throw new Error(`no sample ${id}`);
  return s.build().state;
}

interface Harness {
  host: HTMLElement;
  sent: unknown[];
  state: GameState;
  paused: boolean[];
  toComputer: number;
  unmount(): void;
}

let live: Harness | null = null;

function mountOn(state: GameState, opts: { frozen?: boolean; width?: number } = {}): Harness {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const settings: Record<string, Json> = { controls: (opts.width ?? 1280) < 560 ? 'touch' : 'mouse' };
  const h: Harness = { host, sent: [], state, paused: [], toComputer: 0, unmount: () => {} };
  const api: ViewApi = {
    slot: () => state.universes[ID]!,
    constants: () => ({}),
    shared: () => ({ TIME: 0, ENTROPY: 0.3, GRAVITY: 1 }),
    running: () => true,
    paused: () => null,
    setPaused: (on) => void h.paused.push(on),
    toComputer: () => void h.toComputer++,
    sinceTick: () => 0,
    visible: () => true,
    dispatch: (action) => {
      h.sent.push(action);
      return dispatch(state, { type: 'universe', universe: ID, action, at: 0 } as Parameters<typeof dispatch>[1]);
    },
    audio: () => null,
    audioOffsetMs: () => 0,
    settings: () => settings,
    setSettings: (p) => void Object.assign(settings, p),
    host: 'computer',
    frozen: opts.frozen ?? true,
  };
  const view = createCooldownView();
  view.mount(host, api);
  h.unmount = () => {
    view.unmount();
    host.remove();
  };
  live = h;
  return h;
}

/** Everything a person could read, including labels on lettering drawn as SVG. */
function readable(el: HTMLElement): string {
  const labels = [...el.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') ?? '');
  return `${el.textContent ?? ''} ${labels.join(' ')}`;
}

afterEach(() => {
  live?.unmount();
  live = null;
  document.getElementById('cooldown-view-style')?.remove();
});

describe('cooldown view', () => {
  it('the select screen shows both heroes, the ladder and a start button', () => {
    const h = mountOn(sample('cooldown-select'));
    const root = h.host.querySelector<HTMLElement>('[data-testid="cooldown"]')!;
    expect(root).toBeTruthy();
    expect(h.host.querySelector('[data-testid="cd-hero-aster"]')).toBeTruthy();
    expect(h.host.querySelector('[data-testid="cd-hero-rook"]')).toBeTruthy();
    const senior = h.host.querySelector<HTMLButtonElement>('[data-testid="cd-tier-3"]')!;
    expect(senior.disabled).toBe(true);
    expect(readable(root)).toContain('Beat the Junior bot to unlock');
    expect(readable(root)).not.toMatch(/undefined|NaN|Infinity/);
  });

  it('picking a hero and a tier, then start, starts that match', () => {
    const h = mountOn(sample('cooldown-select'), { frozen: false });
    h.host.querySelector<HTMLElement>('[data-testid="cd-hero-rook"]')!.click();
    h.host.querySelector<HTMLElement>('[data-testid="cd-tier-2"]')!.click();
    h.host.querySelector<HTMLElement>('[data-testid="cd-start"]')!.click();
    const c = h.state.universes[ID]!.state as CooldownState;
    expect(h.sent).toContainEqual({ type: 'start', hero: 'rook', tier: 2 });
    expect(c.screen).toBe('match');
    expect(c.hero).toBe('rook');
  });

  it('in a match: the HUD shows, keys cast and level, Escape opens the menu and pauses', () => {
    const h = mountOn(sample('cooldown-laning'));
    const root = h.host.querySelector<HTMLElement>('[data-testid="cooldown"]')!;
    expect(root.querySelector('.cd-hud')!.classList.contains('hide')).toBe(false);
    expect(root.querySelectorAll('.cd-ability').length).toBe(4);
    expect(readable(root)).not.toMatch(/undefined|NaN|Infinity/);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q' }));
    expect(h.sent.some((a) => (a as { cmd?: { type: string } }).cmd?.type === 'cast')).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'W', shiftKey: true }));
    expect(h.sent).toContainEqual({ type: 'cmd', cmd: { type: 'level', slot: 1 } });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(h.paused).toEqual([true]);
    const back = h.host.querySelector<HTMLElement>('[data-testid="cd-to-computer"]')!;
    expect(back.getAttribute('aria-label') ?? readable(back)).toBeTruthy();
    back.click();
    expect(h.toComputer).toBe(1);
  });

  it('the shop opens by itself at the start and buying sends a buy', () => {
    const h = mountOn(sample('cooldown-shop'));
    const shop = h.host.querySelector<HTMLElement>('.cd-shop')!;
    expect(shop.classList.contains('hide')).toBe(false);
    const next = shop.querySelector<HTMLElement>('.cd-item.next')!;
    expect(next).toBeTruthy();
    next.click();
    expect(h.sent).toContainEqual({ type: 'cmd', cmd: { type: 'buy', item: next.getAttribute('data-buy') } });
  });

  it('the end screen offers the next bot after a promotion', () => {
    const h = mountOn(sample('cooldown-end'));
    const c = h.state.universes[ID]!.state as CooldownState;
    expect(c.screen).toBe('end');
    expect(c.last?.won).toBe(true);
    expect(h.host.querySelector('[data-testid="cd-next"]')).toBeTruthy();
    expect(readable(h.host)).not.toMatch(/undefined|NaN|Infinity/);
    h.host.querySelector<HTMLElement>('[data-testid="cd-next"]')!.click();
    expect(c.screen).toBe('match');
    expect(c.tier).toBe(2);
  });

  it('touch: the attack button sends a smart attack; unmount leaves nothing behind', () => {
    const h = mountOn(sample('cooldown-laning'), { width: 360 });
    const atk = h.host.querySelector<HTMLElement>('[data-testid="cd-attack"]')!;
    atk.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 3 }));
    expect(h.sent).toContainEqual({ type: 'cmd', cmd: { type: 'smart', mode: 'hero' } });
    h.unmount();
    live = null;
    expect(h.host.querySelector('[data-testid="cooldown"]')).toBeNull();
    const before = h.sent.length;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q' }));
    expect(h.sent.length).toBe(before);
  });
});
