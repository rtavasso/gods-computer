// Cooldown's renderer: the lane, its units and every telegraph, on a 2D
// canvas. Flat-shaded vectors, translucent telegraphs, blue against orange
// (colour-blind safe), and a shape for every kind of unit so colour is never
// the only cue. It only reads the match; the view owns the canvas.
import { drawGlyphs } from './glyph.ts';
import { HEROES, MAP, RECALL_SECONDS, ROOK, TOWER, type Slot, type Team } from './data.sim.ts';
import { attackDamage, dist, heroOf, isMinion, isStructure, mitigated, structureOpen, unitById, type Match, type Unit } from './match.sim.ts';

export const COLORS = {
  bg: '#0c1016',
  ground: '#161d27',
  groundEdge: '#2a3646',
  grid: 'rgba(150, 180, 220, 0.055)',
  team: ['#2f6fdb', '#e8892b'] as const,
  light: ['#8db8ff', '#ffc27a'] as const,
  dark: ['#163874', '#77400e'] as const,
  text: '#e9e6df',
  dim: '#9aa4b2',
  gold: '#f2c14e',
  heal: '#5fd3b0',
  hurt: '#ff8f7a',
  magic: '#cdb2ff',
  white: '#f4f6fb',
};

// ---------------------------------------------------------------- camera

/** Where the world sits on screen. On a tall screen the lane runs up the screen, your base at the bottom. */
export interface Camera {
  cx: number;
  cy: number;
  /** Pixels per world unit. */
  s: number;
  rot: boolean;
  w: number;
  h: number;
}

export function camera(w: number, h: number, fx: number, fy: number, zoom = 1): Camera {
  const rot = h > w * 1.05;
  const s = (rot ? w / 1150 : Math.min(h / 1350, w / 1600)) * zoom;
  const along = (rot ? h : w) / s;
  const across = (rot ? w : h) / s;
  // A little more of the lane ahead (toward the enemy) than behind.
  const ahead = Math.min(320, along * 0.12);
  const half = along / 2;
  const cx = along >= MAP.length ? MAP.length / 2 : Math.max(half, Math.min(MAP.length - half, fx + ahead));
  const lim = Math.max(0, MAP.baseRadius + 80 - across / 2);
  const cy = Math.max(-lim, Math.min(lim, fy * 0.75));
  return { cx, cy, s, rot, w, h };
}

export function toScreen(c: Camera, x: number, y: number): [number, number] {
  const dx = (x - c.cx) * c.s;
  const dy = (y - c.cy) * c.s;
  return c.rot ? [c.w / 2 + dy, c.h / 2 - dx] : [c.w / 2 + dx, c.h / 2 + dy];
}

export function toWorld(c: Camera, sx: number, sy: number): [number, number] {
  return c.rot ? [c.cx - (sy - c.h / 2) / c.s, c.cy + (sx - c.w / 2) / c.s] : [c.cx + (sx - c.w / 2) / c.s, c.cy + (sy - c.h / 2) / c.s];
}

/** A screen-space drag turned into a world-space direction. */
export function screenDelta(c: Camera, dx: number, dy: number): [number, number] {
  return c.rot ? [-dy / c.s, dx / c.s] : [dx / c.s, dy / c.s];
}

function applyWorld(g: CanvasRenderingContext2D, c: Camera, dpr: number): void {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.translate(c.w / 2, c.h / 2);
  if (c.rot) g.rotate(-Math.PI / 2);
  g.scale(c.s, c.s);
  g.translate(-c.cx, -c.cy);
}

// ---------------------------------------------------------------- what the view hands the renderer

/** The ability being aimed (a held key, or a thumb dragging off its button). */
export interface Aim {
  slot: Slot;
  x: number;
  y: number;
  /** True while a touch drag would cancel on release. */
  cancel?: boolean;
}

/** A short effect: a floating number, a ring, a cleave's arc, a burst. */
export interface Fx {
  kind: 'text' | 'ring' | 'arc' | 'burst';
  x: number;
  y: number;
  /** Real milliseconds. */
  t0: number;
  dur: number;
  color: string;
  text?: string;
  size?: number;
  r?: number;
  ang?: number;
}

export interface Marker {
  x: number;
  y: number;
  t0: number;
  attack: boolean;
}

export interface Scene {
  m: Match;
  /** Your hero's unit id. */
  me: number;
  /** Sim seconds since the last tick, for drawing between ticks. */
  lerp: number;
  /** Real milliseconds now. */
  now: number;
  aim: Aim | null;
  marker: Marker | null;
  fx: readonly Fx[];
}

// ---------------------------------------------------------------- drawing

const TAU = Math.PI * 2;

function pos(u: Unit, lerp: number): [number, number] {
  if (!u.alive || isStructure(u) || lerp <= 0) return [u.x, u.y];
  return [u.x + u.vx * lerp, u.y + u.vy * lerp];
}

function groundPath(g: CanvasRenderingContext2D): void {
  g.beginPath();
  g.rect(120, -MAP.laneHalf, MAP.length - 240, MAP.laneHalf * 2);
  for (const cx of MAP.core) {
    g.moveTo(cx + MAP.baseRadius, 0);
    g.arc(cx, 0, MAP.baseRadius, 0, TAU);
  }
}

function poly(g: CanvasRenderingContext2D, x: number, y: number, r: number, sides: number, rot = 0): void {
  g.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * TAU;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, rot = -Math.PI / 2): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i / 10) * TAU;
    const rr = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}

function visibleBox(c: Camera): { x0: number; x1: number; y0: number; y1: number } {
  const along = (c.rot ? c.h : c.w) / c.s / 2 + 200;
  const across = (c.rot ? c.w : c.h) / c.s / 2 + 200;
  return { x0: c.cx - along, x1: c.cx + along, y0: c.cy - across, y1: c.cy + across };
}

function drawGround(g: CanvasRenderingContext2D, c: Camera): void {
  const box = visibleBox(c);
  g.fillStyle = COLORS.ground;
  groundPath(g);
  g.fill();
  // A faint grid, like the page of an editor.
  g.save();
  groundPath(g);
  g.clip();
  g.strokeStyle = COLORS.grid;
  g.lineWidth = 1.5 / c.s;
  g.beginPath();
  const step = 250;
  for (let x = Math.floor(box.x0 / step) * step; x <= box.x1; x += step) {
    g.moveTo(x, box.y0);
    g.lineTo(x, box.y1);
  }
  for (let y = Math.floor(box.y0 / step) * step; y <= box.y1; y += step) {
    g.moveTo(box.x0, y);
    g.lineTo(box.x1, y);
  }
  g.stroke();
  // The bases and their fountains.
  for (const team of [0, 1] as const) {
    g.fillStyle = team === 0 ? 'rgba(47, 111, 219, 0.07)' : 'rgba(232, 137, 43, 0.07)';
    g.beginPath();
    g.arc(MAP.core[team], 0, MAP.baseRadius, 0, TAU);
    g.fill();
    g.fillStyle = team === 0 ? 'rgba(47, 111, 219, 0.13)' : 'rgba(232, 137, 43, 0.13)';
    g.beginPath();
    g.arc(MAP.fountain[team], 0, MAP.fountainRadius, 0, TAU);
    g.fill();
    g.strokeStyle = COLORS.team[team];
    g.globalAlpha = 0.45;
    g.lineWidth = 3 / c.s;
    g.setLineDash([18 / c.s, 12 / c.s]);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
  }
  // The middle of the lane.
  g.strokeStyle = 'rgba(220, 230, 245, 0.08)';
  g.lineWidth = 4 / c.s;
  g.setLineDash([30 / c.s, 24 / c.s]);
  g.beginPath();
  g.moveTo(MAP.length / 2, -MAP.laneHalf);
  g.lineTo(MAP.length / 2, MAP.laneHalf);
  g.stroke();
  g.setLineDash([]);
  g.restore();
  g.strokeStyle = COLORS.groundEdge;
  g.lineWidth = 3 / c.s;
  groundPath(g);
  g.stroke();
}

function teamFill(team: Team, alpha: number): string {
  return team === 0 ? `rgba(47, 111, 219, ${alpha})` : `rgba(232, 137, 43, ${alpha})`;
}

function lightFill(team: Team, alpha: number): string {
  return team === 0 ? `rgba(141, 184, 255, ${alpha})` : `rgba(255, 194, 122, ${alpha})`;
}

/** Telegraphs: wells, beams and slams fill up as they come due. */
function drawZones(g: CanvasRenderingContext2D, c: Camera, m: Match): void {
  for (const z of m.zones) {
    const p = Math.max(0, Math.min(1, 1 - z.t / Math.max(1e-6, z.total)));
    if (z.kind === 'beam') {
      const ang = Math.atan2(z.y2 - z.y, z.x2 - z.x);
      const len = Math.hypot(z.x2 - z.x, z.y2 - z.y);
      g.save();
      g.translate(z.x, z.y);
      g.rotate(ang);
      g.fillStyle = teamFill(z.team, 0.14);
      g.fillRect(0, -z.r, len, z.r * 2);
      g.fillStyle = teamFill(z.team, 0.24);
      g.fillRect(0, -z.r * p, len, z.r * 2 * p);
      g.strokeStyle = lightFill(z.team, 0.75);
      g.lineWidth = 3 / c.s;
      g.strokeRect(0, -z.r, len, z.r * 2);
      g.restore();
    } else {
      g.fillStyle = teamFill(z.team, 0.13);
      g.beginPath();
      g.arc(z.x, z.y, z.r, 0, TAU);
      g.fill();
      g.fillStyle = teamFill(z.team, 0.22);
      g.beginPath();
      g.arc(z.x, z.y, z.r * p, 0, TAU);
      g.fill();
      g.strokeStyle = lightFill(z.team, 0.8);
      g.lineWidth = 3 / c.s;
      if (z.kind === 'well') g.setLineDash([16 / c.s, 10 / c.s]);
      g.beginPath();
      g.arc(z.x, z.y, z.r, 0, TAU);
      g.stroke();
      g.setLineDash([]);
    }
  }
}

/** The shape an ability covers, from a hero toward a point. */
function abilityShape(g: CanvasRenderingContext2D, u: Unit, x: number, y: number, slot: Slot, c: Camera, fill: string, edge: string): void {
  const def = HEROES[u.h!.def].abilities[slot];
  const ang = Math.hypot(x - u.x, y - u.y) > 1 ? Math.atan2(y - u.y, x - u.x) : u.face;
  const reach = Math.min(def.range, Math.hypot(x - u.x, y - u.y));
  g.fillStyle = fill;
  g.strokeStyle = edge;
  g.lineWidth = 3 / c.s;
  if (def.aim === 'line') {
    g.save();
    g.translate(u.x, u.y);
    g.rotate(ang);
    g.fillRect(0, -def.size, def.range, def.size * 2);
    g.strokeRect(0, -def.size, def.range, def.size * 2);
    g.restore();
  } else if (def.aim === 'cone') {
    const half = u.h!.def === 'rook' ? ROOK.coneHalfAngle : Math.PI / 4;
    g.beginPath();
    g.moveTo(u.x, u.y);
    g.arc(u.x, u.y, def.range, ang - half, ang + half);
    g.closePath();
    g.fill();
    g.stroke();
  } else if (def.aim === 'circle') {
    const px = u.x + Math.cos(ang) * reach;
    const py = u.y + Math.sin(ang) * reach;
    g.beginPath();
    g.arc(px, py, def.size, 0, TAU);
    g.fill();
    g.stroke();
  } else if (def.aim === 'dash') {
    // Charge always goes its full length; Phase Step goes up to it.
    const len = u.h!.def === 'rook' ? def.range : reach;
    const ex = u.x + Math.cos(ang) * len;
    const ey = u.y + Math.sin(ang) * len;
    g.save();
    g.translate(u.x, u.y);
    g.rotate(ang);
    g.fillRect(0, -def.size, len, def.size * 2);
    g.restore();
    g.beginPath();
    g.arc(ex, ey, u.r, 0, TAU);
    g.stroke();
  } else {
    g.beginPath();
    g.arc(u.x, u.y, u.r + 40, 0, TAU);
    g.fill();
    g.stroke();
  }
}

function drawWindups(g: CanvasRenderingContext2D, c: Camera, m: Match): void {
  for (const id of m.heroes) {
    const u = unitById(m, id);
    const cast = u?.h?.cast;
    if (!u || !u.alive || !cast) continue;
    // Supernova's beam is already a zone.
    if (u.h!.def === 'aster' && cast.slot === 3) continue;
    abilityShape(g, u, cast.x, cast.y, cast.slot, c, teamFill(u.team, 0.16), lightFill(u.team, 0.7));
  }
}

function drawAim(g: CanvasRenderingContext2D, c: Camera, me: Unit, aim: Aim): void {
  const def = HEROES[me.h!.def].abilities[aim.slot];
  if (def.range > 0) {
    g.strokeStyle = 'rgba(244, 246, 251, 0.35)';
    g.lineWidth = 2.5 / c.s;
    g.setLineDash([14 / c.s, 10 / c.s]);
    g.beginPath();
    g.arc(me.x, me.y, def.range, 0, TAU);
    g.stroke();
    g.setLineDash([]);
  }
  const fill = aim.cancel ? 'rgba(255, 143, 122, 0.12)' : 'rgba(244, 246, 251, 0.16)';
  const edge = aim.cancel ? 'rgba(255, 143, 122, 0.7)' : 'rgba(244, 246, 251, 0.75)';
  abilityShape(g, me, aim.x, aim.y, aim.slot, c, fill, edge);
}

function drawTowerRanges(g: CanvasRenderingContext2D, c: Camera, m: Match, me: Unit): void {
  if (!me.alive) return;
  for (const t of m.units) {
    if (t.kind !== 'tower' || !t.alive) continue;
    const d = dist(t.x, t.y, me.x, me.y);
    if (d > TOWER.range + 520) continue;
    const onMe = t.target === me.id;
    const alpha = Math.max(0.12, Math.min(0.6, 1 - (d - TOWER.range) / 520));
    g.strokeStyle = t.team === me.team ? lightFill(t.team, alpha * 0.5) : onMe ? 'rgba(255, 143, 122, 0.85)' : lightFill(t.team, alpha);
    g.lineWidth = (onMe ? 5 : 3) / c.s;
    if (!onMe) g.setLineDash([20 / c.s, 14 / c.s]);
    g.beginPath();
    g.arc(t.x, t.y, TOWER.range, 0, TAU);
    g.stroke();
    g.setLineDash([]);
  }
}

function drawStructure(g: CanvasRenderingContext2D, c: Camera, m: Match, u: Unit, now: number): void {
  if (!u.alive) {
    g.fillStyle = 'rgba(120, 130, 145, 0.35)';
    poly(g, u.x, u.y, u.r * 0.8, u.kind === 'core' ? 8 : 6, 0.3);
    g.fill();
    g.strokeStyle = 'rgba(120, 130, 145, 0.5)';
    g.lineWidth = 3 / c.s;
    g.stroke();
    return;
  }
  const sides = u.kind === 'core' ? 8 : 6;
  g.fillStyle = COLORS.dark[u.team];
  poly(g, u.x, u.y, u.r, sides, Math.PI / sides);
  g.fill();
  g.strokeStyle = COLORS.team[u.team];
  g.lineWidth = 6 / c.s;
  g.stroke();
  // A crystal on top that turns slowly; a core's spins faster.
  const spin = (now / 1000) * (u.kind === 'core' ? 0.8 : 0.3);
  g.fillStyle = COLORS.team[u.team];
  poly(g, u.x, u.y, u.r * 0.5, 4, spin);
  g.fill();
  g.fillStyle = COLORS.light[u.team];
  poly(g, u.x, u.y, u.r * 0.22, 4, spin);
  g.fill();
  if (!structureOpen(m, u)) {
    // Protected until the structure in front of it falls.
    g.strokeStyle = 'rgba(244, 246, 251, 0.22)';
    g.lineWidth = 3 / c.s;
    g.setLineDash([10 / c.s, 10 / c.s]);
    g.beginPath();
    g.arc(u.x, u.y, u.r + 24, 0, TAU);
    g.stroke();
    g.setLineDash([]);
  }
}

function drawMinion(g: CanvasRenderingContext2D, c: Camera, u: Unit, x: number, y: number): void {
  g.fillStyle = COLORS.team[u.team];
  g.strokeStyle = COLORS.dark[u.team];
  g.lineWidth = 4 / c.s;
  if (u.kind === 'caster') poly(g, x, y, u.r * 1.2, 3, u.face);
  else if (u.kind === 'siege') poly(g, x, y, u.r * 1.05, 4, u.face + Math.PI / 4);
  else {
    g.beginPath();
    g.arc(x, y, u.r, 0, TAU);
  }
  g.fill();
  g.stroke();
  if (u.windup > 0 || u.atkCd > 0.6) {
    g.fillStyle = COLORS.light[u.team];
    g.beginPath();
    g.arc(x + Math.cos(u.face) * u.r * 0.55, y + Math.sin(u.face) * u.r * 0.55, u.r * 0.25, 0, TAU);
    g.fill();
  }
}

function drawHero(g: CanvasRenderingContext2D, c: Camera, u: Unit, x: number, y: number, mine: boolean, now: number): void {
  const h = u.h!;
  const t = now / 1000;
  // Recall: rings rising into the hero.
  if (h.recall > 0) {
    const p = 1 - h.recall / RECALL_SECONDS;
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.9 + i / 3) % 1;
      g.strokeStyle = lightFill(u.team, 0.55 * (1 - k));
      g.lineWidth = 4 / c.s;
      g.beginPath();
      g.arc(x, y, u.r * (1.9 - k), 0, TAU);
      g.stroke();
    }
    g.strokeStyle = COLORS.light[u.team];
    g.lineWidth = 6 / c.s;
    g.beginPath();
    g.arc(x, y, u.r + 18, -Math.PI / 2, -Math.PI / 2 + p * TAU);
    g.stroke();
  }
  if (h.msBuffT > 0) {
    g.strokeStyle = lightFill(u.team, 0.5);
    g.lineWidth = 4 / c.s;
    for (let i = -1; i <= 1; i++) {
      const a = u.face + Math.PI + i * 0.35;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * (u.r + 10), y + Math.sin(a) * (u.r + 10));
      g.lineTo(x + Math.cos(a) * (u.r + 50), y + Math.sin(a) * (u.r + 50));
      g.stroke();
    }
  }
  g.fillStyle = COLORS.team[u.team];
  g.strokeStyle = mine ? COLORS.white : COLORS.light[u.team];
  g.lineWidth = (mine ? 5 : 4) / c.s;
  g.beginPath();
  g.arc(x, y, u.r, 0, TAU);
  g.fill();
  g.stroke();
  // Facing.
  g.fillStyle = COLORS.light[u.team];
  const fx = x + Math.cos(u.face) * (u.r + 4);
  const fy = y + Math.sin(u.face) * (u.r + 4);
  g.beginPath();
  g.moveTo(fx + Math.cos(u.face) * 22, fy + Math.sin(u.face) * 22);
  g.lineTo(fx + Math.cos(u.face + 2.3) * 14, fy + Math.sin(u.face + 2.3) * 14);
  g.lineTo(fx + Math.cos(u.face - 2.3) * 14, fy + Math.sin(u.face - 2.3) * 14);
  g.closePath();
  g.fill();
  // Each hero's emblem: Aster's star, Rook's block.
  g.fillStyle = 'rgba(244, 246, 251, 0.92)';
  if (h.def === 'aster') star(g, x, y, u.r * 0.6, u.face);
  else {
    poly(g, x, y, u.r * 0.5, 4, u.face + Math.PI / 4);
    g.fill();
    g.fillStyle = COLORS.team[u.team];
    poly(g, x, y, u.r * 0.2, 4, u.face + Math.PI / 4);
  }
  g.fill();
  if (u.shield > 0) {
    g.strokeStyle = 'rgba(244, 246, 251, 0.7)';
    g.lineWidth = Math.min(14, 4 + u.shield / 30) / c.s;
    g.beginPath();
    g.arc(x, y, u.r + 10, 0, TAU);
    g.stroke();
  }
  if (u.slow > 0) {
    g.strokeStyle = 'rgba(141, 200, 255, 0.75)';
    g.lineWidth = 3 / c.s;
    g.setLineDash([6 / c.s, 8 / c.s]);
    g.beginPath();
    g.arc(x, y, u.r + 18, 0, TAU);
    g.stroke();
    g.setLineDash([]);
  }
  if (u.stun > 0) {
    g.fillStyle = COLORS.gold;
    for (let i = 0; i < 3; i++) {
      const a = t * 4 + (i / 3) * TAU;
      star(g, x + Math.cos(a) * (u.r + 22), y + Math.sin(a) * (u.r + 22), 12, a);
      g.fill();
    }
  }
  if (h.mark > 0) {
    g.fillStyle = COLORS.magic;
    star(g, x, y - u.r - 30, 14);
    g.fill();
  }
}

function drawProjectiles(g: CanvasRenderingContext2D, c: Camera, m: Match, lerp: number): void {
  for (const p of m.projectiles) {
    let vx = p.vx;
    let vy = p.vy;
    if (p.target) {
      const t = unitById(m, p.target);
      if (t) {
        const d = Math.max(1, dist(p.x, p.y, t.x, t.y));
        vx = ((t.x - p.x) / d) * p.speed;
        vy = ((t.y - p.y) / d) * p.speed;
      }
    }
    const x = p.x + vx * lerp;
    const y = p.y + vy * lerp;
    const sp = Math.max(1, Math.hypot(vx, vy));
    const r = p.kind === 'bolt' ? 30 : p.kind === 'tower' ? 18 : p.kind === 'auto' ? 11 : 8;
    const trail = p.kind === 'bolt' ? 140 : p.kind === 'tower' ? 90 : 40;
    g.strokeStyle = lightFill(p.team, 0.35);
    g.lineWidth = r * 1.1;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - (vx / sp) * trail, y - (vy / sp) * trail);
    g.stroke();
    g.lineCap = 'butt';
    g.fillStyle = p.kind === 'tower' ? COLORS.white : COLORS.light[p.team];
    if (p.kind === 'bolt') {
      star(g, x, y, r, Math.atan2(vy, vx));
      g.fill();
    } else {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  }
  void c;
}

/** Towers locked on a hero draw a line to them, so you always know when you're the target. */
function drawTowerLines(g: CanvasRenderingContext2D, c: Camera, m: Match, lerp: number): void {
  for (const t of m.units) {
    if (t.kind !== 'tower' || !t.alive || !t.target) continue;
    const v = unitById(m, t.target);
    if (!v?.h || !v.alive) continue;
    const [x, y] = pos(v, lerp);
    g.strokeStyle = lightFill(t.team, 0.75);
    g.lineWidth = 6 / c.s;
    g.beginPath();
    g.moveTo(t.x, t.y);
    g.lineTo(x, y);
    g.stroke();
  }
}

function drawFxWorld(g: CanvasRenderingContext2D, c: Camera, fx: readonly Fx[], now: number): void {
  for (const f of fx) {
    const k = (now - f.t0) / f.dur;
    if (k < 0 || k > 1) continue;
    if (f.kind === 'arc') {
      g.fillStyle = `rgba(244, 246, 251, ${0.35 * (1 - k)})`;
      g.beginPath();
      g.moveTo(f.x, f.y);
      g.arc(f.x, f.y, f.r ?? 300, (f.ang ?? 0) - ROOK.coneHalfAngle, (f.ang ?? 0) + ROOK.coneHalfAngle);
      g.closePath();
      g.fill();
    } else if (f.kind === 'ring') {
      g.strokeStyle = f.color;
      g.globalAlpha = 1 - k;
      g.lineWidth = 6 / c.s;
      g.beginPath();
      g.arc(f.x, f.y, (f.r ?? 80) * (0.4 + k), 0, TAU);
      g.stroke();
      g.globalAlpha = 1;
    } else if (f.kind === 'burst') {
      g.fillStyle = f.color;
      g.globalAlpha = 0.6 * (1 - k);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        const d = (f.r ?? 200) * k;
        g.beginPath();
        g.arc(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, 24 * (1 - k) + 6, 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
    }
  }
}

function drawMarker(g: CanvasRenderingContext2D, c: Camera, mk: Marker, now: number): void {
  const k = (now - mk.t0) / 450;
  if (k < 0 || k > 1) return;
  g.strokeStyle = mk.attack ? `rgba(255, 143, 122, ${1 - k})` : `rgba(141, 230, 190, ${1 - k})`;
  g.lineWidth = 4 / c.s;
  const r = (36 * (1 - k) + 10) / Math.max(0.35, c.s);
  g.beginPath();
  g.arc(mk.x, mk.y, r, 0, TAU);
  g.stroke();
}

// ---------------------------------------------------------------- overlay (screen space, never rotated)

function bar(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, share: number, color: string, extra = 0): void {
  g.fillStyle = 'rgba(8, 10, 14, 0.85)';
  g.fillRect(x - 1, y - 1, w + 2, h + 2);
  g.fillStyle = color;
  g.fillRect(x, y, w * Math.max(0, Math.min(1, share)), h);
  if (extra > 0) {
    g.fillStyle = 'rgba(244, 246, 251, 0.9)';
    const sx = x + w * Math.max(0, Math.min(1, share));
    g.fillRect(sx, y, Math.min(x + w - sx, w * extra), h);
  }
}

function drawOverlay(g: CanvasRenderingContext2D, c: Camera, sc: Scene): void {
  const { m, lerp } = sc;
  const me = unitById(m, sc.me);
  const myHit = me?.alive ? attackDamage(m, me) : 0;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const u of m.units) {
    if (!u.alive) continue;
    const [wx, wy] = pos(u, lerp);
    const [x, y] = toScreen(c, wx, wy);
    if (x < -80 || y < -80 || x > c.w + 80 || y > c.h + 80) continue;
    const top = y - u.r * c.s - (u.h ? 22 : 10);
    const share = u.hp / Math.max(1, u.maxHp);
    if (u.h) {
      const w = 74;
      const mine = u.id === sc.me;
      const color = u.team === 0 ? (mine ? '#5f9bff' : '#3f7fe8') : '#f0923a';
      bar(g, x - w / 2 + 9, top, w - 9, 8, share, color, u.shield / Math.max(1, u.maxHp));
      // The level in a small cut plate at the bar's left end.
      const lx = x - w / 2 - 9;
      g.fillStyle = 'rgba(8, 10, 14, 0.92)';
      g.beginPath();
      g.moveTo(lx + 4, top - 3);
      g.lineTo(lx + 17, top - 3);
      g.lineTo(lx + 17, top + 7);
      g.lineTo(lx + 13, top + 11);
      g.lineTo(lx, top + 11);
      g.lineTo(lx, top + 1);
      g.closePath();
      g.fill();
      drawGlyphs(g, String(u.h.level), lx + 8.5, top + 4, 7, COLORS.text, { weight: 0.16 });
    } else if (isStructure(u)) {
      bar(g, x - 45, top - 6, 90, 7, share, u.team === 0 ? '#3f7fe8' : '#f0923a');
    } else if (isMinion(u)) {
      const killable = me && me.alive && u.team !== me.team && dist(u.x, u.y, me.x, me.y) < 900 && u.hp <= mitigated(u, myHit, 'phys');
      const w = u.kind === 'siege' ? 34 : 26;
      bar(g, x - w / 2, top, w, 4, share, u.team === 0 ? '#3f7fe8' : '#f0923a');
      if (killable) {
        // Your next hit kills it: a last-hit cue.
        g.strokeStyle = COLORS.white;
        g.lineWidth = 1.5;
        g.strokeRect(x - w / 2 - 2, top - 2, w + 4, 8);
      }
    }
  }
  for (const f of sc.fx) {
    if (f.kind !== 'text') continue;
    const k = (sc.now - f.t0) / f.dur;
    if (k < 0 || k > 1) continue;
    const [x, y] = toScreen(c, f.x, f.y);
    g.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    const ty = y - 30 - k * 36;
    // Numbers pop in a little larger, then settle.
    const size = (f.size ?? 14) * 0.72 * (k < 0.12 ? 1.25 - k * 2 : 1);
    drawGlyphs(g, f.text ?? '', x, ty, size, f.color, { halo: 'rgba(6, 8, 12, 0.85)', weight: 0.17 });
    g.globalAlpha = 1;
  }
}

export function drawWorld(g: CanvasRenderingContext2D, c: Camera, dpr: number, sc: Scene): void {
  const { m, lerp, now } = sc;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = COLORS.bg;
  g.fillRect(0, 0, c.w, c.h);
  applyWorld(g, c, dpr);
  drawGround(g, c);
  const me = unitById(m, sc.me) ?? heroOf(m, 0);
  drawTowerRanges(g, c, m, me);
  drawZones(g, c, m);
  drawWindups(g, c, m);
  if (sc.aim && me.alive) drawAim(g, c, me, sc.aim);
  if (sc.marker) drawMarker(g, c, sc.marker, now);
  const box = visibleBox(c);
  for (const u of m.units) if (isStructure(u)) drawStructure(g, c, m, u, now);
  for (const u of m.units) {
    if (!u.alive || !isMinion(u)) continue;
    const [x, y] = pos(u, lerp);
    if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) continue;
    drawMinion(g, c, u, x, y);
  }
  drawTowerLines(g, c, m, lerp);
  for (const id of m.heroes) {
    const u = unitById(m, id);
    if (!u?.alive) continue;
    const [x, y] = pos(u, lerp);
    drawHero(g, c, u, x, y, id === sc.me, now);
  }
  drawProjectiles(g, c, m, lerp);
  drawFxWorld(g, c, sc.fx, now);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawOverlay(g, c, sc);
}

/** A still backdrop for the menus: the whole lane, dimmed. */
export function drawBackdrop(g: CanvasRenderingContext2D, w: number, h: number, dpr: number, now: number, m: Match | null): void {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = COLORS.bg;
  g.fillRect(0, 0, w, h);
  const rot = h > w * 1.05;
  const along = rot ? h : w;
  const s = (along / MAP.length) * 1.15;
  const c: Camera = { cx: MAP.length / 2 + Math.sin(now / 9000) * 300, cy: 0, s, rot, w, h };
  applyWorld(g, c, dpr);
  drawGround(g, c);
  if (m) for (const u of m.units) if (isStructure(u)) drawStructure(g, c, m, u, now);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const fade = g.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, 'rgba(12, 16, 22, 0.55)');
  fade.addColorStop(1, 'rgba(12, 16, 22, 0.92)');
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
}

// ---------------------------------------------------------------- minimap

/** The whole lane, small: structures, minions as dots, heroes, and what the camera sees. */
export function drawMinimap(g: CanvasRenderingContext2D, w: number, h: number, dpr: number, m: Match, me: number, cam: Camera | null, rot: boolean): void {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const along = rot ? h : w;
  const across = rot ? w : h;
  const pad = 4;
  const k = (along - pad * 2) / MAP.length;
  const ky = (across - pad * 2) / (MAP.baseRadius * 2);
  const at = (x: number, y: number): [number, number] => {
    const a = pad + x * k;
    const b = across / 2 + y * ky;
    return rot ? [b, along - a] : [a, b];
  };
  g.fillStyle = 'rgba(12, 16, 22, 0.82)';
  g.fillRect(0, 0, w, h);
  // The lane.
  g.fillStyle = '#222c39';
  const [lx0, ly0] = at(120, -MAP.laneHalf);
  const [lx1, ly1] = at(MAP.length - 120, MAP.laneHalf);
  g.fillRect(Math.min(lx0, lx1), Math.min(ly0, ly1), Math.abs(lx1 - lx0), Math.abs(ly1 - ly0));
  for (const cx of MAP.core) {
    const [x, y] = at(cx, 0);
    g.beginPath();
    g.ellipse(x, y, rot ? MAP.baseRadius * ky : MAP.baseRadius * k, rot ? MAP.baseRadius * k : MAP.baseRadius * ky, 0, 0, TAU);
    g.fill();
  }
  for (const u of m.units) {
    if (!isStructure(u)) continue;
    const [x, y] = at(u.x, u.y);
    const r = u.kind === 'core' ? 5 : 4;
    if (u.alive) {
      g.fillStyle = COLORS.team[u.team];
      g.fillRect(x - r, y - r, r * 2, r * 2);
    } else {
      g.strokeStyle = 'rgba(160, 170, 185, 0.6)';
      g.lineWidth = 1;
      g.strokeRect(x - r + 0.5, y - r + 0.5, r * 2 - 1, r * 2 - 1);
    }
  }
  for (const u of m.units) {
    if (!u.alive || !isMinion(u)) continue;
    const [x, y] = at(u.x, u.y);
    g.fillStyle = COLORS.light[u.team];
    g.fillRect(x - 1, y - 1, 2, 2);
  }
  for (const id of m.heroes) {
    const u = unitById(m, id);
    if (!u?.alive) continue;
    const [x, y] = at(u.x, u.y);
    g.fillStyle = COLORS.team[u.team];
    g.strokeStyle = id === me ? COLORS.white : COLORS.light[u.team];
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, 4.5, 0, TAU);
    g.fill();
    g.stroke();
  }
  if (cam) {
    const box = visibleBox(cam);
    const [x0, y0] = at(box.x0 + 200, Math.max(-MAP.baseRadius, box.y0 + 200));
    const [x1, y1] = at(box.x1 - 200, Math.min(MAP.baseRadius, box.y1 - 200));
    g.strokeStyle = 'rgba(244, 246, 251, 0.55)';
    g.lineWidth = 1;
    g.strokeRect(Math.min(x0, x1) + 0.5, Math.min(y0, y1) + 0.5, Math.abs(x1 - x0), Math.abs(y1 - y0));
  }
}

/** A minimap point back to the world. */
export function minimapToWorld(w: number, h: number, rot: boolean, px: number, py: number): [number, number] {
  const along = rot ? h : w;
  const across = rot ? w : h;
  const pad = 4;
  const k = (along - pad * 2) / MAP.length;
  const ky = (across - pad * 2) / (MAP.baseRadius * 2);
  const a = rot ? along - py : px;
  const b = rot ? px : py;
  return [(a - pad) / k, (b - across / 2) / ky];
}

