// Number Line's composer: a whole song from a seed. Pure data, no audio: the
// view synthesizes these events in WebAudio, and the chart is cut from them,
// so every note the player hits sits on a sound they hear.
//
// A song is a form (intro, verse, chorus, break, outro) of 4/4 bars on a 16th
// grid, a key and mode, a chord progression per section, and four voices:
// drums (kick, snare, hats), bass, a lead melody built from repeated motifs,
// and a pad. Harder bands get faster tempos and busier, more syncopated parts.
import { createRng, nextFloat, nextInt, pick, type RngState } from '../../core/rng.ts';

export type Voice = 'kick' | 'snare' | 'hat' | 'open' | 'ghost' | 'bass' | 'lead' | 'pad';
export type SectionKind = 'intro' | 'verse' | 'chorus' | 'break' | 'outro';

export interface SongEvent {
  /** Song seconds from the first downbeat. */
  t: number;
  /** 16th-note step from the first downbeat. */
  step: number;
  /** Length in steps (drums: 1). */
  len: number;
  voice: Voice;
  /** MIDI note (drums: 0). */
  pitch: number;
  /** 0..1 */
  vel: number;
}

export interface Section {
  kind: SectionKind;
  /** First bar. */
  bar: number;
  bars: number;
  /** Chord roots as scale degrees, one per bar, repeating. */
  chords: readonly number[];
}

export interface Song {
  seed: number;
  /** 0..3: the setlist band it was written for. */
  band: number;
  bpm: number;
  /** MIDI note of the key's root, in the bass octave. */
  root: number;
  mode: ModeName;
  sections: readonly Section[];
  bars: number;
  /** Seconds per 16th step at ×1.0. */
  stepSec: number;
  /** Total length in song seconds (the last bar rings out a beat). */
  length: number;
  /** Every sound, sorted by time then voice. */
  events: readonly SongEvent[];
}

export const STEPS_PER_BAR = 16;

export type ModeName = 'minor' | 'dorian' | 'major' | 'mixolydian' | 'phrygian';
const MODES: Record<ModeName, readonly number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};

/** Progressions as scale degrees (0 = the key's own chord). */
const PROGRESSIONS: Record<'dark' | 'bright', readonly (readonly number[])[]> = {
  dark: [
    [0, 5, 2, 6],
    [0, 6, 5, 6],
    [0, 3, 6, 2],
    [0, 3, 4, 0],
    [0, 5, 3, 4],
  ],
  bright: [
    [0, 4, 5, 3],
    [0, 5, 3, 4],
    [3, 4, 0, 5],
    [0, 3, 0, 4],
  ],
};

/** Tempo range per band, at ×1.0. */
export const BAND_BPM: readonly (readonly [number, number])[] = [
  [90, 104],
  [110, 130],
  [128, 150],
  [150, 170],
];

/** Song forms, as lists of [section, bars]. */
const FORMS: readonly (readonly (readonly [SectionKind, number])[])[] = [
  [['intro', 4], ['verse', 8], ['chorus', 8], ['break', 4], ['outro', 4]],
  [['intro', 4], ['verse', 8], ['chorus', 8], ['break', 4], ['chorus', 8], ['outro', 4]],
  [['intro', 4], ['verse', 8], ['chorus', 8], ['break', 4], ['verse', 8], ['chorus', 8], ['outro', 4]],
  [['intro', 4], ['verse', 8], ['chorus', 8], ['break', 4], ['verse', 8], ['chorus', 8], ['chorus', 8], ['outro', 4]],
  [['intro', 4], ['verse', 8], ['chorus', 8], ['break', 4], ['verse', 8], ['chorus', 8], ['break', 4], ['chorus', 8], ['outro', 4]],
];

export const MIN_LENGTH_S = 60;
export const MAX_LENGTH_S = 120;

/** Scale degree (any integer) to a MIDI note above `root`. */
export function degreeToMidi(root: number, mode: ModeName, degree: number): number {
  const scale = MODES[mode];
  const oct = Math.floor(degree / 7);
  const idx = ((degree % 7) + 7) % 7;
  return root + 12 * oct + scale[idx]!;
}

interface Ctx {
  rng: RngState;
  band: number;
  root: number;
  mode: ModeName;
  out: SongEvent[];
  stepSec: number;
}

function add(c: Ctx, step: number, len: number, voice: Voice, pitch: number, vel: number): void {
  c.out.push({ t: step * c.stepSec, step, len, voice, pitch, vel });
}

function chance(c: Ctx, p: number): boolean {
  return nextFloat(c.rng) < p;
}

// ------------------------------------------------------------------ drums

const KICKS: readonly (readonly (readonly number[])[])[] = [
  [[0, 8]],
  [[0, 8], [0, 6, 8], [0, 8, 10]],
  [[0, 6, 8, 11], [0, 3, 8, 10], [0, 8, 10, 14]],
  [[0, 3, 6, 8, 11, 14], [0, 4, 8, 12], [0, 3, 8, 10, 14]],
];
const FILLS: readonly (readonly number[])[] = [
  [12, 14],
  [10, 12, 14],
  [8, 10, 12, 13, 14, 15],
  [8, 9, 10, 11, 12, 13, 14, 15],
];

function drums(c: Ctx, s: Section): void {
  const kick = pick(c.rng, KICKS[c.band]!);
  const hat16 = c.band >= 2 && s.kind !== 'break';
  for (let b = 0; b < s.bars; b++) {
    const base = (s.bar + b) * STEPS_PER_BAR;
    const last = b === s.bars - 1;
    const fill = last && s.kind !== 'outro' && s.kind !== 'break';
    // Hats
    if (!(s.kind === 'intro' && b === 0)) {
      for (let i = 0; i < 16; i += hat16 ? 1 : 2) {
        if (s.kind === 'break' && i % 4 !== 0) continue;
        if (fill && i >= 8) continue;
        const open = i === 14 && s.kind === 'chorus' && b % 2 === 1;
        add(c, base + i, 1, open ? 'open' : 'hat', 0, i % 4 === 0 ? 0.7 : i % 2 === 0 ? 0.45 : 0.3);
      }
    }
    if (s.kind === 'break') {
      if (b === 0) add(c, base, 1, 'kick', 0, 0.9);
      continue;
    }
    // Kick
    for (const i of kick) {
      if (fill && i >= 8) continue;
      if (s.kind === 'intro' && b < 2 && i !== 0) continue;
      add(c, base + i, 1, 'kick', 0, i === 0 ? 1 : 0.85);
    }
    // Snare
    if (!(s.kind === 'intro' && b < 2)) {
      for (const i of [4, 12]) {
        if (fill && i >= 8) continue;
        add(c, base + i, 1, 'snare', 0, 0.9);
      }
    }
    if (fill) {
      for (const i of FILLS[c.band]!) add(c, base + i, 1, 'snare', 0, 0.55 + (0.4 * (i - 8)) / 8);
    }
  }
  if (s.kind === 'outro') add(c, (s.bar + s.bars) * STEPS_PER_BAR, 1, 'open', 0, 0.8);
}

// ------------------------------------------------------------------ bass

const BASS: readonly (readonly (readonly number[])[])[] = [
  [[0, 8], [0, 4, 8, 12]],
  [[0, 4, 8, 12], [0, 6, 8, 14], [0, 3, 8, 12]],
  [[0, 3, 6, 8, 11, 14], [0, 2, 6, 8, 10, 14], [0, 3, 6, 10, 12]],
  [[0, 2, 3, 6, 8, 10, 11, 14], [0, 3, 6, 8, 9, 11, 14], [0, 2, 4, 6, 8, 11, 12, 14]],
];

function bass(c: Ctx, s: Section): void {
  if (s.kind === 'intro' || s.kind === 'outro') {
    // Root on the downbeat of each bar, to set the key.
    if (s.kind === 'intro') for (let b = 2; b < s.bars; b++) add(c, (s.bar + b) * 16, 8, 'bass', degreeToMidi(c.root, c.mode, s.chords[b % s.chords.length]!), 0.8);
    else add(c, s.bar * 16, 16, 'bass', c.root, 0.8);
    return;
  }
  if (s.kind === 'break') {
    for (let b = 0; b < s.bars; b += 2) add(c, (s.bar + b) * 16, 28, 'bass', degreeToMidi(c.root, c.mode, s.chords[b % s.chords.length]!), 0.6);
    return;
  }
  const pattern = pick(c.rng, BASS[c.band]!);
  for (let b = 0; b < s.bars; b++) {
    const chord = s.chords[b % s.chords.length]!;
    const rootNote = degreeToMidi(c.root, c.mode, chord);
    for (let k = 0; k < pattern.length; k++) {
      const i = pattern[k]!;
      const next = pattern[k + 1] ?? 16;
      const len = Math.max(1, next - i - (c.band >= 2 ? 1 : 0));
      let pitch = rootNote;
      if (i % 4 !== 0 && chance(c, 0.35)) pitch = rootNote + (chance(c, 0.5) ? 12 : 7);
      add(c, (s.bar + b) * 16 + i, len, 'bass', pitch, i === 0 ? 0.95 : 0.75);
    }
  }
}

// ------------------------------------------------------------------ lead

/** How likely each step of a bar is to start a lead note, per band. */
function onsetWeight(band: number, i: number): number {
  const beat = i % 4 === 0;
  const eighth = i % 2 === 0;
  switch (band) {
    case 0:
      return beat ? (i % 8 === 0 ? 0.85 : 0.55) : 0;
    case 1:
      return beat ? 0.8 : eighth ? 0.45 : 0;
    case 2:
      return beat ? 0.75 : eighth ? 0.55 : 0.22;
    default:
      return beat ? 0.7 : eighth ? 0.6 : 0.4;
  }
}

/** A two-bar motif: onset steps (0..31) and lengths. */
function motif(c: Ctx): { step: number; len: number; deg: number }[] {
  const onsets: number[] = [0];
  for (let i = 1; i < 32; i++) if (chance(c, onsetWeight(c.band, i % 16))) onsets.push(i);
  // A long note to end the phrase: the last onset rings to the bar line.
  const notes: { step: number; len: number; deg: number }[] = [];
  let deg = pick(c.rng, [0, 2, 4]);
  for (let k = 0; k < onsets.length; k++) {
    const step = onsets[k]!;
    const next = onsets[k + 1] ?? 32;
    const len = next - step;
    // Melodic contour: mostly steps, sometimes leaps, pulled back toward the middle.
    const r = nextFloat(c.rng);
    const move = r < 0.35 ? 1 : r < 0.7 ? -1 : r < 0.8 ? 2 : r < 0.9 ? -2 : r < 0.95 ? 0 : 4;
    deg += move;
    if (deg > 9) deg -= 3;
    if (deg < -2) deg += 3;
    // Strong beats prefer chord tones (degrees 0, 2, 4 above the chord root).
    notes.push({ step, len, deg });
  }
  // Thin the tail so phrases breathe: drop onsets in the last beat sometimes.
  return notes.filter((n, k) => !(k > 0 && n.step >= 28 && chance(c, 0.5)));
}

function lead(c: Ctx, s: Section): void {
  if (s.kind === 'intro' || s.kind === 'outro') return;
  if (s.kind === 'verse' && c.band < 2 && chance(c, 0.5)) return;
  if (s.kind === 'break') {
    // Long notes: the break is where holds live.
    for (let b = 0; b < s.bars; b++) {
      const chord = s.chords[b % s.chords.length]!;
      const step = (s.bar + b) * 16 + (b % 2 === 0 ? 0 : 8);
      const len = b % 2 === 0 ? 12 : 8;
      add(c, step, len, 'lead', degreeToMidi(c.root + 24, c.mode, chord + pick(c.rng, [0, 2, 4])), 0.7);
    }
    return;
  }
  const a = motif(c);
  const b2 = motif(c);
  const vel = s.kind === 'chorus' ? 0.85 : 0.6;
  for (let pair = 0; pair < s.bars / 2; pair++) {
    // A A' A B: repetition makes rhythms learnable.
    const m = pair === 3 || (s.bars <= 4 && pair === 1) ? b2 : a;
    const chord = s.chords[(pair * 2) % s.chords.length]!;
    const startBar = s.bar + pair * 2;
    m.forEach((n, k) => {
      let deg = n.deg + chord;
      if (pair === 1 && k === m.length - 1) deg += 1;
      const strong = n.step % 8 === 0;
      if (strong) deg = chord + [0, 2, 4][((deg - chord) % 3 + 3) % 3]!;
      const len = Math.min(n.len, 12);
      add(c, startBar * 16 + n.step, len, 'lead', degreeToMidi(c.root + 24, c.mode, deg), vel * (strong ? 1 : 0.85));
    });
  }
}

function pad(c: Ctx, s: Section): void {
  if (s.kind !== 'chorus' && s.kind !== 'break') return;
  for (let b = 0; b < s.bars; b++) {
    const chord = s.chords[b % s.chords.length]!;
    for (const k of [0, 2, 4]) add(c, (s.bar + b) * 16, 16, 'pad', degreeToMidi(c.root + 12, c.mode, chord + k), 0.35);
  }
}

// ------------------------------------------------------------------ song

const VOICE_ORDER: Record<Voice, number> = { kick: 0, snare: 1, ghost: 2, hat: 3, open: 4, bass: 5, lead: 6, pad: 7 };

export function sortEvents(events: SongEvent[]): SongEvent[] {
  return events.sort((a, b) => a.step - b.step || VOICE_ORDER[a.voice] - VOICE_ORDER[b.voice] || a.pitch - b.pitch);
}

/** Write a song for a band from a seed. Deterministic. */
export function composeSong(seed: number, band: number): Song {
  const rng = createRng(seed >>> 0);
  const b = Math.max(0, Math.min(3, Math.floor(band)));
  const [lo, hi] = BAND_BPM[b]!;
  const bpm = lo + nextInt(rng, hi - lo + 1);
  const bright = nextFloat(rng) < 0.35;
  const mode: ModeName = bright ? pick(rng, ['major', 'mixolydian'] as const) : pick(rng, ['minor', 'dorian', 'phrygian', 'minor'] as const);
  const root = 38 + nextInt(rng, 8);
  const stepSec = 60 / bpm / 4;
  const barSec = stepSec * 16;
  // The longest form that fits in the length range, nudged by the seed.
  const fits = FORMS.filter((f) => {
    const s = f.reduce((n, [, bars]) => n + bars, 0) * barSec;
    return s >= MIN_LENGTH_S && s <= MAX_LENGTH_S - barSec;
  });
  const forms = fits.length > 0 ? fits : [FORMS[0]!];
  const form = forms[Math.min(forms.length - 1, nextInt(rng, forms.length) + (nextFloat(rng) < 0.5 ? 1 : 0))]!;
  const progs = PROGRESSIONS[bright ? 'bright' : 'dark'];
  const verseChords = pick(rng, progs);
  let chorusChords = pick(rng, progs);
  if (chorusChords === verseChords) chorusChords = progs[(progs.indexOf(verseChords) + 1) % progs.length]!;
  const sections: Section[] = [];
  let bar = 0;
  for (const [kind, bars] of form) {
    const chords = kind === 'chorus' ? chorusChords : kind === 'break' ? [5, 5, 6, 6] : kind === 'outro' ? [0] : verseChords;
    sections.push({ kind, bar, bars, chords });
    bar += bars;
  }
  const c: Ctx = { rng, band: b, root, mode, out: [], stepSec };
  for (const s of sections) {
    drums(c, s);
    bass(c, s);
    lead(c, s);
    pad(c, s);
  }
  const events = sortEvents(c.out);
  return { seed: seed >>> 0, band: b, bpm, root, mode, sections, bars: bar, stepSec, length: bar * barSec + stepSec * 4, events };
}

/** The section a step falls in. */
export function sectionAt(song: Song, step: number): Section {
  const bar = Math.floor(step / STEPS_PER_BAR);
  for (const s of song.sections) if (bar >= s.bar && bar < s.bar + s.bars) return s;
  return song.sections[song.sections.length - 1]!;
}
