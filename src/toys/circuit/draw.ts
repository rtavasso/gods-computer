// The circuit toy's look: a green circuit board in chunky pixels, copper traces,
// parts drawn in code, and pulses of light. Everything here is a pure function
// of the run and of how far into the current tick we are, so a frozen frame
// (screenshots) is the same every time: effects are drawn from each event's
// age, with their scatter seeded from the event itself.
import {
  type Chip,
  COLS,
  DX,
  DY,
  E,
  type Kind,
  N,
  type Part,
  PARTS,
  type Pins,
  pinCell,
  type Pulse,
  ROWS,
  type Run,
  type RunEvent,
  S,
  type Side,
  sides,
  TOY_PINS,
  W,
} from './sim.ts';

/** Board geometry in art pixels; the page scales it by a whole number. */
export const CELL = 12;
export const ML = 18;
export const MR = 18;
export const MT = 9;
export const MB = 3;
export const BW = ML + COLS * CELL + MR;
export const BH = MT + ROWS * CELL + MB;
/** The forecast strip, in art pixels. */
export const FW = BW;
export const FH = 14;

export const COLOR = {
  mask: '#0d3a2b',
  maskDk: '#082a1f',
  maskLt: '#14513d',
  edge: '#05190f',
  copper: '#b8752e',
  copperLt: '#e8ab5e',
  copperDk: '#6e4318',
  silk: '#e6eee2',
  silkDim: '#8fb09e',
  gold: '#d8b448',
  goldLt: '#f6de8a',
  goldDk: '#8a6c1c',
  char: '#2a221d',
  soot: 'rgba(14, 9, 6, 0.62)',
} as const;

type Ctx = CanvasRenderingContext2D;

const rect = (c: Ctx, x: number, y: number, w: number, h: number, color: string) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};

// ---- silkscreen lettering: a 3x5 font, only the letters the board prints ----

const FONT: Record<string, string> = {
  A: '010101111101101',
  B: '110101110101110',
  C: '011100100100011',
  D: '110101101101110',
  E: '111100110100111',
  F: '111100110100100',
  G: '011100101101011',
  I: '111010010010111',
  N: '101111111111101',
  O: '010101101101010',
  R: '110101110101101',
  S: '011100010001110',
  T: '111010010010010',
  U: '101101101101111',
  '1': '010110010010111',
  '2': '110001010100111',
  '3': '110001010001110',
  '4': '101101111001001',
  '5': '111100110001110',
  '6': '011100110101010',
  '0': '010101101101010',
  H: '101101111101101',
  K: '101101110101101',
  L: '100100100100111',
  M: '101111111101101',
  P: '110101110100100',
  V: '101101101101010',
  W: '101101111111101',
  X: '101101010101101',
  Y: '101101010010010',
  '7': '111001010010010',
  '8': '010101010101010',
  '9': '010101011001110',
};

export function silk(c: Ctx, text: string, x: number, y: number, color: string = COLOR.silk): number {
  let at = x;
  for (const ch of text) {
    if (ch === ' ') {
      at += 2;
      continue;
    }
    const g = FONT[ch];
    if (g) {
      for (let i = 0; i < 15; i++) if (g[i] === '1') rect(c, at + (i % 3), y + Math.floor(i / 3), 1, 1, color);
    }
    at += 4;
  }
  return at - x - 1;
}

export const silkWidth = (text: string): number => [...text].reduce((w, ch) => w + (ch === ' ' ? 2 : 4), 0) - 1;

// ---- cells and parts ----

export const cellX = (x: number): number => ML + x * CELL;
export const cellY = (y: number): number => MT + y * CELL;
/** Centre of a cell, or of a pin just off the board. */
export const centreX = (x: number): number => cellX(x) + CELL / 2;
export const centreY = (y: number): number => cellY(y) + CELL / 2;

/** Draw in a cell's own 12x12 space, laid across (west to east); `down` turns it to run north to south. */
function inCell(c: Ctx, x0: number, y0: number, down: boolean) {
  return (lx: number, ly: number, w: number, h: number, color: string) =>
    down ? rect(c, x0 + ly, y0 + lx, h, w, color) : rect(c, x0 + lx, y0 + ly, w, h, color);
}

function trace(c: Ctx, x0: number, y0: number, side: Side, color: string, light: string) {
  // A 2-pixel copper trace from the cell's centre to one side, lit on its upper or left edge.
  if (side === N) {
    rect(c, x0 + 5, y0, 2, 7, color);
    rect(c, x0 + 5, y0, 1, 7, light);
  } else if (side === S) {
    rect(c, x0 + 5, y0 + 5, 2, 7, color);
    rect(c, x0 + 5, y0 + 5, 1, 7, light);
  } else if (side === E) {
    rect(c, x0 + 5, y0 + 5, 7, 2, color);
    rect(c, x0 + 5, y0 + 5, 7, 1, light);
  } else {
    rect(c, x0, y0 + 5, 7, 2, color);
    rect(c, x0, y0 + 5, 7, 1, light);
  }
}

export interface PartLook {
  blown?: boolean;
  /** 0..1: how full a capacitor is. */
  charge?: number;
  /** 0..1: a resistor glowing from the heat it just took. */
  glow?: number;
}

/** One part in the cell whose top-left corner is (x0, y0). */
export function drawPart(c: Ctx, part: Part, x0: number, y0: number, look: PartLook = {}): void {
  const blown = !!look.blown;
  const cu = blown ? COLOR.copperDk : COLOR.copper;
  const cuLt = blown ? COLOR.copperDk : COLOR.copperLt;
  for (const s of sides(part)) trace(c, x0, y0, s, cu, cuLt);
  const down = part.turn % 2 === 1;
  const p = inCell(c, x0, y0, down);
  switch (part.kind) {
    case 'wire':
      break;
    case 'chip':
      drawChipBody(c, part.chip, sides(part)[0]!, x0, y0, blown);
      break;
    case 'splitter':
      rect(c, x0 + 4, y0 + 4, 4, 4, blown ? COLOR.char : COLOR.gold);
      rect(c, x0 + 4, y0 + 4, 4, 1, blown ? COLOR.char : COLOR.goldLt);
      rect(c, x0 + 5, y0 + 5, 2, 2, blown ? '#000' : COLOR.goldDk);
      break;
    case 'resistor': {
      const body = blown ? COLOR.char : '#d9c08c';
      p(2, 3, 8, 6, blown ? '#120d0a' : '#7d6438');
      p(3, 4, 6, 4, body);
      if (!blown) {
        p(3, 4, 6, 1, '#efdcb2');
        p(4, 4, 1, 4, '#7b3f1d');
        p(6, 4, 1, 4, '#c0392b');
        p(8, 4, 1, 4, COLOR.gold);
        if (look.glow && look.glow > 0) {
          c.globalAlpha = Math.min(1, look.glow);
          p(3, 4, 6, 4, '#ff5a2a');
          c.globalAlpha = 1;
        }
      }
      break;
    }
    case 'capacitor': {
      p(3, 1, 6, 10, blown ? '#120d0a' : '#10264d');
      p(4, 2, 4, 8, blown ? COLOR.char : '#2f5fa8');
      if (!blown) {
        p(7, 2, 1, 8, '#8fb0e6');
        p(4, 2, 4, 1, '#c8d6ee');
        const fill = Math.round(Math.max(0, Math.min(1, look.charge ?? 0)) * 6);
        if (fill > 0) {
          // Charge fills from the side it lets out of; drawn as a bar of light.
          p(5, 9 - fill, 2, fill, '#ffe066');
        }
      }
      break;
    }
    case 'clamp': {
      p(2, 3, 7, 6, blown ? '#120d0a' : '#000');
      p(3, 4, 5, 4, blown ? COLOR.char : '#262626');
      if (!blown) {
        p(6, 4, 1, 4, '#c9ced6');
        p(3, 4, 5, 1, '#4a4a4a');
      }
      // Ground: a stem and three bars below the body.
      const g = blown ? COLOR.silkDim : COLOR.silk;
      p(5, 9, 1, 1, g);
      p(3, 10, 5, 1, g);
      p(4, 11, 3, 1, g);
      break;
    }
  }
  if (blown) {
    // Scorch round the centre and a broken trace.
    c.fillStyle = COLOR.soot;
    c.fillRect(x0 + 2, y0 + 3, 8, 6);
    c.fillRect(x0 + 3, y0 + 2, 6, 8);
    rect(c, x0 + 5, y0 + 5, 2, 2, '#000');
  }
}

/** A sealed chip: a black package with its number, and a dot by its IN side. */
function drawChipBody(c: Ctx, chip: Chip, inSide: Side, x0: number, y0: number, blown: boolean): void {
  rect(c, x0 + 1, y0 + 1, 10, 10, blown ? '#120d0a' : '#05070a');
  rect(c, x0 + 2, y0 + 2, 8, 8, blown ? COLOR.char : chip.depth > 1 ? '#2b2140' : '#1d2230');
  if (blown) return;
  rect(c, x0 + 2, y0 + 2, 8, 1, chip.depth > 1 ? '#5a4a86' : '#3d4660');
  // Pin 1: a gold dot on the IN side.
  const dot = [
    [5, 3],
    [8, 5],
    [5, 8],
    [3, 5],
  ][inSide]!;
  rect(c, x0 + dot[0]!, y0 + dot[1]!, 1, 1, COLOR.goldLt);
  const label = String(chip.id % 100);
  silk(c, label, x0 + 6 - Math.ceil(silkWidth(label) / 2), y0 + 4, chip.depth > 1 ? '#d8c8ff' : COLOR.silk);
}

/** A chip on its own, for the chips tray. */
export function drawChipIcon(c: Ctx, chip: Chip): void {
  c.clearRect(0, 0, CELL, CELL);
  rect(c, 0, 0, CELL, CELL, COLOR.mask);
  drawPart(c, { kind: 'chip', turn: 0, chip }, 0, 0);
}

/** A part on its own, for the parts tray: one cell, no board. */
export function drawPartIcon(c: Ctx, kind: Kind): void {
  c.clearRect(0, 0, CELL, CELL);
  rect(c, 0, 0, CELL, CELL, COLOR.mask);
  const turn = kind === 'wire' ? 3 : kind === 'splitter' ? 0 : 0;
  drawPart(c, { kind, turn }, 0, 0);
}

/** The remove tool: a red cross on bare board. */
export function drawRemoveIcon(c: Ctx): void {
  c.clearRect(0, 0, CELL, CELL);
  rect(c, 0, 0, CELL, CELL, COLOR.mask);
  for (let i = 2; i < 10; i++) {
    rect(c, i, i, 1, 1, '#ff6a48');
    rect(c, 11 - i, i, 1, 1, '#ff6a48');
  }
}

// ---- the board ----

function drawBoardBase(c: Ctx, pins: Pins): void {
  // The board, with a hard dark edge and cut corners.
  rect(c, 0, 0, BW, BH, COLOR.edge);
  rect(c, 1, 1, BW - 2, BH - 2, COLOR.mask);
  rect(c, 1, 1, 1, 1, COLOR.edge);
  rect(c, BW - 2, 1, 1, 1, COLOR.edge);
  rect(c, 1, BH - 2, 1, 1, COLOR.edge);
  rect(c, BW - 2, BH - 2, 1, 1, COLOR.edge);
  // Mounting holes.
  for (const [hx, hy] of [
    [3, 3],
    [BW - 6, 3],
    [3, BH - 6],
    [BW - 6, BH - 6],
  ] as const) {
    rect(c, hx, hy, 3, 3, COLOR.goldDk);
    rect(c, hx + 1, hy + 1, 1, 1, COLOR.edge);
  }
  // The grid: a darker well with a via at every corner.
  rect(c, ML - 1, MT - 1, COLS * CELL + 2, ROWS * CELL + 2, COLOR.maskDk);
  rect(c, ML, MT, COLS * CELL, ROWS * CELL, COLOR.mask);
  for (let y = 0; y <= ROWS; y++) for (let x = 0; x <= COLS; x++) rect(c, cellX(x) - (x === COLS ? 1 : 0), cellY(y) - (y === ROWS ? 1 : 0), 1, 1, COLOR.maskLt);
  // Silkscreen: columns A-F, rows 1-6.
  for (let x = 0; x < COLS; x++) silk(c, String.fromCharCode(65 + x), centreX(x) - 1, 2, COLOR.silkDim);
  for (let y = 0; y < ROWS; y++) silk(c, String(y + 1), 3, centreY(y) - 2, COLOR.silkDim);
  // IN: a gold finger and a trace onto the board (pins sit on the left and right edges).
  const iy = centreY(pins.in.at);
  silk(c, 'IN', 8, iy - 7);
  rect(c, 8, iy - 1, ML - 8, 2, COLOR.copper);
  rect(c, 8, iy - 1, ML - 8, 1, COLOR.copperLt);
  rect(c, 7, iy - 2, 3, 4, COLOR.gold);
  rect(c, 7, iy - 2, 3, 1, COLOR.goldLt);
  // OUT: a trace to the lamp.
  const oy = centreY(pins.out.at);
  const ox = ML + COLS * CELL;
  silk(c, 'OUT', ox + 4, oy - 8);
  rect(c, ox, oy - 1, 6, 2, COLOR.copper);
  rect(c, ox, oy - 1, 6, 1, COLOR.copperLt);
}

export interface Frame {
  /** How far into the current tick: 0..1. */
  frac: number;
  /** Parts tinted as the pointer hovers them (edit mode). */
  hover?: number | null;
  /** Draw pulses in flight (off once a run is over). */
  pulses: boolean;
  /** Where IN and OUT sit, before a run starts (a run carries its own). */
  pins?: Pins;
}

/** Ticks since an event, as of the current frame. An event at tick t shows from t + 1. */
const age = (run: Run, e: RunEvent, frac: number) => run.t + frac - (e.t + 1);

function seeded(e: RunEvent, k: number): number {
  // A small hash: the same event always scatters the same way.
  let h = (e.t * 73856093) ^ (e.x * 19349663) ^ (e.y * 83492791) ^ (k * 2654435761);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function pulseTarget(run: Run, p: Pulse): boolean {
  const out = pinCell(run.pins.out);
  if (p.x === out.x && p.y === out.y) return true;
  if (p.x < 0 || p.x >= COLS || p.y < 0 || p.y >= ROWS) return false;
  const i = p.y * COLS + p.x;
  const part = run.board[i];
  if (!part || run.parts[i]!.blown) return false;
  return part.kind === 'chip' ? sides(part)[0] === p.from : sides(part).includes(p.from);
}

function drawPulse(c: Ctx, run: Run, p: Pulse, frac: number, scale: number): void {
  // From the centre of the cell it left to the centre of the cell it enters;
  // a pulse with nowhere to go stops at the edge, where it leaks.
  const fx = centreX(p.x + DX[p.from]);
  const fy = centreY(p.y + DY[p.from]);
  const tx = centreX(p.x);
  const ty = centreY(p.y);
  const reach = pulseTarget(run, p) ? 1 : 0.5;
  if (frac > reach) return;
  const snap = (v: number) => Math.round(v * scale) / scale;
  const at = (f: number) => [snap(fx + (tx - fx) * f), snap(fy + (ty - fy) * f)] as const;
  const big = p.amp >= 6 ? 2 : p.amp >= 3 ? 1.5 : p.amp >= 1 ? 1 : 0.5;
  if (p.surge) {
    for (let k = 3; k >= 1; k--) {
      const f = frac - k * 0.12;
      if (f < 0) continue;
      const [x, y] = at(f);
      c.fillStyle = `rgba(255, 110, 50, ${0.18 * (4 - k)})`;
      c.fillRect(x - big, y - big, big * 2, big * 2);
    }
  }
  const [x, y] = at(frac);
  c.fillStyle = p.surge ? 'rgba(255, 80, 40, 0.5)' : 'rgba(255, 214, 90, 0.42)';
  c.fillRect(x - big - 1.5, y - big - 1.5, big * 2 + 3, big * 2 + 3);
  c.fillStyle = p.surge ? '#ffffff' : '#fff6cc';
  c.fillRect(x - big, y - big, big * 2, big * 2);
}

function edgePoint(e: RunEvent): [number, number] {
  // Where a leak happens: the side of the cell it names.
  const s = e.side ?? W;
  return [centreX(e.x) + (DX[s] * CELL) / 2, centreY(e.y) + (DY[s] * CELL) / 2];
}

function drawEffects(c: Ctx, run: Run, frac: number): void {
  for (let i = run.events.length - 1; i >= 0; i--) {
    const e = run.events[i]!;
    const a = age(run, e, frac);
    if (a > 14) break;
    if (a < 0) continue;
    switch (e.kind) {
      case 'blow': {
        const cx = centreX(e.x);
        const cy = centreY(e.y);
        if (a < 1.2) {
          c.fillStyle = `rgba(255, 245, 210, ${0.85 * (1 - a / 1.2)})`;
          c.fillRect(cx - 8, cy - 8, 16, 16);
        }
        for (let k = 0; k < 16; k++) {
          const life = 5 + seeded(e, k) * 6;
          if (a > life) continue;
          const ang = seeded(e, k + 100) * Math.PI * 2;
          const v = 1.2 + seeded(e, k + 200) * 2.2;
          const x = cx + Math.cos(ang) * v * a;
          const y = cy + Math.sin(ang) * v * a + 0.12 * a * a;
          c.fillStyle = a / life < 0.4 ? '#fff2a8' : a / life < 0.7 ? '#ffb43a' : '#ff5a2a';
          c.fillRect(Math.round(x), Math.round(y), 1, 1);
        }
        break;
      }
      case 'leak': {
        if (a > 3) break;
        const [x, y] = edgePoint(e);
        for (let k = 0; k < 4; k++) {
          const ang = seeded(e, k) * Math.PI * 2;
          const d = a * (0.8 + seeded(e, k + 9));
          c.fillStyle = a < 1.5 ? '#fff2a8' : '#ffb43a';
          c.fillRect(Math.round(x + Math.cos(ang) * d), Math.round(y + Math.sin(ang) * d), 1, 1);
        }
        break;
      }
      case 'ground': {
        if (a > 3) break;
        const part = run.board[e.y * COLS + e.x];
        const down = part ? part.turn % 2 === 1 : false;
        // Sparks run from the body down (or across) into the ground symbol.
        for (let k = 0; k < 3; k++) {
          const f = Math.min(1, (a + k * 0.3) / 2);
          const lx = 4 + k;
          const ly = 7 + f * 4;
          const x = cellX(e.x) + (down ? ly : lx);
          const y = cellY(e.y) + (down ? lx : ly);
          c.fillStyle = '#bfe6ff';
          c.fillRect(Math.round(x), Math.round(y), 1, 1);
        }
        break;
      }
      case 'collide': {
        if (a > 2) break;
        c.fillStyle = `rgba(255, 255, 255, ${0.7 * (1 - a / 2)})`;
        c.fillRect(centreX(e.x) - 3, centreY(e.y) - 3, 6, 6);
        break;
      }
      default:
        break;
    }
  }
}

function drawSmoke(c: Ctx, run: Run, frac: number): void {
  // Blown parts keep smoking for a while.
  for (const e of run.events) {
    if (e.kind !== 'blow' && e.kind !== 'burn') continue;
    const a = age(run, e, frac);
    if (a < 0) continue;
    const fade = Math.max(0, 1 - a / 60);
    if (fade <= 0) continue;
    const cx = e.kind === 'burn' ? ML + COLS * CELL + 8 : centreX(e.x);
    const cy = e.kind === 'burn' ? centreY(run.pins.out.at) : centreY(e.y);
    for (let k = 0; k < 3; k++) {
      const phase = (a + k * 7) % 21;
      const x = cx - 1 + Math.sin(phase * 0.45 + k * 2) * 1.6;
      const y = cy - 2 - phase * 0.55;
      c.fillStyle = `rgba(120, 118, 110, ${0.5 * fade * (1 - phase / 21)})`;
      c.fillRect(Math.round(x), Math.round(y), 2, 2);
    }
  }
}

function drawLamp(c: Ctx, run: Run | null, frac: number, pins: Pins): void {
  const x = ML + COLS * CELL + 6;
  const y = centreY(pins.out.at) - 3;
  rect(c, x - 1, y - 1, 8, 8, COLOR.edge);
  if (run?.burnt) {
    rect(c, x, y, 6, 6, '#1c1c1c');
    rect(c, x + 2, y + 1, 1, 2, '#555');
    rect(c, x + 3, y + 3, 1, 2, '#555');
    return;
  }
  let glow = 0;
  if (run) {
    for (let i = run.events.length - 1; i >= 0; i--) {
      const e = run.events[i]!;
      const a = age(run, e, frac);
      if (a > 4) break;
      if (e.kind === 'lit' && a >= 0) glow = Math.max(glow, 1 - a / 4);
    }
  }
  rect(c, x, y, 6, 6, '#4a1414');
  if (glow > 0) {
    c.fillStyle = `rgba(255, 70, 60, ${0.35 * glow})`;
    c.fillRect(x - 4, y - 4, 14, 14);
    c.globalAlpha = glow;
    rect(c, x, y, 6, 6, '#ff4a3c');
    rect(c, x + 1, y + 1, 2, 2, '#ffd2c8');
    c.globalAlpha = 1;
  } else rect(c, x + 1, y + 1, 1, 1, '#7a2a24');
}

/** The whole board: parts, pulses, effects, the OUT lamp. `scale` is the page's whole-number zoom. */
export function drawBoard(c: Ctx, board: readonly (Part | null)[], run: Run | null, frame: Frame, scale: number): void {
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.imageSmoothingEnabled = false;
  const pins = run?.pins ?? frame.pins ?? TOY_PINS;
  drawBoardBase(c, pins);
  const shown = run ? run.board : board;
  for (let i = 0; i < shown.length; i++) {
    const part = shown[i];
    if (!part) continue;
    const x = i % COLS;
    const y = Math.floor(i / COLS);
    const state = run?.parts[i];
    let glow = 0;
    if (run && part.kind === 'resistor') {
      for (let k = run.events.length - 1; k >= 0; k--) {
        const e = run.events[k]!;
        const a = age(run, e, frame.frac);
        if (a > 5) break;
        if (e.kind === 'heat' && e.x === x && e.y === y && a >= 0) glow = Math.max(glow, Math.min(1, e.amp / 3) * (1 - a / 5));
      }
    }
    if (frame.hover === i && !run) {
      c.fillStyle = 'rgba(230, 238, 226, 0.12)';
      c.fillRect(cellX(x), cellY(y), CELL, CELL);
    }
    drawPart(c, part, cellX(x), cellY(y), {
      blown: state?.blown,
      charge: state ? state.charge / PARTS.capacitor.tolerance : 0,
      glow,
    });
  }
  drawLamp(c, run, frame.frac, pins);
  if (run) {
    drawSmoke(c, run, frame.frac);
    if (frame.pulses) for (const p of run.pulses) drawPulse(c, run, p, frame.frac, scale);
    drawEffects(c, run, frame.frac);
  }
}

// ---- the forecast ----

/** The run's timeline: a mark for each steady pulse, surges as spikes, noise as small ones, heat as a red band, and where the run is now. */
export function drawForecast(c: Ctx, run: Run | null, forecast: Run['forecast'], frac: number, scale: number): void {
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.imageSmoothingEnabled = false;
  rect(c, 0, 0, FW, FH, COLOR.edge);
  rect(c, 1, 1, FW - 2, FH - 2, COLOR.maskDk);
  const x0 = 4;
  const x1 = FW - 4;
  const base = FH - 4;
  const tx = (t: number) => x0 + ((x1 - x0) * t) / forecast.length;
  const now = run ? Math.min(forecast.length, run.t + frac) : 0;
  if (forecast.heat) {
    // Heat: a red wash over the stretch where every part takes less.
    const hx = Math.round(tx(forecast.heat.from));
    rect(c, hx, 2, x1 - hx, FH - 4, '#3a1a12');
    rect(c, hx, 2, 1, FH - 4, '#ff6a48');
  }
  rect(c, x0, base, x1 - x0, 1, COLOR.silkDim);
  const shots = forecast.extra ?? [];
  for (let t = 0; t < forecast.length; t += forecast.period) {
    if (t === forecast.surgeAt || shots.some((x) => x.t === t)) continue;
    const dim = forecast.brownout && t >= forecast.brownout.from;
    rect(c, Math.round(tx(t)), base - (dim ? 1 : 2), 1, dim ? 1 : 2, t < now ? COLOR.gold : dim ? '#5f7a6c' : COLOR.silkDim);
  }
  if (forecast.brownout) {
    // Brownout: the steady pulses drop; a dim bar under them shows where.
    const bx = Math.round(tx(forecast.brownout.from));
    rect(c, bx, base + 2, x1 - bx, 1, '#7d8f86');
  }
  const spikes = forecast.surgeAt >= 0 ? [{ t: forecast.surgeAt, amp: forecast.surgeAmp, surge: true }, ...shots] : [...shots];
  for (const sh of spikes) {
    const sx = Math.round(tx(sh.t));
    const hit = now > sh.t;
    if (sh.surge) {
      rect(c, sx - 1, base - 7, 3, 7, hit ? '#7a2a1a' : '#ff5a3c');
      rect(c, sx, base - 8, 1, 1, hit ? '#7a2a1a' : '#ffb39f');
    } else {
      const h = Math.min(6, 1 + Math.round(sh.amp));
      rect(c, sx, base - h, 1, h, hit ? '#6e5a24' : '#ffc04a');
    }
  }
  if (forecast.deadline !== undefined) {
    // Rush: a dotted line at the tick OUT must light by.
    const dx = Math.round(tx(forecast.deadline));
    for (let y = 2; y < base; y += 2) rect(c, dx, y, 1, 1, now > forecast.deadline ? '#7a2a1a' : '#ff8a6a');
  }
  if (forecast.surgeAt >= 0) {
    // The label sits after the last surge, so a twin surge isn't written over.
    const last = Math.max(forecast.surgeAt, ...shots.filter((x) => x.surge).map((x) => x.t));
    const sx = Math.round(tx(last));
    const label = `SURGE ${forecast.surgeAmp}`;
    const lw = silkWidth(label);
    silk(c, label, Math.min(x1 - lw, sx + 4), base - 8, now > forecast.surgeAt ? COLOR.silkDim : COLOR.silk);
  }
  // Playhead.
  const px = Math.round(tx(now) * scale) / scale;
  c.fillStyle = COLOR.goldLt;
  c.fillRect(px, 2, 1, FH - 4);
}
