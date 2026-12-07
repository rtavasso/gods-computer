// The twelve birds of the beta (docs/universes/birds.md). Every number is
// PROVISIONAL. Seed attraction is indexed by SEED_IDS order.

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
}

export const SPECIES: readonly Species[] = [
  { id: 'house-sparrow', name: 'House Sparrow', latin: 'Passer domesticus', lengthCm: 16, rarity: 'common', value: 1, boldness: 0.6, stay: 6, seeds: [1, 0.4, 0.1, 0.1, 0.2], ui: ['#8a6a4a', '#c9b79a'], note: 'Bold, chatty, everywhere. The first to find a new feeder.' },
  { id: 'junco', name: 'Dark-eyed Junco', latin: 'Junco hyemalis', lengthCm: 15, rarity: 'common', value: 1.2, boldness: 0.45, stay: 5, seeds: [0.9, 0.5, 0.3, 0.1, 0.2], ui: ['#5d6066', '#e8e2d6'], note: 'Slate grey with a pink bill; flashes white tail edges as it flies.' },
  { id: 'house-finch', name: 'House Finch', latin: 'Haemorhous mexicanus', lengthCm: 14, rarity: 'common', value: 1.3, boldness: 0.5, stay: 5, seeds: [0.8, 0.6, 0.5, 0, 0.2], ui: ['#b3403a', '#a08a72'], note: 'The male wears a raspberry head and breast.' },
  { id: 'chickadee', name: 'Black-capped Chickadee', latin: 'Poecile atricapillus', lengthCm: 13, rarity: 'common', value: 1.5, boldness: 0.85, stay: 4, seeds: [0.4, 1, 0.2, 0.4, 0.3], ui: ['#2b2a28', '#efe9dc'], note: 'The classic hand-feeder: grabs one seed and goes.' },
  { id: 'titmouse', name: 'Tufted Titmouse', latin: 'Baeolophus bicolor', lengthCm: 15, rarity: 'uncommon', value: 2.5, boldness: 0.65, stay: 4, seeds: [0.1, 0.8, 0.1, 0.3, 0.3], ui: ['#8d929a', '#d99a6c'], note: 'Grey crest, big black eyes, peach flanks.' },
  { id: 'nuthatch', name: 'White-breasted Nuthatch', latin: 'Sitta carolinensis', lengthCm: 14, rarity: 'uncommon', value: 3, boldness: 0.55, stay: 3, seeds: [0, 0.7, 0, 0.5, 0.3], ui: ['#5f7894', '#f2efe8'], note: 'Walks headfirst down trunks; a long chisel bill.' },
  { id: 'goldfinch', name: 'American Goldfinch', latin: 'Spinus tristis', lengthCm: 12, rarity: 'uncommon', value: 3.5, boldness: 0.5, stay: 6, seeds: [0.05, 0.2, 1, 0, 0.3], ui: ['#e8c21e', '#2a2722'], note: 'Lemon yellow with a black cap; lives on nyjer.' },
  { id: 'cardinal', name: 'Northern Cardinal', latin: 'Cardinalis cardinalis', lengthCm: 22, rarity: 'rare', value: 6, boldness: 0.25, stay: 5, seeds: [0.05, 0.6, 0, 0.1, 0.4], ui: ['#c4261e', '#2a1a18'], note: 'All red with a black mask. Shy: the steadiest hands only.' },
  { id: 'bluebird', name: 'Eastern Bluebird', latin: 'Sialia sialis', lengthCm: 18, rarity: 'rare', value: 7, boldness: 0.4, stay: 5, seeds: [0, 0, 0, 1, 0.3], ui: ['#3f6fb8', '#c4733c'], note: 'Sky blue back, rusty breast. Comes for mealworms.' },
  { id: 'yellow-warbler', name: 'Yellow Warbler', latin: 'Setophaga petechia', lengthCm: 12, rarity: 'rare', value: 8, boldness: 0.35, stay: 3, seeds: [0, 0, 0, 0.6, 0.3], ui: ['#f0cf2a', '#b8582c'], note: 'Bright yellow with red streaks on the breast. Never still.' },
  { id: 'painted-bunting', name: 'Painted Bunting', latin: 'Passerina ciris', lengthCm: 13, rarity: 'epic', value: 20, boldness: 0.3, stay: 4, seeds: [0, 0, 0, 0, 0.6], ui: ['#3a5fc8', '#d8342c'], note: 'Blue head, green back, red below. Hard to believe it is real.' },
  { id: 'great-tit', name: 'Great Tit', latin: 'Parus major', lengthCm: 14, rarity: 'legendary', value: 50, boldness: 0.6, stay: 5, seeds: [0, 0, 0, 0, 0.25], ui: ['#d9c23a', '#1f1e1c'], note: 'A vagrant from Europe. Nobody on Avian will believe you.' },
];

export function speciesById(id: string): Species {
  const s = SPECIES.find((x) => x.id === id);
  if (!s) throw new Error(`unknown species ${id}`);
  return s;
}
