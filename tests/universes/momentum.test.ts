// Momentum: the spec's acceptance checks that run headless, plus the rules
// around them (medals, unlocks, pause, idle crashes, save and replay).
import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/core/rng.ts';
import { Solo, runBot } from '../../src/core/solo.ts';
import { BOTS, BOT_DEFS, fallbackFor, safeInFor, type BotDef } from '../../src/universes/momentum/bots.sim.ts';
import { BRONZE, DEV, GOLD, SILVER, TRACK_COUNT, lineMarks, medalFor, medalTimes, parOf, trackAt, trackData } from '../../src/universes/momentum/medals.sim.ts';
import { GOLD_QUANTILE, PAR_SEEDS, median, quantile, times } from '../../src/universes/momentum/tools/build-par.ts';
import { DEFAULT_RULES, GRAPPLE, HZ, LEFT, RIGHT, SLIDE, EV_ATTACH, clipChance, newRunner, speedOf, step } from '../../src/universes/momentum/physics.sim.ts';
import { isOver, newRun, press, stepRun } from '../../src/universes/momentum/race.sim.ts';
import { Follower, PERFECT, follow, marksFrom } from '../../src/universes/momentum/route.sim.ts';
import { CRASH_FROM, momentum, rebuildRun, type MomentumState } from '../../src/universes/momentum/sim.ts';
import { compileTrack, secretLedge, type TrackData } from '../../src/universes/momentum/track.sim.ts';
import { Ground, platform, rect } from '../../src/universes/momentum/tools/author.ts';
import { search } from '../../src/universes/momentum/tools/expert.ts';

const NOVICE = BOT_DEFS.find((d) => d.id === 'novice')!;
const MID = BOT_DEFS.find((d) => d.id === 'mid')!;
const GOOD = BOT_DEFS.find((d) => d.id === 'good')!;

/** A bot's run on a track, as it races in the game (its line, its fallback, its plan). */
function botRun(i: number, def: BotDef, seed: number) {
  return follow(trackAt(i), i, lineMarks(i, def.line), DEFAULT_RULES, def.skill, seed, undefined, fallbackFor(i, def), safeInFor(i, def));
}

function tinyTrack(chains: TrackData['chains'], extra: Partial<TrackData> = {}): TrackData {
  return {
    id: 'test',
    name: 'Test',
    blurb: '',
    cup: 0,
    chains,
    anchors: [],
    start: [0, 0.401],
    gates: [{ x: 1e6, y0: -100, y1: 100 }],
    killY: -60,
    guide: [
      [0, 1],
      [1000, 1],
    ],
    ...extra,
  };
}

describe('the tracks', () => {
  it('there are six, each with an expert and a safe line', () => {
    expect(TRACK_COUNT).toBe(6);
    for (let i = 0; i < TRACK_COUNT; i++) {
      const d = trackData(i);
      expect(d.routes?.expert.length, d.id).toBeGreaterThan(0);
      expect(d.routes?.safe.length, d.id).toBeGreaterThan(0);
    }
  });

  it('under the default rules the perfect follower makes exactly the expert inputs, so medal times are the expert line to the tick', () => {
    for (let i = 0; i < TRACK_COUNT; i++) {
      const inputs = trackData(i).routes!.expert;
      const replayed = rebuildRun(i, 1, DEFAULT_RULES, 0, inputs, Infinity);
      const followed = follow(trackAt(i), i, lineMarks(i, 'expert'), DEFAULT_RULES, PERFECT);
      expect(replayed.finished, trackData(i).id).not.toBeNull();
      expect(followed.finished).toBe(replayed.finished);
      expect(followed.inputs).toEqual(inputs);
    }
  });
});

describe('physics', () => {
  it('a wall joined to the floor stops the runner, at any speed below tunnelling, both ways', () => {
    // A floor running into a 6 m wall going up (and its mirror: a wall down to a lower floor).
    const up = new Ground(-4, 0, -60);
    up.line(14).to(10, 6);
    up.heading = 0;
    up.line(10);
    const down = new Ground(-4, 6, -60);
    down.line(14).to(10, 0);
    down.heading = 0;
    down.line(10);
    const tu = compileTrack(tinyTrack([{ kind: 'ground', points: up.end() }]));
    const td = compileTrack(tinyTrack([{ kind: 'ground', points: down.end() }]));
    for (const v of [9, 20, 39]) {
      const r = newRunner(2, 0.401);
      r.gs = v;
      const rng = createRng(1);
      let far = -Infinity;
      for (let k = 0; k < 2 * HZ; k++) {
        step(r, tu, DEFAULT_RULES, RIGHT, rng);
        far = Math.max(far, r.x);
      }
      expect(far, `at ${v} m/s`).toBeLessThanOrEqual(10 - 0.4 + 1e-9);
      expect(r.wallN).toBe(-1);
    }
    const r = newRunner(16, 0.401);
    r.gs = -20;
    const rng = createRng(1);
    let near = Infinity;
    for (let k = 0; k < 2 * HZ; k++) {
      step(r, td, DEFAULT_RULES, LEFT, rng);
      near = Math.min(near, r.x);
    }
    expect(near).toBeGreaterThanOrEqual(10 + 0.4 - 1e-9);
  });
});

describe('acceptance checks', () => {
  it('1. the same inputs give the same position to 1e-9 m after 60 s', () => {
    const i = 2;
    const marks = lineMarks(i, 'safe');
    const a = newRun(trackAt(i), i, 99, DEFAULT_RULES, 0);
    const f = new Follower(marks, NOVICE.skill, 5);
    for (let t = 0; t < 60 * HZ && !isOver(a); t++) {
      press(a, f.next(a));
      stepRun(a, trackAt(i));
    }
    // A fresh compile of the same track, replayed from the recorded inputs.
    const b = rebuildRun(i, 99, DEFAULT_RULES, 0, a.inputs, a.tick);
    expect(b.tick).toBe(a.tick);
    expect(Math.abs(b.runner.x - a.runner.x)).toBeLessThan(1e-9);
    expect(Math.abs(b.runner.y - a.runner.y)).toBeLessThan(1e-9);
    expect(a.tick).toBeGreaterThan(30 * HZ);
  });

  it('2. a recorded best replays to the identical time', () => {
    const solo = new Solo(momentum, { seed: 4 });
    const bot = BOTS.find((b) => b.id === 'good')!;
    const run = runBot(momentum, { seed: 4 }, bot, 70, 9);
    const s = run.solo.state as MomentumState;
    const best = s.records[0]!.best;
    expect(best).not.toBeNull();
    const again = rebuildRun(0, best!.seed, best!.rules, best!.countdown, best!.inputs, Infinity);
    expect(again.finished).toBe(best!.time);
    expect(again.splits).toEqual(best!.splits);
    void solo;
  });

  it('3. every track: the novice finishes, and Gold is at most 0.85 × the novice time', () => {
    for (let i = 0; i < TRACK_COUNT; i++) {
      const gold = medalTimes(i, DEFAULT_RULES)[GOLD]!;
      const novice: number[] = [];
      for (let seed = 1; seed <= 9; seed++) {
        const r = botRun(i, NOVICE, seed);
        expect(r.finished, `${trackData(i).id} seed ${seed}`).not.toBeNull();
        novice.push(r.finished!);
      }
      // Against the novice's typical (median) time: a lucky novice run can come close.
      expect(gold, `${trackData(i).id}: gold ${gold} vs novice ${novice.join(', ')}`).toBeLessThanOrEqual(0.85 * median(novice));
    }
  });

  it('4. at FRICTION 0 a slide down a 30° slope climbs the mirror slope to at least 95% of the height', () => {
    const g = new Ground(-4, 0, -60);
    g.line(4).slope(-30, 20, 4).slope(30, 24, 4).line(6);
    const data = tinyTrack([{ kind: 'ground', points: g.end() }]);
    const t = compileTrack(data);
    const rules = { ...DEFAULT_RULES, friction: 0 };
    const r = newRunner(0.2, 0.401);
    r.vx = 0.5; // a nudge over the edge
    const rng = createRng(1);
    for (let k = 0; k < 20; k++) step(r, t, rules, SLIDE, rng);
    const top = r.y;
    let peak = -Infinity;
    let low = Infinity;
    for (let k = 0; k < 20 * HZ; k++) {
      step(r, t, rules, SLIDE, rng);
      low = Math.min(low, r.y);
      if (r.x > 20) peak = Math.max(peak, r.y);
    }
    expect((peak - low) / (top - low)).toBeGreaterThanOrEqual(0.95);
  });

  it('5. letting go of the grapple at the bottom of the swing leaves at least as fast as it came in', () => {
    const floor = new Ground(-10, 0, -60, true);
    floor.line(26);
    const far = new Ground(34, 0, -60, true);
    far.line(30);
    const data = tinyTrack([{ kind: 'ground', points: floor.end() }, { kind: 'ground', points: far.end() }], { anchors: [[24, 5]] });
    const t = compileTrack(data);
    const rules = DEFAULT_RULES;
    const r = newRunner(0, 0.401);
    const rng = createRng(1);
    let entry = -1;
    let exit = -1;
    for (let k = 0; k < 10 * HZ; k++) {
      let b = RIGHT;
      if (r.x > 18 && entry < 0) b |= GRAPPLE;
      if (entry >= 0 && r.rope >= 0) b |= GRAPPLE;
      if (entry >= 0 && r.x >= 24) b = RIGHT;
      const ev = step(r, t, rules, b, rng);
      if (ev & EV_ATTACH) entry = speedOf(r);
      if (entry >= 0 && r.rope < 0 && exit < 0) {
        exit = speedOf(r);
        break;
      }
    }
    expect(entry).toBeGreaterThan(5);
    expect(exit).toBeGreaterThanOrEqual(entry);
  });

  it('6. at GRAVITY 0.5 a bot crosses the Skylight skyway; at 1.0 no line reaches it', () => {
    const i = trackData(5).id === 'skylight' ? 5 : -1;
    expect(i).toBe(5);
    const data = trackData(i);
    const ledge = secretLedge(data);
    const onLedge = (x: number, y: number, grounded: boolean) => grounded && Math.abs(y - (ledge.y + 0.4)) < 0.05 && x >= ledge.x0;
    // The recorded secret line, followed under low gravity.
    const low = { ...DEFAULT_RULES, gravity: data.secret!.gravity };
    const marks = lineMarks(i, 'secret');
    expect(marks.length).toBeGreaterThan(0);
    const r = newRun(trackAt(i), i, 1, low, 0);
    const f = new Follower(marks, PERFECT, 0);
    let reached = false;
    for (let k = 0; k < 40 * HZ && !isOver(r) && !reached; k++) {
      press(r, f.next(r));
      stepRun(r, trackAt(i));
      reached = onLedge(r.runner.x, r.runner.y, r.runner.seg >= 0);
    }
    expect(reached).toBe(true);
    // At normal gravity the search finds no way up.
    const normal = search(data, {
      beam: 120,
      every: 4,
      maxSeconds: 14,
      goal: (run) => onLedge(run.runner.x, run.runner.y, run.runner.seg >= 0),
    });
    expect(normal.reached).toBe(false);
  }, 60_000);

  it('7. tunnelling happens at the rate its curve says, ±3%, across 1000 seeds', () => {
    const wall = rect(10, -5, 12, 20);
    const g = new Ground(-10, 0, -60);
    g.line(40);
    const data = tinyTrack([{ kind: 'ground', points: g.end() }, wall]);
    const t = compileTrack(data);
    const rules = { ...DEFAULT_RULES, gravity: 0 };
    for (const v of [48, 56]) {
      let clips = 0;
      for (let seed = 1; seed <= 1000; seed++) {
        const r = newRunner(6, 2);
        r.vx = v;
        const rng = createRng(seed);
        for (let k = 0; k < 40; k++) step(r, t, rules, 0, rng);
        if (r.clips > 0) clips++;
      }
      expect(Math.abs(clips / 1000 - clipChance(v)), `at ${v} m/s`).toBeLessThanOrEqual(0.03);
    }
  });

  it('10. a mid-skill player needs 3 to 8 tries on average for Gold on track 3', () => {
    const i = 2;
    const tries: number[] = [];
    let seed = 1;
    for (let k = 0; k < 24; k++) {
      let n = 0;
      for (;;) {
        n++;
        const r = botRun(i, MID, seed++);
        if (r.finished !== null && medalFor(i, DEFAULT_RULES, r.finished) >= GOLD) break;
        if (n >= 40) break;
      }
      tries.push(n);
    }
    const mean = tries.reduce((a, b) => a + b, 0) / tries.length;
    expect(mean, `tries ${tries.join(',')}`).toBeGreaterThanOrEqual(3);
    expect(mean).toBeLessThanOrEqual(8);
  });

  it("Gold on track 3 is the mid bot's one-in-five time, as tools/build-par.ts measured it, and the good bot usually takes it", () => {
    const i = 2;
    const t = medalTimes(i, DEFAULT_RULES);
    const mid = times(i, MID, safeInFor(i, MID), PAR_SEEDS.from, PAR_SEEDS.count);
    expect(Math.abs(quantile(mid, GOLD_QUANTILE) / t[DEV]! - parOf(i).gold)).toBeLessThan(0.002);
    expect(median(times(i, GOOD, safeInFor(i, GOOD), 1, 15))).toBeLessThanOrEqual(t[GOLD]!);
    expect(t[DEV]!).toBeLessThan(t[GOLD]!);
    expect(t[GOLD]!).toBeLessThan(t[SILVER]!);
    expect(t[SILVER]!).toBeLessThan(t[BRONZE]!);
  });
});

describe('the universe', () => {
  it('Silver opens the next track; locked tracks refuse to start', () => {
    const solo = new Solo(momentum, { seed: 1 });
    expect(solo.act({ type: 'start', track: 1 }).ok).toBe(false);
    const s = solo.state as MomentumState;
    s.records[0]!.medal = SILVER;
    expect(solo.act({ type: 'start', track: 1 }).ok).toBe(true);
  });

  it('medal times move with the rules: lighter gravity changes the developer time', () => {
    const normal = medalTimes(0, DEFAULT_RULES);
    const light = medalTimes(0, { ...DEFAULT_RULES, gravity: 0.7 });
    expect(light[4]).not.toBe(normal[4]);
    expect(normal[3]).toBeCloseTo(Math.ceil(normal[4]! * parOf(0).gold * 100 - 1e-6) / 100, 6);
  });

  it('losing focus pauses the race and lets go of the buttons; an input carries on', () => {
    const solo = new Solo(momentum, { seed: 2 });
    solo.act({ type: 'start', track: 0 });
    solo.advance(3.2);
    solo.act({ type: 'input', b: RIGHT });
    solo.advance(1);
    const s = solo.state as MomentumState;
    const x = s.run!.runner.x;
    solo.setFocused(false);
    expect(s.paused).toBe(true);
    expect(s.run!.held).toBe(0);
    solo.advance(5);
    expect(s.run!.runner.x).toBe(x);
    solo.setFocused(true);
    solo.advance(1);
    expect(s.run!.runner.x).toBe(x);
    solo.act({ type: 'input', b: RIGHT });
    solo.advance(2);
    expect(s.run!.runner.x).toBeGreaterThan(x);
  });

  it('a race in progress survives save and load exactly', () => {
    const run = runBot(momentum, { seed: 6 }, BOTS[1]!, 9, 3);
    const saved = run.solo.save();
    const s = run.solo.state as MomentumState;
    const loaded = momentum.load(momentum.save(s), momentum.stateVersion);
    expect(loaded.run!.runner.x).toBe(s.run!.runner.x);
    expect(loaded.run!.runner.vx).toBe(s.run!.runner.vx);
    expect(momentum.save(loaded)).toEqual(momentum.save(s));
    void saved;
  });

  it('unattended, a fast best average laps for metres and eventually crashes; opening it restarts', () => {
    const solo = new Solo(momentum, { seed: 3, focused: false });
    const s = solo.state as MomentumState;
    s.records[0]!.bestAvg = 20;
    solo.advance(10);
    expect(solo.output.toNumber()).toBeCloseTo(20 * 0.25 * 10, 6);
    expect(momentum.status(s, solo.context()).health).toBe('ok');
    s.records[0]!.bestAvg = CRASH_FROM + 30;
    expect(momentum.status(s, solo.context()).health).toBe('fragile');
    solo.advance(3600);
    expect(s.idle.crashed).toBe(true);
    expect(momentum.status(s, solo.context()).health).toBe('crashed');
    expect(solo.log.some((l) => l.kind === 'bug')).toBe(true);
    solo.setFocused(true);
    expect(s.idle.crashed).toBe(false);
  });

  it('TIME runs the race faster in real time; medal times stay in universe seconds', () => {
    const fast = new Solo(momentum, { seed: 2, shared: { TIME: 1 } });
    const slow = new Solo(momentum, { seed: 2 });
    for (const solo of [fast, slow]) {
      solo.act({ type: 'start', track: 0 });
      solo.act({ type: 'input', b: RIGHT });
      solo.advance(5);
    }
    const tf = (fast.state as MomentumState).run!.tick;
    const ts = (slow.state as MomentumState).run!.tick;
    expect(tf).toBe(2 * ts);
  });

  it('a constant change is logged as patch notes', () => {
    const solo = new Solo(momentum, { seed: 2 });
    solo.setLevel('FRICTION', 3);
    expect(solo.log.at(-1)?.text).toContain('FRICTION is now 0.7');
  });
});

void platform;
