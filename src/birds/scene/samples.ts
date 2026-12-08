// Sample moments for screenshots, the e2e tests and the dev page
// (birds.html?sample=<id>&save=0): a fresh game moved by hand into a known
// state, then held still (the sim is paused; birds still breathe). Each
// sample is plain data on top of the sim's own state, so the scene draws it
// exactly as it would draw play.
import type { Bird, BirdsState, Photo } from '../sim/index.ts';
import { aimAt, palmPos } from '../sim/index.ts';
import * as simAll from '../sim/index.ts';
import { productSpot } from '../sim/places.ts';
import { PHONE_EYE } from '../numbers.ts';
import {
  BUILDING_IDS, type PhoneAppId, type BuildingId, type BuildingKind, type BuildingView, type Clue, type DayPhase, type Individual, type Nameplate, type SanctuaryPage,
} from '../contract.ts';

export const SCENE_SAMPLES = [
  'morning', 'yard', 'onhand', 'raised', 'reading', 'evening', 'journal', 'items', 'deal', 'dusk', 'meadow', 'sanctuary', 'pond', 'woods', 'perchance', 'cap',
] as const;
export type SceneSampleId = (typeof SCENE_SAMPLES)[number];

/** What a sample sets beyond the state itself. */
export interface SampleExtras {
  /** The tag for the bird on the hand (the sim's paper model may not have one yet). */
  nameplate: Nameplate | null;
  /** Open the journal over the yard. */
  journal: boolean;
  /** Clues showing. */
  clues: Clue[];
  /** 0 dawn … 1 dusk, when the sample fixes the light. */
  daylight: number | null;
  /** Step 6: open the book at the sanctuary spread. */
  sanctuaryOpen: boolean;
  /** Step 6: the sanctuary page the sample shows, made from the sim's (or from a small table of its own before the sim has one). */
  sanctuary: ((fromSim: SanctuaryPage | undefined) => SanctuaryPage) | null;
  /** Step 6: which of the phone's screens shows (Avian unless a sample says). */
  phoneApp: PhoneAppId;
}

export function isSceneSample(id: string | null): id is SceneSampleId {
  return !!id && (SCENE_SAMPLES as readonly string[]).includes(id);
}

function newBird(s: BirdsState, species: string, place: string, over: Partial<Bird> = {}): Bird {
  const b: Bird = {
    id: s.nextBirdId++,
    species,
    indiv: null,
    phase: 'perched',
    t: 4,
    place,
    flight: null,
    stage: place.startsWith('hand:') ? 'hand' : /near|ground/.test(place) ? 'near' : 'far',
    decisionsLeft: 3,
    nextDecision: 30,
    alarm: 0,
    unease: 0,
    fled: false,
    onHandTime: 0,
    calmTime: 0,
    ate: false,
    fed: false,
    nextCall: 20,
    act: 'look',
    actT: 0.2,
    actDur: 1.2,
    facing: 0,
    lookYaw: 0.2,
    lookPitch: 0.05,
    wings: 0,
    sinceBalance: 3,
    ...over,
  };
  s.birds.push(b);
  return b;
}

function individual(s: BirdsState, id: string, species: string, over: Partial<Individual>): Individual {
  const ind: Individual = {
    id,
    species,
    marks: [],
    name: null,
    bond: 'familiar',
    feedings: 3,
    trust: 0.55,
    firstDay: 1,
    lastSeenDay: s.day.n,
    lastFedDay: s.day.n,
    prefs: { seed: 'sunflower', hour: 'early', quirk: 'takes one seed and flies to the lilac' },
    learned: { seed: true, hour: false, quirk: false },
    migrating: false,
    ...over,
  };
  s.individuals[id] = ind;
  return ind;
}

function setDay(s: BirdsState, n: number, phase: DayPhase, t: number): void {
  s.day = { n, phase, t };
  s.rev++;
}

function handOut(s: BirdsState, seed: BirdsState['seedInHand'] = 'sunflower'): void {
  s.hand.out = true;
  s.hand.open = 1;
  s.hand.x = 0.4;
  s.hand.y = -0.2;
  s.seedInHand = seed;
  s.unlocked[seed] = true;
  s.portions[seed] = Math.max(s.portions[seed], 4);
}

/** Pip, a named chickadee with a notched tail, eating from your hand. */
function pipOnHand(s: BirdsState): Bird {
  individual(s, 'i1', 'chickadee', {
    name: 'Pip',
    bond: 'named',
    feedings: 9,
    trust: 0.85,
    marks: [
      { kind: 'tail', v: 0.7, text: 'a notch in the tail' },
      { kind: 'tone', v: 0.5, text: 'paler than the others' },
    ],
  });
  s.life['chickadee']!.seen = true;
  return newBird(s, 'chickadee', 'hand:0', { indiv: 'i1', phase: 'onHand', act: 'peck', actT: 0.25, actDur: 0.5, onHandTime: 3, calmTime: 3, ate: true, lookYaw: -0.1, lookPitch: -0.3 });
}

function yardBirds(s: BirdsState): void {
  individual(s, 'i2', 'junco', {
    marks: [{ kind: 'scruffy', v: 0.8, text: 'ruffled, mid-moult' }],
    bond: 'familiar',
  });
  newBird(s, 'junco', 'perch:near-1', { indiv: 'i2', act: 'look', lookYaw: 0.5, lookPitch: -0.1 });
  newBird(s, 'house-sparrow', 'perch:ground-1', { act: 'peck', actT: 0.1, actDur: 0.5 });
  newBird(s, 'cardinal', 'perch:tree-9', { act: 'idle', lookYaw: -0.4 });
  // one on its way in
  newBird(s, 'goldfinch', 'perch:fence-2', {
    phase: 'arriving',
    act: 'fly',
    wings: 1,
    flight: { from: 'off:1', to: 'perch:fence-2', dur: 2.2, t: 1.75, via: null },
  });
}

/** Framing the bird on hand:0 (it stands on the fingers, right of the palm's middle). */
function handBirdAim(s: BirdsState): { yaw: number; pitch: number } {
  const p = palmPos(s);
  return aimAt([p[0] + 0.045, p[1] + 0.055, p[2] - 0.015]);
}

function aimAtHand(s: BirdsState, zoom: number): void {
  const a = handBirdAim(s);
  s.phone.yaw = a.yaw;
  s.phone.pitch = a.pitch;
  s.phone.zoom = zoom;
  s.phone.raised = true;
  s.phone.raise = 1;
  s.phone.sinceRaised = 2;
  s.phone.shake = 0;
  s.phone.look = 0;
}

function aimBetween(s: BirdsState): void {
  const p = palmPos(s);
  const can = productSpot();
  const dir = (q: readonly number[]): number[] => {
    const d = [q[0]! - PHONE_EYE[0], q[1]! - PHONE_EYE[1], q[2]! - PHONE_EYE[2]];
    const n = Math.hypot(d[0]!, d[1]!, d[2]!);
    return d.map((x) => x / n);
  };
  const a = dir([p[0] + 0.045, p[1] + 0.055, p[2] - 0.015]);
  const b = dir([can[0], can[1] + 0.06, can[2]]);
  const at = aimAt([PHONE_EYE[0] + a[0]! * 0.55 + b[0]! * 0.45, PHONE_EYE[1] + a[1]! * 0.55 + b[1]! * 0.45, PHONE_EYE[2] + a[2]! * 0.55 + b[2]! * 0.45]);
  s.phone.yaw = at.yaw;
  s.phone.pitch = at.pitch;
}

function addPhoto(s: BirdsState, species: string, stars: Photo['stars'], tags: string[]): Photo {
  const a = handBirdAim(s);
  const ph: Photo = {
    id: `ph${s.ids.photo++}`,
    takenAt: s.t - 20,
    species,
    birdId: null,
    indiv: null,
    q: stars / 5,
    stars,
    tags,
    seed: s.seedInHand,
    posted: false,
    motionCam: false,
    blur: 0.05,
    filter: 0,
    product: false,
    day: s.day.n,
    clock: 9 * 3600,
    shot: { yaw: a.yaw, pitch: a.pitch, zoom: 1.6, place: 'hand:0' },
  };
  s.roll.unshift(ph);
  return ph;
}

/** Move a fresh game's state into the sample. */
export function applySceneSample(s: BirdsState, id: SceneSampleId): SampleExtras {
  const x: SampleExtras = { nameplate: null, journal: false, clues: [], daylight: null, sanctuaryOpen: false, sanctuary: null, phoneApp: 'avian' };
  s.t = 400;
  switch (id) {
    case 'morning':
      setDay(s, 3, 'morning', 0);
      x.daylight = 0.06;
      break;
    case 'yard':
      setDay(s, 2, 'yard', 60);
      handOut(s, 'millet');
      yardBirds(s);
      x.clues = [
        { kind: 'call', species: 'chickadee', place: 'hedge-1', text: 'chick-a-dee-dee' },
        { kind: 'rustle', species: 'titmouse', place: 'tree-6' },
      ];
      x.daylight = 0.22;
      break;
    case 'onhand':
    case 'raised':
    case 'reading':
    case 'deal':
    case 'cap':
    case 'dusk': {
      setDay(s, 4, 'yard', 140);
      handOut(s, 'sunflower');
      pipOnHand(s);
      newBird(s, 'titmouse', 'perch:near-2', { act: 'look', lookYaw: 0.6 });
      x.nameplate = { indivId: 'i1', speciesId: 'chickadee', label: 'Pip', bond: 'named' };
      x.daylight = id === 'dusk' ? 0.93 : 0.3;
      if (id === 'raised' || id === 'deal' || id === 'cap') {
        addPhoto(s, 'chickadee', 4, ['HAND-FED']);
        aimAtHand(s, id === 'raised' ? 1.8 : 1);
        // the deal's shot: pulled back and turned toward the sponsor's can (or cap), Pip and the prop both in frame
        if (id !== 'raised') aimBetween(s);
      }
      if (id === 'cap') {
        // step 6: Perchance's humiliating deal running, its cap on the grass by your hand, its line on every post
        const d = simAll.makePerchanceDeal(s);
        d.state = 'active';
        d.endDay = s.day.n + d.window - 1;
        s.deals.push(d);
        s.money = 9;
      }
      if (id === 'reading') s.phone.look = 1;
      if (id === 'dusk') s.mood.level = 0.08;
      else s.mood.level = 0.7;
      if (id === 'deal') {
        s.deals.push({
          id: 'd-sample',
          brand: 'WristPal',
          tagline: 'Feed smarter.',
          kind: 'stars3',
          species: null,
          seed: null,
          ask: 'A 3★ photo with the product in frame',
          pay: 40,
          state: 'active',
          timeLeft: 600,
          window: 3,
          sponsor: 'WristPal',
          round: 1,
          need: 'product',
          count: 1,
          got: 0,
          indiv: null,
          offeredDay: 3,
          endDay: 6,
          caption: null,
          mods: [
            { kind: 'watch', v: 0.4, text: 'Wear the WristPal Pro while you feed', brand: 'WristPal' },
            { kind: 'product', v: 1, text: 'A can of Zing in the shot', brand: 'Zing' },
            { kind: 'sponsor-seed', v: 1, text: 'Feed Crunch Co. seed', brand: 'Crunch Co.' },
            { kind: 'filter', v: 1, text: 'Golden Hour Pro on every photo', brand: 'GlowCam' },
          ],
        });
      }
      break;
    }
    case 'evening':
      setDay(s, 4, 'evening', 0);
      x.daylight = 0.97;
      break;
    case 'journal':
      setDay(s, 4, 'yard', 30);
      handOut(s, 'millet');
      yardBirds(s);
      x.journal = true;
      x.daylight = 0.4;
      break;
    case 'meadow': {
      // step 6: a day at the wildflower meadow, a banded goldfinch on the hand
      setDay(s, 21, 'yard', 120);
      s.day.where = 'meadow';
      handOut(s, 'nyjer');
      const ind = individual(s, 'i3', 'goldfinch', {
        bond: 'familiar',
        feedings: 3,
        trust: 0.5,
        marks: [{ kind: 'warm', v: 0.6, text: 'a warmer yellow than the others' }],
      });
      // banded the sim's own way when it can (its code and its colours on the leg), else a band of the sample's own
      const bandBird = (simAll as unknown as { bandBird?: (st: BirdsState, i: Individual) => boolean }).bandBird;
      if (typeof bandBird === 'function') bandBird(s, ind);
      else ind.marks.push({ kind: 'band', v: 2, text: 'a green band over a white one' });
      s.life['goldfinch']!.seen = true;
      newBird(s, 'goldfinch', 'hand:0', { indiv: 'i3', phase: 'onHand', act: 'peck', actT: 0.25, actDur: 0.5, onHandTime: 3, calmTime: 3, ate: true, lookYaw: -0.2, lookPitch: -0.25 });
      newBird(s, 'house-finch', 'perch:near-1', { act: 'look', lookYaw: 0.5 });
      newBird(s, 'goldfinch', 'perch:ground-1', { act: 'peck', actT: 0.1, actDur: 0.5 });
      x.nameplate = { indivId: 'i3', speciesId: 'goldfinch', label: 'the warmer goldfinch', bond: 'familiar', band: 'Band 2851-03417, green over white' };
      x.daylight = 0.38;
      s.mood.level = 0.75;
      break;
    }
    case 'sanctuary':
      // step 6: the book open at the sanctuary spread: two open, one going up, the rest planned or locked
      setDay(s, 24, 'yard', 30);
      handOut(s, 'millet');
      yardBirds(s);
      s.money = 6400;
      s.followers = 14200;
      x.sanctuaryOpen = true;
      x.sanctuary = sampleSanctuary;
      x.daylight = 0.4;
      s.mood.level = 0.6;
      break;
    case 'pond': {
      // step 6: the boardwalk at the pond, a song sparrow on the hand, a red-wing calling from the reeds
      setDay(s, 27, 'yard', 160);
      s.day.where = 'pond';
      handOut(s, 'millet');
      for (const k of ['song-sparrow', 'red-winged-blackbird', 'common-yellowthroat']) if (s.life[k]) s.life[k]!.seen = true;
      newBird(s, 'song-sparrow', 'hand:0', { phase: 'onHand', act: 'peck', actT: 0.3, actDur: 0.5, onHandTime: 2, calmTime: 2, ate: true, lookYaw: 0.25, lookPitch: -0.2 });
      newBird(s, 'red-winged-blackbird', 'perch:near-1', { act: 'look', lookYaw: -0.4 });
      newBird(s, 'common-yellowthroat', 'perch:near-3', { act: 'look', lookYaw: 0.5 });
      x.clues = [{ kind: 'call', species: 'red-winged-blackbird', place: 'hedge-2', text: 'conk-la-ree!' }];
      x.daylight = 0.32;
      s.mood.level = 0.72;
      break;
    }
    case 'woods': {
      // step 6: the woods trail, a Canada jay taking seed from the hand, a downy on a trunk
      setDay(s, 33, 'yard', 220);
      s.day.where = 'woods';
      handOut(s, 'sunflower');
      for (const k of ['canada-jay', 'downy-woodpecker']) if (s.life[k]) s.life[k]!.seen = true;
      newBird(s, 'canada-jay', 'hand:0', { phase: 'onHand', act: 'peck', actT: 0.2, actDur: 0.6, onHandTime: 2, calmTime: 2, ate: true, lookYaw: -0.3, lookPitch: -0.15 });
      newBird(s, 'downy-woodpecker', 'perch:tree-2', { act: 'peck', actT: 0.1, actDur: 0.5 });
      newBird(s, 'chickadee', 'perch:near-2', { act: 'look', lookYaw: 0.6 });
      x.daylight = 0.5;
      s.mood.level = 0.68;
      break;
    }
    case 'perchance': {
      // step 6: the phone up close on Perchance, a bet riding on the library's first visitor
      setDay(s, 15, 'yard', 40);
      handOut(s, 'millet');
      yardBirds(s);
      s.money = Math.max(s.money, 1200);
      simAll.devCamDay(s, 40);
      const lib = s.perchance.cams.find((c) => c.id === 'library') ?? s.perchance.cams[0];
      const first = lib?.markets.find((m) => m.kind === 'first');
      const pick = first?.outcomes.reduce((a, b) => (b.odds < a.odds ? b : a));
      if (first && pick) simAll.placeBet(s, first.id, pick.id, 25);
      s.phone.look = 1;
      x.phoneApp = 'perchance';
      x.daylight = 0.3;
      s.mood.level = 0.6;
      break;
    }
    case 'items':
      setDay(s, 6, 'yard', 200);
      handOut(s, 'nyjer');
      for (const k of ['tube', 'pinecone', 'house', 'bath', 'motioncam']) s.owned[k] = true;
      newBird(s, 'goldfinch', 'perch:tube-1', { act: 'peck', actT: 0.1, actDur: 0.5 });
      newBird(s, 'house-finch', 'perch:near-1', { act: 'look', lookYaw: 0.4 });
      x.daylight = 0.55;
      break;
  }
  s.rev++;
  return x;
}

// ------------------------------------------------------------ step 6: the sanctuary sample

/** The sample's states: the cam and the meadow open, the Hall going up, the rest planned or waiting on another. */
const SAMPLE_STATES: Record<BuildingId, { state: BuildingView['state']; daysLeft?: number; lockedReason?: string }> = {
  cam: { state: 'open' },
  meadow: { state: 'open' },
  hall: { state: 'building', daysLeft: 2 },
  shop: { state: 'locked', lockedReason: 'Needs the Hall of Birds' },
  pond: { state: 'plan', lockedReason: 'The crew is on the Hall' },
  woods: { state: 'plan', lockedReason: 'The crew is on the Hall' },
  center: { state: 'plan', lockedReason: 'The crew is on the Hall' },
  banding: { state: 'locked', lockedReason: 'Needs the nature center' },
};

/** Before the sim has a sanctuary page: the buildings as docs/universes/birds.md lists them (name, kind, price, days, bird people, $ a night). */
const SAMPLE_TABLE: Record<BuildingId, [string, BuildingKind, number, number, number, number]> = {
  cam: ['Public feeder cam', 'education', 4000, 1, 6000, 60],
  meadow: ['Wildflower meadow', 'habitat', 12000, 2, 15000, 0],
  hall: ['Hall of Birds', 'exhibit', 22000, 3, 25000, 300],
  shop: ['Gift shop', 'exhibit', 18000, 2, 8000, 450],
  pond: ['Pond and reeds', 'habitat', 30000, 3, 25000, 0],
  woods: ['Woods trail', 'habitat', 55000, 4, 35000, 0],
  center: ['Nature center', 'education', 90000, 5, 100000, 700],
  banding: ['Banding station', 'education', 140000, 5, 60000, 250],
};

/** The sanctuary page the sample shows: the sim's own page with the sample's states, or one made from the table. */
export function sampleSanctuary(fromSim: SanctuaryPage | undefined): SanctuaryPage {
  const buildings: BuildingView[] = BUILDING_IDS.map((id) => {
    const st = SAMPLE_STATES[id];
    const sim = fromSim?.buildings.find((b) => b.id === id);
    const [name, kind, price, days, tam, income] = SAMPLE_TABLE[id];
    const base: BuildingView = sim ?? {
      id, name, kind, blurb: '', effect: `+${tam.toLocaleString('en-US')} bird people`, price, state: 'plan', daysLeft: 0, buildDays: days, lockedReason: null, affordable: false, income, tam,
    };
    return { ...base, state: st.state, daysLeft: st.state === 'building' ? (st.daysLeft ?? base.buildDays) : 0, lockedReason: st.lockedReason ?? null };
  });
  const open = buildings.filter((b) => b.state === 'open');
  const baseTam = fromSim?.baseTam ?? 15000;
  return {
    money: fromSim?.money ?? 6400,
    followers: fromSim?.followers ?? 14200,
    baseTam,
    tam: baseTam + open.reduce((a, b) => a + b.tam, 0),
    income: open.reduce((a, b) => a + b.income, 0),
    buildings,
    building: 'hall',
    // the sim's note is about its own (empty) lot; the sample's buildings are the sample's
    note: 'Two open, and the Hall of Birds going up.',
  };
}
