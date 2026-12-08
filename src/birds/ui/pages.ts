// The pages themselves: morning, evening, naming and the journal, built from
// the model as sections that the book flows into pages.
import type { EveningPage, JournalBird, MorningPage, NamingPrompt, PaperModel, PlaceId, WhereChoice } from '../contract.ts';
import { Book } from './book.ts';
import {
  betsLine, birdHeading, birdNote, bondWord, capital, indexWhen, speciesShort, countsLine, eveningFedHeading, homeLine, incomeLine, inSentence,
  morningTitle, namingLines, officeLine, offersLine, overnightLine, parseBand, placeWords, prefRows, speciesLatin, speciesName, suggestions, NAME_MAX,
} from './copy.ts';
import { choice, dashSvg, el, featherSvg, feederSvg, markLater, ringSvg, scrap, starSvg, tape, tilt, turnLink, wash } from './dom.ts';
import type { Pictures } from './portrait.ts';
import { bandSvg, placeGlyph } from './sketches.ts';
import { RED, WASH } from './style.ts';

export interface PageCtx {
  book: Book;
  pics: Pictures;
  model: PaperModel;
}

function section(cls = '', brk?: 'wide' | 'always'): HTMLElement {
  const s = el('div', `bp-section${cls ? ` ${cls}` : ''}`);
  if (brk) s.dataset.break = brk;
  return s;
}

function heading(text: string, key: string, color: string, sub?: string): HTMLElement {
  const s = section();
  const h = el('div', 'bp-h1');
  h.appendChild(wash(color, key, 'calc(var(--s) * -10px) calc(var(--s) * -26px) calc(var(--s) * -6px) calc(var(--s) * -18px)'));
  h.append(document.createTextNode(text));
  markLater(h, 'heading', key);
  s.appendChild(h);
  if (sub) s.appendChild(el('div', 'bp-sub', sub));
  return s;
}

function lines(texts: string[], key: string): HTMLElement[] {
  return texts.map((t, i) => {
    const s = section();
    s.appendChild(tilt(el('p', 'bp-line', t), `${key}:${i}`, 0.45));
    return s;
  });
}

function spacer(): HTMLElement {
  return el('div', 'bp-spacer');
}

/** A pressed feather, if there's room for it (dropped by the flow otherwise). */
function featherSection(key: string, h: number): HTMLElement {
  const s = section();
  s.dataset.optional = '1';
  s.style.height = `calc(var(--s) * ${h}px)`;
  const d = el('div', 'bp-doodle');
  d.style.cssText = `left:30%;top:0;width:calc(var(--s) * ${h * 0.42}px);height:100%;transform:rotate(${key.length % 2 ? 28 : -24}deg)`;
  d.appendChild(featherSvg(key, 60, 200));
  s.appendChild(d);
  return s;
}

/** A pressed feather that fills whatever room a page has left, and isn't drawn when there's little. */
export function roomFeather(key: string): HTMLElement {
  const s = section('bp-room');
  const d = el('div', 'bp-doodle');
  d.style.transform = `translateX(-50%) rotate(${key.length % 2 ? 24 : -20}deg)`;
  d.appendChild(featherSvg(`${key}-room`, 60, 200));
  s.appendChild(d);
  return s;
}

// ------------------------------------------------------------------ morning

/** The bird a morning page might sketch: one of the visitors I know, or a named friend still around. */
export function morningSketchBird(m: MorningPage, journal: JournalBird[]): JournalBird | null {
  const norm = (t: string): string => t.trim().toLowerCase();
  for (const v of m.visitors) {
    const b = journal.find((j) => norm(j.label) === norm(v) || (j.name !== null && norm(j.name) === norm(v)));
    if (b) return b;
  }
  return journal.find((j) => j.name !== null && !j.migrating && !j.fading) ?? null;
}

function sketchSection(ctx: PageCtx, b: JournalBird, key: string): HTMLElement {
  const s = section();
  s.dataset.optional = '1';
  const fig = el('div', 'bp-sketch');
  tilt(fig, `${key}-sk`, 2.5);
  fig.appendChild(ctx.pics.bird(null, b.speciesId));
  const cap = el('div', 'bp-sketch-cap', `${b.name ?? `the ${speciesShort(b.speciesId)}`}, from memory`);
  fig.appendChild(cap);
  s.appendChild(fig);
  return s;
}

function feederSection(key: string, big: boolean, caption = 'the feeder, full'): HTMLElement {
  const s = section();
  s.dataset.optional = '1';
  const fig = el('div', `bp-sketch is-feeder${big ? ' is-big' : ''}`);
  tilt(fig, `${key}-fd`, 2);
  fig.appendChild(feederSvg(key));
  fig.appendChild(el('div', 'bp-sketch-cap', caption));
  s.appendChild(fig);
  return s;
}

export interface MorningActions {
  /** Out for the day: a place (sent as startDay with it), or undefined for the plain 'Out to the yard'. */
  out(where?: PlaceId): void;
  /** A day at the office instead. */
  office(): void;
  /** Open the sanctuary spread (absent when the model has no sanctuary). */
  sanctuary: (() => void) | null;
}

/** The morning's choices of where to go, in the page's order: the yard first, the habitats, the office last. */
export function whereOrder(choices: WhereChoice[]): WhereChoice[] {
  const rank = (c: WhereChoice): number => (c.where === 'yard' ? 0 : c.where === 'office' ? 2 : 1);
  return choices.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map((x) => x.c);
}

/** 'Where today?': one drawn choice per place, the first open one (the yard) preselected; closed ones greyed with why. */
function whereSection(choices: WhereChoice[], key: string, on: MorningActions): HTMLElement {
  const s = section('bp-where-sec');
  s.dataset.primary = '1';
  s.appendChild(el('div', 'bp-h2', 'Where today?'));
  const list = el('div', 'bp-wheres');
  const ordered = whereOrder(choices);
  const pre = ordered.find((c) => c.open) ?? null;
  for (const c of ordered) {
    const row = el('div', `bp-where${c.open ? '' : ' is-closed'}${c.where === 'office' ? ' is-office' : ''}`);
    row.dataset.where = c.where;
    row.appendChild(placeGlyph(c.where, key));
    const t = el('div', 'bp-where-text');
    const go = (): void => (c.where === 'office' ? on.office() : on.out(c.where));
    const ch = choice(c.label, go, { key: `${key}-where-${c.where}`, disabled: !c.open, label: c.open ? `${c.label}: ${c.note}` : `${c.label}, closed: ${c.note}` });
    ch.dataset.key = `${key}-where-${c.where}`;
    if (c === pre) ch.classList.add('is-pre');
    t.appendChild(ch);
    if (c.note) t.appendChild(el('div', 'bp-where-note', c.note));
    row.appendChild(t);
    if (c.open) {
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        go();
      });
    }
    list.appendChild(row);
  }
  s.appendChild(list);
  return s;
}

/** A quiet way from the morning page to the sanctuary spread. */
function sanctuaryLink(key: string, open: () => void): HTMLElement {
  const s = section('bp-sanct-link');
  const c = choice('the sanctuary plans', open, { quiet: true, arrow: true, key: `${key}-sanct` });
  c.dataset.key = `${key}-sanct`;
  s.appendChild(c);
  return s;
}

export function morningSections(ctx: PageCtx, m: MorningPage, on: MorningActions): HTMLElement[] {
  const key = `morning-${m.day}`;
  const out: HTMLElement[] = [];
  const head = heading(morningTitle(m), key, WASH.ochre);
  const ring = el('div', 'bp-doodle');
  ring.style.cssText = 'right:calc(var(--s) * -6px);top:calc(var(--s) * -44px);width:calc(var(--s) * 150px);height:calc(var(--s) * 150px);z-index:-1';
  ring.appendChild(ringSvg(key, 150));
  head.appendChild(ring);
  out.push(head);
  out.push(...lines(m.lines, key));
  const medsLine = (only: 'wide' | 'narrow'): HTMLElement => {
    const sec = section();
    sec.dataset.only = only;
    const md = el('div', 'bp-meds');
    md.append(dashSvg(`${key}-meds`), document.createTextNode(m.meds));
    sec.appendChild(md);
    return sec;
  };
  const night = overnightLine(m);
  const offers = offersLine(m);
  const income = incomeLine(m);
  const bets = betsLine(m);
  const opened = (m.opened ?? []).filter((t) => t.trim());
  const where = (m.where ?? []).length > 1 ? m.where! : null;
  // the drawing goes where there's room: under the lines, or alone on the facing page on a quiet morning
  const quiet = !night && !offers && !income && !bets && !opened.length && m.visitors.length === 0 && !where;
  const sk = morningSketchBird(m, ctx.model.journal);
  const drawing = sk ? sketchSection(ctx, sk, key) : feederSection(key, quiet);
  // the meds line follows the lines on one page, and sits at the foot of the left page on a spread
  out.push(medsLine('narrow'));
  if (!quiet) out.push(drawing);
  const foot = spacer();
  foot.dataset.only = 'wide';
  out.push(foot, medsLine('wide'));

  const right: HTMLElement[] = [];
  // a building that finished overnight is the morning's news
  opened.forEach((t, i) => {
    const s = section();
    const p = el('p', 'bp-line bp-opened');
    p.append(starSvg(`${key}-op${i}`, RED, 18), document.createTextNode(` ${t}`));
    s.appendChild(tilt(p, `${key}-op${i}`, 0.5));
    right.push(s);
  });
  if (night || offers || income || bets) {
    const s = section();
    const c = scrap(`${key}-night`, true);
    c.appendChild(tape(`${key}-night`));
    if (night) c.appendChild(el('div', '', night));
    if (offers) c.appendChild(el('div', 'bp-small', offers));
    if (income) c.appendChild(el('div', night ? 'bp-small bp-scrap-gap' : '', income));
    if (bets) c.appendChild(el('div', 'bp-small', bets));
    s.appendChild(c);
    right.push(s);
  }
  if (m.visitors.length) {
    const s = section();
    s.appendChild(el('div', 'bp-h2', 'While I was away'));
    const list = el('div', 'bp-list');
    m.visitors.forEach((v, i) => {
      const li = el('div', 'bp-li');
      li.append(dashSvg(`${key}-v${i}`), document.createTextNode(capital(v)));
      list.appendChild(li);
    });
    s.appendChild(list);
    right.push(s);
  }
  // a quiet morning gets the drawing here; otherwise a pressed feather in whatever room is left
  if (quiet) right.push(spacer(), drawing, spacer());
  else right.push(roomFeather(key));
  if (on.sanctuary) right.push(sanctuaryLink(key, on.sanctuary));
  if (where) {
    right.push(whereSection(where, key, on));
  } else {
    const go = section();
    go.appendChild(choice('Out to the yard', () => on.out(), { primary: true, arrow: true, key: `${key}-out` }));
    go.dataset.primary = '1';
    right.push(go);
  }
  right[0]!.dataset.break = 'wide';
  return [...out, ...right];
}

// ------------------------------------------------------------------ evening

export function eveningSections(
  ctx: PageCtx,
  e: EveningPage,
  naming: NamingPrompt | null,
  on: { sleep(): void; name(id: string): void; later(id: string): void },
): HTMLElement[] {
  const key = `evening-${e.day}`;
  const out: HTMLElement[] = [];
  const office = e.where === 'office';
  out.push(heading('Evening', key, WASH.blue, e.where ? `day ${e.day}, ${placeWords(e.where)}` : `day ${e.day}`));
  const fh = section();
  fh.appendChild(el('div', 'bp-h2', eveningFedHeading(e)));
  out.push(fh);
  // on a spread: prints of each bird, two to a row; on one page: a compact list
  for (let i = 0; i < e.fed.length; i += 2) {
    const s = section();
    s.dataset.only = 'wide';
    const row = el('div', 'bp-snaps');
    for (const [k, f] of e.fed.slice(i, i + 2).entries()) row.appendChild(fedSnap(ctx, f, `${key}-s${i + k}`));
    s.appendChild(row);
    out.push(s);
  }
  e.fed.forEach((f, i) => {
    const s = section();
    s.dataset.only = 'narrow';
    const row = el('div', 'bp-fed');
    row.appendChild(ctx.pics.bird(null, f.speciesId));
    const t = el('div', '');
    t.append(document.createTextNode(capital(f.label)));
    if (f.firstTime) {
      const ft = el('span', 'bp-first');
      ft.append(document.createTextNode('  '), starSvg(`${key}-f${i}`, RED, 16), document.createTextNode(' first time'));
      t.appendChild(ft);
    }
    row.appendChild(t);
    s.appendChild(row);
    out.push(s);
  });
  if (office && e.office) {
    // what the day at the office did: the sim's lines, and the money and the build in one line
    const s = section();
    const c = scrap(`${key}-office`, true);
    c.appendChild(tape(`${key}-office`));
    for (const t of e.office.lines) c.appendChild(el('div', '', t));
    c.appendChild(el('div', 'bp-small bp-scrap-gap', officeLine(e.office)));
    s.appendChild(c);
    out.push(s);
  } else if (!office || e.fed.length || e.photos) {
    const counts = section();
    counts.style.marginBottom = 'calc(var(--s) * 12px)';
    counts.appendChild(tilt(el('p', 'bp-line bp-small', countsLine(e)), `${key}-c`, 0.3));
    out.push(counts);
  }

  // a quiet evening (nobody at my hand, nothing to name): the lines stay on the left, the feeder on the facing page
  const quiet = e.fed.length === 0 && !naming;
  const right: HTMLElement[] = [];
  if (quiet) out.push(...lines(e.lines, key));
  else right.push(...lines(e.lines, key));
  if (naming) {
    const s = section();
    s.appendChild(namingCard(ctx, naming, on));
    right.push(s);
  }
  // the feeder at dusk on a quiet evening; otherwise a pressed feather in whatever room is left above the way to bed
  if (quiet) right.push(spacer(), feederSection(key, true, 'the feeder, at dusk'), spacer());
  else right.push(roomFeather(key));
  const sleep = section();
  sleep.appendChild(choice('Go to sleep', on.sleep, { primary: true, arrow: true, key: `${key}-sleep` }));
  sleep.dataset.primary = '1';
  right.push(sleep);
  right[0]!.dataset.break = 'wide';
  return [...out, ...right];
}

/** One bird fed today, as a small print taped in: its photo if I have one, else a drawing. */
function fedSnap(ctx: PageCtx, f: EveningPage['fed'][number], key: string): HTMLElement {
  const b = journalEntry(ctx.model, f.indivId);
  const snap = tilt(el('div', 'bp-snap'), key, 3.2);
  snap.appendChild(tape(key, key.length % 2 ? 'tr' : 'top'));
  const pic = ctx.pics.bird(b?.photoId ?? null, f.speciesId);
  snap.appendChild(pic);
  const cap = el('div', 'bp-snap-cap', capital(f.label));
  snap.appendChild(cap);
  if (f.firstTime) {
    const ft = el('div', 'bp-first');
    ft.append(starSvg(`${key}-star`, RED, 16), document.createTextNode(' first time'));
    snap.appendChild(ft);
  }
  return snap;
}

function journalEntry(model: PaperModel, id: string): JournalBird | undefined {
  return model.journal.find((b) => b.indivId === id);
}

function namingCard(ctx: PageCtx, p: NamingPrompt, on: { name(id: string): void; later(id: string): void }): HTMLElement {
  const b = journalEntry(ctx.model, p.indivId);
  const c = scrap(`name-${p.indivId}`);
  c.appendChild(tape(`name-${p.indivId}`, 'tl'));
  const row = el('div', 'bp-row');
  row.style.alignItems = 'flex-start';
  const pic = tilt(el('div', 'bp-portrait'), `np-${p.indivId}`, 2.5);
  pic.style.width = 'calc(var(--s) * 120px)';
  pic.style.height = 'calc(var(--s) * 120px)';
  pic.style.paddingBottom = 'calc(var(--s) * 9px)';
  pic.appendChild(ctx.pics.bird(b?.photoId ?? null, p.speciesId));
  row.appendChild(pic);
  const txt = el('div', '');
  const [l1, l2] = namingLines(p, b?.label ?? '', b?.name ?? null);
  txt.appendChild(el('div', '', l1));
  txt.appendChild(el('div', 'bp-h2', l2));
  row.appendChild(txt);
  c.appendChild(row);
  const ch = el('div', 'bp-choices');
  ch.style.marginTop = 'calc(var(--s) * 8px)';
  ch.appendChild(choice('Give it a name', () => on.name(p.indivId), { key: `name-go-${p.indivId}` }));
  ch.appendChild(choice('Not yet', () => on.later(p.indivId), { quiet: true, key: `name-later-${p.indivId}` }));
  c.appendChild(ch);
  return c;
}

// ------------------------------------------------------------------ naming

export interface NamingHandles {
  input: HTMLInputElement;
  text: HTMLElement;
  line: HTMLElement;
  confirm: HTMLElement;
}

export function namingSections(
  ctx: PageCtx,
  p: NamingPrompt,
  draft: string,
  on: { input(v: string): void; pick(v: string): void; confirm(): void; cancel(): void },
): { sections: HTMLElement[]; handles: NamingHandles } {
  const b = journalEntry(ctx.model, p.indivId);
  const key = `naming-${p.indivId}`;
  const out: HTMLElement[] = [];
  const who = b?.label ? inSentence(b.label, null) : `a ${speciesName(p.speciesId).toLowerCase()}`;
  out.push(heading('A name', key, WASH.rose, who));

  const ps = section();
  const pic = tilt(el('div', 'bp-portrait'), `${key}-p`, 2);
  const wide = ctx.book.layout.wide;
  pic.style.width = wide ? 'calc(var(--s) * 300px)' : 'calc(var(--s) * 250px)';
  pic.style.height = wide ? 'calc(var(--s) * 250px)' : 'calc(var(--s) * 205px)';
  pic.style.margin = 'calc(var(--s) * 14px) auto calc(var(--s) * 18px)';
  pic.appendChild(tape(`${key}-t1`, 'tl'));
  pic.appendChild(tape(`${key}-t2`, 'tr'));
  pic.appendChild(ctx.pics.bird(b?.photoId ?? null, p.speciesId));
  pic.appendChild(el('div', 'bp-cap', speciesName(p.speciesId)));
  ps.appendChild(pic);
  out.push(ps);

  if (p.marks.length) {
    const ms = section();
    ms.appendChild(el('div', 'bp-small', 'How I know it:'));
    const list = el('div', 'bp-list');
    p.marks.forEach((m, i) => {
      const li = el('div', 'bp-li');
      li.append(dashSvg(`${key}-m${i}`), document.createTextNode(m));
      list.appendChild(li);
    });
    ms.appendChild(list);
    out.push(ms);
  }

  const fs = section('', 'wide');
  const [l1] = namingLines(p, b?.label ?? '', null);
  fs.appendChild(tilt(el('p', 'bp-line', l1), `${key}-l1`, 0.4));
  out.push(fs);

  const ns = section();
  ns.style.marginTop = 'calc(var(--s) * 26px)';
  ns.appendChild(el('div', 'bp-print', 'Name'));
  const line = el('label', 'bp-name-line');
  const text = el('span', 'bp-name-text');
  const caret = el('span', 'bp-caret');
  const input = el('input', 'bp-name-input');
  input.type = 'text';
  input.maxLength = NAME_MAX + 4;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'words');
  input.setAttribute('aria-label', 'Name');
  input.setAttribute('enterkeyhint', 'done');
  input.value = draft;
  line.append(text, caret, input);
  const rule = el('div', '');
  rule.style.cssText = 'position:absolute;left:0;right:0;bottom:calc(var(--s) * 4px);height:2px';
  rule.dataset.bpMark = 'heading';
  rule.dataset.bpKey = `${key}-rule`;
  line.appendChild(rule);
  input.addEventListener('input', () => on.input(input.value));
  input.addEventListener('focus', () => line.classList.add('is-focus'));
  input.addEventListener('blur', () => line.classList.remove('is-focus'));
  ns.appendChild(line);
  out.push(ns);

  const sug = suggestions(p);
  if (sug.length) {
    const ss = section();
    ss.appendChild(el('div', 'bp-small', 'or maybe'));
    const ch = el('div', 'bp-choices');
    sug.forEach((n) => ch.appendChild(choice(n, () => on.pick(n), { key: `${key}-s-${n}` })));
    ss.appendChild(ch);
    out.push(ss);
  }
  out.push(spacer());
  const act = section();
  const ch = el('div', 'bp-choices');
  const confirm = choice('That’s its name', on.confirm, { primary: true, key: `${key}-ok` });
  ch.appendChild(confirm);
  ch.appendChild(choice('Not yet', on.cancel, { quiet: true, key: `${key}-cancel` }));
  act.appendChild(ch);
  act.dataset.primary = '1';
  out.push(act);
  return { sections: out, handles: { input, text, line, confirm } };
}

/** The moment after naming: the name, written large. */
export function namedSections(name: string, speciesId: string, wide = true): HTMLElement[] {
  const s = section();
  // on a phone the name and the picture under it sit together in the middle of the page
  s.style.cssText = `display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;${wide ? 'flex:1 1 auto' : 'flex:0 0 auto;margin-top:auto'}`;
  const h = el('div', 'bp-h1');
  h.style.fontSize = 'calc(var(--s) * 96px)';
  h.style.alignSelf = 'center';
  h.appendChild(wash(WASH.rose, `named-${name}`, 'calc(var(--s) * -10px) calc(var(--s) * -40px) calc(var(--s) * -14px) calc(var(--s) * -30px)'));
  h.append(document.createTextNode(name));
  markLater(h, 'heading', `named-${name}`);
  s.appendChild(h);
  s.appendChild(el('div', 'bp-sub', speciesName(speciesId)));
  return [s];
}

/** The bird's picture, taped in under its new name (the right page of the named spread, or under the name on a phone). */
export function namedPhoto(ctx: PageCtx, name: string, speciesId: string, photoId: string | null): HTMLElement {
  const key = `named-${name}-photo`;
  const wide = ctx.book.layout.wide;
  const s = section();
  s.style.cssText = `display:flex;justify-content:center;align-items:center;${wide ? 'flex:1 1 auto' : 'flex:0 0 auto;margin:calc(var(--s) * 44px) 0 auto'}`;
  const pic = tilt(el('div', 'bp-portrait'), key, wide ? -2.5 : 2);
  pic.style.width = wide ? 'calc(var(--s) * 330px)' : 'calc(var(--s) * 250px)';
  pic.style.height = wide ? 'calc(var(--s) * 280px)' : 'calc(var(--s) * 210px)';
  pic.appendChild(tape(`${key}-t1`, 'tl'));
  pic.appendChild(tape(`${key}-t2`, 'tr'));
  pic.appendChild(ctx.pics.bird(photoId, speciesId));
  pic.appendChild(el('div', 'bp-cap', name));
  s.appendChild(pic);
  return s;
}

// ------------------------------------------------------------------ journal

export function journalIndexSections(
  ctx: PageCtx,
  birds: JournalBird[],
  sel: string | null,
  onPick: (id: string) => void,
): HTMLElement[] {
  const out: HTMLElement[] = [];
  out.push(heading('Birds I know', 'journal', WASH.sage));
  if (!birds.length) {
    out.push(...lines(['No one yet.', 'When a bird feeds from my hand, it goes in here.'], 'journal-empty'));
    out.push(featherSection('journal-empty', 220));
    return out;
  }
  birds.forEach((b) => {
    const s = section();
    const row = el('div', `bp-irow${b.fading ? ' is-fading' : ''}${b.indivId === sel ? ' is-on' : ''}`);
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.dataset.key = `row-${b.indivId}`;
    row.appendChild(ctx.pics.bird(null, b.speciesId));
    const t = el('div', '');
    const nm = el('div', 'bp-iname');
    nm.appendChild(el('span', '', birdHeading(b)));
    markLater(nm.firstElementChild as HTMLElement, 'row', `row-${b.indivId}`);
    t.appendChild(nm);
    t.appendChild(el('div', 'bp-iwhen', indexWhen(b)));
    row.appendChild(t);
    (row as HTMLElement & { bpActivate?: () => void }).bpActivate = () => onPick(b.indivId);
    row.addEventListener('click', (e) => {
      e.stopPropagation();
      onPick(b.indivId);
    });
    s.appendChild(row);
    out.push(s);
  });
  out.push(roomFeather('journal-index'));
  return out;
}

export function journalBirdPage(
  ctx: PageCtx,
  b: JournalBird,
  on: { name(id: string): void; prev: (() => void) | null; next: (() => void) | null; back: (() => void) | null },
): HTMLElement {
  const page = ctx.book.newPage();
  const inner = Book.inner(page);
  const key = `bird-${b.indivId}`;
  const wide = ctx.book.layout.wide;

  const top = section();
  const row = el('div', 'bp-row');
  row.style.alignItems = 'flex-start';
  const pic = tilt(el('div', 'bp-portrait'), `${key}-p`, 2.2);
  pic.style.width = wide ? 'calc(var(--s) * 210px)' : 'calc(var(--s) * 170px)';
  pic.style.height = wide ? 'calc(var(--s) * 200px)' : 'calc(var(--s) * 165px)';
  pic.appendChild(tape(`${key}-t`));
  pic.appendChild(ctx.pics.bird(b.photoId, b.speciesId));
  row.appendChild(pic);
  const names = el('div', '');
  names.style.cssText = 'flex:1 1 0;min-width:0;padding-top:calc(var(--s) * 6px)';
  const h = el('div', 'bp-h2');
  h.style.fontSize = b.name ? 'calc(var(--s) * 50px)' : 'calc(var(--s) * 32px)';
  h.appendChild(wash(b.name ? WASH.rose : WASH.grey, `${key}-h`, 'calc(var(--s) * -6px) calc(var(--s) * -16px) calc(var(--s) * -4px) calc(var(--s) * -12px)'));
  h.append(document.createTextNode(birdHeading(b)));
  names.appendChild(h);
  names.appendChild(el('div', 'bp-print', speciesName(b.speciesId)));
  const latin = el('div', 'bp-small', speciesLatin(b.speciesId));
  latin.style.fontStyle = 'italic';
  names.appendChild(latin);
  const bond = el('div', 'bp-small', bondWord(b));
  bond.style.marginTop = 'calc(var(--s) * 6px)';
  names.appendChild(bond);
  if (b.home) names.appendChild(el('div', 'bp-small bp-home', homeLine(b.home)));
  row.appendChild(names);
  top.appendChild(row);
  inner.appendChild(top);

  if (b.marks.length) {
    const ms = section();
    ms.style.marginTop = 'calc(var(--s) * 14px)';
    const list = el('div', 'bp-list');
    b.marks.forEach((m, i) => {
      const li = el('div', 'bp-li');
      li.append(dashSvg(`${key}-m${i}`), document.createTextNode(capital(m)));
      list.appendChild(li);
    });
    ms.appendChild(list);
    inner.appendChild(ms);
  }

  if (b.band) inner.appendChild(bandSection(b.band, key));

  const cs = section();
  const card = tilt(el('div', 'bp-card'), `${key}-card`, 0.8);
  const ct = el('div', 'bp-card-title');
  ct.appendChild(el('span', 'bp-print', 'Likes'));
  ct.appendChild(el('span', 'bp-print', `No. ${b.indivId.replace(/^\D+/, '')}`));
  card.appendChild(ct);
  for (const r of prefRows(b)) {
    const f = el('div', 'bp-field');
    f.appendChild(el('span', 'bp-print', r.label));
    f.appendChild(r.value === null ? el('span', 'bp-unknown', 'not yet known') : el('span', 'bp-val', capital(r.value)));
    card.appendChild(f);
  }
  cs.appendChild(card);
  inner.appendChild(cs);

  const ls = section();
  const seen = el('p', 'bp-line');
  seen.textContent = b.migrating ? `Last seen ${b.lastSeen}.` : `Last seen ${b.lastSeen}. ${capital(b.trustWord)}${/[.!?]$/.test(b.trustWord) ? '' : '.'}`;
  ls.appendChild(tilt(seen, `${key}-seen`, 0.4));
  const note = birdNote(b);
  if (note) {
    const n = el('p', 'bp-line bp-note', note);
    n.style.color = b.migrating ? '#4f6c8c' : '';
    ls.appendChild(tilt(n, `${key}-note`, 0.4));
  }
  inner.appendChild(ls);

  if (ctx.model.naming?.indivId === b.indivId) {
    const ns = section();
    ns.style.marginTop = 'calc(var(--s) * 6px)';
    ns.appendChild(choice('Give it a name', () => on.name(b.indivId), { key: `${key}-name` }));
    inner.appendChild(ns);
  }

  inner.appendChild(roomFeather(key));

  // page turns for the birds, in the bottom corners
  const back = on.back ?? on.prev;
  if (back) page.appendChild(turnLink(on.back ? 'all birds' : 'back', -1, `${key}-pv`, back));
  if (on.next) page.appendChild(turnLink('next', 1, `${key}-nx`, on.next));
  return page;
}

/** A bird's leg band, drawn with its colours, and its number in print. */
function bandSection(band: string, key: string): HTMLElement {
  const s = section();
  const row = tilt(el('div', 'bp-band'), `${key}-band`, 0.8);
  const { number, colours, text } = parseBand(band);
  row.appendChild(bandSvg(colours, key));
  const t = el('div', '');
  t.appendChild(el('div', 'bp-print', number ? `Band ${number}` : 'Band'));
  if (text) t.appendChild(el('div', 'bp-band-colours', capital(text)));
  row.appendChild(t);
  s.appendChild(row);
  return s;
}

/** The page waiting for the first bird: an empty photo corner, a blank name, a card with nothing on it yet. */
export function emptyBirdPage(ctx: PageCtx): HTMLElement {
  const page = ctx.book.newPage();
  const inner = Book.inner(page);
  const top = section();
  const row = el('div', 'bp-row');
  row.style.alignItems = 'flex-start';
  const pic = tilt(el('div', 'bp-portrait is-empty'), 'empty-p', 1.4);
  pic.style.width = 'calc(var(--s) * 210px)';
  pic.style.height = 'calc(var(--s) * 200px)';
  for (const at of ['tl', 'tr'] as const) pic.appendChild(tape(`empty-${at}`, at));
  const frame = el('div', 'bp-frame');
  frame.dataset.bpMark = 'frame';
  frame.dataset.bpKey = 'empty-frame';
  pic.appendChild(frame);
  row.appendChild(pic);
  const names = el('div', '');
  names.style.cssText = 'flex:1 1 0;min-width:0;padding-top:calc(var(--s) * 40px)';
  const blank = el('div', 'bp-blank');
  markLater(blank, 'heading', 'empty-name');
  names.appendChild(blank);
  names.appendChild(el('div', 'bp-print', 'Name'));
  row.appendChild(names);
  top.appendChild(row);
  inner.appendChild(top);
  const cs = section();
  const card = tilt(el('div', 'bp-card'), 'empty-card', 0.8);
  const ct = el('div', 'bp-card-title');
  ct.appendChild(el('span', 'bp-print', 'Likes'));
  ct.appendChild(el('span', 'bp-print', 'No. 1'));
  card.appendChild(ct);
  for (const label of ['Seed', 'Time of day', 'Habit']) {
    const f = el('div', 'bp-field');
    f.appendChild(el('span', 'bp-print', label));
    card.appendChild(f);
  }
  cs.appendChild(card);
  inner.appendChild(cs);
  const ls = section();
  ls.appendChild(tilt(el('p', 'bp-line bp-note', 'The first bird to feed from my hand gets this page.'), 'empty-line', 0.4));
  inner.appendChild(ls);
  return page;
}
