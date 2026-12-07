// What the player does in one step, as the sim sees it. src/birds/input.ts
// turns keys, mouse and touch into this.
import type { SeedId } from '../species.ts';

export interface StepInput {
  /** The seed hand held out (true) or resting (false). */
  handOut: boolean;
  /** Keyboard nudge direction, each axis −1 … 1 (x right, y up). */
  steerX: number;
  steerY: number;
  /** Touch: the steadying thumb's movement this step, px (x right, y up), or null when no thumb is down. */
  thumb: { dx: number; dy: number } | null;
  /** Change the seed in hand. */
  seed: SeedId | null;
  /** The phone wanted raised. */
  phoneRaised: boolean;
  /** Aim change this step, radians (yaw + left, pitch + up). */
  aimYaw: number;
  aimPitch: number;
  /** Zoom: multiply by this (1 = no change), or set to `zoomTo` when > 0. */
  zoomBy: number;
  zoomTo: number;
  /** The shutter is held. */
  shutter: boolean;
}

export function emptyInput(): StepInput {
  return { handOut: false, steerX: 0, steerY: 0, thumb: null, seed: null, phoneRaised: false, aimYaw: 0, aimPitch: 0, zoomBy: 1, zoomTo: 0, shutter: false };
}
