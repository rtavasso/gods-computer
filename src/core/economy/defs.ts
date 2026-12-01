// Today's economy, declared: every currency, score, stat, purchasable, gate
// and flow in the game, in the kernel's terms (kernel.ts). The engine works
// its numbers out from these, and the economy map (graph.ts, docs/economy.md,
// economy.html) is drawn from them, so the map can't drift from the game.
//
// To add something: declare it here, read it in the engine through the
// kernel, and the map, its checks and the golden ledgers pick it up.
import { Decimal, format } from '../bignum.ts';
import { SHARED_CONSTANTS } from '../build.ts';
import { MINE_RATE, installedMult, tierFlops } from '../compute.ts';
import { COMPUTER_UPGRADES, OFFLINE_CAP_SECONDS, RECOMPILE_SECONDS, cpuRate, faderId, isInstall, type ComputerUpgradeDef, type Unlock } from '../computer.ts';
import type { LocalConstantDef } from '../constants.ts';
import { TIERS, tierById, tierCost, type TierDef } from '../machine.ts';
import { KNOWLEDGE_MULT, META_CONSTANTS, REFLECT_AT, refactorMult, thinkingMult, type MetaConstantDef } from '../meta.ts';
import { PARTS, awayHours, backgroundMult, busMult, clockMult, coolingMult, memoryFrom, pipeSlots, toolchainMult, type PartDef } from '../parts.ts';
import { REMEMBERED, exposeBaseCost, knownConstant, knownInstall } from '../progression.ts';
import { PAIRED_WORTH, RULE_PAIRS, WIDEN_MAX, openLevels, pairedFrom, widenCost } from '../rules.ts';
import { UNIVERSES, universeById } from '../registry.ts';
import type { GameState, UniverseSlot } from '../state.ts';
import type { UniverseSim } from '../universe.ts';
import { focusedId, yieldOf, metaLevel, partLevel, pipeFrom, pipeInto, sharedRead, upgradeLevel, writtenCount } from '../engine/read.ts';
import {
  by,
  effectSource,
  evaluate,
  type RecordDef,
  type Requirement,
  type EventDef,
  type Milestone,
  type PoolDef,
  type Reset,
  type TimedEffect,
  cost,
  costBy,
  costRound,
  costTimes,
  priceOf,
  fixed,
  gate,
  onlyWhen,
  requirement,
  round,
  source,
  stat,
  type Cost,
  type Flow,
  type Gate,
  type MapNode,
  type NodeId,
  type Purchasable,
  type Source,
} from './kernel.ts';

// ---------------------------------------------------------------- tuning constants

/** Seconds a crash's corruption lasts downstream. */
export const CORRUPTION_SECONDS = 30;
/** Output multiplier while corrupted. */
export const CORRUPTION_MULT = 0.5;
/** Strength of a pipe (D-032 §3): it tunes its port by floor(GRANT_K · Bus · log10(1 + cycles/s piped in)) levels. */
export const GRANT_K = 0.5;
/** God's complexity from a fully grown universe of each tier (tier 0 is the tutorial). PROVISIONAL (D-022). */
export const COMPLEXITY_POINTS = [100, 150, 250, 400] as const;

/**
 * Output milestones (D-036): each game's output this run climbs a ladder of
 * LADDER_STEPS rungs, LADDER_RATIO apart, and each rung reached is worth an
 * equal share of its tier's complexity. A game may declare its own rungs in
 * its contract; these starts are the computer's for today's stand-ins, in
 * each game's own unit. PROVISIONAL: not tuned (Riley, 30 Nov).
 */
export const LADDER_STEPS = 8;
export const LADDER_RATIO = 5;
export const LADDER_STARTS: Readonly<Record<string, number>> = { 'hello-world': 1000, 'number-line': 5, momentum: 50, strata: 1, cooldown: 50, tickworld: 10 };
/** Where a ladder starts for a game with no rungs and no start above. */
export const LADDER_DEFAULT_START = 10;

/** A game's output milestones, smallest first. */
export function ladderOf(sim: UniverseSim): readonly number[] {
  if (sim.milestones && sim.milestones.length > 0) return sim.milestones;
  const a = LADDER_STARTS[sim.id] ?? LADDER_DEFAULT_START;
  return Array.from({ length: LADDER_STEPS }, (_, i) => a * LADDER_RATIO ** i);
}

/** How many rungs `output` has reached. */
export function rungsReached(sim: UniverseSim, output: Decimal): number {
  let n = 0;
  for (const at of ladderOf(sim)) if (output.gte(at)) n++;
  return n;
}

/** God's complexity from `rungs` rungs of a game's ladder. */
export function rungPoints(sim: UniverseSim, rungs: number): number {
  const ladder = ladderOf(sim);
  return ladder.length > 0 ? (tierPointsOf(sim) * Math.min(rungs, ladder.length)) / ladder.length : 0;
}

/**
 * Insight milestones (D-043): each rung of a game's ladder, climbed by its
 * output since its version began, pays insight once, ever. A Refactor to a
 * new version climbs the same ladder again, and each of its rungs pays more.
 * PROVISIONAL.
 */
export const INSIGHT_PER_RUNG = 1;

/** Insight one rung pays at a version: INSIGHT_PER_RUNG at v1, twice that at v2, and so on. */
export function rungInsight(version: number): number {
  return INSIGHT_PER_RUNG * Math.max(1, Math.floor(version));
}

/** Where meta.rungs keeps how far a version's insight milestones have paid. */
export function rungKey(universe: string, version: number): string {
  return `${universe}@v${version}`;
}

/** Each passing test multiplies cycles by this much more (D-036). PROVISIONAL. */
export const TEST_BONUS = 0.01;
/** An answered prayer's blessing multiplies cycles by this. PROVISIONAL. */
export const BLESSING_MULT = 3;

// ---------------------------------------------------------------- currencies and scores

export const CYCLES = 'currency:cycles';
export const OUTPUT = 'currency:output';
export const YIELD = 'currency:yield';
export const INSIGHT = 'currency:insight';

/** A universe's material, as a currency id the kernel can pay with. */
export function yieldCurrency(universe: string): NodeId {
  return `${YIELD}:${universe}`;
}

export const CURRENCIES: readonly MapNode[] = [
  { kind: 'currency', id: CYCLES, label: 'Cycles', about: 'Stored compute, mined by the FLOPS nothing holds; spent on nearly everything.' },
  { kind: 'currency', id: OUTPUT, label: 'Output', about: 'What each running game makes (lines, beats, ore…), in its own unit; it goes down its cable.' },
  { kind: 'currency', id: YIELD, label: 'Yield', about: 'Each game’s output, kept by the computer in that game’s own unit unless it is piped; builds parts, writes later games, and pays for the top levels of its paired game’s constants.' },
  { kind: 'currency', id: INSIGHT, label: 'Insight', about: 'Paid once by each milestone of each game version, and by a Reflection for the complexity reached; kept forever and spent on wider ranges and God’s own constants.' },
];

export const SCORES: readonly MapNode[] = [
  { kind: 'score', id: 'score:complexity', label: 'God’s complexity', about: 'Every game’s output milestones this run, plus parts and pipes.', reads: ['record:peak', ...PARTS.map((p) => `part:${p.id}`), 'conv:pipe'] },
  { kind: 'score', id: 'score:written', label: 'Games written', about: 'How many games are written this run.', reads: ['gate:write'] },
  { kind: 'score', id: 'score:tests', label: 'Passing tests', about: 'Achievements: each test that has ever passed adds 1% to cycles, for good.', reads: ['milestone:tests'] },
];

/** Milestones drawn as one node each on the map (a game's ladder, the tests). */
export const MILESTONE_NODES: readonly MapNode[] = [
  { kind: 'milestone', id: 'milestone:output', label: 'Output milestones', about: 'Rungs of each game’s output this run, ×5 apart; each adds a share of its tier’s complexity.', reads: ['gen:games'] },
  { kind: 'milestone', id: 'milestone:tests', label: 'Tests', about: 'The computer’s own tests and each game’s declared ones; once passed, kept forever.', reads: ['gate:write', 'gate:refactor', 'milestone:output', 'reset:reflection', 'event:prayer', 'conv:pipe'] },
];

/** Raw facts the economy reads that aren't a currency, a level or a stat. */
export const SOURCES: readonly MapNode[] = [
  { kind: 'source', id: 'source:runTime', label: 'Time this run', about: 'Seconds since the run began; a Reflection starts a new one.', reads: ['reset:reflection'] },
  { kind: 'source', id: 'source:refactors', label: 'Refactors', about: 'Times a game has been refactored this run.', reads: ['gate:refactor'] },
  { kind: 'source', id: 'source:version', label: 'Version', about: 'A game’s version; refactoring moves it up.', reads: ['gate:refactor'] },
  { kind: 'source', id: 'source:ran', label: 'Seconds run', about: 'How long a game has run this run.', reads: ['gen:games'] },
  { kind: 'source', id: 'source:corrupted', label: 'Corruption', about: 'Seconds left of garbage leaked in from a crashed pipe.', reads: ['conv:pipe'] },
  { kind: 'source', id: 'source:focus', label: 'Open game', about: 'The game on screen, while the window has focus.' },
  { kind: 'source', id: 'source:flow', label: 'Pipe flow', about: 'Yield a second a piped game would have sent up.', reads: ['gen:games'] },
  { kind: 'source', id: 'source:tierFlops', label: 'A tier’s FLOPS', about: 'The FLOPS a universe of its tier asks for at minimum settings (D-042).' },
  { kind: 'source', id: 'source:installed', label: 'What is installed', about: 'A universe’s constants as set: each level asks 10% more FLOPS.', reads: ['constant'] },
  ...SHARED_CONSTANTS.map((def): MapNode => ({ kind: 'source', id: `shared:${def.id}`, label: def.name, about: `The build’s ${def.name}: read by the games whose rules use it.`, reads: ['conv:respec'] })),
  ...TIERS.map((def): MapNode => ({ kind: 'source', id: `tier:${def.id}`, label: `${def.name} running`, about: `How many ${def.name.toLowerCase()} run: those bought, and those the tier above made.`, reads: [`machine:${def.id}`] })),
];

// ---------------------------------------------------------------- sources

const levelSources = new Map<string, Source>();
function levelOf(kind: 'upgrade' | 'part' | 'meta', id: string, label: string, read: (s: GameState) => number): Source {
  const key = `${kind}:${id}`;
  let src = levelSources.get(key);
  if (!src) levelSources.set(key, (src = source(key, label, read)));
  return src;
}

/** An upgrade's or install's level. */
export function upgrade(id: string): Source {
  return levelOf('upgrade', id, COMPUTER_UPGRADES.find((u) => u.id === id)?.name ?? id, (s) => upgradeLevel(s, id));
}

/** A part's built level. */
export function part(id: string): Source {
  return levelOf('part', id, PARTS.find((p) => p.id === id)?.name ?? id, (s) => partLevel(s, id));
}

/** A meta-constant's level. */
export function meta(id: string): Source {
  return levelOf('meta', id, id, (s) => metaLevel(s, id));
}

const written = source('score:written', 'Games written', (s) => writtenCount(s));

/** How many tests have ever passed. */
export const TESTS_PASSING = source('score:tests', 'Passing tests', (s) => s.meta.tests.length);

// ---------------------------------------------------------------- timed effects

export const BLESSING: TimedEffect = {
  kind: 'effect',
  id: 'effect:blessing',
  label: 'A blessing',
  about: `An answered prayer: ×${BLESSING_MULT} cycles for a while.`,
  lasts: 30,
};

export const EFFECTS: readonly TimedEffect[] = [BLESSING];

// ---------------------------------------------------------------- records and complexity

/** Complexity each built part level adds to God's (D-032 §5: the computer is part of what he made). */
export const PART_COMPLEXITY = 8;

/** Complexity each pipe adds, and again for each constant level it tunes: connections are complexity. */
export const PIPE_COMPLEXITY = 15;

/** A game's complexity now, to God: the rungs of its output ladder reached this run. */
export function gameComplexity(s: GameState, slot: UniverseSlot): number {
  const sim = universeById(slot.id);
  return sim && slot.unlocked ? rungPoints(sim, rungsReached(sim, slot.totalOutput)) : 0;
}

/** God's complexity: each game's best this run, plus the parts and pipes he has wired them into. */
export function godComplexityOf(s: GameState): number {
  let total = 0;
  for (const slot of Object.values(s.universes)) total += slot.peak;
  for (const def of PARTS) total += partLevel(s, def.id) * PART_COMPLEXITY;
  for (const p of s.pipes) total += PIPE_COMPLEXITY * (1 + Math.max(0, p.grant));
  return total;
}

/** The best complexity a game has reached this run; a Reflection clears it. */
export const PEAK: RecordDef<{ slot: UniverseSlot }> = {
  kind: 'record',
  id: 'record:peak',
  label: 'Best this run',
  about: 'The most complexity a game has reached since the last Reflection.',
  of: source('milestone:output', 'Output milestones', (s, a) => gameComplexity(s, a.slot)),
  clearedBy: 'reset:reflection',
  get: (_s, a) => a.slot.peak,
  set: (_s, a, v) => {
    a.slot.peak = v;
  },
};

/** The most complexity God has ever reached; nothing clears it. */
export const BEST: RecordDef<undefined> = {
  kind: 'record',
  id: 'record:best',
  label: 'Best ever',
  about: 'The most complexity God has ever reached, across every run.',
  of: source('score:complexity', 'God’s complexity', (s) => godComplexityOf(s)),
  clearedBy: null,
  get: (s) => s.meta.bestComplexity,
  set: (s, _a, v) => {
    s.meta.bestComplexity = v;
  },
};

export const RECORDS: readonly RecordDef<never>[] = [PEAK, BEST];

type Slot = { slot: UniverseSlot };
const refactors = source<Slot>('source:refactors', 'Refactors', (_s, a) => a.slot.refactors);
const corrupted = source<Slot>('source:corrupted', 'Corrupted', (_s, a) => a.slot.corrupted);
const unopened = source<Slot>('source:focus', 'Not open', (s, a) => (focusedId(s) !== a.slot.id ? 1 : 0));
const flow = source<{ flow: number }>('source:flow', 'Yield/s piped in', (_s, a) => a.flow);

// ---------------------------------------------------------------- stats

/** Multiplier on every cycle the computer earns: THINKING_SPEED and the Clock. */
export const CYCLE_MULT = stat(
  'stat:cycleMult',
  'Cycle multiplier',
  'Every cycle the computer mines.',
  by('base', 'THINKING_SPEED', meta('THINKING_SPEED'), thinkingMult),
  by('mul', 'Clock', part('clock'), clockMult),
  by('mul', 'passing tests', TESTS_PASSING, (n) => 1 + TEST_BONUS * n),
  onlyWhen(fixed('mul', 'a blessing', BLESSING_MULT), effectSource(BLESSING)),
);

const tierDef = (id: string): TierDef => TIERS.find((t) => t.id === id)!;
const threadsRunning = source('tier:threads', 'Threads running', (s) => s.computer.tiers.threads?.amount ?? 0);

/** FLOPS the CPU adds: one, and one more per overclock (D-042). */
export const CPU_FLOPS = stat('stat:cpuFlops', 'CPU FLOPS', 'What the CPU adds to the machine’s live capacity.', by('base', 'Overclock CPU', upgrade('cpu'), cpuRate));

/** FLOPS one thread adds. */
export const THREAD_RATE = stat('stat:threadRate', 'FLOPS per thread', 'What one thread adds to the machine’s live capacity.', fixed('base', 'a thread', tierDef('threads').rate));
/** FLOPS every running thread adds together. */
export const THREAD_FLOPS = stat('stat:threadFlops', 'Thread FLOPS', 'What the running threads add together.', by('base', 'threads running', threadsRunning), by('mul', 'FLOPS per thread', THREAD_RATE));
/** Threads one process spawns each second. */
export const PROCESS_RATE = stat('stat:processRate', 'Threads per process', 'Threads one process spawns each second.', fixed('base', 'a process', tierDef('processes').rate));
/** Processes one core forks each second. */
export const CORE_RATE = stat('stat:coreRate', 'Processes per core', 'Processes one core forks each second.', fixed('base', 'a core', tierDef('cores').rate));

/** The machine's live capacity (D-042): what running universes hold, and what nothing holds mines cycles. */
export const FLOPS = stat('stat:flops', 'FLOPS', 'The machine’s live capacity. A running universe holds its requirement; the rest mines cycles.', by('base', 'the CPU', CPU_FLOPS), by('add', 'threads', THREAD_FLOPS));

/** Cycles one spare FLOP mines each second: the cycle multiplier applies, as to every cycle. */
export const MINING = stat('stat:mining', 'Cycles per spare FLOP', 'What one FLOP nothing holds mines each second.', fixed('base', 'a spare FLOP', MINE_RATE), by('mul', 'cycle multiplier', CYCLE_MULT));

/** Cycles one press of CLOCK ticks: a second of the CPU, mined, and never less than one. */
export const CLOCK_CYCLES = stat('stat:clock', 'Cycles per CLOCK press', 'What one press of the CLOCK key ticks by hand.', by('base', 'a second of the CPU', CPU_FLOPS), by('mul', 'mined per FLOP', MINING), fixed('max', 'at least one', 1));

/** A universe's FLOPS requirement (D-042): its tier's base, times what is installed. Without a slot, at minimum settings. */
export type ReqArgs = { sim: UniverseSim; slot?: UniverseSlot | undefined };
const tierBase = source<ReqArgs>('source:tierFlops', 'Its tier’s base', (_s, a) => tierFlops(a.sim.tier));
const installed = source<ReqArgs>('source:installed', 'What is installed', (_s, a) => installedMult(a.sim.constants.map((c) => a.slot?.constants[c.id]?.setting ?? 0)));
export const REQUIREMENT = stat<ReqArgs>(
  'stat:requirement',
  'FLOPS requirement',
  'What a universe holds while it runs: its tier’s base, and more for each level of its constants in use (turn them down to need less).',
  by('base', 'its tier’s base', tierBase),
  by('mul', 'what is installed', installed),
);

/** A universe holds FLOPS while it is open (even unwatched) or running in the background in memory. */
export function holdsFlops(s: GameState, slot: UniverseSlot): boolean {
  return slot.unlocked && (s.focus === slot.id || (slot.background && slot.resident));
}

/** FLOPS that universes other than `except` hold now. */
export function flopsHeld(s: GameState, except: string | null = null): number {
  return FLOPS_POOL.shares(s).reduce((t, x) => (x.holder === except ? t : t + x.amount), 0);
}

/** FLOPS one more level of a constant in use would add to a universe's requirement. */
export function raiseCost(s: GameState, sim: UniverseSim, slot: UniverseSlot, constant: string): number {
  const now = evaluate(REQUIREMENT, s, { sim, slot });
  const cs = slot.constants[constant];
  if (!cs) return 0;
  const raised = { ...slot, constants: { ...slot.constants, [constant]: { ...cs, setting: cs.setting + 1 } } };
  return evaluate(REQUIREMENT, s, { sim, slot: raised }) - now;
}

/** Can a running universe take one more level of a constant without needing more FLOPS than there are? */
export function roomToRaise(s: GameState, sim: UniverseSim, slot: UniverseSlot, constant: string): boolean {
  if (!holdsFlops(s, slot)) return true;
  const free = evaluate(FLOPS, s, undefined) - flopsHeld(s);
  return free >= raiseCost(s, sim, slot, constant) - 1e-9;
}

/** FLOPS (D-042): the machine's capacity, held by the universes that run; the rest mines cycles. */
export const FLOPS_POOL: PoolDef = {
  kind: 'pool',
  id: 'pool:flops',
  label: 'FLOPS',
  about: 'The machine’s live capacity, held by the universes open or in the background, each its requirement. What nothing holds mines cycles.',
  size: FLOPS,
  shares: (s) =>
    UNIVERSES.flatMap((sim) => {
      const slot = s.universes[sim.id];
      return slot && holdsFlops(s, slot) ? [{ holder: sim.id, amount: evaluate(REQUIREMENT, s, { sim, slot }) }] : [];
    }),
};

export const MEMORY = stat('stat:memory', 'Memory', 'How many games can run in the background.', by('base', 'RAM', part('ram'), memoryFrom), by('add', 'PARALLELISM', meta('PARALLELISM')));

export const OFFLINE_CAP = stat('stat:offlineCap', 'Time away that counts', 'Seconds of time away the computer catches up on.', by('base', 'Scheduler hours', part('scheduler'), awayHours), fixed('mul', 'seconds per hour', 3600), fixed('max', 'at least', OFFLINE_CAP_SECONDS));

export const RECOMPILE = stat('stat:recompile', 'Recompile seconds', 'How long a recompile pauses the games after the build changes.', fixed('base', 'a recompile', RECOMPILE_SECONDS), by('mul', 'Cooling', part('cooling'), coolingMult));

export const PIPE_LIMIT = stat('stat:pipeLimit', 'Pipes at once', 'How many pipes the Bus carries.', by('base', 'Bus', part('bus'), pipeSlots));

export const KNOWLEDGE = stat<Slot>('stat:knowledge', 'Knowledge', 'Refactors this run plus INTUITION; each point multiplies a game’s output.', by('base', 'refactors', refactors), by('add', 'INTUITION', meta('INTUITION')));

export const OUTPUT_MULT = stat<Slot>(
  'stat:outputMult',
  'Output multiplier',
  'Everything outside a game that multiplies its output: knowledge, corruption, and the Scheduler while it runs unopened.',
  by('base', 'knowledge', KNOWLEDGE, (k) => KNOWLEDGE_MULT ** k),
  onlyWhen(fixed('mul', 'corrupted', CORRUPTION_MULT), corrupted),
  onlyWhen(by('mul', 'Scheduler, in the background', part('scheduler'), backgroundMult), unopened),
);

export const GRANT = stat<{ flow: number }>(
  'stat:grant',
  'Pipe tuning',
  'Levels a pipe’s flow tunes its target constant by, before the constant’s maximum (rounded down).',
  fixed('base', 'pipe strength', GRANT_K),
  by('mul', 'Bus', part('bus'), busMult),
  by('mul', 'log10(1 + flow)', flow, (f) => Math.log10(1 + Math.max(0, f))),
);

type Refactor = { sim: UniverseSim; slot: UniverseSlot };
const versionAt = source<Refactor>('source:version', 'This version refactors at', (_s, a) => a.sim.versions[Math.min(a.slot.version, a.sim.versions.length) - 1]!.refactorAt);
const atLastVersion = source<Refactor>('source:version', 'At the last version', (_s, a) => (a.slot.version >= a.sim.versions.length ? 1 : 0));
const patches = source<Refactor>('source:refactors', 'Patches past the last version', (_s, a) => Math.max(0, a.slot.refactors - (a.sim.versions.length - 1)));

export const REFACTOR_AT = stat<Refactor>(
  'stat:refactorAt',
  'Refactor threshold',
  'The complexity (in the game’s own unit) a game must reach before it can be refactored again.',
  by('base', 'this version', versionAt),
  onlyWhen(by('mul', 'patches past the last version', patches, (p) => 1.25 ** p), atLastVersion),
  by('mul', 'HABIT', meta('HABIT'), refactorMult),
  round('ceil'),
);

export const STATS = [CYCLE_MULT, CPU_FLOPS, THREAD_RATE, THREAD_FLOPS, PROCESS_RATE, CORE_RATE, FLOPS, MINING, REQUIREMENT, CLOCK_CYCLES, MEMORY, OFFLINE_CAP, RECOMPILE, PIPE_LIMIT, KNOWLEDGE, OUTPUT_MULT, GRANT, REFACTOR_AT] as const;

// ---------------------------------------------------------------- purchasables

type Level = { level: number };

function unlockRequirement(u: Unlock): { reads: NodeId; ok: (s: GameState) => boolean } {
  if ('written' in u) return { reads: written.id, ok: (s) => writtenCount(s) >= u.written };
  if ('installed' in u) return { reads: upgrade(u.installed).id, ok: (s) => upgradeLevel(s, u.installed) > 0 };
  if ('complexity' in u) return { reads: 'score:complexity', ok: (s) => godComplexityOf(s) >= u.complexity };
  if ('rungs' in u) return { reads: 'milestone:output', ok: (s) => gameRungs(s, u.game) >= u.rungs };
  if ('test' in u) return { reads: 'milestone:tests', ok: (s) => s.meta.tests.includes(gameTestKey(u.game, u.test)) };
  return { reads: `shared:${u.reads}`, ok: (s) => sharedRead(s, u.reads) };
}

// ---------------------------------------------------------------- the two-way loop (D-036)
//
// Games gate the computer: a requirement can read a game's output milestones
// this run, or a test it declared (kept once passed), or God's complexity
// from every world together. The computer upgrades games: through each
// game's declared knobs only (its constants, each with a safe range), which
// the computer exposes and buys levels of with cycles, and a pipe or a prayer
// can raise. Neither side reads inside the other.

/** A game-declared test's key on the computer. */
export function gameTestKey(game: string, test: string): string {
  return `test:game:${game}:${test}`;
}

/** Output milestones a game has reached this run (0 if it isn't written). */
export function gameRungs(s: GameState, game: string): number {
  const sim = universeById(game);
  const slot = s.universes[game];
  return sim && slot?.unlocked ? rungsReached(sim, slot.totalOutput) : 0;
}

/** Needs a game to reach `rungs` of its output milestones this run. */
export function gameReaches<A = unknown>(game: string, rungs: number): Requirement<A> {
  return requirement(`${nameOf(game)} reaches milestone ${rungs}`, ['milestone:output'], (s) => gameRungs(s, game) >= rungs, `needs ${nameOf(game)} to reach output milestone ${rungs}`);
}

/** Needs a test a game declared to have passed. */
export function gamePassed<A = unknown>(game: string, test: string): Requirement<A> {
  const name = universeById(game)?.tests?.find((t) => t.id === test)?.name ?? test;
  return requirement(`${nameOf(game)}: ${name}`, ['milestone:tests'], (s) => s.meta.tests.includes(gameTestKey(game, test)), `needs ${nameOf(game)} to pass “${name}”`);
}

/** Needs God's complexity, from every world together, to reach `at`. */
export function complexityAtLeast<A = unknown>(at: number): Requirement<A> {
  return requirement(`God’s complexity ${at}`, ['score:complexity'], (s) => godComplexityOf(s) >= at, `needs complexity ${at}`);
}

function upgradePurchasable(def: ComputerUpgradeDef): Purchasable {
  const self = upgrade(def.id);
  const unlocks = (def.shows ?? []).map(unlockRequirement);
  const known = (s: GameState) => isInstall(def) && s.meta.known.includes(knownInstall(def.id));
  const price: Cost<Level> = cost(CYCLES, def.name, [], (_s, a) => def.cost(a.level), costTimes('remembered from an earlier run', REMEMBERED, ['reset:reflection'], known), costRound('ceil', known));
  return {
    kind: 'purchasable',
    id: self.id,
    label: def.name,
    store: 'upgrades',
    shows: [requirement('shown', unlocks.map((u) => u.reads), (s) => upgradeLevel(s, def.id) > 0 || unlocks.every((u) => u.ok(s)), 'not available yet')],
    gates: [],
    caps: [],
    costs: [price],
    level: (s) => upgradeLevel(s, def.id),
    maxLevel: () => def.maxLevel,
  };
}

function partPurchasable(def: PartDef): Purchasable {
  const sim = () => universeById(def.universe);
  return {
    kind: 'purchasable',
    id: part(def.id).id,
    label: def.name,
    store: 'parts',
    shows: [
      requirement('the case is open', [upgrade('workbench').id], (s) => upgradeLevel(s, 'workbench') > 0, 'open the case first'),
      requirement(`${def.universe} is written`, [written.id], (s) => !!sim() && !!s.universes[def.universe]?.unlocked, () => `write ${sim()?.file ?? def.universe} first`),
    ],
    gates: [],
    caps: [requirement(`${def.universe} has grown enough`, ['record:peak'], (s) => partLevel(s, def.id) < partCapOf(s, def), () => `${sim()?.name ?? def.universe} must grow more first`)],
    costs: [cost(CYCLES, def.name, [], (_s, a: Level) => def.cost(a.level)), cost(yieldCurrency(def.universe), `${def.name} material`, [], (_s, a: Level) => def.material(a.level))],
    level: (s) => partLevel(s, def.id),
    maxLevel: () => def.maxLevel,
  };
}

function metaPurchasable(def: MetaConstantDef): Purchasable {
  return {
    kind: 'purchasable',
    id: meta(def.id).id,
    label: def.name,
    store: 'meta',
    shows: [],
    gates: [],
    caps: [],
    costs: [cost(INSIGHT, def.name, [], (_s, a: Level) => new Decimal(def.cost(a.level)))],
    level: (s) => metaLevel(s, def.id),
    maxLevel: () => def.maxLevel,
  };
}

/** A game's local constant: one shape for every game (its id is the map's template node). */
export type ConstantOf = { sim: UniverseSim; slot: UniverseSlot; def: LocalConstantDef };

/** What a game's constant's next level costs, after the Toolchain. */
export const CONSTANT_COST = cost<{ def: LocalConstantDef } & Level>(CYCLES, 'a constant’s next level', [], (_s, a) => a.def.cost(a.level), costBy('Toolchain', part('toolchain'), toolchainMult), costRound('floor'));

/** How many times a universe's range has been widened (D-044). */
export function widened(s: GameState, id: string): number {
  return s.meta.widened[id] ?? 0;
}

/** Levels of a constant the computer can buy now: its universe's range (D-044). */
export function rangeOf(s: GameState, sim: UniverseSim, def: LocalConstantDef): number {
  return openLevels(def.maxLevel, widened(s, sim.id));
}

/** Whose yield a universe's best constant levels also cost, if anyone's (D-044). */
export function pairOf(id: string): UniverseSim | undefined {
  const to = RULE_PAIRS[id];
  return to ? universeById(to) : undefined;
}

/**
 * A constant's top levels also cost its universe's pair's yield, as much as
 * the cycle price is worth to a player (the contract's `cyclesPerOutput`):
 * the pull from one universe into another (D-044).
 */
export const PAIRED_COST: Cost<ConstantOf & Level> = {
  currency: YIELD,
  label: 'its pair’s yield, for its top levels',
  reads: [part('toolchain').id],
  base: (s, a) => {
    const pair = pairOf(a.sim.id);
    return priceOf(CONSTANT_COST, s, a).mul(PAIRED_WORTH).div(pair?.cyclesPerOutput ?? 1);
  },
  steps: [costRound('ceil')],
  currencyOf: (_s, a) => yieldCurrency(RULE_PAIRS[a.sim.id] ?? a.sim.id),
  when: (_s, a) => pairOf(a.sim.id) !== undefined && a.level >= pairedFrom(a.def.maxLevel),
};

export const CONSTANT: Purchasable<ConstantOf> = {
  kind: 'purchasable',
  id: 'constant',
  label: 'A game’s constant',
  store: 'constants',
  shows: [
    requirement<ConstantOf>('the game is written', ['gate:write'], (_s, a) => a.slot.unlocked, 'not written yet'),
    requirement<ConstantOf>('the constant is exposed', ['gate:expose'], (_s, a) => a.sim.constants.slice(0, Math.max(1, a.slot.exposed)).some((c) => c.id === a.def.id), 'still hidden in its source'),
  ],
  gates: [
    requirement<ConstantOf>('room in FLOPS while it runs', [FLOPS_POOL.id, 'stat:requirement'], (s, a) => roomToRaise(s, a.sim, a.slot, a.def.id), (s, a) => `needs ${format(raiseCost(s, a.sim, a.slot, a.def.id))} more FLOPS free while it runs`),
  ],
  caps: [
    requirement<ConstantOf>('inside its universe’s range', ['meta:widen'], (s, a) => (a.slot.constants[a.def.id]?.level ?? 0) < rangeOf(s, a.sim, a.def), (_s, a) => `widen ${a.sim.name}’s range first`),
  ],
  costs: [CONSTANT_COST, PAIRED_COST],
  level: (_s, a) => a.slot.constants[a.def.id]?.level ?? 0,
  maxLevel: (a) => a.def.maxLevel,
};

/** Widening a universe's range: research, paid with insight and kept through Reflection (D-044). */
export const WIDEN: Purchasable<{ sim: UniverseSim; slot: UniverseSlot }> = {
  kind: 'purchasable',
  id: 'meta:widen',
  label: 'A universe’s range',
  store: 'meta',
  shows: [requirement('the game is written', ['gate:write'], (_s, a) => a.slot.unlocked, 'not written yet')],
  gates: [],
  caps: [],
  costs: [cost(INSIGHT, 'widening a range', [], (_s, a) => new Decimal(widenCost(a.sim.tier, a.level)))],
  level: (s, a) => widened(s, a.sim.id),
  maxLevel: () => WIDEN_MAX,
  maxed: 'its whole range is open',
};

/** What exposing a hidden constant costs: one God exposed in an earlier run comes back cheaper. */
export const EXPOSE_COST = cost<{ sim: UniverseSim; def: LocalConstantDef }>(
  CYCLES,
  'exposing a constant',
  [],
  (_s, a) => exposeBaseCost(a.def),
  costTimes('remembered from an earlier run', REMEMBERED, ['reset:reflection'], (s, a) => s.meta.known.includes(knownConstant(a.sim.id, a.def.id))),
  costRound('ceil', (s, a) => s.meta.known.includes(knownConstant(a.sim.id, a.def.id))),
);

/** Letting a game run in the background: free once memory is installed, as far as memory goes (D-037). */
export const BACKGROUND_GATE = gate<{ sim: UniverseSim; slot: UniverseSlot }>(
  'gate:background',
  'Run a game in the background',
  requirement('memory is installed', [upgrade('memory').id], (s) => upgradeLevel(s, 'memory') > 0, 'add memory first'),
  requirement('the game is written', ['gate:write'], (_s, a) => a.slot.unlocked, 'not written yet'),
);

/** What opens a generator tier: nothing, some of the tier below bought, or God's complexity. */
function tierOpens(def: TierDef): Requirement[] {
  const o = def.opens;
  if (!o) return [];
  if ('complexity' in o) return [complexityAtLeast(o.complexity)];
  const below = tierById(o.after)!;
  return [requirement(`${o.bought} ${below.name.toLowerCase()} bought`, [`machine:${o.after}`], (s) => (s.computer.tiers[o.after]?.bought ?? 0) >= o.bought, `needs ${o.bought} ${below.name.toLowerCase()} first`)];
}

/** One more of a generator tier, for cycles, once it is open. */
function tierPurchasable(def: TierDef): Purchasable {
  const price: Cost<Level> = cost(CYCLES, def.name, [], (_s, a) => new Decimal(tierCost(def, a.level)));
  return {
    kind: 'purchasable',
    id: `machine:${def.id}`,
    label: def.name,
    store: 'machine',
    shows: [],
    gates: tierOpens(def),
    caps: [],
    costs: [price],
    level: (s) => s.computer.tiers[def.id]?.bought ?? 0,
    maxLevel: () => Infinity,
  };
}

export const UPGRADES: ReadonlyMap<string, Purchasable> = new Map(COMPUTER_UPGRADES.map((d) => [d.id, upgradePurchasable(d)]));
export const TIER_BUYS: ReadonlyMap<string, Purchasable> = new Map(TIERS.map((d) => [d.id, tierPurchasable(d)]));
export const PART_BUYS: ReadonlyMap<string, Purchasable> = new Map(PARTS.map((d) => [d.id, partPurchasable(d)]));
export const META_BUYS: ReadonlyMap<string, Purchasable> = new Map(META_CONSTANTS.map((d) => [d.id, metaPurchasable(d)]));

export const PURCHASABLES: readonly Purchasable<never>[] = [...UPGRADES.values(), ...TIER_BUYS.values(), ...PART_BUYS.values(), ...META_BUYS.values(), CONSTANT, WIDEN];

// ---------------------------------------------------------------- paying

/** How much of a currency there is now. */
export function amountOf(s: GameState, currency: NodeId): Decimal {
  if (currency === CYCLES) return s.computer.compute;
  if (currency === INSIGHT) return new Decimal(s.meta.insight);
  if (currency.startsWith(`${YIELD}:`)) return yieldOf(s, currency.slice(YIELD.length + 1));
  return new Decimal(0);
}

/** A shortfall, in the words players already see. */
export function notEnough(currency: NodeId): string {
  if (currency === CYCLES) return 'not enough cycles';
  if (currency === INSIGHT) return 'not enough insight';
  if (currency.startsWith(`${YIELD}:`)) {
    const sim = universeById(currency.slice(YIELD.length + 1));
    return `not enough ${sim?.outputUnit ?? 'material'}`;
  }
  return 'not enough';
}

// ---------------------------------------------------------------- caps (worked out here so a part's cap reads the same data the map shows)

/** God's complexity from a fully grown universe of this one's tier. */
export function tierPointsOf(sim: UniverseSim): number {
  const tier = Math.max(0, Math.min(COMPLEXITY_POINTS.length - 1, Math.floor(sim.tier) || 0));
  return COMPLEXITY_POINTS[tier]!;
}

/** How many levels a part can have now: one once its universe is written, up to all of them as it grows (D-032 §2). */
export function partCapOf(s: GameState, def: PartDef): number {
  const sim = universeById(def.universe);
  const slot = s.universes[def.universe];
  if (!sim || !slot?.unlocked) return 0;
  const share = Math.min(1, slot.peak / tierPointsOf(sim));
  return Math.min(def.maxLevel, 1 + Math.floor((def.maxLevel - 1) * share + 1e-9));
}

// ---------------------------------------------------------------- gates
// Each gate's requirements run in order and the first that fails is the
// reason the player sees. The engine works out the arguments (God's
// complexity, a check's price) and the gate decides.

/** Writing a game: what the engine knows when it asks. */
export type WriteArgs = { sim: UniverseSim; god: number; material: { from: string; amount: Decimal; have: Decimal } | null; flops: number };

function nameOf(id: string): string {
  return universeById(id)?.name ?? id;
}

export const WRITE_GATE = gate<WriteArgs>(
  'gate:write',
  'Write a game',
  requirement('not written yet', ['score:written'], (s, a) => !s.universes[a.sim.id]?.unlocked, 'already written'),
  requirement('God’s complexity', ['score:complexity'], (_s, a) => a.god >= a.sim.unlock.complexity, (_s, a) => `needs complexity ${a.sim.unlock.complexity}`),
  requirement('the older game is written', ['score:written'], (s, a) => !a.material || !!s.universes[a.material.from]?.unlocked, (_s, a) => `needs ${nameOf(a.material!.from)} written first`),
  requirement('yield from the older game', [YIELD], (_s, a) => !a.material || a.material.have.gte(a.material.amount), (_s, a) => {
    const from = universeById(a.material!.from);
    return `needs ${format(a.material!.amount)} ${from?.outputUnit ?? ''} of ${from?.name ?? a.material!.from}'s yield`.replace('  ', ' ');
  }),
  requirement('FLOPS', [FLOPS.id, REQUIREMENT.id], (s, a) => evaluate(FLOPS, s, undefined) >= a.flops - 1e-9, (_s, a) => `needs ${format(a.flops)} FLOPS`),
);

/** Booting a written game: room for its requirement in FLOPS, besides what else runs (D-042). */
export type BootArgs = { sim: UniverseSim; need: number; free: number };

export const BOOT_GATE = gate<BootArgs>(
  'gate:boot',
  'Boot a game',
  requirement('written', ['gate:write'], (s, a) => !!s.universes[a.sim.id]?.unlocked, 'not written yet'),
  requirement('room in FLOPS', [FLOPS_POOL.id, REQUIREMENT.id], (_s, a) => a.free >= a.need - 1e-9, (_s, a) => `needs ${format(a.need)} FLOPS, ${format(Math.max(0, a.free))} free: turn its constants down, or add FLOPS`),
);

export type ExposeArgs = { sim: UniverseSim; surfaced: boolean; at: number; cost: Decimal };

export const EXPOSE_GATE = gate<ExposeArgs>(
  'gate:expose',
  'Expose a constant',
  requirement('run long enough, or grow enough', ['source:ran', 'record:peak'], (_s, a) => a.surfaced, (_s, a) => `${a.sim.name} must run longer, or reach complexity ${a.at}`),
  requirement('cycles', [CYCLES], (s, a) => s.computer.compute.gte(a.cost), 'not enough cycles'),
);

export type RefactorArgs = { slot: UniverseSlot; raw: number; at: number };

export const REFACTOR_GATE = gate<RefactorArgs>(
  'gate:refactor',
  'Refactor a game',
  requirement('written', ['score:written'], (_s, a) => a.slot.unlocked, 'not written yet'),
  requirement('the game’s complexity reaches its threshold', [REFACTOR_AT.id, 'record:peak'], (_s, a) => a.raw >= a.at, (_s, a) => `needs complexity ${a.at}`),
);

export const REFLECT_GATE = gate<{ god: number }>(
  'gate:reflect',
  'Reflect',
  requirement(`God’s complexity reaches ${REFLECT_AT}`, ['score:complexity'], (_s, a) => a.god >= REFLECT_AT, `needs complexity ${REFLECT_AT}`),
);

/** Would following stdout from `to` come back round to `from`? */
function makesLoop(s: GameState, from: string, to: string): boolean {
  let cur: string | undefined = to;
  for (let i = 0; cur && i < 16; i++) {
    if (cur === from) return true;
    cur = pipeFrom(s, cur)?.to;
  }
  return false;
}

export const PIPE_GATE = gate<{ from: string; to: string }>(
  'gate:pipe',
  'Pipe one game into another',
  requirement('/bin/sh is installed', [upgrade('shell').id], (s) => upgradeLevel(s, 'shell') > 0, 'install /bin/sh first'),
  requirement('two different games', [], (_s, a) => a.from !== a.to, 'a universe can’t be piped into itself'),
  requirement('both games are written', ['score:written'], (s, a) => !!s.universes[a.from]?.unlocked && !!s.universes[a.to]?.unlocked, 'both universes must be written'),
  requirement('the target has no stdin yet', ['conv:pipe'], (s, a) => {
    const into = pipeInto(s, a.to);
    return !into || into.from === a.from;
  }, (_s, a) => `${nameOf(a.to)} already has a stdin`),
  requirement('no loop', ['conv:pipe'], (s, a) => !makesLoop(s, a.from, a.to), 'that would make a loop'),
  requirement('a free slot on the Bus', [PIPE_LIMIT.id], (s, a) => !!pipeFrom(s, a.from) || s.pipes.length < PIPE_LIMIT.read(s, undefined), (s) =>
    s.pipes.length === 1 ? 'the Bus carries one pipe: build it up for more' : `the Bus carries ${s.pipes.length} pipes: build it up for more`,
  ),
);

export const BUILD_GATE = gate<{ id: string }>(
  'gate:build',
  'Set a constant in god.conf',
  requirement('god.conf and its fader are installed', [upgrade('godconf').id, ...SHARED_CONSTANTS.map((d) => upgrade(faderId(d.id)).id)], (s, a) => upgradeLevel(s, 'godconf') > 0 && upgradeLevel(s, faderId(a.id)) > 0, 'install its fader first'),
);

export const GATES: readonly Gate<never>[] = [WRITE_GATE, BOOT_GATE, EXPOSE_GATE, REFACTOR_GATE, REFLECT_GATE, PIPE_GATE, BUILD_GATE, BACKGROUND_GATE];

/** What each gate spends when it opens, for the map. */
export const GATE_SPENDS: Readonly<Record<NodeId, readonly NodeId[]>> = {
  'gate:write': [YIELD],
  'gate:expose': [CYCLES],
};

// ---------------------------------------------------------------- resets and their milestones

/**
 * Reflection (D-036): resets the computer and keeps every game's own save.
 * Its keep list grows with the Reflection milestones below; the engine's
 * reflect() reads the list, so what survives is data.
 */
export const REFLECTION_RESET: Reset = {
  kind: 'reset',
  id: 'reset:reflection',
  label: 'Reflection',
  about: 'Resets the computer and pays insight for God’s complexity; every game keeps its own save, and installs and constants come back cheaper.',
  takes: ['score:complexity'],
  makes: [INSIGHT],
  reads: ['gate:reflect'],
  clears: ['cycles', 'upgrades and installs', 'parts', 'pipes and yield', 'the build', 'which games are written', 'each game’s constants and output'],
  keeps: ['games', 'insight', 'tests'],
};

function reflections(n: number, label: string, about: string, line: string, keeps: string[] = []): Milestone {
  return {
    kind: 'milestone',
    id: `milestone:reflection:${n}`,
    label,
    about,
    reads: [REFLECTION_RESET.id],
    reached: (s) => s.counters.reflections >= n,
    line,
    keeps: keeps.map((key) => ({ reset: REFLECTION_RESET.id, key })),
  };
}

/** Each Reflection makes the next lighter (D-036): keep more, automate the computer. Computer actions only, never play. */
export const REFLECTION_MILESTONES: readonly Milestone[] = [
  reflections(1, 'Reflection 1: the CPU remembers', 'The CPU keeps its overclock through a Reflection.', 'God remembers how fast he likes to think: the CPU keeps its overclock from now on.', ['upgrade:cpu']),
  reflections(2, 'Reflection 2: the threads remember', 'The threads bought survive a Reflection.', 'God keeps his threads from now on: each run starts with the threads he bought.', ['tier:threads']),
  reflections(3, 'Reflection 3: refactor by itself', 'A cron job refactors any game that’s ready, unless it’s open.', 'God writes his first cron job: games refactor by themselves when they’re ready.'),
  reflections(4, 'Reflection 4: installs stay', 'Every install survives a Reflection.', 'The computer keeps its installs from now on.', ['installs']),
  reflections(5, 'Reflection 5: cron', 'A cron job overclocks the CPU and buys threads whenever they’re affordable.', 'cron is installed: the CPU and the threads upgrade themselves.'),
];

// ---------------------------------------------------------------- events

/**
 * Prayers and bug reports from the games' inhabitants (D-036): one arrives
 * every few minutes, waits on the computer (three at most, so time away
 * costs nothing) and pays when answered. It never interrupts a game.
 */
export const PRAYER: EventDef = {
  kind: 'event',
  id: 'event:prayer',
  label: 'Prayers',
  about: 'The inhabitants of a written game pray, or file a bug; answer for a reward.',
  every: [180, 360],
  waits: 3,
  shows: [requirement('two games written', [written.id], (s) => writtenCount(s) >= 2, 'write two games first')],
  rewards: [
    { kind: 'effect', effect: BLESSING, label: `×${BLESSING_MULT} cycles for ${BLESSING.lasts} s` },
    { kind: 'burst', seconds: 120, label: 'two minutes of cycles at once' },
    { kind: 'constant', label: 'a free level of one of its constants' },
  ],
};

export const EVENTS: readonly EventDef[] = [PRAYER];

// ---------------------------------------------------------------- pools

/** Memory: split among the games running unopened, each taking its declared size. */
export const MEMORY_POOL: PoolDef = {
  kind: 'pool',
  id: 'pool:memory',
  label: 'Memory',
  about: 'Shared among the games running in the background; each takes its own size.',
  size: MEMORY,
  shares: (s) =>
    UNIVERSES.flatMap((sim) => {
      const slot = s.universes[sim.id];
      return slot?.background && slot.resident ? [{ holder: sim.id, amount: sim.memory }] : [];
    }),
};

export const POOLS: readonly PoolDef[] = [FLOPS_POOL, MEMORY_POOL];

// ---------------------------------------------------------------- tests

/** One of the computer's own tests (achievements). Games declare theirs in their contract. */
export interface TestDef {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  passes(s: GameState): boolean;
}

function test(id: string, name: string, about: string, passes: (s: GameState) => boolean): TestDef {
  return { id: `test:${id}`, name, about, passes };
}

function thousands(n: number): string {
  return ['a thousand', 'a million', 'a billion', 'a trillion', 'a quadrillion'][n - 1] ?? `1e${3 * n}`;
}

/** Tests about one game, the same for every game. */
export function gameTests(sim: UniverseSim): TestDef[] {
  return [
    test(`writes:${sim.id}`, `writes ${sim.file}`, `Write ${sim.name}.`, (s) => !!s.universes[sim.id]?.unlocked),
    test(`rungs:${sim.id}`, `${sim.file} reaches its third milestone`, `${sim.name}’s output reaches its third milestone in one run.`, (s) => (s.universes[sim.id]?.milestones ?? 0) >= 3),
    test(`refactors:${sim.id}`, `refactors ${sim.file}`, `Refactor ${sim.name} once.`, (s) => (s.counters.refactors[sim.id] ?? 0) > 0),
  ];
}

/** The computer's own tests, not about one game. */
export const COMPUTER_TESTS: readonly TestDef[] = [
  ...COMPUTER_UPGRADES.filter(isInstall).map((def) => test(`install:${def.id}`, `installs ${def.name}`, `Install ${def.name}.`, (s) => upgradeLevel(s, def.id) > 0)),
  test('cpu:10', 'overclocks the CPU to 10', 'Overclock the CPU ten times in one run.', (s) => upgradeLevel(s, 'cpu') >= 10),
  test('cpu:25', 'overclocks the CPU to 25', 'Overclock the CPU 25 times in one run.', (s) => upgradeLevel(s, 'cpu') >= 25),
  test('clock:100', 'presses CLOCK a hundred times', 'Tick cycles by hand a hundred times.', (s) => s.counters.clocks >= 100),
  test('threads:10', 'runs ten threads', 'Have ten threads running at once.', (s) => (s.computer.tiers.threads?.amount ?? 0) >= 10),
  test('processes:1', 'starts a process', 'Start a process.', (s) => (s.computer.tiers.processes?.bought ?? 0) >= 1),
  test('cores:1', 'adds a core', 'Add a core.', (s) => (s.computer.tiers.cores?.bought ?? 0) >= 1),
  test('part', 'builds a part', 'Build any part of the computer.', (s) => PARTS.some((p) => partLevel(s, p.id) > 0)),
  test('parts:all', 'builds every part', 'Have every part built at once.', (s) => PARTS.every((p) => partLevel(s, p.id) > 0)),
  test('pipe', 'pipes one game into another', 'Connect a pipe.', (s) => s.pipes.length > 0),
  test('pipes:3', 'runs three pipes at once', 'Have three pipes connected at once.', (s) => s.pipes.length >= 3),
  test('expose', 'exposes a constant', 'Expose a hidden constant in any game.', (s) => Object.values(s.universes).some((u) => u.unlocked && u.exposed > 1)),
  test('build', 'changes the physics', 'Set any shared constant away from its default.', (s) => SHARED_CONSTANTS.some((d) => (s.shared[d.id] ?? d.default) !== d.default)),
  test('prayer', 'answers a prayer', 'Answer a prayer from a game’s inhabitants.', (s) => s.counters.answered >= 1),
  test('prayers:10', 'answers ten prayers', 'Answer ten prayers.', (s) => s.counters.answered >= 10),
  test('reflect:1', 'reflects', 'Reflect once.', (s) => s.counters.reflections >= 1),
  test('reflect:3', 'reflects three times', 'Reflect three times.', (s) => s.counters.reflections >= 3),
  test('reflect:5', 'reflects five times', 'Reflect five times.', (s) => s.counters.reflections >= 5),
  ...[1, 2, 3, 4, 5].map((n) => test(`cycles:${n}`, `earns ${thousands(n)} cycles in one run`, `Earn ${thousands(n)} cycles in one run.`, (s) => s.computer.totalCompute.gte(1000 ** n))),
  ...[100, 400, 1000].map((c) => test(`complexity:${c}`, `reaches complexity ${c}`, `Reach God’s complexity ${c}.`, (s) => s.meta.bestComplexity >= c)),
];

// ---------------------------------------------------------------- flows

export const FLOWS: readonly Flow[] = [
  { kind: 'generator', id: 'gen:cpu', label: 'CPU', about: 'Adds FLOPS to the machine’s capacity.', takes: [], makes: [FLOPS_POOL.id], reads: [CPU_FLOPS.id] },
  { kind: 'generator', id: 'gen:mining', label: 'Mining', about: 'Every FLOP no universe holds mines cycles, every second.', takes: [], makes: [CYCLES], reads: [MINING.id, FLOPS_POOL.id] },
  { kind: 'generator', id: 'gen:clock', label: 'CLOCK', about: 'Ticks cycles by hand, one press at a time.', takes: [], makes: [CYCLES], reads: [CLOCK_CYCLES.id] },
  { kind: 'generator', id: 'gen:threads', label: 'Threads', about: 'Each running thread adds FLOPS to the machine’s capacity.', takes: [], makes: [FLOPS_POOL.id], reads: [THREAD_FLOPS.id] },
  { kind: 'generator', id: 'gen:processes', label: 'Processes', about: 'Each running process spawns threads every second.', takes: [], makes: ['tier:threads'], reads: [PROCESS_RATE.id, 'tier:processes'] },
  { kind: 'generator', id: 'gen:cores', label: 'Cores', about: 'Each core forks processes every second.', takes: [], makes: ['tier:processes'], reads: [CORE_RATE.id, 'tier:cores'] },
  {
    kind: 'generator',
    id: 'gen:games',
    label: 'Running games',
    about: 'Each game that is open, or running in the background in memory, makes output, holding its FLOPS requirement while it runs.',
    takes: [FLOPS_POOL.id],
    makes: [OUTPUT],
    reads: [OUTPUT_MULT.id, MEMORY.id, REQUIREMENT.id, 'gate:boot', 'gate:background', 'source:focus', 'constant', ...SHARED_CONSTANTS.map((d) => `shared:${d.id}`)],
  },
  { kind: 'converter', id: 'conv:yield', label: 'Yield', about: 'Keeps each game’s output as its yield, in its own unit (the default cable); nothing a game makes turns into cycles.', takes: [OUTPUT], makes: [YIELD], reads: [] },
  { kind: 'generator', id: 'gen:insight', label: 'Insight milestones', about: 'Each rung of a game’s ladder pays insight once per version, ever; a new version climbs the ladder again and pays more per rung.', takes: [], makes: [INSIGHT], reads: ['milestone:output', 'gate:refactor'] },
  { kind: 'converter', id: 'conv:pipe', label: 'Pipe', about: 'Spends a game’s output tuning another game’s constant; a crash leaks corruption downstream.', takes: [OUTPUT], makes: ['source:flow'], reads: ['gate:pipe', GRANT.id] },
  { kind: 'converter', id: 'conv:respec', label: 'Recompile god.conf', about: 'Changing the build costs cycles and pauses the games while it recompiles.', takes: [CYCLES], makes: SHARED_CONSTANTS.map((d) => `shared:${d.id}`), reads: ['gate:build', RECOMPILE.id] },
  REFLECTION_RESET,
];
