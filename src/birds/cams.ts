// Perchance's public feeder cams (step 6, docs/universes/birds.md
// "Perchance"; Riley's doc: bets are about birds, for example which species
// turns up at a public feeder cam today, so field knowledge gives an edge).
// Each cam has a feeder, a seed it's stocked with (changed now and then), and
// a setting: which places' birds live around it. The crowd that sets the odds
// knows which birds live around a library or a trail, and how common each is
// in general; it doesn't read the stock or the season. Every number
// PROVISIONAL; every place is invented.
import type { SeedId } from './species.ts';
import type { PlaceId } from './contract.ts';

export interface CamDef {
  id: string;
  name: string;
  /** The feeder and where it is (the stock is shown on its own line). */
  feeder: string;
  /** What it's stocked with: the usual first, then what the volunteers sometimes switch to. */
  stock: readonly SeedId[];
  /** Its setting: how much each place's birds come by (× a species' own weight there). */
  setting: Readonly<Partial<Record<PlaceId, number>>>;
  /** For the generated picture of its view. */
  imageSeed: number;
}

export const CAMS: readonly CamDef[] = [
  { id: 'library', name: 'Millbrook Library', feeder: 'Tube feeder by the reading-room window', stock: ['nyjer', 'millet', 'sunflower'], setting: { yard: 1, meadow: 0.4 }, imageSeed: 11 },
  { id: 'harbor', name: 'Harbor Park', feeder: 'Platform feeder by the water', stock: ['millet', 'sunflower', 'mealworm'], setting: { pond: 1, yard: 0.5 }, imageSeed: 23 },
  { id: 'diner', name: 'Elm Street Diner', feeder: 'Hopper behind the kitchen', stock: ['sunflower', 'millet', 'golden'], setting: { yard: 1.2 }, imageSeed: 37 },
  { id: 'ridge', name: 'Ridge Trail', feeder: 'Dish at the trailhead', stock: ['mealworm', 'sunflower', 'nyjer'], setting: { woods: 1, meadow: 0.6 }, imageSeed: 41 },
];

/** Your own yard, once you build the public feeder cam: on Perchance, but you can't bet on it. */
export const MY_CAM: CamDef = { id: 'mine', name: 'Your yard', feeder: 'Your feeder, by the fence', stock: ['sunflower'], setting: { yard: 1 }, imageSeed: 53 };

/** A cam's weather today: its words, and how busy it keeps the feeder (the crowd doesn't price it). */
export const WEATHER: readonly { text: string; rate: number }[] = [
  { text: 'Clear, cold', rate: 1.1 },
  { text: 'Overcast', rate: 1 },
  { text: 'Light rain', rate: 0.75 },
  { text: 'Windy', rate: 0.8 },
  { text: 'Bright and still', rate: 1.15 },
  { text: 'Fog lifting', rate: 0.9 },
];

export function camById(id: string): CamDef | undefined {
  return id === MY_CAM.id ? MY_CAM : CAMS.find((c) => c.id === id);
}
