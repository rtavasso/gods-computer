// The paper pages (contract.ts PaperUi): the morning page, the evening page,
// naming a bird, the journal, and the first days' hints, drawn as a
// sketchbook over the yard. The scene calls update() every frame and stops
// game input while blocking() is true.
//
// Keys while a page is open: Enter does the focused choice (or the page's
// main one), Tab moves between choices, Escape closes the journal or backs
// out of naming, the arrow keys turn the journal's pages, J opens and closes
// the journal (in the yard too: the paper pages bind J themselves).
import type { JournalBird, NamingPrompt, PaperAction, PaperModel, PaperUi, PaperUiOptions } from '../contract.ts';
import { Book, type Turn } from './book.ts';
import { draftName, journalOrder, sanitizeName } from './copy.ts';
import { activate, decorate, el, turnLink } from './dom.ts';
import { fontsReady } from './fonts.ts';
import { Hud } from './hud.ts';
import {
  emptyBirdPage, eveningSections, journalBirdPage, journalIndexSections, morningSections, namedPhoto, namedSections, namingSections,
  type NamingHandles, type PageCtx,
} from './pages.ts';
import { Pictures } from './portrait.ts';
import { injectStyle } from './style.ts';
import { sharedDefs } from './textures.ts';

type Base = 'none' | 'morning' | 'evening';

type Overlay =
  | { kind: 'journal'; sel: string | null; page: number; showBird: boolean; from: Base }
  | { kind: 'naming'; indivId: string; from: 'evening' | 'journal' | 'yard'; draft: string; prompt: NamingPrompt }
  | { kind: 'named'; name: string; speciesId: string; photoId: string | null; until: number; back: Overlay | null };

/** What the controller is showing, for tests and the dev page. */
export interface PaperView {
  view: 'none' | 'morning' | 'evening' | 'journal' | 'naming' | 'named';
  spread: number;
  spreads: number;
}

const NAMED_MS = 1500;

export function mountPaper(root: HTMLElement, opts: PaperUiOptions): PaperUi & { view(): PaperView } {
  injectStyle();
  const host = el('div', 'bp-root');
  host.appendChild(sharedDefs());
  root.appendChild(host);
  const pics = new Pictures(opts.images);
  const vw = (): number => root.clientWidth || window.innerWidth || 1280;
  const vh = (): number => root.clientHeight || window.innerHeight || 800;
  const book = new Book(host, vw(), vh());

  let model: PaperModel = opts.paper();
  let overlay: Overlay | null = null;
  let shownKey = '';
  let shownView: PaperView['view'] = 'none';
  let spread = 0;
  let spreadCount = 1;
  let pages: HTMLElement[] = [];
  let naming: NamingHandles | null = null;
  let fonts = false;
  let closing = false;
  let disposed = false;
  let pendingTurn: Turn | null = null;
  void fontsReady().then(() => {
    fonts = true;
  });

  const act = (a: PaperAction): void => {
    opts.act(a);
    model = opts.paper();
  };

  const hud = new Hud(host, {
    openJournal: () => openJournal(),
    goInside: () => act({ kind: 'goInside' }),
    nameNow: (id) => startNaming(id, 'yard'),
  });

  // ------------------------------------------------------------ what to show

  const base = (m: PaperModel): Base => (m.morning ? 'morning' : m.evening ? 'evening' : 'none');

  function currentView(): PaperView['view'] {
    if (overlay) return overlay.kind;
    return base(model);
  }

  function birds(): JournalBird[] {
    return journalOrder(model.journal);
  }

  function openJournal(sel?: string): void {
    if (overlay?.kind === 'journal' || overlay?.kind === 'naming' || overlay?.kind === 'named') return;
    const list = birds();
    const first = sel ?? list[0]?.indivId ?? null;
    overlay = { kind: 'journal', sel: first, page: 0, showBird: !!sel, from: base(model) };
    pendingTurn = book.isOpen ? 'next' : 'open';
  }

  function closeJournal(): void {
    if (overlay?.kind !== 'journal') return;
    overlay = null;
    pendingTurn = base(model) === 'none' ? null : 'prev';
  }

  function startNaming(indivId: string, from: 'evening' | 'journal' | 'yard'): void {
    const prompt = model.naming;
    if (!prompt || prompt.indivId !== indivId) return;
    overlay = { kind: 'naming', indivId, from, draft: '', prompt };
    pendingTurn = book.isOpen ? 'next' : 'open';
  }

  function backFromNaming(): void {
    if (overlay?.kind !== 'naming') return;
    const from = overlay.from;
    overlay = from === 'journal' ? { kind: 'journal', sel: overlay.indivId, page: 0, showBird: true, from: base(model) } : null;
    pendingTurn = overlay || base(model) !== 'none' ? 'prev' : null;
  }

  function confirmName(): void {
    if (overlay?.kind !== 'naming') return;
    const name = sanitizeName(overlay.draft);
    if (!name) return;
    const o = overlay;
    act({ kind: 'nameBird', indivId: o.indivId, name });
    const back: Overlay | null = o.from === 'journal' ? { kind: 'journal', sel: o.indivId, page: 0, showBird: true, from: base(model) } : null;
    const photoId = model.journal.find((b) => b.indivId === o.indivId)?.photoId ?? null;
    overlay = { kind: 'named', name, speciesId: o.prompt.speciesId, photoId, until: now() + NAMED_MS, back };
    pendingTurn = 'fade';
  }

  function now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  // ------------------------------------------------------------ building pages

  function ctx(): PageCtx {
    return { book, pics, model };
  }

  function keyFor(): string {
    const l = book.layout;
    const lay = `${l.wide ? 'w' : 'n'}${Math.round(l.pageW)}x${Math.round(l.pageH)}`;
    const v = currentView();
    if (v === 'morning') return `${lay}|m|${JSON.stringify(model.morning)}`;
    if (v === 'evening') return `${lay}|e|${JSON.stringify(model.evening)}|${JSON.stringify(model.naming)}|${journalSig()}`;
    if (overlay?.kind === 'journal') return `${lay}|j|${overlay.sel}|${overlay.page}|${overlay.showBird}|${journalSig()}|${model.naming?.indivId ?? ''}`;
    if (overlay?.kind === 'naming') return `${lay}|n|${overlay.indivId}|${journalSig()}`;
    if (overlay?.kind === 'named') return `${lay}|d|${overlay.name}`;
    return 'none';
  }

  function journalSig(): string {
    return JSON.stringify(model.journal);
  }

  function build(): { pages: HTMLElement[]; at: number } {
    pics.forget();
    const c = ctx();
    const v = currentView();
    naming = null;
    if (v === 'morning' && model.morning) {
      return { pages: book.flow(morningSections(c, model.morning, () => act({ kind: 'startDay' }))), at: 0 };
    }
    if (v === 'evening' && model.evening) {
      const ps = book.flow(
        eveningSections(c, model.evening, model.naming, {
          sleep: () => act({ kind: 'sleep' }),
          name: (id) => startNaming(id, 'evening'),
          later: (id) => act({ kind: 'laterName', indivId: id }),
        }),
      );
      return { pages: ps, at: 0 };
    }
    if (overlay?.kind === 'naming') {
      const o = overlay;
      const { sections, handles } = namingSections(c, o.prompt, o.draft, {
        input: (v2) => setDraft(v2, false),
        pick: (n) => setDraft(n, true),
        confirm: confirmName,
        cancel: backFromNaming,
      });
      naming = handles;
      return { pages: book.flow(sections), at: 0 };
    }
    if (overlay?.kind === 'named') {
      const o = overlay;
      const p = book.newPage();
      Book.inner(p).append(...namedSections(o.name, o.speciesId, book.layout.wide));
      if (!book.layout.wide) {
        Book.inner(p).append(namedPhoto(c, o.name, o.speciesId, o.photoId));
        return { pages: [p], at: 0 };
      }
      const r = book.newPage();
      Book.inner(r).append(namedPhoto(c, o.name, o.speciesId, o.photoId));
      return { pages: [p, r], at: 0 };
    }
    if (overlay?.kind === 'journal') return buildJournal(c, overlay);
    return { pages: [], at: 0 };
  }

  function buildJournal(c: PageCtx, o: Extract<Overlay, { kind: 'journal' }>): { pages: HTMLElement[]; at: number } {
    const list = birds();
    if (o.sel && !list.some((b) => b.indivId === o.sel)) o.sel = list[0]?.indivId ?? null;
    const idx = list.findIndex((b) => b.indivId === o.sel);
    const pick = (id: string): void => {
      if (overlay?.kind !== 'journal') return;
      const was = overlay.sel;
      overlay.sel = id;
      if (!book.layout.wide) {
        overlay.showBird = true;
        pendingTurn = 'next';
      } else if (was !== id) {
        pendingTurn = 'fade';
      }
    };
    const step = (d: 1 | -1) => (): void => {
      if (overlay?.kind !== 'journal') return;
      const o = overlay;
      const l = birds();
      const i = l.findIndex((b) => b.indivId === o.sel);
      const nb = l[i + d];
      if (!nb) return;
      o.sel = nb.indivId;
      pendingTurn = d === 1 ? 'next' : 'prev';
    };
    const birdPage = (b: JournalBird, wide: boolean): HTMLElement =>
      journalBirdPage(c, b, {
        name: (id) => startNaming(id, 'journal'),
        prev: idx > 0 ? step(-1) : null,
        next: idx >= 0 && idx < list.length - 1 ? step(1) : null,
        back: wide
          ? null
          : () => {
              if (overlay?.kind !== 'journal') return;
              overlay.showBird = false;
              pendingTurn = 'prev';
            },
      });
    const sel = idx >= 0 ? list[idx]! : null;
    if (book.layout.wide) {
      const index = book.flow(journalIndexSections(c, list, o.sel, pick));
      const k = Math.min(o.page, index.length - 1);
      // the index page that holds the selected bird, unless you turned the index yourself
      const right = sel ? birdPage(sel, true) : emptyBirdPage(c);
      const left = index[k]!;
      addClose(right);
      addRibbon(left);
      addIndexTurns(left, k, index.length);
      return { pages: [left, right], at: 0 };
    }
    if (o.showBird && sel) {
      const p = birdPage(sel, false);
      addClose(p);
      addRibbon(p);
      return { pages: [p], at: 0 };
    }
    const index = book.flow(journalIndexSections(c, list, null, pick));
    const k = Math.min(o.page, index.length - 1);
    addClose(index[k]!);
    addRibbon(index[k]!);
    addIndexTurns(index[k]!, k, index.length);
    return { pages: [index[k]!], at: 0 };
  }

  function addClose(page: HTMLElement): void {
    const x = el('div', 'bp-close', 'close');
    x.tabIndex = 0;
    x.setAttribute('role', 'button');
    x.setAttribute('aria-label', 'Close the journal');
    (x as HTMLElement & { bpActivate?: () => void }).bpActivate = closeJournal;
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      closeJournal();
    });
    page.appendChild(x);
  }

  function addRibbon(page: HTMLElement): void {
    const r = el('div', 'bp-ribbon');
    r.style.left = book.layout.wide ? 'calc(var(--s) * 38px)' : 'auto';
    if (!book.layout.wide) r.style.right = 'calc(var(--s) * 84px)';
    page.appendChild(r);
  }

  function addIndexTurns(page: HTMLElement, k: number, n: number): void {
    if (n <= 1) return;
    const mk = (label: string, d: 1 | -1): void => {
      page.appendChild(
        turnLink(label, d, `index-${k}-${d}`, () => {
          if (overlay?.kind !== 'journal') return;
          overlay.page = Math.max(0, Math.min(n - 1, overlay.page + d));
          pendingTurn = book.layout.wide ? 'fade' : d === 1 ? 'next' : 'prev';
        }),
      );
    };
    if (k > 0) mk('earlier', -1);
    if (k < n - 1) mk('more', 1);
  }

  /** Corner turns between the spreads of a flowed view (morning or evening on a phone, say). */
  function addSpreadTurns(): void {
    if (spreadCount <= 1) return;
    const shown = book.pagesOf(pages, spread);
    const first = shown[0]!;
    const last = shown[shown.length - 1]!;
    const mk = (pageEl: HTMLElement, label: string, d: 1 | -1): void => {
      if (pageEl.querySelector(`:scope > .bp-turn[data-side="${d === 1 ? 'right' : 'left'}"]`)) return;
      pageEl.appendChild(turnLink(label, d, `spread-${spread}-${d}`, () => turnSpread(d)));
    };
    if (spread > 0) mk(first, 'back', -1);
    if (spread < spreadCount - 1) mk(last, 'turn the page', 1);
  }

  function turnSpread(d: 1 | -1): void {
    const to = spread + d;
    if (to < 0 || to >= spreadCount) return;
    spread = to;
    showSpread(d === 1 ? 'next' : 'prev');
  }

  function showSpread(how: Turn): void {
    const ps = book.pagesOf(pages, spread);
    book.show(ps, how);
    addSpreadTurns();
    decorate(book.book);
    afterShow();
  }

  function afterShow(): void {
    if (naming) {
      const n = naming;
      refreshDraft();
      // focus the name field (desktop); on touch the keyboard opens when you tap the line
      const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      if (!coarse) setTimeout(() => n.input.isConnected && n.input.focus({ preventScroll: true }), 60);
    } else {
      const target = book.pagesShown.flatMap((p) => Array.from(p.querySelectorAll<HTMLElement>('[data-primary] .bp-choice')))[0];
      if (target && document.activeElement && !book.book.contains(document.activeElement)) {
        // leave focus alone (no ring until the keyboard is used), but keep it inside the book
        (document.activeElement as HTMLElement).blur?.();
      }
    }
  }

  // ------------------------------------------------------------ naming field

  function setDraft(v: string, picked: boolean): void {
    if (overlay?.kind !== 'naming') return;
    overlay.draft = draftName(v);
    if (naming && naming.input.value !== overlay.draft) naming.input.value = overlay.draft;
    refreshDraft();
    if (picked && naming) {
      const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      if (!coarse) naming.input.focus({ preventScroll: true });
    }
  }

  function refreshDraft(): void {
    if (overlay?.kind !== 'naming' || !naming) return;
    const d = overlay.draft;
    naming.text.textContent = d || 'write a name';
    naming.text.classList.toggle('is-empty', !d);
    const ok = sanitizeName(d).length > 0;
    naming.confirm.classList.toggle('is-disabled', !ok);
    naming.confirm.tabIndex = ok ? 0 : -1;
    naming.confirm.setAttribute('aria-disabled', ok ? 'false' : 'true');
  }

  // ------------------------------------------------------------ the frame

  function render(): void {
    const v = currentView();
    const key = keyFor();
    if (key === shownKey && pendingTurn === null) return;
    if (v === 'none') {
      shownKey = key;
      shownView = 'none';
      pendingTurn = null;
      if (book.isOpen && !closing) {
        closing = true;
        void book.close().then(() => {
          closing = false;
        });
      }
      return;
    }
    if (!fonts) return; // pages are laid out with the real faces only
    const prevView = shownView;
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
    const turn: Turn =
      pendingTurn ??
      (prevView === 'none' || !book.isOpen ? 'open' : prevView === v ? 'none' : prevView === 'evening' && v === 'morning' ? 'next' : 'fade');
    pendingTurn = null;
    const built = build();
    pages = built.pages;
    spreadCount = book.spreads(pages.length);
    spread = prevView === v && turn === 'none' ? Math.min(spread, spreadCount - 1) : built.at;
    shownKey = key;
    shownView = v;
    if (closing) closing = false;
    showSpread(turn);
    if (focusKey) book.book.querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus({ preventScroll: true });
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // not locked here
      }
    }
  }

  function frame(): void {
    if (disposed) return;
    const m = opts.paper();
    model = m;
    // a model change can close the overlay's reason to be
    if (overlay?.kind === 'naming' && (!m.naming || m.naming.indivId !== overlay.indivId)) {
      overlay = null;
      pendingTurn = 'prev';
    }
    if (overlay?.kind === 'named' && now() >= overlay.until) {
      overlay = overlay.back;
      pendingTurn = overlay || base(m) !== 'none' ? 'fade' : null;
    }
    render();
    hud.update(m, !blocking());
    pics.flush();
  }

  function blocking(): boolean {
    return currentView() !== 'none' || (book.isOpen && !closing);
  }

  // ------------------------------------------------------------ keys

  function focusables(): HTMLElement[] {
    return book.pagesShown.flatMap((p) => Array.from(p.querySelectorAll<HTMLElement>('[tabindex="0"], input'))).filter((e) => !e.closest('.bp-sheet'));
  }

  function onKey(e: KeyboardEvent): void {
    if (disposed) return;
    const typing = naming !== null && document.activeElement === naming.input;
    if (!blocking()) {
      if (e.code === 'KeyJ' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && model.day.phase === 'yard') {
        openJournal();
        e.preventDefault();
      }
      return;
    }
    const v = currentView();
    if (e.key === 'Escape') {
      if (overlay?.kind === 'journal') closeJournal();
      else if (overlay?.kind === 'naming') backFromNaming();
      e.preventDefault();
      return;
    }
    if (e.code === 'KeyJ' && !typing && !e.repeat) {
      if (overlay?.kind === 'journal') closeJournal();
      else if (v === 'morning' || v === 'evening') openJournal();
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (typing) {
        confirmName();
        return;
      }
      if (activate(document.activeElement)) return;
      const primary = book.pagesShown.flatMap((p) => Array.from(p.querySelectorAll<HTMLElement>('[data-primary] .bp-choice')))[0];
      if (primary && activate(primary)) return;
      if (spread < spreadCount - 1) turnSpread(1);
      return;
    }
    if (e.key === ' ' && !typing && document.activeElement && book.book.contains(document.activeElement)) {
      if (activate(document.activeElement)) e.preventDefault();
      return;
    }
    if (e.key === 'Tab') {
      const list = focusables();
      if (!list.length) return;
      const i = list.indexOf(document.activeElement as HTMLElement);
      const j = i < 0 ? (e.shiftKey ? list.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + list.length) % list.length;
      list[j]!.focus({ preventScroll: true });
      e.preventDefault();
      return;
    }
    if (!typing && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const d = e.key === 'ArrowRight' ? 1 : -1;
      const o = overlay;
      if (o?.kind === 'journal') {
        const l = birds();
        const i = l.findIndex((b) => b.indivId === o.sel);
        const nb = l[i + d];
        if (nb && (book.layout.wide || o.showBird)) {
          o.sel = nb.indivId;
          pendingTurn = d === 1 ? 'next' : 'prev';
        }
      } else if (spreadCount > 1) {
        turnSpread(d);
      }
      e.preventDefault();
    }
  }

  window.addEventListener('keydown', onKey);
  let lastW = vw();
  const onResize = (): void => {
    // a phone's keyboard coming up for the name changes only the height: keep the page as it is meanwhile
    const typing = document.activeElement instanceof HTMLElement && document.activeElement.classList.contains('bp-name-input');
    if (typing && Math.abs(vw() - lastW) < 2) return;
    lastW = vw();
    if (book.resize(vw(), vh())) {
      shownKey = '';
      pendingTurn = 'none';
    }
  };
  window.addEventListener('resize', onResize);
  host.addEventListener('focusout', () => setTimeout(onResize, 0));
  // a click on the dimmed yard closes the journal (never a day page)
  book.stage.firstElementChild?.addEventListener('click', () => {
    if (overlay?.kind === 'journal') closeJournal();
  });

  return {
    update: frame,
    blocking,
    openJournal: () => {
      if (!blocking() || currentView() === 'morning' || currentView() === 'evening') openJournal();
    },
    closeJournal: () => closeJournal(),
    dispose() {
      disposed = true;
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      hud.dispose();
      host.remove();
    },
    view: () => ({ view: currentView(), spread, spreads: spreadCount }),
  };
}

export type { PaperUi, PaperUiOptions } from '../contract.ts';
