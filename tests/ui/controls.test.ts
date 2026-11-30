// @vitest-environment happy-dom
// The shell's own controls (taste.md, 2026-11-30: no stock web controls).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import Stepper from '../../src/ui/controls/Stepper.svelte';
import Toggle from '../../src/ui/controls/Toggle.svelte';

let app: Record<string, unknown> | null = null;
afterEach(() => {
  if (app) unmount(app);
  app = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const readout = () => document.querySelector('output')!.textContent;

describe('Stepper', () => {
  it('steps within its range and reports each change', () => {
    const seen: number[] = [];
    app = mount(Stepper, {
      target: document.body,
      props: { label: 'TIME', value: 0.75, min: 0, max: 1, step: 0.25, onchange: (v: number) => seen.push(v) },
    });
    flushSync();
    button('Raise TIME').click();
    flushSync();
    expect(readout()).toBe('1');
    expect(button('Raise TIME').disabled).toBe(true);
    button('Lower TIME').click();
    button('Lower TIME').click();
    flushSync();
    expect(seen).toEqual([1, 0.75, 0.5]);
    expect(document.querySelector('[role="group"]')!.getAttribute('aria-label')).toBe('TIME');
  });

  it('keeps stepping while held, and the release adds no extra step', () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    app = mount(Stepper, {
      target: document.body,
      props: { label: 'Volume', value: 50, min: 0, max: 100, step: 5, format: (v: number) => `${v}%`, onchange: (v: number) => seen.push(v) },
    });
    flushSync();
    const up = button('Raise Volume');
    up.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    vi.advanceTimersByTime(400 + 60 * 3);
    up.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    up.click();
    flushSync();
    expect(seen).toEqual([55, 60, 65, 70]);
    expect(readout()).toBe('70%');
    up.click();
    flushSync();
    expect(readout()).toBe('75%');
  });
});

describe('Toggle', () => {
  it('says its state and flips on a press', () => {
    const seen: boolean[] = [];
    app = mount(Toggle, { target: document.body, props: { label: 'Mute', on: false, onchange: (v: boolean) => seen.push(v) } });
    flushSync();
    const b = document.querySelector('button')!;
    expect(b.getAttribute('aria-pressed')).toBe('false');
    b.click();
    flushSync();
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(seen).toEqual([true]);
  });
});
