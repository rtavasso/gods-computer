// Number Line screens for the gallery, and fixtures for tests.
import { Decimal, advance, dispatch, runInBackground, setConst, withUniverses, type Sample } from '../../core/sample-kit.ts';
import type { GameState } from '../../core/state.ts';
import { numberLine, type NoteState } from './sim.ts';

const ID = 'number-line';

function notes(s: GameState): NoteState {
  return s.universes[ID]!.state as NoteState;
}

function opened(seed = 7): GameState {
  const s = withUniverses(['hello-world', ID], seed);
  s.focus = ID;
  s.computer.compute = new Decimal(42_000);
  return s;
}

export const samples: readonly Sample[] = [
  {
    id: 'line-first',
    title: 'Number Line, first notes',
    checks: 'Notes travel toward the hit point; which key or tap hits is obvious; nothing to read first.',
    universe: ID,
    build: () => {
      const s = opened();
      advance(s, 1.3);
      return { state: s };
    },
  },
  {
    id: 'line-combo',
    title: 'Number Line, mid-combo',
    checks: 'Combo, beats and the last judgement read at a glance; upgrades show their costs in beats.',
    universe: ID,
    build: () => {
      const s = opened();
      const n = notes(s);
      n.combo = 37;
      n.bestCombo = 52;
      n.hits = 180;
      n.perfects = 96;
      n.misses = 14;
      n.beats = new Decimal(260);
      n.totalBeats = new Decimal(1900);
      n.metronome = 2;
      setConst(s, ID, 'BPM', 3);
      advance(s, 2.4);
      n.last = { kind: 'perfect', lane: 0, at: n.clock - 0.05 };
      return { state: s };
    },
  },
  {
    id: 'line-v2',
    title: 'Number Line v2, polyrhythm',
    checks: 'Two lanes, each with its own key; three-against-two spacing is visible.',
    universe: ID,
    build: () => {
      const s = opened();
      const slot = s.universes[ID]!;
      slot.version = 2;
      slot.refactors = 1;
      slot.state = numberLine.create(99, 2);
      advance(s, 1.7);
      return { state: s };
    },
  },
  {
    id: 'line-background',
    title: 'Number Line in the background',
    checks: 'The process list shows the drum machine’s accuracy and the rate it earns unattended.',
    universe: ID,
    build: () => {
      const s = opened();
      runInBackground(s, ID);
      notes(s).metronome = 6;
      dispatch(s, { type: 'focus', universe: 'hello-world' });
      advance(s, 5);
      return { state: s };
    },
  },
];
