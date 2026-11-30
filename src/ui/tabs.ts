// The computer screen's two halves, as tabs on a phone: the console and the
// corkboard of unlocks. URL ?tab=<tab> opens the computer on that tab (old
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
