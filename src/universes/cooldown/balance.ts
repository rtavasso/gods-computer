// Cooldown's balance run: bots against bots, headless, checked against the
// spec's targets. Run it with
//   node --experimental-strip-types --no-warnings src/universes/cooldown/balance.ts [scale]
// where scale (default 1) multiplies the number of matches (1 = 400 each way
// for the hero check). It spreads matches over worker threads and prints a
// table and one pass/fail line per target. Not part of the game build.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { HZ, type HeroId } from './data.sim.ts';
import { DEFAULT_RULES, summarize, type Rules } from './match.sim.ts';
import { playOut } from './bot.sim.ts';

interface Job {
  seed: number;
  heroes: [HeroId, HeroId];
  tiers: [number, number];
  rules: Rules;
}

interface Result {
  winner: number;
  seconds: number;
  maxStuck: number;
  cs: [number, number];
  chances: [number, number];
  heroes: [HeroId, HeroId];
  tiers: [number, number];
  ms: number;
}

function run(j: Job): Result {
  const t0 = performance.now();
  const m = playOut(j.seed, j.heroes, j.tiers, j.rules);
  const a = summarize(m, 0);
  const b = summarize(m, 1);
  return {
    winner: m.winner,
    seconds: m.tick / HZ,
    maxStuck: m.stats.maxStuck,
    cs: [a.cs, b.cs],
    chances: [a.csChances, b.csChances],
    heroes: j.heroes,
    tiers: j.tiers,
    ms: performance.now() - t0,
  };
}

if (!isMainThread) {
  const jobs = workerData as Job[];
  parentPort!.postMessage(jobs.map(run));
} else {
  const scale = Number(process.argv[2] ?? 1) || 1;
  const n = (k: number) => Math.max(2, Math.round(k * scale));
  const groups: { name: string; jobs: Job[] }[] = [];
  const eachWay = (name: string, count: number, tiers: [number, number], rules: Rules, seed: number) => {
    const jobs: Job[] = [];
    for (let i = 0; i < count; i++) {
      jobs.push({ seed: seed + i, heroes: ['aster', 'rook'], tiers, rules });
      jobs.push({ seed: seed + 50_000 + i, heroes: ['rook', 'aster'], tiers, rules });
    }
    groups.push({ name, jobs });
  };
  const ladder = (name: string, count: number, hi: number, seed: number) => {
    const jobs: Job[] = [];
    const H: HeroId[] = ['aster', 'rook'];
    for (let i = 0; i < count; i++) {
      const heroes: [HeroId, HeroId] = [H[i % 2]!, H[(i >> 1) % 2]!];
      // The stronger bot plays blue on even matches, orange on odd ones.
      const tiers: [number, number] = i % 3 === 0 ? [hi - 1, hi] : [hi, hi - 1];
      jobs.push({ seed: seed + i, heroes, tiers, rules: DEFAULT_RULES });
    }
    groups.push({ name, jobs });
  };
  eachWay('t3 v t3', n(400), [3, 3], DEFAULT_RULES, 100_000);
  eachWay('t2 v t2', n(100), [2, 2], DEFAULT_RULES, 200_000);
  eachWay('t1 v t1', n(100), [1, 1], DEFAULT_RULES, 300_000);
  ladder('t2 v t1', n(200), 2, 400_000);
  ladder('t3 v t2', n(200), 3, 500_000);
  eachWay('t3 v t3, COOLDOWN 20%', n(150), [3, 3], { ...DEFAULT_RULES, cd: 0.2 }, 600_000);

  const all = groups.flatMap((g, gi) => g.jobs.map((j) => ({ gi, j })));
  const threads = Math.max(1, availableParallelism());
  const chunks: { gi: number; j: Job }[][] = Array.from({ length: threads }, () => []);
  all.forEach((x, i) => chunks[i % threads]!.push(x));
  const t0 = performance.now();
  const results = await Promise.all(
    chunks.map(
      (c) =>
        new Promise<{ gi: number; r: Result }[]>((resolve, reject) => {
          const w = new Worker(fileURLToPath(import.meta.url), { workerData: c.map((x) => x.j), execArgv: ['--experimental-strip-types', '--no-warnings'] });
          w.once('message', (rs: Result[]) => resolve(rs.map((r, i) => ({ gi: c[i]!.gi, r }))));
          w.once('error', reject);
        }),
    ),
  );
  const by = groups.map(() => [] as Result[]);
  for (const chunk of results) for (const { gi, r } of chunk) by[gi]!.push(r);

  const pct = (a: number, b: number) => (b > 0 ? (100 * a) / b : 0);
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)]! : 0;
  };
  const lines: string[] = [];
  const checks: [boolean, string][] = [];
  const stat: Record<string, { asterAsBlue: number; asterAsOrange: number; median: number; max: number; under20: number; csByTier: Record<number, number>; strongWins: number; stuck: number; ms: number }> = {};
  groups.forEach((g, gi) => {
    const rs = by[gi]!;
    const aBlue = rs.filter((r) => r.heroes[0] === 'aster');
    const aOrange = rs.filter((r) => r.heroes[1] === 'aster');
    const secs = rs.map((r) => r.seconds);
    const csByTier: Record<number, [number, number]> = {};
    for (const r of rs)
      for (const side of [0, 1] as const) {
        const t = r.tiers[side];
        const c = (csByTier[t] ??= [0, 0]);
        c[0] += r.cs[side];
        c[1] += r.chances[side];
      }
    const strong = rs.filter((r) => r.tiers[0] !== r.tiers[1]);
    const strongWins = strong.filter((r) => r.winner !== -1 && r.tiers[r.winner as 0 | 1] > r.tiers[(1 - r.winner) as 0 | 1]).length;
    stat[g.name] = {
      asterAsBlue: pct(aBlue.filter((r) => r.winner === 0).length, aBlue.length),
      asterAsOrange: pct(aOrange.filter((r) => r.winner === 1).length, aOrange.length),
      median: median(secs) / 60,
      max: Math.max(...secs) / 60,
      under20: pct(secs.filter((s) => s <= 20 * 60).length, secs.length),
      csByTier: Object.fromEntries(Object.entries(csByTier).map(([t, [a, b]]) => [t, pct(a, b)])),
      strongWins: pct(strongWins, strong.length),
      stuck: Math.max(...rs.map((r) => r.maxStuck)),
      ms: median(rs.map((r) => r.ms)),
    };
    const s = stat[g.name]!;
    const cs = Object.entries(s.csByTier)
      .map(([t, v]) => `t${t} ${v.toFixed(0)}%`)
      .join(' ');
    lines.push(
      `${g.name.padEnd(24)} n=${String(rs.length).padStart(4)}  aster wins as blue ${s.asterAsBlue.toFixed(0).padStart(3)}% as orange ${s.asterAsOrange.toFixed(0).padStart(3)}%  ` +
        `${strong.length ? `stronger bot wins ${s.strongWins.toFixed(0)}%  ` : ''}median ${s.median.toFixed(1)} min, longest ${s.max.toFixed(1)}, ≤20 min ${s.under20.toFixed(0)}%  last hits ${cs}  stuck ≤${s.stuck.toFixed(1)} s  ${s.ms.toFixed(0)} ms/match`,
    );
  });
  const between = (v: number, lo: number, hi: number) => v >= lo && v <= hi;
  for (const name of ['t3 v t3', 't2 v t2', 't1 v t1']) {
    const s = stat[name]!;
    checks.push([between(s.asterAsBlue, 40, 60) && between(s.asterAsOrange, 40, 60), `${name}: mage vs bruiser 40–60% each way (${s.asterAsBlue.toFixed(0)}% / ${s.asterAsOrange.toFixed(0)}%)`]);
  }
  for (const name of ['t2 v t1', 't3 v t2']) checks.push([stat[name]!.strongWins >= 70, `${name}: the higher tier wins ≥70% (${stat[name]!.strongWins.toFixed(0)}%)`]);
  const main = groups.slice(0, 5).flatMap((_, gi) => by[gi]!);
  const mainSecs = main.map((r) => r.seconds);
  checks.push([between(median(mainSecs) / 60, 8, 14), `median match 8–14 min (${(median(mainSecs) / 60).toFixed(1)})`]);
  checks.push([Math.max(...mainSecs) <= 25 * 60, `every match ends before 25 min (longest ${(Math.max(...mainSecs) / 60).toFixed(1)})`]);
  checks.push([Math.max(...main.map((r) => r.maxStuck)) <= 3, `no unit stuck more than 3 s (${Math.max(...main.map((r) => r.maxStuck)).toFixed(1)})`]);
  const t1cs = stat['t1 v t1']!.csByTier[1] ?? 0;
  const t3cs = stat['t3 v t3']!.csByTier[3] ?? 0;
  checks.push([t1cs <= 50, `tier 1 last-hits ≤50% (${t1cs.toFixed(0)}%)`]);
  checks.push([t3cs >= 85, `tier 3 last-hits ≥85% (${t3cs.toFixed(0)}%)`]);
  const cd = stat['t3 v t3, COOLDOWN 20%']!;
  checks.push([cd.under20 >= 99.5, `COOLDOWN 20%: matches end within 20 min (${cd.under20.toFixed(0)}%)`]);
  checks.push([between(cd.asterAsBlue, 40, 60) && between(cd.asterAsOrange, 40, 60), `COOLDOWN 20%: 40–60% each way (${cd.asterAsBlue.toFixed(0)}% / ${cd.asterAsOrange.toFixed(0)}%)`]);
  const slowest = Math.max(...main.map((r) => r.ms));
  checks.push([slowest <= 2000, `a full match headless ≤2 s (slowest ${(slowest / 1000).toFixed(2)} s, one thread of ${threads})`]);

  console.log(lines.join('\n'));
  console.log('');
  for (const [ok, text] of checks) console.log(`${ok ? 'pass' : 'FAIL'} ${text}`);
  console.log(`\n${all.length} matches in ${((performance.now() - t0) / 1000).toFixed(0)} s on ${threads} threads`);
}
