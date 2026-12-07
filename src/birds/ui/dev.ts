// birds.html?view=paper: the paper pages on sample models, over a drawn
// stand-in of the yard, with a small switcher. A stand-in sim answers the
// pages' actions, so the flows play through (out to the yard, inside, sleep,
// naming a bird).
//
// URL: sample=<name> (see samples.ts), turn=<n> (turn n pages), then=journal | name | bird (open the
// journal, the naming page, or the first bird's journal page) | sanctuary (open the sanctuary) |
// confirm (open it and press the first live "Break ground"), draft=<text>
// (typed into the name), confirm=1 (then press Enter on it), scroll=<px> (scroll a phone's scroll of
// pages), simg=1 (stand-in drawings for the sanctuary, to see the pictures replace the pencil plans),
// hold=<view> (stop updating once that view is up, so it stays), bar=0 (no switcher, for screenshots).
// window.__paper.overflow() lists anything on the pages shown that runs past its page.
import type { PaperAction, PaperModel, SanctuaryImages } from '../contract.ts';
import { createFakeImages } from '../avian/fakeImages.ts';
import { mountPaper } from './index.ts';
import { SAMPLES, applyBuild } from './samples.ts';
import { HAND } from './fonts.ts';
import { rng } from './rand.ts';

declare global {
  interface Window {
    __paper?: { ready: boolean; frames: number; sample: string; view: () => unknown; acts: PaperAction[]; overflow: () => string[] };
  }
}

function backdrop(root: HTMLElement): void {
  const c = document.createElement('canvas');
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  root.appendChild(c);
  const draw = (): void => {
    const w = root.clientWidth;
    const h = root.clientHeight;
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (!g) return;
    const r = rng('yard');
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#dfe6e4');
    sky.addColorStop(0.55, '#ece6d6');
    sky.addColorStop(1, '#cfc7a6');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // loose washes: hedge, fence, tree, grass, the seed hand and the phone
    const blob = (x: number, y: number, rx: number, ry: number, col: string, n = 6): void => {
      g.fillStyle = col;
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.ellipse(x + (r() - 0.5) * rx, y + (r() - 0.5) * ry, rx * (0.4 + r() * 0.5), ry * (0.4 + r() * 0.5), r() * 3, 0, Math.PI * 2);
        g.fill();
      }
    };
    blob(w * 0.5, h * 0.52, w * 0.7, h * 0.12, 'rgba(98,120,82,0.18)', 14);
    blob(w * 0.18, h * 0.3, w * 0.18, h * 0.22, 'rgba(84,104,70,0.22)', 10);
    blob(w * 0.82, h * 0.34, w * 0.16, h * 0.2, 'rgba(90,110,78,0.2)', 10);
    g.fillStyle = 'rgba(150,170,110,0.35)';
    g.fillRect(0, h * 0.6, w, h * 0.4);
    g.strokeStyle = 'rgba(110,90,66,0.35)';
    g.lineWidth = 2;
    for (let x = 0; x < w; x += 26) {
      g.beginPath();
      g.moveTo(x + r() * 3, h * 0.47);
      g.lineTo(x + r() * 3, h * 0.6);
      g.stroke();
    }
    blob(w * 0.36, h * 0.84, w * 0.12, h * 0.1, 'rgba(214,170,140,0.5)', 6);
    blob(w * 0.8, h * 0.86, w * 0.07, h * 0.14, 'rgba(60,60,64,0.35)', 4);
  };
  draw();
  window.addEventListener('resize', draw);
}

/** A stand-in for the sim: enough to play the pages through. */
function standInSim(start: PaperModel): { paper: () => PaperModel; act: (a: PaperAction) => void; acts: PaperAction[] } {
  let m: PaperModel = structuredClone(start);
  const acts: PaperAction[] = [];
  const bump = (): void => {
    m = { ...m, rev: m.rev + 1 };
  };
  return {
    paper: () => m,
    acts,
    act(a) {
      acts.push(a);
      if (a.kind === 'build' && m.sanctuary) {
        m = { ...m, sanctuary: applyBuild(m.sanctuary, a.id) };
      } else if (a.kind === 'officeDay' && m.morning) {
        const e = SAMPLES['office-evening']!();
        m = { ...m, morning: null, day: { ...m.day, phase: 'evening' }, evening: { ...e.evening!, day: m.day.n } };
      } else if (a.kind === 'startDay' && m.morning) {
        m = { ...m, morning: null, day: { ...m.day, phase: 'yard', timeLeft: 420 }, hints: m.day.n <= 2 ? ['Move the mouse against the drift to keep your hand still'] : [] };
      } else if (a.kind === 'goInside' && m.day.phase === 'yard') {
        const e = SAMPLES.evening!();
        m = { ...m, day: { ...m.day, phase: 'evening' }, evening: { ...e.evening!, day: m.day.n }, hints: [] };
      } else if (a.kind === 'sleep' && m.evening) {
        const next = SAMPLES['later-morning']!();
        m = { ...m, evening: null, naming: null, day: { ...m.day, n: m.day.n + 1, phase: 'morning' }, morning: { ...next.morning!, day: m.day.n + 1 } };
      } else if (a.kind === 'nameBird') {
        m = {
          ...m,
          naming: null,
          journal: m.journal.map((b) => (b.indivId === a.indivId ? { ...b, name: a.name, label: a.name, bond: 'named' as const } : b)),
          evening: m.evening ? { ...m.evening, fed: m.evening.fed.map((f) => (f.indivId === a.indivId ? { ...f, label: a.name } : f)) } : null,
        };
      } else if (a.kind === 'laterName') {
        m = { ...m, naming: null };
      }
      bump();
    },
  };
}

export function mountPaperDev(root: HTMLElement): void {
  const q = new URLSearchParams(location.search);
  const name = q.get('sample') ?? 'later-morning';
  const make = SAMPLES[name] ?? SAMPLES['later-morning']!;
  document.documentElement.style.cssText = 'height:100%;background:#2b2a25';
  document.body.style.cssText = 'margin:0;height:100%;overflow:hidden';
  root.style.cssText = 'position:fixed;inset:0;overflow:hidden';
  backdrop(root);

  const sim = standInSim(make());
  const images = createFakeImages((id) => {
    const sp = SAMPLES_PHOTOS[id];
    return sp ? { speciesId: sp, stars: 4, tags: ['HAND-FED'] } : undefined;
  });
  const sanctuary = q.get('simg') === '1' ? standInDrawings() : undefined;
  const ui = mountPaper(root, { paper: sim.paper, act: sim.act, images, sanctuary });
  const state = { ready: false, frames: 0, sample: name, view: () => ui.view(), acts: sim.acts, overflow: () => overflow(root) };
  window.__paper = state;

  const then = q.get('then');
  const draft = q.get('draft');
  let stage = 0;
  const hold = q.get('hold');
  let held = 0;
  const step = (): void => {
    // hold=<view>: once that view is up, stop updating so it stays (for screenshots)
    if (hold && ui.view().view === hold && ++held > 2) {
      if (held > 20) state.ready = true;
      requestAnimationFrame(step);
      return;
    }
    ui.update();
    state.frames++;
    // scripted steps for screenshots, once the first page is up
    const shown = (): boolean => !!root.querySelector('.bp-stage.is-open .bp-page') || ui.view().view === 'none';
    if (stage === 0 && state.frames > 2 && shown()) {
      stage = 1;
      if (then === 'journal' || then === 'bird') ui.openJournal();
      if (then === 'sanctuary' || then === 'confirm') ui.openSanctuary();
      if (then === 'name') {
        const c = Array.from(root.querySelectorAll<HTMLElement>('.bp-choice')).find((e) => e.textContent?.startsWith('Give it a name') || e.textContent?.startsWith('name it'));
        const v = ui.view();
        if (c) c.click();
        else if (v.spread < v.spreads - 1) {
          // the prompt is further on (one page at a time on a phone): turn to it
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }));
          stage = 0;
          state.frames = -40;
        }
      }
    } else if (stage === 1 && state.frames > 30) {
      stage = 2;
      if (then === 'bird') root.querySelector<HTMLElement>('.bp-irow')?.click();
      if (then === 'confirm') root.querySelector<HTMLElement>('.bp-ground:not(.is-disabled)')?.click();
      const sc = Number(q.get('scroll') ?? 0);
      if (sc) setTimeout(() => root.querySelector('.bp-scroller')?.scrollTo({ top: sc }), 200);
      for (let i = 0; i < Number(q.get('turn') ?? 0); i++) {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }));
      }
      if (draft !== null) {
        const input = root.querySelector<HTMLInputElement>('.bp-name-input');
        if (input) {
          input.value = draft;
          input.dispatchEvent(new Event('input'));
          if (q.get('confirm') === '1') input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
        }
      }
    } else if (stage === 2 && state.frames > 75) {
      stage = 3;
      state.ready = true;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);

  if (q.get('bar') !== '0') {
    const bar = document.createElement('div');
    bar.style.cssText = `position:absolute;left:10px;bottom:8px;z-index:50;display:flex;flex-wrap:wrap;gap:4px 14px;max-width:96vw;font:600 19px "${HAND}",cursive;color:#f4ecd8;text-shadow:0 1px 2px #000`;
    const opts = [
      ...Object.keys(SAMPLES).map((k) => [k, k]),
      ['evening&then=name', 'naming'],
      ['journal&then=journal', 'journal open'],
      ['journal&then=bird', 'a bird'],
      ['journal-6&then=bird', 'a banded bird'],
      ['sanctuary&then=sanctuary', 'sanctuary open'],
      ['sanctuary&then=confirm', 'break ground'],
    ];
    for (const [k, label] of opts) {
      const a = document.createElement('a');
      a.href = `?view=paper&sample=${k}`;
      a.textContent = label!;
      a.style.cssText = `color:inherit;text-decoration:${name === k?.split('&')[0] ? 'underline' : 'none'}`;
      bar.appendChild(a);
    }
    root.appendChild(bar);
  }
}

const SAMPLES_PHOTOS: Record<string, string> = {
  'p-pip': 'chickadee',
  'p-junco': 'junco',
  'p-mabel': 'house-finch',
  'p-juniper': 'bluebird',
  'p-sunny': 'goldfinch',
};

/** Stand-in drawings of the sanctuary (the scene renders the real ones from sanctuary.glb): a wash and a few ruled lines, ready after a moment. */
function standInDrawings(): SanctuaryImages {
  const t0 = performance.now();
  const cache = new Map<string, HTMLCanvasElement>();
  const make = (key: string, w: number, h: number): HTMLCanvasElement | null => {
    if (performance.now() - t0 < 600) return null;
    const hit = cache.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    const r = rng(key);
    g.fillStyle = '#f3ecdc';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(60,52,44,0.55)';
    g.lineWidth = 1.4;
    for (let i = 0; i < 26; i++) {
      g.beginPath();
      const x = r() * w;
      const y = r() * h;
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * w * 0.4, y + (r() - 0.5) * h * 0.2);
      g.stroke();
    }
    g.fillStyle = 'rgba(120,150,100,0.3)';
    g.beginPath();
    g.ellipse(w * 0.5, h * 0.6, w * 0.3, h * 0.2, 0, 0, Math.PI * 2);
    g.fill();
    cache.set(key, c);
    return c;
  };
  return { map: () => make('map', 880, 500), building: (id) => make(`b-${id}`, 240, 180) };
}

/** Anything on the pages shown that runs past its page's inner box: a section below the foot, or words past the edge. */
function overflow(root: HTMLElement): string[] {
  const out: string[] = [];
  const skip = '.bp-wash, .bp-doodle, svg, .bp-tape, .bp-turn, .bp-close, .bp-room, .bp-spacer';
  root.querySelectorAll<HTMLElement>('.bp-spread .bp-inner').forEach((inner, i) => {
    const box = inner.getBoundingClientRect();
    if (!box.width || !box.height) return;
    inner.querySelectorAll<HTMLElement>('*').forEach((e) => {
      if (e.closest(skip)) return;
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const name = `${e.className || e.tagName}: ${(e.textContent ?? '').trim().slice(0, 40)}`;
      if (r.bottom > box.bottom + 3) out.push(`page ${i} below the foot by ${Math.round(r.bottom - box.bottom)}px: ${name}`);
      else if (r.right > box.right + 6 || r.left < box.left - 6) out.push(`page ${i} past the edge by ${Math.round(Math.max(r.right - box.right, box.left - r.left))}px: ${name}`);
    });
  });
  return [...new Set(out)];
}
