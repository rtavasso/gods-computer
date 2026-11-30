// Strata's rules: the game loop inside `simulate`, and every action. The
// contract wrapper is sim.ts; numbers are in docs/universes/strata.md.
import { Decimal } from '../../core/bignum.ts';
import type { ActResult, UniverseContext } from '../../core/universe.ts';
import {
  BODY_H,
  CRAWLER_BITE,
  CRAWLER_BITE_EVERY,
  CRAWLER_BITE_RANGE,
  CRAWLER_BURN,
  CRAWLER_BURN_LIGHT,
  CRAWLER_GIVE_UP,
  CRAWLER_CAP,
  CRAWLER_DESPAWN,
  MAX_HP,
  REGEN_AFTER,
  REGEN_EVERY,
  REPATH,
  SPAWN_NIGHT,
  SPAWN_UNDERGROUND,
  bodyHits,
  buried,
  cellOf,
  daylightAt,
  findPath,
  isNight,
  lightAt,
  stepBody,
  stepCrawler,
  trySpawn,
} from './entities.sim.ts';
import { entropyKey } from './gen.sim.ts';
import { nextFloat } from '../../core/rng.ts';
import {
  addItem,
  countItem,
  emptyInv,
  newPlayer,
  roomFor,
  takeItem,
  type Furnace,
  type Inv,
  type Stack,
  type StrataState,
} from './state.sim.ts';
import {
  BENCH_RANGE,
  FPS,
  H,
  HAND,
  HARDNESS_TRIPLES_EVERY,
  ITEMS,
  SMELT_SECONDS,
  SURFACE_Y,
  T,
  W,
  recipeById,
  tileDef,
} from './tiles.sim.ts';
import {
  baseWorld,
  columnTop,
  decodeEdits,
  decodeIndices,
  flushLight,
  fullLight,
  countRooms,
  isSolid,
  makeWorld,
  gravityRegime,
  setTile,
  supported,
  tickWorld,
  touched,
  wakeScan,
  type World,
} from './world.sim.ts';
import type { StrataAction } from './actions.sim.ts';

/** Days per real second at a DAY_LENGTH (minutes) and TIME. */
export function daySpeed(ctx: Pick<UniverseContext, 'constants' | 'shared'>): number {
  const minutes = ctx.constants.DAY_LENGTH ?? 10;
  return 2 ** (ctx.shared.TIME ?? 0) / (Math.max(1, minutes) * 60);
}
export function gravityOf(ctx: Pick<UniverseContext, 'shared'>): number {
  const g = ctx.shared.GRAVITY ?? 1;
  return Number.isFinite(g) ? g : 1;
}
export function reachOf(ctx: Pick<UniverseContext, 'constants'>): number {
  return ctx.constants.REACH ?? 4;
}
export function miningSpeedOf(ctx: Pick<UniverseContext, 'constants'>): number {
  return ctx.constants.MINING_SPEED ?? 1;
}
/** Crawlers bite from this far: REACH past 8 lends them reach too. */
export function biteRange(ctx: Pick<UniverseContext, 'constants'>): number {
  return Math.max(CRAWLER_BITE_RANGE, reachOf(ctx) - 8);
}

// ---------------------------------------------------------------- the world

/** Build the live world if it isn't there yet (generating it the first time). */
export function ensureWorld(s: StrataState, ctx: Pick<UniverseContext, 'shared'>): World {
  if (s.world) return s.world;
  const fresh = s.ekey === null;
  if (fresh) s.ekey = entropyKey(ctx.shared.ENTROPY ?? 0.3);
  const base = baseWorld(s.seed, s.ekey!);
  const w = makeWorld(base);
  const edits = s.pendingEdits ? decodeEdits(s.pendingEdits) : [];
  for (const [i, t] of edits) w.tiles[i] = t;
  if (edits.length) {
    for (let x = 0; x < W; x++) w.skyTop[x] = columnTop(w.tiles, x);
    fullLight(w.tiles, w.skyTop, w.sky, w.blk);
  }
  if (s.pendingActive) for (const i of decodeIndices(s.pendingActive)) w.active.add(i);
  w.regime = s.pendingRegime;
  s.pendingEdits = '';
  s.pendingActive = '';
  s.world = w;
  if (fresh || !s.spawn) {
    s.spawn = { x: base.terrain.spawnX + 0.5, y: base.terrain.spawnY };
    if (fresh) {
      s.player = newPlayer(s.spawn.x, s.spawn.y);
      s.player.ground = true;
    }
  }
  return w;
}

export function surfaceAt(w: World, x: number): number {
  return w.base.terrain.surface[Math.max(0, Math.min(W - 1, Math.floor(x)))]!;
}

// ---------------------------------------------------------------- tools

export function bestPick(inv: Inv): { tier: number; speed: number; id: string | null } {
  let best = { tier: HAND.tier, speed: HAND.speed, id: null as string | null };
  for (const st of inv) {
    const p = st && ITEMS[st.id]?.pick;
    if (p && (p.tier > best.tier || (p.tier === best.tier && p.speed > best.speed))) best = { ...p, id: st.id };
  }
  return best;
}

export function bestSword(inv: Inv): number {
  let dmg = HAND.damage;
  for (const st of inv) {
    const sw = st && ITEMS[st.id]?.sword;
    if (sw && sw.damage > dmg) dmg = sw.damage;
  }
  return dmg;
}

/** Seconds to mine tile `i` with what the player carries, or Infinity. */
export function mineTime(s: StrataState, w: World, i: number, ctx: Pick<UniverseContext, 'constants'>): number {
  const t = w.tiles[i]!;
  const d = tileDef(t);
  if (t === T.AIR || !Number.isFinite(d.hardness)) return Infinity;
  const pick = bestPick(s.inv);
  if (d.tier > pick.tier) return Infinity;
  const y = Math.floor(i / W);
  const depth = 3 ** (Math.max(0, y - SURFACE_Y) / HARDNESS_TRIPLES_EVERY);
  return Math.max(1 / FPS, (d.hardness * depth) / (pick.speed * miningSpeedOf(ctx)));
}

/** Player's middle. */
export function bodyMid(s: StrataState): [number, number] {
  return [s.player.x, s.player.y - BODY_H / 2];
}

export function inReach(s: StrataState, tx: number, ty: number, reach: number): boolean {
  const [mx, my] = bodyMid(s);
  return Math.hypot(tx + 0.5 - mx, ty + 0.5 - my) <= reach + 1e-9;
}

// ---------------------------------------------------------------- events

export function event(s: StrataState, text: string): void {
  s.events.push({ frame: s.frames, text });
  if (s.events.length > 8) s.events.splice(0, s.events.length - 8);
}

function hurt(s: StrataState, n: number): void {
  if (n <= 0) return;
  s.player.hp -= n;
  s.player.hurtT = 0;
  s.player.regenT = 0;
}

/** Most bags lying around; past this, the oldest are merged into the newest. */
export const BAG_CAP = 64;

function dropBag(s: StrataState, x: number, y: number, items: Stack[]): void {
  const list = items.filter((it) => it.n > 0 && ITEMS[it.id]);
  if (!list.length) return;
  // Things dropped in the same spot share a bag.
  let bag = s.bags.find((b) => Math.abs(b.x - x) <= 1.5 && Math.abs(b.y - y) <= 1.5);
  if (!bag) {
    bag = { id: s.nextId++, x, y, items: [] };
    s.bags.push(bag);
  }
  for (const it of list) {
    const same = bag.items.find((b) => b.id === it.id);
    if (same) same.n += it.n;
    else bag.items.push({ ...it });
  }
  if (s.bags.length > BAG_CAP) s.bags.splice(0, s.bags.length - BAG_CAP);
}

/** Give the player items, dropping what doesn't fit in a bag at their feet. */
export function give(s: StrataState, id: string, n: number): void {
  const left = addItem(s.inv, id, n);
  if (left > 0) dropBag(s, s.player.x, s.player.y - 0.5, [{ id, n: left }]);
}

// ---------------------------------------------------------------- furnaces

/** What a furnace turns `id` into, if anything. */
export function smeltsInto(id: string): string | null {
  return ITEMS[id]?.smelt ?? null;
}

/**
 * Run a furnace for `work` seconds of smelting (real seconds × 2^TIME).
 * Exact, so one long step equals many short ones. Returns items smelted.
 */
export function workFurnace(f: Furnace, work: number): number {
  let t = work;
  let made = 0;
  while (t > 1e-12) {
    if (!f.cooking) {
      const into = f.input ? smeltsInto(f.input.id) : null;
      if (!f.input || !into) break;
      if (f.out && (f.out.id !== into || f.out.n >= (ITEMS[into]?.stack ?? 99))) break;
      if (f.credits <= 0) {
        const fuel = f.fuel ? (ITEMS[f.fuel.id]?.fuel ?? 0) : 0;
        if (!f.fuel || fuel <= 0) break;
        f.fuel.n -= 1;
        if (f.fuel.n <= 0) f.fuel = null;
        f.credits += fuel;
      }
      f.credits -= 1;
      f.cooking = true;
      f.p = 0;
    }
    const need = SMELT_SECONDS - f.p;
    if (t >= need - 1e-9) {
      t -= need;
      f.p = 0;
      f.cooking = false;
      const into = smeltsInto(f.input!.id)!;
      f.input!.n -= 1;
      if (f.input!.n <= 0) f.input = null;
      if (f.out) f.out.n += 1;
      else f.out = { id: into, n: 1 };
      made++;
    } else {
      f.p += t;
      t = 0;
    }
  }
  return made;
}

/** Can this furnace smelt right now? */
export function furnaceLit(f: Furnace): boolean {
  if (f.cooking) return true;
  const into = f.input ? smeltsInto(f.input.id) : null;
  if (!into) return false;
  if (f.out && (f.out.id !== into || f.out.n >= 99)) return false;
  return f.credits > 0 || (!!f.fuel && (ITEMS[f.fuel.id]?.fuel ?? 0) > 0);
}

function noteCrafted(s: StrataState, id: string): void {
  if (!s.crafted.includes(id)) s.crafted.push(id);
}

function runFurnaces(s: StrataState, work: number): number {
  let made = 0;
  for (const f of s.furnaces) {
    const out = f.out?.id ?? (f.input ? smeltsInto(f.input.id) : null);
    const n = workFurnace(f, work);
    if (n > 0 && out) {
      made += n;
      noteCrafted(s, f.out?.id ?? out);
    }
  }
  s.counts.smelted += made;
  return made;
}

// ---------------------------------------------------------------- breaking tiles

function removeFurniture(s: StrataState, i: number, x: number, y: number): void {
  const fi = s.furnaces.findIndex((f) => f.at === i);
  if (fi >= 0) {
    const f = s.furnaces[fi]!;
    dropBag(s, x, y, [f.input, f.fuel, f.out].filter((v): v is Stack => !!v));
    s.furnaces.splice(fi, 1);
  }
  const ci = s.chests.findIndex((c) => c.at === i);
  if (ci >= 0) {
    dropBag(s, x, y, s.chests[ci]!.items.filter((v): v is Stack => !!v));
    s.chests.splice(ci, 1);
  }
}

/** Drop what broke when its support went. */
function collectBroken(s: StrataState, w: World): void {
  if (!w.broken.length) return;
  const list = w.broken.splice(0);
  for (const b of list) {
    const x = (b.i % W) + 0.5;
    const y = Math.floor(b.i / W) + 0.9;
    removeFurniture(s, b.i, x, y);
    const drop = tileDef(b.tile).drop;
    if (drop) dropBag(s, x, y, [{ id: drop, n: 1 }]);
  }
}

/** The player broke tile `i`. Returns blocks moved. */
export function breakByPlayer(s: StrataState, w: World, i: number, gravity: number): number {
  const t = w.tiles[i]!;
  const x = i % W;
  let moved = 0;
  if (t === T.TRUNK) {
    // Fell the trunk above (and this one), and the crown around its top.
    let top = i;
    let logs = 0;
    for (let k = i; k >= 0 && w.tiles[k] === T.TRUNK; k -= W) {
      top = k;
      logs++;
    }
    for (let k = i; k >= top; k -= W) setTile(w, k, T.AIR, gravity);
    const ty = Math.floor(top / W);
    for (let dy = -3; dy <= 2; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const xx = x + dx;
        const yy = ty + dy;
        if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
        const k = yy * W + xx;
        if (w.tiles[k] !== T.LEAVES) continue;
        // Keep leaves that belong to another tree.
        let other = false;
        for (let ox = -3; ox <= 3 && !other; ox++) for (let oy = -2; oy <= 3 && !other; oy++) {
          const ax = xx + ox;
          const ay = yy + oy;
          if (ax >= 0 && ax < W && ay >= 0 && ay < H && w.tiles[ay * W + ax] === T.TRUNK) other = true;
        }
        if (!other) setTile(w, k, T.AIR, gravity);
      }
    }
    give(s, 'log', logs);
    moved += logs;
  } else if (t === T.DOOR || t === T.DOOR_TOP) {
    const bottom = t === T.DOOR ? i : i + W;
    w.tiles[bottom - W] = T.AIR;
    w.tiles[bottom] = T.AIR;
    touched(w, bottom - W, gravity);
    touched(w, bottom, gravity);
    give(s, 'door', 1);
    moved += 1;
  } else {
    const drop = tileDef(t).drop;
    removeFurniture(s, i, x + 0.5, Math.floor(i / W) + 0.9);
    setTile(w, i, T.AIR, gravity);
    if (drop) give(s, drop, 1);
    moved += 1;
  }
  collectBroken(s, w);
  s.counts.mined += moved;
  return moved;
}

// ---------------------------------------------------------------- one fine frame

/** Output (blocks moved) from one fine frame while open. */
function frame(s: StrataState, w: World, ctx: UniverseContext, dt: number): number {
  const gravity = gravityOf(ctx);
  const p = s.player;
  let moved = 0;
  s.frames++;
  flushLight(w);

  // Body.
  const body = stepBody(w, p, s.input, dt, gravity);
  hurt(s, body.fall);
  if (buried(w.tiles, p)) {
    p.buriedT += dt;
    while (p.buriedT >= 0.5) {
      p.buriedT -= 0.5;
      hurt(s, 1);
    }
  } else p.buriedT = 0;
  p.hurtT += dt;
  if (p.hurtT >= REGEN_AFTER && p.hp < MAX_HP) {
    p.regenT += dt;
    while (p.regenT >= REGEN_EVERY && p.hp < MAX_HP) {
      p.regenT -= REGEN_EVERY;
      p.hp += 1;
    }
  }
  p.attackCd = Math.max(0, p.attackCd - dt);

  // Mining.
  const reach = reachOf(ctx);
  const a = s.aim;
  if (a && a.mining && a.x >= 0 && a.x < W && a.y >= 0 && a.y < H && inReach(s, a.x, a.y, reach)) {
    const i = a.y * W + a.x;
    const time = mineTime(s, w, i, ctx);
    if (Number.isFinite(time)) {
      if (!s.mine || s.mine.i !== i) s.mine = { i, p: 0 };
      s.mine.p += dt / time;
      if (s.mine.p >= 1 - 1e-9) {
        moved += breakByPlayer(s, w, i, gravity);
        s.mine = null;
      }
    } else s.mine = null;
  } else s.mine = null;

  // Bags.
  for (let k = s.bags.length - 1; k >= 0; k--) {
    const b = s.bags[k]!;
    if (Math.abs(b.x - p.x) > 0.9 || b.y < p.y - BODY_H - 0.5 || b.y > p.y + 0.6) continue;
    for (const it of b.items) it.n = addItem(s.inv, it.id, it.n);
    b.items = b.items.filter((it) => it.n > 0);
    if (!b.items.length) s.bags.splice(k, 1);
  }

  // Crawlers.
  const daylight = daylightAt(s.clock);
  const [mx, my] = bodyMid(s);
  s.spawnT += dt;
  if (s.spawnT >= 1) {
    s.spawnT -= 1;
    const underground = p.y > surfaceAt(w, p.x) + 15;
    const chance = isNight(s.clock) ? SPAWN_NIGHT : underground ? SPAWN_UNDERGROUND : 0;
    if (s.crawlers.length < CRAWLER_CAP && chance > 0 && nextFloat(ctx.rng) < chance) {
      // At night above ground they come over the land; otherwise out of caves.
      const c = trySpawn(w, ctx.rng, mx, my, daylight, s.nextId, underground ? null : (x) => surfaceAt(w, x) - 16);
      if (c) {
        s.nextId++;
        s.crawlers.push(c);
      }
    }
  }
  const bite = biteRange(ctx);
  const goal = cellOf(p.x, p.y - 0.5);
  for (let k = s.crawlers.length - 1; k >= 0; k--) {
    const c = s.crawlers[k]!;
    c.cd = Math.max(0, c.cd - dt);
    c.repath -= dt;
    if (c.repath <= 0) {
      c.repath += REPATH;
      c.path = findPath(w, cellOf(c.x, c.y), goal, daylight);
    }
    stepCrawler(w, c, dt);
    c.stuck = c.path.length ? 0 : c.stuck + dt;
    if (lightAt(w, cellOf(c.x, c.y), daylight) >= CRAWLER_BURN_LIGHT) c.hp -= CRAWLER_BURN * dt;
    const d = Math.hypot(c.x - mx, c.y - my);
    if (d <= bite + 0.5 && c.cd <= 0 && c.hp > 0) {
      c.cd = CRAWLER_BITE_EVERY;
      hurt(s, CRAWLER_BITE);
      p.vx += (p.x >= c.x ? 1 : -1) * 6;
      p.vy = Math.min(p.vy, -6);
      p.ground = false;
    }
    if (c.hp <= 0 || d > CRAWLER_DESPAWN || (c.stuck > CRAWLER_GIVE_UP && d > bite + 0.5)) s.crawlers.splice(k, 1);
  }

  // Death.
  if (p.hp <= 0) {
    const items = s.inv.filter((v): v is Stack => !!v);
    dropBag(s, p.x, p.y - 0.5, items);
    s.inv = emptyInv();
    s.counts.deaths++;
    const sp = s.spawn ?? { x: 200.5, y: 60 };
    s.player = newPlayer(sp.x, sp.y);
    // Wake above ground if the spawn got built over.
    while (s.player.y > 2 && bodyHits(w.tiles, s.player.x, s.player.y)) s.player.y -= 1;
    s.mine = null;
    s.crawlers = [];
    event(s, 'You died. Your things are in a bag where you fell.');
  }

  // Loose tiles near the player wake once a second (after a change of GRAVITY, say).
  if (s.frames % FPS === 0) {
    const tx = Math.floor(p.x);
    const ty = Math.floor(p.y);
    wakeScan(w, gravity, { x0: tx - 40, x1: tx + 40, y0: ty - 25, y1: ty + 25 });
  }
  // Rooms, every 2 s if anything changed.
  if (s.frames % (2 * FPS) === 0 && w.roomsDirty) {
    w.roomsDirty = false;
    s.rooms = countRooms(w.tiles);
  }
  return moved;
}

/** Run world ticks (falling) for `n` ticks. Returns blocks moved by falling (not counted as output). */
function worldTicks(s: StrataState, w: World, n: number, gravity: number): void {
  for (let k = 0; k < n; k++) {
    s.wtick++;
    tickWorld(w, gravity, s.wtick);
    collectBroken(s, w);
  }
}

/** Advance the universe by dt seconds. Returns blocks moved (output). */
export function advanceStrata(s: StrataState, dt: number, ctx: UniverseContext): number {
  if (!(dt > 0)) return 0;
  const gravity = gravityOf(ctx);
  const open = ctx.focused && dt <= 0.5 + 1e-9;
  let out = 0;
  s.clock += dt * daySpeed(ctx);
  out += runFurnaces(s, dt * 2 ** (ctx.shared.TIME ?? 0));
  if (open) {
    const w = ensureWorld(s, ctx);
    s.facc += dt * FPS;
    const n = Math.floor(s.facc + 1e-7);
    s.facc = Math.max(0, s.facc - n);
    const fdt = 1 / FPS;
    for (let k = 0; k < n; k++) {
      out += frame(s, w, ctx, fdt);
      s.wacc += 1 / 3;
      const ticks = Math.floor(s.wacc + 1e-7);
      if (ticks > 0) {
        s.wacc = Math.max(0, s.wacc - ticks);
        worldTicks(s, w, ticks, gravity);
      }
    }
    s.rate += (out / dt - s.rate) * Math.min(1, dt / 4);
  } else {
    s.wacc += dt * 20;
    const ticks = Math.floor(s.wacc + 1e-7);
    s.wacc = Math.max(0, s.wacc - ticks);
    if (ticks > 0) {
      const needed = s.world !== null || s.pendingActive !== '';
      if (needed) {
        const w = ensureWorld(s, ctx);
        let k = 0;
        for (; k < ticks; k++) {
          const regimeChange = w.regime !== gravityRegime(gravity);
          if (!w.active.size && !regimeChange) break;
          s.wtick++;
          tickWorld(w, gravity, s.wtick);
          collectBroken(s, w);
        }
        s.wtick += ticks - k;
      } else s.wtick += ticks;
    }
  }
  return out;
}

// ---------------------------------------------------------------- actions

function ok(output = 0): ActResult {
  return output > 0 ? { ok: true, output: new Decimal(output) } : { ok: true };
}
function no(reason: string): ActResult {
  return { ok: false, reason };
}

export function benchNear(s: StrataState, w: World): boolean {
  const [mx, my] = bodyMid(s);
  const r = Math.ceil(BENCH_RANGE);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const tx = Math.floor(mx) + dx;
      const ty = Math.floor(my) + dy;
      if (tx < 0 || tx >= W || ty < 0 || ty >= H) continue;
      if (w.tiles[ty * W + tx] !== T.BENCH) continue;
      if (Math.hypot(tx + 0.5 - mx, ty + 0.5 - my) <= BENCH_RANGE) return true;
    }
  }
  return false;
}

/** How many of a recipe the player could make now (ignoring stations). */
export function craftable(s: StrataState, recipeId: string): number {
  const r = recipeById(recipeId);
  if (!r) return 0;
  let n = Infinity;
  for (const [id, k] of r.needs) n = Math.min(n, Math.floor(countItem(s.inv, id) / k));
  return Number.isFinite(n) ? n : 0;
}

function placeTile(s: StrataState, w: World, tx: number, ty: number, ctx: UniverseContext): ActResult {
  const stack = s.inv[s.sel];
  if (!stack) return no('nothing selected');
  const item = ITEMS[stack.id];
  if (!item || item.place === undefined) return no('that can’t be placed');
  if (tx < 0 || tx >= W || ty < 1 || ty >= H - 1) return no('out of the world');
  if (!inReach(s, tx, ty, reachOf(ctx))) return no('too far');
  const i = ty * W + tx;
  if (w.tiles[i] !== T.AIR) return no('something is there');
  const tile = item.place;
  const def = tileDef(tile);
  const isDoor = tile === T.DOOR;
  if (isDoor && w.tiles[i - W] !== T.AIR) return no('a door needs two tiles of space');
  // Needs something next to it to build onto.
  const x = tx;
  const near = [i - W, i + W, x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1].some((n) => n >= 0 && w.tiles[n] !== T.AIR);
  if (!near) return no('nothing to build onto');
  if (def.solid || isDoor) {
    const p = s.player;
    const x0 = p.x - 0.35;
    const x1 = p.x + 0.35;
    const y0 = p.y - BODY_H;
    const y1 = p.y;
    const top = isDoor ? ty - 1 : ty;
    if (def.solid && tx < x1 && tx + 1 > x0 && top < y1 && ty + 1 > y0) return no('you’re standing there');
    for (const c of s.crawlers) if (def.solid && Math.floor(c.x) === tx && Math.floor(c.y) === ty) return no('a crawler is there');
  }
  const gravity = gravityOf(ctx);
  if (isDoor) {
    w.tiles[i] = T.DOOR;
    w.tiles[i - W] = T.DOOR_TOP;
    if (!supported(w.tiles, i)) {
      w.tiles[i] = T.AIR;
      w.tiles[i - W] = T.AIR;
      return no('a door needs ground under it');
    }
    touched(w, i, gravity);
    touched(w, i - W, gravity);
  } else {
    w.tiles[i] = tile;
    const held = supported(w.tiles, i);
    w.tiles[i] = T.AIR;
    if (!held) return no(def.support === 'below' ? 'it needs ground under it' : 'it needs a wall or floor beside it');
    setTile(w, i, tile, gravity);
  }
  if (tile === T.FURNACE) s.furnaces.push({ at: i, input: null, fuel: null, out: null, p: 0, credits: 0, cooking: false });
  if (tile === T.CHEST) s.chests.push({ at: i, items: emptyInv(20) });
  stack.n -= 1;
  if (stack.n <= 0) s.inv[s.sel] = null;
  collectBroken(s, w);
  s.counts.placed++;
  return ok(1);
}

export function act(s: StrataState, a: StrataAction, ctx: UniverseContext): ActResult {
  switch (a.type) {
    case 'input': {
      if (a.jump && !s.input.jump) s.player.jumpBuf = 0.1;
      s.input = { left: a.left, right: a.right, jump: a.jump, down: a.down };
      return ok();
    }
    case 'aim': {
      s.aim = a.x === null || a.y === null ? null : { x: a.x, y: a.y, mining: a.mining };
      if (!s.aim?.mining) s.mine = null;
      return ok();
    }
    case 'select': {
      s.sel = a.slot;
      return ok();
    }
    case 'swap': {
      const t = s.inv[a.a] ?? null;
      s.inv[a.a] = s.inv[a.b] ?? null;
      s.inv[a.b] = t;
      return ok();
    }
    case 'close': {
      s.ui = { panel: null, at: -1 };
      return ok();
    }
    default:
      break;
  }
  const w = ensureWorld(s, ctx);
  const reach = reachOf(ctx);
  switch (a.type) {
    case 'place':
      return placeTile(s, w, a.x, a.y, ctx);
    case 'attack': {
      const c = s.crawlers.find((k) => k.id === a.id);
      if (!c) return no('nothing there');
      const [mx, my] = bodyMid(s);
      if (Math.hypot(c.x - mx, c.y - my) > reach + 0.5) return no('too far');
      if (s.player.attackCd > 0) return no('still swinging');
      s.player.attackCd = 0.4;
      c.hp -= bestSword(s.inv);
      c.path = [];
      c.repath = 0.3;
      const d = Math.hypot(c.x - mx, c.y - my) || 1;
      const kx = c.x + ((c.x - mx) / d) * 0.8;
      const ky = c.y + ((c.y - my) / d) * 0.8;
      const ki = cellOf(kx, ky);
      if (!tileDef(w.tiles[ki]!).solid) {
        c.x = kx;
        c.y = ky;
      }
      if (c.hp <= 0) {
        s.crawlers = s.crawlers.filter((k) => k !== c);
        s.counts.kills++;
        give(s, 'glow_dust', 1);
      }
      return ok();
    }
    case 'open': {
      if (a.panel === 'furnace' || a.panel === 'chest') {
        const list = a.panel === 'furnace' ? s.furnaces : s.chests;
        const at = a.at ?? -1;
        if (!list.some((f) => f.at === at)) return no('nothing there');
        if (!inReach(s, at % W, Math.floor(at / W), reach + 1)) return no('too far');
        s.ui = { panel: a.panel, at };
      } else s.ui = { panel: a.panel, at: -1 };
      return ok();
    }
    case 'craft': {
      const r = recipeById(a.recipe);
      if (!r) return no('no such recipe');
      if (r.station === 'bench' && !benchNear(s, w)) return no('you need a workbench nearby');
      const n = Math.min(a.n, craftable(s, r.id));
      if (n <= 0) return no('not enough materials');
      let made = 0;
      for (let k = 0; k < n; k++) {
        if (roomFor(s.inv, r.out) < r.n && made > 0) break;
        for (const [id, q] of r.needs) takeItem(s.inv, id, q);
        give(s, r.out, r.n);
        made++;
      }
      noteCrafted(s, r.out);
      return ok();
    }
    case 'furnace': {
      const f = s.furnaces.find((k) => k.at === a.at);
      if (!f) return no('no furnace there');
      if (!inReach(s, a.at % W, Math.floor(a.at / W), reach + 1)) return no('too far');
      if (a.op === 'take') {
        for (const key of ['out', 'input', 'fuel'] as const) {
          if (a.what !== undefined && a.what !== key) continue;
          const st = f[key];
          if (!st) continue;
          const left = addItem(s.inv, st.id, st.n);
          f[key] = left > 0 ? { id: st.id, n: left } : null;
        }
        return ok();
      }
      const st = s.inv[a.slot ?? -1];
      if (!st) return no('nothing in that slot');
      const key = a.op === 'fuel' ? 'fuel' : 'input';
      const item = ITEMS[st.id];
      if (key === 'fuel' && !item?.fuel) return no('that doesn’t burn');
      if (key === 'input' && !item?.smelt) return no('that doesn’t smelt');
      const cur = f[key];
      if (cur && cur.id !== st.id) return no('take the other one out first');
      const n = Math.min(a.n ?? st.n, st.n, 99 - (cur?.n ?? 0));
      if (n <= 0) return no('the furnace is full');
      st.n -= n;
      if (st.n <= 0) s.inv[a.slot!] = null;
      f[key] = { id: st.id, n: (cur?.n ?? 0) + n };
      return ok();
    }
    case 'chest': {
      const c = s.chests.find((k) => k.at === a.at);
      if (!c) return no('no chest there');
      if (!inReach(s, a.at % W, Math.floor(a.at / W), reach + 1)) return no('too far');
      if (a.op === 'put') {
        const st = s.inv[a.slot];
        if (!st) return no('nothing in that slot');
        const left = addItem(c.items, st.id, st.n);
        if (left === st.n) return no('the chest is full');
        if (left > 0) st.n = left;
        else s.inv[a.slot] = null;
      } else {
        const st = c.items[a.slot];
        if (!st) return no('nothing in that slot');
        const left = addItem(s.inv, st.id, st.n);
        if (left === st.n) return no('your pack is full');
        if (left > 0) st.n = left;
        else c.items[a.slot] = null;
      }
      return ok();
    }
    default:
      return no('unknown action');
  }
}

export { isSolid, wakeScan };
