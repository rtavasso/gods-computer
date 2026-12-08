// Building blocks for the pages: elements, hand-lettered choices, pencil
// marks drawn to fit once the words are laid out, washes, tape, torn edges.
import { rng, signed } from './rand.ts';
import { arrow, blob, dash, loop, smooth, star, svg, tick, underline } from './strokes.ts';
import { GRAPHITE, INK, RED } from './style.ts';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** A slight rotation, seeded. */
export function tilt(e: HTMLElement, key: string, deg = 0.6): HTMLElement {
  e.style.setProperty('--rot', `${(signed(rng(`rot:${key}`)) * deg).toFixed(2)}deg`);
  return e;
}

/** A torn-paper outline for a scrap, as a CSS clip-path polygon. */
export function tornClip(key: string, rough = 1): string {
  const r = rng(`clip:${key}`);
  const pts: string[] = [];
  const j = (n: number): string => `${(n + signed(r) * 0.7 * rough).toFixed(2)}%`;
  const n = 14;
  for (let i = 0; i <= n; i++) pts.push(`${(i * 100) / n}% ${j(0.8)}`);
  for (let i = 1; i <= 6; i++) pts.push(`${j(99.2)} ${(i * 100) / 6}%`);
  for (let i = n - 1; i >= 0; i--) pts.push(`${(i * 100) / n}% ${j(99.2)}`);
  for (let i = 5; i >= 1; i--) pts.push(`${j(0.8)} ${(i * 100) / 6}%`);
  return `polygon(${pts.join(',')})`;
}

export function scrap(key: string, lined = false): HTMLElement {
  const s = tilt(el('div', `bp-scrap${lined ? ' is-lined' : ''}`), key, 1.6);
  s.style.setProperty('--clip', tornClip(key));
  return s;
}

export function tape(key: string, at: 'top' | 'tl' | 'tr' = 'top'): HTMLElement {
  const t = el('div', 'bp-tape');
  const r = rng(`tape:${key}`);
  const rot = signed(r) * 6 + (at === 'tl' ? -38 : at === 'tr' ? 38 : -2);
  t.style.transform = `rotate(${rot.toFixed(1)}deg)`;
  if (at === 'top') {
    t.style.left = `calc(50% - (var(--s) * 32px) + ${(signed(r) * 14).toFixed(0)}px)`;
    t.style.top = 'calc(var(--s) * -10px)';
  } else if (at === 'tl') {
    t.style.left = 'calc(var(--s) * -20px)';
    t.style.top = 'calc(var(--s) * -4px)';
  } else {
    t.style.right = 'calc(var(--s) * -20px)';
    t.style.top = 'calc(var(--s) * -4px)';
  }
  return t;
}

// ------------------------------------------------------------------ marks drawn after layout

type MarkKind = 'choice' | 'row' | 'heading' | 'key' | 'frame' | 'bar';

/** Tag an element to get pencil marks sized to it on the next decorate(). */
export function markLater(e: HTMLElement, kind: MarkKind, key: string, color = GRAPHITE): HTMLElement {
  e.dataset.bpMark = kind;
  e.dataset.bpKey = key;
  e.dataset.bpColor = color;
  return e;
}

function strokePath(d: string, color: string, width: number, cls = '', soft = false): SVGElement {
  const p = svg('path', {
    d,
    fill: 'none',
    stroke: color,
    'stroke-width': width,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    filter: soft ? 'url(#bp-pencil-soft)' : 'url(#bp-pencil)',
  });
  if (cls) {
    p.setAttribute('class', cls);
    p.setAttribute('pathLength', '1');
  }
  return p;
}

/** Fit every tagged element's marks to its laid-out size. Elements already marked at this size are skipped. */
export function decorate(root: HTMLElement): void {
  const items = root.querySelectorAll<HTMLElement>('[data-bp-mark]');
  items.forEach((e) => {
    let w = e.offsetWidth;
    let h = e.offsetHeight;
    if (!w || !h) {
      // no layout (tests): a guess from the text
      w = Math.max(20, (e.textContent ?? '').length * 12);
      h = 30;
    }
    const size = `${w}x${h}`;
    if (e.dataset.bpSized === size) return;
    e.dataset.bpSized = size;
    e.querySelector(':scope > svg.bp-mark')?.remove();
    const kind = e.dataset.bpMark as MarkKind;
    const key = e.dataset.bpKey ?? '';
    const color = e.dataset.bpColor ?? GRAPHITE;
    const s = svg('svg', { class: 'bp-mark', width: w, height: h, 'aria-hidden': 'true' });
    if (kind === 'choice') {
      // the main choice, or one chosen ahead for you (the yard, on the morning page), is circled in red
      const primary = e.classList.contains('is-primary') || e.classList.contains('is-pre');
      const ul = svg('g', { transform: `translate(0 ${h - 3})` });
      ul.appendChild(strokePath(underline(w, key, primary ? 2 : 1), color, primary ? 2.1 : 1.6, 'bp-ul'));
      s.appendChild(ul);
      s.appendChild(strokePath(loop(w, h, key), primary ? RED : color, primary ? 2.3 : 1.9, 'bp-loop'));
    } else if (kind === 'row') {
      // a loop drawn round the name
      s.appendChild(strokePath(loop(w - 4, Math.max(6, h - 12), key), color, 1.6, 'bp-loop'));
      s.lastElementChild!.setAttribute('transform', 'translate(2 6)');
    } else if (kind === 'heading') {
      const g = svg('g', { transform: `translate(0 ${h - 2})` });
      g.appendChild(strokePath(underline(Math.min(w, w * 0.92 + 10), key, 1), color, 2, '', true));
      s.appendChild(g);
    } else if (kind === 'frame') {
      // a dashed pencil outline where a photo will go
      const r = rng(`f:${key}`);
      const c: Array<[number, number]> = [
        [2 + signed(r), 2 + signed(r)],
        [w - 2 + signed(r), 2 + signed(r)],
        [w - 2 + signed(r), h - 2 + signed(r)],
        [2 + signed(r), h - 2 + signed(r)],
      ];
      const p = strokePath(`M${c.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' L')} Z`, color, 1.4, '', true);
      p.setAttribute('stroke-dasharray', '7 6');
      p.setAttribute('opacity', '0.6');
      s.appendChild(p);
    } else if (kind === 'bar') {
      // a pencilled bar: a rough box, hatched as far as data-bp-frac, a tick at data-bp-tick
      const r = rng(`bar:${key}`);
      const frac = Math.max(0, Math.min(1, Number(e.dataset.bpFrac ?? 0)));
      const y0 = 3;
      const y1 = h - 3;
      const box = `M${1 + signed(r)} ${y0 + signed(r) * 0.6} L${w - 1 + signed(r)} ${y0 + signed(r) * 0.6} L${w - 1 + signed(r) * 0.6} ${y1 + signed(r) * 0.6} L${1 + signed(r) * 0.6} ${y1 + signed(r) * 0.6} Z`;
      const fx = 2 + (w - 4) * frac;
      let hatch = '';
      for (let x = 3; x < fx - 1; x += 4.5) {
        const x2 = Math.min(fx, x + (y1 - y0) * 0.55);
        hatch += ` M${(x + signed(r) * 0.4).toFixed(1)} ${(y1 - 1).toFixed(1)} L${x2.toFixed(1)} ${(y0 + 1 + signed(r) * 0.4).toFixed(1)}`;
      }
      if (hatch) s.appendChild(strokePath(hatch, color, 1.1, '', true));
      if (frac > 0.004) s.appendChild(strokePath(`M${fx.toFixed(1)} ${y0 - 1} L${(fx + signed(r) * 0.6).toFixed(1)} ${y1 + 1}`, color, 1.6));
      const tick = Number(e.dataset.bpTick ?? -1);
      if (tick > 0 && tick < 1) {
        const tx = 2 + (w - 4) * tick;
        const tk = strokePath(`M${tx.toFixed(1)} ${y0 - 5} L${(tx + signed(r) * 0.5).toFixed(1)} ${y1 + 5}`, color, 1, '', true);
        tk.setAttribute('stroke-dasharray', '2 3');
        tk.setAttribute('opacity', '0.6');
        s.appendChild(tk);
      }
      s.appendChild(strokePath(box, color, 1.5));
    } else if (kind === 'key') {
      const r = rng(`k:${key}`);
      const pts: Array<[number, number]> = [
        [1 + signed(r), 2 + signed(r)],
        [w - 1 + signed(r), 1 + signed(r)],
        [w + signed(r), h - 1 + signed(r)],
        [signed(r), h + signed(r)],
        [2 + signed(r), 1 + signed(r)],
      ];
      s.appendChild(strokePath(`M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L')}`, color, 1.5));
      s.setAttribute('style', 'position:absolute;left:0;top:0');
    }
    e.appendChild(s);
  });
  root.querySelectorAll<HTMLElement>('[data-bp-wash]').forEach((w) => {
    const ww = w.offsetWidth || 200;
    const hh = w.offsetHeight || 60;
    const size = `${ww}x${hh}`;
    if (w.dataset.bpSized === size) return;
    w.dataset.bpSized = size;
    w.replaceChildren();
    const s = svg('svg', { width: ww, height: hh, viewBox: `0 0 ${ww} ${hh}`, 'aria-hidden': 'true' });
    s.appendChild(svg('path', { d: blob(ww, hh, w.dataset.bpWash ?? ''), fill: w.dataset.bpColor ?? 'rgba(212,164,84,.4)', filter: 'url(#bp-wash)' }));
    w.appendChild(s);
  });
}

// ------------------------------------------------------------------ choices

export interface ChoiceOpts {
  primary?: boolean;
  quiet?: boolean;
  arrow?: boolean;
  disabled?: boolean;
  /** Seeds the stroke (defaults to the text). */
  key?: string;
  color?: string;
  label?: string;
}

/** A hand-lettered word or phrase that acts as a button: underlined, circled on hover or focus. */
export function choice(text: string, onActivate: () => void, o: ChoiceOpts = {}): HTMLElement {
  const c = el('span', `bp-choice${o.primary ? ' is-primary' : ''}${o.quiet ? ' is-quiet' : ''}${o.disabled ? ' is-disabled' : ''}`);
  c.setAttribute('role', 'button');
  c.tabIndex = o.disabled ? -1 : 0;
  if (o.disabled) c.setAttribute('aria-disabled', 'true');
  if (o.label) c.setAttribute('aria-label', o.label);
  c.append(document.createTextNode(text));
  if (o.arrow) {
    const s = svg('svg', { class: 'bp-arrow', viewBox: '0 -12 60 24', 'aria-hidden': 'true' });
    s.appendChild(strokePath(arrow(52, `${o.key ?? text}-arrow`, 0.16), o.color ?? INK, 2.4));
    c.appendChild(s);
  }
  markLater(c, 'choice', o.key ?? text, o.color ?? GRAPHITE);
  (c as HTMLElement & { bpActivate?: () => void }).bpActivate = () => {
    if (!c.classList.contains('is-disabled')) onActivate();
  };
  c.addEventListener('click', (e) => {
    e.stopPropagation();
    (c as HTMLElement & { bpActivate?: () => void }).bpActivate?.();
  });
  return c;
}

/** Activate an element made by choice() (or any element with an activator), e.g. on Enter. */
export function activate(e: Element | null): boolean {
  const f = (e as (Element & { bpActivate?: () => void }) | null)?.bpActivate;
  if (!f) return false;
  f();
  return true;
}

// ------------------------------------------------------------------ washes and doodles

/** A watercolour wash behind its parent (position: relative), inset by the given CSS insets. */
export function wash(color: string, key: string, inset: string): HTMLElement {
  const w = el('div', 'bp-wash');
  w.style.inset = inset;
  w.dataset.bpWash = key;
  w.dataset.bpColor = color;
  return w;
}

export function dashSvg(key: string, color = GRAPHITE): SVGElement {
  const s = svg('svg', { viewBox: '0 -5 20 10', 'aria-hidden': 'true' });
  s.appendChild(strokePath(dash(18, key), color, 1.6));
  return s;
}

export function starSvg(key: string, color = RED, size = 18): SVGElement {
  const s = svg('svg', { viewBox: `${-size} ${-size} ${size * 2} ${size * 2}`, width: size, height: size, 'aria-hidden': 'true' });
  s.setAttribute('style', 'overflow:visible;vertical-align:-.1em');
  s.appendChild(strokePath(star(size * 0.8, key), color, 1.6));
  return s;
}

export function tickSvg(key: string, color = GRAPHITE): SVGElement {
  const s = svg('svg', { viewBox: '-12 -16 26 20', width: 20, height: 16, 'aria-hidden': 'true' });
  s.setAttribute('style', 'overflow:visible;flex:0 0 auto');
  s.appendChild(strokePath(tick(14, key), color, 1.7));
  return s;
}

export function arrowSvg(key: string, dir: 1 | -1, color = GRAPHITE, len = 46): SVGElement {
  const s = svg('svg', { viewBox: `-4 -12 ${len + 8} 24`, 'aria-hidden': 'true' });
  const g = svg('g', dir === -1 ? { transform: `translate(${len} 0) scale(-1 1)` } : {});
  g.appendChild(strokePath(arrow(len, key, 0.18), color, 2));
  s.appendChild(g);
  return s;
}

/** A pressed feather, drawn: a curved shaft and two vanes of barbs, washed in a muted colour. */
export function featherSvg(key: string, w: number, h: number, tint = 'rgba(126, 112, 92, 0.30)'): SVGElement {
  const r = rng(`feather:${key}`);
  const s = svg('svg', { viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' });
  const shaft: Array<[number, number]> = [];
  const n = 12;
  const bend = w * (0.08 + r() * 0.05);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    shaft.push([w * 0.5 + Math.sin(t * Math.PI * 0.9) * bend - bend * 0.4, h * 0.97 - t * h * 0.94]);
  }
  // vane outline for the wash
  const left: Array<[number, number]> = [];
  const right: Array<[number, number]> = [];
  for (let i = 2; i <= n; i++) {
    const t = i / n;
    const [x, y] = shaft[i]!;
    const width = Math.max(0, Math.sin(Math.max(0, Math.min(1, (t - 0.12) / 0.88)) * Math.PI)) ** 0.7 * w * 0.3 * (t < 0.95 ? 1 : 0.6);
    left.push([x - width * (1 + signed(r) * 0.05), y + width * 0.35]);
    right.push([x + width * 0.8 * (1 + signed(r) * 0.05), y + width * 0.3]);
  }
  s.appendChild(svg('path', { d: smooth([shaft[2]!, ...left, shaft[n]!, ...right.reverse()], true), fill: tint, filter: 'url(#bp-wash)' }));
  let barbs = '';
  for (let i = 2; i < n * 3; i++) {
    const t = i / (n * 3);
    const yi = Math.min(n, Math.floor(t * n));
    const [x, y] = shaft[yi]!;
    const width = Math.max(0, Math.sin(Math.max(0, Math.min(1, (t - 0.12) / 0.88)) * Math.PI)) ** 0.7 * w * 0.3;
    if (!(width >= 2)) continue;
    const gapL = r() < 0.08 ? 0.5 : 1;
    barbs += ` M${x.toFixed(1)} ${y.toFixed(1)} Q${(x - width * 0.5).toFixed(1)} ${(y - width * 0.05).toFixed(1)} ${(x - width * gapL).toFixed(1)} ${(y + width * 0.33).toFixed(1)}`;
    barbs += ` M${x.toFixed(1)} ${y.toFixed(1)} Q${(x + width * 0.4).toFixed(1)} ${(y - width * 0.05).toFixed(1)} ${(x + width * 0.8).toFixed(1)} ${(y + width * 0.28).toFixed(1)}`;
  }
  s.appendChild(svg('path', { d: barbs, fill: 'none', stroke: 'rgba(70,62,52,0.45)', 'stroke-width': 0.7, 'stroke-linecap': 'round', filter: 'url(#bp-pencil-soft)' }));
  s.appendChild(svg('path', { d: smooth(shaft), fill: 'none', stroke: 'rgba(58,50,42,0.85)', 'stroke-width': 1.5, 'stroke-linecap': 'round', filter: 'url(#bp-pencil)' }));
  return s;
}

/** A faint coffee ring, the mug set down on the page: a pale stain with a darker dried rim, broken in one place. */
export function ringSvg(key: string, d: number): SVGElement {
  const r = rng(`ring:${key}`);
  const s = svg('svg', { viewBox: `0 0 ${d} ${d}`, 'aria-hidden': 'true' });
  const c = d / 2;
  const R = d * 0.42;
  const wob: number[] = [];
  for (let i = 0; i < 24; i++) wob.push(signed(r) * 0.012);
  const ring = (rad: number, from: number, span: number, n: number): Array<[number, number]> => {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= n; i++) {
      const a = from + (i / n) * span;
      const k = 1 + wob[Math.abs(Math.round((a / (Math.PI * 2)) * 24)) % 24]!;
      pts.push([c + Math.cos(a) * rad * k, c + Math.sin(a) * rad * k]);
    }
    return pts;
  };
  // the stain: a band, heavier on one side where the mug sat longer
  const gap = r() * Math.PI * 2;
  const span = Math.PI * 2 - 0.5 - r() * 0.4;
  s.appendChild(svg('path', { d: smooth(ring(R, gap, span, 22)), fill: 'none', stroke: 'rgba(170, 120, 66, 0.16)', 'stroke-width': d * 0.05, 'stroke-linecap': 'round', filter: 'url(#bp-pencil-soft)' }));
  s.appendChild(svg('path', { d: smooth(ring(R + d * 0.022, gap + 0.1, span - 0.25, 22)), fill: 'none', stroke: 'rgba(132, 86, 44, 0.32)', 'stroke-width': 1.1, 'stroke-linecap': 'round', filter: 'url(#bp-pencil-soft)' }));
  s.appendChild(svg('path', { d: smooth(ring(R - d * 0.02, gap + 1.2, 2.2, 10)), fill: 'none', stroke: 'rgba(132, 86, 44, 0.18)', 'stroke-width': 0.9, 'stroke-linecap': 'round' }));
  return s;
}

/** A page-turn word in a bottom corner of a page, with a drawn arrow pointing the way. */
export function turnLink(label: string, dir: 1 | -1, key: string, onActivate: () => void): HTMLElement {
  const t = el('div', 'bp-turn');
  t.dataset.side = dir === 1 ? 'right' : 'left';
  t.tabIndex = 0;
  t.setAttribute('role', 'button');
  t.style[dir === 1 ? 'right' : 'left'] = 'calc(var(--s) * 18px)';
  if (dir === 1) t.append(document.createTextNode(label), arrowSvg(key, 1));
  else t.append(arrowSvg(key, -1), document.createTextNode(label));
  (t as HTMLElement & { bpActivate?: () => void }).bpActivate = onActivate;
  t.addEventListener('click', (e) => {
    e.stopPropagation();
    onActivate();
  });
  return t;
}

/** A tube feeder on its hook, drawn in pencil with a little wash: the yard's first fixture. */
export function feederSvg(key: string): SVGElement {
  const r = rng(`feeder:${key}`);
  const W = 120;
  const H = 230;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' });
  const j = (n: number, a = 1): number => n + signed(r) * a;
  const line = (pts: Array<[number, number]>, a = 0.8): string => smooth(pts.map(([x, y]) => [j(x, a), j(y, a)] as [number, number]));
  const seg = (x0: number, y0: number, x1: number, y1: number, n = 4, a = 0.7): string => {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
    return line(pts, a);
  };
  const pencil = (d: string, w = 1.3, a = 0.85): SVGElement =>
    svg('path', { d, fill: 'none', stroke: `rgba(52,46,40,${a})`, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#bp-pencil)' });
  const washed = (d: string, fill: string): SVGElement => svg('path', { d, fill, filter: 'url(#bp-wash-fine)' });
  const L = 38;
  const R = 82;
  const top = 58;
  const bot = 182;
  // washes first: the tube's glass, the seed, the green cap and tray
  s.appendChild(washed(`M${L} ${top} L${R} ${top} L${R} ${bot} L${L} ${bot} Z`, 'rgba(150,176,186,0.20)'));
  s.appendChild(washed(`M${L + 1} 98 C${L + 12} 94 ${R - 14} 101 ${R - 1} 96 L${R - 1} ${bot} L${L + 1} ${bot} Z`, 'rgba(206,164,92,0.42)'));
  s.appendChild(washed(`M${L - 9} ${top} C${L - 4} 40 ${R + 4} 40 ${R + 9} ${top} Z`, 'rgba(118,146,110,0.55)'));
  s.appendChild(washed(`M${L - 7} ${bot} L${R + 7} ${bot} L${R + 4} ${bot + 12} L${L - 4} ${bot + 12} Z`, 'rgba(118,146,110,0.5)'));
  // hanger and hook
  s.appendChild(pencil(line([[60, 42], [60, 30], [60.5, 18], [61, 10], [64, 5], [69, 5], [71, 9]], 0.3), 1.3));
  // cap
  s.appendChild(pencil(line([[L - 9, top], [L, 47], [60, 41], [R, 47], [R + 9, top]], 0.6), 1.5));
  s.appendChild(pencil(seg(L - 9, top, R + 9, top, 5), 1.4));
  // the tube's sides and a highlight down the glass
  s.appendChild(pencil(seg(L, top, L, bot, 6), 1.5));
  s.appendChild(pencil(seg(R, top, R, bot, 6), 1.5));
  s.appendChild(pencil(seg(L + 7, top + 10, L + 7, top + 70, 3, 0.4), 1, 0.25));
  // seed level, and seed inside
  s.appendChild(pencil(line([[L, 98], [L + 12, 95], [R - 14, 100], [R, 96]], 0.5), 1, 0.6));
  let seeds = '';
  for (let k = 0; k < 70; k++) {
    const x = L + 4 + r() * (R - L - 8);
    const y = 103 + r() * (bot - 108);
    const a = r() * Math.PI;
    seeds += ` M${(x - Math.cos(a) * 1.2).toFixed(1)} ${(y - Math.sin(a) * 1.2).toFixed(1)} L${(x + Math.cos(a) * 1.2).toFixed(1)} ${(y + Math.sin(a) * 1.2).toFixed(1)}`;
  }
  s.appendChild(svg('path', { d: seeds, fill: 'none', stroke: 'rgba(110,80,40,0.55)', 'stroke-width': 1.6, 'stroke-linecap': 'round' }));
  // ports and perches
  for (const [y, side] of [[124, -1], [160, 1]] as Array<[number, number]>) {
    const x = side === -1 ? L : R;
    s.appendChild(pencil(`M${x} ${y - 5} C${x + side * 6} ${y - 6} ${x + side * 6} ${y + 5} ${x} ${y + 5}`, 1.2));
    s.appendChild(pencil(seg(x, y + 9, x + side * 22, y + 10, 3, 0.4), 1.6));
    s.appendChild(pencil(seg(x, y + 9, x - side * 6, y + 9, 1, 0.3), 1.2, 0.5));
  }
  // tray
  s.appendChild(pencil(seg(L - 7, bot, R + 7, bot, 5), 1.5));
  s.appendChild(pencil(line([[L - 7, bot], [L - 4, bot + 12], [R + 4, bot + 12], [R + 7, bot]], 0.5), 1.4));
  // shading: hatching down the right of the tube
  let hatch = '';
  for (let y = top + 6; y < bot - 4; y += 6) {
    const x0 = R - 11 + signed(r) * 1.5;
    hatch += ` M${x0.toFixed(1)} ${(y + 5).toFixed(1)} L${(R - 2).toFixed(1)} ${(y - 1 + signed(r)).toFixed(1)}`;
  }
  s.appendChild(svg('path', { d: hatch, fill: 'none', stroke: 'rgba(52,46,40,0.35)', 'stroke-width': 0.8, 'stroke-linecap': 'round', filter: 'url(#bp-pencil-soft)' }));
  // a few spilled seeds under it
  let spill = '';
  for (let k = 0; k < 9; k++) {
    const x = 36 + r() * 50;
    const y = 214 + r() * 10;
    spill += ` M${x.toFixed(1)} ${y.toFixed(1)} l${(1 + r()).toFixed(1)} ${(signed(r) * 1.2).toFixed(1)}`;
  }
  s.appendChild(svg('path', { d: spill, fill: 'none', stroke: 'rgba(110,80,40,0.5)', 'stroke-width': 1.5, 'stroke-linecap': 'round' }));
  return s;
}
