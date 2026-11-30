// @vitest-environment happy-dom
// Component tests: the real App mounted against sample states. Checks that
// screens show the state and that buttons send the right actions.
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { Decimal } from '../../src/core/bignum.ts';
import { sampleById } from '../../src/core/samples.ts';
import App from '../../src/ui/App.svelte';
import { Device } from '../../src/ui/device.ts';
import type { Tab } from '../../src/ui/tabs.ts';
import { Game } from '../../src/ui/game.svelte.ts';
import { memoryStorage } from '../../src/ui/storage.ts';
import type { HelloState } from '../../src/universes/hello-world/sim.ts';

let app: ReturnType<typeof mount> | null = null;

/** Mount the app on a sample. `tab` opens the computer screen on that tab. */
function setup(sampleId: string, width = 1366, opts: { frozen?: boolean; tab?: Tab } = {}) {
  window.innerWidth = width;
  document.body.innerHTML = '<div id="app"></div>';
  const built = sampleById(sampleId)!.build();
  const game = new Game({ storage: memoryStorage(), state: built.state, offline: built.offline ?? null, frozen: opts.frozen ?? true });
  app = mount(App, { target: document.getElementById('app')!, props: { game, initialTab: opts.tab ?? null, device: new Device(null) } });
  flushSync();
  return game;
}

const screen = () => document.querySelector('[data-screen]')?.getAttribute('data-screen');

function button(text: string | RegExp): HTMLButtonElement {
  const all = [...document.querySelectorAll('button')];
  const b = all.find((el) => (typeof text === 'string' ? el.textContent?.includes(text) : text.test(el.textContent ?? '')));
  if (!b) throw new Error(`no button "${text}" in: ${all.map((x) => x.textContent?.trim()).join(' | ')}`);
  return b as HTMLButtonElement;
}

const hello = (g: Game) => g.state.universes['hello-world']!.state as HelloState;
const settle = () => new Promise((r) => setTimeout(r, 20));
/** The universe view is a lazy import; wait for it to mount. */
async function waitFor(selector: string, ms = 3000): Promise<Element> {
  const end = Date.now() + ms;
  for (;;) {
    flushSync();
    const el = document.querySelector(selector);
    if (el) return el;
    if (Date.now() > end) throw new Error(`timed out waiting for ${selector}`);
    await settle();
  }
}

afterEach(() => {
  if (app) unmount(app);
  app = null;
});

describe('two screens: the game full screen, the computer on its own (D-024)', () => {
  it('an open universe fills the window, with only a quiet way back', async () => {
    setup('early');
    await waitFor('.hw-key');
    expect(screen()).toBe('universe');
    // None of the computer's panels or numbers sit around the game.
    expect(document.querySelector('[data-testid="computer"]')).toBeNull();
    expect(document.querySelector('[data-testid="cycles"]')).toBeNull();
    expect(document.querySelector('[data-testid="to-computer"]')).toBeTruthy();
  });

  it('the corner button opens the computer over the game, and Back returns', async () => {
    const game = setup('early');
    await waitFor('.hw-key');
    (document.querySelector('[data-testid="to-computer"]') as HTMLButtonElement).click();
    flushSync();
    expect(screen()).toBe('computer');
    expect(document.querySelector('[data-testid="cycles"]')).toBeTruthy();
    expect(document.querySelector('section.universe')?.hasAttribute('inert')).toBe(true);
    // The universe stays open underneath; going back doesn't close it.
    expect(game.state.focus).toBe('hello-world');
    button(/Back to hello\.c/).click();
    flushSync();
    expect(screen()).toBe('universe');
  });

  it('Escape opens the computer and closes it again', async () => {
    setup('early', 1366, { frozen: false });
    await waitFor('.hw-key');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    flushSync();
    expect(screen()).toBe('computer');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    flushSync();
    expect(screen()).toBe('universe');
  });

  it('closing the program leaves the computer on screen', () => {
    const game = setup('early', 1366, { tab: 'programs' });
    button(/^Close$/).click();
    flushSync();
    expect(game.state.focus).toBeNull();
    expect(screen()).toBe('computer');
    expect(document.querySelector('[data-testid="back-to-universe"]')).toBeNull();
  });

  it('opening a program from the computer goes straight into it', async () => {
    const game = setup('two-universes', 1366, { tab: 'programs' });
    const row = document.querySelector('article[data-universe="hello-world"]')!;
    (row.querySelector('button') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.focus).toBe('hello-world');
    expect(screen()).toBe('universe');
  });
});

describe('App', () => {
  it('first launch: one thing to do, enabled once 5 cycles are in', () => {
    const game = setup('first-launch');
    expect(document.body.textContent).toContain('Nothing exists yet.');
    const write = button(/Write hello\.c/);
    expect(write.disabled).toBe(true);
    game.state.computer.compute = new Decimal(5);
    game.bump();
    flushSync();
    expect(button(/Write hello\.c/).disabled).toBe(false);
    button(/Write hello\.c/).click();
    flushSync();
    expect(game.state.focus).toBe('hello-world');
    expect(game.state.universes['hello-world']!.unlocked).toBe(true);
  });

  it('every panel body can take focus and is named, so a keyboard can scroll it (axe: scrollable-region-focusable)', () => {
    setup('first-launch', 1280, { tab: 'programs' });
    const bodies = [...document.querySelectorAll('.panel .body')];
    expect(bodies.length).toBeGreaterThanOrEqual(3);
    for (const b of bodies) {
      expect(b.getAttribute('tabindex')).toBe('0');
      expect(document.getElementById(b.getAttribute('aria-labelledby') ?? '')?.textContent).toBeTruthy();
    }
  });

  it('hello.c opens a teletype that types on press', async () => {
    const game = setup('first-program');
    const key = (await waitFor('.hw-key')) as HTMLButtonElement;
    expect(key).toBeTruthy();
    const before = hello(game).chars.toNumber();
    key.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
    expect(hello(game).chars.toNumber()).toBe(before + 1);
    // keyboard typing too
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true }));
    expect(hello(game).chars.toNumber()).toBe(before + 2);
  });

  it('config.h buys and dials constants', () => {
    const game = setup('early', 1366, { tab: 'config' });
    game.state.computer.compute = new Decimal(1e6);
    game.bump();
    flushSync();
    const row = document.querySelector('[data-testid="const-PRINT_SPEED"]')!;
    expect(row.textContent).toContain('#define');
    expect(row.textContent).toContain('PRINT_SPEED');
    (row.querySelector('button.buy:not(.step)') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.universes['hello-world']!.constants.PRINT_SPEED).toEqual({ level: 3, setting: 3 });
    (row.querySelector('[aria-label="Lower PRINT_SPEED"]') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.universes['hello-world']!.constants.PRINT_SPEED!.setting).toBe(2);
    expect(document.body.textContent).toContain('set PRINT_SPEED 4 → 3');
  });

  it('hardware upgrades spend cycles', () => {
    const game = setup('early', 1366, { tab: 'hardware' });
    const before = game.state.computer.upgrades.cpu!;
    const cpu = [...document.querySelectorAll('article')].find((a) => a.textContent?.includes('Overclock CPU'))!;
    (cpu.querySelector('button') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.computer.upgrades.cpu).toBe(before + 1);
  });

  it('fragile state shows the stability warning; crashed state offers restart', async () => {
    let game = setup('fragile', 1366, { tab: 'config' });
    expect(document.body.textContent).toContain('past the stable range');
    unmount(app!);
    game = setup('crashed');
    const key = (await waitFor('.hw-key')) as HTMLButtonElement;
    expect(key.textContent).toBe('RESTART');
    key.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
    expect(hello(game).crashed).toBe(false);
  });

  it('big numbers never render as NaN or Infinity', () => {
    for (const id of ['late', 'beyond-doubles']) {
      setup(id, 1366, { tab: 'programs' });
      const text = document.body.textContent ?? '';
      expect(text, id).not.toMatch(/NaN|Infinity|undefined/);
      unmount(app!);
      app = null;
    }
  });

  it('phone layout uses bottom tabs on the computer screen', () => {
    setup('early', 360, { tab: 'programs' });
    expect(document.querySelector('[data-layout="phone"]')).toBeTruthy();
    const tabs = [...document.querySelectorAll('nav.bottom button')].map((b) => b.textContent?.trim());
    expect(tabs).toEqual(['Programs', 'Config', 'Hardware', 'Log']);
    button('Config').click();
    flushSync();
    expect(document.querySelector('[data-testid="const-OUTPUT_RATE"]')).toBeTruthy();
  });

  it('welcome-back summary shows and closes', () => {
    const game = setup('offline-return');
    expect(document.querySelector('[data-testid="offline-report"]')?.textContent).toContain('You were away 6h 2m');
    button('Back to work').click();
    flushSync();
    expect(game.offline).toBeNull();
    expect(document.querySelector('[data-testid="offline-report"]')).toBeNull();
  });

  it('menu export then import restores the same game', () => {
    const game = setup('early', 1366, { frozen: false });
    const text = game.exportText();
    const before = game.state.computer.compute.toString();
    game.state.computer.compute = new Decimal(0);
    expect(game.importText(text)).toBeNull();
    expect(game.state.computer.compute.toString()).toBe(before);
    expect(game.importText('garbage')).toMatch(/damaged|save/i);
  });

  it('menu wipe needs a second tap, then starts over', () => {
    const game = setup('early', 1366, { frozen: false, tab: 'programs' });
    button('Menu').click();
    flushSync();
    button('Wipe save').click();
    flushSync();
    expect(game.state.universes['hello-world']!.unlocked).toBe(true);
    button('Tap again to wipe everything').click();
    flushSync();
    expect(game.state.universes['hello-world']!.unlocked).toBe(false);
    expect(document.body.textContent).toContain('Nothing exists yet.');
  });
});
