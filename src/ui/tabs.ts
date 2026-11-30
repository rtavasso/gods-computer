// The computer screen's two halves, as tabs on a phone: the universes (tab id
// 'computer', kept for old links) and the computer's own parts (tab id 'unlocks'). URL ?tab=<tab> opens the computer on that tab (old
// names still work: programs, config and log open the console; hardware opens
// the unlocks; universe = closed).
export type Tab = 'computer' | 'unlocks';
export const TABS: readonly Tab[] = ['computer', 'unlocks'];

/** Read a ?tab= value: a tab to open the computer on, or null for no computer. */
export function parseTab(value: string | null): Tab | null {
  if (!value) return null;
  if (value === 'unlocks' || value === 'hardware') return 'unlocks';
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
