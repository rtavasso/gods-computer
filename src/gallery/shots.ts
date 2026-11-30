// The frames the gallery shows and CI screenshots: every sample state at
// phone, tablet and desktop widths. A sample with a universe open shows the
// game full screen (D-024), so it also gets a frame of the computer screen
// summoned over it; on a phone, the computer's tabs that matter.
import { SAMPLES } from '../core/samples.ts';

export const WIDTHS = [
  { id: 'phone', w: 360, h: 760 },
  { id: 'tablet', w: 820, h: 1000 },
  { id: 'desktop', w: 1366, h: 820 },
] as const;

/** Extra phone frames for the computer's own tab (the universes are the default tab). */
export const PHONE_TABS: Record<string, string[]> = {
  'first-launch': ['unlocks'],
  early: ['unlocks'],
  'two-universes': ['unlocks'],
  earning: ['unlocks'],
  'idle-layer': ['unlocks'],
  systems: ['unlocks'],
  machine: ['unlocks'],
  late: ['unlocks'],
};

/** Frames of the machine panel (?tab=machine), at every width. */
export const MACHINE_TABS: readonly string[] = ['early', 'machine', 'late'];

/** Frames with one of the computer's dialogs open (?dialog=), at every width. */
export const DIALOGS: Record<string, string[]> = {
  early: ['game'],
  earning: ['ledger', 'game'],
  'idle-layer': ['patch', 'sheet', 'game'],
  'reflection-ready': ['sheet', 'mirror'],
  'after-reflection': ['mirror'],
  systems: ['tests', 'mirror', 'game'],
};

const DIALOG_NAMES: Record<string, string> = { patch: 'patch bay', sheet: 'complexity', mirror: 'the mirror', ledger: 'cycles ledger', game: 'a universe’s screen', tests: 'the test suite' };

export interface Shot {
  sample: string;
  title: string;
  checks: string;
  /** File-safe name, e.g. early-phone-config. */
  name: string;
  label: string;
  w: number;
  h: number;
  tab?: string;
  dialog?: string;
  /** Path and query relative to the site root. */
  url: string;
}

export function allShots(filter: { only?: string | null; width?: string | null } = {}): Shot[] {
  const shots: Shot[] = [];
  for (const sample of SAMPLES) {
    if (filter.only && sample.id !== filter.only) continue;
    const open = sample.build().state.focus !== null;
    for (const size of WIDTHS) {
      if (filter.width && String(size.w) !== filter.width) continue;
      const tabs: (string | undefined)[] = [undefined];
      if (open) tabs.push('computer');
      if (size.id === 'phone') tabs.push(...(PHONE_TABS[sample.id] ?? []).filter((t) => !tabs.includes(t)));
      if (MACHINE_TABS.includes(sample.id)) tabs.push('machine');
      for (const tab of tabs) {
        const q = new URLSearchParams({ sample: sample.id, freeze: '1' });
        if (tab) q.set('tab', tab);
        shots.push({
          sample: sample.id,
          title: sample.title,
          checks: sample.checks,
          name: [sample.id, size.id, tab].filter(Boolean).join('-'),
          label: tab ? `${size.id} · computer${tab === 'computer' ? '' : `: ${tab}`}` : `${size.id} ${size.w}px`,
          w: size.w,
          h: size.h,
          tab,
          url: `index.html?${q}`,
        });
      }
      for (const dialog of DIALOGS[sample.id] ?? []) {
        const q = new URLSearchParams({ sample: sample.id, freeze: '1', dialog });
        shots.push({
          sample: sample.id,
          title: sample.title,
          checks: sample.checks,
          name: [sample.id, size.id, dialog].join('-'),
          label: `${size.id} · ${DIALOG_NAMES[dialog] ?? dialog}`,
          w: size.w,
          h: size.h,
          dialog,
          url: `index.html?${q}`,
        });
      }
    }
  }
  return shots;
}
