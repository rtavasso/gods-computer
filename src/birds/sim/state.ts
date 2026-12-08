// The bird game's whole state: plain data, serializable, deterministic.
import { SEED_IDS, SPECIES, type SeedId } from '../species.ts';
import { BIRDS, HAND, MOOD } from '../numbers.ts';
import { createRng, type Rng } from './rng.ts';
import type { Stars, DealKind } from '../avian/model.ts';
import type { BuildingId, DayState, Individual, MoodState, DealMod, PlaceId } from '../contract.ts';

/**
 * Where a bird is or is going: 'perch:<id>' (a yard perch, see
 * yard-perches.ts), 'hand:<i>' (one of the seed hand's perch points),
 * 'off:<i>' (an offscreen point, see OFFSCREEN).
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

/**
 * arriving: flying in to a perch (from offscreen, or hopping between perches).
 * perched: on a yard perch (any stage). approaching: flying to the hand.
 * onHand: on the hand. leaving: taking off and flying away.
 */
export type BirdPhase = 'arriving' | 'perched' | 'approaching' | 'onHand' | 'leaving';

/** What the bird's body is doing, for the scene's animation. */
export type BirdAct = 'idle' | 'look' | 'peck' | 'headUp' | 'turn' | 'balance' | 'land' | 'takeoff' | 'fly' | 'call';

export interface Bird {
  id: number;
  species: string;
  /** The individual this visit is (see Individual in contract.ts), or null for an unremarkable passer-by. */
  indiv: string | null;
  phase: BirdPhase;
  /** Seconds in this phase. */
  t: number;
  /** Where it is (perched, on the hand) or is headed (flying). */
  place: Place;
  flight: Flight | null;
  /** Approach stage it stands at: 'far' (tree, fence, hedge, feeders), 'near' (near branch or ground), 'hand'. */
  stage: 'far' | 'near' | 'hand';
  decisionsLeft: number;
  /** Seconds until the next decision (perched). */
  nextDecision: number;
  alarm: number;
  /** How the hand has looked to this bird lately (stress, smoothed over ~2 s; 1 = at its limit). */
  unease: number;
  /** Leaving because it was scared. */
  fled: boolean;
  /** On the hand: seconds there, seconds of it the hand was calm, and whether it has eaten (portion taken). */
  onHandTime: number;
  calmTime: number;
  ate: boolean;
  /** Counted as a feeding (landed and stayed). */
  fed: boolean;
  /** Seconds until it calls again (perched). */
  nextCall: number;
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
  /** The drift's force (what pushes), the drift's velocity, your correction's velocity, total velocity, cm/s. */
  fx: number;
  fy: number;
  dx: number;
  dy: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
  /** |v| smoothed: how much the hand moves (birds watch it). */
  motion: number;
  /** |dv/dt| smoothed, cm/s²: how jerky it moves (birds watch this most). */
  jerk: number;
  /** 0 … 1. */
  fatigue: number;
  strained: boolean;
  /** Downward pull right now, cm/s (fatigue, a watch). */
  sag: number;
  /** Sim time of the next twitch's kick. */
  twitchAt: number;
  /** 0 … 1: how much the hand visibly shakes (a twitch's warning, or tremor). */
  tremor: number;
  /** Physiological tremor, 1 normal (fatigue, an energy drink, a held breath and its rebound change it). */
  shakiness: number;
  /** Seconds since the last jerk back to rest (large = none recently). */
  sinceJerk: number;
  /** Held breath (Riley's doc): > 0 while held (tremor damped), < 0 the rebound after (worse), 0 normal. −1 … 1. */
  breath: number;
  /** Seconds the breath has been held (while held), or the rebound's depth (while recovering). */
  breathHeld: number;
}

export interface PhoneState {
  /** Raise key held: +1 raising, −1 lowering, 0 neither. */
  raising: number;
  /** Seconds the raise key has been held (the raise speeds up). */
  raiseHeld: number;
  /** Raise speed now, per second (what a bird judges). */
  raiseRate: number;
  /** 0 lowered … 1 raised. */
  raise: number;
  /** Kept for the stand-in view: raise > 0.98. */
  raised: boolean;
  /** Current shake amplitude, 0 … 1. */
  shake: number;
  /** The shutter's jolt, decaying. */
  jolt: number;
  /** Seconds since the raise completed. */
  sinceRaised: number;
  /** Aim, radians: yaw (0 straight ahead, + left) and pitch (+ up). Follows the palm plus your framing. */
  yaw: number;
  pitch: number;
  /** Your framing nudge away from the palm, radians. */
  frameYaw: number;
  framePitch: number;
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
  /** An exposure under way: seconds left, and what moved during it. */
  exposure: number;
  expN: number;
  expHand: number;
  expTurn: number;
  expShake: number;
}

export interface Photo {
  id: string;
  takenAt: number;
  species: string | null;
  birdId: number | null;
  /** The individual in the frame, if it's one you could know. */
  indiv: string | null;
  /** Quality 0 … 1. */
  q: number;
  stars: Stars;
  tags: string[];
  seed: SeedId;
  posted: boolean;
  motionCam: boolean;
  /** 0 … 1: motion blur, for the drawing of the photo. */
  blur: number;
  /** A sponsor's filter on it (1 … 3), 0 none. */
  filter: number;
  /** The sponsor's product is in the shot. */
  product: boolean;
  /** In-game day and time of day (seconds since midnight) it was taken. */
  day: number;
  clock: number;
  /** How it was taken, so a lost image can be drawn again. */
  shot: { yaw: number; pitch: number; zoom: number; place: Place | null };
  /** Step 6: where it was taken ('yard' when absent). */
  where?: PlaceId;
}

export interface Post {
  id: string;
  photoId: string;
  species: string | null;
  indiv: string | null;
  q: number;
  stars: Stars;
  tags: string[];
  postedAt: number;
  /** In-game day and clock it went up. */
  day: number;
  clock: number;
  value: number;
  /** Totals this post brings, and how much of each has arrived (most of it overnight). */
  followers: number;
  likes: number;
  creditedF: number;
  creditedL: number;
  /** It has had its night (all of it credited). */
  slept: boolean;
  commentSeed: number;
  caption: string;
  dealId: string | null;
  /** The sponsor whose post this is, if any. */
  sponsor: string | null;
}

/** What a deal asks for, as the sim checks it. */
export type DealNeed = 'stars3' | 'handfed' | 'species' | 'seed' | 'wings' | 'named' | 'product' | 'any';

export interface Deal {
  id: string;
  brand: string;
  tagline: string;
  /** The Avian card's kind (closest of its five). */
  kind: DealKind;
  species: string | null;
  seed: SeedId | null;
  ask: string;
  pay: number;
  state: 'offer' | 'active' | 'done' | 'missed';
  /** Seconds of daylight left to fulfil (active) or answer (offer): derived from the day, kept for the app. */
  timeLeft: number;
  /** In-game days it runs once accepted. */
  window: number;
  /** What accepting it makes you live with (contract.ts). */
  mods: DealMod[];
  /** Recurring sponsor and which deal with them this is (they escalate). */
  sponsor: string;
  round: number;
  need: DealNeed;
  /** Posts it needs, and how many counted so far. */
  count: number;
  got: number;
  /** A named bird it wants in the shot, if any. */
  indiv: string | null;
  /** The day it was offered, and the last day it runs once accepted. */
  offeredDay: number;
  endDay: number;
  /** The mandated caption, if any. */
  caption: string | null;
  /** Step 6: paid up front on accepting (Perchance's deal): it asks no posts and ends done, not missed. */
  advance?: boolean;
}

/** Someone else's post in the home feed. */
export interface NpcPost {
  id: string;
  seed: number;
  species: string | null;
  postedAt: number;
  likes: number;
  /** In-game day and clock it went up (for Avian's ages in game time). */
  day?: number;
  clock?: number;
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
  /** In-game days that passed (0 or 1). */
  nights: number;
}

/** What the sim keeps about a bird you could know, beside its Individual (contract.ts). */
export interface Tie {
  /** Index into its species' calls: its own voice. */
  call: number;
  /** −1 … 1: bolder or shyer than its kind. */
  temperament: number;
  /** Distinct days it has fed from your hand. */
  daysFed: number;
  /** Highest trust it ever had (rebuilding is faster). */
  peak: number;
  /** Naming put off until after this day. */
  laterDay: number;
  /** A visit planned today: yard seconds it comes at (−1 none, −2 already came). */
  plan: number;
  /** Where its season starts (days); seasonal migrants are away part of each cycle. */
  phase: number;
  /** Feedings during its hour, and times its quirk showed. */
  hourFeeds: number;
  quirkSeen: number;
  /** Your best photo of it. */
  photoId: string | null;
  photoStars: number;
  /** Fed today, seen today. */
  fedToday: boolean;
  seenToday: boolean;
  /** Step 6: where it lives (it plans visits only there), and where its pool began ('yard' when absent). */
  home?: PlaceId;
  born?: PlaceId;
  /** Step 6: its leg band's code, once banded ('Band 2851-03417, green over white'). */
  band?: string;
}

/** A bird on its way: its clue already showed, it arrives at `at`. */
export interface Incoming {
  at: number;
  species: string;
  indiv: string | null;
  perch: string;
  from: Place;
}

/** What happened today, for the evening page and tonight's mood. */
export interface DayLog {
  fed: Array<{ indiv: string | null; species: string; firstTime: boolean }>;
  seen: string[];
  photos: number;
  posted: number;
  flushed: number;
  /** Seconds the phone was close (Avian), seconds the hand was out. */
  phoneTime: number;
  handTime: number;
  named: string[];
  /** Sponsored posts made today, and the mood this morning (a feeding lifts it a little, up to a point). */
  sponsored: number;
  moodStart: number;
  /** Step 6: a day at the office (no birds at all). */
  office?: boolean;
}

/** What last night brought, for the morning page and Avian. */
export interface NightLog {
  day: number;
  followers: number;
  likes: number;
  posts: number;
  offers: number;
  /** Moments for the morning's journal lines. */
  events: string[];
}

/** Step 6: the sanctuary (one crew, one building at a time). */
export interface SanctuaryState {
  /** Open buildings, in the order they opened. */
  open: BuildingId[];
  /** Under construction, and nights of work left. */
  building: BuildingId | null;
  daysLeft: number;
  /** Last night: what the buildings earned, and what finished. */
  income: number;
  opened: BuildingId[];
  /** Birds you know that moved into a habitat when it last opened (indiv ids), for the morning's lines. */
  moved: string[];
  /** Today's office day, if it was one: what it earned, build days taken off, and its lines. */
  office: { income: number; buildDays: number; lines: string[] } | null;
  officeDays: number;
  /** The ceiling Avian last warned you were near (0 none): it says so once per ceiling. */
  tamNoted: number;
}

/** Step 6: Perchance's markets on one cam. */
export interface MarketState {
  id: string;
  kind: 'first' | 'shows';
  /** shows: the species asked about. */
  species: string | null;
  /** Outcome ids and the crowd's decimal odds, fixed for the day. */
  outcomes: Array<{ id: string; odds: number }>;
  result: string | null;
  /** Yard seconds it closed or settled at (−1 not yet). */
  closedAt: number;
  settledAt: number;
}

/** A cam's day: its stock, its weather, who really comes (and when), its markets. */
export interface CamState {
  id: string;
  seed: string;
  weather: number;
  /** Today's visits (yard seconds), simulated at dawn from the true odds and revealed as the day goes. */
  visits: Array<{ at: number; species: string }>;
  /** First visitors of earlier days, newest first. */
  history: string[];
  markets: MarketState[];
}

export interface Bet {
  id: string;
  marketId: string;
  camId: string;
  outcome: string;
  stake: number;
  odds: number;
  state: 'open' | 'won' | 'lost';
  payout: number;
  day: number;
  /** Order it settled in (for unread), 0 while open. */
  seq: number;
}

/** Step 6: Perchance, the betting app (its own random stream, so it never changes how the yard plays). */
export interface PerchanceState {
  installed: boolean;
  /** The day it installed itself (0 not yet), for the morning page's line. */
  installedDay: number;
  /** You've had the money it waits for (it installs the next morning). */
  due: boolean;
  rng: Rng;
  /** The day the cams' markets are for (0 none yet). */
  day: number;
  cams: CamState[];
  bets: Bet[];
  nextBet: number;
  seq: number;
  readSeq: number;
  staked: number;
  returned: number;
  /** Net result per day (won − staked), the last few days. */
  net: Array<{ day: number; net: number }>;
  /** Last night's settled bets (for the morning page). */
  lastNight: { won: number; lost: number; net: number } | null;
  /** The day Perchance last offered its deal (0 never). */
  offeredDay: number;
  /** Yard seconds of the cams' next event (a close, a visit coming or going): stepping is a compare until then. */
  next: number;
}

export interface Wind {
  /** Seconds until the next gust starts. */
  next: number;
  /** A gust under way: seconds in, length, strength cm/s, direction (radians in the screen plane, 0 = right). */
  t: number;
  dur: number;
  peak: number;
  dir: number;
  /** 0 … 1 now: what the scene sways leaves by. */
  strength: number;
}

export interface BirdsState {
  version: 2;
  seed: number;
  rng: Rng;
  /** Sim seconds since the game began (away time included). */
  t: number;
  tick: number;
  /** Bumps whenever something the app or the pages show changes. */
  rev: number;
  hand: HandState;
  phone: PhoneState;
  wind: Wind;
  birds: Bird[];
  incoming: Incoming[];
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
  /** How many deals each sponsor has offered (they come back, asking more). */
  sponsorRounds: Record<string, number>;
  /** 0 … 1: how tired the audience is of sponsored posts. */
  adFatigue: number;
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
  stats: { landings: number; flushed: number; shots: number; jerks: number; visits: number; feedings: number };
  /** Phase 2 (contract.ts): the day, the birds you know, how you are. */
  day: DayState;
  individuals: Record<string, Individual>;
  ties: Record<string, Tie>;
  nextIndiv: number;
  mood: MoodState;
  today: DayLog;
  lastNight: NightLog | null;
  /** Labels of birds that came while you were away (for the next morning page). */
  missed: string[];
  /** What the player has done, for the first days' hints. */
  learned: { out: number; steer: number; raise: number; shot: number; breath: number; look: number; inside: number };
  /** Step 6: the sanctuary's buildings, and Perchance. */
  sanctuary: SanctuaryState;
  perchance: PerchanceState;
}

/** A time that never comes (JSON-safe, unlike Infinity). */
export const NEVER = 1e12;

export function newHand(): HandState {
  return {
    out: false, open: 0, changing: 0, pendingSeed: null,
    x: 0, y: 0, fx: 0, fy: 0, dx: 0, dy: 0, ux: 0, uy: 0, vx: 0, vy: 0,
    motion: 0, jerk: 0, fatigue: 0, strained: false, sag: 0, twitchAt: HAND.twitchMin,
    tremor: 0, shakiness: 1, sinceJerk: 999, breath: 0, breathHeld: 0,
  };
}

export function newPhone(): PhoneState {
  return {
    raising: 0, raiseHeld: 0, raiseRate: 0, raise: 0, raised: false, shake: 0, jolt: 0, sinceRaised: 0,
    yaw: 0, pitch: 0, frameYaw: 0, framePitch: 0, shakeYaw: 0, shakePitch: 0, zoom: 1, turnSpeed: 0,
    cooldown: 0, burstLeft: 0, shutterHeld: false, sinceShot: 999, look: 0,
    exposure: 0, expN: 0, expHand: 0, expTurn: 0, expShake: 0,
  };
}

export function newSanctuary(): SanctuaryState {
  return { open: [], building: null, daysLeft: 0, income: 0, opened: [], moved: [], office: null, officeDays: 0, tamNoted: 0 };
}

export function newPerchance(seed: number): PerchanceState {
  return {
    installed: false, installedDay: 0, due: false, rng: createRng((seed ^ 0x5bd1e995) >>> 0), day: 0, cams: [], bets: [], nextBet: 1, seq: 0, readSeq: 0,
    staked: 0, returned: 0, net: [], lastNight: null, offeredDay: 0, next: 0,
  };
}

export function newDayLog(mood: number = MOOD.start): DayLog {
  return { fed: [], seen: [], photos: 0, posted: 0, flushed: 0, phoneTime: 0, handTime: 0, named: [], sponsored: 0, moodStart: mood };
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
    version: 2,
    seed,
    rng: createRng(seed),
    t: 0,
    tick: 0,
    rev: 1,
    hand: newHand(),
    phone: newPhone(),
    wind: { next: HAND.gustMin, t: 0, dur: 0, peak: 0, dir: 0, strength: 0 },
    birds: [],
    incoming: [],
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
    sponsorRounds: {},
    adFatigue: 0,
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
    stats: { landings: 0, flushed: 0, shots: 0, jerks: 0, visits: 0, feedings: 0 },
    day: { n: 1, phase: 'morning', t: 0, where: 'yard' },
    individuals: {},
    ties: {},
    nextIndiv: 1,
    mood: { level: MOOD.start },
    today: newDayLog(),
    lastNight: null,
    missed: [],
    learned: { out: 0, steer: 0, raise: 0, shot: 0, breath: 0, look: 0, inside: 0 },
    sanctuary: newSanctuary(),
    perchance: newPerchance(seed),
  };
}
