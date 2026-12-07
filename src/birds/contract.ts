// What the scene reads from the sim (BirdsState and helpers in
// src/birds/sim/index.ts): s.birds[] with birdPos/birdYaw/act/wings/lookYaw/
// lookPitch/indiv, s.individuals (marks), s.hand (x, y, open, out, tremor,
// breath), s.phone (raise, look, yaw, pitch, zoom, shake…), phoneCamera(s),
// palmPos(s), s.day, s.mood.level, activeMods(s), and StepEvents (shots,
// clues…). It sends nothing to the sim but input (src/birds/input.ts) and
// the Avian and paper actions through GameLoop.
//
// Phase-2 contract between the rules (src/birds/sim), the 3D scene
// (src/birds/game.ts, src/birds/scene), the paper pages (src/birds/ui) and
// Avian (src/birds/avian). It follows Riley's design doc
// (docs/universes/birds-riley-design.md). Only the lead changes this file;
// a part that needs more asks for it. Each part may add optional fields of
// its own elsewhere, never change these.
import type { SeedId } from './species.ts';
import type { AvianAction, AvianModel, ImageSource } from './avian/model.ts';
import type { AvianApp, HitTarget } from './avian/app.ts';

// ------------------------------------------------------------------ days

/**
 * A day: the morning page (journal, how you are, what came overnight), the
 * yard (play), the evening (post the day's photos, the evening page, naming),
 * the night (followers and offers arrive; resolved at once).
 */
export type DayPhase = 'morning' | 'yard' | 'evening' | 'night';

export interface DayState {
  /** Day number, 1 on the first day. */
  n: number;
  phase: DayPhase;
  /** Seconds into this phase. */
  t: number;
  /**
   * Step 6: where today is spent, chosen on the morning page: a place to
   * stand (the yard, or a habitat you built), or 'office', a day at the
   * sanctuary (no yard: the day goes straight to the evening). 'yard' until
   * chosen. Optional so older saves read; the sim fills it.
   */
  where?: PlaceId | 'office';
}

// ------------------------------------------------------------------ step 6: places, buildings, market size

/**
 * Places to stand (Riley's doc: habitats add new species pools and new
 * places to stand). Each is its own first-person scene: the yard
 * (yard.glb, yard-perches.ts) and the habitats you build (place-<id>.glb,
 * place-perches.ts). Birds have a home place; a known bird may move into a
 * habitat when it opens.
 */
export type PlaceId = 'yard' | 'meadow' | 'pond' | 'woods';

export const PLACE_IDS: readonly PlaceId[] = ['yard', 'meadow', 'pond', 'woods'];

/**
 * The building layer (Riley's doc: habitats, exhibits and educational
 * facilities raise avian awareness and the TAM; buildings may earn
 * passively). Ids are fixed; names, prices and effects live in
 * src/birds/buildings.ts.
 */
export type BuildingId =
  | 'cam' // a public feeder cam on your yard feeder: a Perchance market (you can't bet on it), a share of the handle
  | 'meadow' // habitat: a new place to stand
  | 'hall' // exhibit: the Hall of Birds (your photos on the wall), visitors pay
  | 'shop' // exhibit: the gift shop (plush of your named birds), needs the hall
  | 'pond' // habitat
  | 'woods' // habitat
  | 'center' // education: the nature center, school groups; needs a habitat
  | 'banding'; // education: the banding station, leg bands on the birds you know; needs the center

export const BUILDING_IDS: readonly BuildingId[] = ['cam', 'meadow', 'hall', 'shop', 'pond', 'woods', 'center', 'banding'];

export type BuildingKind = 'habitat' | 'exhibit' | 'education';

/** One building on the sanctuary spread. */
export interface BuildingView {
  id: BuildingId;
  name: string;
  kind: BuildingKind;
  /** One line about it, sincere ('A wet corner of the lot, dug out and planted with reeds.'). */
  blurb: string;
  /** What it does, one line ('+25,000 bird people · a new place to stand'). */
  effect: string;
  price: number;
  /** locked: needs another building first. plan: can be built. building: under construction. open: done. */
  state: 'locked' | 'plan' | 'building' | 'open';
  /** While building: days left (an office day takes one more off). */
  daysLeft: number;
  buildDays: number;
  /** Why it's locked ('Needs the Hall of Birds'), or why you can't start it now ('The crew is on the pond'). */
  lockedReason: string | null;
  affordable: boolean;
  /** Dollars a night once open. */
  income: number;
  /** Bird people it adds to the market once open. */
  tam: number;
}

/** The sanctuary spread in the book: what you've built, what you could, and the market you can reach. */
export interface SanctuaryPage {
  money: number;
  /** Followers, the cap (base plus every open building's awareness), and the base alone. */
  followers: number;
  tam: number;
  baseTam: number;
  /** Dollars a night from open buildings. */
  income: number;
  /** In BUILDING_IDS order. */
  buildings: BuildingView[];
  /** The one building under construction (one crew), if any. */
  building: BuildingId | null;
  /** A sincere or dry line for the top of the page ('You've reached most of the bird people around here.'). */
  note: string;
}

/** A choice on the morning page: where to spend today. */
export interface WhereChoice {
  where: PlaceId | 'office';
  /** 'The yard', 'The meadow', 'The office'. */
  label: string;
  /** One line: who might be there ('Pip lives here now'), or for the office what the day does ('Finishes a day of the pond, +$1,240'). */
  note: string;
  /** Can't go yet (a habitat still being built): false. */
  open: boolean;
}

/** The scene's pictures of the sanctuary (src/birds/game.ts renders sanctuary.glb with the sketch renderer). Null while not ready. */
export interface SanctuaryImages {
  /** The whole sanctuary from above, open buildings drawn, plans faint, construction scaffolded. */
  map(): CanvasImageSource | null;
  /** One building, close, in its state. */
  building(id: BuildingId): CanvasImageSource | null;
}

// ------------------------------------------------------------------ step 6: Perchance, the betting app

/**
 * Perchance: bets on birds at public feeder cams (Riley's doc: bets are
 * about birds, field knowledge gives an edge; the phone costs attention).
 * The sim simulates each cam's day; the market prices outcomes the way the
 * crowd sees them (by how common a bird is), not by what the cam is
 * stocked with or the season, so knowing birds beats the odds.
 */
export interface PerchanceModel {
  rev: number;
  /** Installed yet (it appears on the phone's home screen once true). */
  installed: boolean;
  money: number;
  day: number;
  /** In-game seconds since midnight (status bar, countdowns). */
  timeOfDay: number;
  /** The yard day is under way (markets move only then). */
  live: boolean;
  cams: CamView[];
  /** Your bets, newest first (open ones first). */
  bets: BetView[];
  /** Lifetime: total staked, total paid back. */
  staked: number;
  returned: number;
  /** Stake chips offered (dollars), already capped at your money. */
  stakes: number[];
  /** Settled bets you haven't looked at. */
  unread: number;
}

export interface CamView {
  id: string;
  /** 'Millbrook Library'. */
  name: string;
  /** 'Nyjer tube by the reading-room window'. */
  feeder: string;
  /** What it's stocked with today (the crowd doesn't read this line). */
  seed: SeedId;
  /** 'Clear, cold' etc. */
  weather: string;
  /** Your own yard's cam (you can't bet on it; it earns you a share). */
  mine: boolean;
  /** Your own cam only: dollars a night it earns you (its base plus the share of the bets). */
  earns?: number;
  /** The bird on the feeder right now (live view), if any. */
  now: string | null;
  /** Today's visitors so far, species ids in order. */
  visitors: string[];
  /** First visitors of the last days, newest first (up to 7). */
  history: string[];
  markets: MarketView[];
  /** For the generated picture of the cam's view. */
  imageSeed: number;
}

export interface MarketView {
  id: string;
  camId: string;
  /** first: the first species on the feeder after the cam opens. shows: will a species show by dusk. */
  kind: 'first' | 'shows';
  /** 'First visitor', 'Will a Northern Cardinal show by dusk?'. */
  title: string;
  /** open takes bets; closed waits for the result; settled has one. */
  state: 'open' | 'closed' | 'settled';
  /** Yard seconds until it closes (open), else 0. */
  closesIn: number;
  outcomes: OutcomeView[];
  /** Settled: the winning outcome's id. */
  result: string | null;
}

export interface OutcomeView {
  /** A species id, 'other', 'yes' or 'no'. */
  id: string;
  label: string;
  /** Decimal odds: a $1 bet returns this much if it wins (stake included). */
  odds: number;
}

export interface BetView {
  id: string;
  marketId: string;
  camName: string;
  title: string;
  pick: string;
  pickLabel: string;
  stake: number;
  odds: number;
  state: 'open' | 'won' | 'lost';
  /** What it paid back (won), else 0. */
  payout: number;
  day: number;
}

export type PerchanceAction =
  | { kind: 'bet'; marketId: string; outcomeId: string; stake: number }
  | { kind: 'markRead' };

// ------------------------------------------------------------------ step 6: the phone's home screen

/**
 * The phone (src/birds/phone/): a home screen with its apps (Avian always,
 * Perchance once installed), drawn on one canvas that is the phone screen's
 * texture. It wraps the Avian app and opens on it.
 */
export interface PhoneOsOptions {
  images: ImageSource;
  /** Pixels per logical px (default 2). */
  scale?: number;
  clock?: () => number;
}

export type PhoneAppId = 'home' | 'avian' | 'perchance';

export interface PhoneOs {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** The Avian app inside (dev tools and tests drive it directly). */
  readonly avian: AvianApp;
  update(models: { avian: AvianModel; perchance: PerchanceModel }, dt: number): boolean;
  pointerDown(x: number, y: number): void;
  pointerMove(x: number, y: number): void;
  pointerUp(x: number, y: number): void;
  wheel(dy: number): void;
  /** What the taps asked for since the last call, per app. */
  takeActions(): { avian: AvianAction[]; perchance: PerchanceAction[] };
  setActive(active: boolean): void;
  /** Show the home screen or an app (dev URLs, samples). */
  open(app: PhoneAppId): void;
  /** Samples: this screen now, as if it had always been so (no install banner from the jump between states). */
  show?(app: PhoneAppId): void;
  readonly app: PhoneAppId;
  /** Tap targets on screen now, logical px (ids prefixed by app: 'home:perchance', 'perchance:bet', 'avian:…' as Avian names them). */
  hitTargets(): HitTarget[];
}

// ------------------------------------------------------------------ clues

/**
 * A sign a bird is coming, while you wait (Riley's doc: the wait is filled
 * with clues). The sim reports them in StepEvents.clues; the scene shows them
 * (a handwritten call note drifting from the hedge, leaves shaking, a shadow
 * crossing the grass, a flutter in the tree). No sound yet.
 */
export interface Clue {
  kind: 'call' | 'rustle' | 'shadow' | 'flutter';
  species: string;
  /** A yard perch id (yard-perches.ts) or 'off:<i>'. */
  place: string;
  /** For a call: the call written out ('tsee-dee-dee'). */
  text?: string;
}

// ------------------------------------------------------------------ individual birds

/** A visible way to tell one bird from another of its kind. The scene draws every kind. */
export type MarkKind =
  | 'size' // v −1 … 1: body a little smaller … larger (±6%)
  | 'tone' // v −1 … 1: plumage darker … paler (value ±15%)
  | 'warm' // v −1 … 1: plumage cooler … warmer (hue ±8°)
  | 'tail' // v 0 … 1: a notched or short tail (tail length × 1 − 0.3v)
  | 'scruffy' // v 0 … 1: ruffled, moulting feathers
  | 'crest' // v −1 … 1: crest or crown feathers flatter … raised
  | 'band'; // v: a colour index 0 … 5: a leg band (late game)

export interface Mark {
  kind: MarkKind;
  v: number;
  /** How the player would say it: 'a notch in the tail', 'paler than the others'. */
  text: string;
}

/** stranger: never fed you. familiar: has fed from your hand. named: you gave it a name. */
export type Bond = 'stranger' | 'familiar' | 'named';

export interface Individual {
  /** 'i1', 'i2', … */
  id: string;
  species: string;
  /** One or two marks, fixed for life. */
  marks: Mark[];
  name: string | null;
  bond: Bond;
  /** Times it landed on your hand and stayed (fed). */
  feedings: number;
  /** 0 … 1. Never shown as a number: shown by how the bird behaves. */
  trust: number;
  firstDay: number;
  lastSeenDay: number;
  lastFedDay: number;
  /** Learned a piece at a time by feeding it. */
  prefs: { seed: SeedId; hour: 'early' | 'midday' | 'late'; quirk: string };
  learned: { seed: boolean; hour: boolean; quirk: boolean };
  /** Away for the season: trust doesn't fade meanwhile. */
  migrating: boolean;
}

// ------------------------------------------------------------------ wellbeing

export interface MoodState {
  /** 0 … 1: how the character is doing. Lifted by live relationships with birds. */
  level: number;
}

// ------------------------------------------------------------------ deals as handicaps

/** What an accepted deal makes you live with until it ends. */
export type DealModKind =
  | 'sponsor-seed' // hold the sponsor's seed (worse odds); a bag of it sits on the fence post
  | 'watch' // a smartwatch on the seed wrist: the hand sags (v = extra pull, 0 … 1)
  | 'energy' // an energy drink: more tremor (v 0 … 1)
  | 'product' // the product must be in frame: a can on the fence post, in the shot
  | 'filter' // a mandated filter on photos (v: filter index 1 … 3)
  | 'quota' // post v photos before it ends
  | 'caption' // a mandated caption on every post
  | 'species-only'; // only one species counts this week (text names it)

export interface DealMod {
  kind: DealModKind;
  v: number;
  /** One line for the deal card: 'Wear the WristPal Pro while you feed'. */
  text: string;
  brand: string;
}

// ------------------------------------------------------------------ the paper pages

/** What the paper pages (morning, evening, naming, journal, nameplate) draw. Built by the sim each frame; `rev` bumps on change. */
export interface PaperModel {
  rev: number;
  day: { n: number; phase: DayPhase; /** 0 dawn … 1 dusk, during the yard */ light: number; /** yard seconds left before dusk */ timeLeft: number };
  morning: MorningPage | null;
  evening: EveningPage | null;
  /** A bird ready for a name (feedings reached): offered on the evening page, or once it lands. */
  naming: NamingPrompt | null;
  /** Every bird you know (familiar or named), most recently seen first. */
  journal: JournalBird[];
  /** The bird on your hand right now, for the tag the scene draws beside it. */
  nameplate: Nameplate | null;
  /** Control hints for the first days ('Hold Space to raise the phone, slowly'); empty once learned. */
  hints: string[];
  /** Step 6: the sanctuary spread (always there: the plans show what money is for). Optional for older builders. */
  sanctuary?: SanctuaryPage;
}

export interface MorningPage {
  day: number;
  /** First-person journal lines, handwritten on the page. Sincere, never jokey. */
  lines: string[];
  /** The medication, as one neutral line ('Lexapro with coffee.'). */
  meds: string;
  /** What last night's posts brought. Null on day 1. */
  overnight: { followers: number; likes: number; posts: number } | null;
  /** Birds that came while you were away (by label), when the motion camera isn't there to catch them. */
  visitors: string[];
  /** Deal offers waiting in Avian. */
  offers: number;
  /** Step 6: where today could be spent (more than one choice once a habitat is open or a building is up). Empty: just the yard. */
  where?: WhereChoice[];
  /** Step 6: what the buildings earned overnight, and bets that settled. */
  income?: number;
  bets?: { won: number; lost: number; net: number } | null;
  /** Step 6: a building that finished overnight ('The pond is finished.'). */
  opened?: string[];
}

export interface EveningPage {
  day: number;
  /** Birds that fed from your hand today. */
  fed: Array<{ indivId: string; speciesId: string; label: string; firstTime: boolean }>;
  /** Kinds seen today, photos taken, posted. */
  seen: number;
  photos: number;
  posted: number;
  lines: string[];
  /** Step 6: where the day was spent; on an office day, what it did (lines in the page's voice). */
  where?: PlaceId | 'office';
  office?: { income: number; buildDays: number; lines: string[] } | null;
}

export interface NamingPrompt {
  indivId: string;
  speciesId: string;
  /** Mark texts, so you know which bird this is. */
  marks: string[];
  feedings: number;
  /** A few names the page offers (you can type your own). */
  suggested: string[];
}

export interface JournalBird {
  indivId: string;
  speciesId: string;
  name: string | null;
  /** The name, or a description: 'the junco with the notched tail'. */
  label: string;
  bond: Bond;
  marks: string[];
  /** Null until learned. */
  prefs: { seed: string | null; hour: string | null; quirk: string | null };
  /** 'today', 'yesterday', '4 days ago'. */
  lastSeen: string;
  /** Trust as behaviour, in words: 'circles twice before landing', 'lands straight away'. */
  trustWord: string;
  /** Your best photo of this bird, if any. */
  photoId: string | null;
  migrating: boolean;
  /** Not seen in a while: the relationship is fading. */
  fading: boolean;
  /** Step 6: its leg band, once the banding station has banded it ('Band 2851-03417, green over white'). */
  band?: string | null;
  /** Step 6: where it lives ('The yard', 'The pond'). */
  home?: string;
}

export interface Nameplate {
  indivId: string | null;
  speciesId: string;
  /** Name, or 'stranger' / 'the paler junco'. */
  label: string;
  bond: Bond | null;
  /** Step 6: its band code, when it has one (a banded bird is known anywhere). */
  band?: string;
}

export type PaperAction =
  /** Step 6: `where` picks the place (default 'yard'). */
  | { kind: 'startDay'; where?: PlaceId }
  /** Step 6: a day at the sanctuary instead of the yard. */
  | { kind: 'officeDay' }
  /** Step 6: start building (money is paid at once). */
  | { kind: 'build'; id: BuildingId }
  | { kind: 'goInside' }
  | { kind: 'sleep' }
  | { kind: 'nameBird'; indivId: string; name: string }
  | { kind: 'laterName'; indivId: string };

// ------------------------------------------------------------------ the paper pages' mount

/** src/birds/ui/index.ts exports mountPaper(root, opts): PaperUi. The scene mounts it over the 3D canvas. */
export interface PaperUiOptions {
  paper(): PaperModel;
  act(a: PaperAction): void;
  /** Photos (your best shot of a bird) and species drawings, for journal portraits. */
  images: ImageSource;
  /** Step 6: drawings of the sanctuary (absent in tests: the pages draw a pencil placeholder). */
  sanctuary?: SanctuaryImages;
}

export interface PaperUi {
  /** Call every animation frame; cheap while the model's rev is unchanged. */
  update(): void;
  /** True while a page covers the yard (morning, evening, naming, journal): the scene stops game input meanwhile. */
  blocking(): boolean;
  /** Open the journal (the scene binds a key and a corner tab for it). */
  openJournal(): void;
  /** Close the journal if it's open (back to whatever page or the yard was under it). */
  closeJournal(): void;
  /** Step 6: open the book at the sanctuary spread. Optional for older builds. */
  openSanctuary?(): void;
  dispose(): void;
}
