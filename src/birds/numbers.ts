// Every number of the bird game, from docs/universes/birds.md (which follows
// Riley's design doc, docs/universes/birds-riley-design.md). All PROVISIONAL
// (Duet's defaults, tuned with scripts/birds-balance.ts) until Riley reacts.
import { YARD_PERCHES, type PerchStage } from './yard-perches.ts';

/** Fixed simulation step, seconds. */
export const DT = 1 / 30;

// ------------------------------------------------------------ the seed hand

export const HAND = {
  /** Drift: a smooth random push (force and velocity both eased), cm/s. */
  driftForceTau: 1.4,
  driftVelTau: 0.45,
  /** Drift spread, cm/s, before fatigue and gear; grows by (1 + fatigueGain · fatigue²). */
  driftSigma: 1.25,
  fatigueGain: 1.6,
  /** A tired arm sinks: up to sagMax cm/s downward at full fatigue (× fatigue^1.5). */
  sagMax: 1.3,
  /** Twitches every twitchMin..twitchMax s, a visible shake twitchWarn s before, then a kick to the drift's force (cm/s). */
  twitchMin: 22,
  twitchMax: 50,
  twitchWarn: 0.9,
  twitchKick: 2.4,
  /** …and the twitch itself: a sudden surge of the hand's drift (cm/s), the jolt a bird sees unless you answer it. */
  twitchSurge: 6,
  /** Your steering reaches the hand through the arm's own lag, s. */
  steerTau: 0.07,
  /** Touch: cm of hand per px of thumb. */
  thumbGain: 0.05,
  /** The arm's pull back toward rest, /s on the offset. */
  pullBack: 0.22,
  /** Past this offset (cm) the arm strains; past jerkAt it gives and the hand jerks back to rest. */
  strainAt: 4,
  jerkAt: 9,
  /** What the birds watch: speed smoothed over motionSmooth s, and how jerky it is (|acceleration| of the lightly smoothed velocity, smoothed over jerkSmooth s). */
  motionSmooth: 0.25,
  velSmooth: 0.1,
  jerkSmooth: 0.25,
  /** Fatigue per second while out (× strainFatigue when strained); recovery per second at rest. */
  fatigueRate: 1 / 95,
  strainFatigue: 3,
  fatigueRecover: 1 / 10,
  /** Low mood tires the arm a little sooner: fatigue rate × (moodTire0 − moodTireGain × mood). */
  moodTire0: 1.2,
  moodTireGain: 0.4,
  /** Changing seed closes the hand for this long, s. */
  seedChange: 1.5,
  /** Gloves and brace each take this share off the drift; the brace slows fatigue. */
  gloves: 0.2,
  brace: 0.2,
  braceFatigue: 0.3,
  /** Physiological tremor (both hands): amplitude cm, × (1 + tremorFatigue · fatigue²), at about tremorHz. */
  tremor: 0.09,
  tremorFatigue: 2.5,
  tremorHz: 9,
  /** Held breath: eases in over breathIn s, damps tremor to breathDamp, lasts at most breathMax s; then a rebound of reboundMax s (× hold share) that multiplies tremor by up to 1 + reboundGain. */
  breathIn: 0.25,
  breathDamp: 0.25,
  breathMax: 4,
  reboundMax: 3.5,
  reboundGain: 1.6,
  /** Wind gusts: every gustMin..gustMax s, building over gustRamp s, holding gustHoldMin..Max s, cm/s on the hand. */
  gustMin: 22,
  gustMax: 65,
  gustRamp: 0.9,
  gustHoldMin: 1.5,
  gustHoldMax: 3.5,
  gustMinStrength: 1.1,
  gustMaxStrength: 2.8,
  /** A bird's weight: landing pushes the hand down (cm/s × length/14 cm); shifting about nudges it. */
  landKick: 2.4,
  shiftKick: 0.7,
  /** Deal handicaps: a watch's sag (cm/s at v = 1) and an energy drink's tremor (× 1 + energyTremor · v). */
  watchSag: 1.1,
  energyTremor: 1.5,
} as const;

// ------------------------------------------------------------ birds

/** Each stage's tolerance of the hand, as a multiple of the bird's own (Riley's doc: stages each with their own tolerance). */
export const STAGE_TOLERANCE: Record<PerchStage | 'approach' | 'hand', number> = {
  tree: 4.5, fence: 5, hedge: 5, item: 4, near: 2, ground: 2.6, approach: 0.85, hand: 1,
};

/** How much each stage feels the hand's motion (alarm weight). */
export const STAGE_ALARM: Record<PerchStage | 'approach' | 'hand', number> = {
  tree: 0.15, fence: 0.1, hedge: 0.1, item: 0.15, near: 0.55, ground: 0.4, approach: 1, hand: 1,
};

export const BIRDS = {
  /** Arrivals per second at the base, before seed, yard and time-of-day rates. */
  arrivalRate: 0.055,
  maxInYard: 5,
  /** Day 1's first birds come at these yard times, s. */
  firstArrivals: [5, 16] as readonly number[],
  /** The very first visitor of a fresh game. */
  firstVisitor: 'house-sparrow',
  /** Arrivals by time of day: early, midday, late. */
  hourRate: [1.25, 0.85, 1.05] as readonly number[],
  rarityWeight: { common: 1, uncommon: 0.45, rare: 0.2, epic: 0.05, legendary: 0.008 },
  /** Seeds shift the odds and never gate: every species keeps this much attraction to any seed. */
  seedFloor: 0.08,
  /** …and this much pull toward a hand holding a seed it doesn't care for (Riley's doc: a rare bird can land without the best seed). */
  lureFloor: 0.3,
  /** An individual's favourite seed lures it this much more. */
  favouriteLure: 1.6,
  /** The vagrant comes far more often after golden blend has been out a while: × (1 + vagrantBoost · ramp). */
  vagrantAfter: 20 * 60,
  vagrantRamp: 25 * 60,
  vagrantBoost: 8,
  /** A clue (a call, a rustle, a shadow, a flutter) comes this long before an arrival, s. */
  clueLeadMin: 2.2,
  clueLeadMax: 4.5,
  /** Perched birds call now and then: every callMin..callMax s. */
  callMin: 7,
  callMax: 18,
  /** Perched: seconds between decisions. */
  perchWaitMin: 2,
  perchWaitMax: 4.5,
  /** A bird leaves after this many decisions anyway; rarer birds linger and watch a few more (you get time to read them). */
  decisionsMin: 4,
  decisionsMax: 7,
  linger: { common: 0, uncommon: 1, rare: 6, epic: 7, legendary: 8 },
  /** When a bird doesn't come closer: share that hops to another perch at its stage (the rest stay, and a few leave). */
  hopShare: 0.35,
  leaveShare: 0.12,
  /** Chance per decision to come a stage closer = closer × boldness × lure × calm × phone. */
  closer: 1.6,
  /** A trusted bird (trust above this) may skip straight to the hand. */
  skipTrust: 0.65,
  /** Tolerance of the hand: speed (cm/s) = speedBase + speedGain × boldness; jerkiness (cm/s²) = jerkBase + jerkGain × boldness. */
  speedBase: 0.8,
  speedGain: 2.6,
  jerkBase: 6,
  jerkGain: 22,
  /** Tolerance of the phone's raise speed (raises per second) = raiseBase + raiseGain × boldness. */
  raiseBase: 0.55,
  raiseGain: 1.0,
  /** Trust adds this to boldness at full trust. */
  trustBold: 0.35,
  /** Alarm per second per unit of stress over 1, its decay per second; a bird flees at 1. */
  alarmRate: 2.2,
  alarmDecay: 0.45,
  /** A raise faster than tolerated alarms at this rate (per unit over, as a share of tolerance). */
  raiseAlarm: 4,
  /** A camera-shy bird: alarm per second while the phone is up near it. */
  shyAlarm: 0.16,
  /** The shutter's click: alarm to a bird on or coming to the hand, and to the near stages (the silent shutter takes it away). */
  shutterAlarm: 0.3,
  shutterAlarmNear: 0.1,
  /** A strained jerk flushes every bird within this many metres. */
  jerkRadius: 2.2,
  /** Flight times, s. */
  arriveFlightMin: 1.2,
  arriveFlightMax: 2.0,
  hopFlight: 0.9,
  stageFlight: 1.0,
  approachFlight: 0.85,
  leaveFlight: 1.4,
  /** On the hand: stay × (stayBase + stayGain × steadiness) × (1 + stayTrust × trust). */
  stayBase: 0.7,
  stayGain: 0.6,
  stayTrust: 0.5,
  /** A feeding counts once the bird has eaten and stayed this long (Riley's doc: it lands and stays). */
  feedMin: 2,
  /** Timings on the hand, s. */
  landSpread: 0.5,
  takeoffSpread: 0.5,
  peck: 0.35,
  headUpMin: 0.6,
  headUpMax: 1.8,
  turn: 0.4,
  balanceEvery: 4,
  balanceFlap: 0.4,
  /** A paid seed's feeding eats one portion. */
  portionPerLanding: 1,
  /** Away: arrivals per second before the yard rate; share of visits at feeders when any exist. */
  awayRate: 0.04,
  awayAtFeeders: 0.7,
} as const;

/** Arrival rate multiplier by seed tier (SEED_IDS order). */
export const SEED_RATE = [1, 1.15, 1.3, 1.45, 1.6] as const;

// ------------------------------------------------------------ individuals

export const BONDS = {
  /** Individuals per species, by rarity. */
  pool: { common: 5, uncommon: 3, rare: 2, epic: 2, legendary: 1 },
  /** Temperament: an individual's boldness differs from its species' by up to this. */
  temperament: 0.15,
  /** Trust per feeding: gain[rarity] × (1 − trust), × rebuild while below its old best. */
  gain: { common: 0.22, uncommon: 0.16, rare: 0.1, epic: 0.07, legendary: 0.05 },
  rebuild: 1.8,
  /** A calm visit that came close without feeding. */
  visitGain: 0.012,
  /** Spooked by you: trust lost (named birds a little less); a jerk that flushes it costs more. */
  spookLoss: 0.05,
  spookLossNamed: 0.035,
  jerkLoss: 0.08,
  /** A sponsored post that features a bird you know costs it this much trust. */
  sponsoredLoss: 0.05,
  /** A fed bird becomes familiar (you know it's returning) at its second feeding; naming is offered after this many feedings over at least this many days. */
  familiarFeedings: 2,
  nameFeedings: 4,
  nameDays: 3,
  /** Decay per in-game day unseen: none for graceDays, then decayStep × (days past grace), at most decayMax a day. */
  graceDays: 1,
  decayStep: 0.025,
  decayMax: 0.08,
  /** A named bird gets wary but never forgets you below this. */
  namedFloor: 0.15,
  /** Known birds plan a visit on a day with chance planBase + planTrust × trust (+ planNamed if named), from this trust up. */
  planFrom: 0.12,
  planBase: 0.35,
  planTrust: 0.5,
  planNamed: 0.15,
  /** A known bird's return weight among its species: 1 + returnTrust × trust, × hourMatch in its favourite hour. */
  returnTrust: 4,
  hourMatch: 2.2,
  /** Prefs: the hour is learned after it has fed in its hour this many times; any quirk is noticed by this many feedings if not seen before. */
  hourLearn: 2,
  quirkLearn: 4,
  /** Common birds only: the share of visits that are an unremarkable passer-by (a passing flock), not one of the yard's own. */
  transient: 0.25,
  /** Seasonal migrants: away `migrateAway` days of every `migrateCycle` (each bird a little off its kind's timing). */
  migrateCycle: 12,
  migrateAway: 4,
} as const;

// ------------------------------------------------------------ days

export const DAY = {
  /** Yard seconds from dawn to dusk. */
  yardLen: 600,
  /** Early ends and late begins at these yard seconds. */
  earlyEnd: 200,
  lateFrom: 400,
  /** After dusk: the evening comes once no bird is on or coming to the hand, or at most this many seconds later. */
  duskGrace: 45,
  /** The night (the page turning) lasts this long, s. */
  nightLen: 2.5,
  /** Hints show for this many days. */
  hintDays: 2,
  /** A long absence (s) lets the night pass while you're away; a shorter one only moves the daylight on. */
  sleepAway: 4 * 3600,
} as const;

// ------------------------------------------------------------ wellbeing

export const MOOD = {
  start: 0.18,
  /** Target = floor + span × (1 − e^(−R / scale)), R the sum of live relationships. */
  floor: 0.14,
  span: 0.78,
  scale: 6,
  /**
   * A relationship's weight (Riley's doc: knowing birds and what they like,
   * not collecting them): a familiar bird a little, a named one more, and each
   * thing you've learned it likes (its seed, its hour, its habit) more again;
   * × (0.4 + 0.6 × trust), × recencyDecay per day unseen past a day.
   */
  familiar: 0.12,
  named: 0.45,
  known: 0.12,
  recencyDecay: 0.8,
  /** Showing up (fed a bird today) lifts the target; a day without feeding lowers it, more if it was spent on sponsored posts. */
  showedUp: 0.04,
  noFeeding: -0.06,
  phoneOnly: -0.04,
  /** Each night the mood moves this share of the way to its target. */
  follow: 0.35,
  /** A feeding lifts it a little at once, up to target + liveMax. */
  liveLift: 0.004,
  liveMax: 0.05,
  /** Step 6: a day at the office (no birds at all) lowers the target this much more, on top of noFeeding. */
  office: -0.03,
} as const;

// ------------------------------------------------------------ the phone

export const PHONE = {
  /** Raising: raises per second = raiseBase × (1 + raiseRamp × seconds held), up to raiseMaxRate; lowering at lowerRate. */
  raiseBase: 0.55,
  raiseRamp: 2.2,
  raiseMaxRate: 4,
  lowerRate: 2.5,
  /** Raise speed is smoothed over this many seconds (what the birds see). */
  raiseSmooth: 0.15,
  /** Bringing the phone close to read (look) or putting it back, per second. */
  lookRate: 3.5,
  /** Shake after the raise completes: starting amplitude (× 0.5 + raise speed) and settle time (the stabilizer halves both). */
  shake: 0.8,
  settle: 0.6,
  /** The shutter's jolt: shake added to the picture. Blur also comes from your real mouse during the exposure (see PHOTO.blurSpeed). */
  shutterShake: 0.35,
  /** The exposure, s: blur comes from motion during it. */
  exposure: 0.1,
  /** Field of view (vertical, degrees) at 1×. */
  fov: 50,
  /** Photos are this wide over tall. */
  aspect: 0.8,
  zoomMax: 2,
  zoomMaxLens: 5,
  /** Past this zoom without the lens the picture softens by softZoom. */
  softZoomAt: 2,
  softZoom: 0.8,
  /** Zoom keys: × per second held. */
  zoomKeyRate: 2.2,
  cooldown: 0.4,
  burstRate: 6,
  burstMax: 8,
  /** The camera follows the palm with this lag, s. */
  followTau: 0.12,
  /** Framing keys: radians per second, up to frameMax from the palm. */
  frameRate: 0.5,
  frameMax: 1.0,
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
  /** Sharpness: motion during the exposure (cm/s) that blurs to nothing; degrees per second of turn that do; shake and tremor weights; in-flight blur without the fast shutter. */
  blurSpeed: 7,
  turnBlur: 40,
  shakeBlur: 0.6,
  tremorBlur: 1.4,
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
  /** The audience knows your named birds: a post of one is worth this much more, and its repeats fade at this share of the usual rate. */
  namedBonus: 1.35,
  namedNovelty: 0.5,
  /** The audience takes a few posts a day: past postsPerDay, each further post that day is worth 1 / (1 + overPost × posts over). */
  postsPerDay: 4,
  overPost: 0.6,
  /** Followers (overnight) = V × followerGain × (1 + F / followerScale)^followerPow. */
  followerGain: 6,
  followerScale: 120,
  followerPow: 0.72,
  /** Likes = followers × likesPerFollower + likesReach × F × (likesBase + q). Through the day they trickle in along 1 − e^(−t / curve) (s), up to dayLikes of them and dayFollowers of the followers; the rest lands overnight (Riley's doc). */
  likesPerFollower: 5,
  likesReach: 0.05,
  likesBase: 0.3,
  curve: 70,
  dayLikes: 0.35,
  dayFollowers: 0.1,
  /** Creator fund: dollars per 1,000 likes. */
  fundPerThousand: 4,
  /** Sponsored-post fatigue: each sponsored post adds adStep, it fades adFade a night; it takes up to adCut of a post's value, and past adLose a night's sponsored posts cost followers (share of the day's gain). */
  adStep: 0.25,
  adFade: 0.15,
  adCut: 0.5,
  adLose: 0.5,
  adLoseShare: 0.04,
  /** Comments: about one per this many likes, at most commentMax. */
  likesPerComment: 25,
  commentMax: 8,
  /** Other accounts post about every feedEvery s; keep feedKeep of them. */
  feedEvery: 40,
  feedKeep: 30,
  notesKeep: 30,
} as const;

export const DEALS = {
  /** Offers start at this many followers; each night up to maxOffers wait, at most maxActive accepted at once. */
  minFollowers: 120,
  maxOffers: 2,
  maxActive: 2,
  /** Chance a sponsor writes on a given night (while there's room). */
  nightly: 0.75,
  /** An offer lapses at the night after it came; an accepted deal runs this many days (its deadline is the night of its last day). */
  daysMin: 1,
  daysMax: 3,
  /** Pay = round(difficulty × payGain × F^payPow × roundPay[round]). */
  payGain: 5,
  payPow: 0.55,
  roundPay: [1, 1.35, 1.7, 2.1] as readonly number[],
  /** A named bird in the shot is worth this much more to a sponsor. */
  namedPay: 1.6,
  difficulty: { stars3: 0.8, handfed: 1.0, seed: 1.0, wings: 1.4, species: 1.1 },
  /** Species deals add this × (rarity index) to difficulty, capped at difficultyMax. */
  speciesRarity: 0.15,
  difficultyMax: 1.8,
  /** A sponsor's seed: lure and arrivals while you hold it. */
  sponsorSeedLure: 0.75,
  sponsorSeedRate: 0.85,
  /** Posts of other species during a species-only deal are worth this share. */
  speciesOnlyOthers: 0.6,
  /** A mandated filter costs a post this share of its value. */
  filterCost: 0.1,
} as const;

// ------------------------------------------------------------ step 6: the market, the sanctuary, places

/** The market you can reach (Riley's doc: TAM caps followers; awareness raises it). */
export const TAM = {
  /** Bird people Avian reckons your posts can reach before any building. */
  base: 15000,
  /** Avian says, once per ceiling, that growth is slowing past this share of it. */
  noteAt: 0.8,
} as const;

/** Office days and the crew (the buildings themselves are in buildings.ts). */
export const SANCTUARY = {
  /** An office day earns this share of a night's building income, plus officeBase (grant writing). */
  officeShare: 0.6,
  officeBase: 150,
  /** It takes this many days off the build in progress. */
  officeBuildDays: 1,
  /** When a habitat opens, each bird you know whose kind lives there moves in with this chance. */
  moveIn: 0.35,
  /** Your yard's public cam earns its base income plus this many dollars a night per 1,000 followers (a share of the bets on it). */
  camShare: 4,
  /** The banding station's number (codes read 'Band 2851-03417'). */
  bandStation: 2851,
} as const;

/** A habitat's own arrival rate (no feeders there, but it's wilder than a yard): × this in place of the yard's items. */
export const HABITAT_RATE = 1.3;

/** Perchance, the betting app (docs/universes/birds.md "Perchance"). Times are yard seconds. */
export const PERCHANCE = {
  /** It installs itself the morning after you first have this much, or on this day, whichever comes first. */
  installMoney: 500,
  installDay: 6,
  /** A cam's feeder is filled at firstOpen: the first visitor comes between firstOpen and firstBy; later ones every 1/visitRate s on average, each staying visitStay s. */
  firstOpen: 60,
  firstBy: 260,
  visitRate: 1 / 35,
  visitStay: 14,
  /** Markets: First visitor closes when the feeder is filled; Will-it-show closes at showsClose. */
  firstClose: 60,
  showsClose: 300,
  /**
   * How much the crowd reads what a feeder is stocked with (0 not at all … 1
   * fully): it weighs a bird by (1 − crowdSeed) + crowdSeed × the seed's draw.
   * It never reads the season or the weather.
   */
  crowdSeed: 0.6,
  /** The crowd's visits a day (for Will-it-show), and the house's margin: odds = 1 / (p × margin), clamped. */
  crowdVisits: 14,
  margin: 1.12,
  oddsMin: 1.05,
  oddsMax: 50,
  /** Outcomes in First visitor: the crowd's likeliest birds, plus Any other. */
  firstOutcomes: 5,
  /** A cam's stocked seed changes about one day in this many. */
  restockEvery: 4,
  /** Stake chips, dollars (and "all you have"). */
  chips: [10, 25, 100, 500] as readonly number[],
  /** Bets kept in the app's history. */
  betsKept: 40,
  /** First visitors kept per cam. */
  historyKept: 7,
  /** The humiliating deal: under brokeBelow dollars at night after losing at least lossFrom on Perchance over the last lossDays days; at most once in againAfter days. */
  brokeBelow: 20,
  lossFrom: 200,
  lossDays: 3,
  againAfter: 7,
  /** Its advance: advanceBase + advanceGain × followers^0.55 dollars, paid on accepting; it runs dealDays days. */
  advanceBase: 150,
  advanceGain: 4,
  dealDays: 3,
} as const;

// ------------------------------------------------------------ places

/** A place a bird can stand in the yard. Positions in metres, three.js axes; the eyes are at (0, 1.6, 0) looking toward −Z. */
export interface PerchDef {
  id: string;
  stage: PerchStage;
  pos: readonly [number, number, number];
  /** Facing (yaw, radians; 0 faces +Z, toward the player). */
  yaw: number;
  /** Only there once this item is owned. */
  requires?: string;
  /** Photographed by the motion camera. */
  watched?: boolean;
}

/** The yard's perches (src/birds/yard-perches.ts, generated from the yard model). */
export const DEFAULT_PERCHES: readonly PerchDef[] = YARD_PERCHES.map((p) => ({ ...p }));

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

/** Where a 'product' deal's can stands (its base, on yard.glb's Lawn, 2.2 cm up there), metres: see productSpot() in sim/places.ts. */
export const PRODUCT = [-0.45, 0.022, -1.15] as const;

/** The phone's camera when raised, metres. */
export const PHONE_EYE: readonly [number, number, number] = [0.04, 1.5, -0.26];
/** The eyes. */
export const EYE: readonly [number, number, number] = [0, 1.6, 0];
