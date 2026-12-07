// The phone hand: raising and lowering, the shake after a raise, aim, zoom,
// the shutter (single shots and burst).
import { PHONE, PHONE_EYE } from '../numbers.ts';
import { palmPos } from './places.ts';
import type { BirdsState } from './state.ts';
import type { StepInput } from './controls.ts';

export const YAW_LIMIT = 1.25;
export const PITCH_MIN = -1.1;
export const PITCH_MAX = 0.9;

export function zoomMax(s: BirdsState): number {
  return s.owned.lens ? PHONE.zoomMaxLens : PHONE.zoomMax;
}

/** Aim from the phone's camera at a point. */
export function aimAt(p: readonly [number, number, number]): { yaw: number; pitch: number } {
  const dx = p[0] - PHONE_EYE[0];
  const dy = p[1] - PHONE_EYE[1];
  const dz = p[2] - PHONE_EYE[2];
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

export function aimAtPalm(s: BirdsState): void {
  const p = palmPos(s);
  const a = aimAt([p[0] + 0.02, p[1] + 0.05, p[2]]);
  s.phone.yaw = a.yaw;
  s.phone.pitch = a.pitch;
}

/** Steps the phone; returns how many shots the shutter fired this step (0 or 1). */
export function stepPhone(s: BirdsState, inp: StepInput, dt: number): number {
  const p = s.phone;
  const stab = s.owned.stabilizer ? 0.5 : 1;
  if (inp.phoneRaised && !p.raised && p.raise <= 0) aimAtPalm(s);
  p.raised = inp.phoneRaised;
  const was = p.raise;
  p.raise = Math.max(0, Math.min(1, p.raise + (p.raised ? 1 : -1) * (dt / PHONE.raiseTime)));
  if (p.raise >= 1 && was < 1) {
    p.sinceRaised = 0;
  } else if (p.raise >= 1) {
    p.sinceRaised += dt;
  }
  if (p.raise >= 1) {
    const settle = PHONE.settle * stab;
    p.shake = PHONE.shake * stab * Math.max(0, 1 - p.sinceRaised / settle);
  } else {
    p.shake = p.raise > 0 ? PHONE.shake * stab : 0;
  }
  // the shake as a small wobble of the aim (deterministic in time)
  const t = s.t;
  p.shakeYaw = p.shake * 0.03 * (Math.sin(t * 23.1) + 0.6 * Math.sin(t * 41.7 + 1.3));
  p.shakePitch = p.shake * 0.03 * (Math.sin(t * 19.4 + 0.7) + 0.6 * Math.sin(t * 37.3 + 2.1));

  // aim
  if (p.raise > 0) {
    p.yaw = Math.max(-YAW_LIMIT, Math.min(YAW_LIMIT, p.yaw + inp.aimYaw));
    p.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, p.pitch + inp.aimPitch));
  }
  const inst = (Math.hypot(inp.aimYaw, inp.aimPitch) / dt) * (180 / Math.PI);
  p.turnSpeed += (inst - p.turnSpeed) * Math.min(1, dt / PHONE.turnSmooth);

  // zoom
  if (inp.zoomTo > 0) p.zoom = inp.zoomTo;
  else p.zoom *= inp.zoomBy;
  p.zoom = Math.max(1, Math.min(zoomMax(s), p.zoom));

  // shutter
  p.cooldown = Math.max(0, p.cooldown - dt);
  p.sinceShot += dt;
  let shots = 0;
  const ready = p.raise >= 1;
  const press = inp.shutter && !p.shutterHeld;
  if (ready && p.cooldown <= 1e-6) {
    if (press) {
      shots = 1;
      p.burstLeft = s.owned.burst ? PHONE.burstMax - 1 : 0;
      p.cooldown = s.owned.burst ? 1 / PHONE.burstRate : PHONE.cooldown;
    } else if (inp.shutter && p.burstLeft > 0) {
      shots = 1;
      p.burstLeft--;
      p.cooldown = 1 / PHONE.burstRate;
    }
  }
  if (!inp.shutter) p.burstLeft = 0;
  p.shutterHeld = inp.shutter;
  if (shots) p.sinceShot = 0;
  return shots;
}
