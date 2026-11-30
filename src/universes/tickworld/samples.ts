// Tickworld screens for the gallery, and fixtures for tests. Each one is
// played into through the real engine (walk, click, wait), not painted on,
// so it stays true to the rules.
import { advance, dispatch, runInBackground, withUniverses, type Sample } from '../../core/sample-kit.ts';
import type { GameState } from '../../core/state.ts';
import { SKILLS, XP_AT, type SkillId } from './data.sim.ts';
import type { TwState } from './rules.sim.ts';
import type { TwAction } from './sim.ts';
import { NPCS, OBJECTS } from './world.sim.ts';

const ID = 'tickworld';
const TICK = 0.6;

function opened(seed = 7): GameState {
  const s = withUniverses(['hello-world', ID], seed);
  s.focus = ID;
  const t = tw(s);
  t.away = null;
  t.report = null;
  return s;
}

const tw = (s: GameState): TwState => s.universes[ID]!.state as TwState;
const act = (s: GameState, action: TwAction): void => {
  dispatch(s, { type: 'universe', universe: ID, action });
};
const obj = (id: string): number => OBJECTS.findIndex((o) => o.id === id);
const npc = (id: string): number => NPCS.findIndex((n) => n.id === id);

/** XP to sit a little way into a level. */
function setLevels(t: TwState, lv: Partial<Record<SkillId, number>>): void {
  SKILLS.forEach((sk, i) => {
    const l = lv[sk];
    if (l === undefined) return;
    const lo = XP_AT[l] ?? 0;
    const hi = XP_AT[l + 1] ?? lo;
    t.xp[i] = Math.round(lo + (hi - lo) * 0.4);
  });
}

/** Tick the world until `done`, at most `max` ticks. */
function until(s: GameState, done: (t: TwState) => boolean, max = 400): void {
  for (let i = 0; i < max && !done(tw(s)); i++) advance(s, TICK);
}

/** Keep gathering from these (moving on when one is used up) until a fresh XP drop lands mid-swing. */
function gatherUntilDrop(s: GameState, ids: string[], skill: SkillId): void {
  for (let i = 0; i < 400; i++) {
    const t = tw(s);
    if (t.p.task?.k === 'gather' && freshXp(t, skill)) return;
    if (!t.p.task && !t.queue.length) {
      const o = ids.map(obj).find((k) => t.gone[k] === undefined);
      if (o !== undefined) act(s, { t: 'obj', o });
    }
    advance(s, TICK);
  }
}

function put(t: TwState, x: number, y: number): void {
  t.p.x = x;
  t.p.y = y;
  t.p.task = null;
}

function give(t: TwState, items: [string, number][]): void {
  for (const [id, n] of items) {
    const i = t.inv.findIndex((it) => it === null);
    if (i < 0) return;
    t.inv[i] = { id, n };
  }
}

const freshXp = (t: TwState, skill: SkillId): boolean => t.fx.some((e) => e.k === 'xp' && e.skill === skill && t.tick - e.tick === 1);

export const samples: readonly Sample[] = [
  {
    id: 'tickworld-chop',
    title: 'Tickworld, chopping pines',
    checks: 'You swing at a pine west of the village; an XP drop rises to the counter; the strike ring under you shows the rhythm; logs in the pack. Pixel art throughout, nothing that looks like a web page.',
    universe: ID,
    build: () => {
      const s = opened();
      const t = tw(s);
      setLevels(t, { woodcutting: 8, firemaking: 4, fishing: 3 });
      give(t, [
        ['pine_log', 1],
        ['pine_log', 1],
        ['pine_log', 1],
      ]);
      put(t, 22, 37);
      gatherUntilDrop(s, ['pine-15', 'pine-17', 'pine-21', 'pine-16'], 'woodcutting');
      return { state: s };
    },
  },
  {
    id: 'tickworld-full-pack',
    title: 'Tickworld, a full pack at the shore',
    checks: 'Every pack slot is full of fish and logs; the chat says there is no room; the pack shows 0 free.',
    universe: ID,
    build: () => {
      const s = opened(11);
      const t = tw(s);
      setLevels(t, { woodcutting: 14, fishing: 11, cooking: 6 });
      const fill: [string, number][] = [];
      for (let i = 0; i < 28; i++) fill.push([i < 9 ? 'raw_silverfin' : i < 15 ? 'silverfin' : i < 20 ? 'oak_log' : 'pine_log', 1]);
      t.inv = t.inv.map(() => null);
      t.inv[0] = { id: 'net', n: 1 };
      t.inv[1] = { id: 'coins', n: 140 };
      give(t, fill.slice(2));
      put(t, 34, 53);
      act(s, { t: 'obj', o: obj('spot-net-2') });
      until(s, (x) => x.msgs.some((m) => /full|room/i.test(m.text)), 60);
      return { state: s };
    },
  },
  {
    id: 'tickworld-bank',
    title: 'Tickworld, the bank',
    checks: 'The bank is open over the village: items in sea-glass slots with counts, withdraw amounts, Deposit pack, a close button; the pack beside it.',
    universe: ID,
    build: () => {
      const s = opened();
      const t = tw(s);
      setLevels(t, { woodcutting: 18, mining: 12, fishing: 15, smithing: 8 });
      t.bank = { pine_log: 214, oak_log: 37, copper_ore: 56, tin_ore: 49, bronze_bar: 12, raw_silverfin: 3, silverfin: 88, coins: 1240, iron_ore: 7, thornback_hide: 14, bronze_sword: 1 };
      give(t, [
        ['oak_log', 1],
        ['oak_log', 1],
        ['copper_ore', 1],
        ['silverfin', 1],
      ]);
      put(t, 32, 41);
      act(s, { t: 'obj', o: obj('booth-1') });
      until(s, (x) => x.ui === 'bank', 40);
      advance(s, TICK);
      return { state: s };
    },
  },
  {
    id: 'tickworld-combat',
    title: 'Tickworld, fighting a boar',
    checks: 'You trade blows with a boar in the northern woods: hit splats with numbers, health bars over both of you, the health orb going down.',
    universe: ID,
    build: () => {
      const s = opened(5);
      const t = tw(s);
      setLevels(t, { attack: 14, strength: 13, defence: 10, hitpoints: 15 });
      t.eq.weapon = 'bronze_sword';
      t.eq.shield = 'bronze_shield';
      t.p.hp = 15;
      give(t, [
        ['silverfin', 1],
        ['silverfin', 1],
        ['silverfin', 1],
      ]);
      const boar = t.mobs.findIndex((m) => m.type === 'boar');
      const b = t.mobs[boar]!;
      put(t, b.x + 2, b.y + 1);
      act(s, { t: 'mob', m: boar });
      // Until both sides have landed something this tick or the last.
      until(s, (x) => {
        const hits = x.fx.filter((e) => e.k === 'hit' && x.tick - e.tick <= 1);
        return hits.some((e) => e.k === 'hit' && e.on === 'you') && hits.some((e) => e.k === 'hit' && e.on === 'mob' && e.dmg > 0) && x.p.hp < 15;
      }, 200);
      return { state: s };
    },
  },
  {
    id: 'tickworld-quest',
    title: 'Tickworld, the keeper asks for help',
    checks: 'Keeper Ilse’s dialog on torn paper: her portrait, her lines, numbered answers; the lighthouse behind.',
    universe: ID,
    build: () => {
      const s = opened();
      const t = tw(s);
      setLevels(t, { woodcutting: 10, fishing: 6 });
      const k = NPCS[npc('keeper')]!;
      put(t, k.x, k.y + 3);
      act(s, { t: 'npc', n: npc('keeper'), op: 'talk' });
      until(s, (x) => x.dialog !== null, 40);
      act(s, { t: 'choose', i: 0 });
      advance(s, TICK);
      return { state: s };
    },
  },
  {
    id: 'tickworld-skills',
    title: 'Tickworld, skills after an evening',
    checks: 'The skills tab: ten skills with levels and progress bars, the total; a level-up banner for Woodcutting; you mining by the hills.',
    universe: ID,
    build: () => {
      const s = opened(3);
      const t = tw(s);
      setLevels(t, { attack: 17, strength: 16, defence: 12, hitpoints: 18, woodcutting: 25, fishing: 19, mining: 14, firemaking: 21, cooking: 15, smithing: 9 });
      t.tab = 'skills';
      t.p.hp = 18;
      put(t, 47, 30);
      gatherUntilDrop(s, ['copper-3', 'copper-1', 'copper-2', 'copper-4'], 'mining');
      t.fx.push({ k: 'level', tick: t.tick, skill: 'woodcutting', level: 25 });
      return { state: s };
    },
  },
  {
    id: 'tickworld-away',
    title: 'Tickworld, back after two hours',
    checks: 'A letter from the island: what you gathered and what you learned while you were away, and a button back to work.',
    universe: ID,
    build: () => {
      const s = opened(9);
      const t = tw(s);
      setLevels(t, { woodcutting: 16, fishing: 9 });
      put(t, 22, 37);
      act(s, { t: 'obj', o: obj('pine-15') });
      advance(s, 30);
      // Leave it running behind the computer for two hours, then come back.
      runInBackground(s, ID);
      s.focus = null;
      advance(s, 7200);
      s.focus = ID;
      advance(s, TICK);
      return { state: s };
    },
  },
];
