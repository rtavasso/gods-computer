// What the computer screen shows, worked out from the state with no DOM:
// the cartridges in the bay and their verdict on the build on the faders,
// the faders themselves, the recompile, the saved builds and the unlocks on
// the corkboard. The components only draw these.
import { Decimal, format } from '../../core/bignum.ts';
import { SHARED_CONSTANTS } from '../../core/build.ts';
import { clampShared, pastEdge } from '../../core/constants.ts';
import {
  buildFit,
  canReflect,
  canRefactor,
  constantCost,
  cyclesPerOutput,
  exposeCheck,
  exposedConstants,
  godConfWritten,
  patchBayOpen,
  sharedRead,
  upgradeCost,
  cyclesPerSec,
  godComplexity,
  isRunning,
  memoryTotal,
  memoryUsed,
  outputRate,
  pipeFrom,
  profilerInstalled,
  rawComplexity,
  refactorThreshold,
  respecPlan,
  routeOf,
  sharedEffectsOf,
  sharedUnlocked,
  universeStatus,
  upgradeLevel,
  visibleUpgrades,
  writeCheck,
  writtenCount,
} from '../../core/engine.ts';
import { UNIVERSES, universeById } from '../../core/registry.ts';
import { PRESET_SLOTS, type GameState } from '../../core/state.ts';
import { REFLECT_AT, insightFor } from '../../core/meta.ts';
import { isInstall } from '../../core/computer.ts';
import { FIT_DEADBAND, fmtFit, partRows } from './idle-view.ts';

export { FIT_DEADBAND, fmtFit };

export type Lamp = 'green' | 'amber' | 'red' | 'off';

/** The build on the faders: the draft if there is one, else the current build. */
export function pendingBuild(state: GameState, draft: Readonly<Record<string, number>> | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const def of SHARED_CONSTANTS) {
    const now = state.shared[def.id] ?? def.default;
    const want = draft?.[def.id];
    out[def.id] = want === undefined || !sharedUnlocked(state, def.id) ? now : clampShared(def, want);
  }
  return out;
}

/** A shared constant's value as the faders print it: +0.5, −1, 0.7. */
export function fmtShared(id: string, v: number): string {
  const n = Math.round(v * 100) / 100;
  const s = String(Math.abs(n));
  if (id === 'TIME') return n === 0 ? '0' : `${n > 0 ? '+' : '−'}${s}`;
  return n < 0 ? `−${s}` : s;
}

// ---------------------------------------------------------------- the bay

export interface Cartridge {
  id: string;
  name: string;
  file: string;
  version: number;
  open: boolean;
  health: 'ok' | 'fragile' | 'crashed';
  detail: string;
  lamp: Lamp;
  verdict: string;
  /** One short line under the verdict. */
  note: string;
  /**
   * Unattended output under the build on the faders against God's original
   * physics (1.4 is 40% more), once the profiler measures it; null before
   * that, or when the game makes nothing idle to measure.
   */
  fit: number | null;
  /** What this game says each constant it reads does, for the inspector. */
  reads: { id: string; effect: string; stable: string | null; past: boolean }[];
  /** Something to buy in its config.h. */
  ready: boolean;
  /** Where its cable goes, short (CC, BIN, |tick) and in words. */
  jack: string;
  jackLabel: string;
}

/**
 * Each written universe's verdict on the build on the faders (D-025, D-032
 * §4). From what it declares it reads: past a stable edge breaks it in its
 * own way (PAST EDGE, or MIXED when only some are), and a game that reads no
 * unlocked constant is UNTOUCHED. Inside every range, once the profiler is
 * installed, the computer asks the game what it would make unattended under
 * the build and under God's original physics: HELPS, HURTS, or UNTOUCHED
 * within 5%. Without the profiler it can only say STABLE.
 */
export function cartridges(state: GameState, build: Record<string, number>): Cartridge[] {
  const out: Cartridge[] = [];
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot?.unlocked) continue;
    const status = universeStatus(state, sim.id);
    const effects = sharedEffectsOf(sim);
    const reads = Object.entries(effects)
      .filter(([id]) => SHARED_CONSTANTS.some((d) => d.id === id))
      .map(([id, e]) => ({
        id,
        effect: e.effect,
        stable: e.stable ? `${fmtShared(id, e.stable.min)} to ${fmtShared(id, e.stable.max)}` : null,
        past: pastEdge(e, build[id] ?? 0) > 0,
      }));
    const live = reads.filter((r) => sharedUnlocked(state, r.id));
    const past = live.filter((r) => r.past);
    const changed = live.filter((r) => (build[r.id] ?? 0) !== (state.shared[r.id] ?? 0));
    const fit = live.length && profilerInstalled(state) ? buildFit(state, sim.id, build) : null;
    const was = fit !== null && changed.length ? buildFit(state, sim.id, state.shared) : null;
    const now = was !== null && Math.abs(was - 1) > FIT_DEADBAND && fmtFit(was) !== fmtFit(fit ?? 1) ? ` (now ${was === Infinity ? 'starts it' : fmtFit(was).replace('idle ', '')})` : '';
    const measured = fit === null ? '' : fmtFit(fit) + now;
    let lamp: Lamp;
    let verdict: string;
    let note: string;
    if (live.length === 0) {
      lamp = 'off';
      verdict = 'UNTOUCHED';
      note = reads.length ? `Reads ${reads.map((r) => r.id).join(', ')} once unlocked` : 'Reads no shared constant';
    } else if (past.length) {
      lamp = past.length === live.length ? 'red' : 'amber';
      verdict = past.length === live.length ? 'PAST EDGE' : 'MIXED';
      note = past.map((r) => `${r.id} past ${r.stable}`).join('; ');
      if (fit !== null && fit > 1 + FIT_DEADBAND) note += `; ${fmtFit(fit)} until it breaks`;
    } else if (fit !== null && fit > 1 + FIT_DEADBAND) {
      lamp = 'green';
      verdict = 'HELPS';
      note = measured;
    } else if (fit !== null && fit < 1 - FIT_DEADBAND) {
      lamp = 'red';
      verdict = 'HURTS';
      note = measured;
    } else if (fit !== null) {
      lamp = 'off';
      verdict = 'UNTOUCHED';
      note = `Idles as God first wrote it${now}`;
    } else {
      lamp = 'green';
      verdict = 'STABLE';
      note = profilerInstalled(state)
        ? 'Nothing idling to measure yet'
        : changed.length
          ? `Feels the new ${changed.map((r) => r.id).join(', ')}`
          : `Reads ${live.map((r) => r.id).join(', ')}`;
    }
    const ready = exposedConstants(state, sim.id).some((c) => {
      const cs = slot.constants[c.id]!;
      return cs.level < c.maxLevel && state.computer.compute.gte(constantCost(state, c, cs.level));
    });
    out.push({
      id: sim.id,
      name: sim.name,
      file: sim.file,
      version: slot.version,
      open: state.focus === sim.id,
      health: status?.health ?? 'ok',
      detail: status?.detail ?? '',
      lamp,
      verdict,
      note,
      fit,
      reads,
      ready,
      ...jackOf(state, sim.id),
    });
  }
  return out;
}

function jackOf(state: GameState, id: string): { jack: string; jackLabel: string } {
  const route = routeOf(state, id);
  if (route === 'compiler') return { jack: 'CC', jackLabel: 'the compiler, as cycles' };
  if (route === 'bin') return { jack: 'BIN', jackLabel: 'the bin, kept as material' };
  const to = universeById(pipeFrom(state, id)?.to ?? '');
  return { jack: `|${to ? to.file.replace(/\.\w+$/, '') : '?'}`, jackLabel: `a pipe into ${to?.name ?? '?'}` };
}

/** The line under the bay: what gets written next, and what is still sealed. */
export function bayNote(state: GameState): string {
  const next = UNIVERSES.filter((u) => !state.universes[u.id]?.unlocked);
  if (next.length === 0) return 'Every universe is written.';
  const first = next[0]!;
  const check = writeCheck(state, first.id);
  const from = check.material ? universeById(check.material.from) : undefined;
  let lead = `${first.name} is next.`;
  if (godComplexity(state) < first.unlock.complexity) lead = `${first.name} unlocks at complexity ${format(first.unlock.complexity)}.`;
  else if (check.material && check.material.have.lt(check.material.amount)) {
    const what = `${format(check.material.amount)} ${from?.outputUnit ?? ''} from ${from?.name ?? check.material.from}'s bin`.replace('  ', ' ');
    lead = patchBayOpen(state) ? `${first.name} is built from ${what}.` : `${first.name} is built from ${what}: install mkdir /bin.`;
  }
  const parts = [lead];
  if (next.length > 1) parts.push(next.length === 2 ? `${next[1]!.name} is sealed.` : `${next.length - 1} more are sealed.`);
  return parts.join('  ');
}

// ---------------------------------------------------------------- the faders

export interface Band {
  id: string;
  name: string;
  /** Inside the constant's range, 0..1 from the bottom. */
  lo: number;
  hi: number;
  /** No stable range: it reads the constant everywhere. */
  open: boolean;
}

export interface Fader {
  id: string;
  name: string;
  description: string;
  min: number;
  max: number;
  step: number;
  value: number;
  was: number;
  shown: string;
  ticks: { at: number; label: string }[];
  locked: boolean;
  /** Why a locked fader is sealed, in a few words. */
  sealed: string;
  bands: Band[];
}

export function faders(state: GameState, build: Record<string, number>): Fader[] {
  return SHARED_CONSTANTS.map((def) => {
    const span = def.max - def.min;
    const at = (v: number) => (v - def.min) / span;
    const bands: Band[] = [];
    for (const sim of UNIVERSES) {
      if (!state.universes[sim.id]?.unlocked) continue;
      const e = sharedEffectsOf(sim)[def.id];
      if (!e) continue;
      const lo = e.stable ? at(Math.max(def.min, e.stable.min)) : 0;
      const hi = e.stable ? at(Math.min(def.max, e.stable.max)) : 1;
      bands.push({ id: sim.id, name: sim.name, lo, hi, open: !e.stable });
    }
    const mid = def.id === 'TIME' ? 0 : (def.min + def.max) / 2;
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      min: def.min,
      max: def.max,
      step: def.step,
      value: build[def.id] ?? def.default,
      was: state.shared[def.id] ?? def.default,
      shown: fmtShared(def.id, build[def.id] ?? def.default),
      ticks: [def.max, mid, def.min].map((v) => ({ at: at(v), label: fmtShared(def.id, v) })),
      locked: !sharedUnlocked(state, def.id),
      sealed: !godConfWritten(state) ? 'Needs god.conf' : !sharedRead(state, def.id) ? 'Nothing reads it yet' : 'Install it',
      bands,
    };
  });
}

// ---------------------------------------------------------------- recompile

export interface Recompile {
  changes: string[];
  cost: string;
  costDigits: string;
  have: string;
  can: boolean;
  /** Seconds of the last recompile still running. */
  running: number;
}

export function recompile(state: GameState, build: Record<string, number>): Recompile {
  const plan = respecPlan(state, build);
  const changes = SHARED_CONSTANTS.filter((d) => plan.next[d.id] !== (state.shared[d.id] ?? d.default)).map(
    (d) => `${d.name} ${fmtShared(d.id, state.shared[d.id] ?? d.default)} → ${fmtShared(d.id, plan.next[d.id]!)}`,
  );
  return {
    changes,
    cost: format(plan.cost),
    costDigits: digits(plan.cost),
    have: format(state.computer.compute),
    can: state.computer.compute.gte(plan.cost),
    running: state.recompile,
  };
}

/** A number for the wheels: 6,000 or 1.84e45 (never more than a dozen wheels). */
export function digits(n: Decimal | number): string {
  const d = n instanceof Decimal ? n : new Decimal(n);
  if (d.lt(1e7)) return Math.floor(d.toNumber()).toLocaleString('en-US');
  return format(d);
}

// ---------------------------------------------------------------- saved builds

export interface Floppy {
  slot: number;
  empty: boolean;
  lines: string[];
  inUse: boolean;
  onFaders: boolean;
  cost: string;
  can: boolean;
}

export function floppies(state: GameState, build: Record<string, number>): Floppy[] {
  const out: Floppy[] = [];
  for (let slot = 0; slot < PRESET_SLOTS; slot++) {
    const p = state.presets[slot] ?? null;
    if (!p) {
      out.push({ slot, empty: true, lines: [], inUse: false, onFaders: false, cost: '', can: false });
      continue;
    }
    const plan = respecPlan(state, p);
    const same = (a: Record<string, number>) => SHARED_CONSTANTS.every((d) => (a[d.id] ?? d.default) === (p[d.id] ?? d.default));
    out.push({
      slot,
      empty: false,
      lines: SHARED_CONSTANTS.filter((d) => sharedUnlocked(state, d.id)).map((d) => `${d.name[0]} ${fmtShared(d.id, p[d.id] ?? d.default)}`),
      inUse: same(state.shared),
      onFaders: same(build),
      cost: plan.steps === 0 ? '' : format(plan.cost),
      can: state.computer.compute.gte(plan.cost),
    });
  }
  return out;
}

// ---------------------------------------------------------------- the corkboard

export type CardKind = 'background' | 'expose' | 'refactor' | 'write' | 'hardware' | 'part' | 'reflect';

export interface Card {
  key: string;
  kind: CardKind;
  universe?: string;
  upgrade?: string;
  part?: string;
  /** The pin and the icon's colour. */
  color: string;
  icon: 'clock' | 'loop' | 'quill' | 'sign' | 'chip' | 'lock' | 'gear' | 'mirror' | 'sheet' | 'cable';
  title: string;
  sub: string;
  /** Progress toward it, 0..1, with its words. */
  progress?: { at: number; text: string };
  /** The one button, if any. */
  action?: { label: string; enabled: boolean; title?: string };
  /** A second button (background: turn off). */
  second?: { label: string; enabled: boolean };
  badge?: 'READY' | 'ON';
  dim?: boolean;
  /** A line under the card's progress. */
  note?: string;
}

export interface Corkboard {
  play: Card[];
  /** The computer's parts, built from what the universes make (D-032 §2). */
  parts: Card[];
  computer: Card[];
  ready: number;
}

export function corkboard(state: GameState, colors: (id: string) => string): Corkboard {
  const play: Card[] = [];
  const computer: Card[] = [];
  const c = state.computer.compute;
  const memUsed = memoryUsed(state);
  const memTotal = memoryTotal(state);

  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id]!;
    if (!slot.unlocked) continue;
    const color = colors(sim.id);
    // Running while it isn't open.
    if (!slot.background) {
      const can = c.gte(sim.backgroundCost);
      play.push({
        key: `bg-${sim.id}`,
        kind: 'background',
        universe: sim.id,
        color,
        icon: 'clock',
        title: `${sim.name} idles`,
        sub: 'Keeps running when it isn’t open, and while you’re away',
        action: { label: `BUY ${format(sim.backgroundCost)}`, enabled: can },
        badge: can ? 'READY' : undefined,
      });
    } else if (slot.resident) {
      const piped = pipeFrom(state, sim.id);
      const rate = isRunning(state, slot) && !piped ? format(outputRate(state, slot).mul(cyclesPerOutput(state, sim)), { fraction: true }) : null;
      play.push({
        key: `bg-${sim.id}`,
        kind: 'background',
        universe: sim.id,
        color,
        icon: 'clock',
        title: `${sim.name} idles`,
        sub: rate ? `Running: +${rate} cycles/s` : 'Running in the background',
        action: { label: 'TURN OFF', enabled: true, title: `Frees ${sim.memory} memory; it stops when it isn’t open` },
        progress: { at: memTotal > 0 ? memUsed / memTotal : 0, text: `memory ${memUsed}/${memTotal}` },
        badge: 'ON',
      });
    } else {
      const fits = memUsed + sim.memory <= memTotal;
      play.push({
        key: `bg-${sim.id}`,
        kind: 'background',
        universe: sim.id,
        color,
        icon: 'clock',
        title: `${sim.name} idles`,
        sub: fits ? `Takes ${sim.memory} memory` : `Needs ${sim.memory} memory: free some first`,
        action: { label: 'TURN ON', enabled: fits },
        progress: { at: memTotal > 0 ? memUsed / memTotal : 0, text: `memory ${memUsed}/${memTotal}` },
      });
    }
    // The next constant hidden in its source (D-033).
    const ex = exposeCheck(state, sim.id);
    if (ex.def) {
      const left = Math.max(0, Math.ceil((ex.after - ex.ran) / 60));
      play.push({
        key: `x-${sim.id}`,
        kind: 'expose',
        universe: sim.id,
        color,
        icon: 'sheet',
        title: ex.surfaced ? `Expose ${ex.def.name}` : `A constant hides in ${sim.file}`,
        sub: ex.surfaced ? ex.def.description : `It surfaces as ${sim.name} runs, about ${left} more minute${left === 1 ? '' : 's'}, or at complexity ${format(ex.at)}`,
        progress: ex.surfaced
          ? { at: ex.cost.gt(0) ? Math.min(1, c.div(ex.cost).toNumber()) : 1, text: `${format(c.min(ex.cost))}/${format(ex.cost)}` }
          : { at: ex.after > 0 ? Math.min(1, ex.ran / ex.after) : 1, text: `${fmtMinutes(ex.ran)}/${fmtMinutes(ex.after)}` },
        action: ex.surfaced ? { label: `EXPOSE ${format(ex.cost)}`, enabled: ex.ok } : undefined,
        badge: ex.ok ? 'READY' : undefined,
        dim: !ex.surfaced,
      });
    }
    // The next version.
    const next = sim.versions[slot.version] ?? null;
    const at = refactorThreshold(state, sim.id);
    const have = rawComplexity(state, sim.id);
    const can = canRefactor(state, sim.id);
    play.push({
      key: `rf-${sim.id}`,
      kind: 'refactor',
      universe: sim.id,
      color,
      icon: 'loop',
      title: next ? `${sim.name} v${next.version}: ${next.name}` : `${sim.name}: a patch`,
      sub: next ? next.summary : 'Same rules, a harder start',
      progress: { at: Number.isFinite(at) && at > 0 ? Math.min(1, have / at) : 0, text: `${format(have, { fraction: true })}/${format(at)}` },
      action: can ? { label: 'REFACTOR', enabled: true } : undefined,
      badge: can ? 'READY' : undefined,
    });
  }

  // Universes to write: the next one with its progress, the rest sealed.
  const god = godComplexity(state);
  let shownSealed = false;
  for (const sim of UNIVERSES) {
    if (state.universes[sim.id]!.unlocked) continue;
    const check = writeCheck(state, sim.id);
    const needs = sim.unlock.complexity;
    const sealed = god < needs;
    if (sealed && shownSealed) continue;
    if (sealed) shownSealed = true;
    const mat = check.material;
    const matSim = mat ? universeById(mat.from) : undefined;
    const short = !sealed && mat !== null && mat.have.lt(mat.amount);
    const matText = mat && matSim ? `${format(mat.amount)} ${matSim.outputUnit} from ${matSim.name}'s bin` : '';
    computer.push({
      key: `w-${sim.id}`,
      kind: 'write',
      universe: sim.id,
      color: colors(sim.id),
      icon: 'quill',
      title: sim.name,
      sub: sealed ? `Written at complexity ${format(needs)}` : mat ? `${sim.tagline}. Built from ${matText}` : sim.tagline,
      progress: sealed
        ? { at: needs > 0 ? Math.min(1, god / needs) : 1, text: `${format(god, { fraction: true })}/${format(needs)}` }
        : short
          ? { at: Math.min(1, mat!.have.div(mat!.amount).toNumber()), text: `${format(mat!.have.min(mat!.amount))}/${format(mat!.amount)} ${matSim?.outputUnit ?? ''}` }
          : { at: check.cycles.gt(0) ? Math.min(1, c.div(check.cycles).toNumber()) : 1, text: `${format(c.min(check.cycles))}/${format(check.cycles)}` },
      action: sealed ? undefined : { label: `WRITE ${sim.file}`, enabled: check.ok, title: mat ? `${format(check.cycles)} cycles and ${matText}` : undefined },
      badge: check.ok ? 'READY' : undefined,
      dim: sealed,
      note: short ? (patchBayOpen(state) ? `Bin ${matSim?.name ?? 'it'} in the patch bay to collect them` : 'Bins open with mkdir /bin') : undefined,
    });
  }

  // Hardware, and the next installs: each shows once the step before it is done (D-033).
  for (const u of visibleUpgrades(state)) {
    const level = upgradeLevel(state, u.id);
    const install = isInstall(u);
    if (install && level > 0) continue;
    const maxed = level >= u.maxLevel;
    const cost = upgradeCost(state, u, level);
    const can = !maxed && c.gte(cost);
    computer.push({
      key: `hw-${u.id}`,
      kind: 'hardware',
      upgrade: u.id,
      color: '#4cc3e0',
      icon: install ? (u.id.startsWith('fader:') ? 'sign' : u.id === 'bin' || u.id === 'shell' ? 'cable' : 'chip') : 'chip',
      title: install ? u.name : `${u.name}  lv ${level}`,
      sub: install ? u.description : maxed ? `${u.effect(level)}` : `${u.effect(level)} → ${u.effect(level + 1)}`,
      action: { label: maxed ? 'MAX' : `${install ? 'INSTALL' : 'UPGRADE'} ${format(cost)}`, enabled: can },
      badge: can ? 'READY' : undefined,
      note: install && state.meta.known.includes(`install:${u.id}`) ? 'Bought in an earlier run: half price' : undefined,
    });
  }

  // Reflection: once God is halfway there, how close he is.
  if (godComplexity(state) >= REFLECT_AT / 2 || state.counters.reflections > 0) {
    const god = godComplexity(state);
    const can = canReflect(state);
    computer.push({
      key: 'reflect',
      kind: 'reflect',
      color: '#7fb8c8',
      icon: 'mirror',
      title: 'Reflection',
      sub: can ? `Start over, wiser: +${insightFor(god)} insight` : state.meta.insight > 0 ? `${state.meta.insight} insight to spend on God himself` : 'God steps back and starts over, wiser',
      progress: can ? undefined : { at: Math.min(1, god / REFLECT_AT), text: `${format(Math.floor(god))}/${REFLECT_AT}` },
      action: { label: can ? 'MIRROR' : 'LOOK', enabled: true },
      badge: can ? 'READY' : undefined,
    });
  }

  const parts: Card[] = partRows(state).map((r) => ({
    key: `p-${r.id}`,
    kind: 'part',
    part: r.id,
    universe: r.universe,
    color: colors(r.universe),
    icon: 'gear',
    title: `${r.name}  lv ${r.level}/${r.cap}`,
    sub: r.next ? `${r.effect} → ${r.next}` : r.effect,
    progress: r.next && r.level < r.cap ? { at: r.progress, text: `${r.have} ${r.unit}` } : undefined,
    action: r.next ? (r.level < r.cap ? { label: `BUILD ${r.cycles}`, enabled: r.can, title: `${r.cycles} cycles and ${r.material}` } : undefined) : { label: 'MAX', enabled: false },
    badge: r.can ? 'READY' : undefined,
    dim: r.next !== null && r.level >= r.cap,
    note: r.next && r.level >= r.cap ? `${r.universeName} must grow for more` : undefined,
  }));

  const ready = [...play, ...parts, ...computer].filter((x) => x.badge === 'READY').length;
  return { play, parts, computer, ready };
}

/** Seconds as m:ss, for how long a universe has run. */
function fmtMinutes(seconds: number): string {
  const t = Math.floor(Math.max(0, seconds));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** Cycles a second, for the readout under the cycles wheels. */
export function rate(state: GameState): string {
  return format(cyclesPerSec(state), { fraction: true });
}
