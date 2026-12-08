// While you were away (Riley's doc: birds visit while you're away, but you
// take no photos of them until you buy the motion capture camera; away is
// never a punishment). You put everything down when you left. If it was
// daylight, the day moves on toward dusk and birds come by: the ones you know
// are written down for the next morning's page; with the motion camera,
// visits to a watched perch are photographed. A long absence (DAY.sleepAway)
// lets at most one night pass. Posts earn and other people post meanwhile.
import { BIRDS, DAY, DT, HAND } from '../numbers.ts';
import { SPECIES } from '../species.ts';
import { chance, normal, pickWeighted, rand, range } from './rng.ts';
import { openPerches, placeRate, speciesWeights } from './birds.ts';
import { addPhoto, type PhotoScore } from './photo.ts';
import { creditPosts, feedAway, note, refreshDealTimes } from './avian.ts';
import { goInside, putDown, sleep } from './days.ts';
import { homeOf, labelOf, pickVisitor, tieOf } from './individuals.ts';
import { placeOf } from './places.ts';
import { DEFAULT_ENV, type StepEnv } from './step.ts';
import type { AwayReport, BirdsState } from './state.ts';
import type { Stars } from '../avian/model.ts';

/** Motion camera photos kept from one absence. */
export const AWAY_PHOTOS_KEPT = 12;
/** Gaps shorter than this are simply played through by the caller. */
export const AWAY_MIN_SECONDS = 20;

function poisson(s: BirdsState, mean: number): number {
  if (mean <= 0) return 0;
  if (mean < 30) {
    const L = Math.exp(-mean);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= rand(s.rng);
    } while (p > L);
    return k - 1;
  }
  return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal(s.rng)));
}

interface Visit {
  /** Yard seconds (day.t) it came at. */
  at: number;
  species: string;
  indiv: string | null;
}

interface Candidate extends Visit {
  q: number;
  wings: boolean;
  place: string;
}

/** Daylight passing while you're away: who came, and what the motion camera caught. */
function awayYard(s: BirdsState, span: number, env: StepEnv): { visits: number; photos: number } {
  const d0 = s.day.t;
  const d1 = d0 + span;
  const visits: Visit[] = [];
  const place = placeOf(s);

  // the birds you know who meant to come by today still do (the ones that live where you are)
  for (const ind of Object.values(s.individuals)) {
    const tie = s.ties[ind.id];
    if (!tie || tie.plan < 0 || ind.migrating || homeOf(s, ind) !== place) continue;
    if (tie.plan >= d0 && tie.plan < d1) {
      visits.push({ at: tie.plan, species: ind.species, indiv: ind.id });
      tie.plan = -2;
    }
  }
  // and others, at the place's rate (the yard's items help only in the yard)
  const n = poisson(s, BIRDS.awayRate * placeRate(s, place) * span);
  const weights = speciesWeights(s);
  const busy = new Set<string>();
  const times: number[] = [];
  for (let i = 0; i < n; i++) times.push(range(s.rng, d0, d1));
  times.sort((a, b) => a - b);
  for (const at of times) {
    const sp = pickWeighted(s.rng, SPECIES, weights);
    if (!sp) continue;
    s.day.t = at;
    visits.push({ at, species: sp.id, indiv: pickVisitor(s, sp.id, busy) });
  }
  visits.sort((a, b) => a.at - b.at);

  // the ones you know go in the next morning's notes; nobody's trust fades for your being away
  // the motion camera stays in the yard
  const watched = s.owned.motioncam && place === 'yard' ? openPerches(s, env).filter((p) => p.watched) : [];
  const best: Candidate[] = [];
  for (const v of visits) {
    const ind = v.indiv ? s.individuals[v.indiv] : undefined;
    if (ind) {
      ind.lastSeenDay = s.day.n;
      if (ind.bond !== 'stranger') {
        const label = labelOf(s, ind.id, ind.species);
        if (!s.missed.includes(label)) s.missed.push(label);
      }
    }
    if (watched.length === 0 || !chance(s.rng, BIRDS.awayAtFeeders)) continue;
    const c: Candidate = { ...v, q: range(s.rng, 0.25, 0.7), wings: chance(s.rng, 0.08), place: `perch:${watched[Math.floor(rand(s.rng) * watched.length)]!.id}` };
    // keep the best few, preferring a first photo of a species or of a bird you know
    const rank = (x: Candidate) => x.q + (s.life[x.species]!.photographed ? 0 : 1) + (x.indiv && s.individuals[x.indiv]?.bond !== 'stranger' && !tieOf(s, x.indiv).photoId ? 0.5 : 0);
    if (best.length < AWAY_PHOTOS_KEPT) best.push(c);
    else {
      let worst = 0;
      for (let j = 1; j < best.length; j++) if (rank(best[j]!) < rank(best[worst]!)) worst = j;
      if (rank(c) > rank(best[worst]!)) best[worst] = c;
    }
  }
  s.stats.visits += visits.length;

  // the motion camera's photos, oldest first, at the time they were taken
  const t0 = s.t;
  best.sort((a, b) => a.at - b.at);
  for (const c of best) {
    s.day.t = c.at;
    const stars = Math.max(1, Math.min(5, Math.ceil(c.q * 5))) as Stars;
    const score: PhotoScore = {
      q: c.q,
      stars,
      main: { birdId: -1, species: c.species, share: 0.2, cut: 0, cx: 0.5, cy: 0.5, headUp: true, eyeToward: true, wingsOpen: c.wings, onHand: false, inFlight: false },
      framing: 1,
      sharpness: 1,
      moment: 1,
      tags: c.wings ? ['WINGS OPEN'] : [],
    };
    s.life[c.species]!.seen = true;
    if (!s.today.seen.includes(c.species)) s.today.seen.push(c.species);
    addPhoto(s, score, { motionCam: true, place: c.place, at: t0 + (c.at - d0), indiv: c.indiv });
  }
  s.day.t = d1;
  return { visits: visits.length, photos: best.length };
}

/**
 * Play `seconds` of absence. Returns the report, also kept in s.away until
 * the view dismisses it. Deterministic for a given state.
 */
export function catchUp(s: BirdsState, seconds: number, env: StepEnv = DEFAULT_ENV): AwayReport {
  const secs = Math.max(0, seconds);
  const t0 = s.t;
  const t1 = t0 + secs;
  const followers0 = s.followers;
  const likes0 = s.likes;
  const missed0 = s.deals.filter((d) => d.state === 'missed').length;
  putDown(s);

  let visits = 0;
  let photos = 0;
  let nights = 0;
  if (s.day.phase === 'yard') {
    const span = Math.min(secs, Math.max(0, DAY.yardLen - s.day.t));
    const r = awayYard(s, span, env);
    visits = r.visits;
    photos = r.photos;
  }

  // time passes: posts earn, other people post
  s.t = t1;
  s.tick += Math.round(secs / DT);
  creditPosts(s);
  feedAway(s, t0, t1);

  // dusk came while you were away; a long absence lets the night pass (at most one)
  if (s.day.phase === 'yard' && s.day.t >= DAY.yardLen) goInside(s);
  if (secs >= DAY.sleepAway && s.day.phase === 'evening') {
    if (sleep(s)) nights = 1;
  }

  // the yard wakes up soon after you're back
  if (s.day.phase === 'yard') s.nextArrival = s.t + range(s.rng, 2, 6);
  s.hand.fatigue = 0;
  s.hand.twitchAt = s.t + range(s.rng, HAND.twitchMin, HAND.twitchMax);
  s.motionCamClock = 0;
  refreshDealTimes(s);

  const report: AwayReport = {
    seconds: secs,
    visits,
    photos,
    followers: s.followers - followers0,
    likes: s.likes - likes0,
    dealsMissed: s.deals.filter((d) => d.state === 'missed').length - missed0,
    nights,
  };
  s.away = report;
  if (visits > 0 || photos > 0) {
    let text = visits === 1 ? '1 visit while you were away' : `${visits} visits while you were away`;
    if (photos > 0) text += `, ${photos} motion cam ${photos === 1 ? 'photo' : 'photos'}`;
    note(s, 'away', text);
  }
  s.rev++;
  return report;
}

/** The view showed the report. */
export function dismissAway(s: BirdsState): void {
  if (s.away) {
    s.away = null;
    s.rev++;
  }
}
