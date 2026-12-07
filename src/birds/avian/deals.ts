// Deals: brand offers to accept or decline (what they want, what you'll live
// with, what they pay), active deals with their handicaps and deadline, and
// finished ones with what they paid. Sponsors come back for more, and the
// audience tires of ads; both show here. The sim writes the deals; this file
// only lays them out.

import { speciesById } from '../species.ts';
import { seedName } from './content.ts';
import { bar, brandBadge, button, card, chip, chipWidth, dot, fillRR, strokeRR, text, type G } from './draw.ts';
import { compact, countdown, curlyQuotes, money, plural } from './format.ts';
import { icon, seedPile, type IconName } from './icons.ts';
import type { DealKind, DealView } from './model.ts';
import { dealBrand, fatigueCopy, fatigueLevel, mandatedCaption, modInfo, roundChip, roundLine } from './sponsor.ts';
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
  const m = env.model;
  const deals = m.deals;
  const offers = deals.filter((d) => d.state === 'offer');
  const active = deals.filter((d) => d.state === 'active');
  const done = deals.filter((d) => d.state === 'done' || d.state === 'missed').slice().reverse();
  const earned = deals.filter((d) => d.state === 'done').reduce((s, d) => s + d.pay, 0);
  const nightly = m.day !== undefined;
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

  // The audience is tired of ads: a soft word before you take on more.
  if (fatigueLevel(m.adFatigue) > 0 && (offers.length > 0 || active.length > 0)) y += fatigueCard(env, nodes, y) + 14;

  if (deals.length === 0) {
    const need = dealsFrom(env);
    const f = m.followers;
    const ey = y;
    const locked = f < need;
    const lines = env.text.wrap(
      locked
        ? nightly
          ? 'Brands start writing once people follow you. Post your best photos; followers arrive overnight.'
          : 'Brands start reaching out once people follow you. Post your best photos to grow.'
        : nightly
          ? 'Sponsors write overnight. Keep posting; more followers bring better-paying offers.'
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
        icon(g.ctx, nightly && !locked ? 'moon' : 'deals', cx - 18, ey + 38, 36, C.sky, { fill: true, knock: C.skySoft });
        text(g.ctx, locked ? 'No brands yet' : nightly ? 'No offers today' : 'No offers right now', cx, ey + 122, df(700, 20), C.ink, 'center');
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
    section('Offers', nightly ? 'Arrived overnight' : plural(offers.length, 'offer'));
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
          const b = dealBrand(d);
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

/** The soft warning when the audience tires of sponsored posts. Also used on Home. */
export function fatigueCard(env: Env, nodes: Node[], y: number, x = X): number {
  const copy = fatigueCopy(env.model);
  if (!copy) return 0;
  const w = env.width - x * 2;
  const level = fatigueLevel(env.model.adFatigue);
  const titleLines = env.text.wrap(copy.title, tf(800, 14.5), w - 76, 2);
  const lines = env.text.wrap(copy.body, tf(500, 13.5), w - 76, 4);
  const h = titleLines.length * 19 + lines.length * 18 + 56;
  const tint = level === 2 ? C.emberSoft : C.goldSoft;
  const ink = level === 2 ? C.emberDeep : '#8a6110';
  nodes.push({
    x, y, w, h,
    draw: (g) => {
      fillRR(g.ctx, x, y, w, h, 18, tint);
      strokeRR(g.ctx, x, y, w, h, 18, level === 2 ? 'rgba(194,74,38,0.22)' : 'rgba(200,140,20,0.25)');
      dot(g.ctx, x + 32, y + 34, 18, '#fffaf0');
      icon(g.ctx, 'megaphone', x + 21, y + 23, 22, ink, { fill: true });
      let ly = y + 28;
      for (const l of titleLines) {
        text(g.ctx, l, x + 62, ly, tf(800, 14.5), ink);
        ly += 19;
      }
      ly += 1;
      for (const l of lines) {
        text(g.ctx, l, x + 62, ly, tf(500, 13.5), C.ink);
        ly += 18;
      }
      // Audience patience, full when nobody minds the ads.
      const f = Math.max(0, Math.min(1, 1 - (env.model.adFatigue ?? 0)));
      const by = y + h - 22;
      text(g.ctx, 'Audience patience', x + 62, by + 4, tf(700, 11.5), C.ink2);
      const bx = x + 62 + env.text.width('Audience patience', tf(700, 11.5)) + 10;
      bar(g.ctx, bx, by - 3, x + w - 18 - bx, 7, f, level === 2 ? C.ember : C.gold, 'rgba(255,250,240,0.9)');
    },
  });
  return h;
}

type Gfx = G;

function brandHead(env: Env, g: Gfx, d: DealView, x: number, y: number, w: number, chipW: number): void {
  const b = dealBrand(d);
  brandBadge(g.ctx, b.motif, b.color, x + 16, y + 16, 46);
  const room = w - 74 - 16 - chipW - 8;
  text(g.ctx, env.text.ellipsize(d.brand, df(700, 17), room), x + 74, y + 36, df(700, 17), C.ink);
  text(g.ctx, env.text.ellipsize(d.tagline || b.tagline, tf(500, 12.5), w - 90), x + 74, y + 54, tf(500, 12.5), C.ink2);
}

/** The state chip on a card's top right ('Offer', 'Back again', '3rd deal', 'Active'). */
function stateChip(env: Env, d: DealView): { label: string; bg: string; fg: string; icon?: IconName; w: number } {
  const font = tf(800, 11);
  const fake = { text: env.text } as G;
  if (d.state === 'active') {
    const label = 'Active';
    return { label, bg: C.mossSoft, fg: C.moss, w: chipWidth(fake, label, { h: 24, font, padX: 10 }) };
  }
  const back = roundChip(d.sponsorRound);
  if (back) return { label: back, bg: C.plumSoft, fg: C.plum, icon: 'arrowUp', w: chipWidth(fake, back, { h: 24, font, padX: 10, icon: true }) };
  const label = 'Offer';
  return { label, bg: C.skySoft, fg: C.sky, w: chipWidth(fake, label, { h: 24, font, padX: 10 }) };
}

function drawStateChip(g: Gfx, c: ReturnType<typeof stateChip>, right: number, y: number): void {
  chip(g, c.label, right - c.w, y, { h: 24, bg: c.bg, fg: c.fg, font: tf(800, 11), padX: 10, icon: c.icon });
}

function askHeight(lines: string[], d: DealView): number {
  return 28 + lines.length * 20 + (d.speciesId || d.seed ? 34 : 0);
}

function askBlock(g: Gfx, d: DealView, x: number, y: number, w: number, lines: string[]): void {
  const b = dealBrand(d);
  fillRR(g.ctx, x + 16, y, w - 32, askHeight(lines, d), 14, b.soft);
  const ic = KIND_ICON[d.kind];
  dot(g.ctx, x + 38, y + 24, 14, '#fff');
  if (d.kind === 'seed' && d.seed) seedPile(g.ctx, d.seed, x + 26, y + 12, 24);
  else icon(g.ctx, ic, x + 28, y + 14, 20, b.color, { fill: d.kind === 'stars3', weight: 2.2 });
  lines.forEach((l, i) => text(g.ctx, l, x + 62, y + 29.5 + i * 20, tf(700, 15), C.ink));
  const cy = y + 20 + lines.length * 20;
  if (d.speciesId) {
    const sp = speciesById(d.speciesId);
    chip(g, sp.name, x + 62, cy, { h: 26, bg: '#fff', fg: C.ink2, font: tf(700, 12), padX: 12 + 10 });
    dot(g.ctx, x + 62 + 14, cy + 13, 5, sp.ui[0]);
  } else if (d.seed) {
    chip(g, seedName(d.seed), x + 62, cy, { h: 26, bg: '#fff', fg: C.ink2, font: tf(700, 12), icon: 'seed', iconFill: true });
  }
}

function askLines(env: Env, d: DealView, w: number): string[] {
  return env.text.wrap(d.ask, tf(700, 15), w - 32 - 62, 3);
}

// ---------------------------------------------------------------- what you'll live with

interface ModRow {
  kind: string;
  lines: string[];
  effect: string;
  step: string | null;
  quote: string | null;
  quoteLines: string[];
  h: number;
}

const MOD_FONT = tf(650, 14);
const STEP_FONT = tf(800, 10);

function modRows(env: Env, d: DealView, w: number, full: boolean): ModRow[] {
  const mods = d.mods ?? [];
  const caption = mandatedCaption(d);
  return mods.map((mod) => {
    const info = modInfo(mod.kind);
    const stepW = info.step ? env.text.width(info.step.toUpperCase(), STEP_FONT) + 14 : 0;
    const textW = w - 32 - 44 - (stepW ? stepW + 10 : 0);
    const lines = env.text.wrap(curlyQuotes(mod.text), MOD_FONT, textW, full ? 3 : 2);
    const effect = full ? info.effect : '';
    // An active caption deal shows the exact line, so you know what goes on your posts.
    const quote = !full && mod.kind === 'caption' && caption && !mod.text.includes(caption) ? caption : null;
    const quoteLines = quote ? env.text.wrap(`\u201c${quote}\u201d`, tf(600, 13), w - 32 - 44 - 20, 3) : [];
    const h = 14 + lines.length * 19 + (effect ? 18 : 0) + (quoteLines.length ? quoteLines.length * 17 + 16 : 0) + 8;
    return { kind: mod.kind, lines, effect, step: info.step, quote, quoteLines, h };
  });
}

function modsHeight(rows: ModRow[]): number {
  if (rows.length === 0) return 0;
  return 34 + rows.reduce((s, r) => s + r.h, 0) - 4;
}

function drawMods(env: Env, g: Gfx, d: DealView, rows: ModRow[], x: number, y: number, w: number, label: string, note: string): void {
  if (rows.length === 0) return;
  const { ctx } = g;
  // Section label, in the colour of cost.
  ctx.save();
  if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = '0.7px';
  text(ctx, label.toUpperCase(), x + 18, y + 20, tf(800, 11), C.emberDeep);
  ctx.restore();
  if (note) text(ctx, note, x + w - 18, y + 20, tf(600, 12), C.ink3, 'right');
  let ry = y + 34;
  rows.forEach((r, i) => {
    if (i > 0) {
      ctx.fillStyle = C.lineSoft;
      ctx.fillRect(x + 60, ry - 4, w - 78, 1);
    }
    const info = modInfo(r.kind);
    dot(ctx, x + 34, ry + 16, 15, C.emberSoft);
    if (r.kind === 'sponsor-seed') icon(ctx, 'seed', x + 24, ry + 6, 20, C.ember, { fill: true, knock: C.emberSoft });
    else icon(ctx, info.icon, x + 24, ry + 6, 20, C.ember, { fill: info.icon !== 'filter' && info.icon !== 'frame' && info.icon !== 'grid' && info.icon !== 'eye', knock: C.emberSoft, weight: 2.1 });
    let ly = ry + 19;
    for (const l of r.lines) {
      text(ctx, l, x + 60, ly, MOD_FONT, C.ink);
      ly += 19;
    }
    if (r.effect) {
      text(ctx, r.effect, x + 60, ly - 1, tf(500, 12.5), C.ink2);
      ly += 18;
    }
    if (r.quoteLines.length) {
      const qh = r.quoteLines.length * 17 + 10;
      fillRR(ctx, x + 60, ly - 8, w - 60 - 18, qh, 10, C.cardWarm);
      fillRR(ctx, x + 60, ly - 8, 3, qh, 1.5, dealBrand(d).color);
      let qy = ly + 6;
      for (const q of r.quoteLines) {
        text(ctx, q, x + 72, qy, tf(600, 13), C.ink2);
        qy += 17;
      }
    }
    if (r.step) {
      const s = r.step.toUpperCase();
      const sw = env.text.width(s, STEP_FONT) + 14;
      fillRR(ctx, x + w - 18 - sw, ry + 4, sw, 19, 9.5, C.bgDeep);
      text(ctx, s, x + w - 18 - sw / 2, ry + 17.5, STEP_FONT, C.ink2, 'center');
    }
    ry += r.h;
  });
}

function runsFor(d: DealView): string | null {
  if (d.days === undefined) return null;
  const n = Math.max(1, Math.round(d.days));
  return n === 1 ? 'Runs 1 day' : `Runs ${n} days`;
}

function leftFor(d: DealView): { text: string; urgent: boolean } {
  if (d.days !== undefined) {
    const n = Math.max(1, Math.round(d.days));
    return n <= 1 ? { text: 'Ends tonight', urgent: true } : { text: `${n} days left`, urgent: false };
  }
  const total = dealDuration(d);
  const f = total > 0 ? d.timeLeft / total : 1;
  return { text: `${countdown(d.timeLeft)} left`, urgent: f < 0.2 || d.timeLeft < 45 };
}

// ---------------------------------------------------------------- cards

function offerCard(env: Env, nodes: Node[], d: DealView, y: number): number {
  const W = env.width;
  const w = W - X * 2;
  const sc = stateChip(env, d);
  const round = roundLine(d.brand, d.sponsorRound);
  const roundLines = round ? env.text.wrap(round, tf(500, 13.5), w - 32 - 16, 3) : [];
  const lines = askLines(env, d, w);
  const askH = askHeight(lines, d);
  const rows = modRows(env, d, w, true);
  let cy = y + 80;
  const roundY = cy;
  if (roundLines.length) cy += roundLines.length * 18 + 16;
  const askY = cy;
  cy += askH + 8;
  const modsY = cy;
  cy += modsHeight(rows);
  const payY = cy + 6;
  const h = payY - y + 66 + 64;
  const runs = runsFor(d);
  nodes.push({
    x: X, y, w, h,
    draw: (g) => {
      card(g.ctx, X, y, w, h, 22);
      brandHead(env, g, d, X, y, w, sc.w);
      drawStateChip(g, sc, X + w - 16, y + 17);
      if (roundLines.length) {
        const b = dealBrand(d);
        fillRR(g.ctx, X + 16, roundY - 2, 3, roundLines.length * 18 + 4, 1.5, b.color);
        roundLines.forEach((l, i) => text(g.ctx, l, X + 28, roundY + 12 + i * 18, tf(500, 13.5), C.ink2));
      }
      askBlock(g, d, X, askY, w, lines);
      drawMods(env, g, d, rows, X, modsY, w, "What you'll live with", runs ? runs.replace('Runs', 'for') : '');
      g.ctx.fillStyle = C.lineSoft;
      g.ctx.fillRect(X + 16, payY - 2, w - 32, 1);
      text(g.ctx, 'Pays', X + 18, payY + 20, tf(700, 12), C.ink3);
      text(g.ctx, money(d.pay), X + 18, payY + 48, df(800, 28), C.moss);
      if (runs) {
        // Phase 2: offers lapse tonight; the deal runs in days.
        icon(g.ctx, 'moon', X + w - 18 - env.text.width('Answer by tonight', tf(700, 14)) - 22, payY + 32, 17, C.ink2, { fill: true });
        text(g.ctx, 'Answer by tonight', X + w - 18, payY + 46, tf(700, 14), C.ink2, 'right');
        text(g.ctx, runs, X + w - 18, payY + 20, tf(600, 12), C.ink3, 'right');
      } else {
        const urgent = d.timeLeft < 30;
        const tl = countdown(d.timeLeft);
        const tw = env.text.width(tl, tf(700, 14));
        icon(g.ctx, 'clock', X + w - 18 - tw - 22, payY + 32, 17, urgent ? C.ember : C.ink2, { weight: 2.2 });
        text(g.ctx, tl, X + w - 18, payY + 46, tf(700, 14), urgent ? C.ember : C.ink2, 'right');
        text(g.ctx, 'to decide', X + w - 18, payY + 20, tf(600, 12), C.ink3, 'right');
      }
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
  const sc = stateChip(env, d);
  const lines = askLines(env, d, w);
  const askH = askHeight(lines, d);
  const rows = modRows(env, d, w, false);
  const askY = y + 80;
  const modsY = askY + askH + 8;
  const py = modsY + modsHeight(rows) + 8;
  const h = py - y + 56;
  nodes.push({
    x: X, y, w, h,
    draw: (g) => {
      card(g.ctx, X, y, w, h, 22);
      brandHead(env, g, d, X, y, w, sc.w);
      drawStateChip(g, sc, X + w - 16, y + 17);
      askBlock(g, d, X, askY, w, lines);
      drawMods(env, g, d, rows, X, modsY, w, 'Living with', '');
      const left = leftFor(d);
      const col = left.urgent ? C.ember : C.ink;
      if (d.days === undefined) {
        const total = dealDuration(d);
        const f = total > 0 ? d.timeLeft / total : 1;
        bar(g.ctx, X + 18, py + 2, w - 36, 8, f, left.urgent ? C.ember : C.moss, C.bgDeep);
      } else {
        g.ctx.fillStyle = C.lineSoft;
        g.ctx.fillRect(X + 16, py + 4, w - 32, 1);
      }
      icon(g.ctx, d.days !== undefined ? 'moon' : 'clock', X + 18, py + 21, 16, left.urgent ? C.ember : C.ink2, { weight: 2.2, fill: d.days !== undefined });
      text(g.ctx, left.text, X + 40, py + 34, tf(700, 14), col);
      text(g.ctx, `Pays ${money(d.pay)}`, X + w - 18, py + 34, df(700, 17), C.moss, 'right');
    },
  });
  return h;
}
