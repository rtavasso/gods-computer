// @vitest-environment happy-dom
// Step 6 on the paper pages: where today goes (the yard, a habitat, the
// office), the sanctuary section of the book with its confirm before ground is
// broken, the office evening, and a banded bird's journal page. happy-dom has
// no layout, so every flow lands on one page; the look and the overflow check
// are on birds.html?view=paper (window.__paper.overflow()) at 1280x800 and
// 412x839.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BuildingView, MorningPage, PaperAction, PaperModel, SanctuaryPage, WhereChoice } from '../../src/birds/contract.ts';
import { mountPaper } from '../../src/birds/ui/index.ts';
import { whereOrder } from '../../src/birds/ui/pages.ts';
import { canBreakGround } from '../../src/birds/ui/sanctuary.ts';
import * as S from '../../src/birds/ui/samples.ts';
import {
  betsLine,
  buildingInSentence,
  buildingStateLine,
  cantBuild,
  confirmLine,
  crewLine,
  eveningFedHeading,
  homeLine,
  incomeLine,
  money,
  nightlyLine,
  officeLine,
  parseBand,
  placeWords,
  reachWords,
} from '../../src/birds/ui/copy.ts';

const morning = (o: Partial<MorningPage>): MorningPage => ({ ...S.whereMorning().morning!, ...o });
const bldg = (p: SanctuaryPage, id: string): BuildingView => p.buildings.find((b) => b.id === id)!;

describe('the words for places, money and the sanctuary', () => {
  it('writes money in whole dollars, a loss with a minus sign', () => {
    expect(money(12000)).toBe('$12,000');
    expect(money(85.4)).toBe('$85');
    expect(money(-40)).toBe('−$40');
  });

  it('says where a day was spent', () => {
    expect(placeWords('yard')).toBe('in the yard');
    expect(placeWords('meadow')).toBe('in the meadow');
    expect(placeWords('pond')).toBe('at the pond');
    expect(placeWords('woods')).toBe('in the woods');
    expect(placeWords('office')).toBe('at the office');
  });

  it('names a building mid-sentence, keeping proper names', () => {
    expect(buildingInSentence('Wildflower meadow')).toBe('the wildflower meadow');
    expect(buildingInSentence('Hall of Birds')).toBe('the Hall of Birds');
  });

  it('reports the night’s income and settled bets, or nothing', () => {
    expect(incomeLine(morning({}))).toBe('The sanctuary brought in $1,060 overnight.');
    expect(incomeLine(morning({ income: 0 }))).toBeNull();
    expect(incomeLine(morning({ income: undefined }))).toBeNull();
    expect(betsLine(morning({}))).toBe('Perchance: won two, lost one. Up $85.');
    expect(betsLine(morning({ bets: { won: 1, lost: 0, net: 30 } }))).toBe('Perchance: won my one bet. Up $30.');
    expect(betsLine(morning({ bets: { won: 0, lost: 3, net: -75 } }))).toBe('Perchance: lost all three bets. Down $75.');
    expect(betsLine(morning({ bets: { won: 1, lost: 1, net: 0 } }))).toBe('Perchance: won one, lost one. Came out even.');
    expect(betsLine(morning({ bets: null }))).toBeNull();
    expect(betsLine(morning({ bets: { won: 0, lost: 0, net: 0 } }))).toBeNull();
  });

  it('heads an office evening with not going out, and says what the day did', () => {
    const e = S.officeEvening().evening!;
    expect(eveningFedHeading(e)).toBe('I didn’t go out to the birds today.');
    expect(eveningFedHeading(S.pondEvening().evening!)).toBe('Four fed from my hand today');
    expect(officeLine({ income: 790, buildDays: 1 })).toBe('$790 in, the build a day further on.');
    expect(officeLine({ income: 0, buildDays: 2 })).toBe('The build two days further on.');
    expect(officeLine({ income: 0, buildDays: 0 })).toBe('Nothing much to show for it.');
  });

  it('describes the crew, the nightly income and the reach', () => {
    expect(crewLine(S.SANCTUARY.free())).toBe('The crew is free to start something.');
    expect(crewLine(S.SANCTUARY.busy())).toBe('The crew is on the pond and reeds: two days left.');
    expect(nightlyLine(S.SANCTUARY.start())).toBe('Nothing open earns anything yet.');
    expect(nightlyLine(S.SANCTUARY.free())).toBe('$60 a night from what’s open.');
    expect(reachWords(S.SANCTUARY.free())).toBe('26,480 of 36,000');
  });

  it('says why a building can’t be started: locked, the crew busy, or short of money', () => {
    const free = S.SANCTUARY.free();
    expect(cantBuild(bldg(free, 'hall'), free.money)).toBeNull();
    expect(cantBuild(bldg(free, 'shop'), free.money)).toBe('Needs the Hall of Birds.');
    expect(cantBuild(bldg(free, 'woods'), free.money)).toBe('$14,790 short.');
    expect(cantBuild(bldg(free, 'cam'), free.money)).toBeNull(); // open: nothing to start
    const busy = S.SANCTUARY.busy();
    expect(cantBuild(bldg(busy, 'hall'), busy.money)).toBe('The crew is on the pond and reeds.');
    expect(canBreakGround(bldg(free, 'hall'), free.money)).toBe(true);
    expect(canBreakGround(bldg(free, 'woods'), free.money)).toBe(false);
    expect(canBreakGround(bldg(free, 'shop'), free.money)).toBe(false);
    expect(canBreakGround(bldg(busy, 'hall'), busy.money)).toBe(false);
  });

  it('gives each building a state line and asks with the price and what it leaves', () => {
    const late = S.SANCTUARY.late();
    expect(buildingStateLine(bldg(late, 'hall'))).toBe('Open. $300 a night.');
    expect(buildingStateLine(bldg(late, 'pond'))).toBe('Open.');
    expect(buildingStateLine(bldg(late, 'banding'))).toBe('Going up: four days left.');
    const free = S.SANCTUARY.free();
    expect(buildingStateLine(bldg(free, 'hall'))).toBe('Three days to build.');
    expect(confirmLine(bldg(free, 'hall'), free.money)).toBe('Spend $22,000? That leaves $18,210.');
  });

  it('reads a band and a home', () => {
    expect(parseBand('Band 2851-03417, green over white')).toEqual({ number: '2851-03417', colours: ['green', 'white'], text: 'green over white' });
    expect(parseBand('yellow').colours).toEqual(['yellow']);
    expect(homeLine('The yard')).toBe('Lives in the yard.');
    expect(homeLine('The meadow')).toBe('Lives in the meadow now.');
    expect(homeLine('The pond')).toBe('Lives at the pond now.');
  });

  it('puts the yard first and the office last, whatever order the sim sends', () => {
    const w = (where: WhereChoice['where']): WhereChoice => ({ where, label: where, note: '', open: true });
    expect(whereOrder([w('meadow'), w('office'), w('pond'), w('yard')]).map((c) => c.where)).toEqual(['yard', 'meadow', 'pond', 'office']);
  });
});

// ------------------------------------------------------------------ mounted

const images = { photo: () => null, generated: () => null, species: () => null };

/** A stand-in sim: the model, the actions it was sent, and what each does to the model. */
function mount(start: PaperModel) {
  let model = start;
  const acts: PaperAction[] = [];
  const root = document.createElement('div');
  document.body.appendChild(root);
  const ui = mountPaper(root, {
    paper: () => model,
    act: (a) => {
      acts.push(a);
      if (a.kind === 'startDay' || a.kind === 'officeDay') model = { ...model, rev: model.rev + 1, morning: null, day: { ...model.day, phase: 'yard' } };
      if (a.kind === 'build' && model.sanctuary) model = { ...model, rev: model.rev + 1, sanctuary: S.applyBuild(model.sanctuary, a.id) };
    },
    images,
  });
  const text = (): string => root.querySelector('.bp-spread')?.textContent ?? '';
  const choice = (t: string): HTMLElement => {
    const c = Array.from(root.querySelectorAll<HTMLElement>('.bp-choice')).find((e) => e.textContent?.trim().startsWith(t));
    if (!c) throw new Error(`no choice "${t}" in: ${text()}`);
    return c;
  };
  const where = (w: string): HTMLElement => root.querySelector<HTMLElement>(`.bp-where[data-where="${w}"]`)!;
  const ground = (id: string): HTMLElement => root.querySelector<HTMLElement>(`[data-building="${id}"] .bp-ground`)!;
  const tab = (s: string): HTMLElement | null => root.querySelector<HTMLElement>(`.bp-btab[data-section="${s}"]`);
  return { root, ui, acts, text, choice, where, ground, tab, set: (m: PaperModel) => (model = m), model: () => model };
}

async function frame(ui: { update(): void }, n = 1): Promise<void> {
  for (let i = 0; i < n; i++) {
    await new Promise((r) => setTimeout(r, 0));
    ui.update();
  }
}

const key = (k: string, extra: KeyboardEventInit = {}): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k === 'j' ? 'KeyJ' : k, bubbles: true, ...extra }));
};

/** No native browser control anywhere a player sees: every control is the paper's own. */
function noNativeControls(root: HTMLElement): void {
  expect(root.querySelectorAll('button, select, textarea, a[href], input:not(.bp-name-input)')).toHaveLength(0);
}

describe('step 6 on the paper pages, mounted', () => {
  let mounted: ReturnType<typeof mount>[] = [];
  const open = (m: PaperModel): ReturnType<typeof mount> => {
    const x = mount(m);
    mounted.push(x);
    return x;
  };

  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    for (const x of mounted) x.ui.dispose();
    mounted = [];
    document.body.replaceChildren();
  });

  describe('where today', () => {
    it('lists every place, yard first and preselected, the office last, with the night’s news', async () => {
      const p = open(S.whereMorning());
      await frame(p.ui);
      expect(p.ui.view().view).toBe('morning');
      const rows = Array.from(p.root.querySelectorAll<HTMLElement>('.bp-where')).map((r) => r.dataset.where);
      expect(rows).toEqual(['yard', 'meadow', 'pond', 'office']);
      expect(p.where('yard').querySelector('.bp-choice')!.classList.contains('is-pre')).toBe(true);
      expect(p.where('pond').classList.contains('is-closed')).toBe(true);
      const t = p.text();
      expect(t).toContain('Where today?');
      expect(t).toContain('Still going up: two days left');
      expect(t).toContain('Puts a day into the pond, and about $790');
      expect(t).toContain('The sanctuary brought in $1,060 overnight.');
      expect(t).toContain('Perchance: won two, lost one. Up $85.');
      expect(t).toContain('The meadow is finished.');
      expect(t).not.toContain('Out to the yard');
      noNativeControls(p.root);
    });

    it('goes to the meadow when I click it', async () => {
      const p = open(S.whereMorning());
      await frame(p.ui);
      p.choice('The meadow').click();
      expect(p.acts).toEqual([{ kind: 'startDay', where: 'meadow' }]);
    });

    it('a click anywhere on an open row takes it', async () => {
      const p = open(S.whereMorning());
      await frame(p.ui);
      p.where('yard').querySelector<HTMLElement>('.bp-where-note')!.click();
      expect(p.acts).toEqual([{ kind: 'startDay', where: 'yard' }]);
    });

    it('spends the day at the office when I click it', async () => {
      const p = open(S.whereMorning());
      await frame(p.ui);
      p.choice('The office').click();
      expect(p.acts).toEqual([{ kind: 'officeDay' }]);
    });

    it('can’t go somewhere still being built', async () => {
      const p = open(S.whereMorning());
      await frame(p.ui);
      const pond = p.where('pond');
      expect(pond.querySelector('.bp-choice')!.getAttribute('aria-disabled')).toBe('true');
      pond.querySelector<HTMLElement>('.bp-choice')!.click();
      pond.click();
      expect(p.acts).toEqual([]);
    });

    it('Enter with nothing chosen goes to the yard', async () => {
      const p = open(S.whereMorning());
      await frame(p.ui);
      key('Enter');
      expect(p.acts).toEqual([{ kind: 'startDay', where: 'yard' }]);
    });

    it('takes the focused place on Enter, moving with Tab and the arrows', async () => {
      const p = open(S.whereMorning());
      await frame(p.ui);
      const meadow = p.where('meadow').querySelector<HTMLElement>('.bp-choice')!;
      const office = p.where('office').querySelector<HTMLElement>('.bp-choice')!;
      // Tab until the meadow has focus
      for (let i = 0; i < 12 && document.activeElement !== meadow; i++) key('Tab');
      expect(document.activeElement).toBe(meadow);
      // down past the closed pond to the office
      key('ArrowDown');
      expect(document.activeElement).toBe(office);
      key('Enter');
      expect(p.acts).toEqual([{ kind: 'officeDay' }]);
    });

    it('works as before with only the yard to go to', async () => {
      const m = S.whereMorning();
      const yardOnly = { ...m, morning: { ...m.morning!, where: m.morning!.where!.filter((w) => w.where === 'yard') } };
      const p = open(yardOnly);
      await frame(p.ui);
      expect(p.root.querySelector('.bp-where')).toBeNull();
      p.choice('Out to the yard').click();
      expect(p.acts).toEqual([{ kind: 'startDay' }]);
    });
  });

  describe('the sanctuary', () => {
    it('opens from the morning’s link and shows the map, the reach, the crew and every building', async () => {
      const p = open(S.whereMorning());
      await frame(p.ui);
      p.choice('the sanctuary plans').click();
      await frame(p.ui);
      expect(p.ui.view().view).toBe('sanctuary');
      const t = p.text();
      expect(t).toContain('The sanctuary');
      expect(t).toContain('Bird people within reach');
      expect(t).toContain('31,900 of 36,000');
      expect(t).toContain('The crew is on the pond and reeds: two days left.');
      for (const b of S.SANCTUARY.free().buildings) expect(t).toContain(b.name);
      expect(p.root.querySelector('.bp-map svg')).toBeTruthy();
      expect(p.root.querySelectorAll('.bp-bldg')).toHaveLength(8);
      noNativeControls(p.root);
    });

    it('opens from the journal’s tab and from openSanctuary(), and goes back to the birds', async () => {
      const p = open(S.sanctuary());
      await frame(p.ui);
      expect(p.ui.view().view).toBe('none');
      p.ui.openJournal();
      await frame(p.ui);
      expect(p.ui.view().view).toBe('journal');
      p.tab('sanctuary')!.click();
      await frame(p.ui);
      expect(p.ui.view().view).toBe('sanctuary');
      expect(p.tab('sanctuary')!.classList.contains('is-on')).toBe(true);
      p.tab('birds')!.click();
      await frame(p.ui);
      expect(p.ui.view().view).toBe('journal');
      p.ui.closeJournal();
      await frame(p.ui);
      expect(p.ui.view().view).toBe('none');
      p.ui.openSanctuary();
      await frame(p.ui);
      expect(p.ui.view().view).toBe('sanctuary');
      expect(p.ui.blocking()).toBe(true);
      key('Escape');
      await frame(p.ui);
      expect(p.ui.view().view).toBe('none');
      expect(p.acts).toEqual([]);
    });

    it('has no tabs or sanctuary before there is one', async () => {
      const p = open(S.laterMorning());
      await frame(p.ui);
      expect(p.root.querySelector('.bp-btab')).toBeNull();
      p.ui.openSanctuary();
      await frame(p.ui);
      expect(p.ui.view().view).toBe('morning');
    });

    it('breaks ground only after the confirm, and says what it costs', async () => {
      const p = open(S.sanctuary());
      await frame(p.ui);
      p.ui.openSanctuary();
      await frame(p.ui);
      expect(p.ground('hall').textContent).toContain('Break ground for $22,000');
      p.ground('hall').click();
      await frame(p.ui);
      expect(p.acts).toEqual([]);
      expect(p.ui.view().confirm).toBe('hall');
      expect(p.text()).toContain('Spend $22,000? That leaves $18,210.');
      p.choice('Yes, break ground').click();
      expect(p.acts).toEqual([{ kind: 'build', id: 'hall' }]);
      await frame(p.ui);
      expect(p.ui.view().confirm).toBeNull();
      expect(p.root.querySelector('[data-building="hall"]')!.classList.contains('is-building')).toBe(true);
      expect(p.text()).toContain('The crew is on the Hall of Birds: three days left.');
    });

    it('confirms with Enter on the focused "Yes"', async () => {
      const p = open(S.sanctuary());
      await frame(p.ui);
      p.ui.openSanctuary();
      await frame(p.ui);
      p.ground('pond').click();
      await frame(p.ui);
      expect(document.activeElement?.textContent?.trim()).toContain('Yes, break ground');
      key('Enter');
      expect(p.acts).toEqual([{ kind: 'build', id: 'pond' }]);
    });

    it('"Not now" and Escape put the question away without building', async () => {
      const p = open(S.sanctuary());
      await frame(p.ui);
      p.ui.openSanctuary();
      await frame(p.ui);
      p.ground('hall').click();
      await frame(p.ui);
      p.choice('Not now').click();
      await frame(p.ui);
      expect(p.ui.view().confirm).toBeNull();
      p.ground('hall').click();
      await frame(p.ui);
      key('Escape');
      await frame(p.ui);
      expect(p.ui.view()).toMatchObject({ view: 'sanctuary', confirm: null });
      expect(p.acts).toEqual([]);
    });

    it('won’t break ground on a locked or unaffordable building', async () => {
      const p = open(S.sanctuary());
      await frame(p.ui);
      p.ui.openSanctuary();
      await frame(p.ui);
      // the gift shop needs the hall: no Break ground at all, just why
      expect(p.root.querySelector('[data-building="shop"] .bp-ground')).toBeNull();
      expect(p.root.querySelector('[data-building="shop"]')!.textContent).toContain('Needs the Hall of Birds.');
      // the woods cost more than there is: the control is there, crossed out, and says how short
      const woods = p.ground('woods');
      expect(woods.getAttribute('aria-disabled')).toBe('true');
      expect(p.root.querySelector('[data-building="woods"]')!.textContent).toContain('$14,790 short.');
      woods.click();
      await frame(p.ui);
      expect(p.ui.view().confirm).toBeNull();
      expect(p.acts).toEqual([]);
    });

    it('won’t start a second building while the crew is busy', async () => {
      const p = open(S.sanctuaryBusy());
      await frame(p.ui);
      p.ui.openSanctuary();
      await frame(p.ui);
      const hall = p.ground('hall');
      expect(hall.getAttribute('aria-disabled')).toBe('true');
      hall.click();
      await frame(p.ui);
      expect(p.ui.view().confirm).toBeNull();
      expect(p.acts).toEqual([]);
      expect(p.root.querySelector('[data-building="pond"]')!.textContent).toContain('Going up: two days left.');
    });

    it('drops a confirm the sim no longer allows', async () => {
      const p = open(S.sanctuary());
      await frame(p.ui);
      p.ui.openSanctuary();
      await frame(p.ui);
      p.ground('hall').click();
      await frame(p.ui);
      // meanwhile the money went elsewhere
      const m = p.model();
      p.set({ ...m, rev: m.rev + 1, sanctuary: S.sanctuaryPage({ money: 500, followers: 26480, open: ['cam', 'meadow'] }) });
      await frame(p.ui);
      expect(p.ui.view().confirm).toBeNull();
      expect(p.root.querySelector('.bp-choice.is-spend')).toBeNull();
    });
  });

  describe('the evening and the journal', () => {
    it('says the day went to the office and what it did', async () => {
      const p = open(S.officeEvening());
      await frame(p.ui);
      const t = p.text();
      expect(t).toContain('day 24, at the office');
      expect(t).toContain('I didn’t go out to the birds today.');
      expect(t).toContain('$790 in, the build a day further on.');
      expect(t).not.toContain('Saw no birds');
      noNativeControls(p.root);
    });

    it('says where a day out was spent', async () => {
      const p = open(S.pondEvening());
      await frame(p.ui);
      expect(p.text()).toContain('at the pond');
      expect(p.text()).toContain('Four fed from my hand today');
    });

    it('shows a bird’s band and home', async () => {
      const p = open(S.journal6());
      await frame(p.ui);
      p.ui.openJournal();
      await frame(p.ui);
      p.root.querySelector<HTMLElement>('.bp-irow')!.click();
      await frame(p.ui);
      const t = p.text();
      expect(t).toContain('2851-03417');
      expect(t).toContain('Green over white');
      expect(t).toContain('Lives in the yard.');
    });
  });
});
