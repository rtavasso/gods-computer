// The sanctuary's buildings (step 6, docs/universes/birds.md "Buildings";
// Riley's doc: habitats, exhibits and educational facilities raise avian
// awareness and the TAM, and some earn passively). The empty lot beside your
// house; one crew builds one at a time, paid for when work starts. Every
// number is PROVISIONAL; the doc's table follows this one.
import type { BuildingId, BuildingKind, PlaceId } from './contract.ts';
import type { ItemId } from './shop.ts';

export interface Building {
  id: BuildingId;
  name: string;
  /** How the pages say it in a sentence ('the pond'). */
  short: string;
  kind: BuildingKind;
  /** One sincere line. */
  blurb: string;
  /** What it does, one line (the sanctuary page shows it). */
  effect: string;
  price: number;
  /** Nights of work (an office day takes one more off). */
  buildDays: number;
  /** Bird people it adds to the market you can reach, once open. */
  tam: number;
  /** Dollars a night, once open. */
  income: number;
  /** What it needs first: any of these yard items, all of these buildings, or any habitat. */
  needs?: { items?: readonly ItemId[]; buildings?: readonly BuildingId[]; habitat?: boolean; text: string };
  /** A habitat is a place to stand. */
  place?: Exclude<PlaceId, 'yard'>;
}

export const BUILDINGS: readonly Building[] = [
  {
    id: 'cam', name: 'Public feeder cam', short: 'the feeder cam', kind: 'education',
    blurb: 'A camera on your yard feeder, streamed for anyone who wants to watch.',
    effect: '+6,000 bird people · $60 a night · your yard joins Perchance',
    price: 4000, buildDays: 1, tam: 6000, income: 60,
    needs: { items: ['tube', 'pinecone', 'house'], text: 'Needs a feeder in the yard to point it at' },
  },
  {
    id: 'meadow', name: 'Wildflower meadow', short: 'the meadow', kind: 'habitat',
    blurb: 'The back half of the lot, left to grow tall and seeded with natives.',
    effect: '+15,000 bird people · a new place to stand',
    price: 12000, buildDays: 2, tam: 15000, income: 0, place: 'meadow',
  },
  {
    id: 'hall', name: 'Hall of Birds', short: 'the Hall', kind: 'exhibit',
    blurb: 'An old barn, whitewashed inside, with your best photos on the walls.',
    effect: '+25,000 bird people · $300 a night',
    price: 25000, buildDays: 3, tam: 25000, income: 300,
  },
  {
    id: 'pond', name: 'Pond and reeds', short: 'the pond', kind: 'habitat',
    blurb: 'A wet corner of the lot, dug out and planted with reeds.',
    effect: '+25,000 bird people · a new place to stand',
    price: 40000, buildDays: 3, tam: 25000, income: 0, place: 'pond',
  },
  {
    id: 'shop', name: 'Gift shop', short: 'the gift shop', kind: 'exhibit',
    blurb: 'A counter by the Hall’s door: postcards, and plush of the birds you named.',
    effect: '+8,000 bird people · $450 a night',
    price: 30000, buildDays: 2, tam: 8000, income: 450,
    needs: { buildings: ['hall'], text: 'Needs the Hall of Birds' },
  },
  {
    id: 'woods', name: 'Woods trail', short: 'the woods', kind: 'habitat',
    blurb: 'A path cut through the old trees at the far end, with a bench halfway.',
    effect: '+35,000 bird people · a new place to stand',
    price: 110000, buildDays: 4, tam: 35000, income: 0, place: 'woods',
  },
  {
    id: 'center', name: 'Nature center', short: 'the nature center', kind: 'education',
    blurb: 'Two classrooms and a window wall onto the habitats. School groups on weekdays.',
    effect: '+100,000 bird people · $700 a night',
    price: 250000, buildDays: 5, tam: 100000, income: 700,
    needs: { habitat: true, text: 'Needs a habitat for the classes to walk out into' },
  },
  {
    id: 'banding', name: 'Banding station', short: 'the banding station', kind: 'education',
    blurb: 'A licensed bander, mist nets at dawn, and a band on every bird you know.',
    effect: '+60,000 bird people · $250 a night · leg bands',
    price: 500000, buildDays: 5, tam: 60000, income: 250,
    needs: { buildings: ['center'], text: 'Needs the nature center' },
  },
];

export function buildingById(id: BuildingId): Building {
  const b = BUILDINGS.find((x) => x.id === id);
  if (!b) throw new Error(`unknown building ${id}`);
  return b;
}

/** The habitat building that makes a place (null for the yard). */
export function habitatFor(place: PlaceId): Building | null {
  return BUILDINGS.find((b) => b.place === place) ?? null;
}

/** Bands' colours (a Mark 'band' carries the first one's index). */
export const BAND_COLOURS = ['red', 'green', 'blue', 'yellow', 'white', 'orange'] as const;
