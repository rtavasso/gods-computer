// The paper pages: morning, evening, naming, journal, hints. STUB from the
// lead (draws nothing, never blocks); the paper session replaces it.
import type { PaperUi, PaperUiOptions } from '../contract.ts';

export function mountPaper(_root: HTMLElement, opts: PaperUiOptions): PaperUi {
  return {
    update() {
      const m = opts.paper();
      if (m.morning) opts.act({ kind: 'startDay' });
    },
    blocking: () => false,
    openJournal() {},
    dispose() {},
  };
}
