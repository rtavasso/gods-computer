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
import type { ImageSource } from './avian/model.ts';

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
}

export interface Nameplate {
  indivId: string | null;
  speciesId: string;
  /** Name, or 'stranger' / 'the paler junco'. */
  label: string;
  bond: Bond | null;
}

export type PaperAction =
  | { kind: 'startDay' }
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
  dispose(): void;
}
