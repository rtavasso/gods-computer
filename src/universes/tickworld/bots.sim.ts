// Tickworld's bot players. They play only through actions, like a person
// would, and read the state to decide (they're tools, not fair players).
// Stateless: everything they decide comes from the state and their own rng,
// so a run replays exactly.
//
//  * plan: the critical path. Chop and burn to Woodcutting 12 and Firemaking
//    10, five oaks for Keeper Ilse, bronze up to Smithing 9 with a bracket and
//    a set of armour, light the beacon, fish and cook, train on skitters, boars
//    and golems, then the Brinewyrm, dodging its slam.
//  * woodcutter: woodcutting to 30, banking, on the best tree it can chop.
//  * afk-chop: chops pine at the spot nearest the bank and banks, clicking once
//    each time something finishes. The rate model (afk.sim.ts) is checked
//    against it.
//  * tick-chop: the same trees and bank, but strikes on the third tick of every
//    swing and runs between them.
import type { BotInput, UniverseBot } from '../../core/bot.ts';
import { nextFloat, type RngState } from '../../core/rng.ts';
import type { UniverseContext } from '../../core/universe.ts';
import { BANK_STAND, siteFor } from './afk.sim.ts';
import { ITEMS, LEVEL_CAP, buyPrice, MONSTERS, RESOURCES, RUN_MAX, SLOTS, SMITHING, STRIKE_TICK, type SkillId, type Style } from './data.sim.ts';
import type { Op } from './ops.sim.ts';
import { countItem, fogLifted, freeSlots, hasRoomFor, skillLevel, type TwState, type WorldInput } from './rules.sim.ts';
import { dialogView } from './talk.sim.ts';
import { COVE, NPCS, OBJECTS, blocked, cheb, findPath, idx, type MapObj } from './world.sim.ts';

type Act = WorldInput | Op;
type Out = BotInput<Act>[];
const WAIT: Out = [];
const now = (action: Act, at = 0): BotInput<Act> => ({ action, at });

const cap = (s: TwState) => LEVEL_CAP[Math.max(0, Math.min(LEVEL_CAP.length - 1, s.v - 1))]!;
const lvl = (s: TwState, k: SkillId) => skillLevel(s, k, cap(s));
const busy = (s: TwState) => s.queue.length > 0 || s.p.task !== null || s.p.path.length > 0;
const FOODS = ['spinefish', 'char', 'silverfin'];
const foodCount = (s: TwState) => FOODS.reduce((a, f) => a + countItem(s, f), 0);
const slotOf = (s: TwState, id: string) => s.inv.findIndex((it) => it?.id === id);

/** Path length from the player to stand by (or on) a tile; Infinity if it can't be reached. */
function stepsTo(s: TwState, x: number, y: number, reach: 0 | 1): number {
  const p = findPath(s.p.x, s.p.y, { x, y, reach }, fogLifted(s));
  if (!p) return Infinity;
  const end = p.length ? p[p.length - 1]! : [s.p.x, s.p.y];
  const ok = reach === 0 ? end[0] === x && end[1] === y : cheb(end[0]!, end[1]!, x, y) === 1;
  return ok ? p.length : Infinity;
}

/** The nearest object (by walking) among some, skipping used-up resources. */
function nearest(s: TwState, objs: readonly MapObj[]): MapObj | null {
  const live = objs.filter((o) => s.gone[o.i] === undefined);
  live.sort((a, b) => cheb(a.x, a.y, s.p.x, s.p.y) - cheb(b.x, b.y, s.p.x, s.p.y) || a.i - b.i);
  let best: MapObj | null = null;
  let bestD = Infinity;
  for (const o of live.slice(0, 6)) {
    const d = stepsTo(s, o.x, o.y, 1);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}
const ofType = (type: string) => OBJECTS.filter((o) => o.type === type);
const clickObj = (o: MapObj | null): Out => (o ? [now({ t: 'obj', o: o.i })] : WAIT);
const clickType = (s: TwState, type: string): Out => clickObj(nearest(s, ofType(type)));
const npcIndex = (type: string) => NPCS.findIndex((n) => n.type === type);

/** Things every plan does first: close the welcome-back report, answer dialog, eat when hurt. */
function chores(s: TwState, eatBelow: number): Out | null {
  if (s.report) return [now({ t: 'dismiss' })];
  if (s.dialog) {
    const view = dialogView(s, s.dialog.npc, s.dialog.node, cap(s));
    if (!view) return [now({ t: 'close' })];
    const want = ['!accept', '!logs', '!bracket', 'why'];
    let i = view.options.findIndex((o) => want.includes(o.go));
    if (i < 0) i = view.options.length - 1;
    return [now({ t: 'choose', i })];
  }
  const max = lvl(s, 'hitpoints');
  if (s.p.hp < max * eatBelow) {
    for (const f of FOODS) {
      const i = slotOf(s, f);
      if (i >= 0) return [now({ t: 'eat', slot: i })];
    }
  }
  return null;
}

/** Wear the best gear in the pack that your levels allow. */
function wearBest(s: TwState): Out | null {
  const score = (id: string | null) => {
    const e = id ? ITEMS[id]?.equip : undefined;
    return e ? (e.att ?? 0) + (e.str ?? 0) + (e.def ?? 0) : -1;
  };
  for (const slot of SLOTS) {
    let best = -1;
    let bestScore = score(s.eq[slot]);
    s.inv.forEach((it, i) => {
      const d = it ? ITEMS[it.id] : undefined;
      if (!d?.equip || d.equip.slot !== slot) return;
      if (d.req && lvl(s, d.req.skill) < d.req.level) return;
      if (score(it!.id) > bestScore) {
        bestScore = score(it!.id);
        best = i;
      }
    });
    if (best >= 0) return [now({ t: 'equip', slot: best })];
  }
  return null;
}

/** Drop the first item in the pack that `junk` says to. */
function dropJunk(s: TwState, junk: (id: string, i: number) => boolean): Out | null {
  const i = s.inv.findIndex((it, k) => it !== null && junk(it.id, k));
  return i >= 0 ? [now({ t: 'drop', slot: i })] : null;
}

// ---------------------------------------------------------------- goals

/** A step of a plan: the inputs to make now, [] to wait, or null when this goal is met. */
type Goal = (s: TwState, ctx: UniverseContext, rng: RngState) => Out | null;

/** Chop pine and burn the logs, to Woodcutting 12 and Firemaking 10. */
const chopAndBurn: Goal = (s) => {
  if (lvl(s, 'woodcutting') >= 12 && lvl(s, 'firemaking') >= 10) return null;
  if (busy(s)) return WAIT;
  if (!hasRoomFor(s, 'pine_log')) {
    const i = slotOf(s, 'pine_log');
    if (i >= 0) return [now({ t: 'light', slot: i })];
    return dropJunk(s, (id) => !ITEMS[id]?.tool && id !== 'coins') ?? WAIT;
  }
  // Burn what you have once Woodcutting is done and Firemaking isn't.
  if (lvl(s, 'woodcutting') >= 12 && countItem(s, 'pine_log')) return [now({ t: 'light', slot: slotOf(s, 'pine_log') })];
  return clickType(s, 'pine');
};

/** Five oak logs for the beacon. */
const fiveOaks: Goal = (s) => {
  if (s.quest >= 2 || countItem(s, 'oak_log') >= 5) return null;
  if (busy(s)) return WAIT;
  if (!hasRoomFor(s, 'oak_log')) {
    const i = slotOf(s, 'pine_log');
    if (i >= 0) return [now({ t: 'light', slot: i })];
    return dropJunk(s, (id) => !ITEMS[id]?.tool && id !== 'coins' && id !== 'oak_log') ?? WAIT;
  }
  return clickType(s, 'oak');
};

/** Talk to Keeper Ilse when there's something to give her or a quest to take. */
const seeKeeper: Goal = (s) => {
  const due = s.quest === 0 || (s.quest === 1 && countItem(s, 'oak_log') >= 5) || (s.quest === 2 && countItem(s, 'bronze_bracket') > 0);
  if (!due) return null;
  if (busy(s)) return WAIT;
  return [now({ t: 'npc', n: npcIndex('keeper'), op: 'talk' })];
};

const ARMOUR = ['bronze_sword', 'bronze_helm', 'bronze_shield', 'bronze_body'];
const owns = (s: TwState, id: string) => countItem(s, id) > 0 || SLOTS.some((k) => s.eq[k] === id) || (s.bank[id] ?? 0) > 0;
const STARTING_TOOLS = new Set(['bronze_axe', 'bronze_pick']);

/** Bronze: mine, smelt and smith to Smithing 9, with a bracket for Ilse and a set of armour. */
const bronze: Goal = (s) => {
  const needBracket = s.quest === 2 && countItem(s, 'bronze_bracket') === 0;
  const needArmour = ARMOUR.filter((id) => !owns(s, id));
  if (!needBracket && !needArmour.length && lvl(s, 'smithing') >= 9) return null;
  if (busy(s)) return WAIT;
  const choice = smithChoice(s, needBracket, needArmour);
  if (s.ui === 'smith') return [now(choice ? { t: 'make', id: choice } : { t: 'close' })];
  if (s.ui === 'smelt') return [now({ t: 'make', id: 'bronze_bar' })];
  // Anything that isn't for bronze goes on the ground: logs, spare products, a second bracket.
  const keep = (id: string, i: number) => {
    if (ITEMS[id]?.tool) return !STARTING_TOOLS.has(id) || s.inv.findIndex((it) => it?.id === id) === i;
    if (id === 'bronze_bracket') return s.quest === 2 && s.inv.findIndex((it) => it?.id === id) === i;
    if (needArmour.includes(id)) return s.inv.findIndex((it) => it?.id === id) === i;
    return id === 'coins' || id === 'bronze_bar' || id === 'copper_ore' || id === 'tin_ore' || !!ITEMS[id]?.heals;
  };
  const junk = dropJunk(s, (id, i) => !keep(id, i));
  if (junk) return junk;
  const copper = countItem(s, 'copper_ore');
  const tin = countItem(s, 'tin_ore');
  const pairs = Math.min(copper, tin);
  // Mine until the pack is full, keeping copper and tin even.
  if (freeSlots(s) > 0 && !(pairs > 0 && freeSlots(s) < 2)) return clickType(s, copper <= tin ? 'copper' : 'tin');
  if (pairs > 0) return clickType(s, 'furnace');
  if (choice) return clickType(s, 'anvil');
  // Full, with ore that won't pair: drop one of the extra kind.
  const extra = slotOf(s, copper > tin ? 'copper_ore' : 'tin_ore');
  if (extra >= 0) return [now({ t: 'drop', slot: extra })];
  const bar = slotOf(s, 'bronze_bar');
  return bar >= 0 ? [now({ t: 'drop', slot: bar })] : WAIT;
};

/** What to make at the anvil now: the bracket first, then missing armour, then the most XP per click. */
function smithChoice(s: TwState, needBracket: boolean, needArmour: readonly string[]): string | null {
  const smith = lvl(s, 'smithing');
  const bars = countItem(s, 'bronze_bar');
  const can = (id: string, have: number) => {
    const d = SMITHING.find((x) => x.id === id)!;
    return smith >= d.level && have >= d.bars;
  };
  if (needBracket && can('bronze_bracket', bars)) return 'bronze_bracket';
  // Save two bars for the bracket while it's still needed.
  const spare = needBracket ? bars - 2 : bars;
  const piece = needArmour.find((id) => can(id, spare));
  if (piece) return piece;
  if (smith < 9) return ['bronze_body', 'bronze_shield', 'bronze_helm', 'bronze_sword', 'bronze_pick', 'bronze_axe'].find((id) => can(id, spare)) ?? null;
  return null;
}

/** Light the beacon. */
const beacon: Goal = (s) => {
  if (s.quest !== 3) return null;
  if (busy(s)) return WAIT;
  return clickType(s, 'beacon');
};

/** Fish silverfin and cook it on the range, until there's `n` food in the pack. */
/**
 * Stock up to `n` cooked fish. It starts when you're down to fewer than `min`
 * and keeps going (while fish are on the line or cooking) until `n`; never
 * inside the tide cove, where the fight comes first.
 */
const food =
  (n: number, min = 2): Goal =>
  (s) => {
    const have = foodCount(s);
    if (have >= n || COVE.has(idx(s.p.x, s.p.y))) return null;
    const t = s.p.task;
    const restocking =
      countItem(s, 'raw_char') > 0 || countItem(s, 'raw_silverfin') > 0 || t?.k === 'cook' || (t?.k === 'gather' && OBJECTS[t.o]!.type.startsWith('spot-'));
    if (have >= min && !restocking) return null;
    if (busy(s)) return WAIT;
    // Burnt fish, loot and spare armour (you're already wearing one) make room.
    const spare = (id: string) => { const e = ITEMS[id]?.equip; return !!e && s.eq[e.slot] !== null; };
    const junk = dropJunk(s, (id) => id === 'burnt_fish' || spare(id) || (!ITEMS[id]?.tool && !ITEMS[id]?.heals && !ITEMS[id]?.equip && id !== 'coins' && !id.startsWith('raw_')));
    if (junk) return junk;
    // Char heals more than twice as much; fish it once you can and have a rod.
    const char = lvl(s, 'fishing') >= 10 && countItem(s, 'rod') > 0;
    const raw = char ? 'raw_char' : 'raw_silverfin';
    if (!hasRoomFor(s, raw)) return countItem(s, 'raw_char') || countItem(s, 'raw_silverfin') ? clickType(s, 'range') : WAIT;
    return clickType(s, char ? 'spot-rod' : 'spot-net');
  };

/** Buy a fishing rod from Pell once Fishing 10 lets you catch char. */
const buyRod: Goal = (s) => {
  if (owns(s, 'rod') || lvl(s, 'fishing') < 10 || countItem(s, 'coins') < buyPrice('rod')) return null;
  if (s.ui === 'store') return [now({ t: 'buy', id: 'rod', n: 1 }), now({ t: 'close' })];
  if (busy(s)) return WAIT;
  if (!freeSlots(s)) return dropJunk(s, (id) => !!ITEMS[id]?.heals || id.startsWith('raw_') || id === 'burnt_fish') ?? WAIT;
  return [now({ t: 'npc', n: npcIndex('shopkeeper'), op: 'trade' })];
};

const COMBAT: readonly [SkillId, Style][] = [
  ['attack', 'accurate'],
  ['strength', 'aggressive'],
  ['defence', 'defensive'],
];

/** Fight `type` until attack, strength and defence are all at `target`. */
const train =
  (type: string, target: number): Goal =>
  (s) => {
    const lowest = [...COMBAT].sort((a, b) => lvl(s, a[0]) - lvl(s, b[0]))[0]!;
    if (lvl(s, lowest[0]) >= target) return null;
    if (s.p.style !== lowest[1]) return [now({ t: 'style', s: lowest[1] })];
    if (busy(s)) return WAIT;
    if (foodCount(s) === 0 && s.p.hp < lvl(s, 'hitpoints') * 0.5) return null;
    const mob = nearestMob(s, type);
    return mob >= 0 ? [now({ t: 'mob', m: mob })] : WAIT;
  };

function nearestMob(s: TwState, type: string): number {
  let best = -1;
  let bestD = Infinity;
  s.mobs.forEach((m, i) => {
    if (m.type !== type || m.dead) return;
    const d = cheb(m.x, m.y, s.p.x, s.p.y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** The Brinewyrm: walk in, fight, step out of every slam, eat, and leave if the food runs out. */
const wyrm: Goal = (s) => {
  if ((s.kills.wyrm ?? 0) > 0) return null;
  const w = s.mobs.findIndex((m) => m.type === 'wyrm');
  const m = s.mobs[w];
  if (!m) return null;
  const inCove = COVE.has(idx(s.p.x, s.p.y));
  const max = lvl(s, 'hitpoints');
  if (m.slam && Math.abs(s.p.x - m.slam.x) + Math.abs(s.p.y - m.slam.y) <= 1) {
    const safe = dodgeTile(s, m.slam.x, m.slam.y, m.x, m.y);
    if (safe) {
      const out: Out = [];
      if (!s.p.run && s.p.energy > 5) out.push(now({ t: 'run', on: true }));
      if (s.queue.some((q) => q.a.t === 'walk')) return WAIT;
      out.push(now({ t: 'walk', x: safe[0], y: safe[1] }));
      return out;
    }
  }
  if (inCove && foodCount(s) === 0 && s.p.hp < max * 0.5) {
    if (s.p.task?.k === 'walk' || s.queue.length) return WAIT;
    return [now({ t: 'walk', x: 50, y: 39 })];
  }
  if (m.dead) return WAIT;
  if (s.queue.length || s.p.task?.k === 'fight' || (s.p.task?.k === 'walk' && s.p.path.length)) return WAIT;
  if (!inCove && foodCount(s) < 12) return null;
  return [now({ t: 'mob', m: w })];
};

/** A cove tile next to the wyrm (or near) that the slam won't reach. */
function dodgeTile(s: TwState, sx: number, sy: number, wx: number, wy: number): [number, number] | null {
  let best: [number, number] | null = null;
  let bestScore = Infinity;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = s.p.x + dx;
      const y = s.p.y + dy;
      if (Math.abs(x - sx) + Math.abs(y - sy) <= 1) continue;
      if (blocked(x, y, true) || !COVE.has(idx(x, y)) || (x === wx && y === wy)) continue;
      const steps = stepsTo(s, x, y, 0);
      if (steps > 2) continue;
      const score = steps * 10 + Math.max(0, cheb(x, y, wx, wy) - 1);
      if (score < bestScore) {
        bestScore = score;
        best = [x, y];
      }
    }
  }
  return best;
}

function runPlan(goals: readonly Goal[], eatBelow: number): UniverseBot<TwState, Act>['decide'] {
  return (s, ctx, rng) => {
    const c = chores(s, eatBelow);
    if (c) return c;
    if (!busy(s)) {
      const g = wearBest(s);
      if (g) return g;
    }
    for (const goal of goals) {
      const out = goal(s, ctx, rng);
      if (out) return out;
    }
    return WAIT;
  };
}

/** The critical path, with the combat levels to train to on each monster before the wyrm. */
export function planGoals(t = { skitter: 5, boar: 12, golem: 15 }): readonly Goal[] {
  return [chopAndBurn, fiveOaks, seeKeeper, bronze, seeKeeper, beacon, food(8), train('skitter', t.skitter), food(8), train('boar', t.boar), food(10), train('golem', t.golem), buyRod, food(20, 20), wyrm];
}
export const PLAN = planGoals();
export { runPlan };

// ---------------------------------------------------------------- woodcutting to 30

const bestTree = (s: TwState) => (lvl(s, 'woodcutting') >= 22 ? 'ash' : lvl(s, 'woodcutting') >= 12 ? 'oak' : 'pine');

/** Chop the best tree you can and bank the logs: the pacing check for a gathering skill. */
const woodcutting: Goal = (s) => {
  if (lvl(s, 'woodcutting') >= 30) return null;
  if (s.ui === 'bank') return [now({ t: 'depositAll' }), now({ t: 'close' })];
  if (busy(s)) return WAIT;
  const tree = bestTree(s);
  if (!hasRoomFor(s, RESOURCES[tree]!.item)) return clickType(s, 'booth');
  return clickType(s, tree);
};

// ---------------------------------------------------------------- AFK and tick-perfect chopping

const pineSite = () => siteFor('pine')!;
const booths = () => ofType('booth');

/** Chop pine at the AFK spot and bank, one click each time something finishes. */
function chopBank(s: TwState, strike: boolean, run: boolean, rng: RngState): Out {
  if (s.report) return [now({ t: 'dismiss' })];
  const out: Out = [];
  if (run && !s.p.run && s.p.energy >= RUN_MAX * 0.3) out.push(now({ t: 'run', on: true }));
  if (s.ui === 'bank') {
    out.push(now({ t: 'depositAll' }));
    const tree = nearest(s, pineSite().nodes);
    if (tree) out.push(now({ t: 'obj', o: tree.i }));
    return out;
  }
  const t = s.p.task;
  if (strike && t?.k === 'gather' && t.c === STRIKE_TICK - 1 && !s.p.path.length && !s.queue.length) {
    // Tick-perfect: a strike lands on the swing's third tick. Pressed somewhere in the tick, with a human spread.
    out.push(now({ t: 'strike' }, Math.min(0.099, 0.03 + nextFloat(rng) * 0.05)));
    return out;
  }
  if (busy(s)) return out;
  if (!hasRoomFor(s, 'pine_log')) {
    out.push(...clickObj(nearest(s, booths())));
    return out;
  }
  const tree = nearest(s, pineSite().nodes);
  if (tree) out.push(now({ t: 'obj', o: tree.i }));
  return out;
}

export const TICKWORLD_BOTS: readonly UniverseBot<TwState, Act>[] = [
  { id: 'plan', label: 'Plan bot: the beacon quest, then the Brinewyrm', decide: runPlan(PLAN, 0.55) },
  { id: 'woodcutter', label: 'Woodcutter: the best tree it can chop, banking, to level 30', decide: runPlan([woodcutting], 0.5) },
  { id: 'afk-chop', label: 'AFK bot: pine and bank, a click when something finishes', decide: (s, _ctx, rng) => chopBank(s, false, false, rng) },
  { id: 'tick-chop', label: 'Tick bot: pine and bank, striking on the third tick, running', decide: (s, _ctx, rng) => chopBank(s, true, true, rng) },
];

/** The bank stand the AFK model measures trips from (re-exported for tests). */
export { BANK_STAND, MONSTERS };
