// Momentum renderer: flat vector silhouettes on a sky that warms with speed.
// The canvas draws the course, the runner, ghosts and speed lines; the HUD,
// track select, results and pause menu are DOM on top (readable, testable,
// tappable), styled and drawn in ui.ts. The view only reads state and sends
// actions: buttons go to the sim the moment they change, stamped by the host.
//
// Input: arrows or A/D to run, W, Up or Space to jump, S, Down or Shift to
// slide, J or the mouse to grapple, R to restart, Esc to pause. A gamepad
// works the same (stick or D-pad, A jump, B or RT grapple, X or LT slide).
// On a phone the runner runs by itself and the screen has Jump, Grapple and
// Slide buttons.
import type { UniverseView, ViewApi } from '../view.ts';
import { BOT_DEFS, followerFor } from './bots.sim.ts';
import { BRONZE, DEV, MEDALS, TRACK_COUNT, lineMarks, medalTimes, trackAt, trackData } from './medals.sim.ts';
import { EV_ATTACH, EV_JUMP, EV_LAND, EV_WALLJUMP, GRAPPLE, HZ, JUMP, LEFT, RIGHT, SLIDE, pickAnchor, speedOf, type Rules, type Runner } from './physics.sim.ts';
import { isOver, newRun, press, runTime, stepRun, type Run } from './race.sim.ts';
import { Follower } from './route.sim.ts';
import { clockSpeed, rulesFrom, unlocked, type MomentumState } from './sim.ts';
import type { Track } from './track.sim.ts';
import { CSS, DEFS, GLYPH, SegLine, alpha, courseSvg, medalBadge as badge, medalIcon, seg, tachCells } from './ui.ts';

/** The HUD's tach: cells, and the speed that fills it (m/s). */
const TACH_CELLS = 24;
const TACH_TOP = 40;

/** World metres → the look of a speed: 0 cool .. 1 warm. Warmth starts climbing well before 25 m/s and is full by 38. */
function warmth(speed: number): number {
  return Math.max(0, Math.min(1, (speed - 14) / 24));
}

function mix(a: number[], b: number[], t: number): string {
  const c = a.map((v, i) => Math.round(v + (b[i]! - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

const SKY_TOP = { cool: [9, 16, 36], warm: [38, 10, 30] };
const SKY_LOW = { cool: [36, 70, 120], warm: [255, 116, 64] };
const EDGE = { cool: [95, 212, 255], warm: [255, 190, 80] };
const LAYERS = [
  { k: 0.08, base: 0.42, amp: 0.2, w: [10, 26], col: { cool: [22, 36, 66], warm: [86, 30, 52] } },
  { k: 0.2, base: 0.3, amp: 0.16, w: [6, 16], col: { cool: [16, 26, 50], warm: [62, 20, 40] } },
  { k: 0.45, base: 0.18, amp: 0.12, w: [3, 9], col: { cool: [11, 18, 36], warm: [40, 13, 28] } },
];

export function formatTime(t: number | null): string {
  if (t === null || !Number.isFinite(t)) return '--:--.--';
  const neg = t < 0;
  const a = Math.abs(t);
  const m = Math.floor(a / 60);
  const s = a - m * 60;
  return `${neg ? '-' : ''}${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

function medalBadge(m: number): string {
  return badge(m, MEDALS);
}

/** A recorded path, one position per run tick from "go". */
interface Path {
  label: string;
  colour: string;
  xs: Float32Array;
  ys: Float32Array;
  n: number;
}

function pathOf(run: Run, track: Track, next: (r: Run) => number, label: string, colour: string): Path {
  const cap = 300 * HZ;
  const xs = new Float32Array(cap);
  const ys = new Float32Array(cap);
  let n = 0;
  while (!isOver(run) && n < cap) {
    press(run, next(run));
    stepRun(run, track);
    if (run.tick > run.countdown) {
      xs[n] = run.runner.x;
      ys[n] = run.runner.y;
      n++;
    }
  }
  return { label, colour, xs, ys, n };
}

/** The ghosts raced alongside: your best (if any) and three rival bots, under the run's rules. */
function ghostsFor(state: MomentumState, run: Run): Path[] {
  const track = trackAt(run.track);
  const out: Path[] = [];
  const best = state.records[run.track]?.best;
  if (best) {
    const r = newRun(track, run.track, best.seed, best.rules, 0);
    const ins = best.inputs;
    const shift = best.countdown;
    let i = 0;
    out.push(
      pathOf(
        r,
        track,
        (rr) => {
          while (i < ins.length && ins[i]! - shift <= rr.tick) {
            rr.held = ins[i + 1]!;
            i += 2;
          }
          return rr.held;
        },
        'Best',
        '#ffd24a',
      ),
    );
  }
  const rivals = BOT_DEFS.filter((d) => d.id !== 'perfect');
  rivals.forEach((d, k) => {
    const f = followerFor(run.track, d, 1000 + 17 * k + run.track);
    out.push(pathOf(newRun(track, run.track, run.seed, run.rules, 0), track, (rr) => f.next(rr), d.id, ['#9fb4ff', '#c79bff', '#7dffb0'][k]!));
  });
  return out;
}

export default function createMomentumView(): UniverseView {
  let api: ViewApi | null = null;
  let root: HTMLDivElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let g2: CanvasRenderingContext2D | null = null;
  let raf = 0;
  const cleanups: (() => void)[] = [];
  const el: Record<string, HTMLElement> = {};
  const text: Record<string, string> = {};

  // Input
  const keys = new Set<string>();
  const pads = { jump: false, grapple: false, slide: false };
  let mouseGrapple = false;
  let gamepad = 0;
  let touch = false;
  let lastScreen = '';
  let lastRun: Run | null = null;
  let menu = false;
  let selected = 0;

  // Drawing
  let ghosts: Path[] = [];
  let prev = { x: 0, y: 0, tick: -1 };
  let cur = { x: 0, y: 0, tick: -1 };
  let cam = { x: 0, y: 0, zoom: 1, init: false };
  let lastFrame = 0;
  let dustT = 0;
  /** Canvas pixels per CSS pixel: starts sharp, drops as far as the frame rate needs (never below 1). */
  let res = 0;
  const gaps: number[] = [];
  // HUD displays
  let clockSeg: SegLine | null = null;
  let speedSeg: SegLine | null = null;
  let tach: HTMLElement[] = [];
  let tachLit = -1;
  // Sound
  let beatAt = 0;
  let beatN = 0;

  const st = (): MomentumState => api!.slot().state as MomentumState;
  const rules = (): Rules => rulesFrom({ constants: api!.constants(), shared: api!.shared() });

  function setText(key: string, value: string): void {
    if (text[key] === value) return;
    text[key] = value;
    const e = el[key];
    if (e) e.textContent = value;
  }
  function setHtml(key: string, value: string): void {
    if (text[key] === value) return;
    text[key] = value;
    const e = el[key];
    if (e) e.innerHTML = value;
  }
  function show(key: string, on: boolean): void {
    const e = el[key];
    if (e && e.hidden === on) e.hidden = !on;
  }

  // ---- input ---------------------------------------------------------------

  function held(): number {
    let b = 0;
    const k = (...names: string[]) => names.some((n) => keys.has(n));
    if (k('ArrowLeft', 'a', 'A')) b |= LEFT;
    if (k('ArrowRight', 'd', 'D') || (touch && !(b & LEFT))) b |= RIGHT;
    if (k('ArrowUp', 'w', 'W', ' ') || pads.jump) b |= JUMP;
    if (k('ArrowDown', 's', 'S', 'Shift') || pads.slide) b |= SLIDE;
    if (k('j', 'J') || pads.grapple || mouseGrapple) b |= GRAPPLE;
    return (b | gamepad) & 31;
  }

  /** Send the held buttons if the sim doesn't have them yet. */
  function sync(): void {
    if (!api || api.frozen || menu) return;
    const s = st();
    const r = s.run;
    if (s.screen !== 'race' || !r || isOver(r)) return;
    const b = held();
    const pending = s.queue.length > 0 ? s.queue[s.queue.length - 1]! : r.held;
    if (b !== pending || (s.paused && b !== 0)) api.dispatch({ type: 'input', b });
    drawKeys(b);
  }

  function drawKeys(b: number): void {
    const on = (k: string, bit: number) => {
      const e = el[k];
      if (e) e.classList.toggle('on', (b & bit) !== 0);
    };
    on('k-left', LEFT);
    on('k-right', RIGHT);
    on('k-jump', JUMP);
    on('k-slide', SLIDE);
    on('k-grapple', GRAPPLE);
    for (const [k, bit] of [
      ['pad-jump', JUMP],
      ['pad-grapple', GRAPPLE],
      ['pad-slide', SLIDE],
    ] as const) {
      const e = el[k];
      if (e) e.classList.toggle('on', (b & bit) !== 0);
    }
  }

  function start(track: number): void {
    if (!api) return;
    menu = false;
    api.setPaused(false);
    api.dispatch({ type: 'start', track });
  }

  function restart(): void {
    if (!api) return;
    menu = false;
    api.setPaused(false);
    api.dispatch({ type: 'restart' });
  }

  function toMenu(): void {
    if (!api) return;
    menu = false;
    api.setPaused(false);
    api.dispatch({ type: 'menu' });
  }

  function openMenu(on: boolean): void {
    if (!api) return;
    if (on) {
      const r = st().run;
      if (r && !isOver(r)) api.dispatch({ type: 'input', b: 0 });
    }
    menu = on;
    api.setPaused(on);
    // The host pausing for the menu reads, to the race, like looking away;
    // closing the menu is the player carrying on, so carry on (after the
    // usual get-ready beat) instead of showing "the race stopped".
    if (!on) {
      const s = st();
      if (s.screen === 'race' && s.paused) api.dispatch({ type: 'resume' });
    }
    renderPanels(true);
  }

  function onKey(e: KeyboardEvent, down: boolean): void {
    if (!api || !api.visible()) return;
    const s = st();
    const k = e.key;
    if (down && k === 'Escape') {
      e.preventDefault();
      if (s.screen === 'race') openMenu(!menu);
      else if (s.screen === 'results') toMenu();
      else api.toComputer();
      return;
    }
    if (down && !e.repeat) {
      if (s.screen === 'select') {
        if (k === 'ArrowRight' || k === 'ArrowDown') moveSel(1);
        else if (k === 'ArrowLeft' || k === 'ArrowUp') moveSel(-1);
        else if (k === 'Enter' || k === ' ') {
          if (unlocked(s, selected)) start(selected);
        } else return;
        e.preventDefault();
        return;
      }
      if (s.screen === 'results') {
        if (k === 'r' || k === 'R' || k === 'Enter' || k === ' ') restart();
        else if ((k === 'n' || k === 'N') && s.last && unlocked(s, s.last.track + 1)) start(s.last.track + 1);
        else if (k === 't' || k === 'T') toMenu();
        else return;
        e.preventDefault();
        return;
      }
      if (s.screen === 'race' && (k === 'r' || k === 'R')) {
        e.preventDefault();
        restart();
        return;
      }
    }
    const game = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Shift', 'a', 'd', 'w', 's', 'j', 'A', 'D', 'W', 'S', 'J'];
    if (!game.includes(k)) return;
    e.preventDefault();
    if (down) keys.add(k);
    else {
      keys.delete(k);
      if (k.length === 1) keys.delete(k === k.toLowerCase() ? k.toUpperCase() : k.toLowerCase());
    }
    if (menu && down) return;
    sync();
  }

  function moveSel(d: number): void {
    selected = (selected + d + TRACK_COUNT) % TRACK_COUNT;
    renderPanels(true);
    (root?.querySelector(`[data-track="${selected}"]`) as HTMLElement | null)?.focus();
  }

  function pollGamepad(): void {
    const list = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let b = 0;
    for (const p of list) {
      if (!p) continue;
      const btn = (i: number) => !!p.buttons[i]?.pressed;
      const ax = p.axes[0] ?? 0;
      if (ax < -0.4 || btn(14)) b |= LEFT;
      if (ax > 0.4 || btn(15)) b |= RIGHT;
      if (btn(0)) b |= JUMP;
      if (btn(1) || btn(7) || btn(5)) b |= GRAPPLE;
      if (btn(2) || btn(6) || btn(4) || (p.axes[1] ?? 0) > 0.6 || btn(13)) b |= SLIDE;
    }
    if (b !== gamepad) {
      gamepad = b;
      sync();
    }
  }

  // ---- panels (DOM) -------------------------------------------------------

  function cups(): { cup: number; tracks: number[] }[] {
    const out: { cup: number; tracks: number[] }[] = [];
    for (let i = 0; i < TRACK_COUNT; i++) {
      const c = trackData(i).cup;
      let g = out.find((x) => x.cup === c);
      if (!g) out.push((g = { cup: c, tracks: [] }));
      g.tracks.push(i);
    }
    return out;
  }

  function trackCard(s: MomentumState, i: number, r: Rules): string {
    const d = trackData(i);
    const rec = s.records[i]!;
    const open = unlocked(s, i);
    const t = medalTimes(i, r);
    const best = rec.best ? formatTime(rec.best.time) : '--:--.--';
    const next = rec.medal >= DEV ? null : rec.medal + 1;
    const goal = next === null ? '<span>All medals</span>' : `<span class="mo-medal m${next}">${medalIcon(next)}${MEDALS[next]} <b>${formatTime(t[next]!)}</b></span>`;
    const foot = open
      ? `${medalBadge(rec.medal)}<span>Best <b>${best}</b></span>${goal}`
      : `<span class="mo-lock">${GLYPH.lock}Silver on ${trackData(i - 1).name} opens it</span>`;
    return `<button class="mo-track${i === selected ? ' sel' : ''}" data-track="${i}" ${open ? '' : 'disabled aria-disabled="true"'} aria-label="${d.name}${open ? '' : ', locked'}">
      <span class="mo-num">${seg(String(i + 1).padStart(2, '0'))}</span>
      <span class="mo-tn">${alpha(d.name)}</span>
      <span class="mo-tb">${d.blurb}</span>
      <span class="mo-course">${courseSvg(i)}</span>
      <span class="mo-foot">${foot}</span>
    </button>`;
  }

  function renderPanels(force = false): void {
    if (!api || !root) return;
    const s = st();
    const key = `${s.screen}|${menu}|${s.paused}|${selected}|${s.last?.time}|${s.records.map((r) => r.medal).join('')}|${touch}`;
    if (!force && key === lastScreen) return;
    lastScreen = key;
    const r = rules();
    const corner = api.host === 'solo' ? 'Menu' : "God's Computer";
    show('select', s.screen === 'select');
    show('hud', s.screen === 'race');
    show('pausebtn', s.screen === 'race');
    show('pads', s.screen === 'race' && !menu);
    show('hint', s.screen === 'race' && !menu);
    if (s.screen === 'select') {
      const points = s.records.reduce((a, rec) => a + [0, 1, 2, 3, 5][rec.medal]!, 0);
      setHtml(
        'select',
        `<div class="mo-back"><button class="mo-btn alt" data-act="computer">${GLYPH.left}${corner}</button></div>
        <div class="mo-head">
          <div><h1><span class="mo-sr">Momentum</span>${alpha('Momentum', true)}</h1><span class="mo-file">momentum.c · keep your speed</span></div>
          <div class="mo-points"><span class="mo-cap">Medal points <b style="color:var(--chalk)">${points}</b> / 30</span><span class="mo-tach">${tachCells(30, points)}</span></div>
        </div>
        <p class="mo-sub">Silver opens the next track. Gold takes a few tries. Developer is the line God's own bot drew.</p>
        ${cups()
          .map((c) => `<div class="mo-cup"><span class="mo-cap">Cup ${c.cup}</span></div><div class="mo-tracks">${c.tracks.map((i) => trackCard(s, i, r)).join('')}</div>`)
          .join('')}`,
      );
    }
    const panel = el.panel!;
    if (s.screen === 'results' && s.last) {
      const L = s.last;
      const d = trackData(L.track);
      const t = medalTimes(L.track, r);
      const rec = s.records[L.track]!;
      const delta = L.time !== null && L.prevBest !== null ? L.time - L.prevBest : null;
      const line =
        L.time === null
          ? 'Out of time.'
          : L.newBest && L.prevBest !== null
            ? `New best, ${Math.abs(delta!).toFixed(2)} s faster.`
            : L.newBest
              ? 'First finish.'
              : `${delta!.toFixed(2)} s off your best (${formatTime(L.prevBest)}).`;
      const next = rec.medal >= DEV ? null : rec.medal + 1;
      const goal = next === null ? 'You matched the developer.' : `Next: ${MEDALS[next]} at ${formatTime(t[next]!)}.`;
      const opened = L.unlocked !== null ? `<p><b>${trackData(L.unlocked).name}</b> is open.</p>` : '';
      const canNext = L.track + 1 < TRACK_COUNT && unlocked(s, L.track + 1);
      const prevSplit = (k: number) => (k > 0 ? L.splits[k - 1]! : 0);
      const bestSplits = rec.best?.splits ?? [];
      panel.innerHTML = `<div class="mo-card" role="dialog" aria-label="Results">
        <div class="mo-cap">Track ${L.track + 1} · ${d.name}</div>
        <div class="mo-res-time" data-testid="mo-result-time">${seg(formatTime(L.time))}<span class="mo-sr">${formatTime(L.time)}</span></div>
        <div class="mo-res-line">${medalBadge(L.medal)}<span>${line}</span></div>
        <p>${goal}</p>
        ${opened}
        <div class="mo-tele">
          <div><span class="mo-cap">Top speed</span><b>${L.topSpeed.toFixed(1)} m/s</b></div>
          <div><span class="mo-cap">Falls</span><b>${L.falls}</b></div>
          <div><span class="mo-cap">Best</span><b>${formatTime(rec.best?.time ?? null)}</b></div>
        </div>
        ${
          L.time === null
            ? ''
            : `<div class="mo-splits" aria-label="Splits">${L.splits
                .map((x, k) => {
                  const ahead = bestSplits[k] !== undefined && !L.newBest ? x <= bestSplits[k]! : true;
                  const name = k === L.splits.length - 1 ? 'Fin' : `CP${k + 1}`;
                  return `<span style="flex-grow:${Math.max(0.5, x - prevSplit(k)).toFixed(2)};--c:${ahead ? 'var(--cyan)' : 'var(--stop)'}" title="${name} ${formatTime(x)}">${name}</span>`;
                })
                .join('')}</div>`
        }
        <div class="mo-btns">
          <button class="mo-btn" data-act="restart">Race again<kbd>R</kbd></button>
          ${canNext ? `<button class="mo-btn alt" data-act="next">Next track<kbd>N</kbd></button>` : ''}
          <button class="mo-btn alt" data-act="menu">Tracks<kbd>T</kbd></button>
        </div></div>`;
      panel.hidden = false;
    } else if (s.screen === 'race' && menu) {
      panel.innerHTML = `<div class="mo-card" role="dialog" aria-label="Paused">
        <div class="mo-cap">Track ${s.track + 1} · ${trackData(s.track).name}</div><h2><span class="mo-sr">Paused</span>${alpha('Paused', true)}</h2>
        <div class="mo-btns">
          <button class="mo-btn" data-act="resume">Resume<kbd>Esc</kbd></button>
          <button class="mo-btn alt" data-act="restart">Restart<kbd>R</kbd></button>
          <button class="mo-btn alt" data-act="menu">Tracks</button>
          <button class="mo-btn alt" data-act="computer">${corner}</button>
        </div></div>`;
      panel.hidden = false;
    } else if (s.screen === 'race' && s.paused) {
      panel.innerHTML = `<div class="mo-card" role="dialog" aria-label="Paused">
        <div class="mo-cap">${trackData(s.track).name}</div><h2><span class="mo-sr">Paused</span>${alpha('Paused', true)}</h2><p>The race stopped when you looked away. Press a key or tap to carry on.</p>
        <div class="mo-btns"><button class="mo-btn" data-act="resume">Carry on</button>
        <button class="mo-btn alt" data-act="restart">Restart<kbd>R</kbd></button></div></div>`;
      panel.hidden = false;
    } else {
      panel.hidden = true;
      panel.innerHTML = '';
    }
  }

  function onClick(e: MouseEvent): void {
    if (!api) return;
    const t = (e.target as HTMLElement).closest('[data-act],[data-track]') as HTMLElement | null;
    if (!t) return;
    const s = st();
    if (t.dataset.track !== undefined) {
      const i = Number(t.dataset.track);
      selected = i;
      if (unlocked(s, i)) start(i);
      return;
    }
    switch (t.dataset.act) {
      case 'restart':
        restart();
        break;
      case 'next':
        if (s.last) start(s.last.track + 1);
        break;
      case 'menu':
        toMenu();
        break;
      case 'resume':
        if (menu) openMenu(false);
        else api.dispatch({ type: 'resume' });
        break;
      case 'computer':
        if (menu) openMenu(false);
        api.toComputer();
        break;
      case 'pause':
        openMenu(true);
        break;
    }
  }

  // ---- drawing ------------------------------------------------------------

  function track(): Track {
    const s = st();
    return trackAt(s.run ? s.run.track : s.track);
  }

  function frame(now: number): void {
    raf = 0;
    if (!api) return;
    if (api.visible()) {
      pollGamepad();
      sync();
      renderPanels();
      hud();
      if (canvas && g2) draw(now);
      sound();
    }
    adapt(now - lastFrame);
    lastFrame = now;
    if (!api.frozen) raf = requestAnimationFrame(frame);
  }

  /**
   * Dynamic resolution. Filling the canvas is most of a frame's cost on a
   * phone (a 2.6x screen is 2 million pixels), so when frames run slow the
   * canvas renders at fewer pixels, scaled by the cost (pixels go as the
   * square of the scale), in quarter steps down to 1. It never climbs back
   * within a mount, so it can't oscillate; a hitch is ignored (median).
   */
  function adapt(gap: number): void {
    if (gap <= 0 || gap > 250 || res <= 1) return;
    gaps.push(gap);
    if (gaps.length < 12) return;
    const sorted = gaps.splice(0).sort((a, b) => a - b);
    const med = sorted[sorted.length >> 1]!;
    if (med < 21) return;
    res = Math.max(1, Math.floor(res * Math.sqrt(14 / med) * 4) / 4);
  }

  function draw(now: number): void {
    const c = canvas!;
    const g = g2!;
    const full = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (res === 0) res = full;
    const dpr = Math.min(full, res);
    const w = c.clientWidth || 360;
    const h = c.clientHeight || 640;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = st();
    const t = track();
    const run = s.run;
    if (run !== lastRun) {
      lastRun = run;
      ghosts = run ? ghostsFor(s, run) : [];
      cam.init = false;
      prev = cur = { x: run ? run.runner.x : t.data.start[0], y: run ? run.runner.y : t.data.start[1], tick: run ? run.tick : 0 };
    }
    let ru: Runner | null = run ? run.runner : null;
    let x = ru ? ru.x : t.data.start[0];
    let y = ru ? ru.y : t.data.start[1];
    if (run && run.tick !== cur.tick) {
      prev = cur;
      cur = { x: run.runner.x, y: run.runner.y, tick: run.tick };
    }
    // Between ticks: draw where the runner is going.
    let alpha = 1;
    if (run && !api!.frozen && !s.paused && !menu) {
      alpha = Math.max(0, Math.min(1, api!.sinceTick() * HZ * clockSpeed({ constants: api!.constants(), shared: api!.shared() })));
      if (cur.tick - prev.tick === 1) {
        x = prev.x + (cur.x - prev.x) * alpha;
        y = prev.y + (cur.y - prev.y) * alpha;
      }
    }
    const speed = ru ? speedOf(ru) : 0;
    const warm = warmth(speed);
    // Camera: look ahead along the velocity, zoom out with speed.
    const base = Math.min(w, h) / (w < 600 ? 15 : 19);
    const zoom = base / (1 + Math.min(0.6, speed / 55));
    const vx = ru ? ru.vx : 0;
    const vy = ru ? ru.vy : 0;
    const tx = x + Math.max(-6, Math.min(9, vx * 0.35));
    const ty = y + Math.max(-4, Math.min(4, vy * 0.18)) + 1.2;
    const dtf = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    if (!cam.init || api!.frozen) cam = { x: tx, y: ty, zoom, init: true };
    else {
      const f = 1 - Math.exp(-dtf * 6);
      cam.x += (tx - cam.x) * f;
      cam.y += (ty - cam.y) * f;
      cam.zoom += (zoom - cam.zoom) * (1 - Math.exp(-dtf * 2));
    }
    const ppm = cam.zoom;
    const ox = w * (w < 600 ? 0.38 : 0.42);
    const oy = h * 0.56;
    const sx = (wx: number) => ox + (wx - cam.x) * ppm;
    const sy = (wy: number) => oy - (wy - cam.y) * ppm;

    // Sky
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, mix(SKY_TOP.cool, SKY_TOP.warm, warm));
    sky.addColorStop(1, mix(SKY_LOW.cool, SKY_LOW.warm, warm));
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // Sun / glow
    g.fillStyle = `rgba(255,${Math.round(220 - 80 * warm)},${Math.round(160 - 100 * warm)},${0.18 + 0.25 * warm})`;
    g.beginPath();
    g.arc(w * 0.78, h * 0.62, Math.min(w, h) * 0.16, 0, Math.PI * 2);
    g.fill();

    // Parallax silhouettes: server racks and towers, generated, three layers.
    LAYERS.forEach((L, li) => {
      g.fillStyle = mix(L.col.cool, L.col.warm, warm);
      const scroll = cam.x * L.k * ppm;
      const span = 24;
      const unit = (span * ppm) / 1;
      const first = Math.floor(scroll / unit) - 1;
      const groundY = h * (1 - L.base) + (cam.y * L.k * ppm) * 0.4;
      g.beginPath();
      g.moveTo(0, h);
      for (let i = first; i * unit - scroll < w + unit; i++) {
        let bx = i * unit - scroll;
        const parts = 4;
        for (let p = 0; p < parts; p++) {
          const hh = (L.amp * h * (0.35 + hashU(li, i, p))) | 0;
          const ww = unit / parts;
          g.lineTo(bx, groundY - hh);
          g.lineTo(bx + ww * 0.82, groundY - hh);
          g.lineTo(bx + ww * 0.82, groundY - hh * 0.6);
          g.lineTo(bx + ww, groundY - hh * 0.6);
          bx += ww;
        }
      }
      g.lineTo(w, h);
      g.closePath();
      g.fill();
    });

    // Speed lines behind everything solid.
    if (speed > 11) {
      const k = Math.min(1, (speed - 11) / 22);
      g.strokeStyle = `rgba(255,255,255,${0.08 + 0.22 * k})`;
      g.lineWidth = 1.5;
      const ang = Math.atan2(-vy, vx);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const n = Math.round(10 + 26 * k);
      for (let i = 0; i < n; i++) {
        const px = hashU(i, 3, 7) * w;
        const py = hashU(i, 5, 11) * h;
        const len = (40 + 120 * hashU(i, 9, 2)) * k;
        const shift = ((now / 1000) * speed * ppm * (0.6 + hashU(i, 1, 4))) % (w + 200);
        const x0 = ((px - shift * ca) % (w + 200) + w + 200) % (w + 200) - 100;
        const y0 = py + shift * sa * 0.1;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x0 - ca * len, y0 + sa * len);
        g.stroke();
      }
    }

    // The course.
    const minX = cam.x - ox / ppm - 2;
    const maxX = cam.x + (w - ox) / ppm + 2;
    const edge = mix(EDGE.cool, EDGE.warm, warm);
    for (const ch of t.data.chains) {
      const pts = ch.points;
      let lo = Infinity;
      let hi = -Infinity;
      for (const p of pts) {
        if (p[0] < lo) lo = p[0];
        if (p[0] > hi) hi = p[0];
      }
      if (hi < minX || lo > maxX) continue;
      if (ch.kind === 'platform') {
        g.strokeStyle = edge;
        g.lineWidth = Math.max(2, 0.18 * ppm);
        g.setLineDash([0.6 * ppm, 0.3 * ppm]);
        g.beginPath();
        pts.forEach((p, i) => (i === 0 ? g.moveTo(sx(p[0]), sy(p[1])) : g.lineTo(sx(p[0]), sy(p[1]))));
        g.stroke();
        g.setLineDash([]);
        continue;
      }
      g.fillStyle = '#05070d';
      g.beginPath();
      pts.forEach((p, i) => (i === 0 ? g.moveTo(sx(p[0]), sy(p[1])) : g.lineTo(sx(p[0]), sy(p[1]))));
      g.closePath();
      g.fill();
      // Edge highlight on surfaces that face up or sideways.
      g.strokeStyle = edge;
      g.lineWidth = Math.max(1.5, 0.08 * ppm);
      g.beginPath();
      const n = ch.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = pts[i]!;
        const b = pts[(i + 1) % pts.length]!;
        const ny = b[0] - a[0];
        if (ny <= 0 && ch.kind !== 'block') continue;
        if (ch.kind === 'block' && ny <= 0) continue;
        g.moveTo(sx(a[0]), sy(a[1]));
        g.lineTo(sx(b[0]), sy(b[1]));
      }
      g.stroke();
    }
    // Gates
    t.data.gates.forEach((gt, i) => {
      if (gt.x < minX || gt.x > maxX) return;
      const finish = i === t.data.gates.length - 1;
      const X = sx(gt.x);
      const Y0 = sy(gt.y0);
      const Y1 = sy(gt.y0 + (finish ? 7 : 5));
      const passed = run ? run.gate > i : false;
      if (finish) {
        const sq = Math.max(4, 0.45 * ppm);
        for (let k = 0; Y0 - (k + 1) * sq >= Y1; k++) {
          g.fillStyle = k % 2 ? '#05070d' : '#eef3ff';
          g.fillRect(X - sq, Y0 - (k + 1) * sq, sq, sq);
          g.fillStyle = k % 2 ? '#eef3ff' : '#05070d';
          g.fillRect(X, Y0 - (k + 1) * sq, sq, sq);
        }
      } else {
        g.strokeStyle = passed ? 'rgba(125,255,176,.9)' : 'rgba(238,243,255,.55)';
        g.lineWidth = 2;
        g.setLineDash([6, 6]);
        g.beginPath();
        g.moveTo(X, Y0);
        g.lineTo(X, Y1);
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = passed ? 'rgba(125,255,176,.9)' : 'rgba(238,243,255,.8)';
        g.beginPath();
        g.moveTo(X, Y1);
        g.lineTo(X + 0.9 * ppm, Y1 + 0.3 * ppm);
        g.lineTo(X, Y1 + 0.6 * ppm);
        g.fill();
      }
    });
    // Anchors (the one the grapple would hook is lit).
    const hook = ru && ru.rope < 0 ? pickAnchor(ru, t, run!.rules) : -1;
    t.anchors.forEach((a, i) => {
      if (a.x < minX || a.x > maxX) return;
      const X = sx(a.x);
      const Y = sy(a.y);
      const r = Math.max(3, 0.22 * ppm);
      const lit = i === hook || (ru !== null && ru.rope === i);
      g.strokeStyle = lit ? '#ffd24a' : edge;
      g.lineWidth = lit ? 3 : 2;
      g.beginPath();
      g.arc(X, Y, r, 0, Math.PI * 2);
      g.stroke();
      if (i === hook && ru) {
        g.strokeStyle = 'rgba(255,210,74,.35)';
        g.setLineDash([4, 6]);
        g.beginPath();
        g.moveTo(sx(x), sy(y));
        g.lineTo(X, Y);
        g.stroke();
        g.setLineDash([]);
      }
    });

    // Ghosts
    if (run) {
      const k = Math.max(0, run.tick - run.countdown - 1);
      for (const gh of ghosts) {
        if (gh.n === 0) continue;
        const j = Math.min(gh.n - 1, k);
        const gx = gh.xs[j]!;
        const gy = gh.ys[j]!;
        if (gx < minX - 4 || gx > maxX + 4) continue;
        g.globalAlpha = gh.label === 'Best' ? 0.55 : 0.38;
        figure(g, sx(gx), sy(gy), ppm, gh.colour, 0, 0, false, false, run.tick * 0.08, 1);
        g.globalAlpha = 1;
      }
    }

    // The runner
    if (ru) {
      if (ru.rope >= 0) {
        const a = t.anchors[ru.rope]!;
        g.strokeStyle = '#ffd24a';
        g.lineWidth = Math.max(2, 0.07 * ppm);
        g.beginPath();
        g.moveTo(sx(a.x), sy(a.y));
        g.lineTo(sx(x), sy(y));
        g.stroke();
      }
      const air = ru.seg < 0 && ru.rope < 0;
      const tilt = ru.seg >= 0 ? Math.atan2(t.segs[ru.seg]!.ty, t.segs[ru.seg]!.tx) : 0;
      figure(g, sx(x), sy(y), ppm, '#ffffff', tilt, speed, ru.sliding, air, ru.dist * 1.6, ru.facing);
      // Landing dust
      if (s.events & EV_LAND) dustT = now;
      if (now - dustT < 220 && !api!.frozen) {
        const k = (now - dustT) / 220;
        g.fillStyle = `rgba(238,243,255,${0.5 * (1 - k)})`;
        for (let i = -2; i <= 2; i++) {
          g.beginPath();
          g.arc(sx(x) + i * (0.25 + k) * ppm, sy(y - 0.35) - k * 0.3 * ppm, Math.max(1.5, 0.12 * ppm * (1 - k)), 0, Math.PI * 2);
          g.fill();
        }
      }
    }

  }

  function hud(): void {
    const s = st();
    const run = s.run;
    const speed = run ? speedOf(run.runner) : 0;
    if (s.screen === 'race' && run) {
      const rt = runTime(run);
      const count = run.countdown - run.tick;
      const clock = formatTime(Math.max(0, rt));
      setText('clock', clock);
      clockSeg?.set(clock);
      const best = s.records[run.track]?.best;
      if (run.splits.length > 0 && best && best.splits.length >= run.splits.length) {
        const i = run.splits.length - 1;
        const d = run.splits[i]! - best.splits[i]!;
        setText('delta', `${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(2)} at CP${i + 1}`);
        el.delta!.className = `mo-delta ${d <= 0 ? 'ahead' : 'behind'}`;
      } else setText('delta', run.gate > 0 ? `CP${run.gate}` : '');
      setText('speed', speed.toFixed(1));
      speedSeg?.set(speed.toFixed(1));
      const lit = Math.min(TACH_CELLS, Math.round((speed / TACH_TOP) * TACH_CELLS));
      if (lit !== tachLit) {
        tachLit = lit;
        tach.forEach((c, k) => c.classList.toggle('on', k < lit));
      }
      const rec = s.records[run.track]!;
      const next = Math.min(DEV, Math.max(BRONZE, rec.medal + 1));
      setHtml('target', `<span class="mo-medal m${next}">${medalIcon(next)}${MEDALS[next]}</span><span>${formatTime(medalTimes(run.track, run.rules)[next]!)}</span>`);
      const word = (w: string, small = false) => `<span class="mo-word${small ? ' small' : ''}">${alpha(w, true)}<span class="mo-sr">${w}</span></span>`;
      if (s.hold > 0) setHtml('count', word('Ready', true));
      else setHtml('count', count > 0 ? `${seg(String(Math.ceil(count / HZ)))}<span class="mo-sr">${Math.ceil(count / HZ)}</span>` : rt < 0.6 && rt >= 0 && run.tick > 0 ? word('Go') : '');
    }
  }

  // ---- sound --------------------------------------------------------------

  function blip(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0): void {
    const a = api?.audio();
    if (!a || !a.unlocked) return;
    const t0 = a.ctx.currentTime;
    const o = a.ctx.createOscillator();
    const gn = a.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
    gn.gain.setValueAtTime(vol, t0);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(gn).connect(a.out);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  let lastEventsTick = -1;
  let lastGate = 0;
  function sound(): void {
    const a = api?.audio();
    if (!a || !a.unlocked || !api) return;
    const s = st();
    const run = s.run;
    if (!run || s.screen !== 'race' || s.paused || menu) return;
    if (run.tick !== lastEventsTick) {
      lastEventsTick = run.tick;
      const ev = s.events;
      if (ev & EV_JUMP) blip(420, 0.09, 'square', 0.05, 1.6);
      if (ev & EV_WALLJUMP) blip(560, 0.1, 'square', 0.06, 1.8);
      if (ev & EV_ATTACH) blip(900, 0.05, 'triangle', 0.05, 0.7);
      if (ev & EV_LAND) blip(120, 0.07, 'sine', 0.08, 0.6);
    }
    if (run.gate !== lastGate) {
      if (run.gate > lastGate) {
        blip(660, 0.12, 'triangle', 0.07);
        blip(990, 0.16, 'triangle', 0.05);
      }
      lastGate = run.gate;
    }
    // A pulse that quickens with speed: kick on the beat, a hat past 12 m/s.
    if (run.tick <= run.countdown) return;
    const sp = speedOf(run.runner);
    const bpm = 112 + Math.min(48, sp * 1.6);
    const now = a.ctx.currentTime;
    if (beatAt < now - 0.2) beatAt = now + 0.05;
    while (beatAt < now + 0.12) {
      const at = beatAt;
      const o = a.ctx.createOscillator();
      const gn = a.ctx.createGain();
      const kick = beatN % 2 === 0;
      if (kick || sp > 12) {
        o.type = kick ? 'sine' : 'square';
        o.frequency.setValueAtTime(kick ? 140 : 6000 + 40 * sp, at);
        if (kick) o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
        gn.gain.setValueAtTime(kick ? 0.12 : 0.012, at);
        gn.gain.exponentialRampToValueAtTime(0.0001, at + (kick ? 0.16 : 0.03));
        o.connect(gn).connect(a.out);
        o.start(at);
        o.stop(at + 0.2);
      }
      beatN += 1;
      beatAt += 30 / bpm;
    }
  }

  // ---- mount --------------------------------------------------------------

  function padHandler(name: keyof typeof pads, e: PointerEvent, on: boolean): void {
    e.preventDefault();
    if (e.pointerType === 'touch' && !touch) setTouch(true);
    pads[name] = on;
    sync();
  }

  function setTouch(on: boolean): void {
    touch = on;
    root?.classList.toggle('touch', on);
    api?.setSettings({ touch: on });
    sync();
  }

  return {
    ownsPause: true,
    mount(host, a) {
      api = a;
      if (!document.getElementById('momentum-css')) {
        const style = document.createElement('style');
        style.id = 'momentum-css';
        style.textContent = CSS;
        document.head.appendChild(style);
      }
      root = document.createElement('div');
      root.className = 'mo';
      root.setAttribute('data-testid', 'momentum');
      root.innerHTML = `
        ${DEFS}
        <canvas aria-label="Momentum race" role="img"></canvas>
        <div class="mo-hud" data-k="hud" hidden>
          <div><div class="mo-clock" data-k="clockseg" data-testid="mo-clock"><span class="mo-sr" data-k="clock">0:00.00</span></div><div class="mo-delta" data-k="delta"></div></div>
          <div class="mo-speed">
            <div class="mo-speedrow"><div class="mo-speednum" data-k="speedseg"><span class="mo-sr" data-k="speed">0.0</span></div><span class="mo-unit">m/s</span></div>
            <div class="mo-tach" data-k="tach" aria-hidden="true">${tachCells(TACH_CELLS)}</div>
            <div class="mo-target" data-k="target"></div>
            <div class="mo-keys" aria-hidden="true">
              <span class="mo-key" data-k="k-left">${GLYPH.left}</span><span class="mo-key" data-k="k-right">${GLYPH.right}</span>
              <span class="mo-key" data-k="k-jump" data-testid="mo-key-jump">JUMP</span><span class="mo-key" data-k="k-slide">SLIDE</span><span class="mo-key" data-k="k-grapple">HOOK</span>
            </div>
          </div>
        </div>
        <div class="mo-count" data-k="count" aria-live="polite"></div>
        <button class="mo-pausebtn" data-k="pausebtn" data-act="pause" aria-label="Pause" hidden>${GLYPH.pause}</button>
        <div class="mo-hint" data-k="hint" hidden><span><b>← →</b> run</span><span><b>Space</b> jump</span><span><b>Shift</b> slide</span><span><b>J</b> or <b>mouse</b> hook</span><span><b>R</b> restart</span><span><b>Esc</b> pause</span></div>
        <div class="mo-pads" data-k="pads" hidden>
          <button class="mo-pad" data-k="pad-slide" aria-label="Slide">${GLYPH.slide}<span>SLIDE</span></button>
          <div class="mo-right">
            <button class="mo-pad" data-k="pad-grapple" aria-label="Grapple">${GLYPH.hook}<span>HOOK</span></button>
            <button class="mo-pad big" data-k="pad-jump" aria-label="Jump">${GLYPH.jump}<span>JUMP</span></button>
          </div>
        </div>
        <div class="mo-select" data-k="select" hidden></div>
        <div class="mo-panel" data-k="panel" hidden></div>`;
      host.appendChild(root);
      root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (el[e.dataset.k!] = e));
      clockSeg = new SegLine(el.clockseg!, '9:99.99');
      speedSeg = new SegLine(el.speedseg!, '999.9');
      tach = Array.from(el.tach!.children) as HTMLElement[];
      tachLit = -1;
      canvas = root.querySelector('canvas');
      g2 = canvas!.getContext('2d');
      const s = st();
      selected = s.track;
      touch = a.settings().touch === true || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);
      root.classList.toggle('touch', touch);
      if (a.frozen) {
        renderPanels(true);
        hud();
        if (g2) draw(0);
        return;
      }
      const kd = (e: KeyboardEvent) => onKey(e, true);
      const ku = (e: KeyboardEvent) => onKey(e, false);
      const blur = () => {
        keys.clear();
        pads.jump = pads.grapple = pads.slide = false;
        mouseGrapple = false;
      };
      window.addEventListener('keydown', kd);
      window.addEventListener('keyup', ku);
      window.addEventListener('blur', blur);
      cleanups.push(() => {
        window.removeEventListener('keydown', kd);
        window.removeEventListener('keyup', ku);
        window.removeEventListener('blur', blur);
      });
      const click = (e: MouseEvent) => onClick(e);
      root.addEventListener('click', click);
      cleanups.push(() => root?.removeEventListener('click', click));
      const cv = canvas!;
      const down = (e: PointerEvent) => {
        if (e.pointerType === 'touch') {
          if (!touch) setTouch(true);
          const s2 = st();
          if (s2.screen === 'race' && s2.paused) api?.dispatch({ type: 'resume' });
          return;
        }
        if (e.button !== 0) return;
        mouseGrapple = true;
        sync();
      };
      const up = (e: PointerEvent) => {
        if (e.pointerType === 'touch') return;
        mouseGrapple = false;
        sync();
      };
      cv.addEventListener('pointerdown', down);
      window.addEventListener('pointerup', up);
      cleanups.push(() => {
        cv.removeEventListener('pointerdown', down);
        window.removeEventListener('pointerup', up);
      });
      for (const name of ['jump', 'grapple', 'slide'] as const) {
        const b = el[`pad-${name}`]!;
        const on = (e: PointerEvent) => {
          b.setPointerCapture?.(e.pointerId);
          padHandler(name, e, true);
        };
        const off = (e: PointerEvent) => padHandler(name, e, false);
        b.addEventListener('pointerdown', on);
        b.addEventListener('pointerup', off);
        b.addEventListener('pointercancel', off);
        b.addEventListener('lostpointercapture', off);
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        cleanups.push(() => {
          b.removeEventListener('pointerdown', on);
          b.removeEventListener('pointerup', off);
          b.removeEventListener('pointercancel', off);
          b.removeEventListener('lostpointercapture', off);
        });
      }
      renderPanels(true);
      raf = requestAnimationFrame(frame);
    },
    unmount() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      for (const c of cleanups.splice(0)) c();
      root?.remove();
      root = null;
      canvas = null;
      g2 = null;
      ghosts = [];
      api = null;
    },
  };
}

/** A stable pseudo-random 0..1 from integers (for the skyline and speed lines; drawing only). */
function hashU(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The runner (and ghosts): a flat silhouette around the collision circle's centre. */
function figure(
  g: CanvasRenderingContext2D,
  X: number,
  Y: number,
  ppm: number,
  colour: string,
  tilt: number,
  speed: number,
  sliding: boolean,
  air: boolean,
  phase: number,
  facing: number,
): void {
  const u = ppm;
  g.save();
  g.translate(X, Y + 0.4 * u);
  g.rotate(-tilt);
  g.scale(facing < 0 ? -1 : 1, 1);
  g.strokeStyle = colour;
  g.fillStyle = colour;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(2.5, 0.16 * u);
  const lean = Math.min(0.5, speed / 50);
  if (sliding) {
    // Low, feet first.
    g.beginPath();
    g.moveTo(-0.5 * u, -0.25 * u);
    g.lineTo(0.15 * u, -0.45 * u);
    g.moveTo(-0.5 * u, -0.25 * u);
    g.lineTo(0.55 * u, -0.12 * u);
    g.stroke();
    g.beginPath();
    g.arc(-0.62 * u, -0.48 * u, 0.17 * u, 0, Math.PI * 2);
    g.fill();
    g.restore();
    return;
  }
  const hipX = 0;
  const hipY = -0.55 * u;
  const neckX = hipX + lean * 0.5 * u;
  const neckY = hipY - 0.5 * u;
  const sw = air ? 0.6 : Math.sin(phase);
  const legA = air ? 0.9 : 0.55 * sw;
  const legB = air ? -0.3 : -0.55 * sw;
  const leg = (a: number, bend: number) => {
    const kx = hipX + Math.sin(a) * 0.3 * u;
    const ky = hipY + Math.cos(a) * 0.3 * u;
    const fx = kx + Math.sin(a - bend) * 0.3 * u;
    const fy = ky + Math.cos(a - bend) * 0.3 * u;
    g.moveTo(hipX, hipY);
    g.lineTo(kx, ky);
    g.lineTo(fx, fy);
  };
  g.beginPath();
  leg(legA, air ? 1.4 : 0.6 + 0.4 * Math.max(0, sw));
  leg(legB, air ? 0.8 : 0.6 + 0.4 * Math.max(0, -sw));
  g.moveTo(hipX, hipY);
  g.lineTo(neckX, neckY);
  const arm = air ? -1.2 : -0.8 * sw;
  g.moveTo(neckX, neckY + 0.06 * u);
  g.lineTo(neckX + Math.sin(arm) * 0.32 * u, neckY + 0.06 * u + Math.cos(arm) * 0.32 * u);
  g.moveTo(neckX, neckY + 0.06 * u);
  g.lineTo(neckX + Math.sin(-arm) * 0.32 * u, neckY + 0.06 * u + Math.cos(-arm) * 0.32 * u);
  g.stroke();
  g.beginPath();
  g.arc(neckX + lean * 0.15 * u, neckY - 0.2 * u, 0.17 * u, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
