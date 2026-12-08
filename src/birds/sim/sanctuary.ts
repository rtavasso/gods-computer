// The sanctuary (step 6; Riley's doc: money buys habitats, exhibits and
// educational buildings; they raise avian awareness and the TAM; some earn
// passively; managing buildings instead of the birds brings the depression
// back). One crew builds one building at a time, paid when work starts; a
// night takes a day off the build, an office day one more. Open buildings
// pay each night. A habitat is a new place to stand, and some of the birds
// you know move into it. The banding station bands the birds you know.
import { MOOD, SANCTUARY, TAM } from '../numbers.ts';
import { BUILDINGS, buildingById, habitatFor, type Building } from '../buildings.ts';
import { SPECIES, placeWeight, speciesById } from '../species.ts';
import { chance } from './rng.ts';
import { bandBird, homeOf, labelOf, moveHome } from './individuals.ts';
import { note } from './avian.ts';
import { commas, tamOf } from './reach.ts';
import type { BirdsState } from './state.ts';
import { BUILDING_IDS, type BuildingId, type BuildingView, type PlaceId, type SanctuaryPage, type WhereChoice } from '../contract.ts';

export { tamOf };

export function isOpen(s: BirdsState, id: BuildingId): boolean {
  return s.sanctuary.open.includes(id);
}

/** Places you can stand in today: the yard, and every habitat that's open. */
export function openPlaces(s: BirdsState): PlaceId[] {
  const out: PlaceId[] = ['yard'];
  for (const b of BUILDINGS) if (b.place && isOpen(s, b.id)) out.push(b.place);
  return out;
}

export function placeOpen(s: BirdsState, place: PlaceId): boolean {
  if (place === 'yard') return true;
  const b = habitatFor(place);
  return !!b && isOpen(s, b.id);
}

/** Dollars a night from open buildings (the yard's cam also earns a share of what's bet on it). */
export function nightIncome(s: BirdsState): number {
  let n = 0;
  for (const id of s.sanctuary.open) n += buildingById(id).income;
  if (isOpen(s, 'cam')) n += Math.round((SANCTUARY.camShare * s.followers) / 1000);
  return n;
}

/** What your own yard's cam earns a night (0 until it's built). */
export function ownCamIncome(s: BirdsState): number {
  if (!isOpen(s, 'cam')) return 0;
  return buildingById('cam').income + Math.round((SANCTUARY.camShare * s.followers) / 1000);
}

/** What an office day earns: a share of a night's building income, plus the grant writing. */
export function officeIncome(s: BirdsState): number {
  return Math.round(SANCTUARY.officeShare * nightIncome(s) + SANCTUARY.officeBase);
}

/** An office day is there once anything is built or being built. */
export function officeAllowed(s: BirdsState): boolean {
  return s.sanctuary.open.length > 0 || s.sanctuary.building !== null;
}

/** Why a building can't be started for its needs (null when they're met). */
export function needsReason(s: BirdsState, b: Building): string | null {
  const n = b.needs;
  if (!n) return null;
  if (n.items && !n.items.some((i) => s.owned[i])) return n.text;
  if (n.buildings && !n.buildings.every((x) => isOpen(s, x))) return n.text;
  if (n.habitat && !BUILDINGS.some((x) => x.kind === 'habitat' && isOpen(s, x.id))) return n.text;
  return null;
}

export function buildingState(s: BirdsState, id: BuildingId): BuildingView['state'] {
  if (isOpen(s, id)) return 'open';
  if (s.sanctuary.building === id) return 'building';
  return needsReason(s, buildingById(id)) ? 'locked' : 'plan';
}

/** Why it can't be started right now (null: it can, money aside). */
export function buildReason(s: BirdsState, id: BuildingId): string | null {
  const b = buildingById(id);
  if (isOpen(s, id)) return 'Already open';
  if (s.sanctuary.building === id) return 'Under way';
  const need = needsReason(s, b);
  if (need) return need;
  const cur = s.sanctuary.building;
  if (cur) return `The crew is on ${buildingById(cur).short}`;
  return null;
}

/** Start building (the price is paid now). */
export function startBuilding(s: BirdsState, id: BuildingId): boolean {
  if (s.day.phase === 'night') return false;
  if (buildReason(s, id)) return false;
  const b = buildingById(id);
  if (s.money < b.price) return false;
  s.money -= b.price;
  s.sanctuary.building = id;
  s.sanctuary.daysLeft = b.buildDays;
  note(s, 'paid', `Work started on ${b.short}: $${commas(b.price)}, ${b.buildDays} ${b.buildDays === 1 ? 'day' : 'days'}`);
  s.rev++;
  return true;
}

/**
 * A building opens: it counts toward the market from now on; a habitat
 * becomes a place to stand, and each bird you know whose kind lives there
 * may move in; the banding station bands every bird you know. Returns the
 * birds that moved (indiv ids) and how many were banded.
 */
export function openBuilding(s: BirdsState, id: BuildingId): { moved: string[]; banded: number } {
  const st = s.sanctuary;
  if (st.building === id) {
    st.building = null;
    st.daysLeft = 0;
  }
  if (isOpen(s, id)) return { moved: [], banded: 0 };
  st.open.push(id);
  const b = buildingById(id);
  const moved: string[] = [];
  let banded = 0;
  if (b.place) {
    const place = b.place;
    for (const ind of Object.values(s.individuals)) {
      if (ind.bond === 'stranger' || placeWeight(speciesById(ind.species), place) <= 0 || homeOf(s, ind) === place) continue;
      if (!chance(s.rng, SANCTUARY.moveIn)) continue;
      moveHome(s, ind, place);
      moved.push(ind.id);
    }
  }
  if (id === 'banding') {
    for (const ind of Object.values(s.individuals)) if (ind.bond !== 'stranger' && bandBird(s, ind)) banded++;
  }
  st.moved = moved;
  s.rev++;
  return { moved, banded };
}

/** The night's work: open buildings pay, the crew takes a day off the build, and a finished one opens. */
export function sanctuaryNight(s: BirdsState): { income: number; opened: BuildingId[]; moved: string[] } {
  const st = s.sanctuary;
  const income = nightIncome(s);
  if (income > 0) {
    s.money += income;
    note(s, 'paid', `The sanctuary took in $${commas(income)} last night`);
  }
  const opened: BuildingId[] = [];
  let moved: string[] = [];
  if (st.building) {
    st.daysLeft = Math.max(0, st.daysLeft - 1);
    if (st.daysLeft === 0) {
      const id = st.building;
      moved = openBuilding(s, id).moved;
      opened.push(id);
      note(s, 'followers', `${buildingById(id).name} is open: +${commas(buildingById(id).tam)} bird people`);
    }
  }
  st.income = income;
  st.opened = opened;
  st.moved = moved;
  s.rev++;
  return { income, opened, moved };
}

/** A day at the office: what it earns and builds (the evening page tells it). */
export function officeWork(s: BirdsState): { income: number; buildDays: number; lines: string[]; opened: BuildingId | null } {
  const st = s.sanctuary;
  const income = officeIncome(s);
  s.money += income;
  let buildDays = 0;
  let opened: BuildingId | null = null;
  const lines: string[] = [];
  if (st.building) {
    const b = buildingById(st.building);
    buildDays = Math.min(st.daysLeft, SANCTUARY.officeBuildDays);
    st.daysLeft -= buildDays;
    if (st.daysLeft <= 0) {
      // it opens tonight, with the night's work (the birds move in then)
      opened = b.id;
      lines.push(`I signed off on ${b.short} myself. It opens tonight.`);
    } else {
      lines.push(`I chased the permits for ${b.short}. A day closer: ${st.daysLeft} to go.`);
    }
  }
  lines.push(`Grant writing and the gate took in $${commas(income)}.`);
  lines.push('I didn’t see a single bird all day.');
  st.office = { income, buildDays, lines };
  st.officeDays++;
  note(s, 'paid', `A day at the office: $${commas(income)}`);
  s.rev++;
  return { income, buildDays, lines, opened };
}

/** The mood target's office penalty (a day at the office sees no birds at all). */
export function officeMood(s: BirdsState): number {
  return s.today.office ? MOOD.office : 0;
}

// ------------------------------------------------------------ the pages

function placeLabel(place: PlaceId): string {
  return place === 'yard' ? 'The yard' : `The ${place}`;
}

export function homeLabel(place: PlaceId): string {
  return placeLabel(place);
}

function names(list: string[]): string {
  if (list.length === 0) return '';
  if (list.length === 1) return list[0]!;
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  if (list.length === 3) return `${list[0]}, ${list[1]} and ${list[2]}`;
  return `${list[0]}, ${list[1]} and ${list.length - 2} more`;
}

function cap(x: string): string {
  return x ? x[0]!.toUpperCase() + x.slice(1) : x;
}

/** Who might be there: the birds you know that live there, or else its kinds. */
function residentsNote(s: BirdsState, place: PlaceId): string {
  const known = Object.values(s.individuals)
    .filter((i) => i.bond !== 'stranger' && homeOf(s, i) === place)
    .sort((a, b) => (b.bond === 'named' ? 1 : 0) - (a.bond === 'named' ? 1 : 0) || b.trust - a.trust || a.id.localeCompare(b.id))
    .map((i) => labelOf(s, i.id, i.species));
  if (known.length > 0) {
    const moved = place !== 'yard';
    return `${cap(names(known))} ${known.length === 1 ? 'lives' : 'live'} here${moved ? ' now' : ''}`;
  }
  const kinds = SPECIES.filter((sp) => placeWeight(sp, place) > 0)
    .sort((a, b) => placeWeight(b, place) - placeWeight(a, place))
    .slice(0, 3)
    .map((sp) => (/(ch|sh|s|x)$/.test(sp.short) ? `${sp.short}es` : `${sp.short}s`));
  return cap(names(kinds));
}

/** The morning page's choice of where to spend today (empty while there's only the yard). */
export function whereChoices(s: BirdsState): WhereChoice[] {
  const habitats = BUILDINGS.filter((b) => b.place && (isOpen(s, b.id) || s.sanctuary.building === b.id));
  if (habitats.length === 0 && !officeAllowed(s)) return [];
  const out: WhereChoice[] = [{ where: 'yard', label: 'The yard', note: residentsNote(s, 'yard'), open: true }];
  for (const b of habitats) {
    const place = b.place!;
    const open = isOpen(s, b.id);
    const left = s.sanctuary.daysLeft;
    out.push({
      where: place,
      label: placeLabel(place),
      note: open ? residentsNote(s, place) : `Still being built: ${left} ${left === 1 ? 'day' : 'days'} to go`,
      open,
    });
  }
  if (officeAllowed(s)) {
    const cur = s.sanctuary.building;
    const pay = officeIncome(s);
    const noteText = cur ? `Finishes a day of ${buildingById(cur).short}, +$${commas(pay)}` : `Grant writing and the gate, +$${commas(pay)}`;
    out.push({ where: 'office', label: 'The office', note: `${noteText}. No birds today`, open: true });
  }
  return out;
}

function sanctuaryNote(s: BirdsState, tam: number): string {
  const f = s.followers / tam;
  if (s.sanctuary.open.length === 0 && !s.sanctuary.building) return 'An empty lot beside the house, and a folder of plans.';
  if (f >= TAM.noteAt) return 'You’ve reached most of the bird people around here. Teaching more of them is how this grows.';
  if (s.sanctuary.building) return `The crew is on ${buildingById(s.sanctuary.building).short}.`;
  if (s.sanctuary.open.length === BUILDINGS.length) return 'Everything on the plans is built.';
  return 'More people know what a junco is than did last year.';
}

/** The sanctuary spread in the book. */
export function sanctuaryPage(s: BirdsState): SanctuaryPage {
  const tam = tamOf(s);
  const buildings: BuildingView[] = BUILDING_IDS.map((id) => {
    const b = buildingById(id);
    const state = buildingState(s, b.id);
    let reason: string | null = null;
    if (state === 'locked') reason = needsReason(s, b);
    else if (state === 'plan') reason = buildReason(s, b.id);
    return {
      id: b.id,
      name: b.name,
      kind: b.kind,
      blurb: b.blurb,
      effect: b.effect,
      price: b.price,
      state,
      daysLeft: state === 'building' ? s.sanctuary.daysLeft : 0,
      buildDays: b.buildDays,
      lockedReason: reason,
      affordable: s.money >= b.price,
      income: b.income,
      tam: b.tam,
    };
  });
  return {
    money: Math.floor(s.money),
    followers: Math.floor(s.followers),
    tam,
    baseTam: TAM.base,
    income: nightIncome(s),
    buildings,
    building: s.sanctuary.building,
    note: sanctuaryNote(s, tam),
  };
}

// ------------------------------------------------------------ dev helpers

/** Dev: open a building now, free (no needs checked; habitats still move birds in, banding still bands). */
export function devOpenBuilding(s: BirdsState, id: BuildingId): { moved: string[]; banded: number } {
  const r = openBuilding(s, id);
  s.sanctuary.opened = [id];
  return r;
}

/** Dev: put the crew on a building, free, with this many days left (default its full build). */
export function devStartBuilding(s: BirdsState, id: BuildingId, daysLeft?: number): void {
  const st = s.sanctuary;
  if (isOpen(s, id)) st.open = st.open.filter((x) => x !== id);
  st.building = id;
  st.daysLeft = Math.max(1, Math.round(daysLeft ?? buildingById(id).buildDays));
  s.rev++;
}
