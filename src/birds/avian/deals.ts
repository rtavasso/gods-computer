// Deals: brand offers to accept or decline, active deals counting down with
// what they need, and finished ones with what they paid.

import { speciesById } from '../species.ts';
import { brandByName, seedName } from './content.ts';
import { bar, brandBadge, button, card, chip, dot, fillRR, text } from './draw.ts';
import { compact, countdown, money, plural } from './format.ts';
import { icon, seedPile, type IconName } from './icons.ts';
import type { DealKind, DealView } from './model.ts';
import { C, PAD, df, tf } from './theme.ts';
import type { Env, Node, Screen } from './ui.ts';

const X = 10;

const KIND_ICON: Record<DealKind, IconName> = {
  stars3: 'star',
  handfed: 'hand',
  species: 'eye',
  seed: 'seed',
  wings: 'wings',
};

/** Deals arrive from this many followers (the game's rule; the model may override it). */
export function dealsFrom(env: Env): number {
  return env.model.dealsFrom ?? 25;
}

/** Seconds a deal runs in total: from the model, or the longest time left we have seen. */
const seenMax = new Map<string, number>();
export function dealDuration(d: DealView): number {
  if (d.duration && d.duration > 0) return d.duration;
  const key = `${d.id}:${d.state}`;
  const m = Math.max(seenMax.get(key) ?? 0, d.timeLeft);
  seenMax.set(key, m);
  return m;
}

export function buildDeals(env: Env): Screen {
  const nodes: Node[] = [];
  const W = env.width;
  const w = W - X * 2;
  const deals = env.model.deals;
  const offers = deals.filter((d) => d.state === 'offer');
  const active = deals.filter((d) => d.state === 'active');
  const done = deals.filter((d) => d.state === 'done' || d.state === 'missed').slice().reverse();
  const earned = deals.filter((d) => d.state === 'done').reduce((s, d) => s + d.pay, 0);
  let y = 8;

  // Summary strip.
  const sy = y;
  nodes.push({
    x: X, y: sy, w, h: 74,
    draw: (g) => {
      card(g.ctx, X, sy, w, 74, 20, C.card);
      const cols = [
        { label: 'Offers', value: String(offers.length) },
        { label: 'Active', value: String(active.length) },
        { label: 'Earned', value: money(earned) },
      ];
      const cw = w / 3;
      cols.forEach((c, i) => {
        const cx = X + cw * i + cw / 2;
        text(g.ctx, c.value, cx, sy + 38, df(700, 22), i === 2 ? C.moss : C.ink, 'center');
        text(g.ctx, c.label, cx, sy + 58, tf(600, 12), C.ink3, 'center');
        if (i > 0) {
          g.ctx.fillStyle = C.lineSoft;
          g.ctx.fillRect(X + cw * i, sy + 16, 1, 42);
        }
      });
    },
  });
  y += 88;

  if (deals.length === 0) {
    const need = dealsFrom(env);
    const f = env.model.followers;
    const ey = y;
    const locked = f < need;
    const lines = env.text.wrap(
      locked
        ? 'Brands start reaching out once people follow you. Post your best photos to grow.'
        : 'New offers arrive every couple of minutes. Keep posting; better followers bring better pay.',
      tf(500, 14.5),
      w - 48,
    );
    const h = 150 + lines.length * 21 + (locked ? 58 : 14);
    nodes.push({
      x: X, y: ey, w, h,
      draw: (g) => {
        card(g.ctx, X, ey, w, h, 22);
        const cx = W / 2;
        dot(g.ctx, cx, ey + 56, 34, C.skySoft);
        icon(g.ctx, 'deals', cx - 18, ey + 38, 36, C.sky, { fill: true, knock: C.skySoft });
        text(g.ctx, locked ? 'No brands yet' : 'No offers right now', cx, ey + 122, df(700, 20), C.ink, 'center');
        lines.forEach((l, i) => text(g.ctx, l, cx, ey + 150 + i * 21, tf(500, 14.5), C.ink2, 'center'));
        if (locked) {
          const by = ey + 150 + lines.length * 21 + 4;
          bar(g.ctx, X + 40, by, w - 80, 8, f / need, C.sky, C.bgDeep);
          text(g.ctx, `${compact(f)} of ${need} followers`, cx, by + 30, tf(700, 12.5), C.ink2, 'center');
        }
      },
    });
    y += h + 14;
    return { key: 'deals', height: y, nodes, title: 'Deals' };
  }

  const section = (title: string, note: string): void => {
    const ty = y;
    nodes.push({
      x: 0, y: ty, w: W, h: 30,
      draw: (g) => {
        text(g.ctx, title, PAD + 2, ty + 20, df(700, 17), C.ink);
        text(g.ctx, note, W - PAD - 2, ty + 20, tf(600, 12.5), C.ink3, 'right');
      },
    });
    y += 36;
  };

  if (offers.length > 0) {
    section('Offers', plural(offers.length, 'offer'));
    for (const d of offers) y += offerCard(env, nodes, d, y) + 12;
    y += 6;
  }
  if (active.length > 0) {
    section('Active', 'Post to get paid');
    for (const d of active) y += activeCard(env, nodes, d, y) + 12;
    y += 6;
  }
  if (done.length > 0) {
    section('Finished', plural(done.length, 'deal'));
    const fy = y;
    const rowH = 66;
    const h = done.length * rowH;
    nodes.push({
      x: X, y: fy, w, h,
      draw: (g) => {
        card(g.ctx, X, fy, w, h, 20);
        done.forEach((d, i) => {
          const ry = fy + i * rowH;
          const b = brandByName(d.brand);
          if (i > 0) {
            g.ctx.fillStyle = C.lineSoft;
            g.ctx.fillRect(X + 66, ry, w - 80, 1);
          }
          g.ctx.save();
          if (d.state === 'missed') g.ctx.globalAlpha = 0.55;
          brandBadge(g.ctx, b.motif, b.color, X + 14, ry + 13, 40);
          g.ctx.restore();
          text(g.ctx, env.text.ellipsize(d.brand, tf(700, 14.5), w - 190), X + 66, ry + 29, tf(700, 14.5), d.state === 'missed' ? C.ink3 : C.ink);
          text(g.ctx, env.text.ellipsize(d.ask, tf(500, 12.5), w - 190), X + 66, ry + 47, tf(500, 12.5), C.ink3);
          if (d.state === 'done') {
            text(g.ctx, '+' + money(d.pay), X + w - 16, ry + 30, df(700, 17), C.up, 'right');
            const pw = env.text.width('Paid', tf(700, 11.5));
            icon(g.ctx, 'check', X + w - 16 - pw - 16, ry + 38, 13, C.up, { weight: 3 });
            text(g.ctx, 'Paid', X + w - 16, ry + 48, tf(700, 11.5), C.up, 'right');
          } else {
            text(g.ctx, money(d.pay), X + w - 16, ry + 30, df(700, 17), C.ink3, 'right');
            text(g.ctx, 'Missed', X + w - 16, ry + 48, tf(700, 11.5), C.ink3, 'right');
          }
        });
      },
    });
    y += h + 14;
  }
  return { key: 'deals', height: y + 6, nodes, title: 'Deals' };
}

function brandHead(env: Env, g: Parameters<NonNullable<Node['draw']>>[0], d: DealView, x: number, y: number, w: number): void {
  const b = brandByName(d.brand);
  brandBadge(g.ctx, b.motif, b.color, x + 16, y + 16, 46);
  text(g.ctx, env.text.ellipsize(d.brand, df(700, 17), w - 90), x + 74, y + 36, df(700, 17), C.ink);
  text(g.ctx, env.text.ellipsize(d.tagline, tf(500, 12.5), w - 90), x + 74, y + 54, tf(500, 12.5), C.ink2);
}

function askBlock(env: Env, g: Parameters<NonNullable<Node['draw']>>[0], d: DealView, x: number, y: number, w: number, lines: string[]): void {
  const b = brandByName(d.brand);
  fillRR(g.ctx, x + 16, y, w - 32, 18 + lines.length * 20 + (d.speciesId || d.seed ? 34 : 0), 14, b.soft);
  const ic = KIND_ICON[d.kind];
  dot(g.ctx, x + 38, y + 24, 14, '#fff');
  if (d.kind === 'seed' && d.seed) seedPile(g.ctx, d.seed, x + 26, y + 12, 24);
  else icon(g.ctx, ic, x + 28, y + 14, 20, b.color, { fill: d.kind === 'stars3', weight: 2.2 });
  lines.forEach((l, i) => text(g.ctx, l, x + 62, y + 29 + i * 20, tf(700, 15), C.ink));
  let cy = y + 18 + lines.length * 20;
  if (d.speciesId) {
    const sp = speciesById(d.speciesId);
    chip(g, sp.name, x + 62, cy, { h: 26, bg: '#fff', fg: C.ink2, font: tf(700, 12), padX: 12 + 10 });
    dot(g.ctx, x + 62 + 14, cy + 13, 5, sp.ui[0]);
    cy += 34;
  } else if (d.seed) {
    chip(g, seedName(d.seed), x + 62, cy, { h: 26, bg: '#fff', fg: C.ink2, font: tf(700, 12), icon: 'seed', iconFill: true });
    cy += 34;
  }
}

function askLines(env: Env, d: DealView, w: number): string[] {
  return env.text.wrap(d.ask, tf(700, 15), w - 32 - 62, 3);
}

function offerCard(env: Env, nodes: Node[], d: DealView, y: number): number {
  const W = env.width;
  const w = W - X * 2;
  const lines = askLines(env, d, w);
  const askH = 18 + lines.length * 20 + (d.speciesId || d.seed ? 34 : 0);
  const h = 80 + askH + 16 + 60 + 64;
  const askY = y + 80;
  const payY = askY + askH + 14;
  nodes.push({
    x: X, y, w, h,
    draw: (g) => {
      card(g.ctx, X, y, w, h, 22);
      brandHead(env, g, d, X, y, w);
      // "New" ribbon.
      chip(g, 'Offer', X + w - 16 - 58, y + 20, { h: 24, bg: C.skySoft, fg: C.sky, font: tf(800, 11), padX: 10 });
      askBlock(env, g, d, X, askY, w, lines);
      text(g.ctx, 'Pays', X + 18, payY + 16, tf(700, 12), C.ink3);
      text(g.ctx, money(d.pay), X + 18, payY + 44, df(800, 28), C.moss);
      const urgent = d.timeLeft < 30;
      const tl = countdown(d.timeLeft);
      const tw = env.text.width(tl, tf(700, 14));
      icon(g.ctx, 'clock', X + w - 18 - tw - 22, payY + 28, 17, urgent ? C.ember : C.ink2, { weight: 2.2 });
      text(g.ctx, tl, X + w - 18, payY + 42, tf(700, 14), urgent ? C.ember : C.ink2, 'right');
      text(g.ctx, 'to decide', X + w - 18, payY + 16, tf(600, 12), C.ink3, 'right');
    },
  });
  const by = y + h - 64;
  const bw = (w - 32 - 10) / 2;
  nodes.push({
    x: X + 16, y: by, w: bw, h: 48,
    hit: { id: `decline:${d.id}`, press: 'none', action: { kind: 'deal', dealId: d.id, accept: false } },
    draw: (g, pressed) => button(g, 'Decline', X + 16, by, bw, 48, 'ghost', { pressed }),
  });
  nodes.push({
    x: X + 16 + bw + 10, y: by, w: bw, h: 48,
    hit: { id: `accept:${d.id}`, press: 'none', action: { kind: 'deal', dealId: d.id, accept: true }, run: () => env.toast(`Deal accepted: ${d.brand}`) },
    draw: (g, pressed) => button(g, 'Accept', X + 16 + bw + 10, by, bw, 48, 'primary', { pressed, icon: 'check' }),
  });
  return h;
}

function activeCard(env: Env, nodes: Node[], d: DealView, y: number): number {
  const W = env.width;
  const w = W - X * 2;
  const lines = askLines(env, d, w);
  const askH = 18 + lines.length * 20 + (d.speciesId || d.seed ? 34 : 0);
  const h = 80 + askH + 16 + 64;
  const askY = y + 80;
  const py = askY + askH + 14;
  nodes.push({
    x: X, y, w, h,
    draw: (g) => {
      card(g.ctx, X, y, w, h, 22);
      brandHead(env, g, d, X, y, w);
      chip(g, 'Active', X + w - 16 - 62, y + 20, { h: 24, bg: C.mossSoft, fg: C.moss, font: tf(800, 11), padX: 10 });
      askBlock(env, g, d, X, askY, w, lines);
      const total = dealDuration(d);
      const f = total > 0 ? d.timeLeft / total : 1;
      const urgent = f < 0.2 || d.timeLeft < 45;
      bar(g.ctx, X + 18, py + 6, w - 36, 8, f, urgent ? C.ember : C.moss, C.bgDeep);
      icon(g.ctx, 'clock', X + 18, py + 25, 16, urgent ? C.ember : C.ink2, { weight: 2.2 });
      text(g.ctx, `${countdown(d.timeLeft)} left`, X + 40, py + 38, tf(700, 14), urgent ? C.ember : C.ink);
      text(g.ctx, `Pays ${money(d.pay)}`, X + w - 18, py + 38, df(700, 17), C.moss, 'right');
    },
  });
  return h;
}
