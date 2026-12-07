// Every number of the bird game, from docs/universes/birds.md. All PROVISIONAL
// (Duet's defaults, tuned with scripts/birds-balance.ts) until Riley reacts.

/** Fixed simulation step, seconds. */
export const DT = 1 / 30;

// ------------------------------------------------------------ the seed hand

export const HAND = {
  /** Drift (Ornstein–Uhlenbeck velocity): time constant, s. */
  driftTau: 3,
  /** Drift spread, cm/s, before fatigue and gear. */
  driftSigma: 2,
  /** Spread grows by (1 + fatigueGain · fatigue²). */
  fatigueGain: 1.5,
  /** Twitches come every twitchMin..twitchMax s. */
  twitchMin: 9,
  twitchMax: 22,
  /** Visible shaking before a twitch, s. */
  twitchWarn: 0.6,
  /** A twitch's kick, cm/s added to the drift. */
  twitchKick: 4.5,
  /** Keyboard: a held nudge builds a counter-lean at leanAccel cm/s², up to leanMax cm/s; let go and it fades over leanHold s. */
  leanAccel: 6,
  leanMax: 5,
  leanHold: 2.5,
  /** Touch: cm of hand per px of thumb. */
  thumbGain: 0.05,
  /** Pull back toward rest, /s on the offset. */
  pullBack: 0.35,
  /** Past this offset (cm) the arm strains. */
  strainAt: 4,
  /** Past this offset (cm) the hand jerks back to rest. */
  jerkAt: 9,
  /** Motion is |v| smoothed over this many seconds. */
  motionSmooth: 0.25,
  /** Fatigue per second while out, ×strainFatigue when strained; recovery per second while resting. */
  fatigueRate: 1 / 80,
  strainFatigue: 3,
  fatigueRecover: 1 / 12,
  /** Changing seed closes the hand for this long, s. */
  seedChange: 1.5,
  /** Gloves and brace each take this share off the drift. */
  gloves: 0.2,
  brace: 0.2,
  /** The brace makes fatigue this much slower. */
  braceFatigue: 0.3,
} as const;

// ------------------------------------------------------------ birds

export const BIRDS = {
  /** Arrivals per second at the base, before seed and yard rates. */
  arrivalRate: 0.075,
  maxInYard: 6,
  /** A fresh game's first birds come at these times, s. */
  firstArrivals: [4, 12] as readonly number[],
  /** The very first visitor of a fresh game: the bold one that finds every new feeder first. */
  firstVisitor: 'house-sparrow',
  rarityWeight: { common: 1, uncommon: 0.45, rare: 0.16, epic: 0.02, legendary: 0.02 },
  /** The legendary vagrant only turns up after this many seconds of golden blend held out, at full chance vagrantRamp s later. */
  vagrantAfter: 35 * 60,
  vagrantRamp: 25 * 60,
  /** Perched: seconds between looks around and the next decision. */
  perchWaitMin: 2,
  perchWaitMax: 5,
  /** A bird leaves after this many decisions anyway. */
  decisionsMin: 3,
  decisionsMax: 5,
  /** When a bird doesn't come to the hand: share that moves perch (the rest leave). */
  movePerch: 0.6,
  /** Tolerance (cm/s) = base + gain × boldness. */
  toleranceBase: 1.0,
  toleranceGain: 2.5,
  /** Tolerance while flying in to land, as a share. */
  approachTolerance: 0.7,
  /** Alarm per second at twice the bird's tolerance (it grows with motion over tolerance, as a share of tolerance), and decay per second. A bird flees at 1. */
  alarmRate: 2.5,
  alarmDecay: 0.4,
  /** Perched birds (a few metres off) feel the hand's motion at this share. */
  perchedAlarmShare: 0.25,
  /** A shutter click within a metre adds this much alarm. */
  shutterAlarm: 0.35,
  /** A strained jerk flushes every bird within this many metres. */
  jerkRadius: 2,
  /** Flight times, s. */
  arriveFlightMin: 1.2,
  arriveFlightMax: 2.0,
  hopFlight: 0.9,
  approachFlight: 0.85,
  leaveFlight: 1.4,
  /** On the hand: stay × (stayBase + stayGain × steadiness). */
  stayBase: 0.7,
  stayGain: 0.6,
  /** Timings on the hand, s. */
  landSpread: 0.5,
  takeoffSpread: 0.5,
  peck: 0.35,
  headUpMin: 0.6,
  headUpMax: 1.8,
  turn: 0.4,
  balanceEvery: 4,
  balanceFlap: 0.4,
  /** A paid seed's landing eats one portion. */
  portionPerLanding: 1,
  /** Away: arrivals per second before the yard rate; share of visits at feeders when any exist. */
  awayRate: 0.04,
  awayAtFeeders: 0.7,
  /** Away is counted for at most this many seconds. */
  awayCap: 12 * 3600,
} as const;

/** Arrival rate multiplier by seed tier (SEED_IDS order). */
export const SEED_RATE = [1, 1.15, 1.3, 1.45, 1.6] as const;

// ------------------------------------------------------------ the phone

export const PHONE = {
  raiseTime: 0.35,
  /** Shake after raising: starting amplitude and settle time (the stabilizer halves both). */
  shake: 1,
  settle: 0.5,
  /** Field of view (vertical, degrees) at 1×. */
  fov: 50,
  /** Photos are this wide over tall. */
  aspect: 0.8,
  zoomMax: 2,
  zoomMaxLens: 5,
  /** Past this zoom without the lens the picture softens by softZoom. */
  softZoomAt: 2,
  softZoom: 0.8,
  cooldown: 0.4,
  burstRate: 6,
  burstMax: 8,
  /** Turn speed is smoothed over this many seconds (degrees per second). */
  turnSmooth: 0.12,
  /** The motion camera photographs a bird on a feeder perch here about every this many seconds. */
  motionCamEvery: 25,
} as const;

// ------------------------------------------------------------ photos

export const PHOTO = {
  /** Frame share of the main bird: nothing below min, rising to best, flat to bestMax, then easing to floorBig at 1. */
  shareMin: 0.01,
  shareBest: 0.06,
  shareBestMax: 0.35,
  shareBigFloor: 0.55,
  /** A bird cut by the edge loses cutPenalty × the share cut. */
  cutPenalty: 1.5,
  /** Off-centre loses up to this much. */
  offCentre: 0.25,
  /** Sharpness: degrees per second of turn that blur to nothing; shake weight; in-flight blur without fast shutter. */
  turnBlur: 40,
  shakeBlur: 0.6,
  flightBlur: 0.5,
  moment: { headUp: 1.15, eyeToward: 1.1, wingsOpen: 1.5, onHand: 1.25, inFlight: 1.3, duo: 1.2 },
  /** Quality = framing × sharpness × moment / momentNorm, capped at 1. */
  momentNorm: 1.6,
  /** Keep at most this many photos in the roll (oldest unposted go first). */
  rollMax: 60,
} as const;

// ------------------------------------------------------------ Avian

export const AVIAN = {
  /** Value of a post with no bird in it. */
  leavesValue: 0.1,
  /** V = value × (base + gain × q²) × novelty. */
  qualityBase: 0.3,
  qualityGain: 2.7,
  lifer: 3,
  noveltyDecay: 1,
  noveltyWindow: 10,
  /** Posting within this many seconds of the last post halves it. */
  spamWindow: 45,
  spamFactor: 0.5,
  /** Followers = V × followerGain × (1 + F / followerScale)^followerPow. */
  followerGain: 1.5,
  followerScale: 150,
  followerPow: 0.62,
  /** Likes = followers × likesPerFollower + likesReach × F × (likesBase + q). */
  likesPerFollower: 6,
  likesReach: 0.04,
  likesBase: 0.3,
  /** Both arrive along 1 − e^(−t / curve). */
  curve: 40,
  /** Creator fund: dollars per 1,000 likes. */
  fundPerThousand: 1,
  /** Comments: about one per this many likes, at most commentMax. */
  likesPerComment: 25,
  commentMax: 8,
  /** Other accounts post about every feedEvery s; keep feedKeep of them. */
  feedEvery: 40,
  feedKeep: 30,
  notesKeep: 30,
} as const;

export const DEALS = {
  /** Deals start at this many followers and come about every `every` s (jittered ±jitter), at most maxOpen open. */
  minFollowers: 30,
  every: 120,
  jitter: 40,
  /** The first deal comes this soon after reaching minFollowers. */
  firstAfter: 30,
  maxOpen: 3,
  /** An offer lapses after this long, s. */
  offerLife: 150,
  /** Time to fulfil an accepted deal, s. */
  timeMin: 240,
  timeMax: 540,
  /** Pay = round(difficulty × payGain × F^payPow). */
  payGain: 8,
  payPow: 0.68,
  difficulty: { stars3: 0.8, handfed: 1.0, seed: 1.0, wings: 1.4, species: 1.1 },
  /** Species deals add this × (rarity index) to difficulty, capped at 1.6. */
  speciesRarity: 0.15,
  difficultyMax: 1.6,
} as const;

// ------------------------------------------------------------ places (until the yard model exists)

/** A place a bird can be: on a perch in the yard, on the hand, or offscreen. Positions in metres, three.js axes; the eyes are at (0, 1.6, 0) looking toward −Z. */
export interface PerchDef {
  id: string;
  pos: readonly [number, number, number];
  /** Facing (yaw, radians; 0 faces +Z, toward the player). */
  yaw: number;
  /** Only there once this item is owned. */
  requires?: string;
  /** Photographed by the motion camera. */
  watched?: boolean;
}

export const DEFAULT_PERCHES: readonly PerchDef[] = [
  { id: 'branch-l1', pos: [-1.3, 2.0, -2.4], yaw: 0.5 },
  { id: 'branch-l2', pos: [-0.8, 2.3, -2.9], yaw: 0.2 },
  { id: 'branch-r1', pos: [1.4, 2.1, -2.6], yaw: -0.5 },
  { id: 'branch-r2', pos: [0.9, 2.5, -3.1], yaw: -0.2 },
  { id: 'fence-1', pos: [-0.6, 1.1, -4.0], yaw: 0.1 },
  { id: 'fence-2', pos: [0.4, 1.1, -4.0], yaw: -0.1 },
  { id: 'fence-3', pos: [1.5, 1.1, -4.0], yaw: -0.4 },
  { id: 'hedge-1', pos: [-1.8, 1.4, -5.2], yaw: 0.3 },
  { id: 'tube-1', pos: [0.95, 1.42, -2.6], yaw: 0.6, requires: 'tube', watched: true },
  { id: 'tube-2', pos: [1.07, 1.42, -2.6], yaw: -0.6, requires: 'tube', watched: true },
  { id: 'pinecone-1', pos: [-0.85, 1.72, -2.2], yaw: 0.4, requires: 'pinecone', watched: true },
  { id: 'house-1', pos: [-1.7, 1.42, -3.3], yaw: 0.3, requires: 'house', watched: true },
  { id: 'house-2', pos: [-1.45, 1.42, -3.3], yaw: -0.2, requires: 'house', watched: true },
  { id: 'house-roof', pos: [-1.58, 1.72, -3.4], yaw: 0, requires: 'house', watched: true },
  { id: 'bath-1', pos: [0.6, 0.62, -3.0], yaw: 0.2, requires: 'bath', watched: true },
];

/** Where birds come from and go to, offscreen. */
export const OFFSCREEN: readonly (readonly [number, number, number])[] = [
  [-7, 3, -3], [7, 3, -3], [-5, 5, -9], [5, 5, -9], [0, 6, -12], [-8, 2.2, -6], [8, 2.2, -6], [2, 7, -6],
];

/** The seed hand's palm at rest, metres. */
export const PALM: readonly [number, number, number] = [-0.13, 1.28, -0.42];

/** Points on the hand where a bird can stand: offset from the palm (metres) and facing yaw. */
export const HAND_PERCHES: readonly { off: readonly [number, number, number]; yaw: number }[] = [
  { off: [0.06, 0.016, -0.025], yaw: -0.9 },
  { off: [0.05, 0.016, -0.05], yaw: -0.5 },
  { off: [-0.025, 0.012, 0.005], yaw: 0.6 },
  { off: [0.0, 0.02, 0.035], yaw: 0.2 },
];

/** The phone's camera when raised, metres. */
export const PHONE_EYE: readonly [number, number, number] = [0.04, 1.5, -0.26];
/** The eyes. */
export const EYE: readonly [number, number, number] = [0, 1.6, 0];
