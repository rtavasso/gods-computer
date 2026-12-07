// The bird game's whole state: plain data, serializable, deterministic.
import { SEED_IDS, SPECIES, type SeedId } from '../species.ts';
import { BIRDS } from '../numbers.ts';
import { createRng, type Rng } from './rng.ts';
import type { Stars, DealKind } from '../avian/model.ts';
import type { DayState, Individual, MoodState, DealMod } from '../contract.ts';

/**
 * Where a bird is or is going: 'perch:<id>' (a perch in the yard, see
 * PerchDef), 'hand:<i>' (one of the seed hand's perch points), 'off:<i>'
 * (an offscreen point, see OFFSCREEN).
 */
export type Place = string;

/** A flight the scene interpolates: from `from` to `to` over `dur` s, `t` s in. `via` starts it part-way along an earlier flight (a bird that veered off mid-approach). */
export interface Flight {
  from: Place;
  to: Place;
  dur: number;
  t: number;
  via: { from: Place; to: Place; f: number } | null;
}

export type BirdPhase = 'arriving' | 'perched' | 'approaching' | 'onHand' | 'leaving';

/** What the bird's body is doing, for the scene's animation. */
export type BirdAct = 'idle' | 'look' | 'peck' | 'headUp' | 'turn' | 'balance' | 'land' | 'takeoff' | 'fly';

export interface Bird {
  id: number;
  species: string;
  /** The individual this visit is (see Individual in contract.ts), or null for an unremarkable common bird. */
  indiv: string | null;
  phase: BirdPhase;
  /** Seconds in this phase. */
  t: number;
  /** Where it is (perched, on the hand) or is headed (flying). */
  place: Place;
  flight: Flight | null;
  decisionsLeft: number;
  /** Seconds until the next decision (perched). */
  nextDecision: number;
  alarm: number;
  /** Leaving because it was scared. */
  fled: boolean;
  /** On the hand: seconds there, seconds of it the hand was calm, and whether it has eaten (portion taken). */
  onHandTime: number;
  calmTime: number;
  ate: boolean;
  /** Animation: current act, seconds into it, its length. */
  act: BirdAct;
  actT: number;
  actDur: number;
  /** Body yaw relative to the place's own facing, radians. */
  facing: number;
  /** Head turn relative to the body, radians. */
  lookYaw: number;
  lookPitch: number;
  /** 0 folded … 1 fully open. */
  wings: number;
  sinceBalance: number;
}

export interface HandState {
  /** Held out (true) or resting at your side (false). */
  out: boolean;
  /** 0 closed … 1 open, eased by the sim (the scene reads it for the `close` clip). */
  open: number;
  /** Seconds left of a seed change (the hand is closed meanwhile). */
  changing: number;
  pendingSeed: SeedId | null;
  /** Offset from rest, cm (x right, y up). */
  x: number;
  y: number;
  /** Drift velocity, input velocity, total velocity, cm/s. */
  dx: number;
  dy: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
  /** |v| smoothed: what the birds watch. */
  motion: number;
  /** 0 … 1. */
  fatigue: number;
  strained: boolean;
  /** Sim time of the next twitch's kick. */
  twitchAt: number;
  /** 0 … 1 while the warning shake shows. */
  tremor: number;
  /** Seconds since the last jerk back to rest (large = none recently). */
  sinceJerk: number;
  /** Held breath (Riley's doc): > 0 while held (tremor damped), < 0 the rebound after (worse), 0 normal. −1 … 1. */
  breath: number;
}

export interface PhoneState {
  /** Wanted raised (input). */
  raised: boolean;
  /** 0 lowered … 1 raised. */
  raise: number;
  /** Current shake amplitude, 0 … 1. */
  shake: number;
  /** Seconds since the raise completed. */
  sinceRaised: number;
  /** Aim, radians: yaw (0 straight ahead, + left) and pitch (+ up). */
  yaw: number;
  pitch: number;
  /** Shake offsets added to the aim, radians (deterministic noise). */
  shakeYaw: number;
  shakePitch: number;
  zoom: number;
  /** Turn speed, degrees per second, smoothed. */
  turnSpeed: number;
  cooldown: number;
  burstLeft: number;
  shutterHeld: boolean;
  /** Seconds since the last shot. */
  sinceShot: number;
  /** 0 … 1: the phone brought close to read Avian (attention off the seed hand). */
  look: number;
}

export interface Photo {
  id: string;
  takenAt: number;
  species: string | null;
  birdId: number | null;
  /** Quality 0 … 1. */
  q: number;
  stars: Stars;
  tags: string[];
  seed: SeedId;
  posted: boolean;
  motionCam: boolean;
  /** How it was taken, so a lost image can be drawn again. */
  shot: { yaw: number; pitch: number; zoom: number; place: Place | null };
}

export interface Post {
  id: string;
  photoId: string;
  species: string | null;
  q: number;
  stars: Stars;
  tags: string[];
  postedAt: number;
  value: number;
  /** Totals this post brings, and how much of each has arrived. */
  followers: number;
  likes: number;
  creditedF: number;
  creditedL: number;
  commentSeed: number;
  caption: string;
  dealId: string | null;
}

export interface Deal {
  id: string;
  brand: string;
  tagline: string;
  kind: DealKind;
  species: string | null;
  seed: SeedId | null;
  ask: string;
  pay: number;
  state: 'offer' | 'active' | 'done' | 'missed';
  timeLeft: number;
  /** Seconds to fulfil once accepted. */
  window: number;
  /** What accepting it makes you live with (contract.ts). */
  mods: DealMod[];
}

/** Someone else's post in the home feed. */
export interface NpcPost {
  id: string;
  seed: number;
  species: string | null;
  postedAt: number;
  likes: number;
}

export interface Note {
  id: string;
  at: number;
  kind: 'likes' | 'followers' | 'deal' | 'comment' | 'away' | 'paid';
  text: string;
}

export interface LifeState {
  seen: boolean;
  photographed: boolean;
  posted: boolean;
  bestStars: Stars;
  bestPhotoId: string | null;
}

export interface AwayReport {
  seconds: number;
  visits: number;
  photos: number;
  followers: number;
  likes: number;
  dealsMissed: number;
}

export interface BirdsState {
  version: 1;
  seed: number;
  rng: Rng;
  /** Sim seconds since the game began (away time included). */
  t: number;
  tick: number;
  /** Bumps whenever something the app shows changes. */
  rev: number;
  hand: HandState;
  phone: PhoneState;
  birds: Bird[];
  nextBirdId: number;
  arrivals: number;
  nextArrival: number;
  money: number;
  followers: number;
  likes: number;
  fundPaid: number;
  seedInHand: SeedId;
  unlocked: Record<SeedId, boolean>;
  portions: Record<SeedId, number>;
  owned: Record<string, boolean>;
  roll: Photo[];
  posts: Post[];
  deals: Deal[];
  nextDealAt: number;
  feed: NpcPost[];
  nextFeedAt: number;
  life: Record<string, LifeState>;
  notes: Note[];
  ids: { photo: number; post: number; deal: number; note: number; npc: number };
  read: { home: number; deals: number; profile: number };
  away: AwayReport | null;
  handle: string;
  displayName: string;
  lastPostAt: number;
  motionCamClock: number;
  /** Seconds of golden blend held out (the vagrant's clock). */
  goldenTime: number;
  stats: { landings: number; flushed: number; shots: number; jerks: number; visits: number };
  /** Phase 2 (contract.ts): the day, the birds you know, how you are. */
  day: DayState;
  individuals: Record<string, Individual>;
  nextIndiv: number;
  mood: MoodState;
}

/** A time that never comes (JSON-safe, unlike Infinity). */
export const NEVER = 1e12;

export function newHand(): HandState {
  return {
    out: false, open: 0, changing: 0, pendingSeed: null,
    x: 0, y: 0, dx: 0, dy: 0, ux: 0, uy: 0, vx: 0, vy: 0,
    motion: 0, fatigue: 0, strained: false, twitchAt: 14, tremor: 0, sinceJerk: 999, breath: 0,
  };
}

export function newPhone(): PhoneState {
  return {
    raised: false, raise: 0, shake: 0, sinceRaised: 0,
    yaw: 0, pitch: 0, shakeYaw: 0, shakePitch: 0, zoom: 1, turnSpeed: 0,
    cooldown: 0, burstLeft: 0, shutterHeld: false, sinceShot: 999, look: 0,
  };
}

export function newGame(seed: number): BirdsState {
  const life: Record<string, LifeState> = {};
  for (const s of SPECIES) life[s.id] = { seen: false, photographed: false, posted: false, bestStars: 0, bestPhotoId: null };
  const unlocked = {} as Record<SeedId, boolean>;
  const portions = {} as Record<SeedId, number>;
  for (const id of SEED_IDS) {
    unlocked[id] = id === 'millet';
    portions[id] = 0;
  }
  return {
    version: 1,
    seed,
    rng: createRng(seed),
    t: 0,
    tick: 0,
    rev: 1,
    hand: newHand(),
    phone: newPhone(),
    birds: [],
    nextBirdId: 1,
    arrivals: 0,
    nextArrival: BIRDS.firstArrivals[0] ?? 4,
    money: 0,
    followers: 0,
    likes: 0,
    fundPaid: 0,
    seedInHand: 'millet',
    unlocked,
    portions,
    owned: {},
    roll: [],
    posts: [],
    deals: [],
    nextDealAt: NEVER,
    feed: [],
    nextFeedAt: 0,
    life,
    notes: [],
    ids: { photo: 1, post: 1, deal: 1, note: 1, npc: 1 },
    read: { home: 0, deals: 0, profile: 0 },
    away: null,
    handle: '@backyard.you',
    displayName: 'You',
    lastPostAt: -NEVER,
    motionCamClock: 0,
    goldenTime: 0,
    stats: { landings: 0, flushed: 0, shots: 0, jerks: 0, visits: 0 },
    day: { n: 1, phase: 'morning', t: 0 },
    individuals: {},
    nextIndiv: 1,
    mood: { level: 0.25 },
  };
}
