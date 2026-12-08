// Sample paper models for the dev page and tests: a first morning, a later
// morning with news, an evening with a bird ready for a name, a full journal,
// the yard with hints. The real words come from the sim; these are stand-ins
// written in the same voice.
import type { BuildingId, BuildingView, JournalBird, PaperModel, SanctuaryPage } from '../contract.ts';
import { buildingInSentence } from './copy.ts';

export const JOURNAL: JournalBird[] = [
  {
    indivId: 'i3', speciesId: 'chickadee', name: 'Pip', label: 'Pip', bond: 'named',
    marks: ['a bright white cheek', 'one feather out of place on the crown'],
    prefs: { seed: 'sunflower', hour: 'early', quirk: 'Takes one seed, flies to the lilac, comes back for another.' },
    lastSeen: 'today', trustWord: 'lands straight away, no circling', photoId: 'p-pip', migrating: false, fading: false,
  },
  {
    indivId: 'i7', speciesId: 'junco', name: null, label: 'the junco with the notched tail', bond: 'familiar',
    marks: ['a notch in the tail', 'paler than the others'],
    prefs: { seed: 'millet', hour: null, quirk: null },
    lastSeen: 'today', trustWord: 'circles once, then comes down', photoId: 'p-junco', migrating: false, fading: false,
  },
  {
    indivId: 'i9', speciesId: 'titmouse', name: null, label: 'the paler titmouse', bond: 'familiar',
    marks: ['paler than the others', 'crest always raised'],
    prefs: { seed: null, hour: 'midday', quirk: null },
    lastSeen: 'today', trustWord: 'watches from the branch for a long time first', photoId: null, migrating: false, fading: false,
  },
  {
    indivId: 'i2', speciesId: 'house-finch', name: 'Mabel', label: 'Mabel', bond: 'named',
    marks: ['a raspberry wash that stops at the throat', 'ruffled at the shoulder'],
    prefs: { seed: 'millet', hour: 'late', quirk: 'Sings a little before landing.' },
    lastSeen: '5 days ago', trustWord: 'used to land straight away', photoId: 'p-mabel', migrating: false, fading: true,
  },
  {
    indivId: 'i5', speciesId: 'bluebird', name: 'Juniper', label: 'Juniper', bond: 'named',
    marks: ['a band on the left leg', 'a short tail'],
    prefs: { seed: 'mealworm', hour: 'early', quirk: 'Hovers before landing.' },
    lastSeen: '12 days ago', trustWord: 'lands straight away', photoId: 'p-juniper', migrating: true, fading: false,
  },
  {
    indivId: 'i11', speciesId: 'house-sparrow', name: null, label: 'the sparrow with the scruffy chest', bond: 'familiar',
    marks: ['scruffy, mid-moult'],
    prefs: { seed: null, hour: null, quirk: null },
    lastSeen: 'yesterday', trustWord: 'comes when the others do', photoId: null, migrating: false, fading: false,
  },
  {
    indivId: 'i4', speciesId: 'goldfinch', name: 'Sunny', label: 'Sunny', bond: 'named',
    marks: ['a little larger than the others'],
    prefs: { seed: 'nyjer', hour: 'midday', quirk: null },
    lastSeen: 'yesterday', trustWord: 'lands after a single pass', photoId: 'p-sunny', migrating: false, fading: false,
  },
  {
    indivId: 'i12', speciesId: 'nuthatch', name: null, label: 'the nuthatch with the dark cap', bond: 'familiar',
    marks: ['a darker cap than most'],
    prefs: { seed: null, hour: null, quirk: null },
    lastSeen: '6 days ago', trustWord: 'never stays long', photoId: null, migrating: false, fading: true,
  },
];

/** What each sample photo shows, for the stand-in images. */
export const PHOTOS: Record<string, string> = {
  'p-pip': 'chickadee',
  'p-junco': 'junco',
  'p-mabel': 'house-finch',
  'p-juniper': 'bluebird',
  'p-sunny': 'goldfinch',
};

const base = (n: number, phase: PaperModel['day']['phase']): PaperModel => ({
  rev: 1,
  day: { n, phase, light: 0.5, timeLeft: 420 },
  morning: null,
  evening: null,
  naming: null,
  journal: [],
  nameplate: null,
  hints: [],
});

export function firstMorning(): PaperModel {
  return {
    ...base(1, 'morning'),
    morning: {
      day: 1,
      lines: [
        'The alarm went off twice before I got up.',
        'Coffee on the back step. The yard was loud with sparrows, and for once I didn’t mind the noise.',
        'Bought a bag of millet yesterday. It feels a little silly. I’m going to try anyway.',
      ],
      meds: 'Lexapro with coffee.',
      overnight: null,
      visitors: [],
      offers: 0,
    },
  };
}

export function laterMorning(): PaperModel {
  return {
    ...base(6, 'morning'),
    journal: JOURNAL,
    morning: {
      day: 6,
      lines: [
        'Slept through the night for once.',
        'Thought about Pip before I thought about anything else.',
        'The junco with the notched tail was on the fence when I opened the blinds, as if it had been waiting.',
        'Not a bad way to start a day.',
      ],
      meds: 'Lexapro with coffee.',
      overnight: { followers: 184, likes: 1260, posts: 3 },
      visitors: ['the junco with the notched tail', 'Pip', 'two house sparrows'],
      offers: 2,
    },
  };
}

export function evening(): PaperModel {
  return {
    ...base(6, 'evening'),
    journal: JOURNAL,
    evening: {
      day: 6,
      fed: [
        { indivId: 'i3', speciesId: 'chickadee', label: 'Pip', firstTime: false },
        { indivId: 'i7', speciesId: 'junco', label: 'the junco with the notched tail', firstTime: false },
        { indivId: 'i9', speciesId: 'titmouse', label: 'the paler titmouse', firstTime: true },
        { indivId: 'x1', speciesId: 'house-finch', label: 'a house finch', firstTime: false },
      ],
      seen: 6,
      photos: 14,
      posted: 3,
      lines: [
        'Pip took two seeds and stayed to eat the second one right there in my hand.',
        'The titmouse came all the way down for the first time. I forgot to breathe.',
        'Tired, but the good kind.',
      ],
    },
    naming: { indivId: 'i7', speciesId: 'junco', marks: ['a notch in the tail', 'paler than the others'], feedings: 3, suggested: ['Smudge', 'Pepper', 'Juniper', 'Notch', 'Slate'] },
  };
}

export function quietEvening(): PaperModel {
  return {
    ...base(2, 'evening'),
    evening: { day: 2, fed: [], seen: 3, photos: 0, posted: 0, lines: ['Stood out there for an hour. Nobody came close.', 'Maybe tomorrow.'] },
  };
}

export function journal(): PaperModel {
  return { ...evening(), day: { n: 6, phase: 'yard', light: 0.6, timeLeft: 300 }, evening: null };
}

export function emptyJournal(): PaperModel {
  return { ...base(1, 'yard') };
}

export function yardHints(): PaperModel {
  return {
    ...base(1, 'yard'),
    hints: ['Move the mouse against the drift to keep your hand still', 'Hold Space to raise the phone. Slowly.'],
  };
}

export function yardNaming(): PaperModel {
  return { ...journal(), hints: [] };
}

export function yardDusk(): PaperModel {
  return { ...base(4, 'yard'), day: { n: 4, phase: 'yard', light: 0.95, timeLeft: 30 } };
}

// ------------------------------------------------------------------ step 6: places, the sanctuary, office days

/** The buildings as the sim will describe them (stand-in words; the sim's table is the source). */
const BUILDINGS: Record<BuildingId, Omit<BuildingView, 'state' | 'daysLeft' | 'lockedReason' | 'affordable'>> = {
  cam: {
    id: 'cam', name: 'Public feeder cam', kind: 'education', price: 4000, buildDays: 1, income: 60, tam: 6000,
    blurb: 'A camera on the tube feeder, streaming to anyone who wants to watch.',
    effect: '+6,000 bird people · $60 a night · the yard joins Perchance',
  },
  meadow: {
    id: 'meadow', name: 'Wildflower meadow', kind: 'habitat', price: 12000, buildDays: 2, income: 0, tam: 15000,
    blurb: 'The back of the lot, left to grow tall and sown with wildflowers.',
    effect: '+15,000 bird people · a new place to stand',
  },
  hall: {
    id: 'hall', name: 'Hall of Birds', kind: 'exhibit', price: 22000, buildDays: 3, income: 300, tam: 25000,
    blurb: 'A long room with my best photos on its walls.',
    effect: '+25,000 bird people · $300 a night',
  },
  shop: {
    id: 'shop', name: 'Gift shop', kind: 'exhibit', price: 18000, buildDays: 2, income: 450, tam: 8000,
    blurb: 'Plush of the birds I’ve named, at a markup they would find upsetting.',
    effect: '+8,000 bird people · $450 a night',
  },
  pond: {
    id: 'pond', name: 'Pond and reeds', kind: 'habitat', price: 30000, buildDays: 3, income: 0, tam: 25000,
    blurb: 'A wet corner of the lot, dug out and planted with reeds.',
    effect: '+25,000 bird people · a new place to stand',
  },
  woods: {
    id: 'woods', name: 'Woods trail', kind: 'habitat', price: 55000, buildDays: 4, income: 0, tam: 35000,
    blurb: 'A path through the old trees at the back, kept quiet.',
    effect: '+35,000 bird people · a new place to stand',
  },
  center: {
    id: 'center', name: 'Nature center', kind: 'education', price: 90000, buildDays: 5, income: 700, tam: 100000,
    blurb: 'Classrooms, a window onto the feeders, school groups on weekdays.',
    effect: '+100,000 bird people · $700 a night',
  },
  banding: {
    id: 'banding', name: 'Banding station', kind: 'education', price: 140000, buildDays: 5, income: 250, tam: 60000,
    blurb: 'Mist nets at dawn and a licensed bander. Every bird I know gets a band.',
    effect: '+60,000 bird people · $250 a night · leg bands',
  },
};

const ORDER: BuildingId[] = ['cam', 'meadow', 'hall', 'shop', 'pond', 'woods', 'center', 'banding'];
const NEEDS: Partial<Record<BuildingId, { on: BuildingId[]; why: string }>> = {
  shop: { on: ['hall'], why: 'Needs the Hall of Birds.' },
  center: { on: ['meadow', 'pond', 'woods'], why: 'Needs a habitat first.' },
  banding: { on: ['center'], why: 'Needs the nature center.' },
};

/**
 * A sanctuary page from what's open and what's going up, worked out the way
 * the sim will: the market is the base plus every open building, one crew,
 * locks from what each needs.
 */
export function sanctuaryPage(o: {
  money: number;
  followers: number;
  open: BuildingId[];
  building?: { id: BuildingId; daysLeft: number } | null;
  feeder?: boolean;
  note?: string;
}): SanctuaryPage {
  const baseTam = 15000;
  const isOpen = (id: BuildingId): boolean => o.open.includes(id);
  const buildings: BuildingView[] = ORDER.map((id) => {
    const b = BUILDINGS[id];
    const need = NEEDS[id];
    const locked = (need && !need.on.some(isOpen)) || (id === 'cam' && o.feeder === false);
    const going = o.building?.id === id;
    const state: BuildingView['state'] = isOpen(id) ? 'open' : going ? 'building' : locked ? 'locked' : 'plan';
    const crew = o.building && !going ? `The crew is on ${buildingInSentence(BUILDINGS[o.building.id].name)}.` : null;
    return {
      ...b,
      state,
      daysLeft: going ? o.building!.daysLeft : 0,
      lockedReason: state === 'locked' ? (id === 'cam' ? 'Needs a feeder in the yard.' : need!.why) : state === 'plan' ? crew : null,
      affordable: o.money >= b.price,
    };
  });
  const tam = baseTam + buildings.filter((b) => b.state === 'open').reduce((t, b) => t + b.tam, 0);
  const income = buildings.filter((b) => b.state === 'open').reduce((t, b) => t + b.income, 0);
  return {
    money: o.money,
    followers: o.followers,
    tam,
    baseTam,
    income,
    buildings,
    building: o.building?.id ?? null,
    note: o.note ?? (o.followers / tam > 0.8 ? 'I’ve reached most of the bird people around here.' : 'The lot next door was going to be a parking lot.'),
  };
}

/** What the sim does with a build: the money goes, the crew starts, the rest wait for the crew. */
export function applyBuild(p: SanctuaryPage, id: BuildingId): SanctuaryPage {
  const b = p.buildings.find((x) => x.id === id);
  if (!b || b.state !== 'plan' || b.lockedReason || p.money < b.price) return p;
  const open = p.buildings.filter((x) => x.state === 'open').map((x) => x.id);
  return sanctuaryPage({ money: p.money - b.price, followers: p.followers, open, building: { id, daysLeft: b.buildDays }, note: 'Ground broken. The crew starts in the morning.' });
}

export const SANCTUARY = {
  /** Nothing built yet: every plan, not much money. */
  start: (): SanctuaryPage => sanctuaryPage({ money: 1850, followers: 11240, open: [], note: 'The lot next door has been empty for years. It could be something.' }),
  /** The crew is free and there's money: something can be started. */
  free: (): SanctuaryPage => sanctuaryPage({ money: 40210, followers: 26480, open: ['cam', 'meadow'] }),
  /** The pond is going up; nothing else can start until it's done. */
  busy: (): SanctuaryPage => sanctuaryPage({ money: 10210, followers: 31900, open: ['cam', 'meadow'], building: { id: 'pond', daysLeft: 2 } }),
  /** Late: nearly everything open. */
  late: (): SanctuaryPage =>
    sanctuaryPage({ money: 162400, followers: 151200, open: ['cam', 'meadow', 'hall', 'shop', 'pond', 'woods', 'center'], building: { id: 'banding', daysLeft: 4 } }),
};

/** The journal once there's a sanctuary: some birds live in the habitats now, and the banding station has banded a few. */
export const JOURNAL6: JournalBird[] = JOURNAL.map((b) => {
  const home: Record<string, string> = { i2: 'The meadow', i4: 'The meadow', i9: 'The pond' };
  const band: Record<string, string> = { i3: 'Band 2851-03417, green over white', i7: 'Band 2851-03422, red over blue', i2: 'Band 2851-03430, yellow' };
  return { ...b, home: home[b.indivId] ?? 'The yard', band: band[b.indivId] ?? null };
});

export function whereMorning(): PaperModel {
  return {
    ...base(24, 'morning'),
    journal: JOURNAL6,
    sanctuary: SANCTUARY.busy(),
    morning: {
      day: 24,
      lines: [
        'Up before the alarm.',
        'The meadow is finished. I walked out into it in my socks and the grass was wet and taller than I expected.',
        'Mabel was already there, on a seed head, like she’d always lived in it.',
      ],
      meds: 'Lexapro with coffee.',
      overnight: { followers: 412, likes: 3880, posts: 3 },
      visitors: [],
      offers: 1,
      income: 1060,
      bets: { won: 2, lost: 1, net: 85 },
      opened: ['The meadow is finished.'],
      where: [
        { where: 'meadow', label: 'The meadow', note: 'Mabel and Sunny live here now', open: true },
        { where: 'office', label: 'The office', note: 'Puts a day into the pond, and about $790', open: true },
        { where: 'pond', label: 'The pond', note: 'Still going up: two days left', open: false },
        { where: 'yard', label: 'The yard', note: 'Pip and the junco were at the feeder at first light', open: true },
      ],
    },
  };
}

export function officeEvening(): PaperModel {
  return {
    ...base(24, 'evening'),
    journal: JOURNAL6,
    sanctuary: SANCTUARY.busy(),
    evening: {
      day: 24,
      where: 'office',
      fed: [],
      seen: 0,
      photos: 0,
      posted: 0,
      lines: ['Came home after dark. The feeder was empty and I didn’t fill it.', 'I should go out tomorrow.'],
      office: {
        income: 790,
        buildDays: 1,
        lines: ['Signed for the reeds and the liner.', 'A grant form, nine pages, for the pond.'],
      },
    },
  };
}

export function pondEvening(): PaperModel {
  const e = evening();
  return { ...e, journal: JOURNAL6, sanctuary: SANCTUARY.late(), evening: { ...e.evening!, where: 'pond', office: null } };
}

export function sanctuary(): PaperModel {
  return { ...base(24, 'yard'), journal: JOURNAL6, sanctuary: SANCTUARY.free() };
}

export function sanctuaryStart(): PaperModel {
  return { ...base(14, 'yard'), journal: JOURNAL, sanctuary: SANCTUARY.start() };
}

export function sanctuaryBusy(): PaperModel {
  return { ...base(25, 'yard'), journal: JOURNAL6, sanctuary: SANCTUARY.busy() };
}

export function sanctuaryLate(): PaperModel {
  return { ...base(61, 'yard'), journal: JOURNAL6, sanctuary: SANCTUARY.late() };
}

export function journal6(): PaperModel {
  return { ...journal(), journal: JOURNAL6, sanctuary: SANCTUARY.busy() };
}

export const SAMPLES: Record<string, () => PaperModel> = {
  'first-morning': firstMorning,
  'later-morning': laterMorning,
  evening,
  'quiet-evening': quietEvening,
  journal,
  'empty-journal': emptyJournal,
  'yard-hints': yardHints,
  'yard-naming': yardNaming,
  'yard-dusk': yardDusk,
  'where-morning': whereMorning,
  'office-evening': officeEvening,
  'pond-evening': pondEvening,
  sanctuary,
  'sanctuary-start': sanctuaryStart,
  'sanctuary-busy': sanctuaryBusy,
  'sanctuary-late': sanctuaryLate,
  'journal-6': journal6,
};
