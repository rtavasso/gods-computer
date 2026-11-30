// Audio scheduling, kept pure so it can be tested without a browser.
//
// The judge's clock is the simulation's song time (run.t plus the time since
// its last step). Audio is scheduled ahead on the audio clock: an event at
// song time t plays at `anchor + t / rate`, where `anchor` is the audio time
// of song time 0. The view anchors once when a song starts or resumes, and
// again only if the two clocks drift apart by more than RESYNC_S (a hitch, a
// suspended audio device); otherwise both are real time and stay together.

/** Seconds of audio scheduled ahead of the song clock. */
export const LOOKAHEAD_S = 0.15;
/** Drift between the song and audio clocks, real seconds, that forces a re-anchor. */
export const RESYNC_S = 0.04;

/** Audio time of song time 0, given the song time now and the audio time now. */
export function anchorFor(songNow: number, audioNow: number, rate: number): number {
  return audioNow - songNow / rate;
}

/** Audio time at which song time `t` plays. */
export function audioTimeOf(t: number, anchor: number, rate: number): number {
  return anchor + t / rate;
}

/** Song time the audio clock is playing now. */
export function songTimeOf(audioNow: number, anchor: number, rate: number): number {
  return (audioNow - anchor) * rate;
}

export interface Timed {
  /** Song seconds. */
  t: number;
}

export interface Scheduled<E> {
  /** Audio-clock seconds. */
  when: number;
  event: E;
}

/** Walks a sorted list of events, handing each out once, a little before it plays. */
export class SongScheduler<E extends Timed> {
  private next = 0;
  private readonly events: readonly E[];

  constructor(events: readonly E[]) {
    this.events = events;
  }

  /** Start handing out events from song time `t` (a start, a resume or a re-anchor). */
  seek(t: number): void {
    let lo = 0;
    let hi = this.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.events[mid]!.t < t) lo = mid + 1;
      else hi = mid;
    }
    this.next = lo;
  }

  /** Every event not yet handed out with song time before `until`, with the audio time it plays at. */
  take(until: number, anchor: number, rate: number): Scheduled<E>[] {
    const out: Scheduled<E>[] = [];
    while (this.next < this.events.length && this.events[this.next]!.t < until) {
      const event = this.events[this.next++]!;
      out.push({ when: audioTimeOf(event.t, anchor, rate), event });
    }
    return out;
  }

  get done(): boolean {
    return this.next >= this.events.length;
  }
}

/**
 * One frame of the view's audio logic: given the song clock and the audio
 * clock, decide whether to (re)anchor, and what to schedule. Returns the new
 * anchor (unchanged if the clocks agree).
 */
export function frame<E extends Timed>(
  sched: SongScheduler<E>,
  anchor: number | null,
  songNow: number,
  audioNow: number,
  rate: number,
): { anchor: number; resync: boolean; due: Scheduled<E>[] } {
  let a = anchor;
  let resync = false;
  if (a === null || Math.abs(songTimeOf(audioNow, a, rate) - songNow) / rate > RESYNC_S) {
    a = anchorFor(songNow, audioNow, rate);
    sched.seek(songNow);
    resync = true;
  }
  return { anchor: a, resync, due: sched.take(songNow + LOOKAHEAD_S * rate, a, rate) };
}

// ------------------------------------------------------------------ calibration

/** Calibration plays a click every beat at this tempo. */
export const CAL_BPM = 100;
/** Silent beats before the first click that counts. */
export const CAL_LEAD_BEATS = 2;

/** A tap's distance from its nearest calibration click, real ms (+ late), given the audio time of the first click. */
export function calibrationError(tapAudio: number, firstClick: number, bpm = CAL_BPM): number {
  const beat = 60 / bpm;
  const k = Math.round((tapAudio - firstClick) / beat);
  return (tapAudio - (firstClick + k * beat)) * 1000;
}
