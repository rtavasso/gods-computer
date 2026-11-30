// The islanders' interface, drawn on its own canvas in Tidewrite and
// driftwood: the pack, skills, gear, quest and away tabs; the bank, the
// store, the furnace and the anvil; dialog; the map, health and run. It
// repaints only when something it shows has changed, and keeps a list of
// regions so a click finds what it landed on.
import { COOKING, FIREMAKING, GEAR, ITEMS, LEVEL_CAP, METALS, QUEST, RESOURCES, SKILLS, SKILL_NAMES, SMELTING, SMITHING, STORE, STYLES, STYLE_SKILL, SWING_TICKS, XP_AT, buyPrice, levelFor, type SkillId, type Slot } from './data.sim.ts';
import { afkRate } from './afk.sim.ts';
import { countItem, gearBonus, skillLevel, totalLevel, type AfkTask, type Msg, type Rules, type TwState } from './rules.sim.ts';
import { dialogView } from './talk.sim.ts';
import type { TwAction } from './sim.ts';
import { NPCS } from './world.sim.ts';
import { bankOptions, itemName, packOptions, storeOptions, type Opt } from './options.ts';
import { itemIcon, symbol } from './icons.ts';
import { button, glass, glassGrid, orb, paper, plank, recess, ribbon, ropeRing, tab, type ButtonState, type GlassState } from './frames.ts';
import { LINE, count, measure, short, text, textImage, wrap, type TextStyle } from './font.ts';
import { personSprite, LOOKS } from './sprites.ts';
import { PAL, type AnyCanvas, type Ctx2D } from './px.ts';

export interface Ui {
  menu: { x: number; y: number; title: string; opts: Opt[] } | null;
  /** The pack slot picked up to use on something. */
  use: number | null;
  page: number;
  bankPage: number;
  /** Bank left-click withdraw size (0: all). */
  amount: number;
  buyAmount: number;
  afkPage: number;
  /** AFK gathering drops instead of banking. */
  drop: boolean;
  hover: string | null;
  press: string | null;
  muted: boolean;
  /** Lines only you see (examine, signposts). */
  log: { tick: number; text: string; kind?: Msg['kind'] }[];
  /** A skill or slot tapped for its details (phones have no hover). */
  pinned: string | null;
}
export const newUi = (): Ui => ({ menu: null, use: null, page: 0, bankPage: 0, amount: 1, buyAmount: 1, afkPage: 0, drop: false, hover: null, press: null, muted: false, log: [], pinned: null });

export interface Region {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** What it does: the first option is a click, all of them the menu. */
  opts?: () => Opt[];
  tap?: () => void;
  /** Clicks with their position (the minimap). */
  point?: (ux: number, uy: number) => void;
  /** A pack slot: drag from it, drop on it. */
  slot?: number;
  /** Hover text. */
  tip?: string[];
  /** Panel background: swallows the click so it doesn't walk you there. */
  block?: boolean;
}

export interface HudCtx {
  ui: Ui;
  rules: Rules;
  tickLen: number;
  /** Runs an option (sends its action or does its local effect). */
  run: (o: Opt) => void;
  send: (a: TwAction) => void;
  /** Gathering and standing still: the strike button shows. */
  striking: boolean;
  host: 'computer' | 'solo';
  /** A click on the minimap, in UI pixels. */
  mapClick: (ux: number, uy: number) => void;
}

type Rect = { x: number; y: number; w: number; h: number };
const inside = (r: Rect, x: number, y: number): boolean => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

const ON_WOOD: TextStyle = { c: 'paper0', shadow: 'ink' };
const ON_WOOD_DIM: TextStyle = { c: 'drift0', shadow: 'ink' };
const GOLD: TextStyle = { c: 'gold0', shadow: 'ink' };
const ON_PAPER: TextStyle = { c: 'ink' };
const ON_PAPER_DIM: TextStyle = { c: 'drift3' };
const MSG_STYLE: Record<NonNullable<Msg['kind']>, TextStyle> = { game: { c: 'ink' }, npc: { c: 'plum1' }, level: { c: 'teal1' }, warn: { c: 'blood1' } };

const TAB_ICONS = ['pack', 'skills', 'gear', 'quest', 'afk'] as const;
const TAB_NAMES: Record<(typeof TAB_ICONS)[number], string> = { pack: 'Pack', skills: 'Skills', gear: 'Gear', quest: 'Quest', afk: 'While away' };
const PITCH = 24;
const SLOT = 22;

/** Tasks the away list offers, in order. */
function afkTasks(drop: boolean): AfkTask[] {
  const mode = drop ? 'drop' : 'bank';
  return [
    ...['pine', 'oak', 'ash', 'copper', 'tin', 'iron', 'coal', 'spot-net', 'spot-rod', 'spot-spear'].map((res): AfkTask => ({ k: 'gather', res, mode })),
    ...COOKING.map((c): AfkTask => ({ k: 'cook', raw: c.raw })),
    ...FIREMAKING.map((f): AfkTask => ({ k: 'burn', log: f.log })),
    ...SMELTING.map((d): AfkTask => ({ k: 'smelt', bar: d.bar })),
  ];
}
const sameAfk = (a: AfkTask | null, b: AfkTask): boolean => !!a && JSON.stringify(a) === JSON.stringify(b);

export class Hud {
  /** Device pixels per UI pixel. */
  ph = 2;
  w = 640;
  h = 360;
  /** Phone layout: a tab bar along the bottom and a panel that opens above it. */
  tall = false;
  regions: Region[] = [];
  /** The minimap's circle, in UI pixels (its contents are drawn with the world). */
  mini = { x: 0, y: 0, d: 60 };
  /** Where XP drops rise to. */
  xpAt = { x: 0, y: 0 };
  /** The part of the screen the world shows through (the camera centres on it). */
  open = { x: 0, y: 0, w: 640, h: 360 };
  private g: Ctx2D | null = null;
  private cap = LEVEL_CAP[0] as number;

  size(Wd: number, Hd: number, dpr: number, cssW: number, cssH: number): void {
    const fit = Math.min(cssW / 180, cssH / 330) * dpr;
    this.ph = Math.max(1, Math.round(fit - 0.15));
    this.w = Math.floor(Wd / this.ph);
    this.h = Math.floor(Hd / this.ph);
    this.tall = this.w < 360;
  }

  /** Everything the HUD shows, as one string: when it changes, repaint. */
  signature(s: TwState, x: HudCtx): string {
    const u = x.ui;
    const inv = s.inv.map((it) => (it ? `${it.id}:${it.n}` : '')).join(',');
    const lv = s.xp.map((v) => levelFor(v, x.rules.cap)).join(',');
    const last = s.msgs[s.msgs.length - 1];
    const extra = s.ui === 'bank' ? JSON.stringify(s.bank) : s.ui === 'store' ? JSON.stringify(s.store) : '';
    const strike = x.striking && s.p.task?.k === 'gather' ? s.p.task.c : -1;
    return [
      this.w,
      this.h,
      this.ph,
      inv,
      lv,
      s.p.hp,
      Math.floor(s.p.energy),
      s.p.run ? 1 : 0,
      s.p.style,
      JSON.stringify(s.eq),
      s.tab,
      s.ui,
      s.dialog ? `${s.dialog.npc}:${s.dialog.node}` : '',
      s.report?.length ?? 0,
      s.quest,
      s.qp,
      s.kills.wyrm ?? 0,
      JSON.stringify(s.afk),
      s.afkAuto ? 1 : 0,
      extra,
      s.msgs.length,
      last ? `${last.tick}${last.text}` : '',
      u.log.length,
      u.menu ? `${u.menu.x},${u.menu.y},${u.menu.opts.length}` : '',
      u.use,
      u.page,
      u.bankPage,
      u.amount,
      u.buyAmount,
      u.afkPage,
      u.drop ? 1 : 0,
      u.hover,
      u.press,
      u.muted ? 1 : 0,
      u.pinned,
      strike,
      Math.floor(s.xp.reduce((a, b) => a + b, 0)),
      x.rules.invSize,
      s.gossip?.id ?? '',
    ].join('|');
  }

  hit(ux: number, uy: number): Region | null {
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const r = this.regions[i]!;
      if (inside(r, ux, uy)) return r;
    }
    return null;
  }

  // ---------------------------------------------------------------- drawing helpers

  private img(cv: AnyCanvas, x: number, y: number, w?: number, h?: number): void {
    if (w !== undefined && h !== undefined) this.g!.drawImage(cv as CanvasImageSource, x, y, w, h);
    else this.g!.drawImage(cv as CanvasImageSource, x, y);
    count();
  }
  private txt(s: string, x: number, y: number, st: TextStyle = ON_WOOD, align: 'left' | 'center' | 'right' = 'left'): number {
    return text(this.g!, s, x, y, st, align);
  }
  private region(r: Region): Region {
    this.regions.push(r);
    return r;
  }
  private hov(id: string): boolean {
    return this.ctx!.ui.hover === id;
  }
  private btn(id: string, x: number, y: number, w: number, h: number, label: string, tap: () => void, on = false, off = false, tip?: string[]): void {
    const st: ButtonState = off ? 'off' : on ? 'on' : this.ctx!.ui.press === id ? 'down' : this.hov(id) ? 'hover' : 'idle';
    this.img(button(w, h, st), x, y);
    const ty = y + Math.floor((h - 9) / 2) + (st === 'down' ? 1 : 0);
    this.txt(label, x + Math.floor(w / 2), ty, off ? ON_WOOD_DIM : on ? { c: 'ink', shadow: null } : ON_WOOD, 'center');
    this.region({ id, x, y, w, h, tap: off ? undefined : tap, tip, block: true });
  }
  private iconBtn(id: string, x: number, y: number, w: number, h: number, sym: string, tap: () => void, tip?: string[], on = false): void {
    const st: ButtonState = on ? 'on' : this.ctx!.ui.press === id ? 'down' : this.hov(id) ? 'hover' : 'idle';
    this.img(button(w, h, st), x, y);
    this.img(symbol(sym), x + Math.floor((w - 13) / 2), y + Math.floor((h - 13) / 2) + (st === 'down' ? 1 : 0));
    this.region({ id, x, y, w, h, tap, tip, block: true });
  }
  private slotArt(id: string, x: number, y: number, st: GlassState): void {
    this.img(glass(SLOT, SLOT, this.hov(id) && st === 'idle' ? 'hover' : st, (x * 7 + y * 3) & 7), x, y);
  }
  private item(itemId: string, n: number, x: number, y: number, showOne = false): void {
    this.img(itemIcon(itemId), x + 3, y + 3);
    if (n > 1 || (showOne && n === 1) || ITEMS[itemId]?.stack) {
      // Four figures at most, so a count never spills into the next slot.
      const label = n < 10_000 ? String(n) : n < 10_000_000 ? `${Math.floor(n / 1000)}K` : `${Math.floor(n / 1_000_000)}M`;
      this.txt(label, x + 1, y, { c: n >= 10_000_000 ? 'green0' : n >= 100_000 ? 'white0' : 'gold0', outline: 'ink' });
    }
  }

  private ctx: HudCtx | null = null;

  // ---------------------------------------------------------------- the whole HUD

  render(g: Ctx2D, s: TwState, x: HudCtx): void {
    this.g = g;
    this.ctx = x;
    this.cap = x.rules.cap;
    this.regions = [];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.w * this.ph + this.ph, this.h * this.ph + this.ph);
    g.setTransform(this.ph, 0, 0, this.ph, 0, 0);
    g.imageSmoothingEnabled = false;
    const L = this.tall ? this.phoneLayout(s) : this.wideLayout();
    this.open = this.tall ? { x: 0, y: 0, w: this.w, h: L.panel ? L.panel.y : L.tabs.y } : { x: 0, y: 0, w: L.tabs.x, h: this.h };
    this.mapAndOrbs(s, L.mini, L.orbs);
    // Chat sits under the panels; a dialog takes its place, and on a tall
    // screen so does a bank, store, furnace, anvil or the away letter.
    const sheet = !!s.report || s.ui === 'bank' || s.ui === 'store' || s.ui === 'smelt' || s.ui === 'smith';
    if (!s.dialog && !(this.tall && sheet)) this.chat(s, L.chat);
    if (L.panel) this.panel(s, L.panel, L.tabs);
    else this.tabBar(s, L.tabs);
    if (x.striking) this.strike(s, L.strike);
    const modal = this.tall && sheet ? { ...L.free, h: (L.panel ? L.panel.y : L.tabs.y) - 2 - L.free.y } : L.free;
    if (s.report) this.report(s, modal);
    else if (s.ui === 'bank') this.bank(s, modal);
    else if (s.ui === 'store') this.store(s, modal);
    else if (s.ui === 'smelt') this.smelt(s, modal);
    else if (s.ui === 'smith') this.smith(s, modal);
    else if (s.dialog) this.dialog(s, L.dialog);
    if (x.ui.menu) this.menu(x.ui.menu);
  }

  private wideLayout(): {
    mini: { x: number; y: number; d: number };
    orbs: Rect;
    chat: Rect;
    panel: Rect | null;
    tabs: Rect;
    strike: Rect;
    dialog: Rect;
    free: Rect;
  } {
    const W = this.w;
    const H = this.h;
    const dockW = 4 * PITCH + 18;
    const bodyH = 7 * PITCH + 22;
    const tabs = { x: W - dockW - 4, y: H - bodyH - 24, w: dockW, h: 20 };
    const panel = { x: tabs.x, y: tabs.y + 19, w: dockW, h: bodyH };
    const d = 62;
    const mini = { x: W - d - 4, y: 4, d };
    const orbs = { x: mini.x - 24, y: 6, w: 22, h: 64 };
    const chatW = Math.min(260, tabs.x - 52);
    const chat = { x: 4, y: H - 74, w: chatW, h: 70 };
    const strike = { x: chat.x + chat.w + 6, y: H - 46, w: 42, h: 42 };
    const dialog = { x: 4, y: H - 98, w: Math.min(320, tabs.x - 8), h: 94 };
    const free = { x: 4, y: 28, w: tabs.x - 8, h: H - 32 };
    return { mini, orbs, chat, panel, tabs, strike, dialog, free };
  }

  private phoneLayout(s: TwState): ReturnType<Hud['wideLayout']> {
    const W = this.w;
    const H = this.h;
    const tabs = { x: 0, y: H - 26, w: W, h: 26 };
    const open = (s.tab !== null && !s.dialog && !s.report) || s.ui === 'bank' || s.ui === 'store';
    const pw = Math.min(W - 4, 7 * PITCH + 10);
    const ph = 4 * PITCH + 22;
    const panel = open ? { x: Math.floor((W - pw) / 2), y: tabs.y - ph + 1, w: pw, h: ph } : null;
    const above = panel ? panel.y : tabs.y;
    const d = 46;
    const mini = { x: W - d - 4, y: 4, d };
    const orbs = { x: mini.x - 22, y: 4, w: 20, h: 52 };
    const chat = { x: 2, y: above - 43, w: W - 4 - (this.ctx!.striking ? 44 : 0), h: 41 };
    const strike = { x: W - 44, y: above - 44, w: 40, h: 40 };
    const dialog = { x: 2, y: above - 102, w: W - 4, h: 100 };
    const free = { x: 2, y: mini.y + d + 6, w: W - 4, h: chat.y - (mini.y + d + 6) - 2 };
    return { mini, orbs, chat, panel, tabs, strike, dialog, free };
  }

  // ---------------------------------------------------------------- map, orbs, xp

  private mapAndOrbs(s: TwState, m: { x: number; y: number; d: number }, o: Rect): void {
    this.mini = m;
    this.img(ropeRing(m.d + 8), m.x - 4, m.y - 4);
    this.region({ id: 'mini', x: m.x, y: m.y, w: m.d, h: m.d, block: true, point: (ux, uy) => this.ctx!.mapClick(ux, uy), tip: ['Click the map to walk there'] });
    const x = this.ctx!;
    const maxHp = skillLevel(s, 'hitpoints', this.cap);
    const od = this.tall ? 18 : 22;
    const hpY = o.y;
    this.img(orb(od, s.p.hp / Math.max(1, maxHp), 'blood0', 'blood1'), o.x, hpY);
    this.txt(String(s.p.hp), o.x + od / 2, hpY + Math.floor((od - 9) / 2), { c: 'white0', outline: 'ink' }, 'center');
    this.region({ id: 'hp', x: o.x, y: hpY, w: od, h: od, tip: [`Hitpoints ${s.p.hp} / ${maxHp}`, 'Eat cooked fish to heal.'], block: true });
    const runY = hpY + od + 4;
    this.img(orb(od, s.p.energy / 100, s.p.run ? 'gold0' : 'glass1', s.p.run ? 'gold1' : 'glass2', s.p.run), o.x, runY);
    this.txt(String(Math.floor(s.p.energy)), o.x + od / 2, runY + Math.floor((od - 9) / 2), { c: 'white0', outline: 'ink' }, 'center');
    this.region({ id: 'run', x: o.x, y: runY, w: od, h: od, tap: () => x.send({ t: 'run', on: !s.p.run }), tip: [s.p.run ? 'Running: on (R)' : 'Running: off (R)', 'Two tiles a tick, while your energy lasts.'], block: true });
    const sndY = runY + od + 4;
    this.iconBtn('sound', o.x + Math.floor((od - 18) / 2), sndY, 18, 16, x.ui.muted ? 'mute' : 'sound', () => (x.ui.muted = !x.ui.muted), [x.ui.muted ? 'Sound off' : 'Sound on']);
    // Total XP, where the drops fly to.
    const xp = Math.floor(s.xp.reduce((a, b) => a + b, 0));
    const label = `XP ${short(xp)}`;
    const w = measure(label) + 12;
    const bx = o.x - w - 4;
    this.img(plank(w, 15, 5, 0, false), bx, o.y + 1);
    this.txt(label, bx + 6, o.y + 4, ON_WOOD);
    this.xpAt = { x: bx + Math.floor(w / 2), y: o.y + 17 };
  }

  // ---------------------------------------------------------------- chat

  private chat(s: TwState, r: Rect): void {
    const lines = Math.floor((r.h - 8) / LINE);
    if (lines <= 0) return;
    this.img(paper(r.w, r.h, 11), r.x, r.y);
    const all = [...s.msgs.map((m) => ({ tick: m.tick, text: m.text, kind: m.kind })), ...this.ctx!.ui.log].sort((a, b) => a.tick - b.tick);
    const out: { text: string; st: TextStyle }[] = [];
    for (let i = all.length - 1; i >= 0 && out.length < lines; i--) {
      const m = all[i]!;
      const st = MSG_STYLE[m.kind ?? 'game'];
      const ws = wrap(m.text, r.w - 14);
      for (let j = ws.length - 1; j >= 0 && out.length < lines; j--) out.unshift({ text: ws[j]!, st });
    }
    out.forEach((l, i) => this.txt(l.text, r.x + 7, r.y + 4 + i * LINE, l.st));
  }

  // ---------------------------------------------------------------- tabs and the side panel

  private tabBar(s: TwState, r: Rect): void {
    const x = this.ctx!;
    const n = TAB_ICONS.length;
    const tw = this.tall ? Math.min(34, Math.floor((r.w - 8) / n)) : 22;
    const x0 = r.x + Math.floor((r.w - tw * n) / 2);
    if (this.tall) this.img(plank(r.w, r.h, 9, 0, false), r.x, r.y);
    TAB_ICONS.forEach((t, i) => {
      const on = s.tab === t || (this.tall && t === 'pack' && (s.ui === 'bank' || s.ui === 'store') && !s.tab);
      const id = `tab:${t}`;
      const tx = x0 + i * tw;
      if (this.tall) {
        const st: ButtonState = on ? 'on' : x.ui.press === id ? 'down' : this.hov(id) ? 'hover' : 'idle';
        this.img(button(tw - 2, r.h - 6, st), tx + 1, r.y + 3);
        this.img(symbol(t), tx + Math.floor((tw - 13) / 2), r.y + Math.floor((r.h - 13) / 2));
      } else {
        this.img(tab(tw, r.h, on), tx, r.y + (on ? 0 : 2));
        this.img(symbol(t), tx + Math.floor((tw - 13) / 2), r.y + 4 + (on ? 0 : 1));
      }
      this.region({ id, x: tx, y: r.y, w: tw, h: r.h, tap: () => x.send({ t: 'tab', tab: s.tab === t ? (this.tall ? null : t) : t }), tip: [`${TAB_NAMES[t]} (${i + 1})`], block: true });
    });
  }

  private panel(s: TwState, r: Rect, tabs: Rect): void {
    this.img(plank(r.w, r.h, 2, 0, true), r.x, r.y);
    this.region({ id: 'panel', ...r, block: true });
    this.tabBar(s, tabs);
    const t = (s.ui === 'bank' || s.ui === 'store') && this.tall ? 'pack' : (s.tab ?? 'pack');
    const body = { x: r.x + 6, y: r.y + 5, w: r.w - 12, h: r.h - 10 };
    switch (t) {
      case 'pack':
        return this.pack(s, body);
      case 'skills':
        return this.skills(s, body);
      case 'gear':
        return this.gear(s, body);
      case 'quest':
        return this.quest(s, body);
      case 'afk':
        return this.afk(s, body);
    }
  }

  private pack(s: TwState, b: Rect): void {
    const x = this.ctx!;
    const cols = this.tall ? 7 : 4;
    const per = 28;
    const pages = Math.max(1, Math.ceil(s.inv.length / per));
    const page = Math.min(x.ui.page, pages - 1);
    const gx = b.x + Math.floor((b.w - cols * PITCH + 2) / 2);
    // The full rows of empty glass as one picture; slots that differ go on top.
    const shown = Math.min(per, s.inv.length - page * per);
    const fullRows = Math.floor(shown / cols);
    if (fullRows) this.img(glassGrid(cols, fullRows, PITCH, SLOT), gx, b.y);
    for (let i = 0; i < per; i++) {
      const slot = page * per + i;
      if (slot >= s.inv.length) break;
      const sx = gx + (i % cols) * PITCH;
      const sy = b.y + Math.floor(i / cols) * PITCH;
      const id = `slot:${slot}`;
      const it = s.inv[slot];
      if (i >= fullRows * cols || x.ui.use === slot || this.hov(id)) this.slotArt(id, sx, sy, x.ui.use === slot ? 'chosen' : 'idle');
      if (it) this.item(it.id, it.n, sx, sy);
      this.region({
        id,
        x: sx,
        y: sy,
        w: SLOT + 2,
        h: SLOT + 2,
        slot,
        opts: it ? () => packOptions(s, slot, x.ui.use) : undefined,
        tap: it ? undefined : () => (x.ui.use = null),
        block: true,
      });
    }
    // The foot of the pack: free slots and pages.
    const fy = b.y + Math.ceil(per / cols) * PITCH + 1;
    const free = s.inv.filter((it) => !it).length;
    this.txt(`${free} free`, b.x + 2, fy, ON_WOOD_DIM);
    if (pages > 1) {
      const px = b.x + b.w - 50;
      this.btn('page-', px, fy - 2, 14, 13, '<', () => (x.ui.page = (page + pages - 1) % pages));
      this.txt(`${page + 1}/${pages}`, px + 25, fy, ON_WOOD, 'center');
      this.btn('page+', px + 36, fy - 2, 14, 13, '>', () => (x.ui.page = (page + 1) % pages));
    }
  }

  private skills(s: TwState, b: Rect): void {
    const x = this.ctx!;
    const cols = this.tall ? 5 : 2;
    const cw = Math.floor(b.w / cols);
    const ch = this.tall ? 34 : 30;
    SKILLS.forEach((sk, i) => {
      const cx = b.x + (i % cols) * cw;
      const cy = b.y + Math.floor(i / cols) * ch;
      const id = `skill:${sk}`;
      const lvl = skillLevel(s, sk, this.cap);
      const xp = s.xp[i] ?? 0;
      const st: GlassState = x.ui.pinned === id ? 'chosen' : this.hov(id) ? 'hover' : 'idle';
      this.img(glass(cw - 2, ch - 2, st, i), cx, cy);
      this.img(symbol(sk), cx + 3, cy + 3);
      this.txt(String(lvl), cx + cw - 6, cy + 4, lvl >= this.cap ? GOLD : ON_WOOD, 'right');
      // Progress to the next level, as a thin bar.
      const lo = XP_AT[lvl] ?? 0;
      const hi = XP_AT[Math.min(lvl + 1, 99)] ?? lo + 1;
      const f = lvl >= this.cap ? 1 : Math.max(0, Math.min(1, (xp - lo) / Math.max(1, hi - lo)));
      const bw = cw - 10;
      this.g!.fillStyle = PAL.ink2;
      this.g!.fillRect(cx + 4, cy + ch - 8, bw, 3);
      this.g!.fillStyle = lvl >= this.cap ? PAL.gold0 : PAL.glass1;
      this.g!.fillRect(cx + 4, cy + ch - 8, Math.round(bw * f), 3);
      count(2);
      const next = lvl >= this.cap ? 'Top level for this version of the island.' : `${short(hi - xp)} XP to level ${lvl + 1}`;
      this.region({ id, x: cx, y: cy, w: cw - 2, h: ch - 2, tip: [`${SKILL_NAMES[sk]} ${lvl}`, `${short(xp)} XP`, next], tap: () => (x.ui.pinned = x.ui.pinned === id ? null : id), block: true });
    });
    const rows = Math.ceil(SKILLS.length / cols);
    this.txt(`Total level ${totalLevel(s, this.cap)}`, b.x + 2, b.y + rows * ch + 2, ON_WOOD);
    wrap(`Levels stop at ${this.cap} on this island.`, b.w - 4).forEach((l, i) => this.txt(l, b.x + 2, b.y + rows * ch + 2 + LINE * (i + 1), ON_WOOD_DIM));
  }

  private gear(s: TwState, b: Rect): void {
    const x = this.ctx!;
    const cx = b.x + (this.tall ? 40 : Math.floor(b.w / 2));
    const put = (slot: Slot, dx: number, dy: number): void => {
      const sx = cx - 11 + dx;
      const sy = b.y + dy;
      const id = `eq:${slot}`;
      const item = s.eq[slot];
      this.slotArt(id, sx, sy, 'idle');
      if (item) this.item(item, 1, sx, sy);
      else this.img(symbol(slot === 'weapon' ? 'attack' : slot === 'head' ? 'gear' : slot === 'shield' ? 'defence' : 'strength'), sx + 5, sy + 5);
      this.region({
        id,
        x: sx,
        y: sy,
        w: SLOT,
        h: SLOT,
        opts: item ? () => [{ verb: 'Remove', target: itemName(item), a: { t: 'unequip', at: slot } }, { verb: 'Examine', target: itemName(item), local: { k: 'say', text: ITEMS[item]?.examine ?? '' } }] : undefined,
        tip: [item ? itemName(item) : `${slot[0]!.toUpperCase()}${slot.slice(1)}: empty`],
        block: true,
      });
    };
    put('head', 0, 0);
    put('weapon', -26, 26);
    put('body', 0, 26);
    put('shield', 26, 26);
    const gb = gearBonus(s);
    const statsY = b.y + 54;
    const sx = this.tall ? b.x + 82 : b.x + 2;
    const sy0 = this.tall ? b.y : statsY;
    this.txt(`Attack +${gb.att}  Strength +${gb.str}`, sx, sy0, ON_WOOD);
    this.txt(`Defence +${gb.def}  Weight ${gb.weight} kg`, sx, sy0 + LINE, ON_WOOD);
    const by = sy0 + LINE * 2 + 4;
    const bw = this.tall ? b.x + b.w - sx : b.w - 2;
    STYLES.forEach((st, i) => {
      const label = `${st[0]!.toUpperCase()}${st.slice(1)}: ${SKILL_NAMES[STYLE_SKILL[st]]}`;
      this.btn(`style:${st}`, sx, by + i * 17, bw, 15, label, () => x.send({ t: 'style', s: st }), s.p.style === st, false, ['Your hits train this skill (and Hitpoints).']);
    });
  }

  private quest(s: TwState, b: Rect): void {
    let y = b.y;
    this.txt(QUEST.name, b.x + 2, y, GOLD);
    y += LINE + 2;
    if (s.quest === 0) {
      for (const l of wrap('Keeper Ilse in the lighthouse, north-east, is worried about the beacon.', b.w - 4)) {
        this.txt(l, b.x + 2, y, ON_WOOD);
        y += LINE;
      }
    } else {
      QUEST.steps.forEach((stp, i) => {
        const done = s.quest > i + 1;
        const now = s.quest === i + 1;
        for (const l of wrap(`${done ? '✓' : now ? '▸' : '·'} ${stp}`, b.w - 4)) {
          this.txt(l.replace('✓', '•'), b.x + 2, y, done ? ON_WOOD_DIM : now ? ON_WOOD : ON_WOOD_DIM);
          y += LINE;
        }
        y += 2;
      });
      if (s.quest >= 4) {
        this.txt('Done! The fog has lifted.', b.x + 2, y, GOLD);
        y += LINE;
      }
    }
    y += 4;
    this.txt(`Quest points ${s.qp}`, b.x + 2, y, ON_WOOD);
    y += LINE;
    const kills = s.kills.wyrm ?? 0;
    this.txt(s.quest >= 4 ? `Brinewyrm kills ${kills}` : 'Brinewyrm: behind the fog', b.x + 2, y, s.quest >= 4 ? ON_WOOD : ON_WOOD_DIM);
  }

  private afk(s: TwState, b: Rect): void {
    const x = this.ctx!;
    let y = b.y;
    this.txt('While you’re away', b.x + 2, y, GOLD);
    y += LINE + 1;
    const cur = s.afk ? afkRate(s, s.afk, x.rules) : null;
    const curLabel = cur && !('why' in cur) ? cur.label : s.afk ? 'Can’t carry on: ' + (cur && 'why' in cur ? cur.why : '') : 'Nothing yet: do something first.';
    for (const l of wrap(curLabel, b.w - 4).slice(0, 2)) {
      this.txt(l, b.x + 2, y, ON_WOOD);
      y += LINE;
    }
    if (cur && !('why' in cur)) {
      const xph = cur.perTick * cur.xp * x.rules.xpRate * (3600 / x.tickLen);
      this.txt(`about ${perHour(xph)} XP an hour`, b.x + 2, y, ON_WOOD_DIM);
      y += LINE;
    }
    y += 2;
    const half = Math.floor((b.w - 4) / 2);
    this.btn('afk:auto', b.x, y, half, 14, 'Follow me', () => x.send({ t: 'afk', task: 'auto' }), s.afkAuto, false, ['Repeat whatever you did last.']);
    this.btn('afk:drop', b.x + half + 4, y, half, 14, x.ui.drop ? 'Drop' : 'Bank', () => (x.ui.drop = !x.ui.drop), x.ui.drop, false, ['Gathering: bank what you get, or drop it (faster XP).']);
    y += 18;
    const rows = Math.max(1, Math.floor((b.y + b.h - y - 14) / 14));
    const avail = afkTasks(x.ui.drop)
      .map((t) => ({ t, r: afkRate(s, t, x.rules) }))
      .filter((e) => !('why' in e.r));
    const pages = Math.max(1, Math.ceil(avail.length / rows));
    const page = Math.min(x.ui.afkPage, pages - 1);
    avail.slice(page * rows, page * rows + rows).forEach((e, i) => {
      if ('why' in e.r) return;
      const xph = e.r.perTick * e.r.xp * x.rules.xpRate * (3600 / x.tickLen);
      const on = sameAfk(s.afk, e.t) && !s.afkAuto;
      const id = `afk:${i}`;
      const st: GlassState = on ? 'chosen' : this.hov(id) ? 'hover' : 'idle';
      const ry = y + i * 14;
      this.img(glass(b.w, 13, st, i), b.x, ry);
      this.img(symbol(e.r.skill), b.x + 1, ry);
      const rate = perHour(xph);
      const room = b.w - 16 - measure(rate) - 6;
      this.txt(fitText(e.r.label.replace(' (banking)', '').replace(' (dropping)', ''), room), b.x + 16, ry + 2, ON_WOOD);
      this.txt(rate, b.x + b.w - 3, ry + 2, ON_WOOD_DIM, 'right');
      const task = e.t;
      this.region({ id, x: b.x, y: ry, w: b.w, h: 13, tap: () => x.send({ t: 'afk', task }), tip: [e.r.label, `About ${perHour(xph)} XP an hour`], block: true });
    });
    if (pages > 1) {
      const fy = b.y + b.h - 12;
      this.btn('afk-', b.x + b.w - 50, fy, 14, 12, '<', () => (x.ui.afkPage = (page + pages - 1) % pages));
      this.txt(`${page + 1}/${pages}`, b.x + b.w - 25, fy + 1, ON_WOOD, 'center');
      this.btn('afk+', b.x + b.w - 14, fy, 14, 12, '>', () => (x.ui.afkPage = (page + 1) % pages));
    }
  }

  // ---------------------------------------------------------------- strike

  private strike(s: TwState, r: Rect): void {
    const x = this.ctx!;
    const t = s.p.task;
    const sweet = t?.k === 'gather' && t.c === SWING_TICKS - 2;
    const id = 'strike';
    const st: ButtonState = x.ui.press === id ? 'down' : sweet ? 'on' : this.hov(id) ? 'hover' : 'idle';
    this.img(button(r.w, r.h, st), r.x, r.y);
    this.img(symbol('strike'), r.x + Math.floor((r.w - 13) / 2), r.y + 6);
    this.txt('Strike', r.x + Math.floor(r.w / 2), r.y + r.h - 14, sweet ? { c: 'ink', shadow: null } : ON_WOOD, 'center');
    this.region({ id, ...r, tap: () => x.send({ t: 'strike' }), tip: ['Strike on the gold beat (Space)', 'A swing lands a tick early, and surer.'], block: true });
  }

  // ---------------------------------------------------------------- dialog and the welcome-back letter

  private dialog(s: TwState, r: Rect): void {
    const x = this.ctx!;
    const d = s.dialog!;
    const dv = dialogView(s, d.npc, d.node, this.cap);
    if (!dv) return;
    const n = NPCS[d.npc];
    const textX = r.x + 44;
    const tw = r.w - 52;
    const lines = wrap(dv.text, tw);
    const h = Math.max(48, 18 + lines.length * LINE + dv.options.length * 13 + 8);
    const y = r.y + r.h - h;
    this.img(paper(r.w, h, 5), r.x, y);
    this.region({ id: 'dialog', x: r.x, y, w: r.w, h, block: true });
    // Portrait: the islander's head and shoulders, at twice the size, in a little frame.
    this.img(plank(36, 36, 8, 0, false), r.x + 5, y + 6);
    if (n) {
      const look = LOOKS[n.id] ? n.id : 'you';
      const ps = personSprite(look, 'idle', false, false).s;
      this.g!.drawImage(ps.cv as CanvasImageSource, 7, 1, 16, 16, r.x + 7, y + 8, 32, 32);
      count();
    }
    this.txt(dv.speaker, textX, y + 5, { c: 'plum1' });
    lines.forEach((l, i) => this.txt(l, textX, y + 17 + i * LINE, ON_PAPER));
    const oy = y + 19 + lines.length * LINE;
    dv.options.forEach((o, i) => {
      const id = `opt:${i}`;
      const label = `${i + 1}. ${o.label}`;
      const w = measure(label) + 6;
      if (this.hov(id)) {
        this.img(glass(w, 12, 'hover', i), textX - 3, oy + i * 13 - 2);
      }
      this.txt(label, textX, oy + i * 13, this.hov(id) ? { c: 'paper0', shadow: 'ink' } : { c: 'teal1' });
      this.region({ id, x: textX - 3, y: oy + i * 13 - 2, w: Math.max(w, tw), h: 12, tap: () => x.send({ t: 'choose', i }), block: true });
    });
  }

  private report(s: TwState, r: Rect): void {
    const x = this.ctx!;
    const w = Math.min(r.w, 260);
    const lines = wrap((s.report ?? '').replace(/^While you were away:\s*/, ''), w - 20);
    const h = Math.min(r.h, 40 + lines.length * LINE + 22);
    const px = r.x + Math.floor((r.w - w) / 2);
    const py = r.y + Math.floor((r.h - h) / 2);
    this.img(paper(w, h, 9), px, py);
    this.region({ id: 'report', x: px, y: py, w, h, block: true });
    this.txt('While you were away', px + w / 2, py + 8, { c: 'plum1' }, 'center');
    const max = Math.floor((h - 48) / LINE);
    lines.slice(0, max).forEach((l, i) => this.txt(l, px + 10, py + 22 + i * LINE, ON_PAPER));
    this.btn('dismiss', px + w / 2 - 40, py + h - 22, 80, 16, 'Back to work', () => x.send({ t: 'dismiss' }));
  }

  // ---------------------------------------------------------------- bank, store, furnace, anvil

  /** A modal plank with a title and a close button; returns the body. */
  private sheet(r: Rect, w: number, h: number, title: string): Rect {
    const x = this.ctx!;
    w = Math.min(w, r.w);
    h = Math.min(h, r.h);
    const px = r.x + Math.floor((r.w - w) / 2);
    const py = r.y + Math.floor((r.h - h) / 2);
    this.img(plank(w, h, 4, 0, true), px, py);
    this.region({ id: 'sheet', x: px, y: py, w, h, block: true });
    this.img(plank(Math.min(w - 40, measure(title) + 20), 15, 6, 1, false), px + 8, py + 4);
    this.txt(title, px + 18, py + 7, { c: 'ink' });
    this.iconBtn('close', px + w - 22, py + 4, 16, 15, 'close', () => x.send({ t: 'close' }), ['Close (Esc)']);
    return { x: px + 8, y: py + 23, w: w - 16, h: h - 29 };
  }

  private bank(s: TwState, r: Rect): void {
    const x = this.ctx!;
    const cols = this.tall ? 7 : 8;
    // As many rows as fit, up to 3 (tall) or 5 (wide); more pages if not.
    const rows = Math.max(1, Math.min(this.tall ? 3 : 5, Math.floor((r.h - 50) / PITCH)));
    const b = this.sheet(r, cols * PITCH + 16, rows * PITCH + 50, 'Bank of Cadence');
    const ids = Object.keys(s.bank)
      .filter((id) => (s.bank[id] ?? 0) > 0)
      .sort((a, c) => ITEM_ORDER(a) - ITEM_ORDER(c));
    const per = cols * rows;
    const pages = Math.max(1, Math.ceil(ids.length / per));
    const page = Math.min(x.ui.bankPage, pages - 1);
    this.img(recess(cols * PITCH + 2, rows * PITCH + 2), b.x - 1, b.y - 1);
    for (let i = 0; i < per; i++) {
      const id = ids[page * per + i];
      const sx = b.x + (i % cols) * PITCH + 1;
      const sy = b.y + Math.floor(i / cols) * PITCH + 1;
      if (!id) continue;
      const rid = `bank:${id}`;
      this.slotArt(rid, sx, sy, 'idle');
      this.item(id, s.bank[id] ?? 0, sx, sy, true);
      this.region({ id: rid, x: sx, y: sy, w: SLOT, h: SLOT, opts: () => bankOptions(s, id, x.ui.amount), tip: [itemName(id), `${short(s.bank[id] ?? 0)} in the bank`], block: true });
    }
    if (!ids.length) this.txt('Nothing in the bank yet.', b.x + 6, b.y + 8, ON_WOOD_DIM);
    const fy = b.y + rows * PITCH + 6;
    let bx = b.x;
    for (const n of [1, 5, 10, 0]) {
      const label = n === 0 ? 'All' : String(n);
      this.btn(`amt:${n}`, bx, fy, 22, 15, label, () => (x.ui.amount = n), x.ui.amount === n, false, ['Click to withdraw this many']);
      bx += 24;
    }
    const dw = Math.min(74, b.x + b.w - bx - 4);
    const dl = measure('Deposit pack') + 10 <= dw ? 'Deposit pack' : 'Deposit';
    this.btn('depall', b.x + b.w - dw, fy, dw, 15, dl, () => x.send({ t: 'depositAll' }), false, false, ['Deposit everything but your tools']);
    if (pages > 1) {
      this.btn('bp-', bx + 4, fy, 14, 15, '<', () => (x.ui.bankPage = (page + pages - 1) % pages));
      this.btn('bp+', bx + 20, fy, 14, 15, '>', () => (x.ui.bankPage = (page + 1) % pages));
    }
  }

  private store(s: TwState, r: Rect): void {
    const x = this.ctx!;
    const rowH = 15;
    const b = this.sheet(r, this.tall ? r.w : 230, STORE.length * rowH + 52, 'Pell’s Store');
    STORE.forEach((d, i) => {
      const id = `buy:${d.item}`;
      const y = b.y + i * rowH;
      const stock = s.store[d.item] ?? 0;
      const st: GlassState = stock <= 0 ? 'dim' : this.hov(id) ? 'hover' : 'idle';
      this.img(glass(b.w, rowH - 1, st, i), b.x, y);
      this.g!.drawImage(itemIcon(d.item) as CanvasImageSource, 2, 2, 12, 12, b.x + 2, y + 1, 12, 12);
      count();
      this.txt(itemName(d.item), b.x + 18, y + 3, stock > 0 ? ON_WOOD : ON_WOOD_DIM);
      this.txt(`${buyPrice(d.item)}c  ×${stock}`, b.x + b.w - 4, y + 3, ON_WOOD_DIM, 'right');
      this.region({ id, x: b.x, y, w: b.w, h: rowH - 1, opts: () => storeOptions(d.item, x.ui.buyAmount), tip: [itemName(d.item), ITEMS[d.item]?.examine ?? ''], block: true });
    });
    const fy = b.y + STORE.length * rowH + 4;
    let bx = b.x;
    for (const n of [1, 5, 10]) {
      this.btn(`buyamt:${n}`, bx, fy, 22, 15, String(n), () => (x.ui.buyAmount = n), x.ui.buyAmount === n, false, ['Click to buy this many']);
      bx += 24;
    }
    this.img(itemIcon('coins'), b.x + b.w - 70, fy - 1);
    this.txt(short(countItem(s, 'coins')), b.x + b.w - 52, fy + 3, GOLD);
    this.txt('Sell from your pack.', b.x, fy + 19, ON_WOOD_DIM);
  }

  private smelt(s: TwState, r: Rect): void {
    const x = this.ctx!;
    const rowH = 24;
    const b = this.sheet(r, this.tall ? r.w : 220, SMELTING.length * rowH + 34, 'Furnace');
    const lvl = skillLevel(s, 'smithing', this.cap);
    SMELTING.forEach((d, i) => {
      const id = `smelt:${d.bar}`;
      const y = b.y + i * rowH;
      const can = lvl >= d.level && d.inputs.every(([it, n]) => countItem(s, it) >= n);
      this.img(glass(b.w, rowH - 2, !can ? 'dim' : this.hov(id) ? 'hover' : 'idle', i), b.x, y);
      this.img(itemIcon(d.bar), b.x + 3, y + 3);
      this.txt(itemName(d.bar), b.x + 22, y + 3, can ? ON_WOOD : ON_WOOD_DIM);
      this.txt(lvl >= d.level ? d.inputs.map(([it, n]) => `${n} ${itemName(it).toLowerCase()}`).join(' + ') : `Smithing ${d.level}`, b.x + 22, y + 12, ON_WOOD_DIM);
      this.region({ id, x: b.x, y, w: b.w, h: rowH - 2, tap: () => x.send({ t: 'make', id: d.bar }), tip: [`Smelt ${itemName(d.bar).toLowerCase()}s`, `${d.xp} XP each`], block: true });
    });
    this.txt('Smelts until you run out.', b.x, b.y + SMELTING.length * rowH + 2, ON_WOOD_DIM);
  }

  private smith(s: TwState, r: Rect): void {
    const x = this.ctx!;
    const cell = 30;
    const cols = GEAR.length;
    const b = this.sheet(r, cols * cell + 20, (METALS.length + 1) * cell + 40, 'Anvil');
    const lvl = skillLevel(s, 'smithing', this.cap);
    const recipes = [...METALS.flatMap((m) => GEAR.map((g) => SMITHING.find((d) => d.id === `${m.id}_${g.kind}`)!)), SMITHING.find((d) => d.id === 'bronze_bracket')!];
    recipes.forEach((d, i) => {
      if (!d) return;
      const cx = b.x + (i % cols) * cell;
      const cy = b.y + Math.floor(i / cols) * cell;
      const id = `smith:${d.id}`;
      const can = lvl >= d.level && countItem(s, d.bar) >= d.bars;
      this.img(glass(cell - 2, cell - 2, !can ? 'dim' : this.hov(id) ? 'hover' : 'idle', i), cx, cy);
      this.img(itemIcon(d.product), cx + 6, cy + 2);
      this.txt(lvl >= d.level ? `${d.bars}` : `${d.level}`, cx + cell - 5, cy + cell - 12, lvl >= d.level ? (can ? ON_WOOD : ON_WOOD_DIM) : { c: 'blood0', shadow: 'ink' }, 'right');
      this.region({
        id,
        x: cx,
        y: cy,
        w: cell - 2,
        h: cell - 2,
        tap: () => x.send({ t: 'make', id: d.id }),
        tip: [itemName(d.product), lvl >= d.level ? `${d.bars} ${itemName(d.bar).toLowerCase()}${d.bars > 1 ? 's' : ''}, ${d.xp} XP` : `Needs Smithing ${d.level}`],
        block: true,
      });
    });
    this.txt('Number: bars needed (red: level).', b.x, b.y + (METALS.length + 1) * cell + 2, ON_WOOD_DIM);
  }

  // ---------------------------------------------------------------- the right-click menu

  private menu(m: NonNullable<Ui['menu']>): void {
    const x = this.ctx!;
    const rows = m.opts.map((o) => ({ o, w: measure(o.verb) + (o.target ? measure(' ' + o.target) : 0) }));
    const w = Math.min(this.w - 4, Math.max(measure(m.title), ...rows.map((r) => r.w)) + 14);
    const h = 16 + rows.length * 13 + 4;
    const mx = Math.max(2, Math.min(this.w - w - 2, m.x - Math.floor(w / 2)));
    const my = Math.max(2, Math.min(this.h - h - 2, m.y - 6));
    this.img(plank(w, h, 12, 0, false), mx, my);
    this.region({ id: 'menu', x: mx, y: my, w, h, block: true, tap: () => (x.ui.menu = null) });
    this.txt(m.title, mx + 6, my + 4, ON_WOOD_DIM);
    rows.forEach(({ o }, i) => {
      const id = `menu:${i}`;
      const ry = my + 16 + i * 13;
      if (this.hov(id)) this.img(glass(w - 6, 12, 'hover', i), mx + 3, ry - 1);
      const vw = this.txt(o.verb, mx + 6, ry + 1, ON_WOOD);
      if (o.target) this.txt(o.target, mx + 6 + vw + 4, ry + 1, GOLD);
      this.region({
        id,
        x: mx + 2,
        y: ry - 1,
        w: w - 4,
        h: 13,
        tap: () => {
          x.ui.menu = null;
          x.run(o);
        },
        block: true,
      });
    });
  }

  // ---------------------------------------------------------------- the top layer: drops, banners, labels

  /** Per-frame overlays over the HUD. Returns true if it drew anything. */
  overlay(g: Ctx2D, s: TwState, x: HudCtx, frac: number, pointer: { x: number; y: number; label: Opt[] | null; drag: string | null } | null): boolean {
    this.g = g;
    this.ctx = x;
    g.setTransform(this.ph, 0, 0, this.ph, 0, 0);
    g.imageSmoothingEnabled = false;
    let drew = false;
    const age = (tick: number): number => (s.tick - tick + frac) * x.tickLen;
    // XP drops rise to the counter.
    const drops = s.fx.filter((e) => e.k === 'xp' && age(e.tick) < 1.6);
    let stack = 0;
    for (let i = drops.length - 1; i >= 0; i--) {
      const e = drops[i]!;
      if (e.k !== 'xp') continue;
      const a = age(e.tick);
      const y = this.xpAt.y + 34 - (a / 1.6) * 30 + stack * 11;
      stack++;
      const label = `+${short(Math.round(e.xp))}`;
      const lw = measure(label) + 15;
      const lx = this.xpAt.x - Math.floor(lw / 2);
      g.globalAlpha = a > 1.2 ? Math.max(0, 1 - (a - 1.2) / 0.4) : 1;
      this.img(symbol(e.skill), lx, Math.round(y) - 2);
      this.txt(label, lx + 15, Math.round(y), { c: 'white0', outline: 'ink' });
      g.globalAlpha = 1;
      drew = true;
    }
    // Level-up banner.
    const lv = s.fx.filter((e) => e.k === 'level' && age(e.tick) < 3.2);
    const last = lv[lv.length - 1];
    if (last && last.k === 'level') {
      const a = age(last.tick);
      const label = `${SKILL_NAMES[last.skill]} is now level ${last.level}!`;
      const w = measure(label) + 52;
      const bx = Math.floor((this.w - w) / 2);
      const by = this.tall ? 58 : 30;
      const drop = Math.min(1, a / 0.25);
      g.globalAlpha = a > 2.7 ? Math.max(0, 1 - (a - 2.7) / 0.5) : 1;
      this.img(ribbon(w, 22), bx, Math.round(by - (1 - drop) * 12));
      this.img(symbol(last.skill), bx + 14, Math.round(by - (1 - drop) * 12) + 3);
      this.txt(label, bx + 30, Math.round(by - (1 - drop) * 12) + 6, { c: 'gold0', shadow: 'ink' });
      g.globalAlpha = 1;
      drew = true;
    }
    if (pointer) {
      // The label under the pointer: what a click does, and how many more options.
      if (pointer.label && pointer.label.length && !x.ui.menu) {
        const o = pointer.label[0]!;
        const more = pointer.label.length - 1;
        const tail = more > 0 ? ` / ${more} more option${more > 1 ? 's' : ''}` : '';
        const w = measure(o.verb) + (o.target ? measure(' ' + o.target) : 0) + measure(tail) + 10;
        const lx = Math.min(this.w - w - 2, pointer.x + 10);
        const ly = Math.min(this.h - 16, pointer.y + 14);
        this.tipBox(lx, ly, w, 14);
        let tx = lx + 5;
        tx += this.txt(o.verb, tx, ly + 3, ON_WOOD) + 4;
        if (o.target) tx += this.txt(o.target, tx, ly + 3, o.act === false ? ON_WOOD : GOLD);
        if (tail) this.txt(tail, tx, ly + 3, ON_WOOD_DIM);
        drew = true;
      }
      if (pointer.drag) {
        g.globalAlpha = 0.75;
        this.img(itemIcon(pointer.drag), pointer.x - 8, pointer.y - 8);
        g.globalAlpha = 1;
        drew = true;
      }
    }
    // A hovered or pinned region's tip.
    const tipId = x.ui.pinned ?? (x.ui.menu ? null : x.ui.hover);
    const reg = tipId ? this.regions.find((r) => r.id === tipId) : null;
    if (reg?.tip && !(pointer?.label && !reg.id.startsWith('skill'))) {
      const lines = reg.tip.filter(Boolean);
      const w = Math.max(...lines.map((l) => measure(l))) + 10;
      const h = lines.length * LINE + 5;
      let tx = reg.x + Math.floor(reg.w / 2) - Math.floor(w / 2);
      let ty = reg.y - h - 3;
      if (ty < 2) ty = reg.y + reg.h + 3;
      tx = Math.max(2, Math.min(this.w - w - 2, tx));
      this.tipBox(tx, ty, w, h);
      lines.forEach((l, i) => this.txt(l, tx + 5, ty + 3 + i * LINE, i === 0 ? GOLD : ON_WOOD));
      drew = true;
    }
    // Use mode: say what's in your hand.
    if (x.ui.use !== null && s.inv[x.ui.use]) {
      const label = `Use ${itemName(s.inv[x.ui.use]!.id)} on...`;
      const w = measure(label) + 10;
      const ux = Math.floor((this.w - w) / 2);
      const uy = this.tall ? 58 : 8;
      this.tipBox(ux, uy, w, 14);
      this.txt(label, ux + 5, uy + 3, GOLD);
      drew = true;
    }
    return drew;
  }

  private tipBox(x: number, y: number, w: number, h: number): void {
    const g = this.g!;
    g.fillStyle = PAL.ink;
    g.fillRect(x, y, w, h);
    g.fillStyle = PAL.slate0;
    g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle = PAL.drift2;
    g.fillRect(x + 1, y + 1, w - 2, 1);
    count(3);
  }
}

/** An hourly rate short enough for a narrow row: 940, 10.3K, 2.1M. */
const perHour = (n: number): string => (n < 1000 ? String(Math.round(n)) : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}K` : `${(n / 1e6).toFixed(1)}M`);

/** Cut a label to a width, ending in dots. */
function fitText(t: string, w: number): string {
  if (measure(t) <= w) return t;
  let out = t;
  while (out.length > 1 && measure(out + '...') > w) out = out.slice(0, -1);
  return out.trimEnd() + '...';
}

const ORDER = Object.keys(ITEMS);
const ITEM_ORDER = (id: string): number => {
  const i = ORDER.indexOf(id);
  return i < 0 ? 999 : i;
};

/** The gather verb for a resource object type (for the hover label and chat). */
export const verbFor = (type: string): string => RESOURCES[type]?.verb ?? 'Use';
void textImage;
