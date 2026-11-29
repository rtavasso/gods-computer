// @vitest-environment happy-dom
// Component tests: the real App mounted against sample states. Checks that
// screens show the state and that buttons send the right actions.
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { Decimal } from '../../src/core/bignum.ts';
import { sampleById } from '../../src/core/samples.ts';
import App from '../../src/ui/App.svelte';
import { Game } from '../../src/ui/game.svelte.ts';
import { memoryStorage } from '../../src/ui/storage.ts';
import type { HelloState } from '../../src/universes/hello-world/sim.ts';

let app: ReturnType<typeof mount> | null = null;

function setup(sampleId: string, width = 1366, opts: { frozen?: boolean } = {}) {
  window.innerWidth = width;
  document.body.innerHTML = '<div id="app"></div>';
  const built = sampleById(sampleId)!.build();
  const game = new Game({ storage: memoryStorage(), state: built.state, offline: built.offline ?? null, frozen: opts.frozen ?? true });
  app = mount(App, { target: document.getElementById('app')!, props: { game } });
  flushSync();
  return game;
}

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
    const game = setup('early');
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
    const game = setup('early');
    const before = game.state.computer.upgrades.cpu!;
    const cpu = [...document.querySelectorAll('article')].find((a) => a.textContent?.includes('Overclock CPU'))!;
    (cpu.querySelector('button') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.computer.upgrades.cpu).toBe(before + 1);
  });

  it('fragile state shows the stability warning; crashed state offers restart', async () => {
    let game = setup('fragile');
    expect(document.body.textContent).toContain('past the stable range');
    unmount(app!);
    game = setup('crashed');
    const key = (await waitFor('.hw-key')) as HTMLButtonElement;
    expect(document.body.textContent).toContain('crashed');
    expect(key.textContent).toBe('RESTART');
    key.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
    expect(hello(game).crashed).toBe(false);
  });

  it('big numbers never render as NaN or Infinity', () => {
    for (const id of ['late', 'beyond-doubles']) {
      setup(id);
      const text = document.body.textContent ?? '';
      expect(text, id).not.toMatch(/NaN|Infinity|undefined/);
      unmount(app!);
      app = null;
    }
  });

  it('phone layout uses bottom tabs', () => {
    setup('early', 360);
    expect(document.querySelector('[data-layout="phone"]')).toBeTruthy();
    const tabs = [...document.querySelectorAll('nav.bottom button')].map((b) => b.textContent?.trim());
    expect(tabs).toEqual(['Universe', 'Config', 'Computer', 'Log']);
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
    const game = setup('early', 1366, { frozen: false });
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
