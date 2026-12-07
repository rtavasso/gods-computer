// The paper pages' model (contract.ts PaperModel) and what their taps do.
// STUB from the lead: the rules session replaces this with the real days,
// individuals and journal. Keep the signatures.
import type { BirdsState } from './state.ts';
import type { DealMod, PaperAction, PaperModel } from '../contract.ts';

export function buildPaperModel(s: BirdsState): PaperModel {
  const d = s.day;
  return {
    rev: s.rev,
    day: { n: d.n, phase: d.phase, light: 0.5, timeLeft: 600 },
    morning:
      d.phase === 'morning'
        ? { day: d.n, lines: ['The alarm went twice before I got up.', 'Coffee on the back step. The yard was loud with sparrows.'], meds: 'Lexapro with coffee.', overnight: null, visitors: [], offers: 0 }
        : null,
    evening: null,
    naming: null,
    journal: [],
    nameplate: null,
    hints: [],
  };
}

export function applyPaperAction(s: BirdsState, a: PaperAction): void {
  if (a.kind === 'startDay' && s.day.phase === 'morning') {
    s.day = { n: s.day.n, phase: 'yard', t: 0 };
    s.rev++;
  }
}

/** The handicaps of the deals you've accepted (contract.ts DealMod). */
export function activeMods(s: BirdsState): DealMod[] {
  return s.deals.filter((d) => d.state === 'active').flatMap((d) => d.mods);
}
