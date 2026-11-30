// Settings that belong to this device, not to the save: volume, the audio
// offset a rhythm game calibrates, and each universe's control scheme. A
// save moved to another device (export, cloud) keeps none of these, since a
// phone's speaker lag and a laptop's keyboard are different.
import type { Json } from '../core/universe.ts';

export const DEVICE_KEY = 'gods-computer.device';

export interface DeviceSettings {
  /** 0 to 1. */
  volume: number;
  muted: boolean;
  /**
   * Milliseconds between the game asking for a sound and the player hearing
   * it (speakers, Bluetooth). A rhythm game shifts its judging by this.
   */
  audioOffsetMs: number;
  /** Each universe's own device settings (control scheme and the like), by id. */
  universes: Record<string, Record<string, Json>>;
}

export const DEFAULT_DEVICE: Readonly<DeviceSettings> = { volume: 0.8, muted: false, audioOffsetMs: 0, universes: {} };

const MAX_OFFSET_MS = 500;

/** Read untrusted stored settings; anything unreadable falls back to defaults. */
export function parseDevice(text: string | null): DeviceSettings {
  const out: DeviceSettings = { ...DEFAULT_DEVICE, universes: {} };
  if (!text) return out;
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch {
    return out;
  }
  if (typeof d !== 'object' || d === null || Array.isArray(d)) return out;
  const r = d as Record<string, unknown>;
  if (typeof r.volume === 'number' && Number.isFinite(r.volume)) out.volume = Math.max(0, Math.min(1, r.volume));
  if (typeof r.muted === 'boolean') out.muted = r.muted;
  if (typeof r.audioOffsetMs === 'number' && Number.isFinite(r.audioOffsetMs)) {
    out.audioOffsetMs = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(r.audioOffsetMs)));
  }
  if (typeof r.universes === 'object' && r.universes !== null && !Array.isArray(r.universes)) {
    for (const [id, v] of Object.entries(r.universes as Record<string, unknown>)) {
      if (/^[a-z][a-z0-9-]*$/.test(id) && typeof v === 'object' && v !== null && !Array.isArray(v)) out.universes[id] = v as Record<string, Json>;
    }
  }
  return out;
}

type Listener = (d: Readonly<DeviceSettings>) => void;

export interface DeviceStore {
  read(): string | null;
  write(text: string): void;
}

/** The device's settings, kept in localStorage when it's available. */
export class Device {
  private value: DeviceSettings;
  private listeners = new Set<Listener>();
  private readonly store: DeviceStore | null;

  constructor(store: DeviceStore | null = browserDeviceStore()) {
    this.store = store;
    this.value = parseDevice(store?.read() ?? null);
  }

  get(): Readonly<DeviceSettings> {
    return this.value;
  }

  set(patch: Partial<Omit<DeviceSettings, 'universes'>>): void {
    this.value = parseDevice(JSON.stringify({ ...this.value, ...patch }));
    this.changed();
  }

  /** One universe's device settings. */
  forUniverse(id: string): Readonly<Record<string, Json>> {
    return this.value.universes[id] ?? {};
  }

  setForUniverse(id: string, patch: Record<string, Json>): void {
    const next = { ...this.value, universes: { ...this.value.universes, [id]: { ...this.forUniverse(id), ...patch } } };
    this.value = parseDevice(JSON.stringify(next));
    this.changed();
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    try {
      this.store?.write(JSON.stringify(this.value));
    } catch {
      // A full or blocked store keeps the settings for this visit only.
    }
    for (const fn of this.listeners) fn(this.value);
  }
}

function browserDeviceStore(): DeviceStore | null {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return null;
    return { read: () => ls.getItem(DEVICE_KEY), write: (t) => ls.setItem(DEVICE_KEY, t) };
  } catch {
    return null;
  }
}
