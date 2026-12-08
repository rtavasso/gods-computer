// Gear, yard and cameras (docs/universes/birds.md "Shop"). Seeds are in
// seeds.ts. Every number PROVISIONAL.

export type ItemId =
  | 'gloves' | 'stabilizer' | 'silent' | 'tube' | 'brace' | 'burst'
  | 'lens' | 'pinecone' | 'bath' | 'motioncam' | 'house' | 'fastshutter';

export interface Item {
  id: ItemId;
  name: string;
  blurb: string;
  kind: 'gear' | 'yard' | 'camera';
  price: number;
  /** Arrival multiplier added while owned (yard items). */
  arrivals?: number;
  /** Species whose weight this item adds to (yard items), and how much (× that species' rarity weight). */
  favours?: readonly string[];
  favourBonus?: number;
  /** Needs one of these first. */
  needsAny?: readonly ItemId[];
  needsText?: string;
}

export const ITEMS: readonly Item[] = [
  { id: 'gloves', name: 'Fingerless gloves', blurb: 'Warm fingers shake less. Drift −20%.', kind: 'gear', price: 60 },
  { id: 'stabilizer', name: 'Phone grip stabilizer', blurb: 'Raise and shoot sooner: shake and settle halved.', kind: 'camera', price: 140 },
  { id: 'silent', name: 'Silent shutter', blurb: 'The click no longer startles a bird on your hand.', kind: 'camera', price: 180 },
  { id: 'tube', name: 'Tube feeder', blurb: 'More birds in the yard (+25%), a perch, and finches love it.', kind: 'yard', price: 260, arrivals: 0.25, favours: ['house-finch', 'goldfinch', 'chickadee'], favourBonus: 0.15 },
  { id: 'brace', name: 'Wrist brace', blurb: 'Drift −20% more, and your arm tires 30% slower.', kind: 'gear', price: 450 },
  { id: 'burst', name: 'Burst mode', blurb: 'Hold the shutter: six frames a second.', kind: 'camera', price: 600 },
  { id: 'lens', name: 'Clip-on zoom lens', blurb: 'Zoom to 5× and stay sharp.', kind: 'camera', price: 900 },
  { id: 'pinecone', name: 'Pinecone feeder', blurb: 'Peanut butter and seed (+25%). Chickadees, titmice, nuthatches.', kind: 'yard', price: 1000, arrivals: 0.25, favours: ['chickadee', 'titmouse', 'nuthatch'], favourBonus: 0.2 },
  { id: 'bath', name: 'Bird bath', blurb: 'Water brings birds that never eat seed (+15%). Bluebirds, warblers.', kind: 'yard', price: 1600, arrivals: 0.15, favours: ['bluebird', 'yellow-warbler'], favourBonus: 0.12 },
  { id: 'motioncam', name: 'Motion capture camera', blurb: 'Photographs birds at your feeders while you’re away, and while you’re here.', kind: 'camera', price: 3000, needsAny: ['tube', 'pinecone', 'house'], needsText: 'Needs a feeder or the bird house to watch' },
  { id: 'house', name: 'Platform bird house', blurb: 'A big perch with a seed tray (+25%). Rarer birds linger: +20% to rare and up.', kind: 'yard', price: 5000, arrivals: 0.25 },
  { id: 'fastshutter', name: 'Fast shutter', blurb: 'Birds in flight come out sharp.', kind: 'camera', price: 6000 },
];

export function itemById(id: string): Item | undefined {
  return ITEMS.find((i) => i.id === id);
}

/** The bird house's lift to rare and rarer birds. */
export const HOUSE_RARE_BONUS = 0.2;
