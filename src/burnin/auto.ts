// A simple player for Burn-In, for the samples, the screenshots and the tests:
// it drafts, lays its best parts in a row from IN and wires round to OUT, and
// tries the combinations in hand until one holds. Deterministic, never clever.
import { outcome, type Part } from '../toys/circuit/sim.ts';
import { clearBoard, type BurnIn, offersOf, pick, roundOf, runRound, setCell, settle, type Settled } from './run.ts';

/** Lays `front` along IN's row from the left, then wire along it and round to OUT. */
export function layPath(b: BurnIn, front: readonly Part[]): boolean {
  clearBoard(b);
  const { pins } = roundOf(b);
  const a = pins.in.at;
  const o = pins.out.at;
  const cells: [number, Part][] = [];
  for (let x = 0; x < 5; x++) cells.push([a * 6 + x, front[x] ?? { kind: 'wire', turn: 0 }]);
  if (a === o) cells.push([a * 6 + 5, { kind: 'wire', turn: 0 }]);
  else {
    const down = o > a;
    cells.push([a * 6 + 5, { kind: 'wire', turn: down ? 4 : 5 }]);
    for (let y = Math.min(a, o) + 1; y < Math.max(a, o); y++) cells.push([y * 6 + 5, { kind: 'wire', turn: 1 }]);
    cells.push([o * 6 + 5, { kind: 'wire', turn: down ? 2 : 3 }]);
  }
  for (const [i, p] of cells) if (!setCell(b, i, p)) return false;
  return true;
}

/** Every front of one or two pieces from hand, chips first. */
export function fronts(b: BurnIn): Part[][] {
  const one: Part[] = [
    ...b.chips.map((chip) => ({ kind: 'chip' as const, turn: 0, chip })),
    ...(['resistor', 'capacitor', 'clamp'] as const).filter((k) => b.stock[k] > 0).map((kind) => ({ kind, turn: 0 })),
  ];
  const out: Part[][] = [];
  for (const f of one) {
    out.push([f]);
    for (const g of one) if (g !== f) out.push([f, g]);
  }
  return out;
}

/** Picks the offer with the most clamps and capacitors in it. */
export function draftBest(b: BurnIn): void {
  const offers = offersOf(b);
  const score = (o: readonly string[]) => o.filter((k) => k === 'clamp' || k === 'capacitor').length + 0.5 * o.filter((k) => k === 'resistor').length;
  let best = 0;
  offers.forEach((o, i) => {
    if (score(o) > score(offers[best]!)) best = i;
  });
  pick(b, best);
}

/** Builds the first board that holds (or the first it can lay, if none does), without running it for real. */
export function buildBest(b: BurnIn): void {
  for (const front of fronts(b)) {
    const trial: BurnIn = structuredClone(b);
    if (!layPath(trial, front)) continue;
    if (outcome(runRound(trial)).held) {
      layPath(b, front);
      return;
    }
  }
  const first = fronts(b)[0];
  if (!first || !layPath(b, first)) layPath(b, []);
}

/** Plays rounds until `rounds` have been settled or the run ends. */
export function autoPlay(b: BurnIn, rounds: number): Settled[] {
  const out: Settled[] = [];
  while (out.length < rounds && (b.phase === 'draft' || b.phase === 'build')) {
    if (b.phase === 'draft') draftBest(b);
    buildBest(b);
    out.push(settle(b, runRound(b)));
  }
  return out;
}
