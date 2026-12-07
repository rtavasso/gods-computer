// While you were away (docs/universes/birds.md "Away"): birds keep visiting,
// posts keep earning, deals keep counting down, for up to 12 hours. Without
// the motion capture camera nothing is photographed; with it, visits to a
// feeder, the bird house or the bath are, and the best 12 land in the roll.
import { BIRDS, DT, HAND, type PerchDef } from '../numbers.ts';
import { SPECIES } from '../species.ts';
import { chance, normal, pickWeighted, rand, range } from './rng.ts';
import { openPerches, speciesWeights, yardRate } from './birds.ts';
import { addPhoto, type PhotoScore } from './photo.ts';
import { creditPosts, feedAway, note, stepDeals } from './avian.ts';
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

interface Candidate {
  at: number;
  species: string;
  q: number;
  wings: boolean;
  place: string;
}

/** You put everything down when you left: the hand rests, the phone is lowered, the yard empties. */
function putDown(s: BirdsState): void {
  s.birds = [];
  const h = s.hand;
  if (h.pendingSeed) s.seedInHand = h.pendingSeed;
  h.pendingSeed = null;
  h.changing = 0;
  h.out = false;
  h.open = 0;
  h.x = h.y = h.dx = h.dy = h.ux = h.uy = h.vx = h.vy = 0;
  h.motion = 0;
  h.fatigue = 0;
  h.strained = false;
  h.tremor = 0;
  h.sinceJerk = 999;
  const p = s.phone;
  p.raised = false;
  p.raise = 0;
  p.shake = 0;
  p.sinceRaised = 0;
  p.burstLeft = 0;
  p.shutterHeld = false;
  p.cooldown = 0;
  p.turnSpeed = 0;
}

/**
 * Play `seconds` of absence (capped at 12 h). Returns the report, also kept
 * in s.away until the view dismisses it. Deterministic for a given state.
 */
export function catchUp(s: BirdsState, seconds: number, env: StepEnv = DEFAULT_ENV): AwayReport {
  const secs = Math.max(0, Math.min(seconds, BIRDS.awayCap));
  const t0 = s.t;
  const t1 = t0 + secs;
  const followers0 = s.followers;
  const likes0 = s.likes;
  putDown(s);

  // visits
  const visits = poisson(s, BIRDS.awayRate * yardRate(s) * secs);
  const weights = speciesWeights(s);
  const watched: PerchDef[] = s.owned.motioncam ? openPerches(s, env).filter((p) => p.watched) : [];
  const best: Candidate[] = [];
  for (let i = 0; i < visits; i++) {
    const sp = pickWeighted(s.rng, SPECIES, weights);
    if (!sp) continue;
    s.life[sp.id]!.seen = true;
    if (watched.length === 0 || !chance(s.rng, BIRDS.awayAtFeeders)) continue;
    const c: Candidate = {
      at: t0 + rand(s.rng) * secs,
      species: sp.id,
      q: range(s.rng, 0.25, 0.7),
      wings: chance(s.rng, 0.08),
      place: `perch:${watched[Math.floor(rand(s.rng) * watched.length)]!.id}`,
    };
    // keep the best few, preferring a first photo of a species
    const lifer = (x: Candidate) => (s.life[x.species]!.photographed ? 0 : 1);
    const rank = (x: Candidate) => x.q + lifer(x);
    if (best.length < AWAY_PHOTOS_KEPT) best.push(c);
    else {
      let worst = 0;
      for (let j = 1; j < best.length; j++) if (rank(best[j]!) < rank(best[worst]!)) worst = j;
      if (rank(c) > rank(best[worst]!)) best[worst] = c;
    }
  }
  s.stats.visits += visits;

  // the motion camera's photos, oldest first
  best.sort((a, b) => a.at - b.at);
  for (const c of best) {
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
    addPhoto(s, score, { motionCam: true, place: c.place, at: c.at });
  }

  // time passes: posts earn, deals count down, other people post
  s.t = t1;
  s.tick += Math.round(secs / DT);
  creditPosts(s);
  const dealsMissed = stepDeals(s, secs);
  feedAway(s, t0, t1);

  // the yard wakes up soon after you're back
  s.nextArrival = s.t + range(s.rng, 2, 6);
  s.hand.twitchAt = s.t + range(s.rng, HAND.twitchMin, HAND.twitchMax);
  s.motionCamClock = 0;

  const report: AwayReport = {
    seconds: secs,
    visits,
    photos: best.length,
    followers: s.followers - followers0,
    likes: s.likes - likes0,
    dealsMissed,
  };
  s.away = report;
  let text = visits === 1 ? '1 visit while you were away' : `${visits} visits while you were away`;
  if (best.length > 0) text += `, ${best.length} motion cam ${best.length === 1 ? 'photo' : 'photos'}`;
  note(s, 'away', text);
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
