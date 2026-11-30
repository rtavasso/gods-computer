// The computer screen's panels, as tabs on a phone. URL ?tab=<tab> opens the
// computer on that tab (old names: computer = programs; universe = closed).
export type Tab = 'programs' | 'config' | 'hardware' | 'log';
export const TABS: readonly Tab[] = ['programs', 'config', 'hardware', 'log'];

/** Read a ?tab= value: a tab to open the computer on, or null for no computer. */
export function parseTab(value: string | null): Tab | null {
  if (value === 'computer') return 'programs';
  return value && (TABS as readonly string[]).includes(value) ? (value as Tab) : null;
}
