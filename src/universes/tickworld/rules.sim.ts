// Tickworld's rules: the state, the 0.6 s tick, and every action. Pure and
// deterministic: all randomness comes from the universe's own stream
// (ctx.rng), the map is static (world.sim.ts), the numbers are data
// (data.sim.ts).
import { nextFloat, nextInt, type RngState } from '../../core/rng.ts';
import {
  ATTACK_TICKS,
  BASE_TICK,
  COOK_TICKS,
  COOKING,
  DAZE_TICKS,
  EAT_DELAY,
  FIRE_TICKS,
  FIREMAKING,
  HP_XP_PER_DAMAGE,
  ITEMS,
  LEASH,
  LEVEL_CAP,
  LIGHT_TICKS,
  MONSTERS,
  P_CAP_STRIKE,
  QUEST,
  RESOURCES,
  RESTOCK_TICKS,
  RUN_COST,
  RUN_MAX,
  RUN_REGEN,
  RUN_WEIGHT,
  SKILLS,
  SKILL_INDEX,
  SKILL_NAMES,
  SLAM_EVERY,
  SLAM_MAX,
  SLAM_MIN,
  SLAM_WARN,
  SLIP_BELOW,
  SLOTS,
  SMELT_TICKS,
  SMELTING,
  SMITH_TICKS,
  SMITHING,
  START_HITPOINTS,
  START_ITEMS,
  STORE,
  STRIKE_BONUS,
  STRIKE_TICK,
  STYLE_SKILL,
  SWING_TICKS,
  XP_AT,
  XP_PER_DAMAGE,
  burnChance,
  buyPrice,
  gatherChance,
  hitChance,
  levelFor,
  lightChance,
  maxHit,
  sellPrice,
  type ResourceDef,
  type SkillId,
  type Slot,
  type Style,
} from './data.sim.ts';
import { COVE, NPCS, OBJECTS, SPAWN, SPAWNS, blocked, canStep, cheb, findPath, idx, inBounds, terrain, type PathGoal } from './world.sim.ts';

// ---------------------------------------------------------------- state

export interface Item {
  id: string;
  n: number;
}

/** What the player is busy with. Tasks that need you next to something walk there first. */
export type Task =
  | { k: 'walk' }
  | { k: 'gather'; o: number; c: number }
  | { k: 'light'; log: string; c: number }
  | { k: 'cook'; o: number; fx: number; fy: number; raw: string; c: number }
  | { k: 'smelt'; bar: string; c: number }
  | { k: 'smith'; r: string; c: number }
  | { k: 'fight'; m: number }
  | { k: 'talk'; npc: number }
  | { k: 'open'; o: number; ui: 'bank' | 'store' | 'smelt' | 'smith' }
  | { k: 'take'; x: number; y: number }
  | { k: 'beacon'; o: number };

export interface Player {
  x: number;
  y: number;
  /** Tiles still to walk, as map indices. */
  path: number[];
  run: boolean;
  energy: number;
  hp: number;
  style: Style;
  task: Task | null;
  /** Ticks until your next swing in a fight. */
  cd: number;
}

export interface Mob {
  type: string;
  /** Which spawn group it belongs to. */
  home: number;
  x: number;
  y: number;
  hp: number;
  /** Ticks until it comes back (0: alive). */
  dead: number;
  /** Ticks until its next attack. */
  cd: number;
  /** It's fighting you. */
  aggro: boolean;
  /** The wyrm only: ticks dazed after a missed slam. */
  daze: number;
  /** The wyrm only: a slam on the way. */
  slam: { x: number; y: number; t: number } | null;
  /** The wyrm only: ticks until its next slam. */
  slamIn: number;
}

export interface Fire {
  x: number;
  y: number;
  t: number;
}
export interface Pile {
  x: number;
  y: number;
  id: string;
  n: number;
  /** Ticks until it vanishes. */
  t: number;
}

export type AfkTask =
  | { k: 'gather'; res: string; mode: 'bank' | 'drop' }
  | { k: 'cook'; raw: string }
  | { k: 'smelt'; bar: string }
  | { k: 'smith'; r: string }
  | { k: 'burn'; log: string };

export interface Away {
  /** Real seconds away. */
  sec: number;
  /** XP per skill when you left. */
  xp0: number[];
  /** Items made (or used, negative) while away. */
  items: Record<string, number>;
}

export type Ui = 'bank' | 'store' | 'smelt' | 'smith';
/** The side panel's tabs (where you left it is saved, like the rest of your screen). */
export const TABS = ['pack', 'skills', 'gear', 'quest', 'afk'] as const;
export type Tab = (typeof TABS)[number];

export interface Dialog {
  npc: number;
  node: string;
}

/** Things the view draws for a moment: XP drops, hit splats, level-ups. Not saved. */
export type Fx =
  | { k: 'xp'; tick: number; skill: SkillId; xp: number }
  | { k: 'level'; tick: number; skill: SkillId; level: number }
  | { k: 'hit'; tick: number; x: number; y: number; dmg: number; on: 'you' | 'mob' }
  | { k: 'strike'; tick: number; ok: boolean }
  | { k: 'slam'; tick: number; x: number; y: number; hit: boolean };

export interface Msg {
  tick: number;
  text: string;
  kind?: 'game' | 'npc' | 'level' | 'warn';
}

export interface TwState {
  v: number;
  seed: number;
  /** Ticks since the world was written. */
  tick: number;
  /** Real seconds since the last tick. */
  acc: number;
  /** Inputs not yet applied: `at` is seconds after the last tick when they happened. */
  queue: { a: WorldInput; at: number }[];
  p: Player;
  /** XP per skill, in SKILLS order. */
  xp: number[];
  inv: (Item | null)[];
  eq: Record<Slot, string | null>;
  bank: Record<string, number>;
  /** Resources used up: object index → ticks until it grows back. */
  gone: Record<string, number>;
  mobs: Mob[];
  fires: Fire[];
  piles: Pile[];
  /** What the store holds now, by item. */
  store: Record<string, number>;
  /** 0 not started, 1 bring logs, 2 bring bracket, 3 light the beacon, 4 done. */
  quest: number;
  qp: number;
  /** Monsters defeated, by type (the Brinewyrm's count is the boss kill count). */
  kills: Record<string, number>;
  ui: Ui | null;
  dialog: Dialog | null;
  afk: AfkTask | null;
  /** The AFK task follows whatever you last did, until you pick one yourself. */
  afkAuto: boolean;
  /** The side panel tab you left open (null: closed). */
  tab: Tab | null;
  /** Fractional items from the background rate model, committed when you come back. */
  pend: Record<string, number>;
  away: Away | null;
  /** The welcome-back summary, until you close it. */
  report: string | null;
  /** The last constant God changed, so the islanders can talk about it. */
  gossip: { id: string; tick: number } | null;
  /** Not saved: */
  msgs: Msg[];
  fx: Fx[];
  /** XP gained since the last simulate/act returned it. */
  out: number;
  /** Recent XP per second while open (for the process list). */
  rate: number;
}

export type WorldInput =
  | { t: 'walk'; x: number; y: number }
  | { t: 'obj'; o: number; op?: string }
  | { t: 'npc'; n: number; op?: 'talk' | 'bank' | 'trade' }
  | { t: 'mob'; m: number }
  | { t: 'take'; x: number; y: number }
  | { t: 'light'; slot: number }
  | { t: 'use'; slot: number; o: number }
  | { t: 'usefire'; slot: number; x: number; y: number }
  | { t: 'strike' };

/** The rule values a step needs, read from the universe's context. */
export interface Rules {
  tickLen: number;
  xpRate: number;
  respawn: number;
  invSize: number;
  entropy: number;
  gravity: number;
  cap: number;
  rng: RngState;
}

export const MSG_CAP = 40;
const FX_CAP = 60;

export const skillLevel = (s: TwState, skill: SkillId, cap: number = LEVEL_CAP[0]): number => levelFor(s.xp[SKILL_INDEX[skill]] ?? 0, cap);
export const levels = (s: TwState, cap: number): number[] => s.xp.map((x) => levelFor(x, cap));
export const totalLevel = (s: TwState, cap: number): number => levels(s, cap).reduce((a, b) => a + b, 0);
export const fogLifted = (s: TwState): boolean => s.quest >= 4;

export function say(s: TwState, text: string, kind: Msg['kind'] = 'game'): void {
  s.msgs.push({ tick: s.tick, text, kind });
  if (s.msgs.length > MSG_CAP) s.msgs.splice(0, s.msgs.length - MSG_CAP);
}
function fx(s: TwState, e: Fx): void {
  s.fx.push(e);
  if (s.fx.length > FX_CAP) s.fx.splice(0, s.fx.length - FX_CAP);
}

// ---------------------------------------------------------------- creating

function spawnMobs(seedRng: RngState): Mob[] {
  const out: Mob[] = [];
  SPAWNS.forEach((sp, home) => {
    for (let k = 0; k < sp.n; k++) {
      const [x, y] = spawnTile(home, seedRng);
      const def = MONSTERS[sp.type]!;
      out.push({ type: sp.type, home, x, y, hp: def.hp, dead: 0, cd: 0, aggro: false, daze: 0, slam: null, slamIn: SLAM_EVERY });
    }
  });
  return out;
}

/** A free tile near a spawn point (the wyrm's inside its cove, the rest outside it). */
function spawnTile(home: number, rng: RngState): [number, number] {
  const sp = SPAWNS[home]!;
  const wyrm = sp.type === 'wyrm';
  for (let tries = 0; tries < 30; tries++) {
    const x = sp.x + nextInt(rng, sp.r * 2 + 1) - sp.r;
    const y = sp.y + nextInt(rng, sp.r * 2 + 1) - sp.r;
    if (!blocked(x, y, true) && wyrm === COVE.has(idx(x, y))) return [x, y];
  }
  return [sp.x, sp.y];
}

export function createState(seed: number, version: number, makeRng: (seed: number) => RngState): TwState {
  const inv: (Item | null)[] = Array(28).fill(null);
  START_ITEMS.forEach(([id, n], i) => (inv[i] = { id, n }));
  const xp = SKILLS.map((s) => (s === 'hitpoints' ? XP_AT[START_HITPOINTS]! : 0));
  return {
    v: version,
    seed: seed >>> 0,
    tick: 0,
    acc: 0,
    queue: [],
    p: { x: SPAWN.x, y: SPAWN.y, path: [], run: false, energy: RUN_MAX, hp: START_HITPOINTS, style: 'accurate', task: null, cd: 0 },
    xp,
    inv,
    eq: { weapon: null, head: null, body: null, shield: null },
    bank: {},
    gone: {},
    mobs: spawnMobs(makeRng(seed ^ 0x5eed)),
    fires: [],
    piles: [],
    store: Object.fromEntries(STORE.map((s) => [s.item, s.stock])),
    quest: 0,
    qp: 0,
    kills: {},
    ui: null,
    dialog: null,
    afk: null,
    afkAuto: true,
    tab: 'pack',
    pend: {},
    away: null,
    report: null,
    gossip: null,
    msgs: [{ tick: 0, text: 'Welcome to the Isle of Cadence. Click to walk; right-click (or press and hold) for more.', kind: 'game' }],
    fx: [],
    out: 0,
    rate: 0,
  };
}

// ---------------------------------------------------------------- inventory

export function freeSlots(s: TwState): number {
  let n = 0;
  for (const it of s.inv) if (!it) n++;
  return n;
}
export function countItem(s: TwState, id: string): number {
  let n = 0;
  for (const it of s.inv) if (it && it.id === id) n += it.n;
  return n;
}
export function hasRoomFor(s: TwState, id: string): boolean {
  if (ITEMS[id]?.stack && s.inv.some((it) => it?.id === id)) return true;
  return freeSlots(s) > 0;
}
/** Add items to the pack; returns how many didn't fit. */
export function addItem(s: TwState, id: string, n = 1): number {
  if (n <= 0 || !ITEMS[id]) return 0;
  if (ITEMS[id]!.stack) {
    const slot = s.inv.find((it) => it?.id === id);
    if (slot) {
      slot.n += n;
      return 0;
    }
    const i = s.inv.indexOf(null);
    if (i < 0) return n;
    s.inv[i] = { id, n };
    return 0;
  }
  let left = n;
  for (let i = 0; i < s.inv.length && left > 0; i++) {
    if (!s.inv[i]) {
      s.inv[i] = { id, n: 1 };
      left--;
    }
  }
  return left;
}
/** Remove up to n of an item from the pack; returns how many were removed. */
export function removeItem(s: TwState, id: string, n = 1): number {
  let left = n;
  for (let i = s.inv.length - 1; i >= 0 && left > 0; i--) {
    const it = s.inv[i];
    if (!it || it.id !== id) continue;
    const take = Math.min(left, it.n);
    it.n -= take;
    left -= take;
    if (it.n <= 0) s.inv[i] = null;
  }
  return n - left;
}
export function bankAdd(s: TwState, id: string, n: number): void {
  if (n <= 0 || !ITEMS[id]) return;
  s.bank[id] = (s.bank[id] ?? 0) + n;
}

/** Make the pack the size INVENTORY says; anything that no longer fits goes to the bank. */
export function fitInventory(s: TwState, size: number): void {
  while (s.inv.length < size) s.inv.push(null);
  if (s.inv.length > size) {
    const spill = s.inv.splice(size);
    for (const it of spill) if (it) bankAdd(s, it.id, it.n);
  }
}

/** The best tool of a kind you carry (pack or hands), with its bonus, if your level allows it. */
export function bestTool(s: TwState, tool: string, includeBank: boolean, cap: number): { id: string; bonus: number } | null {
  let best: { id: string; bonus: number } | null = null;
  const consider = (id: string) => {
    const d = ITEMS[id];
    if (!d || d.tool !== tool) return;
    if (d.req && levelFor(s.xp[SKILL_INDEX[d.req.skill]]!, cap) < d.req.level) return;
    const b = d.toolBonus ?? 0;
    if (!best || b > best.bonus) best = { id, bonus: b };
  };
  for (const it of s.inv) if (it) consider(it.id);
  for (const slot of SLOTS) if (s.eq[slot]) consider(s.eq[slot]!);
  if (includeBank) for (const id of Object.keys(s.bank)) if ((s.bank[id] ?? 0) > 0) consider(id);
  return best;
}

export function gearBonus(s: TwState): { att: number; str: number; def: number; weight: number } {
  const b = { att: 0, str: 0, def: 0, weight: 0 };
  for (const slot of SLOTS) {
    const e = s.eq[slot] ? ITEMS[s.eq[slot]!]?.equip : undefined;
    if (!e) continue;
    b.att += e.att ?? 0;
    b.str += e.str ?? 0;
    b.def += e.def ?? 0;
    b.weight += e.weight;
  }
  return b;
}

// ---------------------------------------------------------------- AFK

/** You just did something an AFK task can repeat: while the task is on auto, it follows you. */
export function noteActivity(s: TwState, task: AfkTask): void {
  if (!s.afkAuto) return;
  if (task.k === 'gather' && s.afk?.k === 'gather' && s.afk.res === task.res) return;
  s.afk = task;
}

// ---------------------------------------------------------------- XP

export function addXp(s: TwState, skill: SkillId, base: number, r: Pick<Rules, 'xpRate' | 'cap'>): void {
  if (!(base > 0)) return;
  const i = SKILL_INDEX[skill];
  const gain = base * r.xpRate;
  const before = levelFor(s.xp[i]!, r.cap);
  s.xp[i] = s.xp[i]! + gain;
  s.out += gain;
  fx(s, { k: 'xp', tick: s.tick, skill, xp: gain });
  const after = levelFor(s.xp[i]!, r.cap);
  if (after > before) {
    fx(s, { k: 'level', tick: s.tick, skill, level: after });
    say(s, `Your ${SKILL_NAMES[skill]} level is now ${after}.`, 'level');
    if (skill === 'hitpoints') s.p.hp += after - before;
  }
}

// ---------------------------------------------------------------- ticking

/**
 * Advance the open world by dt real seconds: inputs land on the tick after
 * they happened, and everything resolves on ticks. A very long step (only
 * tests and dev tools make one) is cut at MAX_TICKS_PER_STEP.
 */
export const MAX_TICKS_PER_STEP = 1000;
export function advanceWorld(s: TwState, dt: number, r: Rules): void {
  fitInventory(s, r.invSize);
  s.acc += dt;
  let ticks = 0;
  while (s.acc >= r.tickLen - 1e-9) {
    s.acc -= r.tickLen;
    // Inputs from before this tick apply now; later ones wait.
    const due: WorldInput[] = [];
    const keep: TwState['queue'] = [];
    for (const q of s.queue) {
      if (q.at < r.tickLen - 1e-9) due.push(q.a);
      else keep.push({ a: q.a, at: q.at - r.tickLen });
    }
    s.queue = keep;
    tick(s, due, r);
    if (++ticks >= MAX_TICKS_PER_STEP) {
      s.acc = 0;
      s.queue = [];
      break;
    }
  }
  if (s.acc < 0) s.acc = 0;
}

function tick(s: TwState, inputs: WorldInput[], r: Rules): void {
  s.tick++;
  let strike = false;
  for (const a of inputs) {
    if (a.t === 'strike' || (a.t === 'obj' && s.p.task?.k === 'gather' && s.p.task.o === a.o && !a.op)) strike = true;
    else startInput(s, a, r);
  }
  if (s.p.cd > 0) s.p.cd--;
  playerTick(s, strike, r);
  mobsTick(s, r);
  worldTick(s, r);
  if (s.tick % 15 === 0) {
    const maxHp = levelFor(s.xp[SKILL_INDEX.hitpoints]!, r.cap);
    if (s.p.hp < maxHp) s.p.hp++;
  }
}

/** A click in the world sets what you're doing from the next tick on. */
function startInput(s: TwState, a: WorldInput, r: Rules): void {
  s.ui = null;
  s.dialog = null;
  s.p.path = [];
  switch (a.t) {
    case 'walk':
      s.p.task = { k: 'walk' };
      setPath(s, { x: a.x, y: a.y, reach: 0 });
      return;
    case 'obj': {
      const o = OBJECTS[a.o];
      if (!o) return;
      const res = RESOURCES[o.type];
      if (res) s.p.task = { k: 'gather', o: o.i, c: 0 };
      else if (o.type === 'booth') s.p.task = { k: 'open', o: o.i, ui: 'bank' };
      else if (o.type === 'counter') s.p.task = { k: 'open', o: o.i, ui: 'store' };
      else if (o.type === 'furnace') s.p.task = { k: 'open', o: o.i, ui: 'smelt' };
      else if (o.type === 'anvil') s.p.task = { k: 'open', o: o.i, ui: 'smith' };
      else if (o.type === 'range') {
        const raw = s.inv.find((it) => it && COOKING.some((c) => c.raw === it.id));
        if (!raw) {
          say(s, 'You have nothing to cook.');
          s.p.task = null;
          return;
        }
        s.p.task = { k: 'cook', o: o.i, fx: -1, fy: -1, raw: raw.id, c: 0 };
      } else if (o.type === 'beacon') s.p.task = { k: 'beacon', o: o.i };
      else {
        s.p.task = { k: 'walk' };
        setPath(s, { x: o.x, y: o.y, reach: 1 });
        return;
      }
      setPath(s, { x: o.x, y: o.y, reach: 1 });
      return;
    }
    case 'npc': {
      const n = NPCS[a.n];
      if (!n) return;
      if (a.op === 'bank' || a.op === 'trade' || (n.type === 'banker' && a.op !== 'talk')) {
        const want = n.type === 'banker' ? 'booth' : 'counter';
        const near = OBJECTS.filter((o) => o.type === want).sort((x, y) => cheb(x.x, x.y, n.x, n.y) - cheb(y.x, y.y, n.x, n.y))[0];
        if (near && (n.type === 'banker' || n.type === 'shopkeeper')) {
          s.p.task = { k: 'open', o: near.i, ui: n.type === 'banker' ? 'bank' : 'store' };
          setPath(s, { x: near.x, y: near.y, reach: 1 });
          return;
        }
      }
      // Talk: bankers and Pell talk across their counters.
      const across = n.type === 'banker' ? 'booth' : n.type === 'shopkeeper' ? 'counter' : null;
      s.p.task = { k: 'talk', npc: n.i };
      if (across) {
        const near = OBJECTS.filter((o) => o.type === across).sort((x, y) => cheb(x.x, x.y, n.x, n.y) - cheb(y.x, y.y, n.x, n.y))[0]!;
        setPath(s, { x: near.x, y: near.y, reach: 1 });
      } else setPath(s, { x: n.x, y: n.y, reach: 1 });
      return;
    }
    case 'mob': {
      const m = s.mobs[a.m];
      if (!m || m.dead) return;
      if (m.type === 'wyrm' && !fogLifted(s)) return;
      s.p.task = { k: 'fight', m: a.m };
      setPath(s, { x: m.x, y: m.y, reach: 1 });
      return;
    }
    case 'take':
      s.p.task = { k: 'take', x: a.x, y: a.y };
      setPath(s, { x: a.x, y: a.y, reach: 0 });
      return;
    case 'light': {
      const it = s.inv[a.slot];
      const f = it ? FIREMAKING.find((d) => d.log === it.id) : undefined;
      if (!f) return;
      if (!countItem(s, 'tinderbox')) {
        say(s, 'You need a tinderbox to light a fire.');
        s.p.task = null;
        return;
      }
      if (skillLevel(s, 'firemaking', r.cap) < f.level) {
        say(s, `You need Firemaking ${f.level} to burn ${ITEMS[f.log]!.name.toLowerCase()}.`);
        s.p.task = null;
        return;
      }
      s.p.task = { k: 'light', log: f.log, c: 0 };
      return;
    }
    case 'use': {
      const it = s.inv[a.slot];
      const o = OBJECTS[a.o];
      if (!it || !o) return;
      if (o.type === 'range' && COOKING.some((c) => c.raw === it.id)) {
        s.p.task = { k: 'cook', o: o.i, fx: -1, fy: -1, raw: it.id, c: 0 };
        setPath(s, { x: o.x, y: o.y, reach: 1 });
      } else if (o.type === 'beacon') {
        s.p.task = { k: 'beacon', o: o.i };
        setPath(s, { x: o.x, y: o.y, reach: 1 });
      } else if (o.type === 'furnace' || o.type === 'anvil') {
        s.p.task = { k: 'open', o: o.i, ui: o.type === 'furnace' ? 'smelt' : 'smith' };
        setPath(s, { x: o.x, y: o.y, reach: 1 });
      } else say(s, 'Nothing interesting happens.');
      return;
    }
    case 'usefire': {
      const it = s.inv[a.slot];
      if (!it || !COOKING.some((c) => c.raw === it.id)) return;
      if (!s.fires.some((f) => f.x === a.x && f.y === a.y)) return;
      s.p.task = { k: 'cook', o: -1, fx: a.x, fy: a.y, raw: it.id, c: 0 };
      setPath(s, { x: a.x, y: a.y, reach: 1 });
      return;
    }
    case 'strike':
      return;
  }
}

function setPath(s: TwState, goal: PathGoal): void {
  const p = findPath(s.p.x, s.p.y, goal, fogLifted(s));
  s.p.path = p ? p.map(([x, y]) => idx(x, y)) : [];
}

/** Where the current task wants you, and how close. */
function taskGoal(s: TwState, t: Task): PathGoal | null {
  switch (t.k) {
    case 'gather':
    case 'open':
    case 'beacon':
      return { x: OBJECTS[t.o]!.x, y: OBJECTS[t.o]!.y, reach: 1 };
    case 'cook':
      return t.o >= 0 ? { x: OBJECTS[t.o]!.x, y: OBJECTS[t.o]!.y, reach: 1 } : { x: t.fx, y: t.fy, reach: 1 };
    case 'talk': {
      const n = NPCS[t.npc]!;
      const across = n.type === 'banker' ? 'booth' : n.type === 'shopkeeper' ? 'counter' : null;
      if (across) {
        const near = OBJECTS.filter((o) => o.type === across).sort((x, y) => cheb(x.x, x.y, n.x, n.y) - cheb(y.x, y.y, n.x, n.y))[0]!;
        return { x: near.x, y: near.y, reach: 1 };
      }
      return { x: n.x, y: n.y, reach: 1 };
    }
    case 'fight': {
      const m = s.mobs[t.m];
      return m ? { x: m.x, y: m.y, reach: 1 } : null;
    }
    case 'take':
      return { x: t.x, y: t.y, reach: 0 };
    default:
      return null;
  }
}

function inReach(s: TwState, g: PathGoal): boolean {
  const d = cheb(s.p.x, s.p.y, g.x, g.y);
  return g.reach === 0 ? d === 0 : d === 1;
}

/** Walk (or run) along the path; returns tiles moved. Stops early once in reach of `goal`. */
function move(s: TwState, r: Rules, goal: PathGoal | null): number {
  if (!s.p.path.length) {
    s.p.energy = Math.min(RUN_MAX, s.p.energy + RUN_REGEN);
    return 0;
  }
  const cost = (RUN_COST + RUN_WEIGHT * gearBonus(s).weight) * r.gravity;
  const running = s.p.run && s.p.energy >= cost && s.p.path.length > 1;
  const steps = running ? 2 : 1;
  let moved = 0;
  for (let k = 0; k < steps && s.p.path.length; k++) {
    if (goal && inReach(s, goal)) break;
    const next = s.p.path[0]!;
    const nx = next % 64;
    const ny = (next / 64) | 0;
    if (!canStep(s.p.x, s.p.y, nx - s.p.x, ny - s.p.y, fogLifted(s))) {
      s.p.path = [];
      break;
    }
    s.p.path.shift();
    s.p.x = nx;
    s.p.y = ny;
    moved++;
  }
  if (running && moved === 2) {
    s.p.energy = Math.max(0, s.p.energy - cost * 2);
    if (s.p.energy < cost) s.p.run = false;
  } else s.p.energy = Math.min(RUN_MAX, s.p.energy + RUN_REGEN);
  return moved;
}

function playerTick(s: TwState, strike: boolean, r: Rules): void {
  const t = s.p.task;
  if (!t || t.k === 'walk') {
    move(s, r, null);
    if (t && !s.p.path.length) s.p.task = null;
    return;
  }
  if (t.k === 'light' || t.k === 'smelt' || t.k === 'smith') {
    work(s, t, strike, r);
    return;
  }
  const goal = taskGoal(s, t);
  if (!goal) {
    s.p.task = null;
    return;
  }
  if (!inReach(s, goal)) {
    // Monsters move: re-aim at them each tick.
    if (t.k === 'fight' || !s.p.path.length) setPath(s, goal);
    if (!s.p.path.length) {
      say(s, 'I can’t reach that.');
      s.p.task = null;
      return;
    }
    move(s, r, goal);
    if (!inReach(s, goal)) return;
    // Arrived. Talking, opening and taking happen as you arrive; work starts next tick.
    if (t.k === 'gather') t.c = 0;
    if (t.k !== 'talk' && t.k !== 'open' && t.k !== 'take' && t.k !== 'beacon' && t.k !== 'fight') return;
  } else {
    s.p.path = [];
    s.p.energy = Math.min(RUN_MAX, s.p.energy + RUN_REGEN);
  }
  work(s, t, strike, r);
}

/** Do one tick of the task, in reach of its target. */
function work(s: TwState, t: Task, strike: boolean, r: Rules): void {
  switch (t.k) {
    case 'gather':
      return gatherTick(s, t, strike, r);
    case 'light':
      return lightTick(s, t, r);
    case 'cook':
      return cookTick(s, t, r);
    case 'smelt':
      return smeltTick(s, t, r);
    case 'smith':
      return smithTick(s, t, r);
    case 'fight':
      return fightTick(s, t, r);
    case 'talk':
      s.dialog = { npc: t.npc, node: 'start' };
      s.p.task = null;
      return;
    case 'open': {
      s.p.task = null;
      if (t.ui === 'smith' && !countItem(s, 'hammer')) {
        say(s, 'You need a hammer to work the metal.');
        return;
      }
      s.ui = t.ui;
      return;
    }
    case 'take': {
      s.p.task = null;
      for (const pile of s.piles.filter((q) => q.x === t.x && q.y === t.y)) {
        const left = addItem(s, pile.id, pile.n);
        if (left > 0) say(s, 'Your pack is too full to take everything.');
        pile.n = left;
      }
      s.piles = s.piles.filter((q) => q.n > 0);
      return;
    }
    case 'beacon':
      s.p.task = null;
      return beaconUse(s, r);
    default:
      return;
  }
}

function gatherTick(s: TwState, t: Extract<Task, { k: 'gather' }>, strike: boolean, r: Rules): void {
  const o = OBJECTS[t.o]!;
  const res = RESOURCES[o.type]!;
  if (s.gone[t.o] !== undefined) {
    s.p.task = null;
    return;
  }
  const lvl = skillLevel(s, res.skill, r.cap);
  if (lvl < res.level) {
    say(s, `You need ${SKILL_NAMES[res.skill]} ${res.level} for that.`);
    s.p.task = null;
    return;
  }
  const tool = bestTool(s, res.tool, false, r.cap);
  if (!tool) {
    say(s, `You need ${toolName(res.tool)} for that.`);
    s.p.task = null;
    return;
  }
  if (!hasRoomFor(s, res.item)) {
    say(s, 'Your pack is full.');
    s.p.task = null;
    return;
  }
  let roll = false;
  let bonus = 1;
  if (strike && t.c + 1 === STRIKE_TICK) {
    roll = true;
    bonus = STRIKE_BONUS;
    fx(s, { k: 'strike', tick: s.tick, ok: true });
  } else if (strike && t.c + 1 < STRIKE_TICK) {
    // Too early: the swing starts over.
    t.c = 0;
    fx(s, { k: 'strike', tick: s.tick, ok: false });
    return;
  } else {
    t.c++;
    roll = t.c >= SWING_TICKS;
  }
  if (!roll) return;
  t.c = 0;
  const p = bonus > 1 ? Math.min(P_CAP_STRIKE, gatherChance(res, lvl, tool.bonus) * bonus) : gatherChance(res, lvl, tool.bonus);
  if (slips(r)) return;
  if (nextFloat(r.rng) >= p) return;
  addItem(s, res.item, 1);
  addXp(s, res.skill, res.xp, r);
  noteActivity(s, { k: 'gather', res: o.type, mode: 'bank' });
  randomEvent(s, res, r);
  if (res.deplete > 0 && (res.deplete >= 1 || nextFloat(r.rng) < res.deplete)) {
    s.gone[t.o] = Math.max(1, Math.round(res.respawn * r.respawn));
    s.p.task = null;
  }
}

/** Ticks shorter than SLIP_BELOW make hands fumble some actions (TIME pushback). */
function slips(r: Rules): boolean {
  if (r.tickLen >= SLIP_BELOW) return false;
  return nextFloat(r.rng) < ((SLIP_BELOW - r.tickLen) / SLIP_BELOW) * 0.6;
}

function randomEvent(s: TwState, res: ResourceDef, r: Rules): void {
  // ENTROPY: odd luck. A gull's nest, a stray coin purse, a fish with a ring in it.
  if (nextFloat(r.rng) >= 0.008 * r.entropy) return;
  const coins = 10 + nextInt(r.rng, 30 + Math.round(60 * r.entropy));
  addItem(s, 'coins', coins);
  const what = res.skill === 'woodcutting' ? 'A gull’s nest drops out of the branches' : res.skill === 'fishing' ? 'Something glints in the net' : 'A purse falls out of a crack in the rock';
  say(s, `${what}: ${coins} coins!`);
}

function toolName(tool: string): string {
  return tool === 'axe' ? 'an axe' : tool === 'pick' ? 'a pickaxe' : tool === 'net' ? 'a small net' : tool === 'rod' ? 'a fishing rod' : tool === 'spear' ? 'a harpoon' : `a ${tool}`;
}

function fireAt(s: TwState, x: number, y: number): boolean {
  return s.fires.some((f) => f.x === x && f.y === y);
}
export function canLightHere(s: TwState, x: number, y: number): boolean {
  const ter = terrain(x, y);
  return !fireAt(s, x, y) && ter !== '=' && !blocked(x, y, fogLifted(s));
}

function lightTick(s: TwState, t: Extract<Task, { k: 'light' }>, r: Rules): void {
  const def = FIREMAKING.find((f) => f.log === t.log)!;
  if (!countItem(s, t.log)) {
    s.p.task = null;
    return;
  }
  if (!canLightHere(s, s.p.x, s.p.y)) {
    if (!stepAside(s)) {
      say(s, 'You can’t light a fire here.');
      s.p.task = null;
    }
    return;
  }
  t.c++;
  if (t.c < LIGHT_TICKS) return;
  t.c = 0;
  if (slips(r) || nextFloat(r.rng) >= lightChance(def, skillLevel(s, 'firemaking', r.cap))) return;
  removeItem(s, t.log, 1);
  s.fires.push({ x: s.p.x, y: s.p.y, t: FIRE_TICKS });
  addXp(s, 'firemaking', def.xp, r);
  noteActivity(s, { k: 'burn', log: t.log });
  // Step to the next tile, like laying a line of fires.
  stepAside(s);
  if (!countItem(s, t.log)) s.p.task = null;
}

function stepAside(s: TwState): boolean {
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    if (canStep(s.p.x, s.p.y, dx, dy, fogLifted(s)) && canLightHere(s, s.p.x + dx, s.p.y + dy)) {
      s.p.x += dx;
      s.p.y += dy;
      return true;
    }
  }
  return false;
}

function cookTick(s: TwState, t: Extract<Task, { k: 'cook' }>, r: Rules): void {
  const def = COOKING.find((c) => c.raw === t.raw)!;
  const onRange = t.o >= 0;
  if (!onRange && !fireAt(s, t.fx, t.fy)) {
    say(s, 'The fire has gone out.');
    s.p.task = null;
    return;
  }
  if (!countItem(s, t.raw)) {
    s.p.task = null;
    return;
  }
  const lvl = skillLevel(s, 'cooking', r.cap);
  if (lvl < def.level) {
    say(s, `You need Cooking ${def.level} to cook that.`);
    s.p.task = null;
    return;
  }
  t.c++;
  if (t.c < COOK_TICKS) return;
  t.c = 0;
  removeItem(s, t.raw, 1);
  if (nextFloat(r.rng) < burnChance(def, lvl, onRange)) {
    addItem(s, 'burnt_fish', 1);
    say(s, 'You accidentally burn the fish.');
  } else {
    addItem(s, def.cooked, 1);
    addXp(s, 'cooking', def.xp, r);
  }
  noteActivity(s, { k: 'cook', raw: t.raw });
  if (!countItem(s, t.raw)) s.p.task = null;
}

function smeltTick(s: TwState, t: Extract<Task, { k: 'smelt' }>, r: Rules): void {
  const def = SMELTING.find((d) => d.bar === t.bar)!;
  if (!def.inputs.every(([id, n]) => countItem(s, id) >= n)) {
    s.p.task = null;
    return;
  }
  t.c++;
  if (t.c < SMELT_TICKS) return;
  t.c = 0;
  for (const [id, n] of def.inputs) removeItem(s, id, n);
  if (nextFloat(r.rng) < def.chance(skillLevel(s, 'smithing', r.cap))) {
    addItem(s, def.bar, 1);
    addXp(s, 'smithing', def.xp, r);
    noteActivity(s, { k: 'smelt', bar: t.bar });
  } else say(s, 'The ore is too impure and crumbles away.');
  if (!def.inputs.every(([id, n]) => countItem(s, id) >= n)) s.p.task = null;
}

function smithTick(s: TwState, t: Extract<Task, { k: 'smith' }>, r: Rules): void {
  const def = SMITHING.find((d) => d.id === t.r)!;
  if (countItem(s, def.bar) < def.bars || !countItem(s, 'hammer')) {
    s.p.task = null;
    return;
  }
  t.c++;
  if (t.c < SMITH_TICKS) return;
  t.c = 0;
  removeItem(s, def.bar, def.bars);
  addItem(s, def.product, 1);
  addXp(s, 'smithing', def.xp, r);
  if (def.id !== 'bronze_bracket') noteActivity(s, { k: 'smith', r: def.id });
  if (countItem(s, def.bar) < def.bars) s.p.task = null;
}

// ---------------------------------------------------------------- combat

function fightTick(s: TwState, t: Extract<Task, { k: 'fight' }>, r: Rules): void {
  const m = s.mobs[t.m];
  if (!m || m.dead) {
    s.p.task = null;
    return;
  }
  m.aggro = true;
  if (s.p.cd > 0) return;
  s.p.cd = ATTACK_TICKS;
  const def = MONSTERS[m.type]!;
  const g = gearBonus(s);
  const style = s.p.style;
  const att = skillLevel(s, 'attack', r.cap) + g.att + (style === 'accurate' ? 3 : 0);
  const str = skillLevel(s, 'strength', r.cap) + g.str + (style === 'aggressive' ? 3 : 0);
  const dazed = m.daze > 0 ? 6 : 0;
  let dmg = 0;
  if (nextFloat(r.rng) < hitChance(att, def.def - dazed)) dmg = 1 + nextInt(r.rng, maxHit(str));
  dmg = Math.min(dmg, m.hp);
  m.hp -= dmg;
  fx(s, { k: 'hit', tick: s.tick, x: m.x, y: m.y, dmg, on: 'mob' });
  if (dmg > 0) {
    addXp(s, STYLE_SKILL[style], XP_PER_DAMAGE * dmg, r);
    addXp(s, 'hitpoints', HP_XP_PER_DAMAGE * dmg, r);
  }
  if (m.hp <= 0) killMob(s, t.m, r);
}

function killMob(s: TwState, i: number, r: Rules): void {
  const m = s.mobs[i]!;
  const def = MONSTERS[m.type]!;
  s.kills[m.type] = (s.kills[m.type] ?? 0) + 1;
  say(s, m.type === 'wyrm' ? 'The Brinewyrm sinks into the cove. The tide goes quiet.' : `You defeat the ${def.name.toLowerCase()}.`);
  for (const d of def.drops) {
    if (nextFloat(r.rng) >= d.chance) continue;
    // ENTROPY widens how many you get.
    const span = d.max - d.min;
    let n = d.min + (span > 0 ? nextInt(r.rng, span + 1) : 0);
    if (span > 0 && r.entropy > 0) n = Math.max(d.min, Math.round(n * (1 + (nextFloat(r.rng) - 0.5) * r.entropy)));
    dropPile(s, m.x, m.y, d.item, n);
  }
  m.dead = Math.max(1, Math.round(def.respawn * r.respawn));
  m.aggro = false;
  m.slam = null;
  if (s.p.task?.k === 'fight' && s.p.task.m === i) s.p.task = null;
}

function dropPile(s: TwState, x: number, y: number, id: string, n: number): void {
  const same = s.piles.find((q) => q.x === x && q.y === y && q.id === id && ITEMS[id]?.stack);
  if (same) {
    same.n += n;
    same.t = 300;
  } else for (let k = 0; k < (ITEMS[id]?.stack ? 1 : n); k++) s.piles.push({ x, y, id, n: ITEMS[id]?.stack ? n : 1, t: 300 });
  if (s.piles.length > 60) s.piles.splice(0, s.piles.length - 60);
}

function mobsTick(s: TwState, r: Rules): void {
  const lifted = fogLifted(s);
  s.mobs.forEach((m, i) => {
    const def = MONSTERS[m.type]!;
    if (m.dead > 0) {
      m.dead--;
      if (m.dead === 0) {
        const [x, y] = spawnTile(m.home, r.rng);
        m.x = x;
        m.y = y;
        m.hp = def.hp;
        m.cd = 0;
        m.aggro = false;
        m.slam = null;
        m.slamIn = SLAM_EVERY;
      }
      return;
    }
    if (m.cd > 0) m.cd--;
    if (m.daze > 0) m.daze--;
    const home = SPAWNS[m.home]!;
    const inCove = COVE.has(idx(s.p.x, s.p.y));
    if (m.type === 'wyrm') {
      if (!lifted) return;
      if (inCove) m.aggro = true;
      else if (m.aggro) {
        m.aggro = false;
        m.slam = null;
        m.hp = def.hp;
      }
    }
    const d = cheb(m.x, m.y, s.p.x, s.p.y);
    if (m.aggro && cheb(m.x, m.y, home.x, home.y) > home.r + LEASH) {
      m.aggro = false;
      m.hp = def.hp;
    }
    if (!m.aggro) {
      if (m.type !== 'wyrm' && nextFloat(r.rng) < 0.12) wander(s, m, r);
      return;
    }
    // In a fight: the wyrm's slam first.
    if (m.type === 'wyrm') {
      if (m.slam) {
        m.slam.t--;
        if (m.slam.t <= 0) {
          const at = m.slam;
          m.slam = null;
          m.slamIn = SLAM_EVERY;
          const hit = Math.abs(s.p.x - at.x) + Math.abs(s.p.y - at.y) <= 1;
          fx(s, { k: 'slam', tick: s.tick, x: at.x, y: at.y, hit });
          if (hit) {
            const dmg = SLAM_MIN + nextInt(r.rng, SLAM_MAX - SLAM_MIN + 1);
            hurtPlayer(s, dmg, r);
            say(s, 'The tidal slam crashes over you!', 'warn');
          } else {
            m.daze = DAZE_TICKS;
            say(s, 'The slam misses. The wyrm is dazed!');
          }
        }
        return;
      }
      if (m.daze === 0 && --m.slamIn <= 0) {
        m.slam = { x: s.p.x, y: s.p.y, t: SLAM_WARN };
        say(s, 'The water gathers under you…', 'warn');
        return;
      }
    }
    if (m.daze > 0) return;
    if (d > 1) {
      chase(s, m, lifted);
      return;
    }
    if (m.cd > 0) return;
    m.cd = def.speed;
    const g = gearBonus(s);
    const defLvl = skillLevel(s, 'defence', r.cap) + g.def + (s.p.style === 'defensive' ? 3 : 0);
    const dmg = nextFloat(r.rng) < hitChance(def.att, defLvl) ? 1 + nextInt(r.rng, maxHit(def.str)) : 0;
    hurtPlayer(s, dmg, r);
    // Fight back if idle (auto-retaliate).
    if (!s.p.task && s.p.hp > 0) s.p.task = { k: 'fight', m: i };
  });
}

function hurtPlayer(s: TwState, dmg: number, r: Rules): void {
  s.p.hp -= dmg;
  fx(s, { k: 'hit', tick: s.tick, x: s.p.x, y: s.p.y, dmg, on: 'you' });
  if (s.p.hp <= 0) die(s, r);
}

function die(s: TwState, r: Rules): void {
  say(s, 'Oh dear, you are dead! You wake up in Lowtide with everything you had.', 'warn');
  s.p.x = SPAWN.x;
  s.p.y = SPAWN.y;
  s.p.path = [];
  s.p.task = null;
  s.p.hp = levelFor(s.xp[SKILL_INDEX.hitpoints]!, r.cap);
  s.ui = null;
  s.dialog = null;
  for (const m of s.mobs) {
    if (!m.aggro) continue;
    m.aggro = false;
    m.slam = null;
    m.hp = MONSTERS[m.type]!.hp;
  }
}

function wander(s: TwState, m: Mob, r: Rules): void {
  const home = SPAWNS[m.home]!;
  const dx = nextInt(r.rng, 3) - 1;
  const dy = nextInt(r.rng, 3) - 1;
  if (!dx && !dy) return;
  const nx = m.x + dx;
  const ny = m.y + dy;
  if (cheb(nx, ny, home.x, home.y) > home.r) return;
  if (!canStep(m.x, m.y, dx, dy, false) || COVE.has(idx(nx, ny))) return;
  m.x = nx;
  m.y = ny;
}

function chase(s: TwState, m: Mob, lifted: boolean): void {
  let best: [number, number] | null = null;
  let bestD = cheb(m.x, m.y, s.p.x, s.p.y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = m.x + dx;
      const ny = m.y + dy;
      if (nx === s.p.x && ny === s.p.y) continue;
      if (!canStep(m.x, m.y, dx, dy, lifted)) continue;
      // The wyrm stays in its cove; the others stay out of it.
      if ((m.type === 'wyrm') !== COVE.has(idx(nx, ny))) continue;
      const d = cheb(nx, ny, s.p.x, s.p.y) + (Math.abs(nx - s.p.x) + Math.abs(ny - s.p.y)) * 0.01;
      if (d < bestD) {
        bestD = d;
        best = [nx, ny];
      }
    }
  }
  if (best) {
    m.x = best[0];
    m.y = best[1];
  }
}

function worldTick(s: TwState, r: Rules): void {
  for (const k of Object.keys(s.gone)) {
    const left = s.gone[k]! - 1;
    if (left <= 0) delete s.gone[k];
    else s.gone[k] = left;
  }
  if (s.fires.length) {
    for (const f of s.fires) f.t--;
    s.fires = s.fires.filter((f) => f.t > 0);
  }
  if (s.piles.length) {
    for (const q of s.piles) q.t--;
    s.piles = s.piles.filter((q) => q.t > 0);
  }
  if (s.tick % RESTOCK_TICKS === 0) {
    for (const [id, have] of Object.entries(s.store)) {
      const base = STORE.find((d) => d.item === id)?.stock ?? 0;
      if (have < base) s.store[id] = have + 1;
      else if (have > base) {
        if (have - 1 <= 0 && base === 0) delete s.store[id];
        else s.store[id] = have - 1;
      }
    }
  }
  void r;
}

// ---------------------------------------------------------------- the beacon

function beaconUse(s: TwState, r: Rules): void {
  if (s.quest >= 4) {
    say(s, 'The beacon burns steady. The cove is clear.');
    return;
  }
  if (s.quest < 3) {
    say(s, s.quest === 0 ? 'A cold, sooty brazier. Keeper Ilse might know what happened.' : 'The brazier isn’t ready. Ask Keeper Ilse.');
    return;
  }
  if (!countItem(s, 'tinderbox')) {
    say(s, 'You need a tinderbox to light the beacon.');
    return;
  }
  if (skillLevel(s, 'firemaking', r.cap) < QUEST.lightLevel) {
    say(s, `You need Firemaking ${QUEST.lightLevel} to get the oak to catch.`);
    return;
  }
  completeQuest(s, r);
}

export function completeQuest(s: TwState, r: Pick<Rules, 'xpRate' | 'cap'>): void {
  s.quest = 4;
  s.qp += QUEST.points;
  for (const [skill, xp] of Object.entries(QUEST.rewardXp)) addXp(s, skill as SkillId, xp!, r);
  addItem(s, 'coins', QUEST.rewardCoins);
  say(s, 'The beacon roars into light. Out on the water, the fog lifts off the tide cove.', 'level');
  say(s, `Quest complete: ${QUEST.name}. ${QUEST.points} quest points, ${QUEST.rewardCoins} coins.`, 'level');
}

// ---------------------------------------------------------------- the clock

export function tickLength(time: number): number {
  return BASE_TICK / 2 ** (Number.isFinite(time) ? time : 0);
}
