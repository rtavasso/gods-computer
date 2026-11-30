// Strata's interface, drawn on the game's canvas in its own pixel style:
// hearts, the hotbar, the clock, notes, touch controls, and the bag,
// workbench, furnace, chest and pause panels. Layout and hit-testing share
// one description, so what you see is exactly what you can press.
import { PAL, TILE, drawIcon, drawText, heart, slab, textWidth, well, wrapText, type Art, type Ctx } from './art.ts';
import { MAX_HP } from './entities.sim.ts';
import { craftable } from './rules.sim.ts';
import { countItem, type Inv, type StrataState } from './state.sim.ts';
import { HOTBAR_SLOTS, INVENTORY_SLOTS, ITEMS, RECIPES, SMELT_SECONDS, type Recipe } from './tiles.sim.ts';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const inside = (r: Rect | null | undefined, x: number, y: number): boolean => !!r && x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

export type ButtonId = 'left' | 'right' | 'jump' | 'down' | 'bag' | 'pause';

export interface Layout {
  w: number;
  h: number;
  /** One pixel of frames and text, in CSS px. */
  u: number;
  touch: boolean;
  narrow: boolean;
  slots: Rect[];
  hearts: { x: number; y: number };
  status: { x: number; y: number; align: 'left' | 'right' };
  notes: { x: number; y: number; max: number };
  buttons: Partial<Record<ButtonId, Rect>>;
}

export function layout(w: number, h: number, touch: boolean): Layout {
  const u = 2;
  const narrow = w < 600;
  const buttons: Partial<Record<ButtonId, Rect>> = { pause: { x: 8, y: 8, w: 48, h: 48 } };
  const slots: Rect[] = [];
  let hearts: Layout['hearts'];
  let status: Layout['status'];
  let notes: Layout['notes'];
  if (narrow) {
    // Phone: hearts and the clock up top, the hotbar under them in two
    // rows of five, thumbs at the bottom corners.
    hearts = { x: 64, y: 12 };
    status = { x: 64, y: 34, align: 'left' };
    const s = 44;
    const gap = 4;
    const x0 = Math.round((w - (5 * s + 4 * gap)) / 2);
    for (let i = 0; i < HOTBAR_SLOTS; i++) slots.push({ x: x0 + (i % 5) * (s + gap), y: 62 + Math.floor(i / 5) * (s + gap), w: s, h: s });
    notes = { x: w / 2, y: 62 + 2 * (s + gap) + 8, max: w - 32 };
  } else {
    const s = 44;
    const gap = 4;
    const x0 = Math.round((w - (HOTBAR_SLOTS * s + (HOTBAR_SLOTS - 1) * gap)) / 2);
    for (let i = 0; i < HOTBAR_SLOTS; i++) slots.push({ x: x0 + i * (s + gap), y: h - s - 12, w: s, h: s });
    hearts = { x: x0, y: h - s - 12 - 22 };
    status = { x: w - 16, y: 16, align: 'right' };
    notes = { x: w / 2, y: 24, max: Math.min(560, w - 160) };
  }
  if (touch) {
    const b = 60;
    const m = 12;
    const y = h - b - m;
    buttons.left = { x: m, y, w: b, h: b };
    buttons.right = { x: m + b + 8, y, w: b, h: b };
    buttons.jump = { x: w - m - b, y, w: b, h: b };
    buttons.down = { x: w - m - 2 * b - 8, y, w: b, h: b };
    buttons.bag = { x: w - m - b, y: y - b - 8, w: b, h: b };
    if (!narrow) for (const r of slots) r.y = y - r.h - 16;
    if (!narrow) hearts = { x: slots[0]!.x, y: slots[0]!.y - 22 };
  } else {
    buttons.bag = narrow ? { x: w - 56, y: 8, w: 48, h: 48 } : { x: slots[HOTBAR_SLOTS - 1]!.x + 56, y: slots[0]!.y, w: 44, h: 44 };
  }
  return { w, h, u, touch, narrow, slots, hearts, status, notes, buttons };
}

// ---------------------------------------------------------------- what the view remembers

export interface HudState {
  /** Inventory slot picked up in a panel, waiting for a second tap to swap. */
  picked: number;
  /** Recipe list scroll, in CSS px. */
  scroll: number;
  hover: { x: number; y: number } | null;
  pauseOpen: boolean;
  /** Buttons held down right now. */
  held: Set<ButtonId>;
  /** A short note of our own (a refused action), with the time it was shown. */
  note: { text: string; t: number } | null;
  selT: number;
}

export function makeHud(): HudState {
  return { picked: -1, scroll: 0, hover: null, pauseOpen: false, held: new Set(), note: null, selT: -99 };
}

export interface HudInfo {
  /** Seconds until night, or until dawn when it's night. */
  untilNight: number | null;
  untilDawn: number | null;
  depth: number;
  day: number;
  benchNear: boolean;
  time: number;
  host: 'computer' | 'solo';
  paused: string | null;
}

function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function pixelArrow(g: Ctx, cx: number, cy: number, dir: 'left' | 'right' | 'up' | 'down', u: number, color: string): void {
  g.fillStyle = color;
  for (let k = 0; k < 6; k++) {
    const len = 2 * k + 1;
    if (dir === 'left' || dir === 'right') {
      const x = dir === 'right' ? cx + (3 - k) * u : cx + (k - 3) * u;
      g.fillRect(Math.round(x - u / 2), Math.round(cy - (len * u) / 2), u, len * u);
    } else {
      const y = dir === 'down' ? cy + (3 - k) * u : cy + (k - 3) * u;
      g.fillRect(Math.round(cx - (len * u) / 2), Math.round(y - u / 2), len * u, u);
    }
  }
}

/** A bag: a sack shape, for the inventory button. */
function bagGlyph(g: Ctx, cx: number, cy: number, u: number): void {
  const rows = ['..###..', '...#...', '.#####.', '#######', '#######', '#######', '.#####.'];
  rows.forEach((row, y) => {
    for (let x = 0; x < 7; x++) {
      if (row[x] !== '#') continue;
      g.fillStyle = y === 1 ? '#4e3a1e' : y === 0 ? '#a7844e' : x < 3 && y < 5 ? '#b8955c' : '#8a6a3c';
      g.fillRect(Math.round(cx + (x - 3.5) * u), Math.round(cy + (y - 3.5) * u), u, u);
    }
  });
}

function pauseGlyph(g: Ctx, cx: number, cy: number, u: number): void {
  g.fillStyle = PAL.text;
  g.fillRect(Math.round(cx - 3 * u), Math.round(cy - 4 * u), 2 * u, 8 * u);
  g.fillRect(Math.round(cx + u), Math.round(cy - 4 * u), 2 * u, 8 * u);
}

function button(g: Ctx, r: Rect, u: number, down: boolean, glass = false): void {
  g.save();
  if (glass) g.globalAlpha = down ? 0.92 : 0.72;
  slab(g, r.x, r.y + (down ? u : 0), r.w, r.h - (down ? u : 0), u, down ? '#3a3240' : PAL.panel);
  g.restore();
}

function stackCount(g: Ctx, art: Art, n: number, r: Rect): void {
  if (n > 1) drawText(g, art, String(n), r.x + r.w - 4, r.y + r.h - 4 - 14, { align: 'right', scale: 2 });
}

function drawSlot(g: Ctx, art: Art, inv: Inv, i: number, r: Rect, u: number, selected: boolean, dim = false): void {
  well(g, r.x, r.y, r.w, r.h, u, selected);
  const st = inv[i];
  if (!st) return;
  const size = Math.floor((r.w - 8) / TILE) * TILE || r.w - 8;
  g.save();
  if (dim) g.globalAlpha = 0.45;
  drawIcon(g, art, st.id, r.x + (r.w - size) / 2, r.y + (r.h - size) / 2, size);
  g.restore();
  stackCount(g, art, st.n, r);
}

export function drawHud(g: Ctx, art: Art, s: StrataState, L: Layout, hud: HudState, info: HudInfo): void {
  const u = L.u;
  g.imageSmoothingEnabled = false;
  // Hearts: two health each.
  for (let k = 0; k < MAX_HP / 2; k++) {
    const hp = s.player.hp - k * 2;
    heart(g, art, L.hearts.x + k * 16, L.hearts.y, u, hp >= 2 ? 2 : hp >= 1 ? 1 : 0);
  }
  // The clock and depth.
  const time = info.untilNight !== null ? `NIGHT IN ${clock(info.untilNight)}` : info.untilDawn !== null ? `DAWN IN ${clock(info.untilDawn)}` : '';
  const depth = info.depth > 0 ? `DEPTH ${info.depth}` : 'SURFACE';
  const line = `DAY ${info.day} · ${time} · ${depth}`;
  drawText(g, art, L.narrow ? `${time} · ${depth}` : line, L.status.x, L.status.y, {
    align: L.status.align,
    color: info.untilDawn !== null ? '#b8c4ff' : PAL.text,
  });
  // Hotbar.
  for (let i = 0; i < HOTBAR_SLOTS; i++) drawSlot(g, art, s.inv, i, L.slots[i]!, u, i === s.sel);
  // The selected item's name, for a moment after choosing it.
  const sel = s.inv[s.sel];
  if (sel && info.time - hud.selT < 1.6 && !s.ui.panel) {
    const r = L.slots[s.sel]!;
    const y = L.narrow ? L.slots[HOTBAR_SLOTS - 1]!.y + 52 : r.y - (L.touch ? 22 : 44);
    drawText(g, art, ITEMS[sel.id]?.name ?? sel.id, L.narrow ? L.w / 2 : r.x + r.w / 2, y, { align: 'center', color: PAL.amber });
  }
  // Notes from the world (the newest last) and our own.
  const notes: string[] = [];
  for (const e of s.events) if (s.frames - e.frame < 300) notes.push(e.text);
  if (hud.note && info.time - hud.note.t < 2) notes.push(hud.note.text);
  let ny = L.notes.y + (L.narrow && sel && info.time - hud.selT < 1.6 ? 20 : 0);
  for (const text of notes.slice(-3)) {
    for (const ln of wrapText(text, L.notes.max)) {
      const tw = textWidth(ln) * 2;
      g.fillStyle = 'rgba(13,11,16,0.55)';
      g.fillRect(Math.round(L.notes.x - tw / 2 - 6), ny - 4, tw + 12, 22);
      drawText(g, art, ln, L.notes.x, ny, { align: 'center' });
      ny += 22;
    }
    ny += 4;
  }
  // Buttons.
  const b = L.buttons;
  for (const id of ['left', 'right', 'jump', 'down', 'bag', 'pause'] as const) {
    const r = b[id];
    if (!r) continue;
    const down = hud.held.has(id);
    button(g, r, u, down, L.touch && id !== 'pause');
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2 + (down ? u / 2 : 0);
    if (id === 'left' || id === 'right') pixelArrow(g, cx, cy, id, u * 2, PAL.text);
    else if (id === 'jump') pixelArrow(g, cx, cy, 'up', u * 2, PAL.text);
    else if (id === 'down') pixelArrow(g, cx, cy, 'down', u * 2, PAL.text);
    else if (id === 'bag') bagGlyph(g, cx, cy, u * 2);
    else pauseGlyph(g, cx, cy, u);
  }
  if (info.paused === 'recompiling') {
    const t = 'RECOMPILING…';
    slab(g, L.w / 2 - (textWidth(t) + 16), L.h / 2 - 22, (textWidth(t) + 16) * 2, 44, u);
    drawText(g, art, t, L.w / 2, L.h / 2 - 7, { align: 'center', color: PAL.amber });
  }
}

// ---------------------------------------------------------------- panels

export type PanelHit =
  | { kind: 'close' }
  | { kind: 'inv'; i: number }
  | { kind: 'chest'; i: number }
  | { kind: 'make'; recipe: string; n: number }
  | { kind: 'furnace'; what: 'input' | 'fuel' | 'out' }
  | { kind: 'list' }
  | { kind: 'inside' }
  | { kind: 'outside' };

interface RecipeRow {
  r: Recipe;
  rect: Rect;
  make: Rect;
  /** Make all (shown when two or more can be made). */
  all: Rect | null;
  can: number;
  ok: boolean;
}

export interface PanelLayout {
  box: Rect;
  title: string;
  close: Rect;
  inv: Rect[];
  chest: Rect[];
  furnace: { input: Rect; fuel: Rect; out: Rect; arrow: Rect } | null;
  list: Rect | null;
  rows: RecipeRow[];
  listH: number;
  info: { x: number; y: number };
}

/** Recipes in the order worth showing: what you can make, then what you've started on, then the rest. */
function recipeOrder(s: StrataState, bench: boolean, station: 'hand' | 'bench'): { r: Recipe; can: number; ok: boolean }[] {
  const out = RECIPES.filter((r) => station === 'bench' || r.station === 'hand' || bench).map((r) => {
    const can = craftable(s, r.id);
    const ok = can > 0 && (r.station === 'hand' || bench);
    const some = r.needs.some(([id]) => countItem(s.inv, id) > 0);
    return { r, can, ok, rank: ok ? 0 : some ? 1 : 2 };
  });
  return out.sort((a, b) => a.rank - b.rank);
}

function grid(n: number, x: number, y: number, cols: number, size: number, gap: number): Rect[] {
  const out: Rect[] = [];
  for (let i = 0; i < n; i++) out.push({ x: x + (i % cols) * (size + gap), y: y + Math.floor(i / cols) * (size + gap), w: size, h: size });
  return out;
}

export function panelLayout(s: StrataState, L: Layout, hud: HudState, bench: boolean): PanelLayout | null {
  const panel = s.ui.panel;
  if (!panel) return null;
  const size = 40;
  const gap = 4;
  const pad = 16;
  const narrow = L.w < 720;
  // Ten across where they fit, else five: either way the hotbar is whole rows.
  const cols = Math.floor((L.w - 16 - 2 * pad + gap) / (size + gap)) >= 10 ? 10 : 5;
  const invW = cols * (size + gap) - gap;
  const invRows = Math.ceil(INVENTORY_SLOTS / cols);
  const invH = invRows * (size + gap) - gap;
  const title = panel === 'furnace' ? 'FURNACE' : panel === 'chest' ? 'CHEST' : panel === 'craft' || bench ? 'WORKBENCH' : 'BAG';
  let boxW: number;
  let boxH: number;
  const listW = narrow ? invW : 380;
  if (panel === 'chest') {
    const chestRows = Math.ceil(20 / cols);
    boxW = invW + 2 * pad;
    boxH = pad + 30 + chestRows * (size + gap) + 20 + 22 + invH + pad + 24;
  } else if (panel === 'furnace') {
    boxW = invW + 2 * pad;
    boxH = pad + 30 + 104 + 24 + 22 + invH + pad + 24;
  } else {
    boxW = narrow ? invW + 2 * pad : invW + 3 * pad + listW;
    boxH = narrow ? Math.min(L.h - 16, pad + 30 + invH + 20 + 22 + 6 * 48 + pad) : Math.min(L.h - 16, Math.max(pad + 30 + invH + pad + 24, 460));
  }
  // On a phone every panel takes the width, so the recipe list has room.
  if (narrow) boxW = Math.max(boxW, Math.min(L.w - 16, 460));
  boxW = Math.min(boxW, L.w - 8);
  const box: Rect = { x: Math.round((L.w - boxW) / 2), y: Math.round(Math.max(8, (L.h - boxH) / 2)), w: boxW, h: boxH };
  const close: Rect = { x: box.x + box.w - 48, y: box.y + 4, w: 44, h: 40 };
  const ix = narrow ? Math.round(box.x + (box.w - invW) / 2) : box.x + pad;
  let y = box.y + pad + 30;
  const out: PanelLayout = { box, title, close, inv: [], chest: [], furnace: null, list: null, rows: [], listH: 0, info: { x: box.x + pad, y: box.y + box.h - pad - 14 } };
  if (panel === 'chest') {
    out.chest = grid(20, ix, y, cols, size, gap);
    y += Math.ceil(20 / cols) * (size + gap) + 20 + 22;
    out.inv = grid(INVENTORY_SLOTS, ix, y, cols, size, gap);
  } else if (panel === 'furnace') {
    const cx = box.x + box.w / 2;
    const big = 52;
    out.furnace = {
      input: { x: cx - 110, y, w: big, h: big },
      fuel: { x: cx - 110, y: y + big + 8, w: big, h: 44 },
      arrow: { x: cx - 46, y: y + 10, w: 92, h: 32 },
      out: { x: cx + 58, y, w: big, h: big },
    };
    y += 104 + 24 + 22;
    out.inv = grid(INVENTORY_SLOTS, ix, y, cols, size, gap);
  } else {
    out.inv = grid(INVENTORY_SLOTS, ix, y, cols, size, gap);
    const list: Rect = narrow
      ? { x: box.x + pad, y: y + invH + 20 + 22, w: box.w - 2 * pad - 8, h: box.y + box.h - pad - 24 - (y + invH + 20 + 22) }
      : { x: ix + invW + pad, y: box.y + pad + 30, w: box.w - invW - 3 * pad, h: box.h - 2 * pad - 30 - 24 };
    out.list = list;
    const rows = recipeOrder(s, bench, panel === 'craft' || bench ? 'bench' : 'hand');
    const rowH = 48;
    out.listH = rows.length * rowH;
    const maxScroll = Math.max(0, out.listH - list.h);
    hud.scroll = Math.max(0, Math.min(maxScroll, hud.scroll));
    rows.forEach((row, k) => {
      const ry = list.y + k * rowH - hud.scroll;
      const rect = { x: list.x, y: ry, w: list.w, h: rowH - 4 };
      const make = { x: list.x + list.w - 76, y: ry + 2, w: 72, h: rowH - 8 };
      const all = row.ok && row.can > 1 && list.w > 360 ? { x: make.x - 60, y: ry + 2, w: 56, h: rowH - 8 } : null;
      out.rows.push({ r: row.r, rect, make, all, can: row.can, ok: row.ok });
    });
  }
  return out;
}

function needsText(r: Recipe): string {
  return r.needs.map(([id, n]) => `${n} ${ITEMS[id]?.name ?? id}`).join(' + ');
}

export function drawPanel(g: Ctx, art: Art, s: StrataState, L: Layout, hud: HudState, bench: boolean): void {
  const P = panelLayout(s, L, hud, bench);
  if (!P) return;
  const u = L.u;
  g.fillStyle = 'rgba(8,6,10,0.6)';
  g.fillRect(0, 0, L.w, L.h);
  slab(g, P.box.x, P.box.y, P.box.w, P.box.h, u);
  drawText(g, art, P.title, P.box.x + 16, P.box.y + 16, { color: PAL.amber });
  // Close: a pixel cross.
  const c = P.close;
  g.fillStyle = PAL.dim;
  for (let k = -4; k <= 4; k++) {
    g.fillRect(Math.round(c.x + c.w / 2 + k * u - u / 2), Math.round(c.y + c.h / 2 + k * u - u / 2), u, u);
    g.fillRect(Math.round(c.x + c.w / 2 + k * u - u / 2), Math.round(c.y + c.h / 2 - k * u - u / 2), u, u);
  }
  const hoverInv = hud.hover ? P.inv.findIndex((r) => inside(r, hud.hover!.x, hud.hover!.y)) : -1;
  // The inventory: the hotbar is its first row.
  P.inv.forEach((r, i) => {
    drawSlot(g, art, s.inv, i, r, u, i === hud.picked || (hud.picked < 0 && i === s.sel && i < HOTBAR_SLOTS));
  });
  const invTop = P.inv[0]!.y;
  // A line under the hotbar's row(s).
  const lastHot = P.inv[HOTBAR_SLOTS - 1]!;
  g.fillStyle = PAL.panelLo;
  g.fillRect(P.inv[0]!.x, lastHot.y + lastHot.h + 1, P.inv[HOTBAR_SLOTS - 1]!.x + lastHot.w - P.inv[0]!.x, u);
  if (s.ui.panel === 'chest') {
    const ch = s.chests.find((k) => k.at === s.ui.at);
    if (ch) P.chest.forEach((r, i) => drawSlot(g, art, ch.items, i, r, u, false));
    drawText(g, art, 'YOURS', P.inv[0]!.x, invTop - 22, { color: PAL.dim });
  }
  if (P.furnace) {
    const f = s.furnaces.find((k) => k.at === s.ui.at);
    const F = P.furnace;
    const one = (r: Rect, st: { id: string; n: number } | null | undefined, label: string) => {
      well(g, r.x, r.y, r.w, r.h, u);
      if (st) {
        const size = Math.min(r.h - 8, 32);
        drawIcon(g, art, st.id, r.x + (r.w - size) / 2, r.y + (r.h - size) / 2, size);
        stackCount(g, art, st.n, r);
      } else drawText(g, art, label, r.x + r.w / 2, r.y + r.h / 2 - 7, { align: 'center', color: PAL.faint, shadow: null });
    };
    one(F.input, f?.input, 'ORE');
    one(F.fuel, f?.fuel, 'FUEL');
    one(F.out, f?.out, 'OUT');
    // Progress: an arrow that fills, and a flame when the fire is lit.
    const prog = f && (f.cooking || f.credits > 0) && f.input ? Math.min(1, f.p / SMELT_SECONDS) : 0;
    const a = F.arrow;
    g.fillStyle = PAL.slot;
    g.fillRect(a.x, a.y + a.h / 2 - 6, a.w - 16, 12);
    g.fillStyle = PAL.amber;
    g.fillRect(a.x, a.y + a.h / 2 - 6, Math.round((a.w - 16) * prog), 12);
    for (let k = 0; k < 8; k++) {
      g.fillStyle = prog >= 1 ? PAL.amber : PAL.slot;
      g.fillRect(a.x + a.w - 16 + k * 2, a.y + a.h / 2 - 12 + k * 3, 2, Math.max(2, 24 - k * 6));
    }
    const lit = !!f && (f.cooking || f.credits > 0);
    drawText(g, art, lit ? 'BURNING' : f?.input && !f.fuel ? 'NEEDS FUEL' : '', a.x + a.w / 2 - 8, a.y + a.h + 6, { align: 'center', color: lit ? PAL.amber : PAL.dim });
    drawText(g, art, 'YOURS', P.inv[0]!.x, invTop - 22, { color: PAL.dim });
  }
  if (P.list) {
    const list = P.list;
    if (L.w < 720) drawText(g, art, 'MAKE', list.x, list.y - 22, { color: PAL.dim });
    g.save();
    g.beginPath();
    g.rect(list.x, list.y, list.w, list.h);
    g.clip();
    for (const row of P.rows) {
      if (row.rect.y + row.rect.h < list.y || row.rect.y > list.y + list.h) continue;
      const r = row.rect;
      g.fillStyle = row.ok ? '#342c38' : '#241f27';
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = PAL.panelLo;
      g.fillRect(r.x, r.y + r.h - u, r.w, u);
      g.save();
      if (!row.ok) g.globalAlpha = 0.5;
      drawIcon(g, art, row.r.out, r.x + 6, r.y + 6, 32);
      g.restore();
      const maxW = (row.ok ? (row.all ? row.all.x : row.make.x) : r.x + r.w) - (r.x + 46) - 8;
      let name = `${ITEMS[row.r.out]?.name ?? row.r.out}${row.r.n > 1 ? ` ×${row.r.n}` : ''}`;
      while (name.length > 4 && textWidth(name) * 2 > maxW) name = `${name.slice(0, -2)}…`;
      drawText(g, art, name, r.x + 46, r.y + 5, { color: row.ok ? PAL.text : PAL.dim });
      const why = row.r.station === 'bench' && !bench ? 'AT A WORKBENCH' : needsText(row.r);
      // Ingredients in the large letters when they fit, else the small ones.
      const whyScale = textWidth(why) * 2 <= maxW ? 2 : 1;
      let small = why;
      while (small.length > 4 && textWidth(small) * whyScale > maxW) small = `${small.slice(0, -2)}…`;
      drawText(g, art, small, r.x + 46, r.y + (whyScale === 2 ? 24 : 28), { color: row.ok ? PAL.dim : PAL.faint, shadow: null, scale: whyScale });
      if (row.ok) {
        slab(g, row.make.x, row.make.y, row.make.w, row.make.h, u, '#5a4426');
        drawText(g, art, 'MAKE', row.make.x + row.make.w / 2, row.make.y + row.make.h / 2 - 7, { align: 'center', color: PAL.amber });
        if (row.all) {
          slab(g, row.all.x, row.all.y, row.all.w, row.all.h, u, '#3e3044');
          drawText(g, art, `×${Math.min(99, row.can)}`, row.all.x + row.all.w / 2, row.all.y + row.all.h / 2 - 7, { align: 'center' });
        }
      }
    }
    g.restore();
    // A scroll mark when the list runs on.
    if (P.listH > list.h) {
      const frac = list.h / P.listH;
      const top = list.y + (hud.scroll / P.listH) * list.h;
      g.fillStyle = PAL.panelLo;
      g.fillRect(list.x + list.w + 4, list.y, 4, list.h);
      g.fillStyle = PAL.dim;
      g.fillRect(list.x + list.w + 4, Math.round(top), 4, Math.max(12, Math.round(list.h * frac)));
    }
  }
  // What's picked or under the pointer.
  const focus = hud.picked >= 0 ? hud.picked : hoverInv;
  const st = focus >= 0 ? s.inv[focus] : null;
  const tap = L.touch ? 'TAP' : 'CLICK';
  const help =
    hud.picked >= 0 && st
      ? `${ITEMS[st.id]?.name ?? st.id}: ${tap} ANOTHER SLOT TO SWAP`
      : st
        ? ITEMS[st.id]?.name ?? st.id
        : s.ui.panel === 'furnace'
          ? `${tap} ORE OR FUEL TO PUT IT IN`
          : s.ui.panel === 'chest'
            ? `${tap} TO MOVE THINGS IN AND OUT`
            : L.w < 600
              ? `${tap} TWO SLOTS TO SWAP`
              : `${tap} A SLOT, THEN ANOTHER, TO SWAP`;
  const helpScale = textWidth(help) * 2 <= P.box.w - 32 ? 2 : 1;
  drawText(g, art, help, P.info.x, P.info.y, { color: PAL.dim, scale: helpScale });
}

export function hitPanel(s: StrataState, L: Layout, hud: HudState, bench: boolean, x: number, y: number): PanelHit | null {
  const P = panelLayout(s, L, hud, bench);
  if (!P) return null;
  if (inside(P.close, x, y)) return { kind: 'close' };
  if (!inside(P.box, x, y)) return { kind: 'outside' };
  const i = P.inv.findIndex((r) => inside(r, x, y));
  if (i >= 0) return { kind: 'inv', i };
  const c = P.chest.findIndex((r) => inside(r, x, y));
  if (c >= 0) return { kind: 'chest', i: c };
  if (P.furnace) {
    for (const what of ['input', 'fuel', 'out'] as const) if (inside(P.furnace[what], x, y)) return { kind: 'furnace', what };
  }
  if (P.list && inside(P.list, x, y)) {
    for (const row of P.rows) {
      if (row.ok && inside(row.make, x, y)) return { kind: 'make', recipe: row.r.id, n: 1 };
      if (row.ok && row.all && inside(row.all, x, y)) return { kind: 'make', recipe: row.r.id, n: Math.min(99, row.can) };
    }
    return { kind: 'list' };
  }
  return { kind: 'inside' };
}

// ---------------------------------------------------------------- pause

export type PauseHit = 'resume' | 'computer' | null;

function pauseLayout(L: Layout): { box: Rect; resume: Rect; computer: Rect } {
  const w = Math.min(L.w - 32, 420);
  const box = { x: Math.round((L.w - w) / 2), y: Math.round(L.h / 2 - 110), w, h: 220 };
  return {
    box,
    resume: { x: box.x + 24, y: box.y + 64, w: box.w - 48, h: 52 },
    computer: { x: box.x + 24, y: box.y + 128, w: box.w - 48, h: 52 },
  };
}

export function drawPause(g: Ctx, art: Art, L: Layout, host: 'computer' | 'solo'): void {
  const P = pauseLayout(L);
  g.fillStyle = 'rgba(8,6,10,0.62)';
  g.fillRect(0, 0, L.w, L.h);
  slab(g, P.box.x, P.box.y, P.box.w, P.box.h, L.u);
  drawText(g, art, 'PAUSED', P.box.x + P.box.w / 2, P.box.y + 24, { align: 'center', color: PAL.amber, scale: 3 });
  slab(g, P.resume.x, P.resume.y, P.resume.w, P.resume.h, L.u, '#5a4426');
  drawText(g, art, 'BACK TO THE MINE', P.resume.x + P.resume.w / 2, P.resume.y + 19, { align: 'center', color: PAL.amber });
  slab(g, P.computer.x, P.computer.y, P.computer.w, P.computer.h, L.u, '#3e3044');
  drawText(g, art, host === 'computer' ? 'BACK TO GOD’S COMPUTER' : 'GAME MENU', P.computer.x + P.computer.w / 2, P.computer.y + 19, { align: 'center' });
}

export function hitPause(L: Layout, x: number, y: number): PauseHit {
  const P = pauseLayout(L);
  if (inside(P.resume, x, y)) return 'resume';
  if (inside(P.computer, x, y)) return 'computer';
  return null;
}

export function hitButton(L: Layout, x: number, y: number): ButtonId | null {
  for (const [id, r] of Object.entries(L.buttons) as [ButtonId, Rect][]) if (inside(r, x, y)) return id;
  return null;
}

export function hitSlot(L: Layout, x: number, y: number): number {
  return L.slots.findIndex((r) => inside(r, x, y));
}
