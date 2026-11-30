// Momentum renderer: flat vector silhouettes on a sky that warms with speed.
// The canvas draws the course, the runner, ghosts and speed lines; the HUD,
// track select, results and pause menu are DOM on top (readable, testable,
// tappable). The view only reads state and sends actions: buttons go to the
// sim the moment they change, stamped by the host.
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

const CSS = `
.mo { position:relative; width:100%; height:100%; min-height:0; overflow:hidden; background:#0b1222; color:#eef3ff;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; user-select:none; -webkit-user-select:none; }
.mo canvas { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none; }
.mo-mono { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
.mo-hud { position:absolute; left:0; right:0; top:0; display:flex; justify-content:space-between; align-items:flex-start; gap:8px;
  padding:10px 12px 0 64px; pointer-events:none; }
.mo-clock { font-size:30px; font-weight:800; letter-spacing:.02em; text-shadow:0 2px 0 rgba(0,0,0,.35); }
.mo-delta { font-size:15px; font-weight:700; min-height:1.2em; }
.mo-delta.ahead { color:#7dffb0; } .mo-delta.behind { color:#ff9a8a; }
.mo-speed { text-align:right; }
.mo-speed b { font-size:28px; font-weight:800; }
.mo-speed small { font-size:13px; opacity:.8; }
.mo-target { font-size:13px; opacity:.85; margin-top:2px; }
.mo-keys { display:flex; gap:4px; justify-content:flex-end; margin-top:6px; }
.mo-key { font-size:11px; font-weight:700; padding:2px 6px; border-radius:4px; border:1px solid rgba(238,243,255,.35); opacity:.45; }
.mo-key.on { opacity:1; background:#eef3ff; color:#0b1222; border-color:#eef3ff; }
.mo-count { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; pointer-events:none;
  font-size:min(26vw, 140px); font-weight:900; text-shadow:0 6px 0 rgba(0,0,0,.35); }
.mo-panel { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; padding:56px 12px 16px;
  background:rgba(6,10,20,.62); overflow:auto; }
.mo-card { width:min(560px, 100%); background:#121a2e; border:2px solid #2c3a5e; border-radius:14px; padding:16px; box-shadow:0 10px 0 rgba(0,0,0,.3); }
.mo-card h2 { margin:0 0 4px; font-size:22px; }
.mo-card p { margin:4px 0; color:#c5cee6; font-size:14px; line-height:1.4; }
.mo-btns { display:flex; flex-wrap:wrap; gap:8px; margin-top:14px; }
.mo-btn { appearance:none; font:inherit; font-size:15px; font-weight:700; color:#0b1222; background:#eef3ff; border:none; border-radius:10px;
  min-height:48px; padding:0 16px; cursor:pointer; touch-action:manipulation; }
.mo-btn.alt { background:transparent; color:#eef3ff; border:2px solid #4a5a84; }
.mo-btn:focus-visible, .mo-track:focus-visible, .mo-pad:focus-visible { outline:3px solid #ffd24a; outline-offset:2px; }
.mo-btn kbd { font: 600 11px ui-monospace, Menlo, monospace; opacity:.7; margin-left:6px; }
.mo-select { position:absolute; inset:0; overflow:auto; padding:58px 12px 16px; background:linear-gradient(#0b1222, #18203a); }
.mo-select h1 { margin:0; font-size:26px; letter-spacing:.01em; }
.mo-select .mo-sub { margin:2px 0 12px; color:#aab6d6; font-size:14px; }
.mo-tracks { display:grid; grid-template-columns:repeat(auto-fill, minmax(250px, 1fr)); gap:10px; }
.mo-track { appearance:none; text-align:left; font:inherit; color:#eef3ff; background:#141d33; border:2px solid #2c3a5e; border-radius:12px;
  padding:10px 12px; min-height:116px; cursor:pointer; display:grid; gap:4px; touch-action:manipulation; }
.mo-track:disabled { cursor:default; opacity:.55; }
.mo-track.sel { border-color:#ffd24a; }
.mo-track .mo-tn { display:flex; justify-content:space-between; gap:8px; font-weight:800; font-size:17px; }
.mo-track .mo-tb { font-size:13px; color:#aab6d6; line-height:1.35; }
.mo-track .mo-tt { font-size:13px; color:#dfe6fa; }
.mo-medal { display:inline-flex; align-items:center; gap:5px; font-size:12px; font-weight:800; padding:1px 8px 1px 4px; border-radius:999px; white-space:nowrap; }
.mo-medal i { display:inline-block; width:14px; height:14px; border-radius:50%; border:2px solid rgba(0,0,0,.35); }
.m0 { background:#26304a; color:#aab6d6; } .m0 i { background:transparent; border-color:#56627f; }
.m1 { background:#5a3a1f; color:#ffd8b0; } .m1 i { background:#c98a4b; }
.m2 { background:#3b4552; color:#eef3ff; } .m2 i { background:#c9d3de; }
.m3 { background:#5a4a12; color:#ffe9a0; } .m3 i { background:#ffcf3a; }
.m4 { background:#13424a; color:#a9fff3; } .m4 i { background:#45e6d0; border-radius:3px; transform:rotate(45deg); }
.mo-res-time { font-size:44px; font-weight:900; margin:4px 0; }
.mo-splits { display:flex; flex-wrap:wrap; gap:4px 12px; font-size:13px; color:#c5cee6; margin-top:6px; }
.mo-top { position:absolute; top:8px; left:8px; display:flex; gap:6px; }
.mo-top .mo-btn { min-height:40px; font-size:14px; padding:0 12px; }
.mo-pads { position:absolute; left:0; right:0; bottom:0; display:none; justify-content:space-between; align-items:flex-end; padding:12px; gap:10px; pointer-events:none; }
.mo.touch .mo-pads { display:flex; }
.mo-pad { pointer-events:auto; appearance:none; border:2px solid rgba(238,243,255,.55); background:rgba(11,18,34,.45); color:#eef3ff;
  font:inherit; font-weight:800; font-size:16px; border-radius:50%; width:84px; height:84px; touch-action:none; cursor:pointer; }
.mo-pad.big { width:104px; height:104px; font-size:18px; }
.mo-pad.on { background:#eef3ff; color:#0b1222; }
.mo-pads .mo-right { display:flex; gap:10px; align-items:flex-end; }
.mo-hint { position:absolute; left:0; right:0; bottom:10px; text-align:center; font-size:13px; color:#c5cee6; pointer-events:none; }
.mo.touch .mo-hint { display:none; }
.mo-pausebtn { position:absolute; top:8px; left:8px; width:44px; height:44px; border-radius:10px; border:2px solid rgba(238,243,255,.45);
  background:rgba(11,18,34,.5); color:#eef3ff; font:inherit; font-weight:900; font-size:16px; cursor:pointer; }
@media (max-width: 520px) {
  .mo-clock { font-size:24px; } .mo-speed b { font-size:22px; }
  .mo-res-time { font-size:36px; }
}
`;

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
  return `<span class="mo-medal m${m}"><i></i>${m === 0 ? 'No medal' : MEDALS[m]}</span>`;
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

  function trackCard(s: MomentumState, i: number, r: Rules): string {
    const d = trackData(i);
    const rec = s.records[i]!;
    const open = unlocked(s, i);
    const t = medalTimes(i, r);
    const best = rec.best ? formatTime(rec.best.time) : 'no time yet';
    const next = rec.medal >= DEV ? null : rec.medal + 1;
    const goal = next === null ? 'Every medal earned' : `${MEDALS[next]}: ${formatTime(t[next]!)}`;
    const lock = open ? '' : `<span class="mo-tb">Silver on ${trackData(i - 1).name} opens this.</span>`;
    return `<button class="mo-track${i === selected ? ' sel' : ''}" data-track="${i}" ${open ? '' : 'disabled aria-disabled="true"'} aria-label="${d.name}${open ? '' : ', locked'}">
      <span class="mo-tn"><span>${i + 1}. ${d.name}</span>${medalBadge(rec.medal)}</span>
      <span class="mo-tb">${d.blurb}</span>
      ${open ? `<span class="mo-tt mo-mono">Best ${best} · ${goal}</span>` : lock}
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
        `<div class="mo-top"><button class="mo-btn alt" data-act="computer">← ${corner}</button></div>
        <h1>Momentum</h1>
        <p class="mo-sub">Keep your speed. Silver opens the next track. Medals earned: ${points} of 30 points.</p>
        <div class="mo-tracks">${Array.from({ length: TRACK_COUNT }, (_, i) => trackCard(s, i, r)).join('')}</div>`,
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
      panel.innerHTML = `<div class="mo-card" role="dialog" aria-label="Results">
        <p>${d.name}</p>
        <div class="mo-res-time mo-mono" data-testid="mo-result-time">${formatTime(L.time)}</div>
        <p>${medalBadge(L.medal)} ${line}</p>
        <p>${goal} Top speed ${L.topSpeed.toFixed(1)} m/s${L.falls ? `, ${L.falls} fall${L.falls > 1 ? 's' : ''}` : ''}.</p>
        ${opened}
        <div class="mo-splits mo-mono">${L.splits
          .slice(0, -1)
          .map((x, i) => `<span>CP${i + 1} ${formatTime(x)}</span>`)
          .join('')}</div>
        <div class="mo-btns">
          <button class="mo-btn" data-act="restart">Race again<kbd>R</kbd></button>
          ${canNext ? `<button class="mo-btn" data-act="next">Next track<kbd>N</kbd></button>` : ''}
          <button class="mo-btn alt" data-act="menu">Tracks<kbd>T</kbd></button>
        </div></div>`;
      panel.hidden = false;
    } else if (s.screen === 'race' && menu) {
      panel.innerHTML = `<div class="mo-card" role="dialog" aria-label="Paused">
        <h2>Paused</h2><p>${trackData(s.track).name}</p>
        <div class="mo-btns">
          <button class="mo-btn" data-act="resume">Resume<kbd>Esc</kbd></button>
          <button class="mo-btn alt" data-act="restart">Restart<kbd>R</kbd></button>
          <button class="mo-btn alt" data-act="menu">Tracks</button>
          <button class="mo-btn alt" data-act="computer">${corner}</button>
        </div></div>`;
      panel.hidden = false;
    } else if (s.screen === 'race' && s.paused) {
      panel.innerHTML = `<div class="mo-card" role="dialog" aria-label="Paused">
        <h2>Paused</h2><p>The race stopped when you looked away. Press a key or tap to carry on.</p>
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
    lastFrame = now;
    if (!api.frozen) raf = requestAnimationFrame(frame);
  }

  function draw(now: number): void {
    const c = canvas!;
    const g = g2!;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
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
      setText('clock', formatTime(Math.max(0, rt)));
      const best = s.records[run.track]?.best;
      if (run.splits.length > 0 && best && best.splits.length >= run.splits.length) {
        const i = run.splits.length - 1;
        const d = run.splits[i]! - best.splits[i]!;
        setText('delta', `${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(2)} at CP${i + 1}`);
        el.delta!.className = `mo-delta mo-mono ${d <= 0 ? 'ahead' : 'behind'}`;
      } else setText('delta', run.gate > 0 ? `CP${run.gate}` : '');
      setText('speed', speed.toFixed(1));
      const rec = s.records[run.track]!;
      const next = Math.min(DEV, Math.max(BRONZE, rec.medal + 1));
      setText('target', `${MEDALS[next]} ${formatTime(medalTimes(run.track, run.rules)[next]!)}`);
      setText('count', count > 0 ? String(Math.ceil(count / HZ)) : rt < 0.6 && rt >= 0 && run.tick > 0 ? 'GO' : '');
      if (s.hold > 0) setText('count', 'READY');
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
        <canvas aria-label="Momentum race" role="img"></canvas>
        <div class="mo-hud" data-k="hud" hidden>
          <div><div class="mo-clock mo-mono" data-k="clock" data-testid="mo-clock">0:00.00</div><div class="mo-delta mo-mono" data-k="delta"></div></div>
          <div class="mo-speed"><b class="mo-mono" data-k="speed">0.0</b> <small>m/s</small>
            <div class="mo-target mo-mono" data-k="target"></div>
            <div class="mo-keys" aria-hidden="true">
              <span class="mo-key" data-k="k-left">◀</span><span class="mo-key" data-k="k-right">▶</span>
              <span class="mo-key" data-k="k-jump" data-testid="mo-key-jump">JUMP</span><span class="mo-key" data-k="k-slide">SLIDE</span><span class="mo-key" data-k="k-grapple">HOOK</span>
            </div>
          </div>
        </div>
        <div class="mo-count mo-mono" data-k="count" aria-live="polite"></div>
        <button class="mo-pausebtn" data-k="pausebtn" data-act="pause" aria-label="Pause" hidden>II</button>
        <div class="mo-hint" data-k="hint" hidden>← → run · Space jump · Shift slide · J or mouse grapple · R restart · Esc pause</div>
        <div class="mo-pads" data-k="pads" hidden>
          <button class="mo-pad" data-k="pad-slide" aria-label="Slide">SLIDE</button>
          <div class="mo-right">
            <button class="mo-pad" data-k="pad-grapple" aria-label="Grapple">HOOK</button>
            <button class="mo-pad big" data-k="pad-jump" aria-label="Jump">JUMP</button>
          </div>
        </div>
        <div class="mo-select" data-k="select" hidden></div>
        <div class="mo-panel" data-k="panel" hidden></div>`;
      host.appendChild(root);
      root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (el[e.dataset.k!] = e));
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
