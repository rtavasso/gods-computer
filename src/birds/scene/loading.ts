// The loading page: a blank sketchbook page while the models arrive. A small
// bird is drawn a stroke at a time as the files come in, the title written
// above it, and a line ruled underneath; then the page lifts away.
import { GRAPHITE, displayFont, fillPaper, handFont, loadSceneFonts, pencilLine, prng } from './pencil.ts';

export interface LoadingPage {
  /** 0 … 1. */
  set(f: number): void;
  /** Fade away; resolves when gone. */
  finish(): Promise<void>;
  /** The game can't start: the bird finishes and these words replace the caption, and the page stays. */
  fail(words: string): void;
  readonly element: HTMLCanvasElement;
}

const LINES = ['Filling the feeder…', 'Sharpening pencils…', 'Waiting by the hedge…', 'Listening for a call…'];

/** Strokes of a small perched bird (a chickadee), in a 200 × 160 box: each a polyline of [x, y]. */
const BIRD: readonly (readonly [number, number])[][] = [
  // crown and back
  [[92, 46], [100, 38], [112, 35], [124, 38], [131, 46]],
  [[131, 46], [137, 60], [142, 74], [150, 88], [164, 104], [182, 120]],
  // breast and belly
  [[96, 66], [92, 80], [94, 96], [104, 110], [120, 118], [140, 120], [158, 118]],
  // cheek and cap line
  [[96, 52], [106, 56], [120, 55], [130, 52]],
  // bib
  [[96, 64], [104, 70], [112, 68]],
  // beak
  [[93, 48], [84, 51], [93, 54]],
  // wing
  [[122, 74], [138, 84], [152, 98], [166, 110], [176, 118]],
  [[126, 86], [142, 96], [158, 108]],
  // tail
  [[164, 112], [184, 132], [196, 142]],
  [[160, 116], [176, 134], [186, 146]],
  // legs and branch
  [[122, 118], [120, 132]],
  [[132, 119], [134, 132]],
  [[40, 134], [90, 131], [150, 133], [210, 130]],
];

export function createLoadingPage(root: HTMLElement): LoadingPage {
  const c = document.createElement('canvas');
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;transition:opacity .7s ease, transform .9s ease;z-index:40;';
  c.dataset.testid = 'birds-loading';
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', 'Birds is loading');
  root.appendChild(c);
  const g = c.getContext('2d')!;
  let f = 0;
  let shown = 0;
  let raf = 0;
  const t0 = performance.now();
  let fontsOk = false;
  /** Set when the game can't start: what the page says instead of its caption. */
  let failed: string | null = null;
  void loadSceneFonts().then(() => {
    fontsOk = true;
  });

  const draw = (): void => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    fillPaper(g, 0, 0, w, h);
    // ease what's drawn toward what's loaded
    shown += (f - shown) * 0.12;
    const s = Math.min(w / 420, h / 520, 1.6);
    const cx = w / 2;
    const cy = h / 2;
    g.save();
    g.translate(cx - 110 * s, cy - 120 * s);
    g.scale(s, s);
    // the bird, stroke by stroke
    const strokes = BIRD.length;
    const upTo = shown * strokes;
    for (let i = 0; i < strokes; i++) {
      const part = Math.max(0, Math.min(1, upTo - i));
      if (part <= 0) break;
      const pts = BIRD[i]!;
      const segs = pts.length - 1;
      const reach = part * segs;
      for (let k = 0; k < segs; k++) {
        const a = pts[k]!;
        const b = pts[k + 1]!;
        const sp = Math.max(0, Math.min(1, reach - k));
        if (sp <= 0) break;
        pencilLine(g, a[0], a[1], a[0] + (b[0] - a[0]) * sp, a[1] + (b[1] - a[1]) * sp, i * 97 + k * 13, { width: i === strokes - 1 ? 1.1 : 1.6, wobble: 0.9 });
      }
    }
    // a little graphite shading under the cap once it's drawn
    if (upTo > 4) {
      const r = prng(7);
      g.save();
      g.globalAlpha = Math.min(1, upTo - 4) * 0.5;
      g.strokeStyle = GRAPHITE;
      g.lineWidth = 0.7;
      for (let i = 0; i < 16; i++) {
        const x = 98 + i * 2.2 + r();
        g.beginPath();
        g.moveTo(x, 40 + r() * 2);
        g.lineTo(x + 4, 52 - r() * 3);
        g.stroke();
      }
      g.restore();
    }
    g.restore();
    // title and caption (a failure is written whether or not the page's fonts came)
    if (fontsOk || failed) {
      g.fillStyle = GRAPHITE;
      g.textAlign = 'center';
      g.globalAlpha = 0.88;
      g.font = displayFont(Math.round(40 * Math.min(s, 1.2)), 600);
      g.fillText('Birds', cx, cy - 150 * s);
      const size = Math.round(18 * Math.min(s, 1.2));
      g.font = handFont(size);
      if (failed) {
        g.globalAlpha = 0.82;
        const lines = wrap(g, failed, Math.min(w * 0.86, 480));
        lines.forEach((l, i) => g.fillText(l, cx, cy + 92 * s + i * size * 1.45));
      } else {
        g.globalAlpha = 0.6;
        g.fillText(LINES[Math.floor((performance.now() - t0) / 1800) % LINES.length]!, cx, cy + 92 * s);
      }
      g.globalAlpha = 1;
    }
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);

  return {
    element: c,
    set(v: number) {
      f = Math.max(f, Math.min(1, v));
    },
    fail(words: string) {
      f = 1;
      failed = words;
      c.setAttribute('aria-label', words);
    },
    finish() {
      f = 1;
      return new Promise<void>((resolve) => {
        // let the last strokes land, then lift the page
        const wait = Math.max(0, 450 - (performance.now() - t0));
        setTimeout(() => {
          c.style.opacity = '0';
          c.style.transform = 'translateY(-2%)';
          setTimeout(() => {
            cancelAnimationFrame(raf);
            c.remove();
            resolve();
          }, 750);
        }, wait);
      });
    },
  };
}

/** Words broken into lines no wider than `max` in the context's font. */
function wrap(g: CanvasRenderingContext2D, words: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of words.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
