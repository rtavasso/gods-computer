// The field's interface, drawn in field pixels with the room's bitmap font:
// the HELD and LOOSE counters, the recipes panel, a machine's menu on a dotted
// line, tooltips, the BACK key and the cursor. Nothing here is HTML. Each draw
// returns the regions a click can land on.
import { hash2, type PixBuf } from '../room/pixbuf.ts';
import { measure, text, wrap } from '../room/font.ts';
import * as N from './numbers.ts';
import { INK, drawCondenser, drawGenerator, dottedCircle, type View } from './render.ts';
import {
  canAfford,
  canPlace,
  canPress,
  canUpgrade,
  isBuilt,
  isUniverse,
  machineR,
  pressCost,
  priceLabel,
  reach,
  reachCap,
  recipes,
  upgradeCost,
  type Machine,
  type MachineKind,
  type Sim,
} from './sim.ts';

type Rgb = readonly [number, number, number];

export type Action =
  | { type: 'recipe'; kind: MachineKind }
  | { type: 'upgrade'; id: number }
  | { type: 'press'; id: number }
  | { type: 'enter'; id: number }
  | { type: 'back' }
  /** A panel or a greyed row: takes the click and does nothing. */
  | { type: 'none' };

export interface Hit {
  x: number;
  y: number;
  w: number;
  h: number;
  action: Action;
}

export interface Tip {
  text: string;
  /** Buffer pixel the tip points at, or null for a tip that stands alone. */
  at: { x: number; y: number } | null;
  /** Where to put the box when it has no anchor: top or bottom centre. */
  place?: 'top' | 'bottom';
}

export interface UiState {
  placing: MachineKind | null;
  menu: number | null;
  cursor: { x: number; y: number; visible: boolean; down: boolean };
  tips: Tip[];
}

export const NAMES: Record<MachineKind, string> = { gen: 'GENERATOR', cond: 'CONDENSER', universe: 'UNIVERSE', large: 'LARGE UNIVERSE' };
/** Recipe names on a window too narrow for the full ones. */
const SHORT: Record<MachineKind, string> = { ...NAMES, large: 'LARGE' };
const CAP = 7;
const ROW = 10;

function put(buf: PixBuf, x: number, y: number, c: Rgb, a = 1): void {
  if (x < 0 || y < 0 || x >= buf.w || y >= buf.h) return;
  const i = (y * buf.w + x) * 4;
  const d = buf.data;
  d[i] = (d[i] ?? 0) + (c[0] - (d[i] ?? 0)) * a;
  d[i + 1] = (d[i + 1] ?? 0) + (c[1] - (d[i + 1] ?? 0)) * a;
  d[i + 2] = (d[i + 2] ?? 0) + (c[2] - (d[i + 2] ?? 0)) * a;
  d[i + 3] = 255;
}

/** A box backed with dark dots and edged with a broken grain border. */
export function panel(buf: PixBuf, x: number, y: number, w: number, h: number, seed = 0): void {
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) put(buf, xx, yy, INK.dark, (xx + yy) & 1 ? 0.62 : 0.9);
  const edge = (xx: number, yy: number, k: number): void => {
    if ((k >> 1) & 1 || hash2(xx, yy, seed + 41) < 0.12) return;
    const v = 120 + hash2(xx, yy, seed + 42) * 70;
    put(buf, xx, yy, [v, v, v + 10]);
  };
  for (let k = 0; k < w; k++) {
    edge(x + k, y, k);
    edge(x + k, y + h - 1, k);
  }
  for (let k = 0; k < h; k++) {
    edge(x, y + k, k);
    edge(x + w - 1, y + k, k);
  }
}

export function dottedLine(buf: PixBuf, x0: number, y0: number, x1: number, y1: number, c: Rgb): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let k = 0; k <= n; k += 2) {
    const u = n ? k / n : 0;
    put(buf, Math.round(x0 + (x1 - x0) * u), Math.round(y0 + (y1 - y0) * u), c);
  }
}

function textRight(buf: PixBuf, right: number, y: number, s: string, c: Rgb, scale = 1): void {
  text(buf, right - measure(s) * scale, y, s, c, scale);
}

type Rect = { x: number; y: number; w: number; h: number };

function counterRows(sim: Sim): [string, number, Rgb][] {
  const rows: [string, number, Rgb][] = [];
  if (sim.seen.held) rows.push(['HELD', sim.held, INK.white]);
  if (sim.seen.loose) rows.push(['LOOSE', sim.free, INK.loose]);
  return rows;
}

function counterScale(view: View): number {
  return view.bw >= 400 ? 2 : 1;
}

/** The counters, top left. HELD comes first once there is any. */
function counters(buf: PixBuf, sim: Sim, view: View): void {
  const scale = counterScale(view);
  let y = 4;
  for (const [label, n, c] of counterRows(sim)) {
    const x = text(buf, 5 + scale, y + scale, `${label} `, INK.dark, scale);
    text(buf, x, y + scale, String(n), INK.dark, scale);
    const x2 = text(buf, 5, y, `${label} `, c, scale);
    text(buf, x2, y, String(n), c, scale);
    y += (CAP + 4) * scale;
  }
}

/** Where the counters end on the right, with room for their numbers to grow. */
function countersRight(sim: Sim, view: View): number {
  const rows = counterRows(sim);
  if (!rows.length) return 0;
  return 5 + counterScale(view) * Math.max(...rows.map(([label, n]) => measure(`${label} ${Math.max(n, 9999)}`)));
}

function recipeRows(sim: Sim, view: View): { k: MachineKind; name: string; price: string }[] {
  const rows = (names: Record<MachineKind, string>) => recipes(sim).map((k) => ({ k, name: names[k], price: priceLabel(sim, k) }));
  const full = rows(NAMES);
  return full.length && recipeWidth(full) > view.bw - 8 ? rows(SHORT) : full;
}

function recipeWidth(rows: readonly { name: string; price: string }[]): number {
  return Math.max(measure('RECIPES'), ...rows.map((r) => measure(r.name) + 8 + measure(r.price))) + 12;
}

/**
 * The recipes panel's box: top right, as in the prototype, or along the
 * bottom on a window too narrow for it beside the counters.
 */
export function recipeRect(sim: Sim, view: View): Rect | null {
  const rows = recipeRows(sim, view);
  if (!rows.length) return null;
  const w = recipeWidth(rows);
  const h = 6 + 8 + rows.length * ROW + 3;
  const x = view.bw - w - 4;
  const y = x < countersRight(sim, view) + 6 ? view.bh - h - 4 : 4;
  return { x, y, w, h };
}

function recipePanel(buf: PixBuf, sim: Sim, view: View, ui: UiState, hits: Hit[]): void {
  const box = recipeRect(sim, view);
  if (!box) return;
  const rows = recipeRows(sim, view);
  const { x, y, w, h } = box;
  panel(buf, x, y, w, h, 3);
  hits.push({ x, y, w, h, action: { type: 'none' } });
  text(buf, x + 6, y + 5, 'RECIPES', INK.dim);
  rows.forEach((r, k) => {
    const ry = y + 6 + 9 + k * ROW;
    const ok = canAfford(sim, r.k);
    const active = ui.placing === r.k;
    if (active) for (let yy = ry - 2; yy < ry + CAP + 2; yy++) for (let xx = x + 2; xx < x + w - 2; xx++) put(buf, xx, yy, INK.ringBlue, 0.22);
    text(buf, x + 6, ry, r.name, ok || active ? INK.white : INK.dim);
    textRight(buf, x + w - 6, ry, r.price, ok || active ? INK.yellow : INK.dim);
    hits.push({ x: x + 1, y: ry - 2, w: w - 2, h: ROW, action: ok || active ? { type: 'recipe', kind: r.k } : { type: 'none' } });
  });
}

function overlaps(a: Rect, b: Rect | null): boolean {
  return !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function machineMenu(buf: PixBuf, sim: Sim, view: View, m: Machine, hits: Hit[], avoid: Rect | null): void {
  const mx = m.x - view.ox;
  const my = m.y - view.oy;
  // clear of what the machine covers: a condenser's patch, the universe's disc
  const r = m.kind === 'gen' ? N.GEN_R : m.kind === 'cond' ? reach(m) + 2 : machineR(m.kind) + 3;
  const title = m.kind === 'large' ? NAMES.large : m.kind === 'universe' ? 'UNIVERSE' : `${NAMES[m.kind]} L${m.level + 1}`;
  const rows: MenuRow[] = [];
  const have = sim.free + sim.held;
  if (isUniverse(m.kind)) {
    rows.push({ label: 'ENTER', price: '', action: { type: 'enter', id: m.id }, ok: true });
    if (m.kind === 'universe') {
      const max = m.level >= N.SEEDS_UP_MAX;
      const c = upgradeCost(m);
      const ok = canUpgrade(m, sim) && have >= c;
      rows.push({ label: 'SEEDS+', price: max ? 'MAX' : String(c), action: ok ? { type: 'upgrade', id: m.id } : { type: 'none' }, ok });
    }
  } else {
    const label = m.kind === 'gen' ? 'RATE+' : 'REACH+';
    const max = m.kind === 'cond' && reach(m) + N.REACH_UP > reachCap(sim);
    const c = upgradeCost(m);
    const ok = canUpgrade(m, sim) && have >= c;
    rows.push({ label, price: max ? 'MAX' : String(c), action: ok ? { type: 'upgrade', id: m.id } : { type: 'none' }, ok });
    if (m.kind === 'cond' && m.press) rows.push({ label: 'PRESS', price: 'ON', action: { type: 'none' }, ok: false });
    else if (m.kind === 'cond' && canPress(sim, m)) {
      const pc = pressCost(sim);
      const pok = have >= pc;
      rows.push({ label: 'PRESS', price: String(pc), action: pok ? { type: 'press', id: m.id } : { type: 'none' }, ok: pok });
    }
  }
  const inner = Math.max(measure(title), ...rows.map((q) => measure(q.label) + (q.price ? 8 + measure(q.price) : 0)));
  const w = inner + 12;
  const h = 6 + 9 + rows.length * ROW + 2;
  const sideY = Math.max(2, Math.min(view.bh - h - 2, my - Math.floor(h / 2)));
  // the right side, else the left, clear of the edge and of the recipes panel
  let bx = mx + r + 10;
  if (bx + w > view.bw - 2 || overlaps({ x: bx, y: sideY, w, h }, avoid)) bx = mx - r - 10 - w;
  if (bx >= 2 && !overlaps({ x: bx, y: sideY, w, h }, avoid)) {
    const by = sideY;
    const ex = bx > mx ? bx : bx + w - 1;
    dottedLine(buf, mx + (bx > mx ? r + 2 : -r - 2), my, ex, Math.max(by + 2, Math.min(by + h - 3, my)), INK.white);
    menuBox(buf, bx, by, w, h, title, rows, m.id, hits);
    return;
  }
  // too narrow for either side (a phone): above the machine, or below it near the top
  bx = Math.max(2, Math.min(view.bw - w - 2, mx - Math.floor(w / 2)));
  let by = my - r - 8 - h;
  const above = by >= 32;
  if (!above) by = Math.min(view.bh - h - 2, my + r + 8);
  const lx = Math.max(bx + 2, Math.min(bx + w - 3, mx));
  if (above) dottedLine(buf, mx, my - r - 2, lx, by + h - 1, INK.white);
  else dottedLine(buf, mx, my + r + 2, lx, by, INK.white);
  menuBox(buf, bx, by, w, h, title, rows, m.id, hits);
}

type MenuRow = { label: string; price: string; action: Action; ok: boolean };

function menuBox(buf: PixBuf, bx: number, by: number, w: number, h: number, title: string, rows: MenuRow[], seed: number, hits: Hit[]): void {
  panel(buf, bx, by, w, h, seed);
  hits.push({ x: bx, y: by, w, h, action: { type: 'none' } });
  text(buf, bx + 6, by + 5, title, INK.white);
  rows.forEach((q, k) => {
    const ry = by + 5 + 10 + k * ROW;
    // a row with no price is an act in itself (ENTER): it takes the price's yellow
    text(buf, bx + 6, ry, q.label, !q.ok ? INK.dim : q.price ? INK.white : INK.yellow);
    if (q.price) textRight(buf, bx + w - 6, ry, q.price, q.ok ? INK.yellow : INK.dim);
    hits.push({ x: bx + 1, y: ry - 2, w: w - 2, h: ROW, action: q.action });
  });
}

/** A tooltip: wrapped text in a panel, on a dotted line to what it points at. */
export function tooltip(buf: PixBuf, view: View, tip: Tip, hits: Hit[] | null = null, avoid: Rect | null = null): Rect {
  const maxW = Math.min(150, view.bw - 20);
  const lines = wrap(tip.text, maxW);
  const w = Math.max(...lines.map((l) => measure(l))) + 12;
  const h = lines.length * ROW + 8;
  let x: number;
  let y: number;
  if (tip.at) {
    x = Math.round(tip.at.x - w / 2);
    y = tip.at.y + 16;
    if (y + h > view.bh - 4) y = tip.at.y - 16 - h;
    x = Math.max(4, Math.min(view.bw - w - 4, x));
    y = Math.max(4, Math.min(view.bh - h - 4, y));
    const ty = y > tip.at.y ? y : y + h - 1;
    dottedLine(buf, tip.at.x, tip.at.y + (y > tip.at.y ? 3 : -3), Math.max(x + 2, Math.min(x + w - 3, tip.at.x)), ty, INK.white);
  } else {
    x = Math.round((view.bw - w) / 2);
    y = tip.place === 'top' ? 26 : view.bh - h - 14;
  }
  if (avoid && x < avoid.x + avoid.w && x + w > avoid.x && y < avoid.y + avoid.h && y + h > avoid.y) {
    y = avoid.y > view.bh / 2 ? avoid.y - h - 6 : avoid.y + avoid.h + 6;
  }
  panel(buf, x, y, w, h, 9);
  lines.forEach((l, k) => text(buf, x + Math.round((w - measure(l)) / 2), y + 5 + k * ROW, l, INK.white));
  if (hits) hits.push({ x, y, w, h, action: { type: 'none' } });
  return { x, y, w, h };
}

function placingGhost(buf: PixBuf, sim: Sim, view: View, ui: UiState, t: number): void {
  const kind = ui.placing;
  if (!kind || !ui.cursor.visible) return;
  const x = ui.cursor.x;
  const y = ui.cursor.y;
  const ok = canPlace(sim, kind, x + view.ox, y + view.oy);
  if (kind === 'gen') drawGenerator(buf, x, y, 1, t, true);
  else if (kind === 'cond') drawCondenser(buf, x, y, 1, N.REACH_BASE, t, true);
  else dottedCircle(buf, x, y, machineR(kind) + 2, t * 0.2, INK.white, 3);
  if (!ok) dottedCircle(buf, x, y, isUniverse(kind) ? machineR(kind) : 5, 0, INK.ringCrimson, 2);
}

/** Draw the interface over the painted field and return where clicks land. */
export function drawHud(buf: PixBuf, sim: Sim, view: View, ui: UiState, t: number): Hit[] {
  const hits: Hit[] = [];
  counters(buf, sim, view);
  placingGhost(buf, sim, view, ui, t);
  const m = ui.menu === null ? null : (sim.machines.find((q) => q.id === ui.menu) ?? null);
  const box = recipeRect(sim, view);
  if (m && isBuilt(m)) machineMenu(buf, sim, view, m, hits, box);
  for (const tip of ui.tips) tooltip(buf, view, tip, null, box);
  recipePanel(buf, sim, view, ui, hits);
  return hits;
}

/**
 * Inside a small universe, top right: the field's HELD, what the next seed
 * costs, and how much of the disc has grown, on a bar marked at the
 * milestones (a quarter, a half, three quarters, full).
 */
export function gardenHud(buf: PixBuf, view: View, held: number, seed: number | null, grown: number): Rect {
  const pct = `${Math.floor(grown * 100)}%`;
  const rows: [string, string, Rgb][] = [['HELD', String(held), INK.white]];
  if (seed !== null) rows.push(['SEED', String(seed), held >= seed ? INK.yellow : INK.dim]);
  rows.push(['GROWN', pct, INK.white]);
  const inner = Math.max(64, ...rows.map(([l, v]) => measure(l) + 8 + measure(v)));
  const w = inner + 12;
  const h = 5 + rows.length * ROW + 8;
  const x = view.bw - w - 4;
  // On a narrow window the panel would sit on the BACK key, so it drops below it.
  const y = x < 4 + measure('< BACK') + 12 + 4 ? 4 + 17 + 4 : 4;
  panel(buf, x, y, w, h, 17);
  rows.forEach(([l, v, c], k) => {
    const ry = y + 5 + k * ROW;
    text(buf, x + 6, ry, l, INK.dim);
    textRight(buf, x + w - 6, ry, v, c);
  });
  const by = y + 5 + rows.length * ROW;
  const bw = w - 12;
  for (let k = 0; k < bw; k++) {
    const on = k < Math.round(grown * bw);
    for (let dy = 0; dy < 3; dy++) put(buf, x + 6 + k, by + dy, on ? INK.white : INK.dim, on ? 1 : (k + dy) & 1 ? 0.25 : 0.6);
  }
  for (const m of [N.MILESTONE_GLOW, N.MILESTONE_TIER2, N.MILESTONE_REACH]) {
    const mx = x + 6 + Math.round(m * bw);
    put(buf, mx, by - 1, INK.yellow);
    put(buf, mx, by + 3, INK.yellow);
  }
  return { x, y, w, h };
}

/** The drawn BACK key, top left. */
export function backKey(buf: PixBuf, hits: Hit[]): void {
  const w = measure('< BACK') + 12;
  panel(buf, 4, 4, w, 17, 5);
  text(buf, 10, 9, '< BACK', INK.white);
  hits.push({ x: 4, y: 4, w, h: 17, action: { type: 'back' } });
}

const ARROW = ['X', 'XX', 'XWX', 'XWWX', 'XWWWX', 'XWWWWX', 'XWWXXX', 'XXWX', '..XWX', '...X'];

/** The drawn cursor; while the button is held, a faint ring shows the hand's reach. */
export function drawCursor(buf: PixBuf, ui: UiState, t: number, showReach: boolean): void {
  const c = ui.cursor;
  if (!c.visible) return;
  if (c.down && showReach) dottedCircle(buf, c.x, c.y, N.HAND_R, t * 0.5, [170, 176, 200], 3);
  ARROW.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx];
      if (ch === 'X') put(buf, c.x + dx, c.y + dy, INK.dark);
      else if (ch === 'W') put(buf, c.x + dx, c.y + dy, INK.white);
    }
  });
}

export function hitAt(hits: readonly Hit[], x: number, y: number): Hit | null {
  for (let k = hits.length - 1; k >= 0; k--) {
    const h = hits[k];
    if (h && x >= h.x && y >= h.y && x < h.x + h.w && y < h.y + h.h) return h;
  }
  return null;
}
