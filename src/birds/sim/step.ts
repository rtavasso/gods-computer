// One fixed step of the bird game (DT = 1/30 s). Deterministic: no DOM, no
// clock, no Math.random. The scene passes its perches and, if it can, a
// description of the frame it drew when the shutter fires.
//
// Play happens in the yard. On the morning and evening pages and at night the
// game's input is ignored (the pages take their own taps through
// paper.ts), but time still passes for Avian: other people post, likes on
// today's posts trickle in.
import { DEFAULT_PERCHES, DT, PERCHANCE, PHONE, type PerchDef } from '../numbers.ts';
import { stepHand, stepWind } from './hand.ts';
import { exposureMotion, stepPhone } from './phone.ts';
import { jerkFlush, startleShutter, stepBirds, type BirdEvents } from './birds.ts';
import { addPhoto, headlessFrame, scoreFrame, type FrameDescription } from './photo.ts';
import { creditPosts, stepFeed } from './avian.ts';
import { stepDay } from './days.ts';
import { hasMod } from './mods.ts';
import { placeEnv, placeOf, type StepEnvPerches } from './places.ts';
import { stepPerchance } from './perchance.ts';
import type { HabitatId } from '../place-perches.ts';
import { range } from './rng.ts';
import { emptyInput, type StepInput } from './controls.ts';
import type { BirdsState } from './state.ts';
import type { Stars } from '../avian/model.ts';

export interface StepEnv extends StepEnvPerches {
  /** The yard's perches. */
  perches: readonly PerchDef[];
  /** Step 6: each habitat's perches (default PLACE_PERCHES, place-perches.ts); the sim uses today's place's. */
  places?: Partial<Record<HabitatId, readonly PerchDef[]>>;
  /** Describe the phone's frame as drawn; omitted, the sim estimates it. */
  frame?: (s: BirdsState) => FrameDescription;
}

export const DEFAULT_ENV: StepEnv = { perches: DEFAULT_PERCHES };

export interface StepEvents extends BirdEvents {
  /** Photo ids taken this step (by you or the motion camera). */
  shots: string[];
  /** Photo ids the roll forgot (their images can go). */
  dropped: string[];
  twitched: boolean;
  jerked: boolean;
  seedChanged: boolean;
  /** The shutter clicked this step (an exposure began; the photo lands when it ends). */
  shutter: boolean;
  /** The yard ended this step (dusk, or you went in): the evening page is up. */
  wentInside: boolean;
}

export function emptyEvents(): StepEvents {
  return {
    arrived: [], landed: [], flushed: [], left: [], pecks: [], clues: [], fed: [],
    shots: [], dropped: [], twitched: false, jerked: false, seedChanged: false, shutter: false, wentInside: false,
  };
}

const IDLE: StepInput = emptyInput();

export function step(s: BirdsState, inp: StepInput, envIn: StepEnv = DEFAULT_ENV, ev: StepEvents = emptyEvents()): StepEvents {
  const dt = DT;
  // today's place: the yard's perches, or a habitat's
  const env = placeEnv(s, envIn);
  s.tick++;
  s.t += dt;
  const yard = s.day.phase === 'yard';
  // the pages take no game input; the hand rests and the phone stays down
  const input = yard ? inp : IDLE;
  const learnedBefore = yard ? learnedBits(s) : 0;

  stepWind(s, dt);

  // the seed hand
  const he = stepHand(s, input, dt);
  ev.twitched ||= he.twitched;
  ev.jerked ||= he.jerked;
  ev.seedChanged ||= he.seedChanged;
  if (he.jerked) {
    s.stats.jerks++;
    jerkFlush(s, env, ev);
  }
  // an empty bag falls back to millet
  if (s.seedInHand !== 'millet' && s.portions[s.seedInHand] <= 0 && !s.hand.pendingSeed && !s.birds.some((b) => b.phase === 'onHand')) {
    if (s.hand.out) {
      s.hand.pendingSeed = 'millet';
      s.hand.changing = 1.5;
    } else {
      s.seedInHand = 'millet';
    }
    s.rev++;
  }
  if (s.seedInHand === 'golden' && s.hand.out) s.goldenTime += dt;

  // the phone, then the birds, then any shot (so the frame shows this step)
  const pe = stepPhone(s, input, dt);
  if (pe.shutter) {
    ev.shutter = true;
    s.learned.shot++;
    startleShutter(s, env, ev);
  }
  if (yard) stepBirds(s, dt, env, ev);
  for (let i = 0; i < pe.shots; i++) {
    const frame = envIn.frame ? envIn.frame(s) : headlessFrame(s, env);
    let product = false;
    if (hasMod(s, 'product')) product = frame.product ?? headlessFrame(s, env).product ?? false;
    const score = scoreFrame(frame, s.owned, exposureMotion(s));
    const { photo, dropped } = addPhoto(s, score, { product });
    ev.shots.push(photo.id);
    ev.dropped.push(...dropped);
  }

  if (yard) {
    // the motion camera watches the yard's feeders while you're there too
    if (s.owned.motioncam && placeOf(s) === 'yard') motionCam(s, dt, env, ev);
    if (s.phone.look > 0.5) s.today.phoneTime += dt;
    if (s.hand.out) s.today.handTime += dt;
  }

  // the first days' hints follow what you've done
  if (yard && learnedBits(s) !== learnedBefore) s.rev++;

  // the day's clock (dusk sends you in)
  if (stepDay(s, dt)) ev.wentInside = true;

  // Avian
  creditPosts(s);
  stepFeed(s);

  // Perchance: the cams' day runs with the yard's clock; it waits for the money it installs at
  if (s.perchance.installed) stepPerchance(s);
  else if (!s.perchance.due && s.money >= PERCHANCE.installMoney) s.perchance.due = true;
  return ev;
}

/** What the hints depend on, as bits (a change bumps rev so the pages redraw them): what you've learned, and the moment (hand out, a bird on it, phone up, reading). */
function learnedBits(s: BirdsState): number {
  const L = s.learned;
  return (
    (L.out > 0 ? 1 : 0) | (L.steer >= 40 ? 2 : 0) | (L.raise > 0 ? 4 : 0) | (L.shot > 0 ? 8 : 0) | (L.look > 0 ? 16 : 0) |
    (s.stats.landings > 0 || s.day.t > 90 ? 32 : 0) | (L.look > 2 ? 64 : 0) | (L.breath > 0 ? 128 : 0) |
    (s.hand.out ? 256 : 0) | (s.phone.raise >= 0.9 ? 512 : 0) | (s.phone.raise < 0.1 ? 1024 : 0) | (s.phone.look > 0.5 ? 2048 : 0) |
    (s.birds.some((b) => b.phase === 'onHand') ? 4096 : 0)
  );
}

function motionCam(s: BirdsState, dt: number, env: StepEnvPerches, ev: StepEvents): void {
  s.motionCamClock += dt;
  if (s.motionCamClock < PHONE.motionCamEvery) return;
  const watched = new Set(env.perches.filter((p) => p.watched).map((p) => `perch:${p.id}`));
  const b = s.birds.find((x) => x.phase === 'perched' && watched.has(x.place));
  if (!b) return;
  s.motionCamClock = 0;
  const q = range(s.rng, 0.25, 0.7);
  const stars = Math.max(1, Math.min(5, Math.ceil(q * 5))) as Stars;
  const { photo, dropped } = addPhoto(
    s,
    {
      q,
      stars,
      main: { birdId: b.id, species: b.species, share: 0.2, cut: 0, cx: 0.5, cy: 0.5, headUp: b.act !== 'peck', eyeToward: true, wingsOpen: b.wings > 0.6, onHand: false, inFlight: false },
      framing: 1,
      sharpness: 1,
      moment: 1,
      tags: [],
    },
    { motionCam: true, place: b.place, indiv: b.indiv },
  );
  ev.shots.push(photo.id);
  ev.dropped.push(...dropped);
}
