// Where places are, for the sim's own geometry (the headless photo estimate,
// distances for the shutter and the jerk) and for any view that wants the
// same positions. The real scene may move perches; it passes its own list.
import { DEFAULT_PERCHES, EYE, HAND_PERCHES, OFFSCREEN, PALM, type PerchDef } from '../numbers.ts';
import type { Bird, BirdsState, Place } from './state.ts';
import { speciesById } from '../species.ts';
import { BIRDS } from '../numbers.ts';

export type Vec3 = [number, number, number];

export interface StepEnvPerches {
  perches: readonly PerchDef[];
}

export const DEFAULT_PLACES: StepEnvPerches = { perches: DEFAULT_PERCHES };

export function perchId(place: Place): string | null {
  return place.startsWith('perch:') ? place.slice(6) : null;
}

export function handIndex(place: Place): number {
  return place.startsWith('hand:') ? Number(place.slice(5)) : -1;
}

/** The palm, with the hand's current offset. */
export function palmPos(s: BirdsState): Vec3 {
  return [PALM[0] + s.hand.x / 100, PALM[1] + s.hand.y / 100 - (1 - s.hand.open) * 0.02, PALM[2]];
}

export function placePos(s: BirdsState, place: Place, env: StepEnvPerches): Vec3 {
  if (place.startsWith('hand:')) {
    const p = palmPos(s);
    const hp = HAND_PERCHES[handIndex(place)] ?? HAND_PERCHES[0];
    const o = hp!.off;
    return [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
  }
  if (place.startsWith('off:')) {
    const o = OFFSCREEN[Number(place.slice(4))] ?? OFFSCREEN[0]!;
    return [o[0], o[1], o[2]];
  }
  const id = perchId(place);
  const p = env.perches.find((x) => x.id === id);
  return p ? [p.pos[0], p.pos[1], p.pos[2]] : [0, 1.5, -3];
}

export function placeYaw(place: Place, env: StepEnvPerches): number {
  if (place.startsWith('hand:')) return HAND_PERCHES[handIndex(place)]?.yaw ?? 0;
  const id = perchId(place);
  return env.perches.find((x) => x.id === id)?.yaw ?? 0;
}

export function distFromEye(p: Vec3): number {
  return Math.hypot(p[0] - EYE[0], p[1] - EYE[1], p[2] - EYE[2]);
}

/** A flight's point at fraction f (0..1): a straight line with an arc on top. */
export function flightPoint(s: BirdsState, from: Place, to: Place, f: number, env: StepEnvPerches): Vec3 {
  const a = placePos(s, from, env);
  const b = placePos(s, to, env);
  const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const lift = Math.sin(Math.PI * f) * Math.min(0.6, 0.18 * d);
  const e = f * f * (3 - 2 * f);
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e + lift, a[2] + (b[2] - a[2]) * e];
}

/** Fraction along its flight (0..1); a bird still taking off is at 0. */
export function flightFraction(b: Bird): number {
  if (!b.flight) return 1;
  return Math.max(0, Math.min(1, b.flight.t / b.flight.dur));
}

/** Where the bird is now (its feet), metres. */
export function birdPos(s: BirdsState, b: Bird, env: StepEnvPerches): Vec3 {
  const f = b.flight;
  if (!f) return placePos(s, b.place, env);
  const frac = flightFraction(b);
  if (f.via) {
    const start = flightPoint(s, f.via.from, f.via.to, f.via.f, env);
    const end = placePos(s, f.to, env);
    const e = frac * frac * (3 - 2 * frac);
    return [start[0] + (end[0] - start[0]) * e, start[1] + (end[1] - start[1]) * e + Math.sin(Math.PI * frac) * 0.3, start[2] + (end[2] - start[2]) * e];
  }
  return flightPoint(s, f.from, f.to, frac, env);
}

/** The bird's body yaw in the world (0 faces +Z, toward the player). */
export function birdYaw(s: BirdsState, b: Bird, env: StepEnvPerches): number {
  if (b.flight && b.act !== 'takeoff') {
    const a = birdPos(s, b, env);
    const t = placePos(s, b.flight.to, env);
    return Math.atan2(t[0] - a[0], t[2] - a[2]);
  }
  return placeYaw(b.place, env) + b.facing;
}

/** Tolerance of hand motion, cm/s. */
export function tolerance(b: Bird): number {
  const sp = speciesById(b.species);
  const t = BIRDS.toleranceBase + BIRDS.toleranceGain * sp.boldness;
  return b.phase === 'approaching' ? t * BIRDS.approachTolerance : t;
}

export { DEFAULT_PERCHES };
