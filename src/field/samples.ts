// Field states for the gallery, the screenshots and the tests, each built by
// playing: clicks, placements and time, never by writing numbers in.
import { SIZE } from './numbers.ts';
import { advance, createField, type Field, type GenKind, place, quotePlace, raise, upgrade } from './sim.ts';
import { STEP } from './numbers.ts';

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
];

export const fieldSampleById = (id: string) => FIELD_SAMPLES.find((s) => s.id === id);
