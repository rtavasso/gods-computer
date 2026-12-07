// Sample moments for screenshots, the e2e tests and the dev page
// (birds.html?sample=<id>&save=0): a fresh game moved by hand into a known
// state, then held still (the sim is paused; birds still breathe). Each
// sample is plain data on top of the sim's own state, so the scene draws it
// exactly as it would draw play.
import type { Bird, BirdsState, Photo } from '../sim/index.ts';
import { aimAt, palmPos } from '../sim/index.ts';
import { productSpot } from '../sim/places.ts';
import { PHONE_EYE } from '../numbers.ts';
import type { Clue, DayPhase, Individual, Nameplate } from '../contract.ts';

export const SCENE_SAMPLES = ['morning', 'yard', 'onhand', 'raised', 'reading', 'evening', 'journal', 'items', 'deal', 'dusk'] as const;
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
  const x: SampleExtras = { nameplate: null, journal: false, clues: [], daylight: null };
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
    case 'dusk': {
      setDay(s, 4, 'yard', 140);
      handOut(s, 'sunflower');
      pipOnHand(s);
      newBird(s, 'titmouse', 'perch:near-2', { act: 'look', lookYaw: 0.6 });
      x.nameplate = { indivId: 'i1', speciesId: 'chickadee', label: 'Pip', bond: 'named' };
      x.daylight = id === 'dusk' ? 0.93 : 0.3;
      if (id === 'raised' || id === 'deal') {
        addPhoto(s, 'chickadee', 4, ['HAND-FED']);
        aimAtHand(s, id === 'deal' ? 1 : 1.8);
        // the deal's shot: pulled back and turned toward the sponsor's can, Pip and the can both in frame
        if (id === 'deal') aimBetween(s);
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
