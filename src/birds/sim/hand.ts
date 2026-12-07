// The seed hand (Riley's doc, Controls): the arm drifts (fatigue, wind, the
// bird's shifting weight), you counter-steer with the mouse, and birds judge
// how smoothly you do it. Also: twitches, strain and the jerk back, fatigue,
// tremor and the held breath, and the seed change.
//
// The drift is second order (a slowly wandering force the hand's velocity
// follows), so the drift itself is smooth: what reads as jerky to a bird is
// your own correction, and overcorrecting is the main way to fail.
import { HAND } from '../numbers.ts';
import { normal, range, rand } from './rng.ts';
import { modLevel } from './mods.ts';
import type { BirdsState } from './state.ts';
import type { StepInput } from './controls.ts';

export interface HandEvents {
  twitched: boolean;
  jerked: boolean;
  /** The hand finished closing for a seed change (the new seed is in hand). */
  seedChanged: boolean;
}

/** The drift force's spread with fatigue and gear, cm/s. */
export function driftSigma(s: BirdsState): number {
  let g = 1;
  if (s.owned.gloves) g *= 1 - HAND.gloves;
  if (s.owned.brace) g *= 1 - HAND.brace;
  const f = s.hand.fatigue;
  return HAND.driftSigma * (1 + HAND.fatigueGain * f * f) * g;
}

/** Can a bird come to (or stay on) the hand right now? */
export function handReady(s: BirdsState): boolean {
  return s.hand.out && s.hand.changing <= 0 && s.hand.open > 0.95;
}

/** A push on the hand (a bird landing, shifting its weight, a gust), cm/s added to the drift's force. */
export function kickHand(s: BirdsState, x: number, y: number): void {
  if (!s.hand.out) return;
  s.hand.fx += x;
  s.hand.fy += y;
}

/** How much the tremor is damped (breath held) or worse (the rebound): × this. */
export function breathFactor(breath: number): number {
  if (breath > 0) return 1 - (1 - HAND.breathDamp) * breath;
  if (breath < 0) return 1 + HAND.reboundGain * -breath;
  return 1;
}

/** Physiological tremor now (1 = normal): fatigue, an energy drink, the breath. */
export function shakiness(s: BirdsState): number {
  const f = s.hand.fatigue;
  const energy = modLevel(s, 'energy');
  return (1 + HAND.tremorFatigue * f * f * 0.6) * (1 + HAND.energyTremor * energy) * breathFactor(s.hand.breath);
}

/** The held breath: in, held up to a limit, then the rebound (worse) until it's caught. */
function stepBreath(s: BirdsState, want: boolean, dt: number): void {
  const h = s.hand;
  if (h.breath < 0) {
    // catching your breath: it can't be held again until then
    h.breath = Math.min(0, h.breath + dt / HAND.reboundMax);
    return;
  }
  if (want && h.breathHeld < HAND.breathMax) {
    h.breathHeld += dt;
    h.breath = Math.min(1, h.breathHeld / HAND.breathIn);
    if (h.breathHeld > 0.5) s.learned.breath = Math.max(s.learned.breath, 1);
    return;
  }
  if (h.breathHeld > 0) {
    // let go, or ran out: the rebound is as deep as the breath was long
    const depth = Math.min(1, h.breathHeld / HAND.breathMax);
    h.breathHeld = 0;
    h.breath = depth < 0.15 ? 0 : -depth;
  }
}

/** The weather's gusts: every 22–65 s one ramps up, holds, and dies away. */
export function stepWind(s: BirdsState, dt: number): void {
  const w = s.wind;
  if (w.dur > 0) {
    w.t += dt;
    const ramp = HAND.gustRamp;
    const k = w.t < ramp ? w.t / ramp : w.t > w.dur - ramp ? Math.max(0, (w.dur - w.t) / ramp) : 1;
    w.strength = k * k * (3 - 2 * k) * (w.peak / HAND.gustMaxStrength);
    if (w.t >= w.dur) {
      w.dur = 0;
      w.t = 0;
      w.strength = 0;
      w.next = range(s.rng, HAND.gustMin, HAND.gustMax);
    }
    return;
  }
  w.next -= dt;
  if (w.next <= 0) {
    w.t = 0;
    w.dur = 2 * HAND.gustRamp + range(s.rng, HAND.gustHoldMin, HAND.gustHoldMax);
    w.peak = range(s.rng, HAND.gustMinStrength, HAND.gustMaxStrength);
    // mostly across, a little up or down
    w.dir = (rand(s.rng) < 0.5 ? 0 : Math.PI) + range(s.rng, -0.5, 0.5);
  }
}

export function stepHand(s: BirdsState, inp: StepInput, dt: number): HandEvents {
  const h = s.hand;
  const ev: HandEvents = { twitched: false, jerked: false, seedChanged: false };

  // seed change (keys 1-5): only a seed you have; at rest it's instant, held
  // out the hand closes, refills and opens
  const want = inp.seed;
  if (want && want !== s.seedInHand && want !== h.pendingSeed && h.changing <= 0 && s.unlocked[want] && (want === 'millet' || s.portions[want] > 0)) {
    if (!h.out && !inp.handOut) {
      s.seedInHand = want;
      h.pendingSeed = null;
      ev.seedChanged = true;
      s.rev++;
    } else {
      h.pendingSeed = want;
      h.changing = HAND.seedChange;
    }
  }
  if (h.changing > 0) {
    h.changing -= dt;
    if (h.changing <= 0) {
      h.changing = 0;
      if (h.pendingSeed) s.seedInHand = h.pendingSeed;
      h.pendingSeed = null;
      ev.seedChanged = true;
      s.rev++;
    }
  }

  if (inp.handOut && !h.out) s.learned.out++;
  h.out = inp.handOut;
  const wantOpen = h.out && h.changing <= 0 ? 1 : 0;
  h.open += Math.sign(wantOpen - h.open) * Math.min(Math.abs(wantOpen - h.open), dt / 0.35);

  stepBreath(s, inp.breath, dt);
  h.shakiness = shakiness(s);
  h.sinceJerk += dt;
  const fat = h.fatigue;
  h.sag = HAND.sagMax * fat * fat + HAND.watchSag * modLevel(s, 'watch');

  if (!h.out) {
    // resting at your side: the arm recovers, the offset settles
    h.fatigue = Math.max(0, h.fatigue - HAND.fatigueRecover * dt);
    const k = Math.exp(-4 * dt);
    h.x *= k;
    h.y *= k;
    h.fx = h.fy = h.dx = h.dy = h.ux = h.uy = h.vx = h.vy = 0;
    h.motion *= Math.exp(-dt / HAND.motionSmooth);
    h.jerk *= Math.exp(-dt / HAND.jerkSmooth);
    h.tremor = 0;
    h.strained = false;
    if (h.twitchAt < s.t + HAND.twitchMin) h.twitchAt = s.t + range(s.rng, HAND.twitchMin, HAND.twitchMax);
    return ev;
  }

  // the drift's force wanders (Ornstein–Uhlenbeck)
  const tauF = HAND.driftForceTau;
  const k = Math.sqrt((2 * dt) / tauF) * driftSigma(s);
  h.fx += (-h.fx / tauF) * dt + k * normal(s.rng);
  h.fy += (-h.fy / tauF) * dt + k * normal(s.rng);

  // a twitch: a warning shake, then a surge you have to answer
  const untilTwitch = h.twitchAt - s.t;
  const warn = untilTwitch > 0 && untilTwitch < HAND.twitchWarn ? 1 - untilTwitch / HAND.twitchWarn : 0;
  if (untilTwitch <= 0) {
    const a = rand(s.rng) * Math.PI * 2;
    h.fx += Math.cos(a) * HAND.twitchKick;
    h.fy += Math.sin(a) * HAND.twitchKick;
    h.dx += Math.cos(a) * HAND.twitchSurge;
    h.dy += Math.sin(a) * HAND.twitchSurge;
    h.twitchAt = s.t + range(s.rng, HAND.twitchMin, HAND.twitchMax);
    ev.twitched = true;
  }

  // the hand's drift velocity follows the force, the wind and the sag
  const gust = s.wind.strength * HAND.gustMaxStrength;
  const gx = gust * Math.cos(s.wind.dir);
  const gy = gust * Math.sin(s.wind.dir);
  const kv = Math.min(1, dt / HAND.driftVelTau);
  h.dx += (h.fx + gx - h.dx) * kv;
  h.dy += (h.fy + gy - h.sag - h.dy) * kv;

  // your correction, through the arm's lag; none while your eyes are on the phone
  const attention = 1 - s.phone.look;
  const tx = (inp.steerX * attention) / dt;
  const ty = (inp.steerY * attention) / dt;
  const ku = Math.min(1, dt / HAND.steerTau);
  h.ux += (tx - h.ux) * ku;
  h.uy += (ty - h.uy) * ku;
  if (inp.steerX !== 0 || inp.steerY !== 0) s.learned.steer += Math.hypot(inp.steerX, inp.steerY);

  const pvx = h.vx;
  const pvy = h.vy;
  h.vx = h.dx + h.ux - HAND.pullBack * h.x;
  h.vy = h.dy + h.uy - HAND.pullBack * h.y;
  h.x += h.vx * dt;
  h.y += h.vy * dt;
  const speed = Math.hypot(h.vx, h.vy);
  const accel = Math.hypot(h.vx - pvx, h.vy - pvy) / dt;
  h.motion += (speed - h.motion) * Math.min(1, dt / HAND.motionSmooth);
  h.jerk += (accel - h.jerk) * Math.min(1, dt / HAND.jerkSmooth);
  h.tremor = Math.max(warn, Math.min(1, 0.12 * h.shakiness));

  const off = Math.hypot(h.x, h.y);
  h.strained = off > HAND.strainAt;
  if (off > HAND.jerkAt) {
    // the arm gives: the hand jerks back to rest
    h.x = h.y = 0;
    h.fx = h.fy = h.dx = h.dy = h.ux = h.uy = 0;
    h.vx = h.vy = 0;
    h.motion = 12;
    h.jerk = 400;
    h.sinceJerk = 0;
    ev.jerked = true;
  }

  const mood = HAND.moodTire0 - HAND.moodTireGain * s.mood.level;
  const rate = HAND.fatigueRate * (h.strained ? HAND.strainFatigue : 1) * (s.owned.brace ? 1 - HAND.braceFatigue : 1) * mood * (1 + 0.5 * modLevel(s, 'watch'));
  h.fatigue = Math.min(1, h.fatigue + rate * dt);
  return ev;
}
