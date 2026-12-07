// Everything other people say and are on Avian, made deterministically from a
// seed: handles, names, drawn avatars, captions, comments, hashtags and the
// brands behind deals. All of it is invented: no real people, handles or brands.
// No emoji anywhere (the system emoji font would become the app's face).

import { SPECIES, speciesById, type Rarity, type SeedId } from '../species.ts';
import type { CommentView, DealKind, PostView, Stars } from './model.ts';

// ---------------------------------------------------------------- randomness

/** FNV-1a, 32-bit. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32: a small, fast seeded generator returning [0, 1). */
export function rng(seed: number): () => number {
  let a = (seed >>> 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(r: () => number, list: readonly T[]): T {
  const v = list[Math.floor(r() * list.length) % list.length];
  if (v === undefined) throw new Error('pick from empty list');
  return v;
}

function shuffled<T>(r: () => number, list: readonly T[]): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = a[i] as T;
    a[i] = a[j] as T;
    a[j] = t;
  }
  return a;
}

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------------------------------------------------------------- species words

/** What people call each bird in passing. */
export const SHORT_NAME: Record<string, string> = {
  'house-sparrow': 'sparrow',
  junco: 'junco',
  'house-finch': 'house finch',
  chickadee: 'chickadee',
  titmouse: 'titmouse',
  nuthatch: 'nuthatch',
  goldfinch: 'goldfinch',
  cardinal: 'cardinal',
  bluebird: 'bluebird',
  'yellow-warbler': 'warbler',
  'painted-bunting': 'bunting',
  'great-tit': 'great tit',
};

const FAMILY_TAG: Record<string, string> = {
  'house-sparrow': '#sparrows',
  junco: '#juncos',
  'house-finch': '#finches',
  chickadee: '#chickadees',
  titmouse: '#titmice',
  nuthatch: '#nuthatches',
  goldfinch: '#finches',
  cardinal: '#cardinals',
  bluebird: '#bluebirds',
  'yellow-warbler': '#warblers',
  'painted-bunting': '#buntings',
  'great-tit': '#tits',
};

export function shortName(speciesId: string | null): string {
  if (!speciesId) return 'bird';
  return SHORT_NAME[speciesId] ?? speciesById(speciesId).name.toLowerCase();
}

function rarityOf(speciesId: string | null): Rarity | null {
  if (!speciesId) return null;
  return SPECIES.find((s) => s.id === speciesId)?.rarity ?? null;
}

// ---------------------------------------------------------------- avatars

export type AvatarMotif =
  | 'bird'
  | 'leaf'
  | 'sun'
  | 'feather'
  | 'mushroom'
  | 'egg'
  | 'mountain'
  | 'flower'
  | 'moon'
  | 'binoculars'
  | 'hand';

export interface AvatarSpec {
  bg: string;
  fg: string;
  accent: string;
  motif: AvatarMotif;
  /** Mirror the motif. */
  flip: boolean;
  /** Small rotation, radians. */
  tilt: number;
}

const AVATAR_PALETTES: readonly (readonly [string, string, string])[] = [
  ['#dfe8d4', '#3f6b4a', '#e3a23b'],
  ['#f3dccb', '#b8532f', '#f2c063'],
  ['#d9e4ee', '#335f8a', '#e8b04a'],
  ['#efe2c4', '#7a5a2b', '#c9472f'],
  ['#e7dcef', '#6c4a87', '#e79bb6'],
  ['#f6e7c1', '#b27a12', '#3d6b52'],
  ['#d6eae3', '#26695c', '#e98c5c'],
  ['#f1d9d6', '#9b3b3b', '#e9c46a'],
  ['#e3e1d6', '#45483f', '#d36b45'],
  ['#dde6c8', '#56702b', '#c2482c'],
  ['#d4e1e8', '#2e4a5c', '#d98e3b'],
  ['#f2e0cf', '#8a4a24', '#5d8a6a'],
];

const MOTIFS: readonly AvatarMotif[] = [
  'bird', 'bird', 'leaf', 'sun', 'feather', 'mushroom', 'egg', 'mountain', 'flower', 'moon', 'binoculars',
];

/** A drawn avatar for any handle: same handle, same avatar. */
export function avatarFor(handle: string): AvatarSpec {
  const r = rng(hashString(handle.toLowerCase()));
  const p = pick(r, AVATAR_PALETTES);
  return { bg: p[0], fg: p[1], accent: p[2], motif: pick(r, MOTIFS), flip: r() < 0.5, tilt: (r() - 0.5) * 0.5 };
}

/** The player's own avatar: an open palm with a bird on it. */
export const PLAYER_AVATAR: AvatarSpec = { bg: '#dcebd9', fg: '#2f6a4b', accent: '#e0613a', motif: 'hand', flip: false, tilt: 0 };

// ---------------------------------------------------------------- people

const FIRST = [
  'Maren', 'Theo', 'Ines', 'Juniper', 'Kofi', 'Hana', 'Rosalind', 'Ezra', 'Priya', 'Tomasz', 'Lucia', 'Wren',
  'Dev', 'Ottilie', 'Mateo', 'Saoirse', 'Amara', 'Bram', 'Noor', 'Callum', 'Yuki', 'Fen', 'Ada', 'Rafe',
  'Imogen', 'Ike', 'Lior', 'Odette', 'Sunny', 'Marisol', 'Teodor', 'Bea', 'Anouk', 'Kit', 'Pell', 'Rhea',
] as const;
const LAST = [
  'Holloway', 'Ashby', 'Fenwick', 'Marsh', 'Okafor', 'Lindqvist', 'Moreno', 'Tanaka', 'Quill', 'Hartley',
  'Abernethy', 'Castellane', 'Brook', 'Varga', 'Oyelaran', 'Penhallow', 'Sato', 'Dunmore', 'Achterberg',
  'Rourke', 'Valdés', 'Kowal', 'Ferris', 'Ingram', 'Mbeki', 'Thorne', 'Ellery', 'Nakamura',
] as const;
const ADJ = [
  'quiet', 'mossy', 'little', 'early', 'misty', 'wild', 'hollow', 'amber', 'willow', 'fern', 'cedar', 'thistle',
  'marsh', 'meadow', 'copper', 'dusky', 'morning', 'rusty', 'bramble', 'clover', 'birch', 'sorrel', 'lark',
  'pebble', 'hazel', 'drizzle', 'hedgerow', 'tumble',
] as const;
const NOUN = [
  'wren', 'lens', 'feeder', 'branch', 'yard', 'porch', 'garden', 'hedge', 'notebook', 'perch', 'thicket',
  'birdbath', 'fieldnotes', 'chorus', 'feathers', 'seedpile', 'windowsill', 'nest', 'binos', 'acorn',
  'thistledown', 'daybreak',
] as const;
const PLACE = ['yard', 'woods', 'garden', 'hedge', 'meadow', 'orchard', 'marsh', 'pines'] as const;

export interface AvianUser {
  handle: string;
  name: string;
  avatar: AvatarSpec;
}

/** Someone on Avian, deterministic from a seed. */
export function makeUser(seed: number): AvianUser {
  const r = rng(seed * 2654435761);
  const first = pick(r, FIRST);
  const last = pick(r, LAST);
  const style = Math.floor(r() * 7);
  const a = pick(r, ADJ);
  const n = pick(r, NOUN);
  let h: string;
  switch (style) {
    case 0: h = `${a}.${n}`; break;
    case 1: h = `${a}_${n}`; break;
    case 2: h = `${first.toLowerCase()}.birds`; break;
    case 3: h = `${first.toLowerCase()}_in_the_${pick(r, PLACE)}`; break;
    case 4: h = `${a}${n}${Math.floor(r() * 90 + 10)}`; break;
    case 5: h = `${first.toLowerCase()}${last.charAt(0).toLowerCase()}.${n}`; break;
    default: h = `the.${a}.${n}`; break;
  }
  const handle = '@' + h.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
  return { handle, name: `${first} ${last}`, avatar: avatarFor(handle) };
}

// ---------------------------------------------------------------- moments

/** What a photo shows, for captions, comments and hashtags. */
export interface Moment {
  speciesId: string | null;
  stars: Stars | number;
  tags: readonly string[];
  /** First post of this species. */
  lifer: boolean;
  /** Phase 2: the bird's name, when it's one you named ('Pip'). */
  name?: string;
}

function has(m: Moment, tag: string): boolean {
  return m.tags.includes(tag);
}

function vars(m: Moment): Record<string, string> {
  const short = shortName(m.speciesId);
  const full = m.speciesId ? speciesById(m.speciesId).name : 'bird';
  return { short, Short: cap(short), Name: full, aName: article(full), Bird: m.name ?? cap(short) };
}

/** A hashtag for a bird's name ('#Pip'), or null if the name has too few plain letters. */
export function nameTag(name: string): string | null {
  const t = name.normalize('NFD').replace(/[^A-Za-z0-9]/g, '');
  return t.length >= 2 ? '#' + t.charAt(0).toUpperCase() + t.slice(1) : null;
}

// Suggested captions for the player's own photo, by what the photo shows.
const CAP_LEAVES = [
  'Swear there was a bird here a second ago.',
  'Nice leaves. The bird was faster.',
  'Study of a branch, recently vacated.',
  'Artistic choice: no bird.',
];
const CAP_LIFER_HAND = [
  'Lifer, and it landed on my HAND. My first {Name} ever.',
  'My first {Name}. It ate from my palm and I forgot to breathe.',
  'Never seen one before today. Then it sat on my fingers.',
];
const CAP_LIFER = [
  'Lifer! First {Name} in the yard.',
  'Finally, {aName}. Adding it to the list with shaking hands.',
  'New bird: {Name}. Not leaving the yard today.',
];
const CAP_LEGEND = [
  'Is that a Great Tit? In THIS yard? Somebody check my eyes.',
  'A vagrant from Europe, eating my seed. Still processing.',
  'Nobody is going to believe this. Great Tit. Here. Today.',
];
const CAP_EPIC = [
  'A Painted Bunting. It looks like someone colored it in.',
  'Every color in the box, on one tiny bird.',
];
const CAP_HAND = [
  '{Short} on the hand again. Never gets old.',
  'Steady palm, happy {short}.',
  'Breakfast is served: one {short}, eating from my hand.',
  'It trusted me for four whole seconds.',
];
const CAP_WINGS = ['Caught the wings mid-flutter.', 'Wings out, landing gear down.', 'Full wingspan, zero chill.'];
const CAP_FLIGHT = ['Fly-by! {Short} in full flight.', 'Mid-air {short}. Shutter speed did its job.'];
const CAP_CAM = [
  'The feeder cam caught this {short} while I was out.',
  "Who visits when I'm not looking? This {short}.",
];
const CAP_DUO = ['Two for one at the feeder.', 'Bring a friend day.'];
// A bird you named: the post is about that bird, and the caption says so.
const CAP_NAMED = [
  '{Bird} came back this morning.',
  'This is {Bird}. A {short}, and my favorite one.',
  '{Bird} again. Same branch, same little hop onto my fingers.',
  'Morning, {Bird}.',
  '{Bird} took two seeds today. Showing off.',
  "{Bird} was waiting on the fence. I'm choosing to believe it was for me.",
  'I know {Bird} by the feathers now. {Bird} knows me by the seed.',
];
const CAP_HIGH = [
  'Might be my favorite {short} photo yet.',
  'Look at the detail on those feathers.',
  '{Short} in the morning light.',
  'Held my breath for this one.',
];
const CAP_LOW = [
  'Not my sharpest, but look who stopped by.',
  'A blur with personality. {Short}, probably.',
  'Proof that a {short} was here.',
];
const CAP_MID = [
  'Daily {short} report: present, fluffy, hungry.',
  'Quick visit from a {short}.',
  "Can't stop watching this {short}.",
  'The regulars are back. Hello, {short}.',
];

const GENERAL_TAGS = [
  '#backyardbirds', '#birdsofavian', '#feederwatch', '#birdphotography', '#steadyhands',
  '#seedandpatience', '#morningchorus', '#naturejournal', '#handfeeding', '#yardlist',
] as const;

function speciesTag(speciesId: string): string {
  return '#' + speciesById(speciesId).name.replace(/[^A-Za-z]/g, '');
}

/** Hashtags that fit a photo, most fitting first. */
export function hashtagsFor(m: Moment, seed: number): string[] {
  const r = rng(seed ^ 0x9e3779b9);
  const out: string[] = [];
  if (m.speciesId) {
    const nt = m.name ? nameTag(m.name) : null;
    if (nt) out.push(nt);
    out.push(speciesTag(m.speciesId));
    const fam = FAMILY_TAG[m.speciesId];
    if (fam) out.push(fam);
  } else {
    out.push('#leaves', '#almostabird');
  }
  if (m.lifer) out.push('#lifer');
  if (has(m, 'HAND-FED')) out.push('#handfed');
  if (has(m, 'WINGS OPEN')) out.push('#wingsopen');
  if (has(m, 'IN FLIGHT')) out.push('#inflight');
  if (has(m, 'MOTION CAM')) out.push('#feedercam');
  if (has(m, 'DUO')) out.push('#twofer');
  const rar = rarityOf(m.speciesId);
  if (rar === 'rare' || rar === 'epic') out.push('#rarebird');
  if (rar === 'legendary') out.push('#vagrant', '#rarebird');
  if (m.stars >= 5) out.push('#sharpshooter');
  if (m.stars <= 1 && m.speciesId) out.push('#blurryclub');
  for (const t of shuffled(r, GENERAL_TAGS)) {
    if (out.length >= 8) break;
    out.push(t);
  }
  return [...new Set(out)];
}

export interface CaptionKit {
  /** Three or four ready-made captions, best fit first. */
  captions: string[];
  /** Hashtags to choose from. */
  hashtags: string[];
  /** Indices into hashtags picked by default. */
  preselected: number[];
}

/** Caption suggestions for the player's own photo (no typing in Avian). */
export function captionSuggestions(m: Moment, seed: number): CaptionKit {
  const r = rng(seed);
  const v = vars(m);
  const pools: string[][] = [];
  const rar = rarityOf(m.speciesId);
  if (!m.speciesId) pools.push(CAP_LEAVES);
  else {
    if (m.name) pools.push(CAP_NAMED);
    if (rar === 'legendary') pools.push(CAP_LEGEND);
    if (rar === 'epic') pools.push(CAP_EPIC);
    if (m.lifer && has(m, 'HAND-FED')) pools.push(CAP_LIFER_HAND);
    else if (m.lifer) pools.push(CAP_LIFER);
    if (has(m, 'HAND-FED')) pools.push(CAP_HAND);
    if (has(m, 'WINGS OPEN')) pools.push(CAP_WINGS);
    if (has(m, 'IN FLIGHT')) pools.push(CAP_FLIGHT);
    if (has(m, 'MOTION CAM')) pools.push(CAP_CAM);
    if (has(m, 'DUO')) pools.push(CAP_DUO);
    if (m.stars >= 4) pools.push(CAP_HIGH);
    else if (m.stars <= 2) pools.push(CAP_LOW);
    pools.push(CAP_MID);
  }
  const captions: string[] = [];
  // One from each fitting pool in order, then fill from the pools at random.
  for (const p of pools) {
    if (captions.length >= 4) break;
    const c = fill(pick(r, p), v);
    if (!captions.includes(c)) captions.push(c);
  }
  const all = pools.flat();
  for (let guard = 0; captions.length < Math.min(4, new Set(all).size) && guard < 40; guard++) {
    const c = fill(pick(r, all), v);
    if (!captions.includes(c)) captions.push(c);
  }
  const hashtags = hashtagsFor(m, seed);
  const pre = m.speciesId ? [0, 1, ...(m.lifer || has(m, 'HAND-FED') || m.name ? [2] : [])] : [0];
  return { captions, hashtags, preselected: pre.filter((i) => i < hashtags.length) };
}

/** The caption string a post is shared with. */
export function composeCaption(caption: string, hashtags: readonly string[]): string {
  return [caption.trim(), hashtags.join(' ')].filter((s) => s.length > 0).join(' ');
}

// Comments other people leave.
const CM_HAND = [
  'On your HAND?!', "The trust. It's eating from your palm.", 'How are your hands that steady',
  "I've been trying for months to get one to land", "Okay, I'm buying gloves", 'Tiny feet on a palm, my favorite genre',
  "The way it's looking right at you",
];
const CM_LIFER = [
  'Congrats on the lifer!!', 'Huge. What seed were you using?', 'First of many', 'Adding this to my wishlist',
  'Lifer energy is unmatched', 'Welcome to the club',
];
const CM_RARE = ['Never seen one in person', 'Jealous. Deeply jealous.', 'The colors are unreal', 'Where do you even find one'];
const CM_LEGEND = [
  "Wait. That's a Great Tit. That shouldn't be possible here.", 'Somebody call the rare bird line',
  'Screenshotting this for proof', 'I drove two hours for one of these and missed it', 'Is this real??',
];
const CM_EPIC = ['It looks painted. It IS painted.', 'Every crayon in the box', 'My jaw is on the floor'];
const CM_GOOD = [
  'Gorgeous light', 'The little feet!!', 'Look at that tiny face', 'So crisp', 'Framing this one', 'That eye contact',
  'Round little guy', 'The feather detail is unreal', 'This made my morning', 'Perfect timing',
];
const CM_LOW = ['Still counts!', 'Blurry but adorable', 'The vibes are there', 'Bird-shaped blur, love it'];
const CM_LEAVES = ['I see... a branch', 'The bird left, the leaves stayed', 'Ten out of ten leaves', 'Where is the bird'];
const CM_WINGS = ['The wing spread!!', 'Wings out, perfect timing', 'Look at those primaries'];
const CM_CAM = ['The feeder cam is paying off', 'Secret visitors', 'The night shift'];
const CM_DUO = ['Two!! Double the fluff', 'A pair!', 'Bring-a-friend day'];
const CM_NAMED = [
  '{Bird}!!', 'Good morning {Bird}', '{Bird} looks well fed. Good.', '{Bird} fan club, checking in',
  'I check every day for {Bird}', '{Bird} has the best little face', 'Protect {Bird} at all costs',
  'Not {Bird} looking right at the camera', 'Hi {Bird}, you are famous now',
];

/** A few comments for a photo; excitement follows the moment. */
export function commentsFor(m: Moment, seed: number, count = 3): CommentView[] {
  const r = rng(seed ^ 0x51ed270b);
  const pools: string[][] = [];
  const rar = rarityOf(m.speciesId);
  if (!m.speciesId) pools.push(CM_LEAVES);
  else {
    if (m.name) pools.push(CM_NAMED, CM_NAMED);
    if (rar === 'legendary') pools.push(CM_LEGEND, CM_LEGEND);
    if (rar === 'epic') pools.push(CM_EPIC);
    if (rar === 'rare') pools.push(CM_RARE);
    if (m.lifer) pools.push(CM_LIFER);
    if (has(m, 'HAND-FED')) pools.push(CM_HAND, CM_HAND);
    if (has(m, 'WINGS OPEN')) pools.push(CM_WINGS);
    if (has(m, 'MOTION CAM')) pools.push(CM_CAM);
    if (has(m, 'DUO')) pools.push(CM_DUO);
    pools.push(m.stars <= 2 ? CM_LOW : CM_GOOD);
  }
  const out: CommentView[] = [];
  const used = new Set<string>();
  const v = vars(m);
  for (let i = 0; out.length < count && i < count * 6; i++) {
    const pool = pools[i % pools.length] ?? CM_GOOD;
    const text = fill(pick(r, pool), v);
    if (used.has(text)) continue;
    used.add(text);
    out.push({ handle: makeUser(Math.floor(r() * 1e9)).handle, text });
  }
  return out;
}

// Captions other people write on their own posts.
const FEED_CAPS = [
  'First {short} of the season!', '{Short} on the fence post this morning.', 'This {short} sat for a full ten seconds.',
  'The {short} brought friends today.', 'Coffee on the porch, {short} on the feeder.', 'Rainy day {short}.',
  'Tried the {seed}. The {short} approves.', 'Morning count: four {short}s and one very loud jay.',
  'Patience paid off.', 'Swapped my seed and look who showed up.', 'Every morning, same branch, same {short}.',
  'Shot through the kitchen window, no regrets.',
];
const SEED_WORD = ['sunflower hearts', 'nyjer', 'mealworms', 'golden blend', 'millet mix'] as const;

/** Someone else's post for the feed. `speciesIds` limits the birds (defaults to all twelve, weighted to common ones). */
export function makeFeedPost(seed: number, now: number, speciesIds?: readonly string[]): PostView {
  const r = rng(seed * 7919 + 13);
  const user = makeUser(seed);
  const pool = speciesIds && speciesIds.length > 0 ? speciesIds : weightedSpecies();
  const speciesId = pick(r, pool);
  const rar = rarityOf(speciesId);
  const tags: string[] = [];
  if (r() < 0.3) tags.push('HAND-FED');
  if (r() < 0.15) tags.push('WINGS OPEN');
  const stars = 3 + Math.floor(r() * 3);
  const m: Moment = { speciesId, stars, tags, lifer: r() < 0.08 };
  const v = { ...vars(m), seed: pick(r, SEED_WORD) };
  const caption = composeCaption(fill(pick(r, FEED_CAPS), v), hashtagsFor(m, seed).slice(0, 2 + Math.floor(r() * 2)));
  const base = rar === 'legendary' ? 12000 : rar === 'epic' ? 4000 : rar === 'rare' ? 900 : rar === 'uncommon' ? 260 : 70;
  const likes = Math.floor(base * (0.4 + r() * 1.8));
  const age = 40 + Math.floor(r() * r() * 60 * 60 * 9);
  const post: PostView = {
    id: `feed-${seed}`,
    handle: user.handle,
    name: user.name,
    mine: false,
    imageSeed: seed,
    speciesId,
    caption,
    postedAt: now - age,
    likes,
    comments: commentsFor(m, seed, r() < 0.3 ? 1 : 2),
    tags,
  };
  // Other birders take deals too: about one post in ten is a paid partnership
  // with a house brand (its own stream, so the rest of the post is unchanged).
  const rs = rng(seed ^ 0x5bd1e995);
  if (rs() < 0.1) post.sponsored = pick(rs, BRANDS).name;
  return post;
}

function weightedSpecies(): string[] {
  const w: Record<Rarity, number> = { common: 6, uncommon: 4, rare: 2, epic: 1, legendary: 0 };
  return SPECIES.flatMap((s) => Array<string>(w[s.rarity]).fill(s.id));
}

/** A short bio for a profile. */
export function bioFor(handle: string): string {
  const r = rng(hashString(handle) ^ 0x7f4a7c15);
  return pick(r, [
    'Hand-feeding the backyard regulars, one steady minute at a time.',
    'Seed in one hand, phone in the other.',
    'Backyard birder. Patient, mostly.',
    'Chasing a full lifelist from one garden.',
  ]);
}

// ---------------------------------------------------------------- brands

export type BrandMotif = 'seed' | 'lens' | 'mountain' | 'bean' | 'house' | 'feather' | 'leaf' | 'sun' | 'drop' | 'watch' | 'can' | 'filter' | 'megaphone';

export interface Brand {
  id: string;
  name: string;
  tagline: string;
  /** What they make, in a word. */
  trade: string;
  color: string;
  soft: string;
  motif: BrandMotif;
  /** Deal kinds this brand likes to offer. */
  kinds: readonly DealKind[];
}

export const BRANDS: readonly Brand[] = [
  { id: 'thimblewood', name: 'Thimblewood Seed Co.', tagline: 'Small-batch seed for small birds', trade: 'seed', color: '#b0602c', soft: '#f6e2cf', motif: 'seed', kinds: ['seed', 'handfed', 'species'] },
  { id: 'owlglass', name: 'Owlglass Optics', tagline: 'Optics for the backyard', trade: 'optics', color: '#2c4a68', soft: '#dce6f0', motif: 'lens', kinds: ['stars3', 'wings', 'species'] },
  { id: 'bramblehook', name: 'Bramblehook Outfitters', tagline: 'Gear for long, quiet mornings', trade: 'outdoor gear', color: '#3c6a3a', soft: '#dfead8', motif: 'mountain', kinds: ['handfed', 'stars3'] },
  { id: 'dawnwhistle', name: 'Dawnwhistle Coffee', tagline: 'Roasted for the dawn chorus', trade: 'coffee', color: '#6a3f24', soft: '#efe0d2', motif: 'bean', kinds: ['stars3', 'wings', 'species'] },
  { id: 'mossgate', name: 'Mossgate Feeders', tagline: 'Feeders that outlast squirrels', trade: 'feeders', color: '#4a7656', soft: '#e0ece2', motif: 'house', kinds: ['seed', 'species', 'handfed'] },
  { id: 'pinfeather', name: 'Pinfeather Lens Works', tagline: 'Get closer without getting closer', trade: 'phone lenses', color: '#7b4a8a', soft: '#eee2f1', motif: 'feather', kinds: ['wings', 'stars3'] },
  { id: 'tallgrass', name: 'Tallgrass Tea', tagline: 'Steeped slow, sipped outside', trade: 'tea', color: '#5b7a2c', soft: '#e8eed6', motif: 'leaf', kinds: ['handfed', 'species'] },
  { id: 'brightwater', name: 'Brightwater Baths', tagline: 'Stone baths, warm all winter', trade: 'bird baths', color: '#2f6f80', soft: '#d9ecef', motif: 'drop', kinds: ['wings', 'species'] },
  { id: 'sunfold', name: 'Sunfold Granola', tagline: 'Oats, honey and a little seed', trade: 'granola', color: '#c0841b', soft: '#f8ebcd', motif: 'sun', kinds: ['seed', 'stars3'] },
];

/**
 * Styles for sponsors the sim invents (the escalating cast: watches, energy
 * drinks, filter apps, ad agencies). Chosen by the name's words first, then
 * by what the deal makes you do, so the same sponsor looks the same on its
 * deal card and on the posts it paid for.
 */
const LOUD: Record<'watch' | 'can' | 'filter' | 'megaphone', Omit<Brand, 'id' | 'name' | 'kinds'>> = {
  watch: { tagline: 'Wearables for the wellness-forward', trade: 'smartwatches', color: '#33508a', soft: '#dde4f2', motif: 'watch' },
  can: { tagline: 'Energy for people who need it', trade: 'energy drinks', color: '#d04a22', soft: '#fbdfd3', motif: 'can' },
  filter: { tagline: 'Make every moment content', trade: 'filters', color: '#a0467c', soft: '#f4dfeb', motif: 'filter' },
  megaphone: { tagline: 'Authentic partnerships at scale', trade: 'brand partnerships', color: '#b8790f', soft: '#f8ebcf', motif: 'megaphone' },
};

const NAME_HINTS: Array<[RegExp, BrandMotif]> = [
  [/watch|wrist|band|fit|pulse|step|tick|time|wear/i, 'watch'],
  [/energy|drink|volt|bolt|buzz|fizz|surge|rush|jolt|zap|amp|fuel|crush/i, 'can'],
  [/filter|glow|pix|snap|cam|lumi|vibe|lens|tint/i, 'filter'],
  [/media|agency|collective|partner|brand|growth|reach|viral|influence|ads?/i, 'megaphone'],
  [/seed|grain|millet|thistle|feed|nut/i, 'seed'],
  [/bak|bread|crumb|loaf|toast/i, 'sun'],
  [/coffee|bean|brew|roast|espresso/i, 'bean'],
  [/tea|leaf|herb/i, 'leaf'],
];

const MOD_HINT: Record<string, BrandMotif> = {
  watch: 'watch',
  energy: 'can',
  product: 'can',
  filter: 'filter',
  caption: 'megaphone',
  quota: 'megaphone',
  'sponsor-seed': 'seed',
  'species-only': 'feather',
};

const seenBrands = new Map<string, Brand>();

function styleFor(motif: BrandMotif, name: string): Brand {
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (motif === 'watch' || motif === 'can' || motif === 'filter' || motif === 'megaphone') {
    return { ...LOUD[motif], id, name, kinds: ['stars3', 'handfed', 'species', 'seed', 'wings'] };
  }
  const base = BRANDS.find((b) => b.motif === motif) ?? BRANDS[0]!;
  return { ...base, id, name };
}

/**
 * The brand by name. The nine house brands keep their own look; a sponsor the
 * sim invents gets a stable style from its name's words, or from the kinds of
 * thing its deal makes you live with (`modKinds`), or else a stable pick.
 */
export function brandByName(name: string, modKinds?: readonly string[]): Brand {
  const b = BRANDS.find((x) => x.name === name || x.id === name);
  if (b) return b;
  const known = seenBrands.get(name);
  if (known) return known;
  let motif: BrandMotif | null = null;
  for (const [re, m] of NAME_HINTS) {
    if (re.test(name)) {
      motif = m;
      break;
    }
  }
  let fromMods = false;
  if (!motif && modKinds) {
    for (const k of modKinds) {
      if (MOD_HINT[k]) {
        motif = MOD_HINT[k]!;
        fromMods = true;
        break;
      }
    }
  }
  let out: Brand;
  if (motif) out = styleFor(motif, name);
  else {
    const r = rng(hashString(name));
    const base = pick(r, BRANDS);
    out = { ...base, id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, tagline: base.tagline };
  }
  // Remember a style found from the deal's mods, so the sponsor's posts match it.
  if (fromMods) seenBrands.set(name, out);
  return out;
}

const SEED_NAMES: Record<SeedId, string> = {
  millet: 'Millet mix',
  sunflower: 'Sunflower hearts',
  nyjer: 'Nyjer',
  mealworm: 'Mealworms',
  golden: 'Golden blend',
};

export function seedName(seed: SeedId): string {
  return SEED_NAMES[seed];
}

/** The ask line for a deal. */
/** "a" or "an" before a name, by its first letter. */
export function article(name: string): string {
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
}

export function dealAsk(kind: DealKind, speciesId?: string, seed?: SeedId): string {
  switch (kind) {
    case 'stars3': return 'Post a photo rated 3 stars or more';
    case 'handfed': return 'Post a hand-fed photo';
    case 'species': return `Post a photo of ${speciesId ? article(speciesById(speciesId).name) : 'a named bird'}`;
    case 'seed': return `Post a photo taken with ${seed ? seedName(seed) : 'their seed'} in hand`;
    case 'wings': return 'Post a wings-open photo';
  }
}

/** A brand for a new deal of a given kind, deterministic from a seed. */
export function dealBrand(seed: number, kind: DealKind): Brand {
  const r = rng(seed ^ 0x2545f491);
  const fits = BRANDS.filter((b) => b.kinds.includes(kind));
  return pick(r, fits.length > 0 ? fits : BRANDS);
}
