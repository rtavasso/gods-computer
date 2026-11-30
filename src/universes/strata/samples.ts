// Strata's still frames for the gallery (gallery.html) and fixtures for
// tests. Each one is played by the progression bot through the real rules,
// then set up for the scene it shows: the surface by day, a lit cave, a
// night attack, the workbench panel and the furnace.
import { withUniverses, type Sample } from '../../core/sample-kit.ts';
import { runBot, type Solo } from '../../core/solo.ts';
import type { GameState } from '../../core/state.ts';
import { STRATA_BOTS } from './bot.sim.ts';
import { strata, type StrataAction, type StrataState } from './sim.ts';
import { addItem, countItem } from './state.sim.ts';
import { H, T, W, tileDef } from './tiles.sim.ts';

const ID = 'strata';
const SEED = 7;
const FRAME = 1 / 60;
const bot = STRATA_BOTS.find((b) => b.id === 'progress') ?? STRATA_BOTS[0]!;

type Run = Solo<StrataState, StrataAction>;

function played(seconds: number): Run {
  return runBot(strata, { seed: SEED }, bot, seconds, 1).solo;
}

function step(run: Run, seconds: number, until?: (s: StrataState) => boolean): void {
  for (let t = 0; t < seconds; t += FRAME) {
    run.step(FRAME);
    if (until?.(run.state)) return;
  }
}

/** Puts a played run into a game with Strata open. */
function into(run: Run): GameState {
  const s = withUniverses(['hello-world', ID], SEED);
  const slot = s.universes[ID]!;
  slot.state = run.slot.state;
  slot.rng = run.slot.rng;
  s.focus = ID;
  return s;
}

function still(run: Run): void {
  run.act({ type: 'input', left: false, right: false, jump: false, down: false });
  run.act({ type: 'aim', x: null, y: null, mining: false });
}

/** Takes an item in hand, moving it into the hotbar first if it's in the pack. */
function selectItem(run: Run, id: string): void {
  let k = run.state.inv.findIndex((st) => st?.id === id);
  if (k < 0) return;
  if (k >= 10) {
    run.act({ type: 'swap', a: k, b: 9 });
    k = 9;
  }
  run.act({ type: 'select', slot: k });
}

/** A natural cave near the player with a floor to stand on and room around it. */
function findCave(s: StrataState): { x: number; y: number } | null {
  const w = s.world!;
  const solid = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || tileDef(w.tiles[y * W + x]!).solid;
  let best: { x: number; y: number; score: number } | null = null;
  for (let y = 88; y < 130; y++) {
    for (let x = 150; x < 250; x++) {
      if (solid(x, y) || solid(x, y - 1) || !solid(x, y + 1)) continue;
      let open = 0;
      for (let dy = -6; dy <= 1; dy++) for (let dx = -9; dx <= 9; dx++) if (!solid(x + dx, y + dy)) open++;
      const score = open - Math.abs(x - s.player.x) * 0.2;
      if (open > 55 && open < 120 && (!best || score > best.score)) best = { x, y, score };
    }
  }
  return best;
}

/** Torches on walls and floors around a spot, spread out, as a player lighting a cave would. */
function lightUp(run: Run, at: { x: number; y: number }, n: number): void {
  const s = run.state;
  const w = s.world!;
  addItem(s.inv, 'torch', n + 4);
  selectItem(run, 'torch');
  const spots: { x: number; y: number; d: number }[] = [];
  for (let dy = -3; dy <= 1; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dy);
      if (d < 1.5 || d > 4) continue;
      if (w.tiles[(at.y + dy) * W + at.x + dx] === T.AIR) spots.push({ x: at.x + dx, y: at.y + dy, d });
    }
  }
  // Furthest first, so the light spreads across the cave.
  spots.sort((a, b) => b.d - a.d || a.x - b.x);
  const placed: { x: number; y: number }[] = [];
  for (const p of spots) {
    if (placed.length >= n) break;
    if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 3)) continue;
    if (run.act({ type: 'place', x: p.x, y: p.y }).ok) placed.push(p);
  }
}

/** Moves the player, as a sample's stage direction (no fall from where they were). */
function stand(run: Run, x: number, feet: number): void {
  const p = run.state.player;
  p.x = x;
  p.y = feet;
  p.vx = 0;
  p.vy = 0;
  p.peak = feet;
  p.ground = true;
}

/** Puts a carried item down beside the player, on the first spot that takes it. */
function setDown(run: Run, id: string): boolean {
  const s = run.state;
  if (countItem(s.inv, id) === 0) addItem(s.inv, id, 1);
  selectItem(run, id);
  const px = Math.floor(s.player.x);
  const feet = Math.floor(s.player.y - 0.5);
  for (const dx of [2, -2, 3, -3, 1, -1]) for (const dy of [0, -1, 1]) if (run.act({ type: 'place', x: px + dx, y: feet + dy }).ok) return true;
  return false;
}

/** A spot on open, level ground near spawn: solid underfoot, air above, both sides level. */
function levelGround(s: StrataState): { x: number; feet: number } {
  const w = s.world!;
  const top = (x: number) => {
    for (let y = 1; y < H; y++) if (tileDef(w.tiles[y * W + x]!).solid) return y;
    return H;
  };
  const sx = Math.floor(s.spawn!.x);
  for (const dx of [-3, 3, -4, 4, -5, 5, -2, 2, -6, 6]) {
    const x = sx + dx;
    const y = top(x);
    if (top(x - 1) === y && top(x + 1) === y && top(x - 2) === y && top(x + 2) === y) return { x: x + 0.5, feet: y };
  }
  return { x: s.spawn!.x, feet: s.spawn!.y };
}

/** Early morning on the surface, the first tools made and the bench set down. */
function dayRun(): Run {
  const run = played(8);
  still(run);
  const spot = levelGround(run.state);
  stand(run, spot.x, spot.feet);
  step(run, 0.3);
  setDown(run, 'workbench');
  step(run, 0.3);
  return run;
}

export const samples: readonly Sample[] = [
  {
    id: 'strata-day',
    title: 'Strata, the surface by day',
    checks:
      'Morning on the surface: grass, trees and the workbench just built; hills behind. The hotbar holds the first tools, hearts are full, and the clock says when night comes. Nothing looks like a web page: every letter and frame is the game’s own pixel art.',
    universe: ID,
    build: () => {
      const run = dayRun();
      selectItem(run, 'wood_pick');
      return { state: into(run) };
    },
  },
  {
    id: 'strata-cave',
    title: 'Strata, a lit cave',
    checks:
      'Underground in a cave lit by torches: warm light falls off over about seven tiles and the rock beyond goes dark; cave walls show behind the open space; ore reads against stone. Depth shows in the status line.',
    universe: ID,
    build: () => {
      const run = played(70);
      still(run);
      const cave = findCave(run.state);
      if (cave) {
        stand(run, cave.x + 0.5, cave.y + 1);
        run.state.player.hp = 20;
        lightUp(run, cave, 3);
      }
      step(run, 0.6);
      selectItem(run, 'stone_pick');
      return { state: into(run) };
    },
  },
  {
    id: 'strata-night',
    title: 'Strata, crawlers at night',
    checks:
      'Night in the open with no light: the sky is dark, the land barely shows, and crawlers close in with glowing eyes. A heart or two lost; the clock counts to dawn. It should feel dangerous without being unreadable.',
    universe: ID,
    build: () => {
      const run = dayRun();
      const s = run.state;
      s.clock = Math.floor(s.clock) + 0.7;
      selectItem(run, 'stone_sword');
      const near = (st: StrataState) => st.crawlers.some((c) => Math.hypot(c.x - st.player.x, c.y - (st.player.y - 1)) < 2.5) && st.player.hp < 20;
      step(run, 40, near);
      return { state: into(run) };
    },
  },
  {
    id: 'strata-craft',
    title: 'Strata, the workbench',
    checks:
      'The workbench panel: the pack (its first row is the hotbar) and the recipe list, what can be made first with a MAKE button, what needs more greyed with its ingredients. Readable at phone width, every target at least 40 px.',
    universe: ID,
    build: () => {
      const run = dayRun();
      addItem(run.state.inv, 'stone', 12);
      addItem(run.state.inv, 'coal', 3);
      run.act({ type: 'open', panel: 'craft' });
      return { state: into(run) };
    },
  },
  {
    id: 'strata-furnace',
    title: 'Strata, the furnace',
    checks: 'The furnace panel mid-smelt: ore in, coal burning, the arrow part filled, bars waiting in the output.',
    universe: ID,
    build: () => {
      const run = played(72);
      still(run);
      const s = run.state;
      if (!s.furnaces.length && countItem(s.inv, 'furnace') === 0) addItem(s.inv, 'furnace', 1);
      let f = s.furnaces.find((k) => Math.hypot((k.at % W) + 0.5 - s.player.x, Math.floor(k.at / W) + 0.5 - s.player.y) < 4);
      if (!f && setDown(run, 'furnace')) f = s.furnaces[s.furnaces.length - 1];
      if (f) {
        f.input = { id: 'iron_ore', n: 4 };
        f.fuel = { id: 'coal', n: 2 };
        f.out = { id: 'iron_bar', n: 2 };
        step(run, 2.2);
        run.act({ type: 'open', panel: 'furnace', at: f.at });
      }
      return { state: into(run) };
    },
  },
];
