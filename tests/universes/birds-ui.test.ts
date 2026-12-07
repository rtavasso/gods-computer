// @vitest-environment happy-dom
// The paper pages: how a PaperModel reads as sketchbook pages (the words, in
// copy.ts), and the pages mounted in happy-dom against sample models: what
// each page shows, which action each hand-lettered choice sends, the naming
// entry, the journal, and the yard's notes. happy-dom has no layout or 2D
// canvas, so every flow lands on one page and no picture is drawn; the look
// is checked on birds.html?view=paper at 1440x900 and 390x844.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { JournalBird, MorningPage, NamingPrompt, PaperAction, PaperModel } from '../../src/birds/contract.ts';
import { mountPaper } from '../../src/birds/ui/index.ts';
import { morningSketchBird } from '../../src/birds/ui/pages.ts';
import * as S from '../../src/birds/ui/samples.ts';
import { HINTS, touchHint } from '../../src/birds/sim/words.ts';
import {
  NAME_MAX,
  birdHeading,
  birdNote,
  bondWord,
  countsLine,
  draftName,
  fedHeading,
  hintTokens,
  indexWhen,
  journalOrder,
  namingLines,
  offersLine,
  overnightLine,
  prefRows,
  sanitizeName,
  speciesShort,
  suggestions,
} from '../../src/birds/ui/copy.ts';

const bird = (id: string): JournalBird => S.JOURNAL.find((b) => b.indivId === id)!;
const morning = (o: Partial<MorningPage>): MorningPage => ({ ...S.laterMorning().morning!, ...o });
const prompt = (o: Partial<NamingPrompt> = {}): NamingPrompt => ({ ...S.evening().naming!, ...o });

describe('the words on the pages', () => {
  it('reports last night on Avian plainly, and nothing on day 1', () => {
    expect(overnightLine(morning({ overnight: null }))).toBeNull();
    expect(overnightLine(morning({}))).toBe('Overnight on Avian: 184 new followers and 1,260 likes, from three posts.');
    expect(overnightLine(morning({ overnight: { followers: 1, likes: 1, posts: 1 } }))).toBe('Overnight on Avian: 1 new follower and 1 like, from one post.');
    expect(overnightLine(morning({ overnight: { followers: 0, likes: 0, posts: 2 } }))).toBe('Overnight on Avian: not much, from two posts.');
    expect(overnightLine(morning({ overnight: { followers: 0, likes: 0, posts: 0 } }))).toBe('Posted nothing yesterday, so Avian was quiet overnight.');
  });

  it('counts offers in words', () => {
    expect(offersLine(morning({ offers: 0 }))).toBeNull();
    expect(offersLine(morning({ offers: 1 }))).toBe('An offer is waiting on Avian.');
    expect(offersLine(morning({ offers: 2 }))).toBe('Two offers are waiting on Avian.');
  });

  it('heads the evening with who fed from my hand', () => {
    const e = S.evening().evening!;
    expect(fedHeading({ ...e, fed: [] })).toBe('No one came to my hand today.');
    expect(fedHeading({ ...e, fed: e.fed.slice(0, 1) })).toBe('Fed from my hand today');
    expect(fedHeading(e)).toBe('Four fed from my hand today');
  });

  it('writes the day’s counts as a sentence', () => {
    const e = S.evening().evening!;
    expect(countsLine(e)).toBe('Saw six kinds of bird, took 14 photos, posted three.');
    expect(countsLine({ ...e, seen: 1, photos: 1, posted: 0 })).toBe('Saw one kind of bird, took one photo, posted none.');
    expect(countsLine({ ...e, seen: 0, photos: 0, posted: 0 })).toBe('Saw no birds, took no photos.');
  });

  it('asks for a name in two lines, by label or by species', () => {
    expect(namingLines(prompt(), 'the junco with the notched tail', null)).toEqual([
      'The junco with the notched tail has fed from my hand three times now.',
      'Time to give it a name?',
    ]);
    expect(namingLines(prompt({ feedings: 1 }), '', null)[0]).toBe('A dark-eyed junco has fed from my hand one time now.');
  });

  it('offers at most five distinct, clean suggestions', () => {
    expect(suggestions(prompt({ suggested: ['Pip', 'pip', '  ', '<b>Ash</b>', 'Ash', 'A', 'B', 'C', 'D'] }))).toEqual(['Pip', 'bAsh/b', 'Ash', 'A', 'B']);
  });

  it('cleans a typed name: no markup or control characters, single spaces, at most 18 characters', () => {
    expect(sanitizeName('  Little   Pip  ')).toBe('Little Pip');
    expect(sanitizeName('<img src=x onerror=alert(1)>')).toBe('img src=x onerror=');
    expect(sanitizeName('Pip\u0000\u0007\n\tJr')).toBe('Pip Jr');
    expect(sanitizeName('a'.repeat(40))).toHaveLength(NAME_MAX);
    // characters, not UTF-16 units: an emoji counts once and is never split
    expect(Array.from(sanitizeName('🐦'.repeat(30)))).toHaveLength(NAME_MAX);
    expect(sanitizeName('   ')).toBe('');
  });

  it('keeps one trailing space while typing, so a second word can follow', () => {
    expect(draftName('Little ')).toBe('Little ');
    expect(draftName('Little    ')).toBe('Little ');
    expect(draftName(' ')).toBe('');
    expect(draftName('a'.repeat(NAME_MAX) + ' ')).toBe('a'.repeat(NAME_MAX));
  });

  it('fills the preference card only with what I’ve seen', () => {
    expect(prefRows(bird('i3'))).toEqual([
      { label: 'Seed', value: 'sunflower hearts' },
      { label: 'Time of day', value: 'early, at first light' },
      { label: 'Habit', value: 'Takes one seed, flies to the lilac, comes back for another.' },
    ]);
    expect(prefRows(bird('i11')).map((r) => r.value)).toEqual([null, null, null]);
  });

  it('speaks kindly of a bird that’s away or fading', () => {
    expect(birdNote(bird('i3'))).toBeNull();
    expect(birdNote(bird('i5'))).toMatch(/^Gone for the season\. It will be back/);
    expect(birdNote(bird('i2'))).toBe('I haven’t seen Mabel in a while. Maybe tomorrow.');
    expect(birdNote(bird('i12'))).toBe('I haven’t seen this one in a while. Maybe tomorrow.');
  });

  it('names the bond in words and the index line by when I saw it', () => {
    expect(bondWord(bird('i3'))).toBe('feeds from my hand');
    expect(bondWord(bird('i7'))).toBe('knows my hand');
    expect(bondWord({ ...bird('i7'), bond: 'stranger' })).toBe('not at my hand yet');
    expect(indexWhen(bird('i3'))).toBe('chickadee, seen today');
    expect(indexWhen(bird('i7'))).toBe('seen today');
    expect(indexWhen(bird('i2'))).toBe('house finch, last seen 5 days ago');
    expect(indexWhen(bird('i5'))).toBe('bluebird, away for the season');
    expect(birdHeading(bird('i7'))).toBe('The junco with the notched tail');
    expect(speciesShort('house-finch')).toBe('house finch');
  });

  it('keeps the journal’s order but puts migrating birds last', () => {
    const order = journalOrder(S.JOURNAL).map((b) => b.indivId);
    expect(order).toEqual(['i3', 'i7', 'i9', 'i2', 'i11', 'i4', 'i12', 'i5']);
  });

  it('splits a hint into words and pencilled key caps', () => {
    expect(hintTokens('Hold Space to raise the phone. Slowly.')).toEqual([
      { t: 'text', v: 'Hold ' },
      { t: 'key', v: 'Space' },
      { t: 'text', v: ' to raise the phone. Slowly.' },
    ]);
    expect(hintTokens('[W] and [Click]')).toEqual([
      { t: 'key', v: 'W' },
      { t: 'text', v: ' and ' },
      { t: 'key', v: 'Click' },
    ]);
    expect(hintTokens('No keys here')).toEqual([{ t: 'text', v: 'No keys here' }]);
  });

  it('sketches a visitor I know on the morning page, else a named friend still around', () => {
    const m = S.laterMorning();
    expect(morningSketchBird(m.morning!, m.journal)?.indivId).toBe('i7');
    expect(morningSketchBird(morning({ visitors: ['two house sparrows'] }), m.journal)?.indivId).toBe('i3');
    const away = m.journal.map((b) => (b.name ? { ...b, migrating: true } : b));
    expect(morningSketchBird(morning({ visitors: [] }), away)).toBeNull();
    expect(morningSketchBird(morning({ visitors: [] }), [])).toBeNull();
  });
});

// ------------------------------------------------------------------ mounted

const images = { photo: () => null, generated: () => null, species: () => null };

/** A stand-in sim: the model, the actions it was sent, and what each action does to the model. */
function mount(start: PaperModel) {
  let model = start;
  const acts: PaperAction[] = [];
  const root = document.createElement('div');
  document.body.appendChild(root);
  const ui = mountPaper(root, {
    paper: () => model,
    act: (a) => {
      acts.push(a);
      if (a.kind === 'startDay') model = { ...model, rev: model.rev + 1, morning: null, day: { ...model.day, phase: 'yard' } };
      if (a.kind === 'nameBird') {
        model = {
          ...model,
          rev: model.rev + 1,
          naming: null,
          journal: model.journal.map((b) => (b.indivId === a.indivId ? { ...b, name: a.name, label: a.name, bond: 'named' } : b)),
        };
      }
    },
    images,
  });
  const text = (): string => root.querySelector('.bp-spread')?.textContent ?? '';
  const choiceNamed = (t: string): HTMLElement => {
    const c = Array.from(root.querySelectorAll<HTMLElement>('.bp-choice')).find((e) => e.textContent?.trim().startsWith(t));
    if (!c) throw new Error(`no choice "${t}" in: ${text()}`);
    return c;
  };
  return {
    root,
    ui,
    acts,
    text,
    choiceNamed,
    set(m: PaperModel) {
      model = m;
    },
    model: () => model,
  };
}

/** Lets the fonts promise settle, then draws a frame. */
async function frame(ui: { update(): void }, n = 1): Promise<void> {
  for (let i = 0; i < n; i++) {
    await new Promise((r) => setTimeout(r, 0));
    ui.update();
  }
}

const key = (k: string, code = k, extra: KeyboardEventInit = {}): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, ...extra }));
};

describe('hints for a touch screen', () => {
  it('name the touch controls, never the mouse or a key', () => {
    for (const h of Object.values(HINTS)) {
      if (h.touch === null) continue;
      expect(h.touch).not.toMatch(/mouse|click|\[|\bSpace\b|\bShift\b|\bTab\b|\bW\b/i);
      expect(touchHint(h.keys)).toBe(h.touch);
    }
    expect(touchHint(HINTS.breath.keys)).toBeNull();
    expect(touchHint('A quiet morning')).toBe('A quiet morning');
  });
});

describe('the paper pages, mounted', () => {
  let mounted: ReturnType<typeof mount>[] = [];
  const open = (m: PaperModel): ReturnType<typeof mount> => {
    const x = mount(m);
    mounted.push(x);
    return x;
  };

  beforeEach(() => {
    // no page-turn animations in tests
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    for (const x of mounted) x.ui.dispose();
    mounted = [];
    document.body.replaceChildren();
  });

  it('shows the morning over the yard and blocks game input until I go out', async () => {
    const p = open(S.laterMorning());
    await frame(p.ui);
    expect(p.ui.view().view).toBe('morning');
    expect(p.ui.blocking()).toBe(true);
    const t = p.text();
    expect(t).toContain('Day 6');
    expect(t).toContain('Thought about Pip before I thought about anything else.');
    expect(t).toContain('Lexapro with coffee.');
    expect(t).toContain('Overnight on Avian: 184 new followers and 1,260 likes, from three posts.');
    expect(t).toContain('Two offers are waiting on Avian.');
    expect(t).toContain('Two house sparrows');
    p.choiceNamed('Out to the yard').click();
    expect(p.acts).toEqual([{ kind: 'startDay' }]);
    await frame(p.ui, 2);
    expect(p.ui.view().view).toBe('none');
  });

  it('goes out to the yard on Enter, the page’s main choice', async () => {
    const p = open(S.firstMorning());
    await frame(p.ui);
    expect(p.text()).not.toContain('Overnight');
    key('Enter');
    expect(p.acts).toEqual([{ kind: 'startDay' }]);
  });

  it('lists who fed from my hand in the evening, with firsts and the counts', async () => {
    const p = open(S.evening());
    await frame(p.ui);
    expect(p.ui.view().view).toBe('evening');
    const t = p.text();
    expect(t).toContain('Four fed from my hand today');
    expect(t).toContain('The paler titmouse');
    expect(t).toContain('first time');
    expect(t).toContain('Saw six kinds of bird, took 14 photos, posted three.');
    expect(t).toContain('Time to give it a name?');
    p.choiceNamed('Go to sleep').click();
    expect(p.acts).toEqual([{ kind: 'sleep' }]);
  });

  it('puts off the name with "Not yet"', async () => {
    const p = open(S.evening());
    await frame(p.ui);
    p.choiceNamed('Not yet').click();
    expect(p.acts).toEqual([{ kind: 'laterName', indivId: 'i7' }]);
  });

  it('takes a typed name, cleaned, and writes it in', async () => {
    const p = open(S.evening());
    await frame(p.ui);
    p.choiceNamed('Give it a name').click();
    await frame(p.ui);
    expect(p.ui.view().view).toBe('naming');
    const input = p.root.querySelector<HTMLInputElement>('.bp-name-input')!;
    expect(input).toBeTruthy();
    // the field is the bespoke one: the native input is there for typing only, never seen
    expect(input.closest('.bp-name-line')).toBeTruthy();
    input.value = '  <b>Little   Pip</b> ';
    input.dispatchEvent(new Event('input'));
    expect(p.root.querySelector('.bp-name-line b')).toBeNull();
    // while typing, one trailing space stays so a next word can follow; the name sent is trimmed
    expect(p.root.querySelector('.bp-name-text')?.textContent).toBe('bLittle Pip/b ');
    input.focus();
    key('Enter');
    expect(p.acts).toEqual([{ kind: 'nameBird', indivId: 'i7', name: 'bLittle Pip/b' }]);
    await frame(p.ui);
    expect(p.ui.view().view).toBe('named');
    expect(p.text()).toContain('bLittle Pip/b');
  });

  it('names a bird with a suggestion and the main choice', async () => {
    const p = open(S.evening());
    await frame(p.ui);
    p.choiceNamed('Give it a name').click();
    await frame(p.ui);
    p.choiceNamed('Pepper').click();
    expect(p.root.querySelector<HTMLInputElement>('.bp-name-input')!.value).toBe('Pepper');
    p.choiceNamed('That’s its name').click();
    expect(p.acts).toEqual([{ kind: 'nameBird', indivId: 'i7', name: 'Pepper' }]);
  });

  it('won’t take an empty name, and Escape goes back to the evening', async () => {
    const p = open(S.evening());
    await frame(p.ui);
    p.choiceNamed('Give it a name').click();
    await frame(p.ui);
    const input = p.root.querySelector<HTMLInputElement>('.bp-name-input')!;
    input.value = '   ';
    input.dispatchEvent(new Event('input'));
    input.focus();
    key('Enter');
    expect(p.acts).toEqual([]);
    key('Escape');
    await frame(p.ui);
    expect(p.ui.view().view).toBe('evening');
  });

  it('keeps the yard clear but for the journal tab and the first days’ hints', async () => {
    const p = open(S.yardHints());
    await frame(p.ui);
    expect(p.ui.view().view).toBe('none');
    expect(p.ui.blocking()).toBe(false);
    const tab = p.root.querySelector('.bp-tab')!;
    expect(tab.classList.contains('is-hidden')).toBe(false);
    const hints = Array.from(p.root.querySelectorAll('.bp-hint'));
    expect(hints.map((h) => h.textContent)).toEqual(['Move the mouse against the drift to keep your hand still', 'Hold Space to raise the phone. Slowly.']);
    expect(hints[1]!.querySelector('.bp-key')?.textContent).toBe('Space');
  });

  it('words the hints for a touch screen when the game says the input is touch', async () => {
    document.body.dataset.input = 'touch';
    try {
      const p = open({ ...S.yardHints(), hints: [HINTS.steer.keys, HINTS.raise.keys] });
      await frame(p.ui);
      const hints = Array.from(p.root.querySelectorAll('.bp-hint')).map((h) => h.textContent);
      expect(hints).toEqual([HINTS.steer.touch, HINTS.raise.touch]);
      expect(p.root.querySelectorAll('.bp-hint .bp-key')).toHaveLength(0);
      // no breath key on touch: that hint isn't shown
      const q = open({ ...S.yardHints(), hints: [HINTS.breath.keys] });
      await frame(q.ui);
      expect(q.root.querySelectorAll('.bp-hint')).toHaveLength(0);
    } finally {
      delete document.body.dataset.input;
    }
    const m = open({ ...S.yardHints(), hints: [HINTS.steer.keys] });
    await frame(m.ui);
    expect(Array.from(m.root.querySelectorAll('.bp-hint')).map((h) => h.textContent)).toEqual([HINTS.steer.keys]);
  });

  it('hides the tab and hints while a page is up', async () => {
    const p = open({ ...S.laterMorning(), hints: ['Hold Space to raise the phone. Slowly.'] });
    await frame(p.ui);
    expect(p.root.querySelector('.bp-tab')!.classList.contains('is-hidden')).toBe(true);
    expect(p.root.querySelectorAll('.bp-hint')).toHaveLength(0);
  });

  it('opens the journal from the yard with J or the tab, and closes it with Escape', async () => {
    const p = open(S.journal());
    await frame(p.ui);
    key('j', 'KeyJ');
    await frame(p.ui);
    expect(p.ui.view().view).toBe('journal');
    expect(p.ui.blocking()).toBe(true);
    expect(p.text()).toContain('Birds I know');
    key('Escape');
    await frame(p.ui, 2);
    expect(p.ui.view().view).toBe('none');
    (p.root.querySelector('.bp-tab') as HTMLElement).click();
    await frame(p.ui);
    expect(p.ui.view().view).toBe('journal');
  });

  it('gives each bird its page: name or label, marks, card, last seen and trust in words', async () => {
    const p = open(S.journal());
    await frame(p.ui);
    p.ui.openJournal();
    await frame(p.ui);
    const rows = Array.from(p.root.querySelectorAll<HTMLElement>('.bp-irow'));
    expect(rows).toHaveLength(S.JOURNAL.length);
    expect(rows.at(-1)!.textContent).toContain('Juniper');
    const junco = rows.find((r) => r.textContent?.includes('notched tail'))!;
    junco.click();
    await frame(p.ui);
    const t = p.text();
    expect(t).toContain('The junco with the notched tail');
    expect(t).toContain('A notch in the tail');
    expect(t).toContain('knows my hand');
    expect(t).toContain('Millet');
    expect(t).toContain('not yet known');
    expect(t).toContain('Last seen today. Circles once, then comes down.');
    // the bird is ready for a name: its page offers one
    p.choiceNamed('Give it a name').click();
    await frame(p.ui);
    expect(p.ui.view().view).toBe('naming');
  });

  it('shows a migrating bird kindly, not as lost', async () => {
    const p = open(S.journal());
    await frame(p.ui);
    p.ui.openJournal();
    await frame(p.ui);
    Array.from(p.root.querySelectorAll<HTMLElement>('.bp-irow')).find((r) => r.textContent?.includes('Juniper'))!.click();
    await frame(p.ui);
    expect(p.text()).toContain('Gone for the season. It will be back');
    expect(p.text()).toContain('away for the season');
  });

  it('starts an empty journal with a page waiting for the first bird', async () => {
    const p = open(S.emptyJournal());
    await frame(p.ui);
    p.ui.openJournal();
    await frame(p.ui);
    expect(p.text()).toContain('No one yet.');
  });

  it('notes in the yard when a bird is ready for a name', async () => {
    const p = open(S.yardNaming());
    await frame(p.ui);
    const note = p.root.querySelector('.bp-yardnote')!;
    expect(note.classList.contains('is-out')).toBe(false);
    expect(note.textContent).toContain('The junco with the notched tail is ready for a name.');
    p.choiceNamed('name it').click();
    await frame(p.ui);
    expect(p.ui.view().view).toBe('naming');
  });

  it('lets the name wait: "later" puts the note away for today', async () => {
    const p = open(S.yardNaming());
    await frame(p.ui);
    p.choiceNamed('later').click();
    await frame(p.ui);
    expect(p.root.querySelector('.bp-yardnote')!.classList.contains('is-out')).toBe(true);
    expect(p.acts).toEqual([]);
  });

  it('says when the light is going, and goes inside on the note', async () => {
    const p = open(S.yardDusk());
    await frame(p.ui);
    expect(p.root.querySelector('.bp-yardnote')!.textContent).toContain('The light’s going.');
    p.choiceNamed('go inside').click();
    expect(p.acts).toEqual([{ kind: 'goInside' }]);
  });

  it('answers the model changing under it: a new morning replaces the evening', async () => {
    const p = open(S.evening());
    await frame(p.ui);
    p.set({ ...S.laterMorning(), rev: 9 });
    await frame(p.ui);
    expect(p.ui.view().view).toBe('morning');
    expect(p.text()).toContain('Day 6');
  });

  it('stops listening once disposed', async () => {
    const p = open(S.yardHints());
    await frame(p.ui);
    p.ui.dispose();
    key('j', 'KeyJ');
    expect(p.root.querySelector('.bp-root')).toBeNull();
    mounted = mounted.filter((x) => x !== p);
  });
});
