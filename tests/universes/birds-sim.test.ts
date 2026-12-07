// The bird game's simulation (src/birds/sim): headless and deterministic,
// the seed hand, birds coming to it and scaring off, and photo scoring.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENV, NEVER, emptyEvents, emptyInput, headlessFrame, scoreFrame, startGame, step,
  type Bird, type BirdsState, type FrameBird, type FrameDescription, type StepInput,
} from '../../src/birds/sim/index.ts';
import { DT, HAND } from '../../src/birds/numbers.ts';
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

/** Every module the sim loads, following relative imports (type-only ones too). */
function simModules(): string[] {
  const seen = new Set<string>();
  const queue = readdirSync(SIM).filter((f) => f.endsWith('.ts')).map((f) => join(SIM, f));
  while (queue.length) {
    const f = queue.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) queue.push(resolve(dirname(f), m[1]!));
  }
  return [...seen];
}

function run(s: BirdsState, seconds: number, inp: Partial<StepInput> = {}): void {
  const base = { ...emptyInput(), ...inp };
  for (let i = 0; i < Math.round(seconds / DT); i++) step(s, base);
}

function birdOnHand(s: BirdsState, species: string): Bird {
  const b: Bird = {
    id: s.nextBirdId++, species, indiv: null, phase: 'onHand', t: 0, place: 'hand:0', flight: null, decisionsLeft: 3, nextDecision: 3,
    alarm: 0, fled: false, onHandTime: 0, calmTime: 0, ate: false, act: 'idle', actT: 0, actDur: 0.5,
    facing: 0, lookYaw: 0, lookPitch: 0, wings: 0, sinceBalance: 0,
  };
  s.birds.push(b);
  return b;
}

/** A game with the hand out and open and nothing else arriving. */
function handOut(seed: number): BirdsState {
  const s = startGame(seed);
  s.nextArrival = NEVER;
  s.hand.twitchAt = NEVER;
  run(s, 0.5, { handOut: true });
  return s;
}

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
      for (let i = 0; i < 180 / DT; i++) {
        const t = i * DT;
        step(s, {
          ...emptyInput(),
          handOut: t > 1 && (t < 70 || t > 80),
          steerX: Math.sin(t * 0.7) > 0.8 ? 1 : 0,
          phoneRaised: t % 20 > 12,
          aimYaw: 0.002 * Math.sin(t),
          shutter: t % 20 > 14 && t % 2 < 0.1,
        });
      }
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
    run(s, 60, { handOut: true, phoneRaised: true, shutter: true });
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
  it('drifts on its own, and steering against the drift keeps it calmer', () => {
    const avg = (steer: boolean) => {
      let sum = 0;
      let n = 0;
      for (const seed of [1, 2, 3]) {
        const s = startGame(seed);
        s.nextArrival = NEVER;
        for (let i = 0; i < 120 / DT; i++) {
          const h = s.hand;
          h.fatigue = 0.2;
          const ex = h.vx + 0.4 * h.x;
          const ey = h.vy + 0.4 * h.y;
          step(s, { ...emptyInput(), handOut: true, steerX: steer && Math.abs(ex) > 0.6 ? -Math.sign(ex) : 0, steerY: steer && Math.abs(ey) > 0.6 ? -Math.sign(ey) : 0 });
          sum += h.motion;
          n++;
        }
      }
      return sum / n;
    };
    const still = avg(false);
    const steered = avg(true);
    expect(still).toBeGreaterThan(1.5);
    expect(steered).toBeLessThan(still * 0.8);
  });

  it('jerks back to rest past 9 cm and counts it', () => {
    const s = handOut(1);
    s.hand.x = HAND.jerkAt + 0.5;
    const ev = step(s, { ...emptyInput(), handOut: true });
    expect(ev.jerked).toBe(true);
    expect(s.hand.x).toBe(0);
    expect(s.stats.jerks).toBe(1);
  });

  it('tires while out and recovers at rest', () => {
    const s = handOut(1);
    run(s, 40, { handOut: true });
    const tired = s.hand.fatigue;
    expect(tired).toBeGreaterThan(0.3);
    run(s, 4, { handOut: false });
    expect(s.hand.fatigue).toBeLessThan(tired);
  });

  it('closes for a seed change and opens with the new seed', () => {
    const s = handOut(1);
    s.unlocked.sunflower = true;
    s.portions.sunflower = 25;
    const ev = emptyEvents();
    step(s, { ...emptyInput(), handOut: true, seed: 'sunflower' }, DEFAULT_ENV, ev);
    expect(s.hand.pendingSeed).toBe('sunflower');
    run(s, HAND.seedChange + 0.6, { handOut: true });
    expect(s.seedInHand).toBe('sunflower');
    expect(s.hand.open).toBeGreaterThan(0.95);
  });
});

describe('birds and a steady hand', () => {
  it('a still hand brings a bold bird down', () => {
    let landed = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const s = handOut(seed);
      s.unlocked.sunflower = true;
      s.portions.sunflower = 25;
      s.seedInHand = 'sunflower';
      // a chickadee perched on the left branch
      const b = birdOnHand(s, 'chickadee');
      Object.assign(b, { phase: 'perched', place: 'perch:branch-l1', nextDecision: 1 });
      for (let i = 0; i < 20 / DT; i++) {
        s.hand.dx = 0;
        s.hand.dy = 0;
        const ev = step(s, { ...emptyInput(), handOut: true });
        if (ev.landed.includes(b.id)) {
          landed++;
          break;
        }
      }
    }
    expect(landed).toBeGreaterThanOrEqual(8);
  });

  it('a still hand keeps a shy bird; an unanswered twitch scares it off', () => {
    let keptStill = 0;
    let scared = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const calm = handOut(seed);
      const c = birdOnHand(calm, 'cardinal');
      for (let i = 0; i < 3 / DT; i++) {
        calm.hand.dx = calm.hand.dy = 0;
        step(calm, { ...emptyInput(), handOut: true });
      }
      if (c.phase === 'onHand') keptStill++;

      const twitchy = handOut(seed);
      const t = birdOnHand(twitchy, 'cardinal');
      twitchy.hand.twitchAt = twitchy.t + 0.3;
      let kicked = false;
      for (let i = 0; i < 3 / DT; i++) {
        if (!kicked) twitchy.hand.dx = twitchy.hand.dy = 0;
        const ev = step(twitchy, { ...emptyInput(), handOut: true });
        kicked ||= ev.twitched;
      }
      if (t.phase === 'leaving') scared++;
    }
    expect(keptStill).toBe(10);
    expect(scared).toBeGreaterThanOrEqual(7);
  });

  it('a bold bird tolerates more motion than a shy one', () => {
    const left = (species: string) => {
      let n = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const s = handOut(seed);
        const b = birdOnHand(s, species);
        for (let i = 0; i < 2.5 / DT; i++) {
          // a steady wobble of about 3 cm/s: past a cardinal's tolerance, within a chickadee's
          s.hand.dx = 3 * Math.cos(i * 0.05);
          s.hand.dy = 3 * Math.sin(i * 0.05);
          step(s, { ...emptyInput(), handOut: true });
        }
        if (b.fled) n++;
      }
      return n;
    };
    expect(left('cardinal')).toBeGreaterThan(left('chickadee'));
    expect(left('chickadee')).toBe(0);
  });

  it('lowering the hand sends a bird on it away', () => {
    const s = handOut(2);
    const b = birdOnHand(s, 'house-sparrow');
    run(s, 0.2, { handOut: false });
    expect(b.phase).toBe('leaving');
  });

  it('a jerk flushes every bird near you', () => {
    const s = handOut(4);
    const b = birdOnHand(s, 'house-sparrow');
    s.hand.x = HAND.jerkAt + 1;
    const ev = step(s, { ...emptyInput(), handOut: true });
    expect(ev.flushed).toContain(b.id);
    expect(b.fled).toBe(true);
  });

  it('a landing on paid seed eats a portion', () => {
    const s = handOut(5);
    s.unlocked.sunflower = true;
    s.portions.sunflower = 10;
    s.seedInHand = 'sunflower';
    birdOnHand(s, 'chickadee');
    for (let i = 0; i < 4 / DT; i++) {
      s.hand.dx = s.hand.dy = 0;
      step(s, { ...emptyInput(), handOut: true });
    }
    expect(s.portions.sunflower).toBe(9);
  });

  it('a fresh game has a visitor in the first seconds', () => {
    const s = startGame(11);
    const ev = emptyEvents();
    for (let i = 0; i < 13 / DT; i++) step(s, { ...emptyInput(), handOut: true }, DEFAULT_ENV, ev);
    expect(ev.arrived.length).toBeGreaterThanOrEqual(2);
    expect(s.life['house-sparrow']!.seen).toBe(true);
  });
});

describe('photos', () => {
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

  it('the headless estimate sees a bird on the hand when the phone is raised at it', () => {
    const s = handOut(3);
    const b = birdOnHand(s, 'chickadee');
    run(s, 1.2, { handOut: true, phoneRaised: true });
    const f = headlessFrame(s, DEFAULT_ENV);
    const fb = f.birds.find((x) => x.birdId === b.id);
    expect(fb).toBeDefined();
    expect(fb!.onHand).toBe(true);
    expect(fb!.share).toBeGreaterThan(0.03);
    expect(fb!.share).toBeLessThan(0.35);
  });

  it('the shutter takes a scored photo into the roll and marks the life list', () => {
    const s = handOut(3);
    birdOnHand(s, 'chickadee');
    run(s, 1.2, { handOut: true, phoneRaised: true });
    s.hand.dx = s.hand.dy = 0;
    const ev = step(s, { ...emptyInput(), handOut: true, phoneRaised: true, shutter: true });
    expect(ev.shots).toHaveLength(1);
    const p = s.roll[0]!;
    expect(p.species).toBe('chickadee');
    expect(p.tags).toEqual(expect.arrayContaining(['HAND-FED', 'LIFER']));
    expect(p.stars).toBeGreaterThanOrEqual(3);
    expect(s.life.chickadee!.photographed).toBe(true);
    expect(s.life.chickadee!.bestPhotoId).toBe(p.id);
    expect(speciesById(p.species!).name).toBe('Black-capped Chickadee');
  });

  it('the shutter fires once per press, and burst keeps firing while held', () => {
    const s = handOut(3);
    run(s, 1.2, { handOut: true, phoneRaised: true });
    let shots = 0;
    for (let i = 0; i < 1 / DT; i++) shots += step(s, { ...emptyInput(), handOut: true, phoneRaised: true, shutter: true }).shots.length;
    expect(shots).toBe(1);
    s.owned.burst = true;
    step(s, { ...emptyInput(), handOut: true, phoneRaised: true });
    shots = 0;
    for (let i = 0; i < 1 / DT; i++) shots += step(s, { ...emptyInput(), handOut: true, phoneRaised: true, shutter: true }).shots.length;
    expect(shots).toBeGreaterThanOrEqual(6);
    expect(shots).toBeLessThanOrEqual(8);
  });

  it('a lowered phone takes no photo', () => {
    const s = handOut(3);
    const ev = step(s, { ...emptyInput(), handOut: true, shutter: true });
    expect(ev.shots).toHaveLength(0);
  });
});
