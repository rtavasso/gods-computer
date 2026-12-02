// Sound for the cutscenes, synthesized in Web Audio: invented speech in the
// manner of Simlish (a short formant blip per syllable, a pitch and timbre per
// speaker), the knock, the lock, the door, cloth, clicks and a comic choir;
// for the house, a stomach, footsteps, a chair's castors, a rubber duck, the
// void's hum, a fork, a slammed door and a gasp. Nothing plays until the
// player has made a gesture on the page.
import type { Sound } from './director.ts';
import type { Speaker } from './script.ts';

export interface Sfx {
  /** Call from a user gesture (or when the page already had one). */
  unlock(): void;
  play(s: Sound): void;
  /** One spoken syllable. `muffled` for a voice through a closed door, `big` for Mom in her full form. */
  syllable(speaker: Speaker, syl: string, rise: boolean, muffled: boolean, big?: boolean): void;
  dispose(): void;
}

type Ctx = AudioContext;

const VOWELS: Record<string, readonly [number, number]> = {
  a: [800, 1250],
  e: [520, 1850],
  i: [320, 2300],
  o: [520, 920],
  u: [360, 820],
  y: [400, 2000],
};

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export function createSfx(): Sfx {
  let ctx: Ctx | null = null;
  let master: GainNode | null = null;
  let noiseBuf: AudioBuffer | null = null;

  function ensure(): Ctx | null {
    if (ctx) return ctx;
    const AC: typeof AudioContext | undefined =
      typeof window === 'undefined'
        ? undefined
        : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = 0.55;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 1.0);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) | 0;
      d[i] = ((seed >>> 8) & 0xffff) / 32768 - 1;
    }
    return ctx;
  }

  function ready(): Ctx | null {
    if (!ctx || ctx.state !== 'running' || !master) return null;
    return ctx;
  }

  function env(c: Ctx, g: GainNode, t0: number, a: number, peak: number, d: number): void {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    void c;
  }

  function noise(c: Ctx, t0: number, dur: number, type: BiquadFilterType, freq: number, q: number, peak: number, to: AudioNode, freqEnd?: number): void {
    if (!noiseBuf) return;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    f.Q.value = q;
    const g = c.createGain();
    env(c, g, t0, Math.min(0.01, dur / 4), peak, dur);
    src.connect(f);
    f.connect(g);
    g.connect(to);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  function tone(c: Ctx, t0: number, dur: number, type: OscillatorType, f0: number, f1: number, peak: number, to: AudioNode, attack = 0.005): void {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = c.createGain();
    env(c, g, t0, attack, peak, dur);
    o.connect(g);
    g.connect(to);
    o.start(t0);
    o.stop(t0 + attack + dur + 0.05);
  }

  function muffle(c: Ctx, freq: number): BiquadFilterNode {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    if (master) f.connect(master);
    return f;
  }

  return {
    unlock() {
      const c = ensure();
      if (c && c.state !== 'running') void c.resume().catch(() => undefined);
    },

    play(s) {
      const c = ready();
      if (!c || !master) return;
      const t = c.currentTime + 0.01;
      switch (s) {
        case 'knock': {
          const door = muffle(c, 700);
          tone(c, t, 0.14, 'sine', 140, 60, 0.9, door);
          noise(c, t, 0.05, 'bandpass', 900, 1.2, 0.5, door);
          break;
        }
        case 'click':
          noise(c, t, 0.018, 'highpass', 2500, 0.7, 0.18, master);
          tone(c, t, 0.02, 'square', 2200, 1800, 0.03, master);
          break;
        case 'rustle':
          noise(c, t, 0.22, 'bandpass', 2800, 0.8, 0.12, master, 1800);
          break;
        case 'lock':
          noise(c, t, 0.025, 'bandpass', 3200, 3, 0.35, master);
          tone(c, t, 0.04, 'square', 1900, 1500, 0.04, master);
          noise(c, t + 0.09, 0.03, 'bandpass', 2600, 3, 0.4, master);
          break;
        case 'creak': {
          const o = c.createOscillator();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(190, t);
          o.frequency.linearRampToValueAtTime(150, t + 0.45);
          o.frequency.linearRampToValueAtTime(175, t + 0.7);
          const lfo = c.createOscillator();
          lfo.frequency.value = 23;
          const lg = c.createGain();
          lg.gain.value = 14;
          lfo.connect(lg);
          lg.connect(o.frequency);
          const f = c.createBiquadFilter();
          f.type = 'bandpass';
          f.frequency.value = 800;
          f.Q.value = 4;
          const g = c.createGain();
          env(c, g, t, 0.06, 0.1, 0.7);
          o.connect(f);
          f.connect(g);
          g.connect(master);
          o.start(t);
          lfo.start(t);
          o.stop(t + 0.9);
          lfo.stop(t + 0.9);
          break;
        }
        case 'choir': {
          // a heavenly "aaah", cheap on purpose
          const notes = [220, 277.2, 329.6, 440, 554.4];
          const f1 = c.createBiquadFilter();
          f1.type = 'bandpass';
          f1.frequency.value = 820;
          f1.Q.value = 3;
          const f2 = c.createBiquadFilter();
          f2.type = 'bandpass';
          f2.frequency.value = 1220;
          f2.Q.value = 4;
          const g = c.createGain();
          env(c, g, t, 0.35, 0.22, 2.2);
          f1.connect(g);
          f2.connect(g);
          g.connect(master);
          notes.forEach((n, k) => {
            for (const det of [-6, 6]) {
              const o = c.createOscillator();
              o.type = 'sawtooth';
              o.frequency.value = n;
              o.detune.value = det + k;
              o.connect(f1);
              o.connect(f2);
              o.start(t);
              o.stop(t + 2.7);
            }
          });
          break;
        }
        case 'close': {
          tone(c, t, 0.2, 'sine', 110, 45, 1.0, master);
          noise(c, t, 0.08, 'lowpass', 1200, 0.7, 0.4, master);
          noise(c, t + 0.05, 0.03, 'bandpass', 2600, 3, 0.2, master);
          break;
        }
        case 'whoosh':
          noise(c, t, 0.3, 'bandpass', 400, 1.5, 0.12, master, 2200);
          break;
        case 'swell':
          noise(c, t, 3.6, 'bandpass', 120, 2, 0.18, master, 3000);
          tone(c, t, 3.6, 'triangle', 55, 440, 0.05, master, 0.8);
          break;
        case 'rumble': {
          // a stomach: low gurgles that wobble, then a long complaint
          const belly = muffle(c, 360);
          const o = c.createOscillator();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(62, t);
          o.frequency.linearRampToValueAtTime(48, t + 0.5);
          o.frequency.linearRampToValueAtTime(70, t + 0.8);
          o.frequency.linearRampToValueAtTime(40, t + 1.3);
          const lfo = c.createOscillator();
          lfo.frequency.setValueAtTime(9, t);
          lfo.frequency.linearRampToValueAtTime(15, t + 1.3);
          const lg = c.createGain();
          lg.gain.value = 18;
          lfo.connect(lg);
          lg.connect(o.frequency);
          const g = c.createGain();
          env(c, g, t, 0.12, 0.9, 1.3);
          o.connect(g);
          g.connect(belly);
          o.start(t);
          lfo.start(t);
          o.stop(t + 1.6);
          lfo.stop(t + 1.6);
          for (const [dt, f] of [
            [0.05, 180],
            [0.3, 140],
            [0.62, 210],
            [0.95, 120],
          ] as const)
            tone(c, t + dt, 0.09, 'sine', f, f * 0.6, 0.35, belly);
          break;
        }
        case 'step':
          noise(c, t, 0.05, 'lowpass', 420, 0.8, 0.22, master);
          tone(c, t, 0.05, 'sine', 95, 60, 0.18, master);
          break;
        case 'roll':
          noise(c, t, 0.55, 'bandpass', 1300, 2.5, 0.06, master, 900);
          tone(c, t, 0.5, 'triangle', 70, 55, 0.05, master, 0.05);
          break;
        case 'squeak':
          // a rubber duck: two squeaks
          for (const dt of [0, 0.22]) {
            const o = c.createOscillator();
            o.type = 'square';
            o.frequency.setValueAtTime(900, t + dt);
            o.frequency.linearRampToValueAtTime(1500, t + dt + 0.06);
            o.frequency.linearRampToValueAtTime(1150, t + dt + 0.15);
            const f = c.createBiquadFilter();
            f.type = 'bandpass';
            f.frequency.value = 1400;
            f.Q.value = 2;
            const g = c.createGain();
            env(c, g, t + dt, 0.01, 0.12, 0.15);
            o.connect(f);
            f.connect(g);
            g.connect(master);
            o.start(t + dt);
            o.stop(t + dt + 0.2);
          }
          break;
        case 'hum': {
          // the void: a synth drone a fifth apart, slowly beating
          const g = c.createGain();
          env(c, g, t, 0.5, 0.07, 3.2);
          const f = c.createBiquadFilter();
          f.type = 'lowpass';
          f.frequency.setValueAtTime(400, t);
          f.frequency.linearRampToValueAtTime(2200, t + 1.5);
          f.frequency.linearRampToValueAtTime(600, t + 3.5);
          f.connect(g);
          g.connect(master);
          for (const [n, det] of [
            [110, -7],
            [110, 7],
            [164.8, 0],
            [220, 3],
          ] as const) {
            const o = c.createOscillator();
            o.type = 'sawtooth';
            o.frequency.value = n;
            o.detune.value = det;
            o.connect(f);
            o.start(t);
            o.stop(t + 3.8);
          }
          break;
        }
        case 'nom':
          // fork on the plate, then a munch
          tone(c, t, 0.06, 'triangle', 3100, 2900, 0.06, master);
          noise(c, t + 0.12, 0.08, 'bandpass', 700, 1.4, 0.2, master);
          noise(c, t + 0.24, 0.07, 'bandpass', 600, 1.4, 0.16, master);
          break;
        case 'slam':
          tone(c, t, 0.26, 'sine', 95, 38, 1.0, master);
          noise(c, t, 0.12, 'lowpass', 1600, 0.7, 0.6, master);
          noise(c, t + 0.06, 0.04, 'bandpass', 2400, 3, 0.25, master);
          break;
        case 'gasp':
          noise(c, t, 0.32, 'bandpass', 1500, 1.2, 0.16, master, 2600);
          tone(c, t, 0.25, 'square', 210, 280, 0.03, master, 0.04);
          break;
      }
    },

    syllable(speaker, syl, rise, muffled, big = false) {
      const c = ready();
      if (!c || !master) return;
      const t = c.currentTime + 0.005;
      const h = hashStr(syl.toLowerCase());
      const v = syl.toLowerCase().match(/[aeiouy]/)?.[0] ?? 'a';
      const [F1, F2] = VOWELS[v] ?? [700, 1200];
      if (big) {
        // a voice too big for the house: the syllable sung as a low chord, long and buzzing
        const g = c.createGain();
        env(c, g, t, 0.03, 0.22, 0.32);
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = F1;
        bp.Q.value = 2;
        bp.connect(g);
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = F2;
        lp.connect(g);
        g.connect(master);
        for (const m of [0.5, 0.75, 1, 1.5]) {
          const o = c.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = (110 + h * 30) * m;
          o.connect(bp);
          o.connect(lp);
          o.start(t);
          o.stop(t + 0.4);
        }
        return;
      }
      const mom = speaker === 'MOM';
      const base = mom ? 300 + h * 120 : 105 + h * 40;
      const dur = mom ? 0.075 : 0.1;
      const o = c.createOscillator();
      o.type = mom ? 'sawtooth' : 'square';
      o.frequency.setValueAtTime(base * (rise ? 0.95 : 1.05), t);
      o.frequency.exponentialRampToValueAtTime(base * (rise ? 1.3 : 0.9), t + dur);
      const out = muffled ? muffle(c, 520) : master;
      const g = c.createGain();
      env(c, g, t, 0.008, mom ? 0.22 : 0.3, dur);
      for (const [f, q] of [
        [F1 * (mom ? 1.15 : 0.9), 5],
        [F2 * (mom ? 1.15 : 0.85), 7],
      ] as const) {
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = f;
        bp.Q.value = q;
        o.connect(bp);
        bp.connect(g);
      }
      if (!mom) {
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1600;
        o.connect(lp);
        const lg = c.createGain();
        lg.gain.value = 0.25;
        lp.connect(lg);
        lg.connect(g);
      }
      g.connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    },

    dispose() {
      if (ctx) void ctx.close().catch(() => undefined);
      ctx = null;
      master = null;
    },
  };
}

/** Split a line into the syllable that starts at each character, or null. */
export function syllableStarts(text: string): (string | null)[] {
  const out: (string | null)[] = [];
  const chars = [...text];
  const isV = (ch: string | undefined): boolean => !!ch && /[aeiouyAEIOUY]/.test(ch);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (isV(ch) && !isV(chars[i - 1])) {
      let j = i;
      while (isV(chars[j])) j++;
      // take a consonant before and after, for colour
      const start = Math.max(0, i - 1);
      out.push(chars.slice(start, Math.min(chars.length, j + 1)).join(''));
    } else out.push(null);
  }
  return out;
}
