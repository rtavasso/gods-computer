// The paper pages' model (contract.ts PaperModel) and what their taps do:
// the morning page (the journal, how you are, what came overnight), the
// evening page (who fed from your hand today, the day's lines), naming, the
// journal of every bird you know, the nameplate beside the bird on your
// hand, and the first days' control hints.
import { BONDS } from '../numbers.ts';
import { speciesById } from '../species.ts';
import { dayLight, timeLeft } from './clock.ts';
import { birdOnHand } from './birds.ts';
import { goInside, officeDay, sleep, startDay } from './days.ts';
import { homeOf } from './individuals.ts';
import { homeLabel, sanctuaryPage, startBuilding, whereChoices } from './sanctuary.ts';
import { buildingById } from '../buildings.ts';
import { labelOf, nameBird, namingCandidate, QUIRKS, quirkOf, suggestNames, tieOf, tieView, trustWord } from './individuals.ts';
import { eveningLines, hints, medsLine, morningLines } from './words.ts';
import { activeMods } from './mods.ts';
import type { BirdsState } from './state.ts';
import type {
  EveningPage, Individual, JournalBird, MorningPage, Nameplate, NamingPrompt, PaperAction, PaperModel,
} from '../contract.ts';

export { activeMods };

function cap(x: string): string {
  return x ? x[0]!.toUpperCase() + x.slice(1) : x;
}

function ago(days: number): string {
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

function morningPage(s: BirdsState): MorningPage {
  const night = s.lastNight;
  const st = s.sanctuary;
  const first = s.day.n <= 1;
  return {
    day: s.day.n,
    lines: morningLines(s),
    meds: medsLine(s),
    overnight: !first && night ? { followers: night.followers, likes: night.likes, posts: night.posts } : null,
    visitors: [...s.missed],
    offers: s.deals.filter((d) => d.state === 'offer').length,
    where: whereChoices(s),
    income: first ? 0 : st.income,
    bets: first ? null : s.perchance.lastNight,
    opened: first ? [] : st.opened.map((id) => `${cap(buildingById(id).short)} is finished.`),
  };
}

function eveningPage(s: BirdsState): EveningPage {
  const t = s.today;
  const fed: EveningPage['fed'] = [];
  const known = new Map<string, EveningPage['fed'][number]>();
  for (const f of t.fed) {
    if (f.indiv) {
      const was = known.get(f.indiv);
      if (was) {
        was.firstTime ||= f.firstTime;
        continue;
      }
      const row = { indivId: f.indiv, speciesId: f.species, label: cap(labelOf(s, f.indiv, f.species)), firstTime: f.firstTime };
      known.set(f.indiv, row);
      fed.push(row);
    } else {
      // a passer-by: one of a flock that won't be back
      fed.push({ indivId: '', speciesId: f.species, label: `${cap(labelOf(s, null, f.species))} passing through`, firstTime: false });
    }
  }
  const office = s.day.where === 'office' ? s.sanctuary.office : null;
  return {
    day: s.day.n, fed, seen: t.seen.length, photos: t.photos, posted: t.posted, lines: eveningLines(s),
    where: s.day.where ?? 'yard',
    office: office ? { income: office.income, buildDays: office.buildDays, lines: [...office.lines] } : null,
  };
}

function namingPrompt(s: BirdsState, ind: Individual): NamingPrompt {
  return { indivId: ind.id, speciesId: ind.species, marks: ind.marks.map((m) => m.text), feedings: ind.feedings, suggested: suggestNames(s, ind) };
}

/** A bird ready for a name: on the evening page, or in the yard while it's on your hand. */
function naming(s: BirdsState): NamingPrompt | null {
  const ph = s.day.phase;
  if (ph !== 'evening' && ph !== 'yard') return null;
  const ind = namingCandidate(s);
  if (!ind) return null;
  if (ph === 'yard' && birdOnHand(s)?.indiv !== ind.id) return null;
  return namingPrompt(s, ind);
}

function journalBird(s: BirdsState, ind: Individual): JournalBird {
  const tie = tieView(s, ind.id);
  const q = quirkOf(ind);
  const since = Math.max(0, s.day.n - ind.lastSeenDay);
  return {
    indivId: ind.id,
    speciesId: ind.species,
    name: ind.name,
    label: labelOf(s, ind.id, ind.species),
    bond: ind.bond,
    marks: ind.marks.map((m) => m.text),
    prefs: {
      seed: ind.learned.seed ? ind.prefs.seed : null,
      hour: ind.learned.hour ? ind.prefs.hour : null,
      quirk: ind.learned.quirk && q ? QUIRKS[q].text : null,
    },
    lastSeen: ago(since),
    trustWord: trustWord(ind),
    photoId: tie.photoId,
    migrating: ind.migrating,
    fading: !ind.migrating && since >= BONDS.graceDays + 2,
    band: tie.band ?? null,
    home: homeLabel(homeOf(s, ind)),
  };
}

function journal(s: BirdsState): JournalBird[] {
  return Object.values(s.individuals)
    .filter((i) => i.bond !== 'stranger')
    .sort((a, b) => b.lastSeenDay - a.lastSeenDay || (b.bond === 'named' ? 1 : 0) - (a.bond === 'named' ? 1 : 0) || b.feedings - a.feedings || a.id.localeCompare(b.id))
    .map((i) => journalBird(s, i));
}

function nameplate(s: BirdsState): Nameplate | null {
  if (s.day.phase !== 'yard') return null;
  const b = birdOnHand(s);
  if (!b) return null;
  const ind = b.indiv ? s.individuals[b.indiv] : undefined;
  if (!ind) return { indivId: null, speciesId: b.species, label: 'stranger', bond: null };
  const band = s.ties[ind.id]?.band;
  const plate: Nameplate = {
    indivId: ind.id,
    speciesId: ind.species,
    label: ind.bond === 'stranger' ? (band ? 'banded stranger' : 'stranger') : labelOf(s, ind.id, ind.species),
    bond: ind.bond,
  };
  // a banded bird is known anywhere: its tag shows the band
  if (band) plate.band = band;
  return plate;
}

/** The whole paper model, from scratch. */
export function buildPaperModel(s: BirdsState): PaperModel {
  const ph = s.day.phase;
  return {
    rev: s.rev,
    day: { n: s.day.n, phase: ph, light: dayLight(s), timeLeft: timeLeft(s) },
    morning: ph === 'morning' ? morningPage(s) : null,
    evening: ph === 'evening' ? eveningPage(s) : null,
    naming: naming(s),
    journal: journal(s),
    nameplate: nameplate(s),
    hints: hints(s),
    sanctuary: sanctuaryPage(s),
  };
}

export interface PaperModelBuilder {
  /** The model for this state: the same object while s.rev is unchanged (the light and the time left move on). */
  build(s: BirdsState): PaperModel;
}

export function createPaperModelBuilder(): PaperModelBuilder {
  let last: PaperModel | null = null;
  let lastState: BirdsState | null = null;
  return {
    build(s) {
      if (last && lastState === s && last.rev === s.rev) {
        last.day.light = dayLight(s);
        last.day.timeLeft = timeLeft(s);
        return last;
      }
      lastState = s;
      last = buildPaperModel(s);
      return last;
    },
  };
}

/** A tap on a paper page. Returns whether it did anything. */
export function applyPaperAction(s: BirdsState, a: PaperAction): boolean {
  switch (a.kind) {
    case 'startDay':
      return startDay(s, a.where ?? 'yard');
    case 'goInside':
      return goInside(s);
    case 'sleep':
      return sleep(s) !== null;
    case 'nameBird': {
      if (s.day.phase === 'night') return false;
      const ind = s.individuals[a.indivId];
      if (!ind || ind.bond !== 'familiar') return false;
      return nameBird(s, a.indivId, a.name);
    }
    case 'laterName': {
      const ind = s.individuals[a.indivId];
      if (!ind) return false;
      tieOf(s, a.indivId).laterDay = s.day.n;
      s.rev++;
      return true;
    }
    case 'officeDay':
      return officeDay(s);
    case 'build':
      return startBuilding(s, a.id);
  }
}

/** The species' name, for a page that only has an id. */
export function speciesName(id: string): string {
  return speciesById(id).name;
}
