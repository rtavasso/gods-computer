// Number Line: the rules as numbers. Charts come from the generated music,
// judgement windows are exact to the millisecond, the device's audio lag
// shifts judgement by exactly itself, runs replay exactly, and the shared
// constants act through the game's own rules (D-025).
import { describe, expect, it } from 'vitest';
import { deriveSeed } from '../../src/core/rng.ts';
import { Solo, replay, runBot } from '../../src/core/solo.ts';
import { timingBot } from '../../src/universes/number-line/bot.sim.ts';
import {
  CAL_KEEP,
  CAL_LIMIT,
  STABLE_TIME,
  WINDOW_LEVELS,
  calibratedOffset,
  idleRate,
  numberLine,
  rulesFrom,
  trackOpen,
  type NLAction,
  type NLState,
} from '../../src/universes/number-line/sim.ts';
import {
  ENTROPY_STABLE,
  LAG_LIMIT_MS,
  RESUME_SECONDS,
  SPEED_STABLE,
  advanceRun,
  driftMs,
  instabilityRate,
  noteTime,
  press,
  runLength,
  startRun,
  type Rules,
  type Run,
} from '../../src/universes/number-line/play.sim.ts';
import { TARGET_RULES, TARGET_STARS, TRACK_COUNT, bandOf, chartFor, notesPerSecond, starsUnder, track } from '../../src/universes/number-line/setlist.sim.ts';
import type { Chart } from '../../src/universes/number-line/chart.sim.ts';

const SEEDS = [1, 2, 3];

function rules(constants: Record<string, number> = {}, shared: Record<string, number> = {}): Rules {
  return rulesFrom({
    constants: { TIMING_WINDOW: 25, TEMPO: 1, APPROACH: 1.2, COMBO_CAP: 2, ...constants },
    shared: { TIME: 0, ENTROPY: 0.3, GRAVITY: 1, ...shared },
  });
}

function solo(setup: { seed?: number; levels?: Record<string, number>; shared?: Record<string, number>; focused?: boolean } = {}) {
  const s = new Solo<NLState, NLAction>(numberLine, { seed: setup.seed ?? 5, ...setup });
  return s;
}

/** Step a focused solo until its run's song clock reaches `t` (or the run ends). */
function playTo(s: Solo<NLState, NLAction>, t: number): void {
  for (let guard = 0; guard < 100_000; guard++) {
    const run = s.state.run;
    if (!run || run.end || run.t >= t - 1e-9) return;
    s.step(s.stepSize);
  }
}

/** Open every band (records as if each track had been cleared once). */
function openAll(s: Solo<NLState, NLAction>): void {
  for (const r of s.state.records) r.clears = 1;
}

describe('charts come from the music', () => {
  it('the first 64 notes of a band 3 track, for three seeds', () => {
    const snap = SEEDS.map((seed) =>
      chartFor(seed, 6, 0.3)
        .notes.slice(0, 64)
        .map((n) => `${n.t.toFixed(4)} ${n.hold ? `hold ${(n.end - n.t).toFixed(3)}` : 'tap'} m${n.metric} ${n.src}${n.overlap ? ' overlap' : ''}`)
        .join('\n'),
    );
    expect(snap).toMatchSnapshot();
  });

  it('every note lands on a generated onset of its own voice, within 1 ms', () => {
    for (const seed of SEEDS) {
      for (let i = 0; i < TRACK_COUNT; i++) {
        const chart = chartFor(seed, i, 0.3);
        const events = [...track(seed, i).song.events, ...chart.ghosts].sort((a, b) => a.t - b.t);
        for (const n of chart.notes) {
          let lo = 0;
          let hi = events.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (events[mid]!.t < n.t - 0.001) lo = mid + 1;
            else hi = mid;
          }
          let found = false;
          for (let k = lo; k < events.length && events[k]!.t <= n.t + 0.001; k++) if (events[k]!.voice === n.src) found = true;
          expect(found, `seed ${seed} track ${i}: a ${n.src} note at ${n.t.toFixed(4)} s has no onset`).toBe(true);
        }
      }
    }
  });

  it('notes are in time order and holds end after they start', () => {
    for (const seed of SEEDS) {
      for (let i = 0; i < TRACK_COUNT; i++) {
        const notes = chartFor(seed, i, 0.3).notes;
        expect(notes.length).toBeGreaterThan(40);
        for (let k = 1; k < notes.length; k++) expect(notes[k]!.t).toBeGreaterThanOrEqual(notes[k - 1]!.t);
        for (const n of notes) expect(n.end).toBeGreaterThanOrEqual(n.t);
      }
    }
  });

  it('ratings sit near their targets and rise smoothly through the setlist', () => {
    for (const seed of SEEDS) {
      const stars = Array.from({ length: TRACK_COUNT }, (_, i) => starsUnder(seed, i, TARGET_RULES));
      stars.forEach((s, i) => expect(Math.abs(s - TARGET_STARS[i]!), `seed ${seed} track ${i}: ${s.toFixed(2)}★`).toBeLessThan(0.5));
      const bandMean = [0, 1, 2, 3].map((b) => stars.filter((_, i) => bandOf(i) === b).reduce((a, x) => a + x, 0) / 3);
      for (let b = 1; b < 4; b++) expect(bandMean[b]!).toBeGreaterThan(bandMean[b - 1]! + 0.4);
      for (let i = 1; i < TRACK_COUNT; i++) expect(stars[i]! - stars[i - 1]!).toBeLessThan(1);
    }
  });
});

describe('judgement windows are exact', () => {
  const chart = chartFor(9, 0, 0.3);
  const first = (r: Rules) => noteTime(chart, { rules: r, jitterSeed: 1 }, 0);
  /** A fresh run's verdict on one press `ms` real ms from the first note (+ late). */
  function judge(r: Rules, ms: number): { kind: number; counts: Run['counts']; cursor: number } {
    const run = startRun(0, r, 1);
    press(run, chart, 0, first(r) + (ms / 1000) * r.rate);
    return { kind: run.last?.kind ?? -1, counts: run.counts, cursor: run.cursor };
  }

  for (const level of [0, 4, 8]) {
    for (const tempo of [1, 1.5]) {
      const r = rules({ TIMING_WINDOW: WINDOW_LEVELS[level]!, TEMPO: tempo });
      it(`TIMING_WINDOW ${r.perfect} ms at ×${tempo}: a press on a window's edge counts, 1 ms past it doesn't`, () => {
        for (const side of [-1, 1]) {
          expect(judge(r, side * r.perfect).kind).toBe(0);
          expect(judge(r, side * (r.perfect + 1)).kind).toBe(1);
          expect(judge(r, side * r.great).kind).toBe(1);
          expect(judge(r, side * (r.great + 1)).kind).toBe(2);
          expect(judge(r, side * r.good).kind).toBe(2);
        }
        // 1 ms late past Good: the note was already missed when the press came.
        const late = judge(r, r.good + 1);
        expect(late.counts[3]).toBe(1);
        expect(late.kind).toBe(3);
        // 1 ms early past Good: an early miss (it takes the note).
        const early = judge(r, -(r.good + 1));
        expect(early.counts[3]).toBe(1);
        expect(early.kind).toBe(6);
        // Far too early: a stray press that leaves the note alone.
        const stray = judge(r, -(r.early + 1));
        expect(stray.cursor).toBe(0);
        expect(stray.counts).toEqual([0, 0, 0, 0]);
      });
    }
  }
});

describe('heard time: the device lag shifts judgement by exactly itself', () => {
  function firstHit(lagMs: number, pressLateMs: number): { err: number; lag: number } {
    const s = solo({ seed: 11 });
    s.act({ type: 'start', track: 0, lagMs });
    const run = s.state.run!;
    const chart = chartFor(s.state.seed, 0, run.rules.entropy);
    const at = noteTime(chart, run, 0) + (pressLateMs / 1000) * run.rules.rate;
    playTo(s, at - 0.05);
    expect(s.act({ type: 'press', key: 0, t: at }).ok).toBe(true);
    return { err: s.state.run!.errs[0]!, lag: s.state.run!.lag };
  }

  it('a press heard on the note is judged on it, whatever the lag', () => {
    for (const lag of [0, 17, 37.5, 120]) {
      const r = firstHit(lag, lag);
      expect(r.lag).toBeCloseTo(lag / 1000, 12);
      expect(r.err).toBe(0);
    }
  });

  it('the same press is judged `lag` ms earlier with a lag', () => {
    for (const lag of [10, 42, 90]) {
      expect(firstHit(0, 30).err).toBe(30);
      expect(firstHit(lag, 30).err).toBeCloseTo(30 - lag, 6);
    }
  });

  it('misses wait for the note to be heard, and the lag has a limit', () => {
    const s = solo({ seed: 11 });
    s.act({ type: 'start', track: 0, lagMs: 200, practice: true });
    const run = s.state.run!;
    const chart = chartFor(s.state.seed, 0, run.rules.entropy);
    const missAt = noteTime(chart, run, 0) + (run.rules.good / 1000) * run.rules.rate;
    playTo(s, missAt + 0.15);
    expect(s.state.run!.cursor).toBe(0);
    playTo(s, missAt + 0.21);
    expect(s.state.run!.cursor).toBe(1);
    s.act({ type: 'retry', lagMs: 5000 });
    expect(s.state.run!.lag).toBeCloseTo(LAG_LIMIT_MS / 1000, 12);
    expect(s.state.run!.practice).toBe(true);
    s.act({ type: 'retry' });
    expect(s.state.run!.lag).toBeCloseTo(LAG_LIMIT_MS / 1000, 12);
  });

  it('the lag is in song seconds: twice the speed, twice the song time', () => {
    const s = solo({ seed: 11, levels: { TEMPO: 4 } });
    s.act({ type: 'start', track: 0, lagMs: 50 });
    expect(s.state.run!.lag).toBeCloseTo(0.05 * 1.5, 12);
  });
});

describe('runs replay exactly', () => {
  it('a timing bot playing whole songs replays to the same score, results and records', () => {
    const setup = { seed: 4 };
    const bot = timingBot({ sigma: 40 }, trackOpen);
    const { solo: played, inputs } = runBot(numberLine, setup, bot, 260, 3);
    const again = replay(numberLine, setup, inputs, 260);
    expect(played.state.runs).toBeGreaterThan(1);
    expect(played.state.records.some((r) => r.bestScore > 0)).toBe(true);
    expect(JSON.stringify(again.save())).toBe(JSON.stringify(played.save()));
    expect(again.output.toString()).toBe(played.output.toString());
  });

  it('in a song, one big step judges the same as many small ones', () => {
    for (const practice of [true, false]) {
      const r = rules();
      const chart = chartFor(5, 4, r.entropy);
      const big = startRun(4, r, 7, practice);
      const small = startRun(4, r, 7, practice);
      advanceRun(big, chart, 40);
      for (let k = 0; k < 4000; k++) advanceRun(small, chart, 0.01);
      expect(small.cursor).toBe(big.cursor);
      expect(small.counts).toEqual(big.counts);
      expect(small.end).toBe(big.end);
      expect(small.health).toBeCloseTo(big.health, 9);
      expect(small.t).toBeCloseTo(big.t, 6);
      if (practice) expect(big.cursor).toBeGreaterThan(100);
      else expect(big.end).toBe('failed');
    }
  });
});

describe('practice', () => {
  it('has no fail and never touches the setlist', () => {
    const s = solo({ seed: 6 });
    const before = JSON.stringify(s.state.records);
    s.act({ type: 'start', track: 0, practice: true });
    // Nobody presses anything: every note is a miss.
    for (let k = 0; k < 40_000 && !s.state.result; k++) s.step(s.stepSize);
    const res = s.state.result!;
    expect(res.practice).toBe(true);
    expect(res.end).toBe('cleared');
    expect(res.counts[3]).toBeGreaterThan(50);
    expect(JSON.stringify(s.state.records)).toBe(before);
  });

  it('a real run fails when health runs out, and counts as an attempt', () => {
    const s = solo({ seed: 6 });
    s.act({ type: 'start', track: 0 });
    for (let k = 0; k < 40_000 && !s.state.result; k++) s.step(s.stepSize);
    expect(s.state.result!.end).toBe('failed');
    expect(s.state.result!.progress).toBeLessThan(0.5);
    expect(s.state.records[0]!.attempts).toBe(1);
    expect(s.state.records[0]!.clears).toBe(0);
  });
});

describe('pausing', () => {
  it('looking away freezes the song; coming back counts in before it plays on', () => {
    const s = solo({ seed: 8 });
    s.act({ type: 'start', track: 1 });
    playTo(s, 3);
    s.setFocused(false);
    const t = s.state.run!.t;
    expect(s.state.run!.paused).toBe(true);
    s.setFocused(true);
    s.advance(2);
    expect(s.state.run!.t).toBe(t);
    expect(s.act({ type: 'resume' }).ok).toBe(true);
    expect(s.state.run!.countdown).toBe(RESUME_SECONDS);
    expect(s.act({ type: 'press', key: 0 }).ok).toBe(false);
    s.advance(RESUME_SECONDS);
    expect(s.state.run!.t).toBeCloseTo(t, 9);
    s.advance(0.5);
    expect(s.state.run!.t).toBeGreaterThan(t + 0.4);
  });
});

describe('calibration', () => {
  it('records taps, keeps the last few, ignores ones nowhere near a click, and stops', () => {
    const s = solo();
    expect(s.act({ type: 'calTap', ms: 10 }).ok).toBe(false);
    expect(s.act({ type: 'calibrate' }).ok).toBe(true);
    expect(s.act({ type: 'calTap', ms: CAL_LIMIT + 1 }).ok).toBe(false);
    for (let i = 0; i < CAL_KEEP + 5; i++) s.act({ type: 'calTap', ms: i });
    expect(s.state.calib!.length).toBe(CAL_KEEP);
    expect(s.state.calib![0]).toBe(5);
    expect(s.act({ type: 'calStop' }).ok).toBe(true);
    expect(s.state.calib).toBeNull();
  });

  it("can't start mid-song, only from a pause", () => {
    const s = solo();
    s.act({ type: 'start', track: 0 });
    expect(s.act({ type: 'calibrate' }).ok).toBe(false);
    s.act({ type: 'pause' });
    expect(s.act({ type: 'calibrate' }).ok).toBe(true);
  });

  it('the offset is the median tap, so a stray tap or two does not move it', () => {
    expect(calibratedOffset([])).toBe(0);
    expect(calibratedOffset([20, 22, 24, 300, 21, 23, -250])).toBe(22);
    expect(calibratedOffset([10, 20])).toBe(15);
  });
});

describe('shared constants are physics (D-025)', () => {
  it('TIME scales the song speed, and the stable edge is where speed passes ×1.5', () => {
    expect(rules({}, { TIME: 1 }).rate).toBeCloseTo(2, 12);
    expect(rules({}, { TIME: -1 }).rate).toBeCloseTo(0.5, 12);
    expect(rules({}, { TIME: STABLE_TIME }).rate).toBeLessThanOrEqual(SPEED_STABLE);
    expect(rules({}, { TIME: STABLE_TIME + 0.25 }).rate).toBeGreaterThan(SPEED_STABLE);
    expect(instabilityRate(rules({}, { TIME: STABLE_TIME }).rate)).toBe(0);
    expect(instabilityRate(rules({}, { TIME: STABLE_TIME + 0.25 }).rate)).toBeGreaterThan(0);
  });

  it('faster songs and more GRAVITY are worth more stars; a wider window less', () => {
    const at = (r: Rules) => starsUnder(2, 5, r);
    expect(at(rules({}, { TIME: 0.25 }))).toBeGreaterThan(at(rules()));
    expect(at(rules({}, { GRAVITY: 2 }))).toBeGreaterThan(at(rules()));
    expect(at(rules()) - at(rules({}, { GRAVITY: 0 }))).toBeGreaterThan(0);
    expect(at(rules({ TIMING_WINDOW: 54 }))).toBeLessThan(at(rules()));
  });

  it('ENTROPY adds ghost notes, and past 0.6 they drift off the beat', () => {
    const quiet = chartFor(3, 4, 0);
    const noisy = chartFor(3, 4, 0.9);
    expect(quiet.ghosts.length).toBe(0);
    expect(noisy.ghosts.length).toBeGreaterThan(5);
    expect(noisy.notes.length).toBeGreaterThan(quiet.notes.length);
    const onBeat = (c: Chart, r: Rules) => c.notes.every((n, i) => noteTime(c, { rules: r, jitterSeed: 3 }, i) === n.t);
    expect(driftMs(rules({}, { ENTROPY: ENTROPY_STABLE }))).toBe(0);
    expect(onBeat(chartFor(3, 4, ENTROPY_STABLE), rules({}, { ENTROPY: ENTROPY_STABLE }))).toBe(true);
    expect(driftMs(rules({}, { ENTROPY: 0.9 }))).toBeGreaterThan(30);
    expect(onBeat(noisy, rules({}, { ENTROPY: 0.9 }))).toBe(false);
  });

  it('a song played past ×1.5 crashes the scheduler, at the moment instability fills', () => {
    const s = solo({ seed: 3, shared: { TIME: 1 } });
    s.act({ type: 'start', track: 0, practice: true });
    const crashAt = 1 / instabilityRate(2);
    s.advance(crashAt - 0.5);
    expect(s.state.crashed).toBe(false);
    s.advance(1);
    expect(s.state.crashed).toBe(true);
    expect(s.state.result!.end).toBe('crashed');
    expect(s.act({ type: 'start', track: 0 }).ok).toBe(false);
    expect(s.act({ type: 'restart' }).ok).toBe(true);
    expect(s.state.crashed).toBe(false);
  });
});

describe('in the background', () => {
  it('plays its best band to itself at the rate status() reports', () => {
    const s = solo({ seed: 12, focused: false });
    const recs = s.state.records;
    for (const i of [0, 1, 3]) Object.assign(recs[i]!, { clears: 1, bestAcc: 0.9 });
    const rate = idleRate(s.state, rules());
    expect(rate).toBeGreaterThan(0);
    expect(numberLine.status(s.state, s.context()).outputPerSec.toNumber()).toBeCloseTo(rate, 12);
    s.advance(120);
    expect(s.output.toNumber()).toBeCloseTo(rate * 120, 6);
  });

  it('past ×1.5 it fills instability and crashes; inside it, instability drains', () => {
    const s = solo({ seed: 12, focused: false, levels: { TEMPO: 8 } });
    Object.assign(s.state.records[0]!, { clears: 1, bestAcc: 0.9 });
    s.advance(39);
    expect(s.state.crashed).toBe(false);
    expect(numberLine.status(s.state, s.context()).health).toBe('fragile');
    s.advance(2);
    expect(s.state.crashed).toBe(true);
    const calm = solo({ seed: 12, focused: false });
    calm.state.instability = 0.5;
    calm.advance(10);
    expect(calm.state.instability).toBeLessThan(0.5);
  });

  it('a song left open waits, paused, for the player', () => {
    const s = solo({ seed: 2 });
    s.act({ type: 'start', track: 0 });
    playTo(s, 1);
    s.setFocused(false);
    s.advance(60);
    expect(s.state.run!.paused).toBe(true);
    expect(s.state.run!.t).toBeCloseTo(1, 1);
  });
});

describe('the setlist', () => {
  it('opens a band at two clears in the one before', () => {
    const s = solo();
    expect([0, 1, 2].every((i) => trackOpen(s.state, i))).toBe(true);
    expect(trackOpen(s.state, 3)).toBe(false);
    expect(s.act({ type: 'start', track: 3 }).ok).toBe(false);
    s.state.records[0]!.clears = 1;
    expect(trackOpen(s.state, 3)).toBe(false);
    s.state.records[2]!.clears = 1;
    expect(trackOpen(s.state, 3)).toBe(true);
    expect(trackOpen(s.state, 6)).toBe(false);
  });

  it('a refactored or reseeded universe composes a different setlist', () => {
    const a = new Solo<NLState, NLAction>(numberLine, { seed: 1 }).state.seed;
    expect(a).toBe(deriveSeed(1, 'number-line') >>> 0);
    expect(track(a, 0).song.events.length).toBeGreaterThan(0);
    expect(JSON.stringify(chartFor(a, 0, 0.3).notes.slice(0, 8))).not.toBe(JSON.stringify(chartFor(a + 1, 0, 0.3).notes.slice(0, 8)));
  });

  it('presses outside the key range or with junk times are refused before they reach the rules', () => {
    expect(numberLine.parseAction({ type: 'press', key: 64 })).toBeNull();
    expect(numberLine.parseAction({ type: 'press', key: 1, t: Number.NaN })).toBeNull();
    expect(numberLine.parseAction({ type: 'start', track: 0, lagMs: 'x' })).toBeNull();
    expect(numberLine.parseAction({ type: 'start', track: 0, practice: true, lagMs: 12 })).toEqual({ type: 'start', track: 0, practice: true, lagMs: 12 });
    expect(numberLine.parseAction({ type: 'calTap', ms: 12.5 })).toEqual({ type: 'calTap', ms: 12.5 });
  });

  it("the browser frame-rate run plays the densest track, long enough to measure (seed 2, track 12)", () => {
    // tests/e2e/number-line.spec.ts opens play.html?u=number-line&seed=2 and
    // plays track 12 for 60 s; this keeps that choice honest.
    const s = new Solo<NLState, NLAction>(numberLine, { seed: 2 });
    const rules = rulesFrom(s.context());
    const nps = Array.from({ length: TRACK_COUNT }, (_, i) => notesPerSecond(s.state.seed, i, rules));
    expect(nps.indexOf(Math.max(...nps))).toBe(TRACK_COUNT - 1);
    expect(runLength(chartFor(s.state.seed, TRACK_COUNT - 1, rules.entropy), rules)).toBeGreaterThan(65);
  });

  it('openAll helper opens every band (used by the balance runs)', () => {
    const s = solo();
    openAll(s);
    expect(trackOpen(s.state, TRACK_COUNT - 1)).toBe(true);
  });
});
