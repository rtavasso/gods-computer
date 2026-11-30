// @vitest-environment happy-dom
// The single-universe page: one universe alone, full screen (D-023, D-024).
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { universeById } from '../../src/core/registry.ts';
import type { UniverseSim } from '../../src/core/universe.ts';
import Play from '../../src/play/Play.svelte';
import { SoloGame, type PlayStore } from '../../src/play/solo-game.svelte.ts';
import { Device } from '../../src/ui/device.ts';
import { pulse, pulseRt } from '../fixtures/universes.ts';

function memoryStore(): PlayStore & { text: string | null } {
  const s = {
    text: null as string | null,
    read: () => s.text,
    write: (t: string) => void (s.text = t),
    clear: () => void (s.text = null),
  };
  return s;
}

describe('SoloGame', () => {
  it('saves and loads a run', () => {
    const store = memoryStore();
    const a = new SoloGame(pulseRt as UniverseSim, { store, seed: 5 });
    for (let i = 0; i < 240; i++) a.solo.step(a.solo.stepSize);
    a.act({ type: 'press' });
    a.save();
    const b = new SoloGame(pulseRt as UniverseSim, { store });
    expect(b.solo.save()).toEqual(a.solo.save());
  });

  it('a damaged save starts a fresh run', () => {
    const store = memoryStore();
    store.text = '{not json';
    const g = new SoloGame(pulse as UniverseSim, { store, seed: 3 });
    expect(g.solo.time).toBe(0);
  });

  it('starting over keeps the constants and the build, and can change version', () => {
    const g = new SoloGame(pulse as UniverseSim, { store: memoryStore(), seed: 2 });
    const id = pulse.constants[0]!.id;
    g.solo.setLevel(id, 2);
    g.solo.step(5);
    g.restart(2);
    expect(g.solo.time).toBe(0);
    expect(g.solo.slot.version).toBe(2);
    expect(g.solo.slot.constants[id]!.setting).toBe(2);
  });

  it('a fast game pauses for the menu; a slow one keeps running; any game pauses for its own menu', () => {
    const fast = new SoloGame(pulseRt as UniverseSim, { store: null, seed: 1 });
    fast.setMenu(true);
    expect(fast.paused()).toBe(true);
    expect(fast.pauseReason()).toBe('computer');
    expect(fast.solo.focused).toBe(false);
    fast.setMenu(false);
    expect(fast.paused()).toBe(false);
    expect(fast.solo.focused).toBe(true);

    const slow = new SoloGame(universeById('hello-world')!, { store: null, seed: 1 });
    slow.setMenu(true);
    expect(slow.paused()).toBe(false);
    slow.setGameMenu(true);
    expect(slow.pauseReason()).toBe('menu');
  });

  it('a game that keeps running alone plays the time away on return, capped like the computer', () => {
    const idle = { ...pulse, awayProgress: true } as UniverseSim;
    const store = memoryStore();
    let clock = 1_000_000;
    const now = () => clock;
    const a = new SoloGame(idle, { store, seed: 4, now });
    a.solo.step(1);
    a.save();
    clock += 3600 * 1000;
    const b = new SoloGame(idle, { store, seed: 4, now });
    expect(b.lastAway?.simulated).toBe(3600);
    expect(b.lastAway?.capped).toBe(false);
    expect(b.solo.time).toBeCloseTo(3601, 6);
    // It was told it was left alone and that the player came back, so it can report.
    expect((b.solo.state as { focusChanges: boolean[] }).focusChanges.slice(-2)).toEqual([false, true]);
    expect(b.solo.focused).toBe(true);
    // The same hour played unattended in one go gives the same run.
    const ref = new SoloGame(idle, { store: null, seed: 4, now });
    ref.solo.step(1);
    ref.solo.catchUp(3600);
    expect(b.solo.save()).toEqual(ref.solo.save());

    clock += 30 * 3600 * 1000;
    const c = new SoloGame(idle, { store, seed: 4, now });
    expect(c.lastAway?.simulated).toBe(8 * 3600);
    expect(c.lastAway?.capped).toBe(true);
  });

  it('a game that waits for you skips time away, and an old save without a time still loads', () => {
    const store = memoryStore();
    let clock = 0;
    const g = new SoloGame(pulse as UniverseSim, { store, seed: 5, now: () => clock });
    g.solo.step(2);
    g.save();
    clock += 3600 * 1000;
    const back = new SoloGame(pulse as UniverseSim, { store, seed: 5, now: () => clock });
    expect(back.lastAway).toBeNull();
    expect(back.solo.time).toBe(2);
    store.text = JSON.stringify(g.solo.save());
    expect(new SoloGame({ ...pulse, awayProgress: true } as UniverseSim, { store, now: () => clock }).solo.time).toBe(2);
  });

  it('a frozen page never saves', () => {
    const store = memoryStore();
    const g = new SoloGame(pulse as UniverseSim, { store, frozen: true, seed: 1 });
    g.save();
    expect(store.text).toBeNull();
  });
});

describe('the play page', () => {
  let app: ReturnType<typeof mount> | null = null;
  afterEach(() => {
    if (app) unmount(app);
    app = null;
  });

  function setup() {
    document.body.innerHTML = '<div id="play"></div>';
    const sim = universeById('hello-world')!;
    const game = new SoloGame(sim, { store: memoryStore(), frozen: true, seed: 4 });
    app = mount(Play, { target: document.getElementById('play')!, props: { game, device: new Device(null), sim } });
    flushSync();
    return { game, sim };
  }

  const button = (text: string | RegExp) => {
    const b = [...document.querySelectorAll('button')].find((el) =>
      typeof text === 'string' ? el.textContent?.trim() === text || el.getAttribute('aria-label') === text : text.test(el.textContent ?? ''),
    );
    if (!b) throw new Error(`no button ${text}`);
    return b as HTMLButtonElement;
  };

  it('fills the page with the game and one quiet menu button; no computer around it', () => {
    setup();
    expect(document.querySelector('[data-testid=universe-viewport]')).not.toBeNull();
    expect(document.querySelector('[data-testid=to-menu]')).not.toBeNull();
    expect(document.querySelector('[data-testid=computer]')).toBeNull();
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });

  it('the menu opens and closes, and covers the game while open', () => {
    setup();
    button('Menu').click();
    flushSync();
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
    expect(document.querySelector('section.universe')?.hasAttribute('inert')).toBe(true);
    button('Resume').click();
    flushSync();
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });

  it('constants are free to set here', () => {
    const { game, sim } = setup();
    const def = sim.constants[0]!;
    button('Menu').click();
    flushSync();
    button(`Raise ${def.name}`).click();
    flushSync();
    expect(game.solo.slot.constants[def.id]!.setting).toBe(1);
    button(`Lower ${def.name}`).click();
    flushSync();
    expect(game.solo.slot.constants[def.id]!.setting).toBe(0);
  });

  it('starting over takes two taps; a version button starts that version', () => {
    const { game } = setup();
    game.solo.step(10);
    button('Menu').click();
    flushSync();
    button('Start over').click();
    flushSync();
    expect(game.solo.time).toBe(10);
    button('Tap again to start over').click();
    flushSync();
    expect(game.solo.time).toBe(0);
    button('Menu').click();
    flushSync();
    button(/Start v2/).click();
    flushSync();
    expect(game.solo.slot.version).toBe(2);
  });
});
