// Momentum's own look for everything that isn't the course: the menus, the
// HUD, the medals and the touch pads. Nothing here is a stock web widget.
// The style is race telemetry: slanted plates at the angle of the speed
// lines, one monospace face, numbers on segment displays drawn in SVG, rank
// chevrons for medals, and each track's own course drawn as its card art.
// The colours are the course's: the cool cyan edge light and the heat it
// turns to at speed. All of it is generated here, in code.
import { trackData } from './medals.sim.ts';

/** The slant of plates, digits and speed lines (degrees). */
const SLANT = 12;

export const CSS = `
.mo { --ink:#0a1020; --ink2:#0f1830; --plate:#141f3a; --line:#26365e; --chalk:#eef3ff; --dim:#94a6cf; --faint:#5d6d96;
  --cyan:#5fd4ff; --amber:#ffbe50; --heat:#ff7440; --go:#7dffb0; --stop:#ff8f80;
  --bronze:#d08c4a; --silver:#cfd8e3; --gold:#ffd03c; --dev:#45e6d0;
  position:relative; width:100%; height:100%; min-height:0; overflow:hidden; background:var(--ink); color:var(--chalk);
  font-family: ui-monospace, "SF Mono", "Cascadia Mono", "JetBrains Mono", Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums; user-select:none; -webkit-user-select:none; -webkit-tap-highlight-color:transparent; }
.mo *, .mo *::before, .mo *::after { box-sizing:border-box; }
/* Layers set their own display; hidden has to win, or a hidden overlay eats every click. */
.mo [hidden] { display:none !important; }
.mo canvas { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none; }
.mo-sr { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
.mo-seg { display:block; overflow:visible; }
.mo-seg .off { fill:currentColor; opacity:.08; }
.mo-seg .on { fill:currentColor; }
.mo-heat .on { fill:url(#mo-heat); }
.mo-alpha { height:1em; width:auto; display:inline-block; vertical-align:-0.12em; }
.mo-cap { font-size:11px; font-weight:700; letter-spacing:.16em; text-transform:uppercase; color:var(--dim); }

/* Slanted plate: the background is skewed, the content stays upright. */
.mo-plate { position:relative; isolation:isolate; }
.mo-plate::before { content:""; position:absolute; inset:0; z-index:-1; transform:skewX(-${SLANT}deg);
  background:var(--plate); border:1px solid var(--line); }
.mo-stripe::after { content:""; position:absolute; left:0; right:0; top:-1px; height:3px; transform:skewX(-${SLANT}deg);
  background:linear-gradient(90deg, var(--cyan), var(--amber) 70%, var(--heat)); }

/* Buttons: angled tabs. */
.mo-btn { position:relative; isolation:isolate; appearance:none; border:0; background:none; font:inherit; color:var(--ink);
  font-size:14px; font-weight:800; letter-spacing:.12em; text-transform:uppercase; min-height:48px; padding:0 22px;
  cursor:pointer; touch-action:manipulation; display:inline-flex; align-items:center; gap:10px; }
.mo-btn::before { content:""; position:absolute; inset:0; z-index:-1; transform:skewX(-${SLANT}deg); background:var(--amber);
  box-shadow:4px 4px 0 var(--heat); }
.mo-btn:hover::before { background:#ffd27e; }
.mo-btn:active::before { transform:skewX(-${SLANT}deg) translate(2px,2px); box-shadow:2px 2px 0 var(--heat); }
.mo-btn.alt { color:var(--chalk); }
.mo-btn.alt::before { background:transparent; border:2px solid var(--line); box-shadow:none; }
.mo-btn.alt:hover::before { border-color:var(--cyan); }
.mo-btn kbd { font:inherit; font-size:11px; letter-spacing:.06em; opacity:.6; }
.mo-btn kbd::before { content:"["; } .mo-btn kbd::after { content:"]"; }
.mo-btn:focus-visible, .mo-track:focus-visible, .mo-pad:focus-visible, .mo-pausebtn:focus-visible { outline:none; }
.mo-btn:focus-visible::before, .mo-pausebtn:focus-visible::before { outline:3px solid var(--cyan); outline-offset:3px; }
.mo-track:focus-visible::before { border-color:var(--cyan); }
.mo-btns { display:flex; flex-wrap:wrap; gap:12px 16px; margin-top:18px; padding-left:6px; }

/* HUD */
.mo-hud { position:absolute; left:0; right:0; top:0; display:flex; justify-content:space-between; align-items:flex-start; gap:8px;
  padding:10px 18px 0 70px; pointer-events:none; }
.mo-clock { position:relative; color:var(--chalk); height:34px; filter:drop-shadow(0 2px 0 rgba(0,0,0,.45)); }
.mo-clock svg { height:100%; width:auto; }
.mo-delta { font-size:14px; font-weight:800; letter-spacing:.08em; min-height:1.2em; margin-top:4px; }
.mo-delta.ahead { color:var(--go); } .mo-delta.behind { color:var(--stop); }
.mo-speed { display:grid; justify-items:end; gap:4px; }
.mo-speedrow { display:flex; align-items:flex-end; gap:6px; color:var(--chalk); }
.mo-speednum { height:28px; } .mo-speednum svg { height:100%; width:auto; }
.mo-unit { font-size:11px; font-weight:800; letter-spacing:.14em; color:var(--dim); padding-bottom:2px; }
.mo-tach { display:flex; gap:2px; height:9px; }
.mo-tach i { width:7px; transform:skewX(-${SLANT}deg); background:rgba(238,243,255,.1); }
.mo-tach i.on { background:var(--c); box-shadow:0 0 6px var(--c); }
.mo-target { font-size:12px; font-weight:700; letter-spacing:.1em; text-transform:uppercase; color:var(--dim); display:flex; align-items:center; gap:6px; }
.mo-keys { display:flex; gap:5px; justify-content:flex-end; margin-top:2px; }
.mo-key { position:relative; isolation:isolate; display:inline-flex; align-items:center; justify-content:center; height:20px; min-width:24px; padding:0 6px;
  font-size:10px; font-weight:800; letter-spacing:.1em; color:var(--faint); }
.mo-key::before { content:""; position:absolute; inset:0; z-index:-1; transform:skewX(-${SLANT}deg); border:1px solid currentColor; }
.mo-key svg { width:10px; height:10px; }
.mo-key.on { color:var(--ink); } .mo-key.on::before { background:var(--cyan); border-color:var(--cyan); }
.mo-count { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; pointer-events:none; color:var(--chalk); }
.mo-count svg { height:min(30vw, 150px); width:auto; filter:drop-shadow(0 6px 0 rgba(0,0,0,.4)); }
.mo-word { display:block; height:min(26vw, 132px); filter:drop-shadow(0 6px 0 rgba(0,0,0,.45)); }
.mo-word.small { height:min(14vw, 76px); }
.mo-word svg { height:100%; width:auto; }
.mo-pausebtn { position:absolute; top:10px; left:14px; width:46px; height:40px; appearance:none; border:0; background:none; color:var(--chalk);
  cursor:pointer; isolation:isolate; display:flex; align-items:center; justify-content:center; }
.mo-pausebtn::before { content:""; position:absolute; inset:0; z-index:-1; transform:skewX(-${SLANT}deg); background:rgba(10,16,32,.55); border:2px solid var(--line); }
.mo-pausebtn svg { width:16px; height:16px; }
.mo-hint { position:absolute; left:0; right:0; bottom:12px; display:flex; flex-wrap:wrap; justify-content:center; gap:4px 14px; pointer-events:none;
  font-size:11px; font-weight:700; letter-spacing:.1em; text-transform:uppercase; color:var(--dim); text-shadow:0 1px 0 #000; }
.mo-hint b { color:var(--chalk); font-weight:800; }
.mo.touch .mo-hint { display:none; }

/* Touch pads: hexagonal, with drawn glyphs. */
.mo-pads { position:absolute; left:0; right:0; bottom:0; display:none; justify-content:space-between; align-items:flex-end; padding:14px; gap:12px; pointer-events:none; }
.mo.touch .mo-pads { display:flex; }
.mo-pads .mo-right { display:flex; gap:12px; align-items:flex-end; }
.mo-pad { pointer-events:auto; appearance:none; border:0; padding:0; font:inherit; color:var(--chalk); width:86px; height:78px; cursor:pointer; touch-action:none;
  clip-path:polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%); background:var(--line);
  display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; position:relative; }
.mo-pad::before { content:""; position:absolute; inset:2px; clip-path:inherit; background:rgba(10,16,32,.72); z-index:0; }
.mo-pad > * { position:relative; z-index:1; }
.mo-pad svg { width:30px; height:30px; }
.mo-pad span { font-size:10px; font-weight:800; letter-spacing:.16em; }
.mo-pad.big { width:108px; height:96px; } .mo-pad.big svg { width:38px; height:38px; }
.mo-pad.on { background:var(--cyan); color:var(--ink); } .mo-pad.on::before { background:var(--cyan); }

/* Panels: results and pause. */
.mo-panel { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; padding:60px 16px 16px; overflow:auto;
  background:linear-gradient(180deg, rgba(6,10,20,.4), rgba(6,10,20,.82)); }
.mo-card { position:relative; width:min(560px, 100%); padding:22px 26px 22px; background:var(--ink2);
  clip-path:polygon(0 0, calc(100% - 26px) 0, 100% 26px, 100% 100%, 26px 100%, 0 calc(100% - 26px));
  box-shadow:inset 0 0 0 1px var(--line); }
.mo-card::before { content:""; position:absolute; left:0; top:0; width:58%; height:4px; background:linear-gradient(90deg, var(--cyan), var(--amber), var(--heat)); }
.mo-card h2 { margin:6px 0 2px; font-size:34px; line-height:1; font-weight:400; }
.mo-card p { margin:6px 0; color:#c7d2ee; font-size:13px; line-height:1.5; }
.mo-card p b { color:var(--chalk); }
.mo-res-time { height:58px; margin:8px 0 6px; color:var(--chalk); }
.mo-res-time svg { height:100%; width:auto; }
.mo-res-line { display:flex; align-items:center; gap:10px; flex-wrap:wrap; font-size:13px; color:#c7d2ee; }
.mo-tele { display:grid; grid-template-columns:repeat(auto-fit, minmax(110px, 1fr)); gap:1px; margin-top:14px; background:var(--line); border:1px solid var(--line); }
.mo-tele div { background:var(--ink2); padding:7px 10px; display:grid; gap:2px; }
.mo-tele b { font-size:15px; font-weight:800; letter-spacing:.04em; }
.mo-splits { display:flex; gap:3px; margin-top:10px; height:22px; align-items:stretch; }
.mo-splits span { flex:1 1 0; position:relative; display:flex; align-items:center; justify-content:center; font-size:10px; font-weight:800; letter-spacing:.06em;
  color:var(--ink); isolation:isolate; }
.mo-splits span::before { content:""; position:absolute; inset:0; z-index:-1; transform:skewX(-${SLANT}deg); background:var(--c, var(--cyan)); }

/* Medals: rank chevrons (Developer is a diamond). */
.mo-medal { display:inline-flex; align-items:center; gap:7px; font-size:11px; font-weight:800; letter-spacing:.14em; text-transform:uppercase; white-space:nowrap; }
.mo-medal svg { height:16px; width:auto; overflow:visible; }
.m0 { color:var(--faint); } .m1 { color:var(--bronze); } .m2 { color:var(--silver); } .m3 { color:var(--gold); } .m4 { color:var(--dev); }

/* Track select: the starting grid. */
.mo-select { position:absolute; inset:0; overflow:auto; padding:62px 18px 22px;
  background:
    repeating-linear-gradient(-${90 - SLANT}deg, rgba(95,212,255,.035) 0 2px, transparent 2px 22px),
    radial-gradient(120% 70% at 80% 0%, #1b2a52 0%, transparent 60%),
    linear-gradient(180deg, #0a1020, #0d1328 60%, #1a1030); }
.mo-head { display:flex; align-items:flex-end; justify-content:space-between; gap:12px 20px; flex-wrap:wrap; margin:0 0 18px 4px; }
.mo-select h1 { margin:0; font-size:clamp(40px, 9vw, 72px); line-height:1; font-weight:400; filter:drop-shadow(0 3px 0 rgba(0,0,0,.5)); }
.mo-file { display:block; margin-top:6px; font-size:12px; letter-spacing:.12em; color:var(--cyan); }
.mo-points { display:grid; justify-items:end; gap:4px; }
.mo-points .mo-tach i { width:9px; height:12px; }
.mo-sub { margin:0 0 16px 4px; font-size:12px; letter-spacing:.08em; color:var(--dim); text-transform:uppercase; }
.mo-cup { margin:18px 0 8px 4px; display:flex; align-items:center; gap:10px; }
.mo-cup::after { content:""; flex:1; height:1px; background:linear-gradient(90deg, var(--line), transparent); }
.mo-tracks { display:grid; grid-template-columns:repeat(auto-fill, minmax(280px, 1fr)); gap:14px 22px; padding:0 8px; }
.mo-track { position:relative; isolation:isolate; appearance:none; border:0; background:none; text-align:left; font:inherit; color:var(--chalk);
  padding:12px 16px 12px 18px; min-height:150px; cursor:pointer; display:grid; grid-template-columns:auto 1fr; grid-template-rows:auto auto 1fr auto; column-gap:12px; row-gap:4px;
  touch-action:manipulation; }
.mo-track::before { content:""; position:absolute; inset:0; z-index:-1; transform:skewX(-${SLANT}deg); background:var(--plate); border:1px solid var(--line); }
.mo-track:hover::before { border-color:#3b5288; }
.mo-track.sel::before { border:2px solid var(--cyan); box-shadow:0 0 0 1px rgba(95,212,255,.25), 0 0 18px rgba(95,212,255,.18); }
.mo-track.sel::after { content:""; position:absolute; left:-14px; top:50%; width:0; height:0; border:8px solid transparent; border-left-color:var(--cyan); transform:translateY(-50%); }
.mo-track:disabled { cursor:default; color:var(--dim); }
.mo-track:disabled::before { background:repeating-linear-gradient(-${90 - SLANT}deg, #121b33 0 6px, #0f172c 6px 12px); }
.mo-num { grid-row:1 / span 2; height:40px; color:var(--cyan); align-self:start; }
.mo-num svg { height:100%; width:auto; }
.mo-track:disabled .mo-num { color:var(--faint); }
.mo-tn { font-size:19px; line-height:1.1; color:var(--chalk); padding-top:2px; }
.mo-track:disabled .mo-tn { color:var(--dim); }
.mo-tb { grid-column:2; font-size:12px; line-height:1.4; color:var(--dim); }
.mo-course { grid-column:1 / span 2; height:46px; margin:4px 0 0; color:#1c2a4c; }
.mo-course svg { width:100%; height:100%; display:block; }
.mo-course .gnd { fill:currentColor; } .mo-course .edge { fill:none; stroke:var(--cyan); stroke-width:1.2; vector-effect:non-scaling-stroke; opacity:.85; }
.mo-course .anc { fill:var(--amber); } .mo-course .fin { stroke:var(--heat); stroke-width:2; vector-effect:non-scaling-stroke; }
.mo-track:disabled .mo-course { opacity:.35; } .mo-track:disabled .mo-course .edge { stroke:var(--faint); }
.mo-foot { grid-column:1 / span 2; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:4px 12px; font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--dim); }
.mo-foot b { color:var(--chalk); font-weight:800; }
.mo-lock { display:inline-flex; align-items:center; gap:6px; }
.mo-lock svg { width:12px; height:14px; }
.mo-back { position:absolute; top:12px; left:16px; }
.mo-back .mo-btn { min-height:38px; font-size:12px; padding:0 16px; }
@media (max-width: 520px) {
  .mo-hud { padding-left:66px; padding-right:12px; }
  .mo-clock { height:26px; } .mo-speednum { height:22px; } .mo-tach i { width:5px; }
  .mo-res-time { height:46px; } .mo-card { padding:20px 18px; }
  .mo-tracks { grid-template-columns:1fr; padding:0 6px; }
}
`;

// ---- segment digits ---------------------------------------------------------

const W = 12; // digit cell
const H = 22;
const T = 2.6; // segment thickness
const G = 0.5; // gap between segments
const SEP = 5; // ':' and '.' cell width
const TAN = Math.tan((SLANT * Math.PI) / 180);

function hseg(x1: number, x2: number, y: number): string {
  const h = T / 2;
  return `${x1},${y} ${x1 + h},${y - h} ${x2 - h},${y - h} ${x2},${y} ${x2 - h},${y + h} ${x1 + h},${y + h}`;
}
function vseg(x: number, y1: number, y2: number): string {
  const h = T / 2;
  return `${x},${y1} ${x + h},${y1 + h} ${x + h},${y2 - h} ${x},${y2} ${x - h},${y2 - h} ${x - h},${y1 + h}`;
}
const L = T / 2;
const R = W - T / 2;
const M = H / 2;
/** Segments a to g, as polygons in a W × H cell. */
const SEGS = [
  hseg(L + G, R - G, T / 2), // a
  vseg(R, T / 2 + G, M - G), // b
  vseg(R, M + G, H - T / 2 - G), // c
  hseg(L + G, R - G, H - T / 2), // d
  vseg(L, M + G, H - T / 2 - G), // e
  vseg(L, T / 2 + G, M - G), // f
  hseg(L + G, R - G, M), // g
];
const DIGITS: Record<string, number> = {
  '0': 0b0111111,
  '1': 0b0000110,
  '2': 0b1011011,
  '3': 0b1001111,
  '4': 0b1100110,
  '5': 0b1101101,
  '6': 0b1111101,
  '7': 0b0000111,
  '8': 0b1111111,
  '9': 0b1101111,
  '-': 0b1000000,
  '−': 0b1000000,
  ' ': 0,
};

function isSep(c: string): boolean {
  return c === ':' || c === '.';
}

function cellWidth(c: string): number {
  return isSep(c) ? SEP : W + 2;
}

function cell(c: string, x: number, dyn: boolean): string {
  if (isSep(c)) {
    const cx = x + SEP / 2 - 0.5;
    const dot = (y: number) => `<rect class="on" x="${cx - T / 2}" y="${y - T / 2}" width="${T}" height="${T}"/>`;
    return c === ':' ? dot(H * 0.32) + dot(H * 0.72) : dot(H - T / 2);
  }
  const bits = DIGITS[c] ?? 0;
  return SEGS.map((p, i) => `<polygon${dyn ? ` data-s="${i}"` : ''} class="${bits & (1 << i) ? 'on' : 'off'}" points="${p}" transform="translate(${x},0)"/>`).join('');
}

function svgFrame(width: number, body: string): string {
  const pad = H * TAN + 1;
  return `<svg class="mo-seg" viewBox="${-1} ${-1} ${width + pad + 2} ${H + 2}" aria-hidden="true"><g transform="translate(${pad},0) skewX(-${SLANT})">${body}</g></svg>`;
}

/** A string on a slanted segment display, as SVG markup (static). */
export function seg(text: string): string {
  let x = 0;
  let body = '';
  for (const c of text) {
    body += cell(c, x, false);
    x += cellWidth(c);
  }
  return svgFrame(x - 2, body);
}

/**
 * A live segment display with fixed slots ("9:99.99" or "999.9"), right
 * aligned; changing it only flips segment classes, so it can run every frame.
 */
export class SegLine {
  private readonly slots: (SVGElement[] | null)[] = [];
  private readonly pattern: string;
  private shown = '';
  constructor(host: HTMLElement, pattern: string) {
    this.pattern = pattern;
    let x = 0;
    let body = '';
    for (const c of pattern) {
      body += isSep(c) ? cell(c, x, false) : `<g data-slot>${cell(' ', x, true)}</g>`;
      x += cellWidth(c);
    }
    host.insertAdjacentHTML('afterbegin', svgFrame(x - 2, body));
    const groups = host.querySelectorAll('g[data-slot]');
    let gi = 0;
    for (const c of pattern) {
      if (isSep(c)) this.slots.push(null);
      else this.slots.push(Array.from(groups[gi++]!.querySelectorAll('polygon')) as SVGElement[]);
    }
  }
  set(text: string): void {
    if (text === this.shown) return;
    this.shown = text;
    // Right-align the digits into the pattern's digit slots.
    const digits = text.replace(/[:.]/g, '');
    const n = this.slots.filter((s) => s !== null).length;
    const padded = digits.length >= n ? digits.slice(digits.length - n) : ' '.repeat(n - digits.length) + digits;
    let k = 0;
    for (const s of this.slots) {
      if (!s) continue;
      const bits = DIGITS[padded[k++]!] ?? 0;
      for (let i = 0; i < 7; i++) {
        const want = bits & (1 << i) ? 'on' : 'off';
        if (s[i]!.getAttribute('class') !== want) s[i]!.setAttribute('class', want);
      }
    }
    void this.pattern;
  }
}

// ---- the display face: fourteen segments --------------------------------------

const AW = 14; // letter cell
const AC = AW / 2;
const AL = T / 2;
const AR = AW - T / 2;
function diag(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l = Math.sqrt(dx * dx + dy * dy);
  const nx = (-dy / l) * (T / 2) * 0.9;
  const ny = (dx / l) * (T / 2) * 0.9;
  const f = (v: number) => v.toFixed(2);
  return `${f(x1 + nx)},${f(y1 + ny)} ${f(x2 + nx)},${f(y2 + ny)} ${f(x2 - nx)},${f(y2 - ny)} ${f(x1 - nx)},${f(y1 - ny)}`;
}
const IN = T * 0.75 + G; // diagonals start inside the frame's corner
/** a b c d e f g1 g2 h(TL) i(TC) j(TR) l(BL) m(BC) n(BR) */
const ASEGS = [
  hseg(AL + G, AR - G, T / 2),
  vseg(AR, T / 2 + G, M - G),
  vseg(AR, M + G, H - T / 2 - G),
  hseg(AL + G, AR - G, H - T / 2),
  vseg(AL, M + G, H - T / 2 - G),
  vseg(AL, T / 2 + G, M - G),
  hseg(AL + G, AC - G, M),
  hseg(AC + G, AR - G, M),
  diag(IN, IN, AC - T * 0.5, M - T * 0.6),
  vseg(AC, T / 2 + G + 0.4, M - G),
  diag(AW - IN, IN, AC + T * 0.5, M - T * 0.6),
  diag(IN, H - IN, AC - T * 0.5, M + T * 0.6),
  vseg(AC, M + G, H - T / 2 - G - 0.4),
  diag(AW - IN, H - IN, AC + T * 0.5, M + T * 0.6),
];
const A_NAMES = ['a', 'b', 'c', 'd', 'e', 'f', 'g1', 'g2', 'h', 'i', 'j', 'l', 'm', 'n'];
const A_FONT: Record<string, string> = {
  A: 'a b c e f g1 g2', B: 'a b c d i m g2', C: 'a d e f', D: 'a b c d i m', E: 'a d e f g1 g2', F: 'a e f g1',
  G: 'a c d e f g2', H: 'b c e f g1 g2', I: 'a d i m', J: 'b c d e', K: 'e f g1 j n', L: 'd e f', M: 'b c e f h j',
  N: 'b c e f h n', O: 'a b c d e f', P: 'a b e f g1 g2', Q: 'a b c d e f n', R: 'a b e f g1 g2 n', S: 'a c d f g1 g2',
  T: 'a i m', U: 'b c d e f', V: 'e f l j', W: 'b c e f l n', X: 'h j l n', Y: 'h j m', Z: 'a d j l',
  '0': 'a b c d e f j l', '1': 'b c j', '2': 'a b d e g1 g2', '3': 'a b c d g2', '4': 'b c f g1 g2', '5': 'a c d f g1 g2',
  '6': 'a c d e f g1 g2', '7': 'a b c', '8': 'a b c d e f g1 g2', '9': 'a b c d f g1 g2',
  '-': 'g1 g2', "'": 'i', '/': 'j l', '+': 'g1 g2 i m', ' ': '',
};
const A_BITS: Record<string, number> = {};
for (const [k, v] of Object.entries(A_FONT)) A_BITS[k] = v ? v.split(' ').reduce((b, n) => b | (1 << A_NAMES.indexOf(n)), 0) : 0;

/**
 * Words on the fourteen-segment display face (the game's lettering), as SVG
 * markup. Unlit segments show faintly, as on a real display; `heat` fills
 * the lit ones with the course's cool-to-hot gradient.
 */
export function alpha(text: string, heat = false): string {
  let x = 0;
  let body = '';
  for (const raw of text.toUpperCase()) {
    if (raw === '.' || raw === ':') {
      body += cell(raw, x, false);
      x += SEP;
      continue;
    }
    const bits = A_BITS[raw] ?? 0;
    if (raw === ' ') {
      x += AW * 0.6;
      continue;
    }
    body += ASEGS.map((p, i) => (bits & (1 << i) ? `<polygon class="on" points="${p}" transform="translate(${x},0)"/>` : '')).join('');
    x += AW + 2.4;
  }
  return svgFrame(x - 2.4, body).replace('class="mo-seg"', `class="mo-seg mo-alpha${heat ? ' mo-heat' : ''}"`);
}

/** The gradient the heat lettering uses (once per view). */
export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="mo-heat" x1="0" y1="0" x2="0" y2="${H}" gradientUnits="userSpaceOnUse"><stop offset=".25" stop-color="#eef3ff"/><stop offset=".62" stop-color="#ffbe50"/><stop offset="1" stop-color="#ff7440"/></linearGradient></defs></svg>`;

// ---- medals -----------------------------------------------------------------

/** A medal's emblem: one, two or three rank chevrons, or the Developer's diamond (none: an empty chevron). */
export function medalIcon(m: number): string {
  if (m >= 4) {
    return `<svg viewBox="0 0 18 18" aria-hidden="true"><polygon points="9,0 18,9 9,18 0,9" fill="currentColor"/><polygon points="9,4.5 13.5,9 9,13.5 4.5,9" fill="var(--ink)"/><polygon points="9,7 11,9 9,11 7,9" fill="currentColor"/></svg>`;
  }
  const n = Math.max(1, m);
  const chev = (x: number) => `<polygon points="${x},0 ${x + 5},0 ${x + 11},9 ${x + 5},18 ${x},18 ${x + 6},9" ${m === 0 ? 'fill="none" stroke="currentColor" stroke-width="1.4"' : 'fill="currentColor"'}/>`;
  let body = '';
  for (let i = 0; i < n; i++) body += chev(i * 7);
  return `<svg viewBox="-1 -1 ${11 + (n - 1) * 7 + 2} 20" aria-hidden="true">${body}</svg>`;
}

export function medalBadge(m: number, names: readonly string[]): string {
  return `<span class="mo-medal m${m}">${medalIcon(m)}${m === 0 ? 'No medal' : names[m]}</span>`;
}

// ---- course art -------------------------------------------------------------

const courseCache = new Map<number, string>();
/** A track's course in profile, from its own geometry: ground, blocks, ledges, grapple anchors and the finish. */
export function courseSvg(index: number): string {
  let s = courseCache.get(index);
  if (s) return s;
  const d = trackData(index);
  const finish = d.gates[d.gates.length - 1]!;
  const x0 = d.start[0] - 4;
  const x1 = finish.x + 4;
  let ylo = Infinity;
  let yhi = -Infinity;
  for (const [, y] of d.guide) {
    ylo = Math.min(ylo, y);
    yhi = Math.max(yhi, y);
  }
  for (const [x, y] of d.anchors) if (x >= x0 && x <= x1) yhi = Math.max(yhi, y);
  ylo -= 7;
  yhi += 3;
  const pts = (p: [number, number][]) => p.map(([x, y]) => `${x.toFixed(1)},${(-y).toFixed(1)}`).join(' ');
  let body = '';
  for (const c of d.chains) {
    if (c.kind === 'platform') body += `<polyline class="edge" points="${pts(c.points)}"/>`;
    else {
      body += `<polygon class="gnd" points="${pts(c.points)}"/>`;
      body += `<polyline class="edge" points="${pts(c.kind === 'ground' ? c.points.filter(([, y]) => y > ylo - 20) : c.points)}"/>`;
    }
  }
  for (const [x, y] of d.anchors) body += `<rect class="anc" x="${(x - 0.9).toFixed(1)}" y="${(-y - 0.9).toFixed(1)}" width="1.8" height="1.8" transform="rotate(45 ${x.toFixed(1)} ${(-y).toFixed(1)})"/>`;
  body += `<line class="fin" x1="${finish.x}" x2="${finish.x}" y1="${-finish.y1}" y2="${-finish.y0}"/>`;
  s = `<svg viewBox="${x0} ${-yhi} ${x1 - x0} ${yhi - ylo}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
  courseCache.set(index, s);
  return s;
}

// ---- glyphs -----------------------------------------------------------------

const stroke = 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" stroke-linejoin="miter"';
export const GLYPH = {
  jump: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13 L12 6 L19 13" ${stroke}/><path d="M5 20 L12 13 L19 20" ${stroke} opacity=".55"/></svg>`,
  hook: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 L12 4" ${stroke}/><polygon points="12,1 15,4 12,7 9,4" fill="currentColor"/><path d="M12 7 L7 19" ${stroke} stroke-dasharray="2.6 2.4"/><circle cx="6" cy="20" r="2.6" fill="currentColor"/></svg>`,
  slide: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17 L21 17" ${stroke}/><path d="M6 12 L18 12" ${stroke} opacity=".55"/><path d="M15 6 L21 12 L15 18" ${stroke}/></svg>`,
  left: `<svg viewBox="0 0 10 10" aria-hidden="true"><polygon points="8,0 8,10 1,5" fill="currentColor"/></svg>`,
  right: `<svg viewBox="0 0 10 10" aria-hidden="true"><polygon points="2,0 2,10 9,5" fill="currentColor"/></svg>`,
  pause: `<svg viewBox="0 0 16 16" aria-hidden="true"><polygon points="4,1 8,1 6,15 2,15" fill="currentColor"/><polygon points="11,1 15,1 13,15 9,15" fill="currentColor"/></svg>`,
  lock: `<svg viewBox="0 0 12 14" aria-hidden="true"><path d="M3 6 V4 a3 3 0 0 1 6 0 V6" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="1" y="6" width="10" height="8" fill="currentColor"/></svg>`,
};

// ---- tach ---------------------------------------------------------------------

/** Cells of a tach bar, coloured from the cool edge light to heat. */
export function tachCells(n: number, lit = 0): string {
  const cool = [95, 212, 255];
  const mid = [255, 190, 80];
  const hot = [255, 116, 64];
  let out = '';
  for (let i = 0; i < n; i++) {
    const t = i / Math.max(1, n - 1);
    const [a, b, u] = t < 0.6 ? [cool, mid, t / 0.6] : [mid, hot, (t - 0.6) / 0.4];
    const c = a.map((v, k) => Math.round(v + (b[k]! - v) * u));
    out += `<i${i < lit ? ' class="on"' : ''} style="--c:rgb(${c.join(',')})"></i>`;
  }
  return out;
}
