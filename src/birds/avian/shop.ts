// Shop: the seed in your hand (switch it), then seeds (unlock, then buy bags),
// gear, cameras and yard items, each owned, locked, can't-afford or buyable.

import { SEED_IDS, type SeedId } from '../species.ts';
import { seedName } from './content.ts';
import { button, card, dot, fillRR, strokeRR, text, type ButtonStyle } from './draw.ts';
import { grouped, money, plural } from './format.ts';
import { icon, seedPile, SEED_TINT, shopIcon } from './icons.ts';
import type { ShopItemView } from './model.ts';
import { C, PAD, df, tf } from './theme.ts';
import type { Env, Node, Screen } from './ui.ts';

const X = 10;

const SEED_SHORT: Record<SeedId, string> = {
  millet: 'Millet',
  sunflower: 'Sunflower',
  nyjer: 'Nyjer',
  mealworm: 'Worms',
  golden: 'Golden',
};

/** The seed a shop item sells, if it is a seed. */
export function seedIdOf(item: ShopItemView): SeedId | null {
  if (item.kind !== 'seed') return null;
  const id = item.id.toLowerCase();
  for (const s of SEED_IDS) if (id === s || id === `seed-${s}` || id === `seed:${s}`) return s;
  for (const s of SEED_IDS) if (id.includes(s)) return s;
  return null;
}

export interface SeedSlot {
  seed: SeedId;
  name: string;
  owned: boolean;
  /** Portions in hand's supply (Infinity for the free seed). */
  portions: number;
  bags: number;
  item?: ShopItemView;
}

/** All five seeds with what the player has of each. */
export function seedSlots(env: Env): SeedSlot[] {
  return SEED_IDS.map((seed) => {
    const item = env.model.shop.find((i) => seedIdOf(i) === seed);
    if (seed === 'millet' && (!item || item.price === 0)) {
      return { seed, name: item?.name ?? seedName(seed), owned: true, portions: Infinity, bags: 0, item };
    }
    return {
      seed,
      name: item?.name ?? seedName(seed),
      owned: !!item?.owned,
      portions: item?.portions ?? 0,
      bags: item?.bags ?? 0,
      item,
    };
  });
}

/** Two-step buying: the first tap arms the button for a few seconds, the second buys. */
const CONFIRM_SECONDS = 3.5;
export function isArmed(env: Env, id: string): boolean {
  const c = env.ui.confirm;
  return !!c && c.id === id && env.anim.t - c.at < CONFIRM_SECONDS;
}

export function buildShop(env: Env): Screen {
  const nodes: Node[] = [];
  const W = env.width;
  const w = W - X * 2;
  let y = 8;
  y += seedInHand(env, nodes, y) + 18;

  const kinds: { kind: ShopItemView['kind']; title: string; note: string }[] = [
    { kind: 'seed', title: 'Seed', note: 'Rarer birds want better seed' },
    { kind: 'gear', title: 'Gear', note: 'A steadier hand' },
    { kind: 'camera', title: 'Cameras', note: 'Sharper photos' },
    { kind: 'yard', title: 'Yard', note: 'More visitors' },
  ];
  for (const k of kinds) {
    const items = env.model.shop.filter((i) => i.kind === k.kind && !(seedIdOf(i) === 'millet' && i.price === 0));
    if (items.length === 0) continue;
    const ty = y;
    nodes.push({
      x: 0, y: ty, w: W, h: 30,
      draw: (g) => {
        text(g.ctx, k.title, PAD + 2, ty + 20, df(700, 17), C.ink);
        text(g.ctx, k.note, W - PAD - 2, ty + 20, tf(600, 12.5), C.ink3, 'right');
      },
    });
    y += 36;
    const rows = items.map((it) => ({ it, h: rowHeight(env, it, w) }));
    const total = rows.reduce((s, r) => s + r.h, 0);
    const gy = y;
    nodes.push({ x: X, y: gy, w, h: total, draw: (g) => card(g.ctx, X, gy, w, total, 20) });
    let ry = y;
    rows.forEach((r, i) => {
      itemRow(env, nodes, r.it, X, ry, w, r.h, i > 0);
      ry += r.h;
    });
    y += total + 20;
  }
  return { key: 'shop', height: y, nodes, title: 'Shop' };
}

function seedInHand(env: Env, nodes: Node[], y: number): number {
  const W = env.width;
  const w = W - X * 2;
  const slots = seedSlots(env);
  const cur = slots.find((s) => s.seed === env.model.seedInHand) ?? slots[0];
  if (!cur) return 0;
  const h = 214;
  nodes.push({
    x: X, y, w, h,
    draw: (g) => {
      const { ctx } = g;
      card(ctx, X, y, w, h, 22);
      text(ctx, 'Seed in hand', X + 18, y + 28, tf(700, 12.5), C.ink3);
      fillRR(ctx, X + 16, y + 40, 72, 72, 20, SEED_TINT[cur.seed].bg);
      seedPile(ctx, cur.seed, X + 20, y + 42, 64);
      text(ctx, cur.name, X + 102, y + 70, df(700, 22), C.ink);
      const status = cur.portions === Infinity ? 'Free, never runs out' : cur.portions > 0 ? `${plural(cur.portions, 'portion')} left` : 'Empty: buy a bag below';
      text(ctx, status, X + 102, y + 94, tf(600, 13.5), cur.portions === 0 ? C.ember : C.ink2);
    },
  });
  const slotGap = 8;
  const sw = (w - 32 - slotGap * 4) / 5;
  const sh = 80;
  const syy = y + 122;
  slots.forEach((s, i) => {
    const sx = X + 16 + i * (sw + slotGap);
    const selected = s.seed === env.model.seedInHand;
    const usable = s.owned && (s.portions > 0 || s.portions === Infinity);
    nodes.push({
      x: sx, y: syy, w: sw, h: sh,
      hit: selected
        ? { id: `seed:${s.seed}`, press: 'scale' }
        : usable
          ? { id: `seed:${s.seed}`, press: 'scale', action: { kind: 'equipSeed', seed: s.seed }, run: () => env.toast(`${s.name} in hand`) }
          : {
              id: `seed:${s.seed}`,
              press: 'scale',
              run: () => env.toast(s.owned ? `Out of ${s.name}: buy a bag` : `Unlock ${s.name} below`),
            },
      draw: (g) => {
        const { ctx } = g;
        fillRR(ctx, sx, syy, sw, sh, 16, selected ? '#fff' : SEED_TINT[s.seed].bg);
        if (selected) strokeRR(ctx, sx, syy, sw, sh, 16, C.moss, 2.5);
        ctx.save();
        if (!s.owned) ctx.globalAlpha = 0.38;
        seedPile(ctx, s.seed, sx + (sw - 42) / 2, syy + 6, 42);
        ctx.restore();
        text(ctx, env.text.ellipsize(SEED_SHORT[s.seed], tf(700, 11), sw - 6), sx + sw / 2, syy + 62, tf(700, 11), s.owned ? C.ink : C.ink3, 'center');
        const sub = !s.owned ? 'Locked' : s.portions === Infinity ? 'Free' : `${grouped(s.portions)} left`;
        text(ctx, sub, sx + sw / 2, syy + 74, tf(600, 9.5), s.owned && s.portions === 0 ? C.ember : C.ink3, 'center');
        if (!s.owned) {
          dot(ctx, sx + sw - 13, syy + 13, 9, C.ink2);
          icon(ctx, 'lock', sx + sw - 20, syy + 6, 14, '#fff', { fill: true, knock: C.ink2, weight: 2 });
        } else if (selected) {
          dot(ctx, sx + sw - 13, syy + 13, 9, C.moss);
          icon(ctx, 'check', sx + sw - 19.5, syy + 6.5, 13, '#fff', { weight: 3.4 });
        }
      },
    });
  });
  return h;
}

function blurbLines(env: Env, it: ShopItemView, w: number): string[] {
  return env.text.wrap(it.blurb, tf(500, 13), w - 80 - 128, 3);
}

function statusLine(env: Env, it: ShopItemView): { text: string; color: string; icon?: 'lock' | 'check' } | null {
  const seed = seedIdOf(it);
  if (it.lockedReason && !it.owned) return { text: it.lockedReason, color: C.ink3, icon: 'lock' };
  if (seed && it.owned) {
    const p = it.portions ?? 0;
    const b = it.bags ?? 0;
    return { text: `${plural(b, 'bag')} · ${plural(p, 'portion')}`, color: p > 0 ? C.moss : C.ember };
  }
  if (it.owned) return null;
  if (!it.affordable) return { text: `${money(it.price - env.model.money)} more to go`, color: C.ink3 };
  return null;
}

function rowHeight(env: Env, it: ShopItemView, w: number): number {
  const bl = blurbLines(env, it, w);
  const st = statusLine(env, it);
  return Math.max(86, 40 + bl.length * 18 + (st ? 22 : 0) + 12);
}

function itemRow(env: Env, nodes: Node[], it: ShopItemView, x: number, y: number, w: number, h: number, divider: boolean): void {
  const seed = seedIdOf(it);
  const bl = blurbLines(env, it, w);
  const st = statusLine(env, it);
  const tint =
    it.kind === 'seed' && seed ? SEED_TINT[seed].bg : it.kind === 'gear' ? C.emberSoft : it.kind === 'camera' ? C.skySoft : C.mossSoft;
  const ink = it.kind === 'gear' ? C.emberDeep : it.kind === 'camera' ? C.sky : C.moss;
  nodes.push({
    x, y, w, h,
    draw: (g) => {
      const { ctx } = g;
      if (divider) {
        ctx.fillStyle = C.lineSoft;
        ctx.fillRect(x + 80, y, w - 94, 1);
      }
      const locked = !!it.lockedReason && !it.owned;
      ctx.save();
      if (locked) ctx.globalAlpha = 0.5;
      fillRR(ctx, x + 14, y + 16, 54, 54, 16, tint);
      if (seed) seedPile(ctx, seed, x + 17, y + 18, 48);
      else icon(ctx, shopIcon(it.id), x + 26, y + 28, 30, ink, { weight: 1.8 });
      ctx.restore();
      text(ctx, env.text.ellipsize(it.name, tf(700, 15.5), w - 80 - 120), x + 80, y + 33, tf(700, 15.5), locked ? C.ink2 : C.ink);
      bl.forEach((l, i) => text(ctx, l, x + 80, y + 53 + i * 18, tf(500, 13), C.ink2));
      if (st) {
        const sy = y + 53 + bl.length * 18 + 4;
        let tx = x + 80;
        if (st.icon) {
          icon(ctx, st.icon, tx, sy - 11, 13, st.color, { weight: 2.2 });
          tx += 17;
        }
        text(ctx, env.text.ellipsize(st.text, tf(700, 12), w - 80 - 120 - (tx - x - 80)), tx, sy, tf(700, 12), st.color);
      }
    },
  });
  const bw = 104;
  const bh = 38;
  const bx = x + w - 14 - bw;
  const by = y + 22;
  // What the button does.
  let label: string;
  let style: ButtonStyle;
  let hit: Node['hit'];
  const armId = `buy:${it.id}`;
  if (seed && it.owned) {
    const bag = it.bagPrice ?? 0;
    const can = env.model.money >= bag;
    label = `Bag ${money(bag)}`;
    style = can ? 'primary' : 'disabled';
    hit = can
      ? { id: `bag:${seed}`, press: 'none', action: { kind: 'buyBag', seed }, run: () => { env.anim.pop(`bag:${seed}`); env.toast(`+1 bag of ${it.name}`); } }
      : { id: `bag:${seed}`, press: 'none', disabled: true };
  } else if (it.owned) {
    label = 'Owned';
    style = 'done';
    hit = undefined;
  } else if (it.lockedReason) {
    label = 'Locked';
    style = 'disabled';
    hit = { id: armId, press: 'none', disabled: true };
  } else if (!it.affordable) {
    label = (seed ? 'Unlock ' : '') + money(it.price);
    style = 'disabled';
    hit = { id: armId, press: 'none', disabled: true };
  } else if (isArmed(env, armId)) {
    label = seed ? 'Unlock now' : 'Buy now';
    style = 'accent';
    hit = {
      id: armId,
      press: 'none',
      action: { kind: 'buy', itemId: it.id },
      run: () => {
        env.ui.confirm = null;
        env.toast(seed ? `${it.name} unlocked` : `${it.name} is yours`);
      },
    };
  } else {
    label = (seed ? 'Unlock ' : '') + money(it.price);
    style = 'primary';
    hit = {
      id: armId,
      press: 'none',
      run: () => {
        env.ui.confirm = { id: armId, at: env.anim.t };
        env.invalidate();
      },
    };
  }
  const fontSize = label.length > 11 ? 12.5 : 13.5;
  nodes.push({
    x: bx, y: by, w: bw, h: bh,
    hit,
    draw: (g, pressed) => {
      const s = seed ? g.ctx && env.anim.popScale(`bag:${seed}`, 0.12) : 1;
      g.ctx.save();
      g.ctx.translate(bx + bw / 2, by + bh / 2);
      g.ctx.scale(s, s);
      g.ctx.translate(-(bx + bw / 2), -(by + bh / 2));
      button(g, label, bx, by, bw, bh, style, { pressed, font: tf(800, fontSize), icon: style === 'done' ? 'check' : style === 'disabled' && it.lockedReason ? 'lock' : undefined });
      g.ctx.restore();
    },
  });
}
