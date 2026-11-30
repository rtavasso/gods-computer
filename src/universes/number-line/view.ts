// Number Line renderer: graph paper with the line drawn across it. Zero is
// "now"; the integers scroll left past it, one per beat, and notes ride the
// line toward zero on one to three lanes. Press as a note crosses zero.
// STAND-IN (D-017): enough to play and to test the wrapper against.
//
// Timing: the simulation steps every 0.1 s, so the view adds the time since
// the last step (api.sinceTick) to draw smoothly and to stamp each press.
import { format } from '../../core/bignum.ts';
import type { UniverseView, ViewApi } from '../view.ts';
import {
  PERFECT_SHARE,
  UPGRADES,
  beatLength,
  clockSpeed,
  comboMult,
  hasNote,
  lanePeriods,
  windowSeconds,
  type NoteState,
  type NoteUpgradeId,
} from './sim.ts';

const CSS = `
.nl { display:flex; flex-direction:column; height:100%; min-height:0; background:#f6f5ef; color:#1b2330;
  font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; }
.nl-paper-wrap { position:relative; flex:1 1 auto; min-height:180px; overflow:hidden; }
.nl-paper { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none; cursor:pointer; }
.nl-console { flex:0 0 auto; padding:10px 12px 12px; display:grid; gap:10px; background:#e9e7dc; border-top:2px solid #1b2330; }
.nl-readout { display:flex; flex-wrap:wrap; gap:4px 16px; font-size:14px; color:#3d4656; font-variant-numeric: tabular-nums; }
.nl-readout b { color:#111823; }
.nl-pads { display:grid; gap:8px; }
.nl-pad { appearance:none; border:2px solid #1b2330; border-radius:10px; min-height:64px; font:inherit; font-size:18px; font-weight:700;
  color:#1b2330; background:#fffdf5; cursor:pointer; user-select:none; -webkit-user-select:none; touch-action:none;
  box-shadow: 0 3px 0 #1b2330; display:flex; align-items:center; justify-content:center; gap:10px; }
.nl-pad kbd { font: 600 13px ui-monospace, Menlo, Consolas, monospace; border:1px solid #8b93a1; border-radius:4px; padding:1px 6px; color:#3d4656; }
.nl-pad.nl-down { transform: translateY(2px); box-shadow: 0 1px 0 #1b2330; background:#f1ecd8; }
.nl-pad:focus-visible, .nl-up:focus-visible { outline:3px solid #1f6feb; outline-offset:2px; }
.nl-ups { display:grid; grid-template-columns: 1fr 1fr; gap:8px; }
.nl-up { appearance:none; text-align:left; font:inherit; font-size:13px; line-height:1.3; color:#1b2330; background:#fffdf5;
  border:1px solid #8b93a1; border-radius:8px; padding:8px 10px; min-height:56px; cursor:pointer; touch-action:manipulation; }
.nl-up:disabled { opacity:.55; cursor:default; }
.nl-up strong { display:block; font-size:14px; }
.nl-up .nl-cost { display:block; margin-top:3px; font-weight:700; color:#7a4b00; }
@media (max-width: 520px) { .nl-ups { grid-template-columns: 1fr; } }
`;

/** Keys for each lane: lane 0 also takes Space. */
const KEYS: readonly (readonly string[])[] = [
  ['f', ' ', '1'],
  ['j', '2'],
  ['k', '3'],
];
const KEY_LABEL = ['F', 'J', 'K'];
/** Lane marks: shape as well as colour, so lanes never rely on colour alone. */
const LANE_INK = ['#b3261e', '#1f5fbf', '#1d7a4a'];
const LANE_NAME = ['1 per beat', '3 per 2 beats', '2 per beat'];
/** Beats of line shown ahead of zero. */
const AHEAD_BEATS = 4;

export default function createNumberLineView(): UniverseView {
  let api: ViewApi | null = null;
  let root: HTMLDivElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let g2: CanvasRenderingContext2D | null = null;
  let raf = 0;
  let resizeObs: ResizeObserver | null = null;
  const cleanups: (() => void)[] = [];
  let els: Record<string, HTMLElement> = {};
  let padCount = -1;
  let lastReadout = '';

  const st = (): NoteState => api!.slot().state as NoteState;
  const rules = () => ({ constants: api!.constants(), shared: api!.shared() });

  /** The universe clock now, between ticks. */
  function clockNow(): number {
    const s = st();
    if (!api || api.frozen) return s.clock;
    return s.clock + api.sinceTick() * clockSpeed(rules());
  }

  function hit(lane: number): void {
    if (!api || api.paused()) return;
    if (lane >= st().lanes.length) return;
    api.dispatch({ type: 'hit', lane, t: clockNow() });
    const pad = els[`pad-${lane}`];
    if (pad) {
      pad.classList.add('nl-down');
      setTimeout(() => pad.classList.remove('nl-down'), 80);
    }
  }

  function geometry(w: number, h: number, lanes: number) {
    const top = 44;
    const axisY = h - 34;
    const laneH = Math.min(96, (axisY - top - 8) / lanes);
    const zeroX = Math.max(56, Math.min(120, w * 0.16));
    return { top, axisY, laneH, zeroX };
  }

  function draw(now: number): void {
    if (!canvas || !g2 || !api) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = g2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = st();
    const r = rules();
    const t = clockNow();
    const beat = beatLength(r);
    const periods = lanePeriods(s.version);
    const { top, axisY, laneH, zeroX } = geometry(w, h, periods.length);
    const pxPer = (w - zeroX - 16) / (AHEAD_BEATS * beat);
    const xAt = (time: number) => zeroX + (time - t) * pxPer;

    // Graph paper.
    g.fillStyle = '#f6f5ef';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#dde4ee';
    g.lineWidth = 1;
    const grid = 16;
    const off = ((t * pxPer) % grid + grid) % grid;
    g.beginPath();
    for (let x = -off; x < w; x += grid) {
      g.moveTo(Math.round(x) + 0.5, 0);
      g.lineTo(Math.round(x) + 0.5, h);
    }
    for (let y = 0; y < h; y += grid) {
      g.moveTo(0, y + 0.5);
      g.lineTo(w, y + 0.5);
    }
    g.stroke();

    // Timing window around zero.
    const win = windowSeconds(s, r) * pxPer;
    g.fillStyle = 'rgba(27,35,48,.07)';
    g.fillRect(zeroX - win, top - 6, win * 2, axisY - top + 6);
    g.fillStyle = 'rgba(27,35,48,.08)';
    g.fillRect(zeroX - win * PERFECT_SHARE, top - 6, win * PERFECT_SHARE * 2, axisY - top + 6);

    // Zero, pulsing on the beat.
    const phase = (((t / beat) % 1) + 1) % 1;
    const pulse = api.frozen ? 0 : Math.max(0, 1 - phase * 4);
    g.strokeStyle = '#1b2330';
    g.lineWidth = 2 + pulse * 2;
    g.beginPath();
    g.moveTo(zeroX, top - 10);
    g.lineTo(zeroX, axisY + 6);
    g.stroke();

    // The number line itself, with an integer every beat.
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, axisY);
    g.lineTo(w, axisY);
    g.stroke();
    g.font = '13px "Iowan Old Style", Palatino, Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'top';
    const firstBeat = Math.floor(t / beat - zeroX / (pxPer * beat));
    const lastBeat = Math.ceil(t / beat + AHEAD_BEATS + 1);
    for (let b = Math.max(0, firstBeat); b <= lastBeat; b++) {
      const x = xAt(b * beat);
      if (x < -20 || x > w + 20) continue;
      g.strokeStyle = '#1b2330';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, axisY - 6);
      g.lineTo(x, axisY + 6);
      g.stroke();
      g.fillStyle = Math.abs(x - zeroX) < 2 ? '#111823' : '#5b6474';
      g.fillText(String(b), x, axisY + 9);
    }

    // Lanes and their notes.
    periods.forEach((period, lane) => {
      const y = top + laneH * (lane + 0.5);
      g.strokeStyle = 'rgba(27,35,48,.25)';
      g.lineWidth = 1;
      g.setLineDash([4, 6]);
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
      g.setLineDash([]);
      const cursor = s.lanes[lane]?.cursor ?? 1;
      const spacing = period * beat;
      const lastSlot = Math.ceil((t + AHEAD_BEATS * beat) / spacing) + 1;
      const radius = Math.max(9, Math.min(16, laneH * 0.22));
      for (let slot = cursor; slot <= lastSlot; slot++) {
        if (!hasNote(s, lane, slot)) continue;
        const x = xAt(slot * spacing);
        if (x < -radius || x > w + radius) continue;
        const late = x < zeroX - win;
        drawMark(g, lane, x, y, radius, late ? 0.35 : 1);
      }
      // Lane label at the far left, under the paper's margin.
      g.fillStyle = LANE_INK[lane]!;
      g.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(KEY_LABEL[lane]!, 8, y);
    });

    // Last judgement, fading out.
    const last = s.last;
    if (last) {
      const age = (t - last.at) / clockSpeed(r);
      if (age >= -0.05 && age < 0.6) {
        const alpha = api.frozen ? 1 : Math.max(0, 1 - age / 0.6);
        const y = top + laneH * (last.lane + 0.5);
        g.globalAlpha = alpha;
        g.font = 'italic bold 18px "Iowan Old Style", Palatino, Georgia, serif';
        g.textAlign = 'left';
        g.textBaseline = 'bottom';
        g.fillStyle = last.kind === 'miss' ? '#b3261e' : '#1b2330';
        g.fillText(last.kind, zeroX + 10, y - laneH * 0.22);
        if (last.kind !== 'miss') {
          g.strokeStyle = LANE_INK[last.lane]!;
          g.lineWidth = 3;
          g.beginPath();
          g.arc(zeroX, y, 18 + age * 30, 0, Math.PI * 2);
          g.stroke();
        }
        g.globalAlpha = 1;
      }
    }

    // Combo, top right.
    g.textAlign = 'right';
    g.textBaseline = 'top';
    g.fillStyle = '#111823';
    g.font = 'bold 22px "Iowan Old Style", Palatino, Georgia, serif';
    const combo = s.combo > 0 ? `${s.combo} combo` : '';
    g.fillText(combo, w - 14, 10);
    if (s.combo > 0) {
      g.font = '13px "Iowan Old Style", Palatino, Georgia, serif';
      g.fillStyle = '#5b6474';
      g.fillText(`×${comboMult(s.combo).toFixed(2)}`, w - 14, 36);
    }
    g.textAlign = 'left';
    const paused = api.paused();
    if (paused) {
      g.fillStyle = 'rgba(246,245,239,.8)';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#111823';
      g.font = 'italic 18px "Iowan Old Style", Palatino, Georgia, serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`The line holds still: ${paused}.`, w / 2, h / 2);
      g.textAlign = 'left';
    } else if (s.hits === 0 && s.misses === 0) {
      g.fillStyle = '#3d4656';
      g.font = 'italic 15px "Iowan Old Style", Palatino, Georgia, serif';
      g.textBaseline = 'top';
      g.fillText('Press as each note reaches zero.', zeroX + 12, 12);
    }
    void now;
  }

  function drawMark(g: CanvasRenderingContext2D, lane: number, x: number, y: number, r: number, alpha: number): void {
    g.globalAlpha = alpha;
    g.fillStyle = LANE_INK[lane]!;
    g.strokeStyle = '#111823';
    g.lineWidth = 1.5;
    g.beginPath();
    if (lane === 0) g.arc(x, y, r, 0, Math.PI * 2);
    else if (lane === 1) g.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
    else {
      g.moveTo(x, y - r);
      g.lineTo(x + r, y + r * 0.85);
      g.lineTo(x - r, y + r * 0.85);
      g.closePath();
    }
    g.fill();
    g.stroke();
    g.globalAlpha = 1;
  }

  function buildPads(n: number): void {
    const pads = els.pads!;
    pads.innerHTML = '';
    pads.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    for (let lane = 0; lane < n; lane++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nl-pad';
      b.dataset.lane = String(lane);
      b.setAttribute('aria-label', `Hit lane ${lane + 1} (${LANE_NAME[lane]})`);
      b.innerHTML = `<span>Hit</span><kbd>${KEY_LABEL[lane]}</kbd>`;
      b.style.borderColor = LANE_INK[lane]!;
      const down = (e: Event) => {
        const pe = e as PointerEvent;
        if (pe.button !== 0) return;
        e.preventDefault();
        hit(lane);
      };
      const click = (e: Event) => {
        // Keyboard activation of the focused button.
        if ((e as MouseEvent).detail === 0) hit(lane);
      };
      b.addEventListener('pointerdown', down);
      b.addEventListener('click', click);
      pads.appendChild(b);
      els[`pad-${lane}`] = b;
    }
    padCount = n;
  }

  function updateConsole(): void {
    if (!api) return;
    const s = st();
    if (s.lanes.length !== padCount) buildPads(s.lanes.length);
    const c = api.constants();
    const judged = s.hits + s.misses;
    const acc = judged > 0 ? Math.round((s.hits / judged) * 100) : null;
    const readout = [
      `<span>beats <b>${format(s.beats)}</b></span>`,
      `<span>best combo <b>${s.bestCombo}</b></span>`,
      `<span>accuracy <b>${acc === null ? '–' : `${acc}%`}</b></span>`,
      `<span><b>${c.BPM ?? 90}</b> BPM</span>`,
      `<span>window <b>±${Math.round(windowSeconds(s, rules()) * 1000)}</b> ms</span>`,
    ].join('');
    if (readout !== lastReadout) {
      els.readout!.innerHTML = readout;
      lastReadout = readout;
    }
    for (const id of Object.keys(UPGRADES) as NoteUpgradeId[]) {
      const def = UPGRADES[id];
      const btn = els[`up-${id}`] as HTMLButtonElement;
      const level = s[id];
      const maxed = level >= def.maxLevel;
      const cost = def.cost(level);
      btn.disabled = maxed || s.beats.lt(cost);
      const html = `<strong>${def.name} <span style="font-weight:400;white-space:nowrap">lv ${level}</span></strong>${def.description}<span class="nl-cost">${
        maxed ? 'max level' : `${format(cost)} beats`
      }</span>`;
      if (btn.dataset.html !== html) {
        btn.innerHTML = html;
        btn.dataset.html = html;
      }
    }
  }

  function laneAt(clientY: number): number {
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    const n = st().lanes.length;
    const { top, laneH } = geometry(rect.width, rect.height, n);
    const lane = Math.floor((clientY - rect.top - top) / laneH);
    return Math.max(0, Math.min(n - 1, lane));
  }

  function frame(now: number): void {
    draw(now);
    updateConsole();
    if (!api?.frozen) raf = requestAnimationFrame(frame);
  }

  function on(target: Window | HTMLElement, type: string, fn: (e: never) => void): void {
    target.addEventListener(type, fn as EventListener);
    cleanups.push(() => target.removeEventListener(type, fn as EventListener));
  }

  return {
    mount(host, viewApi) {
      api = viewApi;
      if (!document.getElementById('nl-style')) {
        const style = document.createElement('style');
        style.id = 'nl-style';
        style.textContent = CSS;
        document.head.appendChild(style);
      }
      root = document.createElement('div');
      root.className = 'nl';
      root.innerHTML = `
        <div class="nl-paper-wrap"><canvas class="nl-paper" role="img"
          aria-label="Number line: notes travel toward zero; press as each one reaches it"></canvas></div>
        <div class="nl-console">
          <div class="nl-readout" aria-live="off"></div>
          <div class="nl-pads"></div>
          <div class="nl-ups">
            <button class="nl-up" type="button" data-up="metronome"></button>
            <button class="nl-up" type="button" data-up="headphones"></button>
          </div>
        </div>`;
      host.appendChild(root);
      const q = (sel: string) => root!.querySelector(sel) as HTMLElement;
      canvas = q('.nl-paper') as HTMLCanvasElement;
      g2 = canvas.getContext('2d');
      els = {
        readout: q('.nl-readout'),
        pads: q('.nl-pads'),
        'up-metronome': q('[data-up="metronome"]'),
        'up-headphones': q('[data-up="headphones"]'),
      };
      for (const id of Object.keys(UPGRADES) as NoteUpgradeId[]) {
        on(els[`up-${id}`]!, 'click', () => api!.dispatch({ type: 'buy', upgrade: id }));
      }
      on(canvas, 'pointerdown', (e: PointerEvent) => {
        if (e.button !== 0) return;
        e.preventDefault();
        hit(laneAt(e.clientY));
      });
      on(window, 'keydown', (e: KeyboardEvent) => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const target = e.target instanceof Element ? e.target : null;
        if (target && target.closest('input, textarea, select, [contenteditable="true"], dialog')) return;
        // A focused button already handles Space/Enter as a click.
        if (target?.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
        const key = e.key.toLowerCase();
        const lane = KEYS.findIndex((keys) => keys.includes(key));
        if (lane < 0) return;
        if (key === ' ') e.preventDefault();
        hit(lane);
      });
      resizeObs = new ResizeObserver(() => {
        if (api?.frozen) draw(0);
      });
      resizeObs.observe(canvas);
      updateConsole();
      raf = requestAnimationFrame(frame);
    },

    unmount() {
      cancelAnimationFrame(raf);
      resizeObs?.disconnect();
      for (const c of cleanups.splice(0)) c();
      root?.remove();
      root = null;
      canvas = null;
      g2 = null;
      api = null;
      els = {};
      padCount = -1;
      lastReadout = '';
    },
  };
}
