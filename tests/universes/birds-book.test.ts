// @vitest-environment happy-dom
// The paper book's turns (src/birds/ui/book.ts): a page that comes back while
// the book is still sliding shut (a day out cut short, an evening that follows
// at once) calls the close off. Before, the close's end emptied the new pages
// and left an open book with nothing on it.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Book } from '../../src/birds/ui/book.ts';

type Fake = { onfinish: (() => void) | null; cancelled: boolean; finish(): void; cancel(): void };

let running: Fake[] = [];
const realAnimate = HTMLElement.prototype.animate;

beforeEach(() => {
  running = [];
  // a stand-in for the Web Animations API: animations end only when a test says so
  HTMLElement.prototype.animate = function animate(): Animation {
    const a: Fake = {
      onfinish: null,
      cancelled: false,
      finish() {
        this.onfinish?.();
      },
      cancel() {
        this.cancelled = true;
      },
    };
    running.push(a);
    return a as unknown as Animation;
  };
});

afterEach(() => {
  HTMLElement.prototype.animate = realAnimate;
  document.body.replaceChildren();
});

function page(text: string): HTMLElement {
  const p = document.createElement('div');
  p.textContent = text;
  return p;
}

function bookIn(): Book {
  const host = document.createElement('div');
  document.body.appendChild(host);
  return new Book(host, 1280, 800);
}

describe('birds paper book', () => {
  it('empties itself once a close has run to its end', async () => {
    const b = bookIn();
    b.show([page('morning'), page('left')], 'open');
    const closed = b.close();
    running.at(-1)!.finish();
    await closed;
    expect(b.isOpen).toBe(false);
    expect(b.pagesShown).toEqual([]);
  });

  it('keeps a page that comes back before the close is done', async () => {
    const b = bookIn();
    b.show([page('morning'), page('left')], 'open');
    const slide = (() => {
      const p = b.close();
      return { p, anim: running.at(-1)! };
    })();
    // the evening arrives while the book is still on its way out
    const evening = [page('evening: go to sleep'), page('right')];
    b.show(evening, 'fade');
    await slide.p; // the close is called off, and says so
    expect(slide.anim.cancelled).toBe(true);
    // its end, if it came now, changes nothing
    slide.anim.onfinish?.();
    expect(b.isOpen).toBe(true);
    expect(b.pagesShown).toBe(evening);
    expect(b.book.textContent).toContain('evening: go to sleep');
  });

  it('answers a second close with the first one', () => {
    const b = bookIn();
    b.show([page('a'), page('b')], 'open');
    const one = b.close();
    const n = running.length;
    const two = b.close();
    expect(two).toBe(one);
    expect(running.length).toBe(n);
  });
});
