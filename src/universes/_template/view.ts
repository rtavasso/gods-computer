// TEMPLATE view: the rendering half. It reads state and sends actions; it
// never changes state itself. Only the open universe is mounted, and it
// gets the whole window (D-024): leave the top-left corner (HOST_CORNER) to
// the host's way back, or set `ownsPause` and draw your own pause menu with
// api.toComputer() in it.
import type { UniverseView, ViewApi } from '../view.ts';
import { beatsPerSec, WINDOW_BEATS, type TemplateState } from './sim.ts';

export default function createTemplateView(): UniverseView {
  let api: ViewApi | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let raf = 0;
  const off: (() => void)[] = [];

  const st = () => api!.slot().state as TemplateState;
  const rules = () => ({ constants: api!.constants(), shared: api!.shared() });

  function tap(): void {
    if (!api || api.paused()) return;
    // Stamped with its exact time by the host; the sim judges it.
    const r = api.dispatch({ type: 'tap' });
    if (r.ok && st().last?.hit) click();
  }

  /** A short click through the page's shared audio (null in tests and stills). */
  function click(): void {
    const audio = api?.audio();
    if (!audio?.unlocked) return;
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain).connect(audio.out);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  function draw(): void {
    if (!api || !canvas) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = st();
    // Draw between steps: the clock now is the clock at the last step plus
    // the real time since, at this universe's speed.
    const beat = s.beat + api.sinceTick() * beatsPerSec(rules());
    const phase = beat - Math.floor(beat);
    g.fillStyle = '#10151c';
    g.fillRect(0, 0, w, h);
    const r = Math.min(w, h) * 0.3;
    const pulse = Math.max(0, 1 - phase / (WINDOW_BEATS * 2));
    g.lineWidth = 6 + 10 * pulse;
    g.strokeStyle = s.last && !s.last.hit ? '#d9534f' : '#f2c14e';
    g.beginPath();
    g.arc(w / 2, h / 2, r * (0.8 + 0.2 * pulse), 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#e9e6df';
    g.font = '600 20px ui-monospace, Menlo, monospace';
    g.textAlign = 'center';
    g.fillText(`combo ${s.combo}`, w / 2, h / 2 + 7);
    if (!api.frozen) raf = requestAnimationFrame(draw);
  }

  return {
    mount(host, a) {
      api = a;
      canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;display:block';
      canvas.setAttribute('aria-label', 'Tap on the beat');
      host.appendChild(canvas);
      const onPointer = (e: PointerEvent) => {
        e.preventDefault();
        tap();
      };
      const onKey = (e: KeyboardEvent) => {
        // Ignore keys while the computer covers the game, and never take
        // Escape (the host's way back) unless the view owns pause.
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !api!.visible()) return;
        if (e.key === ' ' || e.key === 'f' || e.key === 'j') {
          e.preventDefault();
          tap();
        }
      };
      canvas.addEventListener('pointerdown', onPointer);
      window.addEventListener('keydown', onKey);
      off.push(() => canvas?.removeEventListener('pointerdown', onPointer), () => window.removeEventListener('keydown', onKey));
      draw();
    },
    unmount() {
      cancelAnimationFrame(raf);
      for (const f of off.splice(0)) f();
      canvas?.remove();
      canvas = null;
      api = null;
    },
  };
}
