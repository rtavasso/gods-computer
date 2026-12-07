// Avian, the social side (Riley's doc, Avian, followers and brand deals):
// posts and what they earn (likes trickle in through the day, followers land
// overnight), the audience's taste for novelty and its fatigue with sponsored
// posts, deals as handicaps from recurring sponsors (sponsors.ts), the
// creator fund, other people's posts, and notes for the app.
import { AVIAN, DAY, DEALS, TAM } from '../numbers.ts';
import { SPECIES, speciesById } from '../species.ts';
import { expo, pickWeighted, range, u32 } from './rng.ts';
import { clockOf, daylightUntil } from './clock.ts';
import { modLevel } from './mods.ts';
import { onSponsored, labelOf } from './individuals.ts';
import { photoMeets, SPONSORS } from './sponsors.ts';
import { commas, headroom, tamOf } from './reach.ts';
import type { BirdsState, Deal, Note, NpcPost, Photo, Post } from './state.ts';

const RARITY_INDEX = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 } as const;

export function note(s: BirdsState, kind: Note['kind'], text: string): void {
  s.notes.unshift({ id: `n${s.ids.note++}`, at: s.t, kind, text });
  if (s.notes.length > AVIAN.notesKeep) s.notes.length = AVIAN.notesKeep;
  s.rev++;
}

function speciesName(id: string | null): string {
  return id ? speciesById(id).name : 'leaves';
}

// ------------------------------------------------------------ deals in play

/** Accepted deals running now. */
export function activeDeals(s: BirdsState): Deal[] {
  return s.deals.filter((d) => d.state === 'active');
}

/** The deal a post of this photo would count toward: the one ending soonest that it meets (one deal per post; a deal paid up front asks for none). */
export function dealFor(s: BirdsState, photo: Photo): Deal | null {
  let best: Deal | null = null;
  for (const d of s.deals) {
    if (d.state !== 'active' || d.advance || !photoMeets(s, d, photo)) continue;
    if (!best || d.endDay < best.endDay || (d.endDay === best.endDay && d.id < best.id)) best = d;
  }
  return best;
}

/** The brand a post of this photo is for, if it's sponsored: a deal it counts toward, or a mandated caption. */
export function sponsorOf(s: BirdsState, photo: Photo): string | null {
  const d = dealFor(s, photo) ?? s.deals.find((x) => x.state === 'active' && x.caption !== null) ?? null;
  return d ? d.brand : null;
}

// ------------------------------------------------------------ posting

/** How much a post of this photo is worth right now (before followers scale it). */
export function postValue(s: BirdsState, photo: Photo): number {
  const base = photo.species ? speciesById(photo.species).value : AVIAN.leavesValue;
  const ind = photo.indiv ? s.individuals[photo.indiv] : undefined;
  const named = ind?.bond === 'named';
  let novelty = 1;
  if (photo.species) {
    const life = s.life[photo.species];
    if (life && !life.posted) novelty = AVIAN.lifer;
    else {
      const recent = s.posts.slice(0, AVIAN.noveltyWindow);
      if (named) {
        // the audience knows your named birds: they're worth more, and tire of them slower
        const n = recent.filter((p) => p.indiv === photo.indiv).length;
        novelty = AVIAN.namedBonus / (1 + AVIAN.noveltyDecay * AVIAN.namedNovelty * n);
      } else {
        const n = recent.filter((p) => p.species === photo.species).length;
        novelty = 1 / (1 + AVIAN.noveltyDecay * n);
      }
    }
  }
  let v = base * (AVIAN.qualityBase + AVIAN.qualityGain * photo.q * photo.q) * novelty;
  // a few posts a day land; a flood of them doesn't
  const over = s.today.posted + 1 - AVIAN.postsPerDay;
  if (over > 0) v /= 1 + AVIAN.overPost * over;
  // a mandated filter, a sponsor's week of one species, a tired audience
  if (photo.filter > 0) v *= 1 - DEALS.filterCost;
  const only = s.deals.find((d) => d.state === 'active' && d.mods.some((m) => m.kind === 'species-only'));
  if (only) {
    const idx = only.mods.find((m) => m.kind === 'species-only')!.v;
    if (SPECIES[idx]?.id !== photo.species) v *= DEALS.speciesOnlyOthers;
  }
  if (sponsorOf(s, photo)) v *= 1 - AVIAN.adCut * s.adFatigue;
  return v;
}

export function followersFor(value: number, followers: number): number {
  return value * AVIAN.followerGain * Math.pow(1 + followers / AVIAN.followerScale, AVIAN.followerPow);
}

export function likesFor(newFollowers: number, followers: number, q: number): number {
  return newFollowers * AVIAN.likesPerFollower + AVIAN.likesReach * followers * (AVIAN.likesBase + q);
}

/** Post a photo from the roll. Returns the post, or null if it can't be posted. */
export function postPhoto(s: BirdsState, photoId: string, caption: string): Post | null {
  const photo = s.roll.find((p) => p.id === photoId);
  if (!photo || photo.posted) return null;
  const value = postValue(s, photo);
  // step 6: only the bird people who don't follow you yet can (the market you can reach)
  const raw = followersFor(value, s.followers);
  const followers = raw * headroom(s);
  const likes = likesFor(raw, s.followers, photo.q);
  const deal = dealFor(s, photo);
  const brand = sponsorOf(s, photo);
  // a mandated caption goes on every post while its deal runs (Avian adds it; a caption that came without it gets it here)
  let text = caption;
  for (const d of activeDeals(s)) if (d.caption && !text.includes(d.caption)) text = text ? `${text} ${d.caption}` : d.caption;
  const lifer = !!(photo.species && !s.life[photo.species]?.posted);
  const post: Post = {
    id: `post${s.ids.post++}`,
    photoId,
    species: photo.species,
    indiv: photo.indiv,
    q: photo.q,
    stars: photo.stars,
    tags: photo.tags.filter((t) => t !== 'LIFER').concat(lifer ? ['LIFER'] : []),
    postedAt: s.t,
    day: s.day.n,
    clock: clockOf(s),
    value,
    followers,
    likes,
    creditedF: 0,
    creditedL: 0,
    slept: false,
    commentSeed: u32(s.rng),
    caption: text,
    dealId: deal ? deal.id : null,
    sponsor: brand,
  };
  s.posts.unshift(post);
  photo.posted = true;
  s.lastPostAt = s.t;
  s.today.posted++;
  if (photo.species) s.life[photo.species]!.posted = true;

  if (brand) {
    // the audience tires of ads; cashing in a bird you know costs a little of its trust
    s.adFatigue = Math.min(1, s.adFatigue + AVIAN.adStep);
    s.today.sponsored++;
    onSponsored(s, photo.indiv);
  }
  if (deal) {
    deal.got++;
    if (deal.got >= deal.count) {
      deal.state = 'done';
      deal.timeLeft = 0;
      s.money += deal.pay;
      note(s, 'paid', `${deal.brand} paid $${deal.pay}`);
    } else {
      note(s, 'deal', `${deal.brand}: ${deal.got} of ${deal.count} posts`);
    }
  }
  s.rev++;
  return post;
}

/** Through the day a post's likes trickle in (followers mostly wait for the night). */
export function creditPosts(s: BirdsState): void {
  let changed = false;
  let tam = -1;
  for (const p of s.posts) {
    if (p.slept) continue;
    const k = 1 - Math.exp(-(s.t - p.postedAt) / AVIAN.curve);
    const tf = p.followers * AVIAN.dayFollowers * k;
    const tl = p.likes * AVIAN.dayLikes * k;
    const before = Math.floor(s.followers) + Math.floor(s.likes);
    if (tf > p.creditedF) {
      // never past the market you can reach
      if (tam < 0) tam = tamOf(s);
      const add = Math.min(tf - p.creditedF, Math.max(0, tam - s.followers));
      s.followers += add;
      p.creditedF = tf;
    }
    if (tl > p.creditedL) {
      s.likes += tl - p.creditedL;
      p.creditedL = tl;
    }
    if (Math.floor(s.followers) + Math.floor(s.likes) !== before) changed = true;
  }
  if (payFund(s) || changed) s.rev++;
}

/** The night: every post that hadn't had its night gets the rest of what it brings. */
export function creditNight(s: BirdsState): { followers: number; likes: number; posts: number } {
  let followers = 0;
  let likes = 0;
  let posts = 0;
  // the night's followers never take you past the market you can reach (growth already slows near it)
  let owed = 0;
  for (const p of s.posts) if (!p.slept) owed += Math.max(0, p.followers - p.creditedF);
  const room = Math.max(0, tamOf(s) - s.followers);
  const share = owed > room ? room / owed : 1;
  for (const p of s.posts) {
    if (p.slept) continue;
    const df = Math.max(0, p.followers - p.creditedF) * share;
    if (share < 1) p.followers = p.creditedF + df;
    const dl = Math.max(0, p.likes - p.creditedL);
    followers += df;
    likes += dl;
    s.followers += df;
    s.likes += dl;
    p.creditedF = p.followers;
    p.creditedL = p.likes;
    p.slept = true;
    posts++;
  }
  payFund(s);
  s.rev++;
  return { followers, likes, posts };
}

/** Creator fund: dollars per thousand likes. */
function payFund(s: BirdsState): boolean {
  const thousands = Math.floor(s.likes / 1000);
  if (thousands <= s.fundPaid) return false;
  s.money += (thousands - s.fundPaid) * AVIAN.fundPerThousand;
  s.fundPaid = thousands;
  return true;
}

/** Too many sponsored posts cost followers overnight (the audience is fickle). Returns followers lost. */
export function adNight(s: BirdsState): number {
  let lost = 0;
  if (s.adFatigue > AVIAN.adLose && s.today.sponsored > 0) {
    lost = Math.floor(AVIAN.adLoseShare * s.followers * ((s.adFatigue - AVIAN.adLose) / (1 - AVIAN.adLose)));
    s.followers = Math.max(0, s.followers - lost);
  }
  s.adFatigue = Math.max(0, s.adFatigue - AVIAN.adFade);
  return lost;
}

// ------------------------------------------------------------ brand deals

export function openDeals(s: BirdsState): number {
  return s.deals.filter((d) => d.state === 'offer' || d.state === 'active').length;
}

/** Accept or decline an offer. One or two run at a time (Riley's doc). */
export function respondDeal(s: BirdsState, id: string, accept: boolean): boolean {
  const d = s.deals.find((x) => x.id === id);
  if (!d || d.state !== 'offer') return false;
  if (accept) {
    if (activeDeals(s).length >= DEALS.maxActive) return false;
    d.state = 'active';
    // the day you accept counts, unless it's already evening
    d.endDay = s.day.n + d.window - (s.day.phase === 'morning' || s.day.phase === 'yard' ? 1 : 0);
    note(s, 'deal', `${d.brand}: ${d.ask}`);
    if (d.advance) {
      // paid up front (Perchance's deal): the handicaps are the price
      s.money += d.pay;
      note(s, 'paid', `${d.brand} paid $${d.pay} up front`);
    }
  } else {
    // declined: they'll come back another time with the same ask
    s.sponsorRounds[d.sponsor] = Math.max(0, (s.sponsorRounds[d.sponsor] ?? 1) - 1);
    s.deals = s.deals.filter((x) => x !== d);
  }
  refreshDealTimes(s);
  s.rev++;
  return true;
}

/** Days a deal has (Avian's DealView.days): an offer, how long it runs once accepted; an active deal, days left counting today. */
export function dealDays(s: BirdsState, d: Deal): number {
  if (d.state === 'offer') return d.window;
  if (d.state === 'active') return Math.max(1, d.endDay - s.day.n + 1);
  return 0;
}

/** Daylight seconds left on each open deal (what Avian's countdown bar shows). */
export function refreshDealTimes(s: BirdsState): void {
  for (const d of s.deals) {
    if (d.state === 'offer') d.timeLeft = daylightUntil(s, s.day.n);
    else if (d.state === 'active') d.timeLeft = daylightUntil(s, d.endDay);
    else d.timeLeft = 0;
  }
}

/** Full daylight a deal state runs, for the countdown bar. */
export function dealDuration(s: BirdsState, d: Deal): number {
  if (d.state === 'offer') return DAY.yardLen;
  if (d.state === 'active') return Math.max(DAY.yardLen, (d.endDay - Math.max(d.offeredDay, 1) + 1) * DAY.yardLen);
  return DAY.yardLen;
}

/** The night ends deals: unanswered offers lapse, accepted ones past their last day are missed. Returns deals missed. */
export function dealsNight(s: BirdsState): number {
  let missed = 0;
  const n = s.day.n;
  const lapsed: Deal[] = [];
  for (const d of s.deals) {
    if (d.state === 'offer' && d.offeredDay <= n) lapsed.push(d);
    else if (d.state === 'active' && d.endDay <= n && d.advance) {
      // a deal paid up front just ends
      d.state = 'done';
      d.timeLeft = 0;
      note(s, 'deal', `${d.brand}: that’s the end of it`);
    } else if (d.state === 'active' && d.endDay <= n) {
      d.state = 'missed';
      d.timeLeft = 0;
      missed++;
      note(s, 'deal', `Missed: ${d.brand} wanted ${d.count > 1 ? `${d.count} posts` : 'a post'} by yesterday`);
    }
  }
  if (lapsed.length) {
    // an offer you let lapse comes back another time
    for (const d of lapsed) s.sponsorRounds[d.sponsor] = Math.max(0, (s.sponsorRounds[d.sponsor] ?? 1) - 1);
    s.deals = s.deals.filter((d) => !lapsed.includes(d));
  }
  // history keeps the last few done or missed deals
  const history = s.deals.filter((d) => d.state === 'done' || d.state === 'missed');
  if (history.length > 8) {
    const drop = new Set(history.slice(0, history.length - 8));
    s.deals = s.deals.filter((d) => !drop.has(d));
  }
  return missed;
}

/** Avian's word, once per ceiling, that most bird people around here already follow you. */
export function reachNote(s: BirdsState): void {
  const tam = tamOf(s);
  if (s.sanctuary.tamNoted >= tam || s.followers < TAM.noteAt * tam) return;
  s.sanctuary.tamNoted = tam;
  note(s, 'followers', `Growth is slowing: most of the bird people around here (${commas(s.followers)} of ${commas(tam)}) already follow you`);
}

/** One line for a sponsor's new offer. */
export function offerNote(s: BirdsState, d: Deal): void {
  const sp = SPONSORS.find((x) => x.id === d.sponsor);
  const again = d.round > 1 ? ' (they’re back)' : '';
  note(s, 'deal', `${sp?.name ?? d.brand}${again}: ${d.ask}. $${d.pay}`);
}

/** Labels for a deal that wants a named bird ('Pip'), for its card. */
export function dealBirdLabel(s: BirdsState, d: Deal): string | null {
  return d.indiv ? labelOf(s, d.indiv, s.individuals[d.indiv]?.species ?? 'house-sparrow') : null;
}

/** The strongest filter on photos right now (1 … 3), 0 none. */
export function filterNow(s: BirdsState): number {
  return Math.round(modLevel(s, 'filter'));
}

// ------------------------------------------------------------ other people's posts

function npcPost(s: BirdsState, at: number, day = s.day.n, clock = clockOf(s)): NpcPost {
  const weights = SPECIES.map((sp) => [1, 0.6, 0.35, 0.15, 0.05][RARITY_INDEX[sp.rarity]]!);
  const sp = pickWeighted(s.rng, SPECIES, weights);
  const likes = Math.round(Math.exp(range(s.rng, Math.log(40), Math.log(6000))));
  return { id: `f${s.ids.npc++}`, seed: u32(s.rng), species: sp?.id ?? null, postedAt: at, likes, day, clock };
}

/** A new game's feed: a few posts from yesterday evening and this morning. */
export function seedFeed(s: BirdsState): void {
  for (let i = 6; i >= 1; i--) {
    const back = i * range(s.rng, 120, 900);
    const clock = 6.5 * 3600 - back * 6;
    s.feed.unshift(npcPost(s, -back, clock < 0 ? s.day.n - 1 : s.day.n, clock < 0 ? clock + 86400 : clock));
  }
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

/** Other people kept posting while you were away (or overnight): up to a feed's worth. */
export function feedAway(s: BirdsState, from: number, to: number, count?: number): void {
  const n = Math.min(AVIAN.feedKeep, count ?? Math.floor((to - from) / AVIAN.feedEvery));
  const times: number[] = [];
  for (let i = 0; i < n; i++) times.push(range(s.rng, Math.max(from, to - AVIAN.feedEvery * AVIAN.feedKeep), to));
  times.sort((a, b) => a - b);
  for (const at of times) s.feed.unshift(npcPost(s, at));
  s.feed.sort((a, b) => b.postedAt - a.postedAt);
  if (s.feed.length > AVIAN.feedKeep) s.feed.length = AVIAN.feedKeep;
  s.nextFeedAt = to + expo(s.rng, 1 / AVIAN.feedEvery);
  if (n > 0) s.rev++;
}

/** Overnight posts in the feed, stamped through last night. */
export function feedNight(s: BirdsState): void {
  const n = 4 + Math.floor(range(s.rng, 0, 4));
  for (let i = 0; i < n; i++) {
    const clock = range(s.rng, 19 * 3600, 23.9 * 3600);
    s.feed.unshift(npcPost(s, s.t - range(s.rng, 0, 1), s.day.n, clock));
  }
  s.feed.sort((a, b) => b.postedAt - a.postedAt);
  if (s.feed.length > AVIAN.feedKeep) s.feed.length = AVIAN.feedKeep;
  s.rev++;
}
