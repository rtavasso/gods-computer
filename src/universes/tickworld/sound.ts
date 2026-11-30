// Tickworld's sound, all synthesised: a wood-block knock on every swing so
// the island's rhythm can be heard (the gold beat rings brighter), a voice
// for each skill when it pays out, a level-up phrase, hits, and a quiet
// tide-and-bell tune that steps with the ticks. PROVISIONAL: the sound
// design is Riley's call (docs/universes/tickworld.md).
import type { SharedAudio } from '../view.ts';
import type { Fx, TwState } from './rules.sim.ts';
import type { SkillId } from './data.sim.ts';

// D dorian pentatonic-ish: the bell tune only uses these.
const SCALE = [0, 2, 3, 5, 7, 9, 10];
const ROOT = 146.83; // D3
const hz = (step: number): number => ROOT * Math.pow(2, (SCALE[((step % 7) + 7) % 7]! + 12 * Math.floor(step / 7)) / 12);

export class Sound {
  private a: SharedAudio | null = null;
  private bus: GainNode | null = null;
  private music: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastTick = -1;
  private seenFx = new WeakSet<Fx>();
  private bar = 0;
  private pad: { stop: () => void } | null = null;
  muted = false;

  attach(a: SharedAudio | null): void {
    if (this.a === a) return;
    this.detach();
    this.a = a;
    if (!a) return;
    const g = a.ctx.createGain();
    g.gain.value = 0.55;
    g.connect(a.out);
    this.bus = g;
    const m = a.ctx.createGain();
    m.gain.value = 0.18;
    m.connect(g);
    this.music = m;
    const len = Math.floor(a.ctx.sampleRate * 0.5);
    const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
    const d = buf.getChannelData(0);
    // A fixed noise table (not Math.random: the same hiss every time).
    let x = 0x9e3779b9;
    for (let i = 0; i < len; i++) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      d[i] = ((x >>> 0) / 4294967296) * 2 - 1;
    }
    this.noise = buf;
  }

  detach(): void {
    this.pad?.stop();
    this.pad = null;
    this.bus?.disconnect();
    this.bus = null;
    this.music = null;
    this.a = null;
  }

  /** Call every frame: plays what happened since the last tick it heard. */
  update(s: TwState, playing: boolean): void {
    const a = this.a;
    if (!a || !a.unlocked || this.muted || !playing) {
      if (this.pad && (this.muted || !playing)) {
        this.pad.stop();
        this.pad = null;
      }
      this.lastTick = s.tick;
      for (const e of s.fx) this.seenFx.add(e);
      return;
    }
    if (!this.pad) this.pad = this.startPad();
    if (s.tick === this.lastTick) return;
    const fresh = this.lastTick < 0 || s.tick - this.lastTick > 20 ? [] : s.fx.filter((e) => !this.seenFx.has(e));
    for (const e of s.fx) this.seenFx.add(e);
    const steps = Math.min(4, s.tick - this.lastTick);
    this.lastTick = s.tick;
    const t = a.ctx.currentTime + 0.01;
    // The swing's beat.
    const task = s.p.task;
    if (task?.k === 'gather') this.knock(t, task.c === 2 ? 2 : task.c === 0 ? 1 : 0);
    for (const e of fresh) this.fx(e, t, s);
    for (let i = 0; i < steps; i++) this.tune(t + i * 0.01, s.tick - steps + 1 + i);
  }

  private fx(e: Fx, t: number, s: TwState): void {
    switch (e.k) {
      case 'xp':
        return this.skill(e.skill, t);
      case 'level':
        return this.levelUp(t);
      case 'hit':
        return e.on === 'you' ? this.thud(t, e.dmg > 0 ? 90 : 140, 0.3) : this.thud(t, e.dmg > 0 ? 160 : 240, 0.22);
      case 'strike':
        return e.ok ? this.bell(t, hz(14), 0.12, 0.4) : this.thud(t, 220, 0.08);
      case 'slam':
        return this.rumble(t, e.hit ? 0.5 : 0.3);
    }
    void s;
  }

  private skill(k: SkillId, t: number): void {
    switch (k) {
      case 'woodcutting':
        this.noiseHit(t, 900, 2.5, 0.25, 0.09);
        this.thud(t, 180, 0.22);
        return;
      case 'mining':
        this.bell(t, 1320, 0.1, 0.25);
        this.bell(t + 0.005, 1980, 0.06, 0.18);
        this.noiseHit(t, 3000, 1.5, 0.12, 0.05);
        return;
      case 'fishing':
        this.sweep(t, 1800, 400, 0.35, 0.18);
        return;
      case 'firemaking':
        this.sweep(t, 300, 2400, 0.5, 0.15);
        return;
      case 'cooking':
        this.noiseHit(t, 5000, 0.8, 0.5, 0.06);
        return;
      case 'smithing':
        this.bell(t, 880, 0.18, 0.6);
        this.bell(t, 1234, 0.08, 0.5);
        this.thud(t, 120, 0.15);
        return;
      default:
        this.thud(t, 140, 0.2);
    }
  }

  // ---------------------------------------------------------------- voices

  private env(t: number, peak: number, dur: number, attack = 0.003): GainNode {
    const g = this.a!.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number, g: AudioNode, bend?: number): void {
    const o = this.a!.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (bend) o.frequency.exponentialRampToValueAtTime(bend, t + dur);
    o.connect(g);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** The wood block: 0 a dull knock, 1 the swing landing, 2 the gold beat. */
  private knock(t: number, kind: 0 | 1 | 2): void {
    const f = kind === 2 ? 1180 : kind === 1 ? 640 : 520;
    const g = this.env(t, kind === 2 ? 0.22 : 0.1, kind === 2 ? 0.12 : 0.06);
    g.connect(this.bus!);
    this.osc('triangle', f, t, 0.12, g, f * 0.7);
  }

  private thud(t: number, f: number, peak: number): void {
    const g = this.env(t, peak, 0.18);
    g.connect(this.bus!);
    this.osc('sine', f, t, 0.18, g, f * 0.45);
  }

  private bell(t: number, f: number, peak: number, dur: number): void {
    const g = this.env(t, peak, dur, 0.002);
    g.connect(this.bus!);
    this.osc('sine', f, t, dur, g);
    const g2 = this.env(t, peak * 0.4, dur * 0.6, 0.002);
    g2.connect(this.bus!);
    this.osc('sine', f * 2.76, t, dur * 0.6, g2);
  }

  private noiseHit(t: number, f: number, q: number, dur: number, peak: number): void {
    const ctx = this.a!.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = q;
    const g = this.env(t, peak, dur);
    src.connect(bp).connect(g).connect(this.bus!);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  private sweep(t: number, f0: number, f1: number, dur: number, peak: number): void {
    const ctx = this.a!.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.env(t, peak, dur, 0.02);
    src.connect(bp).connect(g).connect(this.bus!);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  private rumble(t: number, peak: number): void {
    const g = this.env(t, peak, 0.6, 0.02);
    g.connect(this.bus!);
    this.osc('sawtooth', 55, t, 0.6, g, 35);
  }

  private levelUp(t: number): void {
    [7, 9, 11, 14].forEach((st, i) => {
      const g = this.env(t + i * 0.09, 0.14, 0.5, 0.005);
      g.connect(this.bus!);
      this.osc('triangle', hz(st), t + i * 0.09, 0.5, g);
    });
    const g = this.env(t + 0.36, 0.1, 1.2, 0.01);
    g.connect(this.bus!);
    this.osc('sine', hz(21), t + 0.36, 1.2, g);
  }

  // ---------------------------------------------------------------- the tune

  /** A slow pad under everything: two detuned triangles through a soft filter. */
  private startPad(): { stop: () => void } {
    const ctx = this.a!.ctx;
    const t = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.35, t + 3);
    lp.connect(g).connect(this.music!);
    const os = [hz(0) / 2, hz(4) / 2, hz(0) * 1.003].map((f) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.connect(lp);
      o.start(t);
      return o;
    });
    // The tide: the filter breathes over eight seconds.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.125;
    const depth = ctx.createGain();
    depth.gain.value = 240;
    lfo.connect(depth).connect(lp.frequency);
    lfo.start(t);
    return {
      stop: () => {
        const n = ctx.currentTime;
        g.gain.cancelScheduledValues(n);
        g.gain.setValueAtTime(g.gain.value, n);
        g.gain.linearRampToValueAtTime(0.0001, n + 0.4);
        for (const o of [...os, lfo]) o.stop(n + 0.5);
      },
    };
  }

  /** Bells on the ticks: a phrase every eight, chosen from the tick so it is the same each time. */
  private tune(t: number, tick: number): void {
    const pos = tick % 8;
    if (pos === 0) this.bar = (this.bar + 1) % 4;
    const PHRASES = [
      [7, -1, 9, -1, 11, -1, 9, -1],
      [7, -1, 4, -1, 6, -1, -1, -1],
      [9, -1, 11, -1, 14, -1, 11, 9],
      [7, -1, -1, 4, 5, -1, -1, -1],
    ];
    const step = PHRASES[this.bar]![pos]!;
    if (step < 0) return;
    const g = this.env(t, 0.22, 1.6, 0.004);
    g.connect(this.music!);
    this.osc('sine', hz(step), t, 1.6, g);
    const g2 = this.env(t, 0.06, 0.8, 0.004);
    g2.connect(this.music!);
    this.osc('triangle', hz(step + 7), t, 0.8, g2);
  }
}
