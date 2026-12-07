// The birds (docs/universes/birds.md): the yard's twelve from the beta, and
// six more that live in the habitats you build (step 6). Every number is
// PROVISIONAL. Seed attraction is indexed by SEED_IDS order.
import type { PlaceId } from './contract.ts';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export const SEED_IDS = ['millet', 'sunflower', 'nyjer', 'mealworm', 'golden'] as const;
export type SeedId = (typeof SEED_IDS)[number];

export interface Species {
  id: string;
  name: string;
  latin: string;
  /** Beak tip to tail tip, cm. */
  lengthCm: number;
  rarity: Rarity;
  /** Base worth of a post of this bird (followers). */
  value: number;
  /** 0..1: how readily it comes to a hand and how much motion it tolerates. */
  boldness: number;
  /** Seconds it eats from a steady hand. */
  stay: number;
  /** Attraction of each seed, SEED_IDS order. */
  seeds: readonly [number, number, number, number, number];
  /** Two colours for UI chips and placeholders (not the model's colours). */
  ui: readonly [string, string];
  /** One line for the lifelist. */
  note: string;
  /** Lower-case short name for the paper pages ('the paler junco'). */
  short: string;
  /**
   * Calls as field guides write them (Sibley, Cornell's All About Birds):
   * each individual keeps one of these as its own, so a known bird can be
   * told by voice before it shows (Riley's doc: call variations).
   */
  calls: readonly string[];
  /** 0 … 1: how often it comes in by the ground rather than the near branch. */
  ground: number;
  /** Away part of the time (seasonal), or a one-off vagrant: migration pauses trust decay. */
  migrant?: 'seasonal' | 'vagrant';
  /**
   * Step 6: the places it lives, with a weight (× its odds there). The yard's
   * twelve live in the yard (weight 1); some also live in a habitat; the six
   * habitat birds never come to the yard. Riley's doc: habitats add new
   * species pools.
   */
  places: Readonly<Partial<Record<PlaceId, number>>>;
}

export const SPECIES: readonly Species[] = [
  { id: 'house-sparrow', name: 'House Sparrow', latin: 'Passer domesticus', lengthCm: 16, rarity: 'common', value: 1, boldness: 0.6, stay: 6, seeds: [1, 0.4, 0.1, 0.1, 0.2], ui: ['#8a6a4a', '#c9b79a'], note: 'Bold, chatty, everywhere. The first to find a new feeder.', short: 'sparrow', calls: ['cheep, cheep', 'chirrup, chirrup', 'chissis'], ground: 0.6, places: { yard: 1 } },
  { id: 'junco', name: 'Dark-eyed Junco', latin: 'Junco hyemalis', lengthCm: 15, rarity: 'common', value: 1.2, boldness: 0.45, stay: 5, seeds: [0.9, 0.5, 0.3, 0.1, 0.2], ui: ['#5d6066', '#e8e2d6'], note: 'Slate grey with a pink bill; flashes white tail edges as it flies.', short: 'junco', calls: ['tititititi', 'tack, tack', 'tsip'], ground: 0.9, places: { yard: 1 } },
  { id: 'house-finch', name: 'House Finch', latin: 'Haemorhous mexicanus', lengthCm: 14, rarity: 'common', value: 1.3, boldness: 0.5, stay: 5, seeds: [0.8, 0.6, 0.5, 0, 0.2], ui: ['#b3403a', '#a08a72'], note: 'The male wears a raspberry head and breast.', short: 'house finch', calls: ['queet', 'chee-wee, chee-wee, zeeer', 'cheep'], ground: 0.3, places: { yard: 1, meadow: 0.8 } },
  { id: 'chickadee', name: 'Black-capped Chickadee', latin: 'Poecile atricapillus', lengthCm: 13, rarity: 'common', value: 1.5, boldness: 0.85, stay: 4, seeds: [0.4, 1, 0.2, 0.4, 0.3], ui: ['#2b2a28', '#efe9dc'], note: 'The classic hand-feeder: grabs one seed and goes.', short: 'chickadee', calls: ['chick-a-dee-dee-dee', 'fee-bee', 'chick-a-dee-dee'], ground: 0.1, places: { yard: 1, woods: 1 } },
  { id: 'titmouse', name: 'Tufted Titmouse', latin: 'Baeolophus bicolor', lengthCm: 15, rarity: 'uncommon', value: 2.5, boldness: 0.65, stay: 4, seeds: [0.1, 0.8, 0.1, 0.3, 0.3], ui: ['#8d929a', '#d99a6c'], note: 'Grey crest, big black eyes, peach flanks.', short: 'titmouse', calls: ['peter-peter-peter', 'peto, peto, peto', 'tsee-day-day'], ground: 0.2, places: { yard: 1, woods: 0.9 } },
  { id: 'nuthatch', name: 'White-breasted Nuthatch', latin: 'Sitta carolinensis', lengthCm: 14, rarity: 'uncommon', value: 3, boldness: 0.55, stay: 3, seeds: [0, 0.7, 0, 0.5, 0.3], ui: ['#5f7894', '#f2efe8'], note: 'Walks headfirst down trunks; a long chisel bill.', short: 'nuthatch', calls: ['yank-yank', 'ank, ank, ank', 'whi-whi-whi-whi'], ground: 0.1, places: { yard: 1, woods: 1 } },
  { id: 'goldfinch', name: 'American Goldfinch', latin: 'Spinus tristis', lengthCm: 12, rarity: 'uncommon', value: 3.5, boldness: 0.5, stay: 6, seeds: [0.05, 0.2, 1, 0, 0.3], ui: ['#e8c21e', '#2a2722'], note: 'Lemon yellow with a black cap; lives on nyjer.', short: 'goldfinch', calls: ['po-ta-to-chip', 'per-chic-o-ree', 'sweee'], ground: 0.15, places: { yard: 1, meadow: 1.2 } },
  { id: 'cardinal', name: 'Northern Cardinal', latin: 'Cardinalis cardinalis', lengthCm: 22, rarity: 'rare', value: 6, boldness: 0.25, stay: 5, seeds: [0.05, 0.6, 0, 0.1, 0.4], ui: ['#c4261e', '#2a1a18'], note: 'All red with a black mask. Shy: the steadiest hands only.', short: 'cardinal', calls: ['cheer-cheer-cheer', 'birdie-birdie-birdie', 'chip'], ground: 0.6, places: { yard: 1, woods: 0.8 } },
  { id: 'bluebird', name: 'Eastern Bluebird', latin: 'Sialia sialis', lengthCm: 18, rarity: 'rare', value: 7, boldness: 0.4, stay: 5, seeds: [0, 0, 0, 1, 0.3], ui: ['#3f6fb8', '#c4733c'], note: 'Sky blue back, rusty breast. Comes for mealworms.', short: 'bluebird', calls: ['tu-a-wee', 'chur-lee', 'cheer, cheerful charmer'], ground: 0.5, migrant: 'seasonal', places: { yard: 1 } },
  { id: 'yellow-warbler', name: 'Yellow Warbler', latin: 'Setophaga petechia', lengthCm: 12, rarity: 'rare', value: 8, boldness: 0.35, stay: 3, seeds: [0, 0, 0, 0.6, 0.3], ui: ['#f0cf2a', '#b8582c'], note: 'Bright yellow with red streaks on the breast. Never still.', short: 'yellow warbler', calls: ['sweet-sweet-sweet, I\'m so sweet', 'sweet, sweet, sweeter than sweet', 'chip'], ground: 0.1, migrant: 'seasonal', places: { yard: 1, pond: 1 } },
  { id: 'painted-bunting', name: 'Painted Bunting', latin: 'Passerina ciris', lengthCm: 13, rarity: 'epic', value: 20, boldness: 0.3, stay: 4, seeds: [0, 0, 0, 0, 0.6], ui: ['#3a5fc8', '#d8342c'], note: 'Blue head, green back, red below. Hard to believe it is real.', short: 'painted bunting', calls: ['pew-eata, pew-eata, I eatcha too', 'tsip', 'pew-eata'], ground: 0.6, migrant: 'seasonal', places: { yard: 1, meadow: 1 } },
  { id: 'great-tit', name: 'Great Tit', latin: 'Parus major', lengthCm: 14, rarity: 'legendary', value: 50, boldness: 0.6, stay: 5, seeds: [0, 0, 0, 0, 0.25], ui: ['#d9c23a', '#1f1e1c'], note: 'A vagrant from Europe. Nobody on Avian will believe you.', short: 'great tit', calls: ['teacher-teacher-teacher', 'tea-cher, tea-cher', 'pink, pink'], ground: 0.2, migrant: 'vagrant', places: { yard: 1 } },
  // step 6: the habitats' own birds (they never come to the yard)
  { id: 'song-sparrow', name: 'Song Sparrow', latin: 'Melospiza melodia', lengthCm: 15, rarity: 'common', value: 1.4, boldness: 0.5, stay: 5, seeds: [0.9, 0.5, 0.3, 0.3, 0.2], ui: ['#7a5a40', '#d8c8b0'], note: 'Streaky brown with a dark spot mid-breast. Sings from the top of anything.', short: 'song sparrow', calls: ['maids, maids, maids, put on your tea-kettle-ettle-ettle', 'chimp', 'tsiiit'], ground: 0.75, places: { meadow: 1, pond: 1 } },
  { id: 'indigo-bunting', name: 'Indigo Bunting', latin: 'Passerina cyanea', lengthCm: 13, rarity: 'rare', value: 8, boldness: 0.3, stay: 4, seeds: [0.4, 0.3, 0.9, 0.4, 0.5], ui: ['#2f4fb8', '#1c2a5e'], note: 'Blue all over in the sun, almost black in the shade. Sings in pairs of notes.', short: 'indigo bunting', calls: ['what-what, where-where, see-it see-it', 'fire! fire! where? where? here! here!', 'spit'], ground: 0.4, migrant: 'seasonal', places: { meadow: 1 } },
  { id: 'red-winged-blackbird', name: 'Red-winged Blackbird', latin: 'Agelaius phoeniceus', lengthCm: 22, rarity: 'common', value: 1.6, boldness: 0.75, stay: 5, seeds: [0.8, 0.9, 0.1, 0.5, 0.3], ui: ['#1b1a1a', '#d8342a'], note: 'Glossy black with red-and-yellow shoulders it flares to argue.', short: 'blackbird', calls: ['conk-la-ree', 'check', 'oak-a-leeee'], ground: 0.5, places: { pond: 1.3 } },
  { id: 'common-yellowthroat', name: 'Common Yellowthroat', latin: 'Geothlypis trichas', lengthCm: 13, rarity: 'rare', value: 7.5, boldness: 0.3, stay: 3, seeds: [0, 0, 0, 0.9, 0.3], ui: ['#e8c82a', '#2a2a26'], note: 'A yellow throat and a black bandit mask. Skulks low in the reeds.', short: 'yellowthroat', calls: ['witchety-witchety-witchety', 'wichity-wichity-wich', 'tchep'], ground: 0.45, migrant: 'seasonal', places: { pond: 1 } },
  { id: 'downy-woodpecker', name: 'Downy Woodpecker', latin: 'Dryobates pubescens', lengthCm: 16, rarity: 'uncommon', value: 3.2, boldness: 0.45, stay: 4, seeds: [0, 0.8, 0, 0.6, 0.4], ui: ['#1e1e1e', '#f2efe8'], note: 'The smallest woodpecker: black and white, a red patch on the male’s head.', short: 'woodpecker', calls: ['pik', 'ki-ki-ki-ki-ki-ki-ki', 'drrrrrrrr'], ground: 0, places: { woods: 1.2 } },
  { id: 'canada-jay', name: 'Canada Jay', latin: 'Perisoreus canadensis', lengthCm: 29, rarity: 'epic', value: 18, boldness: 0.95, stay: 3, seeds: [0.4, 0.8, 0.1, 0.9, 0.7], ui: ['#7c8288', '#e8e6e0'], note: 'Grey, fluffy and fearless. Takes everything in your hand and hides it for later.', short: 'jay', calls: ['wheeoo', 'chuck', 'quee-ah'], ground: 0.2, places: { woods: 1 } },
];

/** Its weight in a place (0: it doesn't live there). */
export function placeWeight(sp: Species, place: PlaceId): number {
  return sp.places[place] ?? 0;
}

/** Where a species' birds live by default: the yard if they live there, else their first habitat. */
export function homePlace(sp: Species): PlaceId {
  if (placeWeight(sp, 'yard') > 0) return 'yard';
  return (Object.keys(sp.places)[0] as PlaceId | undefined) ?? 'yard';
}

export function speciesById(id: string): Species {
  const s = SPECIES.find((x) => x.id === id);
  if (!s) throw new Error(`unknown species ${id}`);
  return s;
}
