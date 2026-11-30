// Entry point for the game page. URL parameters (for review and testing):
//   ?sample=<id>   start from a gallery sample state (see src/core/samples.ts)
//   ?freeze=1      still frame: no ticking, no saving (gallery, screenshots)
//   ?tab=<tab>     open the computer screen on a panel: computer (the universes) | machine | unlocks (the corkboard)
//   ?dialog=<d>    open a dialog on the computer screen: patch | sheet | mirror | ledger | game
//   ?dev=1         developer tools (time warp, add cycles, load samples)
import { mount } from 'svelte';
import { sampleById } from './core/samples.ts';
import App from './ui/App.svelte';
import { parseDialog, parseTab } from './ui/tabs.ts';
import { Game } from './ui/game.svelte.ts';
import { browserStorage, memoryStorage } from './ui/storage.ts';
import './ui/theme.css';

const params = new URLSearchParams(location.search);
const sample = sampleById(params.get('sample') ?? '');
const frozen = params.get('freeze') === '1';
const built = sample?.build();
const dialog = parseDialog(params.get('dialog'));

const game = new Game({
  // Samples never touch the real save.
  storage: sample || frozen ? memoryStorage() : browserStorage(),
  state: built?.state,
  offline: built?.offline ?? null,
  frozen,
});

mount(App, {
  target: document.getElementById('app')!,
  props: {
    game,
    dev: params.get('dev') === '1',
    initialTab: parseTab(params.get('tab')) ?? (dialog ? 'computer' : null),
    initialDialog: dialog,
  },
});

// Exposed for end-to-end tests and the dev console.
(window as unknown as { __game: Game }).__game = game;
