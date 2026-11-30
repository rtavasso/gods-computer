// Tickworld: a skilling RPG on a 0.6-second tick (tier 3). Click to walk on
// the Isle of Cadence; chop, fish and mine, burn and cook and smith; bank,
// trade, fight, and light the beacon so the fog lifts off the Brinewyrm's
// cove. While you're away an AFK task runs on a rate model (afk.sim.ts).
//
// Open: the full tick engine (rules.sim.ts). Unattended: the AFK rate model
// only, so one long step matches many short ones.
//
// The rules are split by concern: data.sim.ts (numbers), world.sim.ts (the
// map and pathing), rules.sim.ts (state, ticks, world actions), ops.sim.ts
// (instant actions), talk.sim.ts (dialog), afk.sim.ts (idle), bots.sim.ts.
import { Decimal } from '../../core/bignum.ts';
import { geometricCost, pastEdge, type LocalConstantDef, type SharedEffect } from '../../core/constants.ts';
import { createRng } from '../../core/rng.ts';
import type { ActResult, Json, UniverseContext, UniverseSim, UniverseStatus } from '../../core/universe.ts';
import { afkRate, afkXpPerSec, comeBack, runAway } from './afk.sim.ts';
import { TICKWORLD_BOTS } from './bots.sim.ts';
import {
  COOKING,
  FIREMAKING,
  ITEMS,
  LEVEL_CAP,
  MONSTERS,
  QP_COMPLEXITY,
  RESOURCES,
  SKILLS,
  SLIP_BELOW,
  SLOTS,
  SMELTING,
  SMITHING,
  STORE,
  STYLES,
  XP_AT,
  type Slot,
  type Style,
} from './data.sim.ts';
import { doOp, type Op } from './ops.sim.ts';
import {
  TABS,
  advanceWorld,
  createState,
  fitInventory,
  say,
  tickLength,
  totalLevel,
  type AfkTask,
  type Item,
  type Mob,
  type Rules,
  type Tab,
  type Task,
  type TwState,
  type WorldInput,
} from './rules.sim.ts';
import { N, NPCS, OBJECTS, SPAWNS, inBounds } from './world.sim.ts';

export type TwAction = WorldInput | Op;

export const MAX_INVENTORY = 112;
const MOB_COUNT = SPAWNS.reduce((a, sp) => a + sp.n, 0);
const QUEUE_CAP = 16;
/** Messages kept in the save, so the chat box isn't empty when you come back. */
const SAVED_MSGS = 12;
/** Longest text kept in a save (the welcome-back report, a message). */
const TEXT_CAP = 4000;

export const CONSTANTS: readonly LocalConstantDef[] = [
  {
    id: 'XP_RATE',
    name: 'XP_RATE',
    description: 'XP for everything the islanders do. Levels still stop at the version’s cap.',
    value: (l) => (l >= 10 ? 1000 : 2 ** l),
    cost: geometricCost(250_000, 6),
    maxLevel: 10,
    display: (v) => `${v}  /* ×XP */`,
  },
  {
    id: 'RESPAWN',
    name: 'RESPAWN',
    description: 'How long trees, rocks and monsters take to come back, as a share of the time first written.',
    value: (l) => Math.max(0.1, Math.round((1 - 0.1 * l) * 100) / 100),
    cost: geometricCost(150_000, 3.2),
    maxLevel: 9,
    display: (v) => `${Math.round(v * 100)}%  /* of base time */`,
  },
  {
    id: 'INVENTORY',
    name: 'INVENTORY',
    description: 'Slots in every islander’s pack. Fewer trips to the bank.',
    value: (l) => 28 + 14 * l,
    cost: geometricCost(200_000, 4),
    maxLevel: 6,
    display: (v) => `${v}  /* slots */`,
  },
];

/** What God's build does on the island (D-025): rules, not multipliers. */
export const SHARED_EFFECTS: Readonly<Record<string, SharedEffect>> = {
  TIME: {
    effect: 'The world ticks every 0.6 s ÷ 2^TIME. Past ×3 (ticks under 0.2 s) hands slip and some actions fail.',
    stable: { min: -2, max: 1.5 },
  },
  ENTROPY: { effect: 'Luck: drop counts swing wider, and nests and lost purses turn up more often.' },
  GRAVITY: { effect: 'Heavy gear drains run energy faster.' },
};

function capFor(version: number): number {
  return LEVEL_CAP[Math.max(0, Math.min(LEVEL_CAP.length - 1, version - 1))]!;
}

export function rulesFor(ctx: Pick<UniverseContext, 'constants' | 'shared' | 'rng'>, version: number): Rules {
  return {
    tickLen: tickLength(ctx.shared.TIME ?? 0),
    xpRate: ctx.constants.XP_RATE ?? 1,
    respawn: ctx.constants.RESPAWN ?? 1,
    invSize: Math.max(1, Math.min(MAX_INVENTORY, Math.round(ctx.constants.INVENTORY ?? 28))),
    entropy: ctx.shared.ENTROPY ?? 0.3,
    gravity: ctx.shared.GRAVITY ?? 1,
    cap: capFor(version),
    rng: ctx.rng,
  };
}

const VERSIONS = [{ version: 1, name: 'Island', summary: 'Ten skills to level 30, the beacon quest, a shop and the Brinewyrm.', refactorAt: 260, cap: 310 }] as const;

/** Back from time away (or opened for the first time since): bank what was made and write the report. */
function welcomeBack(s: TwState, r: Rules): void {
  if (!s.away) return;
  const text = comeBack(s, r);
  if (text) {
    s.report = text;
    say(s, text);
  }
}

function startAway(s: TwState): void {
  s.away ??= { sec: 0, xp0: [...s.xp], items: {} };
  s.queue = [];
}

export const tickworld: UniverseSim<TwState, TwAction> = {
  id: 'tickworld',
  name: 'Tickworld',
  file: 'tick.c',
  tagline: 'A whole world that keeps ticking while you’re away.',
  tier: 3,
  // Tier 3's prices (D-029).
  unlock: { cycles: 1_000_000, complexity: 120 },
  backgroundCost: 2_000_000,
  memory: 3,
  outputUnit: 'XP',
  cyclesPerOutput: 40,
  versions: VERSIONS,
  stateVersion: 1,
  constants: CONSTANTS,
  sharedEffects: SHARED_EFFECTS,
  bots: TICKWORLD_BOTS,
  // On its own page the island keeps ticking while you're away (D-030): the
  // time is played unfocused (the AFK model), and the letter comes on return.
  awayProgress: true,

  create(seed, version) {
    return createState(seed, Math.max(1, Math.min(VERSIONS.length, Math.floor(version) || 1)), createRng);
  },

  simulate(s, dt, ctx) {
    if (!(dt > 0)) return { output: new Decimal(0) };
    const r = rulesFor(ctx, s.v);
    s.out = 0;
    if (ctx.focused) {
      welcomeBack(s, r);
      advanceWorld(s, dt, r);
      const k = Math.exp(-dt / 30);
      s.rate = s.rate * k + (s.out / dt) * (1 - k);
    } else {
      startAway(s);
      runAway(s, dt, r);
    }
    const out = s.out;
    s.out = 0;
    return { output: new Decimal(out > 0 ? out : 0) };
  },

  act(s, a, ctx): ActResult {
    const r = rulesFor(ctx, s.v);
    s.out = 0;
    if (ctx.focused) welcomeBack(s, r);
    let res: ActResult;
    if (isWorld(a)) {
      if (!ctx.focused) return { ok: false, reason: 'not open' };
      if (s.queue.length >= QUEUE_CAP) return { ok: false, reason: 'too many inputs' };
      s.queue.push({ a, at: s.acc + Math.max(0, Math.min(r.tickLen * 2, ctx.sinceStep)) });
      res = { ok: true };
    } else {
      const o = doOp(s, a, r);
      res = o.ok ? { ok: true } : { ok: false, reason: o.reason };
    }
    const out = s.out;
    s.out = 0;
    return out > 0 ? { ...res, output: new Decimal(out) } : res;
  },

  onConstantChange(s, id, value, ctx) {
    s.gossip = { id, tick: s.tick };
    if (id === 'INVENTORY') fitInventory(s, Math.max(1, Math.min(MAX_INVENTORY, Math.round(value))));
    if (id === 'RESPAWN' && value <= 0.3) ctx.log('tick.c: the woodsmen swear the trees grow back while they watch.', 'universe');
    if (id === 'XP_RATE' && value >= 100) ctx.log('tick.c: the islanders learn a trade in an afternoon.', 'universe');
  },

  complexity(s) {
    const cap = VERSIONS[Math.min(VERSIONS.length, s.v) - 1]!.cap;
    return Math.min(cap, totalLevel(s, capFor(s.v)) + QP_COMPLEXITY * s.qp);
  },

  status(s, ctx): UniverseStatus {
    const r = rulesFor(ctx, s.v);
    const health: UniverseStatus['health'] = pastEdge(SHARED_EFFECTS.TIME, ctx.shared.TIME ?? 0) > 0 || r.tickLen < SLIP_BELOW ? 'fragile' : 'ok';
    if (ctx.focused) {
      const t = s.p.task;
      const detail = t ? taskLabel(t) : 'idle on the Isle of Cadence';
      return { outputPerSec: new Decimal(Number.isFinite(s.rate) && s.rate > 0 ? s.rate : 0), health, detail };
    }
    const rate = s.afk ? afkRate(s, s.afk, r) : null;
    const detail = !rate ? 'idle: no AFK task set' : 'why' in rate ? `AFK task stuck: ${rate.why}` : rate.label;
    return { outputPerSec: new Decimal(afkXpPerSec(s, r)), health, detail };
  },

  parseAction: parseAction,
  save: saveState,
  load: (data) => loadState(data),
};

function isWorld(a: TwAction): a is WorldInput {
  return WORLD_TYPES.has(a.t);
}
const WORLD_TYPES = new Set(['walk', 'obj', 'npc', 'mob', 'take', 'light', 'use', 'usefire', 'strike']);

function taskLabel(t: Task): string {
  switch (t.k) {
    case 'gather': {
      const res = RESOURCES[OBJECTS[t.o]!.type]!;
      return `${res.verb === 'Chop' ? 'chopping' : res.verb === 'Mine' ? 'mining' : 'fishing'} ${res.name.toLowerCase()}`;
    }
    case 'light':
      return 'lighting fires';
    case 'cook':
      return 'cooking';
    case 'smelt':
      return 'smelting';
    case 'smith':
      return 'smithing';
    case 'fight':
      return 'fighting';
    case 'walk':
      return 'walking';
    default:
      return 'busy';
  }
}

// ---------------------------------------------------------------- actions

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const coord = (v: unknown): v is number => isInt(v, 0, N - 1);
const slot = (v: unknown): v is number => isInt(v, 0, MAX_INVENTORY - 1);
const count = (v: unknown): v is number => isInt(v, 1, 1e9);

export function parseAfk(raw: unknown): AfkTask | null {
  if (!isObj(raw)) return null;
  switch (raw.k) {
    case 'gather':
      return typeof raw.res === 'string' && RESOURCES[raw.res] && (raw.mode === 'bank' || raw.mode === 'drop') ? { k: 'gather', res: raw.res, mode: raw.mode } : null;
    case 'cook':
      return typeof raw.raw === 'string' && COOKING.some((c) => c.raw === raw.raw) ? { k: 'cook', raw: raw.raw } : null;
    case 'smelt':
      return typeof raw.bar === 'string' && SMELTING.some((d) => d.bar === raw.bar) ? { k: 'smelt', bar: raw.bar } : null;
    case 'smith':
      return typeof raw.r === 'string' && SMITHING.some((d) => d.id === raw.r) ? { k: 'smith', r: raw.r } : null;
    case 'burn':
      return typeof raw.log === 'string' && FIREMAKING.some((f) => f.log === raw.log) ? { k: 'burn', log: raw.log } : null;
    default:
      return null;
  }
}

export function parseAction(raw: unknown): TwAction | null {
  if (!isObj(raw)) return null;
  const a = raw;
  switch (a.t) {
    case 'walk':
    case 'take':
      return coord(a.x) && coord(a.y) ? { t: a.t, x: a.x, y: a.y } : null;
    case 'obj':
      if (!isInt(a.o, 0, OBJECTS.length - 1)) return null;
      if (a.op === undefined) return { t: 'obj', o: a.o };
      return a.op === 'start' ? { t: 'obj', o: a.o, op: 'start' } : null;
    case 'npc':
      if (!isInt(a.n, 0, NPCS.length - 1)) return null;
      if (a.op === undefined) return { t: 'npc', n: a.n };
      return a.op === 'talk' || a.op === 'bank' || a.op === 'trade' ? { t: 'npc', n: a.n, op: a.op } : null;
    case 'mob':
      return isInt(a.m, 0, MOB_COUNT - 1) ? { t: 'mob', m: a.m } : null;
    case 'light':
      return slot(a.slot) ? { t: 'light', slot: a.slot } : null;
    case 'use':
      return slot(a.slot) && isInt(a.o, 0, OBJECTS.length - 1) ? { t: 'use', slot: a.slot, o: a.o } : null;
    case 'usefire':
      return slot(a.slot) && coord(a.x) && coord(a.y) ? { t: 'usefire', slot: a.slot, x: a.x, y: a.y } : null;
    case 'strike':
    case 'depositAll':
    case 'close':
    case 'dismiss':
      return { t: a.t };
    case 'drop':
    case 'equip':
    case 'eat':
      return slot(a.slot) ? { t: a.t, slot: a.slot } : null;
    case 'deposit':
      if (!slot(a.slot)) return null;
      if (a.n === undefined) return { t: 'deposit', slot: a.slot };
      return count(a.n) ? { t: 'deposit', slot: a.slot, n: a.n } : null;
    case 'sell':
      return slot(a.slot) && count(a.n) ? { t: 'sell', slot: a.slot, n: a.n } : null;
    case 'withdraw':
    case 'buy':
      return typeof a.id === 'string' && ITEMS[a.id] && count(a.n) ? { t: a.t, id: a.id, n: a.n } : null;
    case 'unequip':
      return typeof a.at === 'string' && (SLOTS as readonly string[]).includes(a.at) ? { t: 'unequip', at: a.at as Slot } : null;
    case 'swap':
      return slot(a.a) && slot(a.b) ? { t: 'swap', a: a.a, b: a.b } : null;
    case 'choose':
      return isInt(a.i, 0, 9) ? { t: 'choose', i: a.i } : null;
    case 'run':
      return typeof a.on === 'boolean' ? { t: 'run', on: a.on } : null;
    case 'style':
      return typeof a.s === 'string' && (STYLES as readonly string[]).includes(a.s) ? { t: 'style', s: a.s as Style } : null;
    case 'make':
      return typeof a.id === 'string' && (SMELTING.some((d) => d.bar === a.id) || SMITHING.some((d) => d.id === a.id)) ? { t: 'make', id: a.id } : null;
    case 'tab':
      return a.tab === null || (typeof a.tab === 'string' && (TABS as readonly string[]).includes(a.tab)) ? { t: 'tab', tab: a.tab as Tab | null } : null;
    case 'afk': {
      if (a.task === 'auto') return { t: 'afk', task: 'auto' };
      const task = parseAfk(a.task);
      return task ? { t: 'afk', task } : null;
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- save

const z = (n: number): number => n + 0; // no -0 in saves
const itemJ = (it: Item | null): Json => (it ? [it.id, it.n] : null);
const recJ = (r: Record<string, number>): Json => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, z(v)]));

function taskJ(t: Task | null): Json {
  return t ? (JSON.parse(JSON.stringify(t)) as Json) : null;
}

export function saveState(s: TwState): Json {
  return {
    v: s.v,
    seed: s.seed,
    tick: s.tick,
    acc: z(s.acc),
    queue: s.queue.map((q) => ({ a: q.a as unknown as Json, at: z(q.at) })),
    p: { x: s.p.x, y: s.p.y, path: [...s.p.path], run: s.p.run, energy: z(s.p.energy), hp: s.p.hp, style: s.p.style, task: taskJ(s.p.task), cd: s.p.cd },
    xp: s.xp.map(z),
    inv: s.inv.map(itemJ),
    eq: { ...s.eq },
    bank: recJ(s.bank),
    gone: recJ(s.gone),
    mobs: s.mobs.map((m) => [m.x, m.y, m.hp, m.dead, m.cd, m.aggro ? 1 : 0, m.daze, m.slamIn, m.slam ? [m.slam.x, m.slam.y, m.slam.t] : null]),
    fires: s.fires.map((f) => [f.x, f.y, f.t]),
    piles: s.piles.map((q) => [q.x, q.y, q.id, q.n, q.t]),
    store: recJ(s.store),
    quest: s.quest,
    qp: s.qp,
    kills: recJ(s.kills),
    ui: s.ui,
    dialog: s.dialog ? { npc: s.dialog.npc, node: s.dialog.node } : null,
    afk: s.afk ? ({ ...s.afk } as unknown as Json) : null,
    afkAuto: s.afkAuto,
    tab: s.tab,
    pend: recJ(s.pend),
    away: s.away ? { sec: z(s.away.sec), xp0: s.away.xp0.map(z), items: recJ(s.away.items) } : null,
    report: s.report === null ? null : s.report.slice(0, TEXT_CAP),
    gossip: s.gossip ? { id: s.gossip.id, tick: s.gossip.tick } : null,
    msgs: s.msgs.slice(-SAVED_MSGS).map((m) => ({ tick: m.tick, text: m.text.slice(0, TEXT_CAP), kind: m.kind ?? 'game' })),
  };
}

const MAX_XP = XP_AT[99]! * 10;
const DIALOG_NODES = new Set(['start', 'chat', 'why']);
const UIS = new Set(['bank', 'store', 'smelt', 'smith']);
const MSG_KINDS = new Set(['game', 'npc', 'level', 'warn']);

export function loadState(data: Json): TwState {
  const d = isObj(data) ? (data as Record<string, Json>) : {};
  const num = (v: unknown, def: number, min: number, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
  const int = (v: unknown, def: number, min: number, max: number): number => Math.floor(num(v, def, min, max));
  const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const rec = (v: unknown, keyOk: (k: string) => boolean, min: number, max: number, whole: boolean): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!isObj(v)) return out;
    for (const [k, x] of Object.entries(v)) {
      if (!keyOk(k) || typeof x !== 'number' || !Number.isFinite(x)) continue;
      const n = Math.min(max, Math.max(min, whole ? Math.floor(x) : x));
      if (whole && n === 0) continue;
      out[k] = z(n);
    }
    return out;
  };

  const version = int(d.v, 1, 1, VERSIONS.length);
  const seed = int(d.seed, 1, 0, 2 ** 32 - 1) >>> 0;
  const s = createState(seed, version, createRng);
  s.tick = int(d.tick, 0, 0, 2 ** 40);
  s.acc = z(num(d.acc, 0, 0, 10));

  const pd = isObj(d.p) ? (d.p as Record<string, unknown>) : {};
  const px = int(pd.x, s.p.x, 0, N - 1);
  const py = int(pd.y, s.p.y, 0, N - 1);
  s.p.x = px;
  s.p.y = py;
  s.p.path = arr(pd.path).filter((v): v is number => isInt(v, 0, N * N - 1)).slice(0, 4096);
  s.p.run = pd.run === true;
  s.p.energy = z(num(pd.energy, s.p.energy, 0, 100));
  s.p.hp = int(pd.hp, s.p.hp, 1, 99);
  s.p.style = typeof pd.style === 'string' && (STYLES as readonly string[]).includes(pd.style) ? (pd.style as Style) : 'accurate';
  s.p.task = parseTask(pd.task, s);
  s.p.cd = int(pd.cd, 0, 0, 20);

  const xp = arr(d.xp);
  s.xp = SKILLS.map((_, i) => z(num(xp[i], s.xp[i]!, 0, MAX_XP)));

  const inv = arr(d.inv);
  const size = Math.max(28, Math.min(MAX_INVENTORY, inv.length || 28));
  s.inv = Array.from({ length: size }, (_, i) => parseItem(inv[i]));
  s.inv.forEach((it, i) => {
    if (it && !ITEMS[it.id]!.stack && it.n > 1) s.inv[i] = { id: it.id, n: 1 };
  });

  const eq = isObj(d.eq) ? d.eq : {};
  for (const slotId of SLOTS) {
    const id = (eq as Record<string, unknown>)[slotId];
    s.eq[slotId] = typeof id === 'string' && ITEMS[id]?.equip?.slot === slotId ? id : null;
  }
  s.bank = rec(d.bank, (k) => !!ITEMS[k], 0, 1e12, true);
  s.gone = rec(d.gone, (k) => /^\d+$/.test(k) && Number(k) < OBJECTS.length && !!RESOURCES[OBJECTS[Number(k)]!.type], 1, 1e6, true);

  const mobs = arr(d.mobs);
  s.mobs = s.mobs.map((m, i) => parseMob(mobs[i], m));
  s.fires = arr(d.fires)
    .slice(0, 60)
    .flatMap((f) => (Array.isArray(f) && isInt(f[0], 0, N - 1) && isInt(f[1], 0, N - 1) && isInt(f[2], 1, 1000) ? [{ x: f[0], y: f[1], t: f[2] }] : []));
  s.piles = arr(d.piles)
    .slice(0, 60)
    .flatMap((q) =>
      Array.isArray(q) && isInt(q[0], 0, N - 1) && isInt(q[1], 0, N - 1) && typeof q[2] === 'string' && ITEMS[q[2]] && isInt(q[3], 1, 1e9) && isInt(q[4], 1, 1000)
        ? [{ x: q[0], y: q[1], id: q[2], n: q[3], t: q[4] }]
        : [],
    );
  if (isObj(d.store)) s.store = { ...Object.fromEntries(STORE.map((x) => [x.item, 0])), ...rec(d.store, (k) => !!ITEMS[k], 0, 1e9, true) };
  s.quest = int(d.quest, 0, 0, 4);
  s.qp = int(d.qp, 0, 0, 1000);
  s.kills = rec(d.kills, (k) => !!MONSTERS[k], 0, 1e9, true);
  s.ui = typeof d.ui === 'string' && UIS.has(d.ui) ? (d.ui as TwState['ui']) : null;
  const dg = isObj(d.dialog) ? (d.dialog as Record<string, unknown>) : null;
  s.dialog = dg && isInt(dg.npc, 0, NPCS.length - 1) && typeof dg.node === 'string' && DIALOG_NODES.has(dg.node) ? { npc: dg.npc, node: dg.node } : null;
  s.afk = parseAfk(d.afk);
  s.afkAuto = d.afkAuto !== false;
  s.tab = d.tab === null ? null : typeof d.tab === 'string' && (TABS as readonly string[]).includes(d.tab) ? (d.tab as Tab) : 'pack';
  s.pend = rec(d.pend, (k) => !!ITEMS[k], -1e12, 1e12, false);
  const aw = isObj(d.away) ? (d.away as Record<string, unknown>) : null;
  if (aw) {
    const xp0 = arr(aw.xp0);
    s.away = {
      sec: z(num(aw.sec, 0, 0, 1e9)),
      xp0: SKILLS.map((_, i) => z(num(xp0[i], s.xp[i]!, 0, MAX_XP))),
      items: rec(aw.items, (k) => !!ITEMS[k], -1e12, 1e12, false),
    };
  }
  s.report = typeof d.report === 'string' ? d.report.slice(0, TEXT_CAP) : null;
  const gs = isObj(d.gossip) ? (d.gossip as Record<string, unknown>) : null;
  s.gossip = gs && typeof gs.id === 'string' && /^[A-Z_]{1,20}$/.test(gs.id) && isInt(gs.tick, 0, 2 ** 40) ? { id: gs.id, tick: gs.tick } : null;
  s.queue = arr(d.queue)
    .slice(0, QUEUE_CAP)
    .flatMap((q) => {
      if (!isObj(q)) return [];
      const a = parseAction(q.a);
      return a && isWorld(a) && typeof q.at === 'number' && Number.isFinite(q.at) && q.at >= 0 && q.at <= 10 ? [{ a, at: z(q.at) }] : [];
    });
  if (Array.isArray(d.msgs)) s.msgs = arr(d.msgs)
    .slice(-SAVED_MSGS)
    .flatMap((m) =>
      isObj(m) && isInt(m.tick, 0, 2 ** 40) && typeof m.text === 'string' ? [{ tick: m.tick, text: m.text.slice(0, TEXT_CAP), kind: typeof m.kind === 'string' && MSG_KINDS.has(m.kind) ? (m.kind as 'game') : 'game' }] : [],
    );
  return s;
}

function parseItem(v: unknown): Item | null {
  if (!Array.isArray(v) || typeof v[0] !== 'string' || !ITEMS[v[0]] || !isInt(v[1], 1, 1e12)) return null;
  return { id: v[0], n: v[1] };
}

function parseMob(v: unknown, base: Mob): Mob {
  if (!Array.isArray(v)) return base;
  const def = MONSTERS[base.type]!;
  const [x, y, hp, dead, cd, aggro, daze, slamIn, slam] = v as unknown[];
  const m: Mob = { ...base };
  if (isInt(x, 0, N - 1) && isInt(y, 0, N - 1) && inBounds(x, y)) {
    m.x = x;
    m.y = y;
  }
  m.hp = isInt(hp, 0, def.hp) ? hp : def.hp;
  m.dead = isInt(dead, 0, 100000) ? dead : 0;
  if (m.hp <= 0 && m.dead === 0) m.hp = def.hp;
  m.cd = isInt(cd, 0, 50) ? cd : 0;
  m.aggro = aggro === 1;
  m.daze = isInt(daze, 0, 50) ? daze : 0;
  m.slamIn = isInt(slamIn, 0, 1000) ? slamIn : base.slamIn;
  m.slam = Array.isArray(slam) && isInt(slam[0], 0, N - 1) && isInt(slam[1], 0, N - 1) && isInt(slam[2], 0, 50) ? { x: slam[0], y: slam[1], t: slam[2] } : null;
  return m;
}

function parseTask(v: unknown, s: TwState): Task | null {
  if (!isObj(v)) return null;
  const c = isInt(v.c, 0, 100) ? v.c : 0;
  const o = isInt(v.o, 0, OBJECTS.length - 1) ? v.o : -1;
  switch (v.k) {
    case 'walk':
      return { k: 'walk' };
    case 'gather':
      return o >= 0 && RESOURCES[OBJECTS[o]!.type] ? { k: 'gather', o, c } : null;
    case 'light':
      return typeof v.log === 'string' && FIREMAKING.some((f) => f.log === v.log) ? { k: 'light', log: v.log, c } : null;
    case 'cook': {
      if (typeof v.raw !== 'string' || !COOKING.some((d) => d.raw === v.raw)) return null;
      if (o >= 0 && OBJECTS[o]!.type === 'range') return { k: 'cook', o, fx: -1, fy: -1, raw: v.raw, c };
      return v.o === -1 && coord(v.fx) && coord(v.fy) ? { k: 'cook', o: -1, fx: v.fx, fy: v.fy, raw: v.raw, c } : null;
    }
    case 'smelt':
      return typeof v.bar === 'string' && SMELTING.some((d) => d.bar === v.bar) ? { k: 'smelt', bar: v.bar, c } : null;
    case 'smith':
      return typeof v.r === 'string' && SMITHING.some((d) => d.id === v.r) ? { k: 'smith', r: v.r, c } : null;
    case 'fight':
      return isInt(v.m, 0, s.mobs.length - 1) ? { k: 'fight', m: v.m } : null;
    case 'talk':
      return isInt(v.npc, 0, NPCS.length - 1) ? { k: 'talk', npc: v.npc } : null;
    case 'open':
      return o >= 0 && typeof v.ui === 'string' && UIS.has(v.ui) ? { k: 'open', o, ui: v.ui as 'bank' } : null;
    case 'take':
      return coord(v.x) && coord(v.y) ? { k: 'take', x: v.x, y: v.y } : null;
    case 'beacon':
      return o >= 0 && OBJECTS[o]!.type === 'beacon' ? { k: 'beacon', o } : null;
    default:
      return null;
  }
}
