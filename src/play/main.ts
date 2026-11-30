// The single-universe page: one universe alone, full screen, as a standalone
// game (D-023, D-024). Builders play and test their game here without the
// computer around it.
//   play.html               list of universes
//   play.html?u=<id>        play that universe (saved on this device, apart from the main game)
//   play.html?u=<id>&fresh=1  start a new run, ignoring the saved one
//   play.html?u=<id>&freeze=1 still frame: no ticking, no saving (screenshots)
//   play.html?u=<id>&seed=<n> seed for a new run
import { mount } from 'svelte';
import { UNIVERSES, universeById } from '../core/registry.ts';
import { Device } from '../ui/device.ts';
import '../ui/theme.css';
import Play from './Play.svelte';
import { browserPlayStore, SoloGame } from './solo-game.svelte.ts';

const params = new URLSearchParams(location.search);
const id = params.get('u') ?? '';
const sim = universeById(id);
const target = document.getElementById('play')!;

if (!sim) {
  document.title = "God's Computer · universes";
  target.innerHTML = '';
  const main = document.createElement('main');
  main.className = 'play-list';
  main.innerHTML = `<h1>Universes</h1><p class="dim">Each one is a whole game. Play any of them here on its own, without God's Computer around it.</p>`;
  if (id) {
    const p = document.createElement('p');
    p.className = 'bad';
    p.textContent = `No universe called "${id}".`;
    main.appendChild(p);
  }
  const list = document.createElement('ul');
  for (const u of [...UNIVERSES].sort((a, b) => a.tier - b.tier)) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `./play.html?u=${encodeURIComponent(u.id)}`;
    a.textContent = u.name;
    const meta = document.createElement('span');
    meta.className = 'mono dim';
    meta.textContent = ` ${u.file} · tier ${u.tier}`;
    const tag = document.createElement('p');
    tag.textContent = u.tagline;
    li.append(a, meta, tag);
    list.appendChild(li);
  }
  main.appendChild(list);
  const back = document.createElement('a');
  back.href = './';
  back.textContent = "Back to God's Computer";
  main.appendChild(back);
  target.appendChild(main);
  const style = document.createElement('style');
  style.textContent = `
    .play-list { max-width: 640px; margin: 0 auto; padding: 24px 16px; }
    .play-list h1 { margin: 0 0 8px; font-size: 22px; }
    .play-list ul { list-style: none; padding: 0; display: grid; gap: 14px; }
    .play-list li a, .play-list > a { color: var(--kw); font-size: 16px; min-height: 44px; display: inline-flex; align-items: center; }
    .play-list li p { margin: 2px 0 0; color: var(--dim); }
    .play-list .dim { color: var(--dim); }
    .play-list .bad { color: var(--bad); }
  `;
  document.head.appendChild(style);
} else {
  document.title = `${sim.name} · God's Computer`;
  const frozen = params.get('freeze') === '1';
  const fresh = params.get('fresh') === '1';
  const seedParam = Number(params.get('seed'));
  const store = frozen ? null : browserPlayStore(sim.id);
  if (fresh) store?.clear();
  const game = new SoloGame(sim, { store, frozen, seed: Number.isFinite(seedParam) && seedParam > 0 ? seedParam : undefined });
  const device = new Device();
  mount(Play, { target, props: { game, device, sim } });
  // Exposed for end-to-end tests and the dev console.
  (window as unknown as { __play: SoloGame }).__play = game;
}
