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
import { multiplier, noteTime, runLength, SPEED_STABLE, accuracy, type Run, type Result } from './play.sim.ts';
import { CAL_BPM, CAL_LEAD_BEATS, SongScheduler, calibrationError, frame as audioFrame } from './scheduler.ts';
import { BANDS, CLEARS_TO_OPEN, TRACKS_PER_BAND, TRACK_COUNT, chartFor, starsUnder, titles, track } from './setlist.sim.ts';
import { CAL_MIN_TAPS, CAL_TAPS, bandOpen, calibratedOffset, clearedIn, complexityOf, idleRate, rulesFrom, type NLState } from './sim.ts';
import type { SongEvent } from './song.sim.ts';
import type { Chart } from './chart.sim.ts';
import { GREY, INK, PAPER, RED, RED_TEXT, backArrow, spineText, calibrationLedger, histogramLine, paperGrain, pressMarks, scoreStrip, setlistRuler, starMark, starSticks } from './art.ts';
import { BASE_WEIGHT, canSet, drawGlyphs, glyphSvg, measure, type SetOptions } from './glyphs.ts';

const FAINT = 'rgba(18,18,18,0.12)';
const SANS = '"Helvetica Neue", Helvetica, Arial, "Nimbus Sans", "Liberation Sans", system-ui, sans-serif';

/** Keys a pointer can be (keyboard keys use 0..39). */
const POINTER_KEYS = 24;
/** The audio offset a device may carry, ms. */
const OFFSET_LIMIT = 300;
/** Seconds a judgement word stays up. */
const WORD_S = 0.55;

const CSS = `
.nl { position:relative; height:100%; min-height:0; overflow:hidden; background-color:${PAPER}; color:${INK};
  font-family:${SANS}; font-variant-numeric: tabular-nums; -webkit-font-smoothing: antialiased; }
.nl-canvas { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none; user-select:none; -webkit-user-select:none; }
.nl-screen { position:absolute; inset:0; overflow-y:auto; overflow-x:hidden; padding:0 20px 40px; }
.nl-screen[hidden], .nl-pause[hidden], .nl-pausebtn[hidden] { display:none; }
.nl button { font:inherit; color:inherit; cursor:pointer; touch-action:manipulation; }
.nl button:focus-visible { outline:3px solid ${RED}; outline-offset:2px; }
.nl svg { flex:none; }
.nl-gl { display:block; overflow:visible; }
/* Words in drawn capitals keep the words themselves, hidden, for screen readers. */
.nl-sr { position:absolute; width:1px; height:1px; margin:-1px; padding:0; border:0; overflow:hidden; clip:rect(0 0 0 0); clip-path:inset(50%); white-space:nowrap; }
.nl kbd { display:inline-grid; place-items:center; min-width:18px; height:18px; padding:0 4px; margin-left:8px; font:700 10px ${SANS};
  letter-spacing:.04em; border:1.5px solid currentColor; border-radius:0; opacity:.8; }
.nl-sr { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
/* Print furniture: crop marks at the corners, a colophon up the right edge. */
.nl-marks { position:absolute; inset:0; pointer-events:none; z-index:3; }
.nl-marks i { position:absolute; width:22px; height:22px; }
.nl-marks i::before, .nl-marks i::after { content:""; position:absolute; background:${INK}; opacity:.55; }
.nl-marks i::before { left:0; top:8px; width:6px; height:1px; }
.nl-marks i::after { left:8px; top:0; width:1px; height:6px; }
.nl-marks .tl { left:2px; top:2px; } .nl-marks .tr { right:2px; top:2px; transform:scaleX(-1); }
.nl-marks .bl { left:2px; bottom:2px; transform:scaleY(-1); } .nl-marks .br { right:2px; bottom:2px; transform:scale(-1,-1); }
.nl[data-screen="play"] .nl-colo { display:none; }
.nl-colo { position:absolute; right:7px; top:50%; transform:translateY(-50%); opacity:.65; line-height:0; }
.nl-colo .nl-spine { display:block; }
.nl-wrap { max-width:1180px; margin:0 auto; }
/* Setlist: a masthead and the twelve songs. */
.nl-back { appearance:none; background:none; border:none; padding:12px 0; min-height:44px; display:inline-flex; align-items:center; gap:8px;
  font-size:12px; font-weight:800; letter-spacing:.12em; text-transform:uppercase; }
.nl-back svg:not(.nl-gl) { width:26px; height:10px; }
.nl-mast { padding:6px 0 8px; }
.nl-h1 { margin:6px 0 0; font-size:clamp(56px, 17vw, 112px); line-height:.8; font-weight:800; letter-spacing:-.055em; }
.nl-h1 > span { display:block; }
.nl-h1 > span + span { margin-top:clamp(8px, 2.2vw, 14px); }
.nl-h1 .nl-gl { height:clamp(46px, 14vw, 92px); width:auto; }
.nl-lede { display:grid; grid-template-columns:auto minmax(0,1fr); gap:0 18px; margin:16px 0 0; padding-top:10px; border-top:5px solid ${INK}; font-size:13px; line-height:1.35; }
.nl-lede b { font-weight:800; white-space:nowrap; }
.nl-lede p { margin:0; }
.nl-ruler { display:block; width:100%; max-width:560px; height:auto; margin:22px 0 4px; }
.nl-specs { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); margin:14px 0 0; border-top:1px solid ${INK}; }
.nl-specs > div { padding:8px 8px 9px 0; border-bottom:1px solid ${INK}; min-height:58px; }
.nl-specs dt { font-size:10px; font-weight:800; letter-spacing:.16em; text-transform:uppercase; }
.nl-specs dd { margin:7px 0 0; display:flex; align-items:flex-end; gap:5px; font-size:11px; font-weight:700; }
.nl-specs .warn { color:${RED_TEXT}; }
.nl-tools { display:flex; flex-wrap:wrap; gap:0 18px; margin-top:4px; }
.nl-link { appearance:none; background:none; border:none; padding:10px 0; min-height:40px; display:inline-flex; align-items:center; gap:2px; font-size:13px; font-weight:800; text-decoration:underline;
  text-decoration-thickness:2px; text-underline-offset:4px; }
.nl-msg { margin:12px 0 0; padding:8px 0 8px 12px; border-left:5px solid ${INK}; font-size:14px; font-weight:700; }
.nl-band { margin-top:30px; }
.nl-bandh { display:grid; grid-template-columns:auto minmax(0,1fr); align-items:end; gap:0 12px; margin:0 0 8px; font-size:13px; font-weight:400; }
.nl-bandh b { display:block; font-size:12px; font-weight:800; letter-spacing:.16em; text-transform:uppercase; }
.nl-bandh em { font-style:normal; }
.nl-band ol { list-style:none; margin:0; padding:0; border-top:5px solid ${INK}; }
.nl-band.locked ol { border-top-style:dashed; border-top-width:3px; }
.nl-row { display:grid; grid-template-columns:minmax(0,1fr) auto; border-bottom:1px solid ${INK}; }
.nl-play { appearance:none; background:none; border:none; text-align:left; padding:10px 8px 10px 4px; min-height:64px;
  display:grid; grid-template-columns:40px minmax(0,1fr) 62px 34px; align-items:center; gap:0 12px; }
.nl-idx { align-self:start; padding-top:3px; }
.nl-mid { display:block; min-width:0; }
.nl-figs .nl-gl, .nl-counts .nl-gl, .nl-specs .nl-gl { max-width:100%; height:auto; }
.nl-title { display:block; font-size:19px; font-weight:800; line-height:1.1; letter-spacing:-.01em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.nl-note { display:block; font-size:12px; font-weight:400; margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nl-fp { display:block; width:100%; height:12px; margin-top:7px; }
.nl-stars { display:flex; flex-direction:column; align-items:flex-end; gap:5px; }
.nl-stars svg.nl-sticks { width:55px; height:9px; }
.nl-stars span { display:flex; align-items:flex-end; gap:3px; }
.nl-grade { display:flex; justify-content:center; }
.nl-grade.s { color:${RED}; }
.nl-prac { appearance:none; background:none; border:none; border-left:1px solid ${INK}; padding:0 4px 0 12px; min-width:70px;
  font-size:11px; font-weight:800; letter-spacing:.12em; text-transform:uppercase; }
.nl-row.cur { background:${INK}; color:${PAPER}; border-bottom-color:${INK}; }
.nl-row.cur .nl-prac { border-left-color:rgba(242,238,228,.35); }
.nl-row.cur .nl-grade.s { color:${RED}; }
.nl-row:not(.cur):not(.locked):hover { background:rgba(18,18,18,.06); }
.nl-row.locked { color:${GREY}; background-image:repeating-linear-gradient(-45deg, rgba(18,18,18,.07) 0 1px, transparent 1px 7px); }
.nl-row.locked.cur { background-color:${GREY}; color:${PAPER}; }
.nl-row.locked .nl-play, .nl-row.locked .nl-prac { cursor:default; }
.nl-row.locked .nl-title { font-weight:400; }
.nl-foot { margin-top:30px; padding-top:10px; border-top:5px solid ${INK}; font-size:13px; line-height:1.5; max-width:620px; }
.nl-foot p { margin:0 0 8px; }
.nl-press { display:flex; align-items:center; gap:10px; margin-top:16px; font-size:9px; font-weight:700; letter-spacing:.2em; text-transform:uppercase; }
.nl-press i { width:14px; height:14px; display:block; }
/* Results, calibration and the crash. */
.nl-sheet { padding-top:52px; }
.nl-kicker { margin:0; font-size:12px; letter-spacing:.16em; text-transform:uppercase; font-weight:800; }
.nl-kicker.bad { color:${RED_TEXT}; }
.nl-hero { display:flex; align-items:flex-end; gap:14px; margin:14px 0 8px; }
.nl-hero .nl-gl { height:clamp(120px, 34vw, 260px); width:auto; }
.nl-hero.small .nl-gl { height:clamp(84px, 20vw, 150px); }
.nl-hero.s { color:${RED}; }
.nl-hero small { font-size:14px; font-weight:800; padding-bottom:4px; }
.nl-hero small .nl-gl, .nl-hero.small small .nl-gl { height:24px; width:auto; }
.nl-title .nl-gl, .nl-restitle .nl-gl { max-width:100%; height:auto; }
.nl-restitle { margin:0; font-size:clamp(26px, 5vw, 40px); line-height:1; font-weight:800; letter-spacing:-.03em; }
.nl-sub2 { margin:6px 0 20px; font-size:14px; }
.nl-figs { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); margin:0; border-top:5px solid ${INK}; }
.nl-figs > div { padding:9px 10px 12px 0; border-bottom:1px solid ${INK}; min-width:0; }
.nl-figs dt { font-size:10px; letter-spacing:.16em; text-transform:uppercase; font-weight:800; }
.nl-figs dd { margin:9px 0 0; }
.nl-counts { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); list-style:none; margin:0; padding:0; }
.nl-counts li { padding:9px 8px 12px 0; border-bottom:1px solid ${INK}; font-size:10px; font-weight:800; letter-spacing:.14em; text-transform:uppercase; }
.nl-counts li .nl-gl { margin-bottom:7px; }
.nl-counts .p { color:${RED_TEXT}; }
.nl-counts .p .nl-gl { color:${RED}; }
.nl-holds { margin:8px 0 0; font-size:13px; }
.nl-hist { margin:22px 0 0; }
.nl-hist svg { display:block; width:100%; height:auto; }
.nl-hist figcaption { margin-top:6px; font-size:13px; font-weight:800; }
.nl-actions { display:flex; flex-wrap:wrap; gap:10px; margin-top:24px; }
.nl-btn { appearance:none; border:3px solid ${INK}; background:${INK}; color:${PAPER} !important; font-weight:800; font-size:15px; letter-spacing:.02em;
  padding:0 18px; min-height:50px; border-radius:0; display:inline-flex; align-items:center; justify-content:space-between; gap:12px; }
.nl-btn.alt { background:transparent; color:${INK} !important; }
.nl-btn:not(:disabled):hover { background:${RED_TEXT}; border-color:${RED_TEXT}; color:${PAPER} !important; }
.nl-btn:disabled { opacity:.35; cursor:default; }
@media (min-width: 980px) {
  .nl-setgrid { display:grid; grid-template-columns:minmax(300px, 400px) minmax(0,1fr); gap:0 64px; align-items:start; }
  .nl-mast { position:sticky; top:0; }
  .nl-setgrid .nl-band:first-child { margin-top:18px; }
  .nl-resgrid { display:grid; grid-template-columns:minmax(0, 5fr) minmax(0, 6fr); gap:0 64px; align-items:end; }
  .nl-resgrid .nl-hero { margin-bottom:0; }
}
/* The pause menu: a black band across the page. */
.nl-pause { position:absolute; inset:0; z-index:2; display:flex; flex-direction:column; justify-content:center; background:rgba(242,238,228,.9); }
.nl-pband { background:${INK}; color:${PAPER}; padding:26px 20px 28px; }
.nl-pband .nl-panel { max-width:1180px; margin:0 auto; }
.nl-pband h2 .nl-gl { height:clamp(40px, 10vw, 76px); width:auto; }
.nl-pband h2 { margin:0; font-size:clamp(48px, 12vw, 96px); line-height:.85; font-weight:800; letter-spacing:-.05em; }
.nl-pband p { margin:12px 0 0; font-size:14px; }
.nl-pband .nl-btn { background:${PAPER}; border-color:${PAPER}; color:${INK} !important; }
.nl-pband .nl-btn.alt { background:transparent; color:${PAPER} !important; }
.nl-pband .nl-btn:hover { background:${RED_TEXT}; border-color:${RED_TEXT}; color:${PAPER} !important; }
.nl-pausebtn { position:absolute; z-index:4; top:8px; right:10px; width:44px; height:44px; appearance:none; border:none; background:none; padding:0; }
.nl-pausebtn::before, .nl-pausebtn::after { content:""; position:absolute; top:12px; width:6px; height:20px; background:${INK}; }
.nl-pausebtn::before { left:14px; } .nl-pausebtn::after { right:14px; }
/* Calibration. */
.nl-cells { display:grid; grid-template-columns:repeat(16, minmax(0,1fr)); align-items:end; gap:3px; height:28px; margin:10px 0 0; max-width:640px;
  border-bottom:5px solid ${INK}; }
.nl-cells i { display:block; height:9px; background:${INK}; opacity:.25; }
.nl-cells i.on { height:24px; opacity:1; }
.nl-ledger { display:block; width:100%; max-width:640px; height:auto; margin:18px 0 0; }
.nl-cal p { font-size:15px; line-height:1.45; margin:0 0 8px; max-width:560px; }
.nl-mono { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size:16px; font-weight:700; margin:16px 0 0;
  text-shadow: 2px 1px 0 ${RED}; }
.nl-misprint .nl-gl { height:clamp(52px, 15vw, 120px); width:auto; filter:drop-shadow(5px 3px 0 ${RED}); }
.nl-misprint { margin:12px 0 10px; font-size:clamp(64px, 18vw, 150px); line-height:.82; font-weight:800; letter-spacing:-.05em;
  text-shadow: 5px 3px 0 ${RED}; }
@media (max-width: 560px) {
  .nl-screen { padding:0 16px 32px; }
  .nl-title { font-size:16px; }
  .nl-play { grid-template-columns:30px minmax(0,1fr) 50px 26px; gap:0 9px; padding-right:6px; }
  .nl-stars svg.nl-sticks { width:46px; height:8px; }
  .nl-prac { min-width:58px; padding-left:8px; font-size:10px; letter-spacing:.08em; }
  .nl-counts { grid-template-columns:repeat(2, minmax(0,1fr)); }
  .nl-colo { display:none; }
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

// Drawn words as bitmaps. Stroking a word's centre lines every frame costs far
// more than copying it, and most words on the play screen stay the same for
// seconds, so each is stroked once per size, colour and pixel ratio. Numbers
// that change with every hit (score, accuracy, combo, the ms early or late)
// are stroked directly, as they're short and would only fill the cache.
interface Sprite {
  canvas: HTMLCanvasElement;
  pad: number;
}
const SPRITE_CAP = 160;
const sprites = new Map<string, Sprite | null>();
/** The canvas's pixel ratio for this frame, set by the play screen's draw. */
let inkScale = 1;

function sprite(text: string, size: number, opts: SetOptions, color: string): Sprite | null {
  const weight = opts.weight ?? BASE_WEIGHT;
  // Strokes reach half their weight past the centre lines (more at a mitred
  // corner), and a few glyphs (Q, Y, the comma) run 16 units below the baseline.
  const pad = Math.ceil(((weight * 1.2 + 4) * size) / 100) + 2;
  const w = measure(text, size, opts.tracking);
  const cw = Math.ceil((w + 2 * pad) * inkScale);
  const ch = Math.ceil((size * 1.16 + 2 * pad) * inkScale);
  if (cw <= 0 || ch <= 0 || cw * ch > 4_000_000) return null;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.setTransform(inkScale, 0, 0, inkScale, 0, 0);
  g.fillStyle = color;
  drawGlyphs(g, text, pad, pad + size, size, { weight: opts.weight, tracking: opts.tracking });
  return { canvas, pad };
}

/** drawGlyphs, copied from a bitmap stroked once. Uses the context's fill colour and alpha. */
function ink(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, opts: SetOptions = {}): void {
  const color = String(c.fillStyle);
  const key = `${text}|${size.toFixed(2)}|${opts.weight ?? ''}|${opts.tracking ?? ''}|${color}|${inkScale}`;
  let sp = sprites.get(key);
  if (sp === undefined) {
    sp = sprite(text, size, opts, color);
    if (sprites.size >= SPRITE_CAP) sprites.delete(sprites.keys().next().value!);
  } else sprites.delete(key);
  sprites.set(key, sp);
  if (!sp) {
    drawGlyphs(c, text, x, y, size, opts);
    return;
  }
  const w = measure(text, size, opts.tracking);
  const left = opts.align === 'center' ? x - w / 2 : opts.align === 'right' ? x - w : x;
  const px = Math.round((left - sp.pad) * inkScale) / inkScale;
  const py = Math.round((y - size - sp.pad) * inkScale) / inkScale;
  c.drawImage(sp.canvas, px, py, sp.canvas.width / inkScale, sp.canvas.height / inkScale);
}

/** Set `text` in the game's capitals on the canvas, shrunk to fit `maxW`. */
function fitCaps(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxW: number, opts: { tracking?: number; weight?: number } = {}): void {
  const up = text.toUpperCase();
  const w = measure(up, size, opts.tracking);
  ink(c, up, x, y, w > maxW ? (size * maxW) / w : size, opts);
}

/**
 * Words in the game's own capitals for the page: the drawn letters for the
 * eye, and the words themselves, hidden, for screen readers and search.
 */
function caps(text: string, size: number, opts: { weight?: number; cls?: string; tracking?: number } = {}): string {
  const up = text.toUpperCase();
  if (!canSet(up)) return `<span class="nl-txt">${esc(text)}</span>`;
  return `${glyphSvg(up, size, { label: '', weight: opts.weight, cls: opts.cls, tracking: opts.tracking })}<span class="nl-sr">${esc(text)}</span>`;
}

/** A key, drawn: its cap in the game's letters inside a printed box. */
function kbd(k: string): string {
  return `<kbd>${caps(k, 8)}</kbd>`;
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
  const strips = new Map<string, string>();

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

  /** A song's score strip depends on its chart, so on the seed and ENTROPY's ghosts. */
  function stripKey(s: NLState, i: number): string {
    return `${s.seed}|${i}|${Math.round(rules().entropy * 20)}`;
  }

  /** Work out at most `budget` missing ratings and score strips (all of them when frozen). */
  function fillStars(budget: number): boolean {
    const s = st();
    let added = false;
    for (let i = 0; i < TRACK_COUNT && budget > 0; i++) {
      const k = starsKey(s, i);
      const sk = stripKey(s, i);
      if (stars.has(k) && strips.has(sk)) continue;
      if (!stars.has(k)) stars.set(k, starsUnder(s.seed, i, rules()));
      if (!strips.has(sk)) strips.set(sk, scoreStrip(chartFor(s.seed, i, rules().entropy), track(s.seed, i).song));
      budget--;
      added = true;
    }
    if (stars.size > 240) stars.clear();
    if (strips.size > 96) strips.clear();
    return added;
  }

  function renderSetlist(): void {
    const s = st();
    const r = rules();
    const names = titles(s.seed);
    const sig = JSON.stringify([s.seed, s.records, cursor, message, r, offsetMs(), stars.size, strips.size, s.version]);
    if (sig === setlistSig) return;
    setlistSig = sig;
    const speed = r.rate;
    const fast = speed > SPEED_STABLE + 1e-9;
    const off = Math.round(offsetMs());
    const marks = s.records.map((rec, i) => ({
      open: bandOpen(s, Math.floor(i / TRACKS_PER_BAND)),
      cleared: rec.clears > 0,
      tried: rec.attempts > 0,
      s: rec.bestGrade === 'S',
    }));
    const spec = (label: string, value: string, unit: string, cls = '') =>
      `<div><dt>${caps(label, 8)}</dt><dd class="${cls}">${glyphSvg(value, 20, { label: `${value} ${unit}`.trim() })}${
        unit ? `<span aria-hidden="true">${glyphSvg(unit.toUpperCase(), 8, { label: '' })}</span>` : ''
      }</dd></div>`;
    const parts: string[] = [];
    parts.push(`<div class="nl-wrap nl-setgrid"><header class="nl-mast">
      <button type="button" class="nl-back" data-act="computer">${backArrow()}${caps(backLabel(), 10)}</button>
      <h1 class="nl-h1"><span>${caps('Number', 92)}</span><span>${caps('Line', 92)}</span></h1>
      <div class="nl-lede"><b>${caps(`line.c${api!.host === 'solo' ? '' : ' v1'}`, 11)}</b><p>Twelve songs the universe wrote for itself. Tap, or press any key, as each note reaches 0.</p></div>
      ${setlistRuler(marks, TRACKS_PER_BAND, cursor)}
      <dl class="nl-specs">${spec('Speed', `×${speed.toFixed(2)}`, fast ? 'unstable' : '', fast ? 'warn' : '')}${spec('Window', `±${Math.round(r.perfect)}`, 'ms')}${spec(
        'Preview',
        r.approach.toFixed(1),
        's',
      )}${spec('Audio', `${off >= 0 ? '+' : '-'}${Math.abs(off)}`, 'ms')}</dl>
      <div class="nl-tools"><button type="button" class="nl-link" data-act="calibrate">${caps('Calibrate audio', 10)}${kbd('C')}</button>${
        off !== 0 ? `<button type="button" class="nl-link" data-act="reset-offset">${caps('Reset audio', 10)}</button>` : ''
      }</div>
      ${message ? `<p class="nl-msg" role="status">${esc(message)}</p>` : ''}
    </header><div class="nl-list">`);
    for (let b = 0; b < BANDS; b++) {
      const open = bandOpen(s, b);
      const done = clearedIn(s, b);
      const note = open
        ? b + 1 < BANDS
          ? `${done} of ${TRACKS_PER_BAND} cleared${done < CLEARS_TO_OPEN ? `, ${CLEARS_TO_OPEN} open band ${b + 2}` : ''}`
          : `${done} of ${TRACKS_PER_BAND} cleared`
        : `clear ${CLEARS_TO_OPEN} in band ${b} to open (${clearedIn(s, b - 1)} of ${CLEARS_TO_OPEN})`;
      parts.push(`<section class="nl-band${open ? '' : ' locked'}"><h2 class="nl-bandh">${glyphSvg(String(b + 1), 40, { label: `Band ${b + 1}` })}
        <span><b aria-hidden="true">${glyphSvg('BAND', 10, { label: '' })}</b><em>${note}</em></span></h2><ol>`);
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
        parts.push(`<li class="${cls}"><button type="button" class="nl-play" data-play="${i}" ${open ? '' : 'aria-disabled="true"'}>
          <span class="nl-idx" aria-hidden="true">${glyphSvg(String(i + 1).padStart(2, '0'), 17, { label: '' })}</span>
          <span class="nl-mid"><span class="nl-sr">${open ? 'Play' : 'Locked:'} </span><span class="nl-title">${caps(names[i]!, 14)}</span><span class="nl-sr">, </span><span class="nl-note">${sub}</span>${k !== undefined ? `<span class="nl-sr">, ${k.toFixed(1)} stars</span>` : ''}${grade ? `<span class="nl-sr">, best grade ${grade}</span>` : ''}${strips.get(stripKey(s, i)) ?? ''}</span>
          <span class="nl-stars" aria-hidden="true" data-stars="${k !== undefined ? k.toFixed(1) : ''}">${
            k !== undefined ? `${starSticks(k)}<span>${glyphSvg(k.toFixed(1), 14, { label: '' })}${starMark(12)}</span>` : ''
          }</span>
          <span class="nl-grade${grade === 'S' ? ' s' : ''}" aria-hidden="true">${grade ? glyphSvg(grade, 24, { label: '' }) : ''}</span></button>
          <button type="button" class="nl-prac" data-prac="${i}" ${open ? '' : 'aria-disabled="true"'} aria-label="Practice ${esc(names[i]!)}, no fail">${caps('Practice', 9)}</button></li>`);
      }
      parts.push('</ol></section>');
    }
    const idle = idleRate(s, r);
    const cx = complexityOf(s, r);
    parts.push(`<footer class="nl-foot"><p>Hardest clear at A or better: <b>${cx > 0 ? starText(cx) : 'none yet'}</b>.
      ${idle > 0 ? `In the background it plays its best band to itself, <b>${idle.toFixed(1)} beats a second</b>.` : 'Clear a song and it plays its best band to itself in the background.'}</p>
      <p>Practice has no fail and doesn't count. ${kbd('↑')}${kbd('↓')} choose, ${kbd('Enter')} play, ${kbd('P')} practice.</p>${pressMarks()}</footer></div></div>`);
    el.setlist!.innerHTML = parts.join('');
  }

  // ------------------------------------------------------------------ results

  function renderResults(res: Result): void {
    if (res === resultShown) return;
    resultShown = res;
    const s = st();
    const name = titles(s.seed)[res.track]!;
    const info = track(s.seed, res.track);
    const rr = s.run && s.run.track === res.track ? s.run.rules : rules();
    const cleared = res.end === 'cleared';
    const head = cleared ? 'Cleared' : res.end === 'crashed' ? 'Crashed' : 'Failed';
    const prog = Math.round(res.progress * 100);
    const hero = cleared
      ? `<div class="nl-hero${res.grade === 'S' ? ' s' : ''}">${glyphSvg(res.grade ?? '', 200, { weight: 16, label: `Grade ${res.grade ?? ''}` })}</div>`
      : `<div class="nl-hero small">${glyphSvg(`${prog}%`, 120, { label: `${prog}% of the way through` })}</div>`;
    const sub = cleared
      ? `${starText(res.stars)} · ${Math.round(info.song.bpm * rr.rate)} bpm${res.practice ? ' · practice' : ''}`
      : `${res.end === 'crashed' ? 'The scheduler crashed' : 'Health ran out'} ${prog}% of the way through.`;
    const m = Math.round(res.meanErr);
    const lean = Math.abs(m) < 1 ? 'On the beat on average' : `${Math.abs(m)} ms ${m < 0 ? 'early' : 'late'} on average`;
    const hits = res.counts[0] + res.counts[1] + res.counts[2];
    const holds = res.tails + res.broken;
    const fig = (label: string, value: string) => `<div><dt>${caps(label, 8)}</dt><dd>${glyphSvg(value, 26)}</dd></div>`;
    const count = (cls: string, n: number, label: string) => `<li class="${cls}">${glyphSvg(String(n), 30, { label: `${n} ${label}` })}<span aria-hidden="true">${glyphSvg(label.toUpperCase(), 8, { label: '' })}</span></li>`;
    el.results!.innerHTML = `<div class="nl-wrap nl-sheet"><div class="nl-resgrid"><div>
      <p class="nl-kicker${cleared ? '' : ' bad'}">${caps(`${head}${res.practice ? ' · practice' : ''}${res.best ? ' · new best' : ''}`, 11)}</p>${hero}</div>
      <div><h2 class="nl-restitle">${caps(name, 30)}</h2><p class="nl-sub2">${sub}</p>
      <dl class="nl-figs">${fig('Score', res.score.toLocaleString('en-US'))}${fig('Accuracy', pct(res.accuracy))}${fig('Max combo', String(res.maxCombo))}</dl>
      <ol class="nl-counts">${count('p', res.counts[0], 'Perfect')}${count('', res.counts[1], 'Great')}${count('', res.counts[2], 'Good')}${count('', res.counts[3], 'Miss')}</ol>
      ${holds > 0 ? `<p class="nl-holds"><b>${res.tails} of ${holds}</b> holds kept down to the end.</p>` : ''}
      ${hits > 0 ? `<figure class="nl-hist">${histogramLine(res.hist, rr.good, rr.perfect, res.meanErr)}<figcaption>${lean}</figcaption></figure>` : ''}
      ${Math.abs(m) >= 15 && hits >= 20 ? `<p class="nl-msg">Hits lean ${m < 0 ? 'early' : 'late'}. If that's your speakers, calibrate the audio from the setlist.</p>` : ''}
      <div class="nl-actions"><button type="button" class="nl-btn" data-act="retry">${caps('Retry', 12)}${kbd('R')}</button>
        <button type="button" class="nl-btn alt" data-act="close">${caps('Setlist', 12)}${kbd('Esc')}</button></div></div></div></div>`;
  }

  // ------------------------------------------------------------------ calibration

  function renderCalibration(s: NLState): void {
    const taps = s.calib ?? [];
    const hasAudio = !!api!.audio() || api!.frozen;
    const sig = `${taps.join(',')}|${hasAudio}`;
    if (sig === calSig) return;
    calSig = sig;
    const recent = taps.slice(-CAL_TAPS);
    const n = Math.min(CAL_TAPS, taps.length);
    const med = Math.round(calibratedOffset(recent));
    const cells = Array.from({ length: CAL_TAPS }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
    const said = n > 0 ? `${med >= 0 ? '+' : '−'}${Math.abs(med)} ms` : `${CAL_TAPS} taps`;
    el.calibrate!.innerHTML = `<div class="nl-wrap nl-sheet">
      <p class="nl-kicker">${caps('Calibrate audio', 11)}</p>
      <div class="nl-hero small nl-big" role="img" aria-label="${said}">${glyphSvg(n > 0 ? `${med >= 0 ? '+' : '-'}${Math.abs(med)}` : String(CAL_TAPS), 110, { label: '' })}<small aria-hidden="true">${glyphSvg(n > 0 ? 'MS' : 'TAPS', 24, { label: '' })}</small></div>
      ${
        hasAudio
          ? `<p>Tap anywhere, or press any key, on each click. Listen rather than watch.</p>
             <p>${n > 0 ? `${n} of ${CAL_TAPS}: your taps land ${Math.abs(med)} ms ${med < 0 ? 'before' : 'after'} the clicks you hear.` : 'The clicks start after two silent beats.'}</p>`
          : '<p>There is no sound on this device yet, so there is nothing to calibrate. Tap once to wake the audio.</p>'
      }
      ${calibrationLedger(recent, n > 0 ? med : null)}
      <div class="nl-cells" aria-hidden="true">${cells}</div>
      <div class="nl-actions"><button type="button" class="nl-btn" data-act="cal-done" ${n >= CAL_MIN_TAPS ? '' : 'disabled'}>${caps('Use this', 12)}</button>
        <button type="button" class="nl-btn alt" data-act="cal-stop">${caps('Cancel', 12)}${kbd('Esc')}</button></div></div>`;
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
    el.pause!.innerHTML = `<div class="nl-pband"><div class="nl-panel"><h2>${caps('Paused', 76)}</h2><p>${esc(name)}${run.practice ? ', practice' : ''}. The song picks up after a short count.</p>
      <div class="nl-actions"><button type="button" class="nl-btn" data-act="resume">${caps('Resume', 12)}${kbd('Space')}</button>
      <button type="button" class="nl-btn alt" data-act="retry">${caps('Retry', 12)}${kbd('R')}</button>
      <button type="button" class="nl-btn alt" data-act="quit">${caps('Setlist', 12)}${kbd('Q')}</button>
      <button type="button" class="nl-btn alt" data-act="calibrate">${caps('Calibrate', 12)}${kbd('C')}</button>
      <button type="button" class="nl-btn alt" data-act="computer">${caps(api!.host === 'solo' ? 'Menu' : "God's Computer", 12)}</button></div></div></div>`;
  }

  function renderCrash(): void {
    if (el.crash!.dataset.done) return;
    el.crash!.dataset.done = '1';
    el.crash!.innerHTML = `<div class="nl-wrap nl-sheet"><p class="nl-kicker bad">${caps('line.c', 11)}</p>
      <p class="nl-mono">Segmentation fault (core dumped)</p>
      <div class="nl-misprint">${caps('Crashed', 120)}</div>
      <p class="nl-sub2">Past ×${SPEED_STABLE} the scheduler can't keep up: notes drift off the beat, and in the end the line comes apart.
        Bring TEMPO and TIME back inside ×${SPEED_STABLE} together, then restart.</p>
      <div class="nl-actions"><button type="button" class="nl-btn" data-act="restart">${caps('Restart line.c', 12)}</button>
        <button type="button" class="nl-btn alt" data-act="computer">${caps(backLabel(), 12)}</button></div></div>`;
  }

  // ------------------------------------------------------------------ the screens

  function showScreen(next: Screen): void {
    if (next === screen) return;
    const prev = screen;
    screen = next;
    for (const id of ['setlist', 'results', 'calibrate', 'crash'] as const) el[id]!.hidden = id !== next;
    canvas!.style.visibility = next === 'play' ? 'visible' : 'hidden';
    root!.dataset.screen = next;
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
    inkScale = dpr;
    // The paper is the page behind the canvas; the canvas holds only ink.
    c.clearRect(0, 0, W, H);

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

    // The song's number on the setlist, huge and faint, cropped by the bottom-right corner.
    const big = Math.round(Math.min(W * 0.9, H * (small ? 0.34 : 0.62)));
    c.fillStyle = INK;
    c.globalAlpha = 0.055;
    ink(c, String(run.track + 1).padStart(2, '0'), W + big * 0.06, H + big * 0.16, big, { align: 'right' });
    c.globalAlpha = 1;

    // The line: a heavy rule with an arrowhead, a tick and an integer at each
    // beat ahead, a short tick at each half beat.
    c.fillStyle = INK;
    c.fillRect(x0 - 28, lineY - 3, span + 40, 6);
    c.beginPath();
    c.moveTo(x0 + span + 26, lineY);
    c.lineTo(x0 + span + 10, lineY - 9);
    c.lineTo(x0 + span + 10, lineY + 9);
    c.closePath();
    c.fill();
    const ticks = Math.floor(ahead / beat + 1e-6);
    const label = small ? 11 : 13;
    for (let k = 1; k <= ticks; k++) {
      const x = pos((k * beat) / ahead);
      c.fillStyle = INK;
      c.fillRect(Math.round(x) - 1, lineY - 11, 3, 22);
      const xh = pos(((k - 0.5) * beat) / ahead);
      c.fillRect(Math.round(xh) - 0.5, lineY - 7, 1.5, 14);
      c.fillStyle = GREY;
      ink(c, String(k), x + 0.5, lineY + 22 + label, label, { align: 'center', weight: 15 });
    }
    // Zero: the heavy rule, pulsing on the beat.
    c.fillStyle = INK;
    const zw = 6 + 6 * pulse;
    c.fillRect(Math.round(x0 - zw / 2), lineY - 48, Math.round(zw), 96);
    ink(c, '0', x0, lineY + 58 + (small ? 22 : 28), small ? 22 : 28, { align: 'center' });

    // Notes.
    const r = small ? 7 : 9;
    const numSize = small ? 17 : 22;
    let i0 = Math.max(0, run.cursor - 12);
    if (run.hold) i0 = Math.min(i0, run.hold.note);
    let lastBucket = -1;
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
          if (ue > 0) c.fillRect(x0, lineY - 7, pos(ue) - x0, 14);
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
        c.fillRect(x, lineY - 7, Math.max(0, pos(ue) - x), 14);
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
        ink(c, String(bucket), x, lineY - r - 12, numSize, { align: 'center', weight: 18 });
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
    c.fillStyle = INK;

    // The last judgement, over 0.
    const wordY = lineY - (small ? 96 : 118);
    const wordX = x0 + (small ? 70 : 0);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    const age = (now - wordAt) / 1000;
    if (t < 0 && live) {
      const left = Math.ceil(-t / beat - 1e-6);
      if (left <= 4) ink(c, String(left), wordX, wordY, small ? 40 : 56, { align: 'center' });
      c.textAlign = 'left';
      const tx = small ? 16 : x0 + 70;
      const ty = wordY - (small ? 70 : 0);
      const room = W - tx - 16;
      fitCaps(c, titles(s.seed)[run.track]!, tx, ty, small ? 20 : 28, room);
      fitCaps(c, `Band ${Math.floor(run.track / TRACKS_PER_BAND) + 1} · ${Math.round(info.song.bpm * rate)} bpm${run.practice ? ' · practice, no fail' : ''}`, tx, ty + 22, small ? 9 : 11, room, { tracking: 22 });
      fitCaps(c, 'Tap, or press any key, as each note reaches 0', tx, ty + (small ? 38 : 42), small ? 9 : 11, room, { tracking: 22 });
    } else if (word >= 0 && age < WORD_S) {
      // The word pops in over 80 ms, in four sizes, so each size is drawn once.
      const k = Math.min(1, Math.floor((age / 0.08) * 4) / 4);
      const size = (small ? 30 : 42) * (1.12 - 0.12 * k);
      c.globalAlpha = age < WORD_S - 0.15 ? 1 : (WORD_S - age) / 0.15;
      c.fillStyle = word === 0 ? RED : word === 3 || word >= 5 ? GREY : INK;
      ink(c, WORDS[word]!.toUpperCase(), wordX, wordY, size * 0.72, { align: 'center' });
      if ((word === 1 || word === 2) && Math.abs(wordErr) >= 1) {
        drawGlyphs(c, `${Math.abs(Math.round(wordErr))} MS ${wordErr < 0 ? 'EARLY' : 'LATE'}`, wordX, wordY + 20, small ? 9 : 10, { align: 'center', tracking: 20 });
      }
      c.globalAlpha = 1;
      c.fillStyle = INK;
    }

    // Resume count.
    if (run.countdown > 0 && !run.paused) {
      ink(c, String(Math.ceil(run.countdown - 1e-6)), W / 2, lineY - (small ? 110 : 130), small ? 72 : 104, { align: 'center' });
    }

    // Health along the top, a rule with a notch every tenth, clear of the pause button.
    const hx = 16;
    const hw = Math.max(40, W - hx - 64);
    c.fillStyle = FAINT;
    c.fillRect(hx, 20, hw, 8);
    c.fillStyle = run.health < 0.3 ? RED : INK;
    c.fillRect(hx, 20, hw * Math.max(0, Math.min(1, run.health)), 8);
    c.fillStyle = INK;
    for (let k = 0; k <= 10; k++) c.fillRect(Math.round(hx + (hw * k) / 10) - (k % 5 === 0 ? 1 : 0.5), 28, k % 5 === 0 ? 2 : 1, k % 5 === 0 ? 7 : 4);
    if (run.rules.rate > SPEED_STABLE + 1e-9) {
      c.fillStyle = RED;
      c.fillRect(hx, 38, hw * run.instability, 3);
      fitCaps(c, `×${rate.toFixed(2)} past ×${SPEED_STABLE}: scheduler ${Math.floor(run.instability * 100)}% to a crash`, hx, 53, 9, hw, { tracking: 20 });
    }

    // Score and accuracy, top right; title, top left.
    c.fillStyle = INK;
    const scoreSize = small ? 18 : 24;
    drawGlyphs(c, Math.round(run.score).toLocaleString('en-US'), W - 16, 66 + scoreSize, scoreSize, { align: 'right' });
    drawGlyphs(c, pct(accuracy(run)), W - 16, 66 + scoreSize + 10 + (small ? 11 : 13), small ? 11 : 13, { align: 'right', weight: 16 });
    if (!(t < 0 && live)) {
      fitCaps(c, titles(s.seed)[run.track]!, 16, 66 + scoreSize, small ? 11 : 13, W * 0.5);
      const meta = `Band ${Math.floor(run.track / TRACKS_PER_BAND) + 1} · ${Math.round(info.song.bpm * rate)} bpm${run.practice ? ' · practice, no fail' : ''}`;
      fitCaps(c, meta, 16, 66 + scoreSize + 18, small ? 7 : 8, W * 0.55, { tracking: 26 });
    }

    // Combo and multiplier, bottom left.
    const mult = multiplier(run);
    const comboSize = small ? 40 : 60;
    drawGlyphs(c, String(run.combo), 16, H - (small ? 40 : 50), comboSize, { weight: 16 });
    c.fillStyle = mult >= run.rules.comboCap && mult > 1 ? RED : INK;
    ink(c, `COMBO ×${mult}${mult >= run.rules.comboCap ? ' MAX' : ''}`, 16, H - (small ? 22 : 28), small ? 8 : 9, { tracking: 24 });
    c.fillStyle = INK;

    // The song's form along the bottom: a mark at each section, the part heard in ink.
    const len = runLength(chart, run.rules);
    c.fillStyle = FAINT;
    c.fillRect(0, H - 3, W, 3);
    const barSec = info.song.stepSec * 16;
    for (const sec of info.song.sections) {
      const x = Math.round((W * sec.bar * barSec) / len);
      if (x > 0) c.fillRect(x - 1, H - 10, 2, 7);
    }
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
      const grain = paperGrain();
      if (grain) root.style.backgroundImage = `url(${grain})`;
      root.innerHTML = `<canvas class="nl-canvas" role="img" aria-label="Number Line: notes ride the line toward 0"></canvas>
        <button type="button" class="nl-pausebtn" data-act="pause" aria-label="Pause" hidden></button>
        <div class="nl-pause" hidden></div>
        <div class="nl-screen nl-set" hidden></div>
        <div class="nl-screen nl-res" hidden></div>
        <div class="nl-screen nl-cal" hidden></div>
        <div class="nl-screen nl-crash" hidden></div>
        <div class="nl-marks" aria-hidden="true"><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i>
          <span class="nl-colo">${spineText('Number Line · line.c · printed in black and red', 7)}</span></div>`;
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
      sprites.clear();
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
