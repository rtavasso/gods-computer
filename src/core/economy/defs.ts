// Today's economy, declared: every currency, score, stat, purchasable, gate
// and flow in the game, in the kernel's terms (kernel.ts). The engine works
// its numbers out from these, and the economy map (graph.ts, docs/economy.md,
// economy.html) is drawn from them, so the map can't drift from the game.
//
// To add something: declare it here, read it in the engine through the
// kernel, and the map, its checks and the golden ledgers pick it up.
import { Decimal, format } from '../bignum.ts';
import { SHARED_CONSTANTS } from '../build.ts';
import { COMPUTER_UPGRADES, OFFLINE_CAP_SECONDS, RECOMPILE_SECONDS, compileMult, cpuRate, faderId, isInstall, type ComputerUpgradeDef, type Unlock } from '../computer.ts';
import type { LocalConstantDef } from '../constants.ts';
import { KNOWLEDGE_MULT, META_CONSTANTS, REFLECT_AT, refactorMult, thinkingMult, type MetaConstantDef } from '../meta.ts';
import { PARTS, awayHours, backgroundMult, busMult, clockMult, coolingMult, memoryFrom, pipeSlots, toolchainMult, type PartDef } from '../parts.ts';
import { REMEMBERED, exposeBaseCost, knownConstant, knownInstall } from '../progression.ts';
import { universeById } from '../registry.ts';
import type { GameState, UniverseSlot } from '../state.ts';
import type { UniverseSim } from '../universe.ts';
import { focusedId, materialOf, metaLevel, partLevel, pipeFrom, pipeInto, sharedRead, upgradeLevel, writtenCount } from '../engine/read.ts';
import {
  by,
  cost,
  costBy,
  costRound,
  costTimes,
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

// ---------------------------------------------------------------- currencies and scores

export const CYCLES = 'currency:cycles';
export const OUTPUT = 'currency:output';
export const MATERIAL = 'currency:material';
export const INSIGHT = 'currency:insight';

/** A universe's material, as a currency id the kernel can pay with. */
export function materialCurrency(universe: string): NodeId {
  return `${MATERIAL}:${universe}`;
}

export const CURRENCIES: readonly MapNode[] = [
  { kind: 'currency', id: CYCLES, label: 'Cycles', about: 'What the computer runs on and spends on nearly everything.' },
  { kind: 'currency', id: OUTPUT, label: 'Output', about: 'What each running game makes (lines, beats, ore…), in its own unit; it goes down its cable.' },
  { kind: 'currency', id: MATERIAL, label: 'Material', about: 'A game’s output kept in the bin instead of compiled; builds parts and writes later games.' },
  { kind: 'currency', id: INSIGHT, label: 'Insight', about: 'Paid by a Reflection for the complexity reached; spent on God’s own constants.' },
];

export const SCORES: readonly MapNode[] = [
  { kind: 'score', id: 'score:complexity', label: 'God’s complexity', about: 'Every game’s best complexity this run, plus parts and pipes.', reads: ['source:peak', ...PARTS.map((p) => `part:${p.id}`), 'conv:pipe'] },
  { kind: 'score', id: 'score:written', label: 'Games written', about: 'How many games are written this run.', reads: ['gate:write'] },
];

/** Raw facts the economy reads that aren't a currency, a level or a stat. */
export const SOURCES: readonly MapNode[] = [
  { kind: 'source', id: 'source:peak', label: 'A game’s best complexity', about: 'The best a game has reached this run, scaled to God’s complexity.' },
  { kind: 'source', id: 'source:refactors', label: 'Refactors', about: 'Times a game has been refactored this run.', reads: ['gate:refactor'] },
  { kind: 'source', id: 'source:version', label: 'Version', about: 'A game’s version; refactoring moves it up.', reads: ['gate:refactor'] },
  { kind: 'source', id: 'source:ran', label: 'Seconds run', about: 'How long a game has run this run.', reads: ['gen:games'] },
  { kind: 'source', id: 'source:corrupted', label: 'Corruption', about: 'Seconds left of garbage leaked in from a crashed pipe.', reads: ['conv:pipe'] },
  { kind: 'source', id: 'source:focus', label: 'Open game', about: 'The game on screen, while the window has focus.' },
  { kind: 'source', id: 'source:game-rate', label: 'A game’s cycles per output', about: 'What one unit of a game’s output is worth, set by the game.' },
  { kind: 'source', id: 'source:flow', label: 'Pipe flow', about: 'Cycles per second a piped game would have compiled.', reads: ['gen:games', 'stat:cyclesPerOutput'] },
  ...SHARED_CONSTANTS.map((def): MapNode => ({ kind: 'source', id: `shared:${def.id}`, label: def.name, about: `The build’s ${def.name}: read by the games whose rules use it.`, reads: ['conv:respec'] })),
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

type Slot = { slot: UniverseSlot };
const refactors = source<Slot>('source:refactors', 'Refactors', (_s, a) => a.slot.refactors);
const corrupted = source<Slot>('source:corrupted', 'Corrupted', (_s, a) => a.slot.corrupted);
const unopened = source<Slot>('source:focus', 'Not open', (s, a) => (focusedId(s) !== a.slot.id ? 1 : 0));
const gameRate = source<{ sim: UniverseSim }>('source:game-rate', 'The game’s own rate', (_s, a) => a.sim.cyclesPerOutput);
const flow = source<{ flow: number }>('source:flow', 'Cycles/s piped in', (_s, a) => a.flow);

// ---------------------------------------------------------------- stats

/** Multiplier on every cycle the computer earns: THINKING_SPEED and the Clock. */
export const CYCLE_MULT = stat('stat:cycleMult', 'Cycle multiplier', 'Every cycle the computer earns, from the CPU and compiled.', by('base', 'THINKING_SPEED', meta('THINKING_SPEED'), thinkingMult), by('mul', 'Clock', part('clock'), clockMult));

export const CPU_RATE = stat('stat:cpuRate', 'CPU cycles/s', 'What the CPU earns each second, whatever else is running.', by('base', 'Overclock CPU', upgrade('cpu'), cpuRate), by('mul', 'cycle multiplier', CYCLE_MULT));

export const CYCLES_PER_OUTPUT = stat<{ sim: UniverseSim }>(
  'stat:cyclesPerOutput',
  'Cycles per output',
  'Cycles compiled from one unit of a game’s output.',
  by('base', 'the game’s own rate', gameRate),
  by('mul', 'Compiler optimizations', upgrade('compiler'), compileMult),
  by('mul', 'cycle multiplier', CYCLE_MULT),
);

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

export const STATS = [CYCLE_MULT, CPU_RATE, CYCLES_PER_OUTPUT, MEMORY, OFFLINE_CAP, RECOMPILE, PIPE_LIMIT, KNOWLEDGE, OUTPUT_MULT, GRANT, REFACTOR_AT] as const;

// ---------------------------------------------------------------- purchasables

type Level = { level: number };

function unlockRequirement(u: Unlock): { reads: NodeId; ok: (s: GameState) => boolean } {
  if ('written' in u) return { reads: written.id, ok: (s) => writtenCount(s) >= u.written };
  if ('installed' in u) return { reads: upgrade(u.installed).id, ok: (s) => upgradeLevel(s, u.installed) > 0 };
  return { reads: `shared:${u.reads}`, ok: (s) => sharedRead(s, u.reads) };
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
    caps: [requirement(`${def.universe} has grown enough`, ['source:peak'], (s) => partLevel(s, def.id) < partCapOf(s, def), () => `${sim()?.name ?? def.universe} must grow more first`)],
    costs: [cost(CYCLES, def.name, [], (_s, a: Level) => def.cost(a.level)), cost(materialCurrency(def.universe), `${def.name} material`, [], (_s, a: Level) => def.material(a.level))],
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

export const CONSTANT: Purchasable<ConstantOf> = {
  kind: 'purchasable',
  id: 'constant',
  label: 'A game’s constant',
  store: 'constants',
  shows: [
    requirement<ConstantOf>('the game is written', ['gate:write'], (_s, a) => a.slot.unlocked, 'not written yet'),
    requirement<ConstantOf>('the constant is exposed', ['gate:expose'], (_s, a) => a.sim.constants.slice(0, Math.max(1, a.slot.exposed)).some((c) => c.id === a.def.id), 'still hidden in its source'),
  ],
  gates: [],
  caps: [],
  costs: [CONSTANT_COST],
  level: (_s, a) => a.slot.constants[a.def.id]?.level ?? 0,
  maxLevel: (a) => a.def.maxLevel,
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

/** Letting a game run in the background (nohup): bought once per game per run. */
export const BACKGROUND: Purchasable<{ sim: UniverseSim; slot: UniverseSlot }> = {
  kind: 'purchasable',
  id: 'background',
  label: 'Run in the background',
  store: 'constants',
  shows: [requirement<{ sim: UniverseSim; slot: UniverseSlot }>('the game is written', ['gate:write'], (_s, a) => a.slot.unlocked, 'not written yet')],
  gates: [],
  caps: [],
  maxed: 'already running in background',
  costs: [cost(CYCLES, 'nohup', [], (_s, a: { sim: UniverseSim } & Level) => new Decimal(a.sim.backgroundCost))],
  level: (_s, a) => (a.slot.background ? 1 : 0),
  maxLevel: () => 1,
};

export const UPGRADES: ReadonlyMap<string, Purchasable> = new Map(COMPUTER_UPGRADES.map((d) => [d.id, upgradePurchasable(d)]));
export const PART_BUYS: ReadonlyMap<string, Purchasable> = new Map(PARTS.map((d) => [d.id, partPurchasable(d)]));
export const META_BUYS: ReadonlyMap<string, Purchasable> = new Map(META_CONSTANTS.map((d) => [d.id, metaPurchasable(d)]));

export const PURCHASABLES: readonly Purchasable<never>[] = [...UPGRADES.values(), ...PART_BUYS.values(), ...META_BUYS.values(), CONSTANT, BACKGROUND];

// ---------------------------------------------------------------- paying

/** How much of a currency there is now. */
export function amountOf(s: GameState, currency: NodeId): Decimal {
  if (currency === CYCLES) return s.computer.compute;
  if (currency === INSIGHT) return new Decimal(s.meta.insight);
  if (currency.startsWith(`${MATERIAL}:`)) return materialOf(s, currency.slice(MATERIAL.length + 1));
  return new Decimal(0);
}

/** A shortfall, in the words players already see. */
export function notEnough(currency: NodeId): string {
  if (currency === CYCLES) return 'not enough cycles';
  if (currency === INSIGHT) return 'not enough insight';
  if (currency.startsWith(`${MATERIAL}:`)) {
    const sim = universeById(currency.slice(MATERIAL.length + 1));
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
export type WriteArgs = { sim: UniverseSim; god: number; material: { from: string; amount: Decimal; have: Decimal } | null; cycles: Decimal };

function nameOf(id: string): string {
  return universeById(id)?.name ?? id;
}

export const WRITE_GATE = gate<WriteArgs>(
  'gate:write',
  'Write a game',
  requirement('not written yet', ['score:written'], (s, a) => !s.universes[a.sim.id]?.unlocked, 'already written'),
  requirement('God’s complexity', ['score:complexity'], (_s, a) => a.god >= a.sim.unlock.complexity, (_s, a) => `needs complexity ${a.sim.unlock.complexity}`),
  requirement('the older game is written', ['score:written'], (s, a) => !a.material || !!s.universes[a.material.from]?.unlocked, (_s, a) => `needs ${nameOf(a.material!.from)} written first`),
  requirement('material from its bin', [MATERIAL], (_s, a) => !a.material || a.material.have.gte(a.material.amount), (_s, a) => {
    const from = universeById(a.material!.from);
    return `needs ${format(a.material!.amount)} ${from?.outputUnit ?? ''} from ${from?.name ?? a.material!.from}'s bin`.replace('  ', ' ');
  }),
  requirement('cycles', [CYCLES], (s, a) => s.computer.compute.gte(a.cycles), 'not enough cycles'),
);

export type ExposeArgs = { sim: UniverseSim; surfaced: boolean; at: number; cost: Decimal };

export const EXPOSE_GATE = gate<ExposeArgs>(
  'gate:expose',
  'Expose a constant',
  requirement('run long enough, or grow enough', ['source:ran', 'source:peak'], (_s, a) => a.surfaced, (_s, a) => `${a.sim.name} must run longer, or reach complexity ${a.at}`),
  requirement('cycles', [CYCLES], (s, a) => s.computer.compute.gte(a.cost), 'not enough cycles'),
);

export type RefactorArgs = { slot: UniverseSlot; raw: number; at: number };

export const REFACTOR_GATE = gate<RefactorArgs>(
  'gate:refactor',
  'Refactor a game',
  requirement('written', ['score:written'], (_s, a) => a.slot.unlocked, 'not written yet'),
  requirement('the game’s complexity reaches its threshold', [REFACTOR_AT.id, 'source:peak'], (_s, a) => a.raw >= a.at, (_s, a) => `needs complexity ${a.at}`),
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

export const BIN_GATE = gate('gate:bin', 'Route a game to the bin', requirement('mkdir /bin is installed', [upgrade('bin').id], (s) => upgradeLevel(s, 'bin') > 0, 'install mkdir /bin first'));

export const BUILD_GATE = gate<{ id: string }>(
  'gate:build',
  'Set a constant in god.conf',
  requirement('god.conf and its fader are installed', [upgrade('godconf').id, ...SHARED_CONSTANTS.map((d) => upgrade(faderId(d.id)).id)], (s, a) => upgradeLevel(s, 'godconf') > 0 && upgradeLevel(s, faderId(a.id)) > 0, 'install its fader first'),
);

export const GATES: readonly Gate<never>[] = [WRITE_GATE, EXPOSE_GATE, REFACTOR_GATE, REFLECT_GATE, PIPE_GATE, BIN_GATE, BUILD_GATE];

/** What each gate spends when it opens, for the map. */
export const GATE_SPENDS: Readonly<Record<NodeId, readonly NodeId[]>> = {
  'gate:write': [CYCLES, MATERIAL],
  'gate:expose': [CYCLES],
};

// ---------------------------------------------------------------- flows

export const FLOWS: readonly Flow[] = [
  { kind: 'generator', id: 'gen:cpu', label: 'CPU', about: 'Earns cycles every second, whatever is running.', takes: [], makes: [CYCLES], reads: [CPU_RATE.id] },
  {
    kind: 'generator',
    id: 'gen:games',
    label: 'Running games',
    about: 'Each game that is open, or running in the background in memory, makes output.',
    takes: [],
    makes: [OUTPUT],
    reads: [OUTPUT_MULT.id, MEMORY.id, 'background', 'source:focus', 'constant', ...SHARED_CONSTANTS.map((d) => `shared:${d.id}`)],
  },
  { kind: 'converter', id: 'conv:compiler', label: 'Compiler', about: 'Compiles output into cycles (the default cable).', takes: [OUTPUT], makes: [CYCLES], reads: [CYCLES_PER_OUTPUT.id] },
  { kind: 'converter', id: 'conv:bin', label: 'Bin', about: 'Keeps a game’s output as its material instead.', takes: [OUTPUT], makes: [MATERIAL], reads: ['gate:bin'] },
  { kind: 'converter', id: 'conv:pipe', label: 'Pipe', about: 'Spends a game’s output tuning another game’s constant; a crash leaks corruption downstream.', takes: [OUTPUT], makes: ['source:flow'], reads: ['gate:pipe', GRANT.id] },
  { kind: 'converter', id: 'conv:respec', label: 'Recompile god.conf', about: 'Changing the build costs cycles and pauses the games while it recompiles.', takes: [CYCLES], makes: SHARED_CONSTANTS.map((d) => `shared:${d.id}`), reads: ['gate:build', RECOMPILE.id] },
  { kind: 'reset', id: 'reset:reflection', label: 'Reflection', about: 'Resets the run and pays insight for God’s complexity; installs and constants come back cheaper.', takes: ['score:complexity'], makes: [INSIGHT], reads: ['gate:reflect'] },
];
