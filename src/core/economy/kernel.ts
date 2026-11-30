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

/** `base` starts a stat (it sets the running value); the rest act on it in order. */
export type StepOp = 'base' | 'mul' | 'add' | 'max' | 'min' | 'ceil' | 'floor';

/** One step of a stat: an operation with a value, optionally only when something holds. */
export interface Step<A = unknown> {
  readonly label: string;
  readonly op: StepOp;
  /** Nodes the value (and `when`) read. */
  readonly reads: readonly NodeId[];
  value(s: GameState, a: A): number;
  when?(s: GameState, a: A): boolean;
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

function applyOp(op: StepOp, v: number, x: number): number {
  switch (op) {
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
    v = applyOp(step.op, v, needsValue(step.op) ? step.value(s, a) : 0);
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
    v = applyOp(step.op, v, x);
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
  readonly currency: NodeId;
  readonly label: string;
  readonly reads: readonly NodeId[];
  base(s: GameState, a: A): Decimal;
  readonly steps: readonly CostStep<A>[];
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
  readonly store: 'upgrades' | 'parts' | 'meta' | 'constants';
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
    const amount = priceOf(c, s, at);
    if (have(c.currency).lt(amount)) return { ok: false, reason: notEnough(c.currency) };
    paid.push({ currency: c.currency, amount });
  }
  return { ok: true, level, paid };
}

export function purchasableReads<A>(p: Purchasable<A>): NodeId[] {
  return [...new Set([...p.shows, ...p.gates, ...p.caps].flatMap((r) => r.reads))];
}

// ---------------------------------------------------------------- flows and nodes for the map

export type NodeKind = 'currency' | 'score' | 'stat' | 'generator' | 'converter' | 'purchasable' | 'gate' | 'milestone' | 'reset' | 'source';

/** A generator, converter or sink: it moves amounts between currencies; the engine runs it. */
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
