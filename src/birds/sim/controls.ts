// What the player does in one step, as the sim sees it. src/birds/input.ts
// turns keys, mouse and touch into this (docs/universes/birds.md "Controls").
import type { SeedId } from '../species.ts';

export interface StepInput {
  /** The seed hand held out (true) or resting (false). */
  handOut: boolean;
  /** Your correction of the seed hand this step, cm (x right, y up): the mouse under pointer lock, or a touch thumb. */
  steerX: number;
  steerY: number;
  /** Change the seed in hand. */
  seed: SeedId | null;
  /** The camera hand: +1 raise key held, −1 lower key held, 0 neither (the phone stays where it is). */
  raise: number;
  /** Framing keys held, each −1 … 1 (x right, y up): nudge the shot away from the palm. */
  frameX: number;
  frameY: number;
  /** Zoom: multiply by this (1 = no change), or set to `zoomTo` when > 0. */
  zoomBy: number;
  zoomTo: number;
  /** The shutter is held. */
  shutter: boolean;
  /** Breath held. */
  breath: boolean;
  /** The phone brought close to read Avian (the mouse leaves the seed hand). */
  look: boolean;
}

export function emptyInput(): StepInput {
  return { handOut: false, steerX: 0, steerY: 0, seed: null, raise: 0, frameX: 0, frameY: 0, zoomBy: 1, zoomTo: 0, shutter: false, breath: false, look: false };
}
