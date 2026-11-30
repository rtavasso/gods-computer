// Hello, World renderer: a teletype printing on green-bar tractor paper.
// Its look is its own (warm paper, ink, a beige console) so it reads as a
// universe inside the computer, not as part of the computer's interface.
import { Decimal, format } from '../../core/bignum.ts';
import { hashFloat } from '../../core/rng.ts';
import type { UniverseView, ViewApi } from '../view.ts';
import { STABLE_SPEED, TARGET, UPGRADES, garbleShare, type HelloState, type HelloUpgradeId } from './sim.ts';

/** What ENTROPY's noise turns a character into. */
const NOISE = '#%&@*~?$^';
/** The line as it came out: ENTROPY garbles a share of the characters, the same ones every time for a given line. */
function garbled(text: string, share: number, line: number): string {
  if (share <= 0) return text;
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    out += c !== ' ' && hashFloat(i, line, 7) < share ? NOISE[Math.floor(hashFloat(i, line, 13) * NOISE.length)]! : c;
  }
  return out;
}

const CSS = `
.hw { display:flex; flex-direction:column; height:100%; min-height:0; background:#cfc6b0; color:#2a2620;
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace; }
.hw-paper-wrap { position:relative; flex:1 1 auto; min-height:160px; overflow:hidden; background:#f3efe2;
  box-shadow: inset 0 10px 14px -10px rgba(0,0,0,.35); }
.hw-paper { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:manipulation; cursor:text; }
.hw-console { flex:0 0 auto; padding:10px 12px 12px; display:grid; gap:10px; background:#d9cfb8;
  border-top:3px solid #b9ae94; }
.hw-readout { display:flex; flex-wrap:wrap; gap:4px 16px; font-size:13px; color:#4a4336; }
.hw-readout b { color:#1f1b15; font-weight:700; }
.hw-gauge { height:10px; background:#bfb49a; border-radius:5px; overflow:hidden; }
.hw-gauge > i { display:block; height:100%; width:0; background:#c4472f; transition: width .1s linear; }
.hw-gauge-label { font-size:12px; color:#8a2b1a; font-weight:700; }
.hw-row { display:grid; grid-template-columns: minmax(120px, 1fr) minmax(0, 2fr); gap:10px; align-items:stretch; }
.hw-key { appearance:none; border:none; border-radius:999px; min-height:64px; font:inherit; font-size:18px; font-weight:800;
  letter-spacing:.12em; color:#f3efe2; background:#25221d; box-shadow: 0 4px 0 #0d0c0a, inset 0 -3px 0 rgba(255,255,255,.08);
  cursor:pointer; user-select:none; -webkit-user-select:none; touch-action:manipulation; }
.hw-key:active, .hw-key.hw-down { transform: translateY(3px); box-shadow: 0 1px 0 #0d0c0a; }
.hw-key.hw-restart { background:#8a2b1a; box-shadow: 0 4px 0 #4b160c; }
.hw-key:focus-visible, .hw-up:focus-visible { outline:3px solid #1f6feb; outline-offset:2px; }
.hw-ups { display:grid; grid-template-columns: 1fr 1fr; gap:8px; }
.hw-up { appearance:none; text-align:left; font:inherit; font-size:12px; line-height:1.3; color:#2a2620; background:#efe7d3;
  border:2px solid #a99d80; border-radius:8px; padding:8px 10px; min-height:64px; cursor:pointer; touch-action:manipulation; }
.hw-up:disabled { opacity:.55; cursor:default; }
.hw-up strong { display:block; font-size:13px; color:#1f1b15; }
.hw-up .hw-cost { display:block; margin-top:3px; font-weight:700; color:#5b4a1f; }
@media (max-width: 520px) {
  .hw-row { grid-template-columns: 1fr; }
  .hw-key { min-height:56px; }
}
`;

const LINE_H = 22;
const FONT = '15px ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const HISTORY = 60;

interface Printed {
  label: string;
  text: string;
}

export default function createHelloView(): UniverseView {
  let api: ViewApi | null = null;
  let root: HTMLDivElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let ctx2d: CanvasRenderingContext2D | null = null;
  let raf = 0;
  let resizeObs: ResizeObserver | null = null;
  const cleanups: (() => void)[] = [];
  let history: Printed[] = [];
  let seenLines = new Decimal(0);
  let crashedShown = false;
  let els: Record<string, HTMLElement> = {};
  let lastReadout = '';

  const st = (): HelloState => api!.slot().state as HelloState;
  const lineLen = () => Math.max(1, Math.round(api!.constants().LINE_LENGTH ?? TARGET.length));

  function typeOnce(): void {
    if (!api) return;
    const r = api.dispatch({ type: 'type', count: 1 });
    if (r.ok) flashKey();
  }

  function flashKey(): void {
    const k = els.key;
    if (!k) return;
    k.classList.add('hw-down');
    setTimeout(() => k.classList.remove('hw-down'), 60);
  }

  function labelFor(n: Decimal): string {
    return n.lt(1e6) ? n.toNumber().toLocaleString('en-US') : format(n);
  }

  /** Catch up the printed history with the simulation's line count. */
  function syncHistory(): void {
    const s = st();
    if (s.lines.lt(seenLines)) {
      seenLines = new Decimal(0);
      history = [];
    }
    const added = s.lines.sub(seenLines);
    if (added.gt(0)) {
      const text = TARGET.slice(0, lineLen());
      const n = Math.min(HISTORY, added.toNumber());
      for (let i = n - 1; i >= 0; i--) {
        const no = s.lines.sub(i);
        history.push({ label: labelFor(no), text: garbled(text, garbleShare(api!.shared()), no.toNumber() % 1e6) });
      }
      if (history.length > HISTORY) history.splice(0, history.length - HISTORY);
      seenLines = s.lines;
    }
    if (s.crashed && !crashedShown) {
      history.push({ label: '', text: 'Segmentation fault (core dumped)' });
      crashedShown = true;
    } else if (!s.crashed && crashedShown) {
      crashedShown = false;
      history.push({ label: '', text: '$ ./hello' });
    }
  }

  function draw(now: number): void {
    if (!canvas || !ctx2d || !api) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = ctx2d;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = st();
    syncHistory();

    // Paper with green bars that scroll with the printout.
    g.fillStyle = '#f3efe2';
    g.fillRect(0, 0, w, h);
    const scroll = (s.lines.lt(1e9) ? s.lines.toNumber() : 0) % 2;
    for (let y = h - LINE_H * (2 + scroll); y > -LINE_H * 2; y -= LINE_H * 4) {
      g.fillStyle = '#dcebd3';
      g.fillRect(28, y - LINE_H, w - 56, LINE_H * 2);
    }
    // Tractor-feed strips and holes.
    g.fillStyle = '#e9e3d1';
    g.fillRect(0, 0, 28, h);
    g.fillRect(w - 28, 0, 28, h);
    g.fillStyle = '#cfc6b0';
    for (let y = (h % 24) - 12; y < h; y += 24) {
      g.beginPath();
      g.arc(14, y, 4.5, 0, Math.PI * 2);
      g.arc(w - 14, y, 4.5, 0, Math.PI * 2);
      g.fill();
    }

    const instability = s.instability / 100;
    const jitter = (i: number, row: number) =>
      instability > 0 && !api!.frozen ? (hashFloat(i, row, Math.floor(now / 50)) - 0.5) * 6 * instability : 0;

    g.font = FONT;
    g.textBaseline = 'middle';
    const labelW = 64;
    const x0 = 36 + labelW;
    const charW = g.measureText('M').width;

    // Current line at the bottom, history above it.
    let y = h - LINE_H * 1.5;
    const len = lineLen();
    if (!s.crashed) {
      const typed = garbled(TARGET.slice(0, Math.min(len, Math.floor(s.progress))), garbleShare(api!.shared()), (s.lines.toNumber() + 1) % 1e6);
      drawText(g, typed, x0, y, '#1d2a3a', jitter, 0);
      const blink = api.frozen || Math.floor(now / 500) % 2 === 0;
      if (blink && api.running()) {
        g.fillStyle = 'rgba(29,42,58,.75)';
        g.fillRect(x0 + typed.length * charW + 1, y - 8, charW - 2, 16);
      }
      if (!api.running()) {
        g.fillStyle = '#8b8170';
        const nx = x0 + typed.length * charW + 8;
        g.fillText(fit(g, w - 28 - nx, '(not running: open it, or run it in the background)', '(not running)'), nx, y);
      }
      y -= LINE_H;
    }
    for (let i = history.length - 1, row = 1; i >= 0 && y > -LINE_H; i--, row++) {
      const p = history[i]!;
      const isErr = p.text.startsWith('Segmentation');
      if (p.label) {
        g.fillStyle = '#a49a85';
        g.textAlign = 'right';
        g.fillText(p.label, 36 + labelW - 10, y);
        g.textAlign = 'left';
      }
      // Unnumbered lines (shell output) start at the margin and shorten to fit narrow paper.
      const tx = p.label ? x0 : 36;
      const text = isErr ? fit(g, w - 28 - tx, p.text, 'Segmentation fault', 'segfault') : p.text;
      drawText(g, text, tx, y, isErr ? '#b3261e' : '#1d2a3a', jitter, row);
      y -= LINE_H;
    }
  }

  /** The first of `options` that fits in `maxW` pixels (the last one if none does). */
  function fit(g: CanvasRenderingContext2D, maxW: number, ...options: string[]): string {
    for (const o of options) if (g.measureText(o).width <= maxW) return o;
    return options[options.length - 1]!;
  }

  function drawText(
    g: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    color: string,
    jitter: (i: number, row: number) => number,
    row: number,
  ): void {
    g.fillStyle = color;
    const cw = g.measureText('M').width;
    for (let i = 0; i < text.length; i++) {
      g.fillText(text[i]!, x + i * cw + jitter(i, row), y + jitter(i + 99, row));
    }
  }

  function updateConsole(): void {
    if (!api) return;
    const s = st();
    const c = api.constants();
    const speed = c.PRINT_SPEED ?? 1;
    const perKey = (1 + s.keyboard) * speed;
    const readout = [
      `<span>bytes <b>${format(s.bytes)}</b></span>`,
      `<span><b>${format(perKey)}</b> chars/key</span>`,
      `<span>loop <b>${format(s.loop * speed)}</b> chars/s</span>`,
      `<span>lines <b>${format(s.lines)}</b></span>`,
    ].join('');
    if (readout !== lastReadout) {
      els.readout!.innerHTML = readout;
      lastReadout = readout;
    }
    const fragile = speed > STABLE_SPEED || s.instability > 0;
    els.gaugeWrap!.hidden = !fragile || s.crashed;
    (els.gauge!.firstElementChild as HTMLElement).style.width = `${Math.min(100, s.instability)}%`;
    els.gaugeLabel!.textContent =
      speed > STABLE_SPEED
        ? `PRINT_SPEED ${speed} is past the stable range (≤ ${STABLE_SPEED}): instability ${Math.floor(s.instability)}%`
        : `cooling down: instability ${Math.floor(s.instability)}%`;
    const key = els.key as HTMLButtonElement;
    if (s.crashed) {
      key.textContent = 'RESTART';
      key.classList.add('hw-restart');
      key.setAttribute('aria-label', 'Restart hello.c after the segfault');
    } else {
      key.textContent = 'TYPE';
      key.classList.remove('hw-restart');
      key.setAttribute('aria-label', 'Type the next character');
    }
    for (const id of Object.keys(UPGRADES) as HelloUpgradeId[]) {
      const def = UPGRADES[id];
      const btn = els[`up-${id}`] as HTMLButtonElement;
      const level = s[id];
      const maxed = level >= def.maxLevel;
      const cost = def.cost(level);
      btn.disabled = maxed || s.bytes.lt(cost) || s.crashed;
      const html = `<strong>${def.name} <span style="font-weight:400;white-space:nowrap">lv ${level}</span></strong>${def.description}<span class="hw-cost">${
        maxed ? 'max level' : `${format(cost)} bytes`
      }</span>`;
      if (btn.dataset.html !== html) {
        btn.innerHTML = html;
        btn.dataset.html = html;
      }
    }
  }

  function frame(now: number): void {
    draw(now);
    updateConsole();
    if (!api?.frozen) raf = requestAnimationFrame(frame);
  }

  function on<K extends keyof WindowEventMap>(target: Window, type: K, fn: (e: WindowEventMap[K]) => void): void;
  function on(target: HTMLElement, type: string, fn: (e: Event) => void): void;
  function on(target: Window | HTMLElement, type: string, fn: (e: never) => void): void {
    target.addEventListener(type, fn as EventListener);
    cleanups.push(() => target.removeEventListener(type, fn as EventListener));
  }

  return {
    mount(host, viewApi) {
      api = viewApi;
      if (!document.getElementById('hw-style')) {
        const style = document.createElement('style');
        style.id = 'hw-style';
        style.textContent = CSS;
        document.head.appendChild(style);
      }
      root = document.createElement('div');
      root.className = 'hw';
      root.innerHTML = `
        <div class="hw-paper-wrap"><canvas class="hw-paper" aria-label="Teletype printout of hello.c" role="img"></canvas></div>
        <div class="hw-console">
          <div class="hw-readout" aria-live="off"></div>
          <div class="hw-gauge-wrap" hidden>
            <div class="hw-gauge-label"></div>
            <div class="hw-gauge" role="progressbar" aria-label="Instability"><i></i></div>
          </div>
          <div class="hw-row">
            <button class="hw-key" type="button">TYPE</button>
            <div class="hw-ups">
              <button class="hw-up" type="button" data-up="keyboard"></button>
              <button class="hw-up" type="button" data-up="loop"></button>
            </div>
          </div>
        </div>`;
      host.appendChild(root);
      const q = (sel: string) => root!.querySelector(sel) as HTMLElement;
      canvas = q('.hw-paper') as HTMLCanvasElement;
      ctx2d = canvas.getContext('2d');
      els = {
        readout: q('.hw-readout'),
        gaugeWrap: q('.hw-gauge-wrap'),
        gauge: q('.hw-gauge'),
        gaugeLabel: q('.hw-gauge-label'),
        key: q('.hw-key'),
        'up-keyboard': q('[data-up="keyboard"]'),
        'up-loop': q('[data-up="loop"]'),
      };
      // Seed the printout so an opened universe isn't blank.
      const s = st();
      const seed = Math.min(30, s.lines.lt(30) ? s.lines.toNumber() : 30);
      for (let i = seed - 1; i >= 0; i--) {
        const no = s.lines.sub(i);
        history.push({ label: labelFor(no), text: garbled(TARGET.slice(0, lineLen()), garbleShare(api!.shared()), no.toNumber() % 1e6) });
      }
      seenLines = s.lines;
      if (s.crashed) {
        history.push({ label: '', text: 'Segmentation fault (core dumped)' });
        crashedShown = true;
      }

      const key = els.key!;
      on(key, 'pointerdown', (e) => {
        if ((e as PointerEvent).button !== 0) return;
        e.preventDefault();
        if (st().crashed) api!.dispatch({ type: 'restart' });
        else typeOnce();
      });
      on(key, 'click', (e) => {
        // Keyboard activation (Enter/Space on the focused button) has detail 0.
        if ((e as MouseEvent).detail !== 0) return;
        if (st().crashed) api!.dispatch({ type: 'restart' });
        else typeOnce();
      });
      on(canvas, 'pointerdown', (e) => {
        if ((e as PointerEvent).button !== 0 || st().crashed) return;
        typeOnce();
      });
      for (const id of Object.keys(UPGRADES) as HelloUpgradeId[]) {
        on(els[`up-${id}`]!, 'click', () => api!.dispatch({ type: 'buy', upgrade: id }));
      }
      on(window, 'keydown', (e) => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !api!.visible()) return;
        const t = e.target instanceof Element ? e.target : null;
        if (t && t.closest('input, textarea, select, [contenteditable="true"], dialog')) return;
        if (e.key.length !== 1 && e.key !== 'Enter') return;
        // A focused button already handles Space/Enter as a click.
        if (t?.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
        if (e.key === ' ') e.preventDefault();
        if (st().crashed) return;
        typeOnce();
      });
      resizeObs = new ResizeObserver(() => {
        if (api?.frozen) draw(0);
      });
      resizeObs.observe(canvas);
      raf = requestAnimationFrame(frame);
    },

    unmount() {
      cancelAnimationFrame(raf);
      resizeObs?.disconnect();
      for (const c of cleanups.splice(0)) c();
      root?.remove();
      root = null;
      canvas = null;
      ctx2d = null;
      api = null;
      history = [];
    },
  };
}
