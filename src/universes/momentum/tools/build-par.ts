// Writes tracks/par.ts: each track's medal ratios and the bots' line plans.
//
//   node --experimental-strip-types src/universes/momentum/tools/build-par.ts
//
// Run it after build-tracks.ts, or after changing the bots or the physics.
// For the mid and good bots it first finds, greedily, the stretches (gates)
// where taking the safe line beats the fast one at that bot's skill (over
// seeds 1 to 15). Then it races the bots on 61 fresh seeds (100 to 160):
//
//   Gold    the time the mid bot beats one race in five (so a mid player
//           needs about five tries, the spec's "one more try" check)
//   Silver  the mid bot's median
//   Bronze  the novice's median
//
// each as a share of the developer time. Each (track, bot) runs in a child
// process, four at a time; the build takes seconds.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOT_DEFS, fallbackFor, type BotDef } from '../bots.sim.ts';
import { TRACK_COUNT, devTime, lineMarks, trackAt, trackData, type Par } from '../medals.sim.ts';
import { DEFAULT_RULES } from '../physics.sim.ts';
import { follow } from '../route.sim.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'tracks', 'par.ts');

/** Seeds for the plan search and for the medians (kept apart so the medians aren't fitted). */
export const PLAN_SEEDS = { from: 1, count: 15 };
export const PAR_SEEDS = { from: 100, count: 61 };
/** Gold is the mid bot's time at this quantile: it takes Gold about one race in five. */
export const GOLD_QUANTILE = 0.2;
/** Silver and Bronze are at least this far behind the medal above. */
const GAP = { silver: 1.05, bronze: 1.1 };
/** A plan change has to save this much median time to be kept. */
const MIN_GAIN = 0.05;

export function quantile(a: number[], q: number): number {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))]!;
}
export const median = (a: number[]): number => quantile(a, 0.5);

/** One bot's finish times on a track (240 for a DNF). */
export function times(index: number, def: BotDef, safeIn: readonly number[], from: number, count: number): number[] {
  const t: number[] = [];
  for (let s = from; s < from + count; s++) {
    const r = follow(trackAt(index), index, lineMarks(index, def.line), DEFAULT_RULES, def.skill, s, undefined, fallbackFor(index, def), safeIn);
    t.push(r.finished ?? 240);
  }
  return t;
}

/** The stretches where the safe line pays at this bot's skill (none for the novice, who is on it already). */
function planFor(index: number, def: BotDef): number[] {
  if (def.line === 'safe') return [];
  const gates = trackData(index).gates.length;
  let plan: number[] = [];
  let base = median(times(index, def, plan, PLAN_SEEDS.from, PLAN_SEEDS.count));
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < gates; k++) {
      const cand = plan.includes(k) ? plan.filter((x) => x !== k) : [...plan, k].sort((a, b) => a - b);
      const t = median(times(index, def, cand, PLAN_SEEDS.from, PLAN_SEEDS.count));
      if (t < base - MIN_GAIN) {
        plan = cand;
        base = t;
      }
    }
  }
  return plan;
}

interface Job {
  track: number;
  bot: string;
  safeIn: number[];
  median: number;
  gold: number;
}

function one(track: number, bot: string): Job {
  const def = BOT_DEFS.find((d) => d.id === bot)!;
  const safeIn = planFor(track, def);
  const t = times(track, def, safeIn, PAR_SEEDS.from, PAR_SEEDS.count);
  return { track, bot, safeIn, median: median(t), gold: quantile(t, GOLD_QUANTILE) };
}

const up3 = (x: number) => Math.ceil(x * 1000 - 1e-6) / 1000;

function main(): void {
  const oneAt = process.argv.indexOf('--one');
  if (oneAt >= 0) {
    process.stdout.write(JSON.stringify(one(Number(process.argv[oneAt + 1]), process.argv[oneAt + 2]!)));
    return;
  }
  const jobs: [number, string][] = [];
  for (const bot of ['good', 'mid', 'novice']) for (let i = 0; i < TRACK_COUNT; i++) jobs.push([i, bot]);
  const done: Job[] = [];
  let next = 0;
  const t0 = Date.now();
  const run = (): Promise<void> => {
    if (next >= jobs.length) return Promise.resolve();
    const [track, bot] = jobs[next++]!;
    return new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', fileURLToPath(import.meta.url), '--one', String(track), bot], { stdio: ['ignore', 'pipe', 'inherit'] });
      let text = '';
      child.stdout.on('data', (d) => (text += d));
      child.on('exit', (code) => {
        if (code !== 0) return reject(new Error(`track ${track} ${bot} failed`));
        done.push(JSON.parse(text) as Job);
        console.log(`${trackData(track).id} ${bot}: ${(JSON.parse(text) as Job).median.toFixed(2)} s (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
        resolve();
      });
    }).then(run);
  };
  void Promise.all([run(), run(), run(), run()]).then(() => {
    const par: Par[] = [];
    for (let i = 0; i < TRACK_COUNT; i++) {
      const dev = Math.ceil(devTime(i, DEFAULT_RULES) * 100 - 1e-6) / 100;
      const job = (bot: string) => done.find((j) => j.track === i && j.bot === bot)!;
      const gold = up3(job('mid').gold / dev);
      const silver = up3(Math.max(job('mid').median / dev, gold * GAP.silver));
      const bronze = up3(Math.max(job('novice').median / dev, silver * GAP.bronze));
      par.push({ gold, silver, bronze, safeIn: { mid: job('mid').safeIn, good: job('good').safeIn } });
    }
    const body = par.map((p, i) => `  // ${trackData(i).id}\n  ${JSON.stringify(p)},`).join('\n');
    writeFileSync(
      out,
      `// Generated by tools/build-par.ts. Do not edit by hand.\n// Medal times over the developer's (Gold: the mid bot's one-in-five time; Silver: its median;\n// Bronze: the novice's median; seeds ${PAR_SEEDS.from} to ${PAR_SEEDS.from + PAR_SEEDS.count - 1}),\n// and the gates from which the mid and good bots take the safe line.\nimport type { Par } from '../medals.sim.ts';\n\nexport const PAR: Par[] = [\n${body}\n];\n`,
    );
    console.log(`wrote ${out}`);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
