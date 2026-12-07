// Posting: the camera roll, then a photo's compose page (pick a caption and
// hashtags from suggestions made for that photo; no typing), then Share.
// Named birds carry their names into the roll, the title and the captions;
// active deals add their mandated line and say which asks the post meets.

import { speciesById } from '../species.ts';
import { captionSuggestions, composeCaption, hashString, type CaptionKit } from './content.ts';
import { brandBadge, button, card, chip, chipWidth, dot, fillRR, photo, starRow, strokeRR, text } from './draw.ts';
import { money, plural, takenLabel } from './format.ts';
import { icon, tagIcon } from './icons.ts';
import type { DealView, PhotoView } from './model.ts';
import { dealBrand, fitsDeal, isBirdName, mandatedCaption, mandatedLines } from './sponsor.ts';
import { C, PAD, df, tf } from './theme.ts';
import type { ComposeState, Env, Node, Screen } from './ui.ts';
import { openCompose } from './home.ts';

const GX = 10;
const GAP = 4;
const COLS = 3;

export function tileSize(width: number): number {
  return (width - GX * 2 - GAP * (COLS - 1)) / COLS;
}

export function buildRoll(env: Env): Screen {
  const nodes: Node[] = [];
  const roll = env.model.roll.slice().sort((a, b) => b.takenAt - a.takenAt);
  if (roll.length === 0) {
    nodes.push({
      x: 0, y: 0, w: env.width, h: 400,
      draw: (g) => {
        const cx = env.width / 2;
        const { ctx } = g;
        dot(ctx, cx, 140, 64, C.bgDeep);
        icon(ctx, 'camera', cx - 30, 110, 60, C.ink2, { weight: 1.6 });
        text(ctx, 'No photos yet', cx, 250, df(700, 22), C.ink, 'center');
        const lines = env.text.wrap('When a bird lands on your hand, raise your phone and take its picture. Your photos wait here until you post them.', tf(500, 14.5), 300);
        lines.forEach((l, i) => text(ctx, l, cx, 280 + i * 21, tf(500, 14.5), C.ink2, 'center'));
      },
    });
    return { key: 'post', height: 420, nodes, title: 'New post' };
  }
  const ready = roll.filter((p) => !p.posted);
  const posted = roll.filter((p) => p.posted);
  let y = 6;
  const ts = tileSize(env.width);
  const section = (title: string, list: PhotoView[], note: string): void => {
    const sy = y;
    nodes.push({
      x: 0, y: sy, w: env.width, h: 34,
      draw: (g) => {
        text(g.ctx, title, PAD + 2, sy + 22, df(700, 17), C.ink);
        text(g.ctx, note, env.width - PAD - 2, sy + 22, tf(600, 12.5), C.ink3, 'right');
      },
    });
    y += 38;
    list.forEach((p, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const tx = GX + col * (ts + GAP);
      const ty = y + row * (ts + GAP);
      nodes.push({
        x: tx, y: ty, w: ts, h: ts,
        hit: { id: `roll:${p.id}`, press: 'scale', run: () => openCompose(env, p.id) },
        draw: (g) => drawTile(env, g, p, tx, ty, ts),
      });
    });
    y += Math.ceil(list.length / COLS) * (ts + GAP) + 14;
  };
  if (ready.length > 0) section('Ready to post', ready, plural(ready.length, 'photo'));
  else {
    const sy = y;
    nodes.push({
      x: GX, y: sy, w: env.width - GX * 2, h: 70,
      draw: (g) => {
        fillRR(g.ctx, GX, sy, env.width - GX * 2, 62, 16, C.card);
        icon(g.ctx, 'check', GX + 16, sy + 19, 24, C.moss, { weight: 2.4 });
        text(g.ctx, 'Everything is posted', GX + 50, sy + 28, tf(700, 14.5), C.ink);
        text(g.ctx, 'New photos show up here first.', GX + 50, sy + 46, tf(500, 13), C.ink2);
      },
    });
    y += 78;
  }
  if (posted.length > 0) section('Posted', posted, plural(posted.length, 'photo'));
  return { key: 'post', height: y + 8, nodes, title: 'New post' };
}

function drawTile(env: Env, g: Parameters<NonNullable<Node['draw']>>[0], p: PhotoView, x: number, y: number, s: number): void {
  const { ctx } = g;
  photo(g, g.images.photo(p.id), x, y, s, s, 10);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, s, s);
  ctx.clip();
  const grad = ctx.createLinearGradient(0, y + s * 0.55, 0, y + s);
  grad.addColorStop(0, 'rgba(15,20,15,0)');
  grad.addColorStop(1, 'rgba(15,20,15,0.55)');
  fillRR(ctx, x, y, s, s, 10, grad);
  ctx.restore();
  if (p.stars > 0) starRow(ctx, p.stars, x + 7, y + s - 19, 12, { max: p.stars, gap: 0.5 });
  else text(ctx, 'No bird', x + 8, y + s - 9, tf(700, 11), 'rgba(255,255,255,0.9)');
  // A bird you named: its name over the stars.
  if (isBirdName(p.birdLabel)) {
    const nf = tf(800, 12);
    icon(ctx, 'tag', x + 6, y + s - 37, 13, '#fff', { fill: true, knock: 'rgba(30,36,30,0.6)' });
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 4;
    text(ctx, env.text.ellipsize(p.birdLabel, nf, s - 30), x + 22, y + s - 26, nf, '#fff');
    ctx.restore();
  }
  // Tag marks, top right.
  let ix = x + s - 26;
  for (const t of p.tags.slice(0, 3)) {
    const ic = tagIcon(t);
    if (!ic) continue;
    dot(ctx, ix + 10, y + 16, 11, t === 'LIFER' ? C.gold : 'rgba(22,26,22,0.55)');
    icon(ctx, ic, ix + 3, y + 9, 14, '#fff', { fill: t === 'LIFER', weight: 2.4 });
    ix -= 24;
  }
  if (p.posted) {
    fillRR(ctx, x, y, s, s, 10, 'rgba(244,238,226,0.42)');
    dot(ctx, x + 17, y + 17, 11, C.moss);
    icon(ctx, 'check', x + 10, y + 10, 14, '#fff', { weight: 3 });
  } else if (!env.ui.rollSeen.has(p.id)) {
    dot(ctx, x + 14, y + 14, 6, C.card);
    dot(ctx, x + 14, y + 14, 4.2, C.ember);
  }
}

/** The caption kit for a photo, stable for that photo. */
export function kitFor(env: Env, p: PhotoView): CaptionKit {
  const name = isBirdName(p.birdLabel) ? p.birdLabel.trim() : undefined;
  return captionSuggestions({ speciesId: p.speciesId, stars: p.stars, tags: p.tags, lifer: isLifer(env, p), name }, hashString(p.id));
}

/** Active deals' mandated lines, which go on every post while they run. */
export function requiredLines(env: Env): Array<{ deal: DealView; line: string }> {
  return mandatedLines(env.model);
}

export function isLifer(env: Env, p: PhotoView): boolean {
  if (!p.speciesId) return false;
  if (p.tags.includes('LIFER')) return true;
  const e = env.model.lifelist.find((x) => x.speciesId === p.speciesId);
  return !!e && !e.posted;
}

export function composeFor(env: Env, photoId: string): ComposeState | null {
  const p = env.model.roll.find((x) => x.id === photoId);
  if (!p) return null;
  if (!env.ui.compose || env.ui.compose.photoId !== photoId) {
    const kit = kitFor(env, p);
    env.ui.compose = { photoId, caption: 0, tags: new Set(kit.preselected) };
  }
  return env.ui.compose;
}

/** The caption the Share button sends for the current compose state. */
export function finalCaption(env: Env, p: PhotoView, st: ComposeState): string {
  const kit = kitFor(env, p);
  const cap = kit.captions[st.caption] ?? kit.captions[0] ?? '';
  const tags = kit.hashtags.filter((_, i) => st.tags.has(i));
  const required = requiredLines(env).map((r) => r.line);
  if (required.length === 0) return composeCaption(cap, tags);
  // The sponsor's words go after yours, before your hashtags.
  return composeCaption([cap.trim(), ...required].join(' '), tags);
}

export const SHARE_BAR_H = 84;

export function buildCompose(env: Env, photoId: string): Screen {
  const nodes: Node[] = [];
  const p = env.model.roll.find((x) => x.id === photoId);
  const st = composeFor(env, photoId);
  if (!p || !st) {
    nodes.push({
      x: 0, y: 0, w: env.width, h: 200,
      draw: (g) => text(g.ctx, 'This photo is no longer in your roll.', env.width / 2, 80, tf(600, 14.5), C.ink2, 'center'),
    });
    return { key: `compose:${photoId}`, height: 200, nodes, title: 'New post', back: true };
  }
  const kit = kitFor(env, p);
  const W = env.width;
  const x0 = GX;
  const w = W - GX * 2;
  let y = 6;
  const ph = Math.round(w * 0.78);
  const py = y;
  nodes.push({
    x: x0, y: py, w, h: ph,
    draw: (g) => {
      g.ctx.save();
      g.ctx.shadowColor = C.shadowDeep;
      g.ctx.shadowBlur = 18;
      g.ctx.shadowOffsetY = 6;
      fillRR(g.ctx, x0, py, w, ph, 20, C.card);
      g.ctx.restore();
      photo(g, g.images.photo(p.id), x0, py, w, ph, 20);
      let tx = x0 + 12;
      for (const t of p.tags.slice(0, 4)) {
        const ic = tagIcon(t);
        tx += chip(g, t, tx, py + ph - 36, { bg: t === 'LIFER' ? C.gold : 'rgba(22,26,22,0.58)', fg: '#fff', h: 24, font: tf(800, 10.5), icon: ic ?? undefined, iconFill: t === 'LIFER' }) + 6;
      }
    },
  });
  y += ph + 16;
  // Species (or the bird's name) and stars.
  const sy = y;
  const sp = p.speciesId ? speciesById(p.speciesId) : null;
  const named = sp && isBirdName(p.birdLabel) ? p.birdLabel.trim() : null;
  const described = sp && !named && p.birdLabel && p.birdLabel.trim().toLowerCase() !== 'stranger' ? p.birdLabel.trim() : null;
  nodes.push({
    x: x0, y: sy, w, h: 52,
    draw: (g) => {
      const title = named ?? (sp ? sp.name : 'No bird in frame');
      const lead = named ? 21 : 0;
      const room = w - (p.stars > 0 ? 5 * 21 + 14 : 0) - 4 - lead;
      let size = 22;
      while (size > 15 && env.text.width(title, df(700, size)) > room) size -= 1;
      if (named) icon(g.ctx, 'tag', x0 + 3, sy + 6, 17, C.moss, { fill: true, knock: C.bg });
      text(g.ctx, env.text.ellipsize(title, df(700, size), room), x0 + 4 + lead, sy + 22, df(700, size), C.ink);
      const when = takenLabel(env.model, p, env.model.now - p.takenAt);
      const first = named && sp ? sp.name : described ? described.charAt(0).toUpperCase() + described.slice(1) : sp ? sp.latin : '';
      const sub = first ? `${first}  ·  ${when}` : when;
      text(g.ctx, env.text.ellipsize(sub, tf(500, 13), w - 8), x0 + 4, sy + 44, tf(500, 13), C.ink2);
      if (p.stars > 0) starRow(g.ctx, p.stars, x0 + w - 5 * 21 - 2, sy + 6, 19, { gap: 2 });
    },
  });
  y += 62;
  if (isLifer(env, p) && sp) {
    const ly = y;
    const msg = `Your first ${sp.name} on Avian. Lifers bring the most followers.`;
    const lines = env.text.wrap(msg, tf(600, 13.5), w - 70);
    const lh = 30 + lines.length * 18;
    nodes.push({
      x: x0, y: ly, w, h: lh,
      draw: (g) => {
        fillRR(g.ctx, x0, ly, w, lh, 16, C.goldSoft);
        strokeRR(g.ctx, x0, ly, w, lh, 16, 'rgba(200,140,20,0.25)');
        dot(g.ctx, x0 + 28, ly + lh / 2, 16, C.gold);
        icon(g.ctx, 'sparkle', x0 + 17, ly + lh / 2 - 11, 22, '#fff', { fill: true });
        text(g.ctx, 'Lifer!', x0 + 54, ly + 22, tf(800, 14), '#8a5e08');
        lines.forEach((l, i) => text(g.ctx, l, x0 + 54, ly + 40 + i * 18, tf(600, 13.5), '#6b4c10'));
      },
    });
    y += lh + 16;
  }
  if (p.posted) {
    const ly = y;
    nodes.push({
      x: x0, y: ly, w, h: 54,
      draw: (g) => {
        fillRR(g.ctx, x0, ly, w, 48, 14, C.mossSoft);
        icon(g.ctx, 'check', x0 + 14, ly + 12, 24, C.moss, { weight: 2.6 });
        text(g.ctx, 'Already on your profile', x0 + 48, ly + 29, tf(700, 14), C.mossDeep);
      },
    });
    y += 60;
  }
  // Active deals: which asks this post meets, and the line a sponsor makes you add.
  if (!p.posted) y += sponsorBlock(env, nodes, p, y);
  // Captions.
  const cy0 = y;
  nodes.push({ x: 0, y: cy0, w: W, h: 30, draw: (g) => text(g.ctx, 'Caption', PAD + 2, cy0 + 20, df(700, 17), C.ink) });
  y += 32;
  kit.captions.forEach((c, i) => {
    const lines = env.text.wrap(c, tf(600, 14.5), w - 64);
    const h = 26 + lines.length * 20;
    const ry = y;
    nodes.push({
      x: x0, y: ry, w, h,
      hit: { id: `caption:${i}`, press: 'fade', r: 16, run: () => { st.caption = i; env.invalidate(); } },
      draw: (g) => {
        const on = st.caption === i;
        fillRR(g.ctx, x0, ry, w, h, 16, on ? C.card : 'rgba(255,252,246,0.55)');
        strokeRR(g.ctx, x0, ry, w, h, 16, on ? C.moss : C.line, on ? 2 : 1);
        g.ctx.beginPath();
        g.ctx.arc(x0 + 26, ry + h / 2, 10, 0, Math.PI * 2);
        g.ctx.strokeStyle = on ? C.moss : C.ink3;
        g.ctx.lineWidth = 2;
        g.ctx.stroke();
        if (on) dot(g.ctx, x0 + 26, ry + h / 2, 5.5, C.moss);
        lines.forEach((l, k) => text(g.ctx, l, x0 + 48, ry + h / 2 - (lines.length - 1) * 10 + 5 + k * 20, tf(600, 14.5), on ? C.ink : C.ink2));
      },
    });
    y += h + 8;
  });
  y += 10;
  // Hashtags.
  const hy0 = y;
  nodes.push({
    x: 0, y: hy0, w: W, h: 30,
    draw: (g) => {
      text(g.ctx, 'Hashtags', PAD + 2, hy0 + 20, df(700, 17), C.ink);
      text(g.ctx, `${st.tags.size} picked`, W - PAD - 2, hy0 + 20, tf(600, 12.5), C.ink3, 'right');
    },
  });
  y += 36;
  let cx = x0;
  const chipH = 34;
  const fakeG = { text: env.text } as Parameters<typeof chipWidth>[0];
  kit.hashtags.forEach((tag, i) => {
    const cw = chipWidth(fakeG, tag, { h: chipH, font: tf(700, 13.5), padX: 14 });
    if (cx + cw > x0 + w) {
      cx = x0;
      y += chipH + 8;
    }
    const tx = cx;
    const ty = y;
    nodes.push({
      x: tx, y: ty, w: cw, h: chipH,
      hit: {
        id: `tag:${i}`,
        press: 'scale',
        run: () => {
          if (st.tags.has(i)) st.tags.delete(i);
          else st.tags.add(i);
          env.invalidate();
        },
      },
      draw: (g) => {
        const on = st.tags.has(i);
        chip(g, tag, tx, ty, { h: chipH, font: tf(700, 13.5), padX: 14, bg: on ? C.moss : C.card, fg: on ? '#fff' : C.moss, border: on ? undefined : C.line });
      },
    });
    cx += cw + 8;
  });
  y += chipH + 24;
  // Preview of the final caption.
  const prev = finalCaption(env, p, st);
  const pl = env.text.wrap(prev, tf(500, 13.5), w - 32, 8);
  const pv = y;
  const phh = 40 + pl.length * 18;
  nodes.push({
    x: x0, y: pv, w, h: phh,
    draw: (g) => {
      card(g.ctx, x0, pv, w, phh, 16, C.cardWarm);
      text(g.ctx, 'Preview', x0 + 16, pv + 24, tf(800, 11), C.ink3);
      pl.forEach((l, k) => text(g.ctx, l, x0 + 16, pv + 46 + k * 18, tf(500, 13.5), C.ink2));
    },
  });
  y += phh + 20;

  // Fixed Share bar at the bottom of the viewport.
  const barY = env.viewportH - SHARE_BAR_H;
  const can = !p.posted;
  const fixed: Node[] = [
    {
      x: 0, y: barY, w: W, h: SHARE_BAR_H,
      draw: (g) => {
        const grad = g.ctx.createLinearGradient(0, barY, 0, barY + 26);
        grad.addColorStop(0, 'rgba(244,238,226,0)');
        grad.addColorStop(1, 'rgba(244,238,226,0.96)');
        g.ctx.fillStyle = grad;
        g.ctx.fillRect(0, barY, W, 26);
        g.ctx.fillStyle = 'rgba(244,238,226,0.96)';
        g.ctx.fillRect(0, barY + 26, W, SHARE_BAR_H - 26);
      },
    },
    {
      x: PAD, y: barY + 20, w: W - PAD * 2, h: 52,
      hit: can
        ? {
            id: 'share',
            press: 'none',
            action: { kind: 'post', photoId: p.id, caption: prev },
            run: () => {
              env.ui.compose = null;
              env.back();
              env.go('home');
              env.toast(env.model.day !== undefined ? 'Shared. Followers arrive overnight.' : 'Shared. Likes are on their way.');
            },
          }
        : { id: 'share', press: 'none', disabled: true },
      draw: (g, pressed) => button(g, can ? 'Share to Avian' : 'Already posted', PAD, barY + 20, W - PAD * 2, 52, can ? 'accent' : 'disabled', { icon: can ? 'send' : 'check', pressed, font: tf(800, 16) }),
    },
  ];
  // Delete from the roll, top right of the header.
  const header: Node[] = [
    {
      x: W - 54, y: 0, w: 48, h: 48,
      hit: { id: 'delete', press: 'scale', run: () => { env.ui.sheet = { kind: 'confirmDelete', photoId: p.id }; env.invalidate(); } },
      draw: (g) => icon(g.ctx, 'trash', W - 42, 12, 24, C.ink2),
    },
  ];
  return { key: `compose:${photoId}`, height: y + SHARE_BAR_H, nodes, fixed, bottomInset: SHARE_BAR_H, title: 'New post', back: true, header };
}

/** Active deals that touch this post: the ones it meets, and the ones that put words on it. */
function sponsorBlock(env: Env, nodes: Node[], p: PhotoView, y: number): number {
  const x0 = GX;
  const w = env.width - GX * 2;
  const rows: Array<{ deal: DealView; fits: boolean; line: string | null; lineLines: string[]; h: number }> = [];
  for (const d of env.model.deals) {
    if (d.state !== 'active') continue;
    const fits = fitsDeal(d, p);
    const line = mandatedCaption(d);
    if (!fits && !line) continue;
    const lineLines = line ? env.text.wrap(`\u201c${line}\u201d`, tf(600, 13.5), w - 32 - 60, 4) : [];
    const h = 58 + (lineLines.length ? lineLines.length * 18 + 22 + 32 : 0);
    rows.push({ deal: d, fits, line, lineLines, h });
  }
  if (rows.length === 0) return 0;
  const hy = y;
  nodes.push({
    x: 0, y: hy, w: env.width, h: 30,
    draw: (g) => {
      text(g.ctx, 'Sponsors', PAD + 2, hy + 20, df(700, 17), C.ink);
      text(g.ctx, 'Posts as a paid partnership', env.width - PAD - 2, hy + 20, tf(600, 12.5), C.ink3, 'right');
    },
  });
  let cy = y + 36;
  for (const r of rows) {
    const ry = cy;
    const b = dealBrand(r.deal);
    nodes.push({
      x: x0, y: ry, w, h: r.h,
      draw: (g) => {
        const { ctx } = g;
        fillRR(ctx, x0, ry, w, r.h, 16, C.card);
        strokeRR(ctx, x0, ry, w, r.h, 16, C.line);
        brandBadge(ctx, b.motif, b.color, x0 + 14, ry + 13, 34);
        text(ctx, env.text.ellipsize(r.deal.brand, tf(800, 14.5), w - 64 - 120), x0 + 60, ry + 28, tf(800, 14.5), C.ink);
        if (r.fits) {
          icon(ctx, 'check', x0 + 60, ry + 35, 14, C.up, { weight: 3 });
          text(ctx, `Meets their ask, pays ${money(r.deal.pay)}`, x0 + 78, ry + 46, tf(600, 12.5), C.up);
        } else {
          text(ctx, "Doesn't meet their ask", x0 + 60, ry + 46, tf(600, 12.5), C.ink3);
        }
        chip(g, 'Paid partnership', x0 + w - 14 - chipWidth(g, 'Paid partnership', { h: 22, font: tf(800, 10.5), padX: 9 }), ry + 14, { h: 22, bg: b.soft, fg: b.color, font: tf(800, 10.5), padX: 9 });
        if (r.lineLines.length) {
          const qy = ry + 58;
          const qh = r.lineLines.length * 18 + 22;
          fillRR(ctx, x0 + 14, qy, w - 28, qh, 12, C.cardWarm);
          fillRR(ctx, x0 + 14, qy, 3, qh, 1.5, b.color);
          icon(ctx, 'lock', x0 + 28, qy + 10, 16, C.ink2, { weight: 2.2 });
          r.lineLines.forEach((l, i) => text(ctx, l, x0 + 52, qy + 24 + i * 18, tf(600, 13.5), C.ink));
          text(ctx, 'Required on every post. Added after your caption.', x0 + 16, qy + qh + 19, tf(500, 12), C.ink3);
        }
      },
    });
    cy += r.h + 10;
  }
  return cy - y + 8;
}
