// Number Line balance, from the spec's timing bots (σ 20, 40 and 70 ms of
// human-like error, sloppier on a track they haven't practised). Each bot
// plays each of the 12 tracks several times in a row, on three setlists.
//   - σ20 clears all twelve.
//   - σ70 clears every 1★ track, hitting at least 80% of the notes once
//     it has practised it (its last five of ten tries), and can't clear at
//     least one 4★ track.
//   - σ40's hit rate falls as the stars rise (Spearman ≤ −0.8).
//   - σ40 needs 2 to 6 attempts to first clear each 3★ track.
import { describe, expect, it } from 'vitest';
import { createRng, deriveSeed } from '../../src/core/rng.ts';
import { Solo, botInputs } from '../../src/core/solo.ts';
import { timingBot } from '../../src/universes/number-line/bot.sim.ts';
import { numberLine, type NLAction, type NLState } from '../../src/universes/number-line/sim.ts';
import { TARGET_RULES, TRACK_COUNT, starsUnder } from '../../src/universes/number-line/setlist.sim.ts';

const SEEDS = [1, 2, 3];
const ATTEMPTS = 6;

interface Attempt {
  cleared: boolean;
  hits: number;
  misses: number;
}

/** A bot plays one track `n` times in a row, every band open. */
function campaign(seed: number, sigma: number, track: number, n: number): Attempt[] {
  const solo = new Solo<NLState, NLAction>(numberLine, { seed });
  for (const r of solo.state.records) r.clears = 1;
  const bot = timingBot({ sigma, track }, () => true);
  const rng = createRng(deriveSeed(1, `bot:${bot.id}`));
  const out: Attempt[] = [];
  let seen: unknown = null;
  for (let guard = 0; out.length < n && guard < 400_000; guard++) {
    const h = solo.stepSize;
    for (const input of botInputs(bot, solo.state, solo.context(), rng, h, solo.time)) solo.act(input.action, input.at);
    solo.step(h);
    const r = solo.state.result;
    if (r && r !== seen) {
      seen = r;
      out.push({ cleared: r.end === 'cleared', hits: r.counts[0] + r.counts[1] + r.counts[2], misses: r.counts[3] });
    }
  }
  return out;
}

function spearman(xs: readonly number[], ys: readonly number[]): number {
  const rank = (v: readonly number[]) => {
    const idx = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
    const r = new Array<number>(v.length);
    for (let i = 0; i < idx.length; ) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++;
      for (let k = i; k <= j; k++) r[idx[k]![1]] = (i + j) / 2;
      i = j + 1;
    }
    return r;
  };
  const a = rank(xs);
  const b = rank(ys);
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i]! - ma) * (b[i]! - mb);
    da += (a[i]! - ma) ** 2;
    db += (b[i]! - mb) ** 2;
  }
  return num / Math.sqrt(da * db);
}

const hitRate = (runs: readonly Attempt[]) => {
  const h = runs.reduce((s, r) => s + r.hits, 0);
  const m = runs.reduce((s, r) => s + r.misses, 0);
  return h / Math.max(1, h + m);
};
const firstClear = (runs: readonly Attempt[]) => runs.findIndex((r) => r.cleared) + 1;

// Each check plays dozens of full songs; a CI machine takes several seconds.
const SLOW = 60_000;

describe.each(SEEDS)('setlist from seed %i', (seed) => {
  const stateSeed = new Solo<NLState, NLAction>(numberLine, { seed }).state.seed;
  const stars = Array.from({ length: TRACK_COUNT }, (_, i) => starsUnder(stateSeed, i, TARGET_RULES));

  it('σ20 clears all twelve tracks', () => {
    for (let i = 0; i < TRACK_COUNT; i++) {
      expect(firstClear(campaign(seed, 20, i, ATTEMPTS)), `track ${i + 1}, ${stars[i]!.toFixed(2)}★`).toBeGreaterThan(0);
    }
  }, SLOW);

  it('σ70 clears every 1★ track with at least 80% hits, and fails at least one 4★ track', () => {
    let failedFour = 0;
    for (let i = 0; i < TRACK_COUNT; i++) {
      const s = stars[i]!;
      if (s < 1.5) {
        // Practised: its first tries are 45% sloppier (bot.sim.ts), the fifth on about as good as it gets.
        const runs = campaign(seed, 70, i, 10).slice(5);
        const clears = runs.filter((r) => r.cleared);
        expect(clears.length, `track ${i + 1}, ${s.toFixed(2)}★`).toBeGreaterThan(0);
        expect(hitRate(clears), `track ${i + 1} hits on its clears`).toBeGreaterThanOrEqual(0.8);
      } else if (s >= 3.75) {
        if (firstClear(campaign(seed, 70, i, ATTEMPTS)) === 0) failedFour++;
      }
    }
    expect(failedFour).toBeGreaterThan(0);
  }, SLOW);

  it('σ40 hits less as the stars rise, and needs 2 to 6 tries at each 3★ track', () => {
    const rates: number[] = [];
    for (let i = 0; i < TRACK_COUNT; i++) {
      const runs = campaign(seed, 40, i, ATTEMPTS);
      rates.push(hitRate(runs));
      if (stars[i]! >= 2.5 && stars[i]! < 3.5) {
        const first = firstClear(runs);
        expect(first, `track ${i + 1}, ${stars[i]!.toFixed(2)}★: first clear on try ${first}`).toBeGreaterThanOrEqual(2);
        expect(first).toBeLessThanOrEqual(6);
      }
    }
    expect(stars.filter((s) => s >= 2.5 && s < 3.5).length).toBeGreaterThanOrEqual(2);
    expect(spearman(stars, rates)).toBeLessThanOrEqual(-0.8);
  }, SLOW);
});
