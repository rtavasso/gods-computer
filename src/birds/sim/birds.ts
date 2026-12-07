// Birds in the yard (Riley's doc, Core loop steps 2 and 3): a clue first (a
// call, a rustle, a shadow, a flutter), then the bird arrives at a far perch
// (tree, fence, hedge, a feeder), comes closer by stages (the near branch or
// the ground, then the hand), each stage with its own tolerance of the hand,
// lands, eats, and leaves, or flushes when the hand or the phone moves in a
// way it won't forgive. Each bird's act/actT/wings/facing/look fields are what
// the scene animates; flights are from/to places it interpolates.
import { BIRDS, BONDS, DAY, DEALS, HABITAT_RATE, HAND, HAND_PERCHES, MOOD, OFFSCREEN, STAGE_ALARM, STAGE_TOLERANCE, type PerchDef } from '../numbers.ts';
import { SPECIES, SEED_IDS, placeWeight, speciesById, type Species } from '../species.ts';
import { ITEMS, HOUSE_RARE_BONUS } from '../shop.ts';
import { seedById } from '../seeds.ts';
import { chance, expo, int, pickWeighted, rand, range } from './rng.ts';
import { birdPos, distFromEye, handIndex, isNearStage, perchId, perchOf, placeOf, type StepEnvPerches } from './places.ts';
import { handReady, kickHand } from './hand.ts';
import { hasMod } from './mods.ts';
import { hourOf } from './clock.ts';
import { ensurePool, homeOf, livesAt, onFed, onSeen, onSpooked, pickVisitor, quirkOf, QUIRKS, tieOf, tieView, trustTolerance } from './individuals.ts';
import type { Clue, PlaceId } from '../contract.ts';
import type { PerchStage } from '../yard-perches.ts';
import type { Bird, BirdsState, Incoming, Place } from './state.ts';

export interface BirdEvents {
  arrived: number[];
  landed: number[];
  flushed: number[];
  left: number[];
  pecks: number[];
  /** Signs a bird is coming, or a perched bird calling (contract.ts Clue). */
  clues: Clue[];
  /** Feedings counted this step (bird ids): landed, ate and stayed. */
  fed: number[];
}

const RARE_UP = new Set(['rare', 'epic', 'legendary']);
const HOURS = ['early', 'midday', 'late'] as const;

type StageKey = PerchStage | 'approach' | 'hand';

// ------------------------------------------------------------ who comes

export function rarityWeight(sp: Species): number {
  return BIRDS.rarityWeight[sp.rarity];
}

/** Arrival rate multiplier from what's in the yard. */
export function yardRate(s: BirdsState): number {
  let r = 1;
  for (const it of ITEMS) if (s.owned[it.id] && it.arrivals) r += it.arrivals;
  return r;
}

/** Arrival rate multiplier where you are: the yard's items, or a habitat's own (the items stay in the yard). */
export function placeRate(s: BirdsState, place: PlaceId = placeOf(s)): number {
  return place === 'yard' ? yardRate(s) : HABITAT_RATE;
}

/** Arrivals per second now: seed, the place (the yard's items), the hour, a sponsor's seed. */
export function arrivalRate(s: BirdsState): number {
  const hr = BIRDS.hourRate[HOURS.indexOf(hourOf(s.day.t))] ?? 1;
  return BIRDS.arrivalRate * seedById(s.seedInHand).rate * placeRate(s) * hr * (hasMod(s, 'sponsor-seed') ? DEALS.sponsorSeedRate : 1);
}

/** 0 … 1: how long golden blend has been out (the vagrant comes far more often then; it can come any day). */
export function vagrantChance(s: BirdsState): number {
  return Math.max(0, Math.min(1, (s.goldenTime - BIRDS.vagrantAfter) / BIRDS.vagrantRamp));
}

/** How a seed draws a species: seeds shift the odds and never gate (Riley's doc). */
function attraction(sp: Species, seedIdx: number): number {
  return Math.max(BIRDS.seedFloor, sp.seeds[seedIdx] ?? 0);
}

/** How likely each species is to be the next visitor, with this seed in hand, where you are (step 6: each place has its own birds; the yard's items only help in the yard). */
export function speciesWeights(s: BirdsState, seedIdx = SEED_IDS.indexOf(s.seedInHand), place: PlaceId = placeOf(s)): number[] {
  const yard = place === 'yard';
  return SPECIES.map((sp) => {
    const pw = placeWeight(sp, place);
    if (pw <= 0) return 0;
    const rw = rarityWeight(sp);
    let w = attraction(sp, seedIdx) * rw;
    if (yard) {
      for (const it of ITEMS) {
        if (s.owned[it.id] && it.favours?.includes(sp.id)) w += (it.favourBonus ?? 0) * rw;
      }
      if (s.owned.house && RARE_UP.has(sp.rarity)) w *= 1 + HOUSE_RARE_BONUS;
    }
    if (sp.migrant === 'vagrant') w *= 1 + BIRDS.vagrantBoost * vagrantChance(s);
    // a seasonal kind whose birds here are all away comes by only now and then
    if (sp.migrant === 'seasonal') {
      const pool = livesAt(s, sp.id, place);
      if (pool.length > 0 && pool.every((i) => i.migrating)) w *= 0.05;
    }
    return w * pw;
  });
}

/** How much the seed in hand draws this bird toward the hand (never zero). */
export function lureOf(s: BirdsState, b: Bird): number {
  const sp = speciesById(b.species);
  let lure = Math.max(BIRDS.lureFloor, sp.seeds[SEED_IDS.indexOf(s.seedInHand)] ?? 0);
  const ind = b.indiv ? s.individuals[b.indiv] : undefined;
  if (ind && ind.prefs.seed === s.seedInHand) lure *= BIRDS.favouriteLure;
  if (hasMod(s, 'sponsor-seed')) lure *= DEALS.sponsorSeedLure;
  return lure;
}

// ------------------------------------------------------------ perches

export function openPerches(s: BirdsState, env: StepEnvPerches): PerchDef[] {
  return env.perches.filter((p) => !p.requires || s.owned[p.requires]);
}

function isFar(p: PerchDef): boolean {
  return !isNearStage(p.stage);
}

function occupied(s: BirdsState): Set<string> {
  const taken = new Set<string>();
  for (const b of s.birds) {
    const target = b.flight ? b.flight.to : b.place;
    const id = target.startsWith('perch:') ? perchId(target) : null;
    if (id) taken.add(id);
    if (b.flight && b.flight.t <= 0 && b.flight.from.startsWith('perch:')) taken.add(b.flight.from.slice(6));
  }
  for (const i of s.incoming) taken.add(i.perch);
  return taken;
}

function freePerch(s: BirdsState, env: StepEnvPerches, which: (p: PerchDef) => boolean, not?: string | null): PerchDef | null {
  const taken = occupied(s);
  const free = openPerches(s, env).filter((p) => which(p) && !taken.has(p.id) && p.id !== not);
  if (free.length === 0) return null;
  // birds favour feeders and the house when they're there
  const w = free.map((p) => (p.requires ? 2.2 : p.stage === 'tree' ? 1.2 : 1));
  return pickWeighted(s.rng, free, w);
}

/** A near perch for this bird: the ground or the low branch, as its kind (or its own habit) prefers. */
function nearPerch(s: BirdsState, b: Bird, env: StepEnvPerches): PerchDef | null {
  const sp = speciesById(b.species);
  const ind = b.indiv ? s.individuals[b.indiv] : undefined;
  const ground = quirkOf(ind) === 'ground-first' ? 1 : sp.ground;
  const want = chance(s.rng, ground) ? 'ground' : 'near';
  return freePerch(s, env, (p) => p.stage === want, null) ?? freePerch(s, env, (p) => isNearStage(p.stage), null);
}

function offFor(s: BirdsState, x: number): Place {
  const side = x < 0 ? -1 : 1;
  const ids = OFFSCREEN.map((_, i) => i).filter((i) => OFFSCREEN[i]![0] === 0 || Math.sign(OFFSCREEN[i]![0]) === side);
  return `off:${ids[int(s.rng, ids.length)] ?? 0}`;
}

// ------------------------------------------------------------ the hand

/** Is a bird on the hand, or on its way there? */
export function handTaken(s: BirdsState): boolean {
  return s.birds.some((b) => b.phase === 'onHand' || b.phase === 'approaching' || (b.phase === 'leaving' && b.flight?.t === 0 && handIndex(b.place) >= 0));
}

export function birdOnHand(s: BirdsState): Bird | null {
  return s.birds.find((b) => b.phase === 'onHand') ?? null;
}

/** Boldness without trust: its kind, its own temperament, its quirk. */
function baseBold(s: BirdsState, b: Bird): number {
  let bold = speciesById(b.species).boldness;
  if (b.indiv) {
    const ind = s.individuals[b.indiv];
    if (ind) {
      const q = quirkOf(ind);
      bold += BONDS.temperament * tieView(s, b.indiv).temperament + (q ? (QUIRKS[q].bold ?? 0) : 0);
    }
  }
  return Math.max(0.05, Math.min(1, bold));
}

/** Boldness to come closer: trust makes a bird come in sooner. */
function comeBold(s: BirdsState, b: Bird): number {
  const ind = b.indiv ? s.individuals[b.indiv] : undefined;
  return baseBold(s, b) * (1 + BIRDS.trustBold * 2 * (ind?.trust ?? 0));
}

function stageKey(b: Bird, env: StepEnvPerches): StageKey | null {
  if (b.phase === 'onHand') return 'hand';
  if (b.phase === 'approaching') return 'approach';
  if (b.phase === 'leaving') return null;
  return perchOf(b.flight ? b.flight.to : b.place, env)?.stage ?? 'tree';
}

/** What a bird at this stage puts up with: hand speed (cm/s), jerkiness (cm/s²), raise speed (raises/s). */
export function tolerances(s: BirdsState, b: Bird, key: StageKey): { speed: number; jerk: number; raise: number } {
  const bold = baseBold(s, b);
  const k = STAGE_TOLERANCE[key] * trustTolerance(s, b.indiv);
  return {
    speed: (BIRDS.speedBase + BIRDS.speedGain * bold) * k,
    jerk: (BIRDS.jerkBase + BIRDS.jerkGain * bold) * k,
    raise: (BIRDS.raiseBase + BIRDS.raiseGain * bold) * Math.max(1, k * 0.5) * trustTolerance(s, b.indiv),
  };
}

/** How the hand and the phone look to this bird right now (1 = at its limit), and the raise's share of it. */
export function stressOf(s: BirdsState, b: Bird, env: StepEnvPerches): { hand: number; raise: number } {
  const key = stageKey(b, env);
  if (!key) return { hand: 0, raise: 0 };
  const tol = tolerances(s, b, key);
  const h = s.hand;
  const hand = h.out ? Math.max(h.motion / tol.speed, h.jerk / tol.jerk) : 0;
  const raise = Math.max(0, s.phone.raiseRate) / tol.raise;
  return { hand, raise };
}

// ------------------------------------------------------------ acts

function setAct(b: Bird, act: Bird['act'], dur: number): void {
  b.act = act;
  b.actT = 0;
  b.actDur = dur;
}

function fly(b: Bird, from: Place, to: Place, dur: number, phase: Bird['phase']): void {
  b.phase = phase;
  b.t = 0;
  b.flight = { from, to, dur, t: 0, via: null };
  b.place = to;
  setAct(b, 'fly', 0);
  b.wings = 1;
}

function callText(s: BirdsState, b: { species: string; indiv: string | null }): string {
  const sp = speciesById(b.species);
  const own = b.indiv ? tieView(s, b.indiv).call : int(s.rng, sp.calls.length);
  return sp.calls[own % sp.calls.length] ?? sp.calls[0] ?? '';
}

/** Start leaving: a takeoff from where it stands, then a flight offscreen. */
export function leave(s: BirdsState, b: Bird, env: StepEnvPerches, fled: boolean, ev: BirdEvents, cause: 'flush' | 'jerk' | 'camera' = 'flush'): void {
  if (b.phase === 'leaving') return;
  const key = stageKey(b, env);
  if (fled && !b.fled) {
    s.stats.flushed++;
    ev.flushed.push(b.id);
    // scaring a bird close to you costs a little of its trust (our pick for Riley's open question)
    if (key === 'hand' || key === 'approach' || key === 'near' || key === 'ground') {
      s.today.flushed++;
      onSpooked(s, b.indiv, cause);
    }
  }
  b.fled = fled;
  // the nameplate and the pages follow who's on the hand
  if (b.phase === 'onHand') s.rev++;
  const pos = birdPos(s, b, env);
  if (b.flight && b.flight.t > 0) {
    // veer off mid-flight
    const f = Math.min(1, b.flight.t / b.flight.dur);
    b.flight = { from: b.flight.from, to: offFor(s, pos[0]), dur: BIRDS.leaveFlight, t: 0.001, via: { from: b.flight.from, to: b.flight.to, f } };
    b.phase = 'leaving';
    b.t = 0;
    setAct(b, 'fly', 0);
    b.wings = 1;
    return;
  }
  b.phase = 'leaving';
  b.t = 0;
  b.flight = { from: b.place, to: offFor(s, pos[0]), dur: BIRDS.leaveFlight, t: 0, via: null };
  setAct(b, 'takeoff', BIRDS.takeoffSpread * (fled ? 0.6 : 1));
}

/** The shutter's click: alarm to a bird on or coming to the hand, and a little to the near stages. */
export function startleShutter(s: BirdsState, env: StepEnvPerches, ev: BirdEvents): void {
  if (s.owned.silent) return;
  for (const b of s.birds) {
    if (b.phase === 'leaving') continue;
    const key = stageKey(b, env);
    const a = key === 'hand' || key === 'approach' ? BIRDS.shutterAlarm : key === 'near' || key === 'ground' ? BIRDS.shutterAlarmNear : 0;
    if (a <= 0) continue;
    b.alarm += a / trustTolerance(s, b.indiv);
    if (b.alarm >= 1) leave(s, b, env, true, ev, 'camera');
  }
}

/** The hand jerked back: every bird within reach flushes. */
export function jerkFlush(s: BirdsState, env: StepEnvPerches, ev: BirdEvents): void {
  for (const b of s.birds) {
    if (b.phase === 'leaving') continue;
    if (distFromEye(birdPos(s, b, env)) <= BIRDS.jerkRadius) leave(s, b, env, true, ev, 'jerk');
  }
}

// ------------------------------------------------------------ arrivals

/** A bird on its way: the clue shows now, the bird a few seconds later. */
function schedule(s: BirdsState, env: StepEnvPerches, ev: BirdEvents, speciesId: string, indiv: string | null): boolean {
  const perch = freePerch(s, env, isFar);
  if (!perch) return false;
  const from = `off:${int(s.rng, OFFSCREEN.length)}`;
  const inc: Incoming = { at: s.t + range(s.rng, BIRDS.clueLeadMin, BIRDS.clueLeadMax), species: speciesId, indiv, perch: perch.id, from };
  s.incoming.push(inc);
  ev.clues.push(clueFor(s, inc, perch));
  return true;
}

function clueFor(s: BirdsState, inc: Incoming, perch: PerchDef): Clue {
  const known = inc.indiv ? s.individuals[inc.indiv] : undefined;
  // a bird you know, you can know by its voice before it shows
  if (known && known.bond !== 'stranger' && chance(s.rng, 0.7)) {
    return { kind: 'call', species: inc.species, place: perch.id, text: callText(s, inc) };
  }
  const leafy = perch.stage === 'tree' || perch.stage === 'hedge';
  const kinds: Clue['kind'][] = ['call', 'rustle', 'shadow', 'flutter'];
  const w = [0.42, leafy ? 0.26 : 0.05, 0.16, leafy ? 0.16 : 0.04];
  const kind = pickWeighted(s.rng, kinds, w) ?? 'call';
  const c: Clue = { kind, species: inc.species, place: perch.id };
  if (kind === 'call') c.text = callText(s, inc);
  return c;
}

function busyIndividuals(s: BirdsState): Set<string> {
  const busy = new Set<string>();
  for (const b of s.birds) if (b.indiv) busy.add(b.indiv);
  for (const i of s.incoming) if (i.indiv) busy.add(i.indiv);
  return busy;
}

function yardCount(s: BirdsState): number {
  return s.birds.length + s.incoming.length;
}

/** A random visitor: a species by the odds, then which of its birds here (or a passer-by). */
function randomArrival(s: BirdsState, env: StepEnvPerches, ev: BirdEvents): void {
  const place = placeOf(s);
  const first = s.arrivals === 0 && place === 'yard';
  const sp = first ? speciesById(BIRDS.firstVisitor) : pickWeighted(s.rng, SPECIES, speciesWeights(s));
  if (!sp) return;
  let indiv = pickVisitor(s, sp.id, busyIndividuals(s), place);
  // the very first visitor of a game is one of the yard's own (a relationship can start there)
  if (first && !indiv) indiv = ensurePool(s, sp.id, place)[0]?.id ?? null;
  schedule(s, env, ev, sp.id, indiv);
}

function land(s: BirdsState, inc: Incoming, env: StepEnvPerches, ev: BirdEvents): void {
  let perch = perchOf(`perch:${inc.perch}`, env);
  const taken = occupied(s);
  taken.delete(inc.perch);
  if (!perch || taken.has(perch.id) || (perch.requires && !s.owned[perch.requires])) perch = freePerch(s, env, isFar);
  if (!perch) return;
  const first = s.arrivals === 0;
  const b: Bird = {
    id: s.nextBirdId++,
    species: inc.species,
    indiv: inc.indiv,
    phase: 'arriving',
    t: 0,
    place: `perch:${perch.id}`,
    flight: { from: inc.from, to: `perch:${perch.id}`, dur: range(s.rng, BIRDS.arriveFlightMin, BIRDS.arriveFlightMax), t: 0, via: null },
    stage: 'far',
    // the very first visitor gives a new player longer to get it right
    decisionsLeft: first ? BIRDS.decisionsMax * 3 : BIRDS.decisionsMin + int(s.rng, BIRDS.decisionsMax - BIRDS.decisionsMin + 1) + BIRDS.linger[speciesById(inc.species).rarity],
    nextDecision: range(s.rng, BIRDS.perchWaitMin, BIRDS.perchWaitMax),
    alarm: 0,
    unease: 0,
    fled: false,
    onHandTime: 0,
    calmTime: 0,
    ate: false,
    fed: false,
    nextCall: range(s.rng, BIRDS.callMin, BIRDS.callMax),
    act: 'fly',
    actT: 0,
    actDur: 0,
    facing: 0,
    lookYaw: 0,
    lookPitch: 0,
    wings: 1,
    sinceBalance: 0,
  };
  s.birds.push(b);
  s.arrivals++;
  s.stats.visits++;
  const life = s.life[b.species];
  if (life && !life.seen) life.seen = true;
  if (!s.today.seen.includes(b.species)) s.today.seen.push(b.species);
  // you only see it if you're watching the yard, not reading your phone
  if (s.phone.look < 0.5) onSeen(s, b.indiv);
  s.rev++;
  ev.arrived.push(b.id);
}

/** Arrivals: known birds keep their plans (at their hour), the rest come by the odds, each announced by a clue. */
function stepArrivals(s: BirdsState, env: StepEnvPerches, ev: BirdEvents): void {
  // the ones on their way
  for (let i = 0; i < s.incoming.length; i++) {
    const inc = s.incoming[i]!;
    if (s.t < inc.at) continue;
    s.incoming.splice(i--, 1);
    land(s, inc, env, ev);
  }
  if (s.day.t > DAY.yardLen) return;

  // known birds come when they planned to (Riley's doc: named birds are reliable), where they live
  const place = placeOf(s);
  for (const ind of Object.values(s.individuals)) {
    const tie = s.ties[ind.id];
    if (!tie || tie.plan < 0 || s.day.t < tie.plan) continue;
    if (homeOf(s, ind) !== place) continue;
    if (ind.migrating || busyIndividuals(s).has(ind.id)) {
      tie.plan = -2;
      continue;
    }
    if (yardCount(s) >= BIRDS.maxInYard) {
      tie.plan = s.day.t + 4;
      continue;
    }
    tie.plan = schedule(s, env, ev, ind.species, ind.id) ? -2 : s.day.t + 3;
  }

  // everyone else, by the odds
  if (s.t >= s.nextArrival) {
    if (yardCount(s) < BIRDS.maxInYard) randomArrival(s, env, ev);
    const firsts = BIRDS.firstArrivals;
    const ys = s.t - s.day.t;
    s.nextArrival = s.day.n === 1 && s.arrivals + s.incoming.length < firsts.length ? ys + (firsts[s.arrivals + s.incoming.length] ?? 0) : s.t + expo(s.rng, arrivalRate(s));
    if (s.nextArrival <= s.t) s.nextArrival = s.t + 1;
    if (yardCount(s) >= BIRDS.maxInYard) s.nextArrival = Math.max(s.nextArrival, s.t + 1.5);
  }
}

// ------------------------------------------------------------ deciding

function decide(s: BirdsState, b: Bird, env: StepEnvPerches, ev: BirdEvents): void {
  // another bird on (or coming to) your hand: it waits its turn, and that wait counts for less
  const waiting = handReady(s) && handTaken(s);
  b.decisionsLeft -= waiting ? 0.5 : 1;
  b.nextDecision = range(s.rng, BIRDS.perchWaitMin, BIRDS.perchWaitMax);
  if (b.decisionsLeft < 0 || s.day.t > DAY.yardLen) {
    leave(s, b, env, false, ev);
    return;
  }
  const ind = b.indiv ? s.individuals[b.indiv] : undefined;
  const near = b.stage === 'near';
  if (handReady(s) && !handTaken(s)) {
    const calm = Math.max(0, Math.min(1, 1.25 - b.unease));
    const shy = quirkOf(ind) === 'hates-camera' ? 1.6 : 1;
    const phoneF = Math.max(0.1, 1 - 0.45 * s.phone.raise * shy);
    const p = BIRDS.closer * comeBold(s, b) * lureOf(s, b) * calm * phoneF;
    if (chance(s.rng, Math.min(0.95, p))) {
      const trusted = (ind?.trust ?? 0) > BIRDS.skipTrust;
      if (near || (trusted && chance(s.rng, 0.5))) {
        // to the hand
        const i = int(s.rng, HAND_PERCHES.length);
        if (quirkOf(ind) === 'calls-first') ev.clues.push({ kind: 'call', species: b.species, place: perchId(b.place) ?? b.place, text: callText(s, b) });
        fly(b, b.place, `hand:${i}`, near ? BIRDS.approachFlight : BIRDS.approachFlight + BIRDS.stageFlight * 0.6, 'approaching');
        return;
      }
      const p2 = nearPerch(s, b, env);
      if (p2) {
        fly(b, b.place, `perch:${p2.id}`, BIRDS.stageFlight, 'arriving');
        return;
      }
    }
  }
  const r = rand(s.rng);
  const leaveShare = BIRDS.leaveShare * (waiting ? 0.5 : 1);
  if (r < leaveShare) {
    leave(s, b, env, false, ev);
    return;
  }
  if (r < leaveShare + BIRDS.hopShare) {
    const cur = perchId(b.place);
    const p = freePerch(s, env, (x) => (near ? isNearStage(x.stage) : isFar(x)), cur);
    if (p) {
      fly(b, b.place, `perch:${p.id}`, BIRDS.hopFlight, 'arriving');
      return;
    }
  }
  // stays put, looks around a while longer
  setAct(b, 'look', range(s.rng, 0.6, 1.6));
  b.lookYaw = range(s.rng, -1.2, 1.2);
}

function perchedActs(s: BirdsState, b: Bird, dt: number, env: StepEnvPerches, ev: BirdEvents): void {
  b.actT += dt;
  b.wings = Math.max(0, b.wings - dt / 0.25);
  b.nextCall -= dt;
  if (b.nextCall <= 0 && b.act !== 'call') {
    b.nextCall = range(s.rng, BIRDS.callMin, BIRDS.callMax);
    setAct(b, 'call', 0.7);
    b.lookPitch = 0.3;
    ev.clues.push({ kind: 'call', species: b.species, place: perchId(b.place) ?? b.place, text: callText(s, b) });
    return;
  }
  if (b.actT < b.actDur) return;
  const r = rand(s.rng);
  const ground = perchOf(b.place, env)?.stage === 'ground';
  if (ground && r < 0.3) {
    setAct(b, 'peck', BIRDS.peck);
    b.lookPitch = -0.9;
  } else if (r < 0.6) {
    setAct(b, 'look', range(s.rng, 0.5, 1.6));
    b.lookYaw = range(s.rng, -1.3, 1.3);
    b.lookPitch = range(s.rng, -0.3, 0.4);
  } else if (r < 0.78) {
    setAct(b, 'turn', BIRDS.turn);
    b.facing += range(s.rng, -1.4, 1.4);
    b.facing = Math.max(-2.2, Math.min(2.2, b.facing));
  } else {
    setAct(b, 'idle', range(s.rng, 0.4, 1.2));
    b.lookYaw *= 0.3;
  }
}

/** A bird's weight on the hand: a push proportional to its size. */
function weightKick(s: BirdsState, b: Bird, x: number, y: number): void {
  const k = speciesById(b.species).lengthCm / 14;
  kickHand(s, x * k, y * k);
}

function onHandActs(s: BirdsState, b: Bird, dt: number, ev: BirdEvents): void {
  const ind = b.indiv ? s.individuals[b.indiv] : undefined;
  const q = quirkOf(ind);
  b.actT += dt;
  b.sinceBalance += dt;
  if (b.act === 'land') {
    const k = Math.min(1, b.actT / b.actDur);
    b.wings = 1 - k * k;
  } else if (b.act === 'balance') {
    b.wings = Math.sin(Math.PI * Math.min(1, b.actT / b.actDur)) * 0.85;
  } else {
    b.wings = Math.max(0, b.wings - dt / 0.2);
  }
  if (b.actT < b.actDur) return;
  if (b.act === 'peck') {
    ev.pecks.push(b.id);
    if (!b.ate) {
      b.ate = true;
      if (s.seedInHand !== 'millet') {
        s.portions[s.seedInHand] = Math.max(0, s.portions[s.seedInHand] - BIRDS.portionPerLanding);
        s.rev++;
      }
    }
  }
  const every = q === 'flashes-wings' ? BIRDS.balanceEvery * 0.45 : BIRDS.balanceEvery;
  if (b.sinceBalance >= every && chance(s.rng, 0.6)) {
    b.sinceBalance = 0;
    setAct(b, 'balance', BIRDS.balanceFlap);
    weightKick(s, b, range(s.rng, -1, 1) * HAND.shiftKick, -0.4 * HAND.shiftKick);
    return;
  }
  const r = rand(s.rng);
  if (b.act !== 'peck' && r < 0.5) {
    setAct(b, 'peck', BIRDS.peck);
    b.lookPitch = -0.9;
  } else if (b.act === 'peck' && r < 0.35) {
    setAct(b, 'peck', BIRDS.peck);
  } else if (r < 0.85) {
    setAct(b, 'headUp', range(s.rng, BIRDS.headUpMin, BIRDS.headUpMax));
    b.lookPitch = range(s.rng, 0, 0.35);
    b.lookYaw = q === 'faces-you' ? range(s.rng, -0.25, 0.25) : range(s.rng, -1.1, 1.1);
  } else {
    setAct(b, 'turn', BIRDS.turn);
    if (q === 'faces-you') {
      // turns to face you while it eats
      const hp = HAND_PERCHES[handIndex(b.place)] ?? HAND_PERCHES[0]!;
      b.facing = -hp.yaw + range(s.rng, -0.2, 0.2);
    } else {
      b.facing += range(s.rng, -1.2, 1.2);
      b.facing = Math.max(-2, Math.min(2, b.facing));
    }
    weightKick(s, b, range(s.rng, -1, 1) * HAND.shiftKick, 0);
  }
}

/** How long a bird stays on the hand: its kind, how steady you were, trust, its habit. */
export function stayFor(s: BirdsState, b: Bird): number {
  const sp = speciesById(b.species);
  const ind = b.indiv ? s.individuals[b.indiv] : undefined;
  const q = quirkOf(ind);
  const steadiness = b.onHandTime > 0 ? b.calmTime / b.onHandTime : 1;
  return sp.stay * (BIRDS.stayBase + BIRDS.stayGain * steadiness) * (1 + BIRDS.stayTrust * (ind?.trust ?? 0)) * (q ? (QUIRKS[q].stay ?? 1) : 1);
}

// ------------------------------------------------------------ the step

export function stepBirds(s: BirdsState, dt: number, env: StepEnvPerches, ev: BirdEvents): void {
  if (s.day.phase === 'yard') stepArrivals(s, env, ev);

  const ready = handReady(s);
  for (const b of s.birds) {
    b.t += dt;

    // how the hand and the phone look to it, smoothed; alarm when past its limit
    if (b.phase !== 'leaving') {
      const key = stageKey(b, env);
      const st = stressOf(s, b, env);
      const w = key ? STAGE_ALARM[key] * (b.flight && b.phase === 'arriving' ? 0.5 : 1) : 0;
      b.unease += (Math.max(st.hand, st.raise) - b.unease) * Math.min(1, dt / 2);
      let up = Math.max(0, st.hand - 1) * BIRDS.alarmRate + Math.max(0, st.raise - 1) * BIRDS.raiseAlarm;
      if (quirkOf(b.indiv ? s.individuals[b.indiv] : undefined) === 'hates-camera' && (key === 'hand' || key === 'approach' || key === 'near' || key === 'ground')) {
        up += (BIRDS.shyAlarm * s.phone.raise) / w;
      }
      b.alarm += up * w * dt;
      b.alarm = Math.max(0, b.alarm - BIRDS.alarmDecay * dt);
      if (b.alarm >= 1 && b.phase !== 'arriving') {
        leave(s, b, env, true, ev, st.raise > st.hand ? 'camera' : 'flush');
        continue;
      }
    }

    switch (b.phase) {
      case 'arriving': {
        const f = b.flight!;
        f.t += dt;
        if (f.t >= f.dur) {
          b.flight = null;
          b.phase = 'perched';
          b.t = 0;
          const p = perchOf(b.place, env);
          b.stage = p && isNearStage(p.stage) ? 'near' : 'far';
          b.facing = range(s.rng, -0.6, 0.6);
          setAct(b, 'land', 0.3);
          b.wings = 0.8;
          // a closer stage takes a moment to settle into before it decides again
          b.nextDecision = Math.max(b.nextDecision, range(s.rng, BIRDS.perchWaitMin, BIRDS.perchWaitMax));
        }
        break;
      }
      case 'perched': {
        perchedActs(s, b, dt, env, ev);
        b.nextDecision -= dt;
        if (b.nextDecision <= 0) decide(s, b, env, ev);
        break;
      }
      case 'approaching': {
        if (!ready) {
          leave(s, b, env, false, ev);
          break;
        }
        const f = b.flight!;
        f.t += dt;
        if (f.t >= f.dur) {
          b.flight = null;
          if (s.birds.some((o) => o !== b && o.phase === 'onHand')) {
            leave(s, b, env, false, ev);
            break;
          }
          b.phase = 'onHand';
          b.stage = 'hand';
          b.t = 0;
          b.onHandTime = 0;
          b.calmTime = 0;
          b.facing = range(s.rng, -0.4, 0.4);
          setAct(b, 'land', BIRDS.landSpread);
          b.wings = 1;
          s.stats.landings++;
          weightKick(s, b, 0, -HAND.landKick);
          ev.landed.push(b.id);
          s.rev++;
        }
        break;
      }
      case 'onHand': {
        if (!ready) {
          leave(s, b, env, false, ev);
          break;
        }
        b.onHandTime += dt;
        if (stressOf(s, b, env).hand <= 1) b.calmTime += dt;
        onHandActs(s, b, dt, ev);
        if (!b.fed && b.ate && b.onHandTime >= BIRDS.feedMin) {
          // a feeding: it landed, ate and stayed (Riley's doc)
          b.fed = true;
          onFed(s, b);
          s.mood.level = Math.min(1, s.mood.level + MOOD.liveLift, Math.max(s.mood.level, s.today.moodStart + MOOD.liveMax));
          ev.fed.push(b.id);
        }
        if (b.onHandTime >= stayFor(s, b) && b.act !== 'land') leave(s, b, env, false, ev);
        break;
      }
      case 'leaving': {
        const f = b.flight!;
        if (b.act === 'takeoff') {
          b.actT += dt;
          b.wings = 1;
          if (b.actT >= b.actDur) setAct(b, 'fly', 0);
          break;
        }
        f.t += dt;
        b.wings = 1;
        break;
      }
    }
  }

  // gone: leaving birds that reached the edge
  const before = s.birds.length;
  s.birds = s.birds.filter((b) => {
    const gone = b.phase === 'leaving' && b.flight !== null && b.flight.t >= b.flight.dur;
    if (gone) ev.left.push(b.id);
    return !gone;
  });
  if (s.birds.length !== before) s.rev++;
}

/** Make sure a bird's perch still exists (the scene's perch list can change between saves). */
export function dropLostBirds(s: BirdsState, env: StepEnvPerches): void {
  const ids = new Set(openPerches(s, env).map((p) => p.id));
  s.birds = s.birds.filter((b) => {
    const target = b.flight ? b.flight.to : b.place;
    const id = target.startsWith('perch:') ? perchId(target) : null;
    return id === null || ids.has(id);
  });
  s.incoming = s.incoming.filter((i) => ids.has(i.perch));
}

/** Keep a tie for every individual (a sample or an old save may come without them). */
export function ensureTies(s: BirdsState): void {
  for (const id of Object.keys(s.individuals)) tieOf(s, id);
}
