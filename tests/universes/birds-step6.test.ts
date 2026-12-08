// Step 6 of the bird game (docs/universes/birds.md "Step 6"): the sanctuary's
// buildings (one crew, paid at once, a day a night), the market you can reach
// (TAM: growth slows as followers near it), office days, places to stand and
// their own birds, birds you know moving into a habitat, and leg bands.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENV, applyPaperAction, bagSpot, buildAvianModel, buildPaperModel, buildReason, devOpenBuilding, devStartBuilding, emptyInput, ensurePool,
  goInside, headroom, homeOf, isOpen, moodTarget, needsReason, nightIncome, officeAllowed, officeDay, officeIncome, openPlaces, parse, placeOf,
  productSpot, serialize, sleep, speciesWeights, startDay, startGame, step, tamOf, whereChoices, type BirdsState,
} from '../../src/birds/sim/index.ts';
import { addPhoto, type PhotoScore } from '../../src/birds/sim/photo.ts';
import { creditNight, postPhoto } from '../../src/birds/sim/avian.ts';
import { onFed } from '../../src/birds/sim/individuals.ts';
import { BUILDINGS, buildingById } from '../../src/birds/buildings.ts';
import { BUILDING_IDS, PLACE_IDS, type PlaceId } from '../../src/birds/contract.ts';
import { PLACE_SPOTS } from '../../src/birds/place-perches.ts';
import { DT, MOOD, SANCTUARY, TAM } from '../../src/birds/numbers.ts';
import { SPECIES, homePlace, placeWeight, speciesById } from '../../src/birds/species.ts';
import type { Stars } from '../../src/birds/avian/model.ts';

/** A photo in the roll, as if just taken. */
function shoot(s: BirdsState, species: string, q = 0.6): string {
  const stars = Math.max(1, Math.min(5, Math.ceil(q * 5))) as Stars;
  const score: PhotoScore = {
    q, stars, framing: 1, sharpness: 1, moment: 1, tags: [],
    main: { birdId: 1, species, share: 0.2, cut: 0, cx: 0.5, cy: 0.5, headUp: true, eyeToward: true, wingsOpen: false, onHand: false, inFlight: false },
  };
  return addPhoto(s, score, {}).photo.id;
}

/** Birds you know: `n` familiar birds of each species that lives at `place`. */
function knownBirds(s: BirdsState, species: string[], n = 4): string[] {
  const ids: string[] = [];
  for (const sp of species) {
    for (const ind of ensurePool(s, sp).slice(0, n)) {
      Object.assign(s.individuals[ind.id]!, { bond: 'familiar', feedings: 3, trust: 0.5, lastSeenDay: s.day.n });
      ids.push(ind.id);
    }
  }
  return ids;
}

/** The yard day, the evening, the night. */
function wholeDay(s: BirdsState, where: PlaceId = 'yard'): void {
  if (s.day.phase === 'morning') startDay(s, where);
  goInside(s);
  sleep(s);
}

describe('the buildings', () => {
  it('has every building id once, with a price, days to build and awareness', () => {
    expect(BUILDINGS.map((b) => b.id).sort()).toEqual([...BUILDING_IDS].sort());
    for (const b of BUILDINGS) {
      expect(b.price).toBeGreaterThan(0);
      expect(b.buildDays).toBeGreaterThanOrEqual(1);
      expect(b.tam).toBeGreaterThan(0);
    }
  });

  it('a build is paid at once; one crew builds one thing at a time', () => {
    const s = startGame(1);
    s.money = 15000;
    expect(applyPaperAction(s, { kind: 'build', id: 'meadow' })).toBe(true);
    expect(s.money).toBe(15000 - buildingById('meadow').price);
    expect(s.sanctuary.building).toBe('meadow');
    expect(s.sanctuary.daysLeft).toBe(buildingById('meadow').buildDays);
    s.money = 1e6;
    expect(buildReason(s, 'hall')).toMatch(/crew is on/i);
    expect(applyPaperAction(s, { kind: 'build', id: 'hall' })).toBe(false);
    expect(s.money).toBe(1e6);
  });

  it("can't be built without the money", () => {
    const s = startGame(2);
    s.money = buildingById('meadow').price - 1;
    expect(applyPaperAction(s, { kind: 'build', id: 'meadow' })).toBe(false);
    expect(s.sanctuary.building).toBeNull();
  });

  it('needs: the cam a feeder, the shop the Hall, the center a habitat, banding the center', () => {
    const s = startGame(3);
    s.money = 1e6;
    expect(needsReason(s, buildingById('cam'))).not.toBeNull();
    s.owned.tube = true;
    expect(needsReason(s, buildingById('cam'))).toBeNull();
    expect(needsReason(s, buildingById('shop'))).not.toBeNull();
    expect(needsReason(s, buildingById('center'))).not.toBeNull();
    expect(needsReason(s, buildingById('banding'))).not.toBeNull();
    expect(applyPaperAction(s, { kind: 'build', id: 'shop' })).toBe(false);
    devOpenBuilding(s, 'hall');
    expect(needsReason(s, buildingById('shop'))).toBeNull();
    devOpenBuilding(s, 'pond');
    expect(needsReason(s, buildingById('center'))).toBeNull();
    expect(needsReason(s, buildingById('banding'))).not.toBeNull();
    devOpenBuilding(s, 'center');
    expect(needsReason(s, buildingById('banding'))).toBeNull();
  });

  it('each night takes a day off the build; it opens when done and pays every night after', () => {
    const s = startGame(4);
    s.money = 30000;
    applyPaperAction(s, { kind: 'build', id: 'hall' });
    const days = buildingById('hall').buildDays;
    for (let i = 1; i < days; i++) {
      wholeDay(s);
      expect(s.sanctuary.daysLeft).toBe(days - i);
      expect(isOpen(s, 'hall')).toBe(false);
    }
    wholeDay(s);
    expect(isOpen(s, 'hall')).toBe(true);
    expect(s.sanctuary.building).toBeNull();
    expect(buildPaperModel(s).morning!.opened).toEqual(['The Hall is finished.']);
    const before = s.money;
    wholeDay(s);
    expect(s.money - before).toBeGreaterThanOrEqual(buildingById('hall').income);
    expect(s.sanctuary.income).toBe(nightIncome(s));
    expect(s.notes.some((n) => n.kind === 'paid' && /sanctuary took in/.test(n.text))).toBe(true);
  });

  it('the sanctuary page lists every building in order, with its state', () => {
    const s = startGame(5);
    devOpenBuilding(s, 'meadow');
    devStartBuilding(s, 'hall', 2);
    const page = buildPaperModel(s).sanctuary!;
    expect(page.buildings.map((b) => b.id)).toEqual([...BUILDING_IDS]);
    expect(page.buildings.find((b) => b.id === 'meadow')!.state).toBe('open');
    const hall = page.buildings.find((b) => b.id === 'hall')!;
    expect(hall.state).toBe('building');
    expect(hall.daysLeft).toBe(2);
    expect(page.buildings.find((b) => b.id === 'shop')!.state).toBe('locked');
    expect(page.building).toBe('hall');
    expect(page.tam).toBe(TAM.base + buildingById('meadow').tam);
    expect(page.baseTam).toBe(TAM.base);
  });
});

describe('the market you can reach', () => {
  it('TAM is the base plus every open building', () => {
    const s = startGame(6);
    expect(tamOf(s)).toBe(TAM.base);
    devOpenBuilding(s, 'meadow');
    devOpenBuilding(s, 'hall');
    expect(tamOf(s)).toBe(TAM.base + buildingById('meadow').tam + buildingById('hall').tam);
    expect(buildAvianModel(s).reach).toEqual({ tam: tamOf(s), base: TAM.base });
  });

  it("a post's new followers shrink by 1 − F/TAM", () => {
    const a = startGame(7);
    const b = startGame(7);
    a.followers = 1000;
    b.followers = 1000;
    const pa = postPhoto(a, shoot(a, 'chickadee'), '')!;
    // same followers, a smaller market: less headroom
    b.followers = 1000;
    const tam = tamOf(b);
    const pb = postPhoto(b, shoot(b, 'chickadee'), '')!;
    expect(pb.followers).toBeCloseTo(pa.followers, 9);
    expect(pa.followers / headroom(a)).toBeCloseTo(pa.followers / (1 - 1000 / tam), 6);
    const c = startGame(7);
    c.followers = tam * 0.9;
    const pc = postPhoto(c, shoot(c, 'chickadee'), '')!;
    expect(pc.followers).toBeGreaterThan(0);
    const d = startGame(7);
    d.followers = tam;
    expect(postPhoto(d, shoot(d, 'chickadee'), '')!.followers).toBe(0);
  });

  it("the night's followers never take you past it", () => {
    const s = startGame(8);
    s.followers = TAM.base - 50;
    for (let i = 0; i < 5; i++) postPhoto(s, shoot(s, SPECIES[i]!.id, 0.9), '');
    for (const p of s.posts) p.followers = 500;
    creditNight(s);
    expect(s.followers).toBeLessThanOrEqual(TAM.base + 1e-6);
  });

  it('Avian says once when followers pass 80% of it', () => {
    const s = startGame(9);
    s.followers = TAM.base * TAM.noteAt + 10;
    wholeDay(s);
    const notes = () => s.notes.filter((n) => /Growth is slowing/.test(n.text)).length;
    expect(notes()).toBe(1);
    wholeDay(s);
    expect(notes()).toBe(1);
  });
});

describe('where today is spent', () => {
  it('just the yard until something is built; a habitat opens a place to stand', () => {
    const s = startGame(10);
    expect(whereChoices(s)).toEqual([]);
    expect(openPlaces(s)).toEqual(['yard']);
    expect(applyPaperAction(s, { kind: 'startDay', where: 'meadow' })).toBe(false);
    devOpenBuilding(s, 'meadow');
    const w = whereChoices(s);
    expect(w.map((c) => c.where)).toEqual(['yard', 'meadow', 'office']);
    expect(applyPaperAction(s, { kind: 'startDay', where: 'meadow' })).toBe(true);
    expect(s.day.where).toBe('meadow');
    expect(placeOf(s)).toBe('meadow');
  });

  it("a place's own birds: only kinds that live there come, and the yard's items don't help", () => {
    const s = startGame(11);
    s.owned.tube = true;
    s.owned.house = true;
    for (const place of PLACE_IDS) {
      const w = speciesWeights(s, 0, place);
      SPECIES.forEach((sp, i) => {
        if (placeWeight(sp, place) <= 0) expect(w[i], `${sp.id} at ${place}`).toBe(0);
        else expect(w[i], `${sp.id} at ${place}`).toBeGreaterThan(0);
      });
    }
    // the six new kinds never come to the yard
    for (const id of ['song-sparrow', 'indigo-bunting', 'red-winged-blackbird', 'common-yellowthroat', 'downy-woodpecker', 'canada-jay']) {
      expect(speciesById(id).places.yard ?? 0).toBe(0);
    }
  });

  it('visitors at a habitat are its own kinds', () => {
    const s = startGame(12);
    devOpenBuilding(s, 'pond');
    startDay(s, 'pond');
    const seen = new Set<string>();
    const inp = emptyInput();
    for (let i = 0; i < Math.round(300 / DT); i++) {
      step(s, inp, DEFAULT_ENV);
      for (const b of s.birds) seen.add(b.species);
    }
    expect(seen.size).toBeGreaterThan(0);
    for (const id of seen) expect(placeWeight(speciesById(id), 'pond'), id).toBeGreaterThan(0);
  });

  it('the product and the bag stand where the place says', () => {
    const s = startGame(13);
    expect([...bagSpot(s)]).toEqual([0.5, 1.12, -4.2]);
    devOpenBuilding(s, 'woods');
    startDay(s, 'woods');
    expect([...productSpot(s)]).toEqual([...PLACE_SPOTS.woods.product]);
    expect([...bagSpot(s)]).toEqual([...PLACE_SPOTS.woods.bag]);
  });
});

describe('office days', () => {
  it('only once something is built or building', () => {
    const s = startGame(14);
    expect(officeAllowed(s)).toBe(false);
    expect(applyPaperAction(s, { kind: 'officeDay' })).toBe(false);
    devStartBuilding(s, 'pond', 3);
    expect(officeAllowed(s)).toBe(true);
  });

  it('no yard: straight to the evening, a day off the build, 60% of a night plus 150', () => {
    const s = startGame(15);
    devOpenBuilding(s, 'hall');
    devStartBuilding(s, 'pond', 3);
    const money = s.money;
    const pay = Math.round(SANCTUARY.officeShare * nightIncome(s) + SANCTUARY.officeBase);
    expect(officeIncome(s)).toBe(pay);
    expect(applyPaperAction(s, { kind: 'officeDay' })).toBe(true);
    expect(s.day.phase).toBe('evening');
    expect(s.day.where).toBe('office');
    expect(s.money).toBe(money + pay);
    expect(s.sanctuary.daysLeft).toBe(2);
    const ev = buildPaperModel(s).evening!;
    expect(ev.where).toBe('office');
    expect(ev.office!.income).toBe(pay);
    expect(ev.office!.buildDays).toBe(1);
    expect(ev.office!.lines.length).toBeGreaterThan(0);
    sleep(s);
    expect(s.sanctuary.daysLeft).toBe(1);
    expect(s.lastNight!.events).toContain('office');
  });

  it('counts as a day without feeding, a little worse; nobody is seen', () => {
    const s = startGame(16);
    const ids = knownBirds(s, ['chickadee', 'junco'], 2);
    devStartBuilding(s, 'meadow', 2);
    const noFeed = startGame(16);
    knownBirds(noFeed, ['chickadee', 'junco'], 2);
    startDay(noFeed);
    goInside(noFeed);
    officeDay(s);
    expect(moodTarget(s)).toBeCloseTo(moodTarget(noFeed) + MOOD.office, 9);
    const seenBefore = ids.map((id) => s.individuals[id]!.lastSeenDay);
    sleep(s);
    expect(ids.map((id) => s.individuals[id]!.lastSeenDay)).toEqual(seenBefore);
  });

  it('finishing a build on an office day opens it that night', () => {
    const s = startGame(17);
    devStartBuilding(s, 'meadow', 1);
    officeDay(s);
    expect(s.sanctuary.daysLeft).toBe(0);
    sleep(s);
    expect(isOpen(s, 'meadow')).toBe(true);
    expect(s.lastNight!.events.some((e) => e.startsWith('opened:'))).toBe(true);
  });
});

describe('birds you know move in', () => {
  it('when a habitat opens, about 35% of the known birds whose kind lives there move in', () => {
    let moved = 0;
    let eligible = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = startGame(seed);
      const ids = knownBirds(s, ['chickadee', 'nuthatch', 'titmouse', 'junco'], 4);
      const r = devOpenBuilding(s, 'woods');
      for (const id of ids) {
        const ind = s.individuals[id]!;
        const lives = placeWeight(speciesById(ind.species), 'woods') > 0;
        if (lives) eligible++;
        if (homeOf(s, ind) === 'woods') {
          expect(lives).toBe(true);
          expect(r.moved).toContain(id);
          moved++;
        }
      }
    }
    expect(moved / eligible).toBeGreaterThan(SANCTUARY.moveIn - 0.1);
    expect(moved / eligible).toBeLessThan(SANCTUARY.moveIn + 0.1);
  });

  it('a bird that moved lives there: the journal says so, it comes there, not to the yard', () => {
    const s = startGame(21);
    const ids = knownBirds(s, ['chickadee', 'nuthatch', 'titmouse', 'cardinal'], 6);
    devStartBuilding(s, 'woods', 1);
    wholeDay(s);
    const movedIds = ids.filter((id) => homeOf(s, s.individuals[id]!) === 'woods');
    expect(movedIds.length).toBeGreaterThan(0);
    expect(s.lastNight!.events.some((e) => e.startsWith('moved:') && e.endsWith('|woods'))).toBe(true);
    const j = buildPaperModel(s).journal.find((b) => b.indivId === movedIds[0])!;
    expect(j.home).toBe('The woods');
    const woods = whereChoices(s).find((c) => c.where === 'woods')!;
    expect(woods.note).toMatch(/live|lives/);
    // in the yard, a moved bird is no longer one of the yard's own
    startDay(s, 'yard');
    for (const id of movedIds) expect(s.ties[id]!.plan).toBeLessThan(0);
  });

  it('new kinds are born where they live', () => {
    const s = startGame(22);
    const pool = ensurePool(s, 'canada-jay');
    expect(pool.length).toBeGreaterThan(0);
    for (const ind of pool) expect(homeOf(s, ind)).toBe(homePlace(speciesById('canada-jay')));
    expect(homePlace(speciesById('canada-jay'))).toBe('woods');
  });
});

describe('the banding station', () => {
  it('bands every bird you know when it opens: a colour band mark and a code', () => {
    const s = startGame(23);
    const ids = knownBirds(s, ['chickadee', 'junco', 'cardinal'], 2);
    const stranger = ensurePool(s, 'titmouse')[0]!;
    const r = devOpenBuilding(s, 'banding');
    expect(r.banded).toBe(ids.length);
    for (const id of ids) {
      const ind = s.individuals[id]!;
      const mark = ind.marks.find((m) => m.kind === 'band')!;
      expect(mark.v).toBeGreaterThanOrEqual(0);
      expect(mark.v).toBeLessThanOrEqual(5);
      expect(Number.isInteger(mark.v)).toBe(true);
      expect(s.ties[id]!.band).toMatch(/^Band 2851-\d{5}, \w+ over \w+$/);
    }
    expect(s.individuals[stranger.id]!.marks.some((m) => m.kind === 'band')).toBe(false);
    const j = buildPaperModel(s).journal.find((b) => b.indivId === ids[0])!;
    expect(j.band).toBe(s.ties[ids[0]!]!.band);
  });

  it('after that, a bird gets its band at its second feeding; its tag shows it', () => {
    const s = startGame(24);
    devOpenBuilding(s, 'banding');
    startDay(s);
    const ind = ensurePool(s, 'chickadee')[0]!;
    const bird = { id: 99, species: 'chickadee', indiv: ind.id } as unknown as Parameters<typeof onFed>[1];
    onFed(s, bird);
    expect(s.ties[ind.id]?.band).toBeFalsy();
    onFed(s, bird);
    expect(s.ties[ind.id]!.band).toMatch(/^Band 2851-/);
    expect(ind.marks.filter((m) => m.kind === 'band').length).toBe(1);
  });
});

describe('the six new kinds', () => {
  it('exist with their exact ids, and every species says where it lives', () => {
    for (const id of ['song-sparrow', 'indigo-bunting', 'red-winged-blackbird', 'common-yellowthroat', 'downy-woodpecker', 'canada-jay']) {
      expect(SPECIES.some((sp) => sp.id === id)).toBe(true);
    }
    for (const sp of SPECIES) {
      const total = Object.values(sp.places).reduce((a, b) => a + (b ?? 0), 0);
      expect(total, sp.id).toBeGreaterThan(0);
    }
  });
});

describe('saves', () => {
  it('a step-5 save (no sanctuary, no Perchance, no where) loads at version 2', () => {
    const s = startGame(25);
    const raw = JSON.parse(serialize(s, 0)) as { state: Record<string, unknown> };
    delete raw.state.sanctuary;
    delete raw.state.perchance;
    delete (raw.state.day as Record<string, unknown>).where;
    const back = parse(JSON.stringify(raw))!;
    expect(back).not.toBeNull();
    expect(back.state.version).toBe(2);
    expect(back.state.sanctuary.open).toEqual([]);
    expect(back.state.perchance.installed).toBe(false);
    expect(placeOf(back.state)).toBe('yard');
    // it plays on
    back.state.money = 20000;
    expect(applyPaperAction(back.state, { kind: 'build', id: 'meadow' })).toBe(true);
    wholeDay(back.state);
    expect(back.state.day.n).toBe(2);
  });

  it('a step-6 save round-trips', () => {
    const s = startGame(26);
    devOpenBuilding(s, 'meadow');
    devStartBuilding(s, 'hall', 2);
    const back = parse(serialize(s, 0))!.state;
    expect(back.sanctuary).toEqual(s.sanctuary);
  });
});
