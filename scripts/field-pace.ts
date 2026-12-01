// The field's pacing, played by a simple player through the real engine: it
// clicks where it means to build next, buys the next generator it can afford,
// takes an upgrade when one costs no more than the next seed, founds a universe
// among its first seeds and plays Burn-In the way the deep sample does. It
// measures, it changes nothing (docs/field-pacing.md).
//
//   npm run field-pace                      4 clicks a second, Burn-In seed 1
//   npm run field-pace -- --clicks=2 --seed=7 --round=120
//
// Every number it reports is from PROVISIONAL numbers; nothing here is a target.
import { SIZE, LARGE, GAMES } from '../src/field/numbers.ts';
import { advance, createField, found, place, quoteFound, quotePlace, raise, reachMilestone, upgrade, quoteUpgrade, upgradePrice, genPrice, genOpen, seedCount, total, makingPerSec, heldTotal, storedTotal, spendable, opened, halfLife, type Field, type GenKind, glowCap } from '../src/field/sim.ts';
import { newBurnIn, runRound, settle, type BurnIn } from '../src/burnin/run.ts';
import { autoPlay, draftBest, fronts, layPath } from '../src/burnin/auto.ts';
import { outcome, type Part } from '../src/toys/circuit/sim.ts';

const arg = (name: string, d: number) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? d);
const CPS = arg('clicks', 4); // clicks a second while active
const SEED_RUN = arg('seed', 1); // Burn-In's seed
const ROUND_S = arg('round', 90); // real seconds a Burn-In round takes the player (assumed)
const C = SIZE / 2;
const f = createField();
let t = 0;
const log: string[] = [];
const mark = (what: string) => log.push(`${(t / 60).toFixed(1).padStart(6)} min  ${what}  (field ${Math.round(total(f))}, making ${makingPerSec(f).toFixed(1)}/s, held ${Math.round(heldTotal(f))})`);

// Seeds on a lattice around the middle, away from the universe spots.
const U1 = [C, C] as const, U2 = [52, 52] as const;
const seedSpots: [number, number][] = [[C + 6, C], [C - 6, C], [C, C + 6]];
for (let r = 0; r < 8; r++) for (let a = 0; a < 8; a++) {
  const x = Math.round(C + Math.cos((a / 8) * Math.PI * 2 + r) * (2 + r * 3)), y = Math.round(C + Math.sin((a / 8) * Math.PI * 2 + r) * (2 + r * 3));
  if (x < 2 || y < 2 || x > SIZE - 3 || y > SIZE - 3) continue;
  if (Math.hypot(x - U1[0], y - U1[1]) < 6 || Math.hypot(x - U2[0], y - U2[1]) < 11) continue;
  if (!seedSpots.some(([a2, b2]) => a2 === x && b2 === y)) seedSpots.push([x, y]);
}
const weaverSpots: [number, number][] = [[C + 7, C + 3], [C - 7, C + 3], [C + 3, C + 8], [C - 3, C - 8], [C + 9, C - 4], [C - 9, C - 4], [C + 2, C - 10], [C - 10, C + 8]];
const loomSpots: [number, number][] = [[C + 8, C], [C - 8, C], [C, C + 9]];
const used = new Set<string>();
const free = (spots: [number, number][]) => spots.find(([x, y]) => !used.has(`${x},${y}`) && !f.gens.some((g) => g.x === x && g.y === y));

function tick(seconds: number, clicks: [number, number] | null) {
  const n = Math.round(seconds * CPS);
  if (clicks && n > 0) for (let i = 0; i < n; i++) { raise(f, clicks[0] + ((i % 3) - 1), clicks[1] + (((i / 3) | 0) % 3) - 1); advance(f, 1 / CPS, 0.25); t += 1 / CPS; }
  else { advance(f, seconds, 1); t += seconds; }
}

// Burn-In: the deep sample's way through (a chip of chips, then the simple player).
function playFront(b: BurnIn, options: Part[][]): boolean {
  if (b.phase === 'draft') draftBest(b);
  for (const front of options) {
    const trial: BurnIn = structuredClone(b);
    if (!layPath(trial, front)) continue;
    if (!outcome(runRound(trial)).held) continue;
    layPath(b, front);
    settle(b, runRound(b));
    return true;
  }
  return false;
}
let playing: { u: Field['universes'][number]; step: number } | null = null;
function playRound() {
  const p = playing!;
  const b = p.u.play!;
  const before = new Set(b.earned);
  if (p.step === 0) playFront(b, [[{ kind: 'capacitor', turn: 0 }]]);
  else if (p.step === 1) playFront(b, fronts(b).filter((x) => x.every((q) => q.kind !== 'chip')));
  else if (p.step === 2) playFront(b, fronts(b).filter((x) => x.filter((q) => q.kind === 'chip').length === 2));
  else autoPlay(b, 1);
  p.step++;
  tick(ROUND_S, null);
  for (const id of b.earned) if (!before.has(id) && reachMilestone(f, p.u, id)) mark(`Burn-In: ${GAMES['burn-in'].milestones[id]!.name}`);
  if (b.phase === 'over' || b.round >= 8 || p.step > 14) { playing = null; mark(`Burn-In: left after ${p.step} rounds, best ${b.best}`); }
}

const marks = new Set<string>();
const once = (k: string, cond: boolean) => { if (cond && !marks.has(k)) { marks.add(k); mark(k); } };
const snaps = [5, 10, 15, 20, 30, 45, 60, 90, 120];
const ACTIVE = 120 * 60;
while (t < ACTIVE) {
  if (snaps.length && t >= snaps[0]! * 60) { snaps.shift(); mark('--'); }
  if (playing) { playRound(); continue; }
  // What the player wants next, in order.
  const seeds = seedCount(f);
  once('universe tool opens', genOpen(f, 'seed') && seeds >= 3);
  if (seeds >= 3 && f.universes.length === 0) {
    if (quoteFound(f, U1[0], U1[1]).ok) { found(f, U1[0], U1[1]); mark('first universe'); const u = f.universes[0]!; u.play = newBurnIn(SEED_RUN); playing = { u, step: 0 }; continue; }
    const spots = [[0, 0], [4, 3], [0, 0], [-4, -3], [0, 0], [-4, 3], [0, 0], [4, -3]] as const;
    const s = spots[Math.floor(t) % 8]!;
    tick(1, [U1[0] + s[0], U1[1] + s[1]]);
    continue;
  }
  if (opened(f, 'large') && f.universes.length === 1) {
    if (quoteFound(f, U2[0], U2[1], LARGE.radius).ok) { found(f, U2[0], U2[1], LARGE.radius); mark('larger universe'); continue; }
    if (!marks.has('saving for larger')) { marks.add('saving for larger'); mark('larger universe opens'); }
  }
  const wants: { kind: GenKind; spot: [number, number] | undefined }[] = [];
  if (opened(f, 'loom')) wants.push({ kind: 'loom', spot: free(loomSpots) });
  if (genOpen(f, 'weaver') && genPrice(f, 'weaver') <= 4 * genPrice(f, 'seed')) wants.push({ kind: 'weaver', spot: free(weaverSpots) });
  wants.push({ kind: 'seed', spot: free(seedSpots) });
  let bought = false;
  for (const w of wants) if (w.spot && quotePlace(f, w.kind, w.spot[0], w.spot[1]).ok) {
    place(f, w.kind, w.spot[0], w.spot[1]); used.add(`${w.spot[0]},${w.spot[1]}`); bought = true;
    const n = f.gens.filter((g) => g.kind === w.kind).length;
    if (w.kind !== 'seed' || [1, 3, 5, 10, 20, 30].includes(n)) mark(`${w.kind} #${n} (next ${Math.round(genPrice(f, w.kind))})`);
    break;
  }
  if (bought) continue;
  // Upgrades, cheapest first, when one costs no more than the next seed would.
  const ups = (['power', 'reach', 'halfLife'] as const).filter((id) => quoteUpgrade(f, id).ok).sort((a, b) => upgradePrice(f, a) - upgradePrice(f, b));
  if (ups[0] && upgradePrice(f, ups[0]) <= Math.max(genPrice(f, 'seed'), spendable(f) * 0.5)) { const p = upgradePrice(f, ups[0]); upgrade(f, ups[0]); mark(`upgrade ${ups[0]} (${Math.round(p)})`); continue; }
  const target = wants[0]?.spot ?? [C, C];
  tick(1, target);
}
mark('end of two hours of play');
const before = { field: total(f), stored: storedTotal(f), held: heldTotal(f), spend: spendable(f) };
const u0 = f.universes[0];
const capInfo = u0 ? `glow ${u0.glow.toFixed(0)} of ${glowCap(u0).toFixed(0)}` : '';
mark(`leave for 8 hours. ${capInfo}; half-life ${halfLife(f).toFixed(0)} s`);
advance(f, 8 * 3600, 5);
t += 8 * 3600;
mark(`back: spendable ${Math.round(before.spend)} -> ${Math.round(spendable(f))}, held ${Math.round(before.held)} -> ${Math.round(heldTotal(f))}, next seed ${Math.round(genPrice(f, 'seed'))}, next weaver ${Math.round(genPrice(f, 'weaver'))}`);
console.log(`${CPS} clicks a second, Burn-In seed ${SEED_RUN}, ${ROUND_S} s a round\n` + log.join('\n'));
