// Where places are, for the sim's own geometry (the headless photo estimate,
// distances for the shutter and the jerk) and for any view that wants the
// same positions. Perches come from yard-perches.ts (generated from the yard
// model); the scene may pass its own list in StepEnv.
import { DEFAULT_PERCHES, EYE, HAND_PERCHES, OFFSCREEN, PALM, PRODUCT, type PerchDef } from '../numbers.ts';
import { PLACE_PERCHES, PLACE_SPOTS, type HabitatId } from '../place-perches.ts';
import type { PerchStage } from '../yard-perches.ts';
import type { PlaceId } from '../contract.ts';
import type { Bird, BirdsState, Place } from './state.ts';

export type Vec3 = [number, number, number];

export interface StepEnvPerches {
  /** The yard's perches. */
  perches: readonly PerchDef[];
  /** Step 6: each habitat's perches (default PLACE_PERCHES from place-perches.ts). */
  places?: Partial<Record<HabitatId, readonly PerchDef[]>>;
  /** Set on an env made for one place by placeEnv() (its perches are that place's), with the env it came from. */
  place?: PlaceId;
  base?: StepEnvPerches;
}

export const DEFAULT_PLACES: StepEnvPerches = { perches: DEFAULT_PERCHES };

/** Where today is spent: the yard, or a habitat you built ('yard' on an office day, or before you choose). */
export function placeOf(s: BirdsState): PlaceId {
  const w = s.day.where;
  return w && w !== 'office' ? w : 'yard';
}

const placed = new WeakMap<StepEnvPerches, Map<PlaceId, StepEnvPerches>>();

/** The env for where you are today: the yard's perches, or the habitat's (the same object each time). */
export function placeEnv(s: BirdsState, env: StepEnvPerches): StepEnvPerches {
  const place = placeOf(s);
  if (env.place === place) return env;
  const base = env.base ?? env;
  if (place === 'yard') return base;
  let m = placed.get(base);
  if (!m) {
    m = new Map();
    placed.set(base, m);
  }
  let e = m.get(place);
  if (!e) {
    e = { perches: base.places?.[place] ?? PLACE_PERCHES[place], place, base };
    m.set(place, e);
  }
  return e;
}

/** The perch id of a place: 'perch:<id>', or a bare perch id (as a Clue names it). */
export function perchId(place: Place): string | null {
  if (place.startsWith('perch:')) return place.slice(6);
  return place.includes(':') ? null : place;
}

export function handIndex(place: Place): number {
  return place.startsWith('hand:') ? Number(place.slice(5)) : -1;
}

export function perchOf(place: Place, env: StepEnvPerches): PerchDef | null {
  const id = perchId(place);
  return id === null ? null : (env.perches.find((p) => p.id === id) ?? null);
}

/** The approach stage of a perch: far stages (tree, fence, hedge, item) or near ones (near, ground). */
export function perchStage(place: Place, env: StepEnvPerches): PerchStage | null {
  return perchOf(place, env)?.stage ?? null;
}

export function isNearStage(stage: PerchStage | null): boolean {
  return stage === 'near' || stage === 'ground';
}

/** The palm, with the hand's current offset. */
export function palmPos(s: BirdsState): Vec3 {
  return [PALM[0] + s.hand.x / 100, PALM[1] + s.hand.y / 100 - (1 - s.hand.open) * 0.02, PALM[2]];
}

export function placePos(s: BirdsState, place: Place, envIn: StepEnvPerches): Vec3 {
  const env = placeEnv(s, envIn);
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
  const p = perchOf(place, env);
  return p ? [p.pos[0], p.pos[1], p.pos[2]] : [0, 1.5, -3];
}

export function placeYaw(place: Place, env: StepEnvPerches): number {
  if (place.startsWith('hand:')) return HAND_PERCHES[handIndex(place)]?.yaw ?? 0;
  return perchOf(place, env)?.yaw ?? 0;
}

export function distFromEye(p: Vec3): number {
  return Math.hypot(p[0] - EYE[0], p[1] - EYE[1], p[2] - EYE[2]);
}

/** A flight's point at fraction f (0..1): a straight line with an arc on top. */
export function flightPoint(s: BirdsState, from: Place, to: Place, f: number, envIn: StepEnvPerches): Vec3 {
  const env = placeEnv(s, envIn);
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
export function birdPos(s: BirdsState, b: Bird, envIn: StepEnvPerches): Vec3 {
  const env = placeEnv(s, envIn);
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
export function birdYaw(s: BirdsState, b: Bird, envIn: StepEnvPerches): number {
  const env = placeEnv(s, envIn);
  if (b.flight && b.act !== 'takeoff') {
    const a = birdPos(s, b, env);
    const t = placePos(s, b.flight.to, env);
    return Math.atan2(t[0] - a[0], t[2] - a[2]);
  }
  return placeYaw(b.place, env) + b.facing;
}

/**
 * Where a sponsor's product stands while a 'product' deal runs (Riley's doc:
 * the product must be in frame): on the grass below and right of your hand as
 * the phone sees it, so a hand-fed shot at 1× to about 1.5× catches it toward
 * the frame's corner (zoom in to 2× and it's out). Not past the hand: from
 * the phone, your own hand would hide it. The scene puts the can here (its base);
 * the photo checks it's in the shot. In a habitat, its own Slot_product.
 */
export function productSpot(s?: BirdsState): Vec3 {
  const place = s ? placeOf(s) : 'yard';
  const p = place === 'yard' ? PRODUCT : PLACE_SPOTS[place].product;
  return [p[0], p[1], p[2]];
}

/** The yard's spot for a sponsor's seed bag (on the fence post), metres. */
export const YARD_BAG: readonly [number, number, number] = [0.5, 1.12, -4.2];

/** Where a 'sponsor-seed' deal's bag stands: the yard's fence post, or the habitat's Slot_bag. */
export function bagSpot(s?: BirdsState): Vec3 {
  const place = s ? placeOf(s) : 'yard';
  const p = place === 'yard' ? YARD_BAG : PLACE_SPOTS[place].bag;
  return [p[0], p[1], p[2]];
}

/** A can, about 12 cm tall and 6.6 cm wide. */
export const PRODUCT_SIZE = { w: 0.066, h: 0.122 } as const;

export { DEFAULT_PERCHES };
