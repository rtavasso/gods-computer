// Perchance's screens: the cams (cards with a live view, the feeder, what it's
// stocked with today, the weather and each market), one cam's page (markets
// with odds to tap, today's visitors, the last week's first visitors), My bets
// (open and settled, staked against returned, honestly) and the bet slip.

import { seedPile } from '../avian/icons.ts';
import { icon } from '../avian/icons.ts';
import { fillRR, photo, rrectPath, type G } from '../avian/draw.ts';
import { dayLabel, money } from '../avian/format.ts';
import type { BetView, CamView, MarketView, OutcomeView, PerchanceModel } from '../contract.ts';
import { camPicture } from './camview.ts';
import { camIcon, fit, fitShrink, liveDot, outline, pill, tickDisc, ticketIcon } from './draw.ts';
import { H, P, P_PAD, W, pd, pi, pt } from './theme.ts';
import type { PEnv, PNode, PScreen, Slip } from './ui.ts';
import {
  FINE_PRINT, SLIP_FINE_PRINT, birdColor, birdName, camClock, clockLeft, footerLine, netLine, oddsText, ownCamLines, seedWord, signedMoney,
  toReturn, watching,
} from './words.ts';

const X = P_PAD;
const CW = W - P_PAD * 2;

/** A cam may say what it earned you (asked of the sim; optional). */
type CamWithEarnings = CamView & { earns?: number };

// ---------------------------------------------------------------- lookups

export function findMarket(m: PerchanceModel, marketId: string): { cam: CamView; market: MarketView } | null {
  for (const cam of m.cams) {
    const market = cam.markets.find((x) => x.id === marketId);
    if (market) return { cam, market };
  }
  return null;
}

function openBets(m: PerchanceModel, marketId: string): BetView[] {
  return m.bets.filter((b) => b.marketId === marketId && b.state === 'open');
}

function favourite(market: MarketView): string | null {
  if (market.kind !== 'first' || market.outcomes.length < 2) return null;
  let best: OutcomeView | null = null;
  for (const o of market.outcomes) if (!best || o.odds < best.odds) best = o;
  return best?.id ?? null;
}

/** Can a bet be placed on this market from this phone right now? */
export function canBet(cam: CamView, market: MarketView): boolean {
  return !cam.mine && market.state === 'open' && market.closesIn > 0;
}

/** The pulsing ring's phase (0 … 1), stepped so the app redraws at most eight times a second for it. */
function pulse(g: G): number {
  g.tick();
  const t = Math.floor(g.t * 8) / 8;
  return (t % 1.4) / 1.4;
}

function sublineFor(m: PerchanceModel, market: MarketView): string {
  if (market.state === 'settled') return `Result: ${resultLabel(market)}`;
  if (market.state === 'closed') return 'Closed · waiting on the bird';
  if (!m.live) return "Open · the day hasn't started";
  if (market.closesIn <= 0) return 'Closing…';
  return `Closes in ${clockLeft(market.closesIn)}`;
}

function resultLabel(market: MarketView): string {
  const o = market.outcomes.find((x) => x.id === market.result);
  return o ? o.label : market.result ? birdName(market.result) : '—';
}

// ---------------------------------------------------------------- the picture

function camView(env: PEnv, g: G, cam: CamView, x: number, y: number, w: number, h: number, r: number | [number, number, number, number], big: boolean): void {
  const { ctx } = g;
  const m = env.model;
  const img = camPicture(cam);
  photo(g, img, x, y, w, h, r);
  if (!m.live && img) {
    // Off air: the cam still runs, in the dark.
    ctx.save();
    ctx.beginPath();
    rrectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = 'rgba(6, 10, 24, 0.55)';
    ctx.fill();
    ctx.restore();
  }
  // The feed's own marks: LIVE, watchers, the cam's clock, the bird on the feeder.
  const top = y + (big ? 14 : 12);
  let lx = x + 12;
  if (m.live) {
    const lw = 58;
    pill(ctx, lx, top, lw, 24, 'rgba(8, 10, 9, 0.62)');
    liveDot(ctx, lx + 14, top + 12, 4.2, pulse(g));
    fit(g, 'LIVE', lx + 24, top + 17, lw - 28, pd(800, 13), P.ink);
    lx += lw + 6;
  } else {
    const lw = 72;
    pill(ctx, lx, top, lw, 24, 'rgba(8, 10, 9, 0.62)');
    ctx.beginPath();
    ctx.arc(lx + 14, top + 12, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = P.ink3;
    ctx.fill();
    fit(g, 'OFF AIR', lx + 24, top + 17, lw - 28, pd(800, 13), P.ink2);
    lx += lw + 6;
  }
  const watch = watching(cam, m.timeOfDay, m.live);
  const ww = Math.min(w * 0.42, env.text.width(watch, pt(500, 12)) + 18);
  pill(ctx, lx, top, ww, 24, 'rgba(8, 10, 9, 0.5)');
  fit(g, watch, lx + 9, top + 16.5, ww - 18, pt(500, 12), 'rgba(238, 243, 236, 0.86)');
  if (cam.mine) {
    const bw = 84;
    pill(ctx, x + w - bw - 12, top, bw, 24, P.lime);
    fit(g, 'YOUR CAM', x + w - bw / 2 - 12, top + 17, bw - 16, pd(800, 13), P.limeInk, 'center');
  } else {
    fit(g, `CAM · ${camClock(m.timeOfDay)}`, x + w - 14, top + 16, 90, pd(600, 13), 'rgba(238, 243, 236, 0.82)', 'right');
  }
  const label = cam.now ? birdName(cam.now) : 'Feeder empty';
  const lead = cam.now ? 'On the feeder' : '';
  const font = pt(700, 13);
  const leadFont = pt(500, 12);
  const maxW = w - 24;
  const want = (lead ? env.text.width(lead, leadFont) + 8 : 0) + env.text.width(label, font) + (cam.now ? 20 : 0) + 22;
  const bw = Math.min(maxW, want);
  const by = y + h - (big ? 40 : 36);
  pill(ctx, x + 12, by, bw, 26, 'rgba(8, 10, 9, 0.6)');
  let tx = x + 23;
  if (cam.now) {
    ctx.beginPath();
    ctx.arc(tx + 4, by + 13, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = birdColor(cam.now);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    tx += 16;
  }
  const right = x + 12 + bw - 11;
  if (lead) tx += fit(g, lead, tx, by + 17.5, Math.max(1, right - tx), leadFont, 'rgba(238, 243, 236, 0.7)') + 6;
  fit(g, label, tx, by + 17.5, Math.max(1, right - tx), font, P.ink);
}

function stockChips(env: PEnv, g: G, cam: CamView, x: number, y: number, maxW: number): void {
  const { ctx } = g;
  const stock = `Stocked with ${seedWord(cam.seed)}`;
  const f = pt(700, 12.5);
  const sw = Math.min(maxW * 0.62, env.text.width(stock, f) + 46);
  pill(ctx, x, y, sw, 28, P.goldSoft);
  // A pale dish under the seed, so dark seed (nyjer) reads on the dark chip.
  ctx.beginPath();
  ctx.arc(x + 17, y + 14, 11, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(244, 196, 67, 0.32)';
  ctx.fill();
  seedPile(ctx, cam.seed, x + 5, y + 2, 24);
  fit(g, stock, x + 32, y + 18.5, sw - 42, f, P.gold);
  const wx = x + sw + 8;
  const wwant = env.text.width(cam.weather, pt(500, 12.5)) + 22;
  const ww = Math.min(maxW - sw - 8, wwant);
  if (ww > 30) {
    pill(ctx, wx, y, ww, 28, P.card3);
    fit(g, cam.weather, wx + 11, y + 18.5, ww - 22, pt(500, 12.5), P.ink2);
  }
}

// ---------------------------------------------------------------- cams

const PIC_H = 188;
const ROW_H = 54;

function cardHeight(cam: CamView): number {
  const rows = cam.mine ? 66 : cam.markets.length * ROW_H;
  return PIC_H + 108 + rows + 6;
}

export function buildCams(env: PEnv): PScreen {
  const m = env.model;
  const nodes: PNode[] = [];
  let y = 10;
  const sy = y;
  const liveCount = m.cams.filter((c) => !c.mine).length;
  nodes.push({
    x: X, y: sy, w: CW, h: 60,
    draw: (g) => {
      const { ctx } = g;
      fit(g, "TODAY'S SLATE", X, sy + 14, 150, pd(600, 13), P.ink3);
      fit(g, `Day ${m.day}`, X, sy + 44, 160, pi(30), P.ink);
      const label = m.live ? `${liveCount} CAMS LIVE` : 'BACK AT DAWN';
      const f = pd(800, 14);
      const lw = env.text.width(label, f) + (m.live ? 36 : 22);
      pill(ctx, X + CW - lw, sy + 24, lw, 28, m.live ? P.liveSoft : P.card2);
      if (m.live) liveDot(ctx, X + CW - lw + 15, sy + 38, 4.2, pulse(g));
      fit(g, label, X + CW - lw + (m.live ? 26 : 11), sy + 43, lw - (m.live ? 34 : 22), f, m.live ? P.live : P.ink2);
    },
  });
  y += 70;
  if (m.cams.length === 0) {
    nodes.push({
      x: X, y, w: CW, h: 120,
      draw: (g) => {
        fillRR(g.ctx, X, y, CW, 110, 18, P.card);
        fit(g, 'No cams on the slate today.', W / 2, y + 50, CW - 40, pd(800, 20), P.ink, 'center');
        fit(g, 'The birds are on a break. So are we.', W / 2, y + 76, CW - 40, pt(500, 14), P.ink2, 'center');
      },
    });
    y += 130;
  }
  for (const cam of m.cams) {
    const h = cardHeight(cam);
    camCard(env, nodes, cam, y, h);
    y += h + 14;
  }
  // The footer, in the house voice.
  const fl = env.text.wrap(footerLine(m.day), pt(500, 13), CW - 20, 3);
  const fy = y + 6;
  nodes.push({
    x: X, y: fy, w: CW, h: 40 + fl.length * 18,
    draw: (g) => {
      const { ctx } = g;
      ctx.fillStyle = P.line;
      ctx.fillRect(X + CW / 2 - 20, fy, 40, 2);
      fl.forEach((l, i) => fit(g, l, W / 2, fy + 26 + i * 18, CW - 20, pt(500, 13), P.ink3, 'center'));
      fit(g, FINE_PRINT, W / 2, fy + 32 + fl.length * 18, CW - 20, pt(500, 11.5), P.ink4, 'center');
    },
  });
  y = fy + 50 + fl.length * 18;
  return { key: 'cams', height: y + 10, nodes, title: null };
}

function camCard(env: PEnv, nodes: PNode[], cam: CamView, y: number, h: number): void {
  nodes.push({
    x: X, y, w: CW, h,
    hit: { id: `cam:${cam.id}`, press: 'fade', r: 20, run: () => env.push({ kind: 'cam', camId: cam.id }) },
    draw: (g) => {
      const { ctx } = g;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      fillRR(ctx, X, y, CW, h, 20, P.card);
      ctx.restore();
      if (cam.mine) outline(ctx, X, y, CW, h, 20, 'rgba(201, 242, 63, 0.35)', 1.2);
      camView(env, g, cam, X, y, CW, PIC_H, [20, 20, 0, 0], false);
      const ty = y + PIC_H;
      fit(g, cam.name, X + 16, ty + 34, CW - 32, pd(800, 25), P.ink);
      fit(g, cam.feeder, X + 16, ty + 56, CW - 32, pt(500, 14), P.ink2);
      stockChips(env, g, cam, X + 16, ty + 68, CW - 32);
      let ry = ty + 108;
      if (cam.mine) {
        const lines = ownCamLines((cam as CamWithEarnings).earns);
        ctx.fillStyle = P.line;
        ctx.fillRect(X + 16, ry, CW - 32, 1);
        icon(ctx, 'lock', X + 16, ry + 13, 18, P.lime, { weight: 2.2 });
        fit(g, lines.head, X + 42, ry + 27, CW - 58, pt(700, 14.5), P.ink);
        fit(g, 'It earns you a cut of what people stake on it', X + 42, ry + 47, CW - 58, pt(500, 12.5), P.ink2);
        return;
      }
      for (const market of cam.markets) {
        marketRow(env, g, market, ry);
        ry += ROW_H;
      }
    },
  });
}

function marketRow(env: PEnv, g: G, market: MarketView, y: number): void {
  const { ctx } = g;
  const m = env.model;
  ctx.fillStyle = P.line;
  ctx.fillRect(X + 16, y, CW - 32, 1);
  // State mark.
  const cx = X + 24;
  const cy = y + 27;
  if (market.state === 'open' && m.live) liveDot(ctx, cx, cy, 4, pulse(g), P.lime);
  else if (market.state === 'open') {
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fillStyle = P.lime;
    ctx.fill();
  } else if (market.state === 'closed') {
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.strokeStyle = P.ink3;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else tickDisc(ctx, cx, cy, 7, P.card3, P.ink);
  // Right side: what's on offer, or the result.
  let rightW = 0;
  const rx = X + CW - 16;
  if (market.state === 'settled') {
    rightW = 0;
  } else if (market.kind === 'shows') {
    const yes = market.outcomes.find((o) => o.id === 'yes');
    if (yes) {
      const t = oddsText(yes.odds);
      rightW = Math.max(env.text.width(t, pd(800, 20)), 28) + 4;
      fit(g, t, rx, cy + 7, 60, pd(800, 20), market.state === 'open' ? P.lime : P.ink3, 'right');
      fit(g, 'YES', rx - rightW - 2, cy + 6, 30, pd(800, 12), P.ink3, 'right');
      rightW += 34;
    }
  } else {
    let top = 0;
    for (const o of market.outcomes) top = Math.max(top, o.odds);
    if (top > 0) {
      const t = oddsText(top);
      rightW = Math.max(env.text.width(t, pd(800, 20)), 28) + 4;
      fit(g, t, rx, cy + 7, 60, pd(800, 20), market.state === 'open' ? P.lime : P.ink3, 'right');
      fit(g, 'UP TO', rx - rightW - 2, cy + 6, 40, pd(800, 12), P.ink3, 'right');
      rightW += 44;
    }
  }
  const tx = X + 40;
  const maxW = CW - 56 - rightW - 8;
  const mine = openBets(m, market.id);
  let titleW = maxW;
  if (mine.length > 0) {
    const tag = 'YOUR BET';
    const tw = env.text.width(tag, pd(800, 11)) + 14;
    titleW = maxW - tw - 6;
    const drawn = fitShrink(g, market.title, tx, y + 23, titleW, 700, 14.5, 12.5, P.ink);
    pill(ctx, tx + drawn + 6, y + 10, tw, 18, P.limeSoft);
    fit(g, tag, tx + drawn + 6 + tw / 2, y + 23, tw - 10, pd(800, 11), P.lime, 'center');
  } else fitShrink(g, market.title, tx, y + 23, titleW, 700, 14.5, 12.5, P.ink);
  fit(g, sublineFor(m, market), tx, y + 42, maxW, pt(500, 12.5), market.state === 'settled' ? P.ink : P.ink2);
}

// ---------------------------------------------------------------- one cam

export function buildCam(env: PEnv, camId: string): PScreen {
  const m = env.model;
  const cam = m.cams.find((c) => c.id === camId);
  const nodes: PNode[] = [];
  if (!cam) {
    nodes.push({
      x: X, y: 40, w: CW, h: 80,
      draw: (g) => fit(g, 'This cam is off the slate.', W / 2, 80, CW, pd(800, 20), P.ink2, 'center'),
    });
    return { key: `cam:${camId}`, height: 200, nodes, title: 'Cam', back: true };
  }
  let y = 8;
  const py = y;
  const picH = 218;
  nodes.push({ x: X, y: py, w: CW, h: picH, draw: (g) => camView(env, g, cam, X, py, CW, picH, 20, true) });
  y += picH + 16;
  // Where it is and what's in it.
  const feederLines = env.text.wrap(cam.feeder, pt(500, 15), CW, 2);
  const iy = y;
  nodes.push({
    x: X, y: iy, w: CW, h: 40 + feederLines.length * 20 + 40,
    draw: (g) => {
      fit(g, cam.name, X, iy + 26, CW, pd(800, 30), P.ink);
      feederLines.forEach((l, i) => fit(g, l, X, iy + 50 + i * 20, CW, pt(500, 15), P.ink2));
      stockChips(env, g, cam, X, iy + 60 + (feederLines.length - 1) * 20, CW);
    },
  });
  y += 40 + feederLines.length * 20 + 50;
  if (cam.mine) {
    const lines = ownCamLines((cam as CamWithEarnings).earns);
    const body = env.text.wrap(lines.body, pt(500, 14), CW - 70, 4);
    const oy = y;
    const oh = 56 + body.length * 19;
    nodes.push({
      x: X, y: oy, w: CW, h: oh,
      draw: (g) => {
        const { ctx } = g;
        fillRR(ctx, X, oy, CW, oh, 18, P.limeSoft);
        outline(ctx, X, oy, CW, oh, 18, 'rgba(201, 242, 63, 0.4)');
        ctx.beginPath();
        ctx.arc(X + 30, oy + 30, 16, 0, Math.PI * 2);
        ctx.fillStyle = P.lime;
        ctx.fill();
        icon(ctx, 'lock', X + 21, oy + 21, 18, P.limeInk, { weight: 2.4 });
        fit(g, lines.head, X + 56, oy + 30, CW - 70, pd(800, 18), P.ink);
        body.forEach((l, i) => fit(g, l, X + 56, oy + 52 + i * 19, CW - 70, pt(500, 14), P.ink2));
      },
    });
    y += oh + 16;
  }
  for (const market of cam.markets) y = marketCard(env, nodes, cam, market, y);
  // The fine print: the edge, in plain sight.
  const edge = env.text.wrap('Odds come from the crowd, which prices birds by how common they are. The crowd does not read the feeder.', pt(500, 12.5), CW - 8, 3);
  const ey = y;
  nodes.push({
    x: X, y: ey, w: CW, h: edge.length * 17 + 8,
    draw: (g) => edge.forEach((l, i) => fit(g, l, X + 4, ey + 12 + i * 17, CW - 8, pt(500, 12.5), P.ink3)),
  });
  y += edge.length * 17 + 24;
  y = visitorsSection(env, nodes, cam, y);
  y = historySection(env, nodes, cam, y);
  return { key: `cam:${cam.id}`, height: y + 16, nodes, title: cam.name, back: true };
}

const TILE_H = 66;
const TILE_GAP = 8;

function marketCard(env: PEnv, nodes: PNode[], cam: CamView, market: MarketView, y: number): number {
  const m = env.model;
  const cols = market.kind === 'shows' ? Math.max(1, market.outcomes.length) : 2;
  const rows = Math.ceil(market.outcomes.length / cols);
  const titleLines = env.text.wrap(market.title, pd(800, 21), CW - 32, 2);
  const headH = 22 + titleLines.length * 24 + 30;
  const h = headH + rows * (TILE_H + TILE_GAP) + 10;
  const y0 = y;
  const fav = favourite(market);
  const mineBets = m.bets.filter((b) => b.marketId === market.id);
  nodes.push({
    x: X, y: y0, w: CW, h,
    draw: (g) => {
      const { ctx } = g;
      fillRR(ctx, X, y0, CW, h, 20, P.card);
      titleLines.forEach((l, i) => fit(g, l, X + 16, y0 + 36 + i * 24, CW - 32, pd(800, 21), P.ink));
      // State pill and countdown.
      const sy = y0 + 22 + titleLines.length * 24 + 2;
      const open = market.state === 'open';
      const label = market.state === 'settled' ? 'SETTLED' : market.state === 'closed' ? 'CLOSED' : 'OPEN';
      const f = pd(800, 12);
      const lw = env.text.width(label, f) + (open ? 28 : 18);
      pill(ctx, X + 16, sy, lw, 22, open ? P.limeSoft : market.state === 'settled' ? P.card3 : P.card2);
      if (open) {
        if (m.live) liveDot(ctx, X + 28, sy + 11, 3.6, pulse(g), P.lime);
        else {
          ctx.beginPath();
          ctx.arc(X + 28, sy + 11, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = P.lime;
          ctx.fill();
        }
      }
      fit(g, label, X + 16 + (open ? 22 : 9), sy + 15.5, lw - (open ? 26 : 18), f, open ? P.lime : P.ink2);
      fit(g, sublineFor(m, market), X + 16 + lw + 10, sy + 15.5, CW - 32 - lw - 10, pt(500, 13), P.ink2);
    },
  });
  const tw = (CW - 32 - TILE_GAP * (cols - 1)) / cols;
  market.outcomes.forEach((o, i) => {
    const tx = X + 16 + (i % cols) * (tw + TILE_GAP);
    const ty = y0 + headH + Math.floor(i / cols) * (TILE_H + TILE_GAP);
    const can = canBet(cam, market);
    const bets = mineBets.filter((b) => b.pick === o.id);
    nodes.push({
      x: tx, y: ty, w: tw, h: TILE_H,
      hit: { id: `out:${market.id}:${o.id}`, press: 'scale', disabled: !can, run: () => env.openSlip(market.id, o.id) },
      draw: (g) => outcomeTile(env, g, market, o, tx, ty, tw, TILE_H, { can, fav: fav === o.id, bets }),
    });
  });
  return y + h + 12;
}

function outcomeTile(env: PEnv, g: G, market: MarketView, o: OutcomeView, x: number, y: number, w: number, h: number, st: { can: boolean; fav: boolean; bets: BetView[] }): void {
  const { ctx } = g;
  const settled = market.state === 'settled';
  const won = settled && market.result === o.id;
  const selected = env.ui.sheet?.marketId === market.id && env.ui.sheet.outcomeId === o.id;
  const bg = won ? P.winSoft : selected ? P.limeSoft : P.card2;
  fillRR(ctx, x, y, w, h, 14, bg);
  if (selected) outline(ctx, x, y, w, h, 14, P.lime, 1.5);
  else if (won) outline(ctx, x, y, w, h, 14, P.win, 1.5);
  else if (st.bets.length > 0) outline(ctx, x, y, w, h, 14, 'rgba(201, 242, 63, 0.45)', 1.2);
  const dim = settled ? !won : !st.can;
  const labelColor = dim ? P.ink3 : P.ink;
  const oddsColor = won ? P.win : dim ? P.ink3 : P.lime;
  let lx = x + 12;
  if (o.id !== 'yes' && o.id !== 'no' && o.id !== 'other') {
    ctx.beginPath();
    ctx.arc(lx + 4, y + 20, 4, 0, Math.PI * 2);
    ctx.fillStyle = birdColor(o.id);
    ctx.globalAlpha = dim ? 0.5 : 1;
    ctx.fill();
    ctx.globalAlpha = 1;
    lx += 14;
  }
  // Top right: FAV, or the winner's tick.
  let tagW = 0;
  if (won) {
    tickDisc(ctx, x + w - 18, y + 18, 9, P.win, P.limeInk);
    tagW = 26;
  } else if (st.fav && !settled) {
    const f = pd(800, 11);
    tagW = env.text.width('FAV', f) + 12;
    pill(ctx, x + w - 10 - tagW, y + 10, tagW, 18, P.card3);
    fit(g, 'FAV', x + w - 10 - tagW / 2, y + 23, tagW - 8, f, P.ink2, 'center');
    tagW += 6;
  }
  fitShrink(g, o.label, lx, y + 25, x + w - 10 - tagW - lx, 700, 14, 11.5, labelColor);
  const odds = oddsText(o.odds);
  const ow = fit(g, odds, x + 12, y + h - 13, w * 0.55, pd(800, 26), oddsColor);
  // Bottom right: your stake on it.
  if (st.bets.length > 0) {
    const staked = st.bets.reduce((s, b) => s + b.stake, 0);
    const state = st.bets[0]?.state;
    const t = state === 'won' ? 'WON' : state === 'lost' ? 'LOST' : `YOURS ${money(staked)}`;
    fit(g, t, x + w - 12, y + h - 14, Math.max(10, w - 24 - ow - 8), pd(800, 12.5), state === 'lost' ? P.lose : state === 'won' ? P.win : P.lime, 'right');
  }
}

function visitorsSection(env: PEnv, nodes: PNode[], cam: CamView, y: number): number {
  const y0 = y;
  // Lay the chips out in rows.
  const f = pt(700, 13);
  const chips: { x: number; y: number; w: number; id: string; n: number }[] = [];
  let cx = 0;
  let cy = 0;
  cam.visitors.forEach((id, i) => {
    const w = Math.min(CW, env.text.width(birdName(id), f) + env.text.width(String(i + 1), pd(800, 12)) + 44);
    if (cx > 0 && cx + w > CW) {
      cx = 0;
      cy += 38;
    }
    chips.push({ x: cx, y: cy, w, id, n: i + 1 });
    cx += w + 8;
  });
  const bodyH = chips.length ? cy + 32 : 22;
  const h = 34 + bodyH + 8;
  nodes.push({
    x: X, y: y0, w: CW, h,
    draw: (g) => {
      const { ctx } = g;
      fit(g, 'Today at the feeder', X, y0 + 20, CW - 80, pd(800, 19), P.ink);
      fit(g, `${cam.visitors.length} so far`, X + CW, y0 + 20, 76, pt(500, 13), P.ink3, 'right');
      if (chips.length === 0) {
        fit(g, env.model.live ? 'Nobody yet. Something will come.' : 'Nobody yet today.', X, y0 + 48, CW, pt(500, 14), P.ink2);
        return;
      }
      for (const c of chips) {
        const x = X + c.x;
        const yy = y0 + 32 + c.y;
        pill(ctx, x, yy, c.w, 30, P.card);
        fit(g, String(c.n), x + 12, yy + 20, 16, pd(800, 12), P.ink3);
        const nw = env.text.width(String(c.n), pd(800, 12));
        ctx.beginPath();
        ctx.arc(x + 20 + nw, yy + 15, 4, 0, Math.PI * 2);
        ctx.fillStyle = birdColor(c.id);
        ctx.fill();
        fit(g, birdName(c.id), x + 29 + nw, yy + 20, c.w - 40 - nw, f, P.ink);
      }
    },
  });
  return y + h + 14;
}

function historySection(env: PEnv, nodes: PNode[], cam: CamView, y: number): number {
  const m = env.model;
  const rows = cam.history.slice(0, 7);
  const y0 = y;
  const h = 34 + Math.max(1, rows.length) * 34 + 6;
  nodes.push({
    x: X, y: y0, w: CW, h,
    draw: (g) => {
      const { ctx } = g;
      fit(g, 'First visitors, last 7 days', X, y0 + 20, CW, pd(800, 19), P.ink);
      if (rows.length === 0) {
        fit(g, 'No history yet. This cam is new.', X, y0 + 50, CW, pt(500, 14), P.ink2);
        return;
      }
      rows.forEach((id, i) => {
        const ry = y0 + 34 + i * 34;
        fillRR(ctx, X, ry, CW, 30, 10, i % 2 === 0 ? P.card : 'rgba(0,0,0,0)');
        fit(g, dayLabel(m.day, m.day - 1 - i), X + 12, ry + 20, 110, pt(500, 13), P.ink3);
        ctx.beginPath();
        ctx.arc(X + 132, ry + 15, 4, 0, Math.PI * 2);
        ctx.fillStyle = birdColor(id);
        ctx.fill();
        fit(g, birdName(id), X + 142, ry + 20, CW - 154, pt(700, 13.5), P.ink);
      });
    },
  });
  return y + h + 10;
}

// ---------------------------------------------------------------- my bets

export function buildBets(env: PEnv): PScreen {
  const m = env.model;
  const nodes: PNode[] = [];
  let y = 10;
  const sy = y;
  const net = m.returned - m.staked;
  const nl = env.text.wrap(netLine(m.staked, m.returned), pt(500, 13.5), CW - 32, 2);
  const sh = 108 + nl.length * 18;
  nodes.push({
    x: X, y: sy, w: CW, h: sh,
    draw: (g) => {
      const { ctx } = g;
      fillRR(ctx, X, sy, CW, sh, 20, P.card);
      const cols: { l: string; v: string; c: string }[] = [
        { l: 'STAKED', v: money(m.staked), c: P.ink },
        { l: 'RETURNED', v: money(m.returned), c: P.ink },
        { l: 'NET', v: signedMoney(net), c: net < 0 ? P.lose : net > 0 ? P.win : P.ink },
      ];
      const cw = (CW - 32) / 3;
      cols.forEach((c, i) => {
        const cx = X + 16 + cw * i;
        fit(g, c.l, cx, sy + 30, cw - 8, pd(600, 12.5), P.ink3);
        fit(g, c.v, cx, sy + 64, cw - 8, pd(800, 28), c.c);
      });
      ctx.fillStyle = P.line;
      ctx.fillRect(X + 16, sy + 82, CW - 32, 1);
      nl.forEach((l, i) => fit(g, l, X + 16, sy + 104 + i * 18, CW - 32, pt(500, 13.5), P.ink2));
    },
  });
  y += sh + 18;
  const open = m.bets.filter((b) => b.state === 'open');
  const settled = m.bets.filter((b) => b.state !== 'open');
  if (m.bets.length === 0) {
    const ey = y;
    nodes.push({
      x: X, y: ey, w: CW, h: 210,
      draw: (g) => {
        const { ctx } = g;
        ctx.beginPath();
        ctx.arc(W / 2, ey + 56, 38, 0, Math.PI * 2);
        ctx.fillStyle = P.card;
        ctx.fill();
        ticketIcon(ctx, W / 2 - 20, ey + 36, 40, P.ink3, false);
        fit(g, 'Nothing riding on anything.', W / 2, ey + 128, CW, pd(800, 22), P.ink, 'center');
        fit(g, 'Pick a cam. Pick a bird.', W / 2, ey + 154, CW, pt(500, 14), P.ink2, 'center');
        fit(g, 'The crowd is waiting to be wrong.', W / 2, ey + 174, CW, pt(500, 14), P.ink2, 'center');
      },
    });
    return { key: 'bets', height: ey + 230, nodes, title: 'My bets' };
  }
  y = sectionHead(nodes, y, 'Open', open.length);
  if (open.length === 0) {
    const ey = y;
    nodes.push({ x: X, y: ey, w: CW, h: 30, draw: (g) => fit(g, 'Nothing open. The feeders are quiet without you.', X, ey + 18, CW, pt(500, 14), P.ink2) });
    y += 40;
  }
  for (const b of open) {
    const by = y;
    nodes.push({
      x: X, y: by, w: CW, h: 104,
      hit: { id: `bet:${b.id}`, press: 'fade', r: 18, run: () => openBetCam(env, b) },
      draw: (g) => openBetCard(env, g, b, by),
    });
    y += 114;
  }
  y += 8;
  y = sectionHead(nodes, y, 'Settled', settled.length);
  let lastDay = -1;
  for (const b of settled) {
    if (b.day !== lastDay) {
      lastDay = b.day;
      const dy = y;
      const label = dayLabel(m.day, b.day);
      nodes.push({ x: X, y: dy, w: CW, h: 26, draw: (g) => fit(g, label.toUpperCase(), X + 4, dy + 16, CW, pd(600, 12.5), P.ink3) });
      y += 28;
    }
    const ry = y;
    nodes.push({ x: X, y: ry, w: CW, h: 64, draw: (g) => settledRow(env, g, b, ry) });
    y += 70;
  }
  if (settled.length === 0) {
    const ey = y;
    nodes.push({ x: X, y: ey, w: CW, h: 30, draw: (g) => fit(g, 'Nothing settled yet.', X, ey + 18, CW, pt(500, 14), P.ink2) });
    y += 40;
  }
  return { key: 'bets', height: y + 16, nodes, title: 'My bets' };
}

function openBetCam(env: PEnv, b: BetView): void {
  const hit = findMarket(env.model, b.marketId);
  if (!hit) return;
  env.go('cams');
  env.ui.stack.cams.length = 0;
  env.push({ kind: 'cam', camId: hit.cam.id });
}

function sectionHead(nodes: PNode[], y: number, title: string, n: number): number {
  nodes.push({
    x: X, y, w: CW, h: 34,
    draw: (g) => {
      const tw = fit(g, title, X + 2, y + 22, CW - 60, pd(800, 21), P.ink);
      fit(g, String(n), X + 2 + tw + 8, y + 22, 50, pd(800, 21), P.ink3);
    },
  });
  return y + 40;
}

function openBetCard(env: PEnv, g: G, b: BetView, y: number): void {
  const { ctx } = g;
  fillRR(ctx, X, y, CW, 104, 18, P.card);
  outline(ctx, X, y, CW, 104, 18, 'rgba(201, 242, 63, 0.25)');
  fit(g, `${b.camName} · ${b.title}`, X + 16, y + 24, CW - 120, pt(500, 12.5), P.ink2);
  const live = env.model.live;
  const st = live ? 'LIVE' : 'WAITING';
  const f = pd(800, 12);
  const sw = env.text.width(st, f) + (live ? 26 : 16);
  pill(ctx, X + CW - 16 - sw, y + 10, sw, 22, live ? P.liveSoft : P.card2);
  if (live) liveDot(ctx, X + CW - 16 - sw + 11, y + 21, 3.4, pulse(g));
  fit(g, st, X + CW - 16 - sw + (live ? 19 : 8), y + 25.5, sw - (live ? 22 : 16), f, live ? P.live : P.ink2);
  fit(g, b.pickLabel, X + 16, y + 56, CW - 120, pd(800, 26), P.ink);
  fit(g, oddsText(b.odds), X + CW - 16, y + 56, 90, pd(800, 26), P.lime, 'right');
  ctx.fillStyle = P.line;
  ctx.fillRect(X + 16, y + 70, CW - 32, 1);
  fit(g, `Stake ${money(b.stake)}`, X + 16, y + 92, (CW - 32) / 2, pt(700, 13.5), P.ink2);
  fit(g, `To return ${money(toReturn(b.stake, b.odds))}`, X + CW - 16, y + 92, (CW - 32) / 2, pt(700, 13.5), P.ink, 'right');
}

function settledRow(env: PEnv, g: G, b: BetView, y: number): void {
  const { ctx } = g;
  const won = b.state === 'won';
  fillRR(ctx, X, y, CW, 64, 16, P.card);
  const tag = won ? 'WON' : 'LOST';
  const f = pd(800, 12.5);
  const tw = 48;
  pill(ctx, X + 12, y + 21, tw, 22, won ? P.winSoft : P.loseSoft);
  fit(g, tag, X + 12 + tw / 2, y + 36.5, tw - 10, f, won ? P.win : P.lose, 'center');
  const amount = won ? signedMoney(b.payout - b.stake) : signedMoney(-b.stake);
  const aw = Math.min(110, env.text.width(amount, pd(800, 20)) + 4);
  fit(g, amount, X + CW - 14, y + 31, 110, pd(800, 20), won ? P.win : P.lose, 'right');
  fit(g, won ? `paid ${money(b.payout)}` : `at ${oddsText(b.odds)}`, X + CW - 14, y + 50, 110, pt(500, 12), P.ink3, 'right');
  const tx = X + 12 + tw + 12;
  const maxW = CW - (tx - X) - aw - 22;
  fit(g, b.pickLabel, tx, y + 28, maxW, pt(700, 15), P.ink);
  fit(g, `${b.title} · ${b.camName}`, tx, y + 48, maxW, pt(500, 12.5), P.ink2);
}

// ---------------------------------------------------------------- the bet slip

export interface SlipLayout {
  top: number;
  nodes: PNode[];
}

const STANDARD = new Set([10, 25, 100, 500]);

/** The stake chips' labels: a stake that isn't a standard chip is all you have. */
export function stakeLabel(v: number, money0: number): { top: string | null; main: string } {
  if (!STANDARD.has(v) && v === money0) return { top: 'ALL IN', main: money(v) };
  return { top: null, main: money(v) };
}

/** The stake a slip starts on: the last stake you bet if it's still on offer, else the smallest. */
export function defaultStake(stakes: readonly number[], last: number | null): number | null {
  if (stakes.length === 0) return null;
  if (last !== null && stakes.includes(last)) return last;
  return stakes[0] ?? null;
}

export function buildSlip(env: PEnv, slip: Slip, place: () => void, close: () => void, choose: (v: number) => void): SlipLayout {
  const m = env.model;
  const nodes: PNode[] = [];
  const hit = findMarket(m, slip.marketId);
  const top = H - 520;
  const SX = 20;
  const SW = W - SX * 2;
  nodes.push({
    x: 0, y: top, w: W, h: H - top,
    hit: { id: 'slip', press: 'none' },
    draw: (g) => {
      const { ctx } = g;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 30;
      ctx.beginPath();
      rrectPath(ctx, 0, top, W, H - top + 40, [28, 28, 0, 0]);
      ctx.fillStyle = P.bar;
      ctx.fill();
      ctx.restore();
      outline(ctx, 0, top, W, H - top + 40, 28, P.lineStrong);
      fillRR(ctx, W / 2 - 22, top + 9, 44, 5, 2.5, 'rgba(238,243,236,0.25)');
      fit(g, 'BET SLIP', SX, top + 50, 200, pi(26), P.ink);
    },
  });
  nodes.push({
    x: W - 64, y: top + 18, w: 48, h: 48,
    hit: { id: 'slip:close', press: 'scale', run: close },
    draw: (g) => {
      fillRR(g.ctx, W - 56, top + 24, 34, 34, 17, P.card2);
      icon(g.ctx, 'close', W - 47, top + 33, 16, P.ink2, { weight: 2.6 });
    },
  });
  if (!hit) {
    nodes.push({ x: SX, y: top + 80, w: SW, h: 60, draw: (g) => fit(g, 'That market is gone.', SX, top + 110, SW, pt(500, 15), P.ink2) });
    return { top, nodes };
  }
  const { cam, market } = hit;
  const outcome = market.outcomes.find((o) => o.id === slip.outcomeId);
  const odds = outcome?.odds ?? 0;
  const can = canBet(cam, market) && !!outcome;
  // The pick.
  const py = top + 72;
  nodes.push({
    x: SX, y: py, w: SW, h: 96,
    draw: (g) => {
      const { ctx } = g;
      fillRR(ctx, SX, py, SW, 96, 18, P.card);
      fitShrink(g, `${cam.name} · ${market.title}`, SX + 16, py + 26, SW - 32 - 56, 500, 13, 11.5, P.ink2);
      const ow = fit(g, oddsText(odds), SX + SW - 16, py + 72, 110, pd(800, 38), can ? P.lime : P.ink3, 'right');
      fit(g, outcome?.label ?? '—', SX + 16, py + 70, SW - 32 - ow - 12, pd(800, 28), P.ink);
      fit(g, 'ODDS', SX + SW - 16, py + 34, 60, pd(600, 11.5), P.ink3, 'right');
    },
  });
  // Stake chips.
  const cy = py + 112;
  const stakes = m.stakes.filter((v) => v > 0 && v <= m.money);
  nodes.push({ x: SX, y: cy, w: SW, h: 24, draw: (g) => fit(g, 'STAKE', SX + 2, cy + 14, 100, pd(600, 12.5), P.ink3) });
  if (stakes.length === 0) {
    nodes.push({
      x: SX, y: cy + 24, w: SW, h: 56,
      draw: (g) => {
        fillRR(g.ctx, SX, cy + 24, SW, 56, 16, P.card);
        fit(g, "You're out of money. Perchance believes in you.", SX + 16, cy + 57, SW - 32, pt(500, 14), P.ink2);
      },
    });
  } else {
    const n = stakes.length;
    const gap = 8;
    const chipW = (SW - gap * (n - 1)) / n;
    stakes.forEach((v, i) => {
      const x = SX + i * (chipW + gap);
      const on = slip.stake === v;
      const lab = stakeLabel(v, m.money);
      nodes.push({
        x, y: cy + 24, w: chipW, h: 56,
        hit: { id: `stake:${v}`, press: 'scale', disabled: !can, run: () => choose(v) },
        draw: (g) => {
          const { ctx } = g;
          fillRR(ctx, x, cy + 24, chipW, 56, 16, on ? P.lime : P.card2);
          if (!on) outline(ctx, x, cy + 24, chipW, 56, 16, P.lineStrong);
          const col = on ? P.limeInk : can ? P.ink : P.ink3;
          if (lab.top) {
            fit(g, lab.top, x + chipW / 2, cy + 46, chipW - 10, pd(800, 11.5), on ? P.limeInk : P.lime, 'center');
            fit(g, lab.main, x + chipW / 2, cy + 68, chipW - 10, pd(800, 18), col, 'center');
          } else fit(g, lab.main, x + chipW / 2, cy + 59, chipW - 10, pd(800, 21), col, 'center');
        },
      });
    });
  }
  // What it returns.
  const ry = cy + 96;
  const stake = slip.stake !== null && stakes.includes(slip.stake) ? slip.stake : null;
  nodes.push({
    x: SX, y: ry, w: SW, h: 70,
    draw: (g) => {
      const { ctx } = g;
      ctx.fillStyle = P.line;
      ctx.fillRect(SX, ry, SW, 1);
      fit(g, 'To return', SX + 2, ry + 34, 140, pt(500, 15), P.ink2);
      const ret = stake !== null ? toReturn(stake, odds) : 0;
      fit(g, stake !== null ? money(ret) : '—', SX + SW - 2, ry + 40, 200, pd(800, 34), P.ink, 'right');
      if (stake !== null) fit(g, `Profit ${signedMoney(ret - stake)} if it comes in`, SX + SW - 2, ry + 62, 240, pt(700, 12.5), P.win, 'right');
    },
  });
  // Place it.
  const by = ry + 84;
  const ready = can && stake !== null;
  const label = !can ? (cam.mine ? 'YOUR OWN CAM' : 'MARKET CLOSED') : stake === null ? (stakes.length ? 'CHOOSE A STAKE' : 'NOTHING TO BET') : `PLACE BET · ${money(stake)}`;
  const action = ready && outcome ? { kind: 'bet' as const, marketId: market.id, outcomeId: outcome.id, stake: stake as number } : undefined;
  nodes.push({
    x: SX, y: by, w: SW, h: 58,
    hit: { id: 'slip:place', press: 'none', disabled: !ready, ...(action ? { action } : {}), run: place },
    draw: (g, pressed) => {
      const { ctx } = g;
      ctx.save();
      if (pressed && ready) {
        ctx.translate(SX + SW / 2, by + 29);
        ctx.scale(0.97, 0.97);
        ctx.translate(-(SX + SW / 2), -(by + 29));
      }
      if (ready) {
        ctx.save();
        ctx.shadowColor = 'rgba(201, 242, 63, 0.35)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 4;
        fillRR(ctx, SX, by, SW, 58, 29, P.lime);
        ctx.restore();
      } else fillRR(ctx, SX, by, SW, 58, 29, P.card2);
      fit(g, label, SX + SW / 2, by + 37, SW - 40, pi(22), ready ? P.limeInk : P.ink3, 'center');
      ctx.restore();
    },
  });
  nodes.push({ x: SX, y: by + 66, w: SW, h: 30, draw: (g) => fit(g, SLIP_FINE_PRINT, W / 2, by + 86, SW, pt(500, 12), P.ink3, 'center') });
  return { top, nodes };
}

export { camIcon, ticketIcon };
