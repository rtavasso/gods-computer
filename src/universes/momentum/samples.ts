// Momentum screens for the gallery, and fixtures for tests: track select,
// a run at speed, results, and the background runner.
import { Decimal, advance, dispatch, runInBackground, setConst, withUniverses, type Sample } from '../../core/sample-kit.ts';
import type { GameState } from '../../core/state.ts';
import { medalTimes, trackData } from './medals.sim.ts';
import { DEFAULT_RULES } from './physics.sim.ts';
import { momentum, rebuildRun, type MomentumState } from './sim.ts';

const ID = 'momentum';

function mo(s: GameState): MomentumState {
  return s.universes[ID]!.state as MomentumState;
}

function opened(seed = 7): GameState {
  const s = withUniverses(['hello-world', ID], seed);
  s.focus = ID;
  s.computer.compute = new Decimal(42_000);
  return s;
}

/** Give tracks medals and best times as if played (the bests replay the expert's line). */
export function withProgress(m: MomentumState, medals: number[]): void {
  medals.forEach((medal, i) => {
    const rec = m.records[i]!;
    const data = trackData(i);
    const inputs = data.routes?.expert ?? [];
    const run = rebuildRun(i, 1, DEFAULT_RULES, 0, inputs, Infinity);
    const t = run.finished ?? medalTimes(i, DEFAULT_RULES)[3]!;
    rec.medal = medal as MomentumState['records'][number]['medal'];
    rec.attempts = 3 + 2 * i;
    rec.finishes = medal > 0 ? 2 + i : 0;
    if (medal > 0) {
      rec.best = { time: t, splits: run.splits.slice(), inputs: inputs.slice(), seed: 1, countdown: 0, rules: { ...DEFAULT_RULES }, metres: run.metres, topSpeed: run.topSpeed };
      rec.bestAvg = run.metres / t;
    }
  });
}

/** The expert's run on a track, stopped `seconds` after "go". */
function midRace(m: MomentumState, track: number, seconds: number): void {
  const inputs = trackData(track).routes?.expert ?? [];
  m.screen = 'race';
  m.track = track;
  m.run = rebuildRun(track, 1, DEFAULT_RULES, 0, inputs, Math.round(seconds * 120));
}

export const samples: readonly Sample[] = [
  {
    id: 'momentum-select',
    title: 'Momentum, track select',
    checks: 'Six tracks with medals, best times and the next medal to chase; locked tracks say what opens them; readable at phone width.',
    universe: ID,
    build: () => {
      const s = opened();
      withProgress(mo(s), [3, 2, 1, 0, 0, 0]);
      return { state: s };
    },
  },
  {
    id: 'momentum-race',
    title: 'Momentum, a run at speed',
    checks: 'The runner reads at a glance against the course; the sky has warmed and speed lines show; clock, speed and the medal target are legible.',
    universe: ID,
    build: () => {
      const s = opened();
      const m = mo(s);
      withProgress(m, [2, 0, 0, 0, 0, 0]);
      midRace(m, 1, 6.2);
      return { state: s };
    },
  },
  {
    id: 'momentum-grapple',
    title: 'Momentum, on the grapple',
    checks: 'The rope, the anchor and the runner mid-swing are clear; the next anchor in reach is lit.',
    universe: ID,
    build: () => {
      const s = opened();
      const m = mo(s);
      withProgress(m, [3, 3, 2, 0, 0, 0]);
      midRace(m, 3, 3.1);
      return { state: s };
    },
  },
  {
    id: 'momentum-results',
    title: 'Momentum, results',
    checks: 'The time, the medal (shape and word, not colour alone), the gap to the best and the next medal read first; Race again is the obvious button.',
    universe: ID,
    build: () => {
      const s = opened();
      const m = mo(s);
      withProgress(m, [3, 2, 0, 0, 0, 0]);
      const best = m.records[1]!.best!;
      m.screen = 'results';
      m.track = 1;
      m.last = {
        track: 1,
        time: best.time,
        medal: 3,
        medalUp: true,
        newBest: true,
        prevBest: best.time + 1.84,
        falls: 0,
        topSpeed: best.topSpeed,
        metres: best.metres,
        splits: best.splits.slice(),
        unlocked: null,
      };
      return { state: s };
    },
  },
  {
    id: 'momentum-background',
    title: 'Momentum in the background',
    checks: 'The process list shows metres per second from the best average speed; past 40 m/s it says fragile.',
    universe: ID,
    build: () => {
      const s = opened();
      withProgress(mo(s), [3, 3, 2, 1, 0, 0]);
      setConst(s, ID, 'FRICTION', 6);
      runInBackground(s, ID);
      dispatch(s, { type: 'focus', universe: 'hello-world' });
      advance(s, 5);
      return { state: s };
    },
  },
];

void momentum;
