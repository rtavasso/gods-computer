// The field's few sounds, made with Web Audio on the spot: a soft click as
// each piece of structure settles into place (rate-limited), a low knock when
// a machine finishes, and a long breath in when the universe draws everything
// in. Nothing plays until the player's first press or key.

export interface FieldAudio {
  /** Call from a pointer or key handler; the context can only start inside one. */
  unlock(): void;
  click(): void;
  built(): void;
  /** A condenser folding Rings into Liquid. */
  press(): void;
  funnel(): void;
  enter(): void;
  dispose(): void;
}

/** Settle clicks allowed per second, however many pieces land. */
const CLICKS_PER_SECOND = 12;

export function createFieldAudio(): FieldAudio {
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let last = 0;
  let tokens = CLICKS_PER_SECOND;

  function now(): number {
    return ctx ? ctx.currentTime : 0;
  }

  function burst(dur: number, freq: number, q: number, gain: number, at = now()): void {
    if (!ctx || !out || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(out);
    src.start(at, Math.random() * 0.5, dur + 0.02);
  }

  function tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', glideTo?: number): void {
    if (!ctx || !out) return;
    const at = now();
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  return {
    unlock() {
      if (ctx) {
        if (ctx.state === 'suspended') void ctx.resume();
        return;
      }
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = 0.5;
      out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    },
    click() {
      if (!ctx) return;
      const t = now();
      tokens = Math.min(CLICKS_PER_SECOND, tokens + (t - last) * CLICKS_PER_SECOND);
      last = t;
      if (tokens < 1) return;
      tokens -= 1;
      // a small dry tick: a narrow noise burst and a very short high blip
      burst(0.03, 2600 + Math.random() * 1800, 6, 0.22);
      tone(1800 + Math.random() * 900, 0.025, 0.04, 'triangle');
    },
    built() {
      tone(150, 0.22, 0.25, 'sine', 90);
      burst(0.08, 700, 2, 0.2);
    },
    press() {
      // a fold: lower and softer than a settle
      tone(260, 0.09, 0.07, 'triangle', 170);
      burst(0.05, 900, 3, 0.1);
    },
    funnel() {
      tone(80, 2.4, 0.18, 'sine', 240);
      burst(2.2, 500, 0.7, 0.05);
    },
    enter() {
      tone(330, 0.9, 0.12, 'triangle', 90);
    },
    dispose() {
      void ctx?.close();
      ctx = null;
      out = null;
    },
  };
}
