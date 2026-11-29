// The frames the gallery shows and CI screenshots: every sample state at
// phone, tablet and desktop widths, plus the phone tabs that matter.
import { SAMPLES } from '../core/samples.ts';

export const WIDTHS = [
  { id: 'phone', w: 360, h: 760 },
  { id: 'tablet', w: 820, h: 1000 },
  { id: 'desktop', w: 1366, h: 820 },
] as const;

/** Extra phone frames for panels that are tabs on a phone. */
export const PHONE_TABS: Record<string, string[]> = {
  early: ['config', 'computer', 'log'],
  fragile: ['config'],
  late: ['config', 'computer'],
};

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
  /** Path and query relative to the site root. */
  url: string;
}

export function allShots(filter: { only?: string | null; width?: string | null } = {}): Shot[] {
  const shots: Shot[] = [];
  for (const sample of SAMPLES) {
    if (filter.only && sample.id !== filter.only) continue;
    for (const size of WIDTHS) {
      if (filter.width && String(size.w) !== filter.width) continue;
      const tabs: (string | undefined)[] = [undefined];
      if (size.id === 'phone') tabs.push(...(PHONE_TABS[sample.id] ?? []));
      for (const tab of tabs) {
        const q = new URLSearchParams({ sample: sample.id, freeze: '1' });
        if (tab) q.set('tab', tab);
        shots.push({
          sample: sample.id,
          title: sample.title,
          checks: sample.checks,
          name: [sample.id, size.id, tab].filter(Boolean).join('-'),
          label: tab ? `${size.id} · ${tab}` : `${size.id} ${size.w}px`,
          w: size.w,
          h: size.h,
          tab,
          url: `index.html?${q}`,
        });
      }
    }
  }
  return shots;
}
