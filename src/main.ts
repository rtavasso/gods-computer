// Entry point for the game page. URL parameters (for review and testing):
//   ?sample=<id>   start from a gallery sample state (see src/core/samples.ts)
//   ?freeze=1      still frame: no ticking, no saving (gallery, screenshots)
//   ?tab=<tab>     phone layout tab: universe | config | computer | log
//   ?dev=1         developer tools (time warp, add cycles, load samples)
import { mount } from 'svelte';
import { sampleById } from './core/samples.ts';
import App from './ui/App.svelte';
import { TABS, type Tab } from './ui/tabs.ts';
import { Game } from './ui/game.svelte.ts';
import { browserStorage, memoryStorage } from './ui/storage.ts';
import './ui/theme.css';

const params = new URLSearchParams(location.search);
const sample = sampleById(params.get('sample') ?? '');
const frozen = params.get('freeze') === '1';
const built = sample?.build();

const game = new Game({
  // Samples never touch the real save.
  storage: sample || frozen ? memoryStorage() : browserStorage(),
  state: built?.state,
  offline: built?.offline ?? null,
  frozen,
});

const tabParam = params.get('tab') as Tab | null;

mount(App, {
  target: document.getElementById('app')!,
  props: {
    game,
    dev: params.get('dev') === '1',
    initialTab: tabParam && TABS.includes(tabParam) ? tabParam : 'universe',
  },
});

// Exposed for end-to-end tests and the dev console.
(window as unknown as { __game: Game }).__game = game;
