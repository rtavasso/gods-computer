// A whole run of God's Computer, played by a simulated player through the
// real engine: hello.c typed by hand, every other universe played by its own
// bot, and the computer's choices (writing, hardware, constants, parts,
// bins, pipes, Refactor, Reflection) made by a simple greedy policy. It
// measures the idle layer's pacing (D-032 §7) against balance/run-targets.json.
//
//   npm run whole-run                 every player, a table and the targets
//   npm run whole-run -- --player=x   one player, with its full timeline
//
// Writes reports/out/whole-run.json. Exit code 1 when a target fails.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Decimal } from '../src/core/bignum.ts';
import type { UniverseBot } from '../src/core/bot.ts';
import {
  advance,
  canRefactor,
  canReflect,
  constantCost,
  contextFor,
  cyclesPerOutput,
  cyclesPerSec,
  dispatch,
  exposeCheck,
  exposedConstants,
  godComplexity,
  grantValue,
  newGame,
  outputMult,
  outputRate,
  partCap,
  partCost,
  partLevel,
  pastStableEdge,
  pipeFlow,
  pipeFrom,
  pipeLimit,
  pipeProblem,
  pipesEnabled,
  patchBayOpen,
  respecPlan,
  sharedUnlocked,
  materialOf,
  memoryTotal,
  miningRate,
  tierLocked,
  tierPrice,
  tiers,
  metaLevel,
  routeOf,
  stepSize,
  tuneFit,
  upgradeCost,
  upgradeLevel,
  visibleParts,
  visibleUpgrades,
  writeCheck,
  universeComplexity,
  type Action,
} from '../src/core/engine.ts';
import { META_CONSTANTS, REFLECT_AT, insightFor } from '../src/core/meta.ts';
import { backgroundMult, clockMult, type PartDef } from '../src/core/parts.ts';
import { faderId, isInstall } from '../src/core/computer.ts';
import { WRITE_MATERIAL } from '../src/core/progression.ts';
import { catchUp } from '../src/core/offline.ts';
import { UNIVERSES, universeById } from '../src/core/registry.ts';
import { createRng } from '../src/core/rng.ts';
import { botInputs } from '../src/core/solo.ts';
import type { GameState } from '../src/core/state.ts';
import { UPGRADES, type HelloState, type HelloUpgradeId } from '../src/universes/hello-world/sim.ts';
import { timingBot } from '../src/universes/number-line/bot.sim.ts';
import { trackOpen, type NLState } from '../src/universes/number-line/sim.ts';

const ROOT = join(import.meta.dirname, '..');
const HELLO = 'hello-world';

export interface Player {
  id: string;
  label: string;
  /** Seconds playing, then seconds away, repeating (away 0: always playing). */
  session: number;
  away: number;
  /** Simulated seconds the run lasts. */
  duration: number;
  /** hello.c keystrokes a second. */
  taps: number;
  /** How well the player plays the games: which of each game's bots plays it (BOT_BY_SKILL). */
  skill: 'casual' | 'good';
  /** Uses the idle layer: bins for parts (the workbench), pipes (/bin/sh). Every player bins what a write needs. */
  bins: boolean;
  pipes: boolean;
  /** Reflections before the run stops (0: never reflect). */
  reflections: number;
}

export const PLAYERS: Player[] = [
  { id: 'engaged', label: 'Engaged: always playing, uses everything', session: 1e9, away: 0, duration: 8 * 3600, taps: 4, skill: 'good', bins: true, pipes: true, reflections: 2 },
  { id: 'no-idle-layer', label: 'Engaged, bins only to write games; no parts or pipes', session: 1e9, away: 0, duration: 8 * 3600, taps: 4, skill: 'good', bins: false, pipes: false, reflections: 1 },
  { id: 'evenings', label: 'Evenings: 45 min, then 3 h away', session: 2700, away: 3 * 3600, duration: 3 * 86400, taps: 3, skill: 'good', bins: true, pipes: true, reflections: 2 },
  { id: 'idle', label: 'Idle: 5 min every 2 h', session: 300, away: 7200, duration: 4 * 86400, taps: 3, skill: 'casual', bins: true, pipes: true, reflections: 1 },
];

export interface RunEvent {
  t: number;
  what: string;
}

export interface Sample {
  t: number;
  cycles: number;
  /** Cycles/s idling now (the CPU and every running universe, not counting play). */
  idle: number;
  god: number;
  /** Each written universe's peak (God's complexity points). */
  peaks: Record<string, number>;
  outputs: Record<string, number>;
}

export interface RunResult {
  player: string;
  label: string;
  metrics: Record<string, number | null>;
  events: RunEvent[];
  samples: Sample[];
}

// ---------------------------------------------------------------- playing

function hello(s: GameState): HelloState {
  return s.universes[HELLO]!.state as HelloState;
}

function buyBytes(s: GameState): void {
  for (let guard = 0; guard < 50; guard++) {
    const h = hello(s);
    const ids = Object.keys(UPGRADES) as HelloUpgradeId[];
    const cheapest = ids.filter((id) => h[id] < UPGRADES[id].maxLevel).sort((a, b) => UPGRADES[a].cost(h[a]).cmp(UPGRADES[b].cost(h[b])))[0];
    if (!cheapest) return;
    if (!dispatch(s, { type: 'universe', universe: HELLO, action: { type: 'buy', upgrade: cheapest } }).ok) return;
  }
}

/** What the player is doing with one universe: its bot, and how its complexity has gone lately. */
interface Seat {
  bot: UniverseBot | null;
  rng: ReturnType<typeof createRng>;
  played: number;
  /** Peak at the last check, and play seconds since it last rose. */
  lastPeak: number;
  stale: number;
}

/** Each game's bot for a player of this skill; a game not listed uses its first bot. */
const BOT_BY_SKILL: Record<Player['skill'], Record<string, string>> = {
  casual: { 'number-line': 'timing-40ms', momentum: 'novice', strata: 'progress', cooldown: 'junior', tickworld: 'afk-chop' },
  good: { 'number-line': 'timing-20ms', momentum: 'mid', strata: 'progress', cooldown: 'senior', tickworld: 'plan' },
};

/**
 * Number Line's stock bots retry the track they just played, forever (they were made to measure one track).
 * A player moves on to the next track once one is cleared, so the run plays it that way.
 */
function nlPlayer(sigma: number): UniverseBot {
  const hands = timingBot({ sigma, retry: false }, trackOpen);
  return {
    id: `player-${sigma}ms`,
    label: `A player, σ ${sigma} ms`,
    decide(state, ctx, rng, view) {
      const st = state as NLState;
      // Retry a track for an A (it's what counts), three tries at most; then on to the next.
      if (st.result) {
        const rec = st.records[st.result.track]!;
        const good = rec.bestGrade === 'S' || rec.bestGrade === 'A';
        if (!good && rec.attempts < 3) return [{ action: { type: 'retry' } }];
      }
      return hands.decide(st, ctx, rng, view);
    },
  };
}
const NL_PLAYER: Record<Player['skill'], UniverseBot> = { casual: nlPlayer(40), good: nlPlayer(20) };

function seatFor(id: string, p: Player, seed: number): Seat {
  const bots = universeById(id)!.bots ?? [];
  const want = BOT_BY_SKILL[p.skill][id];
  const bot = id === 'number-line' ? NL_PLAYER[p.skill] : (bots.find((b) => b.id === want) ?? bots[0] ?? null);
  return { bot, rng: createRng(seed * 7919 + id.length), played: 0, lastPeak: 0, stale: 0 };
}

/** Play seconds without a new peak before the player moves on (and every RETRY_EVERY, tries them all again). */
const STALE_AFTER = 900;
const RETRY_EVERY = 2400;

/** The universe to play next: the newest one still growing, else the one that pays most. */
function choosePlay(s: GameState, seats: Map<string, Seat>): string | null {
  const written = UNIVERSES.filter((u) => s.universes[u.id]?.unlocked);
  if (!written.length) return null;
  const growing = written.filter((u) => (seats.get(u.id)?.stale ?? 0) < STALE_AFTER);
  // Gathering material for the next universe: play the one it comes from.
  if (gathering && s.universes[gathering]?.unlocked) return gathering;
  const pool = growing.length ? growing : written;
  // The one played least so far (newest first on a tie): a player tries every game they write.
  let best = pool[pool.length - 1]!;
  for (const u of [...pool].reverse()) if ((seats.get(u.id)?.played ?? 0) < (seats.get(best.id)?.played ?? 0) - 60) best = u;
  return best.id;
}

// ---------------------------------------------------------------- the computer's choices

interface Option {
  label: string;
  cost: Decimal;
  action: Action;
}

/** Idle cycles/s, measured the engine's way, with `change` applied and then undone. */
function idleWith(s: GameState, change: () => () => void): number {
  const undo = change();
  const r = cyclesPerSec(s).toNumber();
  undo();
  return r;
}

function computerOptions(s: GameState): Option[] {
  const opts: Option[] = [];
  const base = cyclesPerSec(s).toNumber();
  for (const u of visibleUpgrades(s)) {
    const lvl = upgradeLevel(s, u.id);
    if (lvl >= u.maxLevel) continue;
    opts.push({ label: `${u.id} ${lvl + 1}`, cost: upgradeCost(s, u, lvl), action: { type: 'buyUpgrade', id: u.id } });
  }
  // The machine's tiers: FLOPS to boot the next universe, and what the rest mines (D-042).
  for (const def of tiers()) {
    if (tierLocked(s, def) !== null) continue;
    opts.push({ label: `${def.id} ${(s.computer.tiers[def.id]?.bought ?? 0) + 1}`, cost: tierPrice(s, def), action: { type: 'buyTier', id: def.id } });
  }
  for (const sim of UNIVERSES) {
    const slot = s.universes[sim.id];
    if (!slot?.unlocked) continue;
    const ex = exposeCheck(s, sim.id);
    if (ex.def && ex.surfaced) opts.push({ label: `expose ${sim.id} ${ex.def.id}`, cost: ex.cost, action: { type: 'expose', universe: sim.id } });
    for (const def of exposedConstants(s, sim.id)) {
      const cs = slot.constants[def.id]!;
      if (cs.level >= def.maxLevel) continue;
      // Stay inside the stable range, and only buy what helps it idle (or plays the same).
      if (def.stable) {
        const v = def.value(cs.level + 1);
        if (v < def.stable.min || v > def.stable.max) continue;
      }
      // A player buys a constant for what it does: more idle, or a higher rating. One that costs either, or
      // changes nothing, waits (a wider TIMING_WINDOW, say, makes clears easier and every rating lower).
      const was = { ...cs };
      const before = universeComplexity(s, sim.id);
      cs.level += 1;
      cs.setting = cs.level;
      const idle = cyclesPerSec(s).toNumber();
      const after = universeComplexity(s, sim.id);
      Object.assign(cs, was);
      if (idle < base - 1e-9 || after < before - 1e-9 || (idle <= base * 1.001 && after <= before + 1e-9)) continue;
      opts.push({ label: `${def.id} ${cs.level + 1}`, cost: constantCost(s, def, cs.level), action: { type: 'buyConstant', universe: sim.id, constant: def.id } });
    }
  }
  return opts;
}

/** The next universe to write: the unwritten one that unlocks soonest. */
function nextToWrite(s: GameState) {
  return UNIVERSES.filter((u) => !s.universes[u.id]?.unlocked).sort((a, b) => a.unlock.complexity - b.unlock.complexity)[0] ?? null;
}

/** The installs a player buys: what they use. */
function wantsInstall(id: string, p: Player): boolean {
  if (id === 'workbench') return p.bins;
  if (id === 'shell' || id === 'profiler') return p.pipes;
  if (id.startsWith('fader:')) return id === faderId('TIME');
  return true;
}

function buyComputer(s: GameState, p: Player, ev: RunEvent[]): void {
  for (let guard = 0; guard < 40; guard++) {
    // Writing the next universe comes first.
    const next = nextToWrite(s);
    if (next && writeCheck(s, next.id).ok) {
      if (dispatch(s, { type: 'write', universe: next.id }).ok) {
        ev.push({ t: s.time, what: `write ${next.id}` });
        continue;
      }
    }
    for (const sim of UNIVERSES) {
      if (canRefactor(s, sim.id) && dispatch(s, { type: 'refactor', universe: sim.id }).ok) {
        ev.push({ t: s.time, what: `refactor ${sim.id} v${s.universes[sim.id]!.version}` });
      }
    }
    // Installs the player uses (memory among them, D-037) and exposed constants are bought as soon as the bank covers them twice.
    const bank = s.computer.compute;
    const installs = new Set(visibleUpgrades(s).filter((u) => isInstall(u) && wantsInstall(u.id, p)).map((u) => `${u.id} 1`));
    const unlock = computerOptions(s).find((o) => (installs.has(o.label) || o.label.startsWith('expose ')) && o.cost.mul(2).lte(bank));
    if (unlock && dispatch(s, unlock.action).ok) {
      ev.push({ t: s.time, what: unlock.label });
      continue;
    }
    // Writing costs no cycles now (D-042): the FLOPS for it come from the tiers bought below.
    const free = bank;
    const opts = computerOptions(s).filter((o) => o.cost.lte(free.mul(0.5)) && !(o.action.type === 'buyUpgrade' && isInstall(visibleUpgrades(s).find((u) => u.id === (o.action as { id: string }).id)!)));
    const pick = opts.sort((a, b) => a.cost.cmp(b.cost))[0];
    if (!pick) return;
    if (!dispatch(s, pick.action).ok) return;
    ev.push({ t: s.time, what: pick.label });
  }
}

/** The universe whose output goes to the bin for the next write (D-033), if any. */
let gathering: string | null = null;

/** Bin what the next universe is built from, once it's in sight; back to the compiler once it's in. */
function tendWrite(s: GameState, ev: RunEvent[]): void {
  const next = nextToWrite(s);
  const need = next ? WRITE_MATERIAL[next.id] : undefined;
  if (gathering && (!need || need.from !== gathering || materialOf(s, need.from).gte(need.amount))) {
    if (routeOf(s, gathering) === 'bin' && binning?.universe !== gathering) dispatch(s, { type: 'route', universe: gathering, to: 'compiler' });
    gathering = null;
  }
  if (!next || !need || !patchBayOpen(s) || !s.universes[need.from]?.unlocked) return;
  if (godComplexity(s) < 0.6 * next.unlock.complexity || materialOf(s, need.from).gte(need.amount)) return;
  if (routeOf(s, need.from) === 'pipe') dispatch(s, { type: 'unpipe', from: need.from });
  if (routeOf(s, need.from) === 'bin') {
    gathering = need.from;
    return;
  }
  if (dispatch(s, { type: 'route', universe: need.from, to: 'bin' }).ok) {
    gathering = need.from;
    ev.push({ t: s.time, what: `bin ${need.from} to write ${next.id}` });
  }
}

/** The build: TIME as high as every written universe stays stable and idle rises, every ten minutes. */
let nextBuild = 0;
function tendBuild(s: GameState, ev: RunEvent[]): void {
  if (s.time < nextBuild || !sharedUnlocked(s, 'TIME')) return;
  nextBuild = s.time + 600;
  const was = s.shared.TIME ?? 0;
  let best = { v: was, idle: cyclesPerSec(s).toNumber() };
  for (let v = -2; v <= 2 + 1e-9; v += 0.25) {
    const build = { ...s.shared, TIME: v };
    if (pastStableEdge(s, build).length) continue;
    const ratings = () => UNIVERSES.map((u) => (s.universes[u.id]?.unlocked ? universeComplexity(s, u.id) : 0));
    const before = ratings();
    s.shared.TIME = v;
    const idle = cyclesPerSec(s).toNumber();
    const after = ratings();
    s.shared.TIME = was;
    // Not at the cost of a universe's rating: complexity is what the run is for.
    if (after.some((c, i) => c < before[i]! - 1e-9)) continue;
    if (idle > best.idle * 1.02) best = { v, idle };
  }
  if (best.v === was) return;
  const plan = respecPlan(s, { TIME: best.v });
  if (plan.cost.gt(s.computer.compute.mul(0.2))) return;
  if (dispatch(s, { type: 'setBuild', values: { TIME: best.v } }).ok) ev.push({ t: s.time, what: `build TIME ${best.v}` });
}

/** Cycles earned a second lately, play included (kept by the run loop). */
let earnRate = 0;

/** Roughly what one more level of a part earns, in cycles a second: a player's sense of what it's worth. */
function partValue(s: GameState, def: PartDef): number {
  const l = partLevel(s, def.id);
  const idle = Math.max(0, cyclesPerSec(s).toNumber() - miningRate(s));
  switch (def.id) {
    case 'clock':
      return earnRate * (clockMult(l + 1) / clockMult(l) - 1);
    case 'scheduler':
      return idle * (backgroundMult(l + 1) / backgroundMult(l) - 1);
    case 'ram': {
      const running = UNIVERSES.filter((u) => s.universes[u.id]?.unlocked && s.universes[u.id]!.resident && s.universes[u.id]!.background).length;
      const waiting = upgradeLevel(s, 'memory') > 0 && UNIVERSES.some((u) => s.universes[u.id]?.unlocked && !s.universes[u.id]!.resident && s.focus !== u.id);
      return waiting && running > 0 ? idle / running : 0;
    }
    case 'bus':
      return s.pipes.length >= pipeLimit(s) ? 0.03 * earnRate : 0;
    case 'toolchain':
      return 0.04 * earnRate;
    default:
      return 0.005 * earnRate;
  }
}

/** Longest a part may take to pay for itself (its cycles plus the cycles its material gave up) before a player builds it. */
const PAYBACK = 1200;

let binning: { part: string; universe: string; until: number } | null = null;

/** Parts: build what the bin can pay for; send one universe to the bin for the cheapest part in reach. */
function tendParts(s: GameState, p: Player, ev: RunEvent[]): void {
  const parts = visibleParts(s);
  for (const def of parts) {
    const level = partLevel(s, def.id);
    if (level >= partCap(s, def)) continue;
    const { cycles, material } = partCost(s, def, level);
    const kept = def.universe === gathering ? new Decimal(WRITE_MATERIAL[nextToWrite(s)?.id ?? '']?.amount ?? 0) : new Decimal(0);
    if (s.computer.compute.gte(cycles) && materialOf(s, def.universe).sub(kept).gte(material)) {
      if (dispatch(s, { type: 'buyPart', id: def.id }).ok) ev.push({ t: s.time, what: `part ${def.id} ${level + 1}` });
    }
  }
  if (!p.bins) return;
  // A cable left in the bin (from time away) goes back to the compiler once its part's material is in.
  if (!binning) {
    for (const def of parts) {
      if (routeOf(s, def.universe) !== 'bin' || def.universe === gathering) continue;
      const level = partLevel(s, def.id);
      if (level >= partCap(s, def) || materialOf(s, def.universe).gte(partCost(s, def, level).material)) dispatch(s, { type: 'route', universe: def.universe, to: 'compiler' });
    }
  }
  // Keep binning for the part chosen until its material is in (or 20 minutes pass), so cables don't flap.
  if (binning) {
    const def = parts.find((d) => d.id === binning!.part)!;
    const need = partCost(s, def, partLevel(s, def.id)).material;
    if (materialOf(s, def.universe).gte(need) || s.time > binning.until || routeOf(s, def.universe) === 'pipe') {
      if (routeOf(s, def.universe) === 'bin' && def.universe !== gathering) dispatch(s, { type: 'route', universe: def.universe, to: 'compiler' });
      binning = null;
    } else return;
  }
  // The next part: what pays most among those under their cap whose cycles are near and whose
  // material comes soon (from playing it now, or from 20 minutes of it idling).
  const income = Math.max(1, cyclesPerSec(s).toNumber());
  const want = parts
    .filter((d) => partLevel(s, d.id) < partCap(s, d) && routeOf(s, d.universe) !== 'pipe' && d.universe !== gathering)
    .map((d) => {
      const cost = partCost(s, d, partLevel(s, d.id));
      const sim = universeById(d.universe)!;
      const total = cost.cycles.toNumber() + cost.material.toNumber() * cyclesPerOutput(s, sim);
      return { d, cost, payback: total / Math.max(1e-9, partValue(s, d)) };
    })
    .filter(({ d, cost, payback }) => {
      const slot = s.universes[d.universe]!;
      const short = cost.material.sub(materialOf(s, d.universe));
      const rate = outputRate(s, slot).toNumber();
      const soon = s.focus === d.universe || (rate > 0 && short.toNumber() / rate < 1200);
      // Near Reflection, a part is also worth its complexity: then anything that pays back in an hour will do.
      const limit = godComplexity(s) >= 0.5 * REFLECT_AT ? 3 * PAYBACK : PAYBACK;
      return payback < limit && cost.cycles.lte(s.computer.compute.add(income * 600)) && short.gt(0) && soon;
    })
    .sort((a, b) => a.payback - b.payback)[0];
  if (want && dispatch(s, { type: 'route', universe: want.d.universe, to: 'bin' }).ok) {
    binning = { part: want.d.id, universe: want.d.universe, until: s.time + 1200 };
    ev.push({ t: s.time, what: `bin ${want.d.universe} for ${want.d.id}` });
  }
}

/** Before leaving: send to the bin each idling universe whose next part's material would come in while away. */
function binForAway(s: GameState, away: number, ev: RunEvent[]): void {
  binning = null;
  for (const def of visibleParts(s)) {
    if (partLevel(s, def.id) >= partCap(s, def) || routeOf(s, def.universe) !== 'compiler') continue;
    const short = partCost(s, def, partLevel(s, def.id)).material.sub(materialOf(s, def.universe)).toNumber();
    const rate = outputRate(s, s.universes[def.universe]!).toNumber();
    if (short > 0 && rate > 0 && short / rate < away && dispatch(s, { type: 'route', universe: def.universe, to: 'bin' }).ok) {
      ev.push({ t: s.time, what: `bin ${def.universe} while away` });
    }
  }
}

/** Pipes: if a cable's flow, tuning another universe's constant, earns more than it compiles, pipe it. */
function tendPipes(s: GameState, ev: RunEvent[]): void {
  if (!pipesEnabled(s)) return;
  // Re-plan from scratch: drop pipes that no longer pay.
  for (const pipe of [...s.pipes]) {
    const fit = tuneFit(s, pipe.to, pipe.port, pipe.grant) ?? 1;
    const gain = gainOf(s, pipe.to, fit);
    if (gain < pipeFlow(s, { from: pipe.from })) {
      dispatch(s, { type: 'unpipe', from: pipe.from });
      ev.push({ t: s.time, what: `unpipe ${pipe.from}` });
    }
  }
  if (s.pipes.length >= pipeLimit(s)) return;
  let best: { from: string; to: string; port: string; net: number } | null = null;
  for (const from of UNIVERSES) {
    if (!s.universes[from.id]?.unlocked || pipeFrom(s, from.id) || from.id === gathering) continue;
    const flow = pipeFlow(s, { from: from.id });
    const grant = Math.floor(grantValue(s, flow));
    if (grant < 1) continue;
    for (const to of UNIVERSES) {
      if (to.id === from.id || pipeProblem(s, from.id, to.id)) continue;
      for (const c of exposedConstants(s, to.id)) {
        const fit = tuneFit(s, to.id, c.id, grant);
        if (fit === null || fit <= 1.05) continue;
        const net = gainOf(s, to.id, fit) - flow;
        if (net > 0 && (!best || net > best.net)) best = { from: from.id, to: to.id, port: c.id, net };
      }
    }
  }
  if (best && dispatch(s, { type: 'pipe', from: best.from, to: best.to, port: best.port }).ok) {
    ev.push({ t: s.time, what: `pipe ${best.from} → ${best.to} ${best.port}` });
  }
}

/** Extra cycles/s a universe compiles when its idle output is multiplied by `fit`. */
function gainOf(s: GameState, id: string, fit: number): number {
  const slot = s.universes[id]!;
  const sim = universeById(id)!;
  if (!Number.isFinite(fit)) return 0;
  const status = sim.status(slot.state, { ...contextFor(s, slot), focused: false, log: () => {} });
  const out = status.outputPerSec.toNumber() * outputMult(s, slot);
  return out * (fit - 1) * cyclesPerOutput(s, sim);
}

/** Memory: switch on the universes that idle best, as many as fit (D-037: free once memory is installed). */
function tendMemory(s: GameState, ev: RunEvent[]): void {
  if (upgradeLevel(s, 'memory') === 0) return;
  const cands = UNIVERSES.filter((u) => s.universes[u.id]?.unlocked)
    .map((u) => {
      const slot = s.universes[u.id]!;
      const out = u.status(slot.state, { ...contextFor(s, slot), focused: false, log: () => {} }).outputPerSec.toNumber();
      return { u, v: Number.isFinite(out) ? out * cyclesPerOutput(s, u) : 0 };
    })
    .sort((a, b) => b.v - a.v);
  const total = memoryTotal(s);
  let used = 0;
  const keep = new Set<string>();
  for (const c of cands) {
    if (used + c.u.memory <= total) {
      keep.add(c.u.id);
      used += c.u.memory;
    }
  }
  for (const c of cands) if (s.universes[c.u.id]!.resident && !keep.has(c.u.id)) dispatch(s, { type: 'setBackground', universe: c.u.id, on: false });
  for (const c of cands) {
    if (s.universes[c.u.id]!.resident || !keep.has(c.u.id)) continue;
    if (dispatch(s, { type: 'setBackground', universe: c.u.id, on: true }).ok) ev.push({ t: s.time, what: `background ${c.u.id}` });
  }
}

function buyMeta(s: GameState, ev: RunEvent[]): void {
  for (let guard = 0; guard < 20; guard++) {
    // BLUEPRINTS first (it shortens the next run's climb), then the cheapest.
    const opts = META_CONSTANTS.filter((d) => metaLevel(s, d.id) < d.maxLevel).sort((a, b) => a.cost(metaLevel(s, a.id)) - b.cost(metaLevel(s, b.id)));
    const blue = opts.find((d) => d.id === 'BLUEPRINTS');
    const pick = blue && blue.cost(metaLevel(s, blue.id)) <= s.meta.insight ? blue : blue && s.meta.insight < blue.cost(metaLevel(s, blue.id)) && s.meta.insightTotal < 6 ? undefined : opts[0];
    if (!pick || pick.cost(metaLevel(s, pick.id)) > s.meta.insight) return;
    if (!dispatch(s, { type: 'buyMeta', id: pick.id }).ok) return;
    ev.push({ t: s.time, what: `meta ${pick.id} ${metaLevel(s, pick.id)}` });
  }
}

// ---------------------------------------------------------------- one run

/** Called at every sample, for digging into a run (scripts that import this file). */
export let probe: ((s: GameState) => void) | null = null;
export function setProbe(f: ((s: GameState) => void) | null): void {
  probe = f;
}

export function runPlayer(p: Player, seed = 1): RunResult {
  const s = newGame(seed);
  binning = null;
  gathering = null;
  nextBuild = 0;
  const ev: RunEvent[] = [];
  const samples: Sample[] = [];
  let seats = new Map<string, Seat>();
  let tapCarry = 0;
  let nextBuy = 0;
  let nextPlan = 0;
  let nextRetry = RETRY_EVERY;
  let lastEarn = { t: 0, total: 0 };
  let nextMemory = 0;
  earnRate = 0;
  let nextSample = 0;
  let playing: string | null = null;
  let reflected = 0;
  let runStart = 0;
  let stalledSince: number | null = null;

  const seat = (id: string) => {
    let x = seats.get(id);
    if (!x) seats.set(id, (x = seatFor(id, p, seed)));
    return x;
  };
  const sample = () =>
    samples.push({
      t: s.time,
      cycles: s.computer.totalCompute.toNumber(),
      idle: cyclesPerSec(s).toNumber(),
      god: godComplexity(s),
      peaks: Object.fromEntries(UNIVERSES.filter((u) => s.universes[u.id]?.unlocked).map((u) => [u.id, Math.round(s.universes[u.id]!.peak)])),
      outputs: Object.fromEntries(UNIVERSES.filter((u) => s.universes[u.id]?.unlocked).map((u) => [u.id, Math.round(s.universes[u.id]!.totalOutput.toNumber())])),
    });

  const tick = (until: number) => {
    while (s.time < until - 1e-9) {
      if (s.time >= nextPlan) {
        // Which universe to play, every half minute of play.
        const id = choosePlay(s, seats);
        if (id !== playing || s.focus !== id) {
          playing = id;
          if (id) dispatch(s, { type: 'focus', universe: id });
        }
        nextPlan = s.time + 30;
        if (s.time >= nextRetry) {
          for (const x of seats.values()) x.stale = 0;
          nextRetry = s.time + RETRY_EVERY;
        }
      }
      const h = Math.min(stepSize(s), until - s.time);
      if (playing && s.focus === playing) {
        const slot = s.universes[playing]!;
        const st = seat(playing);
        if (playing === HELLO) {
          tapCarry += p.taps * h;
          const taps = Math.floor(tapCarry);
          tapCarry -= taps;
          if (taps > 0) dispatch(s, { type: 'universe', universe: HELLO, action: { type: 'type', count: taps } });
        } else if (st.bot) {
          for (const input of botInputs(st.bot, slot.state, contextFor(s, slot), st.rng, h, st.played)) {
            dispatch(s, { type: 'universe', universe: playing, action: input.action, at: input.at });
          }
        }
        st.played += h;
        if (slot.peak > st.lastPeak + 0.01) {
          st.lastPeak = slot.peak;
          st.stale = 0;
        } else st.stale += h;
      }
      advance(s, h, h);
      if (s.time >= nextBuy) {
        if (s.universes[HELLO]!.unlocked) buyBytes(s);
        buyComputer(s, p, ev);
        tendWrite(s, ev);
        tendBuild(s, ev);
        tendParts(s, p, ev);
        if (s.time >= nextMemory) {
          tendMemory(s, ev);
          nextMemory = s.time + 60;
        }
        if (p.pipes && s.time >= nextBuy + 0) tendPipesEvery(s, ev);
        buyMeta(s, ev);
        nextBuy = s.time + 1;
      }
      if (s.time >= nextSample) {
        const total = s.computer.totalCompute.toNumber();
        earnRate = s.time > lastEarn.t ? Math.max(0, (total - lastEarn.total) / (s.time - lastEarn.t)) : 0;
        lastEarn = { t: s.time, total };
        sample();
        probe?.(s);
        nextSample = s.time + 60;
      }
      // Reflect once it pays 3 insight, or when complexity has stalled past 250 for 20 minutes.
      if (reflected < p.reflections && canReflect(s)) {
        if (stalledSince === null) stalledSince = s.time;
        const gain = insightFor(godComplexity(s));
        if (gain >= 3 || s.time - stalledSince > 1200) {
          ev.push({ t: s.time, what: `reflect (+${gain} insight, complexity ${Math.floor(godComplexity(s))}, run ${Math.round((s.time - runStart) / 60)} min)` });
          dispatch(s, { type: 'reflect' });
          reflected++;
          runStart = s.time;
          stalledSince = null;
          seats = new Map();
          binning = null;
          gathering = null;
          nextBuild = 0;
          playing = null;
          nextPlan = 0;
          buyMeta(s, ev);
        }
      } else stalledSince = null;
    }
  };

  let lastPipePlan = -Infinity;
  function tendPipesEvery(state: GameState, events: RunEvent[]): void {
    if (state.time - lastPipePlan < 300) return;
    lastPipePlan = state.time;
    tendPipes(state, events);
  }

  // Build FLOPS on the machine until hello.c can be written (D-042), then play on.
  while (s.time < p.duration && reflected <= p.reflections) {
    tick(Math.min(p.duration, s.time + p.session));
    if (s.time >= p.duration || p.away === 0) continue;
    dispatch(s, { type: 'focus', universe: null });
    playing = null;
    const away = Math.min(p.away, p.duration - s.time);
    if (p.bins) binForAway(s, away, ev);
    catchUp(s, away);
    sample();
    nextPlan = 0;
    nextBuy = 0;
  }
  sample();

  const first = (re: RegExp) => ev.find((e) => re.test(e.what))?.t ?? null;
  const reflects = ev.filter((e) => e.what.startsWith('reflect'));
  const mins = (t: number | null) => (t === null ? null : Math.round(t / 60));
  const metrics: Record<string, number | null> = {};
  for (const u of UNIVERSES) metrics[`write:${u.id}`] = mins(first(new RegExp(`^write ${u.id}$`)));
  for (const id of ['compiler', 'bin', 'workbench', 'godconf', 'profiler', 'shell']) metrics[`install:${id}`] = mins(first(new RegExp(`^${id} 1$`)));
  metrics.firstExposeMin = mins(first(/^expose /));
  metrics.exposes = ev.filter((e) => e.what.startsWith('expose ')).length;
  // The longest stretch before the first Reflection with nothing new: no write, install, exposed constant, first part of a kind, refactor or background.
  const end = reflects[0]?.t ?? s.time;
  const seen = new Set<string>();
  const news = ev
    .filter((e) => e.t <= end)
    .filter((e) => {
      const m = /^(write|refactor|expose|background) |^(\S+) 1$|^part (\S+) 1$/.exec(e.what);
      if (!m) return false;
      const key = m[3] ? `part ${m[3]}` : e.what;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((e) => e.t);
  let dry = 0;
  for (let i = 0, prev = 0; i <= news.length; i++) {
    const t = i < news.length ? news[i]! : end;
    dry = Math.max(dry, t - prev);
    prev = t;
  }
  metrics.longestDryMin = mins(dry);
  metrics.newThings = news.length;
  metrics.firstBinMin = mins(first(/^bin /));
  metrics.firstPartMin = mins(first(/^part /));
  metrics.firstPipeMin = mins(first(/^pipe /));
  metrics.firstRefactorMin = mins(first(/^refactor /));
  metrics.firstReflectionMin = mins(reflects[0]?.t ?? null);
  metrics.secondReflectionMin = reflects[1] ? mins(reflects[1].t - reflects[0]!.t) : null;
  metrics.partsBuilt = ev.filter((e) => e.what.startsWith('part ')).length;
  metrics.pipesMade = ev.filter((e) => e.what.startsWith('pipe ')).length;
  metrics.finalGod = Math.floor(godComplexity(s));
  metrics.insightTotal = s.meta.insightTotal;
  return { player: p.id, label: p.label, metrics, events: ev, samples };
}

// ---------------------------------------------------------------- targets

interface Bound {
  min?: number;
  max?: number;
}
type Targets = { players: Record<string, Record<string, Bound>> };

export function checkTargets(results: RunResult[], targets: Targets): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  for (const [pid, bounds] of Object.entries(targets.players)) {
    const r = results.find((x) => x.player === pid);
    if (!r) continue;
    for (const [metric, b] of Object.entries(bounds)) {
      const v = r.metrics[metric];
      const pass = v !== null && v !== undefined && (b.min === undefined || v >= b.min) && (b.max === undefined || v <= b.max);
      if (!pass) ok = false;
      lines.push(`${pass ? 'pass' : 'FAIL'} ${pid}.${metric} = ${v ?? 'never'} (target ${b.min ?? '-∞'}..${b.max ?? '∞'})`);
    }
  }
  return { ok, lines };
}

function fmtT(t: number): string {
  const m = Math.round(t / 60);
  return m >= 120 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m}m`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv.find((a) => a.startsWith('--player='))?.slice(9);
  const players = PLAYERS.filter((p) => !only || p.id === only);
  const results: RunResult[] = [];
  for (const p of players) {
    const t0 = performance.now();
    const r = runPlayer(p);
    results.push(r);
    console.log(`\n${p.label}  (${Math.round(performance.now() - t0)} ms)`);
    for (const [k, v] of Object.entries(r.metrics)) console.log(`  ${k.padEnd(22)} ${v ?? 'never'}`);
    if (only) {
      for (const e of r.events) if (!/^(cpu|compiler|[A-Z_]+ )\d*/.test(e.what) || e.what.startsWith('reflect')) console.log(`  ${fmtT(e.t).padStart(6)}  ${e.what}`);
    }
  }
  const out = join(ROOT, 'reports', 'out', only ? `whole-run-${only}.json` : 'whole-run.json');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(results.map((r) => ({ ...r, samples: r.samples.filter((_, i) => i % 5 === 0) })), null, 1));
  let targets: Targets | null = null;
  try {
    targets = JSON.parse(readFileSync(join(ROOT, 'balance', 'run-targets.json'), 'utf8')) as Targets;
  } catch {
    targets = null;
  }
  if (targets) {
    const { ok, lines } = checkTargets(results, targets);
    console.log(`\n${lines.join('\n')}`);
    if (!ok) process.exitCode = 1;
  }
}
