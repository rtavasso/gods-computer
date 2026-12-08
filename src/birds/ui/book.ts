// The sketchbook: a linen-bound book that opens over the yard, as a two-page
// spread on a wide screen and one tall page on a phone. Content flows into
// pages; turning a page lifts the sheet and lays it over, in 3D.
import { arrowSvg, el } from './dom.ts';

/** A drawn arrow pointing down, for "more" at the foot of a page in a scroll. */
function downArrow(key: string): SVGElement {
  const a = arrowSvg(key, 1);
  a.setAttribute('class', 'bp-down');
  return a;
}

export interface Layout {
  wide: boolean;
  /** One page's size, CSS px. */
  pageW: number;
  pageH: number;
  /** Type scale (1 at a 560 px wide page). */
  s: number;
  padT: number;
  padX: number;
  padB: number;
  /** Cover board margin around the pages. */
  cover: number;
}

export type Turn = 'none' | 'next' | 'prev' | 'open' | 'fade';

const FLIP_MS = 720;

export function computeLayout(vw: number, vh: number): Layout {
  const wide = vw >= 760 && vw / Math.max(1, vh) > 1.05;
  if (wide) {
    const pageH = Math.min(800, vh * 0.88);
    const pageW = Math.min(pageH * 0.76, (vw * 0.94) / 2);
    const s = Math.max(0.78, Math.min(1.12, pageW / 560));
    return { wide, pageW, pageH: Math.min(pageH, pageW / 0.66), s, padT: 52 * s, padX: 56 * s, padB: 46 * s, cover: 11 };
  }
  const pageW = Math.min(vw * 0.94, 560);
  // room above the page for the section tabs (today, birds, the sanctuary) to stand up from its edge
  const pageH = Math.min(vh * 0.92, vh - 72, pageW * 2.3);
  const s = Math.max(0.8, Math.min(1.05, pageW / 470));
  return { wide, pageW, pageH, s, padT: 40 * s, padX: 30 * s, padB: 52 * s, cover: 7 };
}

export class Book {
  readonly stage: HTMLElement;
  readonly book: HTMLElement;
  private spread: HTMLElement;
  private measure: HTMLElement;
  private gutter: HTMLElement;
  /** Section tabs standing up from the top edge (journal and sanctuary views). */
  readonly tabs: HTMLElement;
  layout: Layout;
  private shown: HTMLElement[] = [];
  private anim: Animation[] = [];
  private finishing: (() => void) | null = null;
  /** The close in flight (the book sliding away), until it finishes or a page comes back first. */
  private closing: { anim: Animation; done: Promise<void>; res: () => void } | null = null;
  isOpen = false;

  constructor(host: HTMLElement, vw: number, vh: number) {
    this.stage = el('div', 'bp-stage');
    this.stage.appendChild(el('div', 'bp-scrim'));
    this.book = el('div', 'bp-book');
    this.book.setAttribute('role', 'dialog');
    this.book.setAttribute('aria-modal', 'true');
    this.book.appendChild(el('div', 'bp-cover'));
    this.book.appendChild(el('div', 'bp-edges'));
    this.tabs = el('div', 'bp-tabs');
    this.book.appendChild(this.tabs);
    this.spread = el('div', 'bp-spread');
    this.book.appendChild(this.spread);
    this.gutter = el('div', 'bp-gutter');
    this.book.appendChild(this.gutter);
    this.measure = el('div', '');
    this.measure.setAttribute('aria-hidden', 'true');
    this.measure.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden;pointer-events:none';
    this.stage.appendChild(this.book);
    this.stage.appendChild(this.measure);
    host.appendChild(this.stage);
    this.layout = computeLayout(vw, vh);
    this.applyLayout();
  }

  /** Returns true when the layout changed (wide ↔ narrow or a new size). */
  resize(vw: number, vh: number): boolean {
    const l = computeLayout(vw, vh);
    const old = this.layout;
    this.layout = l;
    this.applyLayout();
    return l.wide !== old.wide || Math.abs(l.pageW - old.pageW) > 1 || Math.abs(l.pageH - old.pageH) > 1;
  }

  private applyLayout(): void {
    const l = this.layout;
    const w = l.pageW * (l.wide ? 2 : 1);
    const st = this.book.style;
    st.width = `${w}px`;
    st.height = `${l.pageH}px`;
    st.marginLeft = `${-w / 2}px`;
    st.marginTop = `${-l.pageH / 2}px`;
    for (const t of [this.book, this.measure]) {
      t.style.setProperty('--s', l.s.toFixed(3));
      t.style.setProperty('--pad-t', `${l.padT}px`);
      t.style.setProperty('--pad-x', `${l.padX}px`);
      t.style.setProperty('--pad-b', `${l.padB}px`);
      t.style.setProperty('--cv', `${l.cover}px`);
    }
    this.book.classList.toggle('bp-wide', l.wide);
    this.book.classList.toggle('bp-narrow', !l.wide);
    this.measure.classList.toggle('bp-wide', l.wide);
    this.measure.classList.toggle('bp-narrow', !l.wide);
    this.gutter.style.display = l.wide ? '' : 'none';
    this.measure.style.width = `${l.pageW}px`;
    this.measure.style.height = `${l.pageH}px`;
  }

  /** Put these tabs on the book's top edge (none: no tabs). */
  setTabs(tabs: HTMLElement[]): void {
    this.tabs.replaceChildren(...tabs);
    this.tabs.style.display = tabs.length ? '' : 'none';
  }

  /**
   * A phone's long section: the flowed pages laid one under another in a
   * page-sized window you scroll through (a scroll of pages), each but the
   * last with a "more" at its foot that scrolls to the next.
   */
  scrollPage(leaves: HTMLElement[]): { page: HTMLElement; scroller: HTMLElement } {
    const page = el('div', 'bp-page bp-scrollpage');
    const scroller = el('div', 'bp-scroller');
    scroller.tabIndex = -1;
    leaves.forEach((leaf, i) => {
      // each sheet ends where its words do: in a scroll, a page's empty foot is only a gap
      leaf.classList.add('bp-leaf');
      if (i < leaves.length - 1) {
        const more = el('div', 'bp-turn bp-more');
        more.dataset.side = 'right';
        more.style.right = 'calc(var(--s) * 18px)';
        more.tabIndex = 0;
        more.setAttribute('role', 'button');
        more.append(document.createTextNode('more'), downArrow(`more-${i}`));
        const go = (): void => {
          const next = leaves[i + 1]!;
          if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: next.offsetTop, behavior: 'smooth' });
          else scroller.scrollTop = next.offsetTop;
        };
        (more as HTMLElement & { bpActivate?: () => void }).bpActivate = go;
        more.addEventListener('click', (e) => {
          e.stopPropagation();
          go();
        });
        leaf.appendChild(more);
      }
      scroller.appendChild(leaf);
    });
    page.appendChild(scroller);
    return { page, scroller };
  }

  /** A blank page: the paper and an inner box that content goes in. */
  newPage(): HTMLElement {
    const p = el('div', 'bp-page');
    p.appendChild(el('div', 'bp-inner'));
    return p;
  }

  static inner(page: HTMLElement): HTMLElement {
    return page.querySelector(':scope > .bp-inner') as HTMLElement;
  }

  /**
   * Lay sections into as many pages as they need. A section with
   * data-break="wide" starts a new page on a wide screen (the right-hand
   * page), "always" starts one anywhere.
   */
  flow(sections: HTMLElement[]): HTMLElement[] {
    const pages: HTMLElement[] = [];
    let page = this.newPage();
    let inner = Book.inner(page);
    const wrap = el('div', 'bp-page-measure');
    wrap.style.cssText = `position:absolute;left:0;top:0;width:${this.layout.pageW}px;height:${this.layout.pageH}px;display:flex`;
    this.measure.appendChild(wrap);
    wrap.appendChild(page);
    const next = (): void => {
      pages.push(page);
      page.remove();
      page = this.newPage();
      inner = Book.inner(page);
      wrap.appendChild(page);
    };
    // spacers and room-fillers (a doodle that takes whatever room is left) stretch: they go with what follows
    const isFill = (c: Element): boolean => c.classList.contains('bp-spacer') || c.classList.contains('bp-room');
    const content = (): HTMLElement[] => (Array.from(inner.children) as HTMLElement[]).filter((c) => !isFill(c));
    // an optional extra that didn't fit: it may still go on the next page, after whatever is carried over
    let deferred: HTMLElement | null = null;
    for (const s of sections) {
      if (s.dataset.only === 'wide' && !this.layout.wide) continue;
      if (s.dataset.only === 'narrow' && this.layout.wide) continue;
      const br = s.dataset.break;
      if (inner.childElementCount > 0 && (br === 'always' || (br === 'wide' && this.layout.wide))) {
        next();
        deferred = null;
      }
      inner.appendChild(s);
      if (s.dataset.optional && overflows(inner)) {
        s.remove();
        deferred = s;
        continue;
      }
      if (inner.childElementCount > 1 && overflows(inner)) {
        // drop the page's optional extras (a doodle) before breaking the page
        const extras = content().filter((c) => c !== s && c.dataset.optional);
        let fits = false;
        while (extras.length && !fits) {
          extras.pop()!.remove();
          fits = !overflows(inner);
        }
        if (fits) {
          if (!isFill(s)) deferred = null;
          continue;
        }
        s.remove();
        // a trailing spacer belongs with what follows, and the primary choice takes the section before it along
        const carry: HTMLElement[] = [];
        const last = inner.lastElementChild as HTMLElement | null;
        if (last && isFill(last)) carry.unshift(last);
        if (s.dataset.primary && content().length > 1) {
          const prev = content().at(-1)!;
          if (!prev.dataset.primary && prev.dataset.break !== 'wide' && prev.dataset.break !== 'always') carry.unshift(prev);
        }
        for (const c of carry) c.remove();
        next();
        const spacers = carry.filter(isFill);
        for (const c of carry) if (!spacers.includes(c)) inner.appendChild(c);
        if (deferred) {
          inner.appendChild(deferred);
          if (overflows(inner)) deferred.remove();
          deferred = null;
        }
        for (const c of spacers) inner.appendChild(c);
        inner.appendChild(s);
      } else if (!isFill(s)) {
        deferred = null;
      }
    }
    pages.push(page);
    page.remove();
    wrap.remove();
    return pages;
  }

  /** How many spreads `pages` make. */
  spreads(pages: number): number {
    return this.layout.wide ? Math.max(1, Math.ceil(pages / 2)) : Math.max(1, pages);
  }

  /** The spread that page i is on. */
  spreadOf(page: number): number {
    return this.layout.wide ? Math.floor(page / 2) : page;
  }

  /** The pages of spread i (wide: two, the second possibly a blank page). */
  pagesOf(pages: HTMLElement[], i: number): HTMLElement[] {
    if (!this.layout.wide) return [pages[i] ?? this.newPage()];
    return [pages[i * 2] ?? this.newPage(), pages[i * 2 + 1] ?? this.newPage()];
  }

  /** Show these page elements (one or two) now, with a turn, an opening, a fade, or nothing. */
  show(next: HTMLElement[], how: Turn): void {
    this.settle();
    // a page wanted while the book is still sliding shut: call the close off, or its end would empty these pages
    const c = this.closing;
    if (c) {
      this.closing = null;
      c.anim.onfinish = null;
      c.anim.cancel();
      this.isOpen = false;
      this.shown = [];
      c.res();
    }
    const old = this.shown;
    const wide = this.layout.wide;
    next.forEach((p, i) => {
      p.classList.toggle('bp-left', wide && i === 0);
      p.classList.toggle('bp-right', wide && i === 1);
    });
    if (!this.isOpen) how = how === 'none' ? 'none' : 'open';
    this.setOpen(true);
    const motion = canAnimate(this.book) && how !== 'none';
    if (!motion || old.length === 0 || how === 'open') {
      this.spread.replaceChildren(...next);
      this.shown = next;
      if (motion && how === 'open') this.openAnim();
      return;
    }
    if (how === 'fade') {
      this.spread.replaceChildren(...next);
      this.shown = next;
      for (const p of next) this.anim.push(p.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }));
      return;
    }
    const l = this.layout;
    const sheet = el('div', 'bp-sheet');
    const front = el('div', 'bp-face bp-front');
    const back = el('div', 'bp-face bp-back');
    const shadeF = el('div', 'bp-shade');
    const shadeB = el('div', 'bp-shade');
    sheet.append(front, back);
    sheet.style.width = `${l.pageW}px`;
    let done: () => void;
    let keyframes: Keyframe[];
    if (wide && how === 'next') {
      const [L, R] = [old[0]!, old[1]!];
      const [L2, R2] = [next[0]!, next[1]!];
      this.spread.replaceChildren(L, R2);
      front.appendChild(R);
      back.appendChild(L2);
      L2.classList.add('bp-left');
      sheet.style.left = `${l.pageW}px`;
      sheet.style.transformOrigin = '0 50%';
      keyframes = [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-90deg) translateZ(2px)', offset: 0.5 }, { transform: 'rotateY(-180deg)' }];
      done = () => {
        this.spread.replaceChildren(L2, R2);
      };
    } else if (wide) {
      const [L, R] = [old[0]!, old[1]!];
      const [L2, R2] = [next[0]!, next[1]!];
      this.spread.replaceChildren(L2, R);
      front.appendChild(L);
      back.appendChild(R2);
      sheet.style.left = '0px';
      sheet.style.transformOrigin = '100% 50%';
      keyframes = [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(90deg) translateZ(2px)', offset: 0.5 }, { transform: 'rotateY(180deg)' }];
      done = () => {
        this.spread.replaceChildren(L2, R2);
      };
    } else if (how === 'next') {
      const P = old[0]!;
      const P2 = next[0]!;
      this.spread.replaceChildren(P2);
      front.appendChild(P);
      back.appendChild(this.newPage());
      sheet.style.left = '0px';
      sheet.style.transformOrigin = '0 50%';
      keyframes = [
        { transform: 'rotateY(0deg)', opacity: 1 },
        { transform: 'rotateY(-100deg)', opacity: 1, offset: 0.7 },
        { transform: 'rotateY(-150deg)', opacity: 0 },
      ];
      done = () => {};
    } else {
      const P = old[0]!;
      const P2 = next[0]!;
      this.spread.replaceChildren(P);
      front.appendChild(P2);
      back.appendChild(this.newPage());
      sheet.style.left = '0px';
      sheet.style.transformOrigin = '0 50%';
      keyframes = [
        { transform: 'rotateY(-150deg)', opacity: 0 },
        { transform: 'rotateY(-100deg)', opacity: 1, offset: 0.3 },
        { transform: 'rotateY(0deg)', opacity: 1 },
      ];
      done = () => {
        this.spread.replaceChildren(P2);
      };
    }
    front.appendChild(shadeF);
    back.appendChild(shadeB);
    this.book.appendChild(sheet);
    this.shown = next;
    const a = sheet.animate(keyframes, { duration: FLIP_MS, easing: 'cubic-bezier(.45,.05,.35,1)' });
    shadeF.style.background = 'linear-gradient(90deg, rgba(40,30,15,.0), rgba(40,30,15,.28))';
    shadeB.style.background = 'linear-gradient(270deg, rgba(40,30,15,.0), rgba(40,30,15,.22))';
    const sa = shadeF.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: FLIP_MS });
    const sb = shadeB.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: FLIP_MS });
    this.anim.push(a, sa, sb);
    const finish = (): void => {
      if (this.finishing !== finish) return;
      this.finishing = null;
      sheet.remove();
      done();
    };
    this.finishing = finish;
    a.onfinish = finish;
  }

  /** Close the book (it slides away); resolves when it's gone. */
  close(): Promise<void> {
    this.settle();
    if (this.closing) return this.closing.done;
    if (!this.isOpen) return Promise.resolve();
    if (!canAnimate(this.book)) {
      this.setOpen(false);
      this.spread.replaceChildren();
      this.shown = [];
      return Promise.resolve();
    }
    const a = this.book.animate(
      [
        { transform: 'translateY(0) rotateX(0deg) scale(1)', opacity: 1 },
        { transform: 'translateY(70px) rotateX(9deg) scale(.95)', opacity: 0 },
      ],
      { duration: 420, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' },
    );
    this.stage.classList.remove('is-open');
    let res!: () => void;
    const done = new Promise<void>((r) => (res = r));
    this.closing = { anim: a, done, res };
    a.onfinish = () => {
      this.closing = null;
      a.cancel();
      this.setOpen(false);
      this.spread.replaceChildren();
      this.shown = [];
      res();
    };
    return done;
  }

  get pagesShown(): HTMLElement[] {
    return this.shown;
  }

  private setOpen(v: boolean): void {
    this.isOpen = v;
    this.stage.classList.toggle('is-open', v);
  }

  private openAnim(): void {
    this.anim.push(
      this.book.animate(
        [
          { transform: 'translateY(90px) rotateX(12deg) scale(.94)', opacity: 0 },
          { transform: 'translateY(0) rotateX(0deg) scale(1)', opacity: 1 },
        ],
        { duration: 560, easing: 'cubic-bezier(.2,.8,.25,1)' },
      ),
    );
  }

  /** Finish any running turn at once. */
  private settle(): void {
    const f = this.finishing;
    for (const a of this.anim) {
      try {
        a.finish();
      } catch {
        // already gone
      }
    }
    this.anim = [];
    if (f) f();
  }
}

/** Whether the in-flow content runs past the inner box (absolutely placed doodles and washes don't count). */
function overflows(inner: HTMLElement): boolean {
  const h = inner.clientHeight;
  if (!h) return false;
  let bottom = 0;
  for (const c of Array.from(inner.children) as HTMLElement[]) {
    if (c.classList.contains('bp-spacer') || c.classList.contains('bp-room')) continue;
    const mb = parseFloat(getComputedStyle(c).marginBottom) || 0;
    bottom = Math.max(bottom, c.offsetTop + c.offsetHeight + mb);
  }
  return bottom > h + 1;
}

function canAnimate(e: HTMLElement): boolean {
  if (typeof e.animate !== 'function') return false;
  const mm = (globalThis as { matchMedia?: (q: string) => MediaQueryList }).matchMedia;
  try {
    return !(mm && mm('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return true;
  }
}
