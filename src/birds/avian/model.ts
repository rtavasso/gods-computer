// What the Avian app is given to draw, and what it sends back. The sim builds
// an AvianModel each frame (cheaply: arrays are reused between frames when
// nothing changed, and `rev` bumps when anything did). The app owns only its
// own UI state (tab, scroll, open sheet); every game fact comes from here.

import type { SeedId } from '../species.ts';

export type Stars = 0 | 1 | 2 | 3 | 4 | 5;

/** A photo in the player's camera roll. */
export interface PhotoView {
  id: string;
  /** Sim seconds when it was taken. */
  takenAt: number;
  /** Main bird in the frame, or null for a photo of leaves. */
  speciesId: string | null;
  stars: Stars;
  /** Tags the player sees: 'HAND-FED', 'WINGS OPEN', 'LIFER', 'MOTION CAM', 'IN FLIGHT', 'DUO'. */
  tags: string[];
  /** Seed in hand when taken. */
  seed: SeedId;
  posted: boolean;
  /** Phase 2: the individual in the frame and its name (or description), if it's one you know. */
  indivId?: string;
  birdLabel?: string;
  /** Phase 2 (added by Avian): the in-game day and time of day (seconds since midnight) it was taken, so the roll reads 'Today, 7:42 AM'. */
  day?: number;
  clock?: number;
}

export interface CommentView {
  handle: string;
  text: string;
}

/** A post on Avian (the player's or someone else's). */
export interface PostView {
  id: string;
  /** '@handle' of the author. */
  handle: string;
  /** Display name. */
  name: string;
  mine: boolean;
  /** The photo: for the player's posts its PhotoView id; for others, a seed for a generated drawing. */
  photoId?: string;
  imageSeed?: number;
  speciesId: string | null;
  caption: string;
  /** Sim seconds. */
  postedAt: number;
  likes: number;
  /** Followers this post brought (the player's posts only). */
  followersGained?: number;
  comments: CommentView[];
  tags: string[];
  /** Phase 2: a named bird in the photo ('Pip'). */
  birdName?: string;
  /** Phase 2: a sponsored post (shows 'Paid partnership'). */
  sponsored?: string;
  /** Phase 2 (added by Avian): the in-game day it was posted, and the in-game time of day (seconds since midnight). With AvianModel.day and timeOfDay, ages read in game time ('3h', 'Yesterday') and the feed marks where yesterday starts. Without them ages use sim seconds. */
  day?: number;
  clock?: number;
}

export type DealKind = 'stars3' | 'handfed' | 'species' | 'seed' | 'wings';

export interface DealView {
  id: string;
  brand: string;
  /** Short brand line, e.g. 'Optics for the backyard'. */
  tagline: string;
  kind: DealKind;
  /** For 'species' and 'seed' deals. */
  speciesId?: string;
  seed?: SeedId;
  /** Human-readable ask, e.g. 'Post a hand-fed photo'. */
  ask: string;
  pay: number;
  /** 'offer' waits for accept/decline; 'active' counts down; 'done' / 'missed' are history. */
  state: 'offer' | 'active' | 'done' | 'missed';
  /** Sim seconds left (offer: until it lapses; active: to fulfil). */
  timeLeft: number;
  /** Optional (added by Avian): sim seconds this state runs in total, for the countdown bar. Without it the app uses the longest timeLeft it has seen. */
  duration?: number;
  /** Phase 2: what accepting it makes you live with, one line each ('Wear the WristPal Pro while you feed'). */
  mods?: Array<{ kind: string; text: string }>;
  /** Phase 2: the sponsor's id and which deal this is with them (they come back, asking more). Avian reads sponsorRound as this deal's round: 1 for the first deal with a sponsor, 2 when they come back, and so on. */
  sponsorId?: string;
  sponsorRound?: number;
  /** Phase 2 (added by Avian): in-game days the deal runs. On an offer, how long it lasts once accepted ('Runs 3 days'); on an active deal, the days left counting today (1 = ends tonight). Without it the cards count down timeLeft. */
  days?: number;
  /** Phase 2 (added by Avian): the exact line a 'caption' deal makes you put on every post while it's active. Avian adds it to the post's caption. Without it, Avian uses the text in quotes in the caption mod's line, if any. */
  caption?: string;
}

export interface ShopItemView {
  id: string;
  name: string;
  blurb: string;
  /** 'seed' items show bags owned and a bag price once unlocked. */
  kind: 'seed' | 'gear' | 'yard' | 'camera';
  price: number;
  owned: boolean;
  /** Seeds only. */
  bagPrice?: number;
  bags?: number;
  portions?: number;
  /** Can't buy yet (e.g. needs another item first): why. */
  lockedReason?: string;
  affordable: boolean;
}

export interface LifeEntry {
  speciesId: string;
  seen: boolean;
  photographed: boolean;
  posted: boolean;
  bestStars: Stars;
  bestPhotoId?: string;
}

export interface NoteView {
  id: string;
  at: number;
  kind: 'likes' | 'followers' | 'deal' | 'comment' | 'away' | 'paid';
  text: string;
}

export interface AvianModel {
  /** Bumps whenever anything below changes. */
  rev: number;
  now: number;
  handle: string;
  displayName: string;
  followers: number;
  /** Phase 1: followers gained in the last minute. Phase 2: followers land overnight (see `overnight`), so Avian no longer shows a live gain; 0 is fine. */
  followersRecent: number;
  money: number;
  seedInHand: SeedId;
  posts: PostView[];
  feed: PostView[];
  roll: PhotoView[];
  lifelist: LifeEntry[];
  deals: DealView[];
  shop: ShopItemView[];
  notes: NoteView[];
  /** Unread counts for tab badges. */
  unread: { home: number; deals: number; profile: number };
  /** Optional (added by Avian): seconds since midnight for the status-bar clock. Phase 2: the in-game time of day, so the phone's clock and battery follow the day you're playing. Without it the clock reads 7:30 AM + now. */
  timeOfDay?: number;
  /** Optional (added by Avian): followers needed before brand deals arrive, for the Deals empty state (default 25). */
  dealsFrom?: number;
  /** Phase 2: the in-game day, and what last night brought (followers land overnight). */
  day?: number;
  overnight?: { day: number; followers: number; likes: number; posts: number } | null;
  /** Phase 2: 0 … 1, how tired your audience is of sponsored posts (shown as a soft warning). */
  adFatigue?: number;
  /**
   * Step 6: the market you can reach (Riley's doc: TAM caps followers;
   * awareness buildings raise it). tam = base + what open buildings add.
   * The profile shows followers against it ('Reach: 9,812 of 15,000 bird
   * people'), and growth slows as you near it.
   */
  reach?: { tam: number; base: number };
}

/** What a tap in Avian asks the game to do. */
export type AvianAction =
  | { kind: 'post'; photoId: string; caption: string }
  | { kind: 'deletePhotoFromRoll'; photoId: string }
  | { kind: 'deal'; dealId: string; accept: boolean }
  | { kind: 'buy'; itemId: string }
  | { kind: 'buyBag'; seed: SeedId }
  | { kind: 'equipSeed'; seed: SeedId }
  | { kind: 'markRead'; tab: 'home' | 'deals' | 'profile' };

/** Draws photos for the app. Returns null while a drawing isn't ready (the app shows a soft placeholder and asks again next frame). */
export interface ImageSource {
  photo(photoId: string): CanvasImageSource | null;
  /** A drawing of someone else's post: same seed, same picture. */
  generated(seed: number, speciesId: string | null): CanvasImageSource | null;
  /** A small drawing of a species for the lifelist (seen or not). */
  species(speciesId: string): CanvasImageSource | null;
}
