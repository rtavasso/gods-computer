// TEMPLATE universe: copy this folder to src/universes/<id>/ to start a game.
// Folders starting with _ are never registered, rendered or sampled; the
// contract test runs on this one (tests/universes/template.test.ts) so it
// stays a working example of everything the contract offers.
//
// The game here is deliberately tiny: a ring pulses on a beat; tap on the
// beat. It shows a realtime universe (fine steps while open), inputs judged
// with their exact time (ctx.sinceStep), pausing on blur (onFocusChange), a
// shared constant read as a rule (TIME runs the beat), a stable range, a bot
// whose runs replay exactly, versions with complexity caps, and saves.
//
// Rename everything that says "template". The runbook is
// docs/runbooks/add-universe.md.
import { Decimal, fromSaved, toSaved } from '../../core/bignum.ts';
import type { UniverseBot } from '../../core/bot.ts';
import { geometricCost, pastEdge, type LocalConstantDef, type SharedEffect } from '../../core/constants.ts';
import { nextFloat } from '../../core/rng.ts';
import type { ActResult, Json, UniverseContext, UniverseSim } from '../../core/universe.ts';

export interface TemplateState {
  version: number;
  /** Beat clock, in beats (runs at the BPM, times 2^TIME). */
  beat: number;
  hits: number;
  misses: number;
  combo: number;
  /** Lifetime output, in the universe's own unit. */
  made: Decimal;
  /** True while the player isn't looking (window blurred, computer open). */
  resting: boolean;
  /** The last judgement, for the view: offset from the beat in beats. */
  last: { off: number; hit: boolean } | null;
}

export type TemplateAction = { type: 'tap' };

/** A tap counts within this many beats of the beat. */
export const WINDOW_BEATS = 0.12;

const CONSTANTS: readonly LocalConstantDef[] = [
  {
    id: 'BPM',
    name: 'BPM',
    description: 'Beats per minute. Faster is more output and harder.',
    value: (level) => 60 + 10 * level,
    cost: geometricCost(500, 3),
    maxLevel: 8,
    stable: { min: 60, max: 120 },
  },
];

export const SHARED_EFFECTS: Readonly<Record<string, SharedEffect>> = {
  TIME: { effect: 'The beat runs faster or slower; the timing window stays the same in beats.', stable: { min: -1, max: 1 } },
};

/** Beats per real second under the build. */
export function beatsPerSec(ctx: Pick<UniverseContext, 'constants' | 'shared'>): number {
  return ((ctx.constants.BPM ?? 60) / 60) * 2 ** (ctx.shared.TIME ?? 0);
}

/** What a beat is worth, by version. */
function perHit(state: TemplateState, ctx: UniverseContext): number {
  return (1 + state.combo / 10) * state.version * (pastEdge(SHARED_EFFECTS.TIME, ctx.shared.TIME ?? 0) > 0 ? 0.5 : 1);
}

export const template: UniverseSim<TemplateState, TemplateAction> = {
  id: 'template',
  name: 'Template',
  file: 'template.c',
  tagline: 'A ring that pulses on a beat. Copy me.',
  draft: true,
  tier: 1,
  unlock: { cycles: 1000, complexity: 10 },
  backgroundCost: 20000,
  memory: 1,
  outputUnit: 'beats',
  cyclesPerOutput: 3,
  versions: [
    { version: 1, name: 'pulse', summary: 'One ring.', refactorAt: 8, cap: 10 },
    { version: 2, name: 'double', summary: 'Each hit counts twice.', refactorAt: 16, cap: 20 },
  ],
  stateVersion: 1,
  realtime: { hz: 60 },
  constants: CONSTANTS,
  sharedEffects: SHARED_EFFECTS,

  create(_seed, version) {
    return {
      version: Math.max(1, Math.min(2, Math.floor(version) || 1)),
      beat: 0,
      hits: 0,
      misses: 0,
      combo: 0,
      made: new Decimal(0),
      resting: false,
      last: null,
    };
  },

  simulate(state, dt, ctx) {
    if (!(dt > 0)) return { output: new Decimal(0) };
    state.beat += dt * beatsPerSec(ctx);
    // Unattended, the game plays itself at half the beats: the same for one
    // big step as for many small ones.
    if (!ctx.focused) {
      const out = new Decimal(dt * beatsPerSec(ctx) * 0.5 * state.version);
      state.made = state.made.add(out);
      return { output: out };
    }
    return { output: new Decimal(0) };
  },

  act(state, action, ctx): ActResult {
    if (action.type !== 'tap') return { ok: false, reason: 'unknown' };
    // The exact moment of the tap: the clock at the last step plus the real
    // seconds since then (stamped by the shell, or the bot's `at`).
    const at = state.beat + ctx.sinceStep * beatsPerSec(ctx);
    const off = at - Math.round(at);
    if (Math.abs(off) <= WINDOW_BEATS) {
      state.hits += 1;
      state.combo += 1;
      state.last = { off, hit: true };
      const out = new Decimal(perHit(state, ctx));
      state.made = state.made.add(out);
      return { ok: true, output: out };
    }
    state.misses += 1;
    state.combo = 0;
    state.last = { off, hit: false };
    return { ok: true };
  },

  onFocusChange(state, focused) {
    state.resting = !focused;
  },

  status(state, ctx) {
    return {
      outputPerSec: new Decimal(beatsPerSec(ctx) * 0.5 * state.version),
      health: pastEdge(SHARED_EFFECTS.TIME, ctx.shared.TIME ?? 0) > 0 ? 'fragile' : 'ok',
      detail: `combo ${state.combo}`,
    };
  },

  complexity(state) {
    const cap = template.versions[state.version - 1]!.cap;
    return Math.min(cap, Math.log2(1 + state.hits));
  },

  parseAction(raw) {
    return typeof raw === 'object' && raw !== null && (raw as { type?: unknown }).type === 'tap' ? { type: 'tap' } : null;
  },

  save(s): Json {
    return {
      version: s.version,
      beat: s.beat,
      hits: s.hits,
      misses: s.misses,
      combo: s.combo,
      made: toSaved(s.made),
    };
  },

  load(data) {
    const d = (typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {}) as Record<string, Json>;
    const n = (v: Json | undefined) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
    const s = template.create(0, n(d.version) || 1);
    s.beat = n(d.beat);
    s.hits = Math.floor(n(d.hits));
    s.misses = Math.floor(n(d.misses));
    s.combo = Math.floor(n(d.combo));
    s.made = fromSaved(d.made);
    return s;
  },
};

/**
 * Taps on the beat with a small timing error, like a decent player. It acts
 * in the step the beat falls in, so the error can't reach outside that step
 * (about ±16 ms at 60 Hz): enough for a template. A real game's bot keeps
 * its own error model (see the Number Line spec's timing bots).
 */
export const timingBot: UniverseBot<TemplateState, TemplateAction> = {
  id: 'timing',
  label: 'Timing bot, a few ms off',
  decide(state, ctx, rng, view) {
    const untilBeat = (Math.ceil(state.beat) - state.beat) / beatsPerSec(ctx);
    if (untilBeat >= view.step) return [];
    const at = Math.max(0, Math.min(view.step * 0.999, untilBeat + (nextFloat(rng) * 2 - 1) * 0.008));
    return [{ action: { type: 'tap' }, at }];
  },
};
template.bots = [timingBot];
