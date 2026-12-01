// @vitest-environment happy-dom
// Component tests: the real App mounted against sample states. Checks that
// screens show the state and that buttons send the right actions.
import { tierById } from '../../src/core/machine.ts';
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
function setup(sampleId: string, width = 1366, opts: { frozen?: boolean; tab?: Tab; boot?: boolean } = {}) {
  window.innerWidth = width;
  document.body.innerHTML = '<div id="app"></div>';
  const built = sampleById(sampleId)!.build();
  const game = new Game({ storage: memoryStorage(), state: built.state, offline: built.offline ?? null, frozen: opts.frozen ?? true });
  app = mount(App, { target: document.getElementById('app')!, props: { game, initialTab: opts.tab ?? null, device: new Device(null), boot: opts.boot ?? false } });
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

/** Open a universe's screen from its cartridge in the grid. */
function inspect(name: string): void {
  const b = [...document.querySelectorAll('button.tile')].find((el) => el.getAttribute('aria-label')?.startsWith(name)) as HTMLButtonElement | undefined;
  if (!b) throw new Error(`no cartridge for ${name}`);
  b.click();
  flushSync();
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

describe('the boot prompt (D-039)', () => {
  it('a first launch has nothing to boot, so it goes straight to base reality', () => {
    setup('first-launch', 1366, { boot: true });
    expect(document.querySelector('[data-testid="boot-menu"]')).toBeNull();
    expect(screen()).toBe('computer');
  });

  it('lists every written universe and base reality, with the last one open picked', () => {
    const game = setup('two-universes', 1366, { boot: true });
    expect(screen()).toBe('boot');
    const ids = [...document.querySelectorAll('button[data-testid^="boot-"]')].map((el) => el.getAttribute('data-testid'));
    const written = Object.values(game.state.universes).filter((u) => u.unlocked).map((u) => `boot-${u.id}`);
    expect(ids.at(-1)).toBe('boot-base');
    expect([...ids.slice(0, -1)].sort()).toEqual([...written].sort());
    const picked = document.querySelector('.choice.picked')?.getAttribute('data-testid');
    expect(picked).toBe(game.state.focus ? `boot-${game.state.focus}` : ids.at(-2));
    // Nothing else is on screen behind it.
    expect(document.querySelector('button.tile')).toBeNull();
  });

  it('booting a universe opens it full screen', async () => {
    const game = setup('two-universes', 1366, { boot: true });
    (document.querySelector('[data-testid="boot-hello-world"]') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.focus).toBe('hello-world');
    expect(screen()).toBe('universe');
  });

  it('a universe there isn’t room for says what it needs and waits (D-042)', () => {
    const game = setup('two-universes', 1366, { boot: true });
    game.state.computer.tiers = {};
    game.bump();
    flushSync();
    const hw = document.querySelector('[data-testid="boot-hello-world"]') as HTMLButtonElement;
    expect(hw.getAttribute('aria-disabled')).toBe('true');
    expect(hw.textContent).toMatch(/needs 200 FLOPS/);
    hw.click();
    flushSync();
    expect(screen()).toBe('boot');
    // Base reality always boots: it is where the FLOPS are made.
    (document.querySelector('[data-testid="boot-base"]') as HTMLButtonElement).click();
    flushSync();
    expect(screen()).toBe('computer');
  });

  it('booting base reality closes any open universe and shows the computer', () => {
    const game = setup('two-universes', 1366, { boot: true });
    (document.querySelector('[data-testid="boot-base"]') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.focus).toBeNull();
    expect(screen()).toBe('computer');
  });

  it('number keys pick from the keyboard: 1 for the first universe, 0 for base reality', () => {
    const game = setup('two-universes', 1366, { boot: true });
    const first = document.querySelector('button[data-testid^="boot-"]')!.getAttribute('data-testid')!.slice('boot-'.length);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }));
    flushSync();
    expect(game.state.focus).toBe(first);
    expect(screen()).toBe('universe');
  });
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
    (document.querySelector('[data-testid="back-to-universe"]') as HTMLButtonElement).click();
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
    const game = setup('early', 1366, { tab: 'computer' });
    inspect('Hello, World');
    button(/^Close program$/).click();
    flushSync();
    expect(game.state.focus).toBeNull();
    expect(screen()).toBe('computer');
    expect(document.querySelector('[data-testid="back-to-universe"]')).toBeNull();
  });

  it('a program’s screen plays it, straight into the game', async () => {
    const game = setup('two-universes', 1366, { tab: 'computer' });
    inspect('Hello, World');
    button(/^(Play|Back to) Hello, World/).click();
    flushSync();
    expect(game.state.focus).toBe('hello-world');
    expect(screen()).toBe('universe');
  });
});

describe('App', () => {
  it('first launch: base reality’s machine, with hello.c to write once there are FLOPS for it (D-042)', () => {
    const game = setup('first-launch');
    expect(document.querySelector('[data-testid="machine"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="first-goal"]')?.textContent).toContain('hello.c needs 200 FLOPS');
    const write = () => document.querySelector('[data-testid="write-first"]') as HTMLButtonElement;
    expect(write().disabled).toBe(true);
    game.state.computer.tiers.threads = { bought: 0, amount: 100 };
    game.bump();
    flushSync();
    expect(write().disabled).toBe(false);
    write().click();
    flushSync();
    expect(game.state.focus).toBe('hello-world');
    expect(game.state.universes['hello-world']!.unlocked).toBe(true);
  });

  it('every scrolling region can take focus and is named, so a keyboard can scroll it (axe: scrollable-region-focusable)', () => {
    setup('two-universes', 1280, { tab: 'computer' });
    const regions = [...document.querySelectorAll('.scroll')];
    expect(regions.length).toBeGreaterThanOrEqual(1);
    for (const r of regions) {
      expect(r.getAttribute('tabindex')).toBe('0');
      const named = r.getAttribute('aria-label') || document.getElementById(r.getAttribute('aria-labelledby') ?? '')?.textContent;
      expect(named).toBeTruthy();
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

  it('constants are upgrades on the game’s screen: buy a level, dial it down (D-037)', () => {
    const game = setup('early', 1366, { tab: 'computer' });
    game.state.computer.compute = new Decimal(1e6);
    game.bump();
    flushSync();
    inspect('Hello, World');
    const row = document.querySelector('[data-testid="const-PRINT_SPEED"]')!;
    expect(row.closest('section')?.textContent).toContain('UPGRADES');
    expect(row.textContent).toContain('#define');
    expect(row.textContent).toContain('PRINT_SPEED');
    (row.querySelector('button[data-act="constant"]') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.universes['hello-world']!.constants.PRINT_SPEED).toEqual({ level: 3, setting: 3 });
    (row.querySelector('[aria-label="Lower PRINT_SPEED"]') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.universes['hello-world']!.constants.PRINT_SPEED!.setting).toBe(2);
    expect(document.body.textContent).toContain('set PRINT_SPEED 4 → 3');
  });

  it('hardware upgrades spend cycles, on the machine', () => {
    const game = setup('early', 1366, { tab: 'machine' });
    expect(document.querySelector('[data-testid="machine"]')).toBeTruthy();
    const before = game.state.computer.upgrades.cpu!;
    const cpu = [...document.querySelectorAll('article')].find((a) => a.textContent?.includes('Overclock CPU'))!;
    (cpu.querySelector('button') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.computer.upgrades.cpu).toBe(before + 1);
  });

  it('fragile state shows the stability warning; crashed state offers restart', async () => {
    let game = setup('fragile', 1366, { tab: 'computer' });
    expect(document.querySelector('[data-universe="hello-world"]')?.textContent).toContain('FRAGILE');
    inspect('Hello, World');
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
      setup(id, 1366, { tab: 'computer' });
      const text = document.body.textContent ?? '';
      expect(text, id).not.toMatch(/NaN|Infinity|undefined/);
      unmount(app!);
      app = null;
    }
  });

  it('phone layout puts the universes, the machine and the computer on three bottom tabs', () => {
    setup('early', 360, { tab: 'computer' });
    expect(document.querySelector('[data-layout="phone"]')).toBeTruthy();
    const tabs = [...document.querySelectorAll('nav.bottom button')].map((b) => b.textContent?.trim() ?? '');
    expect(tabs[0]).toMatch(/^Universes/);
    expect(tabs[1]).toMatch(/^Machine/);
    expect(tabs[2]).toMatch(/^Computer/);
    expect(document.querySelector('[data-card^="hw-"]')).toBeNull();
    button(/^Machine/).click();
    flushSync();
    expect(document.querySelector('[data-card="hw-cpu"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="clock"]')).toBeTruthy();
    button(/^Computer/).click();
    flushSync();
    expect(document.querySelector('[data-card^="hw-"]')).toBeNull();
    expect(document.querySelector('.cork')).toBeTruthy();
    button(/^Universes/).click();
    flushSync();
    inspect('Hello, World');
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
    const game = setup('early', 1366, { frozen: false, tab: 'computer' });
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

describe('the build on the faders (D-027: paid when you jump in)', () => {
  /** Press a key on a fader `times` times. */
  function nudge(id: string, key: string, times: number): void {
    const el = document.querySelector(`[data-testid="fader-${id}"] [role="slider"]`) as HTMLElement | null;
    if (!el) throw new Error(`no ${id} fader`);
    for (let i = 0; i < times; i++) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      flushSync();
    }
  }

  it('moving a fader drafts a build; nothing is paid until you go back in', () => {
    const game = setup('two-universes', 1366, { tab: 'computer' });
    game.state.computer.compute = new Decimal(1e6);
    game.bump();
    flushSync();
    const before = game.state.computer.compute.toNumber();
    nudge('TIME', 'ArrowUp', 4);
    expect(game.draft?.TIME).toBe(1);
    expect(game.state.shared.TIME).toBe(0);
    expect(game.state.computer.compute.toNumber()).toBe(before);
    expect(document.body.textContent).toContain('TIME 0 → +1');
    expect(document.body.textContent).toContain('Paid when you jump in');

    if (game.state.focus) {
      (document.querySelector('[data-testid="back-to-universe"]') as HTMLButtonElement).click();
    } else {
      button('RECOMPILE').click();
    }
    flushSync();
    expect(game.state.shared.TIME).toBe(1);
    expect(game.state.recompile).toBeGreaterThan(0);
    expect(game.state.computer.compute.toNumber()).toBeLessThan(before);
    expect(game.draft).toBeNull();
  });

  it('Undo puts the faders back; a sealed fader says what opens it', () => {
    const game = setup('two-universes', 1366, { tab: 'computer' });
    nudge('ENTROPY', 'ArrowUp', 6);
    expect(game.draft?.ENTROPY).toBe(0.6);
    button('Undo').click();
    flushSync();
    expect(game.draft).toBeNull();
    expect(document.querySelector('[data-testid="fader-GRAVITY"]')?.textContent).toContain('Install it');
  });

  it('a floppy saves the running build and loads it back onto the faders', () => {
    const game = setup('two-universes', 1366, { tab: 'computer' });
    (document.querySelector('button[aria-label="Save the running build on floppy 1"]') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.presets[0]).toEqual(game.state.shared);
    nudge('TIME', 'ArrowDown', 4);
    expect(game.draft?.TIME).toBe(-1);
    (document.querySelector('button[aria-label^="Floppy 1"]') as HTMLButtonElement).click();
    flushSync();
    button('Load onto faders').click();
    flushSync();
    expect(game.draft?.TIME ?? game.state.shared.TIME).toBe(game.state.shared.TIME);
  });

  it('the machine buys hardware, and the universes grid writes the next program', () => {
    const game = setup('two-universes', 1366, { tab: 'machine' });
    game.state.computer.compute = new Decimal(1e9);
    game.bump();
    flushSync();
    const card = document.querySelector('[data-card="hw-cpu"]')!;
    const level = game.state.computer.upgrades.cpu ?? 0;
    (card.querySelector('button') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.computer.upgrades.cpu).toBe(level + 1);
    button(/^Universes/).click();
    flushSync();
    const write = [...document.querySelectorAll('.tile.locked button')].find((b) => !(b as HTMLButtonElement).disabled) as HTMLButtonElement | undefined;
    expect(document.querySelector('[data-card^="w-"]')).toBeNull();
    if (write) {
      write.click();
      flushSync();
      expect(Object.values(game.state.universes).filter((u) => u.unlocked).length).toBe(3);
    }
  });
});

describe('the computer, organized (D-034)', () => {
  it('a cartridge opens one screen: play, output, upgrades with its constants', () => {
    const game = setup('earning', 1366, { tab: 'computer' });
    expect(document.querySelector('button[aria-label^="Config for"]')).toBeNull();
    inspect('Hello, World');
    const dlg = document.querySelector('[role="dialog"]')!;
    expect(dlg.textContent).toContain('OUTPUT');
    expect(dlg.textContent).toContain('UPGRADES');
    expect(dlg.querySelector('[data-testid^="const-"]')).toBeTruthy();
    const play = [...dlg.querySelectorAll('button')].find((b) => /^Play Hello, World/.test(b.textContent?.trim() ?? '')) as HTMLButtonElement;
    play.click();
    flushSync();
    expect(game.state.focus).toBe('hello-world');
  });

  it('locked universes sit in the grid with what they need', () => {
    setup('earning', 1366, { tab: 'computer' });
    const locked = [...document.querySelectorAll('.tile.locked')];
    expect(locked.length).toBe(4);
    expect(locked[0]!.textContent).toMatch(/complexity/);
    expect(locked[0]!.textContent).toMatch(/FLOPS/);
  });

  it('the cycles readout opens where the cycles come from', () => {
    setup('earning', 1366, { tab: 'computer' });
    (document.querySelector('[data-testid="cycles"]') as HTMLButtonElement).click();
    flushSync();
    const dlg = document.querySelector('[role="dialog"]')!;
    expect(dlg.textContent).toContain('EARNING NOW');
    expect(dlg.textContent).toContain('The CPU');
    expect(dlg.textContent).toContain('SPENT ON');
  });

  it('a game’s screen has its background switch once memory is installed (D-037)', () => {
    const game = setup('earning', 1366, { tab: 'computer' });
    inspect('Hello, World');
    let dlg = document.querySelector('[role="dialog"]')!;
    expect(dlg.querySelector('[data-testid="background"]')).toBeNull();
    expect(dlg.textContent).toContain('Add memory, on the machine');
    game.state.computer.upgrades.memory = 1;
    game.bump();
    flushSync();
    dlg = document.querySelector('[role="dialog"]')!;
    const sw = dlg.querySelector('[data-testid="background"] button[aria-pressed]') as HTMLButtonElement;
    expect(sw.getAttribute('aria-pressed')).toBe('false');
    sw.click();
    flushSync();
    expect(game.state.universes['hello-world']!.background).toBe(true);
    expect(dlg.querySelector('[data-testid="background"]')?.textContent).toContain('memory 1/1');
    expect(document.querySelector('[data-universe="hello-world"]')?.textContent).toMatch(/PLAYING|BACKGROUND/);
  });

  it('a game’s screen shows its output milestones as a ladder', () => {
    setup('earning', 1366, { tab: 'computer' });
    inspect('Hello, World');
    const ladder = document.querySelector('[role="dialog"] [role="progressbar"][aria-label^="Milestones"]')!;
    expect(ladder.getAttribute('aria-valuemax')).toBe('8');
    expect(ladder.closest('div')?.textContent).toMatch(/milestone \d of 8/);
  });

  it('with a game open, the grid has one way back into it, and no RESUME', async () => {
    setup('early');
    await waitFor('.hw-key');
    (document.querySelector('[data-testid="to-computer"]') as HTMLButtonElement).click();
    flushSync();
    expect(document.body.textContent).not.toContain('RESUME');
    expect(document.querySelector('[data-testid="back-to-universe"]')?.textContent).toContain('Back to Hello, World');
  });

  it('prayers wait on the corkboard and pay when answered; a blessing counts down (D-036)', () => {
    const game = setup('systems', 1366, { tab: 'unlocks' });
    const group = document.querySelector('[data-group="prayers"]')!;
    const cards = group.querySelectorAll('[data-card^="pr-"]');
    expect(cards.length).toBe(2);
    expect(group.querySelector('[data-testid="effect"]')?.textContent).toMatch(/blessing.*18 s/i);
    const before = game.state.inbox.items.length;
    (cards[0]!.querySelector('button[data-act="prayer"]') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.inbox.items.length).toBe(before - 1);
    expect(game.state.counters.answered).toBeGreaterThan(0);
  });

  it('the tests group opens the suite, with every written game’s tests', () => {
    const game = setup('systems', 1366, { tab: 'unlocks' });
    const group = document.querySelector('[data-group="tests"]')!;
    expect(group.textContent).toMatch(/\d+ of \d+ passing/);
    (group.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement).click();
    flushSync();
    const dlg = document.querySelector('[role="dialog"]')!;
    expect(dlg.textContent).toContain('TESTS');
    expect(dlg.querySelectorAll('li.pass').length).toBe(game.state.meta.tests.length);
  });

  it('after Reflections, the cron jobs have switches and the mirror lists what each taught', () => {
    const game = setup('systems', 1366, { tab: 'unlocks' });
    const cron = document.querySelector('[data-card="auto-auto:cron"]')!;
    const sw = cron.querySelector('button[aria-pressed]') as HTMLButtonElement;
    expect(sw.getAttribute('aria-pressed')).toBe('false');
    sw.click();
    flushSync();
    expect(game.state.automatorsOff).not.toContain('auto:cron');
    button(/^LOOK|^REFLECT/).click();
    flushSync();
    for (let n = 1; n <= 5; n++) expect(document.querySelector(`[data-testid="reflection-${n}"]`)?.className).toContain('got');
  });

  it('panels appear as they are unlocked: no faders or patch bay before their installs', () => {
    const game = setup('earning', 1366, { tab: 'computer' });
    expect(document.querySelector('[data-testid^="fader-"]')).toBeNull();
    expect(document.querySelector('[data-group="parts"]')).toBeTruthy();
    expect(document.querySelector('[data-group="patch"]')).toBeNull();
    game.state.computer.upgrades.godconf = 1;
    game.state.computer.upgrades.workbench = 1;
    game.state.materials['hello-world'] = new Decimal(40);
    game.bump();
    flushSync();
    expect(document.querySelector('[data-group="build"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="material"]')).toBeTruthy();
  });
});

describe('the machine: CLOCK, hardware and the generator tiers', () => {
  it('shares the console with the universes on two tabs, from the first launch', () => {
    setup('first-launch', 1366, { tab: 'computer' });
    expect(document.querySelector('nav.panels')).toBeTruthy();
    expect(document.body.textContent).toContain('Nothing exists yet.');
    unmount(app!);
    setup('early', 1366, { tab: 'computer' });
    expect(document.querySelector('[data-testid="machine"]')).toBeNull();
    button(/^Machine/).click();
    flushSync();
    expect(document.querySelector('[data-testid="machine"]')).toBeTruthy();
    expect(document.querySelector('section.bay')).toBeNull();
    button(/^Universes/).click();
    flushSync();
    expect(document.querySelector('section.bay')).toBeTruthy();
  });

  it('CLOCK ticks cycles by hand and counts the presses', () => {
    const game = setup('machine', 1366, { tab: 'machine' });
    const before = game.state.computer.compute.toNumber();
    const clock = document.querySelector('[data-testid="clock"]') as HTMLButtonElement;
    expect(clock.textContent?.replace(/\s+/g, ' ').trim()).toMatch(/^CLOCK \+[\d.,]+$/);
    clock.click();
    flushSync();
    expect(game.state.computer.compute.toNumber()).toBeGreaterThan(before);
    expect(game.state.counters.clocks).toBe(43);
    expect(document.querySelector('[data-testid="presses"]')?.textContent).toBe('43');
  });

  it('the rack buys threads and processes; cores wait for God’s complexity', () => {
    const game = setup('machine', 1366, { tab: 'machine' });
    const rack = document.querySelector('ol.rack')!;
    // Highest tier first, as a rack stacks: the locked cores tease what opens them.
    expect([...rack.querySelectorAll('li')].map((li) => li.getAttribute('data-tier'))).toEqual(['cores', 'processes', 'threads']);
    const cores = rack.querySelector('[data-tier="cores"]')!;
    expect(cores.textContent).toContain(`Opens at complexity ${(tierById('cores')!.opens as { complexity: number }).complexity}`);
    expect(cores.querySelector('[role="progressbar"]')).toBeTruthy();
    expect(cores.querySelector('button')).toBeNull();
    const threads = rack.querySelector('[data-tier="threads"]')!;
    expect(threads.textContent).toContain('123 threads');
    expect(threads.textContent).toContain('2 processes make more');
    (document.querySelector('[data-testid="buy-threads"]') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.computer.tiers.threads!.bought).toBe(15);
    (document.querySelector('[data-testid="buy-processes"]') as HTMLButtonElement).click();
    flushSync();
    expect(game.state.computer.tiers.processes!.bought).toBe(3);
  });

  it('a phone shows the machine on its own tab, the middle of three', () => {
    setup('machine', 360, { tab: 'machine' });
    expect(document.querySelector('[data-testid="machine"]')).toBeTruthy();
    expect(document.querySelector('nav.bottom')?.classList.contains('three')).toBe(true);
  });
});
