// Balance runs for the bird game: simulated players of different skill play
// real days through the real sim (the morning page, about ten minutes of
// yard, the evening, the night). They hold the seed hand out and steady it
// with a mouse they move a moment late and not quite smoothly, raise the
// phone by pulses of the raise key, frame with the framing keys, hold their
// breath and shoot; in the evening they post the day's best photos, name the
// birds that are ready, answer sponsors and shop. Photos use the sim's own
// headless estimate of the frame.
//
//   node --experimental-strip-types --no-warnings scripts/birds-balance.ts
//   ... --days 25 --seeds 4 --only average --json
//
// Prints when each player first did each thing (in-game days, and minutes of
// yard for the first moments), how followers, money, mood and the birds you
// know grew, then checks the targets in balance/birds-targets.json (the
// pacing in docs/universes/birds.md). Exit code 1 when a target fails.
import { readFileSync } from 'node:fs';
import {
  DEFAULT_ENV, aimAt, applyAction, applyPaperAction, birdOnHand, birdPos, emptyEvents, emptyInput, palmAim, photoMeets,
  postValue, speciesWeights, startGame, step, stressOf, handReady, handTaken, suggestNames, namingCandidate, activeDeals,
  type Bird, type BirdsState, type Deal, type Photo, type StepInput,
} from '../src/birds/sim/index.ts';
import { DT, DAY, DEALS, PHONE } from '../src/birds/numbers.ts';
import { SPECIES, SEED_IDS, speciesById, type SeedId } from '../src/birds/species.ts';
import { seedById } from '../src/birds/seeds.ts';
import { ITEMS } from '../src/birds/shop.ts';

// ------------------------------------------------------------ players

export interface Skill {
  name: string;
  /** Seconds between the hand moving and the player seeing it. */
  reaction: number;
  /**
   * The mouse, as people move one (intermittent control): every `every` s the
   * player looks at the hand and, if it's further than `deadband` cm from
   * rest, makes one correction: a quick smooth stroke (minimum-jerk velocity
   * profile) of `dur` s that aims to take back `gain` of the offset, off by
   * `overshoot` (σ, share of the stroke) in length and `aimErr` (σ) sideways.
   * Short strokes are jerky; too much gain is overcorrecting.
   */
  every: number;
  deadband: number;
  dur: number;
  gain: number;
  overshoot: number;
  aimErr: number;
  /** How much of their own recent strokes (not yet visible on the hand) the player allows for: below 1 they correct twice. */
  memory: number;
  /** Under the strokes, the player leans against the drift they can read (0 … 1), smoothed over `lean` s. */
  cancel: number;
  lean: number;
  /** The hand on the mouse is never quite still: a small wandering error, cm/s (σ). */
  jitter: number;
  /** Rests the arm at this fatigue (when no bird is close). */
  restAt: number;
  /** Raising: holds the raise key this long, then lets go this long (a steady raise); 0 pause holds it through. */
  raiseOn: number;
  raiseOff: number;
  /** Waits until a bird on the hand has settled this long before raising, s. */
  raiseWait: number;
  /** Framing: aim error accepted (radians), shake and turn (°/s) accepted before shooting. */
  aimTol: number;
  shakeMax: number;
  turnMax: number;
  /** Holds the breath for the shot, keeps the mouse still during the exposure (share of motion kept), waits for the head to come up. */
  breath: boolean;
  still: number;
  waitHeadUp: boolean;
  /** Also shoots birds on the perches it hasn't photographed (zoomed). */
  perchShots: boolean;
  /** Turns down deals that look hard (0 never … 1 always). */
  picky: number;
  /** From this day on, spends the yard on the phone (Avian and deals) with the seed hand down: the mood should sink. */
  phoneFrom?: number;
}

export const SKILLS: Record<string, Skill> = {
  steady: {
    name: 'steady', reaction: 0.16, every: 0.32, deadband: 0.35, dur: 0.45, gain: 0.8, overshoot: 0.15, aimErr: 0.1, memory: 1, cancel: 0.7, lean: 0.3, jitter: 0.12, restAt: 0.55,
    raiseOn: 0.3, raiseOff: 0.2, raiseWait: 0.6, aimTol: 0.05, shakeMax: 0.22, turnMax: 7, breath: true, still: 0.25, waitHeadUp: true, perchShots: true, picky: 0.5,
  },
  average: {
    name: 'average', reaction: 0.24, every: 0.3, deadband: 0.5, dur: 0.32, gain: 0.95, overshoot: 0.3, aimErr: 0.2, memory: 0.85, cancel: 0.45, lean: 0.35, jitter: 0.25, restAt: 0.65,
    raiseOn: 0.45, raiseOff: 0.15, raiseWait: 0.4, aimTol: 0.08, shakeMax: 0.3, turnMax: 11, breath: false, still: 0.6, waitHeadUp: false, perchShots: true, picky: 0.3,
  },
  poor: {
    name: 'poor', reaction: 0.36, every: 0.3, deadband: 0.7, dur: 0.26, gain: 1.05, overshoot: 0.45, aimErr: 0.3, memory: 0.7, cancel: 0.2, lean: 0.45, jitter: 0.3, restAt: 0.8,
    raiseOn: 1, raiseOff: 0, raiseWait: 0.2, aimTol: 0.13, shakeMax: 0.42, turnMax: 18, breath: false, still: 1, waitHeadUp: false, perchShots: false, picky: 0,
  },
};
/** An average player who stops feeding birds on day 12 and spends the yard on Avian and deals. */
SKILLS.drifter = { ...SKILLS.average!, name: 'drifter', phoneFrom: 12 };

/** What a player saves for, in order (seeds by id). */
export const PLAN: readonly string[] = [
  'sunflower', 'gloves', 'stabilizer', 'silent', 'nyjer', 'tube', 'brace', 'burst', 'pinecone', 'lens', 'mealworm',
  'motioncam', 'bath', 'house', 'golden', 'fastshutter',
];

/** A minimum-jerk stroke: share done at τ (0 … 1), and its velocity profile (× stroke / duration). */
function minJerkS(t: number): number {
  return t * t * t * (10 - 15 * t + 6 * t * t);
}
function minJerkV(t: number): number {
  return 30 * t * t * (1 - t) * (1 - t);
}

const isSeed = (id: string): id is SeedId => (SEED_IDS as readonly string[]).includes(id);
const priceOf = (id: string) => (isSeed(id) ? seedById(id).unlock : ITEMS.find((i) => i.id === id)!.price);
const owns = (s: BirdsState, id: string) => (isSeed(id) ? s.unlocked[id] : !!s.owned[id]);
const RARE = new Set(['rare', 'epic', 'legendary']);

export interface DaySample {
  day: number;
  followers: number;
  money: number;
  mood: number;
  familiar: number;
  named: number;
  fed: number;
  species: number;
  owned: number;
}

export interface RunResult {
  skill: string;
  seed: number;
  /** When each thing first happened: in-game day (1 = the first). */
  days: Record<string, number>;
  /** …and minutes of yard played by then, for the first moments. */
  yardMin: Record<string, number>;
  timeline: DaySample[];
  stats: BirdsState['stats'] & { posts: number; dealsDone: number; dealsMissed: number; offers: number; declined: number };
  money: { deals: number; fund: number; bags: number; spent: number };
  /** How the hand looked and how the photos came out: mean motion (cm/s) and jerkiness (cm/s²) while out, share of time on the hand over the bird's limit, mean quality and 3★ share of hand shots. */
  feel: { motion: number; jerk: number; over: number; q: number; stars3: number; perDay: number };
  rare: { visits: number; near: number; approach: number; landed: number; fed: number; fled: number; open: number; perched: number };
}

class Player {
  readonly s: BirdsState;
  readonly k: Skill;
  private rng: number;
  private hist: { x: number; y: number; dx: number; dy: number; cx: number; cy: number }[] = [];
  /** The player's own steering so far, cm (what they know they did). */
  private cx = 0;
  private cy = 0;
  private leanX = 0;
  private leanY = 0;
  private jx = 0;
  private jy = 0;
  private nextLook = 0;
  /** Corrections under way: stroke (cm), length (s), seconds in. */
  private strokes: { ax: number; ay: number; dur: number; t: number }[] = [];
  private resting = false;
  private raiseClock = 0;
  private visit = -1;
  private visitShots = 0;
  private yard = 0;
  private lastSeedPick = -99;
  days: Record<string, number> = {};
  yardMin: Record<string, number> = {};
  dealsSeen = new Map<string, Deal['state']>();
  money = { deals: 0, fund: 0, bags: 0, spent: 0 };
  offers = 0;
  declined = 0;
  feel = { out: 0, motion: 0, jerk: 0, on: 0, over: 0, shots: 0, q: 0, stars3: 0 };
  /** Rare-and-up visits: how far each got (arrived, near, approached, landed, fed). */
  rare = { visits: 0, near: 0, approach: 0, landed: 0, fed: 0, fled: 0, open: 0, perched: 0 };
  private rareSeen = new Map<number, number>();

  constructor(k: Skill, seed: number) {
    this.k = k;
    this.s = startGame(seed);
    this.rng = (seed * 2654435761) >>> 0 || 1;
  }

  /** The player's own randomness (not the sim's). */
  private r(): number {
    let x = this.rng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x >>> 0;
    return (this.rng + 0.5) / 4294967296;
  }

  private gauss(): number {
    return Math.sqrt(-2 * Math.log(this.r())) * Math.cos(2 * Math.PI * this.r());
  }

  mark(key: string): void {
    if (key in this.days) return;
    this.days[key] = this.s.day.n;
    this.yardMin[key] = this.yard / 60;
  }

  // ---------------------------------------------------------- the yard

  /** The bird worth the phone right now: one on the hand, or (skilled) a new species on a perch. */
  private target(): Bird | null {
    const s = this.s;
    const on = birdOnHand(s);
    if (on) return on;
    if (!this.k.perchShots || s.birds.some((b) => b.phase === 'approaching')) return null;
    return s.birds.find((b) => b.phase === 'perched' && b.t > 2.5 && !s.life[b.species]!.photographed && this.reachable(b)) ?? null;
  }

  private aimFor(b: Bird): { yaw: number; pitch: number } {
    const p = birdPos(this.s, b, DEFAULT_ENV);
    const L = speciesById(b.species).lengthCm / 100;
    return aimAt([p[0], p[1] + L * 0.28, p[2]]);
  }

  private reachable(b: Bird): boolean {
    const a = this.aimFor(b);
    const pa = palmAim(this.s);
    return Math.abs(a.yaw - pa.yaw) < PHONE.frameMax * 0.95 && Math.abs(a.pitch - pa.pitch) < PHONE.frameMax * 0.95;
  }

  input(): StepInput {
    const s = this.s;
    const k = this.k;
    const h = s.hand;
    const inp = emptyInput();
    if (k.phoneFrom && s.day.n >= k.phoneFrom) {
      inp.look = true;
      return inp;
    }
    const on = birdOnHand(s);
    const coming = s.birds.find((b) => b.phase === 'approaching') ?? null;
    const near = s.birds.some((b) => b.phase === 'perched' && b.stage === 'near');
    const busy = !!(on || coming);

    // the arm: out, unless it needs a rest and no bird is close
    if (!busy && !near && h.fatigue > k.restAt) this.resting = true;
    if (this.resting && h.fatigue < 0.08) this.resting = false;
    inp.handOut = !this.resting;

    // what the player sees of the hand, a moment late
    this.hist.push({ x: h.x, y: h.y, dx: h.dx, dy: h.dy, cx: this.cx, cy: this.cy });
    const lag = Math.max(1, Math.round(k.reaction / DT));
    while (this.hist.length > lag + 1) this.hist.shift();
    const seen = this.hist[0]!;

    // the mouse: strokes back toward rest, a lean against the drift, and a hand that's never quite still
    const sj = Math.sqrt((2 * DT) / 0.15) * k.jitter;
    this.jx += (-this.jx / 0.15) * DT + sj * this.gauss();
    this.jy += (-this.jy / 0.15) * DT + sj * this.gauss();
    let ux = 0;
    let uy = 0;
    if (inp.handOut && h.out) {
      const kl = Math.min(1, DT / k.lean);
      this.leanX += (-k.cancel * seen.dx - this.leanX) * kl;
      this.leanY += (-k.cancel * seen.dy - this.leanY) * kl;
      this.nextLook -= DT;
      if (this.nextLook <= 0) {
        this.nextLook = k.every * (0.7 + 0.6 * this.r());
        // where the hand will be once what's already under way has played out
        let ex = seen.x + k.memory * (this.cx - seen.cx);
        let ey = seen.y + k.memory * (this.cy - seen.cy);
        for (const st of this.strokes) {
          const left = 1 - minJerkS(st.t / st.dur);
          ex += st.ax * left;
          ey += st.ay * left;
        }
        const e = Math.hypot(ex, ey);
        if (e > k.deadband) {
          const g = k.gain * (1 + k.overshoot * this.gauss());
          const side = k.aimErr * this.gauss();
          const ax = -g * ex - side * ey;
          const ay = -g * ey + side * ex;
          this.strokes.push({ ax, ay, dur: k.dur * (0.8 + 0.4 * this.r()), t: 0 });
        }
      }
      for (const st of this.strokes) {
        st.t += DT;
        const v = minJerkV(Math.min(1, st.t / st.dur)) / st.dur;
        ux += st.ax * v;
        uy += st.ay * v;
      }
      this.strokes = this.strokes.filter((st) => st.t < st.dur);
      ux += this.leanX + this.jx;
      uy += this.leanY + this.jy;
    } else {
      this.strokes = [];
      this.leanX = this.leanY = 0;
    }
    let still = 1;
    if (s.phone.exposure > 0 || (s.phone.raise >= 0.98 && this.aboutToShoot)) still = k.still;
    inp.steerX = ux * still * DT;
    inp.steerY = uy * still * DT;
    this.cx += inp.steerX;
    this.cy += inp.steerY;

    // the phone
    const tg = this.target();
    if (tg && tg.id !== this.visit) {
      this.visit = tg.id;
      this.visitShots = 0;
    }
    const settled = tg ? (tg.phase === 'onHand' ? tg.t >= k.raiseWait : true) : false;
    const wantUp = !!tg && settled && this.visitShots < (tg.phase === 'perched' ? 1 : 3) && !this.resting;
    if (wantUp && s.phone.raise < 1) {
      // a steady raise: pulses of the key (holding it through speeds it up)
      this.raiseClock += DT;
      const period = k.raiseOn + k.raiseOff;
      const m = period > 0 ? this.raiseClock % period : 0;
      inp.raise = k.raiseOff <= 0 || m < k.raiseOn ? 1 : 0;
      // a careful player eases off while the bird looks uneasy
      if (k.raiseOff > 0 && tg.unease > 0.8) inp.raise = 0;
    } else {
      this.raiseClock = 0;
      if (!wantUp && s.phone.raise > 0 && !tg) inp.raise = -1;
      if (!wantUp && tg && this.visitShots >= 3 && s.phone.raise > 0) inp.raise = -1;
    }
    this.aboutToShoot = false;
    if (s.phone.raise > 0) {
      const pa = palmAim(s);
      const want = tg ? this.aimFor(tg) : pa;
      const ey = want.yaw - pa.yaw - s.phone.frameYaw;
      const ep = want.pitch - pa.pitch - s.phone.framePitch;
      const z = Math.max(1, s.phone.zoom);
      const tol = k.aimTol * 0.5;
      inp.frameX = Math.abs(ey) > tol ? (ey > 0 ? -1 : 1) * Math.min(1, Math.abs(ey) / ((PHONE.frameRate * DT * 3) / z)) : 0;
      inp.frameY = Math.abs(ep) > tol ? (ep > 0 ? 1 : -1) * Math.min(1, Math.abs(ep) / ((PHONE.frameRate * DT * 3) / z)) : 0;
      inp.zoomTo = tg && tg.phase === 'perched' ? Math.min(s.owned.lens ? 4 : 2, s.owned.lens ? 4 : 2) : 1;
      const err = Math.hypot(want.yaw - s.phone.yaw, want.pitch - s.phone.pitch);
      const ready = !!tg && s.phone.raise >= 0.98 && err < k.aimTol && this.visitShots < (tg.phase === 'perched' ? 1 : 3);
      const moment = !k.waitHeadUp || tg?.act !== 'peck' || (tg?.onHandTime ?? 0) > 3.5;
      const calm = s.phone.shake <= k.shakeMax && s.phone.turnSpeed <= k.turnMax;
      if (ready && moment) {
        this.aboutToShoot = true;
        if (k.breath && s.hand.breath >= 0) inp.breath = true;
        const breathIn = !k.breath || s.hand.breath > 0.8 || s.hand.breath < 0;
        if (calm && breathIn && s.phone.sinceShot > (s.owned.burst ? 0.7 : 0.9) && s.phone.exposure <= 0) {
          inp.shutter = !s.phone.shutterHeld;
        }
        if (s.owned.burst && s.phone.shutterHeld && s.phone.sinceShot < 0.35) inp.shutter = true;
      }
    }
    return inp;
  }

  private aboutToShoot = false;

  /** Between birds: the seed most likely to bring something worth posting (and a deal's ask). */
  private pickSeed(): void {
    const s = this.s;
    if (s.day.t - this.lastSeedPick < 30 || s.birds.some((b) => b.phase === 'onHand' || b.phase === 'approaching' || b.stage === 'near')) return;
    this.lastSeedPick = s.day.t;
    let best: SeedId = 'millet';
    let bestU = -1;
    const dealSpecies = new Set(activeDeals(s).filter((d) => d.need === 'species' && d.species).map((d) => d.species!));
    for (const id of SEED_IDS) {
      if (!s.unlocked[id]) continue;
      if (id !== 'millet' && s.portions[id] <= 0 && s.money < seedById(id).bag) continue;
      const gt = s.goldenTime;
      s.goldenTime = 1e9; // the lifelist tells players the vagrant comes to golden blend in the end
      const w = speciesWeights(s, SEED_IDS.indexOf(id));
      s.goldenTime = gt;
      const tot = w.reduce((a, b) => a + b, 0) || 1;
      let u = 0;
      SPECIES.forEach((sp, i) => {
        const want = (s.life[sp.id]!.posted ? 1 : 6) * (dealSpecies.has(sp.id) ? 4 : 1);
        u += ((w[i] ?? 0) / tot) * sp.value * want;
      });
      u *= seedById(id).rate;
      if (id !== 'millet') u -= seedById(id).bag / seedById(id).portions / 25;
      if (u > bestU) {
        bestU = u;
        best = id;
      }
    }
    if (best !== 'millet' && s.portions[best] <= 0) this.buyBag(best);
    if (best !== s.seedInHand && !s.hand.pendingSeed) applyAction(s, { kind: 'equipSeed', seed: best });
  }

  private buyBag(id: SeedId): void {
    if (applyAction(this.s, { kind: 'buyBag', seed: id }).ok) {
      this.money.bags += seedById(id).bag;
      this.money.spent += seedById(id).bag;
    }
  }

  tick(): void {
    const s = this.s;
    const ev = step(s, this.input(), DEFAULT_ENV, emptyEvents());
    this.yard += DT;
    const f = this.feel;
    if (s.hand.out) {
      f.out++;
      f.motion += s.hand.motion;
      f.jerk += s.hand.jerk;
    }
    for (const b of s.birds) {
      if (!RARE.has(speciesById(b.species).rarity)) continue;
      if (b.phase === 'perched') {
        this.rare.perched++;
        if (handReady(s) && !handTaken(s)) this.rare.open++;
      }
      const lvl = b.phase === 'onHand' ? 3 : b.phase === 'approaching' ? 2 : b.stage === 'near' ? 1 : 0;
      const was = this.rareSeen.get(b.id);
      if (was === undefined) this.rare.visits++;
      if (was === undefined || lvl > was) {
        if (lvl >= 1 && (was ?? 0) < 1) this.rare.near++;
        if (lvl >= 2 && (was ?? 0) < 2) this.rare.approach++;
        if (lvl >= 3 && (was ?? 0) < 3) this.rare.landed++;
        this.rareSeen.set(b.id, lvl);
      }
    }
    for (const id of ev.flushed) if (this.rareSeen.has(id)) this.rare.fled++;
    const on = birdOnHand(s);
    if (on) {
      f.on++;
      if (stressOf(s, on, DEFAULT_ENV).hand > 1) f.over++;
    }
    for (const id of ev.landed) {
      const b = s.birds.find((x) => x.id === id);
      this.mark('landing');
      if (b) this.mark(`hand:${b.species}`);
    }
    for (const id of ev.fed) {
      const b = s.birds.find((x) => x.id === id);
      this.mark('fed');
      if (b && RARE.has(speciesById(b.species).rarity)) {
        this.mark('rareFed');
        this.rare.fed++;
      }
      if (b && speciesById(b.species).rarity === 'epic') this.mark('epicFed');
      if (b && speciesById(b.species).rarity === 'legendary') this.mark('legendaryFed');
    }
    for (const id of ev.shots) {
      const p = s.roll.find((x) => x.id === id);
      if (p?.species && !p.motionCam && p.tags.includes('HAND-FED')) {
        this.feel.shots++;
        this.feel.q += p.q;
        if (p.stars >= 3) this.feel.stars3++;
      }
      if (p?.species) {
        this.mark('photo');
        if (p.stars >= 3) this.mark('photo3');
      }
    }
    for (const id of ev.arrived) {
      const b = s.birds.find((x) => x.id === id);
      if (b) {
        this.mark(`seen:${b.species}`);
        if (RARE.has(speciesById(b.species).rarity)) this.mark('rareSeen');
      }
    }
    if (ev.shutter && this.visit >= 0) this.visitShots++;
    this.pickSeed();
    // keep the bag stocked
    const inHand = s.seedInHand;
    if (inHand !== 'millet' && s.portions[inHand] < 3 && s.money >= seedById(inHand).bag * 3) this.buyBag(inHand);
  }

  // ---------------------------------------------------------- the pages

  morning(): void {
    const s = this.s;
    this.trackDeals();
    for (const d of s.deals.filter((x) => x.state === 'offer')) {
      // skip what the player can't do (no named bird for a named ask) or doesn't like the look of
      const hard = d.need === 'product' || d.need === 'wings' ? 0.6 : d.need === 'named' || d.count > 2 ? 0.4 : 0.1;
      const ok = hard <= 1 - this.k.picky || this.r() > 0.6;
      if (ok && activeDeals(s).length < DEALS.maxActive) applyAction(s, { kind: 'deal', dealId: d.id, accept: true });
      else if (!ok) {
        applyAction(s, { kind: 'deal', dealId: d.id, accept: false });
        this.declined++;
      }
    }
    this.trackDeals();
    applyPaperAction(s, { kind: 'startDay' });
  }

  evening(): void {
    const s = this.s;
    // post: deal asks first, then the best of the day, within the day's few posts
    const meets = (p: Photo) => activeDeals(s).some((d) => photoMeets(s, d, p));
    for (let n = 0; n < 8; n++) {
      const cands = s.roll.filter((p) => !p.posted && p.species);
      let best: Photo | null = null;
      let bestV = 0;
      for (const p of cands) {
        let v = postValue(s, p);
        if (meets(p)) v *= 20;
        if (v > bestV) {
          bestV = v;
          best = p;
        }
      }
      if (!best) break;
      const lifer = !s.life[best.species!]!.posted;
      const dealPost = meets(best);
      const within = s.today.posted < 4;
      if (!(dealPost || (within && (lifer || best.q > 0.3 || s.today.posted < 2)))) break;
      applyAction(s, { kind: 'post', photoId: best.id, caption: '' });
      this.mark('post');
      if (lifer) this.mark(`posted:${best.species}`);
      this.trackDeals();
    }
    // a name for a bird that's ready (some players put it off a day)
    const cand = namingCandidate(s);
    if (cand) {
      if (this.r() < 0.85) {
        const name = suggestNames(s, cand, 1)[0] ?? 'Pip';
        if (applyPaperAction(s, { kind: 'nameBird', indivId: cand.id, name })) this.mark('named');
      } else applyPaperAction(s, { kind: 'laterName', indivId: cand.id });
    }
    this.shop();
    this.marks();
    applyPaperAction(s, { kind: 'sleep' });
  }

  private shop(): void {
    const s = this.s;
    for (const id of PLAN) {
      if (owns(s, id)) continue;
      const price = priceOf(id);
      if (s.money < price) break;
      const r = applyAction(s, { kind: 'buy', itemId: id });
      if (!r.ok) continue;
      this.money.spent += price;
      this.mark(`buy:${id}`);
    }
    if (PLAN.every((id) => owns(s, id))) this.mark('boughtOut');
  }

  marks(): void {
    const s = this.s;
    const inds = Object.values(s.individuals);
    if (inds.some((i) => i.bond !== 'stranger')) this.mark('familiar');
    if (s.followers >= DEALS.minFollowers) this.mark(`f${DEALS.minFollowers}`);
    if (s.followers >= 1000) this.mark('f1000');
    if (s.followers >= 10000) this.mark('f10000');
    if (SPECIES.every((sp) => s.life[sp.id]!.posted)) this.mark('allPosted');
  }

  trackDeals(): void {
    for (const d of this.s.deals) {
      const was = this.dealsSeen.get(d.id);
      if (was === d.state) continue;
      this.dealsSeen.set(d.id, d.state);
      if (!was) {
        this.offers++;
        this.mark('offer');
      }
      if (d.state === 'active') this.mark('dealAccepted');
      if (d.state === 'done') {
        this.mark('dealDone');
        this.money.deals += d.pay;
      }
    }
  }

  sample(): DaySample {
    const s = this.s;
    const inds = Object.values(s.individuals);
    return {
      day: s.day.n,
      followers: Math.floor(s.followers),
      money: Math.floor(s.money),
      mood: Math.round(s.mood.level * 100) / 100,
      familiar: inds.filter((i) => i.bond === 'familiar').length,
      named: inds.filter((i) => i.bond === 'named').length,
      fed: s.stats.feedings,
      species: SPECIES.filter((sp) => s.life[sp.id]!.posted).length,
      owned: PLAN.filter((id) => owns(s, id)).length,
    };
  }
}

export function runPlayer(skill: Skill, seed: number, nDays: number): RunResult {
  const pl = new Player(skill, seed);
  const s = pl.s;
  const timeline: DaySample[] = [];
  let guard = 0;
  while (s.day.n <= nDays) {
    if (s.day.phase === 'morning') pl.morning();
    else if (s.day.phase === 'yard') {
      pl.tick();
      if (++guard > (DAY.yardLen + DAY.duskGrace + 5) / DT) throw new Error(`day ${s.day.n} never ended`);
      continue;
    } else if (s.day.phase === 'evening') {
      pl.trackDeals();
      pl.evening();
      timeline.push(pl.sample());
    } else applyPaperAction(s, { kind: 'sleep' });
    guard = 0;
  }
  pl.trackDeals();
  const dealsDone = s.deals.filter((d) => d.state === 'done').length;
  return {
    skill: skill.name,
    seed,
    days: pl.days,
    yardMin: pl.yardMin,
    timeline,
    stats: { ...s.stats, posts: s.posts.length, dealsDone: [...pl.dealsSeen.values()].filter((x) => x === 'done').length || dealsDone, dealsMissed: [...pl.dealsSeen.values()].filter((x) => x === 'missed').length, offers: pl.offers, declined: pl.declined },
    money: { ...pl.money, fund: s.fundPaid },
    rare: pl.rare,
    feel: {
      motion: pl.feel.motion / Math.max(1, pl.feel.out),
      jerk: pl.feel.jerk / Math.max(1, pl.feel.out),
      over: pl.feel.over / Math.max(1, pl.feel.on),
      q: pl.feel.q / Math.max(1, pl.feel.shots),
      stars3: pl.feel.stars3 / Math.max(1, pl.feel.shots),
      perDay: s.stats.feedings / nDays,
    },
  };
}

// ------------------------------------------------------------ targets

interface Target {
  /** What to read: a first-time key (days or yard minutes), or a timeline value on a day. */
  key: string;
  unit: 'day' | 'yardMin' | 'value';
  /** For unit 'value': the timeline field and day. */
  field?: keyof DaySample;
  day?: number;
  label: string;
  /** Which player (median over seeds) and the band it must land in; Infinity (never in the run) passes only if hi is null. */
  skill: string;
  lo: number;
  hi: number | null;
}

function loadTargets(): Target[] {
  const url = new URL('../balance/birds-targets.json', import.meta.url);
  const raw = JSON.parse(readFileSync(url, 'utf8')) as { targets: Target[] };
  return raw.targets;
}

function median(xs: number[]): number {
  const a = [...xs].sort((p, q) => p - q);
  if (a.length === 0) return Infinity;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
}

function fmtDay(d: number): string {
  return Number.isFinite(d) ? `day ${d % 1 === 0 ? d : d.toFixed(1)}` : '—';
}

function fmtMin(m: number): string {
  if (!Number.isFinite(m)) return '—';
  return m < 2 ? `${Math.round(m * 60)}s` : `${m.toFixed(1)}m`;
}

function valueOf(r: RunResult, tg: Target): number {
  if (tg.unit === 'value') {
    const row = r.timeline.find((x) => x.day === tg.day) ?? r.timeline[r.timeline.length - 1];
    return row ? Number(row[tg.field!]) : NaN;
  }
  const src = tg.unit === 'day' ? r.days : r.yardMin;
  return src[tg.key] ?? Infinity;
}

function main(): void {
  const args = process.argv.slice(2);
  const opt = (name: string, d: number) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? Number(args[i + 1]) : d;
  };
  const nDays = opt('days', 24);
  const nSeeds = opt('seeds', 4);
  const json = args.includes('--json');
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;

  const results: Record<string, RunResult[]> = {};
  const t0 = performance.now();
  for (const [id, skill] of Object.entries(SKILLS)) {
    if (only && only !== id) continue;
    results[id] = [];
    for (let i = 0; i < nSeeds; i++) results[id]!.push(runPlayer(skill, 1000 + i * 77, nDays));
  }
  const ids = Object.keys(results);

  console.log(`\nBirds balance: ${nDays} days, ${nSeeds} seeds each (${((performance.now() - t0) / 1000).toFixed(1)} s), median first time\n`);
  const head = ['', ...ids].map((c, i) => (i === 0 ? c.padEnd(30) : c.padStart(16))).join('');
  console.log(head);
  const firstMoments = ['landing', 'fed', 'photo', 'photo3'];
  for (const key of firstMoments) {
    const row = ids.map((id) => fmtMin(median(results[id]!.map((r) => r.yardMin[key] ?? Infinity))));
    console.log([`${key} (yard time)`.padEnd(30), ...row.map((c) => c.padStart(16))].join(''));
  }
  const dayKeys = [
    'post', 'familiar', 'named', `f${DEALS.minFollowers}`, 'offer', 'dealDone', 'rareSeen', 'rareFed', 'epicFed', 'legendaryFed', 'f1000', 'f10000',
    ...PLAN.map((id) => `buy:${id}`), 'allPosted', 'boughtOut',
  ];
  for (const key of dayKeys) {
    const row = ids.map((id) => fmtDay(median(results[id]!.map((r) => r.days[key] ?? Infinity))));
    console.log([key.padEnd(30), ...row.map((c) => c.padStart(16))].join(''));
  }

  console.log('\nBy day (median over seeds): followers, money, mood, familiar/named birds, feedings, species posted, items owned');
  for (const id of ids) {
    const runs = results[id]!;
    console.log(`  ${id}:`);
    const n = Math.max(...runs.map((r) => r.timeline.length));
    for (let i = 0; i < n; i += 3) {
      const at = (f: keyof DaySample) => median(runs.map((r) => Number(r.timeline[i]?.[f] ?? NaN)).filter((x) => !Number.isNaN(x)));
      console.log(
        `    day ${String(i + 1).padStart(2)}  ${String(at('followers')).padStart(6)}f  $${String(at('money')).padEnd(6)} mood ${at('mood').toFixed(2)}  ` +
          `${at('familiar')} familiar ${at('named')} named  ${at('fed')} fed  ${at('species')} sp  ${at('owned')}/${PLAN.length} owned`,
      );
    }
    const st = runs.map((r) => r.stats);
    const mo = runs.map((r) => r.money);
    console.log(
      `    per run: ${median(st.map((x) => x.landings))} landings, ${median(st.map((x) => x.feedings))} feedings, ${median(st.map((x) => x.flushed))} flushed, ` +
        `${median(st.map((x) => x.jerks))} jerks, ${median(st.map((x) => x.shots))} shots, ${median(st.map((x) => x.posts))} posts`,
    );
    const fe = runs.map((r) => r.feel);
    const m2 = (f: (x: RunResult['feel']) => number) => median(fe.map(f)).toFixed(2);
    console.log(`    the hand: motion ${m2((x) => x.motion)} cm/s, jerk ${m2((x) => x.jerk)} cm/s², over a bird's limit ${m2((x) => x.over * 100)}% of its time on the hand; ${m2((x) => x.perDay)} feedings a day; hand shots q ${m2((x) => x.q)}, ${m2((x) => x.stars3 * 100)}% 3★+`);
    const ra = runs.map((r) => r.rare);
    console.log(`    rare and up: ${median(ra.map((x) => x.visits))} visits, ${median(ra.map((x) => x.near))} came near, ${median(ra.map((x) => x.approach))} flew at the hand, ${median(ra.map((x) => x.landed))} landed, ${median(ra.map((x) => x.fed))} fed, ${median(ra.map((x) => x.fled))} fled; the hand free ${median(ra.map((x) => (100 * x.open) / Math.max(1, x.perched))).toFixed(0)}% of the time one was perched`);
    console.log(
      `    deals: ${median(st.map((x) => x.offers))} offers, ${median(st.map((x) => x.declined))} declined, ${median(st.map((x) => x.dealsDone))} done, ${median(st.map((x) => x.dealsMissed))} missed; ` +
        `$${median(mo.map((x) => x.deals))} from deals, $${median(mo.map((x) => x.fund))} creator fund, $${median(mo.map((x) => x.bags))} on bags`,
    );
  }

  let failed = 0;
  console.log('\nTargets (median over seeds; balance/birds-targets.json):');
  for (const tg of loadTargets()) {
    const runs = results[tg.skill];
    if (!runs) continue;
    const v = median(runs.map((r) => valueOf(r, tg)));
    const hi = tg.hi ?? Infinity;
    const ok = v >= tg.lo && v <= hi;
    if (!ok) failed++;
    const show = (x: number) => (tg.unit === 'day' ? fmtDay(x) : tg.unit === 'yardMin' ? fmtMin(x) : Number.isFinite(x) ? String(Math.round(x * 100) / 100) : '—');
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${`${tg.skill}: ${tg.label}`.padEnd(46)} ${show(v).padStart(9)}   target ${show(tg.lo)} … ${tg.hi === null ? 'never' : show(hi)}`);
  }
  if (json) console.log(JSON.stringify(results, null, 1));
  process.exitCode = failed ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) main();
