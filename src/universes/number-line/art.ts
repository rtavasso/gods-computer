// Number Line's printed matter, drawn in code: the paper's grain, the
// setlist ruler (the twelve songs as marks on a number line), each song's
// score strip (every note of its chart along its length), the star ruler,
// the timing histogram as a number line of milliseconds, and the
// calibration ledger. Everything is SVG or canvas, in ink and one red.
import type { Chart } from './chart.sim.ts';
import { glyphPath } from './glyphs.ts';
import type { Song } from './song.sim.ts';

export const PAPER = '#f2eee4';
export const INK = '#121212';
export const RED = '#e4002b';
/** Red for small text and for fills under paper-coloured text: 5.2:1 on paper (RED is 4.2:1, fine for big numerals and marks). */
export const RED_TEXT = '#c8001f';
export const GREY = '#8a857a';

const f = (n: number) => (Math.round(n * 10) / 10).toString();

/** A deterministic hash of two integers to 0..1. */
function hash2(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A tile of paper grain as a data URL: fine speckle and a few longer fibres,
 * in ink at a few percent. The same tile every time, so screenshots match.
 * Empty where there's no canvas to draw it on.
 */
export function paperGrain(size = 180): string {
  try {
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const c = cv.getContext('2d');
    if (!c || typeof c.createImageData !== 'function') return '';
    const img = c.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = hash2(x, y);
        const i = (y * size + x) * 4;
        // Ink speckle, mostly faint, now and then a darker fleck.
        const a = v > 0.9985 ? 70 : v > 0.55 ? (v - 0.55) * 34 : 0;
        d[i] = 18;
        d[i + 1] = 18;
        d[i + 2] = 18;
        d[i + 3] = a;
      }
    }
    c.putImageData(img, 0, 0);
    // Fibres: short faint curves, wrapped at the edges so the tile repeats cleanly.
    c.strokeStyle = 'rgba(18,18,18,0.045)';
    c.lineWidth = 0.7;
    for (let k = 0; k < 26; k++) {
      const x = hash2(k, 101) * size;
      const y = hash2(k, 202) * size;
      const a = hash2(k, 303) * Math.PI;
      const len = 6 + hash2(k, 404) * 16;
      for (const [dx, dy] of [
        [0, 0],
        [-size, 0],
        [0, -size],
        [-size, -size],
      ] as const) {
        c.beginPath();
        c.moveTo(x + dx, y + dy);
        c.quadraticCurveTo(x + dx + Math.cos(a) * len * 0.5 + 2, y + dy + Math.sin(a) * len * 0.5 - 2, x + dx + Math.cos(a) * len, y + dy + Math.sin(a) * len);
        c.stroke();
      }
    }
    return cv.toDataURL('image/png');
  } catch {
    return '';
  }
}

/** Numerals as a path inside an SVG, cap height `size` units, baseline at y. */
function svgNum(text: string, x: number, y: number, size: number, opts: { anchor?: 'start' | 'middle' | 'end'; weight?: number; color?: string } = {}): string {
  const { d, blocks, width } = glyphPath(text);
  const k = size / 100;
  const w = width * k;
  const ox = opts.anchor === 'middle' ? x - w / 2 : opts.anchor === 'end' ? x - w : x;
  const col = opts.color ?? 'currentColor';
  const t = `translate(${f(ox)} ${f(y - size)}) scale(${k})`;
  return (
    (d ? `<path transform="${t}" d="${d}" fill="none" stroke="${col}" stroke-width="${opts.weight ?? 17}" stroke-miterlimit="2.2"/>` : '') +
    (blocks ? `<path transform="${t}" d="${blocks}" fill="${col}"/>` : '')
  );
}

/** The back arrow: a short rule with the number line's own arrowhead, pointing home. */
export function backArrow(): string {
  return '<svg viewBox="0 0 26 10" aria-hidden="true"><path d="M4 5H26" stroke="currentColor" stroke-width="3"/><path d="M0 5L8 0V10Z" fill="currentColor"/></svg>';
}

export interface RulerMark {
  /** Open to play. */
  open: boolean;
  /** Cleared at least once. */
  cleared: boolean;
  /** Played, not cleared. */
  tried: boolean;
  /** Best grade S. */
  s: boolean;
}

/**
 * The setlist as a number line: 0 at the left, a tick for each song, longer
 * ticks between bands. A cleared song is a solid note on its tick (red for
 * an S), one tried and not cleared an open ring; the line is dashed where the
 * bands are still shut, and the song under the cursor has a pointer over it.
 */
export function setlistRuler(marks: readonly RulerMark[], perBand: number, cursor: number): string {
  const x0 = 26;
  const step = 48;
  const y = 60;
  const end = x0 + (marks.length + 0.6) * step;
  const vw = end + 22;
  const parts: string[] = [];
  let lastOpen = 0;
  marks.forEach((m, i) => {
    if (m.open) lastOpen = i + 1;
  });
  const openEnd = x0 + (lastOpen + 0.5) * step;
  parts.push(`<rect x="${x0 - 14}" y="${y - 3}" width="${f(openEnd - x0 + 14)}" height="6"/>`);
  if (openEnd < end) parts.push(`<path d="M${f(openEnd + 4)} ${y}H${f(end)}" stroke="currentColor" stroke-width="4" stroke-dasharray="9 7"/>`);
  parts.push(`<path d="M${f(end + 16)} ${y}L${f(end + 2)} ${y - 8}V${y + 8}Z"/>`);
  // Zero.
  parts.push(`<rect x="${x0 - 3.5}" y="${y - 30}" width="7" height="60"/>`);
  parts.push(svgNum('0', x0, y + 52, 18, { anchor: 'middle', weight: 19 }));
  marks.forEach((m, i) => {
    const x = x0 + (i + 1) * step;
    const bandEdge = (i + 1) % perBand === 0 && i + 1 < marks.length;
    parts.push(`<rect x="${f(x - 1.5)}" y="${y - 10}" width="3" height="20" ${m.open ? '' : `fill="${GREY}"`}/>`);
    if (bandEdge) parts.push(`<rect x="${f(x + step / 2 - 1)}" y="${y - 22}" width="2" height="44" ${lastOpen > i + 1 ? '' : `fill="${GREY}"`}/>`);
    parts.push(svgNum(String(i + 1), x, y + 50, 16, { anchor: 'middle', weight: 15, color: m.open ? 'currentColor' : GREY }));
    if (m.cleared) parts.push(`<circle cx="${x}" cy="${y - 26}" r="8" ${m.s ? `fill="${RED}"` : ''}/>`);
    else if (m.tried) parts.push(`<circle cx="${x}" cy="${y - 26}" r="6.5" fill="none" stroke="currentColor" stroke-width="3"/>`);
    if (i === cursor) parts.push(`<path d="M${x - 8} ${y - 52}H${x + 8}L${x} ${y - 40}Z" fill="${RED}"/>`);
  });
  return `<svg class="nl-ruler" viewBox="0 0 ${f(vw)} 126" fill="currentColor" aria-hidden="true">${parts.join('')}</svg>`;
}

/**
 * A song's score strip: its whole length left to right, a tick for every
 * note, a bar under each hold, short grey ticks for ghost notes, and a mark
 * where each section starts. Dense passages read as solid black.
 */
export function scoreStrip(chart: Chart, song: Song): string {
  const len = Math.max(1, song.length);
  const sx = 1000 / len;
  let ticks = '';
  let ghosts = '';
  let holds = '';
  for (const n of chart.notes) {
    const x = f(n.t * sx);
    if (n.src === 'ghost') {
      ghosts += `M${x} 5v5`;
      continue;
    }
    ticks += `M${x} 1v9`;
    if (n.hold) holds += `M${x} 8H${f(n.end * sx)}V10.6H${x}Z`;
  }
  const barSec = song.stepSec * 16;
  let sections = '';
  for (const s of song.sections) sections += `M${f(s.bar * barSec * sx)} 0v12`;
  return (
    `<svg class="nl-fp" viewBox="0 0 1000 12" preserveAspectRatio="none" aria-hidden="true">` +
    `<path d="M0 10.6H1000" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke"/>` +
    `<path d="${sections}" stroke="currentColor" stroke-width="2" opacity=".55" vector-effect="non-scaling-stroke"/>` +
    (ghosts ? `<path d="${ghosts}" stroke="${GREY}" stroke-width="1" vector-effect="non-scaling-stroke"/>` : '') +
    `<path d="${ticks}" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke"/>` +
    (holds ? `<path d="${holds}" fill="currentColor"/>` : '') +
    '</svg>'
  );
}

/** A star rating as a row of five cells, filled up to the rating. */
export function starSticks(stars: number, max = 5): string {
  const cell = 9;
  const gap = 2.5;
  let out = '';
  for (let k = 0; k < max; k++) {
    const x = k * (cell + gap);
    const fill = Math.max(0, Math.min(1, stars - k));
    out += `<rect x="${f(x + 0.5)}" y="0.5" width="${cell - 1}" height="${cell - 1}" fill="none" stroke="currentColor" stroke-width="1"/>`;
    if (fill > 0) out += `<rect x="${f(x)}" y="0" width="${f(fill * cell)}" height="${cell}"/>`;
  }
  const w = max * cell + (max - 1) * gap;
  return `<svg class="nl-sticks" viewBox="0 0 ${f(w)} ${cell}" fill="currentColor" aria-hidden="true">${out}</svg>`;
}

/** A five-pointed star, for after a rating. */
export function starMark(size: number): string {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 === 0 ? 50 : 21;
    const a = (k * Math.PI) / 5 - Math.PI / 2;
    pts.push(`${f(50 + r * Math.cos(a))},${f(52 + r * Math.sin(a))}`);
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><polygon points="${pts.join(' ')}" fill="currentColor"/></svg>`;
}

/**
 * The timing histogram as a number line of milliseconds: bars over a ruler
 * from early to late, 0 heavy in the middle, ticks every 10 ms, the Perfect
 * bins in red and a pointer at the mean.
 */
export function histogramLine(hist: readonly number[], windowMs: number, perfectMs: number, meanMs: number): string {
  const bins = hist.length;
  const vw = 600;
  const pad = 20;
  const span = vw - 2 * pad;
  const base = 92;
  const max = Math.max(1, ...hist);
  const xOf = (ms: number) => pad + ((ms + windowMs) / (2 * windowMs)) * span;
  const parts: string[] = [];
  const bw = span / bins;
  hist.forEach((n, i) => {
    if (n <= 0) return;
    const h = (n / max) * 70;
    const mid = -windowMs + (i + 0.5) * ((2 * windowMs) / bins);
    const perfect = Math.abs(mid) <= perfectMs;
    parts.push(`<rect x="${f(pad + i * bw + 1)}" y="${f(base - h)}" width="${f(bw - 2)}" height="${f(h)}" ${perfect ? `fill="${RED}"` : ''}/>`);
  });
  parts.push(`<rect x="${pad - 6}" y="${base}" width="${span + 12}" height="4"/>`);
  for (let ms = -Math.floor(windowMs / 10) * 10; ms <= windowMs; ms += 10) {
    const big = ms % 50 === 0;
    parts.push(`<rect x="${f(xOf(ms) - (ms === 0 ? 2.5 : 0.75))}" y="${base}" width="${ms === 0 ? 5 : 1.5}" height="${ms === 0 ? 22 : big ? 13 : 8}"/>`);
    if (big) parts.push(svgNum(ms === 0 ? '0' : `${ms > 0 ? '+' : '-'}${Math.abs(ms)}`, xOf(ms), base + 36, 13, { anchor: 'middle', weight: 15 }));
  }
  const mx = xOf(Math.max(-windowMs, Math.min(windowMs, meanMs)));
  parts.push(`<path d="M${f(mx - 7)} ${base - 82}H${f(mx + 7)}L${f(mx)} ${base - 72}Z"/>`);
  return `<svg viewBox="0 0 ${vw} ${base + 42}" fill="currentColor" role="img" aria-label="Timing of every hit, early to late">${parts.join('')}</svg>`;
}

/**
 * The calibration ledger: a ruler of ±150 ms, each tap a tick at its error
 * (stacked so repeats show), and the median as a heavy pointer.
 */
export function calibrationLedger(taps: readonly number[], median: number | null): string {
  const lim = 150;
  const vw = 640;
  const pad = 24;
  const span = vw - 2 * pad;
  const base = 70;
  const xOf = (ms: number) => pad + ((Math.max(-lim, Math.min(lim, ms)) + lim) / (2 * lim)) * span;
  const parts: string[] = [];
  parts.push(`<rect x="${pad - 6}" y="${base}" width="${span + 12}" height="5"/>`);
  for (let ms = -lim; ms <= lim; ms += 25) {
    const big = ms % 50 === 0;
    parts.push(`<rect x="${f(xOf(ms) - (ms === 0 ? 3 : 1))}" y="${base}" width="${ms === 0 ? 6 : 2}" height="${ms === 0 ? 24 : big ? 14 : 8}"/>`);
    if (big) parts.push(svgNum(ms === 0 ? '0' : `${ms > 0 ? '+' : '-'}${Math.abs(ms)}`, xOf(ms), base + 44, 14, { anchor: 'middle', weight: 15 }));
  }
  taps.forEach((ms, i) => {
    const row = i % 4;
    parts.push(`<rect x="${f(xOf(ms) - 1.5)}" y="${base - 12 - row * 12}" width="3" height="10" opacity="${0.45 + 0.55 * ((i + 1) / Math.max(1, taps.length))}"/>`);
  });
  if (median !== null) {
    const mx = xOf(median);
    parts.push(`<path d="M${f(mx - 9)} ${base - 66}H${f(mx + 9)}L${f(mx)} ${base - 54}Z" fill="${RED}"/>`);
  }
  return `<svg class="nl-ledger" viewBox="0 0 ${vw} ${base + 50}" fill="currentColor" aria-hidden="true">${parts.join('')}</svg>`;
}

/** The colour bar and registration mark printers leave at the foot of a sheet. */
export function pressMarks(): string {
  const reg = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M8 0V16M0 8H16" stroke="currentColor" stroke-width="1"/></svg>';
  const sw = (c: string) => `<i style="background:${c}"></i>`;
  return `<div class="nl-press" aria-hidden="true">${reg}${sw(INK)}${sw('rgba(18,18,18,.6)')}${sw('rgba(18,18,18,.3)')}${sw(RED)}${reg}</div>`;
}

/** A line of capitals set up a page's spine (reading bottom to top), `size` px of cap height. Decorative: hidden from screen readers. */
export function spineText(text: string, size: number, weight = 15): string {
  const { d, blocks, width } = glyphPath(text.toUpperCase());
  const k = size / 100;
  const pad = 2;
  const w = 100 + 2 * pad;
  const h = width + 2 * pad;
  return (
    `<svg class="nl-spine" width="${f(w * k)}" height="${f(h * k)}" viewBox="${-pad} ${-pad} ${f(w)} ${f(h)}" aria-hidden="true">` +
    `<g transform="rotate(-90) translate(${f(-width)} 0)">` +
    (d ? `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${weight}" stroke-linecap="butt" stroke-linejoin="miter" stroke-miterlimit="2.2"/>` : '') +
    (blocks ? `<path d="${blocks}" fill="currentColor"/>` : '') +
    '</g></svg>'
  );
}
