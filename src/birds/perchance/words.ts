// Perchance's words: bird names for outcomes and visitors, odds and money as
// a sportsbook writes them, and the satirical voice (sincere enough to tempt,
// honest about what you've lost). No emoji anywhere.

import { SPECIES, type SeedId } from '../species.ts';
import { lookOf } from '../avian/fakeImages.ts';
import { hashString } from '../avian/content.ts';
import { compact, money } from '../avian/format.ts';
import type { BetView, CamView } from '../contract.ts';

/** The habitats' birds (step 6), until the species table has them all. */
const MORE_NAMES: Record<string, string> = {
  'song-sparrow': 'Song Sparrow',
  'indigo-bunting': 'Indigo Bunting',
  'red-winged-blackbird': 'Red-winged Blackbird',
  'common-yellowthroat': 'Common Yellowthroat',
  'downy-woodpecker': 'Downy Woodpecker',
  'canada-jay': 'Canada Jay',
};

/** A species id as a bird's name ('House Finch'); 'other' is 'Any other'. */
export function birdName(id: string): string {
  if (id === 'other') return 'Any other';
  const s = SPECIES.find((x) => x.id === id);
  if (s) return s.name;
  const more = MORE_NAMES[id];
  if (more) return more;
  return id
    .split('-')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** A colour that reads as the bird (a dot beside its name). */
export function birdColor(id: string): string {
  const s = SPECIES.find((x) => x.id === id);
  // A black-and-white bird reads by its light colour on Perchance's dark cards.
  if (s) return luma(s.ui[0]) < 0.25 ? s.ui[1] : s.ui[0];
  const look = lookOf(id);
  if (look) return look.head === '#f2efe7' || look.head === '#edece7' ? look.body : look.head;
  return '#7d867f';
}

function luma(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16);
  if (!Number.isFinite(n)) return 1;
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

const SEED_WORD: Record<SeedId, string> = {
  millet: 'millet',
  sunflower: 'sunflower hearts',
  nyjer: 'nyjer',
  mealworm: 'mealworms',
  golden: 'golden blend',
};

/** What a cam is stocked with, in words ('nyjer'). */
export function seedWord(seed: SeedId): string {
  return SEED_WORD[seed] ?? seed;
}

/** Decimal odds as a sportsbook prints them: 1.05, 3.40, 12.5, 50.0. */
export function oddsText(odds: number): string {
  if (!Number.isFinite(odds) || odds <= 0) return '—';
  return odds < 10 ? odds.toFixed(2) : odds.toFixed(1);
}

/** What a stake returns at these odds if it wins (stake included), in whole dollars. */
export function toReturn(stake: number, odds: number): number {
  return Math.round(stake * odds);
}

/** "+$85" or "−$25". */
export function signedMoney(n: number): string {
  if (n === 0) return '$0';
  return (n > 0 ? '+' : '−') + money(Math.abs(n));
}

/** Yard seconds as "0:42" or "4:10". */
export function clockLeft(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The camera's on-screen clock (24-hour, as a feeder cam prints it): "07:42". */
export function camClock(secondsOfDay: number): string {
  const s = ((Math.floor(secondsOfDay) % 86400) + 86400) % 86400;
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
}

/** How many people are watching a cam (made up, stable for a cam and an hour). */
export function watching(cam: CamView, timeOfDay: number, live: boolean): string {
  const h = hashString(cam.id + ':' + Math.floor(timeOfDay / 3600));
  const base = cam.mine ? 40 + (h % 260) : 320 + (h % 4200);
  const n = live ? base : Math.round(base * 0.18);
  return `${compact(n)} watching`;
}

/** The small line at the foot of the cams list (one a day). */
const FOOTERS = [
  'Odds set by the crowd. The crowd has never filled a feeder.',
  'Past birds are no guarantee of future birds.',
  'Every bird is a long shot to somebody.',
  'The house always wins. The house is not a bird.',
  'Perchance is not affiliated with any bird, living or migrating.',
  'Trust your gut. Your gut has never been to a feeder either.',
];

export function footerLine(day: number): string {
  return FOOTERS[((day % FOOTERS.length) + FOOTERS.length) % FOOTERS.length] as string;
}

export const FINE_PRINT = 'Play responsibly. Birds do not play at all.';

export const SLIP_FINE_PRINT = 'Winnings land at once. No credit, no debt, no take-backs.';

/** The honest line under your totals. */
export function netLine(staked: number, returned: number): string {
  const net = returned - staked;
  if (staked === 0) return 'Nothing staked yet. The birds are waiting.';
  if (net < 0) return `You're down ${money(-net)} all time. Most people are.`;
  if (net > 0) return `You're up ${money(net)} all time. Keep it between us.`;
  return 'Dead even, all time. Statistically remarkable.';
}

/** A settled bet, as a toast: headline and one line under it. */
export function settledToast(b: BetView): { head: string; sub: string; won: boolean } {
  if (b.state === 'won') return { head: `Won ${money(b.payout)}`, sub: `${b.pickLabel} · ${b.title} · ${b.camName}`, won: true };
  return { head: `Lost ${money(b.stake)}`, sub: `${b.pickLabel} · ${b.title} · ${b.camName}`, won: false };
}

/** Your own yard's cam: why you can't bet on it, and what it does for you. */
export function ownCamLines(earns?: number): { head: string; body: string } {
  const body =
    earns !== undefined && earns > 0
      ? `People bet on the birds in your yard. Perchance keeps the edge and sends you a cut: ${money(earns)} a night.`
      : 'People bet on the birds in your yard. Perchance keeps the edge and sends you a cut each night.';
  return { head: "You can't bet on your own cam", body };
}
