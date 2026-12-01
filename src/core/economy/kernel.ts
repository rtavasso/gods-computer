// The economy kernel: a few small kinds of node that every number in the
// game is built from, so a number can say where it comes from and the map
// of the economy is drawn from the same definitions the engine runs.
//
//   Source       a raw value read from the state: a level, an amount, a fact.
//   Stat         a number worked out from a base and ordered steps
//                (×, +, max, min, ceil, floor), each reading sources or stats.
//   Cost         what the next level of something costs, in one currency.
//   Requirement  one thing that must hold, with what to say when it doesn't.
//   Gate         an ordered list of requirements: the first that fails is
//                the reason, so messages stay the ones players already see.
//   Purchasable  something with levels that costs currencies (upgrades,
//                installs, parts, God's meta-constants, a game's constants).
//   Flow         a generator, converter or sink, declared for the map; the
//                engine runs it.
//   Reset        a flow that clears parts of the state and keeps the rest:
//                what it keeps can grow (Reflection milestones).
//   Milestone    something reached once: a story line, and what it opens.
//   Timed effect something that lasts a set time, then ends by itself.
//   Event        something that arrives on a seeded schedule, waits, and
//                pays a reward when answered (prayers).
//   Record       the best a value has reached, cleared by a chosen reset.
//   Pool         a fixed amount split among uses (memory among games).
//   Automator    a rule that does one computer action when it can, on a
//                fixed tick. Never plays a game.
//
// Every step names the nodes it reads, and helpers build the read and the
// name from the same Source object, so a declaration can't read one thing
// and claim another. src/core/economy/defs.ts declares today's economy in
// these terms; graph.ts draws the map from it (docs/economy.md, economy.html).
import { Decimal } from '../bignum.ts';
import type { GameState } from '../state.ts';

/** A node in the economy map: `kind:id`, e.g. `part:clock`, `currency:cycles`. */
export type NodeId = string;

/** A raw value the economy reads. `A` is what it is read for (a universe, a level), if anything. */
export interface Source<A = unknown> {
  readonly id: NodeId;
  readonly label: string;
  read(s: GameState, a: A): number;
}

/**
 * `base` starts a stat (it sets the running value); the rest act on it in
 * order. `softcap`: past the step's value, growth is raised to its `power`
 * (at · (v / at)^power), so gains slow past a line instead of stopping.
 */
export type StepOp = 'base' | 'mul' | 'add' | 'max' | 'min' | 'ceil' | 'floor' | 'softcap';

/** One step of a stat: an operation with a value, optionally only when something holds. */
export interface Step<A = unknown> {
  readonly label: string;
  readonly op: StepOp;
  /** Nodes the value (and `when`) read. */
  readonly reads: readonly NodeId[];
  value(s: GameState, a: A): number;
  when?(s: GameState, a: A): boolean;
  /** For `softcap`: the power past the line (0 < power ≤ 1). */
  readonly power?: number;
}

/** A number worked out from a base and ordered steps. A stat is itself a source. */
export interface Stat<A = unknown> extends Source<A> {
  readonly kind: 'stat';
  readonly about: string;
  readonly base: Step<A>;
  readonly steps: readonly Step<A>[];
}

/** One term of an explained number, for tooltips and the debug map. */
export interface Term {
  label: string;
  op: StepOp;
  value: number;
  /** The running result after this term. */
  result: number;
}

function applyOp(op: StepOp, v: number, x: number, power = 1): number {
  switch (op) {
    case 'softcap':
      return v <= x || x <= 0 ? v : x * (v / x) ** power;
    case 'base':
      return x;
    case 'mul':
      return v * x;
    case 'add':
      return v + x;
    case 'max':
      return Math.max(v, x);
    case 'min':
      return Math.min(v, x);
    case 'ceil':
      return Math.ceil(v);
    case 'floor':
      return Math.floor(v);
  }
}

function needsValue(op: StepOp): boolean {
  return op !== 'ceil' && op !== 'floor';
}

/** Work a stat out. Steps apply left to right, so the order is the arithmetic. */
export function evaluate<A>(stat: Pick<Stat<A>, 'base' | 'steps'>, s: GameState, a: A): number {
  let v = stat.base.value(s, a);
  for (const step of stat.steps) {
    if (step.when && !step.when(s, a)) continue;
    v = applyOp(step.op, v, needsValue(step.op) ? step.value(s, a) : 0, step.power);
  }
  return v;
}

/** A stat's value with every term that made it, in order (skipped steps left out). */
export function explain<A>(stat: Pick<Stat<A>, 'base' | 'steps'>, s: GameState, a: A): Term[] {
  let v = stat.base.value(s, a);
  const terms: Term[] = [{ label: stat.base.label, op: 'base', value: v, result: v }];
  for (const step of stat.steps) {
    if (step.when && !step.when(s, a)) continue;
    const x = needsValue(step.op) ? step.value(s, a) : 0;
    v = applyOp(step.op, v, x, step.power);
    terms.push({ label: step.label, op: step.op, value: x, result: v });
  }
  return terms;
}

// ---------------------------------------------------------------- building stats

type Curve = (x: number) => number;
const same: Curve = (x) => x;

/** The source's own node, or nothing for a constant. */
function readsOf(src: Source<never> | null): NodeId[] {
  return src ? [src.id] : [];
}

/** A step that reads one source through a curve (a level → its multiplier, say). */
export function by<A>(op: StepOp, label: string, src: Source<A>, curve: Curve = same): Step<A> {
  return { label, op, reads: readsOf(src), value: (s, a) => curve(src.read(s, a)) };
}

/** A step with a fixed value. */
export function fixed<A = unknown>(op: StepOp, label: string, value: number): Step<A> {
  return { label, op, reads: [], value: () => value };
}

/** A step that applies only when a condition holds; its reads include the condition's. */
export function onlyWhen<A>(step: Step<A>, cond: Source<A>, test: (x: number) => boolean = (x) => x > 0): Step<A> {
  return { ...step, reads: [...step.reads, cond.id], when: (s, a) => test(cond.read(s, a)) };
}

/** Past `at`, growth is raised to `power`: the stat keeps rising, slower. */
export function softcap<A = unknown>(label: string, at: number, power: number): Step<A> {
  if (!(power > 0 && power <= 1)) throw new Error(`softcap power must be in (0, 1], got ${power}`);
  return { label, op: 'softcap', reads: [], value: () => at, power };
}

/** Round the running value. */
export function round<A = unknown>(op: 'ceil' | 'floor', label = op === 'ceil' ? 'rounded up' : 'rounded down'): Step<A> {
  return { label, op, reads: [], value: () => 0 };
}

export function stat<A = unknown>(id: NodeId, label: string, about: string, base: Step<A>, ...steps: Step<A>[]): Stat<A> {
  const def: Stat<A> = {
    kind: 'stat',
    id,
    label,
    about,
    base,
    steps,
    read: (s, a) => evaluate(def, s, a),
  };
  return def;
}

/** A raw source. `id` is the map node it belongs to. */
export function source<A = unknown>(id: NodeId, label: string, read: (s: GameState, a: A) => number): Source<A> {
  return { id, label, read };
}

/** Every node a stat reads, through its base and steps. */
export function statReads(stat: Pick<Stat<never>, 'base' | 'steps'>): NodeId[] {
  return [...new Set([...stat.base.reads, ...stat.steps.flatMap((st) => st.reads)])];
}

// ---------------------------------------------------------------- costs

export interface CostStep<A> {
  readonly label: string;
  readonly op: 'mul' | 'ceil' | 'floor';
  readonly reads: readonly NodeId[];
  value(s: GameState, a: A): number;
  when?(s: GameState, a: A): boolean;
}

/** What the next level of something costs, in one currency, from a curve and ordered steps. */
export interface Cost<A> {
  /** The currency, or the map's template for it when `currencyOf` picks one (a universe's yield). */
  readonly currency: NodeId;
  readonly label: string;
  readonly reads: readonly NodeId[];
  base(s: GameState, a: A): Decimal;
  readonly steps: readonly CostStep<A>[];
  /** Which currency exactly, when it depends on what is bought (D-044). */
  currencyOf?(s: GameState, a: A): NodeId;
  /** Charged only when this holds (D-044); always, if left out. */
  when?(s: GameState, a: A): boolean;
}

export function cost<A>(currency: NodeId, label: string, reads: readonly NodeId[], base: (s: GameState, a: A) => Decimal, ...steps: CostStep<A>[]): Cost<A> {
  return { currency, label, reads, base, steps };
}

/** A cost step that multiplies by a source through a curve, optionally only when something holds. */
export function costBy<A>(label: string, src: Source<A>, curve: Curve = same, when?: (s: GameState, a: A) => boolean): CostStep<A> {
  return { label, op: 'mul', reads: [src.id], value: (s, a) => curve(src.read(s, a)), ...(when ? { when } : {}) };
}

/** A fixed cost multiplier, optionally only when something holds. */
export function costTimes<A>(label: string, value: number, reads: readonly NodeId[] = [], when?: (s: GameState, a: A) => boolean): CostStep<A> {
  return { label, op: 'mul', reads, value: () => value, ...(when ? { when } : {}) };
}

/** Round a cost, optionally only when something holds. */
export function costRound<A>(op: 'ceil' | 'floor', when?: (s: GameState, a: A) => boolean): CostStep<A> {
  return { label: op === 'ceil' ? 'rounded up' : 'rounded down', op, reads: [], value: () => 0, ...(when ? { when } : {}) };
}

/** Is this cost charged here, and in which currency? null when it isn't charged. */
export function chargedIn<A>(c: Cost<A>, s: GameState, a: A): NodeId | null {
  if (c.when && !c.when(s, a)) return null;
  return c.currencyOf ? c.currencyOf(s, a) : c.currency;
}

export function priceOf<A>(c: Cost<A>, s: GameState, a: A): Decimal {
  let v = c.base(s, a);
  for (const step of c.steps) {
    if (step.when && !step.when(s, a)) continue;
    if (step.op === 'mul') v = v.mul(step.value(s, a));
    else if (step.op === 'ceil') v = v.ceil();
    else v = v.floor();
  }
  return v;
}

export function costReads<A>(c: Cost<A>): NodeId[] {
  return [...new Set([...c.reads, ...c.steps.flatMap((st) => st.reads)])];
}

// ---------------------------------------------------------------- requirements and gates

/** One thing that must hold, and what to say when it doesn't. */
export interface Requirement<A = unknown> {
  readonly label: string;
  readonly reads: readonly NodeId[];
  ok(s: GameState, a: A): boolean;
  missing(s: GameState, a: A): string;
}

export function requirement<A = unknown>(label: string, reads: readonly NodeId[], ok: (s: GameState, a: A) => boolean, missing: string | ((s: GameState, a: A) => string)): Requirement<A> {
  return { label, reads, ok, missing: typeof missing === 'string' ? () => missing : missing };
}

/** An ordered list of requirements: the first that fails is the reason. */
export interface Gate<A = unknown> {
  readonly kind: 'gate';
  readonly id: NodeId;
  readonly label: string;
  readonly requires: readonly Requirement<A>[];
}

export function gate<A = unknown>(id: NodeId, label: string, ...requires: Requirement<A>[]): Gate<A> {
  return { kind: 'gate', id, label, requires };
}

/** The first requirement that fails, in words, or null if all hold. */
export function firstMissing<A>(requires: readonly Requirement<A>[], s: GameState, a: A): string | null {
  for (const r of requires) if (!r.ok(s, a)) return r.missing(s, a);
  return null;
}

export function gateReads(g: Pick<Gate<never>, 'requires'>): NodeId[] {
  return [...new Set(g.requires.flatMap((r) => r.reads))];
}

/** Holds when `r` doesn't: exclusive branches, "not yet". */
export function not<A>(r: Requirement<A>, label: string, missing: string | ((s: GameState, a: A) => string)): Requirement<A> {
  return requirement(label, r.reads, (s, a) => !r.ok(s, a), missing);
}

/** Holds when any of `rs` does; says the first one's reason when none do. */
export function anyOf<A>(label: string, rs: readonly Requirement<A>[]): Requirement<A> {
  return {
    label,
    reads: [...new Set(rs.flatMap((r) => r.reads))],
    ok: (s, a) => rs.some((r) => r.ok(s, a)),
    missing: (s, a) => rs[0]?.missing(s, a) ?? 'not yet',
  };
}

/** Seconds since this run began (a Reflection starts a new run). */
export const RUN_TIME: Source = { id: 'source:runTime', label: 'Time this run', read: (s) => Math.max(0, s.time - s.runStarted) };

/** Holds once `seconds` have passed this run. */
export function elapsed<A = unknown>(seconds: number): Requirement<A> {
  return requirement(`${seconds} s into the run`, [RUN_TIME.id], (s) => RUN_TIME.read(s, undefined) >= seconds, `wait until ${Math.ceil(seconds / 60)} min into the run`);
}

// ---------------------------------------------------------------- purchasables

/**
 * Something with levels that costs currencies. The engine's buy actions all
 * run the same way: gates in order, then the max level, then caps, then each
 * cost, then spend and level up.
 */
export interface Purchasable<A = unknown> {
  readonly kind: 'purchasable';
  readonly id: NodeId;
  readonly label: string;
  /** Which store it lives in, for the map and the save. */
  readonly store: 'upgrades' | 'parts' | 'meta' | 'constants' | 'machine';
  /** Is it shown at all? Hidden things aren't offered; buying one says why. */
  readonly shows: readonly Requirement<A>[];
  /** Checked before the max level, in order. */
  readonly gates: readonly Requirement<A>[];
  /** Checked after the max level (a cap below the max), in order. */
  readonly caps: readonly Requirement<A>[];
  readonly costs: readonly Cost<A & { level: number }>[];
  level(s: GameState, a: A): number;
  maxLevel(a: A): number;
  /** What to say at the max level, if not "max level". */
  readonly maxed?: string;
}

export type BuyResult = { ok: true; level: number; paid: { currency: NodeId; amount: Decimal }[] } | { ok: false; reason: string };

/** Is it shown now? */
export function isShown<A>(p: Pick<Purchasable<A>, 'shows'>, s: GameState, a: A): boolean {
  return firstMissing(p.shows, s, a) === null;
}

/**
 * Can it be bought now, and for what? `have` says how much of a currency
 * there is; `notEnough` words a shortfall. Nothing is changed.
 */
export function quote<A>(p: Purchasable<A>, s: GameState, a: A, have: (currency: NodeId) => Decimal, notEnough: (currency: NodeId) => string): BuyResult {
  const gated = firstMissing(p.shows, s, a) ?? firstMissing(p.gates, s, a);
  if (gated) return { ok: false, reason: gated };
  const level = p.level(s, a);
  if (level >= p.maxLevel(a)) return { ok: false, reason: p.maxed ?? 'max level' };
  const capped = firstMissing(p.caps, s, a);
  if (capped) return { ok: false, reason: capped };
  const paid: { currency: NodeId; amount: Decimal }[] = [];
  const at = { ...a, level } as A & { level: number };
  for (const c of p.costs) {
    const currency = chargedIn(c, s, at);
    if (currency === null) continue;
    const amount = priceOf(c, s, at);
    if (have(currency).lt(amount)) return { ok: false, reason: notEnough(currency) };
    paid.push({ currency, amount });
  }
  return { ok: true, level, paid };
}

export function purchasableReads<A>(p: Purchasable<A>): NodeId[] {
  return [...new Set([...p.shows, ...p.gates, ...p.caps].flatMap((r) => r.reads))];
}

// ---------------------------------------------------------------- flows and nodes for the map

export type NodeKind = 'currency' | 'score' | 'stat' | 'generator' | 'converter' | 'purchasable' | 'gate' | 'milestone' | 'reset' | 'source' | 'effect' | 'event' | 'record' | 'pool' | 'automator';

/** A generator, converter, sink or reset: it moves amounts between currencies; the engine runs it. */
export interface Flow {
  readonly kind: 'generator' | 'converter' | 'reset';
  readonly id: NodeId;
  readonly label: string;
  readonly about: string;
  /** What it takes in, if anything (a converter turns one currency into another). */
  readonly takes: readonly NodeId[];
  /** What it makes. */
  readonly makes: readonly NodeId[];
  /** Stats and sources that set its rate or share. */
  readonly reads: readonly NodeId[];
}

/** A plain node in the map: a currency, a score, or a raw source. */
export interface MapNode {
  readonly kind: 'currency' | 'score' | 'source' | 'milestone';
  readonly id: NodeId;
  readonly label: string;
  readonly about: string;
  /** For a score or source worked out from other nodes. */
  readonly reads?: readonly NodeId[];
}

// ---------------------------------------------------------------- resets

/**
 * A reset: a flow that clears named parts of the state and keeps the rest.
 * `keeps` lists what survives every time; milestones can add more
 * (`keepsOf`). The engine's reset reads the list, so what survives is data.
 */
export interface Reset extends Flow {
  readonly kind: 'reset';
  /** Parts of the state it clears, in words the screen can show. */
  readonly clears: readonly string[];
  /** What it always keeps (keys the engine knows, e.g. `games`, `upgrade:cpu`). */
  readonly keeps: readonly string[];
}

/** A reset's keep list now: its own, plus what reached milestones add. */
export function keepsOf(r: Reset, s: GameState, milestones: readonly Milestone[]): Set<string> {
  const keeps = new Set(r.keeps);
  for (const m of milestones) if (m.reached(s, undefined)) for (const k of m.keeps ?? []) if (k.reset === r.id) keeps.add(k.key);
  return keeps;
}

// ---------------------------------------------------------------- milestones

/**
 * Something reached once: from then on it counts (until a reset clears what
 * it reads). It can say a line when reached (a story beat), add to what a
 * reset keeps, and open automators and purchasables through their
 * requirements.
 */
export interface Milestone<A = unknown> {
  readonly kind: 'milestone';
  readonly id: NodeId;
  readonly label: string;
  readonly about: string;
  readonly reads: readonly NodeId[];
  reached(s: GameState, a: A): boolean;
  /** Said in the log when it's first reached. */
  readonly line?: string;
  /** What it adds to a reset's keep list. */
  readonly keeps?: readonly { reset: NodeId; key: string }[];
}

/** A requirement that a milestone has been reached. */
export function reachedIt<A>(m: Milestone<A>): Requirement<A> {
  return requirement(m.label, [m.id], (s, a) => m.reached(s, a), `needs ${m.label}`);
}

// ---------------------------------------------------------------- timed effects

/** Something that lasts a set time, then ends by itself. A stat reads it through `effectSource`. */
export interface TimedEffect {
  readonly kind: 'effect';
  readonly id: NodeId;
  readonly label: string;
  readonly about: string;
  /** Seconds it lasts. Starting it again while it runs restarts the clock (no stacking). */
  readonly lasts: number;
}

/** One running effect. */
export interface ActiveEffect {
  id: NodeId;
  left: number;
}

/** 1 while the effect runs, else 0. */
export function effectSource(e: TimedEffect): Source {
  return { id: e.id, label: e.label, read: (s) => (s.effects.some((x) => x.id === e.id && x.left > 0) ? 1 : 0) };
}

/** Start (or restart) an effect. */
export function startEffect(s: GameState, e: TimedEffect): void {
  const running = s.effects.find((x) => x.id === e.id);
  if (running) running.left = Math.max(running.left, e.lasts);
  else s.effects.push({ id: e.id, left: e.lasts });
}

/** Run effects forward `dt` seconds; ended ones are removed. */
export function tickEffects(s: GameState, dt: number): void {
  for (const x of s.effects) x.left = x.left - dt <= 1e-9 ? 0 : x.left - dt;
  s.effects = s.effects.filter((x) => x.left > 0);
}

/** Seconds until the next effect ends, or Infinity. */
export function nextEffectEnd(s: GameState): number {
  let t = Infinity;
  for (const x of s.effects) t = Math.min(t, x.left);
  return t;
}

// ---------------------------------------------------------------- events

/** What answering an event pays. */
export type Reward =
  /** Start a timed effect. */
  | { kind: 'effect'; effect: TimedEffect; label: string }
  /** Cycles worth this many seconds at the current rate. */
  | { kind: 'burst'; seconds: number; label: string }
  /** One free level of an exposed constant of the game it came from, inside the constant's declared range. */
  | { kind: 'constant'; label: string };

/**
 * Something that arrives on a seeded schedule, waits (up to `waits` at once)
 * and pays a reward when answered. Its randomness comes from the state's own
 * stream, and arrivals land on step boundaries, so replays and big steps
 * stay exact. It never interrupts a game: it waits on the computer.
 */
export interface EventDef {
  readonly kind: 'event';
  readonly id: NodeId;
  readonly label: string;
  readonly about: string;
  /** Seconds between arrivals, drawn uniformly from this range. */
  readonly every: readonly [number, number];
  /** Most that wait at once; past that, new ones don't arrive. */
  readonly waits: number;
  /** When it can arrive at all. */
  readonly shows: readonly Requirement[];
  readonly rewards: readonly Reward[];
}

/** One waiting event. */
export interface Arrival {
  /** Serial number, to answer it by. */
  n: number;
  event: NodeId;
  /** The game whose inhabitants sent it. */
  from: string;
  /** Index into the event's rewards. */
  reward: number;
}

// ---------------------------------------------------------------- records

/** The best a value has reached, cleared by a chosen reset (or never). */
export interface RecordDef<A = unknown> {
  readonly kind: 'record';
  readonly id: NodeId;
  readonly label: string;
  readonly about: string;
  readonly of: Source<A>;
  /** The reset that clears it, or null if it lasts forever. */
  readonly clearedBy: NodeId | null;
  get(s: GameState, a: A): number;
  set(s: GameState, a: A, v: number): void;
}

/** Raise a record to its value now, if higher. Returns true if it rose. */
export function updateRecord<A>(r: RecordDef<A>, s: GameState, a: A): boolean {
  const v = r.of.read(s, a);
  if (!(v > r.get(s, a))) return false;
  r.set(s, a, v);
  return true;
}

// ---------------------------------------------------------------- pools

/** A fixed amount split among uses: memory among the games running unopened. */
export interface PoolDef {
  readonly kind: 'pool';
  readonly id: NodeId;
  readonly label: string;
  readonly about: string;
  readonly size: Source<undefined>;
  /** What holds a share now, and how much. */
  shares(s: GameState): readonly { holder: string; amount: number }[];
}

export function poolUsed(p: PoolDef, s: GameState): number {
  return p.shares(s).reduce((t, x) => t + x.amount, 0);
}

export function poolFree(p: PoolDef, s: GameState): number {
  return p.size.read(s, undefined) - poolUsed(p, s);
}

/** A requirement that `amount` more fits in the pool. */
export function fits<A>(p: PoolDef, amount: (a: A) => number, missing: string | ((s: GameState, a: A) => string)): Requirement<A> {
  return requirement(`room in ${p.label}`, [p.id], (s, a) => poolFree(p, s) >= amount(a), missing);
}

// ---------------------------------------------------------------- automators

/**
 * A rule that does one computer action when it can, on the automators' fixed
 * tick: buy, route, refactor, switch background. Never plays a game: its
 * action type can't name one.
 */
export interface Automator<Act> {
  readonly kind: 'automator';
  readonly id: NodeId;
  readonly label: string;
  readonly about: string;
  /** When it's there at all (usually a milestone). */
  readonly shows: readonly Requirement[];
  /** What it reads to decide. */
  readonly reads: readonly NodeId[];
  /** The action to take now, or null to wait. */
  next(s: GameState): Act | null;
}
