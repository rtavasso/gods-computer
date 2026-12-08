// Perchance models for the dev page, the tests and review screenshots: the
// day it's installed, a busy morning with bets riding, a player down to their
// last few dollars, and the evening after everything settled. The cams are
// the ones in src/birds/cams.ts (copied here, so a sample doesn't move when
// the sim's numbers do). Odds are the crowd's: by how common a bird is, never
// by what the cam is stocked with.

import type { BetView, CamView, MarketView, OutcomeView, PerchanceModel } from '../contract.ts';
import type { SeedId } from '../species.ts';
import { birdName } from './words.ts';

/** A cam as the app reads it: what it earns you, when it's yours (not in the contract yet). */
type SampleCam = CamView & { earns?: number };

const HOUR = 3600;
/** Yard seconds left on the First visitor markets in the early sample (they all open at dawn). */
const FIRST_LEFT = 48;

function first(camId: string, day: number, picks: readonly [string, number][], state: MarketView['state'], closesIn: number, result: string | null = null): MarketView {
  const outcomes: OutcomeView[] = picks.map(([id, odds]) => ({ id, label: birdName(id), odds }));
  return { id: `${camId}-d${day}-first`, camId, kind: 'first', title: 'First visitor', state, closesIn: state === 'open' ? closesIn : 0, outcomes, result };
}

function shows(camId: string, day: number, species: string, yes: number, no: number, state: MarketView['state'], closesIn: number, result: string | null = null): MarketView {
  return {
    id: `${camId}-d${day}-${species}`,
    camId,
    kind: 'shows',
    title: `Will a ${birdName(species)} show by dusk?`,
    state,
    closesIn: state === 'open' ? closesIn : 0,
    outcomes: [
      { id: 'yes', label: 'Yes', odds: yes },
      { id: 'no', label: 'No', odds: no },
    ],
    result,
  };
}

interface CamSpec {
  id: string;
  name: string;
  feeder: string;
  seed: SeedId;
  weather: string;
  mine?: boolean;
  now: string | null;
  visitors: string[];
  history: string[];
  markets: MarketView[];
  imageSeed: number;
  earns?: number;
}

function cam(s: CamSpec): SampleCam {
  const c: SampleCam = {
    id: s.id,
    name: s.name,
    feeder: s.feeder,
    seed: s.seed,
    weather: s.weather,
    mine: s.mine ?? false,
    now: s.now,
    visitors: s.visitors,
    history: s.history,
    markets: s.markets,
    imageSeed: s.imageSeed,
  };
  if (s.earns !== undefined) c.earns = s.earns;
  return c;
}

// The crowd's prices for a first visitor: how common a bird is, nothing else.
const YARD_FIRST: [string, number][] = [
  ['house-sparrow', 2.4],
  ['junco', 3.6],
  ['chickadee', 4.4],
  ['house-finch', 5.5],
  ['goldfinch', 9.0],
  ['other', 6.5],
];
const POND_FIRST: [string, number][] = [
  ['red-winged-blackbird', 2.2],
  ['song-sparrow', 3.4],
  ['house-sparrow', 4.8],
  ['common-yellowthroat', 14],
  ['other', 5.0],
];
const DINER_FIRST: [string, number][] = [
  ['house-sparrow', 1.9],
  ['house-finch', 4.2],
  ['junco', 4.6],
  ['cardinal', 16],
  ['other', 5.5],
];
const TRAIL_FIRST: [string, number][] = [
  ['chickadee', 2.6],
  ['nuthatch', 4.8],
  ['downy-woodpecker', 5.2],
  ['canada-jay', 22],
  ['other', 4.4],
];

function cams(day: number, phase: 'early' | 'morning' | 'evening', withMine: boolean): SampleCam[] {
  const early = phase === 'early';
  const evening = phase === 'evening';
  const firstState = (settledBy: boolean): MarketView['state'] => (early ? 'open' : evening || settledBy ? 'settled' : 'closed');
  // Yard seconds: First visitor closes 60 s after dawn, Will-it-show at 300 s.
  const showLeft = early ? 288 : 151;
  const out: SampleCam[] = [
    cam({
      id: 'library',
      name: 'Millbrook Library',
      feeder: 'Tube feeder by the reading-room window',
      seed: 'nyjer',
      weather: 'Clear, cold',
      now: early ? null : evening ? null : 'goldfinch',
      visitors: early ? [] : evening ? ['goldfinch', 'goldfinch', 'house-finch', 'chickadee', 'goldfinch', 'junco'] : ['goldfinch', 'goldfinch', 'house-finch'],
      history: ['house-finch', 'goldfinch', 'goldfinch', 'house-sparrow', 'goldfinch', 'junco', 'goldfinch'],
      markets: [
        first('library', day, YARD_FIRST, firstState(true), FIRST_LEFT, early ? null : 'goldfinch'),
        shows('library', day, 'cardinal', 5.2, 1.12, evening ? 'settled' : 'open', showLeft, evening ? 'no' : null),
      ],
      imageSeed: 11,
    }),
    cam({
      id: 'harbor',
      name: 'Harbor Park',
      feeder: 'Platform feeder by the water',
      seed: 'mealworm',
      weather: 'Fog lifting',
      now: early || evening ? null : 'common-yellowthroat',
      visitors: early ? [] : evening ? ['common-yellowthroat', 'red-winged-blackbird', 'song-sparrow', 'red-winged-blackbird'] : ['common-yellowthroat'],
      history: ['red-winged-blackbird', 'song-sparrow', 'red-winged-blackbird', 'red-winged-blackbird', 'song-sparrow'],
      markets: [
        first('harbor', day, POND_FIRST, firstState(true), FIRST_LEFT, early ? null : 'common-yellowthroat'),
        shows('harbor', day, 'bluebird', 7.5, 1.06, evening ? 'settled' : 'open', showLeft, evening ? 'no' : null),
      ],
      imageSeed: 23,
    }),
    cam({
      id: 'diner',
      name: 'Elm Street Diner',
      feeder: 'Hopper behind the kitchen',
      seed: 'sunflower',
      weather: 'Overcast',
      now: early || evening ? null : 'house-sparrow',
      visitors: early ? [] : evening ? ['house-sparrow', 'house-sparrow', 'cardinal', 'house-finch'] : ['house-sparrow', 'house-sparrow'],
      history: ['house-sparrow', 'house-sparrow', 'cardinal', 'house-sparrow', 'house-finch', 'house-sparrow', 'house-sparrow'],
      markets: [
        first('diner', day, DINER_FIRST, firstState(true), FIRST_LEFT, early ? null : 'house-sparrow'),
        shows('diner', day, 'cardinal', 3.1, 1.38, evening ? 'settled' : 'open', showLeft, evening ? 'yes' : null),
      ],
      imageSeed: 37,
    }),
    cam({
      id: 'ridge',
      name: 'Ridge Trail',
      feeder: 'Dish at the trailhead',
      seed: 'mealworm',
      weather: 'Light rain',
      now: null,
      visitors: early ? [] : evening ? ['canada-jay', 'chickadee', 'downy-woodpecker'] : [],
      history: ['chickadee', 'canada-jay', 'nuthatch', 'chickadee', 'downy-woodpecker', 'chickadee'],
      markets: [
        first('ridge', day, TRAIL_FIRST, firstState(false), FIRST_LEFT, evening ? 'canada-jay' : null),
        shows('ridge', day, 'canada-jay', 6.0, 1.09, evening ? 'settled' : 'open', showLeft, evening ? 'yes' : null),
      ],
      imageSeed: 41,
    }),
  ];
  if (withMine) {
    out.push(
      cam({
        id: 'mine',
        name: 'Your yard',
        feeder: 'Your feeder, by the fence',
        seed: 'sunflower',
        weather: 'Clear, cold',
        mine: true,
        now: early || evening ? null : 'chickadee',
        visitors: early ? [] : ['chickadee', 'titmouse', 'chickadee'],
        history: ['chickadee', 'titmouse', 'chickadee', 'junco'],
        markets: [
          first('mine', day, YARD_FIRST, firstState(true), FIRST_LEFT, early ? null : 'chickadee'),
          shows('mine', day, 'cardinal', 5.8, 1.1, evening ? 'settled' : 'open', showLeft, evening ? 'no' : null),
        ],
        imageSeed: 53,
        earns: evening ? 64 : 38,
      }),
    );
  }
  return out;
}

function bet(id: string, m: MarketView, camName: string, pick: string, stake: number, state: BetView['state'], day: number): BetView {
  const o = m.outcomes.find((x) => x.id === pick) as OutcomeView;
  return {
    id,
    marketId: m.id,
    camName,
    title: m.title,
    pick,
    pickLabel: o.label,
    stake,
    odds: o.odds,
    state,
    payout: state === 'won' ? Math.round(stake * o.odds) : 0,
    day,
  };
}

function marketOf(cs: readonly CamView[], camId: string, i: number): MarketView {
  return (cs.find((c) => c.id === camId) as CamView).markets[i] as MarketView;
}

/** The stake chips for an amount of money: 10, 25, 100 and 500 that you can afford, and all you have. */
export function stakesFor(money: number): number[] {
  const m = Math.floor(money);
  const out = [10, 25, 100, 500].filter((v) => v <= m);
  if (m > 0 && !out.includes(m)) out.push(m);
  return out;
}

export const PERCHANCE_SAMPLES = ['fresh', 'live', 'broke', 'evening', 'uninstalled'] as const;
export type PerchanceSampleName = (typeof PERCHANCE_SAMPLES)[number];

/** A Perchance model for the dev page and tests (a fresh copy each call). */
export function perchanceSample(name: PerchanceSampleName): PerchanceModel {
  switch (name) {
    case 'fresh': {
      // The morning it's installed: every market open, nothing staked yet.
      return {
        rev: 1, installed: true, money: 520, day: 6, timeOfDay: 6 * HOUR + 52 * 60, live: true,
        cams: cams(6, 'early', false), bets: [], staked: 0, returned: 0, stakes: stakesFor(520), unread: 0,
      };
    }
    case 'live': {
      // A busy morning: the library's first visitor was the goldfinch (stocked with nyjer, priced at 9.0).
      const cs = cams(9, 'morning', true);
      const bets: BetView[] = [
        bet('b9-3', marketOf(cs, 'ridge', 0), 'Ridge Trail', 'canada-jay', 25, 'open', 9),
        bet('b9-2', marketOf(cs, 'harbor', 1), 'Harbor Park', 'no', 100, 'open', 9),
        bet('b9-1', marketOf(cs, 'library', 0), 'Millbrook Library', 'goldfinch', 25, 'won', 9),
        bet('b9-0', marketOf(cs, 'diner', 0), 'Elm Street Diner', 'cardinal', 10, 'lost', 9),
        { id: 'b8-1', marketId: 'library-d8-first', camName: 'Millbrook Library', title: 'First visitor', pick: 'junco', pickLabel: 'Dark-eyed Junco', stake: 100, odds: 3.6, state: 'lost', payout: 0, day: 8 },
        { id: 'b8-0', marketId: 'diner-d8-first', camName: 'Elm Street Diner', title: 'First visitor', pick: 'house-sparrow', pickLabel: 'House Sparrow', stake: 50, odds: 1.9, state: 'won', payout: 95, day: 8 },
      ];
      return {
        rev: 7, installed: true, money: 1240, day: 9, timeOfDay: 9 * HOUR + 41 * 60, live: true,
        cams: cs, bets, staked: 310, returned: 320, stakes: stakesFor(1240), unread: 1,
      };
    }
    case 'broke': {
      // Down to fourteen dollars after a run of long shots.
      const cs = cams(12, 'morning', false);
      const bets: BetView[] = [
        bet('b12-1', marketOf(cs, 'ridge', 0), 'Ridge Trail', 'canada-jay', 100, 'open', 12),
        bet('b12-0', marketOf(cs, 'diner', 0), 'Elm Street Diner', 'cardinal', 500, 'lost', 12),
        { id: 'b11-2', marketId: 'harbor-d11-first', camName: 'Harbor Park', title: 'First visitor', pick: 'common-yellowthroat', pickLabel: 'Common Yellowthroat', stake: 500, odds: 14, state: 'lost', payout: 0, day: 11 },
        { id: 'b11-1', marketId: 'library-d11-cardinal', camName: 'Millbrook Library', title: 'Will a Northern Cardinal show by dusk?', pick: 'yes', pickLabel: 'Yes', stake: 500, odds: 5.2, state: 'lost', payout: 0, day: 11 },
        { id: 'b11-0', marketId: 'library-d11-first', camName: 'Millbrook Library', title: 'First visitor', pick: 'goldfinch', pickLabel: 'American Goldfinch', stake: 70, odds: 9, state: 'won', payout: 630, day: 11 },
      ];
      return {
        rev: 3, installed: true, money: 14, day: 12, timeOfDay: 10 * HOUR + 5 * 60, live: true,
        cams: cs, bets, staked: 2170, returned: 630, stakes: stakesFor(14), unread: 0,
      };
    }
    case 'evening': {
      // After dusk: every market settled, the cams back at dawn.
      const cs = cams(9, 'evening', true);
      const bets: BetView[] = [
        bet('b9-3', marketOf(cs, 'ridge', 0), 'Ridge Trail', 'canada-jay', 25, 'won', 9),
        bet('b9-2', marketOf(cs, 'harbor', 1), 'Harbor Park', 'no', 100, 'won', 9),
        bet('b9-1', marketOf(cs, 'library', 0), 'Millbrook Library', 'goldfinch', 25, 'won', 9),
        bet('b9-0', marketOf(cs, 'diner', 0), 'Elm Street Diner', 'cardinal', 10, 'lost', 9),
      ];
      return {
        rev: 12, installed: true, money: 1896, day: 9, timeOfDay: 19 * HOUR + 34 * 60, live: false,
        cams: cs, bets, staked: 310, returned: 976, stakes: stakesFor(1896), unread: 2,
      };
    }
    case 'uninstalled':
      return {
        rev: 0, installed: false, money: 210, day: 3, timeOfDay: 8 * HOUR, live: true,
        cams: [], bets: [], staked: 0, returned: 0, stakes: [], unread: 0,
      };
  }
}
