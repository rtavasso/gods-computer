// The words on the paper pages that aren't the sim's own journal lines: how a
// model reads as a sketchbook page. Pure functions, so tests can pin them.
// Tone (Riley's doc): sincere about the birds and the recovery, never jokey;
// Avian's numbers are reported plainly, the medication neutrally.
import { SPECIES } from '../species.ts';
import type { BuildingView, EveningPage, JournalBird, MorningPage, NamingPrompt, SanctuaryPage } from '../contract.ts';

const SEED_NAMES: Record<string, string> = {
  millet: 'millet',
  sunflower: 'sunflower hearts',
  nyjer: 'nyjer',
  mealworm: 'mealworms',
  golden: 'golden blend',
};

const HOUR_NAMES: Record<string, string> = {
  early: 'early, at first light',
  midday: 'around midday',
  late: 'late, toward dusk',
};

export function speciesName(id: string): string {
  return SPECIES.find((s) => s.id === id)?.name ?? id;
}

/** The species as I'd say it in a sentence: 'junco', 'house finch', 'goldfinch'. */
export function speciesShort(id: string): string {
  const sp = SPECIES.find((s) => s.id === id);
  return sp?.short ?? speciesName(id).toLowerCase();
}

export function speciesLatin(id: string): string {
  return SPECIES.find((s) => s.id === id)?.latin ?? '';
}

export function seedName(v: string): string {
  return SEED_NAMES[v] ?? v;
}

export function hourName(v: string): string {
  return HOUR_NAMES[v] ?? v;
}

/** A number in words for small counts ("three times"), digits from 13. */
export function countWord(n: number): string {
  const w = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  return n >= 0 && n < w.length ? w[n]! : n.toLocaleString('en-US');
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n === 1 ? one : many}`;
}

/** First letter up: "the junco with…" → "The junco with…". */
export function capital(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

/** How a bird is called in a sentence: its name, or its description as written mid-sentence. */
export function inSentence(label: string, name: string | null): string {
  if (name) return name;
  return label ? label[0]!.toLowerCase() + label.slice(1) : label;
}

export function morningTitle(m: MorningPage): string {
  return `Day ${m.day}`;
}

/** Last night on Avian, plainly. Null on day 1. */
export function overnightLine(m: MorningPage): string | null {
  const o = m.overnight;
  if (!o) return null;
  if (o.posts === 0) return 'Posted nothing yesterday, so Avian was quiet overnight.';
  const parts: string[] = [];
  if (o.followers > 0) parts.push(`${o.followers.toLocaleString('en-US')} new ${plural(o.followers, 'follower')}`);
  if (o.likes > 0) parts.push(`${o.likes.toLocaleString('en-US')} ${plural(o.likes, 'like')}`);
  const what = parts.length ? parts.join(' and ') : 'not much';
  return `Overnight on Avian: ${what}, from ${countWord(o.posts)} ${plural(o.posts, 'post')}.`;
}

export function offersLine(m: MorningPage): string | null {
  if (m.offers <= 0) return null;
  return m.offers === 1 ? 'An offer is waiting on Avian.' : `${capital(countWord(m.offers))} offers are waiting on Avian.`;
}

export function visitorsIntro(m: MorningPage): string | null {
  if (!m.visitors.length) return null;
  return m.visitors.length === 1 ? 'Came by while I was away:' : 'Came by while I was away:';
}

export function eveningTitle(e: EveningPage): string {
  return `Evening, day ${e.day}`;
}

export function fedHeading(e: EveningPage): string {
  if (!e.fed.length) return 'No one came to my hand today.';
  return e.fed.length === 1 ? 'Fed from my hand today' : `${capital(countWord(e.fed.length))} fed from my hand today`;
}

export function countsLine(e: EveningPage): string {
  const kinds = e.seen === 0 ? 'Saw no birds' : `Saw ${countWord(e.seen)} ${plural(e.seen, 'kind')} of bird`;
  const photos = e.photos === 0 ? 'took no photos' : `took ${countWord(e.photos)} ${plural(e.photos, 'photo')}`;
  const posted = e.photos === 0 ? '' : e.posted === 0 ? ', posted none' : `, posted ${countWord(e.posted)}`;
  return `${kinds}, ${photos}${posted}.`;
}

/** The naming prompt as two lines: who, and the question. */
export function namingLines(p: NamingPrompt, label: string, name: string | null): [string, string] {
  const who = capital(inSentence(label || `a ${speciesName(p.speciesId).toLowerCase()}`, name));
  return [`${who} has fed from my hand ${countWord(p.feedings)} ${plural(p.feedings, 'time')} now.`, 'Time to give it a name?'];
}

/** Suggestions without duplicates or blanks, at most five. */
export function suggestions(p: NamingPrompt): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of p.suggested) {
    const n = sanitizeName(s);
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(n);
    if (out.length === 5) break;
  }
  return out;
}

export const NAME_MAX = 18;

/** What a typed name becomes: line breaks and tabs as spaces, control characters and markup gone, spaces collapsed, trimmed, at most NAME_MAX characters. */
export function sanitizeName(raw: string): string {
  const clean = raw
    .replace(/[\t\n\r\f\v]/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f<>{}[\]\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, NAME_MAX).join('').trim();
}

/** While typing: same as sanitizeName but keeps a single trailing space so a second word can follow. */
export function draftName(raw: string): string {
  const trailing = /\s$/.test(raw) && raw.trim().length > 0;
  const s = sanitizeName(raw);
  return trailing && Array.from(s).length < NAME_MAX ? `${s} ` : s;
}

/** The preference card's three rows: label and value (null = not known yet). */
export function prefRows(b: JournalBird): Array<{ label: string; value: string | null }> {
  return [
    { label: 'Seed', value: b.prefs.seed === null ? null : seedName(b.prefs.seed) },
    { label: 'Time of day', value: b.prefs.hour === null ? null : hourName(b.prefs.hour) },
    { label: 'Habit', value: b.prefs.quirk },
  ];
}

/** The bird's heading on its journal page. */
export function birdHeading(b: JournalBird): string {
  return b.name ?? capital(b.label);
}

/** A kind word for a bird that's away or fading; null when neither. */
export function birdNote(b: JournalBird): string | null {
  if (b.migrating) return 'Gone for the season. It will be back, and what we had keeps while it’s away.';
  if (b.fading) return b.name ? `I haven’t seen ${b.name} in a while. Maybe tomorrow.` : 'I haven’t seen this one in a while. Maybe tomorrow.';
  return null;
}

export function bondWord(b: JournalBird): string {
  return b.bond === 'named' ? 'feeds from my hand' : b.bond === 'familiar' ? 'knows my hand' : 'not at my hand yet';
}

/** The journal index's second line: what it is (if it has a name) and when I last saw it. */
export function indexWhen(b: JournalBird): string {
  const when = b.migrating ? 'away for the season' : b.fading ? `last seen ${b.lastSeen}` : `seen ${b.lastSeen}`;
  return b.name ? `${speciesShort(b.speciesId)}, ${when}` : when;
}

/** Journal order as the model gives it, but with migrating birds last. */
export function journalOrder(birds: JournalBird[]): JournalBird[] {
  return [...birds.filter((b) => !b.migrating), ...birds.filter((b) => b.migrating)];
}

// ------------------------------------------------------------------ hints

export type HintToken = { t: 'text'; v: string } | { t: 'key'; v: string };

const KEY_WORDS = new Set(['Space', 'Shift', 'Tab', 'Esc', 'Escape', 'Enter', 'Ctrl', 'Alt']);

/**
 * A hint split into words and keys. A key is written in brackets ('[Space]',
 * '[W]', '[Click]') or is one of the bare key names Space, Shift, Tab, Esc,
 * Enter, Ctrl, Alt. Keys are drawn as small pencilled key caps.
 */
export function hintTokens(hint: string): HintToken[] {
  const out: HintToken[] = [];
  const push = (t: HintToken): void => {
    const last = out[out.length - 1];
    if (t.t === 'text' && last?.t === 'text') last.v += t.v;
    else if (t.v) out.push(t);
  };
  const re = /\[([^\]]{1,14})\]|\b(Space|Shift|Tab|Esc|Escape|Enter|Ctrl|Alt)\b/g;
  let i = 0;
  for (let m = re.exec(hint); m; m = re.exec(hint)) {
    if (m.index > i) push({ t: 'text', v: hint.slice(i, m.index) });
    const key = (m[1] ?? m[2] ?? '').trim();
    if (key && (m[1] !== undefined || KEY_WORDS.has(key))) push({ t: 'key', v: key === 'Escape' ? 'Esc' : key });
    i = m.index + m[0].length;
  }
  if (i < hint.length) push({ t: 'text', v: hint.slice(i) });
  return out;
}

// ------------------------------------------------------------------ step 6: places, the sanctuary, Perchance

/** Dollars, whole: '$12,000', or '−$40' for a loss. */
export function money(n: number): string {
  const v = Math.round(Math.abs(n)).toLocaleString('en-US');
  return n < 0 ? `−$${v}` : `$${v}`;
}

/** Where a day was spent, as the evening's subtitle says it: 'in the yard', 'at the pond', 'at the office'. */
export function placeWords(where: string): string {
  switch (where) {
    case 'yard':
      return 'in the yard';
    case 'meadow':
      return 'in the meadow';
    case 'pond':
      return 'at the pond';
    case 'woods':
      return 'in the woods';
    case 'office':
      return 'at the office';
    default:
      return `at the ${where}`;
  }
}

/** A building's name as said mid-sentence: 'the wildflower meadow', but 'the Hall of Birds'. */
export function buildingInSentence(name: string): string {
  const proper = /[A-Z]/.test(name.slice(1));
  return `the ${proper || !name ? name : name[0]!.toLowerCase() + name.slice(1)}`;
}

/** What the sanctuary brought in overnight; null when nothing did. */
export function incomeLine(m: MorningPage): string | null {
  const n = m.income ?? 0;
  if (n <= 0) return null;
  return `The sanctuary brought in ${money(n)} overnight.`;
}

/**
 * Bets that settled since yesterday, in one dry line; null when none did.
 * `won` and `lost` count bets; `net` is dollars back minus dollars staked.
 */
export function betsLine(m: MorningPage): string | null {
  const b = m.bets;
  if (!b || b.won + b.lost <= 0) return null;
  const n = b.won + b.lost;
  let tally: string;
  if (b.lost === 0) tally = n === 1 ? 'won my one bet' : `won all ${countWord(n)} bets`;
  else if (b.won === 0) tally = n === 1 ? 'lost my one bet' : `lost all ${countWord(n)} bets`;
  else tally = `won ${countWord(b.won)}, lost ${countWord(b.lost)}`;
  const net = b.net > 0 ? `Up ${money(b.net)}.` : b.net < 0 ? `Down ${money(-b.net)}.` : 'Came out even.';
  return `Perchance: ${tally}. ${net}`;
}

/** The evening's heading over who fed from my hand, or, on an office day, that I didn't go out. */
export function eveningFedHeading(e: EveningPage): string {
  if (e.where === 'office' && !e.fed.length) return 'I didn’t go out to the birds today.';
  return fedHeading(e);
}

/** What an office day did for the money and the build, as one line. */
export function officeLine(o: { income: number; buildDays: number }): string {
  const parts: string[] = [];
  if (o.income > 0) parts.push(`${money(o.income)} in`);
  if (o.buildDays > 0) parts.push(o.buildDays === 1 ? 'the build a day further on' : `the build ${countWord(o.buildDays)} days further on`);
  return parts.length ? `${capital(parts.join(', '))}.` : 'Nothing much to show for it.';
}

/** Days in words: 'one day', 'three days'. */
export function daysWord(n: number): string {
  return `${countWord(n)} ${n === 1 ? 'day' : 'days'}`;
}

/** The crew's state on the sanctuary page. */
export function crewLine(p: SanctuaryPage): string {
  const b = p.building ? p.buildings.find((x) => x.id === p.building) : null;
  if (!b) return 'The crew is free to start something.';
  return `The crew is on ${buildingInSentence(b.name)}: ${daysWord(b.daysLeft)} left.`;
}

/** What the open buildings earn each night. */
export function nightlyLine(p: SanctuaryPage): string {
  if (p.income <= 0) return 'Nothing open earns anything yet.';
  return `${money(p.income)} a night from what’s open.`;
}

/** The kind of building, printed small. */
export function kindWord(k: BuildingView['kind']): string {
  return k === 'habitat' ? 'Habitat' : k === 'exhibit' ? 'Exhibit' : 'Education';
}

/** Why a building can't be started now (locked, the crew busy, or short of money), or null if it can. */
export function cantBuild(b: BuildingView, cash: number): string | null {
  if (b.state === 'locked') return b.lockedReason ?? 'Not yet.';
  if (b.state !== 'plan') return null;
  if (b.lockedReason) return b.lockedReason;
  if (!b.affordable || b.price > cash) return `${money(Math.max(0, b.price - cash))} short.`;
  return null;
}

/** The state line under a building's entry. */
export function buildingStateLine(b: BuildingView): string {
  switch (b.state) {
    case 'open':
      return b.income > 0 ? `Open. ${money(b.income)} a night.` : 'Open.';
    case 'building':
      return `Going up: ${daysWord(b.daysLeft)} left.`;
    case 'locked':
      return b.lockedReason ?? 'Not yet.';
    default:
      return `${capital(daysWord(b.buildDays))} to build.`;
  }
}

/** The confirm step's question: the price, and what it leaves. */
export function confirmLine(b: BuildingView, cash: number): string {
  return `Spend ${money(b.price)}? That leaves ${money(cash - b.price)}.`;
}

/** Bird people within reach, as the page writes it: '12,480 of 21,000'. */
export function reachWords(p: SanctuaryPage): string {
  return `${Math.round(p.followers).toLocaleString('en-US')} of ${Math.round(p.tam).toLocaleString('en-US')}`;
}

/** A band's number and colours: 'Band 2851-03417, green over white' → '2851-03417', ['green', 'white']. */
export function parseBand(band: string): { number: string; colours: string[]; text: string } {
  const m = /^\s*band\s+([\w-]+)\s*,?\s*(.*)$/i.exec(band);
  const number = m?.[1] ?? '';
  const text = (m ? m[2]! : band).trim();
  const colours = text
    .split(/\s+over\s+|\s+and\s+|\s*,\s*/i)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 3);
  return { number, colours, text };
}

/** A bird's home, as its journal page says it: 'Lives in the yard.', 'Lives at the pond now.' */
export function homeLine(home: string): string {
  const h = home.trim().replace(/\.$/, '');
  if (!h) return '';
  const lower = h[0]!.toLowerCase() + h.slice(1);
  const place = /^the (yard|meadow|woods)\b/i.test(h) ? `in ${lower}` : /^the /i.test(h) ? `at ${lower}` : lower;
  return /yard/i.test(h) ? `Lives ${place}.` : `Lives ${place} now.`;
}
