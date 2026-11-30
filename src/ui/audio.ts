// One AudioContext for the whole page, shared by every universe. Browsers
// only let audio start after a gesture, so the context is created and
// resumed on the first tap or key press. Every sound goes through one master
// gain, which follows the device's volume and mute.
import type { Device } from './device.ts';

export interface SharedAudio {
  /** The page's AudioContext. Schedule against `ctx.currentTime`. */
  readonly ctx: AudioContext;
  /** Connect sounds here, never to `ctx.destination`, so volume and mute apply. */
  readonly out: AudioNode;
  /** True once a gesture has unlocked sound; before that, scheduled sounds are silent. */
  readonly unlocked: boolean;
  /**
   * Seconds between scheduling a sound and the player hearing it: the
   * browser's own output latency plus the device's calibrated offset.
   */
  latency(): number;
}

type Ctor = typeof AudioContext;

class PageAudio implements SharedAudio {
  readonly ctx: AudioContext;
  readonly out: GainNode;
  unlocked = false;
  private readonly device: Device;

  constructor(Ctx: Ctor, device: Device) {
    this.device = device;
    this.ctx = new Ctx({ latencyHint: 'interactive' });
    this.out = this.ctx.createGain();
    this.out.connect(this.ctx.destination);
    this.applyVolume();
    device.subscribe(() => this.applyVolume());
  }

  latency(): number {
    const base = (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0);
    return Math.max(0, base + this.device.get().audioOffsetMs / 1000);
  }

  unlock(): void {
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    this.unlocked = true;
  }

  private applyVolume(): void {
    const d = this.device.get();
    this.out.gain.setValueAtTime(d.muted ? 0 : d.volume, this.ctx.currentTime);
  }
}

let page: PageAudio | null = null;
let listening = false;

/**
 * The shared audio, or null where there is none (tests, a browser without
 * Web Audio, the gallery's still frames). Calling it arms the first-gesture
 * unlock; it's cheap to call every frame.
 */
export function sharedAudio(device: Device): SharedAudio | null {
  if (page) return page;
  const Ctx = (globalThis as { AudioContext?: Ctor; webkitAudioContext?: Ctor }).AudioContext ?? (globalThis as { webkitAudioContext?: Ctor }).webkitAudioContext;
  if (!Ctx || typeof window === 'undefined') return null;
  try {
    page = new PageAudio(Ctx, device);
  } catch {
    return null;
  }
  if (!listening) {
    listening = true;
    const unlock = () => page?.unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(ev, unlock, { capture: true, passive: true });
  }
  return page;
}
