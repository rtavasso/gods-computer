// Field states for the gallery, the screenshots and the tests, each built by
// playing: clicks, placements and time, never by writing numbers in.
import { autoPlay, draftBest, fronts, layPath } from '../burnin/auto.ts';
import { type BurnIn, newBurnIn, runRound, settle } from '../burnin/run.ts';
import { outcome, type Part } from '../toys/circuit/sim.ts';
import { LARGE, SIZE, STEP } from './numbers.ts';
import { advance, createField, type Field, found, type GenKind, place, quoteFound, quotePlace, raise, reachMilestone, type Universe, upgrade } from './sim.ts';

export interface FieldSample {
  id: string;
  title: string;
  checks: string;
  build(): Field;
}

const C = SIZE / 2;

/** Clicks at (x, y), a few times a second, until something can be placed there; then places it. */
function raiseAndPlace(f: Field, kind: GenKind, x: number, y: number): void {
  for (let i = 0; i < 2000 && !quotePlace(f, kind, x, y).ok; i++) {
    raise(f, x, y);
    advance(f, 0.25, STEP);
  }
  place(f, kind, x, y);
}

function clickFor(f: Field, x: number, y: number, seconds: number, perSec = 4): void {
  for (let i = 0; i < seconds * perSec; i++) {
    raise(f, x, y);
    advance(f, 1 / perSec, STEP);
  }
}

/** Three seeds around (x, y), then clicks spread over the site until a universe can be founded there; founds it. */
function raiseUniverse(f: Field, x: number, y: number, r?: number): void {
  for (const [dx, dy] of [[6, 0], [-6, 0], [0, 6]] as const) raiseAndPlace(f, 'seed', x + dx, y + dy);
  const spots = [[0, 0], [4, 3], [0, 0], [-4, -3], [0, 0], [-4, 3], [0, 0], [4, -3]] as const;
  for (let i = 0; i < 4000 && !quoteFound(f, x, y, r).ok; i++) {
    const [dx, dy] = spots[i % spots.length]!;
    raise(f, x + dx, y + dy);
    advance(f, 0.25, STEP);
  }
  found(f, x, y, r);
}

/** Plays Burn-In inside a universe, then lets the field hear of every milestone it earned. */
function playIn(f: Field, u: Universe, seed: number, play: (b: BurnIn) => void): void {
  const b = u.play ?? newBurnIn(seed);
  play(b);
  u.play = b;
  for (const id of b.earned) reachMilestone(f, u, id);
}

/** Drafts if it must, then builds the first board from `options` that holds and runs it. */
function playFront(b: BurnIn, options: Part[][]): boolean {
  if (b.phase === 'draft') draftBest(b);
  for (const front of options) {
    const trial: BurnIn = structuredClone(b);
    if (!layPath(trial, front)) continue;
    if (!outcome(runRound(trial)).held) continue;
    layPath(b, front);
    settle(b, runRound(b));
    return true;
  }
  return false;
}

/** A capacitor board, then a board of parts, then one with both chips on it: a chip of chips. */
function chipOfChips(b: BurnIn): void {
  playFront(b, [[{ kind: 'capacitor', turn: 0 }]]);
  playFront(b, fronts(b).filter((x) => x.every((p) => p.kind !== 'chip')));
  playFront(b, fronts(b).filter((x) => x.filter((p) => p.kind === 'chip').length === 2));
}

export const FIELD_SAMPLES: readonly FieldSample[] = [
  {
    id: 'field-fresh',
    title: 'The field, first launch',
    checks: 'Only noise and one line saying what to do; nothing reads as a web page.',
    build: () => createField(),
  },
  {
    id: 'field-first-light',
    title: 'The field, first clicks',
    checks: 'Raised structure glows where it was clicked and visibly thins at its edges; the count at the top reads at phone size.',
    build: () => {
      const f = createField();
      clickFor(f, C, C, 6);
      clickFor(f, C + 6, C - 3, 2);
      advance(f, 2, STEP);
      return f;
    },
  },
  {
    id: 'field-seeds',
    title: 'The field, seeds placed',
    checks: 'Each seed reads as a small bright pattern with its own glow; the tray shows what the next seed costs here.',
    build: () => {
      const f = createField();
      const spots: [number, number][] = [
        [C, C],
        [C + 4, C + 1],
        [C - 3, C + 3],
        [C + 1, C - 4],
      ];
      for (const [x, y] of spots) raiseAndPlace(f, 'seed', x, y);
      advance(f, 40, STEP);
      upgrade(f, 'power');
      advance(f, 20, STEP);
      return f;
    },
  },
  {
    id: 'field-weavers',
    title: 'The field, weavers growing seeds',
    checks: 'Weavers read differently from seeds; the grown cluster is brighter than a lone seed; upgrades show what each does.',
    build: () => {
      const f = createField();
      const ring: [number, number][] = [];
      for (let i = 0; i < 8; i++) ring.push([Math.round(C + 5 * Math.cos(i * 0.785)), Math.round(C + 5 * Math.sin(i * 0.785))]);
      for (const [x, y] of ring) raiseAndPlace(f, 'seed', x, y);
      raiseAndPlace(f, 'seed', C - 16, C + 12);
      advance(f, 60, STEP);
      upgrade(f, 'power');
      upgrade(f, 'reach');
      raiseAndPlace(f, 'weaver', C, C);
      advance(f, 120, STEP);
      raiseAndPlace(f, 'weaver', C + 1, C - 1);
      advance(f, 120, STEP);
      return f;
    },
  },
  {
    id: 'field-universe',
    title: 'The field, a first universe',
    checks: 'The universe reads as held order in the noise, not as more glow; its card sits by it and says what it holds and what Burn-In can do for it.',
    build: () => {
      const f = createField();
      raiseUniverse(f, C - 2, C + 2);
      advance(f, 30, STEP);
      return f;
    },
  },
  {
    id: 'field-universe-grown',
    title: 'The field, a universe grown by playing Burn-In',
    checks: 'Inside, Burn-In fills the screen: the run of eight forecasts, this round\'s stress, the board with its first chip, and a way back to the field. On the field, the card says the first milestone is done.',
    build: () => {
      const f = createField();
      raiseUniverse(f, C - 2, C + 2);
      // Play Burn-In inside it: hold the first round, draft for the second and wire a board around the new chip.
      playIn(f, f.universes[0]!, 1, (b) => {
        playFront(b, [[{ kind: 'capacitor', turn: 0 }]]);
        draftBest(b);
        const chip = b.chips[0]!;
        layPath(b, [{ kind: 'chip', turn: 0, chip }]);
      });
      advance(f, 90, STEP);
      return f;
    },
  },
  {
    id: 'field-burn-in-deep',
    title: 'The field, after a whole Burn-In run',
    checks: 'Every Burn-In milestone is done on the card; a loom (rose) grows the weavers near it; a larger universe stands beside the first; entropy is slower than the base 20 s.',
    build: () => {
      const f = createField();
      raiseUniverse(f, C - 12, C + 10);
      playIn(f, f.universes[0]!, 1, (b) => {
        chipOfChips(b);
        autoPlay(b, 8);
      });
      raiseUniverse(f, C + 12, C + 12, LARGE.radius);
      upgrade(f, 'power');
      upgrade(f, 'power');
      for (const [x, y] of [
        [C + 8, C - 14],
        [C + 14, C - 10],
      ] as const)
        raiseAndPlace(f, 'weaver', x, y);
      raiseAndPlace(f, 'loom', C + 11, C - 12);
      advance(f, 120, STEP);
      return f;
    },
  },
];

export const fieldSampleById = (id: string) => FIELD_SAMPLES.find((s) => s.id === id);
