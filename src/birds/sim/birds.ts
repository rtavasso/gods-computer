// Birds in the yard: arrivals, perching, deciding, coming to the hand,
// eating, startling, leaving. Each bird's act/actT/wings/facing/look fields
// are what the scene animates; flights are from/to places it interpolates.
import { BIRDS, HAND_PERCHES, OFFSCREEN, type PerchDef } from '../numbers.ts';
import { SPECIES, speciesById, type Species, SEED_IDS } from '../species.ts';
import { ITEMS, HOUSE_RARE_BONUS } from '../shop.ts';
import { seedById } from '../seeds.ts';
import { chance, expo, int, pickWeighted, rand, range } from './rng.ts';
import { birdPos, distFromEye, handIndex, perchId, placePos, tolerance, type StepEnvPerches } from './places.ts';
import { handReady } from './hand.ts';
import type { Bird, BirdsState, Place } from './state.ts';

export interface BirdEvents {
  arrived: number[];
  landed: number[];
  flushed: number[];
  left: number[];
  pecks: number[];
}

const RARE_UP = new Set(['rare', 'epic', 'legendary']);

export function rarityWeight(sp: Species): number {
  return BIRDS.rarityWeight[sp.rarity];
}

/** Arrival rate multiplier from what's in the yard. */
export function yardRate(s: BirdsState): number {
  let r = 1;
  for (const it of ITEMS) if (s.owned[it.id] && it.arrivals) r += it.arrivals;
  return r;
}

export function arrivalRate(s: BirdsState): number {
  return BIRDS.arrivalRate * seedById(s.seedInHand).rate * yardRate(s);
}

/** How likely each species is to be the next visitor, with this seed in hand. */
export function speciesWeights(s: BirdsState, seedIdx = SEED_IDS.indexOf(s.seedInHand)): number[] {
  return SPECIES.map((sp) => {
    const rw = rarityWeight(sp);
    let w = (sp.seeds[seedIdx] ?? 0) * rw;
    for (const it of ITEMS) {
      if (s.owned[it.id] && it.favours?.includes(sp.id)) w += (it.favourBonus ?? 0) * rw;
    }
    if (s.owned.house && RARE_UP.has(sp.rarity)) w *= 1 + HOUSE_RARE_BONUS;
    if (sp.rarity === 'legendary') w *= vagrantChance(s);
    return w;
  });
}

/** 0 … 1: how ready the vagrant is to turn up (it needs a long spell of golden blend). */
export function vagrantChance(s: BirdsState): number {
  return Math.max(0, Math.min(1, (s.goldenTime - BIRDS.vagrantAfter) / BIRDS.vagrantRamp));
}

export function openPerches(s: BirdsState, env: StepEnvPerches): PerchDef[] {
  return env.perches.filter((p) => !p.requires || s.owned[p.requires]);
}

function occupied(s: BirdsState): Set<string> {
  const taken = new Set<string>();
  for (const b of s.birds) {
    const target = b.flight ? b.flight.to : b.place;
    const id = perchId(target);
    if (id) taken.add(id);
    const here = perchId(b.place);
    if (here && b.flight && b.flight.t <= 0) taken.add(here);
  }
  return taken;
}

function freePerch(s: BirdsState, env: StepEnvPerches, not?: string): PerchDef | null {
  const taken = occupied(s);
  const free = openPerches(s, env).filter((p) => !taken.has(p.id) && p.id !== not);
  if (free.length === 0) return null;
  // birds prefer feeders and the house when they're there
  const w = free.map((p) => (p.requires ? 2.2 : 1));
  return pickWeighted(s.rng, free, w);
}

function offFor(s: BirdsState, from: [number, number, number]): Place {
  const side = from[0] < 0 ? -1 : 1;
  const ids = OFFSCREEN.map((_, i) => i).filter((i) => OFFSCREEN[i]![0] === 0 || Math.sign(OFFSCREEN[i]![0]) === side);
  return `off:${ids[int(s.rng, ids.length)] ?? 0}`;
}

/** Is a bird on the hand, or on its way there? */
export function handTaken(s: BirdsState): boolean {
  return s.birds.some((b) => b.phase === 'onHand' || b.phase === 'approaching' || (b.phase === 'leaving' && b.flight?.t === 0 && handIndex(b.place) >= 0));
}

export function birdOnHand(s: BirdsState): Bird | null {
  return s.birds.find((b) => b.phase === 'onHand') ?? null;
}

function spawn(s: BirdsState, env: StepEnvPerches, ev: BirdEvents): void {
  const perch = freePerch(s, env);
  if (!perch) return;
  const sp = s.arrivals === 0 ? speciesById(BIRDS.firstVisitor) : pickWeighted(s.rng, SPECIES, speciesWeights(s));
  if (!sp) return;
  const from = `off:${int(s.rng, OFFSCREEN.length)}`;
  const b: Bird = {
    id: s.nextBirdId++,
    species: sp.id,
    indiv: null,
    phase: 'arriving',
    t: 0,
    place: `perch:${perch.id}`,
    flight: { from, to: `perch:${perch.id}`, dur: range(s.rng, BIRDS.arriveFlightMin, BIRDS.arriveFlightMax), t: 0, via: null },
    // the very first visitor gives a new player longer to get it right
    decisionsLeft: s.arrivals === 0 ? BIRDS.decisionsMax * 3 : BIRDS.decisionsMin + int(s.rng, BIRDS.decisionsMax - BIRDS.decisionsMin + 1),
    nextDecision: range(s.rng, BIRDS.perchWaitMin, BIRDS.perchWaitMax),
    alarm: 0,
    fled: false,
    onHandTime: 0,
    calmTime: 0,
    ate: false,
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
  const life = s.life[sp.id];
  if (life && !life.seen) {
    life.seen = true;
    s.rev++;
  }
  ev.arrived.push(b.id);
}

function setAct(b: Bird, act: Bird['act'], dur: number): void {
  b.act = act;
  b.actT = 0;
  b.actDur = dur;
}

/** Start leaving: a takeoff from where it stands, then a flight offscreen. */
export function leave(s: BirdsState, b: Bird, env: StepEnvPerches, fled: boolean, ev: BirdEvents): void {
  if (b.phase === 'leaving') return;
  if (fled && !b.fled) {
    s.stats.flushed++;
    ev.flushed.push(b.id);
  }
  b.fled = fled;
  const pos = birdPos(s, b, env);
  if (b.flight && b.flight.t > 0) {
    // veer off mid-flight
    const f = Math.min(1, b.flight.t / b.flight.dur);
    b.flight = { from: b.flight.from, to: offFor(s, pos), dur: BIRDS.leaveFlight, t: 0.001, via: { from: b.flight.from, to: b.flight.to, f } };
    b.phase = 'leaving';
    b.t = 0;
    setAct(b, 'fly', 0);
    b.wings = 1;
    return;
  }
  b.phase = 'leaving';
  b.t = 0;
  b.flight = { from: b.place, to: offFor(s, pos), dur: BIRDS.leaveFlight, t: 0, via: null };
  setAct(b, 'takeoff', BIRDS.takeoffSpread);
}

function flush(s: BirdsState, b: Bird, env: StepEnvPerches, ev: BirdEvents): void {
  if (b.phase === 'leaving') return;
  leave(s, b, env, true, ev);
}

/** Add alarm to the birds on or flying to the hand (the shutter's click). */
export function startleNearHand(s: BirdsState, amount: number, env: StepEnvPerches, ev: BirdEvents): void {
  for (const b of s.birds) {
    if (b.phase === 'onHand' || b.phase === 'approaching') {
      b.alarm += amount;
      if (b.alarm >= 1) flush(s, b, env, ev);
    }
  }
}

/** The hand jerked back: every bird within reach flushes. */
export function jerkFlush(s: BirdsState, env: StepEnvPerches, ev: BirdEvents): void {
  for (const b of s.birds) {
    if (b.phase === 'leaving') continue;
    if (distFromEye(birdPos(s, b, env)) <= BIRDS.jerkRadius) flush(s, b, env, ev);
  }
}

function decide(s: BirdsState, b: Bird, env: StepEnvPerches, ev: BirdEvents): void {
  b.decisionsLeft--;
  if (b.decisionsLeft < 0) {
    leave(s, b, env, false, ev);
    return;
  }
  const sp = speciesById(b.species);
  const lure = sp.seeds[SEED_IDS.indexOf(s.seedInHand)] ?? 0;
  if (handReady(s) && !handTaken(s) && lure > 0) {
    const calm = Math.exp(-s.hand.motion / tolerance(b));
    if (chance(s.rng, sp.boldness * lure * calm)) {
      const i = int(s.rng, HAND_PERCHES.length);
      b.phase = 'approaching';
      b.t = 0;
      b.flight = { from: b.place, to: `hand:${i}`, dur: BIRDS.approachFlight, t: 0, via: null };
      b.place = `hand:${i}`;
      setAct(b, 'fly', 0);
      b.wings = 1;
      return;
    }
  }
  if (chance(s.rng, BIRDS.movePerch)) {
    const cur = perchId(b.place) ?? undefined;
    const p = freePerch(s, env, cur);
    if (p && chance(s.rng, 0.5)) {
      b.phase = 'arriving';
      b.t = 0;
      b.flight = { from: b.place, to: `perch:${p.id}`, dur: BIRDS.hopFlight, t: 0, via: null };
      b.place = `perch:${p.id}`;
      setAct(b, 'fly', 0);
      b.wings = 1;
    } else {
      // stays put, looks around a while longer
      setAct(b, 'look', range(s.rng, 0.6, 1.6));
      b.lookYaw = range(s.rng, -1.2, 1.2);
    }
    b.nextDecision = range(s.rng, BIRDS.perchWaitMin, BIRDS.perchWaitMax);
    return;
  }
  leave(s, b, env, false, ev);
}

function perchedActs(s: BirdsState, b: Bird, dt: number): void {
  b.actT += dt;
  b.wings = Math.max(0, b.wings - dt / 0.25);
  if (b.actT < b.actDur) return;
  const r = rand(s.rng);
  if (r < 0.55) {
    setAct(b, 'look', range(s.rng, 0.5, 1.6));
    b.lookYaw = range(s.rng, -1.3, 1.3);
    b.lookPitch = range(s.rng, -0.3, 0.4);
  } else if (r < 0.75) {
    setAct(b, 'turn', BIRDS.turn);
    b.facing += range(s.rng, -1.4, 1.4);
    b.facing = Math.max(-2.2, Math.min(2.2, b.facing));
  } else {
    setAct(b, 'idle', range(s.rng, 0.4, 1.2));
    b.lookYaw *= 0.3;
  }
}

function onHandActs(s: BirdsState, b: Bird, dt: number, ev: BirdEvents): void {
  b.actT += dt;
  b.sinceBalance += dt;
  if (b.act === 'land') {
    const k = Math.min(1, b.actT / b.actDur);
    b.wings = 1 - k * k;
  } else if (b.act === 'balance') {
    b.wings = Math.sin(Math.PI * Math.min(1, b.actT / b.actDur)) * 0.8;
  } else {
    b.wings = Math.max(0, b.wings - dt / 0.2);
  }
  if (b.actT < b.actDur) return;
  if (b.act === 'peck' && !b.ate) {
    b.ate = true;
    ev.pecks.push(b.id);
    if (s.seedInHand !== 'millet') {
      s.portions[s.seedInHand] = Math.max(0, s.portions[s.seedInHand] - BIRDS.portionPerLanding);
      s.rev++;
    }
  } else if (b.act === 'peck') {
    ev.pecks.push(b.id);
  }
  if (b.sinceBalance >= BIRDS.balanceEvery && chance(s.rng, 0.6)) {
    b.sinceBalance = 0;
    setAct(b, 'balance', BIRDS.balanceFlap);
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
    b.lookYaw = range(s.rng, -1.1, 1.1);
  } else {
    setAct(b, 'turn', BIRDS.turn);
    b.facing += range(s.rng, -1.2, 1.2);
    b.facing = Math.max(-2, Math.min(2, b.facing));
  }
}

export function stepBirds(s: BirdsState, dt: number, env: StepEnvPerches, ev: BirdEvents): void {
  // arrivals
  if (s.t >= s.nextArrival) {
    if (s.birds.length < BIRDS.maxInYard) spawn(s, env, ev);
    const firsts = BIRDS.firstArrivals;
    s.nextArrival = s.arrivals < firsts.length ? (firsts[s.arrivals] ?? 0) : s.t + expo(s.rng, arrivalRate(s));
    if (s.birds.length >= BIRDS.maxInYard) s.nextArrival = Math.max(s.nextArrival, s.t + 1);
  }

  const m = s.hand.out ? s.hand.motion : 0;
  const ready = handReady(s);
  for (const b of s.birds) {
    b.t += dt;

    // alarm from the hand's motion
    let share = 0;
    if (b.phase === 'onHand' || b.phase === 'approaching') share = 1;
    else if (b.phase === 'perched') share = BIRDS.perchedAlarmShare;
    if (share > 0) {
      const tol = tolerance(b);
      const over = m - tol;
      if (over > 0) b.alarm += (over / tol) * BIRDS.alarmRate * share * dt;
    }
    b.alarm = Math.max(0, b.alarm - BIRDS.alarmDecay * dt);
    if (b.alarm >= 1 && b.phase !== 'leaving' && b.phase !== 'arriving') {
      flush(s, b, env, ev);
      continue;
    }

    switch (b.phase) {
      case 'arriving': {
        const f = b.flight!;
        f.t += dt;
        if (f.t >= f.dur) {
          b.flight = null;
          b.phase = 'perched';
          b.t = 0;
          b.facing = range(s.rng, -0.6, 0.6);
          setAct(b, 'land', 0.3);
          b.wings = 0.8;
        }
        break;
      }
      case 'perched': {
        perchedActs(s, b, dt);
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
          b.t = 0;
          b.onHandTime = 0;
          b.calmTime = 0;
          b.facing = range(s.rng, -0.4, 0.4);
          setAct(b, 'land', BIRDS.landSpread);
          b.wings = 1;
          s.stats.landings++;
          ev.landed.push(b.id);
        }
        break;
      }
      case 'onHand': {
        if (!ready) {
          leave(s, b, env, false, ev);
          break;
        }
        b.onHandTime += dt;
        if (m <= tolerance(b)) b.calmTime += dt;
        onHandActs(s, b, dt, ev);
        const sp = speciesById(b.species);
        const steadiness = b.onHandTime > 0 ? b.calmTime / b.onHandTime : 1;
        if (b.onHandTime >= sp.stay * (BIRDS.stayBase + BIRDS.stayGain * steadiness) && b.act !== 'land') leave(s, b, env, false, ev);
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
    const id = perchId(b.flight ? b.flight.to : b.place);
    return id === null || ids.has(id);
  });
}

export { placePos };
