// The camera hand (Riley's doc, Controls): a key raises the phone, faster the
// longer it's held (too fast spooks the bird), another lowers it; the shot
// follows the palm with key nudges for framing; the wheel zooms; the click
// opens a short exposure that jolts the phone (pressing the shutter adds
// shake), and what moves during it is the photo's blur. Tab brings the phone
// close to read Avian, which takes your eyes (and the mouse) off the seed hand.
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

/** The aim that frames the palm (a bird on it a little above). */
export function palmAim(s: BirdsState): { yaw: number; pitch: number } {
  const p = palmPos(s);
  return aimAt([p[0] + 0.02, p[1] + 0.05, p[2]]);
}

export function aimAtPalm(s: BirdsState): void {
  const a = palmAim(s);
  s.phone.yaw = a.yaw;
  s.phone.pitch = a.pitch;
}

export interface PhoneEvents {
  /** The shutter was pressed this step (an exposure began: the click). */
  shutter: boolean;
  /** Exposures that ended this step: a photo each. */
  shots: number;
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function stepPhone(s: BirdsState, inp: StepInput, dt: number): PhoneEvents {
  const p = s.phone;
  const ev: PhoneEvents = { shutter: false, shots: 0 };
  const stab = s.owned.stabilizer ? 0.5 : 1;

  // look: the phone close, to read Avian (it comes down from a raise first)
  const lookTarget = inp.look ? 1 : 0;
  if (inp.look && p.look < 0.05) s.learned.look++;
  p.look += Math.sign(lookTarget - p.look) * Math.min(Math.abs(lookTarget - p.look), dt * PHONE.lookRate);

  // raise and lower: the raise key speeds up the longer it's held
  const before = p.raise;
  let dir = inp.look ? -1 : Math.sign(inp.raise);
  if (dir > 0 && p.look > 0.05) dir = 0;
  if (dir > 0) {
    p.raiseHeld += dt;
    const rate = Math.min(PHONE.raiseMaxRate, PHONE.raiseBase + PHONE.raiseRamp * p.raiseHeld);
    p.raise = Math.min(1, p.raise + rate * dt);
  } else {
    p.raiseHeld = 0;
    if (dir < 0) p.raise = Math.max(0, p.raise - PHONE.lowerRate * dt);
  }
  p.raising = dir;
  const inst = (p.raise - before) / dt;
  p.raiseRate += (inst - p.raiseRate) * Math.min(1, dt / PHONE.raiseSmooth);
  if (p.raise >= 1 && before < 1) {
    p.sinceRaised = 0;
    s.learned.raise++;
  } else if (p.raise >= 1) p.sinceRaised += dt;
  p.raised = p.raise > 0.98;

  // shake: moving it, settling after the raise, the hand's tremor, the shutter's jolt
  const moving = Math.min(1, Math.abs(p.raiseRate) / 1.5) * PHONE.shake * stab;
  const settle = p.raise >= 1 ? PHONE.shake * stab * Math.max(0, 1 - p.sinceRaised / (PHONE.settle * stab)) : 0;
  const tremor = 0.1 * s.hand.shakiness * (s.owned.stabilizer ? 0.6 : 1);
  p.jolt *= Math.exp(-dt / 0.12);
  p.shake = p.raise > 0 ? Math.min(1.5, Math.max(moving, settle) + tremor + p.jolt) : 0;
  const t = s.t;
  p.shakeYaw = p.shake * 0.03 * (Math.sin(t * 23.1) + 0.6 * Math.sin(t * 41.7 + 1.3));
  p.shakePitch = p.shake * 0.03 * (Math.sin(t * 19.4 + 0.7) + 0.6 * Math.sin(t * 37.3 + 2.1));

  // aim: the palm, plus your framing
  const z = Math.max(1, p.zoom);
  if (p.raise > 0) {
    p.frameYaw = clamp(p.frameYaw - (inp.frameX * PHONE.frameRate * dt) / z, -PHONE.frameMax, PHONE.frameMax);
    p.framePitch = clamp(p.framePitch + (inp.frameY * PHONE.frameRate * dt) / z, -PHONE.frameMax, PHONE.frameMax);
  } else if (p.raise <= 0 && dir <= 0) {
    p.frameYaw = 0;
    p.framePitch = 0;
  }
  const a = palmAim(s);
  const ty = clamp(a.yaw + p.frameYaw, -YAW_LIMIT, YAW_LIMIT);
  const tp = clamp(a.pitch + p.framePitch, PITCH_MIN, PITCH_MAX);
  const py = p.yaw;
  const pp = p.pitch;
  const kf = Math.min(1, dt / PHONE.followTau);
  p.yaw += (ty - p.yaw) * kf;
  p.pitch += (tp - p.pitch) * kf;
  const turn = (Math.hypot(p.yaw - py, p.pitch - pp) / dt) * (180 / Math.PI);
  p.turnSpeed += (turn - p.turnSpeed) * Math.min(1, dt / PHONE.turnSmooth);

  // zoom
  if (inp.zoomTo > 0) p.zoom = inp.zoomTo;
  else p.zoom *= inp.zoomBy;
  p.zoom = clamp(p.zoom, 1, zoomMax(s));

  // an exposure under way: gather what moves, and end it
  if (p.exposure > 0) {
    p.expN++;
    // your real mouse during the exposure (Riley's doc: blur comes from the player's real hand), and a little of the drift under it
    const mouse = (Math.hypot(inp.steerX, inp.steerY) / dt) * (1 - p.look);
    p.expHand += mouse + (s.hand.out ? 0.3 * Math.hypot(s.hand.dx, s.hand.dy) : 0);
    p.expTurn += p.turnSpeed;
    p.expShake += p.shake;
    p.exposure -= dt;
    if (p.exposure <= 1e-6) {
      p.exposure = 0;
      ev.shots++;
    }
  }

  // the shutter: single shots, or burst while held
  p.cooldown = Math.max(0, p.cooldown - dt);
  p.sinceShot += dt;
  const ready = p.raise >= 0.98 && p.look < 0.05;
  const press = inp.shutter && !p.shutterHeld;
  let fire = false;
  if (ready && p.cooldown <= 1e-6 && p.exposure <= 0) {
    if (press) {
      fire = true;
      p.burstLeft = s.owned.burst ? PHONE.burstMax - 1 : 0;
      p.cooldown = s.owned.burst ? 1 / PHONE.burstRate : PHONE.cooldown;
    } else if (inp.shutter && p.burstLeft > 0) {
      fire = true;
      p.burstLeft--;
      p.cooldown = 1 / PHONE.burstRate;
    }
  }
  if (!inp.shutter) p.burstLeft = 0;
  p.shutterHeld = inp.shutter;
  if (fire) {
    ev.shutter = true;
    p.sinceShot = 0;
    p.exposure = PHONE.exposure;
    p.expN = 0;
    p.expHand = 0;
    p.expTurn = 0;
    p.expShake = 0;
    // pressing the shutter jolts the phone (a held breath steadies the press a little)
    p.jolt += PHONE.shutterShake * stab * (1 - 0.5 * Math.max(0, s.hand.breath));
  }
  return ev;
}

/** What moved during the last exposure, averaged: your mouse (cm/s of correction) and the drift, turn °/s, shake. */
export function exposureMotion(s: BirdsState): { hand: number; turn: number; shake: number } {
  const p = s.phone;
  const n = Math.max(1, p.expN);
  return { hand: p.expHand / n, turn: p.expTurn / n, shake: p.expShake / n };
}
