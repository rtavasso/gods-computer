// The handicaps of accepted deals (contract.ts DealMod), as the rest of the
// sim asks about them: Riley's doc, "a deal never adds a system; it handicaps
// one step of the core loop".
import type { DealMod, DealModKind } from '../contract.ts';
import type { BirdsState } from './state.ts';

/** The handicaps of the deals you've accepted. */
export function activeMods(s: BirdsState): DealMod[] {
  const out: DealMod[] = [];
  for (const d of s.deals) if (d.state === 'active') out.push(...d.mods);
  return out;
}

/** The strongest active handicap of a kind (0 when none). */
export function modLevel(s: BirdsState, kind: DealModKind): number {
  let v = 0;
  for (const d of s.deals) {
    if (d.state !== 'active') continue;
    for (const m of d.mods) if (m.kind === kind) v = Math.max(v, m.v);
  }
  return v;
}

export function hasMod(s: BirdsState, kind: DealModKind): boolean {
  for (const d of s.deals) if (d.state === 'active' && d.mods.some((m) => m.kind === kind)) return true;
  return false;
}
