// What the idle layer's screens show (D-032), worked out from the state with
// no DOM: the patch bay (where each universe's stdout goes, and what a pipe
// would tune), the parts rack, the complexity sheet and the mirror.
import { Decimal, format } from '../../core/bignum.ts';
import {
  COMPLEXITY_POINTS,
  canReflect,
  cyclesPerOutput,
  godComplexity,
  PART_COMPLEXITY,
  wiringComplexity,
  grantValue,
  isRunning,
  materialOf,
  metaLevel,
  outputRate,
  partCap,
  partCost,
  partLevel,
  exposedConstants,
  patchBayOpen,
  pipeFlow,
  pipeFrom,
  pipeInto,
  pipeLimit,
  pipeProblem,
  pipesEnabled,
  profilerInstalled,
  rawComplexity,
  routeOf,
  tuneFit,
  visibleParts,
} from '../../core/engine.ts';
import { REFLECTION_MILESTONES, ladderOf } from '../../core/economy/defs.ts';
import { META_CONSTANTS, REFLECT_AT, insightFor } from '../../core/meta.ts';
import { PARTS } from '../../core/parts.ts';
import { UNIVERSES, universeById } from '../../core/registry.ts';
import type { GameState } from '../../core/state.ts';

/** Within this of 1, a build leaves a game's idle output alone (D-032 §4). */
export const FIT_DEADBAND = 0.05;

/** A fit as the lamp prints it: idle ×1.4, idle ×0.5, starts it idling. */
export function fmtFit(fit: number): string {
  if (fit === Infinity) return 'starts it idling';
  const r = fit >= 10 ? Math.round(fit) : fit >= 0.995 ? Math.round(fit * 10) / 10 : Math.round(fit * 100) / 100;
  return `idle ×${r}`;
}

const amount = (d: Decimal | number) => format(d, { fraction: true });

// ---------------------------------------------------------------- the patch bay

export interface Cable {
  id: string;
  name: string;
  file: string;
  /** The universe's own output unit: lines, beats, metres… */
  unit: string;
  route: 'compiler' | 'bin' | 'pipe';
  /** Where it goes, in the bay's words: CC, BIN, or the target's file. */
  jack: string;
  /** What it sends now, e.g. "+12 cycles/s" or "+3 lines/s to the bin". */
  flow: string;
  /** Material kept in the bin. */
  stock: string;
  /** Down a pipe: the target and what it tunes. */
  pipe: { to: string; toName: string; port: string; grant: number; past: boolean } | null;
  running: boolean;
}

export interface PatchBay {
  open: boolean;
  /** Why it's closed, or what pipes still need. */
  note: string;
  pipes: { used: number; limit: number; enabled: boolean };
  cables: Cable[];
}

export function patchBay(state: GameState): PatchBay {
  const cables: Cable[] = [];
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot?.unlocked) continue;
    const route = routeOf(state, sim.id);
    const running = isRunning(state, slot);
    const out = outputRate(state, slot);
    const pipe = pipeFrom(state, sim.id);
    const to = pipe ? universeById(pipe.to) : undefined;
    const def = to?.constants.find((c) => c.id === pipe?.port);
    let flow: string;
    if (!running) flow = 'not running';
    else if (route === 'compiler') flow = `+${amount(out.mul(cyclesPerOutput(state, sim)))} cycles/s`;
    else if (route === 'bin') flow = `+${amount(out)} ${sim.outputUnit}/s to the bin`;
    else flow = `${amount(pipeFlow(state, { from: sim.id }))} cycles/s of stdin`;
    let past = false;
    if (pipe && to && def) {
      const level = Math.min(def.maxLevel, (state.universes[to.id]?.constants[def.id]?.setting ?? 0) + pipe.grant);
      const v = def.value(level);
      past = def.stable ? v < def.stable.min || v > def.stable.max : false;
    }
    cables.push({
      id: sim.id,
      name: sim.name,
      file: sim.file,
      unit: sim.outputUnit,
      route,
      jack: route === 'compiler' ? 'CC' : route === 'bin' ? 'BIN' : (to?.file ?? '?'),
      flow,
      stock: `${amount(materialOf(state, sim.id))} ${sim.outputUnit}`,
      pipe: pipe && to && def ? { to: to.id, toName: to.name, port: def.name, grant: pipe.grant, past } : null,
      running,
    });
  }
  const open = patchBayOpen(state);
  const enabled = pipesEnabled(state);
  const note = !open
    ? 'The patch bay opens with mkdir /bin, an install on the corkboard.'
    : !enabled
      ? 'Every cable goes to the compiler (cycles) or the bin (material for parts). Install /bin/sh to pipe one universe into another.'
      : 'A pipe sends a universe’s stdout into another and tunes one of its constants past what you’ve bought.';
  return { open, note, pipes: { used: state.pipes.length, limit: pipeLimit(state), enabled }, cables };
}

export interface Target {
  id: string;
  name: string;
  file: string;
  /** Why it can't take this pipe, or null. */
  problem: string | null;
}

/** Where a universe's stdout could be piped. */
export function pipeTargets(state: GameState, from: string): Target[] {
  return UNIVERSES.filter((u) => u.id !== from && state.universes[u.id]?.unlocked).map((u) => ({
    id: u.id,
    name: u.name,
    file: u.file,
    problem: pipeFrom(state, from)?.to === u.id ? null : pipeProblem(state, from, u.id),
  }));
}

export interface Port {
  id: string;
  name: string;
  description: string;
  /** The constant's value now, and with the pipe's tuning. */
  now: string;
  tuned: string;
  /** Levels the flow would add here (after the constant's maximum). */
  levels: number;
  /** The tuned value is past the constant's stable range. */
  past: boolean;
  /** With the profiler: what the tuning does to its idle output, e.g. "idle ×1.3", or "not idling yet". */
  idle: string | null;
  /** The pipe in use tunes this port. */
  current: boolean;
}

/** Each of the target's constants, and what `from`'s flow would tune it to. */
export function portOptions(state: GameState, from: string, to: string): Port[] {
  const sim = universeById(to);
  const slot = state.universes[to];
  if (!sim || !slot) return [];
  const grant = Math.floor(grantValue(state, pipeFlow(state, { from })));
  const into = pipeInto(state, to);
  const measured = profilerInstalled(state);
  return exposedConstants(state, to).map((c) => {
    const setting = slot.constants[c.id]?.setting ?? 0;
    const level = Math.min(c.maxLevel, setting + grant);
    const show = (v: number) => (c.display ? c.display(v).trim() : fmtVal(v));
    const v = c.value(level);
    const fit = measured ? tuneFit(state, to, c.id, grant) : null;
    return {
      id: c.id,
      name: c.name,
      description: c.description,
      now: show(c.value(setting)),
      tuned: show(v),
      levels: level - setting,
      past: c.stable ? v < c.stable.min || v > c.stable.max : false,
      idle: !measured ? null : fit === null ? 'not idling yet' : fmtFit(fit),
      current: into?.from === from && into.port === c.id,
    };
  });
}

function fmtVal(v: number): string {
  if (Number.isInteger(v)) return v < 1e6 ? String(v) : format(v);
  return String(Math.round(v * 100) / 100);
}

// ---------------------------------------------------------------- parts

export interface PartRow {
  id: string;
  name: string;
  universe: string;
  universeName: string;
  unit: string;
  description: string;
  level: number;
  /** Levels its universe allows now. */
  cap: number;
  max: number;
  effect: string;
  next: string | null;
  cycles: string;
  material: string;
  /** Material in the bin, against what the next level needs. */
  have: string;
  progress: number;
  can: boolean;
  /** Why it can't be built, if it can't. */
  why: string | null;
}

export function partRows(state: GameState): PartRow[] {
  return visibleParts(state).map((def) => {
    const sim = universeById(def.universe)!;
    const level = partLevel(state, def.id);
    const cap = partCap(state, def);
    const maxed = level >= def.maxLevel;
    const capped = !maxed && level >= cap;
    const { cycles, material } = partCost(state, def, level);
    const stock = materialOf(state, def.universe);
    const enoughCycles = state.computer.compute.gte(cycles);
    const enoughMaterial = stock.gte(material);
    const why = maxed
      ? null
      : capped
        ? `${sim.name} must grow to build more`
        : !enoughMaterial
          ? `Bin ${sim.name}'s ${sim.outputUnit} to build it`
          : !enoughCycles
            ? 'Not enough cycles'
            : null;
    return {
      id: def.id,
      name: def.name,
      universe: def.universe,
      universeName: sim.name,
      unit: sim.outputUnit,
      description: def.description,
      level,
      cap,
      max: def.maxLevel,
      effect: def.effect(level),
      next: maxed ? null : def.effect(level + 1),
      cycles: format(cycles),
      material: `${format(material)} ${sim.outputUnit}`,
      have: `${amount(Decimal.min(stock, material))}/${format(material)}`,
      progress: maxed ? 1 : material.gt(0) ? Math.min(1, stock.div(material).toNumber()) : 1,
      can: !maxed && !capped && enoughCycles && enoughMaterial,
      why,
    };
  });
}

// ---------------------------------------------------------------- the complexity sheet

export interface SheetRow {
  id: string;
  name: string;
  written: boolean;
  version: number;
  /** What it adds to God's complexity now (its best this run), and the most it could. */
  adds: number;
  most: number;
  /** In its own unit, now and at this version's cap. */
  own: string;
  /** Its part, and how many levels its growth allows. */
  part: string | null;
  /** Written at this complexity, for those not yet written. */
  unlockAt: number;
  /** Output milestones reached this run, of its ladder (D-036): each adds an equal share. */
  rungs: number;
  of: number;
}

export interface Sheet {
  god: number;
  /** The scale of the bar: everything the universes and the parts could add (pipes add on top). */
  most: number;
  /** The computer's own part: built part levels and pipes, as they stand. */
  wiring: { parts: number; partsMost: number; pipes: number; pipeCount: number };
  best: number;
  reflectAt: number;
  canReflect: boolean;
  /** The next universe to write and what it needs. */
  next: { name: string; at: number } | null;
  rows: SheetRow[];
}

export function complexitySheet(state: GameState): Sheet {
  const god = godComplexity(state);
  let most = 0;
  const rows: SheetRow[] = UNIVERSES.map((sim) => {
    const slot = state.universes[sim.id]!;
    const tier = Math.max(0, Math.min(COMPLEXITY_POINTS.length - 1, Math.floor(sim.tier) || 0));
    const top = COMPLEXITY_POINTS[tier]!;
    most += top;
    const part = PARTS.find((p) => p.universe === sim.id);
    const version = sim.versions[Math.min(sim.versions.length, slot.version) - 1]!;
    return {
      id: sim.id,
      name: sim.name,
      written: slot.unlocked,
      version: slot.version,
      adds: slot.peak,
      most: top,
      own: `${amount(rawComplexity(state, sim.id))}/${format(version.cap)}`,
      part: part && slot.unlocked ? `${part.name}: up to lv ${partCap(state, part)}/${part.maxLevel}` : part ? part.name : null,
      unlockAt: sim.unlock.complexity,
      rungs: slot.unlocked ? slot.milestones : 0,
      of: ladderOf(sim).length,
    };
  });
  const next = UNIVERSES.find((u) => !state.universes[u.id]?.unlocked);
  const w = wiringComplexity(state);
  const partsMost = PARTS.reduce((n, p) => n + p.maxLevel * PART_COMPLEXITY, 0);
  return {
    god,
    most: Math.max(most + partsMost, god),
    wiring: { parts: w.parts, partsMost, pipes: w.pipes, pipeCount: state.pipes.length },
    best: state.meta.bestComplexity,
    reflectAt: REFLECT_AT,
    canReflect: canReflect(state),
    next: next ? { name: next.name, at: next.unlock.complexity } : null,
    rows,
  };
}

// ---------------------------------------------------------------- the mirror

export interface MetaRow {
  id: string;
  name: string;
  description: string;
  level: number;
  max: number;
  effect: string;
  next: string | null;
  cost: number | null;
  can: boolean;
}

export interface Mirror {
  god: number;
  reflectAt: number;
  can: boolean;
  /** Insight a Reflection would pay now, and at the next whole point. */
  gain: number;
  nextAt: number | null;
  insight: number;
  reflections: number;
  resets: string[];
  keeps: string[];
  meta: MetaRow[];
  /** What each Reflection teaches him (D-036), reached or still to come. */
  milestones: { id: string; n: number; label: string; about: string; reached: boolean }[];
}

export function mirror(state: GameState): Mirror {
  const god = godComplexity(state);
  const gain = insightFor(god);
  // Complexity for one more insight: REFLECT_AT·((g+1)/3)².
  const nextAt = Math.ceil(REFLECT_AT * ((Math.max(gain, 0) + 1) / 3) ** 2);
  return {
    god,
    reflectAt: REFLECT_AT,
    can: canReflect(state),
    gain,
    nextAt: Number.isFinite(nextAt) ? Math.max(nextAt, REFLECT_AT) : null,
    insight: state.meta.insight,
    reflections: state.counters.reflections,
    resets: ['cycles, hardware and installs', 'every universe and its constants', 'parts, materials, cables and pipes', 'the build'],
    keeps: [
      'God’s own constants (below)',
      'what he installed and exposed, at half price next time',
      ...REFLECTION_MILESTONES.filter((m) => m.reached(state, undefined)).map((m) => m.about),
      `his best complexity (${format(Math.floor(Math.max(state.meta.bestComplexity, god)))})`,
      'the log',
    ],
    milestones: REFLECTION_MILESTONES.map((m, i) => ({ id: m.id, n: i + 1, label: m.label.replace(/^Reflection \d+: /, ''), about: m.about, reached: m.reached(state, undefined) })),
    meta: META_CONSTANTS.map((def) => {
      const level = metaLevel(state, def.id);
      const maxed = level >= def.maxLevel;
      const cost = maxed ? null : def.cost(level);
      return {
        id: def.id,
        name: def.name,
        description: def.description,
        level,
        max: def.maxLevel,
        effect: def.effect(level),
        next: maxed ? null : def.effect(level + 1),
        cost,
        can: cost !== null && state.meta.insight >= cost,
      };
    }),
  };
}
