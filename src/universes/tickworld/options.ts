// What you can do to a thing: the right-click menu, whose first entry is
// what a plain click does. The same list drives the label under the pointer
// ("Chop Pine / 1 more option"), so what you read is what a click sends.
import { COOKING, FIREMAKING, ITEMS, MONSTERS, RESOURCES, buyPrice, sellPrice } from './data.sim.ts';
import type { TwAction } from './sim.ts';
import type { TwState } from './rules.sim.ts';
import { NPCS, OBJECTS } from './world.sim.ts';
import type { Pick } from './scene.ts';

/** A local effect the view handles itself (nothing in the save changes). */
export type Local = { k: 'use'; slot: number } | { k: 'say'; text: string } | { k: 'cancel' } | { k: 'amount'; n: number };
export interface Opt {
  verb: string;
  target: string;
  /** Sent to the sim... */
  a?: TwAction;
  /** ...or handled by the view. */
  local?: Local;
  /** An interaction (red marker) rather than a walk (yellow). */
  act?: boolean;
}

const OBJ: Record<string, { name: string; examine: string }> = {
  booth: { name: 'Bank booth', examine: 'Wren and Odo keep everything you can’t carry.' },
  counter: { name: 'Pell’s counter', examine: 'Tools, bait and fair prices.' },
  range: { name: 'Range', examine: 'Iron, soot and a steady heat. It burns less than an open fire.' },
  furnace: { name: 'Furnace', examine: 'Hot enough to run copper and tin together.' },
  anvil: { name: 'Anvil', examine: 'Dented by a hundred bronze axes.' },
  well: { name: 'Well', examine: 'The water tastes of stone and rope.' },
  beacon: { name: 'Beacon', examine: 'An iron brazier on a stone stack. It keeps the fog off the cove.' },
  lighthouse: { name: 'Lighthouse', examine: 'Keeper Ilse lives at the top. The stairs are hers.' },
  signpost: { name: 'Signpost', examine: '' },
  boat: { name: 'Rowing boat', examine: 'Nobody remembers whose it is. Nobody rows it.' },
  bush: { name: 'Bush', examine: 'Gorse. It flowers all year and smells of coconut.' },
  boulder: { name: 'Boulder', examine: 'Too big to move, too dull to mine.' },
  fog: { name: 'Fog bank', examine: 'A wall of grey off the tide cove. Something big moves in it.' },
  pine: { name: 'Pine', examine: 'Straight and sticky with resin.' },
  oak: { name: 'Oak', examine: 'Slow to fall. Worth it.' },
  ash: { name: 'Ash', examine: 'Pale bark, springy wood.' },
  copper: { name: 'Copper rocks', examine: 'Green streaks in the stone.' },
  tin: { name: 'Tin rocks', examine: 'Grey flecks that catch the light.' },
  iron: { name: 'Iron rocks', examine: 'Rust-red seams.' },
  coal: { name: 'Coal rocks', examine: 'Black and crumbly.' },
  'spot-net': { name: 'Shallows', examine: 'Silverfin flicker under the foam.' },
  'spot-rod': { name: 'River pool', examine: 'Char rest in the cold water.' },
  'spot-spear': { name: 'Spinefish run', examine: 'Fins break the surface, then vanish.' },
};
const SIGNS = ['East: the village, the bank and Bram’s forge. North: the Ashwood and the lighthouse.', 'South: the docks and the shallows. West: the old oaks.'];

export function objName(o: number): string {
  const t = OBJECTS[o]?.type ?? '';
  return OBJ[t]?.name ?? t;
}
export const itemName = (id: string): string => ITEMS[id]?.name ?? id;

function firstSlot(s: TwState, pred: (id: string) => boolean): number {
  return s.inv.findIndex((it) => !!it && pred(it.id));
}

/** Options for something in the world. `use` is the pack slot you picked up to use, if any. */
export function worldOptions(s: TwState, pick: Pick, use: number | null): Opt[] {
  const cancel: Opt = { verb: 'Cancel', target: '', local: { k: 'cancel' } };
  const walk = (x: number, y: number): Opt => ({ verb: 'Walk here', target: '', a: { t: 'walk', x, y } });
  if (use !== null) {
    const it = s.inv[use];
    const name = it ? itemName(it.id) : '';
    if (pick.k === 'obj') return [{ verb: 'Use', target: `${name} on ${objName(pick.o)}`, a: { t: 'use', slot: use, o: pick.o }, act: true }, cancel];
    if (pick.k === 'fire') return [{ verb: 'Use', target: `${name} on Fire`, a: { t: 'usefire', slot: use, x: pick.x, y: pick.y }, act: true }, cancel];
    return [cancel];
  }
  switch (pick.k) {
    case 'tile':
      return [walk(pick.x, pick.y)];
    case 'obj': {
      const o = OBJECTS[pick.o]!;
      const info = OBJ[o.type] ?? { name: o.type, examine: '' };
      const res = RESOURCES[o.type];
      const ex: Opt = { verb: 'Examine', target: info.name, local: { k: 'say', text: info.examine } };
      const go = (verb: string): Opt => ({ verb, target: info.name, a: { t: 'obj', o: o.i }, act: true });
      if (res) {
        if (s.gone[o.i] !== undefined) return [walk(o.x, o.y), { ...ex, target: res.skill === 'mining' ? 'Empty rocks' : 'Stump', local: { k: 'say', text: res.skill === 'mining' ? 'Nothing left to mine. It’ll come back.' : 'It’ll grow back.' } }];
        return [go(res.verb), ex];
      }
      switch (o.type) {
        case 'booth':
          return [go('Bank'), ex];
        case 'counter':
          return [go('Trade'), ex];
        case 'furnace':
          return [go('Smelt'), ex];
        case 'anvil':
          return [go('Smith'), ex];
        case 'range':
          return [go('Cook'), ex];
        case 'beacon':
          return [go(s.quest >= 4 ? 'Tend' : 'Light'), ex];
        case 'signpost':
          return [{ verb: 'Read', target: info.name, local: { k: 'say', text: SIGNS[o.i % 2]! } }, walk(o.x, o.y)];
        default:
          return [ex, { verb: 'Walk to', target: info.name, a: { t: 'obj', o: o.i } }];
      }
    }
    case 'npc': {
      const n = NPCS[pick.n]!;
      const ex: Opt = { verb: 'Examine', target: n.name, local: { k: 'say', text: EXAMINE_NPC[n.id] ?? 'An islander.' } };
      const talk: Opt = { verb: 'Talk-to', target: n.name, a: { t: 'npc', n: n.i, op: 'talk' }, act: true };
      if (n.type === 'banker') return [{ verb: 'Bank', target: n.name, a: { t: 'npc', n: n.i, op: 'bank' }, act: true }, talk, ex];
      if (n.type === 'shopkeeper') return [{ verb: 'Trade', target: n.name, a: { t: 'npc', n: n.i, op: 'trade' }, act: true }, talk, ex];
      return [talk, ex];
    }
    case 'mob': {
      const m = s.mobs[pick.m]!;
      const def = MONSTERS[m.type]!;
      const target = `${def.name} (level ${def.level})`;
      return [
        { verb: 'Attack', target, a: { t: 'mob', m: pick.m }, act: true },
        { verb: 'Examine', target, local: { k: 'say', text: def.examine } },
      ];
    }
    case 'pile':
      return [
        { verb: 'Take', target: itemName(pick.id), a: { t: 'take', x: pick.x, y: pick.y }, act: true },
        walk(pick.x, pick.y),
        { verb: 'Examine', target: itemName(pick.id), local: { k: 'say', text: ITEMS[pick.id]?.examine ?? '' } },
      ];
    case 'fire': {
      const raw = firstSlot(s, (id) => COOKING.some((c) => c.raw === id));
      const out: Opt[] = [];
      if (raw >= 0) out.push({ verb: 'Cook', target: `${itemName(s.inv[raw]!.id)} on Fire`, a: { t: 'usefire', slot: raw, x: pick.x, y: pick.y }, act: true });
      out.push(walk(pick.x, pick.y), { verb: 'Examine', target: 'Fire', local: { k: 'say', text: 'It crackles and spits resin.' } });
      return out;
    }
  }
}

const EXAMINE_NPC: Record<string, string> = {
  banker: 'Wren, of the Bank of Cadence. She remembers every coin.',
  banker2: 'Odo, of the Bank of Cadence. He counts everything twice.',
  shopkeeper: 'Pell runs the store and the gossip.',
  keeper: 'Keeper Ilse tends the lighthouse and the beacon.',
  smith: 'Bram, the smith. His forearms are mostly soot.',
  cook: 'Nessa cooks for the whole village.',
  fisher: 'Old Tam has fished these waters since before the fog.',
  woodsman: 'Hesk knows every tree on the island by name.',
};

/** Options for a pack slot, given what's open. */
export function packOptions(s: TwState, slot: number, use: number | null): Opt[] {
  const it = s.inv[slot];
  if (!it) return [];
  const def = ITEMS[it.id];
  const name = def?.name ?? it.id;
  const ex: Opt = { verb: 'Examine', target: name, local: { k: 'say', text: def?.examine ?? '' } };
  if (use !== null && use !== slot) {
    const other = s.inv[use];
    const pair = other ? [other.id, it.id] : [];
    const logSlot = pair[0] === 'tinderbox' && FIREMAKING.some((f) => f.log === it.id) ? slot : pair[1] === 'tinderbox' && other && FIREMAKING.some((f) => f.log === other.id) ? use : -1;
    if (logSlot >= 0) return [{ verb: 'Use', target: `${itemName(other!.id)} on ${name}`, a: { t: 'light', slot: logSlot }, act: true }, { verb: 'Cancel', target: '', local: { k: 'cancel' } }];
    return [{ verb: 'Use', target: `${other ? itemName(other.id) : ''} on ${name}`, local: { k: 'say', text: 'Nothing interesting happens.' } }, { verb: 'Cancel', target: '', local: { k: 'cancel' } }];
  }
  if (s.ui === 'bank') {
    const opts: Opt[] = [{ verb: 'Deposit-All', target: name, a: { t: 'deposit', slot } }];
    for (const n of [1, 5, 10]) opts.push({ verb: `Deposit-${n}`, target: name, a: { t: 'deposit', slot, n } });
    return [...opts, ex];
  }
  if (s.ui === 'store') {
    if (it.id === 'coins') return [ex];
    const price = sellPrice(it.id, s.store[it.id] ?? 0);
    return [
      { verb: 'Sell 1', target: name, a: { t: 'sell', slot, n: 1 } },
      { verb: 'Sell 5', target: name, a: { t: 'sell', slot, n: 5 } },
      { verb: 'Sell 10', target: name, a: { t: 'sell', slot, n: 10 } },
      { verb: 'Value', target: name, local: { k: 'say', text: `Pell will pay ${price} coin${price === 1 ? '' : 's'} for your ${name.toLowerCase()}.` } },
    ];
  }
  const out: Opt[] = [];
  if (def?.heals) out.push({ verb: 'Eat', target: name, a: { t: 'eat', slot } });
  if (def?.equip) out.push({ verb: def.equip.slot === 'weapon' ? 'Wield' : 'Wear', target: name, a: { t: 'equip', slot } });
  if (FIREMAKING.some((f) => f.log === it.id)) out.push({ verb: 'Light', target: name, a: { t: 'light', slot }, act: true });
  if (it.id !== 'coins') out.push({ verb: 'Use', target: name, local: { k: 'use', slot } });
  out.push({ verb: 'Drop', target: name, a: { t: 'drop', slot } }, ex);
  return out;
}

/** Options for an item in the bank. `amount` is the left-click withdraw size (0: all). */
export function bankOptions(s: TwState, id: string, amount: number): Opt[] {
  const name = itemName(id);
  const have = s.bank[id] ?? 0;
  const w = (n: number): Opt => ({ verb: `Withdraw-${n === 0 ? 'All' : n}`, target: name, a: { t: 'withdraw', id, n: n === 0 ? have : n } });
  const out = [w(amount)];
  for (const n of [1, 5, 10, 0]) if (n !== amount) out.push(w(n));
  out.push({ verb: 'Examine', target: name, local: { k: 'say', text: ITEMS[id]?.examine ?? '' } });
  return out;
}

/** Options for something on Pell's shelves. */
export function storeOptions(id: string, amount: number): Opt[] {
  const name = itemName(id);
  const b = (n: number): Opt => ({ verb: `Buy ${n}`, target: name, a: { t: 'buy', id, n } });
  const out = [b(amount)];
  for (const n of [1, 5, 10]) if (n !== amount) out.push(b(n));
  const price = buyPrice(id);
  out.push({ verb: 'Value', target: name, local: { k: 'say', text: `${name}: ${price} coin${price === 1 ? '' : 's'} each.` } });
  return out;
}
