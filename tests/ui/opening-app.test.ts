// @vitest-environment happy-dom
// The opening's page wiring (src/opening/app.ts) without a real browser: a
// frozen sample draws and says it is ready; holding the pointer on the field
// grows structure and reveals LOOSE; inside the universe, taps plant seeds and
// the house scene is asked for once enough are in.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOpening, type Opening } from '../../src/opening/app.ts';
import { findSample } from '../../src/opening/samples.ts';

let open: Opening | null = null;

afterEach(() => {
  open?.dispose();
  open = null;
  vi.useRealTimers();
  document.body.innerHTML = '';
  delete document.body.dataset.ready;
  delete document.body.dataset.reveal;
});

function host(): HTMLElement {
  document.body.innerHTML = '<div id="app"></div>';
  return document.getElementById('app')!;
}

function pointer(type: string, el: Element, x: number, y: number): void {
  el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, bubbles: true }));
}

describe('opening.html', () => {
  it('draws a frozen sample once and marks the page ready', () => {
    const sample = findSample('universe-menu');
    open = createOpening({ host: host(), freeze: true, persist: false, seed: 1, built: sample?.build() ?? null, save: null, noise: false, house: async () => {} });
    open.start();
    expect(document.body.dataset.ready).toBe('1');
    expect(document.body.dataset.reveal).toContain('universe');
    expect(open.mode()).toBe('field');
  });

  it('grows structure while the pointer is held and reveals LOOSE', () => {
    vi.useFakeTimers();
    open = createOpening({ host: host(), freeze: false, persist: false, seed: 1, built: null, save: null, noise: false, house: async () => {} });
    open.start();
    const c = open.canvas;
    pointer('pointerdown', c, window.innerWidth / 2, window.innerHeight / 2);
    for (let k = 0; k < 90; k++) vi.advanceTimersByTime(17);
    pointer('pointerup', c, window.innerWidth / 2, window.innerHeight / 2);
    expect(document.body.dataset.reveal).toMatch(/loose/);
  });

  it('plants seeds inside the universe, then hands off to the house', async () => {
    vi.useFakeTimers();
    const house = vi.fn(async () => {});
    const sample = findSample('empty-universe');
    open = createOpening({ host: host(), freeze: false, persist: false, seed: 1, built: sample?.build() ?? null, save: null, noise: false, house });
    open.start();
    expect(open.stage()).toBe('universe');
    const c = open.canvas;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2 + 12;
    for (const dx of [-30, 0, 30]) {
      pointer('pointerdown', c, cx + dx, cy);
      pointer('pointerup', c, cx + dx, cy);
      vi.advanceTimersByTime(100);
    }
    for (let k = 0; k < 120; k++) vi.advanceTimersByTime(17);
    expect(house).toHaveBeenCalledTimes(1);
    await vi.runOnlyPendingTimersAsync();
    expect(open.stage()).toBe('garden');
  });
});
