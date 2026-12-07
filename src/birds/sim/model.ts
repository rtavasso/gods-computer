// The Avian app's view of the game (src/birds/avian/model.ts's AvianModel),
// built from the sim state. Cheap per frame: when s.rev hasn't moved the last
// model comes back as is (only the clocks and the deal bars update), and
// per-post pieces (comments, other people's posts) are cached by id.
//
// Phase 2: ages and the status-bar clock run in game time (day + clock),
// followers land overnight (`overnight`), deals carry their handicaps, their
// sponsor and round, and the days they run.
import { SPECIES } from '../species.ts';
import { SEEDS } from '../seeds.ts';
import { ITEMS } from '../shop.ts';
import { AVIAN, DEALS, TAM } from '../numbers.ts';
import { tamOf } from './reach.ts';
import { commentsFor, makeFeedPost, type Moment } from '../avian/content.ts';
import type {
  AvianModel, CommentView, DealView, LifeEntry, NoteView, PhotoView, PostView, ShopItemView,
} from '../avian/model.ts';
import { lockedReason } from './actions.ts';
import { clockOf, daylightUntil } from './clock.ts';
import { dealDays, dealDuration } from './avian.ts';
import { labelOf } from './individuals.ts';
import type { BirdsState, Deal, NpcPost, Post } from './state.ts';

export interface AvianModelBuilder {
  /** The model for this state (the same object while nothing changed). */
  build(s: BirdsState): AvianModel;
}

function momentOf(s: BirdsState, p: Post): Moment {
  const m: Moment = { speciesId: p.species, stars: p.stars, tags: p.tags, lifer: p.tags.includes('LIFER') };
  const name = p.indiv ? s.individuals[p.indiv]?.name : null;
  if (name) m.name = name;
  return m;
}

function npcFresh(n: NpcPost): PostView {
  const v: PostView = { ...makeFeedPost(n.seed, n.postedAt, n.species ? [n.species] : undefined), id: n.id, postedAt: n.postedAt };
  if (n.day !== undefined) v.day = n.day;
  if (n.clock !== undefined) v.clock = n.clock;
  return v;
}

/** Daylight seconds a deal has left, live (the bar moves with the yard). */
function dealTimeLeft(s: BirdsState, d: Deal): number {
  if (d.state === 'offer') return daylightUntil(s, s.day.n);
  if (d.state === 'active') return daylightUntil(s, d.endDay);
  return 0;
}

/** A builder that keeps its caches between frames. */
export function createAvianModelBuilder(): AvianModelBuilder {
  let last: AvianModel | null = null;
  let lastState: BirdsState | null = null;
  const comments = new Map<string, CommentView[]>();
  const feed = new Map<string, PostView>();

  function commentsOf(s: BirdsState, p: Post): CommentView[] {
    let all = comments.get(p.id);
    if (!all) {
      all = commentsFor(momentOf(s, p), p.commentSeed, AVIAN.commentMax);
      comments.set(p.id, all);
    }
    const n = Math.min(all.length, Math.floor(p.creditedL / AVIAN.likesPerComment));
    return all.slice(0, n);
  }

  function npcView(n: NpcPost): PostView {
    let v = feed.get(n.id);
    if (!v) {
      v = npcFresh(n);
      feed.set(n.id, v);
    }
    return v;
  }

  return {
    build(s: BirdsState): AvianModel {
      if (last && lastState === s && last.rev === s.rev) {
        last.now = s.t;
        last.timeOfDay = clockOf(s);
        for (const v of last.deals) {
          if (v.state !== 'offer' && v.state !== 'active') continue;
          const d = s.deals.find((x) => x.id === v.id);
          if (d) v.timeLeft = Math.ceil(dealTimeLeft(s, d));
        }
        return last;
      }
      if (lastState !== s) {
        comments.clear();
        feed.clear();
      }
      lastState = s;
      last = buildAvianModel(s, { commentsOf: (p) => commentsOf(s, p), npcView });
      // forget cached pieces that left the game
      if (comments.size > s.posts.length + 20) {
        const ids = new Set(s.posts.map((p) => p.id));
        for (const k of comments.keys()) if (!ids.has(k)) comments.delete(k);
      }
      if (feed.size > s.feed.length + 20) {
        const ids = new Set(s.feed.map((p) => p.id));
        for (const k of feed.keys()) if (!ids.has(k)) feed.delete(k);
      }
      return last;
    },
  };
}

interface Pieces {
  commentsOf(p: Post): CommentView[];
  npcView(n: NpcPost): PostView;
}

function freshPieces(s: BirdsState): Pieces {
  return {
    commentsOf(p) {
      const all = commentsFor(momentOf(s, p), p.commentSeed, AVIAN.commentMax);
      return all.slice(0, Math.min(all.length, Math.floor(p.creditedL / AVIAN.likesPerComment)));
    },
    npcView: npcFresh,
  };
}

/**
 * Followers arriving over the last minute, from each post's daytime trickle.
 * Phase 2 credits followers overnight, so this stays small; Avian shows 0.
 */
export function followersRecent(s: BirdsState): number {
  const k = (x: number) => (x <= 0 ? 0 : 1 - Math.exp(-x / AVIAN.curve));
  let sum = 0;
  for (const p of s.posts) {
    if (p.slept) continue;
    const age = s.t - p.postedAt;
    sum += p.followers * AVIAN.dayFollowers * (k(age) - k(age - 60));
  }
  return Math.floor(sum);
}

/** Build the whole model from scratch. */
export function buildAvianModel(s: BirdsState, pieces: Pieces = freshPieces(s)): AvianModel {
  const posts: PostView[] = s.posts.map((p) => {
    const v: PostView = {
      id: p.id,
      handle: s.handle,
      name: s.displayName,
      mine: true,
      photoId: p.photoId,
      speciesId: p.species,
      caption: p.caption,
      postedAt: p.postedAt,
      likes: Math.floor(p.creditedL),
      followersGained: Math.floor(p.creditedF),
      comments: pieces.commentsOf(p),
      tags: p.tags,
      day: p.day,
      clock: p.clock,
    };
    const name = p.indiv ? s.individuals[p.indiv]?.name : null;
    if (name) v.birdName = name;
    if (p.sponsor) v.sponsored = p.sponsor;
    return v;
  });

  const feed: PostView[] = [...s.feed.map((n) => pieces.npcView(n)), ...posts].sort((a, b) => b.postedAt - a.postedAt);

  const roll: PhotoView[] = s.roll.map((p) => {
    const v: PhotoView = {
      id: p.id,
      takenAt: p.takenAt,
      speciesId: p.species,
      stars: p.stars,
      tags: p.tags,
      seed: p.seed,
      posted: p.posted,
      day: p.day,
      clock: p.clock,
    };
    const ind = p.indiv ? s.individuals[p.indiv] : undefined;
    if (ind && ind.bond !== 'stranger') {
      v.indivId = ind.id;
      v.birdLabel = labelOf(s, ind.id, ind.species);
    }
    return v;
  });

  const lifelist: LifeEntry[] = SPECIES.map((sp) => {
    const l = s.life[sp.id]!;
    const e: LifeEntry = { speciesId: sp.id, seen: l.seen, photographed: l.photographed, posted: l.posted, bestStars: l.bestStars };
    if (l.bestPhotoId) e.bestPhotoId = l.bestPhotoId;
    return e;
  });

  const order = { active: 0, offer: 1, done: 2, missed: 3 } as const;
  const deals: DealView[] = s.deals
    .map((d, i) => ({ d, i, left: dealTimeLeft(s, d) }))
    .sort((a, b) => order[a.d.state] - order[b.d.state] || (a.d.state === 'done' || a.d.state === 'missed' ? b.i - a.i : a.left - b.left))
    .map(({ d, left }) => {
      const v: DealView = {
        id: d.id,
        brand: d.brand,
        tagline: d.tagline,
        kind: d.kind,
        ask: d.ask,
        pay: d.pay,
        state: d.state,
        timeLeft: Math.ceil(left),
        duration: dealDuration(s, d),
        mods: d.mods.map((m) => ({ kind: m.kind, text: m.text })),
        sponsorId: d.sponsor,
        sponsorRound: d.round,
      };
      const days = dealDays(s, d);
      if (days > 0) v.days = days;
      if (d.caption) v.caption = d.caption;
      if (d.species) v.speciesId = d.species;
      if (d.seed) v.seed = d.seed;
      return v;
    });

  const shop: ShopItemView[] = [];
  for (const seed of SEEDS) {
    const owned = s.unlocked[seed.id];
    const v: ShopItemView = {
      id: seed.id,
      name: seed.name,
      blurb: seed.blurb,
      kind: 'seed',
      price: seed.unlock,
      owned,
      affordable: owned ? seed.bag > 0 && s.money >= seed.bag : s.money >= seed.unlock,
    };
    if (seed.id !== 'millet') {
      v.bagPrice = seed.bag;
      v.portions = s.portions[seed.id];
      v.bags = Math.ceil(s.portions[seed.id] / seed.portions);
    }
    shop.push(v);
  }
  for (const it of ITEMS) {
    const lock = s.owned[it.id] ? null : lockedReason(s, it.id);
    const v: ShopItemView = {
      id: it.id,
      name: it.name,
      blurb: it.blurb,
      kind: it.kind,
      price: it.price,
      owned: !!s.owned[it.id],
      affordable: s.money >= it.price,
    };
    if (lock) v.lockedReason = lock;
    shop.push(v);
  }

  const notes: NoteView[] = s.notes.map((n) => ({ id: n.id, at: n.at, kind: n.kind, text: n.text }));

  const unread = {
    home: s.feed.filter((n) => n.postedAt > s.read.home).length,
    deals: s.notes.filter((n) => (n.kind === 'deal' || n.kind === 'paid') && n.at > s.read.deals).length,
    profile: s.notes.filter((n) => (n.kind === 'likes' || n.kind === 'followers' || n.kind === 'comment' || n.kind === 'away') && n.at > s.read.profile).length,
  };

  const night = s.lastNight;
  return {
    rev: s.rev,
    now: s.t,
    handle: s.handle,
    displayName: s.displayName,
    followers: Math.floor(s.followers),
    followersRecent: 0,
    money: Math.floor(s.money),
    seedInHand: s.hand.pendingSeed ?? s.seedInHand,
    posts,
    feed,
    roll,
    lifelist,
    deals,
    shop,
    notes,
    unread,
    timeOfDay: clockOf(s),
    dealsFrom: DEALS.minFollowers,
    day: s.day.n,
    overnight: night ? { day: night.day, followers: night.followers, likes: night.likes, posts: night.posts } : null,
    adFatigue: s.adFatigue,
    reach: { tam: tamOf(s), base: TAM.base },
  };
}
