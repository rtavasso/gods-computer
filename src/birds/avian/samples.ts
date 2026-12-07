// AvianModel samples for review and tests: a fresh install, an early game
// (first photos, first deal offer), mid game (2k followers, deals running,
// half the lifelist) and late game (180k followers, everything owned).

import { SPECIES, type SeedId } from '../species.ts';
import { BRANDS, captionSuggestions, commentsFor, composeCaption, dealAsk, hashString, makeFeedPost } from './content.ts';
import type { AvianModel, DealView, LifeEntry, NoteView, PhotoView, PostView, ShopItemView, Stars } from './model.ts';

export type SampleName = 'fresh' | 'early' | 'mid' | 'late';
export const SAMPLE_NAMES: readonly SampleName[] = ['fresh', 'early', 'mid', 'late'];

interface ItemDef {
  id: string;
  name: string;
  blurb: string;
  kind: ShopItemView['kind'];
  price: number;
  bagPrice?: number;
}

/** The shop as the design doc lists it (prices PROVISIONAL). */
export const SHOP_DEFS: readonly ItemDef[] = [
  { id: 'sunflower', name: 'Sunflower hearts', blurb: 'Chickadees, titmice, nuthatches and cardinals love it.', kind: 'seed', price: 35, bagPrice: 12 },
  { id: 'nyjer', name: 'Nyjer', blurb: "Tiny black seed. Goldfinches can't resist it.", kind: 'seed', price: 220, bagPrice: 35 },
  { id: 'mealworm', name: 'Mealworms', blurb: 'Bluebirds and warblers come for these.', kind: 'seed', price: 1100, bagPrice: 140 },
  { id: 'golden', name: 'Golden blend', blurb: 'Fruit, nuts and white millet. Something rare might come.', kind: 'seed', price: 5500, bagPrice: 550 },
  { id: 'gloves', name: 'Fingerless gloves', blurb: 'Warm hands drift 20% less.', kind: 'gear', price: 60 },
  { id: 'brace', name: 'Wrist brace', blurb: 'Another 20% steadier, and slower to tire.', kind: 'gear', price: 450 },
  { id: 'stabilizer', name: 'Phone grip stabilizer', blurb: 'Raised shots shake half as much and settle twice as fast.', kind: 'camera', price: 140 },
  { id: 'silent-shutter', name: 'Silent shutter', blurb: 'The click no longer startles birds.', kind: 'camera', price: 180 },
  { id: 'burst', name: 'Burst mode', blurb: 'Hold the shutter: six photos a second.', kind: 'camera', price: 600 },
  { id: 'lens', name: 'Clip-on zoom lens', blurb: 'Zoom to 5x and stay sharp.', kind: 'camera', price: 900 },
  { id: 'motion-cam', name: 'Motion capture camera', blurb: "Photographs visitors at the feeders while you're away.", kind: 'camera', price: 2500 },
  { id: 'fast-shutter', name: 'Fast shutter', blurb: 'Birds in flight come out sharp.', kind: 'camera', price: 4000 },
  { id: 'feeder-tube', name: 'Tube feeder', blurb: 'More visitors, and a perch the finches love.', kind: 'yard', price: 260 },
  { id: 'feeder-pinecone', name: 'Pinecone feeder', blurb: 'Peanut butter and seed. Chickadees, titmice and nuthatches.', kind: 'yard', price: 1000 },
  { id: 'bath', name: 'Bird bath', blurb: 'Bluebirds and warblers stop to drink.', kind: 'yard', price: 1600 },
  { id: 'birdhouse', name: 'Platform bird house', blurb: 'A big perch. Rarer birds a little more often.', kind: 'yard', price: 3500 },
];

function shop(money: number, owned: Record<string, { bags?: number; portions?: number } | true>, locked: Record<string, string> = {}): ShopItemView[] {
  return SHOP_DEFS.map((d) => {
    const o = owned[d.id];
    const item: ShopItemView = { id: d.id, name: d.name, blurb: d.blurb, kind: d.kind, price: d.price, owned: !!o, affordable: money >= d.price };
    if (d.bagPrice !== undefined) {
      item.bagPrice = d.bagPrice;
      item.bags = typeof o === 'object' ? (o.bags ?? 0) : 0;
      item.portions = typeof o === 'object' ? (o.portions ?? 0) : 0;
    }
    const lr = locked[d.id];
    if (lr && !o) item.lockedReason = lr;
    return item;
  });
}

interface ShotDef {
  sp: string | null;
  stars: Stars;
  tags?: string[];
  ago: number;
  seed?: SeedId;
  posted?: boolean;
}

function roll(now: number, shots: ShotDef[]): PhotoView[] {
  return shots.map((s, i) => ({
    id: `ph-${i + 1}`,
    takenAt: now - s.ago,
    speciesId: s.sp,
    stars: s.stars,
    tags: s.tags ?? [],
    seed: s.seed ?? 'millet',
    posted: !!s.posted,
  }));
}

function myPost(p: PhotoView, now: number, ago: number, likes: number, followers: number, handle: string, name: string, lifer: boolean): PostView {
  const m = { speciesId: p.speciesId, stars: p.stars, tags: p.tags, lifer };
  const kit = captionSuggestions(m, hashString(p.id));
  return {
    id: `post-${p.id}`,
    handle,
    name,
    mine: true,
    photoId: p.id,
    speciesId: p.speciesId,
    caption: composeCaption(kit.captions[0] ?? '', kit.hashtags.slice(0, 3)),
    postedAt: now - ago,
    likes,
    followersGained: followers,
    comments: commentsFor(m, hashString(p.id) + 7, likes > 50 ? 3 : 1),
    tags: p.tags,
  };
}

function lifelist(entries: Record<string, [seen: boolean, photographed: boolean, posted: boolean, best: Stars]>): LifeEntry[] {
  return SPECIES.map((s) => {
    const e = entries[s.id];
    return { speciesId: s.id, seen: e?.[0] ?? false, photographed: e?.[1] ?? false, posted: e?.[2] ?? false, bestStars: e?.[3] ?? 0 };
  });
}

function deal(id: string, brandId: string, kind: DealView['kind'], pay: number, state: DealView['state'], timeLeft: number, duration: number, extra: { speciesId?: string; seed?: SeedId } = {}): DealView {
  const b = BRANDS.find((x) => x.id === brandId) ?? (BRANDS[0] as (typeof BRANDS)[number]);
  return { id, brand: b.name, tagline: b.tagline, kind, ask: dealAsk(kind, extra.speciesId, extra.seed), pay, state, timeLeft, duration, ...extra };
}

function feed(now: number, n: number, base: number, pool?: string[]): PostView[] {
  return Array.from({ length: n }, (_, i) => makeFeedPost(base + i * 37, now, pool));
}

const HANDLE = '@steady.palm';
const NAME = 'Sam Avery';

export function sample(name: SampleName): AvianModel {
  switch (name) {
    case 'fresh': {
      const now = 40;
      return {
        rev: 1, now, handle: HANDLE, displayName: NAME, followers: 0, followersRecent: 0, money: 0, seedInHand: 'millet',
        posts: [], feed: feed(now, 6, 101, ['house-sparrow', 'chickadee', 'junco', 'house-finch', 'titmouse', 'goldfinch']),
        roll: [], lifelist: lifelist({}), deals: [], shop: shop(0, {}), notes: [], unread: { home: 0, deals: 0, profile: 0 },
      };
    }
    case 'early': {
      const now = 600;
      const r = roll(now, [
        { sp: 'house-sparrow', stars: 4, tags: ['HAND-FED', 'LIFER'], ago: 420, posted: true },
        { sp: 'junco', stars: 2, ago: 300 },
        { sp: 'house-sparrow', stars: 3, tags: ['HAND-FED'], ago: 210, posted: true },
        { sp: null, stars: 0, ago: 120 },
        { sp: 'chickadee', stars: 4, tags: ['HAND-FED', 'WINGS OPEN'], ago: 40 },
      ]);
      const p0 = r[0] as PhotoView;
      const p2 = r[2] as PhotoView;
      const posts = [myPost(p2, now, 150, 64, 9, HANDLE, NAME, false), myPost(p0, now, 380, 141, 22, HANDLE, NAME, true)];
      const notes: NoteView[] = [
        { id: 'n1', at: now - 360, kind: 'followers', text: '22 new followers from your House Sparrow' },
        { id: 'n2', at: now - 90, kind: 'likes', text: 'Your sparrow photo passed 60 likes' },
        { id: 'n3', at: now - 20, kind: 'deal', text: 'Thimblewood Seed Co. sent you an offer' },
      ];
      return {
        rev: 1, now, handle: HANDLE, displayName: NAME, followers: 31, followersRecent: 3, money: 48, seedInHand: 'millet',
        posts, feed: feed(now, 8, 300, ['house-sparrow', 'chickadee', 'junco', 'house-finch', 'titmouse', 'goldfinch', 'nuthatch']), roll: r,
        lifelist: lifelist({ 'house-sparrow': [true, true, true, 4], junco: [true, true, false, 2], chickadee: [true, true, false, 4], 'house-finch': [true, false, false, 0] }),
        deals: [deal('d1', 'thimblewood', 'handfed', 38, 'offer', 95, 120)],
        shop: shop(48, { gloves: true }, { golden: 'Needs Mealworms first', 'fast-shutter': 'Needs Burst mode first' }),
        notes, unread: { home: 1, deals: 1, profile: 0 },
      };
    }
    case 'mid': {
      const now = 5400;
      const r = roll(now, [
        { sp: 'house-sparrow', stars: 4, tags: ['HAND-FED', 'LIFER'], ago: 5000, posted: true },
        { sp: 'junco', stars: 3, tags: ['LIFER'], ago: 4600, posted: true },
        { sp: 'chickadee', stars: 5, tags: ['HAND-FED', 'WINGS OPEN', 'LIFER'], ago: 4100, posted: true, seed: 'sunflower' },
        { sp: 'house-finch', stars: 3, ago: 3300, posted: true, seed: 'sunflower' },
        { sp: 'titmouse', stars: 4, tags: ['HAND-FED', 'LIFER'], ago: 2500, posted: true, seed: 'sunflower' },
        { sp: 'goldfinch', stars: 3, tags: ['LIFER'], ago: 1500, posted: true, seed: 'nyjer' },
        { sp: 'house-sparrow', stars: 2, ago: 1300, seed: 'nyjer' },
        { sp: 'goldfinch', stars: 5, tags: ['HAND-FED', 'WINGS OPEN'], ago: 900, posted: true, seed: 'nyjer' },
        { sp: 'nuthatch', stars: 4, tags: ['HAND-FED'], ago: 420, seed: 'sunflower' },
        { sp: 'goldfinch', stars: 4, tags: ['DUO'], ago: 300, seed: 'nyjer' },
        { sp: null, stars: 0, ago: 200, seed: 'nyjer' },
        { sp: 'goldfinch', stars: 5, tags: ['HAND-FED'], ago: 80, posted: true, seed: 'nyjer' },
        { sp: 'chickadee', stars: 3, ago: 40, seed: 'nyjer' },
        { sp: 'nuthatch', stars: 5, tags: ['HAND-FED', 'WINGS OPEN', 'LIFER'], ago: 12, seed: 'nyjer' },
      ]);
      const ph = (i: number): PhotoView => r[i] as PhotoView;
      const posts = [
        myPost(ph(11), now, 26, 164, 21, HANDLE, NAME, false),
        myPost(ph(7), now, 860, 2310, 312, HANDLE, NAME, false),
        myPost(ph(5), now, 1450, 3180, 488, HANDLE, NAME, true),
        myPost(ph(4), now, 2400, 1240, 260, HANDLE, NAME, true),
        myPost(ph(3), now, 3200, 402, 58, HANDLE, NAME, false),
        myPost(ph(2), now, 4000, 1880, 420, HANDLE, NAME, true),
        myPost(ph(1), now, 4500, 260, 71, HANDLE, NAME, true),
        myPost(ph(0), now, 4950, 141, 22, HANDLE, NAME, true),
      ];
      const notes: NoteView[] = [
        { id: 'm1', at: now - 900, kind: 'paid', text: 'Owlglass Optics paid you $180' },
        { id: 'm2', at: now - 600, kind: 'comment', text: 'wren.and.lens: "The little feet!!"' },
        { id: 'm3', at: now - 300, kind: 'followers', text: '312 new followers from your Goldfinch' },
        { id: 'm4', at: now - 120, kind: 'deal', text: 'Dawnwhistle Coffee wants a wings-open photo' },
        { id: 'm5', at: now - 8, kind: 'likes', text: 'Your goldfinch is taking off: 160 likes' },
      ];
      return {
        rev: 1, now, handle: HANDLE, displayName: NAME, followers: 2140, followersRecent: 34, money: 1265, seedInHand: 'nyjer',
        posts, feed: feed(now, 12, 900), roll: r,
        lifelist: lifelist({
          'house-sparrow': [true, true, true, 4], junco: [true, true, true, 3], 'house-finch': [true, true, true, 3], chickadee: [true, true, true, 5],
          titmouse: [true, true, true, 4], nuthatch: [true, true, false, 5], goldfinch: [true, true, true, 5], cardinal: [true, false, false, 0],
        }),
        deals: [
          deal('d7', 'dawnwhistle', 'wings', 640, 'offer', 140, 180),
          deal('d6', 'thimblewood', 'seed', 520, 'active', 212, 420, { seed: 'nyjer' }),
          deal('d5', 'owlglass', 'species', 910, 'active', 38, 360, { speciesId: 'cardinal' }),
          deal('d1', 'thimblewood', 'handfed', 38, 'done', 0, 240),
          deal('d2', 'owlglass', 'stars3', 180, 'done', 0, 300),
          deal('d3', 'bramblehook', 'handfed', 260, 'missed', 0, 300),
          deal('d4', 'mossgate', 'species', 410, 'done', 0, 300, { speciesId: 'titmouse' }),
        ],
        shop: shop(1265, {
          sunflower: { bags: 2, portions: 41 }, nyjer: { bags: 1, portions: 18 }, gloves: true, stabilizer: true, 'silent-shutter': true, 'feeder-tube': true,
        }, { golden: 'Needs Mealworms first', 'fast-shutter': 'Needs Burst mode first' }),
        notes, unread: { home: 3, deals: 1, profile: 1 },
      };
    }
    case 'late': {
      const now = 86400 * 3 + 3600;
      const all = SPECIES.map((s, i) => ({
        sp: s.id, stars: (i % 3 === 0 ? 5 : 4) as Stars, tags: i % 2 === 0 ? ['HAND-FED'] : ['WINGS OPEN'], ago: 86400 * 2 - i * 9000, posted: true, seed: 'golden' as SeedId,
      }));
      const r = roll(now, [
        ...all,
        { sp: 'great-tit', stars: 5, tags: ['HAND-FED', 'WINGS OPEN'], ago: 30, seed: 'golden' },
        { sp: 'painted-bunting', stars: 4, tags: ['MOTION CAM'], ago: 3000, seed: 'golden' },
        { sp: 'cardinal', stars: 5, tags: ['IN FLIGHT'], ago: 600, seed: 'golden', posted: true },
      ]);
      const posts = r
        .filter((p) => p.posted)
        .map((p, i) => myPost(p, now, now - p.takenAt - 20, 9000 + ((i * 7919) % 40000), 300 + ((i * 131) % 1800), HANDLE, NAME, i < 12));
      const notes: NoteView[] = [
        { id: 'l1', at: now - 4, kind: 'away', text: '41 visits while you were away. Your motion camera caught 12.' },
        { id: 'l2', at: now - 60, kind: 'paid', text: 'Pinfeather Lens Works paid you $14,200' },
      ];
      const owned: Record<string, { bags: number; portions: number } | true> = {};
      for (const d of SHOP_DEFS) owned[d.id] = d.bagPrice !== undefined ? { bags: 6, portions: 140 } : true;
      return {
        rev: 1, now, handle: HANDLE, displayName: NAME, followers: 182400, followersRecent: 820, money: 48210, seedInHand: 'golden',
        posts, feed: feed(now, 10, 4000), roll: r,
        lifelist: lifelist(Object.fromEntries(SPECIES.map((s, i) => [s.id, [true, true, true, (i % 3 === 0 ? 5 : 4) as Stars]]))),
        deals: [
          deal('l9', 'pinfeather', 'species', 21400, 'offer', 160, 180, { speciesId: 'painted-bunting' }),
          deal('l8', 'sunfold', 'seed', 16800, 'active', 300, 480, { seed: 'golden' }),
          deal('l7', 'pinfeather', 'wings', 14200, 'done', 0, 300),
          deal('l6', 'owlglass', 'stars3', 12100, 'done', 0, 300),
        ],
        shop: shop(48210, owned),
        notes, unread: { home: 0, deals: 1, profile: 0 },
      };
    }
  }
}
