// Sponsored life: what a deal makes you live with, the line it makes you
// post, which posts count toward it, and how tired your audience is of ads.
// Shared by Deals, Home and the compose page. The sim writes the deals and
// their lines; this file only reads them.

import { brandByName, type Brand } from './content.ts';
import type { IconName } from './icons.ts';
import type { AvianModel, DealView, PhotoView } from './model.ts';

/** The step of the visit a deal's handicap lands on (Riley's core loop). */
export type Step = 'Prep' | 'Landing' | 'Shot' | 'Post';

export interface ModInfo {
  icon: IconName;
  step: Step | null;
  /** What it does to you, plainly, under the sponsor's own line. */
  effect: string;
}

const MOD_INFO: Record<string, ModInfo> = {
  'sponsor-seed': { icon: 'seed', step: 'Prep', effect: 'Birds like this seed less' },
  watch: { icon: 'watch', step: 'Landing', effect: 'Your seed hand sags more' },
  energy: { icon: 'can', step: 'Landing', effect: 'Your hand shakes more' },
  product: { icon: 'frame', step: 'Shot', effect: 'The product sits in every shot' },
  filter: { icon: 'filter', step: 'Shot', effect: 'Their filter on every photo' },
  quota: { icon: 'grid', step: 'Post', effect: 'Post on their schedule' },
  caption: { icon: 'quote', step: 'Post', effect: 'Their words on every post' },
  'species-only': { icon: 'eye', step: 'Post', effect: "Other birds won't count" },
};

export function modInfo(kind: string): ModInfo {
  return MOD_INFO[kind] ?? { icon: 'sparkle', step: null, effect: '' };
}

/** A deal's sponsor style: the house brands keep theirs; invented sponsors get one from their name or their mods. */
export function dealBrand(d: DealView): Brand {
  return brandByName(d.brand, d.mods?.map((m) => m.kind));
}

/** A sponsor's style by name, using its deal's mods when the deal is still in the list (so a sponsored post matches its deal card). */
export function brandOf(model: AvianModel, name: string): Brand {
  const d = model.deals.find((x) => x.brand === name && x.mods && x.mods.length > 0);
  return d ? dealBrand(d) : brandByName(name);
}

/** The exact line a deal makes you put on every post, if it does. */
export function mandatedCaption(d: DealView): string | null {
  if (d.caption && d.caption.trim()) return d.caption.trim();
  const m = d.mods?.find((x) => x.kind === 'caption');
  if (!m) return null;
  const q = m.text.match(/["“]([^"”]+)["”]/);
  return q && q[1] ? q[1].trim() : null;
}

/** Active deals' mandated lines, in deal order. */
export function mandatedLines(model: AvianModel): Array<{ deal: DealView; line: string }> {
  const out: Array<{ deal: DealView; line: string }> = [];
  for (const d of model.deals) {
    if (d.state !== 'active') continue;
    const line = mandatedCaption(d);
    if (line) out.push({ deal: d, line });
  }
  return out;
}

/** Would posting this photo count toward this deal's ask? (The sim decides; this is the app's best reading, for a hint.) */
export function fitsDeal(d: DealView, p: PhotoView): boolean {
  if (!p.speciesId) return false;
  const only = d.mods?.find((m) => m.kind === 'species-only');
  if (only && d.speciesId && p.speciesId !== d.speciesId) return false;
  switch (d.kind) {
    case 'stars3': return p.stars >= 3;
    case 'handfed': return p.tags.includes('HAND-FED');
    case 'species': return d.speciesId ? p.speciesId === d.speciesId : isBirdName(p.birdLabel);
    case 'seed': return !!d.seed && p.seed === d.seed;
    case 'wings': return p.tags.includes('WINGS OPEN');
  }
}

/** A bird's label is a name ('Pip') rather than a description ('the paler junco', 'stranger'). */
export function isBirdName(label: string | undefined | null): label is string {
  if (!label) return false;
  const t = label.trim();
  if (!t || t.toLowerCase() === 'stranger') return false;
  return !/^(the|a|an)\s/i.test(t);
}

export function ordinal(n: number): string {
  const v = n % 100;
  const s = v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${s}`;
}

/** The chip on a returning sponsor's card. */
export function roundChip(round: number | undefined): string | null {
  if (!round || round < 2) return null;
  return round === 2 ? 'Back again' : `${ordinal(round)} deal`;
}

/** One line about a sponsor coming back for more. Silly about the sponsor, never about the birds. */
export function roundLine(brand: string, round: number | undefined): string | null {
  if (!round || round < 2) return null;
  const short = brand.replace(/\s+(Co\.|Inc\.|LLC|Labs|Media|Group)$/i, '');
  if (round === 2) return `${short} loved working with you. This time they'd like a little more.`;
  if (round === 3) return `Third deal with ${short}. They're calling it a long-term partnership.`;
  if (round === 4) return `${short}'s brand team has a few ideas. All of them involve you.`;
  return `Deal number ${round} with ${short}. They've stopped asking how the birds are.`;
}

/** 0 fine, 1 noticing, 2 tired. */
export function fatigueLevel(f: number | undefined): 0 | 1 | 2 {
  if (f === undefined || f < 0.35) return 0;
  return f < 0.7 ? 1 : 2;
}

/** Sponsored posts among your last `n` posts. */
export function recentSponsored(model: AvianModel, n = 6): number {
  return model.posts
    .slice()
    .sort((a, b) => b.postedAt - a.postedAt)
    .slice(0, n)
    .filter((p) => !!p.sponsored).length;
}

export function fatigueCopy(model: AvianModel): { title: string; body: string } | null {
  const level = fatigueLevel(model.adFatigue);
  if (level === 0) return null;
  const k = recentSponsored(model);
  const recent = k > 1 ? `${k} of your last 6 posts were ads. ` : '';
  if (level === 1) {
    return {
      title: 'Your audience is noticing the ads',
      body: `${recent}Sponsored posts are reaching fewer people. Avian suggests a post with fewer brands in it, such as none.`,
    };
  }
  return {
    title: 'Your followers are tired of ads',
    body: `${recent}Another sponsored post will likely cost you followers. A plain bird, posted for no one, would land well.`,
  };
}
