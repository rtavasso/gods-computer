// The five seeds (docs/universes/birds.md). Millet is free and never runs
// out; a paid seed is unlocked once (which comes with its first bag), then
// bought by the bag. Every number PROVISIONAL.
import { SEED_IDS, type SeedId } from './species.ts';
import { SEED_RATE } from './numbers.ts';

export interface Seed {
  id: SeedId;
  name: string;
  blurb: string;
  /** Arrival rate multiplier. */
  rate: number;
  /** 0 for millet (free). */
  unlock: number;
  bag: number;
  /** Portions in a bag; each landing on the hand eats one. */
  portions: number;
}

export const SEEDS: readonly Seed[] = [
  { id: 'millet', name: 'Millet mix', blurb: 'White and red millet. Sparrows, juncos, finches. Free, never runs out.', rate: SEED_RATE[0], unlock: 0, bag: 0, portions: 0 },
  { id: 'sunflower', name: 'Sunflower hearts', blurb: 'Shelled black-oil sunflower. Chickadees, titmice, nuthatches, cardinals.', rate: SEED_RATE[1], unlock: 35, bag: 12, portions: 25 },
  { id: 'nyjer', name: 'Nyjer', blurb: 'Tiny black thistle seed. Goldfinches can’t stay away.', rate: SEED_RATE[2], unlock: 300, bag: 35, portions: 25 },
  { id: 'mealworm', name: 'Mealworms', blurb: 'Dried mealworms. Bluebirds and warblers, birds that never eat seed.', rate: SEED_RATE[3], unlock: 1100, bag: 140, portions: 25 },
  { id: 'golden', name: 'Golden blend', blurb: 'Fruit, nuts and white millet. Painted buntings, and stranger things.', rate: SEED_RATE[4], unlock: 8000, bag: 700, portions: 25 },
];

export function seedById(id: SeedId): Seed {
  return SEEDS[SEED_IDS.indexOf(id)] as Seed;
}

export function seedIndex(id: SeedId): number {
  return SEED_IDS.indexOf(id);
}
