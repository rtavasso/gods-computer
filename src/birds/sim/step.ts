// One fixed step of the bird game (DT = 1/30 s). Deterministic: no DOM, no
// clock, no Math.random. The scene passes its perches and, if it can, a
// description of the frame it drew when the shutter fires.
import { BIRDS, DEFAULT_PERCHES, DT, PHONE, type PerchDef } from '../numbers.ts';
import { stepHand } from './hand.ts';
import { stepPhone } from './phone.ts';
import { jerkFlush, startleNearHand, stepBirds, type BirdEvents } from './birds.ts';
import { addPhoto, headlessFrame, scoreFrame, type FrameDescription } from './photo.ts';
import { creditPosts, stepDeals, stepFeed } from './avian.ts';
import { range } from './rng.ts';
import type { BirdsState } from './state.ts';
import type { StepInput } from './controls.ts';

export interface StepEnv {
  perches: readonly PerchDef[];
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
}

export function emptyEvents(): StepEvents {
  return { arrived: [], landed: [], flushed: [], left: [], pecks: [], shots: [], dropped: [], twitched: false, jerked: false, seedChanged: false };
}

export function step(s: BirdsState, inp: StepInput, env: StepEnv = DEFAULT_ENV, ev: StepEvents = emptyEvents()): StepEvents {
  const dt = DT;
  s.tick++;
  s.t += dt;

  // the seed hand
  const he = stepHand(s, inp, dt);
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
  const shots = stepPhone(s, inp, dt);
  stepBirds(s, dt, env, ev);
  if (shots > 0) {
    const frame = env.frame ? env.frame(s) : headlessFrame(s, env);
    const score = scoreFrame(frame, s.owned);
    const { photo, dropped } = addPhoto(s, score, {});
    ev.shots.push(photo.id);
    ev.dropped.push(...dropped);
    if (!s.owned.silent) startleNearHand(s, BIRDS.shutterAlarm, env, ev);
  }

  // the motion camera watches the feeders while you're here too
  if (s.owned.motioncam) {
    s.motionCamClock += dt;
    if (s.motionCamClock >= PHONE.motionCamEvery) {
      const watched = new Set(env.perches.filter((p) => p.watched).map((p) => `perch:${p.id}`));
      const b = s.birds.find((x) => x.phase === 'perched' && watched.has(x.place));
      if (b) {
        s.motionCamClock = 0;
        const q = range(s.rng, 0.25, 0.7);
        const stars = Math.max(1, Math.min(5, Math.ceil(q * 5))) as 1 | 2 | 3 | 4 | 5;
        const { photo, dropped } = addPhoto(
          s,
          { q, stars, main: { birdId: b.id, species: b.species, share: 0.2, cut: 0, cx: 0.5, cy: 0.5, headUp: b.act !== 'peck', eyeToward: true, wingsOpen: b.wings > 0.6, onHand: false, inFlight: false }, framing: 1, sharpness: 1, moment: 1, tags: [] },
          { motionCam: true, place: b.place },
        );
        ev.shots.push(photo.id);
        ev.dropped.push(...dropped);
      }
    }
  }

  // Avian
  creditPosts(s);
  stepDeals(s, dt);
  stepFeed(s);
  return ev;
}
