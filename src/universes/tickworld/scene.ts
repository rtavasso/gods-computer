// The world, drawn: the ground picture in one call, then everything that
// stands on it sorted back to front, with people and monsters moving
// smoothly between ticks. It also answers "what is under this point?" from
// the same pictures, so clicks land on what you see.
import { ATTACK_TICKS, ITEMS, MONSTERS, RESOURCES, SWING_TICKS } from './data.sim.ts';
import { bestTool, fogLifted, skillLevel, type TwState } from './rules.sim.ts';
import { NPCS, OBJECTS, height, inBounds } from './world.sim.ts';
import { drawHeight, ground, groundPicture, occluder, TH, TW } from './terrain.ts';
import { fireSprite, hover, mobSprite, objectSprite, personSprite, tileMark, LOOKS, type Gear, type MobPose, type Pose } from './sprites.ts';
import { pileSprite } from './icons.ts';
import { count, textImage } from './font.ts';
import { PAL, Pix, c32, sprite, type Ctx2D, type PalKey, type Sprite } from './px.ts';

export type Pick =
  | { k: 'obj'; o: number }
  | { k: 'npc'; n: number }
  | { k: 'mob'; m: number }
  | { k: 'pile'; x: number; y: number; id: string }
  | { k: 'fire'; x: number; y: number }
  | { k: 'tile'; x: number; y: number };

export const samePick = (a: Pick | null, b: Pick | null): boolean => {
  if (!a || !b || a.k !== b.k) return false;
  switch (a.k) {
    case 'obj':
      return a.o === (b as typeof a).o;
    case 'npc':
      return a.n === (b as typeof a).n;
    case 'mob':
      return a.m === (b as typeof a).m;
    default:
      return a.x === (b as typeof a).x && a.y === (b as typeof a).y;
  }
};

export interface Camera {
  /** Screen size in device pixels. */
  W: number;
  H: number;
  /** Device pixels per art pixel (a whole number, so pixels stay square). */
  z: number;
  /** World pixel at the screen's centre. */
  cx: number;
  cy: number;
}

export interface FrameInfo {
  /** Seconds a tick lasts. */
  tickLen: number;
  /** How far through the current tick we are, 0..1. */
  frac: number;
  /** Real seconds, for flicker and ripples. */
  now: number;
  hover: Pick | null;
  /** The last tile clicked, and when (real seconds). */
  marker: { x: number; y: number; at: number; act: boolean } | null;
  cap: number;
  /** Show the strike ring (the island's rhythm cue). */
  ring: boolean;
}

interface Item {
  d: number;
  tie: number;
  s: Sprite;
  wx: number;
  wy: number;
  pick: Pick | null;
  key: string | null;
}
interface Placed {
  s: Sprite;
  x: number;
  y: number;
  pick: Pick;
}

interface Track {
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  at: number;
  /** Last step's direction. */
  dx: number;
  dy: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// ---------------------------------------------------------------- small pictures of the scene's own

const extra = new Map<string, Sprite>();
function own(key: string, draw: () => { p: Pix; ax: number; ay: number }): Sprite {
  let s = extra.get(key);
  if (!s) {
    const d = draw();
    s = sprite(d.p, d.ax, d.ay);
    extra.set(key, s);
  }
  return s;
}

/**
 * The strike ring round your feet: one arc for each tick of a swing. The arcs
 * fill as the swing winds up; the gold one is the beat to strike on.
 */
function ringSprite(lit: number, sweet: boolean, ok: 0 | 1 | 2): Sprite {
  return own(`ring:${lit}:${sweet ? 1 : 0}:${ok}`, () => {
    const p = new Pix(40, 20);
    const cx = 20;
    const cy = 10;
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 40; x++) {
        const u = (x + 0.5 - cx) / 17;
        const v = (y + 0.5 - cy) / 8;
        const r = Math.sqrt(u * u + v * v);
        if (r < 0.82 || r > 1.08) continue;
        // Arcs go clockwise from the back of the ring; small gaps between them.
        const a = (Math.atan2(v, u) + Math.PI * 1.5) % (Math.PI * 2);
        const seg = Math.floor((a / (Math.PI * 2)) * SWING_TICKS);
        const inSeg = (a / (Math.PI * 2)) * SWING_TICKS - seg;
        if (inSeg < 0.06 || inSeg > 0.94) continue;
        const edge = r > 1.0 || r < 0.88;
        let c: PalKey;
        if (ok === 1) c = edge ? 'gold1' : 'gold0';
        else if (ok === 2) c = edge ? 'blood1' : 'blood0';
        else if (seg === SWING_TICKS - 2 && sweet) c = edge ? 'gold1' : 'gold0';
        else if (seg < lit) c = edge ? 'glass2' : 'glass0';
        else c = edge ? 'ink2' : 'slate0';
        p.set(x, y, c32(PAL[c], seg < lit || ok || (sweet && seg === SWING_TICKS - 2) ? 255 : 150));
      }
    }
    return { p, ax: cx, ay: cy };
  });
}

/** A hit splat: a red blot with the damage on it, or a slate one for a miss. */
function splatSprite(dmg: number, on: 'you' | 'mob'): Sprite {
  return own(`splat:${dmg}:${on}`, () => {
    const label = String(dmg);
    const tw = label.length * 6 + 2;
    const w = Math.max(14, tw + 6);
    const p = new Pix(w + 2, 14);
    const c = dmg > 0 ? (on === 'you' ? 'blood0' : 'red0') : 'blue1';
    const c2 = dmg > 0 ? (on === 'you' ? 'blood1' : 'red1') : 'slate0';
    p.ellipse(w / 2 + 1, 7, w / 2, 6, (x, y, u, v) => c32(u + v > 0.5 ? c2 : c));
    // Splash points.
    p.set(1, 3, c32(c));
    p.set(w, 11, c32(c));
    p.set(w, 2, c32(c2));
    p.outline(c32('ink'));
    return { p, ax: Math.floor((w + 2) / 2), ay: 7 };
  });
}

/** A health bar over a fighter. */
function barSprite(frac: number): Sprite {
  const n = Math.max(0, Math.min(20, Math.round(frac * 20)));
  return own(`bar:${n}`, () => {
    const p = new Pix(22, 4);
    p.rect(0, 0, 22, 4, c32('ink'));
    p.rect(1, 1, 20, 2, c32('blood1'));
    p.rect(1, 1, n, 2, c32('grass1'));
    p.hline(1, Math.max(1, n), 1, c32(n > 0 ? 'grass0' : 'blood1'));
    return { p, ax: 11, ay: 2 };
  });
}

// ---------------------------------------------------------------- the scene

const SKIP = new Set(['flowers', 'driftwood']);
const HAFTED = new Set(['axe', 'pick']);

export class Scene {
  private tracks = new Map<string, Track>();
  private placed: Placed[] = [];
  private cam: Camera = { W: 1, H: 1, z: 1, cx: 0, cy: 0 };
  /** Where you are drawn this frame, in world pixels (the camera follows it). */
  you: [number, number] = [0, 0];

  private track(key: string, x: number, y: number, tick: number): Track {
    let t = this.tracks.get(key);
    if (!t) {
      t = { fx: x, fy: y, tx: x, ty: y, at: tick - 5, dx: 1, dy: 1 };
      this.tracks.set(key, t);
      return t;
    }
    if (t.tx !== x || t.ty !== y) {
      const far = Math.abs(x - t.tx) > 3 || Math.abs(y - t.ty) > 3 || tick - t.at > 6;
      t.fx = far ? x : t.tx;
      t.fy = far ? y : t.ty;
      t.dx = Math.sign(x - t.tx);
      t.dy = Math.sign(y - t.ty);
      t.tx = x;
      t.ty = y;
      t.at = tick;
    }
    return t;
  }

  /** Where a tracked thing is drawn now: world pixel, depth, and whether it is mid-step. */
  private place(t: Track, s: TwState, frac: number): { wx: number; wy: number; d: number; moving: boolean; tx: number; ty: number } {
    const moving = t.at === s.tick && (t.fx !== t.tx || t.fy !== t.ty);
    const f = moving ? frac : 1;
    const x = lerp(t.fx, t.tx, f);
    const y = lerp(t.fy, t.ty, f);
    const h = lerp(height(t.fx, t.fy), height(t.tx, t.ty), f);
    const [wx, wy] = ground(x, y, h);
    const d = Math.max(t.fx + t.fy, t.tx + t.ty) + 0.5;
    return { wx, wy, d, moving, tx: Math.round(x), ty: Math.round(y) };
  }

  /** The player's drawn position, worked out before the frame so the camera can follow it. */
  follow(s: TwState, frac: number): [number, number] {
    const t = this.track('you', s.p.x, s.p.y, s.tick);
    const at = this.place(t, s, frac);
    this.you = [at.wx, at.wy];
    return this.you;
  }

  draw(g: Ctx2D, s: TwState, cam: Camera, fi: FrameInfo): void {
    this.cam = cam;
    const { z, W, H } = cam;
    // Snap the camera to whole device pixels.
    const L = Math.round((cam.cx - W / (2 * z)) * z) / z;
    const T = Math.round((cam.cy - H / (2 * z)) * z) / z;
    const R = L + W / z;
    const B = T + H / z;
    const sx = (wx: number): number => Math.round((wx - L) * z);
    const sy = (wy: number): number => Math.round((wy - T) * z);
    g.imageSmoothingEnabled = false;

    // The sea beyond the painted margin, then the ground.
    const gr = groundPicture();
    g.fillStyle = PAL.sea0;
    g.fillRect(0, 0, W, H);
    count();
    const gx0 = Math.max(0, Math.floor(L + gr.ox));
    const gy0 = Math.max(0, Math.floor(T + gr.oy));
    const gx1 = Math.min(gr.w, Math.ceil(R + gr.ox) + 1);
    const gy1 = Math.min(gr.h, Math.ceil(B + gr.oy) + 1);
    if (gx1 > gx0 && gy1 > gy0) {
      g.drawImage(gr.cv as CanvasImageSource, gx0, gy0, gx1 - gx0, gy1 - gy0, sx(gx0 - gr.ox), sy(gy0 - gr.oy), (gx1 - gx0) * z, (gy1 - gy0) * z);
      count();
    }

    const blit = (sp: Sprite, wx: number, wy: number, alpha = 1): void => {
      const x = sx(wx - sp.ax);
      const y = sy(wy - sp.ay);
      if (x > W || y > H || x + sp.w * z < 0 || y + sp.h * z < 0) return;
      if (alpha < 1) g.globalAlpha = alpha;
      g.drawImage(sp.cv as CanvasImageSource, x, y, sp.w * z, sp.h * z);
      if (alpha < 1) g.globalAlpha = 1;
      count();
    };
    const onScreen = (sp: Sprite, wx: number, wy: number): boolean => wx - sp.ax < R && wx - sp.ax + sp.w > L && wy - sp.ay < B && wy - sp.ay + sp.h > T;

    const tickF = s.tick;
    const fast = Math.floor(fi.now * 7);
    const slow = Math.floor(fi.now * 3);
    const items: Item[] = [];
    const add = (d: number, tie: number, sp: Sprite, wx: number, wy: number, pick: Pick | null, key: string | null): void => {
      if (onScreen(sp, wx, wy)) items.push({ d, tie, s: sp, wx, wy, pick, key });
    };

    // Map objects.
    const lifted = fogLifted(s);
    const lit = s.quest >= 4;
    for (const o of OBJECTS) {
      if (SKIP.has(o.type) || (o.type === 'fog' && lifted)) continue;
      const [wx, wy] = ground(o.x, o.y, height(o.x, o.y));
      if (wx < L - 48 || wx > R + 48 || wy < T - 8 || wy > B + 80) continue;
      const alive = s.gone[o.i] === undefined;
      const frame = o.type.startsWith('spot') || o.type === 'lighthouse' ? tickF : o.type === 'fog' ? slow : fast;
      const { s: sp, key } = objectSprite(o.type, o.i, alive, frame, lit);
      add(o.x + o.y, 0, sp, wx, wy, { k: 'obj', o: o.i }, key);
    }
    // Fires and things on the ground.
    for (const f of s.fires) {
      const [wx, wy] = ground(f.x, f.y, height(f.x, f.y));
      add(f.x + f.y, 0.1, fireSprite(fast + f.x), wx, wy, { k: 'fire', x: f.x, y: f.y }, null);
    }
    for (const pl of s.piles) {
      const [wx, wy] = ground(pl.x, pl.y, height(pl.x, pl.y));
      add(pl.x + pl.y, 0.05, pileSprite(pl.id), wx, wy, { k: 'pile', x: pl.x, y: pl.y, id: pl.id }, null);
    }

    // You.
    const ty = this.track('you', s.p.x, s.p.y, s.tick);
    const me = this.place(ty, s, fi.frac);
    this.you = [me.wx, me.wy];
    const look = this.youLook(s, me.moving, ty, fi);
    const { s: ysp, key: ykey } = personSprite('you', look.pose, look.back, look.flip, look.gear);
    add(me.d, 0.5, ysp, me.wx, me.wy, null, ykey);
    const fighters: { wx: number; wy: number; top: number; hp: number; max: number }[] = [];
    const maxHp = skillLevel(s, 'hitpoints', fi.cap);
    if (s.p.task?.k === 'fight' || s.p.hp < maxHp) fighters.push({ wx: me.wx, wy: me.wy, top: 30, hp: s.p.hp, max: maxHp });

    // Islanders.
    for (const n of NPCS) {
      const [wx, wy] = ground(n.x, n.y, height(n.x, n.y));
      const dx = s.p.x - n.x;
      const dy = s.p.y - n.y;
      const near = Math.max(Math.abs(dx), Math.abs(dy)) <= 4;
      const sxd = near ? dx - dy : (n.i % 3) - 1;
      const syd = near ? dx + dy : 1;
      const look2 = LOOKS[n.id] ? n.id : 'you';
      const bob: Pose = (tickF + n.i * 3) % 9 === 0 ? 'hold' : 'idle';
      const { s: nsp, key } = personSprite(look2, bob, syd < 0, sxd < 0);
      add(n.x + n.y + 0.5, 0.4, nsp, wx, wy, { k: 'npc', n: n.i }, key);
    }

    // Monsters.
    const now = (tick: number): number => (s.tick - tick) * fi.tickLen + fi.frac * fi.tickLen;
    const recentHit = (on: 'you' | 'mob', x: number, y: number, within: number): boolean =>
      s.fx.some((e) => e.k === 'hit' && e.on === on && (on === 'you' || (e.x === x && e.y === y)) && now(e.tick) < within);
    s.mobs.forEach((m, i) => {
      if (m.dead > 0 || (m.type === 'wyrm' && !fogLifted(s))) {
        this.tracks.delete(`m${i}`);
        return;
      }
      const t = this.track(`m${i}`, m.x, m.y, s.tick);
      const at = this.place(t, s, fi.frac);
      let pose: MobPose = at.moving ? 'walk' : 'idle';
      const adjacent = Math.max(Math.abs(m.x - s.p.x), Math.abs(m.y - s.p.y)) <= (m.type === 'wyrm' ? 2 : 1);
      if (m.aggro && adjacent && recentHit('you', 0, 0, fi.tickLen * 0.7) && (s.p.task?.k !== 'fight' || s.p.task.m === i)) pose = 'attack';
      if (m.slam) pose = 'attack';
      if (recentHit('mob', m.x, m.y, fi.tickLen * 0.6)) pose = 'hurt';
      const fx2 = m.aggro ? s.p.x - m.x : t.dx;
      const fy2 = m.aggro ? s.p.y - m.y : t.dy;
      const flip = fx2 - fy2 < 0;
      const { s: msp, key } = mobSprite(m.type, pose, tickF + i, flip);
      add(at.d, 0.3, msp, at.wx, at.wy, { k: 'mob', m: i }, key);
      const def = MOBMAX[m.type] ?? 1;
      if (m.aggro || m.hp < def) fighters.push({ wx: at.wx, wy: at.wy, top: msp.ay + 2, hp: m.hp, max: def });
    });

    // Raised ground in front of anyone standing behind it (walls, cliff lips).
    const occ = new Set<number>();
    const behind = (ex: number, ey: number): void => {
      const eh = drawHeight(ex, ey);
      for (let d = 1; d <= 3; d++) {
        for (let o = -2; o <= 2; o++) {
          if ((o + d) % 2 !== 0) continue;
          const tx = ex + (d + o) / 2;
          const ty2 = ey + (d - o) / 2;
          if (!inBounds(tx, ty2)) continue;
          const dh = drawHeight(tx, ty2) - eh;
          if (dh < 1 || dh <= 2 * d - 3) continue;
          const id = ty2 * 64 + tx;
          if (occ.has(id)) continue;
          occ.add(id);
          const oc = occluder(tx, ty2);
          if (oc) add(tx + ty2, -0.5, oc.s, oc.wx, oc.wy, null, null);
        }
      }
    };
    behind(ty.fx, ty.fy);
    behind(ty.tx, ty.ty);
    s.mobs.forEach((m) => m.dead <= 0 && m.type !== 'wyrm' && behind(m.x, m.y));
    for (const n of NPCS) behind(n.x, n.y);

    // Marks on the ground, under everything that stands.
    if (fi.marker && fi.now - fi.marker.at < 0.7) {
      const mk = fi.marker;
      const [wx, wy] = ground(mk.x, mk.y, drawHeight(mk.x, mk.y));
      blit(tileMark(mk.act ? 'blood0' : 'gold0', false), wx, wy, 1 - (fi.now - mk.at) / 0.8);
    }
    for (const m of s.mobs) {
      if (!m.slam) continue;
      const blink = (Math.floor(fi.now * 6) & 1) === 0;
      for (const [ddx, ddy] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const x = m.slam.x + ddx;
        const y = m.slam.y + ddy;
        const [wx, wy] = ground(x, y, drawHeight(x, y));
        blit(tileMark('blood0', blink), wx, wy, 0.95);
      }
    }
    for (const e of s.fx) {
      if (e.k !== 'slam' || now(e.tick) > 0.8) continue;
      const a = 1 - now(e.tick) / 0.8;
      for (const [ddx, ddy] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const [wx, wy] = ground(e.x + ddx, e.y + ddy, drawHeight(e.x + ddx, e.y + ddy));
        blit(tileMark('foam', true), wx, wy - (1 - a) * 6, a);
      }
    }
    // The strike ring: under your feet while you work a tree, rock or pool.
    const task = s.p.task;
    if (fi.ring && task?.k === 'gather' && !me.moving && s.p.path.length === 0) {
      let last: (typeof s.fx)[number] | undefined;
      for (const e of s.fx) if (e.k === 'strike') last = e;
      const flash = last && last.k === 'strike' && now(last.tick) < fi.tickLen * 0.9 ? (last.ok ? 1 : 2) : 0;
      blit(ringSprite(task.c, task.c === SWING_TICKS - 2, flash as 0 | 1 | 2), me.wx, me.wy);
    }

    // Everything standing, back to front.
    items.sort((a, b) => a.d - b.d || a.tie - b.tie || a.wx - b.wx);
    this.placed = [];
    for (const it of items) {
      blit(it.s, it.wx, it.wy);
      if (it.pick) this.placed.push({ s: it.s, x: sx(it.wx - it.s.ax), y: sy(it.wy - it.s.ay), pick: it.pick });
      if (it.key && fi.hover && it.pick && samePick(fi.hover, it.pick)) {
        const hs = hover(it.key);
        if (hs) blit(hs, it.wx, it.wy);
      }
    }

    // Over heads: health bars and hit splats.
    for (const f of fighters) blit(barSprite(f.hp / Math.max(1, f.max)), f.wx, f.wy - f.top - 4);
    for (const e of s.fx) {
      if (e.k !== 'hit') continue;
      const age = now(e.tick);
      if (age > 1.1) continue;
      let wx: number;
      let wy: number;
      let top: number;
      if (e.on === 'you') {
        [wx, wy] = this.you;
        top = 16;
      } else {
        const t = [...this.tracks.entries()].find(([k, v]) => k.startsWith('m') && v.tx === e.x && v.ty === e.y)?.[1];
        const at = t ? this.place(t, s, fi.frac) : null;
        [wx, wy] = at ? [at.wx, at.wy] : ground(e.x, e.y, height(e.x, e.y));
        top = 14;
      }
      const rise = Math.min(1, age / 0.25) * 4 + age * 6;
      const a = age > 0.8 ? 1 - (age - 0.8) / 0.3 : 1;
      const sp = splatSprite(e.dmg, e.on);
      blit(sp, wx, wy - top - rise, a);
      const label = textImage(String(e.dmg), { c: 'paper0', outline: null, shadow: 'ink' });
      const lx = sx(wx) - Math.floor((label.width * z) / 2);
      const ly = sy(wy - top - rise) - Math.floor((label.height * z) / 2) + z;
      if (a < 1) g.globalAlpha = a;
      g.drawImage(label as CanvasImageSource, lx, ly, label.width * z, label.height * z);
      if (a < 1) g.globalAlpha = 1;
      count();
    }
  }

  /** How you look this frame: pose, facing and what's in your hands. */
  private youLook(s: TwState, moving: boolean, t: Track, fi: FrameInfo): { pose: Pose; back: boolean; flip: boolean; gear: Gear } {
    const gear: Gear = { head: s.eq.head, body: s.eq.body, shield: s.eq.shield, hand: s.eq.weapon };
    let fx = t.dx;
    let fy = t.dy;
    let pose: Pose = 'idle';
    const task = s.p.task;
    const face = (x: number, y: number): void => {
      if (x === s.p.x && y === s.p.y) return;
      fx = x - s.p.x;
      fy = y - s.p.y;
    };
    if (moving) pose = ((t.tx + t.ty) & 1) === 0 ? (fi.frac < 0.5 ? 'walk1' : 'idle') : fi.frac < 0.5 ? 'walk2' : 'idle';
    else if (task && s.p.path.length === 0) {
      switch (task.k) {
        case 'gather': {
          const o = OBJECTS[task.o]!;
          const res = RESOURCES[o.type];
          face(o.x, o.y);
          if (!res) break;
          const tool = bestTool(s, res.tool, false, fi.cap);
          gear.hand = tool?.id ?? null;
          if (HAFTED.has(res.tool)) pose = task.c === 0 ? (fi.frac < 0.55 ? 'strike' : 'idle') : task.c >= SWING_TICKS - 2 ? 'raise' : 'idle';
          else pose = 'hold';
          break;
        }
        case 'light':
          gear.hand = 'tinderbox';
          pose = 'kneel';
          break;
        case 'cook':
          gear.hand = null;
          pose = 'kneel';
          if (task.o >= 0) face(OBJECTS[task.o]!.x, OBJECTS[task.o]!.y);
          else face(task.fx, task.fy);
          break;
        case 'smelt': {
          const fur = OBJECTS.find((o) => o.type === 'furnace');
          if (fur) face(fur.x, fur.y);
          gear.hand = null;
          pose = 'hold';
          break;
        }
        case 'smith': {
          const an = OBJECTS.find((o) => o.type === 'anvil');
          if (an) face(an.x, an.y);
          gear.hand = 'hammer';
          pose = task.c % 2 === 0 ? (fi.frac < 0.5 ? 'strike' : 'idle') : 'raise';
          break;
        }
        case 'fight': {
          const m = s.mobs[task.m];
          if (m) face(m.x, m.y);
          pose = s.p.cd === ATTACK_TICKS ? (fi.frac < 0.6 ? 'strike' : 'idle') : s.p.cd === 1 ? 'raise' : 'idle';
          break;
        }
        case 'talk': {
          const n = NPCS[task.npc];
          if (n) face(n.x, n.y);
          break;
        }
        case 'open':
        case 'beacon': {
          const o = OBJECTS[task.o];
          if (o) face(o.x, o.y);
          break;
        }
        default:
          break;
      }
    } else if (s.dialog) {
      const n = NPCS[s.dialog.npc];
      if (n) face(n.x, n.y);
    }
    if (gear.hand && !ITEMS[gear.hand]) gear.hand = null;
    const sxd = fx - fy;
    const syd = fx + fy;
    return { pose, back: syd < 0, flip: sxd < 0 || (sxd === 0 && syd < 0), gear };
  }

  /** What's drawn at a device pixel (front first); `slop` widens the search for fingers. */
  pickAt(px: number, py: number, slop = 0): Pick | null {
    const z = this.cam.z;
    const offsets: [number, number][] = [[0, 0]];
    for (let r = 2; r <= slop; r += 2) {
      for (let a = 0; a < 8; a++) offsets.push([Math.round(Math.cos((a * Math.PI) / 4) * r), Math.round(Math.sin((a * Math.PI) / 4) * r)]);
    }
    for (const [ox, oy] of offsets) {
      for (let i = this.placed.length - 1; i >= 0; i--) {
        const p = this.placed[i]!;
        const lx = Math.floor((px - p.x) / z) + ox;
        const ly = Math.floor((py - p.y) / z) + oy;
        if (lx < 0 || ly < 0 || lx >= p.s.w || ly >= p.s.h) continue;
        if (p.s.mask[ly * p.s.w + lx]) return p.pick;
      }
    }
    const t = this.tileAt(px, py);
    return t ? { k: 'tile', x: t[0], y: t[1] } : null;
  }

  /** The tile whose top is under a device pixel (the front-most, where heights overlap). */
  tileAt(px: number, py: number): [number, number] | null {
    const { z, W, H, cx, cy } = this.cam;
    const wx = cx + (px - W / 2) / z;
    const wy = cy + (py - H / 2) / z;
    // Flat guess, then look south for raised tiles drawn higher up.
    const dif = wx / (TW / 2);
    const sum0 = (wy - TH / 2) / (TH / 2);
    let best: [number, number] | null = null;
    let bestSum = -Infinity;
    for (let sum = Math.floor(sum0) - 1; sum <= Math.ceil(sum0) + 12; sum++) {
      for (let d = Math.floor(dif) - 2; d <= Math.ceil(dif) + 2; d++) {
        if ((sum + d) % 2 !== 0) continue;
        const x = (sum + d) / 2;
        const y = (sum - d) / 2;
        if (!inBounds(x, y)) continue;
        const [gx, gy] = ground(x, y, drawHeight(x, y));
        const u = Math.abs(wx - gx) / (TW / 2) + Math.abs(wy - gy) / (TH / 2);
        if (u <= 1 && sum > bestSum) {
          best = [x, y];
          bestSum = sum;
        }
      }
    }
    return best;
  }

  /** Device pixel of a tile's centre (to put a menu or a label next to it). */
  screenOf(x: number, y: number, up = 0): [number, number] {
    const { z, W, H, cx, cy } = this.cam;
    const [wx, wy] = ground(x, y, drawHeight(x, y));
    return [(wx - cx) * z + W / 2, (wy - up - cy) * z + H / 2];
  }

  reset(): void {
    this.tracks.clear();
    this.placed = [];
  }
}

const MOBMAX: Record<string, number> = Object.fromEntries(Object.values(MONSTERS).map((m) => [m.type, m.hp]));
