// The idle game inside the idle game: what an AFK task earns while nobody is
// watching. It's a rate model, not a simulation: XP and items per tick from
// your level, your tools and the island's geometry (how far the trees are
// from the bank), limited by inventory and bank trips and by what's in the
// bank. Integrated piecewise between level-ups and running out of stock, so
// one long step gives what many short ones would.
import {
  COOK_TICKS,
  COOKING,
  FIREMAKING,
  ITEMS,
  LIGHT_TICKS,
  RESOURCES,
  SKILL_INDEX,
  SKILL_NAMES,
  SLIP_BELOW,
  SMELT_TICKS,
  SMELTING,
  SMITH_TICKS,
  SMITHING,
  SWING_TICKS,
  XP_AT,
  burnChance,
  gatherChance,
  levelFor,
  lightChance,
  type SkillId,
} from './data.sim.ts';
import { bankAdd, bestTool, skillLevel, type AfkTask, type Rules, type TwState } from './rules.sim.ts';
import { createRng, nextFloat } from '../../core/rng.ts';
import { OBJECTS, cheb, findPath, objectsOfType, walkDistance, type MapObj } from './world.sim.ts';

/** Where you stand to use the bank (in front of the booths). */
export const BANK_STAND = { x: 32, y: 40 };
/** Ticks lost per decision: the click after something finishes lands on the next tick. */
export const DECISION_TICKS = 1;

export interface Site {
  type: string;
  nodes: MapObj[];
  /** Steps from the bank to the site and back. */
  trip: number;
  /** Average steps from one node to the next nearest. */
  hop: number;
}

const siteCache = new Map<string, Site | null>();

/** The AFK spot for a resource: the cluster of its nodes nearest the bank. */
export function siteFor(type: string): Site | null {
  if (siteCache.has(type)) return siteCache.get(type)!;
  const all = objectsOfType(type);
  let site: Site | null = null;
  if (all.length) {
    const dist = (o: MapObj) => walkDistance({ ...BANK_STAND, reach: 0 }, { x: o.x, y: o.y, reach: 1 });
    const ranked = all.map((o) => ({ o, d: dist(o) })).filter((e) => Number.isFinite(e.d)).sort((a, b) => a.d - b.d);
    const anchor = ranked[0];
    if (anchor) {
      const nodes = ranked.filter((e) => cheb(e.o.x, e.o.y, anchor.o.x, anchor.o.y) <= 6).map((e) => e.o);
      // Average hop: from each node's stand tile to the nearest other node.
      let hops = 0;
      for (const n of nodes) {
        let best = Infinity;
        for (const m of nodes) {
          if (m === n) continue;
          const p = findPath(n.x, n.y + 1, { x: m.x, y: m.y, reach: 1 }, false);
          if (p) best = Math.min(best, p.length);
        }
        hops += Number.isFinite(best) ? best : 0;
      }
      site = { type, nodes, trip: 2 * anchor.d, hop: nodes.length > 1 ? hops / nodes.length : 0 };
    }
  }
  siteCache.set(type, site);
  return site;
}

/** Path steps from a tile to stand next to (reach 1) or on (reach 0) a tile, and where you end up. */
interface Leg {
  steps: number;
  x: number;
  y: number;
}
const legCache = new Map<string, Leg | null>();
function leg(fx: number, fy: number, tx: number, ty: number): Leg | null {
  const k = `${fx},${fy}>${tx},${ty}`;
  let hit = legCache.get(k);
  if (hit !== undefined) return hit;
  const p = findPath(fx, fy, { x: tx, y: ty, reach: 1 }, false);
  const end = p && p.length ? p[p.length - 1]! : ([fx, fy] as const);
  hit = p && cheb(end[0], end[1], tx, ty) === 1 ? { steps: p.length, x: end[0], y: end[1] } : null;
  legCache.set(k, hit);
  return hit;
}

/**
 * Pick the next node the way a player clicking "the nearest one" does: the six
 * nearest by straight-line distance, then the shortest walk among them.
 */
function pickNearest(x: number, y: number, objs: readonly MapObj[], live: (k: number) => boolean): { k: number; leg: Leg } | null {
  const order = objs.map((o, k) => ({ o, k })).filter((e) => live(e.k));
  order.sort((a, b) => cheb(a.o.x, a.o.y, x, y) - cheb(b.o.x, b.o.y, x, y) || a.o.i - b.o.i);
  let best: { k: number; leg: Leg } | null = null;
  for (const e of order.slice(0, 6)) {
    const l = cheb(e.o.x, e.o.y, x, y) === 1 ? { steps: 0, x, y } : leg(x, y, e.o.x, e.o.y);
    if (l && (!best || l.steps < best.leg.steps)) best = { k: e.k, leg: l };
  }
  return best;
}

const overheadCache = new Map<string, number>();
/** Items walked through to measure a loop (after one warm-up pack). */
const WALK_ITEMS = 1500;

/**
 * The ticks an AFK loop loses per item to walking, waiting for nodes to grow
 * back and banking, found by walking the loop on the real map: swings until
 * a success at chance `p`, each SWING_TICKS long, and nodes that fall with
 * chance `deplete`. The dice are its own, from a fixed seed, so the answer
 * depends only on the site and the numbers (and is worked out once). A
 * banking loop carries `slots` items per trip; 0 means it drops them.
 */
export function walkOverhead(site: Site, p: number, respawn: number, deplete: number, slots: number): number {
  const key = `${site.type}:${p.toFixed(3)}:${respawn}:${deplete}:${slots}`;
  const hit = overheadCache.get(key);
  if (hit !== undefined) return hit;
  const nodes = site.nodes;
  const booths = objectsOfType('booth');
  const down = nodes.map(() => 0);
  let x = BANK_STAND.x;
  let y = BANK_STAND.y;
  let t = 0;
  let carried = 0;
  let items = 0;
  let t0 = 0;
  const warm = slots > 0 ? slots : 20;
  let guard = 0;
  const dice = createRng(0x71c4);
  let swung = 0;
  while (items < warm + WALK_ITEMS && guard++ < 100000) {
    if (items === warm && t0 === 0) t0 = t;
    if (slots > 0 && carried >= slots) {
      const b = pickNearest(x, y, booths, () => true);
      if (!b) break;
      t += b.leg.steps;
      x = b.leg.x;
      y = b.leg.y;
      carried = 0;
      continue;
    }
    const n = pickNearest(x, y, nodes, (k) => down[k]! <= t + 1e-9);
    if (!n) {
      // Everything is used up: wait for the first to grow back.
      const next = Math.min(...down.filter((d) => d > t));
      if (!Number.isFinite(next)) break;
      t = next;
      continue;
    }
    let rolls = 1;
    while (nextFloat(dice) >= p && rolls < 1000) rolls++;
    t += n.leg.steps + rolls * SWING_TICKS;
    if (items >= warm) swung += rolls * SWING_TICKS;
    x = n.leg.x;
    y = n.leg.y;
    items++;
    carried++;
    if (deplete > 0 && nextFloat(dice) < deplete) down[n.k] = t + respawn;
  }
  const measured = items - warm;
  const per = measured > 0 ? Math.max(0, (t - t0 - swung) / measured) : 0;
  overheadCache.set(key, per);
  return per;
}

const STATIONS: Record<string, string> = { cook: 'range', smelt: 'furnace', smith: 'anvil' };
function stationTrip(type: string): number {
  const o = OBJECTS.find((x) => x.type === type);
  if (!o) return Infinity;
  return 2 * walkDistance({ ...BANK_STAND, reach: 0 }, { x: o.x, y: o.y, reach: 1 });
}
/** Steps from the bank to open ground to lay fires, each way. */
const FIRE_WALK = 8;

/** One AFK task's yield at your current level: actions per tick, and what each action gives and uses. */
export interface AfkRate {
  skill: SkillId;
  perTick: number;
  /** Base XP per action, before XP_RATE. */
  xp: number;
  out: Record<string, number>;
  use: Record<string, number>;
  /** "Chopping oak (banking)". */
  label: string;
}

function toolsCarried(s: TwState): number {
  let n = 0;
  for (const it of s.inv) if (it && ITEMS[it.id]?.tool) n++;
  return n;
}

export function afkRate(s: TwState, task: AfkTask, r: Rules): AfkRate | { why: string } {
  const slots = Math.max(1, r.invSize - toolsCarried(s));
  const slip = r.tickLen < SLIP_BELOW ? 1 - ((SLIP_BELOW - r.tickLen) / SLIP_BELOW) * 0.6 : 1;
  switch (task.k) {
    case 'gather': {
      const res = RESOURCES[task.res];
      if (!res) return { why: 'Nothing to gather there.' };
      const lvl = skillLevel(s, res.skill, r.cap);
      if (lvl < res.level) return { why: `Needs ${SKILL_NAMES[res.skill]} ${res.level}.` };
      const tool = bestTool(s, res.tool, true, r.cap);
      if (!tool) return { why: `Needs ${res.tool === 'pick' ? 'a pickaxe' : res.tool === 'axe' ? 'an axe' : `a ${ITEMS[res.tool]?.name.toLowerCase() ?? res.tool}`}.` };
      const site = siteFor(res.type);
      if (!site) return { why: 'No spot to work.' };
      const p = gatherChance(res, lvl, tool.bonus) * slip;
      const swing = SWING_TICKS / p;
      const respawn = Math.max(1, Math.round(res.respawn * r.respawn));
      const name = res.item === 'pine_log' || res.item === 'oak_log' || res.item === 'ash_log' ? `Chopping ${res.name.toLowerCase()}` : res.skill === 'mining' ? `Mining ${res.name.toLowerCase().replace(' rocks', '')}` : `Fishing ${ITEMS[res.item]!.name.replace('Raw ', '').toLowerCase()}`;
      const banking = task.mode === 'bank';
      // Ticks per item: swings until a success, plus walking between nodes,
      // waiting for regrowth and (banking) the trips to the bank.
      const perItem = swing + walkOverhead(site, p, respawn, res.deplete, banking ? slots : 0);
      if (!banking) return { skill: res.skill, perTick: 1 / perItem, xp: res.xp, out: {}, use: {}, label: `${name} (dropping)` };
      return { skill: res.skill, perTick: 1 / perItem, xp: res.xp, out: { [res.item]: 1 }, use: {}, label: `${name} (banking)` };
    }
    case 'cook': {
      const def = COOKING.find((c) => c.raw === task.raw);
      if (!def) return { why: 'Nothing to cook.' };
      const lvl = skillLevel(s, 'cooking', r.cap);
      if (lvl < def.level) return { why: `Needs Cooking ${def.level}.` };
      const burn = burnChance(def, lvl, true);
      const perTick = slots / (slots * COOK_TICKS + stationTrip(STATIONS.cook!) + 3 * DECISION_TICKS);
      return { skill: 'cooking', perTick, xp: def.xp * (1 - burn), out: { [def.cooked]: 1 - burn, burnt_fish: burn }, use: { [def.raw]: 1 }, label: `Cooking ${ITEMS[def.cooked]!.name.toLowerCase()}` };
    }
    case 'smelt': {
      const def = SMELTING.find((d) => d.bar === task.bar);
      if (!def) return { why: 'Nothing to smelt.' };
      const lvl = skillLevel(s, 'smithing', r.cap);
      if (lvl < def.level) return { why: `Needs Smithing ${def.level}.` };
      const per = def.inputs.reduce((a, [, n]) => a + n, 0);
      const k = Math.max(1, Math.floor(slots / per));
      const chance = def.chance(lvl);
      const perTick = k / (k * SMELT_TICKS + stationTrip(STATIONS.smelt!) + 3 * DECISION_TICKS);
      return { skill: 'smithing', perTick, xp: def.xp * chance, out: { [def.bar]: chance }, use: Object.fromEntries(def.inputs), label: `Smelting ${ITEMS[def.bar]!.name.toLowerCase()}s` };
    }
    case 'smith': {
      const def = SMITHING.find((d) => d.id === task.r);
      if (!def) return { why: 'Nothing to smith.' };
      const lvl = skillLevel(s, 'smithing', r.cap);
      if (lvl < def.level) return { why: `Needs Smithing ${def.level}.` };
      if (!bestTool(s, 'hammer', true, r.cap)) return { why: 'Needs a hammer.' };
      const k = Math.max(1, Math.floor(slots / def.bars));
      const perTick = k / (k * SMITH_TICKS + stationTrip(STATIONS.smith!) + 3 * DECISION_TICKS);
      return { skill: 'smithing', perTick, xp: def.xp, out: { [def.product]: 1 }, use: { [def.bar]: def.bars }, label: `Smithing ${ITEMS[def.product]!.name.toLowerCase()}s` };
    }
    case 'burn': {
      const def = FIREMAKING.find((f) => f.log === task.log);
      if (!def) return { why: 'Nothing to burn.' };
      const lvl = skillLevel(s, 'firemaking', r.cap);
      if (lvl < def.level) return { why: `Needs Firemaking ${def.level}.` };
      if (!bestTool(s, 'tinderbox', true, r.cap)) return { why: 'Needs a tinderbox.' };
      const perLog = LIGHT_TICKS / (lightChance(def, lvl) * slip);
      const perTick = slots / (slots * perLog + 2 * FIRE_WALK + slots / 2 + 3 * DECISION_TICKS);
      return { skill: 'firemaking', perTick, xp: def.xp, out: {}, use: { [def.log]: 1 }, label: `Burning ${ITEMS[def.log]!.name.toLowerCase()}` };
    }
  }
}

/** Run the AFK task for dt real seconds of time away. */
export function runAway(s: TwState, dt: number, r: Rules): void {
  if (!(dt > 0)) return;
  s.away ??= { sec: 0, xp0: [...s.xp], items: {} };
  s.away.sec += dt;
  if (!s.afk) return;
  let ticks = dt / r.tickLen;
  for (let guard = 0; guard < 500 && ticks > 1e-12; guard++) {
    const rate = afkRate(s, s.afk, r);
    if ('why' in rate) return;
    const si = SKILL_INDEX[rate.skill];
    const xpPerTick = rate.perTick * rate.xp * r.xpRate;
    let span = ticks;
    let toLevel = false;
    const lvl = levelFor(s.xp[si]!, r.cap);
    if (lvl < r.cap && xpPerTick > 0) {
      const need = (XP_AT[lvl + 1] ?? Infinity) - s.xp[si]!;
      if (need / xpPerTick <= span) {
        span = Math.max(0, need / xpPerTick);
        toLevel = true;
      }
    }
    let stockOut = false;
    for (const [id, n] of Object.entries(rate.use)) {
      const have = (s.bank[id] ?? 0) + (s.pend[id] ?? 0);
      const can = have / (n * rate.perTick);
      if (can <= span) {
        span = Math.max(0, can);
        stockOut = true;
        toLevel = false;
      }
    }
    const actions = rate.perTick * span;
    const gained = xpPerTick * span;
    s.xp[si] = s.xp[si]! + gained;
    if (toLevel) s.xp[si] = Math.max(s.xp[si]!, XP_AT[lvl + 1]!);
    s.out += gained;
    for (const [id, n] of Object.entries(rate.out)) {
      s.pend[id] = (s.pend[id] ?? 0) + n * actions;
      s.away.items[id] = (s.away.items[id] ?? 0) + n * actions;
    }
    for (const [id, n] of Object.entries(rate.use)) {
      s.pend[id] = (s.pend[id] ?? 0) - n * actions;
      s.away.items[id] = (s.away.items[id] ?? 0) - n * actions;
    }
    ticks -= span;
    if (stockOut) return;
  }
}

/** XP per real second the AFK task would earn now (0 if it can't run). */
export function afkXpPerSec(s: TwState, r: Rules): number {
  if (!s.afk) return 0;
  const rate = afkRate(s, s.afk, r);
  return 'why' in rate ? 0 : (rate.perTick * rate.xp * r.xpRate) / r.tickLen;
}

/** Back from time away: bank what the AFK task made, and write the welcome-back report. */
export function comeBack(s: TwState, r: Rules): string | null {
  for (const [id, v] of Object.entries(s.pend)) {
    const whole = Math.trunc(v + (v >= 0 ? 1e-9 : -1e-9));
    if (whole > 0) bankAdd(s, id, whole);
    else if (whole < 0) s.bank[id] = Math.max(0, (s.bank[id] ?? 0) + whole);
    if (s.bank[id] === 0) delete s.bank[id];
    const left = v - whole;
    if (Math.abs(left) < 1e-9) delete s.pend[id];
    else s.pend[id] = left;
  }
  const away = s.away;
  s.away = null;
  if (!away || away.sec < 30) return null;
  const parts: string[] = [];
  for (const [id, v] of Object.entries(away.items)) {
    const n = Math.round(v);
    if (n === 0 || !ITEMS[id]) continue;
    parts.push(n > 0 ? `${n.toLocaleString('en-US')} ${ITEMS[id]!.name.toLowerCase()}` : `used ${(-n).toLocaleString('en-US')} ${ITEMS[id]!.name.toLowerCase()}`);
  }
  const ups: string[] = [];
  away.xp0.forEach((x0, i) => {
    const gain = (s.xp[i] ?? 0) - x0;
    if (gain < 0.5) return;
    const a = levelFor(x0, r.cap);
    const b = levelFor(s.xp[i]!, r.cap);
    const name = SKILL_NAMES[Object.keys(SKILL_INDEX)[i] as SkillId];
    ups.push(`${name} +${Math.round(gain).toLocaleString('en-US')} XP${b > a ? ` (level ${a} → ${b})` : ''}`);
  });
  if (!parts.length && !ups.length) return null;
  const label = s.afk ? afkRate(s, s.afk, r) : null;
  const what = label && !('why' in label) ? label.label : 'Your AFK task';
  return `While you were away: ${what}. ${parts.length ? `Banked ${parts.join(', ')}. ` : ''}${ups.join('; ')}.`;
}
