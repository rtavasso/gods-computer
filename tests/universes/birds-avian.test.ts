// Avian, the phone app of the bird game: formatting, content generators,
// scroll physics, text layout, and that every AvianAction comes out of the
// right taps. There is no canvas in node, so the app draws into a stub
// context that measures text by character count.

import { describe, expect, it } from 'vitest';
import { createAvianApp, type AvianApp, type HitTarget } from '../../src/birds/avian/app.ts';
import {
  BRANDS, avatarFor, brandByName, captionSuggestions, commentsFor, composeCaption, dealAsk, hashString, hashtagsFor, makeFeedPost, makeUser, nameTag,
} from '../../src/birds/avian/content.ts';
import {
  ago, clock12, clockAmPm, compact, countdown, curlyQuotes, dayLabel, gameAgo, grouped, money, signed, takenLabel,
} from '../../src/birds/avian/format.ts';
import type { AvianAction, AvianModel, DealView, ImageSource, PhotoView } from '../../src/birds/avian/model.ts';
import {
  fatigueCopy, fatigueLevel, fitsDeal, isBirdName, mandatedCaption, mandatedLines, modInfo, roundChip, roundLine,
} from '../../src/birds/avian/sponsor.ts';
import { SAMPLE_NAMES, sample } from '../../src/birds/avian/samples.ts';
import { welcomeNext } from '../../src/birds/avian/home.ts';
import { REACH_SLOW, reachLine } from '../../src/birds/avian/profile.ts';
import { LOOK_IDS, drawBird, lookOf } from '../../src/birds/avian/fakeImages.ts';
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
function stubContext(sink?: string[]): CanvasRenderingContext2D {
  const state: Record<string | symbol, unknown> = { font: '10px sans-serif' };
  const noop = (): void => {};
  const gradient = { addColorStop: noop };
  return new Proxy(state, {
    get(target, prop) {
      if (prop === 'measureText') return (t: string) => ({ width: t.length * sizeOf(String(target.font)) * 0.55 });
      if (prop === 'fillText' && sink) return (t: string) => void sink.push(String(t));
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

function stubCanvas(sink?: string[]): HTMLCanvasElement {
  const ctx = stubContext(sink);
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
  /** Every string drawn with fillText since the last clear. */
  drawn: string[];
  step(n?: number, dt?: number): void;
  tap(id: string): void;
  find(id: string): HitTarget | undefined;
  ids(): string[];
}

async function rig(name: (typeof SAMPLE_NAMES)[number] = 'mid', images: ImageSource = readyImages): Promise<Rig> {
  const clock = { t: 1000 };
  const drawn: string[] = [];
  const app = createAvianApp({ images, canvas: stubCanvas(drawn), clock: () => clock.t });
  const model = sample(name);
  await new Promise((r) => setTimeout(r, 0));
  const r: Rig = {
    app,
    model,
    clock,
    drawn,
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

/** Everything a screen draws as you scroll down it, `screens` screens deep. */
function scrollText(r: Rig, where: 'home' | 'shop' | 'post' | 'deals' | 'profile', screens = 6): string {
  let seen = screenText(r, where);
  for (let i = 0; i < screens * 2; i++) {
    r.drawn.length = 0;
    r.app.wheel(360);
    r.step(30);
    seen += '\n' + r.drawn.join('\n');
  }
  return seen;
}

/** The text a screen draws: switch away and back so it draws afresh. */
function screenText(r: Rig, where: 'home' | 'shop' | 'post' | 'deals' | 'profile'): string {
  r.app.open(where === 'shop' ? 'home' : 'shop');
  r.step(2);
  r.drawn.length = 0;
  r.app.open(where);
  r.step(3);
  return r.drawn.join('\n');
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

describe('Avian welcome card', () => {
  const photo = { posted: false } as PhotoView;
  const seen = { speciesId: 'chickadee', seen: true, photographed: false, posted: false, bestStars: 1 } as AvianModel['lifelist'][number];
  it('names the next step from where the player is, before the first post', () => {
    expect(welcomeNext({ roll: [], lifelist: [] })).toBe('Your first bird is on its way');
    expect(welcomeNext({ roll: [], lifelist: [seen] })).toBe('Take a photo to make your first post');
    expect(welcomeNext({ roll: [photo], lifelist: [seen] })).toBe('Your first photo is ready to share');
  });
});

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
    scrollTo(r, 'buy:house');
    r.tap('buy:house');
    r.tap('buy:house');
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

// ---------------------------------------------------------------- phase 2

describe('Avian game time', () => {
  it('tells the in-game time with AM and PM', () => {
    expect(clockAmPm(0)).toBe('12:00 AM');
    expect(clockAmPm(7 * 3600 + 42 * 60)).toBe('7:42 AM');
    expect(clockAmPm(12 * 3600)).toBe('12:00 PM');
    expect(clockAmPm(13 * 3600 + 5 * 60)).toBe('1:05 PM');
    expect(clockAmPm(86400 + 60)).toBe('12:01 AM');
  });

  it('names days relative to today', () => {
    expect(dayLabel(5, 5)).toBe('Today');
    expect(dayLabel(5, 6)).toBe('Today');
    expect(dayLabel(5, 4)).toBe('Yesterday');
    expect(dayLabel(5, 2)).toBe('3 days ago');
  });

  it('ages posts in game days and hours, and falls back to sim seconds without them', () => {
    const now = { day: 9, timeOfDay: 10 * 3600 };
    expect(gameAgo(now, { day: 9, clock: 9 * 3600 }, 99999)).toBe('1h');
    expect(gameAgo(now, { day: 9, clock: 10 * 3600 - 300 }, 99999)).toBe('5m');
    expect(gameAgo(now, { day: 8, clock: 23 * 3600 }, 99999)).toBe('Yesterday');
    expect(gameAgo(now, { day: 5, clock: 0 }, 99999)).toBe('4d');
    expect(gameAgo(now, { day: 1, clock: 0 }, 99999)).toBe('1w');
    expect(gameAgo({}, {}, 600)).toBe('10m');
    expect(gameAgo(now, {}, 7300)).toBe('2h');
  });

  it('labels when a photo was taken', () => {
    const now = { day: 3, timeOfDay: 12 * 3600 };
    expect(takenLabel(now, { day: 3, clock: 7 * 3600 + 42 * 60 }, 0)).toBe('Today, 7:42 AM');
    expect(takenLabel(now, { day: 2, clock: 18 * 3600 + 10 * 60 }, 0)).toBe('Yesterday, 6:10 PM');
    expect(takenLabel(now, { day: 1, clock: 0 }, 0)).toBe('2 days ago, 12:00 AM');
    expect(takenLabel({}, {}, 2)).toBe('Just now');
    expect(takenLabel({}, {}, 300)).toBe('5m ago');
  });

  it("sets quotes and apostrophes like a typesetter", () => {
    expect(curlyQuotes('End every post with "Fueled by Voltwing."')).toBe('End every post with “Fueled by Voltwing.”');
    expect(curlyQuotes("They'd like more")).toBe('They’d like more');
    expect(curlyQuotes('No quotes here')).toBe('No quotes here');
  });
});

function testDeal(over: Partial<DealView> = {}): DealView {
  return {
    id: 'x1', brand: 'Testco', tagline: '', kind: 'handfed', ask: 'Post a hand-fed photo', pay: 100,
    timeLeft: 0, duration: 0, state: 'offer', ...over,
  } as DealView;
}

function testPhoto(over: Partial<PhotoView> = {}): PhotoView {
  return { id: 'p1', takenAt: 0, speciesId: 'chickadee', stars: 4, tags: [], seed: 'sunflower', posted: false, ...over } as PhotoView;
}

const MOD_KINDS = ['sponsor-seed', 'watch', 'energy', 'product', 'filter', 'quota', 'caption', 'species-only'];

describe('Avian sponsors', () => {
  it('says what every kind of mod costs you, and when', () => {
    for (const k of MOD_KINDS) {
      const info = modInfo(k);
      expect(info.step, k).not.toBeNull();
      expect(info.effect.length, k).toBeGreaterThan(8);
      expect(info.effect).not.toMatch(EMOJI);
    }
    expect(modInfo('something-new').step).toBeNull();
  });

  it('finds the line a deal makes you post, from the deal or from the quote in its mod', () => {
    expect(mandatedCaption(testDeal({ caption: '  Fueled by Voltwing.  ' }))).toBe('Fueled by Voltwing.');
    expect(mandatedCaption(testDeal({ mods: [{ kind: 'caption', text: 'End every post with "My heart rate is a brand."' }] }))).toBe('My heart rate is a brand.');
    expect(mandatedCaption(testDeal({ mods: [{ kind: 'caption', text: 'End every post with “Crumbs for birds.”' }] }))).toBe('Crumbs for birds.');
    expect(mandatedCaption(testDeal({ mods: [{ kind: 'caption', text: 'End every post with their line' }] }))).toBeNull();
    expect(mandatedCaption(testDeal({ mods: [{ kind: 'watch', text: 'Wear the "Pro" model' }] }))).toBeNull();
    // Only running deals put words on your posts.
    const m = sample('sponsored');
    expect(mandatedLines(m).map((x) => x.line)).toEqual(['Fueled by Voltwing. #VoltwingPartner']);
  });

  it('tells a name from a description', () => {
    expect(isBirdName('Pip')).toBe(true);
    expect(isBirdName('  Juniper ')).toBe(true);
    expect(isBirdName('the paler junco')).toBe(false);
    expect(isBirdName('A loud one')).toBe(false);
    expect(isBirdName('stranger')).toBe(false);
    expect(isBirdName('')).toBe(false);
    expect(isBirdName(undefined)).toBe(false);
  });

  it('marks a returning sponsor, asking a little more each round', () => {
    expect(roundChip(undefined)).toBeNull();
    expect(roundChip(1)).toBeNull();
    expect(roundChip(2)).toBe('Back again');
    expect(roundChip(3)).toBe('3rd deal');
    expect(roundChip(11)).toBe('11th deal');
    expect(roundChip(22)).toBe('22nd deal');
    expect(roundLine('WristPal', 1)).toBeNull();
    expect(roundLine('Thimblewood Seed Co.', 2)).toMatch(/^Thimblewood Seed loved working with you/);
    for (let round = 2; round <= 7; round++) {
      const l = roundLine('Voltwing Energy', round) ?? '';
      expect(l).toContain('Voltwing Energy');
      expect(l).not.toMatch(EMOJI);
      expect(l).not.toMatch(/[{}]/);
    }
  });

  it('warns softly, then plainly, as the audience tires of ads', () => {
    expect([undefined, 0, 0.34, 0.35, 0.69, 0.7, 1].map(fatigueLevel)).toEqual([0, 0, 0, 1, 1, 2, 2]);
    expect(fatigueCopy(sample('mid'))).toBeNull();
    const noticing = fatigueCopy(sample('sponsored'));
    expect(noticing?.title).toBe('Your audience is noticing the ads');
    expect(noticing?.body).toMatch(/^4 of your last 6 posts were ads\./);
    expect(fatigueCopy(sample('late'))?.title).toBe('Your followers are tired of ads');
  });

  it('reads whether a photo meets a deal', () => {
    const hand = testPhoto({ tags: ['HAND-FED'] });
    expect(fitsDeal(testDeal({ kind: 'handfed' }), hand)).toBe(true);
    expect(fitsDeal(testDeal({ kind: 'handfed' }), testPhoto())).toBe(false);
    expect(fitsDeal(testDeal({ kind: 'stars3' }), testPhoto({ stars: 3 }))).toBe(true);
    expect(fitsDeal(testDeal({ kind: 'stars3' }), testPhoto({ stars: 2 }))).toBe(false);
    expect(fitsDeal(testDeal({ kind: 'species', speciesId: 'cardinal' }), testPhoto({ speciesId: 'cardinal' }))).toBe(true);
    expect(fitsDeal(testDeal({ kind: 'species', speciesId: 'cardinal' }), hand)).toBe(false);
    expect(fitsDeal(testDeal({ kind: 'wings' }), testPhoto({ tags: ['WINGS OPEN'] }))).toBe(true);
    expect(fitsDeal(testDeal({ kind: 'seed', seed: 'nyjer' }), testPhoto({ seed: 'nyjer' }))).toBe(true);
    // Species-only: other birds don't count, whatever else the photo has.
    const only = testDeal({ kind: 'handfed', speciesId: 'cardinal', mods: [{ kind: 'species-only', text: 'Cardinals only' }] });
    expect(fitsDeal(only, hand)).toBe(false);
    expect(fitsDeal(only, testPhoto({ speciesId: 'cardinal', tags: ['HAND-FED'] }))).toBe(true);
    expect(fitsDeal(testDeal({ kind: 'handfed' }), testPhoto({ speciesId: null, tags: ['HAND-FED'] }))).toBe(false);
  });

  it("styles a sponsor it hasn't seen from its name, or from what it makes you do", () => {
    expect(brandByName('WristPal').motif).toBe('watch');
    expect(brandByName('Voltwing Energy').motif).toBe('can');
    expect(brandByName('Crumbworth Bakery').motif).toBe('sun');
    expect(brandByName('Zorblatt Industries', ['filter']).motif).toBe('filter');
    // Once a sponsor's mods gave it a style, it keeps it everywhere (a post shows the same badge as its deal).
    expect(brandByName('Zorblatt Industries').motif).toBe('filter');
    expect(brandByName('Quillfeather Partners', ['caption']).motif).toBe('megaphone');
  });
});

describe('Avian named birds', () => {
  it('puts a named bird in captions, hashtags and comments', () => {
    expect(nameTag('Pip')).toBe('#Pip');
    expect(nameTag('Zoë')).toBe('#Zoe');
    expect(nameTag('!')).toBeNull();
    const m = { speciesId: 'chickadee', stars: 5, tags: ['HAND-FED'], lifer: false, name: 'Pip' };
    for (let seed = 0; seed < 8; seed++) {
      const kit = captionSuggestions(m, seed);
      expect(kit.captions.some((c) => c.includes('Pip'))).toBe(true);
      expect(kit.hashtags[0]).toBe('#Pip');
      expect(kit.preselected).toContain(0);
      const all = [...kit.captions, ...commentsFor(m, seed, 4).map((c) => c.text)];
      for (const t of all) {
        expect(t).not.toMatch(EMOJI);
        expect(t).not.toMatch(/[{}]/);
      }
    }
    const comments = Array.from({ length: 8 }, (_, seed) => commentsFor(m, seed, 3)).flat();
    expect(comments.some((c) => c.text.includes('Pip'))).toBe(true);
    // Without a name nothing changes.
    expect(captionSuggestions({ ...m, name: undefined }, 3).hashtags[0]).toBe('#BlackcappedChickadee');
  });

  it("marks about one in ten strangers' posts as ads, without changing anything else about them", () => {
    const posts = Array.from({ length: 400 }, (_, i) => makeFeedPost(i, 5000));
    const ads = posts.filter((p) => p.sponsored);
    expect(ads.length).toBeGreaterThan(20);
    expect(ads.length).toBeLessThan(70);
    for (const p of ads) expect(BRANDS.map((b) => b.name)).toContain(p.sponsored);
  });
});

describe('Avian phase 2 screens', () => {
  it('every sample runs on the in-game clock', () => {
    for (const name of SAMPLE_NAMES) {
      const m = sample(name);
      expect(m.day, name).toBeGreaterThanOrEqual(1);
      expect(m.timeOfDay, name).toBeGreaterThanOrEqual(0);
      expect(m.timeOfDay as number, name).toBeLessThan(86400);
      for (const p of m.posts) expect(p.day as number, name).toBeLessThanOrEqual(m.day as number);
      for (const d of m.deals.filter((x) => x.state === 'offer' || x.state === 'active')) expect(d.days as number, `${name} ${d.id}`).toBeGreaterThanOrEqual(1);
      if (m.overnight) expect(m.overnight.day, name).toBeLessThanOrEqual(m.day as number);
    }
  });

  it('shows the in-game time in the status bar', async () => {
    const r = await rig('morning');
    expect(screenText(r, 'home').split('\n')).toContain('6:52');
    const s = await rig('sponsored');
    expect(screenText(s, 'deals').split('\n')).toContain('11:40');
  });

  it('greets the morning with what landed overnight, and lets you dismiss it', async () => {
    const r = await rig('morning');
    const home = screenText(r, 'home');
    expect(home).toContain('While you slept');
    expect(home).toContain('New followers');
    expect(home).not.toMatch(/this minute|live/i);
    expect(r.ids()).toContain('night:ok');
    r.tap('night:ok');
    r.step(5);
    expect(r.ids()).not.toContain('night:ok');
    expect(screenText(r, 'home')).not.toContain('While you slept');
  });

  it('sends you from the morning card to the new offers', async () => {
    const r = await rig('morning');
    r.tap('night:offers');
    expect(r.app.tab).toBe('deals');
  });

  it("puts the morning card away once you've posted today, and in the evening", async () => {
    for (const name of ['mid', 'sponsored', 'late', 'fresh'] as const) {
      const r = await rig(name);
      r.app.open('home');
      r.step(3);
      expect(r.ids(), name).not.toContain('night:ok');
    }
    const early = await rig('early');
    expect(early.ids()).toContain('night:ok');
  });

  it("shows what a deal costs, and a returning sponsor asking more", async () => {
    const r = await rig('morning');
    const deals = screenText(r, 'deals');
    expect(deals).toContain("WHAT YOU'LL LIVE WITH");
    expect(deals).toContain('Back again');
    expect(deals.replace(/\n/g, ' ')).toContain('WristPal loved working with you. This time they\'d like a little more.');
    expect(deals).toContain('Your seed hand sags more');
    expect(deals).toContain('Answer by tonight');
    const s = await rig('sponsored');
    const sd = scrollText(s, 'deals', 3);
    expect(sd).toContain('3rd deal');
    expect(sd).toContain('Your audience is noticing the ads');
    // Mandated words read as typeset quotes.
    expect(sd).toMatch(/“My resting/);
  });

  it('warns on the home screen when the audience tires of ads', async () => {
    expect(screenText(await rig('sponsored'), 'home')).toContain('Your audience is noticing the ads');
    expect(screenText(await rig('late'), 'home')).toContain('Your followers are tired of ads');
    expect(screenText(await rig('mid'), 'home')).not.toMatch(/tired of ads|noticing the ads/);
  });

  it('marks sponsored posts as paid partnerships', async () => {
    const seen = scrollText(await rig('sponsored'), 'home', 12);
    expect(seen).toMatch(/Paid partnership with \nVoltwing Energy/);
    expect(seen.replace(/\n/g, ' ')).toContain('Fueled by Voltwing. #VoltwingPartner');
  });

  it('names birds in the camera roll and on the compose screen', async () => {
    const r = await rig('sponsored');
    const roll = screenText(r, 'post');
    expect(roll.split('\n')).toContain('Pip');
    expect(roll.split('\n')).toContain('Hazel');
    r.tap('roll:ph-9');
    r.step(10);
    const compose = r.drawn.join('\n');
    expect(compose).toContain('Pip');
    expect(compose).toContain('Black-capped Chickadee  ·  Today, 11:31 AM');
    expect(compose).toContain('Required on every post. Added after your caption.');
  });

  it("adds a running deal's line after your caption and before your hashtags", async () => {
    const r = await rig('sponsored');
    r.tap('tab:post');
    r.tap('roll:ph-9');
    r.step(30);
    r.app.takeActions();
    r.tap('share');
    const posts = r.app.takeActions().filter((a): a is Extract<AvianAction, { kind: 'post' }> => a.kind === 'post');
    expect(posts).toHaveLength(1);
    const p = posts[0] as Extract<AvianAction, { kind: 'post' }>;
    expect(p.photoId).toBe('ph-9');
    const kit = captionSuggestions({ speciesId: 'chickadee', stars: 5, tags: ['HAND-FED', 'WINGS OPEN'], lifer: false, name: 'Pip' }, hashString('ph-9'));
    const tags = kit.hashtags.filter((_, i) => kit.preselected.includes(i));
    expect(p.caption).toBe(composeCaption(`${kit.captions[0]} Fueled by Voltwing. #VoltwingPartner`, tags));
    expect(tags[0]).toBe('#Pip');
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

describe('Avian step 6', () => {
  it('says when growth slows against the market you can reach, and when it has none left', () => {
    expect(reachLine(5000, 15000)).toBeNull();
    expect(reachLine(12000, 15000)).toMatch(/slowing/);
    expect(reachLine(15000, 15000)).toMatch(/every bird person/);
    expect(reachLine(100, 0)).toBeNull();
    expect(REACH_SLOW).toBeGreaterThan(0.5);
  });

  it('shows Reach on the profile: followers of the bird people around here', async () => {
    const r = await rig('sponsored');
    const text = scrollText(r, 'profile', 1);
    expect(text).toContain('Reach');
    expect(text).toMatch(/of [\d,]+ bird people/);
    expect(text.replace(/\n/g, ' ')).toContain('Growth is slowing. Most bird people around here already follow you.');
    const early = await rig('early');
    const t2 = scrollText(early, 'profile', 1);
    expect(t2).toContain('Reach');
    expect(t2).not.toMatch(/Growth is slowing/);
  });

  it('leaves the Reach line off without a market size', async () => {
    const m = sample('mid');
    delete m.reach;
    const clock = { t: 1000 };
    const drawn: string[] = [];
    const app = createAvianApp({ images: readyImages, canvas: stubCanvas(drawn), clock: () => clock.t });
    await new Promise((res) => setTimeout(res, 0));
    app.open('profile');
    for (let i = 0; i < 4; i++) app.update(m, 1 / 60);
    expect(drawn.join('\n')).not.toContain('bird people');
  });

  it("draws the habitats' six new birds with their own field marks", () => {
    const six = ['song-sparrow', 'indigo-bunting', 'red-winged-blackbird', 'common-yellowthroat', 'downy-woodpecker', 'canada-jay'];
    for (const id of six) expect(LOOK_IDS, id).toContain(id);
    const looks = six.map((id) => lookOf(id));
    for (const l of looks) expect(l).not.toBeNull();
    // Each reads differently from the others (no two share a head, body and wing).
    const keys = new Set(looks.map((l) => `${l?.head}|${l?.body}|${l?.wing}`));
    expect(keys.size).toBe(six.length);
    expect(lookOf('red-winged-blackbird')?.epaulet).toBeDefined();
    expect(lookOf('common-yellowthroat')?.faceMask).toBeDefined();
    expect(lookOf('downy-woodpecker')?.wingSpots).toBeDefined();
    expect(lookOf('song-sparrow')?.breastSpot).toBeDefined();
    // They draw (into the stub context) without throwing.
    const ctx = stubCanvas().getContext('2d') as CanvasRenderingContext2D;
    for (const id of six) expect(() => drawBird(ctx, id, 100, 100, 20, { wingsOpen: true })).not.toThrow();
  });
});
