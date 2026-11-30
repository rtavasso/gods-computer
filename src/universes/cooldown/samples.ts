// Cooldown's samples: still frames for the gallery and fixtures for tests.
// Every one is played through the real engine; where a frame needs your side
// to play well, the Senior bot's brain plays it for you.
import { advance, dispatch, withUniverses, type Sample } from '../../core/sample-kit.ts';
import { createRng } from '../../core/rng.ts';
import type { GameState } from '../../core/state.ts';
import { MAP, TOWER, type HeroId } from './data.sim.ts';
import { heroOf, type Command, type Match } from './match.sim.ts';
import { newMem, think } from './bot.sim.ts';
import type { CooldownState } from './sim.ts';

const ID = 'cooldown';

function opened(seed = 7): GameState {
  const s = withUniverses(['hello-world', ID], seed);
  s.focus = ID;
  return s;
}

const cd = (s: GameState) => s.universes[ID]!.state as CooldownState;

function send(s: GameState, action: unknown): void {
  dispatch(s, { type: 'universe', universe: ID, action } as Parameters<typeof dispatch>[1]);
}

function start(s: GameState, hero: HeroId, tier: number): void {
  send(s, { type: 'start', hero, tier });
}

function cmd(s: GameState, c: Command): void {
  send(s, { type: 'cmd', cmd: c });
}

/** Plays your side with a bot's brain for `seconds` (or until the match ends). */
function autoplay(s: GameState, seconds: number, tier = 3, seed = 11): void {
  const mem = newMem();
  const rng = createRng(seed);
  const step = 0.2;
  for (let t = 0; t < seconds; t += step) {
    const m = cd(s).match as Match | null;
    if (!m || cd(s).screen !== 'match') return;
    for (const c of think(m, 0, tier, mem, rng)) cmd(s, c);
    advance(s, step);
  }
}

export const samples: readonly Sample[] = [
  {
    id: 'cooldown-select',
    title: 'Cooldown, choose a hero',
    checks:
      'The logo, two hero plates and their kits, and the ladder read at a glance; the Intern bot is beaten, the Junior bot is open and the Senior bot is locked with what unlocks it; one obvious button to start. No generic web look: cut plates, the game\'s own lettering. Nothing spills sideways at 360 px; every button is at least 44 px.',
    universe: ID,
    build: () => {
      const s = opened();
      const c = cd(s);
      c.unlocked = 2;
      c.tier = 2;
      c.record.aster = { games: 3, wins: 2, best: 1, kills: 9, deaths: 6, cs: 210, csChances: 330 };
      c.record.rook = { games: 1, wins: 0, best: 0, kills: 1, deaths: 3, cs: 51, csChances: 110 };
      return { state: s };
    },
  },
  {
    id: 'cooldown-shop',
    title: 'Cooldown, the shop at the start of a match',
    checks:
      'The shop opens by itself in the fountain with 500 gold; the suggested first item stands out; prices, stats and what you can afford are clear; on a phone it is a sheet over the bottom and the lane is still visible above it.',
    universe: ID,
    build: () => {
      const s = opened();
      start(s, 'aster', 1);
      advance(s, 0.6);
      return { state: s };
    },
  },
  {
    id: 'cooldown-laning',
    title: 'Cooldown, laning',
    checks:
      'Your hero (white outline) is with its wave; minion bars show which ones your next hit kills; the four keycaps show cooldowns and ranks; health, mana, level, gold and the score read at a glance; the minimap shows both waves. On touch: stick bottom left, attack and abilities in an arc bottom right, nothing overlapping.',
    universe: ID,
    build: () => {
      const s = opened();
      cd(s).unlocked = 2;
      start(s, 'rook', 2);
      autoplay(s, 80);
      return { state: s };
    },
  },
  {
    id: 'cooldown-tower',
    title: 'Cooldown, a fight under the enemy tower',
    checks:
      'You dove the bot under its outer tower: the tower has switched to you (a lock line and its range ring turn red), a Starbolt is in flight, numbers pop over the heroes. The danger is obvious at a glance.',
    universe: ID,
    build: () => {
      const s = opened();
      start(s, 'aster', 1);
      autoplay(s, 70);
      const m = cd(s).match!;
      const me = heroOf(m, 0);
      const foe = heroOf(m, 1);
      const tower = m.units.find((u) => u.kind === 'tower' && u.team === 1 && u.structure === 'outer')!;
      // The bot stands just inside its tower; you come in after it.
      foe.x = tower.x - 260;
      foe.y = 90;
      foe.target = 0;
      me.x = tower.x - TOWER.range + 120;
      me.y = 40;
      me.hp = me.maxHp;
      cmd(s, { type: 'attack', target: foe.id });
      advance(s, 0.9);
      if (me.alive) cmd(s, { type: 'cast', slot: 0, x: foe.x, y: foe.y });
      advance(s, 0.35);
      return { state: s };
    },
  },
  {
    id: 'cooldown-end',
    title: 'Cooldown, the end of a match',
    checks:
      'Victory against the Intern bot reads first, then the match in four numbers (takedowns and deaths, last hits with the share of those in reach, level, gold), the gold it paid God\'s Computer and the promotion; the next bot is the obvious next step, with rematch and choosing a hero beside it.',
    universe: ID,
    build: () => {
      const s = opened(5);
      start(s, 'aster', 1);
      autoplay(s, 25 * 60);
      if (cd(s).screen === 'match') send(s, { type: 'surrender' });
      return { state: s };
    },
  },
];

/** The lane's length, for tests that want to know a sample put things where it says. */
export const LANE = MAP.length;
