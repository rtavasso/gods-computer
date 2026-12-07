// AvianModel samples for review and tests, in the game of days (phase 2):
// a fresh install on day 1, an early morning with the first followers and
// first brand request, a morning after a big night, mid game, a sponsored
// stretch with ads wearing thin, and late game. In the samples one sim second
// is one in-game second, so day and time of day follow from the timestamps.

import { SPECIES, type SeedId } from '../species.ts';
import { BRANDS, captionSuggestions, commentsFor, composeCaption, dealAsk, hashString, makeFeedPost } from './content.ts';
import type { AvianModel, DealView, LifeEntry, NoteView, PhotoView, PostView, ShopItemView, Stars } from './model.ts';

export type SampleName = 'fresh' | 'early' | 'mid' | 'late' | 'morning' | 'sponsored';
export const SAMPLE_NAMES: readonly SampleName[] = ['fresh', 'early', 'mid', 'late', 'morning', 'sponsored'];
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
  /** A bird you know: its name ('Pip') or description ('the paler junco'). */
  label?: string;
}

/** In-game day (from 1) and time of day for a sample timestamp. */
function stamp(t: number): { day: number; clock: number } {
  return { day: Math.floor(t / 86400) + 1, clock: ((t % 86400) + 86400) % 86400 };
}

function isName(label: string | undefined): label is string {
  return !!label && label !== 'stranger' && !/^(the|a|an)\s/i.test(label);
}

function roll(now: number, shots: ShotDef[]): PhotoView[] {
  return shots.map((s, i) => {
    const p: PhotoView = {
      id: `ph-${i + 1}`,
      takenAt: now - s.ago,
      speciesId: s.sp,
      stars: s.stars,
      tags: s.tags ?? [],
      seed: s.seed ?? 'millet',
      posted: !!s.posted,
      ...stamp(now - s.ago),
    };
    if (s.label) {
      p.birdLabel = s.label;
      p.indivId = `i-${s.label.replace(/[^a-z]+/gi, '-').toLowerCase()}`;
    }
    return p;
  });
}

interface PostExtra {
  /** The sponsor this post was paid by. */
  sponsored?: string;
  /** A line the sponsor made you add. */
  required?: string;
}

function myPost(p: PhotoView, now: number, ago: number, likes: number, followers: number, lifer: boolean, extra: PostExtra = {}): PostView {
  const name = isName(p.birdLabel) ? p.birdLabel : undefined;
  const m = { speciesId: p.speciesId, stars: p.stars, tags: p.tags, lifer, name };
  const kit = captionSuggestions(m, hashString(p.id));
  const cap = [kit.captions[0] ?? '', extra.required ?? ''].filter(Boolean).join(' ');
  const post: PostView = {
    id: `post-${p.id}`,
    handle: HANDLE,
    name: NAME,
    mine: true,
    photoId: p.id,
    speciesId: p.speciesId,
    caption: composeCaption(cap, kit.hashtags.slice(0, 3)),
    postedAt: now - ago,
    likes,
    followersGained: followers,
    comments: commentsFor(m, hashString(p.id) + 7, likes > 50 ? 3 : 1),
    tags: p.tags,
    ...stamp(now - ago),
  };
  if (name) post.birdName = name;
  if (extra.sponsored) post.sponsored = extra.sponsored;
  return post;
}

function lifelist(entries: Record<string, [seen: boolean, photographed: boolean, posted: boolean, best: Stars]>): LifeEntry[] {
  return SPECIES.map((s) => {
    const e = entries[s.id];
    return { speciesId: s.id, seen: e?.[0] ?? false, photographed: e?.[1] ?? false, posted: e?.[2] ?? false, bestStars: e?.[3] ?? 0 };
  });
}

function deal(id: string, brandId: string, kind: DealView['kind'], pay: number, state: DealView['state'], timeLeft: number, duration: number, extra: Partial<DealView> = {}): DealView {
  const b = BRANDS.find((x) => x.id === brandId) ?? (BRANDS[0] as (typeof BRANDS)[number]);
  return { id, brand: b.name, tagline: b.tagline, kind, ask: dealAsk(kind, extra.speciesId, extra.seed), pay, state, timeLeft, duration, ...extra };
}

/**
 * The sample cast of recurring sponsors (the sim writes its own; these show
 * the app with sponsors that escalate). Silly about sponsors, never the birds.
 */
const SPONSORS = {
  wristpal: { name: 'WristPal', tagline: 'Know your pulse. Share your pulse.' },
  voltwing: { name: 'Voltwing Energy', tagline: 'Wings for your workday' },
  glowfeather: { name: 'Glowfeather', tagline: 'Every bird, but better' },
  crumbworth: { name: 'Crumbworth Bakery', tagline: 'The bread birds are talking about' },
} as const;

type Mod = { kind: string; text: string };

function sponsorDeal(
  id: string,
  sponsor: keyof typeof SPONSORS,
  kind: DealView['kind'],
  pay: number,
  state: DealView['state'],
  round: number,
  days: number,
  mods: Mod[],
  extra: Partial<DealView> = {},
): DealView {
  const s = SPONSORS[sponsor];
  return {
    id, brand: s.name, tagline: s.tagline, kind, ask: dealAsk(kind, extra.speciesId, extra.seed), pay, state,
    timeLeft: state === 'offer' || state === 'active' ? days * 86400 : 0, sponsorId: sponsor, sponsorRound: round, days, mods, ...extra,
  };
}

/** Other birders' posts, stamped with game time. */
function feed(now: number, n: number, base: number, pool?: string[]): PostView[] {
  return Array.from({ length: n }, (_, i) => {
    const p = makeFeedPost(base + i * 37, now, pool);
    return { ...p, ...stamp(p.postedAt) };
  });
}

const HANDLE = '@steady.palm';
const NAME = 'Sam Avery';

/** Seconds back from `now` to an in-game moment: `daysBack` days ago at hh:mm. */
function agoAt(now: number, daysBack: number, hh: number, mm = 0): number {
  const today = Math.floor(now / 86400);
  return now - ((today - daysBack) * 86400 + hh * 3600 + mm * 60);
}

/** The sample's clock: sim seconds = in-game seconds since the start of day 1. */
function clockOf(day: number, hh: number, mm: number): { now: number; day: number; timeOfDay: number } {
  const timeOfDay = hh * 3600 + mm * 60;
  return { now: (day - 1) * 86400 + timeOfDay, day, timeOfDay };
}

const FIRST_FEW = ['house-sparrow', 'chickadee', 'junco', 'house-finch', 'titmouse', 'goldfinch'];

export function sample(name: SampleName): AvianModel {
  switch (name) {
    case 'fresh': {
      const c = clockOf(1, 7, 5);
      return {
        rev: 1, now: c.now, day: c.day, timeOfDay: c.timeOfDay, overnight: null, dealsFrom: 120,
        handle: HANDLE, displayName: NAME, followers: 0, followersRecent: 0, money: 0, seedInHand: 'millet',
        posts: [], feed: feed(c.now, 6, 101, FIRST_FEW),
        roll: [], lifelist: lifelist({}), deals: [], shop: shop(0, {}), notes: [], unread: { home: 0, deals: 0, profile: 0 },
      };
    }
    case 'early': {
      // Day 2: the first night counted yesterday's two posts, and the first brand wrote.
      const c = clockOf(2, 7, 40);
      const now = c.now;
      const A = (d: number, h: number, m = 0): number => agoAt(now, d, h, m);
      const r = roll(now, [
        { sp: 'house-sparrow', stars: 4, tags: ['HAND-FED', 'LIFER'], ago: A(1, 9, 12), posted: true },
        { sp: 'junco', stars: 2, ago: A(1, 10, 30) },
        { sp: 'house-sparrow', stars: 3, tags: ['HAND-FED'], ago: A(1, 15, 20), posted: true },
        { sp: null, stars: 0, ago: A(1, 16, 5) },
        { sp: 'chickadee', stars: 4, tags: ['HAND-FED', 'WINGS OPEN'], ago: A(0, 7, 31) },
      ]);
      const p0 = r[0] as PhotoView;
      const p2 = r[2] as PhotoView;
      const posts = [myPost(p2, now, A(1, 17, 40), 118, 34, false), myPost(p0, now, A(1, 17, 38), 284, 97, true)];
      const notes: NoteView[] = [
        { id: 'n1', at: now - 1800, kind: 'followers', text: '131 new followers overnight' },
        { id: 'n2', at: now - 1700, kind: 'likes', text: 'Your House Sparrow got 284 likes' },
        { id: 'n3', at: now - 1600, kind: 'deal', text: 'Thimblewood Seed Co. wants to work with you' },
      ];
      return {
        rev: 1, now, day: c.day, timeOfDay: c.timeOfDay, dealsFrom: 120, overnight: { day: 2, followers: 131, likes: 402, posts: 2 }, adFatigue: 0,
        handle: HANDLE, displayName: NAME, followers: 131, followersRecent: 0, money: 22, seedInHand: 'millet',
        posts, feed: feed(now, 8, 300, [...FIRST_FEW, 'nuthatch']), roll: r,
        lifelist: lifelist({ 'house-sparrow': [true, true, true, 4], junco: [true, true, false, 2], chickadee: [true, true, false, 4], 'house-finch': [true, false, false, 0] }),
        deals: [
          deal('d1', 'thimblewood', 'handfed', 38, 'offer', 16 * 3600, 16 * 3600, {
            sponsorId: 'thimblewood', sponsorRound: 1, days: 2,
            mods: [{ kind: 'sponsor-seed', text: 'Feed only Thimblewood Value Mix while it runs' }],
          }),
        ],
        shop: shop(22, { gloves: true }, { golden: 'Needs Mealworms first', 'fast-shutter': 'Needs Burst mode first' }),
        notes, unread: { home: 2, deals: 1, profile: 0 },
      };
    }
    case 'mid': {
      // Day 5, late afternoon: two posts out today (followers come tonight), deals running.
      const c = clockOf(5, 16, 40);
      const now = c.now;
      const A = (d: number, h: number, m = 0): number => agoAt(now, d, h, m);
      const r = roll(now, [
        { sp: 'house-sparrow', stars: 4, tags: ['HAND-FED', 'LIFER'], ago: A(4, 9, 10), posted: true },
        { sp: 'junco', stars: 3, tags: ['LIFER'], ago: A(4, 14, 0), posted: true },
        { sp: 'chickadee', stars: 5, tags: ['HAND-FED', 'WINGS OPEN', 'LIFER'], ago: A(3, 8, 20), posted: true, seed: 'sunflower', label: 'Pip' },
        { sp: 'house-finch', stars: 3, ago: A(2, 11, 0), posted: true, seed: 'sunflower' },
        { sp: 'titmouse', stars: 4, tags: ['HAND-FED', 'LIFER'], ago: A(2, 15, 30), posted: true, seed: 'sunflower' },
        { sp: 'goldfinch', stars: 3, tags: ['LIFER'], ago: A(1, 9, 40), posted: true, seed: 'nyjer' },
        { sp: 'house-sparrow', stars: 2, ago: A(1, 12, 0), seed: 'nyjer' },
        { sp: 'goldfinch', stars: 5, tags: ['HAND-FED', 'WINGS OPEN'], ago: A(1, 16, 10), posted: true, seed: 'nyjer' },
        { sp: 'nuthatch', stars: 4, tags: ['HAND-FED'], ago: A(0, 9, 5), seed: 'sunflower', label: 'the nuthatch with the scruffy crest' },
        { sp: 'goldfinch', stars: 4, tags: ['DUO'], ago: A(0, 10, 20), seed: 'nyjer' },
        { sp: null, stars: 0, ago: A(0, 11, 0), seed: 'nyjer' },
        { sp: 'chickadee', stars: 5, tags: ['HAND-FED'], ago: A(0, 14, 10), posted: true, seed: 'sunflower', label: 'Pip' },
        { sp: 'chickadee', stars: 3, ago: A(0, 15, 50), seed: 'nyjer', label: 'stranger' },
        { sp: 'nuthatch', stars: 5, tags: ['HAND-FED', 'WINGS OPEN', 'LIFER'], ago: A(0, 16, 31), seed: 'nyjer' },
      ]);
      const ph = (i: number): PhotoView => r[i] as PhotoView;
      const posts = [
        myPost(ph(11), now, A(0, 14, 30), 164, 0, false),
        myPost(ph(7), now, A(1, 16, 40), 2310, 312, false),
        myPost(ph(5), now, A(1, 10, 0), 3180, 488, true),
        myPost(ph(4), now, A(2, 16, 0), 1240, 260, true, { sponsored: 'Owlglass Optics' }),
        myPost(ph(3), now, A(2, 11, 30), 402, 58, false),
        myPost(ph(2), now, A(3, 8, 40), 1880, 420, true),
        myPost(ph(1), now, A(4, 14, 30), 260, 71, true),
        myPost(ph(0), now, A(4, 9, 30), 141, 22, true),
      ];
      const notes: NoteView[] = [
        { id: 'm1', at: now - 30000, kind: 'followers', text: '640 new followers overnight' },
        { id: 'm2', at: now - 29000, kind: 'paid', text: 'Owlglass Optics paid you $180' },
        { id: 'm3', at: now - 5000, kind: 'comment', text: 'wren.and.lens: "Pip!! The little feet"' },
        { id: 'm4', at: now - 2000, kind: 'deal', text: 'Dawnwhistle Coffee wants a wings-open photo' },
        { id: 'm5', at: now - 300, kind: 'likes', text: 'Pip is taking off: 160 likes' },
      ];
      return {
        rev: 1, now, day: c.day, timeOfDay: c.timeOfDay, dealsFrom: 120, overnight: { day: 5, followers: 640, likes: 5120, posts: 2 }, adFatigue: 0.12,
        handle: HANDLE, displayName: NAME, followers: 2140, followersRecent: 0, money: 1265, seedInHand: 'nyjer',
        posts, feed: feed(now, 12, 900), roll: r,
        lifelist: lifelist({
          'house-sparrow': [true, true, true, 4], junco: [true, true, true, 3], 'house-finch': [true, true, true, 3], chickadee: [true, true, true, 5],
          titmouse: [true, true, true, 4], nuthatch: [true, true, false, 5], goldfinch: [true, true, true, 5], cardinal: [true, false, false, 0],
        }),
        deals: [
          deal('d7', 'dawnwhistle', 'wings', 640, 'offer', 7 * 3600, 7 * 3600, {
            sponsorId: 'dawnwhistle', sponsorRound: 1, days: 2,
            mods: [{ kind: 'product', text: 'Keep a Dawnwhistle mug on the fence post, in the shot' }],
          }),
          deal('d6', 'thimblewood', 'handfed', 520, 'active', 86400 + 7 * 3600, 2 * 86400, {
            sponsorId: 'thimblewood', sponsorRound: 2, days: 2,
            mods: [{ kind: 'sponsor-seed', text: 'Feed only Thimblewood Value Mix' }],
          }),
          deal('d5', 'owlglass', 'species', 910, 'active', 7 * 3600, 86400, {
            speciesId: 'cardinal', sponsorId: 'owlglass', sponsorRound: 2, days: 1,
            mods: [{ kind: 'filter', text: 'Shoot through the Owlglass Crisp+ filter' }],
          }),
          deal('d1', 'thimblewood', 'handfed', 38, 'done', 0, 0, { sponsorRound: 1 }),
          deal('d2', 'owlglass', 'stars3', 180, 'done', 0, 0, { sponsorRound: 1 }),
          deal('d3', 'bramblehook', 'handfed', 260, 'missed', 0, 0, { sponsorRound: 1 }),
          deal('d4', 'mossgate', 'species', 410, 'done', 0, 0, { speciesId: 'titmouse', sponsorRound: 1 }),
        ],
        shop: shop(1265, {
          sunflower: { bags: 2, portions: 41 }, nyjer: { bags: 1, portions: 18 }, gloves: true, stabilizer: true, 'silent-shutter': true, 'feeder-tube': true,
        }, { golden: 'Needs Mealworms first', 'fast-shutter': 'Needs Burst mode first' }),
        notes, unread: { home: 3, deals: 1, profile: 1 },
      };
    }
    case 'morning': {
      // Day 7, before seven: the night after a rare bird. "I still got like 3000 overnight."
      const c = clockOf(7, 6, 52);
      const now = c.now;
      const A = (d: number, h: number, m = 0): number => agoAt(now, d, h, m);
      const r = roll(now, [
        { sp: 'house-sparrow', stars: 4, tags: ['HAND-FED', 'LIFER'], ago: A(6, 9, 10), posted: true },
        { sp: 'chickadee', stars: 5, tags: ['HAND-FED', 'LIFER'], ago: A(5, 8, 20), posted: true, seed: 'sunflower', label: 'Pip' },
        { sp: 'junco', stars: 3, tags: ['LIFER'], ago: A(4, 14, 0), posted: true },
        { sp: 'goldfinch', stars: 4, tags: ['LIFER'], ago: A(2, 9, 40), posted: true, seed: 'nyjer' },
        { sp: 'house-sparrow', stars: 2, ago: A(1, 7, 50) },
        { sp: 'goldfinch', stars: 4, tags: ['HAND-FED'], ago: A(1, 8, 35), posted: true, seed: 'nyjer' },
        { sp: 'junco', stars: 4, tags: ['HAND-FED'], ago: A(1, 10, 5), posted: true, label: 'Juniper' },
        { sp: 'chickadee', stars: 5, tags: ['HAND-FED', 'WINGS OPEN'], ago: A(1, 13, 20), posted: true, seed: 'sunflower', label: 'Pip' },
        { sp: 'cardinal', stars: 3, tags: ['HAND-FED', 'LIFER'], ago: A(1, 17, 48), posted: true, seed: 'sunflower' },
      ]);
      const ph = (i: number): PhotoView => r[i] as PhotoView;
      const posts = [
        myPost(ph(8), now, A(1, 18, 2), 6200, 1904, true),
        myPost(ph(7), now, A(1, 13, 40), 4400, 611, false),
        myPost(ph(6), now, A(1, 10, 20), 2600, 322, false),
        myPost(ph(5), now, A(1, 8, 50), 1660, 175, false),
        myPost(ph(3), now, A(2, 10, 0), 1410, 260, true, { sponsored: 'WristPal' }),
        myPost(ph(2), now, A(4, 14, 30), 260, 71, true),
        myPost(ph(1), now, A(5, 8, 40), 1880, 420, true),
        myPost(ph(0), now, A(6, 9, 30), 141, 22, true),
      ];
      const notes: NoteView[] = [
        { id: 'o1', at: now - 20000, kind: 'followers', text: '3,012 new followers overnight' },
        { id: 'o2', at: now - 19000, kind: 'comment', text: 'fern.notebook: "A CARDINAL. On your HAND."' },
        { id: 'o3', at: now - 18000, kind: 'deal', text: 'WristPal is back with a new offer' },
        { id: 'o4', at: now - 17000, kind: 'deal', text: 'Voltwing Energy sent you an offer' },
      ];
      return {
        rev: 1, now, day: c.day, timeOfDay: c.timeOfDay, dealsFrom: 120, overnight: { day: 7, followers: 3012, likes: 14860, posts: 4 }, adFatigue: 0.22,
        handle: HANDLE, displayName: NAME, followers: 5284, followersRecent: 0, money: 1840, seedInHand: 'sunflower',
        posts, feed: feed(now, 10, 1400), roll: r,
        lifelist: lifelist({
          'house-sparrow': [true, true, true, 4], junco: [true, true, true, 4], chickadee: [true, true, true, 5], goldfinch: [true, true, true, 4],
          cardinal: [true, true, true, 3], 'house-finch': [true, false, false, 0], titmouse: [true, false, false, 0],
        }),
        deals: [
          sponsorDeal('o9', 'wristpal', 'handfed', 1150, 'offer', 2, 2, [
            { kind: 'watch', text: 'Wear the WristPal Pro Max on your seed hand. It is larger.' },
            { kind: 'quota', text: 'Post 3 photos before it ends' },
          ]),
          sponsorDeal('o8', 'voltwing', 'stars3', 860, 'offer', 1, 1, [{ kind: 'energy', text: 'Drink a Voltwing before every visit' }]),
          deal('o7', 'thimblewood', 'handfed', 540, 'active', 17 * 3600, 2 * 86400, {
            sponsorId: 'thimblewood', sponsorRound: 2, days: 1,
            mods: [{ kind: 'sponsor-seed', text: 'Feed only Thimblewood Value Mix' }],
          }),
          sponsorDeal('o5', 'wristpal', 'stars3', 480, 'done', 1, 2, [{ kind: 'watch', text: 'Wear the WristPal Pro on your seed hand' }]),
          deal('o4', 'thimblewood', 'handfed', 38, 'done', 0, 0, { sponsorRound: 1 }),
        ],
        shop: shop(1840, { sunflower: { bags: 2, portions: 30 }, nyjer: { bags: 1, portions: 12 }, gloves: true, stabilizer: true }, { golden: 'Needs Mealworms first', 'fast-shutter': 'Needs Burst mode first' }),
        notes, unread: { home: 2, deals: 2, profile: 0 },
      };
    }
    case 'sponsored': {
      // Day 12, late morning: two deals running, a third on the table, and the audience starting to notice.
      const c = clockOf(12, 11, 40);
      const now = c.now;
      const A = (d: number, h: number, m = 0): number => agoAt(now, d, h, m);
      const VOLT = 'Fueled by Voltwing. #VoltwingPartner';
      const r = roll(now, [
        { sp: 'house-sparrow', stars: 4, tags: ['HAND-FED', 'LIFER'], ago: A(11, 9, 10), posted: true },
        { sp: 'chickadee', stars: 5, tags: ['HAND-FED', 'LIFER'], ago: A(10, 8, 20), posted: true, seed: 'sunflower', label: 'Pip' },
        { sp: 'cardinal', stars: 3, tags: ['HAND-FED', 'LIFER'], ago: A(6, 17, 48), posted: true, seed: 'sunflower' },
        { sp: 'goldfinch', stars: 4, tags: ['HAND-FED'], ago: A(1, 8, 35), posted: true, seed: 'nyjer' },
        { sp: 'titmouse', stars: 4, tags: ['HAND-FED', 'LIFER'], ago: A(1, 10, 15), posted: true, seed: 'sunflower', label: 'Hazel' },
        { sp: 'chickadee', stars: 4, tags: ['HAND-FED'], ago: A(1, 14, 5), posted: true, seed: 'sunflower', label: 'Pip' },
        { sp: 'house-sparrow', stars: 4, tags: ['HAND-FED'], ago: A(0, 9, 40), posted: true },
        { sp: 'junco', stars: 3, ago: A(0, 10, 40), label: 'the paler junco' },
        { sp: 'chickadee', stars: 5, tags: ['HAND-FED', 'WINGS OPEN'], ago: A(0, 11, 31), seed: 'sunflower', label: 'Pip' },
      ]);
      const ph = (i: number): PhotoView => r[i] as PhotoView;
      const posts = [
        myPost(ph(6), now, A(0, 9, 50), 3020, 0, false, { sponsored: 'Voltwing Energy', required: VOLT }),
        myPost(ph(5), now, A(1, 14, 20), 9800, 410, false, { sponsored: 'WristPal' }),
        myPost(ph(4), now, A(1, 10, 30), 8600, 520, true, { sponsored: 'Voltwing Energy', required: VOLT }),
        myPost(ph(3), now, A(1, 8, 50), 7400, 310, false),
        myPost(ph(2), now, A(6, 18, 2), 6200, 1904, true),
        myPost(ph(1), now, A(10, 8, 40), 1880, 420, true, { sponsored: 'Thimblewood Seed Co.' }),
        myPost(ph(0), now, A(11, 9, 30), 141, 22, true),
      ];
      const f = feed(now, 10, 2200);
      const other = f[1] as PostView;
      f[1] = { ...other, sponsored: 'Voltwing Energy', caption: `${other.caption} ${VOLT}` };
      const notes: NoteView[] = [
        { id: 's1', at: now - 16000, kind: 'followers', text: '1,240 new followers overnight' },
        { id: 's2', at: now - 15000, kind: 'deal', text: 'WristPal has big plans for you' },
        { id: 's3', at: now - 6000, kind: 'paid', text: 'Glowfeather paid you $900' },
        { id: 's4', at: now - 900, kind: 'comment', text: 'quiet.feeder: "is this an ad"' },
      ];
      return {
        rev: 1, now, day: c.day, timeOfDay: c.timeOfDay, dealsFrom: 120, overnight: { day: 12, followers: 1240, likes: 31800, posts: 3 }, adFatigue: 0.48,
        handle: HANDLE, displayName: NAME, followers: 24600, followersRecent: 0, money: 9240, seedInHand: 'sunflower',
        posts, feed: f, roll: r,
        lifelist: lifelist({
          'house-sparrow': [true, true, true, 4], junco: [true, true, true, 3], chickadee: [true, true, true, 5], goldfinch: [true, true, true, 4],
          cardinal: [true, true, true, 3], titmouse: [true, true, true, 4], nuthatch: [true, true, false, 4], 'house-finch': [true, false, false, 0],
        }),
        deals: [
          sponsorDeal('s9', 'wristpal', 'handfed', 4800, 'offer', 3, 3, [
            { kind: 'watch', text: 'Wear two WristPal Ultras on your seed hand, for redundancy' },
            { kind: 'quota', text: 'Post 4 photos before it ends' },
            { kind: 'caption', text: 'End every post with "My resting heart rate is a brand. #WristPalPartner"' },
          ], { ask: 'Post a hand-fed photo of Pip' }),
          sponsorDeal('s8', 'voltwing', 'handfed', 2400, 'active', 2, 2, [
            { kind: 'energy', text: 'Drink a Voltwing Max before every visit' },
            { kind: 'product', text: 'Keep a can of Voltwing on the fence post, in the shot' },
            { kind: 'caption', text: 'End every post with their line' },
          ], { caption: VOLT }),
          sponsorDeal('s7', 'glowfeather', 'stars3', 1300, 'active', 1, 1, [
            { kind: 'filter', text: 'Use the Glowfeather Golden Hour Max filter on every photo' },
          ]),
          sponsorDeal('s6', 'glowfeather', 'wings', 900, 'done', 1, 1, []),
          sponsorDeal('s5', 'wristpal', 'stars3', 1900, 'done', 2, 2, []),
          sponsorDeal('s4', 'wristpal', 'stars3', 480, 'done', 1, 2, []),
        ],
        shop: shop(9240, {
          sunflower: { bags: 3, portions: 52 }, nyjer: { bags: 2, portions: 30 }, mealworm: { bags: 1, portions: 14 }, gloves: true, brace: true, stabilizer: true,
          'silent-shutter': true, 'feeder-tube': true, burst: true,
        }, { 'fast-shutter': 'Needs Burst mode first' }),
        notes, unread: { home: 1, deals: 1, profile: 0 },
      };
    }
    case 'late': {
      // Day 41: everything owned, sponsors absurd, the audience tired of ads.
      const c = clockOf(41, 10, 15);
      const now = c.now;
      const LABELS: Record<string, string> = { chickadee: 'Pip', junco: 'Juniper', titmouse: 'Hazel' };
      const all = SPECIES.map((s, i) => ({
        sp: s.id, stars: (i % 3 === 0 ? 5 : 4) as Stars, tags: i % 2 === 0 ? ['HAND-FED'] : ['WINGS OPEN'], ago: agoAt(now, 3 - Math.floor(i / 5), 8 + (i % 5) * 2, 10), posted: true, seed: 'golden' as SeedId,
        label: LABELS[s.id],
      }));
      const r = roll(now, [
        ...all,
        { sp: 'great-tit', stars: 5, tags: ['HAND-FED', 'WINGS OPEN'], ago: agoAt(now, 0, 10, 14), seed: 'golden' },
        { sp: 'painted-bunting', stars: 4, tags: ['MOTION CAM'], ago: agoAt(now, 0, 6, 40), seed: 'golden' },
        { sp: 'cardinal', stars: 5, tags: ['IN FLIGHT'], ago: agoAt(now, 0, 9, 50), seed: 'golden', posted: true },
      ]);
      const SPONSOR_ROT = ['WristPal', 'Voltwing Energy', 'Crumbworth Bakery'];
      const posts = r
        .filter((p) => p.posted)
        .sort((a, b) => b.takenAt - a.takenAt)
        .map((p, i) => myPost(p, now, now - p.takenAt - 600, 9000 + ((i * 7919) % 40000), p.day === 41 ? 0 : 300 + ((i * 131) % 1800), i >= 4, i % 3 === 2 ? {} : { sponsored: SPONSOR_ROT[i % 3] }));
      const notes: NoteView[] = [
        { id: 'l1', at: now - 4, kind: 'away', text: '41 visits while you were away. Your motion camera caught 12.' },
        { id: 'l2', at: now - 60, kind: 'paid', text: 'Pinfeather Lens Works paid you $14,200' },
        { id: 'l3', at: now - 9000, kind: 'followers', text: '4,120 new followers overnight' },
      ];
      const owned: Record<string, { bags: number; portions: number } | true> = {};
      for (const d of SHOP_DEFS) owned[d.id] = d.bagPrice !== undefined ? { bags: 6, portions: 140 } : true;
      return {
        rev: 1, now, day: c.day, timeOfDay: c.timeOfDay, dealsFrom: 120, overnight: { day: 41, followers: 4120, likes: 212400, posts: 9 }, adFatigue: 0.74,
        handle: HANDLE, displayName: NAME, followers: 182400, followersRecent: 0, money: 48210, seedInHand: 'golden',
        posts, feed: feed(now, 10, 4000), roll: r,
        lifelist: lifelist(Object.fromEntries(SPECIES.map((s, i) => [s.id, [true, true, true, (i % 3 === 0 ? 5 : 4) as Stars]]))),
        deals: [
          sponsorDeal('l9', 'voltwing', 'species', 21400, 'offer', 4, 3, [
            { kind: 'energy', text: 'Drink a Voltwing Overclock before every visit, then another' },
            { kind: 'product', text: 'Hold the can in the shot. The bird can stand on it.' },
            { kind: 'caption', text: 'End every post with "I am not tired. I am Voltwinged. #VoltwingPartner"' },
          ], { speciesId: 'painted-bunting' }),
          sponsorDeal('l8', 'wristpal', 'handfed', 16800, 'active', 3, 2, [
            { kind: 'watch', text: 'Wear the WristPal Ultra on your seed hand' },
            { kind: 'quota', text: 'Post 5 photos before it ends' },
          ]),
          sponsorDeal('l7', 'crumbworth', 'species', 9800, 'active', 1, 1, [
            { kind: 'species-only', text: 'Sparrows only. Other birds are off-brand.' },
          ], { speciesId: 'house-sparrow' }),
          deal('l6', 'pinfeather', 'wings', 14200, 'done', 0, 0, { sponsorRound: 2 }),
          deal('l5', 'owlglass', 'stars3', 12100, 'done', 0, 0, { sponsorRound: 3 }),
          sponsorDeal('l4', 'glowfeather', 'wings', 8800, 'missed', 2, 1, []),
        ],
        shop: shop(48210, owned),
        notes, unread: { home: 0, deals: 1, profile: 0 },
      };
    }
  }
}
