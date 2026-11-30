// Momentum's runner physics: a fixed 120 Hz step, pure and deterministic.
//
// The runner is a circle (radius 0.4 m) on one-sided segments. On the ground
// it moves as a speed along the surface, so slopes trade height for speed and
// back without loss, and crests launch it when it's going too fast to stay
// down. In the air it's a free body with air control. Holding the grapple
// hooks the best ceiling anchor in range and swings as a pendulum; letting go
// keeps the swing's speed.
//
// Determinism: the step uses only + − × ÷ and sqrt (IEEE 754 rounds those the
// same on every machine), and draws randomness (tunnelling) from a seeded
// generator passed in. Same inputs, same rules, same positions.
import { nextFloat, type RngState } from '../../core/rng.ts';
import { segsNear, type Seg, type Track } from './track.sim.ts';

export const HZ = 120;
export const DT = 1 / HZ;

/** Buttons, as a bitmask. */
export const LEFT = 1;
export const RIGHT = 2;
export const JUMP = 4;
export const SLIDE = 8;
export const GRAPPLE = 16;
export const BUTTONS = LEFT | RIGHT | JUMP | SLIDE | GRAPPLE;

/** Events a step can report, as a bitmask (for the view and the fiction). */
export const EV_JUMP = 1;
export const EV_LAND = 2;
export const EV_WALLJUMP = 4;
export const EV_ATTACH = 8;
export const EV_RELEASE = 16;
export const EV_CLIP = 32;
export const EV_BONK = 64;
export const EV_LAUNCH = 128;

/** The physics constants God can edit (local constants, plus GRAVITY from the build). */
export interface Rules {
  /** 1 = as written, 0 = ice. Scales ground friction and braking. */
  friction: number;
  /** Multiplies air acceleration. */
  airControl: number;
  /** Longest rope, metres. */
  grappleLength: number;
  /** Multiplies g. */
  gravity: number;
}

export const DEFAULT_RULES: Rules = { friction: 1, airControl: 0.3, grappleLength: 7, gravity: 1 };

/** Starting numbers from the spec, tuned (see docs/universes/momentum.md). */
export const TUNE = {
  radius: 0.4,
  g: 9.8,
  runAccel: 30,
  runSpeed: 9,
  /** Uphill, run speed falls by this share of the slope's sine. */
  uphill: 0.6,
  /** Ground friction (m/s²) at FRICTION 1 with no input. */
  groundFriction: 8,
  /** Running faster than run speed bleeds this much (m/s²) at FRICTION 1. */
  overspeed: 3,
  /** Braking (input against motion): brake × FRICTION + brakeFloor. */
  brake: 24,
  brakeFloor: 6,
  /** Sliding multiplies friction by this. */
  slideFriction: 0.2,
  /** Air acceleration (m/s²) per unit of AIR_CONTROL. */
  airAccel: 40,
  /** Soft drag above this speed: −softDrag × (v − softCap) m/s². */
  softCap: 25,
  softDrag: 0.5,
  jump: 6.5,
  /** A jump off a downslope still pops at least this share of a jump. */
  jumpMin: 0.75,
  /** Letting go of jump while rising multiplies vertical speed by this. */
  jumpCut: 0.5,
  wallKickX: 5,
  wallKickY: 6,
  coyote: 0.1,
  jumpBuffer: 0.12,
  wallGrace: 0.12,
  wallSlideMax: 4,
  /** Above this speed a wall contact may tunnel through. */
  clipFrom: 40,
  /** Swinging: share of air acceleration that pumps the swing. */
  pump: 0.5,
  minRope: 1,
  /** Surfaces with a normal this upright or more are floors. */
  landNy: 0.4,
  /** Contacts with a normal this sideways or more are walls. */
  wallNx: 0.7,
  /** A crest sharper than this (cos of the turn) always launches. */
  sharpCos: 0.7071,
  /** A crest holds the runner while v²·turn/length ≤ g·ny·stick + stickAdd. */
  stick: 1.25,
  stickAdd: 3,
  /** Longest sub-move in the air, so nothing tunnels by accident. */
  maxMove: 0.15,
};

export interface Runner {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Ground segment, or −1 in the air. */
  seg: number;
  /** Distance along the ground segment from its start. */
  s: number;
  /** Speed along the ground segment's tangent (signed). */
  gs: number;
  /** Anchor index the rope is on, or −1. */
  rope: number;
  ropeLen: number;
  /** Swing energy per unit mass, kept exact while nothing else acts. */
  ropeE: number;
  facing: number;
  sliding: boolean;
  /** Seconds since leaving the ground. */
  airT: number;
  /** May still jump off the ledge just left (left by walking, not by jumping). */
  coyote: boolean;
  /** Seconds left of a buffered jump press. */
  jumpBuf: number;
  /** A jump is rising and letting go of jump cuts it. */
  jumpCut: boolean;
  /** Sideways direction of the last wall's normal, 0 if none. */
  wallN: number;
  /** Seconds since touching that wall. */
  wallT: number;
  /** Segment being tunnelled through, or −1. */
  clip: number;
  /** Buttons held last step. */
  held: number;
  /** Metres travelled. */
  dist: number;
  clips: number;
  /** Hit something this step (the swing's energy is re-read, not kept). */
  collided: boolean;
}

export function newRunner(x: number, y: number): Runner {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    seg: -1,
    s: 0,
    gs: 0,
    rope: -1,
    ropeLen: 0,
    ropeE: 0,
    facing: 1,
    sliding: false,
    airT: 0,
    coyote: false,
    jumpBuf: 0,
    jumpCut: false,
    wallN: 0,
    wallT: 99,
    clip: -1,
    held: 0,
    dist: 0,
    clips: 0,
    collided: false,
  };
}

export function cloneRunner(r: Runner): Runner {
  return { ...r };
}

/** Speed in m/s. */
export function speedOf(r: Runner): number {
  return Math.sqrt(r.vx * r.vx + r.vy * r.vy);
}

/** Probability that a wall contact at this speed tunnels through. */
export function clipChance(speed: number): number {
  if (speed <= TUNE.clipFrom) return 0;
  const k = (speed - TUNE.clipFrom) / TUNE.clipFrom;
  return Math.min(1, k * k);
}

const near: number[] = [];

/**
 * Advance one 1/120 s step with these buttons held. Returns the events that
 * happened (EV_*). `rng` decides tunnelling; null means walls never tunnel.
 */
export function step(r: Runner, track: Track, rules: Rules, buttons: number, rng: RngState | null): number {
  let ev = 0;
  const pressed = buttons & ~r.held;
  const released = r.held & ~buttons;
  r.held = buttons;
  const g = TUNE.g * rules.gravity;
  const dir = (buttons & RIGHT ? 1 : 0) - (buttons & LEFT ? 1 : 0);
  if (dir !== 0) r.facing = dir;
  if (pressed & JUMP) r.jumpBuf = TUNE.jumpBuffer;
  const x0 = r.x;
  const y0 = r.y;

  if (r.clip >= 0 && !overlaps(r, track.segs[r.clip]!)) r.clip = -1;

  // Grapple: hold to hook the best anchor in range, let go to release.
  if (released & GRAPPLE && r.rope >= 0) {
    r.rope = -1;
    ev |= EV_RELEASE;
  }
  if (buttons & GRAPPLE && r.rope < 0) {
    const a = pickAnchor(r, track, rules);
    if (a >= 0) {
      attach(r, track, a, g);
      ev |= EV_ATTACH;
    }
  }

  // Jumps: off the ground (or just after leaving it), or off a wall.
  if (r.jumpBuf > 0 && r.rope < 0) {
    if (r.seg >= 0 || (r.coyote && r.airT <= TUNE.coyote)) {
      let vx = r.vx;
      let vy = r.vy;
      if (r.seg >= 0) {
        const sg = track.segs[r.seg]!;
        vx = r.gs * sg.tx;
        vy = r.gs * sg.ty;
      }
      r.seg = -1;
      r.vx = vx;
      r.vy = Math.max(vy + TUNE.jump, TUNE.jump * TUNE.jumpMin);
      r.airT = 0;
      r.coyote = false;
      r.jumpCut = true;
      r.jumpBuf = 0;
      ev |= EV_JUMP;
    } else if (r.wallN !== 0 && r.wallT <= TUNE.wallGrace) {
      r.vx = r.wallN * TUNE.wallKickX;
      r.vy = Math.max(r.vy, TUNE.wallKickY);
      r.facing = r.wallN;
      r.wallN = 0;
      r.wallT = 99;
      r.jumpCut = false;
      r.jumpBuf = 0;
      ev |= EV_WALLJUMP;
    }
  }

  if (r.seg >= 0) ev |= groundStep(r, track, rules, dir, buttons, g, rng);
  else ev |= airStep(r, track, rules, dir, buttons, g, rng);

  if (r.jumpBuf > 0) r.jumpBuf = Math.max(0, r.jumpBuf - DT);
  const dx = r.x - x0;
  const dy = r.y - y0;
  r.dist += Math.sqrt(dx * dx + dy * dy);
  return ev;
}

function towardZero(v: number, amount: number): number {
  if (v > amount) return v - amount;
  if (v < -amount) return v + amount;
  return 0;
}

function groundStep(r: Runner, track: Track, rules: Rules, dir: number, buttons: number, g: number, rng: RngState | null): number {
  const sg = track.segs[r.seg]!;
  r.sliding = (buttons & SLIDE) !== 0;
  r.airT = 0;
  r.wallT += DT;
  let gs = r.gs;
  const slope = -g * sg.ty;
  if (r.sliding) {
    gs = towardZero(gs + slope * DT, TUNE.groundFriction * rules.friction * TUNE.slideFriction * DT);
  } else if (dir === 0) {
    gs = towardZero(gs + slope * DT, TUNE.groundFriction * rules.friction * DT);
  } else {
    const along = dir * gs;
    // Running uphill is slower; downhill, gravity does the work.
    const uphill = Math.max(0, dir * sg.ty);
    const top = TUNE.runSpeed * (1 - TUNE.uphill * uphill);
    if (along < 0) gs += dir * (TUNE.brake * rules.friction + TUNE.brakeFloor) * DT;
    else if (along < top) {
      gs += dir * TUNE.runAccel * DT;
      if (dir * gs > top) gs = dir * top;
    } else gs -= dir * Math.min(along - top, TUNE.overspeed * rules.friction * DT);
    gs += slope * DT;
  }
  const sp = Math.abs(gs);
  if (sp > TUNE.softCap) gs -= Math.sign(gs) * Math.min(sp - TUNE.softCap, TUNE.softDrag * (sp - TUNE.softCap) * DT);
  r.gs = gs;
  return moveGround(r, track, gs * DT, g, rng);
}

/** Put a grounded runner's centre on its segment. */
function placeOnGround(r: Runner, sg: Seg): void {
  r.x = sg.ax + sg.tx * r.s + sg.nx * TUNE.radius;
  r.y = sg.ay + sg.ty * r.s + sg.ny * TUNE.radius;
  r.vx = r.gs * sg.tx;
  r.vy = r.gs * sg.ty;
}

function leaveGround(r: Runner, vx: number, vy: number, walked: boolean): void {
  r.seg = -1;
  r.vx = vx;
  r.vy = vy;
  r.airT = 0;
  r.coyote = walked;
  r.jumpCut = false;
}

/**
 * What happens crossing from segment `a` into `b` moving with direction
 * (d1 → d2): stay grounded (maybe losing speed into a sharp corner) or launch.
 */
function crossVertex(r: Runner, a: Seg, b: Seg, forward: boolean, g: number): 'stay' | 'launch' {
  if (b.ny < TUNE.landNy) return 'launch';
  const f = forward ? 1 : -1;
  const d1x = a.tx * f;
  const d1y = a.ty * f;
  const d2x = b.tx * f;
  const d2y = b.ty * f;
  const cos = d1x * d2x + d1y * d2y;
  const bend = d2x * a.nx + d2y * a.ny;
  if (bend < 0) {
    // A crest: launch if it's sharp, or if gravity can't hold the runner to it.
    if (cos < TUNE.sharpCos) return 'launch';
    const turn = Math.sqrt(Math.max(0, 2 * (1 - cos)));
    const len = Math.min(4, (a.len + b.len) / 2);
    const need = (r.gs * r.gs * turn) / len;
    const hold = g * a.ny * TUNE.stick + TUNE.stickAdd;
    return need > hold ? 'launch' : 'stay';
  }
  // A valley: smooth ones keep every bit of speed, sharp ones cost the part into the corner.
  if (cos < TUNE.sharpCos) r.gs *= Math.max(0, cos);
  return 'stay';
}

/**
 * Where along `a` the runner's circle meets `b`, the steep piece joined at a's
 * end (forward) or start, when that corner is a wall in the way: a concave
 * corner the runner can't run up. Null when b is a floor or the corner is an
 * edge to fall off.
 */
function wallStop(a: Seg, b: Seg | null, forward: boolean): number | null {
  if (!b || b.ny >= TUNE.landNy) return null;
  const f = forward ? 1 : -1;
  if (f * (b.tx * a.nx + b.ty * a.ny) <= 0) return null;
  const tn = a.tx * b.nx + a.ty * b.ny;
  if (Math.abs(tn) < 1e-6) return null;
  const at = (forward ? a.len : 0) + (TUNE.radius * (1 - (a.nx * b.nx + a.ny * b.ny))) / tn;
  return Math.min(a.len, Math.max(0, at));
}

/** Running into the wall joined to the ground: stop against it (or, fast enough, tunnel). */
function hitJoinedWall(r: Runner, sg: Seg, wall: number, wb: Seg, rng: RngState | null): boolean {
  const impact = Math.abs(r.gs * (sg.tx * wb.nx + sg.ty * wb.ny));
  if (Math.abs(wb.nx) >= TUNE.wallNx) {
    if (tryClip(r, wall, Math.abs(r.gs), impact, rng)) return false;
    r.wallN = Math.sign(wb.nx);
    r.wallT = 0;
  }
  r.gs = 0;
  return true;
}

function moveGround(r: Runner, track: Track, delta: number, g: number, rng: RngState | null): number {
  const segs = track.segs;
  let id = r.seg;
  let s = r.s + delta;
  for (let guard = 0; guard < 16; guard++) {
    const sg = segs[id]!;
    // A wall joined at the end of this piece stops the runner short of the corner.
    if (sg.next >= 0 && sg.next !== r.clip) {
      const stop = wallStop(sg, segs[sg.next]!, true);
      if (stop !== null && s > stop && hitJoinedWall(r, sg, sg.next, segs[sg.next]!, rng)) s = stop;
    }
    if (sg.prev >= 0 && sg.prev !== r.clip) {
      const stop = wallStop(sg, segs[sg.prev]!, false);
      if (stop !== null && s < stop && hitJoinedWall(r, sg, sg.prev, segs[sg.prev]!, rng)) s = stop;
    }
    if (s > sg.len) {
      const nid = sg.next;
      const nb = nid >= 0 ? segs[nid]! : null;
      if (!nb || crossVertex(r, sg, nb, true, g) === 'launch') {
        r.s = sg.len;
        placeOnGround(r, sg);
        leaveGround(r, r.gs * sg.tx, r.gs * sg.ty, true);
        return EV_LAUNCH | airMove(r, track, (s - sg.len) / Math.max(1e-9, Math.abs(r.gs)), rng);
      }
      s -= sg.len;
      id = nid;
      continue;
    }
    if (s < 0) {
      const pid = sg.prev;
      const pb = pid >= 0 ? segs[pid]! : null;
      if (!pb || crossVertex(r, sg, pb, false, g) === 'launch') {
        r.s = 0;
        placeOnGround(r, sg);
        leaveGround(r, r.gs * sg.tx, r.gs * sg.ty, true);
        return EV_LAUNCH | airMove(r, track, -s / Math.max(1e-9, Math.abs(r.gs)), rng);
      }
      s += pb.len;
      id = pid;
      continue;
    }
    break;
  }
  r.seg = id;
  r.s = Math.min(segs[id]!.len, Math.max(0, s));
  placeOnGround(r, segs[id]!);
  return groundContacts(r, track, rng);
}

/** While grounded: walls and ceilings of other pieces, and stepping onto another floor. */
function groundContacts(r: Runner, track: Track, rng: RngState | null): number {
  const R = TUNE.radius;
  const segs = track.segs;
  const own = segs[r.seg]!;
  let ev = 0;
  for (let iter = 0; iter < 3; iter++) {
    segsNear(track, r.x - R - 0.1, r.y - R - 0.1, r.x + R + 0.1, r.y + R + 0.1, near);
    let hit = -1;
    let depth = 0;
    let mx = 0;
    let my = 0;
    for (const id of near) {
      if (id === r.seg || id === own.next || id === own.prev || id === r.clip) continue;
      const c = contact(r, segs[id]!);
      if (c && c.depth > depth) {
        hit = id;
        depth = c.depth;
        mx = c.mx;
        my = c.my;
      }
    }
    if (hit < 0) break;
    const o = segs[hit]!;
    if (o.ny >= TUNE.landNy && my >= TUNE.landNy) {
      // Running onto another floor: carry the speed onto it.
      const vx = r.gs * own.tx;
      const vy = r.gs * own.ty;
      r.seg = hit;
      r.s = Math.min(o.len, Math.max(0, (r.x - o.ax) * o.tx + (r.y - o.ay) * o.ty));
      r.gs = vx * o.tx + vy * o.ty;
      placeOnGround(r, o);
      return ev;
    }
    const sg = segs[r.seg]!;
    let vx = r.gs * sg.tx;
    let vy = r.gs * sg.ty;
    const vn = vx * mx + vy * my;
    if (vn < 0) {
      if (Math.abs(mx) >= TUNE.wallNx && tryClip(r, hit, Math.abs(r.gs), -vn, rng)) {
        ev |= EV_CLIP;
        continue;
      }
      vx -= vn * mx;
      vy -= vn * my;
      r.gs = vx * sg.tx + vy * sg.ty;
    }
    if (Math.abs(mx) >= TUNE.wallNx) {
      r.wallN = Math.sign(mx);
      r.wallT = 0;
    }
    // Back off along the surface, away from what was hit.
    const back = depth * (mx * sg.tx + my * sg.ty);
    r.s = Math.min(sg.len, Math.max(0, r.s + back));
    placeOnGround(r, sg);
    if (Math.abs(back) < 1e-9) break;
  }
  return ev;
}

interface Contact {
  depth: number;
  mx: number;
  my: number;
}

/** Overlap of the runner's circle with a segment's solid side, if any. */
function contact(r: Runner, sg: Seg): Contact | null {
  const R = TUNE.radius;
  const px = r.x - sg.ax;
  const py = r.y - sg.ay;
  const sd = px * sg.nx + py * sg.ny;
  if (sd < 0 || sd >= R) return null;
  let u = px * sg.tx + py * sg.ty;
  u = u < 0 ? 0 : u > sg.len ? sg.len : u;
  const dx = r.x - (sg.ax + sg.tx * u);
  const dy = r.y - (sg.ay + sg.ty * u);
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return null;
  const d = Math.sqrt(d2);
  if (d < 1e-9) return { depth: R, mx: sg.nx, my: sg.ny };
  return { depth: R - d, mx: dx / d, my: dy / d };
}

function overlaps(r: Runner, sg: Seg): boolean {
  const R = TUNE.radius;
  const px = r.x - sg.ax;
  const py = r.y - sg.ay;
  let u = px * sg.tx + py * sg.ty;
  u = u < 0 ? 0 : u > sg.len ? sg.len : u;
  const dx = r.x - (sg.ax + sg.tx * u);
  const dy = r.y - (sg.ay + sg.ty * u);
  return dx * dx + dy * dy < (R + 0.05) * (R + 0.05);
}

/** A hard wall contact above clipFrom may tunnel through. Rolls once per impact. */
function tryClip(r: Runner, seg: number, speed: number, impact: number, rng: RngState | null): boolean {
  if (!rng || speed <= TUNE.clipFrom || impact < 2) return false;
  if (nextFloat(rng) >= clipChance(speed)) return false;
  r.clip = seg;
  r.clips += 1;
  return true;
}

function airStep(r: Runner, track: Track, rules: Rules, dir: number, buttons: number, g: number, rng: RngState | null): number {
  r.sliding = (buttons & SLIDE) !== 0;
  r.airT += DT;
  r.wallT += DT;
  r.vy -= g * DT;
  const acc = TUNE.airAccel * rules.airControl;
  if (dir !== 0) {
    if (r.rope >= 0) r.vx += dir * acc * TUNE.pump * DT;
    else {
      const along = dir * r.vx;
      if (along < TUNE.runSpeed) {
        r.vx += dir * acc * DT;
        if (dir * r.vx > TUNE.runSpeed) r.vx = dir * TUNE.runSpeed;
      }
    }
  }
  // Pressing into a wall while falling slows the fall.
  if (r.rope < 0 && r.wallT < 0.05 && dir !== 0 && dir === -r.wallN && r.vy < -TUNE.wallSlideMax) r.vy = -TUNE.wallSlideMax;
  if (r.jumpCut) {
    if (!(buttons & JUMP)) {
      if (r.vy > 0) r.vy *= TUNE.jumpCut;
      r.jumpCut = false;
    } else if (r.vy <= 0) r.jumpCut = false;
  }
  let dragged = false;
  const sp = Math.sqrt(r.vx * r.vx + r.vy * r.vy);
  if (sp > TUNE.softCap) {
    const k = Math.max(0, sp - Math.min(sp - TUNE.softCap, TUNE.softDrag * (sp - TUNE.softCap) * DT)) / sp;
    r.vx *= k;
    r.vy *= k;
    dragged = true;
  }
  const ev = airMove(r, track, DT, rng);
  if (r.rope >= 0) {
    const a = track.anchors[r.rope]!;
    if (dir === 0 && !dragged && !(ev & (EV_BONK | EV_CLIP)) && !r.collided) {
      // A free swing keeps its energy exactly.
      const v2 = 2 * (r.ropeE - g * (r.y - a.y));
      const s2 = r.vx * r.vx + r.vy * r.vy;
      if (v2 > 0 && s2 > 1e-12) {
        const k = Math.sqrt(v2 / s2);
        r.vx *= k;
        r.vy *= k;
      }
    } else r.ropeE = 0.5 * (r.vx * r.vx + r.vy * r.vy) + g * (r.y - a.y);
  }
  r.collided = false;
  return ev;
}

/** Move through the air for `time` seconds in short sub-moves, resolving contacts. */
function airMove(r: Runner, track: Track, time: number, rng: RngState | null): number {
  if (!(time > 0)) return 0;
  let ev = 0;
  const dist = Math.sqrt(r.vx * r.vx + r.vy * r.vy) * time;
  const n = Math.min(64, Math.max(1, Math.ceil(dist / TUNE.maxMove)));
  const sub = time / n;
  for (let i = 0; i < n; i++) {
    r.x += r.vx * sub;
    r.y += r.vy * sub;
    ev |= resolveAir(r, track, rng);
    if (r.rope >= 0) ropeConstraint(r, track);
    if (r.seg >= 0) {
      ev |= EV_LAND;
      break;
    }
  }
  return ev;
}

function ropeConstraint(r: Runner, track: Track): void {
  const a = track.anchors[r.rope]!;
  const dx = r.x - a.x;
  const dy = r.y - a.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d <= r.ropeLen || d < 1e-9) return;
  const ux = dx / d;
  const uy = dy / d;
  r.x = a.x + ux * r.ropeLen;
  r.y = a.y + uy * r.ropeLen;
  const vr = r.vx * ux + r.vy * uy;
  if (vr > 0) {
    r.vx -= vr * ux;
    r.vy -= vr * uy;
  }
}

function resolveAir(r: Runner, track: Track, rng: RngState | null): number {
  const R = TUNE.radius;
  const segs = track.segs;
  let ev = 0;
  for (let iter = 0; iter < 4; iter++) {
    segsNear(track, r.x - R - 0.1, r.y - R - 0.1, r.x + R + 0.1, r.y + R + 0.1, near);
    let hit = -1;
    let best: Contact | null = null;
    for (const id of near) {
      if (id === r.clip) continue;
      const c = contact(r, segs[id]!);
      if (c && (!best || c.depth > best.depth)) {
        best = c;
        hit = id;
      }
    }
    if (!best) break;
    const sg = segs[hit]!;
    const vn = r.vx * best.mx + r.vy * best.my;
    if (r.rope < 0 && sg.ny >= TUNE.landNy && best.my >= TUNE.landNy && vn <= 0.5) {
      // Land: keep the part of the velocity along the floor.
      r.seg = hit;
      r.gs = r.vx * sg.tx + r.vy * sg.ty;
      r.s = Math.min(sg.len, Math.max(0, (r.x - sg.ax) * sg.tx + (r.y - sg.ay) * sg.ty));
      r.wallN = 0;
      r.jumpCut = false;
      placeOnGround(r, sg);
      return ev | EV_LAND;
    }
    if (vn < 0 && Math.abs(best.mx) >= TUNE.wallNx && tryClip(r, hit, Math.sqrt(r.vx * r.vx + r.vy * r.vy), -vn, rng)) {
      ev |= EV_CLIP;
      continue;
    }
    r.x += best.mx * best.depth;
    r.y += best.my * best.depth;
    if (vn < 0) {
      r.vx -= vn * best.mx;
      r.vy -= vn * best.my;
      r.collided = true;
      if (best.my < -0.4) {
        r.jumpCut = false;
        ev |= EV_BONK;
      }
    }
    if (Math.abs(best.mx) >= TUNE.wallNx) {
      r.wallN = Math.sign(best.mx);
      r.wallT = 0;
    }
  }
  return ev;
}

/** The anchor the grapple would hook now, or −1: in range, above, preferring the one furthest ahead. */
export function pickAnchor(r: Runner, track: Track, rules: Rules): number {
  const L2 = rules.grappleLength * rules.grappleLength;
  let motion = r.vx;
  if (r.seg >= 0) motion = r.gs * track.segs[r.seg]!.tx;
  const ahead = Math.abs(motion) > 1 ? Math.sign(motion) : r.facing;
  let best = -1;
  let score = -Infinity;
  const as = track.anchors;
  for (let i = 0; i < as.length; i++) {
    const a = as[i]!;
    const dx = a.x - r.x;
    const dy = a.y - r.y;
    if (dy < 0.5) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 > L2 || d2 < TUNE.minRope * TUNE.minRope) continue;
    const sc = dx * ahead;
    if (sc > score) {
      score = sc;
      best = i;
    }
  }
  return best;
}

function attach(r: Runner, track: Track, i: number, g: number): void {
  if (r.seg >= 0) {
    const sg = track.segs[r.seg]!;
    r.vx = r.gs * sg.tx;
    r.vy = r.gs * sg.ty;
    r.seg = -1;
    r.airT = 0;
    r.coyote = false;
  }
  const a = track.anchors[i]!;
  const dx = r.x - a.x;
  const dy = r.y - a.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const ux = dx / d;
  const uy = dy / d;
  // Swing direction: perpendicular to the rope, the way the runner is going.
  const tx = -uy;
  const ty = ux;
  let along = r.vx * tx + r.vy * ty;
  if (Math.abs(along) < 1e-6) along = tx * r.facing;
  const sgn = along >= 0 ? 1 : -1;
  const sp = Math.sqrt(r.vx * r.vx + r.vy * r.vy);
  r.vx = sgn * tx * sp;
  r.vy = sgn * ty * sp;
  r.rope = i;
  r.ropeLen = d;
  r.ropeE = 0.5 * sp * sp + g * (r.y - a.y);
  r.jumpCut = false;
  r.collided = false;
}
