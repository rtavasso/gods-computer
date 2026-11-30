// TEMPLATE samples: still frames of this universe for the gallery
// (gallery.html) and fixtures for tests. Every src/universes/<id>/samples.ts
// is found by itself once the universe is registered; this folder starts
// with _, so these are skipped until you copy it.
import { advance, withUniverses, type Sample } from '../../core/sample-kit.ts';
import type { GameState } from '../../core/state.ts';
import type { TemplateState } from './sim.ts';

const ID = 'template';

function opened(seed = 7): GameState {
  const s = withUniverses(['hello-world', ID], seed);
  s.focus = ID;
  return s;
}

export const samples: readonly Sample[] = [
  {
    id: 'template-first',
    title: 'Template, first beats',
    checks: 'The ring pulses on the beat; where to tap is obvious; nothing to read first.',
    universe: ID,
    build: () => {
      const s = opened();
      advance(s, 1.3);
      return { state: s };
    },
  },
  {
    id: 'template-combo',
    title: 'Template, mid-combo',
    checks: 'The combo reads at a glance.',
    universe: ID,
    build: () => {
      const s = opened();
      const t = s.universes[ID]!.state as TemplateState;
      t.combo = 24;
      t.hits = 40;
      advance(s, 2.2);
      return { state: s };
    },
  },
];
