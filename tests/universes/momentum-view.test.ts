// @vitest-environment happy-dom
// Momentum's view against a real universe (Solo), with a fake animation
// clock: the spec's check 8 (an input shows within one frame), and the
// screens' basic wiring.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Solo } from '../../src/core/solo.ts';
import type { ViewApi } from '../../src/universes/view.ts';
import createMomentumView from '../../src/universes/momentum/view.ts';
import { JUMP, RIGHT } from '../../src/universes/momentum/physics.sim.ts';
import { momentum, type MomentumState } from '../../src/universes/momentum/sim.ts';

let frames: FrameRequestCallback[] = [];
let now = 0;
function frame(): void {
  const due = frames;
  frames = [];
  now += 1000 / 60;
  for (const f of due) f(now);
}

beforeEach(() => {
  frames = [];
  now = 0;
  globalThis.requestAnimationFrame = (cb) => {
    frames.push(cb);
    return frames.length;
  };
  globalThis.cancelAnimationFrame = () => {
    frames = [];
  };
});

afterEach(() => {
  document.body.innerHTML = '';
});

function setup() {
  const solo = new Solo(momentum, { seed: 3 });
  const sent: unknown[] = [];
  let paused = false;
  const api: ViewApi = {
    slot: () => solo.slot,
    constants: () => solo.constants(),
    shared: () => solo.shared,
    running: () => true,
    paused: () => (paused ? 'menu' : null),
    setPaused: (on) => void (paused = on),
    toComputer: () => {},
    sinceTick: () => 0,
    visible: () => true,
    dispatch: (a) => {
      sent.push(a);
      return solo.actRaw(a);
    },
    audio: () => null,
    audioOffsetMs: () => 0,
    settings: () => ({}),
    setSettings: () => {},
    host: 'solo',
    frozen: false,
  };
  const host = document.createElement('div');
  document.body.appendChild(host);
  const view = createMomentumView();
  view.mount(host, api);
  return { solo, sent, view, host, state: () => solo.state as MomentumState, isPaused: () => paused };
}

const key = (type: 'keydown' | 'keyup', k: string) => window.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true }));

describe('Momentum view', () => {
  it('track select lists six tracks, only the first open; a click starts it', () => {
    const { host, sent, state, view } = setup();
    frame();
    const cards = host.querySelectorAll('[data-track]');
    expect(cards.length).toBe(6);
    expect((cards[0] as HTMLButtonElement).disabled).toBe(false);
    expect((cards[1] as HTMLButtonElement).disabled).toBe(true);
    (cards[0] as HTMLElement).click();
    expect(sent.at(-1)).toEqual({ type: 'start', track: 0 });
    expect(state().screen).toBe('race');
    view.unmount();
  });

  it('8. a key press reaches the race at once and shows within one frame', () => {
    const { solo, sent, host, state, view } = setup();
    solo.act({ type: 'start', track: 0 });
    solo.advance(3.2);
    frame();
    key('keydown', 'ArrowRight');
    expect(sent.at(-1)).toEqual({ type: 'input', b: RIGHT });
    expect(state().run!.held).toBe(RIGHT);
    key('keydown', ' ');
    // The sim has it before the next frame, and the HUD shows it lit.
    expect(state().run!.held).toBe(RIGHT | JUMP);
    expect(host.querySelector('[data-testid="mo-key-jump"]')!.classList.contains('on')).toBe(true);
    // One physics step later the runner is off the ground.
    const vy = state().run!.runner.vy;
    solo.step(solo.stepSize);
    frame();
    expect(state().run!.runner.vy).toBeGreaterThan(vy);
    expect(state().run!.runner.seg).toBe(-1);
    key('keyup', ' ');
    expect(state().run!.held).toBe(RIGHT);
    view.unmount();
  });

  it('Escape opens the pause menu, lets go of the buttons and stops the race; Escape again resumes', () => {
    const { solo, host, state, view, isPaused } = setup();
    solo.act({ type: 'start', track: 0 });
    solo.advance(3.2);
    frame();
    key('keydown', 'ArrowRight');
    key('keydown', 'Escape');
    expect(isPaused()).toBe(true);
    expect(state().run!.held).toBe(0);
    expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Paused');
    key('keydown', 'Escape');
    expect(isPaused()).toBe(false);
    frame();
    expect(state().run!.held).toBe(RIGHT);
    view.unmount();
  });

  it('results show the time and offer to race again', () => {
    const { solo, host, state, view } = setup();
    const s = state();
    s.screen = 'results';
    s.last = { track: 0, time: 31.25, medal: 2, medalUp: true, newBest: true, prevBest: null, falls: 1, topSpeed: 24.2, metres: 600, splits: [10, 20, 31.25], unlocked: 1 };
    frame();
    expect(host.querySelector('[data-testid="mo-result-time"]')!.textContent).toBe('0:31.25');
    expect(host.textContent).toContain('Silver');
    key('keydown', 'r');
    expect(state().screen).toBe('race');
    void solo;
    view.unmount();
  });

  it('unmount removes everything it added', () => {
    const { host, view } = setup();
    frame();
    view.unmount();
    expect(host.children.length).toBe(0);
    expect(frames.length).toBe(0);
  });
});
