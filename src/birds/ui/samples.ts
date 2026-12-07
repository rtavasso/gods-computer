// Sample paper models for the dev page and tests: a first morning, a later
// morning with news, an evening with a bird ready for a name, a full journal,
// the yard with hints. The real words come from the sim; these are stand-ins
// written in the same voice.
import type { JournalBird, PaperModel } from '../contract.ts';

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
};
