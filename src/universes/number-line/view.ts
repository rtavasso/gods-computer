// Number Line renderer. Swiss print: warm paper, black ink, one red for a
// Perfect and an S. The play screen is a canvas: one thick number line with
// fixed integer ticks, 0 at the left. Notes ride in from the right as bold
// numerals counting down the beats left, and land on 0 with the music. The
// setlist, results, pause, calibration and crash screens are plain DOM over
// it. It draws its own pause button and menu (ownsPause), so Escape is its own.
//
// Timing (D-023): the simulation steps at 100 Hz and its run clock is the
// judge. The view draws and stamps presses between steps with
// api.sinceTick(). Music is scheduled on the page's audio clock, anchored to
// the run clock (scheduler.ts), and heard `lag` later: the device's output
// latency plus this device's calibration. The simulation judges presses at
// heard time, so the view draws notes at heard time too: a note reaches 0
// exactly when its sound reaches the player.
import type { UniverseView, ViewApi } from '../view.ts';
import { Synth, busOf } from './audio.ts';
import { HIST_BINS, multiplier, noteTime, runLength, SPEED_STABLE, accuracy, type Run, type Result } from './play.sim.ts';
import { CAL_BPM, CAL_LEAD_BEATS, SongScheduler, calibrationError, frame as audioFrame } from './scheduler.ts';
import { BANDS, CLEARS_TO_OPEN, TRACKS_PER_BAND, TRACK_COUNT, chartFor, starsUnder, titles, track } from './setlist.sim.ts';
import { CAL_MIN_TAPS, CAL_TAPS, bandOpen, calibratedOffset, clearedIn, complexityOf, idleRate, rulesFrom, type NLState } from './sim.ts';
import type { SongEvent } from './song.sim.ts';
import type { Chart } from './chart.sim.ts';

const PAPER = '#f2eee4';
const INK = '#121212';
const RED = '#e4002b';
const GREY = '#8a857a';
const FAINT = 'rgba(18,18,18,0.12)';
const SANS = '"Helvetica Neue", Helvetica, Arial, "Nimbus Sans", "Liberation Sans", system-ui, sans-serif';

/** Keys a pointer can be (keyboard keys use 0..39). */
const POINTER_KEYS = 24;
/** The audio offset a device may carry, ms. */
const OFFSET_LIMIT = 300;
/** Seconds a judgement word stays up. */
const WORD_S = 0.55;

const CSS = `
.nl { position:relative; height:100%; min-height:0; overflow:hidden; background:${PAPER}; color:${INK};
  font-family:${SANS}; font-variant-numeric: tabular-nums; -webkit-font-smoothing: antialiased; }
.nl-canvas { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none; user-select:none; -webkit-user-select:none; }
.nl-screen { position:absolute; inset:0; overflow-y:auto; background:${PAPER}; padding:0 16px 32px; }
.nl-screen[hidden], .nl-pause[hidden], .nl-pausebtn[hidden] { display:none; }
.nl button { font:inherit; color:inherit; cursor:pointer; touch-action:manipulation; }
.nl button:focus-visible { outline:3px solid ${INK}; outline-offset:2px; }
.nl kbd { font: 600 11px ${SANS}; border:1px solid currentColor; border-radius:3px; padding:0 4px; margin-left:6px; opacity:.7; }
.nl-wrap { max-width:760px; margin:0 auto; }
.nl-head { padding:8px 0 0; }
.nl-back { appearance:none; background:none; border:none; padding:10px 0; min-height:44px; font-size:13px; font-weight:700; letter-spacing:.04em; }
.nl-back::before { content:"← "; }
.nl-head h1 { margin:0; font-size:40px; line-height:1; font-weight:800; letter-spacing:-.02em; }
.nl-head p { margin:6px 0 0; font-size:14px; color:#4a473f; }
.nl-bar { display:flex; flex-wrap:wrap; align-items:center; gap:6px 14px; margin:16px 0 0; padding:8px 0; border-top:2px solid ${INK}; border-bottom:1px solid ${INK};
  font-size:13px; }
.nl-bar b { font-weight:700; }
.nl-bar .nl-warn { color:${RED}; font-weight:700; }
.nl-link { appearance:none; background:none; border:none; padding:6px 0; text-decoration:underline; text-underline-offset:3px; font-weight:700; }
.nl-msg { margin:10px 0 0; font-size:14px; font-weight:700; }
.nl-band { margin-top:22px; }
.nl-band h2 { display:flex; align-items:baseline; gap:10px; margin:0 0 6px; font-size:13px; letter-spacing:.14em; text-transform:uppercase; font-weight:800; }
.nl-band h2 em { font-style:normal; letter-spacing:0; text-transform:none; font-weight:400; color:#4a473f; }
.nl-band ol { list-style:none; margin:0; padding:0; border-top:1px solid ${INK}; }
.nl-row { display:grid; grid-template-columns: minmax(0,1fr) auto; border-bottom:1px solid ${INK}; }
.nl-play { appearance:none; background:none; border:none; text-align:left; padding:10px 8px 10px 0; min-height:56px;
  display:grid; grid-template-columns: 2.2em minmax(0,1fr) 3.6em 1.4em; align-items:center; gap:0 10px; }
.nl-play:hover .nl-title { text-decoration:underline; text-underline-offset:3px; }
.nl-num { font-size:13px; font-weight:700; color:#4a473f; }
.nl-title { font-size:18px; font-weight:700; line-height:1.15; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.nl-note { display:block; font-size:12px; font-weight:400; color:#4a473f; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nl-stars { font-size:15px; font-weight:700; text-align:right; }
.nl-grade { font-size:20px; font-weight:800; text-align:center; }
.nl-grade.s { color:${RED}; }
.nl-prac { appearance:none; background:none; border:none; border-left:1px solid ${FAINT}; padding:0 4px 0 12px; font-size:12px; font-weight:700; min-width:64px; }
.nl-row.cur { background: rgba(18,18,18,.05); }
.nl-row.cur .nl-num { color:${INK}; }
.nl-row.locked .nl-play, .nl-row.locked .nl-prac { cursor:default; color:${GREY}; }
.nl-row.locked .nl-title { font-weight:400; }
.nl-foot { margin-top:22px; font-size:13px; color:#4a473f; line-height:1.5; }
.nl-res .nl-wrap, .nl-cal .nl-wrap, .nl-crash .nl-wrap { padding-top:56px; }
.nl-kicker { margin:0; font-size:13px; letter-spacing:.14em; text-transform:uppercase; font-weight:800; }
.nl-kicker.bad { color:${RED}; }
.nl-big { font-size:132px; line-height:.86; font-weight:800; letter-spacing:-.04em; margin:14px 0 10px; }
.nl-big.s { color:${RED}; }
.nl-big.small { font-size:64px; line-height:1; }
.nl-sub2 { margin:0 0 18px; font-size:15px; }
.nl-figs { display:grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap:0; margin:0; border-top:2px solid ${INK}; }
.nl-figs div { padding:10px 10px 10px 0; border-bottom:1px solid ${INK}; }
.nl-figs dt { font-size:11px; letter-spacing:.12em; text-transform:uppercase; font-weight:700; }
.nl-figs dd { margin:4px 0 0; font-size:24px; font-weight:800; }
.nl-counts { display:flex; flex-wrap:wrap; gap:4px 18px; list-style:none; margin:12px 0 0; padding:0; font-size:14px; }
.nl-counts b { font-weight:800; }
.nl-counts .p b { color:${RED}; }
.nl-hist { margin:18px 0 0; }
.nl-hist svg { display:block; width:100%; height:72px; }
.nl-hist figcaption { display:flex; justify-content:space-between; font-size:12px; margin-top:4px; color:#4a473f; }
.nl-hist figcaption b { color:${INK}; font-size:14px; }
.nl-actions { display:flex; flex-wrap:wrap; gap:10px; margin-top:22px; }
.nl-btn { appearance:none; border:2px solid ${INK}; background:${INK}; color:${PAPER} !important; font-weight:800; font-size:16px; padding:0 18px; min-height:48px; border-radius:0; }
.nl-btn.alt { background:transparent; color:${INK} !important; }
.nl-btn:disabled { opacity:.4; cursor:default; }
.nl-pause { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; background:rgba(242,238,228,.94); padding:16px; }
.nl-pause .nl-panel { max-width:420px; width:100%; }
.nl-pause h2 { margin:0 0 4px; font-size:44px; font-weight:800; letter-spacing:-.02em; }
.nl-pause p { margin:0 0 14px; font-size:14px; color:#4a473f; }
.nl-pause .nl-actions { flex-direction:column; align-items:stretch; }
.nl-pausebtn { position:absolute; top:6px; right:8px; width:44px; height:44px; appearance:none; border:none; background:none; padding:0; }
.nl-pausebtn::before, .nl-pausebtn::after { content:""; position:absolute; top:13px; width:5px; height:18px; background:${INK}; }
.nl-pausebtn::before { left:15px; } .nl-pausebtn::after { right:15px; }
.nl-cells { display:grid; grid-template-columns: repeat(8, minmax(0,1fr)); gap:4px; margin:18px 0 10px; }
.nl-cells i { display:block; height:28px; border:1px solid ${INK}; position:relative; }
.nl-cells i.on { background:${INK}; }
.nl-cal p { font-size:15px; line-height:1.45; margin:0 0 8px; }
.nl-mono { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size:18px; font-weight:700; color:${RED}; margin:0 0 10px; }
@media (max-width: 520px) {
  .nl-head h1 { font-size:32px; }
  .nl-title { font-size:16px; }
  .nl-play { grid-template-columns: 1.9em minmax(0,1fr) 3.3em 1.2em; gap:0 8px; }
  .nl-prac { min-width:56px; padding-left:8px; }
  .nl-big { font-size:104px; }
  .nl-figs dd { font-size:19px; }
}
`;

type Screen = 'setlist' | 'play' | 'results' | 'calibrate' | 'crash';

/** One thing the song scheduler hands to the synth: a song event, or a count-in click. */
interface Cue {
  t: number;
  ev: SongEvent | null;
  accent: boolean;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function pct(x: number): string {
  return `${(Math.floor(x * 1000) / 10).toFixed(1)}%`;
}

function starText(s: number): string {
  return `${s.toFixed(1)}★`;
}

/** A keyboard key's lane: Z and X are 0 and 1, every other key 2..39. */
function keyIndex(code: string): number {
  if (code === 'KeyZ') return 0;
  if (code === 'KeyX') return 1;
  let h = 0;
  for (let i = 0; i < code.length; i++) h = (Math.imul(h, 31) + code.charCodeAt(i)) >>> 0;
  return 2 + (h % 38);
}

function editable(t: EventTarget | null): boolean {
  return t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"], dialog');
}

const WORDS = ['Perfect', 'Great', 'Good', 'Miss', 'Hold', 'Dropped', 'Early'];

export default function createNumberLineView(): UniverseView {
  let api: ViewApi | null = null;
  let root: HTMLDivElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let g: CanvasRenderingContext2D | null = null;
  let raf = 0;
  let resizeObs: ResizeObserver | null = null;
  const cleanups: (() => void)[] = [];
  const el: Record<string, HTMLElement> = {};

  // Screens and what they last showed.
  let screen: Screen | null = null;
  let setlistSig = '';
  let resultShown: Result | null = null;
  let calSig = '';
  let pauseSig = '';
  let cursor = 0;
  let message = '';
  /** Our pause menu is open (the host stops the universe while it is). */
  let menuOpen = false;

  // Star ratings, worked out one per frame (a new setlist composes its songs).
  const stars = new Map<string, number>();

  // Per-run drawing state.
  let runKey = -1;
  let missed = new Uint8Array(0);
  let seenCursor = 0;
  let seenMisses = 0;
  let lastSeen = '';
  let wordAt = -1e9;
  let word = -1;
  let wordErr = 0;
  const rings: { at: number; kind: number }[] = [];
  const pointers = new Map<number, number>();
  let nextPointer = 0;

  // Audio.
  let synth: Synth | null = null;
  let sched: SongScheduler<Cue> | null = null;
  let anchor: number | null = null;
  let cueKey = -1;
  let calStart = -1;
  let calNext = 0;

  const st = (): NLState => api!.slot().state as NLState;
  const rules = () => rulesFrom({ constants: api!.constants(), shared: api!.shared() });

  function backLabel(): string {
    return api!.host === 'solo' ? 'Menu' : "God's Computer";
  }

  function offsetMs(): number {
    const v = Number(api!.settings().offsetMs);
    return Number.isFinite(v) ? Math.max(-OFFSET_LIMIT, Math.min(OFFSET_LIMIT, v)) : 0;
  }

  /** What the player hears behind the audio clock, ms: the device's latency plus this device's calibration. */
  function lagMs(): number {
    return (api!.audio()?.latency() ?? 0) * 1000 + offsetMs();
  }

  function screenOf(s: NLState): Screen {
    if (s.crashed) return 'crash';
    if (s.calib) return 'calibrate';
    if (s.run && !s.run.end) return 'play';
    if (s.result) return 'results';
    return 'setlist';
  }

  function blurFocus(): void {
    const a = document.activeElement;
    if (a instanceof HTMLElement && root?.contains(a)) a.blur();
  }

  function start(trackNo: number, practice: boolean): void {
    const r = api!.dispatch({ type: 'start', track: trackNo, practice, lagMs: lagMs() });
    if (r.ok) {
      blurFocus();
      message = '';
    }
  }

  function retry(): void {
    if (api!.dispatch({ type: 'retry', lagMs: lagMs() }).ok) blurFocus();
  }

  // ------------------------------------------------------------------ setlist

  function starsKey(s: NLState, i: number): string {
    const r = rules();
    return `${s.seed}|${i}|${r.rate}|${r.good}|${r.approach}|${r.gravity}|${r.entropy}`;
  }

  /** Work out at most `budget` missing star ratings (all of them when frozen). */
  function fillStars(budget: number): boolean {
    const s = st();
    let added = false;
    for (let i = 0; i < TRACK_COUNT && budget > 0; i++) {
      const k = starsKey(s, i);
      if (stars.has(k)) continue;
      stars.set(k, starsUnder(s.seed, i, rules()));
      budget--;
      added = true;
    }
    if (stars.size > 240) stars.clear();
    return added;
  }

  function renderSetlist(): void {
    const s = st();
    const r = rules();
    const names = titles(s.seed);
    const sig = JSON.stringify([s.seed, s.records, cursor, message, r, offsetMs(), [...stars.keys()].length, s.version]);
    if (sig === setlistSig) return;
    setlistSig = sig;
    const parts: string[] = [];
    const speed = r.rate;
    const fast = speed > SPEED_STABLE + 1e-9;
    parts.push(`<div class="nl-wrap"><header class="nl-head"><button type="button" class="nl-back" data-act="computer">${backLabel()}</button><h1>Number Line</h1>
      <p>${api!.host === 'solo' ? 'line.c' : 'line.c, version 1'}. Tap, or press any key, as each note reaches 0.</p></header>`);
    const off = offsetMs();
    parts.push(`<div class="nl-bar"><span>speed <b>×${speed.toFixed(2)}</b>${fast ? ' <span class="nl-warn">unstable</span>' : ''}</span>
      <span>window <b>±${r.perfect} ms</b></span><span>preview <b>${r.approach} s</b></span>
      <span>audio <b>${off >= 0 ? '+' : '−'}${Math.abs(Math.round(off))} ms</b></span>
      <button type="button" class="nl-link" data-act="calibrate">Calibrate</button>${off !== 0 ? '<button type="button" class="nl-link" data-act="reset-offset">Reset</button>' : ''}</div>`);
    if (message) parts.push(`<p class="nl-msg" role="status">${esc(message)}</p>`);
    for (let b = 0; b < BANDS; b++) {
      const open = bandOpen(s, b);
      const done = clearedIn(s, b);
      const note = open
        ? b + 1 < BANDS
          ? `${done} of ${TRACKS_PER_BAND} cleared${done < CLEARS_TO_OPEN ? `, ${CLEARS_TO_OPEN} open band ${b + 2}` : ''}`
          : `${done} of ${TRACKS_PER_BAND} cleared`
        : `clear ${CLEARS_TO_OPEN} in band ${b} to open (${clearedIn(s, b - 1)} of ${CLEARS_TO_OPEN})`;
      parts.push(`<section class="nl-band"><h2><span>Band ${b + 1}</span> <em>${note}</em></h2><ol>`);
      for (let i = b * TRACKS_PER_BAND; i < (b + 1) * TRACKS_PER_BAND; i++) {
        const rec = s.records[i]!;
        const k = stars.get(starsKey(s, i));
        const grade = rec.bestGrade ?? '';
        const sub = !open
          ? 'locked'
          : rec.clears > 0
            ? `best ${pct(rec.bestAcc)} · ${rec.bestScore.toLocaleString('en-US')}`
            : rec.attempts > 0
              ? `${rec.attempts} ${rec.attempts === 1 ? 'try' : 'tries'}, not cleared yet`
              : 'not played';
        const cls = ['nl-row', open ? '' : 'locked', i === cursor ? 'cur' : ''].filter(Boolean).join(' ');
        parts.push(`<li class="${cls}"><button type="button" class="nl-play" data-play="${i}" ${open ? '' : 'aria-disabled="true"'}
          aria-label="${open ? 'Play' : 'Locked:'} ${esc(names[i]!)}${k !== undefined ? `, ${k.toFixed(1)} stars` : ''}">
          <span class="nl-num">${String(i + 1).padStart(2, '0')}</span>
          <span class="nl-title">${esc(names[i]!)}<span class="nl-note">${sub}</span></span>
          <span class="nl-stars">${k !== undefined ? starText(k) : '·'}</span>
          <span class="nl-grade${grade === 'S' ? ' s' : ''}">${grade}</span></button>
          <button type="button" class="nl-prac" data-prac="${i}" ${open ? '' : 'aria-disabled="true"'} aria-label="Practice ${esc(names[i]!)}, no fail">Practice</button></li>`);
      }
      parts.push('</ol></section>');
    }
    const idle = idleRate(s, r);
    const cx = complexityOf(s, r);
    parts.push(`<p class="nl-foot">Hardest clear at A or better: <b>${cx > 0 ? starText(cx) : 'none yet'}</b>.
      ${idle > 0 ? `In the background it plays its best band to itself: <b>${idle.toFixed(1)} beats a second</b>.` : 'Clear a track and it plays its best band to itself in the background.'}
      Practice has no fail and doesn't count.</p></div>`);
    el.setlist!.innerHTML = parts.join('');
  }

  // ------------------------------------------------------------------ results

  function renderResults(res: Result): void {
    if (res === resultShown) return;
    resultShown = res;
    const s = st();
    const name = titles(s.seed)[res.track]!;
    const cleared = res.end === 'cleared';
    const head = cleared ? 'Cleared' : res.end === 'crashed' ? 'Crashed' : 'Failed';
    const big = cleared ? (res.grade ?? '') : `${Math.round(res.progress * 100)}%`;
    const sub = cleared
      ? `${esc(name)}, ${starText(res.stars)}${res.practice ? ', practice' : ''}`
      : `${esc(name)}: ${res.end === 'crashed' ? 'the scheduler crashed' : 'health ran out'} ${Math.round(res.progress * 100)}% of the way through.`;
    const max = Math.max(1, ...res.hist);
    const bw = 100 / HIST_BINS;
    const bars = res.hist
      .map((n, i) => {
        const h = (n / max) * 64;
        const mid = i === (HIST_BINS - 1) / 2;
        return `<rect x="${(i * bw + 0.6).toFixed(2)}" y="${(70 - h).toFixed(2)}" width="${(bw - 1.2).toFixed(2)}" height="${h.toFixed(2)}" fill="${mid ? RED : INK}"/>`;
      })
      .join('');
    const m = Math.round(res.meanErr);
    const lean = Math.abs(m) < 1 ? 'on the beat on average' : `${Math.abs(m)} ms ${m < 0 ? 'early' : 'late'} on average`;
    const hits = res.counts[0] + res.counts[1] + res.counts[2];
    const holds = res.tails + res.broken;
    el.results!.innerHTML = `<div class="nl-wrap">
      <p class="nl-kicker${cleared ? '' : ' bad'}">${head}${res.practice ? ' · practice' : ''}${res.best ? ' · new best' : ''}</p>
      <div class="nl-big${res.grade === 'S' ? ' s' : ''}${cleared ? '' : ' small'}">${big}</div>
      <p class="nl-sub2">${sub}</p>
      <dl class="nl-figs"><div><dt>Score</dt><dd>${res.score.toLocaleString('en-US')}</dd></div>
        <div><dt>Accuracy</dt><dd>${pct(res.accuracy)}</dd></div><div><dt>Max combo</dt><dd>${res.maxCombo}</dd></div></dl>
      <ul class="nl-counts"><li class="p"><b>${res.counts[0]}</b> Perfect</li><li><b>${res.counts[1]}</b> Great</li><li><b>${res.counts[2]}</b> Good</li>
        <li><b>${res.counts[3]}</b> Miss</li>${holds > 0 ? `<li><b>${res.tails}/${holds}</b> holds</li>` : ''}</ul>
      ${hits > 0 ? `<figure class="nl-hist"><svg viewBox="0 0 100 72" preserveAspectRatio="none" role="img" aria-label="Timing: ${lean}">
        <rect x="0" y="70.4" width="100" height="1.6" fill="${INK}"/>${bars}</svg>
        <figcaption><span>early</span><b>${lean}</b><span>late</span></figcaption></figure>` : ''}
      ${Math.abs(m) >= 15 && hits >= 20 ? `<p class="nl-msg">Hits lean ${m < 0 ? 'early' : 'late'}. If that's your speakers, Calibrate on the setlist.</p>` : ''}
      <div class="nl-actions"><button type="button" class="nl-btn" data-act="retry">Retry<kbd>R</kbd></button>
        <button type="button" class="nl-btn alt" data-act="close">Setlist<kbd>Esc</kbd></button></div></div>`;
  }

  // ------------------------------------------------------------------ calibration

  function renderCalibration(s: NLState): void {
    const taps = s.calib ?? [];
    const hasAudio = !!api!.audio() || api!.frozen;
    const sig = `${taps.join(',')}|${hasAudio}`;
    if (sig === calSig) return;
    calSig = sig;
    const n = Math.min(CAL_TAPS, taps.length);
    const med = Math.round(calibratedOffset(taps.slice(-CAL_TAPS)));
    const cells = Array.from({ length: CAL_TAPS }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
    el.calibrate!.innerHTML = `<div class="nl-wrap">
      <p class="nl-kicker">Calibrate</p>
      <div class="nl-big small">${n > 0 ? `${med >= 0 ? '+' : '−'}${Math.abs(med)} ms` : `${CAL_TAPS} taps`}</div>
      ${
        hasAudio
          ? `<p>Tap anywhere, or press any key, on each click. Listen rather than watch.</p>
             <p>${n > 0 ? `${n} of ${CAL_TAPS}: your taps land ${Math.abs(med)} ms ${med < 0 ? 'before' : 'after'} the clicks you hear.` : 'The clicks start after two silent beats.'}</p>`
          : '<p>There is no sound on this device yet, so there is nothing to calibrate. Tap once to wake the audio.</p>'
      }
      <div class="nl-cells" aria-hidden="true">${cells}</div>
      <div class="nl-actions"><button type="button" class="nl-btn" data-act="cal-done" ${n >= CAL_MIN_TAPS ? '' : 'disabled'}>Use this</button>
        <button type="button" class="nl-btn alt" data-act="cal-stop">Cancel<kbd>Esc</kbd></button></div></div>`;
  }

  function finishCalibration(): void {
    const taps = st().calib ?? [];
    if (taps.length < CAL_MIN_TAPS) return;
    const off = Math.round(calibratedOffset(taps.slice(-CAL_TAPS)));
    const next = Math.max(-OFFSET_LIMIT, Math.min(OFFSET_LIMIT, off));
    api!.setSettings({ offsetMs: next });
    api!.dispatch({ type: 'calStop' });
    message =
      next === 0
        ? 'Calibrated: your taps land on the clicks, so nothing changes.'
        : `Calibrated: notes are now judged ${Math.abs(next)} ms ${next > 0 ? 'later' : 'earlier'}, where your taps land.`;
  }

  function calTap(e: Event): void {
    const a = api!.audio();
    if (!a || calStart < 0) return;
    const age = eventAge(e);
    const tap = a.ctx.currentTime - age;
    const beat = 60 / CAL_BPM;
    const first = calStart + CAL_LEAD_BEATS * beat;
    if (tap < first - beat / 2) return;
    const ms = calibrationError(tap - a.latency(), first);
    const r = api!.dispatch({ type: 'calTap', ms });
    if (r.ok && (st().calib?.length ?? 0) >= CAL_TAPS) finishCalibration();
  }

  // ------------------------------------------------------------------ pause and crash

  function syncMenu(open: boolean): void {
    if (open === menuOpen || api!.frozen) return;
    menuOpen = open;
    api!.setPaused(open);
  }

  function renderPause(run: Run): void {
    const sig = `${run.paused}|${run.practice}`;
    el.pause!.hidden = !run.paused;
    el.pauseBtn!.hidden = run.paused;
    if (sig === pauseSig) return;
    pauseSig = sig;
    const name = titles(st().seed)[run.track]!;
    el.pause!.innerHTML = `<div class="nl-panel"><h2>Paused</h2><p>${esc(name)}${run.practice ? ', practice' : ''}. The song picks up after a short count.</p>
      <div class="nl-actions"><button type="button" class="nl-btn" data-act="resume">Resume<kbd>Space</kbd></button>
      <button type="button" class="nl-btn alt" data-act="retry">Retry<kbd>R</kbd></button>
      <button type="button" class="nl-btn alt" data-act="quit">Setlist<kbd>Q</kbd></button>
      <button type="button" class="nl-btn alt" data-act="calibrate">Calibrate<kbd>C</kbd></button>
      <button type="button" class="nl-btn alt" data-act="computer">${api!.host === 'solo' ? 'Menu' : "Back to God's Computer"}</button></div></div>`;
  }

  function renderCrash(): void {
    if (el.crash!.dataset.done) return;
    el.crash!.dataset.done = '1';
    el.crash!.innerHTML = `<div class="nl-wrap"><p class="nl-kicker bad">line.c</p>
      <p class="nl-mono">Segmentation fault (core dumped)</p>
      <div class="nl-big small">Crashed</div>
      <p class="nl-sub2">Past ×${SPEED_STABLE} the scheduler can't keep up: notes drift off the beat, and in the end the line comes apart.
        Bring TEMPO and TIME back inside ×${SPEED_STABLE} together, then restart.</p>
      <div class="nl-actions"><button type="button" class="nl-btn" data-act="restart">Restart line.c</button>
        <button type="button" class="nl-btn alt" data-act="computer">${backLabel()}</button></div></div>`;
  }

  // ------------------------------------------------------------------ the screens

  function showScreen(next: Screen): void {
    if (next === screen) return;
    const prev = screen;
    screen = next;
    for (const id of ['setlist', 'results', 'calibrate', 'crash'] as const) el[id]!.hidden = id !== next;
    canvas!.style.visibility = next === 'play' ? 'visible' : 'hidden';
    el.pause!.hidden = true;
    el.pauseBtn!.hidden = next !== 'play';
    if (next !== 'crash') delete el.crash!.dataset.done;
    if (next === 'setlist') {
      cursor = Math.max(0, Math.min(TRACK_COUNT - 1, st().lastTrack));
      setlistSig = '';
    }
    if (next !== 'results') resultShown = null;
    if (next === 'calibrate') calSig = '';
    if (prev === 'calibrate') {
      calStart = -1;
      synth?.stopAll();
    }
    pauseSig = '';
    if (!api!.frozen) {
      const target = el[next === 'play' ? 'canvas' : next];
      target?.scrollTo?.(0, 0);
    }
  }

  function updateDom(): void {
    const s = st();
    const next = screenOf(s);
    showScreen(next);
    if (next === 'setlist') renderSetlist();
    else if (next === 'results') renderResults(s.result!);
    else if (next === 'calibrate') renderCalibration(s);
    else if (next === 'crash') renderCrash();
    else if (next === 'play') renderPause(s.run!);
    syncMenu(next === 'play' && s.run!.paused);
  }

  // ------------------------------------------------------------------ audio

  function cuesFor(s: NLState, run: Run): Cue[] {
    const info = track(s.seed, run.track);
    const chart = chartFor(s.seed, run.track, run.rules.entropy);
    const cues: Cue[] = [];
    const beat = info.song.stepSec * 4;
    const lead = Math.min(4, Math.floor(-run.t / beat + 1e-9));
    for (let b = lead; b >= 1; b--) cues.push({ t: -b * beat, ev: null, accent: b === lead });
    for (const ev of info.song.events) cues.push({ t: ev.t, ev, accent: false });
    for (const ev of chart.ghosts) cues.push({ t: ev.t, ev, accent: false });
    cues.sort((a, b) => a.t - b.t);
    return cues;
  }

  function audioTick(s: NLState): void {
    const a = api!.audio();
    if (!a) return;
    if (!synth) synth = new Synth(a);
    const run = s.run && !s.run.end ? s.run : null;
    const key = run ? s.runs : -1;
    if (key !== cueKey) {
      synth.stopAll(cueKey >= 0 ? 0.25 : 0);
      anchor = null;
      sched = run ? new SongScheduler(cuesFor(s, run)) : null;
      cueKey = key;
    }
    // Calibration: a click every beat, accent every bar.
    if (s.calib) {
      if (anchor !== null) {
        synth.stopAll();
        anchor = null;
      }
      calibrationAudio(a.ctx.currentTime);
      return;
    }
    const playing = !!run && !run.paused && run.countdown === 0 && api!.paused() === null && a.ctx.state === 'running';
    if (!playing || !sched) {
      if (anchor !== null) {
        synth.stopAll(0.05);
        anchor = null;
      }
      return;
    }
    const rate = run.rules.rate;
    const songNow = run.t + api!.sinceTick() * rate;
    const f = audioFrame(sched, anchor, songNow, a.ctx.currentTime, rate);
    if (f.resync && anchor !== null) synth.stopAll();
    anchor = f.anchor;
    const stepReal = track(s.seed, run.track).song.stepSec / rate;
    for (const d of f.due) {
      if (d.event.ev) synth.play(d.event.ev, d.when, stepReal);
      else synth.click(d.when, d.event.accent);
    }
  }

  function calibrationAudio(now: number): void {
    const a = api!.audio();
    if (!a || !synth || a.ctx.state !== 'running') return;
    const beat = 60 / CAL_BPM;
    if (calStart < 0) {
      calStart = now + 0.25;
      calNext = CAL_LEAD_BEATS;
    }
    while (calStart + calNext * beat < now + 0.2) {
      synth.click(calStart + calNext * beat, (calNext - CAL_LEAD_BEATS) % 4 === 0);
      calNext++;
    }
  }

  function noteBus(chart: Chart, i: number) {
    const n = chart.notes[i];
    return n ? busOf(n.src) : 'lead';
  }

  // ------------------------------------------------------------------ input

  function eventAge(e: Event): number {
    const age = (performance.now() - e.timeStamp) / 1000;
    return age >= 0 && age < 0.5 ? age : 0;
  }

  /** Song time of an input, from the run clock and how long ago the event happened. */
  function stamp(run: Run, e: Event): number {
    return run.t + (api!.sinceTick() - eventAge(e)) * run.rules.rate;
  }

  function pressKey(key: number, e: Event, down: boolean): void {
    const run = st().run;
    if (!run || run.end || run.paused) return;
    api!.dispatch({ type: down ? 'press' : 'release', key, t: stamp(run, e) });
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (!api || !api.visible() || editable(e.target)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const s = st();
    const sc = screenOf(s);
    const onButton = e.target instanceof HTMLButtonElement;
    if (sc === 'play') {
      const run = s.run!;
      if (run.paused) {
        if (e.key === 'Escape' || ((e.key === ' ' || e.key === 'Enter') && !onButton)) {
          e.preventDefault();
          api.dispatch({ type: 'resume' });
        } else if (e.key === 'r' || e.key === 'R') retry();
        else if (e.key === 'q' || e.key === 'Q') api.dispatch({ type: 'quit' });
        else if (e.key === 'c' || e.key === 'C') api.dispatch({ type: 'calibrate' });
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        api.dispatch({ type: 'pause' });
        return;
      }
      if (e.key === 'Tab') return;
      e.preventDefault();
      if (e.repeat) return;
      pressKey(keyIndex(e.code), e, true);
      return;
    }
    if (sc === 'calibrate') {
      if (e.key === 'Escape') {
        e.preventDefault();
        api.dispatch({ type: 'calStop' });
        return;
      }
      if (e.repeat || e.key === 'Tab' || (onButton && (e.key === ' ' || e.key === 'Enter'))) return;
      e.preventDefault();
      calTap(e);
      return;
    }
    if (sc === 'results') {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        api.dispatch({ type: 'close' });
      } else if (e.key === 'r' || e.key === 'R' || (!onButton && e.key === 'Enter')) {
        e.preventDefault();
        retry();
      }
      return;
    }
    if (sc === 'crash') {
      if (e.key === 'Escape') {
        e.preventDefault();
        api.toComputer();
      } else if (!onButton && e.key === 'Enter') api.dispatch({ type: 'restart' });
      return;
    }
    // Setlist.
    if (e.key === 'Escape') {
      e.preventDefault();
      api.toComputer();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      cursor = Math.max(0, Math.min(TRACK_COUNT - 1, cursor + (e.key === 'ArrowDown' ? 1 : -1)));
      renderSetlist();
      (el.setlist!.querySelector(`[data-play="${cursor}"]`) as HTMLElement | null)?.focus();
    } else if ((e.key === 'Enter' || e.key === ' ') && !onButton) {
      e.preventDefault();
      start(cursor, false);
    } else if (e.key === 'p' || e.key === 'P') {
      start(cursor, true);
    } else if (e.key === 'c' || e.key === 'C') {
      api.dispatch({ type: 'calibrate' });
    }
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (!api || screenOf(st()) !== 'play') return;
    if (e.key === 'Escape' || e.key === 'Tab') return;
    e.preventDefault();
    pressKey(keyIndex(e.code), e, false);
  }

  function onCanvasDown(e: PointerEvent): void {
    if (screenOf(st()) !== 'play' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    canvas!.setPointerCapture?.(e.pointerId);
    const key = 40 + (nextPointer++ % POINTER_KEYS);
    pointers.set(e.pointerId, key);
    pressKey(key, e, true);
  }

  function onCanvasUp(e: PointerEvent): void {
    const key = pointers.get(e.pointerId);
    if (key === undefined) return;
    pointers.delete(e.pointerId);
    pressKey(key, e, false);
  }

  function onClick(e: MouseEvent): void {
    const t = e.target instanceof Element ? e.target.closest('[data-act], [data-play], [data-prac]') : null;
    if (!t || !api) return;
    const s = st();
    const play = t.getAttribute('data-play');
    const prac = t.getAttribute('data-prac');
    if (play !== null || prac !== null) {
      const i = Number(play ?? prac);
      cursor = i;
      if (t.getAttribute('aria-disabled') === 'true') {
        message = `${titles(s.seed)[i]} opens with band ${Math.floor(i / TRACKS_PER_BAND) + 1}.`;
        renderSetlist();
        return;
      }
      start(i, prac !== null);
      return;
    }
    switch (t.getAttribute('data-act')) {
      case 'retry':
        retry();
        break;
      case 'close':
        api.dispatch({ type: 'close' });
        break;
      case 'resume':
        api.dispatch({ type: 'resume' });
        break;
      case 'quit':
        api.dispatch({ type: 'quit' });
        break;
      case 'calibrate':
        api.dispatch({ type: 'calibrate' });
        break;
      case 'cal-stop':
        api.dispatch({ type: 'calStop' });
        break;
      case 'cal-done':
        finishCalibration();
        break;
      case 'reset-offset':
        api.setSettings({ offsetMs: 0 });
        message = 'Audio offset back to 0.';
        renderSetlist();
        break;
      case 'restart':
        api.dispatch({ type: 'restart' });
        break;
      case 'pause':
        api.dispatch({ type: 'pause' });
        break;
      case 'computer':
        api.toComputer();
        break;
    }
  }

  function onCalDown(e: PointerEvent): void {
    if (screenOf(st()) !== 'calibrate') return;
    if (e.target instanceof Element && e.target.closest('button')) return;
    calTap(e);
  }

  // ------------------------------------------------------------------ drawing the line

  /** Notice judgements since the last frame: misses for drawing, words, rings and ducks. */
  function observe(run: Run, chart: Chart, now: number): void {
    const s = st();
    if (runKey !== s.runs) {
      runKey = s.runs;
      missed = new Uint8Array(chart.notes.length);
      seenCursor = 0;
      seenMisses = 0;
      lastSeen = '';
      word = -1;
      rings.length = 0;
    }
    const misses = run.counts[3];
    if (run.cursor > seenCursor) {
      const advanced = run.cursor - seenCursor;
      const newMisses = Math.min(advanced, misses - seenMisses);
      // Misses come out of the sweep in order, ahead of a press's hit.
      for (let k = 0; k < newMisses; k++) missed[seenCursor + k] = 1;
    }
    seenCursor = run.cursor;
    seenMisses = misses;
    const last = run.last;
    const key = last ? `${last.kind}:${last.t}` : '';
    if (key !== lastSeen) {
      lastSeen = key;
      if (last) {
        word = last.kind;
        wordErr = last.err;
        wordAt = now;
        if (last.kind <= 2 || last.kind === 4) {
          rings.push({ at: now, kind: last.kind });
          if (rings.length > 8) rings.shift();
        } else if (synth && !api!.frozen) {
          synth.duck(noteBus(chart, Math.max(0, run.cursor - 1)));
        }
      }
    }
  }

  function draw(now: number): void {
    if (!canvas || !g || !api) return;
    const s = st();
    const run = s.run;
    if (!run || run.end) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    if (W <= 0 || H <= 0) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const c = g;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);

    const chart = chartFor(s.seed, run.track, run.rules.entropy);
    const info = track(s.seed, run.track);
    observe(run, chart, now);
    const rate = run.rules.rate;
    const live = !run.paused && run.countdown === 0;
    // Heard time: what the player hears now.
    const t = run.t + (live ? api.sinceTick() * rate : 0) - run.lag;
    const beat = info.song.stepSec * 4;
    const ahead = run.rules.approach * rate;
    const small = W < 520;

    // Layout.
    const lineY = Math.round(H * 0.5);
    const x0 = Math.round(Math.max(48, W * 0.13));
    const span = Math.min(W - x0 - 28, 1040);
    const pw = 1 / (1 + 0.35 * run.rules.gravity);
    const pos = (u: number) => x0 + span * (u <= 0 ? u : u ** pw);
    const phase = (((t / beat) % 1) + 1) % 1;
    const pulse = live ? (1 - phase) ** 4 : 0;

    // The line, its ticks and their numbers.
    c.fillStyle = INK;
    c.fillRect(x0 - 28, lineY - 2, span + 40, 4);
    c.beginPath();
    c.moveTo(x0 + span + 22, lineY);
    c.lineTo(x0 + span + 10, lineY - 7);
    c.lineTo(x0 + span + 10, lineY + 7);
    c.closePath();
    c.fill();
    const ticks = Math.floor(ahead / beat + 1e-6);
    c.textAlign = 'center';
    c.textBaseline = 'top';
    for (let k = 1; k <= ticks; k++) {
      const x = pos((k * beat) / ahead);
      c.fillRect(Math.round(x) - 1, lineY - 9, 2, 18);
      c.font = `400 ${small ? 12 : 14}px ${SANS}`;
      c.fillStyle = GREY;
      c.fillText(String(k), x, lineY + 16);
      c.fillStyle = INK;
    }
    // Zero: the heavy rule, pulsing on the beat.
    const zw = 4 + 5 * pulse;
    c.fillRect(Math.round(x0 - zw / 2), lineY - 44, Math.round(zw), 88);
    c.font = `800 ${small ? 22 : 28}px ${SANS}`;
    c.fillText('0', x0, lineY + 50);

    // Notes.
    const r = small ? 7 : 9;
    let i0 = Math.max(0, run.cursor - 12);
    if (run.hold) i0 = Math.min(i0, run.hold.note);
    let lastBucket = -1;
    c.textBaseline = 'alphabetic';
    for (let i = i0; i < chart.notes.length; i++) {
      const n = chart.notes[i]!;
      const nt = noteTime(chart, run, i);
      const u = (nt - t) / ahead;
      if (u > 1.03) break;
      const fade = Math.max(0, Math.min(1, (1.03 - u) / 0.1));
      if (i < run.cursor) {
        if (run.hold?.note === i) {
          // A hold being held: the bar runs down into 0.
          const ue = Math.min(1, (n.end - t) / ahead);
          if (ue > 0) c.fillRect(x0, lineY - 6, pos(ue) - x0, 12);
          c.beginPath();
          c.arc(x0, lineY, r + 3 + 3 * pulse, 0, Math.PI * 2);
          c.fill();
        } else if (missed[i] && u > -0.18) {
          c.globalAlpha = Math.max(0, 1 + u / 0.18) * 0.6;
          c.fillStyle = GREY;
          if (n.hold) c.fillRect(pos(u), lineY - 5, Math.max(0, pos(Math.min(1, (n.end - t) / ahead)) - pos(u)), 10);
          c.beginPath();
          c.arc(pos(u), lineY, r, 0, Math.PI * 2);
          c.fill();
          c.globalAlpha = 1;
          c.fillStyle = INK;
        }
        continue;
      }
      c.globalAlpha = fade;
      const x = pos(Math.max(u, -0.2));
      if (n.hold) {
        const ue = Math.min(1.03, (n.end - t) / ahead);
        c.fillRect(x, lineY - 6, Math.max(0, pos(ue) - x), 12);
      }
      c.beginPath();
      c.arc(x, lineY, r, 0, Math.PI * 2);
      if (n.src === 'ghost') {
        c.fillStyle = PAPER;
        c.fill();
        c.lineWidth = 2.5;
        c.strokeStyle = INK;
        c.stroke();
        c.fillStyle = INK;
      } else c.fill();
      // The beats it has left, once per beat of the line.
      const bucket = Math.ceil((nt - t) / beat - 1e-6);
      if (bucket >= 1 && bucket !== lastBucket) {
        lastBucket = bucket;
        c.font = `800 ${small ? 20 : 26}px ${SANS}`;
        c.textAlign = 'center';
        c.fillText(String(bucket), x, lineY - r - 10);
      }
      c.globalAlpha = 1;
    }

    // Hit rings at 0.
    for (const ring of rings) {
      const a = (now - ring.at) / 260;
      if (a >= 1) continue;
      c.globalAlpha = 1 - a;
      c.strokeStyle = ring.kind === 0 ? RED : INK;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x0, lineY, r + 4 + 26 * a, 0, Math.PI * 2);
      c.stroke();
    }
    c.globalAlpha = 1;

    // The last judgement, over 0.
    const wordY = lineY - (small ? 92 : 112);
    c.textAlign = 'center';
    const age = (now - wordAt) / 1000;
    if (t < 0 && live) {
      const left = Math.ceil(-t / beat - 1e-6);
      c.font = `800 ${small ? 40 : 54}px ${SANS}`;
      c.fillText(left <= 4 ? String(left) : '', x0 + (small ? 70 : 0), wordY);
      c.textAlign = 'left';
      c.font = `800 ${small ? 24 : 34}px ${SANS}`;
      const tx = small ? 16 : x0 + 70;
      c.fillText(titles(s.seed)[run.track]!, tx, wordY - (small ? 64 : 0));
      c.font = `400 ${small ? 13 : 15}px ${SANS}`;
      c.fillText(`${Math.round(info.song.bpm * rate)} bpm · tap anywhere or press any key as each note reaches 0`, tx, wordY - (small ? 64 : 0) + 22, W - tx - 16);
    } else if (word >= 0 && age < WORD_S) {
      const k = Math.min(1, age / 0.08);
      const size = (small ? 30 : 40) * (1.12 - 0.12 * k);
      c.globalAlpha = age < WORD_S - 0.15 ? 1 : (WORD_S - age) / 0.15;
      c.font = `800 ${size.toFixed(1)}px ${SANS}`;
      c.fillStyle = word === 0 ? RED : word === 3 || word >= 5 ? GREY : INK;
      c.fillText(WORDS[word]!, x0 + (small ? 70 : 0), wordY);
      if ((word === 1 || word === 2) && Math.abs(wordErr) >= 1) {
        c.font = `700 ${small ? 12 : 14}px ${SANS}`;
        c.fillText(`${Math.abs(Math.round(wordErr))} ms ${wordErr < 0 ? 'early' : 'late'}`, x0 + (small ? 70 : 0), wordY + 22);
      }
      c.globalAlpha = 1;
      c.fillStyle = INK;
    }

    // Resume count.
    if (run.countdown > 0 && !run.paused) {
      c.font = `800 ${small ? 72 : 96}px ${SANS}`;
      c.textAlign = 'center';
      c.fillText(String(Math.ceil(run.countdown - 1e-6)), W / 2, lineY - (small ? 120 : 140));
    }

    // Health along the top, clear of the host's corner and the pause button.
    const hx = 16;
    const hw = Math.max(40, W - hx - 64);
    c.fillStyle = FAINT;
    c.fillRect(hx, 20, hw, 8);
    c.fillStyle = run.health < 0.3 ? RED : INK;
    c.fillRect(hx, 20, hw * Math.max(0, Math.min(1, run.health)), 8);
    if (run.rules.rate > SPEED_STABLE + 1e-9) {
      c.fillStyle = RED;
      c.fillRect(hx, 32, hw * run.instability, 3);
      c.font = `700 11px ${SANS}`;
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillText(`×${rate.toFixed(2)} is past ×${SPEED_STABLE}: scheduler ${Math.floor(run.instability * 100)}% to a crash`, hx, 38);
      c.textBaseline = 'alphabetic';
    }

    // Score, accuracy, title.
    c.fillStyle = INK;
    c.textAlign = 'right';
    c.font = `800 ${small ? 20 : 26}px ${SANS}`;
    c.fillText(Math.round(run.score).toLocaleString('en-US'), W - 16, 80);
    c.font = `700 ${small ? 13 : 15}px ${SANS}`;
    c.fillText(pct(accuracy(run)), W - 16, 100);
    if (!(t < 0 && live)) {
      c.textAlign = 'left';
      c.font = `700 ${small ? 13 : 15}px ${SANS}`;
      c.fillText(titles(s.seed)[run.track]!, 16, 80, W * 0.5);
      if (run.practice) {
        c.font = `400 ${small ? 12 : 13}px ${SANS}`;
        c.fillText('practice: no fail', 16, 100);
      }
    }

    // Combo and multiplier, bottom left.
    c.textAlign = 'left';
    const mult = multiplier(run);
    c.font = `800 ${small ? 44 : 64}px ${SANS}`;
    c.fillText(String(run.combo), 16, H - (small ? 40 : 52));
    c.font = `700 ${small ? 13 : 15}px ${SANS}`;
    c.fillStyle = mult >= run.rules.comboCap && mult > 1 ? RED : INK;
    c.fillText(`combo · ×${mult}${mult >= run.rules.comboCap ? ' max' : ''}`, 16, H - (small ? 20 : 26));

    // Progress hairline.
    const len = runLength(chart, run.rules);
    c.fillStyle = FAINT;
    c.fillRect(0, H - 3, W, 3);
    c.fillStyle = INK;
    c.fillRect(0, H - 3, W * Math.max(0, Math.min(1, t / len)), 3);
  }

  // ------------------------------------------------------------------ the loop

  function frame(now: number): void {
    if (!api) return;
    const s = st();
    if (!api.frozen) audioTick(s);
    updateDom();
    if (screen === 'setlist' && fillStars(api.frozen ? TRACK_COUNT : 1)) renderSetlist();
    if (screen === 'play' && api.visible()) draw(now);
    if (!api.frozen) raf = requestAnimationFrame(frame);
  }

  function on(target: EventTarget, type: string, fn: (e: never) => void, opts?: AddEventListenerOptions): void {
    target.addEventListener(type, fn as EventListener, opts);
    cleanups.push(() => target.removeEventListener(type, fn as EventListener, opts));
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
      root.innerHTML = `<canvas class="nl-canvas" role="img" aria-label="Number Line: notes ride the line toward 0"></canvas>
        <button type="button" class="nl-pausebtn" data-act="pause" aria-label="Pause" hidden></button>
        <div class="nl-pause" hidden></div>
        <div class="nl-screen nl-set" hidden></div>
        <div class="nl-screen nl-res" hidden></div>
        <div class="nl-screen nl-cal" hidden></div>
        <div class="nl-screen nl-crash" hidden></div>`;
      host.appendChild(root);
      const q = (sel: string) => root!.querySelector(sel) as HTMLElement;
      canvas = q('.nl-canvas') as HTMLCanvasElement;
      g = canvas.getContext('2d');
      el.canvas = canvas;
      el.pauseBtn = q('.nl-pausebtn');
      el.pause = q('.nl-pause');
      el.setlist = q('.nl-set');
      el.results = q('.nl-res');
      el.calibrate = q('.nl-cal');
      el.crash = q('.nl-crash');
      cursor = Math.max(0, Math.min(TRACK_COUNT - 1, st().lastTrack));
      if (api.frozen) {
        // A still frame: draw once, listen to nothing.
        fillStars(TRACK_COUNT);
        frame(performance.now());
        resizeObs = new ResizeObserver(() => {
          if (screen === 'play') draw(performance.now());
        });
        resizeObs.observe(canvas);
        return;
      }
      on(root, 'click', onClick);
      on(canvas, 'pointerdown', onCanvasDown);
      on(canvas, 'pointerup', onCanvasUp);
      on(canvas, 'pointercancel', onCanvasUp);
      on(canvas, 'contextmenu', (e: Event) => e.preventDefault());
      on(el.calibrate, 'pointerdown', onCalDown);
      on(window, 'keydown', onKeyDown);
      on(window, 'keyup', onKeyUp);
      raf = requestAnimationFrame(frame);
    },

    ownsPause: true,

    unmount() {
      cancelAnimationFrame(raf);
      if (menuOpen && api) api.setPaused(false);
      menuOpen = false;
      resizeObs?.disconnect();
      resizeObs = null;
      for (const c of cleanups.splice(0)) c();
      synth?.close();
      synth = null;
      sched = null;
      anchor = null;
      cueKey = -1;
      root?.remove();
      root = null;
      canvas = null;
      g = null;
      api = null;
      screen = null;
      pointers.clear();
    },
  };
}
