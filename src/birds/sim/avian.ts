// Avian, the social side: posts and what they earn, brand deals, the
// creator fund, other people's posts in the feed, and notes for the app.
import { AVIAN, DEALS } from '../numbers.ts';
import { SPECIES, speciesById, SEED_IDS, type SeedId } from '../species.ts';
import { dealAsk, dealBrand } from '../avian/content.ts';
import { expo, int, pickWeighted, range, u32 } from './rng.ts';
import type { BirdsState, Deal, Note, NpcPost, Photo, Post } from './state.ts';
import { NEVER } from './state.ts';
import type { DealKind } from '../avian/model.ts';

const RARITY_INDEX = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 } as const;

export function note(s: BirdsState, kind: Note['kind'], text: string): void {
  s.notes.unshift({ id: `n${s.ids.note++}`, at: s.t, kind, text });
  if (s.notes.length > AVIAN.notesKeep) s.notes.length = AVIAN.notesKeep;
  s.rev++;
}

function speciesName(id: string | null): string {
  return id ? speciesById(id).name : 'leaves';
}

// ------------------------------------------------------------ posting

/** How much a post of this photo is worth right now (before followers scale it). */
export function postValue(s: BirdsState, photo: Photo, at = s.t): number {
  const base = photo.species ? speciesById(photo.species).value : AVIAN.leavesValue;
  let novelty = 1;
  if (photo.species) {
    const life = s.life[photo.species];
    if (life && !life.posted) novelty = AVIAN.lifer;
    else {
      const recent = s.posts.slice(0, AVIAN.noveltyWindow).filter((p) => p.species === photo.species).length;
      novelty = 1 / (1 + AVIAN.noveltyDecay * recent);
    }
  }
  let v = base * (AVIAN.qualityBase + AVIAN.qualityGain * photo.q * photo.q) * novelty;
  if (at - s.lastPostAt < AVIAN.spamWindow) v *= AVIAN.spamFactor;
  return v;
}

export function followersFor(value: number, followers: number): number {
  return value * AVIAN.followerGain * Math.pow(1 + followers / AVIAN.followerScale, AVIAN.followerPow);
}

export function likesFor(newFollowers: number, followers: number, q: number): number {
  return newFollowers * AVIAN.likesPerFollower + AVIAN.likesReach * followers * (AVIAN.likesBase + q);
}

function dealMet(d: Deal, photo: Photo): boolean {
  switch (d.kind) {
    case 'stars3':
      return photo.stars >= 3;
    case 'handfed':
      return photo.tags.includes('HAND-FED');
    case 'wings':
      return photo.tags.includes('WINGS OPEN');
    case 'species':
      return photo.species === d.species;
    case 'seed':
      return photo.seed === d.seed && photo.species !== null;
  }
}

/** Post a photo from the roll. Returns the post, or null if it can't be posted. */
export function postPhoto(s: BirdsState, photoId: string, caption: string): Post | null {
  const photo = s.roll.find((p) => p.id === photoId);
  if (!photo || photo.posted) return null;
  const value = postValue(s, photo);
  const followers = followersFor(value, s.followers);
  const likes = likesFor(followers, s.followers, photo.q);
  const post: Post = {
    id: `post${s.ids.post++}`,
    photoId,
    species: photo.species,
    q: photo.q,
    stars: photo.stars,
    tags: photo.tags.filter((t) => t !== 'LIFER').concat(photo.species && !s.life[photo.species]?.posted ? ['LIFER'] : []),
    postedAt: s.t,
    value,
    followers,
    likes,
    creditedF: 0,
    creditedL: 0,
    commentSeed: u32(s.rng),
    caption,
    dealId: null,
  };
  s.posts.unshift(post);
  photo.posted = true;
  s.lastPostAt = s.t;
  if (photo.species) s.life[photo.species]!.posted = true;
  // the oldest-expiring active deal this post meets is paid
  const active = s.deals.filter((d) => d.state === 'active' && dealMet(d, photo)).sort((a, b) => a.timeLeft - b.timeLeft);
  const deal = active[0];
  if (deal) {
    deal.state = 'done';
    deal.timeLeft = 0;
    post.dealId = deal.id;
    s.money += deal.pay;
    note(s, 'paid', `${deal.brand} paid $${deal.pay} for your ${speciesName(photo.species)} post`);
  }
  s.rev++;
  return post;
}

/** Move each post's followers and likes along their curve; pay the creator fund. */
export function creditPosts(s: BirdsState): void {
  let changed = false;
  for (const p of s.posts) {
    if (p.creditedF >= p.followers && p.creditedL >= p.likes) continue;
    const k = 1 - Math.exp(-(s.t - p.postedAt) / AVIAN.curve);
    const done = k > 0.995;
    const tf = done ? p.followers : p.followers * k;
    const tl = done ? p.likes : p.likes * k;
    const df = tf - p.creditedF;
    const dl = tl - p.creditedL;
    const before = Math.floor(s.followers) + Math.floor(s.likes);
    if (df > 0) {
      s.followers += df;
      p.creditedF = tf;
    }
    if (dl > 0) {
      s.likes += dl;
      p.creditedL = tl;
    }
    if (Math.floor(s.followers) + Math.floor(s.likes) !== before) changed = true;
    if (done) note(s, 'likes', `Your ${speciesName(p.species)} post: ${Math.round(p.likes)} likes, +${Math.round(p.followers)} followers`);
  }
  const thousands = Math.floor(s.likes / 1000);
  if (thousands > s.fundPaid) {
    s.money += (thousands - s.fundPaid) * AVIAN.fundPerThousand;
    s.fundPaid = thousands;
    changed = true;
  }
  if (changed) s.rev++;
}

// ------------------------------------------------------------ brand deals

export function dealPay(difficulty: number, followers: number): number {
  return Math.max(5, Math.round(difficulty * DEALS.payGain * Math.pow(Math.max(1, followers), DEALS.payPow)));
}

const DEAL_KINDS: readonly DealKind[] = ['stars3', 'handfed', 'species', 'seed', 'wings'];

function makeDeal(s: BirdsState): Deal | null {
  const seen = SPECIES.filter((sp) => s.life[sp.id]?.seen);
  const paidSeeds = SEED_IDS.filter((id) => s.unlocked[id] && id !== 'millet');
  const kinds = DEAL_KINDS.filter((k) => (k === 'species' ? seen.length > 0 : k === 'seed' ? paidSeeds.length > 0 : true));
  const kind = kinds[int(s.rng, kinds.length)] ?? 'stars3';
  let difficulty: number = DEALS.difficulty[kind];
  let species: string | null = null;
  let seed: SeedId | null = null;
  if (kind === 'species') {
    // favour birds that come with what you have
    const w = seen.map((sp) => 1 / (1 + RARITY_INDEX[sp.rarity]));
    const sp = pickWeighted(s.rng, seen, w)!;
    species = sp.id;
    difficulty = Math.min(DEALS.difficultyMax, DEALS.difficulty.species + DEALS.speciesRarity * RARITY_INDEX[sp.rarity]);
  } else if (kind === 'seed') {
    seed = paidSeeds[int(s.rng, paidSeeds.length)] ?? 'sunflower';
  }
  const brand = dealBrand(u32(s.rng), kind);
  const window = range(s.rng, DEALS.timeMin, DEALS.timeMax);
  return {
    id: `d${s.ids.deal++}`,
    brand: brand.name,
    tagline: brand.tagline,
    kind,
    species,
    seed,
    ask: dealAsk(kind, species ?? undefined, seed ?? undefined),
    pay: dealPay(difficulty, s.followers),
    state: 'offer',
    timeLeft: DEALS.offerLife,
    window,
    mods: [],
  };
}

export function openDeals(s: BirdsState): number {
  return s.deals.filter((d) => d.state === 'offer' || d.state === 'active').length;
}

export function respondDeal(s: BirdsState, id: string, accept: boolean): boolean {
  const d = s.deals.find((x) => x.id === id);
  if (!d || d.state !== 'offer') return false;
  if (accept) {
    d.state = 'active';
    d.timeLeft = d.window;
  } else {
    s.deals = s.deals.filter((x) => x !== d);
  }
  s.rev++;
  return true;
}

/** Deal timers and new offers. Returns the number of accepted deals missed. */
export function stepDeals(s: BirdsState, dt: number): number {
  let missed = 0;
  const lapsed: Deal[] = [];
  for (const d of s.deals) {
    if (d.state !== 'offer' && d.state !== 'active') continue;
    const before = Math.ceil(d.timeLeft);
    d.timeLeft -= dt;
    if (d.timeLeft <= 0) {
      d.timeLeft = 0;
      if (d.state === 'active') {
        d.state = 'missed';
        missed++;
        note(s, 'deal', `Missed: ${d.brand}'s deal ran out`);
      } else {
        lapsed.push(d);
      }
      s.rev++;
    } else if (Math.ceil(d.timeLeft) !== before) {
      s.rev++;
    }
  }
  // a lapsed offer just goes; history keeps the last few done or missed deals
  if (lapsed.length) s.deals = s.deals.filter((d) => !lapsed.includes(d));
  const history = s.deals.filter((d) => d.state === 'done' || d.state === 'missed');
  if (history.length > 8) {
    const drop = new Set(history.slice(0, history.length - 8));
    s.deals = s.deals.filter((d) => !drop.has(d));
  }

  if (s.followers >= DEALS.minFollowers && s.nextDealAt >= NEVER) s.nextDealAt = s.t + DEALS.firstAfter;
  if (s.t >= s.nextDealAt) {
    if (openDeals(s) < DEALS.maxOpen) {
      const d = makeDeal(s);
      if (d) {
        s.deals.push(d);
        note(s, 'deal', `${d.brand}: ${d.ask}. $${d.pay}`);
      }
    }
    s.nextDealAt = s.t + DEALS.every + range(s.rng, -DEALS.jitter, DEALS.jitter);
  }
  return missed;
}

// ------------------------------------------------------------ other people's posts

function npcPost(s: BirdsState, at: number): NpcPost {
  const weights = SPECIES.map((sp) => [1, 0.6, 0.35, 0.15, 0.05][RARITY_INDEX[sp.rarity]]!);
  const sp = pickWeighted(s.rng, SPECIES, weights);
  const likes = Math.round(Math.exp(range(s.rng, Math.log(40), Math.log(6000))));
  return { id: `f${s.ids.npc++}`, seed: u32(s.rng), species: sp?.id ?? null, postedAt: at, likes };
}

export function seedFeed(s: BirdsState): void {
  for (let i = 6; i >= 1; i--) s.feed.unshift(npcPost(s, -i * range(s.rng, 120, 900)));
  s.feed.sort((a, b) => b.postedAt - a.postedAt);
  s.nextFeedAt = s.t + expo(s.rng, 1 / AVIAN.feedEvery);
}

export function stepFeed(s: BirdsState): void {
  if (s.t < s.nextFeedAt) return;
  s.feed.unshift(npcPost(s, s.t));
  if (s.feed.length > AVIAN.feedKeep) s.feed.length = AVIAN.feedKeep;
  s.nextFeedAt = s.t + expo(s.rng, 1 / AVIAN.feedEvery);
  s.rev++;
}

/** Other people kept posting while you were away: up to a feed's worth, spread over the gap. */
export function feedAway(s: BirdsState, from: number, to: number): void {
  const n = Math.min(AVIAN.feedKeep, Math.floor((to - from) / AVIAN.feedEvery));
  const times: number[] = [];
  for (let i = 0; i < n; i++) times.push(range(s.rng, Math.max(from, to - AVIAN.feedEvery * AVIAN.feedKeep), to));
  times.sort((a, b) => a - b);
  for (const at of times) s.feed.unshift(npcPost(s, at));
  s.feed.sort((a, b) => b.postedAt - a.postedAt);
  if (s.feed.length > AVIAN.feedKeep) s.feed.length = AVIAN.feedKeep;
  s.nextFeedAt = to + expo(s.rng, 1 / AVIAN.feedEvery);
  if (n > 0) s.rev++;
}
