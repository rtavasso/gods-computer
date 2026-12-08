// Individual birds (Riley's doc, Birds and relationships): each species has a
// small pool of its own birds in the yard, each with one or two marks you
// can see up close, a voice of its own, a temperament, a favourite seed, an
// hour and a quirk. Stranger → familiar (it has fed from your hand) → named
// (you named it, after several feedings over more than one day). Trust is
// never shown as a number: it shows in how the bird behaves. It fades on
// in-game days you don't see it (softened: a named bird turns wary but keeps
// its name, and rebuilding is faster), and not while it's away migrating.
import { BIRDS, BONDS, DAY, SANCTUARY } from '../numbers.ts';
import { BAND_COLOURS } from '../buildings.ts';
import { SEED_IDS, SPECIES, homePlace, speciesById, type SeedId, type Species } from '../species.ts';
import { chance, hash01, int, pickWeighted, rand, range } from './rng.ts';
import { hourOf } from './clock.ts';
import { placeOf } from './places.ts';
import type { Individual, Mark, MarkKind, PlaceId } from '../contract.ts';
import type { Bird, BirdsState, Tie } from './state.ts';

// ------------------------------------------------------------ quirks

export type QuirkId = 'hates-camera' | 'lingers' | 'grab-and-go' | 'ground-first' | 'calls-first' | 'nervous-start' | 'faces-you' | 'flashes-wings';

/** What each quirk does, and how the journal says it once you've seen it. */
export const QUIRKS: Record<QuirkId, { text: string; bold?: number; stay?: number }> = {
  'hates-camera': { text: 'bold, but hates the camera', bold: 0.15 },
  lingers: { text: 'stays a long while once it settles', stay: 1.5 },
  'grab-and-go': { text: 'takes a seed or two and goes', stay: 0.6 },
  'ground-first': { text: 'always comes in by the ground' },
  'calls-first': { text: 'calls before it lands' },
  'nervous-start': { text: 'skittish until it has eaten once that day' },
  'faces-you': { text: 'turns to face you while it eats' },
  'flashes-wings': { text: 'flicks its wings open to keep its balance' },
};

const QUIRK_IDS = Object.keys(QUIRKS) as QuirkId[];

export function quirkOf(ind: Individual | null | undefined): QuirkId | null {
  if (!ind) return null;
  return (QUIRK_IDS as string[]).includes(ind.prefs.quirk) ? (ind.prefs.quirk as QuirkId) : null;
}

export const HOUR_WORDS = { early: 'comes early, before mid-morning', midday: 'comes around midday', late: 'comes late in the afternoon' } as const;

// ------------------------------------------------------------ marks

const MARK_KINDS: readonly MarkKind[] = ['size', 'tone', 'warm', 'tail', 'scruffy', 'crest'];

/** A mark's words: how you'd say it, and the bird it makes ('the paler junco'). */
function markWords(kind: MarkKind, v: number, short: string): { text: string; label: string } {
  switch (kind) {
    case 'size':
      return v < 0 ? { text: 'a little smaller than the others', label: `the small ${short}` } : { text: 'a little bigger than the others', label: `the big ${short}` };
    case 'tone':
      return v < 0 ? { text: 'darker than the others', label: `the dark ${short}` } : { text: 'paler than the others', label: `the paler ${short}` };
    case 'warm':
      return v < 0 ? { text: 'cooler-toned feathers', label: `the cool-toned ${short}` } : { text: 'warmer-toned feathers', label: `the warm-toned ${short}` };
    case 'tail':
      return v > 0.6 ? { text: 'a short, ragged tail', label: `the ${short} with the ragged tail` } : { text: 'a notch in the tail', label: `the ${short} with the notched tail` };
    case 'scruffy':
      return { text: 'scruffy, mid-moult feathers', label: `the scruffy ${short}` };
    case 'crest':
      return v < 0 ? { text: 'keeps its crown feathers flat', label: `the sleek ${short}` } : { text: 'crown feathers always up', label: `the ${short} with the spiky crown` };
    case 'band':
      return { text: 'a coloured band on one leg', label: `the banded ${short}` };
  }
}

function makeMark(s: BirdsState, kind: MarkKind, sp: Species): Mark {
  let v: number;
  if (kind === 'tail' || kind === 'scruffy') v = range(s.rng, 0.45, 1);
  else v = (rand(s.rng) < 0.5 ? -1 : 1) * range(s.rng, 0.55, 1);
  v = Math.round(v * 100) / 100;
  return { kind, v, text: markWords(kind, v, sp.short).text };
}

// ------------------------------------------------------------ ties

function defaultTie(ind: Individual | undefined): Tie {
  return {
    call: 0, temperament: 0, daysFed: ind && ind.feedings > 0 ? 1 : 0, peak: ind?.trust ?? 0, laterDay: 0, plan: -1, phase: 0,
    hourFeeds: 0, quirkSeen: 0, photoId: null, photoStars: 0, fedToday: false, seenToday: false,
  };
}

/** What the sim keeps beside an individual (made on the spot for one that came without it, like a hand-built sample). */
export function tieOf(s: BirdsState, indiv: string): Tie {
  let t = s.ties[indiv];
  if (!t) {
    t = defaultTie(s.individuals[indiv]);
    s.ties[indiv] = t;
  }
  return t;
}

/** The same, without keeping anything (for building views). */
export function tieView(s: BirdsState, indiv: string): Tie {
  return s.ties[indiv] ?? defaultTie(s.individuals[indiv]);
}

// ------------------------------------------------------------ the pools

/** Where a bird lives (step 6: it plans visits only there; a habitat's opening may move it). */
export function homeOf(s: BirdsState, ind: Individual): PlaceId {
  return s.ties[ind.id]?.home ?? homePlace(speciesById(ind.species));
}

/** Where its pool began (a place's own birds of its kind). */
export function bornOf(s: BirdsState, ind: Individual): PlaceId {
  return s.ties[ind.id]?.born ?? homePlace(speciesById(ind.species));
}

/** The birds of a kind that live in a place now. */
export function livesAt(s: BirdsState, speciesId: string, place: PlaceId): Individual[] {
  return Object.values(s.individuals).filter((i) => i.species === speciesId && homeOf(s, i) === place);
}

/** Move a bird to a new home (it visits there from now on). */
export function moveHome(s: BirdsState, ind: Individual, place: PlaceId): void {
  const tie = tieOf(s, ind.id);
  tie.born ??= bornOf(s, ind);
  tie.home = place;
  s.rev++;
}

/** A place's own birds of a species, created the first time it visits there (the yard's, or a habitat's). */
export function ensurePool(s: BirdsState, speciesId: string, place: PlaceId = homePlace(speciesById(speciesId))): Individual[] {
  const have = Object.values(s.individuals).filter((i) => i.species === speciesId && bornOf(s, i) === place);
  if (have.length > 0) return have;
  const sp = speciesById(speciesId);
  const n = BONDS.pool[sp.rarity];
  // each bird in a pool looks different at first glance: no two share a first mark
  const kinds = [...MARK_KINDS];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = int(s.rng, i + 1);
    [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
  }
  const seedW = SEED_IDS.map((_, k) => Math.pow(sp.seeds[k] ?? 0, 2) + 0.01);
  const speciesPhase = int(s.rng, BONDS.migrateCycle);
  const out: Individual[] = [];
  for (let k = 0; k < n; k++) {
    const id = `i${s.nextIndiv++}`;
    const first = kinds[k % kinds.length]!;
    const marks = [makeMark(s, first, sp)];
    if (chance(s.rng, 0.4)) {
      const others = MARK_KINDS.filter((m) => m !== first);
      marks.push(makeMark(s, others[int(s.rng, others.length)]!, sp));
    }
    const seed = pickWeighted(s.rng, SEED_IDS, seedW) ?? 'millet';
    const hour = (['early', 'midday', 'late'] as const)[int(s.rng, 3)]!;
    const quirk = QUIRK_IDS[int(s.rng, QUIRK_IDS.length)]!;
    const ind: Individual = {
      id,
      species: speciesId,
      marks,
      name: null,
      bond: 'stranger',
      feedings: 0,
      trust: 0,
      firstDay: s.day.n,
      lastSeenDay: 0,
      lastFedDay: 0,
      prefs: { seed: seed as SeedId, hour, quirk },
      learned: { seed: false, hour: false, quirk: false },
      migrating: false,
    };
    const tie: Tie = {
      call: int(s.rng, sp.calls.length),
      temperament: range(s.rng, -1, 1),
      daysFed: 0,
      peak: 0,
      laterDay: 0,
      plan: -1,
      phase: (speciesPhase + int(s.rng, 2)) % BONDS.migrateCycle,
      hourFeeds: 0,
      quirkSeen: 0,
      photoId: null,
      photoStars: 0,
      fedToday: false,
      seenToday: false,
    };
    if (place !== homePlace(sp)) {
      tie.home = place;
      tie.born = place;
    }
    s.individuals[id] = ind;
    s.ties[id] = tie;
    ind.migrating = awayToday(s, ind);
    out.push(ind);
  }
  s.rev++;
  return out;
}

/** A seasonal migrant away this in-game day. */
export function awayToday(s: BirdsState, ind: Individual, day = s.day.n): boolean {
  const sp = speciesById(ind.species);
  if (sp.migrant !== 'seasonal') return false;
  const tie = s.ties[ind.id];
  const ph = tie ? tie.phase : 0;
  return (day + ph) % BONDS.migrateCycle < BONDS.migrateAway;
}

export { hourOf };

/** Pick who this visit of a species is: one of the birds that live here (the ones who trust you come back more, at their hour, for their seed), or a passer-by. */
export function pickVisitor(s: BirdsState, speciesId: string, busy: ReadonlySet<string>, place: PlaceId = placeOf(s)): string | null {
  const sp = speciesById(speciesId);
  ensurePool(s, speciesId, place);
  const pool = livesAt(s, speciesId, place);
  if (sp.rarity === 'common' && chance(s.rng, BONDS.transient)) return null;
  const hour = hourOf(s.day.t);
  const free = pool.filter((i) => !i.migrating && !busy.has(i.id));
  if (free.length === 0) return null;
  const w = free.map((i) => {
    let x = 1 + BONDS.returnTrust * i.trust;
    if (i.prefs.hour === hour) x *= BONDS.hourMatch;
    if (i.prefs.seed === s.seedInHand) x *= BIRDS.favouriteLure;
    return x;
  });
  return pickWeighted(s.rng, free, w)?.id ?? null;
}

/** Trust's lift to what a bird forgives (and its own temperament): × this on its tolerance. */
export function trustTolerance(s: BirdsState, indiv: string | null): number {
  if (!indiv) return 1;
  const ind = s.individuals[indiv];
  if (!ind) return 1;
  const tie = tieView(s, indiv);
  let k = 1 + BIRDS.trustBold * 2 * ind.trust + BONDS.temperament * tie.temperament;
  const q = quirkOf(ind);
  if (q === 'nervous-start' && !tie.fedToday) k *= 0.7;
  return Math.max(0.5, k);
}

/** Boldness with the individual's temperament, quirk and trust (0 … 1.2). */
export function boldnessOf(s: BirdsState, b: Bird): number {
  const sp = speciesById(b.species);
  let bold = sp.boldness;
  if (b.indiv) {
    const ind = s.individuals[b.indiv];
    if (ind) {
      const tie = tieView(s, b.indiv);
      const q = quirkOf(ind);
      bold += BONDS.temperament * tie.temperament + (q ? (QUIRKS[q].bold ?? 0) : 0);
      bold *= 1 + BIRDS.trustBold * 2 * ind.trust;
    }
  }
  return Math.max(0.05, Math.min(1.2, bold));
}

// ------------------------------------------------------------ what changes trust

function gainFor(sp: Species, ind: Individual, tie: Tie): number {
  let g: number = BONDS.gain[sp.rarity];
  // rebuilding what was there is faster than the first time
  if (tie.peak > ind.trust + 0.05) g *= BONDS.rebuild;
  return g * (1 - 0.6 * ind.trust);
}

/** It came to the yard while you were watching (not reading your phone). */
export function onSeen(s: BirdsState, indiv: string | null): void {
  if (!indiv) return;
  const ind = s.individuals[indiv];
  if (!ind) return;
  const tie = tieOf(s, indiv);
  if (!tie.seenToday) {
    tie.seenToday = true;
    if (ind.bond !== 'stranger') ind.trust = Math.min(1, ind.trust + BONDS.visitGain);
  }
  ind.lastSeenDay = s.day.n;
}

/** It landed and stayed: a feeding (Riley's doc: only these build a relationship). */
export function onFed(s: BirdsState, b: Bird): { firstTime: boolean; learned: string | null } {
  const sp = speciesById(b.species);
  s.stats.feedings++;
  if (!b.indiv) {
    s.today.fed.push({ indiv: null, species: b.species, firstTime: false });
    return { firstTime: false, learned: null };
  }
  const ind = s.individuals[b.indiv]!;
  const tie = tieOf(s, b.indiv);
  const firstTime = ind.feedings === 0;
  ind.feedings++;
  ind.trust = Math.min(1, ind.trust + gainFor(sp, ind, tie));
  tie.peak = Math.max(tie.peak, ind.trust);
  // it came back and fed again: you know it's one of the yard's own
  if (ind.bond === 'stranger' && ind.feedings >= BONDS.familiarFeedings) ind.bond = 'familiar';
  // step 6: once the banding station is open, a bird gets its band at its second feeding
  if (ind.bond !== 'stranger' && s.sanctuary.open.includes('banding')) bandBird(s, ind);
  if (!tie.fedToday) {
    tie.fedToday = true;
    tie.daysFed++;
  }
  ind.lastFedDay = s.day.n;
  ind.lastSeenDay = s.day.n;
  s.today.fed.push({ indiv: ind.id, species: ind.species, firstTime });

  // learning what it likes, a piece at a time, by being there when it shows
  let learned: string | null = null;
  if (!ind.learned.seed && ind.feedings >= 2 && s.seedInHand === ind.prefs.seed) {
    ind.learned.seed = true;
    learned = 'seed';
  }
  if (ind.prefs.hour === hourOf(s.day.t)) tie.hourFeeds++;
  if (!ind.learned.hour && tie.hourFeeds >= BONDS.hourLearn) {
    ind.learned.hour = true;
    learned ??= 'hour';
  }
  tie.quirkSeen++;
  if (!ind.learned.quirk && tie.quirkSeen >= BONDS.quirkLearn) {
    ind.learned.quirk = true;
    learned ??= 'quirk';
  }
  s.rev++;
  return { firstTime, learned };
}

/** You scared it: a flush near you costs a little trust (Riley's open question; our pick: yes, a little). */
export function onSpooked(s: BirdsState, indiv: string | null, cause: 'flush' | 'jerk' | 'camera'): void {
  if (!indiv) return;
  const ind = s.individuals[indiv];
  if (!ind) return;
  const tie = tieOf(s, indiv);
  const loss = cause === 'jerk' ? BONDS.jerkLoss : ind.bond === 'named' ? BONDS.spookLossNamed : BONDS.spookLoss;
  ind.trust = Math.max(ind.bond === 'named' ? BONDS.namedFloor : 0, ind.trust - loss);
  if (cause === 'camera' && quirkOf(ind) === 'hates-camera') {
    tie.quirkSeen += 2;
    if (!ind.learned.quirk && tie.quirkSeen >= BONDS.quirkLearn) ind.learned.quirk = true;
  }
  s.rev++;
}

/** A sponsored post featuring it: cashing in a relationship costs a little of it. */
export function onSponsored(s: BirdsState, indiv: string | null): void {
  if (!indiv) return;
  const ind = s.individuals[indiv];
  if (!ind || ind.bond === 'stranger') return;
  ind.trust = Math.max(ind.bond === 'named' ? BONDS.namedFloor : 0, ind.trust - BONDS.sponsoredLoss);
  s.rev++;
}

// ------------------------------------------------------------ days

/** A new day: who's away for the season, and who plans to come by (and when). */
export function planDay(s: BirdsState): void {
  for (const ind of Object.values(s.individuals)) {
    const tie = tieOf(s, ind.id);
    tie.fedToday = false;
    tie.seenToday = false;
    ind.migrating = awayToday(s, ind);
    tie.plan = -1;
    if (ind.migrating || ind.bond === 'stranger' || ind.trust < BONDS.planFrom) continue;
    // step 6: a bird plans its visits where it lives
    if (homeOf(s, ind) !== placeOf(s)) continue;
    const p = BONDS.planBase + BONDS.planTrust * ind.trust + (ind.bond === 'named' ? BONDS.planNamed : 0);
    if (!chance(s.rng, Math.min(0.97, p))) continue;
    const [lo, hi] = ind.prefs.hour === 'early' ? [15, DAY.earlyEnd] : ind.prefs.hour === 'midday' ? [DAY.earlyEnd, DAY.lateFrom] : [DAY.lateFrom, DAY.yardLen - 30];
    tie.plan = range(s.rng, lo, hi);
  }
}

/** Tonight: trust fades for birds you haven't seen in a while (not while they're away). Returns labels fading and labels gone for the season. */
export function nightDecay(s: BirdsState): { fading: string[]; away: string[] } {
  const fading: string[] = [];
  const away: string[] = [];
  for (const ind of Object.values(s.individuals)) {
    if (ind.bond === 'stranger') continue;
    if (ind.migrating || awayToday(s, ind, s.day.n + 1)) {
      if (!ind.migrating && awayToday(s, ind, s.day.n + 1)) away.push(labelOf(s, ind.id, ind.species));
      continue;
    }
    const since = s.day.n - ind.lastSeenDay;
    if (since <= BONDS.graceDays) continue;
    const loss = Math.min(BONDS.decayMax, BONDS.decayStep * (since - BONDS.graceDays));
    const floor = ind.bond === 'named' ? BONDS.namedFloor : 0;
    const was = ind.trust;
    ind.trust = Math.max(floor, ind.trust - loss);
    if (was > ind.trust && since >= BONDS.graceDays + 2) fading.push(labelOf(s, ind.id, ind.species));
  }
  return { fading, away };
}

// ------------------------------------------------------------ bands (step 6)

/** Its band's code and colours, from its id (stateless: the same bird always gets the same band). */
export function bandFor(s: BirdsState, ind: Individual): { code: string; colour: number; text: string } {
  const n = Number(ind.id.slice(1)) || 1;
  const num = String(Math.floor(hash01(s.seed, n, 7) * 100000)).padStart(5, '0');
  const a = Math.floor(hash01(s.seed, n, 11) * BAND_COLOURS.length) % BAND_COLOURS.length;
  const b = (a + 1 + Math.floor(hash01(s.seed, n, 13) * (BAND_COLOURS.length - 1))) % BAND_COLOURS.length;
  const ca = BAND_COLOURS[a]!;
  const cb = BAND_COLOURS[b]!;
  return { code: `Band ${SANCTUARY.bandStation}-${num}, ${ca} over ${cb}`, colour: a, text: `a ${ca}-over-${cb} band on one leg` };
}

/** Put a leg band on a bird (a 'band' mark the scene draws, and its code). Returns whether it was new. */
export function bandBird(s: BirdsState, ind: Individual): boolean {
  const tie = tieOf(s, ind.id);
  if (tie.band) return false;
  const b = bandFor(s, ind);
  tie.band = b.code;
  if (!ind.marks.some((m) => m.kind === 'band')) ind.marks.push({ kind: 'band', v: b.colour, text: b.text });
  s.rev++;
  return true;
}

// ------------------------------------------------------------ words

export function speciesShort(id: string): string {
  return speciesById(id).short;
}

/** How you'd tell it apart: 'the paler junco'. */
export function describe(ind: Individual): string {
  const m = ind.marks[0];
  const short = speciesShort(ind.species);
  return m ? markWords(m.kind, m.v, short).label : `the ${short}`;
}

/** Its name, or how you'd tell it apart; 'a junco' for a passer-by. */
export function labelOf(s: BirdsState, indiv: string | null, speciesId: string): string {
  if (!indiv) {
    const short = speciesShort(speciesId);
    return /^[aeiou]/.test(short) ? `an ${short}` : `a ${short}`;
  }
  const ind = s.individuals[indiv];
  if (!ind) return speciesShort(speciesId);
  return ind.name ?? describe(ind);
}

/** Trust as behaviour, in words (it's never shown as a number). */
export function trustWord(ind: Individual): string {
  const t = ind.trust;
  if (ind.bond === 'named' && t < 0.3) return 'wary again; it hangs back before it comes';
  if (t < 0.2) return 'watches a long while before it comes near';
  if (t < 0.4) return 'circles twice before landing';
  if (t < 0.6) return 'comes in after a look around';
  if (t < 0.8) return 'lands straight away';
  return 'lands before you have settled your hand';
}

const NAMES = [
  'Pip', 'Juniper', 'Clover', 'Moss', 'Button', 'Fern', 'Pepper', 'Sorrel', 'Hazel', 'Tansy', 'Bramble', 'Biscuit', 'Olive', 'Nettle',
  'Sable', 'Tuppence', 'Marlow', 'Poppy', 'Basil', 'Sage', 'Thimble', 'Burr', 'Pebble', 'Quill', 'Rue', 'Dot', 'Penny', 'Acorn',
  'Wick', 'Linden', 'Bea', 'Nib', 'Scout', 'Cricket', 'Maple', 'Teasel', 'Jot', 'Rowan', 'Mallow', 'Figgy',
];

/** A few names the naming page offers (you can type your own). */
export function suggestNames(s: BirdsState, ind: Individual, n = 3): string[] {
  const used = new Set(Object.values(s.individuals).map((i) => i.name).filter((x): x is string => !!x));
  const free = NAMES.filter((x) => !used.has(x));
  const out: string[] = [];
  const seed = Number(ind.id.slice(1)) || 1;
  for (let k = 0; out.length < n && k < 64; k++) {
    const pick = free[Math.floor(hash01(s.seed, seed, k) * free.length)];
    if (pick && !out.includes(pick)) out.push(pick);
  }
  return out;
}

/** A bird ready for a name: fed often enough, on more than one day, and not put off today. */
export function namingCandidate(s: BirdsState): Individual | null {
  let best: Individual | null = null;
  for (const ind of Object.values(s.individuals)) {
    if (ind.bond !== 'familiar') continue;
    const tie = tieView(s, ind.id);
    if (ind.feedings < BONDS.nameFeedings || tie.daysFed < BONDS.nameDays) continue;
    if (tie.laterDay >= s.day.n) continue;
    if (!best || ind.lastFedDay > best.lastFedDay || (ind.lastFedDay === best.lastFedDay && ind.feedings > best.feedings)) best = ind;
  }
  return best;
}

export function nameBird(s: BirdsState, indiv: string, name: string): boolean {
  const ind = s.individuals[indiv];
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 24);
  if (!ind || ind.bond === 'stranger' || !clean) return false;
  ind.name = clean;
  ind.bond = 'named';
  s.today.named.push(clean);
  s.rev++;
  return true;
}

/** Species the yard's pools exist for (seen at least once). */
export function knownSpecies(s: BirdsState): string[] {
  return SPECIES.filter((sp) => Object.values(s.individuals).some((i) => i.species === sp.id)).map((sp) => sp.id);
}
