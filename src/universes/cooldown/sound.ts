// Cooldown's sounds, all made in code: short synth blips through the page's
// shared audio (volume and mute apply). Nothing here keeps running between
// sounds, so unmounting needs no cleanup beyond dropping the reference.
import type { SharedAudio } from '../view.ts';

export type Sound = 'hit' | 'hurt' | 'cast' | 'castFoe' | 'gold' | 'level' | 'kill' | 'death' | 'down' | 'win' | 'lose' | 'click' | 'deny';

/** Shortest gap between two of the same sound, ms, so a big wave doesn't buzz. */
const GAP: Partial<Record<Sound, number>> = { hit: 70, hurt: 90, gold: 90, castFoe: 120, deny: 250, click: 40 };

const noise = new WeakMap<AudioContext, AudioBuffer>();

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  let b = noise.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
    const d = b.getChannelData(0);
    // A fixed pattern (not Math.random) is plenty for a noise burst.
    let x = 12345;
    for (let i = 0; i < d.length; i++) {
      x = (x * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (x / 0x7fffffff) * 2 - 1;
    }
    noise.set(ctx, b);
  }
  return b;
}

export class Sfx {
  private last = new Map<Sound, number>();
  private readonly audio: () => SharedAudio | null;

  constructor(audio: () => SharedAudio | null) {
    this.audio = audio;
  }

  play(kind: Sound, nowMs: number): void {
    const a = this.audio();
    if (!a?.unlocked) return;
    const gap = GAP[kind] ?? 0;
    const prev = this.last.get(kind) ?? -1e9;
    if (nowMs - prev < gap) return;
    this.last.set(kind, nowMs);
    const ctx = a.ctx;
    const t = ctx.currentTime + 0.005;
    switch (kind) {
      case 'hit':
        this.tone(a, t, 'triangle', 520, 300, 0.07, 0.12);
        break;
      case 'hurt':
        this.tone(a, t, 'square', 180, 120, 0.09, 0.08);
        break;
      case 'cast':
        this.whoosh(a, t, 1800, 0.22, 0.22);
        this.tone(a, t, 'sine', 660, 990, 0.16, 0.08);
        break;
      case 'castFoe':
        this.whoosh(a, t, 900, 0.2, 0.12);
        break;
      case 'gold':
        this.tone(a, t, 'sine', 1320, 1320, 0.06, 0.1);
        this.tone(a, t + 0.06, 'sine', 1760, 1760, 0.1, 0.1);
        break;
      case 'level':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(a, t + i * 0.07, 'triangle', f, f, 0.16, 0.12));
        break;
      case 'kill':
        [392, 523, 784].forEach((f, i) => this.tone(a, t + i * 0.08, 'sawtooth', f, f, 0.18, 0.07));
        break;
      case 'death':
        this.tone(a, t, 'sawtooth', 220, 70, 0.7, 0.1);
        break;
      case 'down':
        this.whoosh(a, t, 400, 0.6, 0.3);
        this.tone(a, t, 'sine', 110, 40, 0.6, 0.25);
        break;
      case 'win':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(a, t + i * 0.11, 'triangle', f, f, 0.5, 0.12));
        break;
      case 'lose':
        [392, 349, 311, 262].forEach((f, i) => this.tone(a, t + i * 0.16, 'triangle', f, f * 0.98, 0.5, 0.1));
        break;
      case 'click':
        this.tone(a, t, 'square', 880, 880, 0.025, 0.05);
        break;
      case 'deny':
        this.tone(a, t, 'square', 150, 150, 0.08, 0.06);
        this.tone(a, t + 0.09, 'square', 150, 150, 0.08, 0.06);
        break;
    }
  }

  private tone(a: SharedAudio, t: number, type: OscillatorType, f0: number, f1: number, dur: number, vol: number): void {
    const osc = a.ctx.createOscillator();
    const gain = a.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(a.out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private whoosh(a: SharedAudio, t: number, freq: number, dur: number, vol: number): void {
    const src = a.ctx.createBufferSource();
    src.buffer = noiseBuffer(a.ctx);
    const filter = a.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.3), t + dur);
    filter.Q.value = 1.2;
    const gain = a.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(a.out);
    src.start(t);
    src.stop(t + dur + 0.02);
  }
}
