// Following a recorded line. A track ships the expert's inputs (found offline
// by a beam search, tools/expert.ts) and a slower safe line. Replaying them
// under the default rules gives "marks": where the runner was each time the
// buttons changed. A follower presses each mark's buttons when it passes that
// spot, so the line still works when God changes the physics, and a bot with
// a reaction delay and timing error is a follower whose marks move.
//
// Under the default rules the perfect follower makes exactly the expert's
// inputs, so its time is the expert's time to the tick (a test checks).
import { createRng, nextFloat, type RngState } from '../../core/rng.ts';
import { DEFAULT_RULES, GRAPPLE, HZ, JUMP, LEFT, RIGHT, SLIDE, TUNE, cloneRunner, pickAnchor, speedOf, step, type Rules, type Runner } from './physics.sim.ts';
import { isOver, newRun, press, stepRun, type Run } from './race.sim.ts';
import type { Track } from './track.sim.ts';

export interface Mark {
  /** Halfway between the runner's last two positions when the expert pressed. */
  x: number;
  y: number;
  /** Unit direction of travel there. */
  ux: number;
  uy: number;
  /** Metres moved in that tick (0: standing still, so the mark goes by time). */
  d: number;
  /** Guide progress there. */
  s: number;
  /** Ticks since the previous mark. */
  gap: number;
  /** Buttons held from here. */
  b: number;
  /** The expert kicked off a wall here (part of a chimney climb). */
  wall: boolean;
  /** The anchor the expert hung from here, or −1 (where a let-go mark lets go). */
  rope: number;
}

/** Seed for every run's tunnelling dice (the expert's line never goes fast enough to roll them). */
export const ROUTE_SEED = 1;

/** Replay a line's inputs (tick, buttons pairs, countdown 0) and record its marks. */
export function marksFrom(track: Track, inputs: readonly number[], rules: Rules = DEFAULT_RULES): Mark[] {
  const r = newRun(track, 0, ROUTE_SEED, rules, 0);
  const marks: Mark[] = [];
  let px = r.runner.x;
  let py = r.runner.y;
  let last = 0;
  let i = 0;
  while (!isOver(r) && i < inputs.length) {
    while (i < inputs.length && inputs[i]! <= r.tick) {
      const dx = r.runner.x - px;
      const dy = r.runner.y - py;
      const d = Math.sqrt(dx * dx + dy * dy);
      const moving = d > 1e-3;
      const b = inputs[i + 1]!;
      const ru = r.runner;
      marks.push({
        x: r.runner.x - dx / 2,
        y: r.runner.y - dy / 2,
        ux: moving ? dx / d : 0,
        uy: moving ? dy / d : 0,
        d: moving ? d : 0,
        s: r.progress,
        gap: r.tick - last,
        b,
        wall: (b & JUMP) !== 0 && (r.held & JUMP) === 0 && ru.seg < 0 && ru.rope < 0 && ru.wallN !== 0 && ru.wallT <= TUNE.wallGrace,
        rope: ru.rope,
      });
      last = r.tick;
      press(r, inputs[i + 1]!);
      i += 2;
    }
    px = r.runner.x;
    py = r.runner.y;
    stepRun(r, track);
  }
  return marks;
}

/** How a follower errs. Times in seconds; positive is late. */
export interface Skill {
  /** Mean lateness of every press. */
  delay: number;
  /** Spread of the lateness (σ). */
  jitter: number;
  /** Extra spread on letting go of the grapple. */
  release: number;
}

export const PERFECT: Skill = { delay: 0, jitter: 0, release: 0 };

/** Gaussian-ish from four uniforms (Irwin–Hall), so no transcendental functions. */
function normal(rng: RngState): number {
  return (nextFloat(rng) + nextFloat(rng) + nextFloat(rng) + nextFloat(rng) - 2) * 1.7320508075688772;
}

const REACH = 2.5;
const CATCH_UP = 2.5;
const STALL_TICKS = 45;
/** Ticks blocked before a late press fires anyway. */
const BONK_TICKS = 12;
/** Stopped against a wall this long: climb it. */
const WALL_STALL_TICKS = 40;
/** A stuck follower's jump: held this long. */
const HOP_TICKS = 40;
/** No headway for this long: lost, so pick the line up again where the runner is. */
const LOST_TICKS = 4 * HZ;

export class Follower {
  private i = 0;
  private lastFire = 0;
  private held = 0;
  private falls = 0;
  private pending = false;
  private stall = 0;
  private tap = 0;
  /** Lateness of the current mark, in seconds. */
  private late = 0;
  /** Squared distance to the current mark's spot last tick. */
  private prevD2 = Infinity;
  /** Furthest progress, and when it last grew by half a metre. */
  private best = -Infinity;
  private bestAt = 0;
  private lastLost = -1e9;
  /** Climbing a chimney by feel: guide progress where it ends (−1: not climbing). */
  private climbTo = -1;
  private climbFrom = 0;
  private climbP = 0;
  private wallStall = 0;
  private climbY = 0;
  private kickDir = 1;
  private kickDue = -1;
  private out = 0;
  private readonly rng: RngState | null;
  private readonly track: Track | null;
  /** The way the current swing goes round its anchor (+1 anticlockwise), 0 off the rope. */
  private swingDir = 0;
  /** A pit reflex under way: 1 jumping at a lip, 2 hooking to save a fall, 3 swinging out (0: none). */
  private save = 0;
  private saveAt = 0;
  private saveDue = -1;
  private saveDir = 1;
  /** Lateness drawn for the pit edge coming up, and which pit it was for. */
  private lipLate = 0;
  private lipPit = -1;

  /** The line being followed now (the fallback's, after falling twice in one stretch). */
  marks: readonly Mark[];
  readonly skill: Skill;
  private readonly main: readonly Mark[];
  private readonly fallback: readonly Mark[] | null;
  /** The stretch (next gate) falls are being counted for, and how many. */
  private section = -1;
  private sectionFalls = 0;
  private readonly safeIn: readonly number[];
  /** The stretch the line was last chosen for. */
  private planned = -1;

  constructor(
    marks: readonly Mark[],
    skill: Skill = PERFECT,
    seed = 0,
    fallback: readonly Mark[] | null = null,
    track: Track | null = null,
    /** Stretches (by the gate they lead to) this follower takes the fallback line through from the start. */
    safeIn: readonly number[] = [],
  ) {
    this.track = track;
    this.safeIn = safeIn;
    this.marks = marks;
    this.main = marks;
    this.fallback = fallback && fallback.length > 0 ? fallback : null;
    this.skill = skill;
    this.rng = skill.jitter > 0 || skill.release > 0 || skill.delay !== 0 ? createRng(seed >>> 0) : null;
    this.drawLate();
  }

  get done(): boolean {
    return this.i >= this.marks.length;
  }

  private drawLate(): void {
    this.prevD2 = Infinity;
    const m = this.marks[this.i];
    if (!m || !this.rng) {
      this.late = 0;
      return;
    }
    const prev = this.i > 0 ? this.marks[this.i - 1]!.b : 0;
    const letGo = (prev & GRAPPLE) !== 0 && (m.b & GRAPPLE) === 0;
    const spread = Math.sqrt(this.skill.jitter * this.skill.jitter + (letGo ? this.skill.release * this.skill.release : 0));
    let calm = 1;
    for (let k = 0; k < this.sectionFalls; k++) calm *= 0.6;
    this.late = (this.skill.delay + spread * normal(this.rng)) * calm;
  }

  /** The buttons to hold for the coming tick. */
  next(r: Run): number {
    if (isOver(r)) return this.held;
    const active = Math.max(0, r.tick - r.countdown);
    if (r.falls !== this.falls) {
      this.falls = r.falls;
      this.pending = true;
      // A player who keeps falling at one spot calms down, and after two
      // falls takes the safe way through that stretch.
      if (r.gate !== this.section) {
        this.section = r.gate;
        this.sectionFalls = 0;
      }
      this.sectionFalls += 1;
      if (this.sectionFalls >= 2 && this.fallback && this.rng) this.marks = this.fallback;
    } else if (r.gate !== this.planned && this.rng) {
      // Into a new stretch: the line this follower knows it can make there.
      this.planned = r.gate;
      const want = this.fallback && this.safeIn.includes(r.gate) ? this.fallback : this.main;
      if (want !== this.marks) {
        this.marks = want;
        this.climbTo = -1;
        this.resync(r, active);
      }
    }
    if (r.respawn > 0) return this.held;
    // Back at a checkpoint after a fall: pick the line up again from there.
    if (this.pending) {
      this.pending = false;
      this.resync(r, active);
    }
    const ru = r.runner;
    if (ru.rope < 0) this.swingDir = 0;
    if (this.rng && this.climbing(r, active)) return this.out;
    if (this.rng && this.track && this.pitReflex(r, this.track, active)) return this.out;
    for (let guard = 0; guard < 8 && this.i < this.marks.length; guard++) {
      const m = this.marks[this.i]!;
      if (!this.fires(m, r, active)) break;
      this.held = m.b;
      this.lastFire = active;
      this.i += 1;
      this.drawLate();
    }
    // Stuck against something: a late press whose spot is close fires now
    // (a player who bonks presses what they meant to); otherwise, or when
    // nothing has moved the line on for a while (a chimney climb that fell
    // back down), pick the line up again from here, and failing that, jump.
    if (r.progress > this.best + 0.5) {
      this.best = r.progress;
      this.bestAt = active;
    }
    if (active > 30 && ru.seg >= 0 && speedOf(ru) < 0.3) this.stall += 1;
    else this.stall = 0;
    const m = this.marks[this.i];
    if (this.stall > BONK_TICKS && m && m.d > 0 && (ru.x - m.x) * (ru.x - m.x) + (ru.y - m.y) * (ru.y - m.y) < 4 * REACH * REACH) {
      this.stall = 0;
      this.late = 0;
      this.held = m.b;
      this.lastFire = active;
      this.i += 1;
      this.drawLate();
    } else if (this.stall > STALL_TICKS || active - this.bestAt > LOST_TICKS) {
      this.stall = 0;
      if (this.tap === 0 && active - this.lastLost > LOST_TICKS) {
        this.lastLost = active;
        this.bestAt = active;
        this.resync(r, active);
      } else this.tap = HOP_TICKS;
    }
    if (this.tap > 0) {
      this.tap -= 1;
      // Let go for a tick (so the press is new), then hold the jump.
      return this.tap === HOP_TICKS - 1 ? this.held & ~JUMP : this.held | JUMP;
    }
    return this.held;
  }

  private fires(m: Mark, r: Run, active: number): boolean {
    const since = active - this.lastFire;
    const lateTicks = Math.round(this.late * HZ);
    const ru0 = r.runner;
    if (this.rng && ru0.rope >= 0 && (this.held & GRAPPLE) !== 0 && (m.b & GRAPPLE) === 0 && m.rope >= 0) {
      // On a swing: let go by feel (where the expert let go round its anchor), not by place.
      if (since < 2) return false;
      if (r.progress >= m.s + 2 * CATCH_UP) return true;
      return this.letGo(m, r);
    }
    if (since < Math.floor(m.gap / 2) + Math.max(0, lateTicks)) return false;
    // Well past the spot (by distance along the course): press now, but never
    // sooner after the last press than the expert did (progress can jump
    // where the course doubles back).
    if (r.progress >= m.s + CATCH_UP && since >= m.gap) return true;
    if (m.d === 0) return since >= m.gap + lateTicks;
    const ru = r.runner;
    // The spot moves along the line by how far the expert went in the lateness.
    const shift = m.d * HZ * this.late;
    const dx = ru.x - (m.x + m.ux * shift);
    const dy = ru.y - (m.y + m.uy * shift);
    const reach = Math.max(REACH, 3 * m.d);
    const d2 = dx * dx + dy * dy;
    if (d2 > reach * reach) return false;
    // Past the spot, or passing it by: the closest it will come (a wall-slide
    // under the spot where the expert kicked off still kicks).
    const passing = d2 > this.prevD2 + 1e-9;
    this.prevD2 = d2;
    return dx * m.ux + dy * m.uy >= 0 || passing;
  }

  /**
   * Letting go of a swing the way a player does: when the rope has come round
   * to the angle the expert let go at (moved on by the follower's lateness),
   * or the swing has topped out short of it. Only + − × ÷ and sqrt.
   */
  private letGo(m: Mark, r: Run): boolean {
    const ru = r.runner;
    const anchors = this.track ? this.track.anchors : [];
    const mine = anchors[ru.rope];
    const theirs = anchors[m.rope];
    if (!mine || !theirs) return false;
    let ux = ru.x - mine.x;
    let uy = ru.y - mine.y;
    const ul = Math.sqrt(ux * ux + uy * uy);
    if (ul < 1e-6) return false;
    ux /= ul;
    uy /= ul;
    let ex = m.x - theirs.x;
    let ey = m.y - theirs.y;
    const el = Math.sqrt(ex * ex + ey * ey);
    if (el < 1e-6) return false;
    ex /= el;
    ey /= el;
    // Angular speed (rad/s, anticlockwise positive).
    const w = (ux * ru.vy - uy * ru.vx) / ul;
    if (this.swingDir === 0) this.swingDir = w >= 0 ? 1 : -1;
    // Topped out and swinging back: let go now.
    if (w * this.swingDir < -0.05) return true;
    // The release angle moves on by the lateness (small-angle rotation).
    const th = w * this.late;
    let tx = ex - ey * th;
    let ty = ey + ex * th;
    const tl = Math.sqrt(tx * tx + ty * ty);
    tx /= tl;
    ty /= tl;
    const cross = ux * ty - uy * tx;
    const dot = ux * tx + uy * ty;
    return dot > 0 && cross * this.swingDir <= 0;
  }

  /**
   * Pits by feel, for when the line has gone wrong (too slow for the expert's
   * fling, or off it after a fall): run at an edge and the follower jumps it,
   * late by its reaction; dropping into a pit with an anchor in reach, it
   * hooks it, swings, and lets go on the way up. Returns false when not
   * needed (the line carries on).
   */
  private pitReflex(r: Run, track: Track, active: number): boolean {
    const ru = r.runner;
    const pits = track.data.pits ?? [];
    if (pits.length === 0) return false;
    const go = (d: number) => (d > 0 ? RIGHT : LEFT);
    const keep = this.held & ~(JUMP | GRAPPLE | SLIDE | LEFT | RIGHT);
    const end = (): false => {
      this.save = 0;
      this.saveDue = -1;
      this.resync(r, active);
      return false;
    };
    if (this.save === 1) {
      // Jumping an edge: hold the jump until it stops rising, then back to the line.
      const since = active - this.saveAt;
      if (since > 6 && (ru.seg >= 0 || ru.vy <= 0 || ru.rope >= 0)) return end();
      if (since > HZ) return end();
      this.out = keep | go(this.saveDir) | JUMP;
      return true;
    }
    if (this.save === 2) {
      // Hooking: hold the grapple until it catches.
      if (ru.rope >= 0) {
        this.save = 3;
        this.saveAt = active;
        this.saveDue = -1;
      } else if (ru.seg >= 0 || active - this.saveAt > 0.5 * HZ) return end();
      else {
        this.out = keep | go(this.saveDir) | GRAPPLE;
        return true;
      }
    }
    if (this.save === 3) {
      if (ru.rope < 0) return end();
      const a = track.anchors[ru.rope]!;
      const dx = ru.x - a.x;
      const dy = ru.y - a.y;
      const l = Math.sqrt(dx * dx + dy * dy);
      const w = l > 1e-6 ? (dx * ru.vy - dy * ru.vx) / (l * l) : 0;
      if (this.swingDir === 0) this.swingDir = w >= 0 ? 1 : -1;
      // On the way up, well forward of the anchor, or topped out: let go (late by the reaction).
      const forward = l > 1e-6 ? (dx * this.saveDir) / l : 0;
      const ready = (forward > 0.6 && ru.vy > 0) || w * this.swingDir < -0.05 || active - this.saveAt > 3 * HZ;
      if (ready && this.saveDue < 0) this.saveDue = active + Math.max(0, Math.round(this.lipLate * HZ));
      if (this.saveDue >= 0 && active >= this.saveDue) {
        this.out = keep | go(this.saveDir);
        this.held = this.out;
        return end();
      }
      this.out = keep | go(this.saveDir) | GRAPPLE;
      return true;
    }
    if (this.save === 4) {
      // A jump planned for a pit ahead: run on, then jump on time (or give it up once airborne).
      if (active >= this.saveDue) {
        this.save = 1;
        this.saveAt = active;
        this.out = keep | go(this.saveDir) | JUMP;
        return true;
      }
      if (ru.seg < 0 && !ru.coyote) return end();
      this.out = this.held & ~JUMP;
      return true;
    }
    const dirX = Math.abs(ru.vx) > 0.5 ? (ru.vx > 0 ? 1 : -1) : ru.facing;
    for (let p = 0; p < pits.length; p++) {
      const pit = pits[p]!;
      const [x0, x1, py] = pit;
      const lip = py + 5;
      if (ru.seg >= 0) {
        // A pit coming up: will this run make it? If not, plan the jump that does.
        const edge = dirX > 0 ? x0 : x1;
        const toEdge = (edge - ru.x) * dirX;
        const v = speedOf(ru);
        if (toEdge < -0.2 || toEdge > v * 0.6 + 3) continue;
        if (this.lipPit === p && active < this.saveAt + 6) return false;
        this.lipPit = p;
        this.saveAt = active;
        const plan = jumpWindow(ru, track, r.rules, this.held, pit, dirX);
        if (plan === null) return false;
        this.lipLate = this.skill.delay + this.skill.jitter * normal(this.rng!);
        this.save = 4;
        this.saveDir = dirX;
        this.saveDue = active + Math.max(0, plan + Math.round(this.lipLate * HZ));
        if (this.saveDue === active) {
          this.save = 1;
          this.out = keep | go(dirX) | JUMP;
        } else this.out = this.held & ~JUMP;
        return true;
      }
      // Dropping into it below the lip: hook something.
      if (ru.rope < 0 && ru.vy < 0 && ru.x > x0 && ru.x < x1 && ru.y < lip - 0.3 && (this.held & GRAPPLE) === 0 && pickAnchor(ru, track, r.rules) >= 0) {
        if (this.lipPit !== p) {
          this.lipPit = p;
          this.lipLate = this.skill.delay + this.skill.jitter * normal(this.rng!);
        }
        this.save = 2;
        this.saveAt = active;
        this.saveDir = dirX;
        this.swingDir = 0;
        this.out = keep | go(dirX) | GRAPPLE;
        return true;
      }
    }
    return false;
  }

  /**
   * Chimneys by feel. A wall-jump chain is too tight to replay by position
   * with a late thumb, so near the expert's first kick an imperfect follower
   * climbs the way a player does: jump at the foot of the wall, kick off each
   * wall it touches (late by its reaction), steer across, until it's out on
   * top. Returns false when not climbing (the line carries on).
   */
  private climbing(r: Run, active: number): boolean {
    const ru = r.runner;
    if (this.climbTo < 0) {
      // The expert's next kick is close; or the runner has come to a stop at
      // the foot of a wall (the expert flew over a chimney this one has to climb).
      let k = -1;
      for (let j = this.i; j < Math.min(this.marks.length, this.i + 4); j++) if (this.marks[j]!.wall) {
        k = j;
        break;
      }
      const w = k >= 0 ? this.marks[k]! : null;
      const close = w !== null && (ru.x - w.x) * (ru.x - w.x) + (ru.y - w.y) * (ru.y - w.y) < 4 * REACH * REACH;
      const atFoot = ru.seg >= 0 && ru.wallN !== 0 && ru.wallT < 0.05;
      // Stopped dead against a wall in front for a while, with no late press to make.
      this.wallStall = atFoot && ru.wallN === -ru.facing && speedOf(ru) < 0.3 ? this.wallStall + 1 : 0;
      const blocked = this.wallStall > WALL_STALL_TICKS;
      if (close && (k === this.i || (atFoot && Math.abs(ru.x - w.x) < REACH) || (ru.seg < 0 && ru.wallT < 0.05))) {
        // The climb runs to just past the expert's last kick.
        let end = k;
        for (let j = k + 1; j < this.marks.length && this.marks[j]!.s < this.marks[end]!.s + 4; j++) if (this.marks[j]!.wall) end = j;
        this.climbTo = this.marks[end]!.s;
      } else if (blocked) this.climbTo = Infinity;
      else return false;
      this.wallStall = 0;
      this.climbFrom = active;
      this.climbP = r.progress;
      this.climbY = ru.y;
      // Until the first kick, lean toward the wall.
      this.kickDir = ru.wallN !== 0 ? -ru.wallN : w && ru.x > w.x ? -1 : 1;
      this.kickDue = -1;
      this.out = this.held & ~(JUMP | GRAPPLE);
    }
    const dirBits = (d: number) => (d > 0 ? RIGHT : LEFT);
    const touching = ru.wallN !== 0 && ru.wallT <= 1.5 / HZ;
    // Out on top (on a floor, away from the walls, past the last kick), or given up: back to the line.
    // (A climb the expert made ends past its last kick; one this runner had to make, once it's up.)
    const up = this.climbTo === Infinity ? ru.wallT > 0.25 && (r.progress > this.climbP + 1.5 || ru.y > this.climbY + 1.5) : r.progress >= this.climbTo - 0.5;
    const out = ru.seg >= 0 && !touching && up;
    if (out || active - this.climbFrom > 10 * HZ) {
      this.climbTo = -1;
      this.resync(r, active);
      return false;
    }
    const jumpHeld = (this.out & JUMP) !== 0;
    if (ru.seg >= 0) {
      // At the foot: jump, leaning into the wall.
      const into = (touching || ru.wallT < 0.2) && ru.wallN !== 0 ? -ru.wallN : this.kickDir;
      this.kickDir = into;
      this.out = dirBits(into) | (jumpHeld ? 0 : JUMP);
      this.kickDue = -1;
    } else if (touching && (this.climbTo !== Infinity || ru.vy <= 0.5)) {
      // (On a wall the expert never climbed, kick only once the jump stops
      // rising: a low wall is simply jumped over.)
      if (this.kickDue < 0) {
        const late = Math.min(0.1, Math.max(0, this.skill.delay + this.skill.jitter * normal(this.rng!)));
        this.kickDue = active + Math.round(late * HZ);
      }
      if (active >= this.kickDue && !jumpHeld) {
        this.kickDir = ru.wallN;
        this.out = dirBits(ru.wallN) | JUMP;
        this.kickDue = -1;
      } else this.out = dirBits(-ru.wallN);
    } else if (touching) {
      this.out = dirBits(-ru.wallN) | (this.out & JUMP);
    } else {
      this.kickDue = -1;
      this.out = dirBits(this.kickDir) | (this.out & JUMP);
    }
    this.held = this.out & ~JUMP;
    return true;
  }

  private resync(r: Run, active: number): void {
    let i = 0;
    while (i < this.marks.length && this.marks[i]!.s < r.progress - 0.5) i++;
    this.i = i;
    this.held = i > 0 ? this.marks[i - 1]!.b & ~(JUMP | GRAPPLE) : 0;
    // The gap since the line's previous press says nothing now: the next one may fire at once.
    this.lastFire = active - 1e6;
    this.drawLate();
  }
}

const LOOK_TICKS = Math.round(2 * HZ);

/**
 * Where a runner holding these buttons (jumping from tick `jumpAt`, or never)
 * ends up: 1 down this pit, 0 over it (or stopped short), −1 not yet known.
 */
function pitOutcome(ru0: Runner, track: Track, rules: Rules, held: number, jumpAt: number, pit: readonly [number, number, number], dirX: number): number {
  const ru = cloneRunner(ru0);
  const [x0, x1, py] = pit;
  const ticks = LOOK_TICKS + Math.max(0, jumpAt);
  for (let t = 0; t < ticks; t++) {
    const b = jumpAt >= 0 && t >= jumpAt ? held | JUMP : held & ~JUMP;
    step(ru, track, rules, b, null);
    if (ru.x > x0 && ru.x < x1 && ru.y < py + 4) return 1;
    if (ru.y < track.data.killY) return 1;
    // Over and down on the far side, or stopped short: it made it.
    if (ru.seg >= 0 && t > 2 && (dirX > 0 ? ru.x >= x1 : ru.x <= x0)) return 0;
    if (ru.seg >= 0 && speedOf(ru) < 0.5) return 0;
  }
  return -1;
}

/**
 * Ticks from now to the middle of the longest run of jump times that clear
 * the pit, if running on would end down it (null: no jump needed, or none helps).
 */
function jumpWindow(ru: Runner, track: Track, rules: Rules, held: number, pit: readonly [number, number, number], dirX: number): number | null {
  if (pitOutcome(ru, track, rules, held, -1, pit, dirX) !== 1) return null;
  let best = -1;
  let bestLen = 0;
  let start = -1;
  const STEP = 3;
  const LAST = 60;
  for (let t = 0; t <= LAST; t += STEP) {
    const ok = pitOutcome(ru, track, rules, held, t, pit, dirX) === 0;
    if (ok && start < 0) start = t;
    if ((!ok || t + STEP > LAST) && start >= 0) {
      const endT = ok ? t : t - STEP;
      if (endT - start + STEP > bestLen) {
        bestLen = endT - start + STEP;
        best = Math.round((start + endT) / 2);
      }
      start = -1;
    }
  }
  return best >= 0 ? best : null;
}

/** Run a follower on its own (no universe): for medal times and tests. */
export function follow(
  track: Track,
  index: number,
  marks: readonly Mark[],
  rules: Rules,
  skill: Skill = PERFECT,
  seed = 0,
  runSeed = ROUTE_SEED,
  fallback: readonly Mark[] | null = null,
  safeIn: readonly number[] = [],
): Run {
  const r = newRun(track, index, runSeed, rules, 0);
  const f = new Follower(marks, skill, seed, fallback, track, safeIn);
  while (!isOver(r)) {
    press(r, f.next(r));
    stepRun(r, track);
  }
  return r;
}
