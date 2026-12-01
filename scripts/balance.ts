// Balance runs: simulated players play hours in seconds through the real
// simulation core, then pacing is checked against balance/targets.json.
//
//   npm run balance            run all strategies, print a table, check targets
//   npm run balance -- --json  also print the full JSON
//
// Writes reports/out/balance.json and reports/out/balance-cycles.svg.
// Exit code 1 when a target fails, so CI and scripts/check.sh catch it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Decimal } from '../src/core/bignum.ts';
import {
  advance,
  constantCost,
  constantValues,
  clockCycles,
  dispatch,
  exposeCheck,
  exposedConstants,
  flops,
  miningPerFlop,
  newGame,
  outputMult,
  requirement,
  tierLocked,
  tierPrice,
  tiers,
  upgradeCost,
  upgradeLevel,
  visibleUpgrades,
  writeCheck,
  type Action,
} from '../src/core/engine.ts';
import { catchUp } from '../src/core/offline.ts';
import type { GameState } from '../src/core/state.ts';
import { STABLE_SPEED, UPGRADES, type HelloState, type HelloUpgradeId } from '../src/universes/hello-world/sim.ts';

const ROOT = join(import.meta.dirname, '..');
const U = 'hello-world';

export interface Strategy {
  id: string;
  label: string;
  /** Keystrokes per second while playing (a human mashing a key is ~4–6). */
  tapsPerSec: number;
  /** Seconds playing, then seconds away, repeating. away = 0 plays nonstop. */
  session: number;
  away: number;
  /** How long the run lasts, in simulated seconds. */
  duration: number;
  /** best-value: buy the best gain per cycle, saving up for it. cheapest: buy whatever is cheapest. */
  buying: 'best-value' | 'cheapest';
}

export const STRATEGIES: Strategy[] = [
  { id: 'greedy', label: 'Greedy, always playing', tapsPerSec: 5, session: 1e9, away: 0, duration: 2 * 3600, buying: 'best-value' },
  { id: 'casual', label: 'Casual, always playing', tapsPerSec: 2, session: 1e9, away: 0, duration: 2 * 3600, buying: 'cheapest' },
  { id: 'idle', label: 'Idle: 2 min every hour', tapsPerSec: 3, session: 120, away: 3480, duration: 24 * 3600, buying: 'best-value' },
  { id: 'returning', label: 'Returning: 10 min, 8 h away', tapsPerSec: 4, session: 600, away: 8 * 3600, duration: 3 * 86400, buying: 'best-value' },
];

interface Purchase {
  t: number;
  what: string;
}

export interface RunResult {
  strategy: string;
  label: string;
  metrics: Record<string, number | null>;
  purchases: Purchase[];
  samples: { t: number; totalCycles: number; rate: number }[];
}

function hello(s: GameState): HelloState {
  return s.universes[U]!.state as HelloState;
}

/** Cycles mined each second by the FLOPS nothing holds, with hello.c running or not. */
function mined(s: GameState, running: boolean): number {
  const held = running ? requirement(s, U) : 0;
  return Math.max(0, flops(s) - held) * miningPerFlop(s);
}

/**
 * Cycles a player earns each second (D-043: only the machine earns them):
 * what spare FLOPS mine, plus CLOCK presses while on the machine. hello.c,
 * open or running in the background, holds its FLOPS and sends up yield.
 */
function incomeRate(s: GameState, taps: number, focused = true): number {
  const slot = s.universes[U]!;
  const running = slot.unlocked && (focused || (slot.background && slot.resident));
  if (!running) return mined(s, false) + (focused ? taps * clockCycles(s) : 0);
  return mined(s, true);
}

/** Lines a second hello.c sends up as yield, open with `taps`/s or in the background. */
function lineRate(s: GameState, taps: number, focused = true): number {
  const slot = s.universes[U]!;
  const running = slot.unlocked && (focused || (slot.background && slot.resident));
  if (!running) return 0;
  const h = hello(s);
  if (h.crashed) return 0;
  const held = requirement(s, U);
  const share = held > flops(s) ? flops(s) / held : 1;
  const c = constantValues(s, U);
  const speed = c.PRINT_SPEED ?? 1;
  const len = c.LINE_LENGTH ?? 13;
  const chars = (focused ? taps * (1 + h.keyboard) * speed : 0) + h.loop * speed;
  return share * (chars / len) * (c.OUTPUT_RATE ?? 1) * outputMult(s, slot);
}

/** Seconds of growth a process or core is valued at: what it adds over that horizon, as a rate. */
const TIER_HORIZON = 120;

interface Option {
  label: string;
  cost: Decimal;
  action: Action;
  /** Extra cycles/s this mines (the machine). */
  gain: number;
  /** Extra lines/s hello.c sends up (progress in the universe). */
  lines: number;
  /** Whether the machine has the FLOPS for hello.c once this is bought (D-042). */
  fits: boolean;
}

function cycleOptions(s: GameState, st: Strategy): Option[] {
  const opts: Option[] = [];
  const slot = s.universes[U]!;
  const awayShare = st.away / (st.session + st.away);
  if (!slot.unlocked && writeCheck(s, U).ok) {
    // Writing is free once the machine has the FLOPS for it (D-042).
    opts.push({ label: 'write hello.c', cost: new Decimal(0), action: { type: 'write', universe: U }, gain: Infinity, lines: Infinity, fits: true });
    return opts;
  }
  // The machine's tiers: threads add FLOPS now; processes and cores grow them.
  const perFlop = miningPerFlop(s);
  const threadRate = tiers().find((t) => t.id === 'threads')!.rate;
  for (const def of tiers()) {
    if (tierLocked(s, def) !== null) continue;
    const rate = def.makes === 'flops' ? def.rate : def.makes === 'threads' ? def.rate * threadRate * TIER_HORIZON : def.rate * 0.1 * threadRate * TIER_HORIZON * TIER_HORIZON * 0.5;
    opts.push({ label: `${def.id} ${(s.computer.tiers[def.id]?.bought ?? 0) + 1}`, cost: tierPrice(s, def), action: { type: 'buyTier', id: def.id }, gain: rate * perFlop, lines: 0, fits: true });
  }
  const base = incomeRate(s, 0, false);
  for (const u of visibleUpgrades(s)) {
    const lvl = upgradeLevel(s, u.id);
    // Memory is worth what background running is: valued below.
    if (lvl >= u.maxLevel || u.id === 'memory') continue;
    s.computer.upgrades[u.id] = lvl + 1;
    const gain = incomeRate(s, 0, false) - base;
    s.computer.upgrades[u.id] = lvl;
    opts.push({ label: `${u.id} ${lvl + 1}`, cost: upgradeCost(s, u, lvl), action: { type: 'buyUpgrade', id: u.id }, gain, lines: 0, fits: true });
  }
  // A constant raises hello.c's lines and the FLOPS it asks for (D-042).
  const lines = lineRate(s, st.tapsPerSec);
  const tryLevel = (cs: { level: number; setting: number }) => {
    const { level, setting } = cs;
    cs.level = level + 1;
    cs.setting = level + 1;
    const more = lineRate(s, st.tapsPerSec) - lines;
    const fits = requirement(s, U) <= flops(s);
    cs.level = level;
    cs.setting = setting;
    return { more, fits };
  };
  // A constant the universe hasn't shown yet can't be bought; once it surfaces, exposing it is worth what its first level is.
  const ex = exposeCheck(s, U);
  if (ex.def && ex.surfaced) {
    const { more, fits } = tryLevel(slot.constants[ex.def.id]!);
    opts.push({ label: `expose ${ex.def.id}`, cost: ex.cost, action: { type: 'expose', universe: U }, gain: 0, lines: more, fits });
  }
  for (const def of exposedConstants(s, U)) {
    const cs = slot.constants[def.id]!;
    if (cs.level >= def.maxLevel) continue;
    // Bots stay inside the stable range: they don't babysit crashes.
    if (def.id === 'PRINT_SPEED' && def.value(cs.level + 1) > STABLE_SPEED) continue;
    const { more, fits } = tryLevel(cs);
    opts.push({ label: `${def.id} ${cs.level + 1}`, cost: constantCost(s, def, cs.level), action: { type: 'buyConstant', universe: U, constant: def.id }, gain: 0, lines: more, fits });
  }
  const memory = visibleUpgrades(s).find((u) => u.id === 'memory');
  if (!slot.background && memory) {
    // D-037: memory is installed once, then the background switch is free.
    const installed = upgradeLevel(s, 'memory') > 0;
    const cost = installed ? new Decimal(0) : upgradeCost(s, memory, 0);
    const away = lineRate({ ...s, universes: { ...s.universes, [U]: { ...slot, background: true, resident: true } } }, 0, false);
    // Always-on players value background only as insurance: buy once it costs under a minute of what the machine earns.
    const worth = awayShare > 0 ? away * awayShare : cost.lt(Math.max(1, incomeRate(s, st.tapsPerSec)) * 60) ? Infinity : 0;
    opts.push({ label: installed ? 'background on' : 'background', cost, action: installed ? { type: 'setBackground', universe: U, on: true } : { type: 'buyUpgrade', id: 'memory' }, gain: 0, lines: worth, fits: true });
  }
  return opts;
}

function buyBytes(s: GameState, t: number, log: Purchase[]): void {
  for (let guard = 0; guard < 50; guard++) {
    const h = hello(s);
    const ids = Object.keys(UPGRADES) as HelloUpgradeId[];
    const cheapest = ids
      .filter((id) => h[id] < UPGRADES[id].maxLevel)
      .sort((a, b) => UPGRADES[a].cost(h[a]).cmp(UPGRADES[b].cost(h[b])))[0];
    if (!cheapest) return;
    const r = dispatch(s, { type: 'universe', universe: U, action: { type: 'buy', upgrade: cheapest } });
    if (!r.ok) return;
    log.push({ t, what: `${cheapest} ${h[cheapest]}` });
  }
}

/**
 * What the player wants next with cycles (D-043). Progress first: what makes
 * hello.c send up more, while the machine has the FLOPS for it. When it
 * doesn't, or nothing in hello.c pays, the machine: the most cycles mined
 * per cycle spent. A best-value player clears anything under 2% of the bank
 * straight away; a cheapest-first player takes the cheapest of either.
 */
function pickOption(s: GameState, st: Strategy, refused: Set<string> = new Set()): Option | undefined {
  const live = cycleOptions(s, st).filter((o) => !refused.has(o.label) && (o.gain > 0 || o.lines > 0));
  const progress = live.filter((o) => o.lines > 0 && o.fits);
  const machine = live.filter((o) => o.gain > 0);
  const byCost = (a: Option, b: Option) => a.cost.cmp(b.cost);
  if (st.buying === 'cheapest') return [...progress, ...machine].sort(byCost)[0];
  const bank = s.computer.compute;
  const cheap = [...progress, ...machine].sort(byCost).find((o) => o.cost.lt(bank.mul(0.02)));
  if (cheap) return cheap;
  const best = (xs: Option[], f: (o: Option) => number) => xs.sort((a, b) => f(b) / Math.max(1e-9, b.cost.toNumber()) - f(a) / Math.max(1e-9, a.cost.toNumber()))[0];
  return best(progress, (o) => o.lines) ?? best(machine, (o) => o.gain);
}

function buyCycles(s: GameState, st: Strategy, t: number, log: Purchase[]): void {
  // What the machine refuses (a constant with no FLOPS room for it, D-042) is passed over this time round.
  const refused = new Set<string>();
  for (let guard = 0; guard < 50; guard++) {
    const pick = pickOption(s, st, refused);
    if (!pick || s.computer.compute.lt(pick.cost)) return;
    const r = dispatch(s, pick.action);
    if (!r.ok) {
      refused.add(pick.label);
      continue;
    }
    log.push({ t, what: pick.label });
  }
}

/**
 * Only the machine earns cycles (D-043): hello.c sends up yield and holds its
 * FLOPS while it runs. So a player goes to the machine, mining and pressing
 * CLOCK, while what they want next is out of reach, for at most
 * MACHINE_STINT seconds, then plays hello.c for at least PLAY_STINT.
 */
const MACHINE_STINT = 120;
const PLAY_STINT = 60;

export function runStrategy(st: Strategy, seed = 1): RunResult {
  const s = newGame(seed);
  const purchases: Purchase[] = [];
  const samples: RunResult['samples'] = [];
  let tapCarry = 0;
  let nextSample = 0;
  const DT = 1;
  let place: 'machine' | 'hello' = 'machine';
  let stintStart = 0;
  while (s.time < st.duration) {
    // A session of play.
    const sessionEnd = Math.min(st.duration, s.time + st.session);
    place = 'machine';
    stintStart = s.time;
    while (s.time < sessionEnd) {
      if (s.universes[U]!.unlocked) {
        const want = pickOption(s, st);
        const short = !!want && s.computer.compute.lt(want.cost);
        const stint = s.time - stintStart;
        const next: 'machine' | 'hello' = place === 'machine' ? (short && stint < MACHINE_STINT ? 'machine' : 'hello') : short && stint >= PLAY_STINT ? 'machine' : 'hello';
        if (next !== place) {
          place = next;
          stintStart = s.time;
        }
        const focus = place === 'hello' ? U : null;
        if (s.focus !== focus) dispatch(s, { type: 'focus', universe: focus });
      }
      tapCarry += st.tapsPerSec * DT;
      const taps = Math.floor(tapCarry);
      tapCarry -= taps;
      if (s.universes[U]!.unlocked && s.focus === U) {
        for (let i = 0; i < taps; i += 30) {
          dispatch(s, { type: 'universe', universe: U, action: { type: 'type', count: Math.min(30, taps - i) } });
        }
      } else {
        // On the machine: press CLOCK.
        for (let i = 0; i < taps; i++) dispatch(s, { type: 'clock' });
      }
      buyBytes(s, s.time, purchases);
      buyCycles(s, st, s.time, purchases);
      advance(s, DT, DT);
      if (s.time >= nextSample) {
        samples.push({ t: s.time, totalCycles: s.computer.totalCompute.toNumber(), rate: incomeRate(s, st.tapsPerSec) });
        nextSample = s.time + 10;
      }
    }
    if (s.time >= st.duration || st.away === 0) continue;
    // Away.
    dispatch(s, { type: 'focus', universe: null });
    const awayFor = Math.min(st.away, st.duration - s.time);
    catchUp(s, awayFor, Infinity);
    samples.push({ t: s.time, totalCycles: s.computer.totalCompute.toNumber(), rate: incomeRate(s, 0, false) });
    nextSample = s.time + 10;
  }

  const first = (pred: (p: Purchase) => boolean) => purchases.find(pred)?.t ?? null;
  const firstCycles = (n: number) => samples.find((x) => x.totalCycles >= n)?.t ?? null;
  const decisions30 = purchases.filter((p) => p.t <= 1800);
  let maxGap = 0;
  let prev = decisions30[0]?.t ?? 0;
  for (const p of decisions30) {
    maxGap = Math.max(maxGap, p.t - prev);
    prev = p.t;
  }
  if (decisions30.length > 0 && st.away === 0) maxGap = Math.max(maxGap, 1800 - prev);
  const metrics: Record<string, number | null> = {
    writeHelloSec: first((p) => p.what === 'write hello.c'),
    firstConstantSec: first((p) => /^(PRINT_SPEED|OUTPUT_RATE|LINE_LENGTH) /.test(p.what)),
    helloToFirstConstantSec: since(first((p) => p.what === 'write hello.c'), first((p) => /^(PRINT_SPEED|OUTPUT_RATE|LINE_LENGTH) /.test(p.what))),
    backgroundSec: first((p) => p.what === 'background'),
    lineLengthMaxSec: first((p) => p.what === 'LINE_LENGTH 12'),
    cycles1e3Sec: firstCycles(1e3),
    cycles1e4Sec: firstCycles(1e4),
    cycles1e5Sec: firstCycles(1e5),
    cycles1e6Sec: firstCycles(1e6),
    decisionsFirst30Min: decisions30.length,
    maxDecisionGapFirst30MinSec: st.away === 0 ? maxGap : null,
    purchasesTotal: purchases.length,
    finalCyclesLog10: s.computer.totalCompute.gt(0) ? s.computer.totalCompute.log10().toNumber() : 0,
    cyclesAt30MinLog10: logAt(samples, 1800),
    cyclesAt60MinLog10: logAt(samples, 3600),
  };
  return { strategy: st.id, label: st.label, metrics, purchases, samples };
}

function since(from: number | null, to: number | null): number | null {
  return from === null || to === null ? null : to - from;
}

function logAt(samples: RunResult['samples'], t: number): number | null {
  const x = [...samples].reverse().find((p) => p.t <= t);
  return x && x.totalCycles > 0 ? Math.round(Math.log10(x.totalCycles) * 100) / 100 : null;
}

// ---------------------------------------------------------------- targets

interface Bound {
  min?: number;
  max?: number;
}
type Targets = { strategies: Record<string, Record<string, Bound>> };

export function checkTargets(results: RunResult[], targets: Targets): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  for (const [sid, bounds] of Object.entries(targets.strategies)) {
    const r = results.find((x) => x.strategy === sid);
    if (!r) {
      lines.push(`FAIL ${sid}: no such strategy`);
      ok = false;
      continue;
    }
    for (const [metric, b] of Object.entries(bounds)) {
      const v = r.metrics[metric];
      const pass = v !== null && v !== undefined && (b.min === undefined || v >= b.min) && (b.max === undefined || v <= b.max);
      if (!pass) ok = false;
      const range = `${b.min ?? '-∞'}..${b.max ?? '∞'}`;
      lines.push(`${pass ? 'pass' : 'FAIL'} ${sid}.${metric} = ${v ?? 'never'} (target ${range})`);
    }
  }
  return { ok, lines };
}

// ---------------------------------------------------------------- chart

const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05'];

/** Total cycles over the first two hours, log scale, one line per strategy. */
export function chartSvg(results: RunResult[], horizon = 7200): string {
  const W = 760;
  const H = 380;
  const m = { l: 56, r: 150, t: 36, b: 40 };
  const pw = W - m.l - m.r;
  const ph = H - m.t - m.b;
  let maxLog = 1;
  for (const r of results) for (const p of r.samples) if (p.t <= horizon && p.totalCycles > 0) maxLog = Math.max(maxLog, Math.log10(p.totalCycles));
  maxLog = Math.ceil(maxLog);
  const x = (t: number) => m.l + (t / horizon) * pw;
  const y = (v: number) => m.t + ph - (Math.max(0, Math.log10(Math.max(1, v))) / maxLog) * ph;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, sans-serif">`);
  parts.push(`<rect width="${W}" height="${H}" fill="#191919"/>`);
  parts.push(`<text x="${m.l}" y="20" fill="#efefef" font-size="14" font-weight="600">Total cycles earned, first 2 hours (log scale)</text>`);
  for (let e = 0; e <= maxLog; e++) {
    const yy = y(10 ** e);
    parts.push(`<line x1="${m.l}" x2="${m.l + pw}" y1="${yy}" y2="${yy}" stroke="#2e2e2e" stroke-width="1"/>`);
    parts.push(`<text x="${m.l - 8}" y="${yy + 4}" fill="#9c9c9c" font-size="11" text-anchor="end">1e${e}</text>`);
  }
  for (let t = 0; t <= horizon; t += 1800) {
    parts.push(`<text x="${x(t)}" y="${m.t + ph + 18}" fill="#9c9c9c" font-size="11" text-anchor="middle">${t / 60} min</text>`);
  }
  results.forEach((r, i) => {
    const color = SERIES[i % SERIES.length]!;
    const pts = r.samples.filter((p) => p.t <= horizon);
    if (pts.length === 0) return;
    const d = pts.map((p, k) => `${k === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.totalCycles).toFixed(1)}`).join('');
    parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"><title>${r.label}</title></path>`);
    const last = pts[pts.length - 1]!;
    parts.push(`<circle cx="${x(last.t)}" cy="${y(last.totalCycles)}" r="4" fill="${color}" stroke="#191919" stroke-width="2"/>`);
    // Legend with direct labels.
    const ly = m.t + 14 + i * 22;
    parts.push(`<line x1="${m.l + pw + 16}" x2="${m.l + pw + 36}" y1="${ly - 4}" y2="${ly - 4}" stroke="${color}" stroke-width="2"/>`);
    parts.push(`<text x="${m.l + pw + 42}" y="${ly}" fill="#efefef" font-size="12">${r.strategy}</text>`);
  });
  parts.push('</svg>');
  return parts.join('\n');
}

// ---------------------------------------------------------------- main

function fmt(v: number | null): string {
  if (v === null) return 'never';
  if (!Number.isInteger(v)) return String(Math.round(v * 100) / 100);
  return String(v);
}

function main(): void {
  const results = STRATEGIES.map((st) => runStrategy(st));
  const targets = JSON.parse(readFileSync(join(ROOT, 'balance', 'targets.json'), 'utf8')) as Targets;
  const check = checkTargets(results, targets);
  const outDir = join(ROOT, 'reports', 'out');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    join(outDir, 'balance.json'),
    JSON.stringify(
      { results: results.map((r) => ({ ...r, samples: r.samples.filter((_, i) => i % 6 === 0) })), check },
      null,
      1,
    ),
  );
  writeFileSync(join(outDir, 'balance-cycles.svg'), chartSvg(results));
  mkdirSync(dirname(join(outDir, 'x')), { recursive: true });

  const keys = Object.keys(results[0]!.metrics);
  const header = ['metric', ...results.map((r) => r.strategy)];
  const rows = keys.map((k) => [k, ...results.map((r) => fmt(r.metrics[k] ?? null))]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i]!)).join('  ');
  console.log(line(header));
  for (const r of rows) console.log(line(r));
  console.log('');
  for (const l of check.lines) console.log(l);
  if (process.argv.includes('--json')) console.log(JSON.stringify(results.map((r) => ({ s: r.strategy, p: r.purchases.slice(0, 80) }))));
  console.log(check.ok ? '\nbalance: all targets pass' : '\nbalance: TARGETS FAILED');
  if (!check.ok) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) main();
