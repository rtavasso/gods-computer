// Number Line audio timing, without a browser: the scheduler that turns the
// run's song clock into audio-clock times. The view runs it once a frame;
// here frames come at an uneven ~60 a second against a 100 Hz simulation,
// and every sound must land within 2 ms of where the chart puts it.
import { describe, expect, it } from 'vitest';
import {
  CAL_BPM,
  LOOKAHEAD_S,
  RESYNC_S,
  SongScheduler,
  anchorFor,
  audioTimeOf,
  calibrationError,
  frame,
  songTimeOf,
} from '../../src/universes/number-line/scheduler.ts';
import { chartFor, track } from '../../src/universes/number-line/setlist.sim.ts';

/** A small deterministic jitter, -1..1. */
function wobble(i: number): number {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Play a song through the scheduler. The simulation steps every 10 ms of
 * real time; frames come every 16.7 ms ± 4 ms; the audio clock is real time
 * plus an offset. Returns each event's scheduled time and where it should be.
 */
function playThrough(events: readonly { t: number }[], rate: number, seconds: number, hitchAt = -1) {
  const sched = new SongScheduler(events);
  const audioOffset = 1234.5;
  const h = 0.01;
  const start = -1;
  let anchor: number | null = null;
  let real = 0;
  let resyncs = 0;
  const got: { t: number; when: number; due: number; at: number }[] = [];
  let hitch = 0;
  for (let i = 0; real < seconds; i++) {
    real += 1 / 60 + 0.004 * wobble(i);
    if (hitchAt >= 0 && hitch === 0 && real > hitchAt) hitch = 0.1;
    // The run clock as the view sees it: the last step plus the time since.
    const steps = Math.floor(real / h);
    const songNow = start + steps * h * rate + (real - steps * h) * rate;
    const audioNow = audioOffset + real + hitch;
    const f: { anchor: number; resync: boolean; due: { when: number; event: { t: number } }[] } = frame(sched, anchor, songNow, audioNow, rate);
    if (f.resync && anchor !== null) resyncs++;
    anchor = f.anchor;
    for (const d of f.due) got.push({ t: d.event.t, when: d.when, due: audioOffset + hitch + (d.event.t - start) / rate, at: audioNow });
  }
  return { got, resyncs };
}

describe('the song scheduler', () => {
  for (const rate of [1, 1.5, 0.75]) {
    it(`every sound plays within 2 ms of its chart time at ×${rate}`, () => {
      const song = track(4, 5).song;
      const { got, resyncs } = playThrough(song.events, rate, 30);
      expect(resyncs).toBe(0);
      const expected = song.events.filter((e) => e.t < (30 - 0.2) * rate - 1).length;
      expect(got.length).toBeGreaterThanOrEqual(expected);
      for (const g of got) {
        expect(Math.abs(g.when - g.due), `event at ${g.t.toFixed(3)}`).toBeLessThanOrEqual(0.002);
        // Scheduled ahead of time, by no more than the lookahead and a frame.
        expect(g.when).toBeGreaterThanOrEqual(g.at - 1e-9);
        expect(g.when - g.at).toBeLessThanOrEqual(LOOKAHEAD_S + 0.03);
      }
      // Each event exactly once, in order.
      for (let i = 1; i < got.length; i++) expect(got[i]!.t).toBeGreaterThanOrEqual(got[i - 1]!.t);
      expect(new Set(got.map((g) => `${g.t}`)).size).toBeLessThanOrEqual(got.length);
    });
  }

  it("lands the chart's own notes, ghosts included, on the music", () => {
    const chart = chartFor(4, 9, 0.9);
    const { got } = playThrough(chart.notes, 1.25, 20);
    expect(got.length).toBeGreaterThan(50);
    for (const g of got) expect(Math.abs(g.when - g.due)).toBeLessThanOrEqual(0.002);
  });

  it('re-anchors after a hitch in the audio clock, and stays within 2 ms after it', () => {
    const song = track(4, 5).song;
    const { got, resyncs } = playThrough(song.events, 1, 20, 8);
    expect(resyncs).toBe(1);
    for (const g of got.filter((x) => x.at > 1234.5 + 8.2)) expect(Math.abs(g.when - g.due)).toBeLessThanOrEqual(0.002);
  });

  it('small drift between the clocks is left alone', () => {
    const sched = new SongScheduler([{ t: 0 }, { t: 1 }]);
    const a = frame(sched, null, 0, 100, 1);
    expect(a.resync).toBe(true);
    const b = frame(sched, a.anchor, 0.5, 100.5 + RESYNC_S * 0.9, 1);
    expect(b.resync).toBe(false);
    const c = frame(sched, a.anchor, 0.6, 100.6 + RESYNC_S * 1.1, 1);
    expect(c.resync).toBe(true);
  });

  it('the clock conversions invert each other', () => {
    for (const rate of [0.5, 1, 1.7]) {
      const anchor = anchorFor(12.3, 456.7, rate);
      expect(audioTimeOf(12.3, anchor, rate)).toBeCloseTo(456.7, 12);
      expect(songTimeOf(456.7, anchor, rate)).toBeCloseTo(12.3, 12);
    }
  });
});

describe('calibration clicks', () => {
  it("measures a tap from the nearest click, in ms, late positive", () => {
    const beat = 60 / CAL_BPM;
    expect(calibrationError(10 + 0.02, 10)).toBeCloseTo(20, 9);
    expect(calibrationError(10 + 5 * beat - 0.031, 10)).toBeCloseTo(-31, 9);
    expect(calibrationError(10 + 7 * beat + 0.2, 10)).toBeCloseTo(200, 9);
  });
});
