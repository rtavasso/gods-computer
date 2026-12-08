// Profile: who you are on Avian (avatar, handle, followers, money), a grid of
// your posts, and the Lifelist of the twelve species.

import { SEED_IDS, SPECIES, speciesById } from '../species.ts';
import { PLAYER_AVATAR, bioFor, seedName } from './content.ts';
import { avatar, bar, brandBadge, chip, dot, fillRR, photo, rrectPath, starRow, text, type G } from './draw.ts';
import { compact, grouped, money, signed } from './format.ts';
import { lastNight } from './home.ts';
import { brandOf } from './sponsor.ts';
import { icon, type IconName } from './icons.ts';
import type { LifeEntry } from './model.ts';
import { C, PAD, RARITY_COLOR, df, tf } from './theme.ts';
import type { Env, Node, Screen } from './ui.ts';
import { tileSize } from './post.ts';

const X = 10;

const SEED_WORD: Record<string, string> = { millet: 'millet', sunflower: 'sunflower', nyjer: 'nyjer', mealworm: 'mealworms', golden: 'golden blend' };

export function lifeEntry(env: Env, speciesId: string): LifeEntry {
  return env.model.lifelist.find((e) => e.speciesId === speciesId) ?? { speciesId, seen: false, photographed: false, posted: false, bestStars: 0 };
}

export function buildProfile(env: Env): Screen {
  const nodes: Node[] = [];
  const m = env.model;
  const W = env.width;
  let y = 10;
  const hy = y;
  const bio = env.text.wrap(bioFor(m.handle), tf(500, 14), W - PAD * 2 - 8, 2);
  const headH = 150 + bio.length * 19;
  const life = m.lifelist;
  const lifers = life.filter((e) => e.posted).length;
  nodes.push({
    x: 0, y: hy, w: W, h: headH,
    draw: (g) => {
      const { ctx } = g;
      avatar(ctx, PLAYER_AVATAR, PAD + 4, hy + 6, 84, C.moss);
      const cols = [
        { v: compact(m.posts.length), l: 'Posts' },
        { v: compact(Math.round(env.anim.num('followers', m.followers))), l: 'Followers' },
        { v: `${lifers}/${SPECIES.length}`, l: 'Lifers' },
      ];
      const x0 = PAD + 104;
      const cw = (W - x0 - PAD) / 3;
      cols.forEach((c, i) => {
        const cx = x0 + cw * i + cw / 2;
        text(ctx, c.v, cx, hy + 46, df(800, 22), C.ink, 'center');
        text(ctx, c.l, cx, hy + 68, tf(600, 12.5), C.ink3, 'center');
      });
      const night = lastNight(env);
      if (night && night.followers > 0) {
        // Last night's gain, under Followers.
        const cx = x0 + cw * 1.5;
        const label = signed(night.followers);
        const cwid = env.text.width(label, tf(800, 10.5)) + 14 + 12;
        chip(g, label, cx - cwid / 2, hy + 76, { h: 20, bg: C.mossSoft, fg: C.up, font: tf(800, 10.5), padX: 7, icon: 'moon', iconFill: true });
      }
      text(ctx, m.displayName, PAD + 6, hy + 122, df(700, 22), C.ink);
      bio.forEach((l, i) => text(ctx, l, PAD + 6, hy + 145 + i * 19, tf(500, 14), C.ink2));
    },
  });
  y += headH;
  // Reach: followers against the bird people Avian thinks you can reach (step 6).
  if (m.reach && m.reach.tam > 0) y = reachRow(env, nodes, y, m.followers, m.reach.tam);
  // Chips: balance and seed in hand.
  const cy = y;
  nodes.push({
    x: 0, y: cy, w: W, h: 36,
    draw: (g) => {
      let cx = PAD + 4;
      cx += chip(g, money(m.money), cx, cy, { h: 30, bg: C.mossSoft, fg: C.mossDeep, icon: 'coin', font: tf(800, 13), padX: 11 }) + 8;
      cx += chip(g, `${seedName(m.seedInHand)} in hand`, cx, cy, { h: 30, bg: C.card, fg: C.ink2, icon: 'seed', iconFill: true, font: tf(700, 12.5), padX: 11, border: C.line }) + 8;
    },
  });
  y += 48;
  // Segmented control.
  const sy = y;
  const segW = W - X * 2;
  const seg = env.ui.profileSeg;
  nodes.push({
    x: X, y: sy, w: segW, h: 44,
    draw: (g) => {
      const { ctx } = g;
      fillRR(ctx, X, sy, segW, 44, 22, C.bgDeep);
      const half = segW / 2;
      const ax = seg === 'posts' ? X + 3 : X + half;
      ctx.save();
      ctx.shadowColor = C.shadow;
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      fillRR(ctx, ax, sy + 3, half - 3, 38, 19, C.card);
      ctx.restore();
      const segs: { id: 'posts' | 'lifelist'; label: string; ic: IconName }[] = [
        { id: 'posts', label: `Posts  ${m.posts.length}`, ic: 'grid' },
        { id: 'lifelist', label: `Lifelist  ${life.filter((e) => e.seen).length}/${SPECIES.length}`, ic: 'book' },
      ];
      segs.forEach((s, i) => {
        const on = s.id === seg;
        const font = tf(on ? 800 : 700, 13.5);
        const tw = env.text.width(s.label, font);
        const cx = X + half * i + half / 2;
        const sx = cx - (tw + 24) / 2;
        icon(ctx, s.ic, sx, sy + 13, 18, on ? C.ink : C.ink3, { fill: on, knock: C.card, weight: 2 });
        text(ctx, s.label, sx + 24, sy + 27, font, on ? C.ink : C.ink3);
      });
    },
  });
  nodes.push({ x: X, y: sy, w: segW / 2, h: 44, hit: { id: 'seg:posts', press: 'none', run: () => { env.ui.profileSeg = 'posts'; env.invalidate(); } } });
  nodes.push({ x: X + segW / 2, y: sy, w: segW / 2, h: 44, hit: { id: 'seg:lifelist', press: 'none', run: () => { env.ui.profileSeg = 'lifelist'; env.invalidate(); } } });
  y += 56;
  if (seg === 'posts') y = postsGrid(env, nodes, y);
  else y = lifelist(env, nodes, y);
  return { key: 'profile', height: y + 10, nodes, title: m.handle };
}

/** Past this share of the market, Avian says growth is slowing. */
export const REACH_SLOW = 0.8;

/** The dry line under the reach bar once most bird people around here already follow you (null below REACH_SLOW). */
export function reachLine(followers: number, tam: number): string | null {
  if (tam <= 0 || followers / tam < REACH_SLOW) return null;
  if (followers >= tam) return "You've reached every bird person around here. There are no more, yet.";
  return 'Growth is slowing. Most bird people around here already follow you.';
}

function reachRow(env: Env, nodes: Node[], y: number, followers: number, tam: number): number {
  const W = env.width;
  const x = PAD + 6;
  const w = W - x * 2;
  const share = Math.max(0, Math.min(1, followers / tam));
  const line = reachLine(followers, tam);
  const lines = line ? env.text.wrap(line, tf(500, 13), w, 2) : [];
  const h = 40 + lines.length * 17 + (lines.length ? 4 : 0);
  const y0 = y;
  nodes.push({
    x: 0, y: y0, w: W, h,
    draw: (g) => {
      const { ctx } = g;
      const font = tf(700, 13);
      const label = 'Reach';
      text(ctx, label, x, y0 + 14, tf(800, 12), C.ink3);
      const lw = env.text.width(label, tf(800, 12)) + 10;
      const value = `${grouped(Math.round(env.anim.num('followers', followers)))} of ${grouped(tam)} bird people`;
      text(ctx, env.text.ellipsize(value, font, w - lw), x + w, y0 + 14, font, C.ink2, 'right');
      const slow = share >= REACH_SLOW;
      bar(ctx, x, y0 + 23, w, 5, share, slow ? C.gold : C.moss, C.bgDeep);
      lines.forEach((l, i) => text(ctx, l, x, y0 + 48 + i * 17, tf(500, 13), C.ink2));
    },
  });
  return y + h + 6;
}

function postsGrid(env: Env, nodes: Node[], y: number): number {
  const posts = env.model.posts.slice().sort((a, b) => b.postedAt - a.postedAt);
  const W = env.width;
  if (posts.length === 0) {
    nodes.push({
      x: 0, y, w: W, h: 170,
      draw: (g) => {
        dot(g.ctx, W / 2, y + 50, 34, C.bgDeep);
        icon(g.ctx, 'photo', W / 2 - 17, y + 33, 34, C.ink3);
        text(g.ctx, 'No posts yet', W / 2, y + 118, df(700, 18), C.ink, 'center');
        text(g.ctx, 'Photos you share show up here.', W / 2, y + 142, tf(500, 13.5), C.ink2, 'center');
      },
    });
    return y + 180;
  }
  const ts = tileSize(W);
  posts.forEach((p, i) => {
    const tx = 10 + (i % 3) * (ts + 4);
    const ty = y + Math.floor(i / 3) * (ts + 4);
    nodes.push({
      x: tx, y: ty, w: ts, h: ts,
      hit: { id: `grid:${p.id}`, press: 'scale', run: () => env.push({ kind: 'post', postId: p.id }) },
      draw: (g) => {
        photo(g, p.photoId ? g.images.photo(p.photoId) : null, tx, ty, ts, ts, 10);
        const label = compact(Math.round(env.anim.num(`likes:${p.id}`, p.likes)));
        const lw = env.text.width(label, tf(800, 11.5)) + 26;
        fillRR(g.ctx, tx + 6, ty + ts - 26, lw, 20, 10, 'rgba(20,24,20,0.55)');
        icon(g.ctx, 'heart', tx + 10, ty + ts - 22.5, 13, '#fff', { fill: true, weight: 1 });
        text(g.ctx, label, tx + 26, ty + ts - 12, tf(800, 11.5), '#fff');
        if (p.sponsored) {
          // A paid post: the sponsor's badge in the corner.
          const b = brandOf(env.model, p.sponsored);
          dot(g.ctx, tx + ts - 17, ty + 17, 12, 'rgba(255,252,246,0.92)');
          brandBadge(g.ctx, b.motif, b.color, tx + ts - 26, ty + 8, 18);
        }
      },
    });
  });
  return y + Math.ceil(posts.length / 3) * (ts + 4) + 6;
}

function lifelist(env: Env, nodes: Node[], y: number): number {
  const W = env.width;
  const w = W - X * 2;
  const life = SPECIES.map((s) => lifeEntry(env, s.id));
  const seen = life.filter((e) => e.seen).length;
  const shot = life.filter((e) => e.photographed).length;
  const posted = life.filter((e) => e.posted).length;
  const n = SPECIES.length;
  const sy = y;
  nodes.push({
    x: X, y: sy, w, h: 96,
    draw: (g) => {
      const { ctx } = g;
      fillRR(ctx, X, sy, w, 90, 20, C.card);
      const cols: { v: number; l: string; c: string; ic: IconName }[] = [
        { v: seen, l: 'Seen', c: C.sky, ic: 'eye' },
        { v: shot, l: 'Photographed', c: C.plum, ic: 'camera' },
        { v: posted, l: 'Posted', c: C.moss, ic: 'feather' },
      ];
      const cw = w / 3;
      cols.forEach((c, i) => {
        const cx = X + cw * i + 18;
        icon(ctx, c.ic, cx, sy + 16, 16, c.c, { weight: 2.2 });
        text(ctx, c.l, cx + 21, sy + 29, tf(700, 12), C.ink2);
        text(ctx, String(c.v), cx, sy + 60, df(800, 24), C.ink);
        text(ctx, `/${n}`, cx + env.text.width(String(c.v), df(800, 24)) + 2, sy + 60, tf(700, 13), C.ink3);
      });
      // Layered progress: seen under photographed under posted.
      const bx = X + 18;
      const bw = w - 36;
      bar(ctx, bx, sy + 72, bw, 7, seen / n, '#b9d0e6', C.bgDeep);
      if (shot > 0) bar(ctx, bx, sy + 72, bw * (shot / n), 7, 1, '#b99ac3', 'rgba(0,0,0,0)');
      if (posted > 0) bar(ctx, bx, sy + 72, bw * (posted / n), 7, 1, C.moss, 'rgba(0,0,0,0)');
    },
  });
  y += 104;
  const gap = 10;
  const cw = (w - gap) / 2;
  const ch = 226;
  SPECIES.forEach((s, i) => {
    const e = life[i] as LifeEntry;
    const cx = X + (i % 2) * (cw + gap);
    const cyy = y + Math.floor(i / 2) * (ch + gap);
    nodes.push({
      x: cx, y: cyy, w: cw, h: ch,
      hit: { id: `life:${s.id}`, press: 'scale', run: () => { env.ui.sheet = { kind: 'species', speciesId: s.id }; env.invalidate(); } },
      draw: (g) => speciesCard(env, g, s.id, e, i, cx, cyy, cw, ch),
    });
  });
  return y + Math.ceil(SPECIES.length / 2) * (ch + gap);
}

function speciesCard(env: Env, g: G, id: string, e: LifeEntry, i: number, x: number, y: number, w: number, h: number): void {
  const { ctx } = g;
  const s = speciesById(id);
  ctx.save();
  ctx.shadowColor = C.shadow;
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 2;
  fillRR(ctx, x, y, w, h, 18, C.card);
  ctx.restore();
  const ix = x + 8;
  const iy = y + 8;
  const iw = w - 16;
  const ih = 132;
  speciesArt(g, id, e.seen, ix, iy, iw, ih);
  text(ctx, `No. ${String(i + 1).padStart(2, '0')}`, ix + 10, iy + 20, tf(800, 10.5), e.seen ? 'rgba(30,40,30,0.55)' : 'rgba(255,255,255,0.7)');
  const rc = RARITY_COLOR[s.rarity] ?? C.ink2;
  const rl = s.rarity.charAt(0).toUpperCase() + s.rarity.slice(1);
  const rw = env.text.width(rl, tf(800, 10)) + 14;
  fillRR(ctx, ix + iw - rw - 8, iy + 8, rw, 19, 9.5, rc);
  text(ctx, rl, ix + iw - rw / 2 - 8, iy + 21, tf(800, 10), '#fff', 'center');
  const name = e.seen ? s.name : 'Not yet seen';
  text(ctx, env.text.ellipsize(name, tf(700, 14.5), w - 22), x + 11, y + ih + 33, tf(700, 14.5), e.seen ? C.ink : C.ink2);
  if (e.seen) {
    text(ctx, env.text.ellipsize(s.latin, 'italic 500 12.5px "Avian Text", sans-serif', w - 22), x + 11, y + ih + 51, 'italic 500 12.5px "Avian Text", sans-serif', C.ink3);
  } else {
    const best = SEED_IDS[s.seeds.indexOf(Math.max(...s.seeds))] ?? 'millet';
    text(ctx, env.text.ellipsize(`Comes for ${SEED_WORD[best]}`, tf(600, 12.5), w - 22), x + 11, y + ih + 51, tf(600, 12.5), C.ink3);
  }
  const ry = y + h - 34;
  const marks: { on: boolean; ic: IconName; c: string }[] = [
    { on: e.seen, ic: 'eye', c: C.sky },
    { on: e.photographed, ic: 'camera', c: C.plum },
    { on: e.posted, ic: 'feather', c: C.moss },
  ];
  marks.forEach((mk, k) => {
    const mx = x + 11 + k * 28;
    dot(ctx, mx + 11, ry + 11, 11, mk.on ? mk.c : C.bgDeep);
    icon(ctx, mk.ic, mx + 4, ry + 4, 14, mk.on ? '#fff' : C.ink3, { weight: 2.3, fill: mk.on && mk.ic !== 'eye', knock: mk.c });
  });
  if (e.bestStars > 0) starRow(ctx, e.bestStars, x + w - 11 - 5 * 11.5, ry + 5, 11, { gap: 0.6 });
}

const silhouettes = new WeakMap<object, CanvasImageSource>();

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas | null {
  const g = globalThis as unknown as { OffscreenCanvas?: typeof OffscreenCanvas; document?: Document };
  if (typeof g.OffscreenCanvas === 'function') return new g.OffscreenCanvas(w, h);
  if (g.document) {
    const c = g.document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

/** A dark silhouette of a drawing (cached per image). */
export function silhouette(img: CanvasImageSource, color: string): CanvasImageSource {
  const key = img as unknown as object;
  const hit = silhouettes.get(key);
  if (hit) return hit;
  const s = img as unknown as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
  const w = Math.max(1, s.naturalWidth || s.width || 1);
  const h = Math.max(1, s.naturalHeight || s.height || 1);
  const c = makeCanvas(w, h);
  if (!c) return img;
  const x = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!x) return img;
  // Draw a few times so soft, translucent strokes become a solid shape.
  for (let i = 0; i < 4; i++) x.drawImage(img, 0, 0, w, h);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, w, h);
  silhouettes.set(key, c);
  return c;
}

/** The species drawing (or its silhouette) on a tinted panel. */
export function speciesArt(g: G, id: string, seen: boolean, x: number, y: number, w: number, h: number, r = 12): void {
  const { ctx } = g;
  const s = speciesById(id);
  ctx.save();
  ctx.beginPath();
  rrectPath(ctx, x, y, w, h, r);
  ctx.clip();
  if (seen) {
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, mix(s.ui[1], '#fffaf0', 0.72));
    grad.addColorStop(1, mix(s.ui[0], '#fffaf0', 0.8));
    ctx.fillStyle = grad;
  } else ctx.fillStyle = '#d9d2c2';
  ctx.fillRect(x, y, w, h);
  const img = g.images.species(id);
  if (img) {
    const src = seen ? img : silhouette(img, '#3d3a33');
    const sz = sourceDims(img);
    const k = Math.min((w * 0.86) / sz.w, (h * 0.86) / sz.h);
    const dw = sz.w * k;
    const dh = sz.h * k;
    ctx.imageSmoothingQuality = 'high';
    if (!seen) ctx.globalAlpha = 0.72;
    ctx.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2 + 4, dw, dh);
    ctx.globalAlpha = 1;
  } else g.missing();
  ctx.restore();
}

function sourceDims(img: CanvasImageSource): { w: number; h: number } {
  const s = img as unknown as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
  return { w: s.naturalWidth || s.width || 1, h: s.naturalHeight || s.height || 1 };
}

/** Mix two #rrggbb colours: t=0 gives a, t=1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, sh: number): number => (p >> sh) & 255;
  const r = Math.round(ch(pa, 16) + (ch(pb, 16) - ch(pa, 16)) * t);
  const gg = Math.round(ch(pa, 8) + (ch(pb, 8) - ch(pa, 8)) * t);
  const bb = Math.round(ch(pa, 0) + (ch(pb, 0) - ch(pa, 0)) * t);
  return '#' + ((1 << 24) | (r << 16) | (gg << 8) | bb).toString(16).slice(1);
}

