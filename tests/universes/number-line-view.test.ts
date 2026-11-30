// @vitest-environment happy-dom
// Number Line's screens in a DOM, against a real simulation: the setlist
// shows twelve tracks in four bands, buttons and keys send the right
// actions, presses carry their song time and the device's lag, and the
// game's own pause menu owns Escape.
import { afterEach, describe, expect, it } from 'vitest';
import type { Json } from '../../src/core/universe.ts';
import { Solo } from '../../src/core/solo.ts';
import type { ViewApi } from '../../src/universes/view.ts';
import createView from '../../src/universes/number-line/view.ts';
import { numberLine, type NLAction, type NLState } from '../../src/universes/number-line/sim.ts';
import { TITLES } from '../../src/universes/number-line/setlist.sim.ts';
import { canSet } from '../../src/universes/number-line/glyphs.ts';

interface Harness {
  solo: Solo<NLState, NLAction>;
  api: ViewApi;
  host: HTMLElement;
  view: ReturnType<typeof createView>;
  calls: { toComputer: number; paused: boolean[] };
  settings: Record<string, Json>;
}

let current: Harness | null = null;

function setup(opts: { frozen?: boolean; settings?: Record<string, Json>; prep?: (s: Solo<NLState, NLAction>) => void } = {}): Harness {
  document.body.innerHTML = '<div id="host" style="width:360px;height:760px"></div>';
  const host = document.getElementById('host')!;
  const solo = new Solo<NLState, NLAction>(numberLine, { seed: 3 });
  opts.prep?.(solo);
  const settings: Record<string, Json> = { ...(opts.settings ?? {}) };
  const calls = { toComputer: 0, paused: [] as boolean[] };
  const api: ViewApi = {
    slot: () => solo.slot,
    constants: () => solo.constants(),
    shared: () => solo.shared,
    running: () => true,
    paused: () => null,
    setPaused: (on) => calls.paused.push(on),
    toComputer: () => calls.toComputer++,
    sinceTick: () => 0,
    visible: () => true,
    dispatch: (a) => solo.actRaw(a),
    audio: () => null,
    audioOffsetMs: () => 0,
    settings: () => settings,
    setSettings: (p) => Object.assign(settings, p),
    host: 'computer',
    frozen: opts.frozen ?? false,
  };
  const view = createView();
  view.mount(host, api);
  current = { solo, api, host, view, calls, settings };
  return current;
}

afterEach(() => {
  current?.view.unmount();
  current = null;
});

const frame = () => new Promise((r) => setTimeout(r, 40));
const key = (k: string, code = k, type: 'keydown' | 'keyup' = 'keydown') => {
  const e = new KeyboardEvent(type, { key: k, code, bubbles: true, cancelable: true });
  window.dispatchEvent(e);
  return e;
};
const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;

describe('Number Line view', () => {
  it('draws its own pause menu (so the host leaves Escape and the corner to it)', () => {
    expect(createView().ownsPause).toBe(true);
  });

  it('a still frame of the setlist: twelve tracks in four bands, ratings worked out, later bands locked', () => {
    setup({ frozen: true });
    expect(document.querySelectorAll('.nl-band').length).toBe(4);
    expect(document.querySelectorAll('[data-play]').length).toBe(12);
    expect(document.querySelectorAll('[data-play][aria-disabled="true"]').length).toBe(9);
    // Each row's rating, drawn as a ruler and numerals, is also in its name.
    const stars = [...document.querySelectorAll('.nl-stars')].map((e) => e.getAttribute('data-stars'));
    expect(stars.every((s) => /^\d\.\d$/.test(s ?? ''))).toBe(true);
    // The button is named by its content, so every word on screen is in its name.
    const rows = [...document.querySelectorAll('[data-play]')];
    expect(rows.every((b) => !b.hasAttribute('aria-label'))).toBe(true);
    const names = rows.map((b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(names[0]).toMatch(/^Play .+, not played, \d\.\d stars$/);
    expect(names[11]).toMatch(/^Locked: .+, locked, \d\.\d stars$/);
    // Every song has its score strip, a tick for each note.
    expect(document.querySelectorAll('.nl-fp').length).toBe(12);
    // The setlist as a number line of its twelve songs.
    expect(document.querySelector('.nl-ruler')).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);
    expect(document.body.innerHTML).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("titles, headings and buttons are drawn in the game's own capitals, with the words kept for screen readers", () => {
    setup({ frozen: true });
    // Every song title the universe can write has all its letters.
    expect(TITLES.filter((t) => !canSet(t.toUpperCase()))).toEqual([]);
    const h1 = q('.nl-h1')!;
    expect(h1.querySelectorAll('svg.nl-gl').length).toBe(2);
    expect([...h1.querySelectorAll('.nl-sr')].map((e) => e.textContent)).toEqual(['Number', 'Line']);
    const titles = [...document.querySelectorAll('.nl-title')];
    expect(titles.length).toBe(12);
    for (const t of titles) {
      expect(t.querySelector('svg.nl-gl[aria-hidden="true"]')).not.toBeNull();
      expect(t.querySelector('.nl-sr')!.textContent!.length).toBeGreaterThan(2);
    }
    // No word fell back to the plain text face.
    expect(document.querySelectorAll('.nl-txt').length).toBe(0);
    expect(document.querySelector('[data-prac="0"] .nl-sr')!.textContent).toBe('Practice');
  });

  it('Play starts the song with the device lag; a key presses with its song time', async () => {
    const h = setup({ settings: { offsetMs: 40 } });
    await frame();
    (q('[data-play="0"]') as HTMLButtonElement).click();
    const run = h.solo.state.run!;
    expect(run).not.toBeNull();
    expect(run.lag).toBeCloseTo(0.04, 12);
    expect(run.practice).toBe(false);
    h.solo.advance(1);
    const down = key('z', 'KeyZ');
    expect(down.defaultPrevented).toBe(true);
    expect(h.solo.state.run!.keys).toEqual([0]);
    // The press is stamped back to when the key went down (the event's age, a
    // fraction of a millisecond here), then judged at heard time.
    const heard = h.solo.state.run!.t - 0.04;
    expect(h.solo.state.run!.lastPress).toBeLessThanOrEqual(heard + 1e-9);
    expect(h.solo.state.run!.lastPress).toBeGreaterThan(heard - 0.005);
    key('z', 'KeyZ', 'keyup');
    expect(h.solo.state.run!.keys).toEqual([]);
  });

  it('Practice starts a no-fail run', async () => {
    const h = setup();
    await frame();
    (q('[data-prac="1"]') as HTMLButtonElement).click();
    expect(h.solo.state.run!.practice).toBe(true);
  });

  it('a locked track says what opens it and starts nothing', async () => {
    const h = setup();
    await frame();
    (q('[data-play="4"]') as HTMLButtonElement).click();
    expect(h.solo.state.run).toBeNull();
    await frame();
    expect(q('.nl-msg')?.textContent).toMatch(/band 2/);
  });

  it('Escape pauses the song and opens the menu; Escape again resumes it with a count-in', async () => {
    const h = setup();
    await frame();
    key('Enter');
    expect(h.solo.state.run).not.toBeNull();
    const esc = key('Escape');
    expect(esc.defaultPrevented).toBe(true);
    expect(h.solo.state.run!.paused).toBe(true);
    await frame();
    expect(q('.nl-pause')!.hidden).toBe(false);
    expect(h.calls.paused).toEqual([true]);
    key('Escape');
    expect(h.solo.state.run!.paused).toBe(false);
    expect(h.solo.state.run!.countdown).toBeGreaterThan(0);
    await frame();
    expect(h.calls.paused).toEqual([true, false]);
  });

  it("the pause menu's way out goes back to God's Computer", async () => {
    const h = setup();
    await frame();
    key('Enter');
    key('Escape');
    await frame();
    (q('.nl-pause [data-act="computer"]') as HTMLButtonElement).click();
    expect(h.calls.toComputer).toBe(1);
  });

  it("Escape on the setlist goes back to God's Computer", async () => {
    const h = setup();
    await frame();
    expect(key('Escape').defaultPrevented).toBe(true);
    expect(h.calls.toComputer).toBe(1);
  });

  it('results: R retries, Escape goes back to the setlist', async () => {
    const h = setup();
    await frame();
    key('Enter');
    for (let i = 0; i < 40_000 && !h.solo.state.result; i++) h.solo.step(h.solo.stepSize);
    await frame();
    expect(q('.nl-res')!.hidden).toBe(false);
    expect(q('.nl-res')!.textContent).toMatch(/Failed/);
    expect(q('.nl-res .nl-hero svg')!.getAttribute('aria-label')).toMatch(/^\d+% of the way through$/);
    key('r', 'KeyR');
    expect(h.solo.state.run).not.toBeNull();
    for (let i = 0; i < 40_000 && !h.solo.state.result; i++) h.solo.step(h.solo.stepSize);
    key('Escape');
    expect(h.solo.state.result).toBeNull();
  });

  it('calibration: a still frame shows the taps so far and the offset they give', () => {
    setup({
      frozen: true,
      prep: (s) => {
        s.act({ type: 'calibrate' });
        for (const ms of [30, 20, 25, 22, 40, 19, 24, 28, 21]) s.act({ type: 'calTap', ms });
      },
    });
    expect(q('.nl-cal')!.hidden).toBe(false);
    expect(q('.nl-cal .nl-big')!.getAttribute('aria-label')).toBe('+24 ms');
    // The ledger: a tick for each of the nine taps, on a ruler of milliseconds.
    expect(document.querySelectorAll('.nl-ledger rect[opacity]').length).toBe(9);
    expect(document.querySelectorAll('.nl-cells i.on').length).toBe(9);
    expect((q('[data-act="cal-done"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('Use this keeps the offset on this device and stops calibrating', async () => {
    const h = setup({
      prep: (s) => {
        s.act({ type: 'calibrate' });
        for (const ms of [30, 20, 25, 22, 40, 19, 24, 28, 21]) s.act({ type: 'calTap', ms });
      },
    });
    await frame();
    (q('[data-act="cal-done"]') as HTMLButtonElement).click();
    expect(h.settings.offsetMs).toBe(24);
    expect(h.solo.state.calib).toBeNull();
    // Nothing about the device goes in the save.
    expect(JSON.stringify(h.solo.save())).not.toMatch(/offset/i);
  });

  it('unmounting removes the screen and stops listening', async () => {
    const h = setup();
    await frame();
    h.view.unmount();
    current = null;
    expect(document.querySelector('.nl')).toBeNull();
    key('Enter');
    expect(h.solo.state.run).toBeNull();
  });
});
