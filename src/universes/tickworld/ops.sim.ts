// Instant actions: the ones that happen in your hands, not in the world.
// Packs, the bank, the store, gear, food, dialog choices and settings change
// the moment you click; anything that moves you or works on the world waits
// for the next tick (rules.sim.ts).
import {
  EAT_DELAY,
  ITEMS,
  SKILL_INDEX,
  SLOTS,
  SMELTING,
  SMITHING,
  STORE,
  buyPrice,
  levelFor,
  sellPrice,
  type Slot,
  type Style,
} from './data.sim.ts';
import { afkRate } from './afk.sim.ts';
import { addItem, bankAdd, countItem, freeSlots, hasRoomFor, removeItem, say, skillLevel, type AfkTask, type Rules, type Tab, type TwState } from './rules.sim.ts';
import { choose } from './talk.sim.ts';
import { OBJECTS, cheb } from './world.sim.ts';

export type Op =
  | { t: 'drop'; slot: number }
  | { t: 'equip'; slot: number }
  | { t: 'unequip'; at: Slot }
  | { t: 'eat'; slot: number }
  | { t: 'deposit'; slot: number; n?: number }
  | { t: 'depositAll' }
  | { t: 'withdraw'; id: string; n: number }
  | { t: 'buy'; id: string; n: number }
  | { t: 'sell'; slot: number; n: number }
  | { t: 'swap'; a: number; b: number }
  | { t: 'choose'; i: number }
  | { t: 'close' }
  | { t: 'run'; on: boolean }
  | { t: 'style'; s: Style }
  | { t: 'make'; id: string }
  | { t: 'afk'; task: AfkTask | 'auto' }
  | { t: 'dismiss' }
  | { t: 'tab'; tab: Tab | null };

export type OpResult = { ok: true } | { ok: false; reason: string };
const OK: OpResult = { ok: true };
const no = (reason: string): OpResult => ({ ok: false, reason });

function nearType(s: TwState, type: string): boolean {
  return OBJECTS.some((o) => o.type === type && cheb(o.x, o.y, s.p.x, s.p.y) <= 1);
}

export function doOp(s: TwState, op: Op, r: Rules): OpResult {
  switch (op.t) {
    case 'drop': {
      const it = s.inv[op.slot];
      if (!it) return no('empty slot');
      s.inv[op.slot] = null;
      s.piles.push({ x: s.p.x, y: s.p.y, id: it.id, n: it.n, t: 300 });
      if (s.piles.length > 60) s.piles.splice(0, s.piles.length - 60);
      return OK;
    }
    case 'equip': {
      const it = s.inv[op.slot];
      const def = it ? ITEMS[it.id] : undefined;
      if (!it || !def?.equip) return no('can’t wear that');
      if (def.req && levelFor(s.xp[SKILL_INDEX[def.req.skill]]!, r.cap) < def.req.level) {
        say(s, `You need ${def.req.skill[0]!.toUpperCase()}${def.req.skill.slice(1)} ${def.req.level} to wear that.`);
        return no('level too low');
      }
      const slot = def.equip.slot;
      const old = s.eq[slot];
      s.eq[slot] = it.id;
      s.inv[op.slot] = old ? { id: old, n: 1 } : null;
      return OK;
    }
    case 'unequip': {
      const id = s.eq[op.at];
      if (!id) return no('nothing there');
      if (!freeSlots(s)) {
        say(s, 'Your pack is full.');
        return no('pack full');
      }
      s.eq[op.at] = null;
      addItem(s, id, 1);
      return OK;
    }
    case 'eat': {
      const it = s.inv[op.slot];
      const def = it ? ITEMS[it.id] : undefined;
      if (!it || !def?.heals) return no('can’t eat that');
      const max = skillLevel(s, 'hitpoints', r.cap);
      removeItem(s, it.id, 1);
      s.p.hp = Math.min(max, s.p.hp + def.heals);
      s.p.cd = Math.max(s.p.cd, 0) + EAT_DELAY;
      say(s, `You eat the ${def.name.toLowerCase()}.`);
      return OK;
    }
    case 'deposit': {
      if (s.ui !== 'bank') return no('bank closed');
      const it = s.inv[op.slot];
      if (!it) return no('empty slot');
      const want = op.n === undefined ? Infinity : Math.max(1, Math.floor(op.n));
      const n = removeItem(s, it.id, Math.min(want, countItem(s, it.id)));
      bankAdd(s, it.id, n);
      return OK;
    }
    case 'depositAll': {
      if (s.ui !== 'bank') return no('bank closed');
      s.inv.forEach((it, i) => {
        if (!it || ITEMS[it.id]?.tool) return;
        bankAdd(s, it.id, it.n);
        s.inv[i] = null;
      });
      return OK;
    }
    case 'withdraw': {
      if (s.ui !== 'bank') return no('bank closed');
      const have = s.bank[op.id] ?? 0;
      if (have <= 0) return no('none in the bank');
      let n = Math.min(have, Math.max(1, Math.floor(op.n)));
      if (!ITEMS[op.id]!.stack) n = Math.min(n, freeSlots(s));
      else if (!hasRoomFor(s, op.id)) n = 0;
      if (n <= 0) {
        say(s, 'Your pack is full.');
        return no('pack full');
      }
      addItem(s, op.id, n);
      s.bank[op.id] = have - n;
      if (!s.bank[op.id]) delete s.bank[op.id];
      return OK;
    }
    case 'buy': {
      if (s.ui !== 'store') return no('store closed');
      const stock = s.store[op.id] ?? 0;
      if (stock <= 0 || !ITEMS[op.id]) return no('out of stock');
      const price = buyPrice(op.id);
      let n = Math.min(stock, Math.max(1, Math.floor(op.n)), Math.floor(countItem(s, 'coins') / price));
      if (n <= 0) {
        say(s, 'You don’t have enough coins.');
        return no('not enough coins');
      }
      if (!ITEMS[op.id]!.stack) n = Math.min(n, freeSlots(s) + (countItem(s, 'coins') === n * price ? 1 : 0));
      if (n <= 0) {
        say(s, 'Your pack is full.');
        return no('pack full');
      }
      removeItem(s, 'coins', n * price);
      addItem(s, op.id, n);
      s.store[op.id] = stock - n;
      return OK;
    }
    case 'sell': {
      if (s.ui !== 'store') return no('store closed');
      const it = s.inv[op.slot];
      if (!it || it.id === 'coins') return no('can’t sell that');
      const id = it.id;
      const n = Math.min(countItem(s, id), Math.max(1, Math.floor(op.n)));
      let paid = 0;
      let held = s.store[id] ?? 0;
      for (let k = 0; k < n; k++) paid += sellPrice(id, held++);
      removeItem(s, id, n);
      s.store[id] = held;
      if (paid > 0) addItem(s, 'coins', paid);
      return OK;
    }
    case 'swap': {
      const a = Math.floor(op.a);
      const b = Math.floor(op.b);
      if (!(a >= 0 && a < s.inv.length && b >= 0 && b < s.inv.length)) return no('no such slot');
      const t = s.inv[a]!;
      s.inv[a] = s.inv[b] ?? null;
      s.inv[b] = t ?? null;
      return OK;
    }
    case 'choose':
      return choose(s, op.i, r) ? OK : no('no such option');
    case 'close':
      s.ui = null;
      s.dialog = null;
      return OK;
    case 'run':
      s.p.run = op.on && s.p.energy >= 1;
      return OK;
    case 'style':
      s.p.style = op.s;
      return OK;
    case 'make': {
      if (s.ui === 'smelt') {
        const def = SMELTING.find((d) => d.bar === op.id);
        if (!def || !nearType(s, 'furnace')) return no('no furnace here');
        if (skillLevel(s, 'smithing', r.cap) < def.level) {
          say(s, `You need Smithing ${def.level} to smelt that.`);
          return no('level too low');
        }
        if (!def.inputs.every(([id, n]) => countItem(s, id) >= n)) {
          say(s, `You don’t have the ore for a ${ITEMS[def.bar]!.name.toLowerCase()}.`);
          return no('no ore');
        }
        s.ui = null;
        s.p.task = { k: 'smelt', bar: def.bar, c: 0 };
        return OK;
      }
      if (s.ui === 'smith') {
        const def = SMITHING.find((d) => d.id === op.id);
        if (!def || !nearType(s, 'anvil')) return no('no anvil here');
        if (skillLevel(s, 'smithing', r.cap) < def.level) {
          say(s, `You need Smithing ${def.level} to make that.`);
          return no('level too low');
        }
        if (countItem(s, def.bar) < def.bars) {
          say(s, `You need ${def.bars} ${ITEMS[def.bar]!.name.toLowerCase()}${def.bars > 1 ? 's' : ''}.`);
          return no('not enough bars');
        }
        s.ui = null;
        s.p.task = { k: 'smith', r: def.id, c: 0 };
        return OK;
      }
      return no('nothing open');
    }
    case 'afk': {
      if (op.task === 'auto') {
        s.afkAuto = true;
        return OK;
      }
      const why = afkRate(s, op.task, r);
      if ('why' in why) return no(why.why);
      s.afk = op.task;
      s.afkAuto = false;
      return OK;
    }
    case 'dismiss':
      s.report = null;
      return OK;
    case 'tab':
      s.tab = op.tab;
      return OK;
  }
}

/** Store stock the shop always carries (for the view's store panel). */
export const STORE_ITEMS: readonly string[] = STORE.map((d) => d.item);
export const EQUIP_SLOTS: readonly Slot[] = SLOTS;
