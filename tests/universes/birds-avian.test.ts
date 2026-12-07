// Avian, the phone app of the bird game: formatting, content generators,
// scroll physics, text layout, and that every AvianAction comes out of the
// right taps. There is no canvas in node, so the app draws into a stub
// context that measures text by character count.

import { describe, expect, it } from 'vitest';
import { createAvianApp, type AvianApp, type HitTarget } from '../../src/birds/avian/app.ts';
import {
  BRANDS, avatarFor, brandByName, captionSuggestions, commentsFor, composeCaption, dealAsk, hashtagsFor, makeFeedPost, makeUser,
} from '../../src/birds/avian/content.ts';
import { ago, clock12, compact, countdown, grouped, money, signed } from '../../src/birds/avian/format.ts';
import type { AvianAction, AvianModel, ImageSource } from '../../src/birds/avian/model.ts';
import { SAMPLE_NAMES, sample } from '../../src/birds/avian/samples.ts';
import { Scroller, rubber, unrubber } from '../../src/birds/avian/scroll.ts';
import { TextKit } from '../../src/birds/avian/text.ts';
import { CONTENT_BOTTOM, H, STATUS_H, W } from '../../src/birds/avian/theme.ts';
import { SPECIES } from '../../src/birds/species.ts';

// ---------------------------------------------------------------- stubs

function sizeOf(font: string): number {
  const m = /([\d.]+)px/.exec(font);
  return m ? Number(m[1]) : 10;
}

/** A 2D context that does nothing but remember properties and measure text by length. */
function stubContext(): CanvasRenderingContext2D {
  const state: Record<string | symbol, unknown> = { font: '10px sans-serif' };
  const noop = (): void => {};
  const gradient = { addColorStop: noop };
  return new Proxy(state, {
    get(target, prop) {
      if (prop === 'measureText') return (t: string) => ({ width: t.length * sizeOf(String(target.font)) * 0.55 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createPattern') return () => gradient;
      if (prop in target) return target[prop];
      return noop;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function stubCanvas(): HTMLCanvasElement {
  const ctx = stubContext();
  return { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

const noImages: ImageSource = { photo: () => null, generated: () => null, species: () => null };
/** Every drawing is ready: a bare object the stub context happily "draws". */
const stubImage = { width: 64, height: 48 } as unknown as CanvasImageSource;
const readyImages: ImageSource = { photo: () => stubImage, generated: () => stubImage, species: () => stubImage };

interface Rig {
  app: AvianApp;
  model: AvianModel;
  clock: { t: number };
  step(n?: number, dt?: number): void;
  tap(id: string): void;
  find(id: string): HitTarget | undefined;
  ids(): string[];
}

async function rig(name: (typeof SAMPLE_NAMES)[number] = 'mid', images: ImageSource = readyImages): Promise<Rig> {
  const clock = { t: 1000 };
  const app = createAvianApp({ images, canvas: stubCanvas(), clock: () => clock.t });
  const model = sample(name);
  await new Promise((r) => setTimeout(r, 0));
  const r: Rig = {
    app,
    model,
    clock,
    step(n = 1, dt = 1 / 60) {
      for (let i = 0; i < n; i++) {
        clock.t += dt * 1000;
        app.update(model, dt);
      }
    },
    find(id) {
      return app.hitTargets().find((h) => h.id === id);
    },
    ids() {
      return app.hitTargets().map((h) => h.id);
    },
    tap(id) {
      const h = r.find(id);
      if (!h) throw new Error(`no tap target ${id}; have ${r.ids().join(', ')}`);
      const x = h.x + h.w / 2;
      const y = h.y + h.h / 2;
      app.pointerDown(x, y);
      clock.t += 60;
      app.pointerUp(x, y);
      r.step(2);
    },
  };
  r.step(2);
  return r;
}

/** Scroll until a target is on screen, then let the list come to rest. */
function scrollTo(r: Rig, id: string | ((id: string) => boolean)): void {
  const found = (): boolean => (typeof id === 'string' ? !!r.find(id) : r.ids().some(id));
  for (let i = 0; i < 40 && !found(); i++) {
    r.app.wheel(300);
    r.step(30);
  }
  r.step(90);
}

// ---------------------------------------------------------------- format

describe('Avian number formatting', () => {
  it('shortens counts like a social app, truncating', () => {
    expect(compact(0)).toBe('0');
    expect(compact(999)).toBe('999');
    expect(compact(1000)).toBe('1k');
    expect(compact(1234)).toBe('1.2k');
    expect(compact(1299)).toBe('1.2k');
    expect(compact(34567)).toBe('34.5k');
    expect(compact(99999)).toBe('99.9k');
    expect(compact(180400)).toBe('180k');
    expect(compact(999999)).toBe('999k');
    expect(compact(1_250_000)).toBe('1.2M');
    expect(compact(12.7)).toBe('12');
  });
  it('writes money with separators', () => {
    expect(money(0)).toBe('$0');
    expect(money(1250)).toBe('$1,250');
    expect(money(48210)).toBe('$48,210');
    expect(money(2_500_000)).toBe('$2.5M');
    expect(grouped(1234567)).toBe('1,234,567');
    expect(signed(34)).toBe('+34');
    expect(signed(1500)).toBe('+1.5k');
  });
  it('formats countdowns, ages and the clock', () => {
    expect(countdown(245)).toBe('4:05');
    expect(countdown(244.2)).toBe('4:05');
    expect(countdown(-3)).toBe('0:00');
    expect(countdown(3725)).toBe('1:02:05');
    expect(ago(3)).toBe('now');
    expect(ago(42)).toBe('42s');
    expect(ago(600)).toBe('10m');
    expect(ago(7300)).toBe('2h');
    expect(ago(86400 * 3)).toBe('3d');
    expect(clock12(0)).toBe('12:00');
    expect(clock12(27000)).toBe('7:30');
    expect(clock12(13 * 3600 + 5 * 60)).toBe('1:05');
  });
});

// ---------------------------------------------------------------- content

const EMOJI = /\p{Extended_Pictographic}/u;

describe('Avian content', () => {
  it('makes the same people from the same seed, and different people from others', () => {
    expect(makeUser(5)).toEqual(makeUser(5));
    const handles = new Set(Array.from({ length: 200 }, (_, i) => makeUser(i).handle));
    expect(handles.size).toBeGreaterThan(180);
    for (let i = 0; i < 200; i++) {
      const u = makeUser(i);
      expect(u.handle).toMatch(/^@[a-z0-9._]+$/);
      expect(u.name).toMatch(/^\S+ \S+$/);
    }
  });
  it('draws the same avatar for the same handle', () => {
    expect(avatarFor('@quiet.wren')).toEqual(avatarFor('@quiet.wren'));
    const motifs = new Set(Array.from({ length: 100 }, (_, i) => avatarFor(`@u${i}`).motif));
    expect(motifs.size).toBeGreaterThan(5);
  });
  it('suggests captions and hashtags that fit the photo', () => {
    const lifer = { speciesId: 'cardinal', stars: 5 as const, tags: ['HAND-FED', 'LIFER'], lifer: true };
    const a = captionSuggestions(lifer, 42);
    expect(a).toEqual(captionSuggestions(lifer, 42));
    expect(a.captions.length).toBeGreaterThanOrEqual(3);
    expect(new Set(a.captions).size).toBe(a.captions.length);
    expect(a.captions[0]).toContain('Northern Cardinal');
    expect(a.hashtags).toContain('#NorthernCardinal');
    expect(a.hashtags).toContain('#lifer');
    expect(a.hashtags).toContain('#handfed');
    for (const i of a.preselected) expect(a.hashtags[i]).toBeDefined();
    const leaves = captionSuggestions({ speciesId: null, stars: 0, tags: [], lifer: false }, 1);
    expect(leaves.hashtags).toContain('#leaves');
    expect(composeCaption('Hello.', ['#a', '#b'])).toBe('Hello. #a #b');
  });
  it('writes excited comments for a hand-fed lifer and puzzled ones for leaves', () => {
    const c = commentsFor({ speciesId: 'great-tit', stars: 5, tags: ['HAND-FED'], lifer: true }, 9, 3);
    expect(c).toHaveLength(3);
    expect(c).toEqual(commentsFor({ speciesId: 'great-tit', stars: 5, tags: ['HAND-FED'], lifer: true }, 9, 3));
    const leaves = commentsFor({ speciesId: null, stars: 0, tags: [], lifer: false }, 3, 2);
    expect(leaves.every((x) => /branch|leaves|bird/i.test(x.text))).toBe(true);
  });
  it('uses no emoji and leaves no template holes, across every species and moment', () => {
    const tagsets = [[], ['HAND-FED'], ['WINGS OPEN'], ['IN FLIGHT'], ['MOTION CAM'], ['DUO'], ['HAND-FED', 'LIFER']];
    for (const sp of [...SPECIES.map((s) => s.id), null]) {
      for (const tags of tagsets) {
        for (let seed = 0; seed < 6; seed++) {
          const m = { speciesId: sp, stars: seed % 6, tags, lifer: tags.includes('LIFER') };
          const kit = captionSuggestions(m, seed);
          const all = [...kit.captions, ...kit.hashtags, ...commentsFor(m, seed, 3).map((c) => c.text + c.handle), ...hashtagsFor(m, seed)];
          for (const s of all) {
            expect(s).not.toMatch(EMOJI);
            expect(s).not.toMatch(/[{}]/);
          }
        }
      }
    }
    for (let i = 0; i < 60; i++) {
      const p = makeFeedPost(i, 1000);
      expect(p).toEqual(makeFeedPost(i, 1000));
      expect(p.mine).toBe(false);
      expect(p.caption).not.toMatch(EMOJI);
      expect(p.postedAt).toBeLessThan(1000);
    }
  });
  it('has invented brands with a style, and stable styles for unknown names', () => {
    expect(BRANDS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(BRANDS.map((b) => b.name)).size).toBe(BRANDS.length);
    expect(brandByName('Owlglass Optics').motif).toBe('lens');
    expect(brandByName('Some New Co')).toEqual(brandByName('Some New Co'));
    expect(dealAsk('species', 'bluebird')).toBe('Post a photo of an Eastern Bluebird');
    expect(dealAsk('species', 'cardinal')).toBe('Post a photo of a Northern Cardinal');
    expect(dealAsk('seed', undefined, 'nyjer')).toContain('Nyjer');
  });
});

// ---------------------------------------------------------------- scrolling

describe('Avian scroll physics', () => {
  function scroller(content = 3000, view = 600): Scroller {
    const s = new Scroller();
    s.setBounds(content, view);
    return s;
  }
  function run(s: Scroller, seconds: number): void {
    for (let t = 0; t < seconds; t += 1 / 60) s.step(1 / 60);
  }

  it('follows a drag and flings with momentum that dies away', () => {
    const s = scroller();
    s.touchStart(500, 0);
    for (let i = 1; i <= 10; i++) s.touchMove(500 - i * 20, i * 16);
    expect(s.pos).toBeCloseTo(200, 5);
    s.touchEnd(160);
    expect(s.vel).toBeGreaterThan(800);
    const before = s.pos;
    run(s, 0.3);
    expect(s.pos).toBeGreaterThan(before + 100);
    run(s, 4);
    expect(s.vel).toBe(0);
    expect(s.moving).toBe(false);
  });
  it('rubber-bands past the top and springs back', () => {
    const s = scroller();
    s.touchStart(100, 0);
    s.touchMove(400, 100);
    expect(s.pos).toBeLessThan(0);
    expect(-s.pos).toBeLessThan(300);
    expect(-s.pos).toBeCloseTo(rubber(300, 600), 5);
    s.touchMove(400, 300);
    s.touchEnd(400);
    run(s, 1);
    expect(s.pos).toBe(0);
  });
  it('bounces off the bottom after a hard fling and settles on the edge', () => {
    const s = scroller(1000, 600);
    s.pos = 300;
    s.touchStart(500, 0);
    s.touchMove(300, 40);
    s.touchEnd(45);
    let maxOver = 0;
    for (let t = 0; t < 3; t += 1 / 60) {
      s.step(1 / 60);
      maxOver = Math.max(maxOver, s.pos - s.max);
    }
    expect(maxOver).toBeGreaterThan(0);
    expect(maxOver).toBeLessThan(140);
    expect(s.pos).toBe(400);
  });
  it('stops on a touch while moving fast (a catch, not a tap)', () => {
    const s = scroller();
    s.vel = 1500;
    expect(s.touchStart(300, 0)).toBe(true);
    expect(s.vel).toBe(0);
    expect(scroller().touchStart(300, 0)).toBe(false);
  });
  it('a finger that stops before lifting does not fling', () => {
    const s = scroller();
    s.touchStart(500, 0);
    s.touchMove(300, 50);
    s.touchMove(300, 300);
    s.touchEnd(400);
    expect(s.vel).toBe(0);
  });
  it('wheel scrolling glides and stays in range', () => {
    const s = scroller(1000, 600);
    s.wheel(150);
    run(s, 0.6);
    expect(s.pos).toBe(150);
    s.wheel(5000);
    run(s, 1);
    expect(s.pos).toBe(400);
    s.wheel(-9000);
    run(s, 1);
    expect(s.pos).toBe(0);
  });
  it('rubber and unrubber are inverses', () => {
    for (const x of [1, 10, 100, 400]) expect(unrubber(rubber(x, 600), 600)).toBeCloseTo(x, 6);
  });
});

// ---------------------------------------------------------------- text

describe('Avian text layout', () => {
  const kit = new TextKit({ font: '', measureText: (t: string) => ({ width: t.length * 7 }) });
  it('wraps words within the width and ellipsizes the last line', () => {
    const lines = kit.wrap('one two three four five six seven eight nine ten', '14px x', 70);
    for (const l of lines) expect(l.length * 7).toBeLessThanOrEqual(70);
    expect(lines.join(' ')).toBe('one two three four five six seven eight nine ten');
    const two = kit.wrap('one two three four five six seven eight nine ten', '14px x', 70, 2);
    expect(two).toHaveLength(2);
    expect(two[1]?.endsWith('…')).toBe(true);
    expect(kit.ellipsize('a very long name indeed', '14px x', 70)).toMatch(/…$/);
    expect(kit.ellipsize('short', '14px x', 70)).toBe('short');
  });
  it('wraps styled runs and keeps each word in its style', () => {
    const lines = kit.wrapRich(
      [
        { text: 'handle ', font: 'b', color: 'k' },
        { text: 'a caption with #tags in it', font: 'r', color: 'k' },
      ],
      100,
    );
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[0]?.[0]).toMatchObject({ text: 'handle', font: 'b', x: 0 });
    for (const line of lines) for (const r of line) expect(r.x + r.text.length * 7).toBeLessThanOrEqual(100 + 1e-9);
  });
});

// ---------------------------------------------------------------- the app

describe('Avian app', () => {
  it('draws at the requested scale and only redraws when something changed', async () => {
    const r = await rig('mid');
    expect(r.app.canvas.width).toBe(W * 2);
    expect(r.app.canvas.height).toBe(H * 2);
    r.step(120);
    // The live post pulses for 90 s after posting; move past it.
    r.model.now += 200;
    r.model.rev++;
    r.step(200);
    expect(r.app.update(r.model, 1 / 60)).toBe(false);
    r.model.rev++;
    expect(r.app.update(r.model, 1 / 60)).toBe(true);
  });

  it('keeps redrawing, more slowly over time, while drawings are still missing', async () => {
    const r = await rig('mid', noImages);
    r.model.now += 200;
    r.model.rev++;
    r.step(30);
    let early = 0;
    for (let i = 0; i < 60; i++) if (r.app.update(r.model, 1 / 60)) early++;
    r.step(600);
    let late = 0;
    for (let i = 0; i < 60; i++) if (r.app.update(r.model, 1 / 60)) late++;
    expect(early).toBeGreaterThanOrEqual(5);
    expect(late).toBeGreaterThanOrEqual(1);
    expect(late).toBeLessThan(early);
  });

  it('switches tabs from the tab bar', async () => {
    const r = await rig('mid');
    for (const t of ['shop', 'post', 'deals', 'profile', 'home'] as const) {
      r.tap(`tab:${t}`);
      expect(r.app.tab).toBe(t);
    }
  });

  it('accepts and declines deals', async () => {
    const r = await rig('mid');
    r.tap('tab:deals');
    r.app.takeActions();
    r.tap('accept:d7');
    expect(r.app.takeActions()).toEqual([{ kind: 'deal', dealId: 'd7', accept: true }]);
    r.tap('decline:d7');
    expect(r.app.takeActions()).toEqual([{ kind: 'deal', dealId: 'd7', accept: false }]);
  });

  it('marks a tab read once when the player looks at it', async () => {
    const r = await rig('mid');
    r.app.takeActions();
    r.tap('tab:deals');
    const a = r.app.takeActions();
    expect(a.filter((x) => x.kind === 'markRead')).toEqual([{ kind: 'markRead', tab: 'deals' }]);
    r.step(10);
    expect(r.app.takeActions()).toEqual([]);
  });

  it('posts a photo with the chosen caption and hashtags', async () => {
    const r = await rig('mid');
    r.tap('tab:post');
    r.tap('roll:ph-14');
    r.step(30);
    expect(r.ids()).toContain('share');
    scrollTo(r, 'caption:1');
    r.tap('caption:1');
    scrollTo(r, 'tag:0');
    r.tap('tag:0');
    r.tap('share');
    const posts = r.app.takeActions().filter((a): a is Extract<AvianAction, { kind: 'post' }> => a.kind === 'post');
    expect(posts).toHaveLength(1);
    const p = posts[0] as Extract<AvianAction, { kind: 'post' }>;
    expect(p.photoId).toBe('ph-14');
    const photo = r.model.roll.find((x) => x.id === 'ph-14');
    const kit = captionSuggestions({ speciesId: photo?.speciesId ?? null, stars: photo?.stars ?? 0, tags: photo?.tags ?? [], lifer: true }, hashOf('ph-14'));
    // Caption 1 with the default hashtags minus the first.
    const tags = kit.hashtags.filter((_, i) => kit.preselected.includes(i) && i !== 0);
    expect(p.caption).toBe(composeCaption(kit.captions[1] ?? '', tags));
    expect(r.app.tab).toBe('home');
  });

  it("doesn't share a photo that is already posted", async () => {
    const r = await rig('mid');
    r.tap('tab:post');
    scrollTo(r, 'roll:ph-1');
    r.tap('roll:ph-1');
    r.step(30);
    r.tap('share');
    expect(r.app.takeActions().filter((a) => a.kind === 'post')).toEqual([]);
  });

  it('deletes a photo from the roll after asking', async () => {
    const r = await rig('mid');
    r.tap('tab:post');
    r.tap('roll:ph-13');
    r.step(30);
    r.tap('delete');
    r.step(30);
    expect(r.app.takeActions().filter((a) => a.kind === 'deletePhotoFromRoll')).toEqual([]);
    r.tap('delete:confirm');
    expect(r.app.takeActions()).toContainEqual({ kind: 'deletePhotoFromRoll', photoId: 'ph-13' });
  });

  it('switches the seed in hand, buys bags, and buys items with a confirming second tap', async () => {
    const r = await rig('mid');
    r.tap('tab:shop');
    r.app.takeActions();
    r.tap('seed:sunflower');
    expect(r.app.takeActions()).toEqual([{ kind: 'equipSeed', seed: 'sunflower' }]);
    // Locked seeds and the seed already in hand don't send anything.
    r.tap('seed:golden');
    r.tap('seed:nyjer');
    expect(r.app.takeActions()).toEqual([]);
    r.tap('bag:nyjer');
    expect(r.app.takeActions()).toEqual([{ kind: 'buyBag', seed: 'nyjer' }]);
    scrollTo(r, 'buy:burst');
    r.tap('buy:burst');
    expect(r.app.takeActions()).toEqual([]);
    r.tap('buy:burst');
    expect(r.app.takeActions()).toEqual([{ kind: 'buy', itemId: 'burst' }]);
    // Too dear: nothing.
    scrollTo(r, 'buy:birdhouse');
    r.tap('buy:birdhouse');
    r.tap('buy:birdhouse');
    expect(r.app.takeActions()).toEqual([]);
  });

  it('unlocks a seed with two taps', async () => {
    const r = await rig('early');
    r.model.money = 500;
    for (const it of r.model.shop) it.affordable = r.model.money >= it.price;
    r.model.rev++;
    r.tap('tab:shop');
    r.app.takeActions();
    r.tap('buy:sunflower');
    r.tap('buy:sunflower');
    expect(r.app.takeActions()).toEqual([{ kind: 'buy', itemId: 'sunflower' }]);
  });

  it('a drag is not a tap, and scrolling moves the targets', async () => {
    const r = await rig('mid');
    r.tap('tab:deals');
    r.app.takeActions();
    const h = r.find('accept:d7') as HitTarget;
    r.app.pointerDown(h.x + 10, h.y + 10);
    r.clock.t += 16;
    r.app.pointerMove(h.x + 10, h.y - 30);
    r.clock.t += 16;
    r.app.pointerUp(h.x + 10, h.y - 30);
    r.step(60);
    expect(r.app.takeActions()).toEqual([]);
    const after = r.find('accept:d7');
    expect(after?.y ?? -1).toBeLessThan(h.y);
    r.app.wheel(200);
    r.step(60);
    const moved = r.find('decline:d7');
    if (moved) expect(moved.y).toBeLessThan(h.y - 100);
  });

  it('ignores input while the phone is raised as a camera', async () => {
    const r = await rig('mid');
    r.tap('tab:deals');
    r.app.takeActions();
    const h = r.find('accept:d7') as HitTarget;
    r.app.setActive(false);
    expect(r.app.update(r.model, 1 / 60)).toBe(false);
    r.app.pointerDown(h.x + 5, h.y + 5);
    r.app.pointerUp(h.x + 5, h.y + 5);
    expect(r.app.takeActions()).toEqual([]);
    r.app.setActive(true);
    expect(r.app.update(r.model, 1 / 60)).toBe(true);
  });

  it('likes other posts by double tap without telling the game', async () => {
    const r = await rig('mid');
    r.app.takeActions();
    scrollTo(r, (id) => id.startsWith('photo:feed-'));
    const photoId = r.ids().find((id) => id.startsWith('photo:feed-'));
    expect(photoId).toBeDefined();
    r.tap(photoId as string);
    r.tap(photoId as string);
    expect(r.app.takeActions()).toEqual([]);
  });

  it('shows a banner for a new notification and opens its tab when tapped', async () => {
    const r = await rig('mid');
    r.step(10);
    r.model.notes = [...r.model.notes, { id: 'x1', at: r.model.now, kind: 'deal', text: 'Mossgate Feeders sent you an offer' }];
    r.model.rev++;
    r.step(40);
    r.app.pointerDown(W / 2, STATUS_H + 30);
    r.app.pointerUp(W / 2, STATUS_H + 30);
    r.step(2);
    expect(r.app.tab).toBe('deals');
  });

  it('opens the lifelist and a species page, and closes it from the scrim', async () => {
    const r = await rig('mid');
    r.app.open('lifelist');
    r.step(5);
    expect(r.ids()).toContain('life:house-sparrow');
    r.tap('life:house-sparrow');
    r.step(30);
    expect(r.ids()).toContain('sheet:close');
    r.app.pointerDown(W / 2, 30);
    r.app.pointerUp(W / 2, 30);
    r.step(30);
    expect(r.ids()).not.toContain('sheet:close');
  });

  it('every sample lays out on every tab without throwing', async () => {
    for (const name of SAMPLE_NAMES) {
      const r = await rig(name);
      for (const where of ['home', 'shop', 'post', 'deals', 'profile', 'lifelist', 'activity', 'compose'] as const) {
        r.app.open(where);
        r.step(3);
        for (const h of r.app.hitTargets()) {
          expect(h.w).toBeGreaterThan(0);
          expect(h.y + h.h).toBeGreaterThan(0);
          expect(h.y).toBeLessThan(H);
        }
        expect(r.app.hitTargets().filter((h) => h.id.startsWith('tab:')).every((h) => h.y === CONTENT_BOTTOM)).toBe(true);
      }
    }
  });
});

function hashOf(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
