// Strata's sound, all made in code: digging, placing, hits, crafting, and a
// sparse generative score that follows the time of day and the depth.
// Nothing is loaded; every sound is an oscillator or a burst of noise.
import { T } from './tiles.sim.ts';

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

/** Small, seeded and fast: the view's own randomness (never the simulation's). */
function rng(seed: number): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseBuffers.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    const r = rng(0x5eed);
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    noiseBuffers.set(ctx, b);
  }
  return b;
}

/** How a tile sounds when dug: the band its grit rings at, and how woody it is. */
function material(tile: number): { freq: number; q: number; wood: boolean } {
  switch (tile) {
    case T.GRASS:
    case T.DIRT:
    case T.LEAVES:
      return { freq: 520, q: 0.8, wood: false };
    case T.SAND:
    case T.GRAVEL:
      return { freq: 900, q: 0.6, wood: false };
    case T.TRUNK:
    case T.PLANKS:
    case T.BENCH:
    case T.DOOR:
    case T.DOOR_TOP:
    case T.LADDER:
    case T.CHEST:
      return { freq: 700, q: 2, wood: true };
    case T.STONE:
    case T.COAL:
    case T.BRICKS:
    case T.FURNACE:
      return { freq: 1500, q: 1.4, wood: false };
    case T.SLATE:
    case T.IRON:
      return { freq: 1900, q: 1.8, wood: false };
    case T.BASALT:
    case T.CRYSTAL:
    case T.GLASS:
    case T.LAMP:
      return { freq: 2600, q: 2.4, wood: false };
    default:
      return { freq: 800, q: 1, wood: false };
  }
}

export class Sfx {
  readonly ctx: AudioContext;
  private readonly bus: GainNode;
  private readonly r = rng(0xd16);

  constructor(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.9;
    this.bus.connect(out);
  }

  dispose(): void {
    this.bus.disconnect();
  }

  private burst(t: number, len: number, freq: number, q: number, gain: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = noise(this.ctx);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    src.connect(f).connect(g).connect(this.bus);
    src.start(t, this.r() * 0.5);
    src.stop(t + len + 0.02);
  }

  private tone(t: number, type: OscillatorType, f0: number, f1: number, len: number, gain: number, attack = 0.004): void {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  /** A scrape while digging, or the crack of the tile giving way. */
  dig(tile: number, broke: boolean): void {
    const t = this.ctx.currentTime + 0.005;
    const m = material(tile);
    const jitter = 0.88 + this.r() * 0.24;
    if (broke) {
      this.burst(t, 0.16, m.freq * 0.8 * jitter, m.q * 0.7, 0.16);
      this.tone(t, 'sine', m.wood ? 180 : 120, m.wood ? 120 : 60, 0.12, 0.12);
    } else {
      this.burst(t, 0.06, m.freq * jitter, m.q, 0.07);
      if (m.wood) this.tone(t, 'triangle', 300 * jitter, 240, 0.05, 0.05);
    }
  }

  place(): void {
    const t = this.ctx.currentTime + 0.005;
    this.tone(t, 'sine', 170, 70, 0.11, 0.16);
    this.burst(t, 0.05, 600, 0.7, 0.05);
  }

  hurt(): void {
    const t = this.ctx.currentTime + 0.005;
    this.tone(t, 'square', 330, 140, 0.18, 0.05);
    this.tone(t, 'sine', 160, 90, 0.2, 0.12);
  }

  kill(): void {
    const t = this.ctx.currentTime + 0.005;
    this.burst(t, 0.08, 1200, 0.6, 0.08);
    [74, 78, 81, 86].forEach((n, k) => this.tone(t + k * 0.055, 'triangle', midi(n), midi(n), 0.22, 0.06));
  }

  death(): void {
    const t = this.ctx.currentTime + 0.005;
    this.tone(t, 'sine', midi(62), midi(46), 1.1, 0.14, 0.02);
    this.tone(t + 0.05, 'triangle', midi(69), midi(53), 1.1, 0.05, 0.02);
  }

  craft(): void {
    const t = this.ctx.currentTime + 0.005;
    this.burst(t, 0.05, 900, 1.5, 0.05);
    this.tone(t + 0.03, 'triangle', midi(81), midi(81), 0.18, 0.06);
    this.tone(t + 0.1, 'triangle', midi(88), midi(88), 0.3, 0.05);
  }
}

interface Mood {
  night: boolean;
  /** Tiles below the surface. */
  depth: number;
}

/** Scales, by where you are: a bright pentatonic by day, darker at night, lower and sparser in the ground. */
function scaleFor(m: Mood): { notes: number[]; chance: number; beat: number; root: number } {
  if (m.depth > 90) return { notes: [38, 41, 45, 50, 53, 57], chance: 0.16, beat: 0.9, root: 26 };
  if (m.depth > 15) return { notes: [50, 53, 55, 57, 60, 62, 65], chance: 0.24, beat: 0.75, root: 38 };
  if (m.night) return { notes: [57, 60, 62, 65, 67, 69, 72, 74], chance: 0.3, beat: 0.68, root: 38 };
  return { notes: [62, 64, 66, 69, 71, 74, 76, 78], chance: 0.42, beat: 0.6, root: 50 };
}

/**
 * The score. Notes are chosen as they're scheduled, a quarter second ahead:
 * a slow random walk over the scale, rests, and every few bars a soft
 * drone on the root. A delay line gives the cave its room.
 */
export class Ambient {
  private readonly ctx: AudioContext;
  private readonly bus: GainNode;
  private readonly wet: GainNode;
  private readonly delay: DelayNode;
  private readonly fb: GainNode;
  private readonly r = rng(0xa11b);
  private next = 0;
  private beat = 0;
  private idx = 3;
  private on = false;

  constructor(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    this.delay = ctx.createDelay(1.5);
    this.delay.delayTime.value = 0.42;
    this.fb = ctx.createGain();
    this.fb.gain.value = 0.38;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.5;
    this.bus.connect(lp);
    lp.connect(out);
    lp.connect(this.delay);
    this.delay.connect(this.fb).connect(this.delay);
    this.delay.connect(this.wet).connect(out);
  }

  dispose(): void {
    this.bus.disconnect();
    this.wet.disconnect();
    this.delay.disconnect();
    this.fb.disconnect();
  }

  tick(running: boolean, mood: Mood): void {
    const now = this.ctx.currentTime;
    if (running !== this.on) {
      this.on = running;
      this.bus.gain.cancelScheduledValues(now);
      this.bus.gain.setTargetAtTime(running ? 0.55 : 0, now, running ? 1.2 : 0.25);
      if (running) this.next = now + 0.4;
    }
    if (!running) return;
    // Underground the echo is longer.
    this.fb.gain.setTargetAtTime(mood.depth > 15 ? 0.5 : 0.34, now, 0.5);
    const sc = scaleFor(mood);
    while (this.next < now + 0.25) {
      const t = this.next;
      this.next += sc.beat;
      this.beat++;
      if (this.beat % 16 === 1) this.drone(t, midi(sc.root), sc.beat * 14);
      if (this.r() > sc.chance) continue;
      const stepR = this.r();
      const step = stepR < 0.4 ? -1 : stepR < 0.8 ? 1 : stepR < 0.9 ? -2 : 2;
      this.idx = Math.max(0, Math.min(sc.notes.length - 1, this.idx + step));
      const n = sc.notes[this.idx]!;
      this.note(t, midi(n), 1.8 + this.r() * 1.2);
      // Now and then a second voice a scale step or two under.
      if (this.r() < 0.18) this.note(t + sc.beat / 2, midi(sc.notes[Math.max(0, this.idx - 2)]!), 2.2);
    }
  }

  private note(t: number, f: number, len: number): void {
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const o2 = this.ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2.001;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0006, t + len);
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.25;
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(this.bus);
    o.start(t);
    o2.start(t);
    o.stop(t + len + 0.05);
    o2.stop(t + len + 0.05);
  }

  private drone(t: number, f: number, len: number): void {
    for (const [mult, gain] of [
      [1, 0.035],
      [1.5, 0.012],
    ] as const) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mult;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + len * 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(this.bus);
      o.start(t);
      o.stop(t + len + 0.05);
    }
  }
}
