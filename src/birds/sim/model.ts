// The Avian app's view of the game (src/birds/avian/model.ts's AvianModel),
// built from the sim state. Cheap per frame: when s.rev hasn't moved the last
// model comes back as is (only `now` updates), and per-post pieces (comments,
// other people's posts) are cached by id.
import { SPECIES } from '../species.ts';
import { SEEDS } from '../seeds.ts';
import { ITEMS } from '../shop.ts';
import { AVIAN, DEALS } from '../numbers.ts';
import { commentsFor, makeFeedPost, type Moment } from '../avian/content.ts';
import type {
  AvianModel, CommentView, DealView, LifeEntry, NoteView, PhotoView, PostView, ShopItemView,
} from '../avian/model.ts';
import { lockedReason } from './actions.ts';
import type { BirdsState, NpcPost, Post } from './state.ts';

export interface AvianModelBuilder {
  /** The model for this state (the same object while nothing changed). */
  build(s: BirdsState): AvianModel;
}

/** A builder that keeps its caches between frames. */
export function createAvianModelBuilder(): AvianModelBuilder {
  let last: AvianModel | null = null;
  let lastState: BirdsState | null = null;
  const comments = new Map<string, CommentView[]>();
  const feed = new Map<string, PostView>();

  function commentsOf(p: Post): CommentView[] {
    let all = comments.get(p.id);
    if (!all) {
      const m: Moment = { speciesId: p.species, stars: p.stars, tags: p.tags, lifer: p.tags.includes('LIFER') };
      all = commentsFor(m, p.commentSeed, AVIAN.commentMax);
      comments.set(p.id, all);
    }
    const n = Math.min(all.length, Math.floor(p.creditedL / AVIAN.likesPerComment));
    return all.slice(0, n);
  }

  function npcView(n: NpcPost): PostView {
    let v = feed.get(n.id);
    if (!v) {
      v = { ...makeFeedPost(n.seed, n.postedAt, n.species ? [n.species] : undefined), id: n.id, postedAt: n.postedAt };
      feed.set(n.id, v);
    }
    return v;
  }

  return {
    build(s: BirdsState): AvianModel {
      if (last && lastState === s && last.rev === s.rev) {
        last.now = s.t;
        return last;
      }
      if (lastState !== s) {
        comments.clear();
        feed.clear();
      }
      lastState = s;
      last = buildAvianModel(s, { commentsOf, npcView });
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

const FRESH: Pieces = {
  commentsOf(p) {
    const m: Moment = { speciesId: p.species, stars: p.stars, tags: p.tags, lifer: p.tags.includes('LIFER') };
    const all = commentsFor(m, p.commentSeed, AVIAN.commentMax);
    return all.slice(0, Math.min(all.length, Math.floor(p.creditedL / AVIAN.likesPerComment)));
  },
  npcView(n) {
    return { ...makeFeedPost(n.seed, n.postedAt, n.species ? [n.species] : undefined), id: n.id, postedAt: n.postedAt };
  },
};

/** Followers arriving over the last minute, from each post's curve. */
export function followersRecent(s: BirdsState): number {
  const k = (x: number) => (x <= 0 ? 0 : 1 - Math.exp(-x / AVIAN.curve));
  let sum = 0;
  for (const p of s.posts) {
    const age = s.t - p.postedAt;
    if (age > 60 + AVIAN.curve * 6) continue;
    sum += p.followers * (k(age) - k(age - 60));
  }
  return Math.floor(sum);
}

/** Build the whole model from scratch. */
export function buildAvianModel(s: BirdsState, pieces: Pieces = FRESH): AvianModel {
  const posts: PostView[] = s.posts.map((p) => ({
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
  }));

  const feed: PostView[] = [...s.feed.map((n) => pieces.npcView(n)), ...posts].sort((a, b) => b.postedAt - a.postedAt);

  const roll: PhotoView[] = s.roll.map((p) => ({
    id: p.id,
    takenAt: p.takenAt,
    speciesId: p.species,
    stars: p.stars,
    tags: p.tags,
    seed: p.seed,
    posted: p.posted,
  }));

  const lifelist: LifeEntry[] = SPECIES.map((sp) => {
    const l = s.life[sp.id]!;
    const e: LifeEntry = { speciesId: sp.id, seen: l.seen, photographed: l.photographed, posted: l.posted, bestStars: l.bestStars };
    if (l.bestPhotoId) e.bestPhotoId = l.bestPhotoId;
    return e;
  });

  const order = { active: 0, offer: 1, done: 2, missed: 3 } as const;
  const deals: DealView[] = s.deals
    .map((d, i) => ({ d, i }))
    .sort((a, b) => order[a.d.state] - order[b.d.state] || (a.d.state === 'done' || a.d.state === 'missed' ? b.i - a.i : a.d.timeLeft - b.d.timeLeft))
    .map(({ d }) => {
      const v: DealView = {
        id: d.id,
        brand: d.brand,
        tagline: d.tagline,
        kind: d.kind,
        ask: d.ask,
        pay: d.pay,
        state: d.state,
        timeLeft: Math.ceil(d.timeLeft),
      };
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

  return {
    rev: s.rev,
    now: s.t,
    handle: s.handle,
    displayName: s.displayName,
    followers: Math.floor(s.followers),
    followersRecent: followersRecent(s),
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
    dealsFrom: DEALS.minFollowers,
  };
}
