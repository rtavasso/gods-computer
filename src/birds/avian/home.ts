// Home: your numbers, what came in overnight, photos waiting to be posted,
// and the feed (your posts with their likes, and the followers each brought
// once the night has counted them; everyone else's posts). Also the Activity
// list and a single post's page.

import { speciesById } from '../species.ts';
import { PLAYER_AVATAR, avatarFor } from './content.ts';
import { fatigueCard } from './deals.ts';
import { avatar, brandBadge, button, card, chip, chipWidth, dot, fillRR, photo, rrectPath, starRow, text, wordmark, type G } from './draw.ts';
import { ago, compact, dayLabel, gameAgo, grouped, money, plural, signed } from './format.ts';
import { icon, tagIcon, type IconName } from './icons.ts';
import type { AvianModel, NoteView, PhotoView, PostView } from './model.ts';
import { brandOf, fatigueLevel } from './sponsor.ts';
import type { Run } from './text.ts';
import { C, PAD, df, tf } from './theme.ts';
import type { Env, Node, Screen } from './ui.ts';

const CARD_X = 10;

/** Every post for the feed, newest first: the game's feed plus the player's own posts. */
export function feedPosts(env: Env): PostView[] {
  const seen = new Set<string>();
  const out: PostView[] = [];
  for (const p of env.model.posts) {
    if (!seen.has(p.id)) {
      seen.add(p.id);
      out.push(p);
    }
  }
  for (const p of env.model.feed) {
    if (!seen.has(p.id)) {
      seen.add(p.id);
      out.push(p);
    }
  }
  return out.sort((a, b) => b.postedAt - a.postedAt);
}

export function photoById(env: Env, id: string | undefined): PhotoView | undefined {
  if (!id) return undefined;
  return env.model.roll.find((p) => p.id === id);
}

/** Unposted photos, best first. */
export function readyToPost(env: Env): PhotoView[] {
  return env.model.roll
    .filter((p) => !p.posted)
    .sort((a, b) => b.stars - a.stars || b.takenAt - a.takenAt);
}

export function buildHome(env: Env): Screen {
  const nodes: Node[] = [];
  let y = 8;
  const m = env.model;
  const fresh = m.followers === 0 && m.posts.length === 0;
  if (fresh) {
    const h = welcomeCard(env, nodes, y);
    y += h + 14;
  } else {
    const h = statsCard(env, nodes, y);
    y += h + 14;
  }
  if (showOvernight(env)) y += overnightCard(env, nodes, y) + 14;
  if (fatigueLevel(m.adFatigue) > 0) y += fatigueCard(env, nodes, y, CARD_X) + 14;
  const posts = feedPosts(env);
  if (posts.length > 0) {
    const ly = y;
    nodes.push({
      x: 0, y: ly, w: env.width, h: 26,
      draw: (g) => {
        text(g.ctx, fresh ? 'From the flock' : 'Your feed', PAD + 4, ly + 17, df(700, 17), C.ink);
        text(g.ctx, plural(posts.length, 'post'), env.width - PAD - 4, ly + 17, tf(600, 12.5), C.ink3, 'right');
      },
    });
    y += 34;
  }
  // Posts by day: a quiet divider where yesterday (and earlier) starts.
  let lastDay: string | null = null;
  for (const p of posts) {
    if (m.day !== undefined && p.day !== undefined) {
      const label = dayLabel(m.day, p.day);
      if (label !== lastDay && (lastDay !== null || label !== 'Today')) y += dayDivider(env, nodes, y, label);
      lastDay = label;
    }
    const h = postCard(env, nodes, p, y);
    y += h + 14;
  }
  if (posts.length > 0) {
    const ey = y;
    nodes.push({
      x: 0, y: ey, w: env.width, h: 60,
      draw: (g) => {
        const cx = env.width / 2;
        icon(g.ctx, 'feather', cx - 10, ey + 8, 20, C.ink3);
        text(g.ctx, "You're all caught up", cx, ey + 46, tf(600, 13), C.ink3, 'center');
      },
    });
    y += 70;
  }
  return { key: 'home', height: y + 10, nodes, title: null };
}

/** The welcome card's next step, true to where the player is before their first post. */
export function welcomeNext(m: Pick<AvianModel, 'roll' | 'lifelist'>): string {
  if (m.roll.some((p) => !p.posted)) return 'Your first photo is ready to share';
  if (m.lifelist.some((e) => e.seen)) return 'Take a photo to make your first post';
  return 'Your first bird is on its way';
}

function welcomeCard(env: Env, nodes: Node[], y: number): number {
  const w = env.width - CARD_X * 2;
  const body =
    'Hold out your seed hand and keep it steady. When a bird lands, raise your phone and take its picture, then share it here.';
  const lines = env.text.wrap(body, tf(500, 14.5), w - 40);
  const h = 196 + lines.length * 21;
  nodes.push({
    x: CARD_X, y, w, h,
    draw: (g) => {
      const { ctx } = g;
      card(ctx, CARD_X, y, w, h, 22, C.card);
      // A soft wash behind the illustration.
      ctx.save();
      ctx.beginPath();
      rrectPath(ctx, CARD_X, y, w, h, 22);
      ctx.clip();
      ctx.fillStyle = C.mossSoft;
      ctx.beginPath();
      ctx.arc(CARD_X + w - 34, y + 16, 108, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      avatar(ctx, PLAYER_AVATAR, CARD_X + w - 120, y + 14, 94);
      text(ctx, 'Welcome to', CARD_X + 20, y + 44, tf(600, 14), C.ink2);
      wordmark(g, CARD_X + 18, y + 92, 50, C.ink);
      text(ctx, 'Birds, up close, from your own two hands.', CARD_X + 20, y + 124, tf(600, 13.5), C.moss);
      let ly = y + 162;
      for (const l of lines) {
        text(ctx, l, CARD_X + 20, ly, tf(500, 14.5), C.ink);
        ly += 21;
      }
      chip(g, welcomeNext(env.model), CARD_X + 20, ly + 2, { bg: C.goldSoft, fg: '#8a6110', icon: 'sparkle', iconFill: true, h: 28, font: tf(700, 12.5) });
    },
  });
  return h;
}

function statsCard(env: Env, nodes: Node[], y: number): number {
  const m = env.model;
  const w = env.width - CARD_X * 2;
  const ready = readyToPost(env);
  const top = 104;
  const extra = ready.length > 0 ? 96 : 0;
  const h = top + extra;
  nodes.push({
    x: CARD_X, y, w, h,
    draw: (g) => {
      const { ctx } = g;
      card(ctx, CARD_X, y, w, h, 22);
      avatar(ctx, PLAYER_AVATAR, CARD_X + 16, y + 18, 46, C.moss);
      text(ctx, 'Followers', CARD_X + 74, y + 32, tf(600, 12.5), C.ink3);
      const f = env.anim.num('followers', m.followers);
      const fs = compact(Math.round(f));
      text(ctx, fs, CARD_X + 73, y + 64, df(800, 30), C.ink);
      const fw = env.text.width(fs, df(800, 30));
      // Balance on the right.
      text(ctx, 'Balance', CARD_X + w - 18, y + 32, tf(600, 12.5), C.ink3, 'right');
      const mv = env.anim.num('money', m.money);
      const ms = money(Math.round(mv));
      text(ctx, ms, CARD_X + w - 18, y + 62, df(700, 22), C.moss, 'right');
      const night = lastNight(env);
      if (night && night.followers > 0) {
        // What the night brought sits between the two numbers, shortened when they're big.
        const room = CARD_X + w - 18 - Math.max(env.text.width(ms, df(700, 22)), env.text.width(money(m.money), df(700, 22))) - 10 - (CARD_X + 80 + fw);
        const opts = { bg: C.mossSoft, fg: C.up, icon: 'moon' as const, iconFill: true, h: 24, font: tf(700, 11.5) };
        const long = `${signed(night.followers)} overnight`;
        const short = signed(night.followers);
        const label = chipWidth(g, long, { ...opts, icon: true }) <= room ? long : chipWidth(g, short, { ...opts, icon: true }) <= room ? short : null;
        if (label) chip(g, label, CARD_X + 80 + fw, y + 44, opts);
      }
      // Little row under the numbers.
      const posted = m.lifelist.filter((e) => e.posted).length;
      text(ctx, `${plural(m.posts.length, 'post')}  ·  ${posted} of ${m.lifelist.length} species posted`, CARD_X + 74, y + 88, tf(600, 12), C.ink2);
      if (extra > 0) {
        ctx.fillStyle = C.lineSoft;
        ctx.fillRect(CARD_X + 16, y + top - 2, w - 32, 1);
      }
    },
  });
  if (ready.length > 0) {
    const ry = y + top;
    nodes.push({
      x: CARD_X, y: ry, w, h: 30,
      draw: (g) => {
        text(g.ctx, `${plural(ready.length, 'photo')} ready to post`, CARD_X + 18, ry + 24, tf(700, 13.5), C.ink);
      },
    });
    const bw = 92;
    const bx = CARD_X + w - 18 - bw;
    const tw = 54;
    const gap = 8;
    // As many thumbnails as fit left of the button; the last one counts the rest.
    const fit = Math.max(1, Math.floor((bx - 12 - (CARD_X + 18) + gap) / (tw + gap)));
    const show = ready.slice(0, fit);
    const rest = ready.length - show.length;
    show.forEach((p, i) => {
      const tx = CARD_X + 18 + i * (tw + gap);
      const ty = ry + 34;
      const more = rest > 0 && i === show.length - 1 ? rest + 1 : 0;
      nodes.push({
        x: tx, y: ty, w: tw, h: tw,
        hit: { id: `ready:${p.id}`, press: 'scale', run: () => (more ? env.go('post') : openCompose(env, p.id)) },
        draw: (g) => {
          photo(g, g.images.photo(p.id), tx, ty, tw, tw, 12);
          if (more) {
            fillRR(g.ctx, tx, ty, tw, tw, 12, 'rgba(24,30,26,0.58)');
            text(g.ctx, `+${more}`, tx + tw / 2, ty + tw / 2 + 6, tf(800, 17), '#fffaf0', 'center');
            return;
          }
          if (p.stars <= 0) return;
          fillRR(g.ctx, tx + 3, ty + tw - 17, 13 + p.stars * 7.5, 14, 7, 'rgba(20,24,20,0.55)');
          starRow(g.ctx, p.stars, tx + 6, ty + tw - 15, 7.5, { max: p.stars, gap: 0 });
        },
      });
    });
    const by = ry + 46;
    nodes.push({
      x: bx, y: by, w: bw, h: 36,
      hit: { id: 'ready:post', press: 'none', run: () => { const first = ready[0]; if (first) openCompose(env, first.id); } },
      draw: (g, pressed) => button(g, 'Post', bx, by, bw, 36, 'accent', { icon: 'plus', pressed }),
    });
  }
  return h;
}

/** Last night's numbers, while they're today's news. */
export function lastNight(env: Env): { day: number; followers: number; likes: number; posts: number } | null {
  const o = env.model.overnight;
  if (!o) return null;
  if (env.model.day !== undefined && o.day < env.model.day) return null;
  return o;
}

/** The morning card shows until you say good morning, post something today, or it's evening. */
function showOvernight(env: Env): boolean {
  const o = lastNight(env);
  if (!o || env.ui.nightSeen === o.day) return false;
  const m = env.model;
  if (m.timeOfDay !== undefined && m.day !== undefined && m.timeOfDay >= 18 * 3600) return false;
  if (m.day !== undefined && m.posts.some((p) => p.day !== undefined && p.day >= (m.day as number))) return false;
  return true;
}

const NIGHT_INK = '#fbf4e4';
const NIGHT_SOFT = 'rgba(251, 244, 228, 0.68)';
const MOONLIGHT = '#f5d98a';

/** The morning card: what the night brought, counted up once, until you say good morning. */
function overnightCard(env: Env, nodes: Node[], y: number): number {
  const m = env.model;
  const o = lastNight(env)!;
  const x = CARD_X;
  const w = env.width - CARD_X * 2;
  const offers = m.deals.filter((d) => d.state === 'offer').length;
  const quiet = o.posts === 0 && o.followers === 0 && o.likes === 0;
  const sub = quiet
    ? "You posted nothing yesterday, so Avian had nothing to count. The birds didn't mind."
    : `The algorithm worked the night shift on your ${plural(o.posts, 'post')}.`;
  const subLines = env.text.wrap(sub, tf(500, 13.5), w - 40 - 64, 3);
  const headH = 60 + subLines.length * 18;
  const titleW = env.text.width(quiet ? 'A quiet night' : 'While you slept', df(700, 21));
  const statsH = quiet ? 0 : 74;
  const h = headH + statsH + 66;
  const key = `night:${o.day}`;
  nodes.push({
    x, y, w, h,
    draw: (g) => {
      const { ctx } = g;
      ctx.save();
      ctx.shadowColor = C.shadowDeep;
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 5;
      fillRR(ctx, x, y, w, h, 22, '#22304d');
      ctx.restore();
      ctx.save();
      rrectPath(ctx, x, y, w, h, 22);
      ctx.clip();
      const sky = ctx.createLinearGradient(0, y, 0, y + h);
      sky.addColorStop(0, '#1b2540');
      sky.addColorStop(1, '#34476c');
      ctx.fillStyle = sky;
      ctx.fillRect(x, y, w, h);
      // A few stars, the same ones every time you look at this night.
      let s = (o.day * 7919 + 104729) % 233280;
      const next = (): number => {
        s = (s * 9301 + 49297) % 233280;
        return s / 233280;
      };
      // Stars keep clear of the words, the numbers and the buttons.
      const clear: Array<[number, number, number, number]> = [
        [x + 14, y + 18, x + 26 + titleW, y + 48],
        ...subLines.map((l, i): [number, number, number, number] => [x + 14, y + 49 + i * 18, x + 26 + env.text.width(l, tf(500, 13.5)), y + 67 + i * 18]),
        [x + 6, y + headH - 6, x + w - 6, y + h],
        [x + w - 86, y + 4, x + w - 6, y + 76],
      ];
      const free = (px: number, py: number): boolean => clear.every(([l, t, r, b]) => px < l || px > r || py < t || py > b);
      for (let i = 0, placed = 0; i < 240 && placed < 20; i++) {
        const sx = x + 10 + next() * (w - 20);
        const sy = y + 6 + next() * (h - 12);
        const r = 0.5 + next() * 1.1;
        const a = 0.22 + next() * 0.4;
        if (!free(sx, sy)) continue;
        placed++;
        dot(ctx, sx, sy, r, `rgba(255, 244, 214, ${a.toFixed(2)})`);
      }
      // Moon glow.
      const mx = x + w - 46;
      const my = y + 40;
      const glow = ctx.createRadialGradient(mx, my, 4, mx, my, 70);
      glow.addColorStop(0, 'rgba(245, 217, 138, 0.28)');
      glow.addColorStop(1, 'rgba(245, 217, 138, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(mx - 70, my - 70, 140, 140);
      ctx.restore();
      icon(ctx, 'moon', mx - 20, my - 20, 40, MOONLIGHT, { fill: true, weight: 1.4 });
      text(ctx, quiet ? 'A quiet night' : 'While you slept', x + 20, y + 40, df(700, 21), NIGHT_INK);
      subLines.forEach((l, i) => text(ctx, l, x + 20, y + 62 + i * 18, tf(500, 13.5), NIGHT_SOFT));
      if (!quiet) {
        const sy = y + headH;
        const cols: Array<{ key: string; value: number; label: string; fmt: (n: number) => string; color: string }> = [
          { key: `${key}:f`, value: o.followers, label: 'New followers', fmt: (n) => (n < 10000 ? '+' + grouped(n) : signed(n)), color: MOONLIGHT },
          { key: `${key}:l`, value: o.likes, label: 'Likes', fmt: (n) => signed(n), color: NIGHT_INK },
          offers > 0
            ? { key: `${key}:o`, value: offers, label: offers === 1 ? 'New offer' : 'New offers', fmt: (n) => String(Math.round(n)), color: NIGHT_INK }
            : { key: `${key}:p`, value: o.posts, label: o.posts === 1 ? 'Post' : 'Posts', fmt: (n) => String(Math.round(n)), color: NIGHT_INK },
        ];
        const cw = (w - 24) / 3;
        ctx.fillStyle = 'rgba(255, 244, 214, 0.08)';
        rrectPath(ctx, x + 12, sy, w - 24, 64, 16);
        ctx.fill();
        cols.forEach((c, i) => {
          env.anim.seedNum(c.key, 0);
          const v = env.anim.num(c.key, c.value);
          const cx = x + 12 + cw * i + cw / 2;
          text(ctx, c.fmt(Math.round(v)), cx, sy + 33, df(800, 24), c.color, 'center');
          text(ctx, c.label, cx, sy + 52, tf(600, 11.5), NIGHT_SOFT, 'center');
          if (i > 0) {
            ctx.fillStyle = 'rgba(255, 244, 214, 0.14)';
            ctx.fillRect(x + 12 + cw * i, sy + 14, 1, 36);
          }
        });
      }
    },
  });
  // Buttons: say good morning (dismiss), and go see the offers if any came.
  const by = y + h - 56;
  const okW = 150;
  const okX = x + w - 14 - okW;
  nodes.push({
    x: okX, y: by, w: okW, h: 42,
    hit: { id: 'night:ok', press: 'scale', run: () => { env.ui.nightSeen = o.day; env.invalidate(); } },
    draw: (g) => {
      fillRR(g.ctx, okX, by, okW, 42, 21, NIGHT_INK);
      icon(g.ctx, 'sparkle', okX + 18, by + 12, 18, '#a5740c', { fill: true });
      text(g.ctx, 'Good morning', okX + 42, by + 26.5, tf(800, 14), '#22304d');
    },
  });
  if (offers > 0) {
    const sw = 130;
    const sx = x + 14;
    nodes.push({
      x: sx, y: by, w: sw, h: 42,
      hit: { id: 'night:offers', press: 'scale', run: () => env.go('deals') },
      draw: (g) => {
        g.ctx.save();
        rrectPath(g.ctx, sx + 0.75, by + 0.75, sw - 1.5, 40.5, 20.25);
        g.ctx.strokeStyle = 'rgba(251, 244, 228, 0.5)';
        g.ctx.lineWidth = 1.5;
        g.ctx.stroke();
        g.ctx.restore();
        icon(g.ctx, 'deals', sx + 16, by + 12, 18, NIGHT_INK, { fill: true, knock: '#2e3f62' });
        text(g.ctx, offers === 1 ? 'See offer' : 'See offers', sx + 40, by + 26.5, tf(700, 14), NIGHT_INK);
      },
    });
  } else {
    nodes.push({
      x: x + 14, y: by, w: okX - x - 24, h: 42,
      draw: (g) => text(g.ctx, quiet ? 'Post today, see it tomorrow.' : 'Followers arrive overnight.', x + 20, by + 26, tf(600, 12.5), NIGHT_SOFT),
    });
  }
  return h;
}

function dayDivider(env: Env, nodes: Node[], y: number, label: string): number {
  nodes.push({
    x: 0, y, w: env.width, h: 30,
    draw: (g) => {
      const cx = env.width / 2;
      const font = tf(700, 12);
      const tw = env.text.width(label, font);
      g.ctx.fillStyle = C.line;
      g.ctx.fillRect(PAD + 10, y + 12, cx - tw / 2 - 12 - (PAD + 10), 1);
      g.ctx.fillRect(cx + tw / 2 + 12, y + 12, env.width - PAD - 10 - (cx + tw / 2 + 12), 1);
      text(g.ctx, label, cx, y + 16.5, font, C.ink3, 'center');
    },
  });
  return 34;
}

export function openCompose(env: Env, photoId: string): void {
  env.go('post');
  env.push({ kind: 'compose', photoId });
}

/** Lay out one post card at y; returns its height. */
export function postCard(env: Env, nodes: Node[], p: PostView, y: number): number {
  const w = env.width - CARD_X * 2;
  const x = CARD_X;
  const inner = w - 24;
  const ph = inner;
  const photoX = x + 12;
  // A paid post gets its disclosure on a line of its own, above the photo, where it can't be missed.
  const adY = y + 54;
  const photoY = y + (p.sponsored ? 84 : 58);
  const handleFont = tf(700, 14);
  const capRuns = captionRuns(p.handle.replace(/^@/, ''), p.caption, 14);
  const capLines = env.text.wrapRich(capRuns, inner, 4);
  const comments = p.comments.slice(0, 2).map((c) =>
    env.text.wrapRich(
      [
        { text: c.handle.replace(/^@/, ''), font: tf(700, 13.5), color: C.ink },
        { text: ' ' + c.text, font: tf(500, 13.5), color: C.ink2 },
      ],
      inner,
      2,
    ),
  );
  const more = p.comments.length > 2;
  const actionsY = photoY + ph + 6;
  let cy = actionsY + 46;
  const capY = cy;
  cy += capLines.length * 19;
  const comY = cy + 6;
  let comH = comments.reduce((s, ls) => s + ls.length * 18 + 4, 0);
  if (more) comH += 20;
  cy = comY + comH;
  const h = cy - y + 12;
  const photoOf = p.mine ? photoById(env, p.photoId) : undefined;

  nodes.push({
    x, y, w, h,
    draw: (g) => {
      const { ctx } = g;
      card(ctx, x, y, w, h, 22);
      const spec = p.mine ? PLAYER_AVATAR : avatarFor(p.handle);
      avatar(ctx, spec, x + 12, y + 12, 36, p.mine ? C.moss : undefined);
      const chipW = speciesChipWidth(g, p.speciesId, true);
      const nameMaxW = w - 58 - 12 - chipW - 10;
      text(ctx, env.text.ellipsize(p.name, handleFont, nameMaxW), x + 58, y + 28, handleFont, C.ink);
      const age = gameAgo(env.model, p, env.model.now - p.postedAt);
      // The handle gives way before the age does.
      const tail = `  ·  ${age}`;
      const handle = env.text.ellipsize(p.handle, tf(500, 12.5), Math.max(40, nameMaxW - env.text.width(tail, tf(500, 12.5))));
      text(ctx, handle + tail, x + 58, y + 45, tf(500, 12.5), C.ink3);
      if (p.sponsored) {
        // Paid partnership, with the sponsor's little badge.
        const b = brandOf(env.model, p.sponsored);
        brandBadge(ctx, b.motif, b.color, x + 14, adY + 3, 18);
        const lead = 'Paid partnership with ';
        const lw = env.text.width(lead, tf(600, 12.5));
        text(ctx, lead, x + 40, adY + 16, tf(600, 12.5), C.ink2);
        text(ctx, env.text.ellipsize(p.sponsored, tf(800, 12.5), inner - 30 - lw), x + 40 + lw, adY + 16, tf(800, 12.5), b.color);
      }
      // Species chip on the right.
      speciesChip(g, p.speciesId, x + w - 12, y + 18, true);
      // Caption.
      let ly = capY + 14;
      for (const line of capLines) {
        for (const r of line) text(ctx, r.text, x + 12 + r.x, ly, r.font, r.color);
        ly += 19;
      }
      ly = comY + 13;
      for (const ls of comments) {
        for (const line of ls) {
          for (const r of line) text(ctx, r.text, x + 12 + r.x, ly, r.font, r.color);
          ly += 18;
        }
        ly += 4;
      }
      if (more) text(ctx, `View all ${p.comments.length} comments`, x + 12, ly + 2, tf(600, 13), C.ink3);
    },
  });

  // The photo (double tap likes someone else's post).
  nodes.push({
    x: photoX, y: photoY, w: inner, h: ph,
    hit: {
      id: `photo:${p.id}`,
      press: 'none',
      double: () => {
        env.anim.pop(`burst:${p.id}`);
        if (!p.mine && !env.ui.liked.has(p.id)) {
          env.ui.liked.add(p.id);
          env.anim.pop(`heart:${p.id}`);
        }
        env.invalidate();
      },
    },
    draw: (g) => {
      const img = p.mine && p.photoId ? g.images.photo(p.photoId) : g.images.generated(p.imageSeed ?? hashId(p.id), p.speciesId);
      photo(g, img, photoX, photoY, inner, ph, 16);
      // A named bird's tag, then the photo's tags.
      let tx = photoX + 10;
      const name = p.birdName;
      if (name) tx += chip(g, name, tx, photoY + ph - 34, { bg: 'rgba(255, 252, 246, 0.94)', fg: C.ink, h: 24, font: tf(800, 11.5), icon: 'tag', iconFill: true }) + 6;
      const tags = p.tags.length > 0 ? p.tags : photoOf?.tags ?? [];
      for (const t of tags.slice(0, name ? 2 : 3)) {
        const ic = tagIcon(t);
        const wch = chip(g, t, tx, photoY + ph - 34, { bg: 'rgba(22, 26, 22, 0.58)', fg: '#fff', h: 24, font: tf(800, 10.5), icon: ic ?? undefined, iconFill: t === 'LIFER' });
        tx += wch + 6;
      }
      if (photoOf) {
        fillRR(g.ctx, photoX + 10, photoY + 10, 84, 22, 11, 'rgba(22, 26, 22, 0.5)');
        starRow(g.ctx, photoOf.stars, photoX + 17, photoY + 14, 13, { gap: 1, off: 'rgba(255,255,255,0.35)' });
      }
      // Double-tap burst.
      const since = env.anim.since(`burst:${p.id}`);
      if (since < 0.9) {
        const u = since / 0.9;
        const s = u < 0.25 ? 0.5 + (u / 0.25) * 0.7 : 1.2 - (u - 0.25) * 0.25;
        const a = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4;
        const size = 96 * s;
        g.ctx.save();
        g.ctx.globalAlpha = Math.max(0, a);
        g.ctx.shadowColor = 'rgba(0,0,0,0.25)';
        g.ctx.shadowBlur = 16;
        icon(g.ctx, 'heart', photoX + inner / 2 - size / 2, photoY + ph / 2 - size / 2, size, '#fff', { fill: true, weight: 0.6 });
        g.ctx.restore();
      }
    },
  });

  // Actions row.
  const likeKey = `likes:${p.id}`;
  nodes.push({
    x: x + 6, y: actionsY, w: 96, h: 42,
    hit: {
      id: `like:${p.id}`,
      press: 'none',
      run: () => {
        if (p.mine) {
          env.anim.pop(`heart:${p.id}`);
        } else if (env.ui.liked.has(p.id)) env.ui.liked.delete(p.id);
        else {
          env.ui.liked.add(p.id);
          env.anim.pop(`heart:${p.id}`);
        }
        env.invalidate();
      },
    },
    draw: (g) => {
      const liked = p.mine || env.ui.liked.has(p.id);
      const shown = p.mine ? env.anim.num(likeKey, p.likes) : p.likes + (liked ? 1 : 0);
      const s = env.anim.popScale(`heart:${p.id}`) * (p.mine ? env.anim.popScale(likeKey, 0.18) : 1);
      const hs = 26;
      const hx = x + 12;
      const hy = actionsY + 8;
      g.ctx.save();
      g.ctx.translate(hx + hs / 2, hy + hs / 2);
      g.ctx.scale(s, s);
      icon(g.ctx, 'heart', -hs / 2, -hs / 2, hs, liked ? C.ember : C.ink, { fill: liked, weight: 1.9 });
      g.ctx.restore();
      // Floating hearts as likes roll in.
      for (const part of env.anim.particles(likeKey)) {
        const u = part.u;
        const py = hy - u * 46;
        const px = hx + 6 + part.dx * u;
        g.ctx.save();
        g.ctx.globalAlpha = Math.max(0, 1 - u) * 0.9;
        icon(g.ctx, 'heart', px, py, 13 * (0.7 + 0.5 * u), C.ember, { fill: true, weight: 1 });
        g.ctx.restore();
      }
      text(g.ctx, compact(Math.round(shown)), hx + hs + 7, actionsY + 27, tf(700, 14), C.ink);
    },
  });
  nodes.push({
    x: x + 104, y: actionsY, w: 64, h: 42,
    draw: (g) => {
      icon(g.ctx, 'comment', x + 106, actionsY + 9, 24, C.ink);
      text(g.ctx, compact(p.comments.length), x + 136, actionsY + 27, tf(700, 14), C.ink);
    },
  });
  if (p.mine) {
    const gained = p.followersGained ?? 0;
    // Followers land overnight: a post from today waits for the night to count them.
    const waiting = gained <= 0 && env.model.day !== undefined && (p.day === undefined || p.day >= env.model.day);
    nodes.push({
      x: x + w - 190, y: actionsY, w: 178, h: 42,
      draw: (g) => {
        const font = tf(800, 12);
        const cyy = actionsY + 8;
        if (waiting) {
          const label = 'Followers overnight';
          const cw = env.text.width(label, font) + 34;
          const cx = x + w - 12 - cw;
          fillRR(g.ctx, cx, cyy, cw, 26, 13, C.bgDeep);
          icon(g.ctx, 'moon', cx + 9, cyy + 5, 16, C.ink2, { fill: true });
          text(g.ctx, label, cx + 28, cyy + 17.5, font, C.ink2);
          return;
        }
        const shown = env.anim.num(`fol:${p.id}`, gained);
        const label = `${signed(Math.round(shown))} followers`;
        const cw = env.text.width(label, font) + 32;
        const cx = x + w - 12 - cw;
        fillRR(g.ctx, cx, cyy, cw, 26, 13, C.mossSoft);
        icon(g.ctx, 'arrowUp', cx + 10, cyy + 6, 14, C.up, { weight: 3 });
        text(g.ctx, label, cx + 27, cyy + 17.5, font, C.up);
      },
    });
  } else {
    nodes.push({
      x: x + w - 50, y: actionsY, w: 44, h: 42,
      draw: (g) => icon(g.ctx, 'send', x + w - 40, actionsY + 9, 23, C.ink),
    });
  }
  return h;
}

/** Caption runs: bold handle, text, hashtags in moss. */
export function captionRuns(handle: string, caption: string, size: number): Run[] {
  const runs: Run[] = [];
  if (handle) runs.push({ text: handle + ' ', font: tf(700, size), color: C.ink });
  for (const part of caption.split(/(#[A-Za-z0-9_]+)/)) {
    if (!part) continue;
    if (part.startsWith('#')) runs.push({ text: part, font: tf(600, size), color: C.moss });
    else runs.push({ text: part, font: tf(500, size), color: C.ink });
  }
  return runs;
}

export function speciesChipWidth(g: G, speciesId: string | null, small = false): number {
  const label = speciesId ? speciesById(speciesId).name : 'No bird';
  return g.text.width(label, tf(700, small ? 11.5 : 12.5)) + 30;
}

/** A species chip right-aligned at (right, y): colour dot and short name. */
export function speciesChip(g: G, speciesId: string | null, right: number, y: number, small = false): number {
  const label = speciesId ? speciesById(speciesId).name : 'No bird';
  const font = tf(700, small ? 11.5 : 12.5);
  const h = small ? 24 : 28;
  const w = g.text.width(label, font) + 30;
  const x = right - w;
  const sp = speciesId ? speciesById(speciesId) : null;
  fillRR(g.ctx, x, y, w, h, h / 2, C.bgDeep);
  if (sp) {
    dot(g.ctx, x + 13, y + h / 2, 5, sp.ui[0]);
    g.ctx.beginPath();
    g.ctx.arc(x + 13, y + h / 2, 5, -0.6, 1.4);
    g.ctx.lineTo(x + 13, y + h / 2);
    g.ctx.closePath();
    g.ctx.fillStyle = sp.ui[1];
    g.ctx.fill();
  } else icon(g.ctx, 'leaf', x + 7, y + h / 2 - 6, 12, C.ink3);
  text(g.ctx, label, x + 22, y + h / 2 + 4.2, font, C.ink2);
  return w;
}

export function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------------------------------------------------------------- activity

const NOTE_ICON: Record<NoteView['kind'], { icon: IconName; bg: string; fg: string; fill?: boolean }> = {
  likes: { icon: 'heart', bg: C.emberSoft, fg: C.ember, fill: true },
  followers: { icon: 'arrowUp', bg: C.mossSoft, fg: C.up },
  deal: { icon: 'deals', bg: C.skySoft, fg: C.sky, fill: true },
  comment: { icon: 'comment', bg: C.plumSoft, fg: C.plum, fill: true },
  away: { icon: 'clock', bg: C.goldSoft, fg: '#a5740c' },
  paid: { icon: 'check', bg: C.mossSoft, fg: C.moss },
};

export function noteIcon(kind: NoteView['kind']): { icon: IconName; bg: string; fg: string; fill?: boolean } {
  return NOTE_ICON[kind];
}

export function buildActivity(env: Env): Screen {
  const nodes: Node[] = [];
  const notes = env.model.notes.slice().sort((a, b) => b.at - a.at);
  let y = 6;
  if (notes.length === 0) {
    nodes.push({
      x: 0, y: 40, w: env.width, h: 120,
      draw: (g) => {
        icon(g.ctx, 'bell', env.width / 2 - 18, 60, 36, C.ink3);
        text(g.ctx, 'Nothing yet', env.width / 2, 130, df(700, 18), C.ink, 'center');
        text(g.ctx, 'Likes, followers and deals show up here.', env.width / 2, 154, tf(500, 13.5), C.ink2, 'center');
      },
    });
    return { key: 'activity', height: 200, nodes, title: 'Activity', back: true };
  }
  const w = env.width - CARD_X * 2;
  for (const n of notes) {
    const lines = env.text.wrap(n.text, tf(600, 14), w - 110, 3);
    const h = Math.max(64, 26 + lines.length * 19);
    const ny = y;
    nodes.push({
      x: CARD_X, y: ny, w, h,
      draw: (g) => {
        const ic = NOTE_ICON[n.kind];
        fillRR(g.ctx, CARD_X, ny, w, h - 6, 16, C.card);
        dot(g.ctx, CARD_X + 32, ny + (h - 6) / 2, 19, ic.bg);
        icon(g.ctx, ic.icon, CARD_X + 21, ny + (h - 6) / 2 - 11, 22, ic.fg, { fill: ic.fill, knock: ic.bg });
        let ly = ny + (h - 6) / 2 - (lines.length - 1) * 9.5 + 5;
        for (const l of lines) {
          text(g.ctx, l, CARD_X + 62, ly, tf(600, 14), C.ink);
          ly += 19;
        }
        text(g.ctx, ago(env.model.now - n.at), CARD_X + w - 14, ny + (h - 6) / 2 + 5, tf(600, 12.5), C.ink3, 'right');
      },
    });
    y += h;
  }
  return { key: 'activity', height: y + 10, nodes, title: 'Activity', back: true };
}

/** A single post on its own page (from the profile grid). */
export function buildSinglePost(env: Env, postId: string): Screen {
  const nodes: Node[] = [];
  const p = feedPosts(env).find((x) => x.id === postId);
  if (!p) return { key: `post:${postId}`, height: 100, nodes, title: 'Post', back: true };
  const h = postCard(env, nodes, p, 8);
  return { key: `post:${postId}`, height: h + 24, nodes, title: 'Post', back: true };
}
