// The bird game's simulation (src/birds/sim): headless and deterministic,
// the seed hand (drift, counter-steering, smoothness, the jerk, fatigue, the
// held breath), birds coming in stages and scaring off, the camera hand
// (raise speed, the shutter's jolt, blur from the mouse), reading the phone,
// and the days: individuals, naming, trust and how you are.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENV, NEVER, emptyEvents, emptyInput, ensurePool, goInside, headlessFrame, hints, moodTarget, nameBird, namingCandidate,
  relationships, scoreFrame, shakiness, sleep, startDay, startGame, step,
  type Bird, type BirdsState, type FrameBird, type FrameDescription, type StepEvents, type StepInput,
} from '../../src/birds/sim/index.ts';
import { tolerances } from '../../src/birds/sim/birds.ts';
import { BIRDS, BONDS, DAY, DT, HAND, MOOD } from '../../src/birds/numbers.ts';
import { speciesById } from '../../src/birds/species.ts';

const SIM = resolve(import.meta.dirname, '..', '..', 'src', 'birds', 'sim');

const FORBIDDEN = [
  /\bMath\.random\b/,
  /\bDate\.now\b/,
  /\bnew Date\b/,
  /\bperformance\.now\b/,
  /\bwindow\./,
  /\bdocument\./,
  /\blocalStorage\b/,
  /\brequestAnimationFrame\b/,
  /\bsetTimeout\b/,
  /\bsetInterval\b/,
  /\bfrom ['"]three['"]/,
];

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/**
 * Every module the sim loads, following relative imports. A statement that
 * is `import type` or `export type` loads nothing (it's erased), so it isn't
 * followed: the contract names view types (the phone, Avian's app) the sim
 * never runs.
 */
function simModules(): string[] {
  const seen = new Set<string>();
  const queue = readdirSync(SIM).filter((f) => f.endsWith('.ts')).map((f) => join(SIM, f));
  while (queue.length) {
    const f = queue.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(^|[;\n])\s*(import|export)(\s+type)?\b[^;]*?from\s+['"](\.[^'"]+)['"]/g)) {
      if (m[3]) continue;
      queue.push(resolve(dirname(f), m[4]!));
    }
  }
  return [...seen];
}

type Driver = (s: BirdsState, i: number) => Partial<StepInput>;

/** Play `seconds` with input from `drive` (a fixed input or a function of the state); returns everything that happened. */
function play(s: BirdsState, seconds: number, drive: Partial<StepInput> | Driver = {}, ev: StepEvents = emptyEvents()): StepEvents {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const over = typeof drive === 'function' ? drive(s, i) : drive;
    step(s, { ...emptyInput(), ...over }, DEFAULT_ENV, ev);
  }
  return ev;
}

/** A good player's mouse: hand out, correcting smoothly against the drift (cm this step). */
function steady(s: BirdsState, over: Partial<StepInput> = {}): Partial<StepInput> {
  const h = s.hand;
  return { handOut: true, steerX: -(h.dx + 1.2 * h.x) * DT, steerY: -(h.dy + 1.2 * h.y) * DT, ...over };
}
const steadily = (over: Partial<StepInput> = {}): Driver => (s) => steady(s, over);

/** Out in the yard with nothing arriving, no twitch due and no wind. */
function yard(seed: number): BirdsState {
  const s = startGame(seed);
  startDay(s);
  s.nextArrival = NEVER;
  s.hand.twitchAt = NEVER;
  s.wind.next = NEVER;
  return s;
}

/** The hand out and open, held steady. */
function handOut(seed: number): BirdsState {
  const s = yard(seed);
  play(s, 0.6, steadily());
  return s;
}

function putOnHand(s: BirdsState, species: string, indiv: string | null = null): Bird {
  const b: Bird = {
    id: s.nextBirdId++, species, indiv, phase: 'onHand', t: 0, place: 'hand:0', flight: null, stage: 'hand', decisionsLeft: 3, nextDecision: 3,
    alarm: 0, unease: 0, fled: false, onHandTime: 0, calmTime: 0, ate: false, fed: false, nextCall: 99, act: 'idle', actT: 0, actDur: 0.5,
    facing: 0, lookYaw: 0, lookPitch: 0, wings: 0, sinceBalance: 0,
  };
  s.birds.push(b);
  return b;
}

function perchAt(s: BirdsState, species: string, perch: string, indiv: string | null = null): Bird {
  const b = putOnHand(s, species, indiv);
  Object.assign(b, { phase: 'perched', place: `perch:${perch}`, stage: 'near', decisionsLeft: 8, nextDecision: 1 });
  return b;
}

/** Raise the phone slowly (W tapped, so the raise never speeds up), hand steady. */
function raiseSlowly(s: BirdsState, over: Partial<StepInput> = {}): StepEvents {
  return play(s, 5, (st, i) => steady(st, { raise: st.phone.raise < 1 && i % 6 < 3 ? 1 : 0, ...over }));
}

const offset = (s: BirdsState) => Math.hypot(s.hand.x, s.hand.y);

describe('the bird sim is headless and deterministic', () => {
  const files = simModules();
  it('follows the sim into its imports', () => {
    expect(files.some((f) => f.endsWith(join('sim', 'step.ts')))).toBe(true);
    expect(files.some((f) => f.endsWith('numbers.ts'))).toBe(true);
  });
  for (const f of files) {
    it(`${f.slice(f.indexOf('src'))} uses no clock, DOM or unseeded randomness`, () => {
      const src = stripComments(readFileSync(f, 'utf8'));
      for (const re of FORBIDDEN) expect(src, `${re} in ${f}`).not.toMatch(re);
    });
  }

  it('plays the same from the same seed and input', () => {
    const script = (s: BirdsState) => {
      startDay(s);
      play(s, 240, (st, i) => {
        const t = i * DT;
        return {
          handOut: t > 1 && (t < 70 || t > 80),
          steerX: Math.sin(t * 0.7) > 0.8 ? 0.05 : 0,
          raise: t % 20 > 12 ? 1 : t % 20 < 2 ? -1 : 0,
          shutter: t % 20 > 14 && t % 2 < 0.1,
          breath: t % 20 > 13 && t % 20 < 15,
          look: t > 100 && t < 104,
        };
      });
      return JSON.stringify(s);
    };
    const a = script(startGame(7));
    const b = script(startGame(7));
    const c = script(startGame(8));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('keeps the state plain JSON (finite numbers, no functions or undefined)', () => {
    const s = startGame(3);
    startDay(s);
    play(s, 60, (st, i) => steady(st, { raise: 1, shutter: i % 30 === 0, breath: i % 200 < 60 }));
    const bad: string[] = [];
    const walk = (v: unknown, path: string) => {
      if (typeof v === 'number' && !Number.isFinite(v)) bad.push(path);
      else if (typeof v === 'function' || v === undefined) bad.push(path);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    };
    walk(s, 's');
    expect(bad).toEqual([]);
  });
});

describe('the seed hand', () => {
  it('drifts on its own, and steering smoothly against the drift keeps it near rest', () => {
    const loose = yard(11);
    const held = yard(11);
    let looseMax = 0;
    let heldMax = 0;
    play(loose, 40, (st) => {
      looseMax = Math.max(looseMax, offset(st));
      return { handOut: true };
    });
    play(held, 40, (st) => {
      heldMax = Math.max(heldMax, offset(st));
      return steady(st);
    });
    expect(looseMax).toBeGreaterThan(2);
    expect(heldMax).toBeLessThan(looseMax / 3);
    expect(held.learned.steer).toBeGreaterThan(0);
  });

  it('judges smoothness: overcorrecting reads as jerky, and the bird on the hand leaves', () => {
    const calm = handOut(12);
    const twitchy = handOut(12);
    const a = putOnHand(calm, 'junco');
    const b = putOnHand(twitchy, 'junco');
    play(calm, 2, steadily());
    play(twitchy, 2, (st, i) => steady(st, { steerX: -(st.hand.dx + 1.2 * st.hand.x) * DT + (i % 2 ? 0.25 : -0.25) }));
    expect(twitchy.hand.jerk).toBeGreaterThan(5 * calm.hand.jerk);
    expect(a.phase).toBe('onHand');
    expect(b.fled).toBe(true);
  });

  it('jerks back to rest past 9 cm, counts it, and the jerk flushes the bird on the hand', () => {
    const s = handOut(13);
    const b = putOnHand(s, 'house-sparrow');
    let jerked = false;
    let most = 0;
    for (let i = 0; i < 60 && !jerked; i++) {
      most = Math.max(most, offset(s));
      jerked = step(s, { ...emptyInput(), handOut: true, steerX: 1.2 }).jerked;
    }
    expect(jerked).toBe(true);
    expect(most).toBeGreaterThan(HAND.strainAt);
    expect(s.stats.jerks).toBe(1);
    expect(offset(s)).toBe(0);
    expect(b.fled).toBe(true);
  });

  it('tires while out and recovers at rest', () => {
    const s = handOut(14);
    play(s, 60, steadily());
    const tired = s.hand.fatigue;
    expect(tired).toBeGreaterThan(0.4);
    play(s, 3, { handOut: false });
    expect(s.hand.fatigue).toBeLessThan(tired - 0.2);
    play(s, 10, { handOut: false });
    expect(s.hand.fatigue).toBe(0);
  });

  it('a held breath steadies the hands for a few seconds; then the rebound is shakier until it is caught', () => {
    const s = handOut(15);
    expect(shakiness(s)).toBeCloseTo(1, 1);
    play(s, 1, steadily({ breath: true }));
    expect(s.hand.breath).toBe(1);
    expect(shakiness(s)).toBeLessThan(0.4);
    // held past its limit, it goes: the rebound is as deep as the breath was long
    for (let i = 0; i < HAND.breathMax / DT && s.hand.breath > 0; i++) step(s, { ...emptyInput(), ...steady(s, { breath: true }) });
    expect(s.hand.breath).toBeLessThan(-0.9);
    expect(shakiness(s)).toBeGreaterThan(2);
    // still held: it can't be held again until it's caught
    play(s, 1, steadily({ breath: true }));
    expect(s.hand.breath).toBeLessThan(0);
    play(s, HAND.reboundMax, steadily());
    expect(s.hand.breath).toBe(0);
    expect(s.learned.breath).toBe(1);
  });

  it('changes seed at once at rest; held out the hand closes, refills and opens', () => {
    const s = yard(16);
    s.unlocked.sunflower = true;
    s.portions.sunflower = 5;
    s.unlocked.nyjer = true;
    s.portions.nyjer = 5;
    const ev = play(s, DT, { seed: 'sunflower' });
    expect(s.seedInHand).toBe('sunflower');
    expect(ev.seedChanged).toBe(true);
    play(s, 0.6, steadily());
    play(s, DT, steadily({ seed: 'nyjer' }));
    play(s, 0.5, steadily());
    expect(s.seedInHand).toBe('sunflower');
    expect(s.hand.open).toBeLessThan(0.5);
    play(s, HAND.seedChange, steadily());
    expect(s.seedInHand).toBe('nyjer');
    play(s, 0.5, steadily());
    expect(s.hand.open).toBeGreaterThan(0.95);
    // a seed you don't have is not taken
    play(s, 2, steadily({ seed: 'golden' }));
    expect(s.seedInHand).toBe('nyjer');
  });
});

describe('birds come in stages, and judge the hands', () => {
  it('the first visitor shows a clue before it arrives', () => {
    const s = startGame(21);
    startDay(s);
    const ev = play(s, 20, { handOut: true });
    expect(ev.clues.length).toBeGreaterThan(0);
    expect(ev.clues[0]!.species).toBe(BIRDS.firstVisitor);
    expect(ev.arrived.length).toBeGreaterThan(0);
    expect(s.arrivals).toBeGreaterThan(0);
  });

  it('a steady hand brings a bold bird down from the near branch; it eats, stays, and that counts as a feeding', () => {
    const s = handOut(22);
    const b = perchAt(s, 'house-sparrow', 'near-1');
    const ev = play(s, 45, steadily());
    expect(ev.landed).toContain(b.id);
    expect(ev.fed).toContain(b.id);
    expect(s.stats.feedings).toBe(1);
    expect(s.today.fed).toHaveLength(1);
  });

  it('bold birds tolerate more than shy ones, and each stage closer tolerates less', () => {
    const s = yard(23);
    const sparrow = putOnHand(s, 'house-sparrow');
    const cardinal = putOnHand(s, 'cardinal');
    expect(tolerances(s, sparrow, 'hand').speed).toBeGreaterThan(tolerances(s, cardinal, 'hand').speed);
    expect(tolerances(s, sparrow, 'hand').jerk).toBeGreaterThan(tolerances(s, cardinal, 'hand').jerk);
    expect(tolerances(s, sparrow, 'hand').raise).toBeGreaterThan(tolerances(s, cardinal, 'hand').raise);
    const t = (k: 'tree' | 'near' | 'approach') => tolerances(s, sparrow, k).speed;
    expect(t('tree')).toBeGreaterThan(t('near'));
    expect(t('near')).toBeGreaterThan(t('approach'));
  });

  it('a steady hand answers a twitch and keeps a shy bird; an unanswered twitch scares it off', () => {
    const run = (answer: boolean) => {
      const s = handOut(24);
      const b = putOnHand(s, 'cardinal');
      s.hand.twitchAt = s.t + 0.8;
      play(s, 3, (st) => (answer ? steady(st) : { handOut: true }));
      return { b, s };
    };
    const kept = run(true);
    const lost = run(false);
    expect(kept.b.phase).toBe('onHand');
    expect(lost.b.fled).toBe(true);
    expect(lost.s.stats.flushed).toBe(1);
  });

  it('raising the phone fast spooks a shy bird; raising it slowly does not', () => {
    const fast = handOut(25);
    const slow = handOut(25);
    const a = putOnHand(fast, 'cardinal');
    const b = putOnHand(slow, 'cardinal');
    play(fast, 1.5, steadily({ raise: 1 }));
    raiseSlowly(slow);
    expect(a.fled).toBe(true);
    expect(slow.phone.raise).toBe(1);
    expect(b.fled).toBe(false);
    expect(b.alarm).toBeLessThan(0.5);
  });

  it('resting the hand sends a bird on it away, unafraid', () => {
    const s = handOut(26);
    const b = putOnHand(s, 'chickadee');
    play(s, 0.2, { handOut: false });
    expect(b.phase).toBe('leaving');
    expect(b.fled).toBe(false);
  });

  it('a bird on paid seed eats a portion', () => {
    const s = yard(27);
    s.unlocked.sunflower = true;
    s.portions.sunflower = 3;
    s.seedInHand = 'sunflower';
    play(s, 0.6, steadily());
    const b = putOnHand(s, 'chickadee');
    play(s, 4, steadily());
    expect(b.ate).toBe(true);
    expect(s.portions.sunflower).toBe(3 - BIRDS.portionPerLanding);
  });

  it('rarer birds linger longer before they give up and go', () => {
    expect(BIRDS.linger.common).toBe(0);
    expect(BIRDS.linger.rare).toBeGreaterThan(BIRDS.linger.uncommon);
    expect(BIRDS.lureFloor).toBeGreaterThanOrEqual(0.3);
  });
});

describe('the camera hand', () => {
  const bird = (over: Partial<FrameBird> = {}): FrameBird => ({
    birdId: 1, species: 'chickadee', share: 0.12, cut: 0, cx: 0.5, cy: 0.5,
    headUp: false, eyeToward: false, wingsOpen: false, onHand: false, inFlight: false, ...over,
  });
  const frame = (birds: FrameBird[], over: Partial<FrameDescription> = {}): FrameDescription => ({ birds, turnSpeed: 0, shake: 0, zoom: 1, ...over });

  it('no bird is a photo of leaves', () => {
    const p = scoreFrame(frame([bird({ share: 0.005 })]), {});
    expect(p.main).toBeNull();
    expect(p.q).toBe(0);
  });

  it('framing, sharpness and moment multiply into quality and stars', () => {
    const plain = scoreFrame(frame([bird()]), {});
    expect(plain.framing).toBeCloseTo(1);
    expect(plain.sharpness).toBeCloseTo(1);
    expect(plain.q).toBeCloseTo(1 / 1.6);
    expect(plain.stars).toBe(4);
    const best = scoreFrame(frame([bird({ headUp: true, eyeToward: true, onHand: true })]), {});
    expect(best.q).toBeCloseTo((1.15 * 1.1 * 1.25) / 1.6);
    expect(best.stars).toBe(5);
    expect(best.tags).toContain('HAND-FED');
  });

  it('too small, cut by the edge or off-centre loses framing', () => {
    expect(scoreFrame(frame([bird({ share: 0.035 })]), {}).framing).toBeCloseTo(0.5);
    expect(scoreFrame(frame([bird({ cut: 0.2 })]), {}).framing).toBeCloseTo(0.7);
    expect(scoreFrame(frame([bird({ cx: 0.95, cy: 0.95 })]), {}).framing).toBeLessThan(0.85);
  });

  it('turning, shake, flight and soft zoom blur it', () => {
    expect(scoreFrame(frame([bird()], { turnSpeed: 20 }), {}).sharpness).toBeCloseTo(0.5);
    expect(scoreFrame(frame([bird()], { shake: 0.5 }), {}).sharpness).toBeCloseTo(0.7);
    expect(scoreFrame(frame([bird({ inFlight: true })]), {}).sharpness).toBeCloseTo(0.5);
    const fast = scoreFrame(frame([bird({ inFlight: true })]), { fastshutter: true });
    expect(fast.sharpness).toBeCloseTo(1);
    expect(fast.tags).toContain('IN FLIGHT');
    expect(scoreFrame(frame([bird()], { zoom: 3 }), {}).sharpness).toBeCloseTo(0.8);
    expect(scoreFrame(frame([bird()], { zoom: 3 }), { lens: true }).sharpness).toBeCloseTo(1);
  });

  it('wings open and two birds are moments', () => {
    const p = scoreFrame(frame([bird({ wingsOpen: true }), bird({ birdId: 2, share: 0.05, cx: 0.3 })]), {});
    expect(p.tags).toEqual(expect.arrayContaining(['WINGS OPEN', 'DUO']));
    expect(p.main?.birdId).toBe(1);
  });

  it('the raise speeds up the longer the key is held, and the lower key brings it down', () => {
    const s = handOut(31);
    play(s, 0.3, steadily({ raise: 1 }));
    const early = s.phone.raiseRate;
    play(s, 0.3, steadily({ raise: 1 }));
    expect(s.phone.raiseRate).toBeGreaterThan(early);
    play(s, 1, steadily({ raise: 1 }));
    expect(s.phone.raised).toBe(true);
    expect(s.learned.raise).toBe(1);
    play(s, 1, steadily({ raise: -1 }));
    expect(s.phone.raise).toBe(0);
  });

  it('the headless estimate sees a bird on the hand when the phone is up', () => {
    const s = handOut(32);
    raiseSlowly(s);
    const b = putOnHand(s, 'chickadee');
    play(s, 0.5, steadily());
    const fb = headlessFrame(s, DEFAULT_ENV).birds.find((x) => x.birdId === b.id);
    expect(fb).toBeDefined();
    expect(fb!.onHand).toBe(true);
    expect(fb!.share).toBeGreaterThan(0.03);
    expect(fb!.share).toBeLessThan(0.35);
  });

  it('the click jolts the phone; the photo lands when the exposure ends, scored, and marks the life list', () => {
    const s = handOut(33);
    s.owned.silent = true;
    raiseSlowly(s);
    putOnHand(s, 'chickadee');
    play(s, 0.5, steadily({ breath: true }));
    const shake = s.phone.shake;
    const click = step(s, { ...emptyInput(), ...steady(s, { shutter: true, breath: true }) });
    expect(click.shutter).toBe(true);
    expect(click.shots).toHaveLength(0);
    expect(s.phone.shake).toBeGreaterThan(shake);
    const ev = play(s, 0.2, steadily({ shutter: true, breath: true }));
    expect(ev.shots).toHaveLength(1);
    const p = s.roll[0]!;
    expect(p.species).toBe('chickadee');
    expect(p.tags).toEqual(expect.arrayContaining(['HAND-FED', 'LIFER']));
    expect(p.stars).toBeGreaterThanOrEqual(3);
    expect(p.day).toBe(1);
    expect(s.life.chickadee!.photographed).toBe(true);
    expect(s.life.chickadee!.bestPhotoId).toBe(p.id);
    expect(speciesById(p.species!).name).toBe('Black-capped Chickadee');
  });

  it('moving the mouse during the exposure blurs the photo', () => {
    const shoot = (mouse: number) => {
      const s = handOut(34);
      s.owned.silent = true;
      raiseSlowly(s);
      putOnHand(s, 'house-sparrow');
      play(s, 0.4, steadily());
      play(s, 0.3, (st, i) => steady(st, { shutter: i === 0, steerX: -(st.hand.dx + 1.2 * st.hand.x) * DT + (i > 0 && i < 4 ? mouse : 0) }));
      return s.roll[0]!;
    };
    const still = shoot(0);
    const moved = shoot(0.35);
    expect(moved.blur).toBeGreaterThan(still.blur + 0.2);
    expect(moved.q).toBeLessThan(still.q);
  });

  it('fires once per press, and burst keeps firing while held', () => {
    const s = handOut(35);
    raiseSlowly(s);
    let ev = play(s, 1, steadily({ shutter: true }));
    expect(ev.shots).toHaveLength(1);
    s.owned.burst = true;
    play(s, DT, steadily());
    ev = play(s, 1, steadily({ shutter: true }));
    expect(ev.shots.length).toBeGreaterThanOrEqual(6);
    expect(ev.shots.length).toBeLessThanOrEqual(8);
  });

  it('a lowered phone takes no photo', () => {
    const s = handOut(36);
    const ev = play(s, 0.5, steadily({ shutter: true }));
    expect(ev.shutter).toBe(false);
    expect(ev.shots).toHaveLength(0);
  });
});

describe('reading the phone', () => {
  it('Tab brings the phone close: it comes down first, the shutter is off, and the hand goes uncorrected', () => {
    const s = handOut(41);
    raiseSlowly(s);
    const ev = play(s, 1, steadily({ look: true, shutter: true }));
    expect(s.phone.look).toBe(1);
    expect(s.phone.raise).toBe(0);
    expect(ev.shutter).toBe(false);
    // the mouse is on the phone now: steering no longer reaches the hand
    expect(Math.hypot(s.hand.ux, s.hand.uy)).toBeLessThan(1e-3);
    expect(s.today.phoneTime).toBeGreaterThan(0.5);
    expect(s.learned.look).toBe(1);
    play(s, 1, steadily());
    expect(s.phone.look).toBe(0);
  });
});

/** A day in the yard spent feeding one individual `times` times, then bed. */
function feedingDay(s: BirdsState, indiv: string, times = 1): void {
  startDay(s);
  s.nextArrival = NEVER;
  s.hand.twitchAt = NEVER;
  s.wind.next = NEVER;
  play(s, 0.6, steadily());
  for (let k = 0; k < times; k++) {
    const b = putOnHand(s, s.individuals[indiv]!.species, indiv);
    for (let i = 0; i < 12 / DT && !b.fed; i++) step(s, { ...emptyInput(), ...steady(s) });
    expect(b.fed).toBe(true);
    play(s, 1, { handOut: false });
    play(s, 1, steadily());
  }
  goInside(s);
  sleep(s);
}

describe('days and the birds you know', () => {
  it('takes no yard input outside the yard, and dusk sends you in', () => {
    const s = startGame(51);
    play(s, 1, { handOut: true, raise: 1 });
    expect(s.hand.out).toBe(false);
    expect(s.phone.raise).toBe(0);
    startDay(s);
    s.day.t = DAY.yardLen - 0.5;
    const ev = play(s, 1, { handOut: true });
    expect(ev.wentInside).toBe(true);
    expect(s.day.phase).toBe('evening');
    expect(s.hand.out).toBe(false);
    const night = sleep(s)!;
    expect(night.day).toBe(2);
    expect(s.day).toMatchObject({ n: 2, phase: 'morning' });
  });

  it('a bird is familiar once it comes back to feed again, and is offered a name after four feedings over three days', () => {
    const s = startGame(52);
    const id = ensurePool(s, 'chickadee')[0]!.id;
    const ind = () => s.individuals[id]!;
    feedingDay(s, id);
    expect(ind().bond).toBe('stranger');
    expect(ind().trust).toBeGreaterThan(0);
    feedingDay(s, id);
    expect(ind().bond).toBe('familiar');
    expect(namingCandidate(s)).toBeNull();
    feedingDay(s, id, 2);
    expect(ind().feedings).toBe(BONDS.nameFeedings);
    expect(namingCandidate(s)?.id).toBe(id);
    expect(nameBird(s, id, '  Pip ')).toBe(true);
    expect(ind()).toMatchObject({ name: 'Pip', bond: 'named' });
    expect(namingCandidate(s)).toBeNull();
  });

  it('spooking a bird close to you costs a little of its trust', () => {
    const s = handOut(53);
    const id = ensurePool(s, 'cardinal')[0]!.id;
    s.individuals[id]!.trust = 0.5;
    const b = putOnHand(s, 'cardinal', id);
    play(s, 1, (st, i) => steady(st, { steerX: i % 2 ? 0.3 : -0.3 }));
    expect(b.fled).toBe(true);
    expect(s.individuals[id]!.trust).toBeCloseTo(0.5 - BONDS.spookLoss, 5);
  });

  it('trust fades for a bird you have not seen in a while; a named bird never forgets you entirely', () => {
    const s = startGame(54);
    const [a, b] = ensurePool(s, 'house-sparrow');
    Object.assign(s.individuals[a!.id]!, { bond: 'familiar', trust: 0.3, feedings: 3 });
    Object.assign(s.individuals[b!.id]!, { bond: 'named', name: 'Bea', trust: 0.2, feedings: 6 });
    for (let d = 0; d < 8; d++) {
      startDay(s);
      goInside(s);
      sleep(s);
    }
    const fa = s.individuals[a!.id]!;
    const fb = s.individuals[b!.id]!;
    if (!fa.migrating) expect(fa.trust).toBeLessThan(0.3);
    expect(fb.trust).toBeGreaterThanOrEqual(BONDS.namedFloor);
  });

  it('how you are follows the birds you know: named ones, and what you have learned about them', () => {
    const s = startGame(55);
    const [a] = ensurePool(s, 'junco');
    const ind = s.individuals[a!.id]!;
    Object.assign(ind, { bond: 'familiar', trust: 0.5, feedings: 3, lastSeenDay: s.day.n });
    const familiar = relationships(s);
    expect(familiar).toBeCloseTo(MOOD.familiar * (0.4 + 0.6 * 0.5), 5);
    ind.bond = 'named';
    const named = relationships(s);
    expect(named).toBeGreaterThan(familiar * 3);
    ind.learned = { seed: true, hour: true, quirk: false };
    expect(relationships(s)).toBeCloseTo(named + 2 * MOOD.known * (0.4 + 0.6 * 0.5), 5);
    // a day of feeding lifts the target; a day on the phone instead sinks it
    s.today.fed.push({ indiv: a!.id, species: 'junco', firstTime: false });
    const fedDay = moodTarget(s);
    s.today.fed = [];
    s.today.phoneTime = 200;
    expect(moodTarget(s)).toBeLessThan(fedDay - 0.05);
  });

  it('hints follow the moment: no "hold your hand out" once it is out, the shutter once the phone is up, Tab while reading', () => {
    const s = yard(56);
    expect(hints(s).join(' ')).toContain('[Space]');
    play(s, 0.6, steadily());
    expect(hints(s).join(' ')).not.toContain('[Space]');
    raiseSlowly(s);
    expect(hints(s).join(' ')).toContain('[Click]');
    play(s, 1, steadily({ look: true }));
    expect(hints(s).join(' ')).toContain('[Tab]');
    expect(hints(s).join(' ')).not.toContain('[Click]');
  });
});
