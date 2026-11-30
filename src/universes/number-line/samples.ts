// Number Line screens for the gallery (and the CI screenshots), built through
// the real engine. The songs in them are played by the universe's own timing
// bots, so combos, health and histograms look the way a real run does.
import { Decimal, advance, dispatch, runInBackground, setConst, withUniverses, type Sample } from '../../core/sample-kit.ts';
import { botInputs } from '../../core/solo.ts';
import { contextFor } from '../../core/engine.ts';
import { createRng } from '../../core/rng.ts';
import type { GameState } from '../../core/state.ts';
import { timingBot } from './bot.sim.ts';
import { numberLine, type NLAction, type NLState } from './sim.ts';

const ID = 'number-line';

function nl(s: GameState): NLState {
  return s.universes[ID]!.state as NLState;
}

function act(s: GameState, action: NLAction): void {
  dispatch(s, { type: 'universe', universe: ID, action });
}

/** Number Line written and open, with this many tracks cleared at these accuracies. */
function opened(clears: readonly number[] = [], seed = 7): GameState {
  const s = withUniverses(['hello-world', ID], seed);
  dispatch(s, { type: 'focus', universe: ID });
  s.computer.compute = new Decimal(42_000);
  const st = nl(s);
  clears.forEach((acc, i) => {
    const r = st.records[i]!;
    r.attempts = 2 + (i % 3);
    r.clears = 1 + (i % 2);
    r.bestAcc = acc;
    r.bestScore = Math.round(acc * 90_000 + i * 1234);
    r.bestCombo = 40 + i * 17;
    r.bestGrade = acc >= 0.95 ? 'S' : acc >= 0.9 ? 'A' : acc >= 0.8 ? 'B' : acc >= 0.7 ? 'C' : 'D';
    r.starsA = acc >= 0.9 ? 1.1 : 0;
  });
  return s;
}

/** Let a timing bot play the open song until `stop` holds or `seconds` run out. */
function botPlays(s: GameState, sigma: number, track: number, seconds: number, stop: (st: NLState) => boolean = () => false): void {
  const bot = timingBot({ sigma, track, retry: false }, () => true);
  const rng = createRng(1234);
  let t = 0;
  const h = 1 / numberLine.realtime!.hz;
  while (t < seconds && !stop(nl(s))) {
    const slot = s.universes[ID]!;
    for (const input of botInputs(bot, slot.state as NLState, contextFor(s, slot), rng, h, t)) {
      dispatch(s, { type: 'universe', universe: ID, action: input.action, at: input.at });
    }
    advance(s, h, h);
    t += h;
  }
}

export const samples: readonly Sample[] = [
  {
    id: 'line-setlist',
    title: 'Number Line, the setlist',
    checks: 'Twelve tracks in four bands; stars, best grade and what opens the next band read at a glance. Locked tracks look locked.',
    universe: ID,
    build: () => {
      const s = opened([0.93, 0.86, 0.97, 0.78]);
      nl(s).lastTrack = 4;
      return { state: s };
    },
  },
  {
    id: 'line-play',
    title: 'Number Line, a dense song',
    checks: 'The number line, notes as numerals counting down to 0, a hold bar, the last judgement, combo and health. Nothing else competes.',
    universe: ID,
    build: () => {
      const s = opened([0.95, 0.91, 0.9, 0.88, 0.86, 0.85, 0.84, 0.83, 0.82]);
      act(s, { type: 'start', track: 10 });
      botPlays(s, 12, 10, 38);
      return { state: s };
    },
  },
  {
    id: 'line-results',
    title: 'Number Line, results',
    checks: 'Grade, accuracy, judgement counts and the timing histogram ("ms early on average"); retry is one key and says which.',
    universe: ID,
    build: () => {
      const s = opened([0.95, 0.91, 0.9]);
      act(s, { type: 'start', track: 3 });
      botPlays(s, 22, 3, 200, (st) => st.result !== null);
      return { state: s };
    },
  },
  {
    id: 'line-calibrate',
    title: 'Number Line, calibration',
    checks: 'Tap along with 16 clicks; the taps so far and the offset they give are clear, and so is how to stop.',
    universe: ID,
    build: () => {
      const s = opened([0.93]);
      act(s, { type: 'calibrate' });
      for (const ms of [31, 18, 26, 22, 40, 19, 24, 28, 21]) act(s, { type: 'calTap', ms });
      return { state: s };
    },
  },
  {
    id: 'line-background',
    title: 'Number Line in the background, running hot',
    checks: 'The process list shows beats a second from the setlist playing itself, and that TEMPO past ×1.5 is filling instability.',
    universe: ID,
    build: () => {
      const s = opened([0.95, 0.92, 0.9, 0.86, 0.84]);
      runInBackground(s, ID);
      setConst(s, ID, 'TEMPO', 6);
      dispatch(s, { type: 'focus', universe: 'hello-world' });
      advance(s, 12);
      return { state: s };
    },
  },
];
