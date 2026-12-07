// The seed hand: drift, twitches, your steadying, strain, fatigue, seed change.
import { HAND } from '../numbers.ts';
import { normal, range, rand } from './rng.ts';
import type { BirdsState } from './state.ts';
import type { StepInput } from './controls.ts';

export interface HandEvents {
  twitched: boolean;
  jerked: boolean;
  /** The hand finished closing for a seed change (the new seed is in hand). */
  seedChanged: boolean;
}

/** Drift spread with fatigue and gear, cm/s. */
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

  h.out = inp.handOut;
  const wantOpen = h.out && h.changing <= 0 ? 1 : 0;
  h.open += Math.sign(wantOpen - h.open) * Math.min(Math.abs(wantOpen - h.open), dt / 0.35);

  h.sinceJerk += dt;

  if (!h.out) {
    // resting at your side: the arm recovers, the offset settles
    h.fatigue = Math.max(0, h.fatigue - HAND.fatigueRecover * dt);
    h.x *= Math.exp(-4 * dt);
    h.y *= Math.exp(-4 * dt);
    h.dx = h.dy = h.ux = h.uy = h.vx = h.vy = 0;
    h.motion *= Math.exp(-dt / HAND.motionSmooth);
    h.tremor = 0;
    h.strained = false;
    if (h.twitchAt < s.t + HAND.twitchMin) h.twitchAt = s.t + range(s.rng, HAND.twitchMin, HAND.twitchMax);
    return ev;
  }

  // drift: an Ornstein–Uhlenbeck velocity
  const tau = HAND.driftTau;
  const sig = driftSigma(s);
  const k = Math.sqrt((2 * dt) / tau) * sig;
  h.dx += (-h.dx / tau) * dt + k * normal(s.rng);
  h.dy += (-h.dy / tau) * dt + k * normal(s.rng);

  // twitch: warning shake, then a kick
  const untilTwitch = h.twitchAt - s.t;
  h.tremor = untilTwitch > 0 && untilTwitch < HAND.twitchWarn ? 1 - untilTwitch / HAND.twitchWarn : 0;
  if (untilTwitch <= 0) {
    const a = rand(s.rng) * Math.PI * 2;
    h.dx += Math.cos(a) * HAND.twitchKick;
    h.dy += Math.sin(a) * HAND.twitchKick;
    h.twitchAt = s.t + range(s.rng, HAND.twitchMin, HAND.twitchMax);
    ev.twitched = true;
  }

  // your steadying
  if (inp.thumb) {
    h.ux = (inp.thumb.dx * HAND.thumbGain) / dt;
    h.uy = (inp.thumb.dy * HAND.thumbGain) / dt;
  } else {
    // a nudge builds a counter-lean that holds once you let go, fading slowly
    let sx = inp.steerX;
    let sy = inp.steerY;
    const n = Math.hypot(sx, sy);
    if (n > 1) {
      sx /= n;
      sy /= n;
    }
    const fade = Math.exp(-dt / HAND.leanHold);
    h.ux = sx !== 0 ? h.ux + sx * HAND.leanAccel * dt : h.ux * fade;
    h.uy = sy !== 0 ? h.uy + sy * HAND.leanAccel * dt : h.uy * fade;
    const un = Math.hypot(h.ux, h.uy);
    if (un > HAND.leanMax) {
      h.ux *= HAND.leanMax / un;
      h.uy *= HAND.leanMax / un;
    }
  }

  h.vx = h.dx + h.ux - HAND.pullBack * h.x;
  h.vy = h.dy + h.uy - HAND.pullBack * h.y;
  h.x += h.vx * dt;
  h.y += h.vy * dt;
  const speed = Math.hypot(h.vx, h.vy);
  h.motion += (speed - h.motion) * Math.min(1, dt / HAND.motionSmooth);

  const off = Math.hypot(h.x, h.y);
  h.strained = off > HAND.strainAt;
  if (off > HAND.jerkAt) {
    // the arm gives: the hand jerks back to rest
    h.x = h.y = 0;
    h.dx = h.dy = h.ux = h.uy = 0;
    h.motion = 12;
    h.sinceJerk = 0;
    ev.jerked = true;
  }

  const rate = HAND.fatigueRate * (h.strained ? HAND.strainFatigue : 1) * (s.owned.brace ? 1 - HAND.braceFatigue : 1);
  h.fatigue = Math.min(1, h.fatigue + rate * dt);
  return ev;
}
