// Hello, World v1 ("putchar"): God's first program. Almost nothing in it.
//
// Core play: press keys (or tap) to print "Hello, World!" one character at a
// time. Every finished line goes to stdout, which the computer compiles into
// cycles. Characters typed are also bytes, the universe's own currency, spent
// on a better keyboard and on a for loop that types by itself.
//
// Constants God edits (from the computer, with cycles):
//   PRINT_SPEED  chars per keystroke and per loop tick (×). Stable up to 6.
//                Past 6 the program runs faster but builds up instability and
//                segfaults at 100% (fine-tuning pushback); restart by hand.
//   OUTPUT_RATE  stdout lines per finished line (×2 per level).
//   LINE_LENGTH  how much of "Hello, World!" God bothers to print (13 → 1).
//
// Design notes and numbers: docs/universes/hello-world.md
import { Decimal, fromSaved, toSaved } from '../../core/bignum.ts';
import { geometricCost, type LocalConstantDef } from '../../core/constants.ts';
import { pick } from '../../core/rng.ts';
import type { ActResult, Json, UniverseContext, UniverseSim, UniverseStatus } from '../../core/universe.ts';

export const TARGET = 'Hello, World!';
export const STABLE_SPEED = 6;
/** Instability per second at one point of PRINT_SPEED past the stable edge. */
export const INSTABILITY_RATE = 5;
export const INSTABILITY_EXPONENT = 1.5;
/** Instability shed per second while inside the stable range. */
export const INSTABILITY_DECAY = 20;
export const MAX_KEYS_PER_ACTION = 30;

export interface HelloState {
  /** Spendable in-universe currency: one byte per character typed. */
  bytes: Decimal;
  /** Lifetime characters typed. */
  chars: Decimal;
  /** Lifetime lines finished. */
  lines: Decimal;
  /** Characters into the current line. */
  progress: number;
  keyboard: number;
  loop: number;
  /** 0–100. At 100 the program segfaults. */
  instability: number;
  crashed: boolean;
  crashes: number;
  keystrokes: number;
}

export type HelloAction =
  | { type: 'type'; count: number }
  | { type: 'buy'; upgrade: HelloUpgradeId }
  | { type: 'restart' };

export type HelloUpgradeId = 'keyboard' | 'loop';

export interface HelloUpgradeDef {
  id: HelloUpgradeId;
  name: string;
  description: string;
  cost(level: number): Decimal;
  maxLevel: number;
}

export const UPGRADES: Record<HelloUpgradeId, HelloUpgradeDef> = {
  keyboard: {
    id: 'keyboard',
    name: 'Better keyboard',
    description: '+1 character per keystroke',
    cost: geometricCost(10, 1.5),
    maxLevel: 60,
  },
  loop: {
    id: 'loop',
    name: 'for (;;) putchar',
    description: '+1 character per second, typed by itself while running',
    cost: geometricCost(25, 1.45),
    maxLevel: 120,
  },
};

export const CONSTANTS: readonly LocalConstantDef[] = [
  {
    id: 'PRINT_SPEED',
    name: 'PRINT_SPEED',
    description: 'Characters per keystroke and per loop tick, multiplied. Stable up to 6.',
    value: (level) => 1 + level,
    cost: geometricCost(20, 1.9),
    maxLevel: 14,
    stable: { min: 1, max: STABLE_SPEED },
  },
  {
    id: 'OUTPUT_RATE',
    name: 'OUTPUT_RATE',
    description: 'Lines sent to stdout for every line finished.',
    value: (level) => 2 ** level,
    cost: geometricCost(40, 3.2),
    maxLevel: 60,
  },
  {
    id: 'LINE_LENGTH',
    name: 'LINE_LENGTH',
    description: 'How much of "Hello, World!" gets printed before the line counts.',
    value: (level) => TARGET.length - level,
    cost: geometricCost(75, 2.5),
    maxLevel: TARGET.length - 1,
    display: (v) => `${v}  /* "${TARGET.slice(0, v)}" */`,
  },
];

function speedOf(ctx: UniverseContext): number {
  return ctx.constants.PRINT_SPEED ?? 1;
}
function lineLengthOf(ctx: UniverseContext): number {
  return Math.max(1, Math.round(ctx.constants.LINE_LENGTH ?? TARGET.length));
}
function outputRateOf(ctx: UniverseContext): number {
  return ctx.constants.OUTPUT_RATE ?? 1;
}

export function charsPerKey(state: HelloState, ctx: UniverseContext): number {
  return (1 + state.keyboard) * speedOf(ctx);
}
export function loopCharsPerSec(state: HelloState, ctx: UniverseContext): number {
  return state.loop * speedOf(ctx);
}
export function instabilityPerSec(ctx: UniverseContext): number {
  const excess = Math.max(0, speedOf(ctx) - STABLE_SPEED);
  return excess > 0 ? INSTABILITY_RATE * excess ** INSTABILITY_EXPONENT : -INSTABILITY_DECAY;
}

/** Type `chars` characters; returns stdout lines produced. */
function addChars(state: HelloState, chars: number, ctx: UniverseContext): Decimal {
  if (chars <= 0) return new Decimal(0);
  const len = lineLengthOf(ctx);
  state.bytes = state.bytes.add(chars);
  state.chars = state.chars.add(chars);
  const total = state.progress + chars;
  if (total < len) {
    state.progress = total;
    return new Decimal(0);
  }
  const lines = Math.floor(total / len);
  state.progress = total - lines * len;
  if (state.progress < 1e-9) state.progress = 0;
  state.lines = state.lines.add(lines);
  return new Decimal(lines).mul(outputRateOf(ctx));
}

const BUG_REPORTS = [
  'the world keeps ending mid-sentence',
  'everything stopped and someone mentioned a core dump',
  'we were halfway through "Hello" and then nothing',
  'please slow down, the letters are coming out sideways',
  'is the universe supposed to be this loud?',
  'segfault again. third time this week',
];

function crash(state: HelloState, ctx: UniverseContext): void {
  state.crashed = true;
  state.instability = 100;
  state.crashes += 1;
  ctx.log('hello.c: Segmentation fault (core dumped)', 'system');
  ctx.log(`Bug #${state.crashes} filed by an inhabitant of hello.c: "${pick(ctx.rng, BUG_REPORTS)}"`, 'bug');
}

export const helloWorld: UniverseSim<HelloState, HelloAction> = {
  id: 'hello-world',
  name: 'Hello, World',
  file: 'hello.c',
  tagline: "God's first program. Almost nothing in it.",
  outputUnit: 'lines',
  latestVersion: 1,
  stateVersion: 1,
  constants: CONSTANTS,
  sharedResponses: {},

  create(): HelloState {
    return {
      bytes: new Decimal(0),
      chars: new Decimal(0),
      lines: new Decimal(0),
      progress: 0,
      keyboard: 0,
      loop: 0,
      instability: 0,
      crashed: false,
      crashes: 0,
      keystrokes: 0,
    };
  },

  simulate(state, dt, ctx) {
    if (state.crashed || dt <= 0) return { output: new Decimal(0) };
    const dInst = instabilityPerSec(ctx);
    let runDt = dt;
    let crashes = false;
    if (dInst > 0) {
      const toCrash = (100 - state.instability) / dInst;
      if (toCrash <= dt) {
        runDt = Math.max(0, toCrash);
        crashes = true;
      } else {
        state.instability += dInst * dt;
      }
    } else {
      state.instability = Math.max(0, state.instability + dInst * dt);
    }
    const output = addChars(state, loopCharsPerSec(state, ctx) * runDt, ctx);
    if (crashes) crash(state, ctx);
    return { output };
  },

  act(state, action, ctx): ActResult {
    switch (action.type) {
      case 'type': {
        if (state.crashed) return { ok: false, reason: 'crashed' };
        const n = Math.max(0, Math.min(MAX_KEYS_PER_ACTION, Math.floor(action.count)));
        if (n === 0) return { ok: false, reason: 'no keys' };
        state.keystrokes += n;
        return { ok: true, output: addChars(state, n * charsPerKey(state, ctx), ctx) };
      }
      case 'buy': {
        const def = UPGRADES[action.upgrade];
        const level = state[action.upgrade];
        if (level >= def.maxLevel) return { ok: false, reason: 'max level' };
        const cost = def.cost(level);
        if (state.bytes.lt(cost)) return { ok: false, reason: 'not enough bytes' };
        state.bytes = state.bytes.sub(cost);
        state[action.upgrade] = level + 1;
        return { ok: true };
      }
      case 'restart': {
        if (!state.crashed) return { ok: false, reason: 'not crashed' };
        state.crashed = false;
        state.instability = 0;
        state.progress = 0;
        ctx.log('$ ./hello  (restarted)', 'system');
        return { ok: true };
      }
    }
  },

  onConstantChange(_state, id, value, ctx) {
    if (id === 'LINE_LENGTH') {
      const said = TARGET.slice(0, value);
      ctx.log(`An inhabitant of hello.c notices the world now ends at "${said}"`, 'universe');
    } else if (id === 'PRINT_SPEED' && value > STABLE_SPEED) {
      ctx.log(`hello.c: warning: PRINT_SPEED ${value} is past the stable range (≤ ${STABLE_SPEED})`, 'system');
    }
  },

  status(state, ctx): UniverseStatus {
    const outputPerSec = new Decimal(loopCharsPerSec(state, ctx) / lineLengthOf(ctx)).mul(outputRateOf(ctx));
    if (state.crashed) return { outputPerSec: new Decimal(0), health: 'crashed', detail: 'segfault: restart needed' };
    if (instabilityPerSec(ctx) > 0 || state.instability > 0) {
      return { outputPerSec, health: 'fragile', detail: `instability ${Math.floor(state.instability)}%` };
    }
    return { outputPerSec, health: 'ok', detail: 'stable' };
  },

  parseAction(raw): HelloAction | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const a = raw as Record<string, unknown>;
    if (a.type === 'type' && typeof a.count === 'number' && Number.isFinite(a.count)) {
      return { type: 'type', count: a.count };
    }
    if (a.type === 'buy' && (a.upgrade === 'keyboard' || a.upgrade === 'loop')) {
      return { type: 'buy', upgrade: a.upgrade };
    }
    if (a.type === 'restart') return { type: 'restart' };
    return null;
  },

  save(state): Json {
    return {
      bytes: toSaved(state.bytes),
      chars: toSaved(state.chars),
      lines: toSaved(state.lines),
      progress: state.progress,
      keyboard: state.keyboard,
      loop: state.loop,
      instability: state.instability,
      crashed: state.crashed,
      crashes: state.crashes,
      keystrokes: state.keystrokes,
    };
  },

  load(data): HelloState {
    const d = (typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {}) as Record<string, Json>;
    const num = (v: Json | undefined, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
    return {
      bytes: fromSaved(d.bytes),
      chars: fromSaved(d.chars),
      lines: fromSaved(d.lines),
      progress: Math.max(0, num(d.progress)),
      keyboard: Math.max(0, Math.floor(num(d.keyboard))),
      loop: Math.max(0, Math.floor(num(d.loop))),
      instability: Math.min(100, Math.max(0, num(d.instability))),
      crashed: d.crashed === true,
      crashes: Math.max(0, Math.floor(num(d.crashes))),
      keystrokes: Math.max(0, Math.floor(num(d.keystrokes))),
    };
  },
};
