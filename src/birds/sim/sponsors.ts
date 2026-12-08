// Brand deals as handicaps (Riley's doc, Avian, followers and brand deals): a
// deal never adds a system, it handicaps one step of the core loop. Each is
// a modifier, a payout and a duration, from a small cast of recurring
// sponsors who come back asking more each time (they escalate in absurdity),
// and who ask for your named birds once the audience knows them: a deal can
// ask you to cash in a relationship. Offers arrive overnight; one or two run
// at a time. Every sponsor here is invented.
import { DEALS, PERCHANCE } from '../numbers.ts';
import { SPECIES, speciesById, type SeedId } from '../species.ts';
import { pickWeighted } from './rng.ts';
import type { DealKind } from '../avian/model.ts';
import type { DealMod, DealModKind } from '../contract.ts';
import type { BirdsState, Deal, DealNeed, Photo } from './state.ts';

const RARITY_INDEX = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 } as const;

/** The filters a 'filter' deal puts on photos (index = DealMod.v). The scene draws them. */
export const FILTERS = ['', 'Golden Hour Pro', 'Vivid+', 'Throwback'] as const;

interface Ctx {
  /** Your most trusted named bird, if any. */
  named: { id: string; name: string; species: string } | null;
  /** A common species you've seen (for species-only deals). */
  common: string;
}

interface Offer {
  need: DealNeed;
  count: number;
  ask: string;
  mods: Array<[DealModKind, number, string]>;
  caption?: string;
  species?: string | null;
  seed?: SeedId | null;
  indiv?: string | null;
}

interface Sponsor {
  id: string;
  name: string;
  tagline: string;
  /** Followers before they first write; each round after asks this × (1 + 1.5 × rounds so far). */
  from: number;
  offer(round: number, c: Ctx): Offer;
}

function plural(short: string): string {
  return /(ch|sh|s|x)$/.test(short) ? `${short}es` : `${short}s`;
}

function namedOr(c: Ctx, withBird: (n: NonNullable<Ctx['named']>) => Offer, without: Offer): Offer {
  return c.named ? withBird(c.named) : without;
}

export const SPONSORS: readonly Sponsor[] = [
  {
    id: 'wristpal',
    name: 'WristPal',
    tagline: 'Every heartbeat, tracked.',
    from: DEALS.minFollowers,
    offer(r, c) {
      if (r === 1) return { need: 'handfed', count: 1, ask: 'Post a hand-fed photo while wearing the WristPal Lite', mods: [['watch', 0.4, 'Wear the WristPal Lite on your seed wrist']] };
      if (r === 2)
        return {
          need: 'handfed', count: 2, ask: 'Post two hand-fed photos wearing the WristPal Pro',
          mods: [['watch', 0.7, 'Wear the WristPal Pro (it’s heavier)'], ['caption', 1, 'Caption every post: “Resting heart rate: birdwatching. #WristPalMoments”']],
          caption: 'Resting heart rate: birdwatching. #WristPalMoments',
        };
      return namedOr(
        c,
        (n) => ({ need: 'named', count: 1, ask: `Post ${n.name} on your hand, WristPal Ultra in view`, mods: [['watch', 1, 'Wear the WristPal Ultra (all three bands)']], indiv: n.id }),
        { need: 'handfed', count: 3, ask: 'Post three hand-fed photos wearing the WristPal Ultra', mods: [['watch', 1, 'Wear the WristPal Ultra (all three bands)']] },
      );
    },
  },
  {
    id: 'heartychirp',
    name: 'HeartyChirp Seed Co.',
    tagline: 'Seed. Mostly.',
    from: DEALS.minFollowers,
    offer(r, c) {
      const mods: Offer['mods'] = [['sponsor-seed', 1, 'Feed HeartyChirp Value Mix (birds find it so-so)']];
      if (r === 1) return { need: 'handfed', count: 1, ask: 'Post a bird eating HeartyChirp from your hand', mods };
      if (r === 2)
        return {
          need: 'handfed', count: 2, ask: 'Post two birds eating HeartyChirp from your hand',
          mods: [...mods, ['caption', 1, 'Caption every post: “Birds can’t get enough of HeartyChirp! #ad”']],
          caption: 'Birds can’t get enough of HeartyChirp! #ad',
        };
      return namedOr(
        c,
        (n) => ({ need: 'named', count: 1, ask: `Post ${n.name} eating HeartyChirp from your hand`, mods: [['sponsor-seed', 1, 'Feed HeartyChirp Value Mix Plus (now with more filler)']], indiv: n.id }),
        { need: 'handfed', count: 3, ask: 'Post three birds eating HeartyChirp', mods },
      );
    },
  },
  {
    id: 'basicbird',
    name: 'BasicBird Apparel',
    tagline: 'Look like you know birds.',
    from: 250,
    offer(r, c) {
      const sp = c.named && r >= 3 ? c.named.species : c.common;
      const short = speciesById(sp).short;
      const only: [DealModKind, number, string] = ['species-only', SPECIES.findIndex((x) => x.id === sp), `${plural(short)[0]!.toUpperCase()}${plural(short).slice(1)} only this week (other birds earn less)`];
      if (r === 1) return { need: 'species', count: 1, ask: `Post a photo of a ${short}`, mods: [only], species: sp };
      if (r === 2)
        return {
          need: 'species', count: 2, ask: `Post two ${plural(short)}`, species: sp,
          mods: [only, ['caption', 1, 'Caption every post: “Outfit by BasicBird. Bird by nature.”']],
          caption: 'Outfit by BasicBird. Bird by nature.',
        };
      return namedOr(
        c,
        (n) => ({ need: 'named', count: 1, ask: `Post ${n.name} for the BasicBird lookbook`, mods: [only], indiv: n.id, species: sp }),
        { need: 'species', count: 3, ask: `Post three ${plural(short)}`, mods: [only], species: sp },
      );
    },
  },
  {
    id: 'fizzle',
    name: 'Fizzle Volt',
    tagline: 'Energy for people who need it.',
    from: 400,
    offer(r, c) {
      if (r === 1) return { need: 'stars3', count: 1, ask: 'Post a 3-star photo, fully charged', mods: [['energy', 0.4, 'Drink a can of Fizzle Volt before you go out']] };
      if (r === 2)
        return {
          need: 'product', count: 1, ask: 'Post a bird with a can of Fizzle Volt in the shot',
          mods: [['energy', 0.7, 'Drink two cans of Fizzle Volt'], ['product', 1, 'Keep a can of Fizzle Volt in the shot (it’s on the grass by your hand)']],
        };
      return namedOr(
        c,
        (n) => ({
          need: 'named', count: 1, ask: `Post ${n.name} with a can of Fizzle Volt Max`, indiv: n.id,
          mods: [['energy', 1, 'Drink Fizzle Volt Max (three cans’ worth)'], ['product', 1, 'A can of Fizzle Volt Max in the shot']],
        }),
        { need: 'product', count: 2, ask: 'Post two birds with Fizzle Volt Max in the shot', mods: [['energy', 1, 'Drink Fizzle Volt Max (three cans’ worth)'], ['product', 1, 'A can in every shot']] },
      );
    },
  },
  {
    id: 'lumen',
    name: 'Lumen+',
    tagline: 'Make every moment content.',
    from: 600,
    offer(r) {
      const f = Math.min(3, r);
      const quota = r + 1;
      const mods: Offer['mods'] = [['filter', f, `${FILTERS[f]} on every photo`], ['quota', quota, `Post ${quota} photos before it ends`]];
      if (r >= 3) {
        mods.push(['caption', 1, 'Caption every post: “Shot on Lumen+. Reality, improved.”']);
        return { need: 'any', count: quota, ask: `Post ${quota} photos with the ${FILTERS[f]} filter`, mods, caption: 'Shot on Lumen+. Reality, improved.' };
      }
      return { need: 'any', count: quota, ask: `Post ${quota} photos with the ${FILTERS[f]} filter`, mods };
    },
  },
];

export function sponsorById(id: string): Sponsor | undefined {
  return SPONSORS.find((x) => x.id === id);
}

/** The Avian card's kind (the closest of its five). */
function kindFor(need: DealNeed): DealKind {
  switch (need) {
    case 'stars3':
    case 'handfed':
    case 'species':
    case 'seed':
    case 'wings':
      return need;
    case 'named':
      return 'handfed';
    default:
      return 'stars3';
  }
}

const NEED_DIFFICULTY: Record<DealNeed, number> = { stars3: 0.8, handfed: 1, species: 1.1, seed: 1, wings: 1.4, named: 1.3, product: 1.2, any: 0.45 };
const MOD_WEIGHT: Record<DealModKind, number> = { 'sponsor-seed': 0.3, watch: 0.35, energy: 0.35, product: 0.2, filter: 0.1, quota: 0, caption: 0.15, 'species-only': 0.25 };

/** What a deal pays: harder asks, heavier handicaps, later rounds and your named birds pay more; so do more followers. */
export function dealPayFor(followers: number, need: DealNeed, count: number, mods: readonly DealMod[], round: number, species: string | null, named: boolean): number {
  let d = NEED_DIFFICULTY[need] * (1 + 0.6 * (count - 1));
  if (need === 'species' && species) d = Math.min(DEALS.difficultyMax, d + DEALS.speciesRarity * RARITY_INDEX[speciesById(species).rarity]);
  for (const m of mods) d *= 1 + MOD_WEIGHT[m.kind] * (m.kind === 'quota' || m.kind === 'species-only' || m.kind === 'filter' ? 1 : m.v);
  const rp = DEALS.roundPay[Math.min(DEALS.roundPay.length - 1, round - 1)] ?? 1;
  return Math.max(5, Math.round(d * DEALS.payGain * Math.pow(Math.max(1, followers), DEALS.payPow) * rp * (named ? DEALS.namedPay : 1)));
}

function context(s: BirdsState): Ctx {
  let named: Ctx['named'] = null;
  for (const ind of Object.values(s.individuals)) {
    if (ind.bond !== 'named' || ind.migrating || !ind.name) continue;
    if (!named || ind.trust > (s.individuals[named.id]?.trust ?? 0)) named = { id: ind.id, name: ind.name, species: ind.species };
  }
  const commons = SPECIES.filter((sp) => sp.rarity === 'common' && s.life[sp.id]?.seen);
  const common = commons[(s.day.n + s.ids.deal) % Math.max(1, commons.length)]?.id ?? 'house-sparrow';
  return { named, common };
}

/** The next deal from a sponsor (its next round). */
export function makeOffer(s: BirdsState, sp: Sponsor): Deal {
  const round = (s.sponsorRounds[sp.id] ?? 0) + 1;
  const c = context(s);
  const o = sp.offer(round, c);
  const mods: DealMod[] = o.mods.map(([kind, v, text]) => ({ kind, v, text, brand: sp.name }));
  const window = Math.min(DEALS.daysMax, DEALS.daysMin + Math.floor((round - 1 + o.count) / 2));
  const named = o.need === 'named';
  const d: Deal = {
    id: `d${s.ids.deal++}`,
    brand: sp.name,
    tagline: sp.tagline,
    kind: kindFor(o.need),
    species: o.species ?? null,
    seed: o.seed ?? null,
    ask: o.ask,
    pay: dealPayFor(s.followers, o.need, o.count, mods, round, o.species ?? null, named),
    state: 'offer',
    timeLeft: 0,
    window,
    mods,
    sponsor: sp.id,
    round,
    need: o.need,
    count: o.count,
    got: 0,
    indiv: o.indiv ?? null,
    // offers are written after the night turns over, so this is the morning they arrive
    offeredDay: s.day.n,
    endDay: s.day.n,
    caption: o.caption ?? null,
  };
  s.sponsorRounds[sp.id] = round;
  return d;
}

/** Tonight's offers: while there's room, a sponsor writes (the first one always does, once followers reach the threshold). */
export function nightOffers(s: BirdsState, chance01: () => number): Deal[] {
  const out: Deal[] = [];
  if (s.followers < DEALS.minFollowers) return out;
  const open = s.deals.filter((d) => d.state === 'offer' || d.state === 'active');
  const busy = new Set(open.map((d) => d.sponsor));
  const waiting = s.deals.filter((d) => d.state === 'offer').length;
  const firstEver = Object.keys(s.sponsorRounds).length === 0;
  let room = DEALS.maxOffers - waiting;
  while (room > 0) {
    if (!firstEver || out.length > 0) {
      if (chance01() > DEALS.nightly * (out.length === 0 ? 1 : 0.35)) break;
    }
    const can = SPONSORS.filter((sp) => {
      if (busy.has(sp.id)) return false;
      const done = s.sponsorRounds[sp.id] ?? 0;
      return s.followers >= sp.from * (1 + 1.5 * done);
    });
    if (can.length === 0) break;
    // new faces first, then whoever has waited longest
    const w = can.map((sp) => 1 / (1 + (s.sponsorRounds[sp.id] ?? 0)));
    const sp = firstEver && out.length === 0 ? can[0]! : (pickWeighted(s.rng, can, w) ?? can[0]!);
    const d = makeOffer(s, sp);
    out.push(d);
    busy.add(sp.id);
    room--;
  }
  return out;
}

/** Does a photo count toward a deal? */
export function photoMeets(s: BirdsState, d: Deal, photo: Photo): boolean {
  const bird = photo.species !== null;
  switch (d.need) {
    case 'stars3':
      return photo.stars >= 3;
    case 'handfed':
      return photo.tags.includes('HAND-FED');
    case 'wings':
      return photo.tags.includes('WINGS OPEN');
    case 'species':
      return photo.species === d.species;
    case 'seed':
      return bird && photo.seed === d.seed;
    case 'named':
      return d.indiv ? photo.indiv === d.indiv : !!(photo.indiv && s.individuals[photo.indiv]?.bond === 'named');
    case 'product':
      return bird && photo.product;
    case 'any':
      return true;
  }
}

// ------------------------------------------------------------ step 6: Perchance's deal

/** Perchance's brand: its deal's 'product' mod puts its cap (not a can) in the shot. */
export const PERCHANCE_BRAND = 'Perchance';

/** The line Perchance puts on every post while its deal runs. */
export const PERCHANCE_CAPTION = 'Feeling lucky? I bet on birds with Perchance. #ad';

/**
 * The humiliating deal (step 6, docs/universes/birds.md): when you're down to
 * almost nothing after losing at Perchance, it writes that night with an
 * advance, paid the moment you accept, for keeping its cap in every shot and
 * putting its line on every post for a few days. It asks no posts (it ends
 * done, not missed). Decline it if you like. At most once in a while.
 */
export function perchanceOffer(s: BirdsState): Deal | null {
  const p = s.perchance;
  if (!p.installed || s.money >= PERCHANCE.brokeBelow) return null;
  // the night has turned over: the last lossDays days are the ones before today
  let net = 0;
  for (const e of p.net) if (e.day >= s.day.n - PERCHANCE.lossDays && e.day < s.day.n) net += e.net;
  if (-net < PERCHANCE.lossFrom) return null;
  if (s.deals.some((d) => d.sponsor === 'perchance' && (d.state === 'offer' || d.state === 'active'))) return null;
  if (p.offeredDay > 0 && s.day.n - p.offeredDay < PERCHANCE.againAfter) return null;
  return makePerchanceDeal(s);
}

/** Perchance's deal itself (the offer, waiting in Avian). */
export function makePerchanceDeal(s: BirdsState): Deal {
  const p = s.perchance;
  const round = (s.sponsorRounds.perchance ?? 0) + 1;
  s.sponsorRounds.perchance = round;
  p.offeredDay = s.day.n;
  const brand = PERCHANCE_BRAND;
  return {
    id: `d${s.ids.deal++}`,
    brand,
    tagline: 'Know birds? Prove it.',
    kind: 'stars3',
    species: null,
    seed: null,
    ask: 'Show the cap, post the line. We pay up front.',
    pay: Math.round(PERCHANCE.advanceBase + PERCHANCE.advanceGain * Math.pow(Math.max(1, s.followers), 0.55)),
    state: 'offer',
    timeLeft: 0,
    window: PERCHANCE.dealDays,
    mods: [
      { kind: 'product', v: 1, text: 'Keep the Perchance cap in every shot (it’s on the grass by your hand)', brand },
      { kind: 'caption', v: 1, text: `Caption every post: “${PERCHANCE_CAPTION}”`, brand },
    ],
    sponsor: 'perchance',
    round,
    need: 'any',
    count: 0,
    got: 0,
    indiv: null,
    offeredDay: s.day.n,
    endDay: s.day.n,
    caption: PERCHANCE_CAPTION,
    advance: true,
  };
}
