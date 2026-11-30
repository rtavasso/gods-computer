// The Number Line's instruments: a small WebAudio synth that plays the songs
// the universe composes. Everything is made in code (oscillators, filtered
// noise), so there are no samples to license. Each voice family has its own
// bus, so a missed note can duck the instrument it was charted from.
import type { SharedAudio } from '../view.ts';
import type { SongEvent, Voice } from './song.sim.ts';

export type Bus = 'drums' | 'bass' | 'lead' | 'pad';

export function busOf(voice: Voice): Bus {
  if (voice === 'bass') return 'bass';
  if (voice === 'lead') return 'lead';
  if (voice === 'pad') return 'pad';
  return 'drums';
}

function hz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Master level of the synth, under the page's own volume. */
const LEVEL = 0.7;

export class Synth {
  readonly ctx: AudioContext;
  private readonly master: GainNode;
  private readonly comp: DynamicsCompressorNode;
  private readonly buses: Record<Bus, GainNode>;
  private readonly noise: AudioBuffer;
  private readonly live = new Set<AudioScheduledSourceNode>();

  /** Built on the page's shared audio: everything goes to `out`, so the device's volume and mute apply. */
  constructor(audio: SharedAudio) {
    const ctx = audio.ctx;
    this.ctx = ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.gain.value = LEVEL;
    this.master.connect(this.comp).connect(audio.out);
    const bus = () => {
      const g = ctx.createGain();
      g.connect(this.master);
      return g;
    };
    this.buses = { drums: bus(), bass: bus(), lead: bus(), pad: bus() };
    // One second of white noise, shared by every drum hit. Deterministic, so a song sounds the same each time.
    const n = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, n, n);
    const data = this.noise.getChannelData(0);
    let x = 0x2545f491;
    for (let i = 0; i < n; i++) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      data[i] = ((x >>> 0) / 4294967296) * 2 - 1;
    }
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  private track(src: AudioScheduledSourceNode): void {
    this.live.add(src);
    src.onended = () => this.live.delete(src);
  }

  private env(when: number, peak: number, attack: number, decay: number, out: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
    g.connect(out);
    return g;
  }

  private noiseHit(when: number, filter: BiquadFilterType, freq: number, q: number, peak: number, decay: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1;
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f).connect(this.env(when, peak, 0.001, decay, this.buses.drums));
    src.start(when, (when * 7.31) % 0.5);
    src.stop(when + decay + 0.05);
    this.track(src);
  }

  private tone(when: number, type: OscillatorType, freq: number, detune: number, out: AudioNode, stop: number): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(out);
    o.start(when);
    o.stop(stop);
    this.track(o);
    return o;
  }

  /** Play one song event at audio time `when`. `stepReal` is real seconds per 16th step. */
  play(ev: SongEvent, when: number, stepReal: number): void {
    const v = ev.vel;
    const ctx = this.ctx;
    switch (ev.voice) {
      case 'kick': {
        const g = this.env(when, 0.95 * v, 0.002, 0.32, this.buses.drums);
        const o = this.tone(when, 'sine', 150, 0, g, when + 0.4);
        o.frequency.setValueAtTime(150, when);
        o.frequency.exponentialRampToValueAtTime(46, when + 0.1);
        break;
      }
      case 'snare': {
        this.noiseHit(when, 'bandpass', 1900, 0.7, 0.55 * v, 0.17);
        this.tone(when, 'triangle', 185, 0, this.env(when, 0.32 * v, 0.001, 0.09, this.buses.drums), when + 0.15);
        break;
      }
      case 'ghost':
        this.noiseHit(when, 'bandpass', 2600, 1.1, 0.4 * v, 0.06);
        break;
      case 'hat':
        this.noiseHit(when, 'highpass', 7600, 0.7, 0.2 * v, 0.04);
        break;
      case 'open':
        this.noiseHit(when, 'highpass', 6800, 0.6, 0.17 * v, 0.26);
        break;
      case 'bass': {
        const dur = Math.max(0.08, ev.len * stepReal);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.Q.value = 6;
        f.frequency.setValueAtTime(900, when);
        f.frequency.exponentialRampToValueAtTime(240, when + Math.min(dur, 0.25));
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(0.34 * v, when + 0.006);
        g.gain.setValueAtTime(0.3 * v, when + dur);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.06);
        f.connect(g).connect(this.buses.bass);
        this.tone(when, 'sawtooth', hz(ev.pitch), 0, f, when + dur + 0.08);
        break;
      }
      case 'lead': {
        const dur = Math.max(0.06, ev.len * stepReal);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 2600;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(0.15 * v, when + 0.005);
        g.gain.exponentialRampToValueAtTime(0.09 * v, when + Math.min(dur, 0.12));
        g.gain.setValueAtTime(0.09 * v, when + dur);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.09);
        f.connect(g).connect(this.buses.lead);
        this.tone(when, 'square', hz(ev.pitch), -6, f, when + dur + 0.1);
        this.tone(when, 'sawtooth', hz(ev.pitch), 6, f, when + dur + 0.1);
        break;
      }
      case 'pad': {
        const dur = Math.max(0.3, ev.len * stepReal);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 950;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(0.05 * v, when + 0.25);
        g.gain.setValueAtTime(0.05 * v, when + dur);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.5);
        f.connect(g).connect(this.buses.pad);
        this.tone(when, 'sawtooth', hz(ev.pitch), -9, f, when + dur + 0.55);
        this.tone(when, 'sawtooth', hz(ev.pitch), 9, f, when + dur + 0.55);
        break;
      }
    }
  }

  /** A metronome click (count-in and calibration). */
  click(when: number, accent: boolean): void {
    const g = this.env(when, accent ? 0.5 : 0.32, 0.001, 0.05, this.master);
    this.tone(when, 'sine', accent ? 1760 : 1320, 0, g, when + 0.08);
  }

  /** A miss: the instrument the note came from drops out for a moment. */
  duck(bus: Bus): void {
    const g = this.buses[bus].gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.18, t + 0.02);
    g.linearRampToValueAtTime(1, t + 0.45);
  }

  /** Stop everything scheduled (pause, quit, a re-anchor), over `fade` seconds. */
  stopAll(fade = 0): void {
    const t = this.ctx.currentTime;
    const g = this.master.gain;
    if (fade > 0) {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0.0001, t + fade);
      g.setValueAtTime(LEVEL, t + fade + 0.02);
    }
    for (const src of this.live) {
      try {
        src.stop(t + fade);
      } catch {
        // Already stopped.
      }
    }
    this.live.clear();
  }

  /** Free this synth's nodes. The page's audio stays open for the next game. */
  close(): void {
    this.stopAll();
    try {
      this.comp.disconnect();
      this.master.disconnect();
    } catch {
      // Already disconnected.
    }
  }
}
