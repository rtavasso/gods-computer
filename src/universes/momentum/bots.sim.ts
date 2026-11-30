// The rival bots: route followers at four skills (the spec's "route bot at
// four skills with reaction delay and release-timing error"). The novice
// follows the calm safe line; the others follow the expert's line, late by
// their reaction delay and off by their timing error, and take the safe line
// through the stretches where that is faster at their skill. Where the line
// goes wrong they play by feel (route.sim.ts): climb chimneys, jump pits,
// hook anchors, and after two falls in one stretch take the safe way. They play only through
// actions, so a bot's race replays exactly; the view races the same skills
// as ghosts.
import type { UniverseBot } from '../../core/bot.ts';
import { nextU32 } from '../../core/rng.ts';
import { lineMarks, trackAt, type Line } from './medals.sim.ts';
import { Follower, type Mark, type Skill } from './route.sim.ts';
import { PAR } from './tracks/par.ts';
import type { Run } from './race.sim.ts';
import type { MomentumAction, MomentumState } from './sim.ts';

export interface BotDef {
  id: string;
  label: string;
  line: Line;
  skill: Skill;
}

/**
 * PROVISIONAL skills. Their typical times set Bronze (novice), Silver (mid)
 * and Gold (good); the perfect follower sets the Developer time.
 */
export const BOT_DEFS: readonly BotDef[] = [
  { id: 'novice', label: 'Novice: the safe line, a beat late', line: 'safe', skill: { delay: 0.1, jitter: 0.08, release: 0.1 } },
  { id: 'mid', label: 'Mid: the fast line, 40 ms late', line: 'expert', skill: { delay: 0.04, jitter: 0.035, release: 0.05 } },
  { id: 'good', label: 'Good: the fast line, 10 ms late', line: 'expert', skill: { delay: 0.01, jitter: 0.02, release: 0.02 } },
  { id: 'perfect', label: 'Perfect: the developer line', line: 'expert', skill: { delay: 0, jitter: 0, release: 0 } },
];

function isPerfect(def: BotDef): boolean {
  return def.skill.jitter === 0 && def.skill.delay === 0 && def.skill.release === 0;
}

/** The line an imperfect bot falls back to where it keeps falling: the safe one (none for the safe line itself). */
export function fallbackFor(track: number, def: BotDef): Mark[] | null {
  return def.line === 'safe' || isPerfect(def) ? null : lineMarks(track, 'safe');
}

/** Stretches of a track where this bot knows the safe line beats the fast one at its skill (tools/build-par.ts). */
export function safeInFor(track: number, def: BotDef): readonly number[] {
  return PAR[track]?.safeIn[def.id] ?? [];
}

/** A follower for this bot on this track. */
export function followerFor(track: number, def: BotDef, seed: number): Follower {
  return new Follower(lineMarks(track, def.line), def.skill, seed, fallbackFor(track, def), trackAt(track), safeInFor(track, def));
}

interface Memory {
  follower: Follower;
  tick: number;
  b: number;
}

function botFor(def: BotDef): UniverseBot<MomentumState, MomentumAction> {
  const memory = new WeakMap<Run, Memory>();
  return {
    id: def.id,
    label: def.label,
    decide(state, _ctx, rng) {
      switch (state.screen) {
        case 'select':
          return [{ action: { type: 'start', track: state.track } }];
        case 'results':
          return [{ action: { type: 'restart' } }];
        case 'race': {
          const run = state.run;
          if (!run) return [{ action: { type: 'menu' } }];
          if (state.paused) return [{ action: { type: 'resume' } }];
          let m = memory.get(run);
          if (!m) {
            m = { follower: followerFor(run.track, def, nextU32(rng)), tick: -1, b: run.held };
            memory.set(run, m);
          }
          // One decision per physics tick (TIME can make a step hold none or several).
          if (m.tick !== run.tick) {
            m.tick = run.tick;
            m.b = m.follower.next(run);
          }
          const pending = state.queue.length > 0 ? state.queue[state.queue.length - 1]! : run.held;
          return m.b !== pending ? [{ action: { type: 'input', b: m.b } }] : [];
        }
      }
    },
  };
}

export const BOTS: readonly UniverseBot<MomentumState, MomentumAction>[] = BOT_DEFS.map(botFor);
