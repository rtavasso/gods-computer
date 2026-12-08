// The phone in the bird game's hand: a home screen with Avian and, once it
// has installed itself, Perchance. It opens on Avian; the home bar (a tap,
// or a swipe up from the bottom edge) goes home; icons open their apps; taps
// reach the app in front and their actions come out per app; bets that
// settle elsewhere arrive as banners; raised as a camera it takes no input.
// Nothing it draws spills out of its box, and no part of it (or its apps)
// uses a native browser control.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { HitTarget } from '../../src/birds/avian/app.ts';
import type { AvianModel, ImageSource } from '../../src/birds/avian/model.ts';
import { sample } from '../../src/birds/avian/samples.ts';
import type { PerchanceAction, PerchanceModel } from '../../src/birds/contract.ts';
import { perchanceSample, type PerchanceSampleName } from '../../src/birds/perchance/samples.ts';
import { GESTURE_H, H, W, homeKey, homeLayout, nextClose, popScale, skyAt } from '../../src/birds/phone/home.ts';
import { createPhoneOs, type PhoneOsFull } from '../../src/birds/phone/os.ts';

// ---------------------------------------------------------------- stubs

interface Drawn {
  text: string;
  x: number;
  maxW: number | undefined;
  font: string;
  align: string;
}

function sizeOf(font: string): number {
  const m = /([\d.]+)px/.exec(font);
  return m ? Number(m[1]) : 10;
}

const measure = (t: string, font: string): number => t.length * sizeOf(font) * 0.55;

function stubCanvas(sink: Drawn[]): HTMLCanvasElement {
  const state: Record<string | symbol, unknown> = { font: '10px sans-serif', textAlign: 'start' };
  const noop = (): void => {};
  const gradient = { addColorStop: noop };
  const ctx = new Proxy(state, {
    get(target, prop) {
      if (prop === 'measureText') return (t: string) => ({ width: measure(t, String(target.font)) });
      if (prop === 'fillText') {
        return (t: string, x: number, _y: number, maxW?: number) => void sink.push({ text: String(t), x, maxW, font: String(target.font), align: String(target.textAlign) });
      }
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createPattern') return () => gradient;
      if (prop in target) return target[prop];
      return noop;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
  return { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

const stubImage = { width: 64, height: 48 } as unknown as CanvasImageSource;
const images: ImageSource = { photo: () => stubImage, generated: () => stubImage, species: () => stubImage };

interface Rig {
  os: PhoneOsFull;
  avian: AvianModel;
  perchance: PerchanceModel;
  /** Text the home screen drew (its own canvas). */
  home: Drawn[];
  step(n?: number): boolean;
  settle(): void;
  tap(id: string): void;
  find(id: string): HitTarget | undefined;
  ids(): string[];
  swipeUp(dy: number): void;
  set(m: Partial<PerchanceModel>): void;
}

async function rig(name: PerchanceSampleName = 'live'): Promise<Rig> {
  const clock = { t: 1000 };
  // The phone makes its canvases in order: the screen, the home screen, the wallpaper, Avian, Perchance.
  const sinks: Drawn[][] = [];
  const os = createPhoneOs({
    images,
    clock: () => clock.t,
    makeCanvas: () => {
      const s: Drawn[] = [];
      sinks.push(s);
      return stubCanvas(s);
    },
  });
  await new Promise((r) => setTimeout(r, 0));
  const avian = sample('mid');
  const perchance = perchanceSample(name);
  avian.timeOfDay = perchance.timeOfDay;
  avian.day = perchance.day;
  const r: Rig = {
    os,
    avian,
    perchance,
    home: sinks[1] as Drawn[],
    step(n = 1) {
      let drew = false;
      for (let i = 0; i < n; i++) {
        clock.t += 1000 / 60;
        if (os.update({ avian: r.avian, perchance: r.perchance }, 1 / 60)) drew = true;
      }
      return drew;
    },
    settle() {
      r.step(45);
    },
    find: (id) => os.hitTargets().find((h) => h.id === id),
    ids: () => os.hitTargets().map((h) => h.id),
    tap(id) {
      const h = r.find(id);
      if (!h) throw new Error(`no tap target ${id}; have ${r.ids().join(', ')}`);
      const x = h.x + h.w / 2;
      const y = h.y + h.h / 2;
      os.pointerDown(x, y);
      clock.t += 60;
      os.pointerUp(x, y);
      r.settle();
    },
    swipeUp(dy) {
      const x = W / 2;
      os.pointerDown(x, H - 6);
      const steps = 8;
      for (let i = 1; i <= steps; i++) {
        clock.t += 16;
        os.pointerMove(x, H - 6 - (dy * i) / steps);
        r.step(1);
      }
      clock.t += 16;
      os.pointerUp(x, H - 6 - dy);
      r.settle();
    },
    set(m) {
      r.perchance = { ...r.perchance, ...m, rev: r.perchance.rev + 1 };
      r.step(2);
    },
  };
  r.step(3);
  return r;
}

function bets(acts: PerchanceAction[]): Extract<PerchanceAction, { kind: 'bet' }>[] {
  return acts.filter((a): a is Extract<PerchanceAction, { kind: 'bet' }> => a.kind === 'bet');
}

// ---------------------------------------------------------------- the home screen's parts

describe('Phone home screen', () => {
  it('lays out Avian always, Perchance once installed', () => {
    expect(homeLayout(false).map((t) => t.id)).toEqual(['widget:avian', 'avian']);
    expect(homeLayout(true).map((t) => t.id)).toEqual(['widget:avian', 'widget:perchance', 'avian', 'perchance']);
    for (const t of homeLayout(true)) {
      expect(t.rect.x).toBeGreaterThanOrEqual(0);
      expect(t.rect.x + t.rect.w).toBeLessThanOrEqual(W);
      expect(t.rect.y + t.rect.h).toBeLessThan(H - GESTURE_H);
    }
  });

  it('finds the next market to close, never on your own cam', () => {
    const m = perchanceSample('fresh');
    expect(nextClose(m)?.left).toBe(48);
    expect(nextClose(m)?.cams).toBe(4);
    expect(nextClose(perchanceSample('evening'))).toBeNull();
  });

  it('redraws only when something it shows changes', () => {
    const v = { timeOfDay: 9 * 3600, day: 9, installed: true, avian: sample('mid'), perchance: perchanceSample('live'), pressed: null, pop: 1, fresh: false };
    const k = homeKey(v);
    expect(homeKey({ ...v, timeOfDay: v.timeOfDay + 20 })).toBe(k);
    expect(homeKey({ ...v, timeOfDay: v.timeOfDay + 60 })).not.toBe(k);
    expect(homeKey({ ...v, pressed: 'avian' })).not.toBe(k);
    expect(homeKey({ ...v, perchance: { ...v.perchance, unread: 3 } })).not.toBe(k);
  });

  it('has a sky for every hour and an icon pop that settles at full size', () => {
    for (let h = 0; h <= 24; h += 0.5) {
      const s = skyAt(h);
      for (const c of [...s.top, ...s.low]) expect(Number.isFinite(c)).toBe(true);
    }
    expect(popScale(0)).toBe(0);
    expect(popScale(1)).toBe(1);
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map(popScale))).toBeGreaterThan(1);
  });
});

// ---------------------------------------------------------------- the phone

describe('Phone', () => {
  it('opens on Avian, with its taps under avian: and the home bar', async () => {
    const r = await rig();
    expect(r.os.app).toBe('avian');
    const ids = r.ids();
    expect(ids.some((id) => id.startsWith('avian:tab:'))).toBe(true);
    expect(ids).toContain('home:bar');
    expect(ids.every((id) => id.startsWith('avian:') || id.startsWith('home:'))).toBe(true);
    // No app target reaches into the home bar's strip.
    for (const h of r.os.hitTargets()) if (h.id !== 'home:bar') expect(h.y + h.h).toBeLessThanOrEqual(H - GESTURE_H + 0.01);
  });

  it('goes home from the bar, then opens Perchance from its icon', async () => {
    const r = await rig();
    r.tap('home:bar');
    expect(r.os.app).toBe('home');
    expect(r.ids()).toEqual(expect.arrayContaining(['home:avian', 'home:perchance', 'home:widget:avian', 'home:widget:perchance']));
    expect(r.ids()).not.toContain('home:bar');
    r.tap('home:perchance');
    expect(r.os.app).toBe('perchance');
    expect(r.ids().some((id) => id.startsWith('perchance:cam:'))).toBe(true);
    expect(r.ids()).toContain('perchance:tab:bets');
  });

  it('goes home with a swipe up from the bottom edge, and stays put on a short one', async () => {
    const r = await rig();
    r.swipeUp(24);
    expect(r.os.app).toBe('avian');
    r.swipeUp(220);
    expect(r.os.app).toBe('home');
    r.tap('home:avian');
    expect(r.os.app).toBe('avian');
  });

  it("passes a tap in the bottom strip away from the bar to the app's tab bar", async () => {
    const r = await rig();
    r.os.avian.open('profile');
    r.step(3);
    expect(r.os.avian.tab).toBe('profile');
    r.os.pointerDown(30, H - 8);
    r.os.pointerUp(30, H - 8);
    r.settle();
    expect(r.os.app).toBe('avian');
    expect(r.os.avian.tab).toBe('home');
  });

  it('places a bet through the phone and hands it out under perchance', async () => {
    const r = await rig('fresh');
    r.tap('home:bar');
    r.tap('home:perchance');
    r.tap('perchance:cam:library');
    r.tap('perchance:out:library-d6-first:goldfinch');
    r.tap('perchance:stake:100');
    r.os.takeActions();
    r.tap('perchance:slip:place');
    const acts = r.os.takeActions();
    expect(bets(acts.perchance)).toEqual([{ kind: 'bet', marketId: 'library-d6-first', outcomeId: 'goldfinch', stake: 100 }]);
    expect(acts.avian).toEqual([]);
  });

  it('keeps Avian’s badges while you’re on the home screen (it only reads them when open)', async () => {
    const r = await rig();
    r.avian.unread.home = 2;
    r.avian.rev++;
    r.tap('home:bar');
    r.os.takeActions();
    r.step(30);
    expect(r.os.takeActions().avian.filter((a) => a.kind === 'markRead')).toEqual([]);
    r.tap('home:avian');
    expect(r.os.takeActions().avian.some((a) => a.kind === 'markRead')).toBe(true);
  });

  it('has no Perchance before it installs itself, then pops it in with a banner', async () => {
    const r = await rig('uninstalled');
    r.os.open('perchance');
    r.step(2);
    expect(r.os.app).toBe('avian');
    r.tap('home:bar');
    expect(r.ids()).not.toContain('home:perchance');
    r.set({ ...perchanceSample('fresh'), installed: true });
    r.step(2);
    expect(r.os.banner?.head).toMatch(/Perchance/);
    r.settle();
    expect(r.ids()).toContain('home:perchance');
    r.tap('home:perchance');
    expect(r.os.app).toBe('perchance');
  });

  it('jumps straight to a screen for a sample, with no install banner from the jump', async () => {
    const r = await rig('uninstalled');
    r.os.show!('perchance');
    r.set({ ...perchanceSample('fresh'), installed: true });
    r.step(2);
    expect(r.os.app).toBe('perchance');
    expect(r.os.banner).toBeNull();
  });

  it('shows a bet that settled while you were in Avian as a banner that opens My bets', async () => {
    const r = await rig('live');
    expect(r.os.app).toBe('avian');
    r.set({ bets: r.perchance.bets.map((b) => (b.id === 'b9-3' ? { ...b, state: 'won' as const, payout: 550 } : b)), money: r.perchance.money + 550 });
    r.step(5);
    expect(r.os.banner?.head ?? '').toContain('$550');
    r.tap('home:banner');
    expect(r.os.app).toBe('perchance');
    expect(r.os.perchance.tab).toBe('bets');
  });

  it('takes no input and draws nothing while raised as a camera', async () => {
    const r = await rig();
    r.os.setActive(false);
    expect(r.ids()).toEqual([]);
    r.os.pointerDown(W / 2, H - 6);
    r.os.pointerUp(W / 2, H - 6);
    expect(r.step(10)).toBe(false);
    expect(r.os.app).toBe('avian');
    r.os.setActive(true);
    expect(r.step(2)).toBe(true);
    expect(r.ids()).toContain('home:bar');
  });

  it('redraws only when something changed', async () => {
    const r = await rig();
    r.step(60);
    expect(r.step(30)).toBe(false);
    r.avian.followers += 10;
    r.avian.rev++;
    expect(r.step(1)).toBe(true);
  });

  it('opens the screen asked for (dev URLs, samples)', async () => {
    const r = await rig();
    r.os.open('home');
    r.step(2);
    expect(r.os.app).toBe('home');
    r.os.open('perchance');
    r.step(2);
    expect(r.os.app).toBe('perchance');
    r.os.open('avian');
    r.step(2);
    expect(r.os.app).toBe('avian');
  });

  it('keeps every string on the home screen inside its box', async () => {
    for (const name of ['fresh', 'live', 'broke', 'evening', 'uninstalled'] as const) {
      const r = await rig(name);
      r.home.length = 0;
      r.tap('home:bar');
      expect(r.home.length, name).toBeGreaterThan(0);
      for (const d of r.home) {
        expect(d.maxW, `${name}: "${d.text}"`).toBeDefined();
        const maxW = d.maxW as number;
        expect(measure(d.text, d.font), `${name}: "${d.text}"`).toBeLessThanOrEqual(maxW + 0.5);
        const x0 = d.align === 'center' ? d.x - maxW / 2 : d.align === 'right' ? d.x - maxW : d.x;
        expect(x0, `${name}: "${d.text}"`).toBeGreaterThanOrEqual(-0.5);
        expect(x0 + maxW, `${name}: "${d.text}"`).toBeLessThanOrEqual(W + 0.5);
      }
    }
  });
});

// ---------------------------------------------------------------- no native controls

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (/\.(ts|svelte|css|html)$/.test(f)) out.push(p);
  }
  return out;
}

describe('Phone controls', () => {
  it('draws every control itself: no native inputs, buttons, selects or editable text anywhere on the phone', () => {
    const files = ['src/birds/phone', 'src/birds/perchance', 'src/birds/avian'].flatMap((d) => sources(join(process.cwd(), d)));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/createElement\(\s*['"`](input|button|select|textarea|option|form|label|details|dialog)['"`]/);
      expect(src, f).not.toMatch(/<(input|button|select|textarea)\b/);
      expect(src, f).not.toMatch(/contenteditable/i);
      // Only canvases are made.
      for (const m of src.matchAll(/createElement\(\s*['"`](\w+)['"`]/g)) expect(m[1], f).toBe('canvas');
    }
  });
});
