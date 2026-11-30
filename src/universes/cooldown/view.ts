// Cooldown's view: the lane on a canvas, the interface in the DOM, and every
// input turned into a command for the match. It reads the state and sends
// actions through api.dispatch; it never changes state itself.
//
// Keyboard and mouse: right-click (or left-click) to move or attack, Q W E R
// to cast at the cursor, Shift+Q/W/E/R to level up, A attack-move, S stop,
// B recall, T tonic, P shop, Esc menu, wheel to zoom.
// Touch: a stick on the left; attack, farm and the four abilities on the
// right (tap to auto-aim, drag off the button to aim, drag back to cancel).
import type { Json } from '../../core/universe.ts';
import type { UniverseView, ViewApi } from '../view.ts';
import { HEROES, HERO_IDS, HZ, INVENTORY, ITEMS, ITEM_IDS, MAX_LEVEL, MAX_RANK, SLOT_KEYS, TONIC, V1_TIERS, tierDef, xpToNext, type HeroId, type ItemId, type Slot } from './data.sim.ts';
import {
  abilityCooldown,
  abilityCost,
  abilityPower,
  canCast,
  canRank,
  canShop,
  dist,
  heroOf,
  heroStats,
  isMinion,
  priceFor,
  seconds,
  targetable,
  unitById,
  type Command,
  type Match,
  type MatchEvent,
  type Unit,
} from './match.sim.ts';
import { mmss, type CooldownState } from './sim.ts';
import { camera, COLORS, drawBackdrop, drawMinimap, drawWorld, minimapToWorld, screenDelta, toWorld, type Aim, type Camera, type Fx, type Marker } from './draw.ts';
import { abilityIcon, itemIcon, UI_ICONS } from './icons.ts';
import { heroPlate, logotype } from './art.ts';
import { svgText } from './glyph.ts';
import { Sfx, type Sound } from './sound.ts';
import { CSS, STYLE_ID } from './style.ts';

const SLOTS: readonly Slot[] = [0, 1, 2, 3];
const ME = 0;

const TIER_TEXT: Record<number, string> = {
  1: 'Wanders into your wave, misses most last hits, rarely dodges.',
  2: 'Farms most of its wave, trades when it is ahead, dodges about half your skillshots.',
  3: 'Last-hits everything, leads its skillshots, tracks your cooldowns and its tower range.',
};

const STAT_NAMES: Record<string, string> = { ad: 'attack', ap: 'power', hp: 'health', mana: 'mana', armor: 'armor', mr: 'magic resist', ms: 'move speed', haste: 'haste' };

type Controls = 'auto' | 'touch' | 'mouse';
type CastOn = 'press' | 'release';

function statLine(id: ItemId): string {
  return Object.entries(ITEMS[id].stats)
    .map(([k, v]) => `+${v} ${STAT_NAMES[k] ?? k}`)
    .join(', ');
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/** A button's label in the game's lettering. */
const B = (s: string, size = 10) => svgText(s, { size, weight: 0.14 });

/** The game's lettering at a size (cap height, px), in the current colour unless given one. */
const T = (s: string, size: number, color?: string, weight?: number) => svgText(s, { size, ...(color ? { color } : {}), ...(weight ? { weight } : {}) });

function abilityHtml(slot: Slot): string {
  return `<div class="cd-ab locked" data-slot="${slot}">
    <button class="cd-ability" data-cast="${slot}" data-testid="cd-cast-${slot}" aria-label="${SLOT_KEYS[slot]}"><span class="ic"></span><span class="key">${T(SLOT_KEYS[slot], 8)}</span><span class="cost"></span><i class="sweep"></i><span class="cdt"></span></button>
    <button class="cd-rank" data-rank="${slot}" data-testid="cd-rank-${slot}" aria-label="Level up ${SLOT_KEYS[slot]}"></button>
    <span class="cd-pips"></span>
  </div>`;
}

const HTML = `
<canvas class="cd-world" data-r="canvas"></canvas>
<div class="cd-hud hide" data-r="hud">
  <div class="cd-score" data-r="score"><span class="k b" data-r="kb"></span><span class="time" data-r="time"></span><span class="k o" data-r="ko"></span><span class="sub" data-r="sub"></span></div>
  <canvas class="cd-mini" data-r="mini" aria-label="Minimap"></canvas>
  <div class="cd-dock">
    <div class="cd-util">
      <button class="cd-btn" data-r="shopBtn" data-testid="cd-shop" aria-label="Shop (P)">${UI_ICONS.shop}<span class="gold" data-r="gold"></span></button>
      <button class="cd-btn" data-r="recallBtn" data-testid="cd-recall" aria-label="Recall to base (B)">${UI_ICONS.recall}</button>
      <button class="cd-btn" data-r="tonicBtn" data-testid="cd-tonic" aria-label="Drink a tonic (T)">${itemIcon('tonic')}<span class="n" data-r="tonics"></span></button>
    </div>
    <div class="cd-center">
      <div class="cd-abrow">${SLOTS.map(abilityHtml).join('')}</div>
      <div class="cd-vitals">
        <div class="cd-level" data-r="lvl"></div>
        <div class="cd-bars">
          <div class="cd-bar hp" data-r="hpBar"><i data-r="hp"></i><i class="sh" data-r="sh"></i><b data-r="hpT"></b></div>
          <div class="cd-bar mp"><i data-r="mp"></i><b data-r="mpT"></b></div>
          <div class="cd-bar xp"><i data-r="xp"></i></div>
        </div>
      </div>
    </div>
    <div class="cd-items" data-r="items">${Array.from({ length: INVENTORY }, (_, i) => `<div class="cd-slot" data-item="${i}"></div>`).join('')}</div>
  </div>
  <button class="cd-atk" data-r="atk" data-testid="cd-attack" aria-label="Attack: the enemy hero first, or the nearest target">${UI_ICONS.attack}</button>
  <button class="cd-farm" data-r="farm" data-testid="cd-farm" aria-label="Farm: last-hit a minion">${UI_ICONS.farm}</button>
  <div class="cd-stick idle passive" data-r="stick"><i data-r="knob"></i></div>
  <div class="cd-dead passive hide" data-r="dead"></div>
  <div class="cd-banner passive" data-r="banner"></div>
  <div class="cd-toast passive" data-r="toast"></div>
</div>
<div class="cd-shop hide" data-r="shop" role="dialog" aria-label="Shop"></div>
<div class="cd-screen cd-select hide" data-r="select"></div>
<div class="cd-screen cd-end hide" data-r="end"></div>
<button class="cd-btn cd-pause" data-r="pauseBtn" data-testid="cd-pause" aria-label="Menu (Esc)">${UI_ICONS.pause}</button>
<div class="cd-screen cd-menu hide" data-r="menu" role="dialog" aria-label="Menu"></div>
<div class="cd-paused hide" data-r="paused"><p data-r="pausedT"></p></div>
<div class="cd-tip hide" data-r="tip"></div>
`;

interface TouchAim {
  slot: Slot;
  id: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  dragged: boolean;
}

interface Stick {
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  moved: boolean;
  sent: number;
  ang: number;
}

export default function createCooldownView(): UniverseView {
  let api: ViewApi | null = null;
  let root: HTMLDivElement | null = null;
  const r: Record<string, HTMLElement> = {};
  let canvas: HTMLCanvasElement | null = null;
  let mini: HTMLCanvasElement | null = null;
  let raf = 0;
  const off: (() => void)[] = [];
  let sfx: Sfx | null = null;

  // View-only state: what you're picking, what's open, what you're aiming.
  let pickHero: HeroId = 'aster';
  let pickTier = 1;
  let shopOpen = false;
  let shopAuto = false;
  let menuOpen = false;
  let surrenderArmed = false;
  let controls: Controls = 'auto';
  let castOn: CastOn = 'press';
  let zoom = 1;
  let lastPointer: 'mouse' | 'touch' | null = null;
  let mode: 'mouse' | 'touch' = 'mouse';
  let cam: Camera | null = null;
  let cursor: { x: number; y: number } | null = null;
  let mouseDrag: { id: number; last: number; x: number; y: number } | null = null;
  let keyAim: Slot | null = null;
  let touchAim: TouchAim | null = null;
  let stick: Stick | null = null;
  let held: { kind: 'hero' | 'farm'; last: number } | null = null;
  let marker: Marker | null = null;
  let fx: Fx[] = [];
  const seen = new Map<string, number>();
  let lastMatch: Match | null = null;
  let lastScreen: string | null = null;
  let lastHero: HeroId | null = null;
  let firstBlood = false;
  let bannerUntil = 0;
  let toastUntil = 0;
  let selectKey = '';
  let endKey = '';
  let shopKey = '';
  const cache = new Map<HTMLElement, Map<string, string>>();

  const st = () => api!.slot().state as CooldownState;
  const now = () => performance.now();
  const timeScale = () => 2 ** Math.max(-2, Math.min(2, api?.shared().TIME ?? 0));

  // ------------------------------------------------------------ small DOM helpers

  function put(el: HTMLElement | undefined, key: string, value: string, write: (el: HTMLElement, v: string) => void): void {
    if (!el) return;
    let m = cache.get(el);
    if (!m) {
      m = new Map();
      cache.set(el, m);
    }
    if (m.get(key) === value) return;
    m.set(key, value);
    write(el, value);
  }
  const text = (el: HTMLElement | undefined, v: string) => put(el, 'text', v, (e, s) => (e.textContent = s));
  const html = (el: HTMLElement | undefined, v: string) => put(el, 'html', v, (e, s) => (e.innerHTML = s));
  const style = (el: HTMLElement | undefined, prop: string, v: string) => put(el, `style:${prop}`, v, (e, s) => e.style.setProperty(prop, s));
  const flag = (el: HTMLElement | undefined, cls: string, on: boolean) => put(el, `class:${cls}`, on ? '1' : '0', (e) => e.classList.toggle(cls, on));
  const disabled = (el: HTMLElement | undefined, on: boolean) => put(el, 'disabled', on ? '1' : '0', (e) => ((e as HTMLButtonElement).disabled = on));

  function play(kind: Sound): void {
    sfx?.play(kind, now());
  }

  function saveSettings(): void {
    api?.setSettings({ controls, castOn, zoom } as Record<string, Json>);
  }

  // ------------------------------------------------------------ sending commands

  function inMatch(): Match | null {
    if (!api) return null;
    const s = st();
    return s.screen === 'match' && s.match ? s.match : null;
  }

  function send(cmd: Command, quiet = false): boolean {
    if (!api || !inMatch() || menuOpen) return false;
    const res = api.dispatch({ type: 'cmd', cmd });
    if (!res.ok && !quiet) {
      toast(res.reason ?? 'not now');
      play('deny');
    }
    return res.ok;
  }

  function me(m: Match): Unit {
    return heroOf(m, ME);
  }

  function castAt(slot: Slot, x: number, y: number): void {
    const m = inMatch();
    if (!m) return;
    const u = me(m);
    const def = HEROES[u.h!.def].abilities[slot];
    if (def.aim === 'self') [x, y] = [u.x, u.y];
    if (send({ type: 'cast', slot, x, y })) play('cast');
  }

  /** Where a tap (or a click on the button) aims: the enemy hero in reach, then the nearest minion, then ahead. */
  function autoAim(m: Match, slot: Slot): [number, number] {
    const u = me(m);
    const def = HEROES[u.h!.def].abilities[slot];
    if (def.aim === 'self') return [u.x, u.y];
    const foe = heroOf(m, 1);
    const reach = def.range + (def.aim === 'circle' ? def.size * 0.6 : 0) + 60;
    if (foe.alive && dist(u.x, u.y, foe.x, foe.y) <= reach + foe.r) return [foe.x + foe.vx * 0.25, foe.y + foe.vy * 0.25];
    const sp = Math.hypot(u.vx, u.vy);
    const [fx0, fy0] = sp > 10 ? [u.vx / sp, u.vy / sp] : [Math.cos(u.face), Math.sin(u.face)];
    // Phase Step blinks the way you're going.
    if (u.h!.def === 'aster' && slot === 2) return [u.x + fx0 * def.range, u.y + fy0 * def.range];
    let best: Unit | null = null;
    let bd = Infinity;
    for (const t of m.units) {
      if (!t.alive || t.team === ME || !isMinion(t)) continue;
      const d = dist(u.x, u.y, t.x, t.y);
      if (d <= reach && d < bd) {
        bd = d;
        best = t;
      }
    }
    if (best) return [best.x, best.y];
    return [u.x + fx0 * def.range, u.y + fy0 * def.range];
  }

  function castAuto(slot: Slot): void {
    const m = inMatch();
    if (!m) return;
    const [x, y] = autoAim(m, slot);
    castAt(slot, x, y);
  }

  function cursorWorld(): [number, number] | null {
    if (!cursor || !cam) return null;
    return toWorld(cam, cursor.x, cursor.y);
  }

  function castKey(slot: Slot): void {
    const m = inMatch();
    if (!m) return;
    if (castOn === 'release') {
      keyAim = slot;
      return;
    }
    const at = cursorWorld();
    if (at) castAt(slot, at[0], at[1]);
    else castAuto(slot);
  }

  /**
   * The attack button: the enemy hero if it's close, else the best minion,
   * else push on toward the enemy base, fighting whatever you meet. Farm only
   * ever last-hits.
   */
  function smart(kind: 'hero' | 'farm', quiet: boolean): void {
    const m = inMatch();
    if (!m) return;
    if (send({ type: 'smart', mode: kind }, true)) return;
    const u = me(m);
    if (kind === 'hero' && u.alive) {
      const ahead = u.team === 0 ? 1 : -1;
      send({ type: 'amove', x: u.x + ahead * 900, y: u.y * 0.5 }, true);
    } else if (!quiet) toast('no minion in reach');
  }

  function rank(slot: Slot): void {
    if (send({ type: 'level', slot })) play('click');
  }

  /** A click or tap on the lane: attack what's under it, or walk there. */
  function orderAt(sx: number, sy: number, attackMove = false): void {
    const m = inMatch();
    if (!m || !cam) return;
    const [x, y] = toWorld(cam, sx, sy);
    let pick: Unit | null = null;
    let pd = Infinity;
    const slack = 26 / cam.s;
    for (const u of m.units) {
      if (!targetable(m, ME, u)) continue;
      const d = dist(x, y, u.x, u.y) - u.r;
      if (d > slack) continue;
      const score = d - (u.h ? 1e4 : 0);
      if (score < pd) {
        pd = score;
        pick = u;
      }
    }
    if (pick) {
      if (send({ type: 'attack', target: pick.id }, true)) marker = { x: pick.x, y: pick.y, t0: now(), attack: true };
    } else if (send({ type: attackMove ? 'amove' : 'move', x, y }, true)) marker = { x, y, t0: now(), attack: attackMove };
  }

  // ------------------------------------------------------------ messages

  function toast(msg: string): void {
    const el = r.toast;
    if (!el) return;
    el.textContent = msg.charAt(0).toUpperCase() + msg.slice(1);
    el.classList.add('on');
    toastUntil = now() + 1300;
  }

  function banner(msg: string, tone: 'good' | 'bad' | '' = ''): void {
    const el = r.banner;
    if (!el) return;
    el.innerHTML = T(msg, 15, undefined, 0.14);
    el.classList.toggle('good', tone === 'good');
    el.classList.toggle('bad', tone === 'bad');
    el.classList.add('on');
    bannerUntil = now() + 2400;
  }

  // ------------------------------------------------------------ events from the match: numbers, rings, sounds

  function eventKey(e: MatchEvent): string {
    switch (e.kind) {
      case 'dmg':
        return `${e.tick}d${e.unit}:${Math.round(e.amount * 10)}:${e.dtype}`;
      case 'gold':
        return `${e.tick}g${e.hero}:${e.amount}:${Math.round(e.x)}`;
      case 'kill':
        return `${e.tick}k${e.victim}`;
      case 'level':
        return `${e.tick}l${e.hero}:${e.level}`;
      case 'cast':
        return `${e.tick}c${e.hero}:${e.slot}`;
      case 'down':
        return `${e.tick}x${e.unit}`;
      case 'heal':
        return `${e.tick}h${e.unit}:${Math.round(e.amount)}`;
    }
  }

  function ingest(m: Match, t: number, fresh: boolean): void {
    const mine = me(m);
    const foeName = `${tierDef(m.opts.tiers[1]).name} bot`;
    for (const e of m.events) {
      const key = eventKey(e);
      if (seen.has(key)) continue;
      seen.set(key, e.tick);
      // On the first look at a match (a load, a still frame) old events only draw, quietly.
      const age = ((m.tick - e.tick) / HZ) * 1000;
      if (fresh && age > 900) continue;
      const t0 = t - (fresh ? age : 0);
      const loud = !fresh && !api?.frozen;
      switch (e.kind) {
        case 'dmg': {
          const victim = unitById(m, e.unit);
          if (!victim) break;
          const onMe = victim.id === mine.id;
          const byMe = e.byHero && victim.team !== ME;
          if (!onMe && !byMe) break;
          if (e.amount <= 0) {
            addFx({ kind: 'text', x: e.x, y: e.y, t0, dur: 800, color: COLORS.dim, text: 'dropped', size: 12 });
            break;
          }
          if (onMe && e.amount < 4) break;
          const color = onMe ? COLORS.hurt : e.dtype === 'magic' ? COLORS.magic : e.dtype === 'true' ? COLORS.gold : COLORS.white;
          addFx({ kind: 'text', x: e.x, y: e.y, t0, dur: 850, color, text: `${Math.round(e.amount)}${e.crit ? '!' : ''}`, size: e.crit ? 19 : victim.h ? 16 : 13 });
          if (loud) play(onMe ? 'hurt' : 'hit');
          break;
        }
        case 'gold':
          if (e.hero !== mine.id) break;
          addFx({ kind: 'text', x: e.x, y: e.y - 40, t0, dur: 1000, color: COLORS.gold, text: `+${Math.round(e.amount)}`, size: 14 });
          if (loud) play('gold');
          break;
        case 'heal':
          if (e.unit !== mine.id || e.amount < 15) break;
          addFx({ kind: 'text', x: mine.x, y: mine.y, t0, dur: 900, color: COLORS.heal, text: `+${Math.round(e.amount)}`, size: 14 });
          break;
        case 'level':
          if (e.hero !== mine.id) break;
          addFx({ kind: 'ring', x: mine.x, y: mine.y, t0, dur: 700, color: COLORS.gold, r: 160 });
          if (loud) {
            play('level');
            if (e.level === 4 || e.level === 7) banner(`Level ${e.level}: your ultimate can rank up`, 'good');
          }
          break;
        case 'cast': {
          const u = unitById(m, e.hero);
          if (!u?.h) break;
          if (u.h.def === 'rook' && e.slot === 0) addFx({ kind: 'arc', x: u.x, y: u.y, t0: t0 + 250, dur: 300, color: COLORS.white, r: HEROES.rook.abilities[0].range, ang: u.face });
          if (u.h.def === 'aster' && e.slot === 2) addFx({ kind: 'ring', x: u.x, y: u.y, t0, dur: 400, color: COLORS.light[u.team], r: 110 });
          if (loud && u.id !== mine.id) play('castFoe');
          break;
        }
        case 'kill': {
          const v = unitById(m, e.victim);
          if (!v) break;
          addFx({ kind: 'burst', x: e.x, y: e.y, t0, dur: 900, color: COLORS.team[v.team], r: 260 });
          if (!loud) break;
          if (v.id === mine.id) {
            banner(`The ${foeName} took you down`, 'bad');
            play('death');
          } else {
            banner(firstBlood ? `You took down the ${foeName}` : `First blood on the ${foeName}`, 'good');
            play('kill');
          }
          firstBlood = true;
          break;
        }
        case 'down': {
          const v = unitById(m, e.unit);
          addFx({ kind: 'burst', x: e.x, y: e.y, t0, dur: 1200, color: COLORS.light[v?.team ?? 0], r: 420 });
          if (!loud || e.structure !== 'tower') break;
          const which = v?.structure === 'inner' ? 'inner' : 'outer';
          if (v?.team === ME) banner(`Your ${which} tower fell`, 'bad');
          else banner(`Enemy ${which} tower destroyed`, 'good');
          play('down');
          break;
        }
      }
    }
    if (seen.size > 600) for (const [k, tick] of seen) if (tick < m.tick - 4 * HZ) seen.delete(k);
  }

  function addFx(f: Fx): void {
    fx.push(f);
    if (fx.length > 140) fx.splice(0, fx.length - 140);
  }

  // ------------------------------------------------------------ the shop

  function nextBuy(u: Unit): ItemId | null {
    const h = u.h!;
    for (const id of HEROES[h.def].build) {
      if (h.items.includes(id)) continue;
      return id;
    }
    return null;
  }

  function renderShop(m: Match): void {
    const el = r.shop;
    if (!el) return;
    const u = me(m);
    const h = u.h!;
    const can = canShop(m, u);
    const next = nextBuy(u);
    const key = JSON.stringify([Math.floor(h.gold), h.items, h.tonics, can, u.alive]);
    if (key === shopKey) return;
    shopKey = key;
    const where = !u.alive ? 'You can shop while you wait to respawn.' : can ? 'In your fountain: buy anything.' : 'Buy in your fountain (B to recall). You can look from anywhere.';
    const cards = [...ITEM_IDS, 'tonic' as const]
      .map((id) => {
        if (id === 'tonic') {
          const cant = !can || h.gold + 1e-9 < TONIC.cost || h.tonics >= TONIC.max;
          return `<button class="cd-item${cant ? ' cant' : ''}" data-buy="tonic" ${cant ? 'aria-disabled="true"' : ''}><span class="cd-icon">${itemIcon('tonic')}</span><span class="txt"><span class="nm">Tonic</span><span class="st">Heals ${TONIC.heal} over ${TONIC.seconds} s. You have ${h.tonics} of ${TONIC.max}.</span></span><span class="pr">${T(String(TONIC.cost), 9)}</span></button>`;
        }
        const def = ITEMS[id];
        const { cost } = priceFor(u, id);
        const owned = !!def.unique && h.items.includes(id);
        const cant = owned || !can || h.gold + 1e-9 < cost;
        const parts = def.from.length ? `<span class="st">Builds from ${def.from.map((p) => ITEMS[p].name).join(' + ')}</span>` : '';
        return `<button class="cd-item${cant ? ' cant' : ''}${owned ? ' owned' : ''}${id === next ? ' next' : ''}" data-buy="${id}" ${cant ? 'aria-disabled="true"' : ''}><span class="cd-icon">${itemIcon(id)}</span><span class="txt">${id === next ? '<span class="tag">Suggested next</span>' : ''}<span class="nm">${esc(def.name)}</span><span class="st">${statLine(id)}</span>${parts}</span><span class="pr">${owned ? '<span class="cap">owned</span>' : T(String(cost), 9)}</span></button>`;
      })
      .join('');
    const inv = h.items
      .map((id, i) =>
        id
          ? `<button data-sell="${i}" aria-label="Sell ${esc(ITEMS[id].name)} for ${Math.floor(ITEMS[id].cost * 0.6)}" ${can ? '' : 'disabled'}>${itemIcon(id)}<span>sell ${Math.floor(ITEMS[id].cost * 0.6)}</span></button>`
          : `<button disabled aria-label="Empty slot"></button>`,
      )
      .join('');
    el.innerHTML = `<header><span class="ttl">${T('Shop', 14, undefined, 0.15)}</span><span class="gold">${T(String(Math.floor(h.gold)), 12)}<span class="cap">gold</span></span><button class="cd-btn" data-close aria-label="Close the shop">${T('x', 9)}</button></header>
      <div class="where${can ? ' ok' : ''}">${where}</div>
      <div class="list">${cards}</div>
      <div class="cd-inv"><span class="cap">Bag</span>${inv}</div>`;
  }

  function toggleShop(on: boolean): void {
    shopOpen = on;
    shopAuto = false;
    shopKey = '';
    hideTip();
  }

  // ------------------------------------------------------------ select, end and menu screens

  function renderSelect(s: CooldownState): void {
    const key = JSON.stringify([pickHero, pickTier, s.unlocked, s.record, api?.host]);
    if (key === selectKey) return;
    selectKey = key;
    const heroes = HERO_IDS.map((id) => {
      const d = HEROES[id];
      const rec = s.record[id];
      const best = rec.best > 0 ? `best: beat the ${tierDef(rec.best).name} bot` : 'no wins yet';
      return `<button class="cd-hero${id === pickHero ? ' on' : ''}" data-hero="${id}" data-testid="cd-hero-${id}" aria-pressed="${id === pickHero}">${heroPlate(id, 72)}<span><span class="role">${d.role}</span><span class="nm">${T(d.name, 17, undefined, 0.15)}</span><span class="bl">${esc(d.blurb)}</span><span class="rec">${rec.games} played, ${rec.wins} won, ${best}</span></span></button>`;
    }).join('');
    const d = HEROES[pickHero];
    const kit = [
      `<div><span class="hd"><span class="kk">${T('·', 9)}</span>${esc(d.passive.name)}<span class="cap">passive</span></span>${esc(d.passive.text)}</div>`,
      ...SLOTS.map((sl) => `<div><span class="hd"><span class="kk">${T(SLOT_KEYS[sl], 9, undefined, 0.15)}</span>${esc(d.abilities[sl].name)}</span>${esc(d.abilities[sl].text)}</div>`),
    ].join('');
    const tiers = Array.from({ length: V1_TIERS }, (_, i) => i + 1)
      .map((t) => {
        const name = tierDef(t).name;
        const locked = t > s.unlocked;
        const beaten = HERO_IDS.filter((h) => s.record[h].best >= t);
        const state = locked ? `Beat the ${tierDef(t - 1).name} bot to unlock` : beaten.length ? `Beaten with ${beaten.map((h) => HEROES[h].name).join(' and ')}` : 'Open';
        return `<button class="cd-tier${t === pickTier ? ' on' : ''}" data-tier="${t}" data-testid="cd-tier-${t}" ${locked ? 'disabled' : ''} aria-pressed="${t === pickTier}"><span class="nm">${T(`${name} bot`, 11, undefined, 0.15)}</span><span class="ds">${TIER_TEXT[t] ?? ''}</span><span class="st">${state}</span></button>`;
      })
      .join('');
    const help =
      mode === 'touch'
        ? 'Left thumb moves. On the right: attack, farm, and your abilities (tap to aim for you, or drag to aim). Tap + to level an ability.'
        : 'Right-click to move or attack. Q W E R cast at the cursor; Shift+Q/W/E/R levels up. A attack-move, S stop, B recall, T tonic, P shop, Esc menu.';
    const el = r.select!;
    el.innerHTML = `<div class="inner">
      <div class="head"><h1 style="margin:0">${logotype(mode === 'touch' && (root?.clientWidth ?? 800) < 480 ? 34 : 50)}</h1>
      <p class="lede">One lane, two heroes, and a bot that wants your core. Break its towers, then break the core.</p></div>
      <div class="cd-heroes">${heroes}</div>
      <div class="cd-kit">${kit}</div>
      <div class="cd-tiers">${tiers}</div>
      <button class="cd-btn primary cd-go" data-go data-testid="cd-start" aria-label="Play ${esc(d.name)} against the ${tierDef(pickTier).name} bot">${B(`Fight the ${tierDef(pickTier).name} bot`, 13)}</button>
      <p class="cd-help">${help}</p>
    </div>`;
  }

  function renderEnd(s: CooldownState): void {
    const L = s.last;
    const key = JSON.stringify([s.matches, L, s.unlocked]);
    if (key === endKey) return;
    endKey = key;
    const el = r.end!;
    if (!L) {
      el.innerHTML = '';
      return;
    }
    const name = tierDef(L.tier).name;
    const title = L.won ? 'Victory' : L.surrendered ? 'Forfeit' : 'Defeat';
    const csPct = L.csChances > 0 ? Math.round((100 * L.cs) / L.csChances) : 0;
    const next = L.promoted && L.tier < V1_TIERS ? L.tier + 1 : 0;
    const where = api?.host === 'solo' ? 'the computer' : "God's Computer";
    el.innerHTML = `<div class="inner">
      <h2 class="${L.won ? 'won' : 'lost'}">${T(title, 38, undefined, 0.15)}</h2>
      <p class="sub">${esc(HEROES[L.hero].name)} against the ${name} bot's ${esc(HEROES[L.foe].name)}, ${mmss(L.seconds)}</p>
      <div class="cd-stats">
        <div>${T(`${L.kills} / ${L.deaths}`, 16)}<span>takedowns / deaths</span></div>
        <div>${T(String(L.cs), 16)}<span>last hits, ${csPct}% of those in reach</span></div>
        <div>${T(String(L.level), 16)}<span>level</span></div>
        <div>${T(fmt(L.gold), 16, '#f2c14e')}<span>gold earned</span></div>
      </div>
      ${L.paid > 0 ? `<p class="paid" aria-label="${fmt(L.paid)} gold to ${where}">${T(`+${fmt(L.paid)}`, 13)}<span class="cap" style="color:inherit;align-self:center;margin-left:7px">gold to ${where}</span></p>` : ''}
      ${L.promoted ? `<p class="promo">Promoted: ${next ? `the ${tierDef(next).name} bot is open` : `you've cleared this version's ladder`}.</p>` : ''}
      <div class="cd-row">
        ${next ? `<button class="cd-btn primary" data-play="${next}" data-testid="cd-next">${B(`Fight the ${tierDef(next).name} bot`)}</button>` : ''}
        <button class="cd-btn${next ? '' : ' primary'}" data-play="${L.tier}" data-testid="cd-rematch">${B('Rematch')}</button>
        <button class="cd-btn" data-continue data-testid="cd-continue">${B('Choose a hero')}</button>
      </div>
    </div>`;
  }

  function renderMenu(): void {
    const el = r.menu!;
    const playing = !!inMatch();
    const back = api?.host === 'solo' ? 'Page menu' : "Back to God's Computer";
    const seg = (name: string, value: string, label: string, on: boolean) => `<button class="cd-btn${on ? ' on' : ''}" data-set="${name}" data-value="${value}" aria-pressed="${on}">${B(label, 9)}</button>`;
    el.innerHTML = `<div class="inner">
      <h2>${T(playing ? 'Paused' : 'Menu', 20, undefined, 0.15)}</h2>
      <div class="col">
        <button class="cd-btn primary" data-resume data-testid="cd-resume">${B(playing ? 'Resume' : 'Close', 11)}</button>
        ${playing ? `<button class="cd-btn danger" data-surrender data-testid="cd-surrender">${B(surrenderArmed ? 'Tap again to surrender' : 'Surrender', 11)}</button>` : ''}
        <button class="cd-btn" data-computer data-testid="cd-to-computer">${B(back, 11)}</button>
      </div>
      <p class="lbl cap">Controls</p>
      <div class="cd-seg">${seg('controls', 'auto', 'Auto', controls === 'auto')}${seg('controls', 'mouse', 'Mouse', controls === 'mouse')}${seg('controls', 'touch', 'Touch', controls === 'touch')}</div>
      <p class="lbl cap">Abilities cast</p>
      <div class="cd-seg">${seg('castOn', 'press', 'On key down', castOn === 'press')}${seg('castOn', 'release', 'On release', castOn === 'release')}</div>
      <p class="help">Right-click to move or attack. Q W E R cast at the cursor, Shift+Q/W/E/R levels up. A attack-move, S stop, B recall, T tonic, P shop, wheel to zoom. On touch: left thumb moves; tap an ability to aim it for you, drag to aim, drag back onto it to cancel.</p>
    </div>`;
  }

  function toggleMenu(on: boolean): void {
    menuOpen = on;
    surrenderArmed = false;
    keyAim = null;
    touchAim = null;
    hideTip();
    api?.setPaused(on);
    if (on) renderMenu();
  }

  function start(hero: HeroId, tier: number): void {
    if (!api) return;
    const s = st();
    if (s.screen === 'end') api.dispatch({ type: 'continue' });
    const res = api.dispatch({ type: 'start', hero, tier });
    if (!res.ok) toast(res.reason ?? 'not now');
    else play('click');
  }

  // ------------------------------------------------------------ tooltips (mouse)

  function showTip(el: HTMLElement, body: string): void {
    const tip = r.tip;
    if (!tip || !root || mode !== 'mouse') return;
    tip.innerHTML = body;
    tip.classList.remove('hide');
    const box = el.getBoundingClientRect();
    const rb = root.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    const left = Math.max(6, Math.min(rb.width - tw - 6, box.left - rb.left + box.width / 2 - tw / 2));
    const above = box.top - rb.top - th - 10;
    tip.style.left = `${left}px`;
    tip.style.top = `${above > 6 ? above : box.bottom - rb.top + 10}px`;
  }

  function hideTip(): void {
    r.tip?.classList.add('hide');
  }

  function abilityTip(slot: Slot): string {
    const m = inMatch();
    if (!m) return '';
    const u = me(m);
    const def = HEROES[u.h!.def].abilities[slot];
    const rk = u.h!.ranks[slot];
    const at = Math.max(1, rk);
    const power = Math.round(abilityPower(u, slot, at));
    const meta = [`rank ${rk} of ${MAX_RANK[slot]}`, `${Math.round(abilityCost(m, u, slot, at))} mana`, `${abilityCooldown(m, u, slot, at).toFixed(1)} s cooldown`, power > 0 ? `${power} ${slot === 1 && u.h!.def === 'rook' ? 'shield' : 'damage'}` : ''].filter(Boolean).join(' · ');
    return `<b>${SLOT_KEYS[slot]} · ${esc(def.name)}</b>${esc(def.text)}<div class="meta">${meta}</div>`;
  }

  // ------------------------------------------------------------ per-frame interface

  function chooseMode(): 'mouse' | 'touch' {
    const w = root?.clientWidth ?? 0;
    if (w > 0 && w < 560) return 'touch';
    if (controls !== 'auto') return controls;
    if (lastPointer) return lastPointer;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    return coarse || w < 700 ? 'touch' : 'mouse';
  }

  function setHeroIcons(hero: HeroId): void {
    if (lastHero === hero) return;
    lastHero = hero;
    for (const slot of SLOTS) {
      const ab = root?.querySelector<HTMLElement>(`.cd-ab[data-slot="${slot}"]`);
      if (!ab) continue;
      const def = HEROES[hero].abilities[slot];
      ab.querySelector('.ic')!.innerHTML = abilityIcon(hero, slot);
      ab.querySelector('.cd-ability')!.setAttribute('aria-label', `${SLOT_KEYS[slot]}: ${def.name}`);
      ab.querySelector('.cd-pips')!.innerHTML = '<i></i>'.repeat(MAX_RANK[slot]);
    }
  }

  function updateHud(s: CooldownState, m: Match, t: number): void {
    const u = me(m);
    const h = u.h!;
    setHeroIcons(h.def);
    html(r.kb, T(String(h.kills), 15, undefined, 0.16));
    html(r.ko, T(String(heroOf(m, 1).h!.kills), 15, undefined, 0.16));
    html(r.time, T(mmss(seconds(m)), 12));
    text(r.sub, `${tierDef(s.tier).name} bot · ${h.cs} cs`);
    const st0 = heroStats(u);
    html(r.lvl, T(String(h.level), mode === 'touch' ? 9 : 11, undefined, 0.16));
    style(r.hpBar, '--tick', `${(100 * (st0.maxHp > 1400 ? 200 : 100)) / Math.max(1, st0.maxHp)}%`);
    style(r.hp, 'width', `${(100 * Math.max(0, u.hp)) / Math.max(1, st0.maxHp)}%`);
    const shield = Math.min(1 - u.hp / st0.maxHp, u.shield / st0.maxHp);
    style(r.sh, 'left', `${(100 * Math.max(0, u.hp)) / Math.max(1, st0.maxHp)}%`);
    style(r.sh, 'width', `${100 * Math.max(0, shield)}%`);
    text(r.hpT, `${Math.ceil(Math.max(0, u.hp))} / ${Math.round(st0.maxHp)}`);
    style(r.mp, 'width', `${(100 * h.mana) / Math.max(1, st0.maxMana)}%`);
    text(r.mpT, `${Math.floor(h.mana)} / ${Math.round(st0.maxMana)}`);
    style(r.xp, 'width', h.level >= MAX_LEVEL ? '100%' : `${(100 * h.xp) / xpToNext(h.level)}%`);
    html(r.gold, T(String(Math.floor(h.gold)), 10, '#f2c14e'));
    html(r.tonics, T(String(h.tonics), 8, '#8d99ab'));
    disabled(r.tonicBtn, h.tonics <= 0 || !u.alive);
    flag(r.recallBtn, 'on', h.recall > 0);
    flag(r.shopBtn, 'on', shopOpen);
    for (const slot of SLOTS) {
      const ab = root!.querySelector<HTMLElement>(`.cd-ab[data-slot="${slot}"]`)!;
      const rk = h.ranks[slot];
      const cd = h.cds[slot];
      const total = abilityCooldown(m, u, slot, Math.max(1, rk));
      const cost = abilityCost(m, u, slot, Math.max(1, rk));
      flag(ab, 'locked', rk <= 0);
      flag(ab, 'nomana', rk > 0 && cd <= 1e-9 && h.mana + 1e-9 < cost);
      flag(ab, 'ready', canCast(m, u, slot));
      flag(ab, 'canrank', canRank(u, slot));
      flag(ab, 'aiming', touchAim?.slot === slot || keyAim === slot);
      const btn = ab.querySelector<HTMLElement>('.cd-ability')!;
      style(btn, '--cd', cd > 1e-9 ? `${Math.min(100, (100 * cd) / Math.max(0.01, total))}%` : '0%');
      html(ab.querySelector<HTMLElement>('.cdt')!, cd > 1e-9 ? T(cd < 1 ? cd.toFixed(1) : String(Math.ceil(cd)), 15, undefined, 0.16) : '');
      html(ab.querySelector<HTMLElement>('.cost')!, rk > 0 && cost > 0 && mode === 'mouse' ? T(String(Math.round(cost)), 7) : '');
      const pips = ab.querySelectorAll<HTMLElement>('.cd-pips i');
      pips.forEach((p, i) => flag(p, 'on', i < rk));
    }
    const slots = r.items!.children;
    for (let i = 0; i < INVENTORY; i++) {
      const id = h.items[i] ?? null;
      html(slots[i] as HTMLElement, id ? itemIcon(id) : '');
    }
    const dead = r.dead!;
    flag(dead, 'hide', u.alive);
    if (!u.alive) html(dead, `${T(`Back in ${Math.ceil(h.respawn)}`, 18, undefined, 0.15)}<span>Shop while you wait (${mode === 'touch' ? 'the bag, top left' : 'P'})</span>`);
    if (t > toastUntil) r.toast?.classList.remove('on');
    if (t > bannerUntil) r.banner?.classList.remove('on');
    // The stick: where your thumb is, or a faint hint where it goes.
    const sk = r.stick!;
    if (stick) {
      flag(sk, 'idle', false);
      style(sk, 'left', `${stick.x0}px`);
      style(sk, 'top', `${stick.y0}px`);
      const dx = stick.x - stick.x0;
      const dy = stick.y - stick.y0;
      const len = Math.hypot(dx, dy);
      const k = len > 46 ? 46 / len : 1;
      style(r.knob, 'transform', `translate(${dx * k}px, ${dy * k}px)`);
    } else {
      flag(sk, 'idle', true);
      style(sk, 'left', '92px');
      style(sk, 'top', `${(root?.clientHeight ?? 600) - 120}px`);
      style(r.knob, 'transform', 'translate(0px, 0px)');
    }
    // Close a shop that opened by itself once you walk out of the fountain.
    if (shopAuto && u.alive && !canShop(m, u)) {
      shopOpen = false;
      shopAuto = false;
    }
    flag(r.shop, 'hide', !shopOpen);
    if (shopOpen) renderShop(m);
  }

  // ------------------------------------------------------------ the frame

  function frame(): void {
    raf = 0;
    if (!api || !root || !canvas) return;
    const t = now();
    const s = st();
    // A host that hasn't laid out yet (or a test page) still gets its screens.
    const w = root.clientWidth || 960;
    const h = root.clientHeight || 600;
    const nextMode = chooseMode();
    if (nextMode !== mode) {
      mode = nextMode;
      selectKey = '';
      shopKey = '';
      hideTip();
    }
    flag(root, 'touch', mode === 'touch');
    flag(root, 'mouse', mode === 'mouse');
    const rot = h > w * 1.05;
    flag(root, 'rot', rot);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = canvas.getContext('2d');
    const m = s.screen === 'match' ? s.match : null;
    if (s.screen !== lastScreen) {
      if (lastScreen === 'match' && s.screen === 'end' && s.last) play(s.last.won ? 'win' : 'lose');
      if (s.screen !== 'match') {
        shopOpen = false;
        keyAim = null;
        touchAim = null;
        stick = null;
        held = null;
      }
      lastScreen = s.screen;
    }
    flag(r.hud, 'hide', !m);
    flag(r.select, 'hide', s.screen !== 'select');
    flag(r.end, 'hide', s.screen !== 'end');
    if (s.screen === 'select') renderSelect(s);
    if (s.screen === 'end') renderEnd(s);
    if (m) {
      const fresh = m !== lastMatch;
      if (fresh) {
        const u0 = me(m);
        fx = [];
        seen.clear();
        firstBlood = m.events.some((e) => e.kind === 'kill') || heroOf(m, 0).h!.kills + heroOf(m, 1).h!.kills > 0;
        if (m.tick < 12 * HZ && canShop(m, u0) && u0.h!.gold >= 300) {
          shopOpen = true;
          shopAuto = true;
          shopKey = '';
        }
        lastMatch = m;
      }
      ingest(m, t, fresh);
      fx = fx.filter((f) => t - f.t0 < f.dur);
      const u = me(m);
      const lerp = Math.min(2 / HZ, api.sinceTick()) * timeScale();
      const fxp = u.alive ? u.x + u.vx * lerp : u.x;
      const fyp = u.alive ? u.y + u.vy * lerp : u.y;
      cam = camera(w, h, fxp, fyp, zoom);
      // Held buttons and the stick keep sending, a few times a second.
      tickHeld(m, u, t);
      let aim: Aim | null = null;
      if (touchAim) aim = touchAimPoint(m, touchAim);
      else if (keyAim !== null) {
        const at = cursorWorld();
        if (at) aim = { slot: keyAim, x: at[0], y: at[1] };
      }
      if (g) drawWorld(g, cam, dpr, { m, me: u.id, lerp, now: t, aim, marker, fx });
      if (mini) {
        const mw = rot ? 58 : mode === 'touch' ? 200 : 240;
        const mh = rot ? 180 : mode === 'touch' ? 46 : 54;
        if (mini.width !== Math.round(mw * dpr) || mini.height !== Math.round(mh * dpr)) {
          mini.width = Math.round(mw * dpr);
          mini.height = Math.round(mh * dpr);
          mini.style.width = `${mw}px`;
          mini.style.height = `${mh}px`;
        }
        const mg = mini.getContext('2d');
        if (mg) drawMinimap(mg, mw, mh, dpr, m, u.id, cam, rot);
      }
      updateHud(s, m, t);
    } else {
      lastMatch = null;
      cam = null;
      if (g) drawBackdrop(g, w, h, dpr, api.frozen ? 0 : t, null);
    }
    const why = api.paused();
    const showPause = !menuOpen && (why === 'away' || why === 'recompiling') && !!m;
    flag(r.paused, 'hide', !showPause);
    if (showPause) html(r.pausedT, why === 'recompiling' ? `${T('Recompiling', 14)}<span class="cap">the constants changed</span>` : `${T('Paused', 14)}<span class="cap">click or press a key to carry on</span>`);
    flag(r.menu, 'hide', !menuOpen);
    if (!api.frozen) raf = requestAnimationFrame(frame);
  }

  function touchAimPoint(m: Match, a: TouchAim): Aim {
    const u = me(m);
    const def = HEROES[u.h!.def].abilities[a.slot];
    const len = Math.hypot(a.dx, a.dy);
    if (!a.dragged || !cam || len < 1) {
      const [x, y] = autoAim(m, a.slot);
      return { slot: a.slot, x, y };
    }
    const [wx, wy] = screenDelta(cam, a.dx, a.dy);
    const wl = Math.max(1e-6, Math.hypot(wx, wy));
    const share = def.aim === 'circle' || (def.aim === 'dash' && u.h!.def === 'aster') ? Math.max(0.12, Math.min(1, (len - 12) / 90)) : 1;
    const reach = Math.max(def.range * share, 1);
    return { slot: a.slot, x: u.x + (wx / wl) * reach, y: u.y + (wy / wl) * reach, cancel: len < 24 };
  }

  function tickHeld(m: Match, u: Unit, t: number): void {
    if (menuOpen) return;
    if (held && t - held.last > 350) {
      held.last = t;
      smart(held.kind, true);
    }
    if (stick && cam && u.alive) {
      const dx = stick.x - stick.x0;
      const dy = stick.y - stick.y0;
      const len = Math.hypot(dx, dy);
      if (len > 12) {
        const [wx, wy] = screenDelta(cam, dx, dy);
        const ang = Math.atan2(wy, wx);
        let turn = Math.abs(ang - stick.ang) % (Math.PI * 2);
        if (turn > Math.PI) turn = Math.PI * 2 - turn;
        // Every so often, sooner when the thumb turns.
        if ((turn > 0.2 && t - stick.sent > 90) || t - stick.sent > 380) {
          const reach = 520;
          if (send({ type: 'move', x: u.x + Math.cos(ang) * reach, y: u.y + Math.sin(ang) * reach }, true)) {
            stick.sent = t;
            stick.ang = ang;
            stick.moved = true;
          }
        }
      }
    }
    if (mouseDrag && cursor && cam && t - mouseDrag.last > 140) {
      const [x, y] = toWorld(cam, cursor.x, cursor.y);
      if (dist(x, y, mouseDrag.x, mouseDrag.y) > 40) {
        mouseDrag.last = t;
        mouseDrag.x = x;
        mouseDrag.y = y;
        send({ type: 'move', x, y }, true);
      }
    }
    void m;
  }

  // ------------------------------------------------------------ input wiring

  function local(e: PointerEvent | MouseEvent): { x: number; y: number } {
    const b = root!.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  }

  function wire(): void {
    const c = canvas!;
    const listen = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, opts);
      off.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };

    listen(root!, 'pointerdown', (e) => {
      lastPointer = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    }, { capture: true });
    listen(root!, 'contextmenu', (e) => e.preventDefault());

    listen(c, 'pointerdown', (e) => {
      if (!inMatch() || menuOpen) return;
      e.preventDefault();
      hideTip();
      const p = local(e);
      if (e.pointerType === 'mouse') {
        cursor = p;
        if (keyAim !== null) {
          // With cast-on-release, a click casts too; right-click cancels.
          if (e.button === 0) fireKeyAim();
          else keyAim = null;
          return;
        }
        if (e.button !== 0 && e.button !== 2) return;
        orderAt(p.x, p.y);
        if (cam) {
          const [x, y] = toWorld(cam, p.x, p.y);
          mouseDrag = { id: e.pointerId, last: now(), x, y };
          c.setPointerCapture(e.pointerId);
        }
        return;
      }
      const w = root!.clientWidth;
      const h = root!.clientHeight;
      if (!stick && p.x < w * 0.5 && p.y > h * 0.32) {
        stick = { id: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y, moved: false, sent: 0, ang: 99 };
        c.setPointerCapture(e.pointerId);
        return;
      }
      orderAt(p.x, p.y);
    });
    listen(c, 'pointermove', (e) => {
      const p = local(e);
      if (e.pointerType === 'mouse') cursor = p;
      if (stick && e.pointerId === stick.id) {
        stick.x = p.x;
        stick.y = p.y;
      }
    });
    const endPointer = (e: PointerEvent) => {
      if (mouseDrag && e.pointerId === mouseDrag.id) mouseDrag = null;
      if (stick && e.pointerId === stick.id) {
        if (stick.moved) send({ type: 'stop' }, true);
        stick = null;
      }
    };
    listen(c, 'pointerup', endPointer);
    listen(c, 'pointercancel', endPointer);
    listen(c, 'pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !mouseDrag) cursor = cursor ? { ...cursor } : null;
    });
    listen(c, 'wheel', (e) => {
      if (!inMatch()) return;
      e.preventDefault();
      zoom = Math.max(0.7, Math.min(1.45, zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
      saveSettings();
    }, { passive: false });

    // Abilities: click (mouse) casts with auto-aim; touch taps auto-aim, drags aim.
    for (const slot of SLOTS) {
      const btn = root!.querySelector<HTMLElement>(`.cd-ability[data-cast="${slot}"]`)!;
      listen(btn, 'pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!inMatch() || menuOpen) return;
        if (e.pointerType === 'mouse') {
          castAuto(slot);
          return;
        }
        const b = btn.getBoundingClientRect();
        touchAim = { slot, id: e.pointerId, x0: b.left + b.width / 2, y0: b.top + b.height / 2, dx: 0, dy: 0, dragged: false };
        btn.setPointerCapture(e.pointerId);
      });
      listen(btn, 'pointermove', (e) => {
        if (!touchAim || touchAim.id !== e.pointerId) return;
        touchAim.dx = e.clientX - touchAim.x0;
        touchAim.dy = e.clientY - touchAim.y0;
        if (Math.hypot(touchAim.dx, touchAim.dy) > 30) touchAim.dragged = true;
      });
      listen(btn, 'pointerup', (e) => {
        if (!touchAim || touchAim.id !== e.pointerId) return;
        const a = touchAim;
        touchAim = null;
        const m = inMatch();
        if (!m) return;
        if (!a.dragged) return castAuto(slot);
        const aim = touchAimPoint(m, a);
        if (aim.cancel) return;
        castAt(slot, aim.x, aim.y);
      });
      listen(btn, 'pointercancel', () => {
        touchAim = null;
      });
      listen(btn, 'pointerenter', (e) => {
        if (e.pointerType === 'mouse') showTip(btn, abilityTip(slot));
      });
      listen(btn, 'pointerleave', hideTip);
      const plus = root!.querySelector<HTMLElement>(`.cd-rank[data-rank="${slot}"]`)!;
      listen(plus, 'pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        rank(slot);
      });
    }

    const hold = (el: HTMLElement, kind: 'hero' | 'farm') => {
      listen(el, 'pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!inMatch() || menuOpen) return;
        smart(kind, false);
        held = { kind, last: now() };
        el.setPointerCapture(e.pointerId);
      });
      const release = () => {
        held = null;
      };
      listen(el, 'pointerup', release);
      listen(el, 'pointercancel', release);
    };
    hold(r.atk!, 'hero');
    hold(r.farm!, 'farm');

    listen(r.shopBtn!, 'click', () => toggleShop(!shopOpen));
    listen(r.recallBtn!, 'click', () => send({ type: 'recall' }));
    listen(r.tonicBtn!, 'click', () => send({ type: 'tonic' }));
    listen(r.pauseBtn!, 'click', () => toggleMenu(!menuOpen));

    listen(mini!, 'pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const m = inMatch();
      if (!m || menuOpen) return;
      const b = mini!.getBoundingClientRect();
      const rot = root!.clientHeight > root!.clientWidth * 1.05;
      const [x, y] = minimapToWorld(b.width, b.height, rot, e.clientX - b.left, e.clientY - b.top);
      if (send({ type: 'move', x, y }, true)) marker = { x, y, t0: now(), attack: false };
    });

    listen(r.shop!, 'click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-buy],[data-sell],[data-close]');
      if (!el) return;
      if (el.hasAttribute('data-close')) return toggleShop(false);
      const buy = el.getAttribute('data-buy');
      if (buy) {
        if (send({ type: 'buy', item: buy as ItemId | 'tonic' })) play('gold');
        return;
      }
      const sell = el.getAttribute('data-sell');
      if (sell !== null && send({ type: 'sell', index: Number(sell) })) play('click');
    });
    listen(r.shop!, 'pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-buy]');
      const id = el?.getAttribute('data-buy');
      if (!el || !id || id === 'tonic') return hideTip();
      const d = ITEMS[id as ItemId];
      showTip(el, `<b>${esc(d.name)}</b>${statLine(d.id)}${d.unique ? '<div class="meta">Only one.</div>' : ''}`);
    });
    listen(r.shop!, 'pointerleave', hideTip);

    listen(r.select!, 'click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-hero],[data-tier],[data-go]');
      if (!el) return;
      const hero = el.getAttribute('data-hero');
      const tier = el.getAttribute('data-tier');
      if (hero) pickHero = hero as HeroId;
      else if (tier) pickTier = Number(tier);
      else return start(pickHero, pickTier);
      play('click');
    });
    listen(r.end!, 'click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-play],[data-continue]');
      if (!el || !api) return;
      const s = st();
      if (el.hasAttribute('data-continue')) {
        api.dispatch({ type: 'continue' });
        return;
      }
      const tier = Number(el.getAttribute('data-play'));
      pickTier = tier;
      start(s.last?.hero ?? pickHero, tier);
    });
    listen(r.menu!, 'click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!el || !api) return;
      if (el.hasAttribute('data-resume')) return toggleMenu(false);
      if (el.hasAttribute('data-computer')) return api.toComputer();
      if (el.hasAttribute('data-surrender')) {
        if (!surrenderArmed) {
          surrenderArmed = true;
          renderMenu();
          return;
        }
        api.dispatch({ type: 'surrender' });
        toggleMenu(false);
        return;
      }
      const set = el.getAttribute('data-set');
      const value = el.getAttribute('data-value');
      if (set === 'controls' && (value === 'auto' || value === 'touch' || value === 'mouse')) {
        controls = value;
        if (value !== 'auto') lastPointer = null;
      } else if (set === 'castOn' && (value === 'press' || value === 'release')) castOn = value;
      saveSettings();
      renderMenu();
    });

    listen(window, 'keydown', (e) => {
      if (!api?.visible()) return;
      const tgt = e.target as HTMLElement | null;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return;
      if (e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (keyAim !== null) keyAim = null;
        else if (shopOpen) toggleShop(false);
        else toggleMenu(!menuOpen);
        return;
      }
      if (menuOpen) return;
      const s = st();
      if (s.screen === 'select' && e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        return start(pickHero, pickTier);
      }
      if (!inMatch()) return;
      lastPointer = lastPointer ?? 'mouse';
      const k = e.key.toLowerCase();
      const slot = 'qwer'.indexOf(k);
      if (slot >= 0) {
        e.preventDefault();
        if (e.repeat) return;
        if (e.shiftKey || e.ctrlKey) rank(slot as Slot);
        else castKey(slot as Slot);
        return;
      }
      if (e.repeat || e.ctrlKey) return;
      const at = cursorWorld();
      switch (k) {
        case 'a':
          if (at) {
            e.preventDefault();
            if (cursor) orderAt(cursor.x, cursor.y, true);
          }
          break;
        case 's':
          e.preventDefault();
          send({ type: 'stop' }, true);
          break;
        case 'b':
          e.preventDefault();
          send({ type: 'recall' });
          break;
        case 't':
        case '1':
          e.preventDefault();
          send({ type: 'tonic' });
          break;
        case 'p':
          e.preventDefault();
          toggleShop(!shopOpen);
          break;
      }
    });
    listen(window, 'keyup', (e) => {
      if (keyAim === null) return;
      const slot = 'qwer'.indexOf(e.key.toLowerCase());
      if (slot === keyAim) fireKeyAim();
    });
  }

  function fireKeyAim(): void {
    if (keyAim === null) return;
    const slot = keyAim;
    keyAim = null;
    const at = cursorWorld();
    if (at) castAt(slot, at[0], at[1]);
    else castAuto(slot);
  }

  return {
    ownsPause: true,
    mount(host, a) {
      api = a;
      if (!document.getElementById(STYLE_ID)) {
        const tag = document.createElement('style');
        tag.id = STYLE_ID;
        tag.textContent = CSS;
        document.head.appendChild(tag);
      }
      const set = a.settings();
      if (set.controls === 'touch' || set.controls === 'mouse' || set.controls === 'auto') controls = set.controls;
      if (set.castOn === 'press' || set.castOn === 'release') castOn = set.castOn;
      if (typeof set.zoom === 'number' && Number.isFinite(set.zoom)) zoom = Math.max(0.7, Math.min(1.45, set.zoom));
      const s = a.slot().state as CooldownState;
      pickHero = s.hero;
      pickTier = Math.min(s.unlocked, Math.max(1, s.tier));
      if (s.last && s.last.promoted && s.last.tier < V1_TIERS) pickTier = Math.min(s.unlocked, s.last.tier + 1);
      sfx = new Sfx(() => api?.audio() ?? null);
      root = document.createElement('div');
      root.className = 'cd mouse';
      root.setAttribute('data-testid', 'cooldown');
      root.innerHTML = HTML;
      for (const el of root.querySelectorAll<HTMLElement>('[data-r]')) r[el.dataset.r!] = el;
      canvas = r.canvas as HTMLCanvasElement;
      mini = r.mini as HTMLCanvasElement;
      host.appendChild(root);
      wire();
      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => {
          if (api?.frozen && !raf) frame();
        });
        ro.observe(root);
        off.push(() => ro.disconnect());
      }
      frame();
    },
    unmount() {
      cancelAnimationFrame(raf);
      raf = 0;
      if (menuOpen) api?.setPaused(false);
      for (const f of off.splice(0)) f();
      root?.remove();
      root = null;
      canvas = null;
      mini = null;
      cache.clear();
      seen.clear();
      fx = [];
      sfx = null;
      api = null;
    },
  };
}
