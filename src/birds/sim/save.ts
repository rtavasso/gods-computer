// The bird game's save: versioned JSON of the whole state, plus the wall
// clock it was written at (for the away catch-up). Pure: reading and writing
// localStorage is the caller's job (src/birds/loop.ts), under SAVE_KEY.
// Photo images are never saved: a photo keeps how it was taken, and the view
// draws it again.
import { SEED_IDS, SPECIES } from '../species.ts';
import { newGame, type BirdsState } from './state.ts';
import { ensureTies } from './birds.ts';

export const SAVE_KEY = 'gods-computer.birds';
export const SAVE_VERSION = 2;

export interface SaveFile {
  version: number;
  /** Wall-clock milliseconds when written (the caller's clock). */
  savedAt: number;
  state: BirdsState;
}

/**
 * Upgrades from older versions: MIGRATIONS[n] turns a version-n state into
 * version n+1. Version 1 (the phase-1 beta, before days and individual
 * birds) has no upgrade: Riley's call was to start over, so a v1 save reads
 * as unreadable and the loop starts a new game beside it.
 */
export const MIGRATIONS: Record<number, (old: unknown) => unknown> = {};

export function serialize(s: BirdsState, savedAt: number): string {
  const file: SaveFile = { version: SAVE_VERSION, savedAt, state: s };
  return JSON.stringify(file);
}

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** Fill anything a newer build added (new top-level fields, species, seeds) from a fresh game. */
function fillDefaults(s: Record<string, unknown>): BirdsState {
  const fresh = newGame(typeof s.seed === 'number' ? s.seed : 1) as unknown as Record<string, unknown>;
  for (const k of Object.keys(fresh)) {
    if (!(k in s)) s[k] = fresh[k];
    else if (isObject(fresh[k]) && isObject(s[k])) {
      const into = s[k] as Record<string, unknown>;
      const from = fresh[k] as Record<string, unknown>;
      for (const kk of Object.keys(from)) if (!(kk in into)) into[kk] = from[kk];
    }
  }
  const st = s as unknown as BirdsState;
  for (const sp of SPECIES) {
    st.life[sp.id] ??= { seen: false, photographed: false, posted: false, bestStars: 0, bestPhotoId: null };
  }
  for (const id of SEED_IDS) {
    st.unlocked[id] ??= id === 'millet';
    st.portions[id] ??= 0;
  }
  // every bird you know keeps what the sim tracks beside it
  ensureTies(st);
  return st;
}

/** Read a save. Null when it isn't one (or comes from a newer build). */
export function parse(json: string | null | undefined): SaveFile | null {
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(raw) || typeof raw.version !== 'number' || !isObject(raw.state)) return null;
  let version = raw.version;
  if (version > SAVE_VERSION) return null;
  let state: unknown = raw.state;
  while (version < SAVE_VERSION) {
    const up = MIGRATIONS[version];
    if (!up) return null;
    state = up(state);
    version++;
  }
  if (!isObject(state) || !isObject(state.rng) || typeof state.t !== 'number') return null;
  const st = fillDefaults(state);
  st.version = 2;
  return { version, savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : 0, state: st };
}
