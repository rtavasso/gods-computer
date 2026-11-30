// Bots playing inside the computer: the balance script and e2e flows use
// this to play a universe the way a person would, through the same actions
// the screen sends. (For one universe alone, see `runBot` in solo.ts.)
import type { UniverseBot } from './bot.ts';
import { advance, contextFor, dispatch, stepSize } from './engine.ts';
import { universeById } from './registry.ts';
import type { RngState } from './rng.ts';
import { botInputs } from './solo.ts';
import type { GameState } from './state.ts';

/**
 * Open a universe and let a bot play it for `seconds`, stepping the whole
 * computer as the screen would. Returns the number of inputs made.
 */
export function playInComputer(state: GameState, id: string, bot: UniverseBot, seconds: number, rng: RngState): number {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot?.unlocked) return 0;
  if (state.focus !== id) dispatch(state, { type: 'focus', universe: id });
  if (state.paused) dispatch(state, { type: 'pause', on: false });
  let elapsed = 0;
  let count = 0;
  while (elapsed < seconds - 1e-9) {
    const h = Math.min(stepSize(state), seconds - elapsed);
    const live = state.universes[id]!;
    for (const input of botInputs(bot, live.state, contextFor(state, live), rng, h, elapsed)) {
      dispatch(state, { type: 'universe', universe: id, action: input.action, at: input.at });
      count++;
    }
    advance(state, h, h);
    elapsed += h;
  }
  return count;
}
