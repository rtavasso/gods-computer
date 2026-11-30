// The computer screen's panels: the universes (tab id 'computer', kept for
// old links), the machine (its CLOCK, hardware and generator tiers) and the
// computer's subsystems on the corkboard (tab id 'unlocks'). On a phone they
// are three bottom tabs; wider, the universes and the machine share the
// console and the corkboard stands beside it. URL ?tab=<tab> opens the
// computer on that panel (old names still work: programs, config and log
// open the universes; hardware opens the machine; universe = closed).
export type Tab = 'computer' | 'machine' | 'unlocks';
export const TABS: readonly Tab[] = ['computer', 'machine', 'unlocks'];

/** Read a ?tab= value: a tab to open the computer on, or null for no computer. */
export function parseTab(value: string | null): Tab | null {
  if (!value) return null;
  if (value === 'unlocks') return 'unlocks';
  if (value === 'machine' || value === 'hardware') return 'machine';
  if (value === 'computer' || value === 'programs' || value === 'config' || value === 'log') return 'computer';
  return null;
}

/** A dialog on the computer screen that ?dialog=<name> opens at start (review and gallery shots). */
export type Dialog = 'patch' | 'sheet' | 'mirror' | 'ledger' | 'game' | 'tests';
const DIALOGS: readonly Dialog[] = ['patch', 'sheet', 'mirror', 'ledger', 'game', 'tests'];

/** Read a ?dialog= value: patch (the patch bay), sheet (complexity), mirror (Reflection), ledger (where cycles come from), game (the open or first universe's own screen) or tests (the test suite). */
export function parseDialog(value: string | null): Dialog | null {
  return DIALOGS.includes(value as Dialog) ? (value as Dialog) : null;
}
