// What sits over the yard while you play: the first days' control hints as
// pencilled notes at the top edge, the journal's corner tab, and a small note
// when a bird is ready for a name or the light is going.
import type { PaperModel } from '../contract.ts';
import { touchHint } from '../sim/words.ts';
import { hintTokens, inSentence } from './copy.ts';
import { choice, decorate, el, markLater, tornClip } from './dom.ts';
import { rng, signed } from './rand.ts';
import { smooth, svg } from './strokes.ts';

const MAX_HINTS = 2;
/** Seconds of yard left when the dusk note shows. */
export const DUSK_NOTE = 45;

export interface HudActions {
  openJournal(): void;
  goInside(): void;
  nameNow(indivId: string): void;
}

export class Hud {
  readonly el: HTMLElement;
  private hints: HTMLElement;
  private tab: HTMLElement;
  private note: HTMLElement;
  private shownHints = new Map<string, HTMLElement>();
  private noteKey = '';
  private dismissed = new Set<string>();

  private on: HudActions;
  /** The last input seen was a touch (or the screen's main pointer is coarse), when the page around doesn't say. */
  private touchSeen = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  private unlisten: () => void;

  constructor(host: HTMLElement, on: HudActions) {
    this.on = on;
    const pointer = (e: PointerEvent): void => {
      this.touchSeen = e.pointerType !== 'mouse';
    };
    const key = (): void => {
      this.touchSeen = false;
    };
    window.addEventListener('pointerdown', pointer, true);
    window.addEventListener('keydown', key, true);
    this.unlisten = () => {
      window.removeEventListener('pointerdown', pointer, true);
      window.removeEventListener('keydown', key, true);
    };
    this.el = el('div', 'bp-hud');
    this.hints = el('div', 'bp-hints');
    this.hints.setAttribute('aria-live', 'polite');
    this.tab = this.buildTab();
    this.note = el('div', 'bp-yardnote is-out');
    this.note.style.setProperty('--clip', tornClip('yardnote', 0.8));
    this.el.append(this.hints, this.tab, this.note);
    host.appendChild(this.el);
  }

  private buildTab(): HTMLElement {
    const t = el('div', 'bp-tab');
    t.tabIndex = 0;
    t.setAttribute('role', 'button');
    t.setAttribute('aria-label', 'Open the journal (J)');
    // a closed sketchbook, drawn: the page block showing at the edge, a green board, an elastic band, a red ribbon
    const r = rng('tab');
    const s = svg('svg', { viewBox: '0 0 80 72', 'aria-hidden': 'true' });
    const j = (n: number): number => n + signed(r) * 0.6;
    const pencil = (d: string, w: number, c = '#1d211b'): SVGElement =>
      svg('path', { d, fill: 'none', stroke: c, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#bp-pencil-soft)' });
    // the page block under the cover
    s.appendChild(svg('path', { d: 'M15 14 L68 12 L70 60 L17 63 Z', fill: '#ece4cf' }));
    let leaves = '';
    for (let i = 0; i < 4; i++) leaves += ` M${18 + i * 0.4} ${60.5 + i * 0.7} L${68.5 - i * 0.2} ${57.6 + i * 0.7}`;
    s.appendChild(svg('path', { d: leaves, fill: 'none', stroke: 'rgba(120,100,70,.55)', 'stroke-width': 0.6 }));
    // the cover
    const board = `M${j(11)} ${j(9)} L${j(64)} ${j(7)} L${j(66)} ${j(56)} L${j(13)} ${j(59)} Z`;
    s.appendChild(svg('path', { d: board, fill: '#47584a' }));
    s.appendChild(svg('path', { d: board, fill: 'url(#bp-tab-sheen)' }));
    s.appendChild(pencil(board, 1.3));
    // a spine shadow down the left
    s.appendChild(svg('path', { d: `M12 10 L17 9.8 L19 58.6 L14 58.8 Z`, fill: 'rgba(0,0,0,.18)' }));
    // a paper label on the cover
    s.appendChild(svg('path', { d: 'M23 20 L44 19.2 L44.6 29 L23.4 29.8 Z', fill: '#efe7d2' }));
    s.appendChild(pencil('M26 24.8 C30 23.6 35 25.2 41 23.8', 0.9, '#4a453e'));
    // the elastic band and the ribbon
    s.appendChild(svg('path', { d: smooth([[54, 6.6], [55, 32], [54.6, 59.6]]), fill: 'none', stroke: '#171915', 'stroke-width': 2.6, 'stroke-linecap': 'round' }));
    s.appendChild(svg('path', { d: 'M31 58 L31 70 L34.5 66.5 L38 70 L38 57.6 Z', fill: '#a8442f' }));
    s.appendChild(pencil('M31 58 L31 70 L34.5 66.5 L38 70 L38 57.6', 0.7, 'rgba(70,24,14,.7)'));
    const defs = svg('defs');
    const g = svg('linearGradient', { id: 'bp-tab-sheen', x1: '0', y1: '0', x2: '1', y2: '1' });
    g.appendChild(svg('stop', { offset: '0', 'stop-color': 'rgba(255,255,240,.16)' }));
    g.appendChild(svg('stop', { offset: '.55', 'stop-color': 'rgba(255,255,240,0)' }));
    g.appendChild(svg('stop', { offset: '1', 'stop-color': 'rgba(0,0,0,.16)' }));
    defs.appendChild(g);
    s.insertBefore(defs, s.firstChild);
    t.appendChild(s);
    const label = el('span', 'bp-tab-label', 'journal');
    t.appendChild(label);
    const go = (e: Event): void => {
      e.stopPropagation();
      this.on.openJournal();
    };
    t.addEventListener('click', go);
    (t as HTMLElement & { bpActivate?: () => void }).bpActivate = () => this.on.openJournal();
    return t;
  }

  /** Show the hud for the yard (true) or hide it under a page (false). */
  update(m: PaperModel, visible: boolean): void {
    const yard = visible && m.day.phase === 'yard';
    this.tab.classList.toggle('is-hidden', !yard);
    const touch = this.touch();
    const hints = yard ? m.hints.map((h) => (touch ? touchHint(h) : h)).filter((h): h is string => !!h) : [];
    this.updateHints(hints.slice(0, MAX_HINTS));
    this.updateNote(m, yard);
  }

  private updateHints(hints: string[]): void {
    const want = new Set(hints);
    for (const [k, e] of this.shownHints) {
      if (want.has(k)) continue;
      this.shownHints.delete(k);
      e.classList.remove('is-in');
      setTimeout(() => e.remove(), 650);
    }
    for (const h of hints) {
      if (this.shownHints.has(h)) continue;
      const e = el('div', 'bp-hint');
      const r = rng(`hint:${h}`);
      e.style.setProperty('--rot', `${(signed(r) * 1.1).toFixed(2)}deg`);
      e.style.setProperty('--clip', tornClip(`hint:${h}`, 0.6));
      e.appendChild(el('span', 'bp-tape'));
      for (const t of hintTokens(h)) {
        if (t.t === 'text') e.append(document.createTextNode(t.v));
        else e.appendChild(markLater(el('span', 'bp-key', t.v), 'key', `${h}:${t.v}`));
      }
      this.hints.appendChild(e);
      this.shownHints.set(h, e);
      decorate(e);
      requestAnimationFrame(() => requestAnimationFrame(() => e.classList.add('is-in')));
    }
  }

  private updateNote(m: PaperModel, yard: boolean): void {
    let key = '';
    let build: (() => void) | null = null;
    const n = m.naming;
    if (yard && n && !this.dismissed.has(n.indivId)) {
      key = `name:${n.indivId}`;
      const b = m.journal.find((x) => x.indivId === n.indivId);
      const who = inSentence(b?.label ?? 'this bird', null);
      build = () => {
        this.note.appendChild(el('div', '', `${who[0]!.toUpperCase()}${who.slice(1)} is ready for a name.`));
        const row = el('div', 'bp-choices');
        row.style.marginTop = '4px';
        row.appendChild(choice('name it', () => this.on.nameNow(n.indivId), { key: `note-name-${n.indivId}` }));
        row.appendChild(
          choice(
            'later',
            () => {
              this.dismissed.add(n.indivId);
              this.noteKey = '';
              this.note.classList.add('is-out');
            },
            { quiet: true, key: `note-later-${n.indivId}` },
          ),
        );
        this.note.appendChild(row);
      };
    } else if (yard && m.day.timeLeft <= DUSK_NOTE) {
      key = 'dusk';
      build = () => {
        this.note.appendChild(el('div', '', 'The light’s going.'));
        const row = el('div', 'bp-choices');
        row.style.marginTop = '4px';
        row.appendChild(choice('go inside', () => this.on.goInside(), { key: 'note-inside' }));
        this.note.appendChild(row);
      };
    }
    if (key === this.noteKey) return;
    this.noteKey = key;
    if (!build) {
      this.note.classList.add('is-out');
      return;
    }
    this.note.replaceChildren();
    build();
    this.note.classList.remove('is-out');
    decorate(this.note);
  }

  /**
   * Whether to word hints for touch: the game marks its root with
   * data-input="touch" or "mouse" (the same switch that draws its touch
   * keys); without that, the last input this page saw.
   */
  touch(): boolean {
    const tagged = this.el.closest('[data-input]')?.getAttribute('data-input');
    return tagged ? tagged === 'touch' : this.touchSeen;
  }

  dispose(): void {
    this.unlisten();
  }

  /** The tab, for focus and tests. */
  get tabEl(): HTMLElement {
    return this.tab;
  }

  get noteEl(): HTMLElement {
    return this.note;
  }
}
