// What the computer screen shows, organized by what each thing is (D-034,
// Riley: "what is what, what currency is what, what effects what", then
// "progressive disclosure ... unlocking parts of the UI"). Worked out from
// the state with no DOM:
//
//  * the universes grid: every written universe as a cartridge, and the
//    ones still to write as greyed slots that say what they need;
//  * one screen per universe: play it, what it makes and where that goes,
//    its upgrades, and what it is connected to;
//  * where the cycles come from, and what each currency is for;
//  * the computer's subsystems, grouped by what they do, each shown once
//    it is unlocked (the next locked one is teased with what opens it).
import { Decimal, format } from '../../core/bignum.ts';
import { SHARED_CONSTANTS } from '../../core/build.ts';
import { compileMult, isInstall, type ComputerUpgradeDef } from '../../core/computer.ts';
import { isStable } from '../../core/constants.ts';
import { BACKGROUND_GATE, BLESSING, BLESSING_MULT, PRAYER, REFLECTION_MILESTONES, TEST_BONUS, ladderOf, rungPoints } from '../../core/economy/defs.ts';
import { firstMissing } from '../../core/economy/kernel.ts';
import {
  canRefactor,
  constantCost,
  cyclesPerOutput,
  cyclesPerSec,
  cpuFlops,
  effectiveLevel,
  flops,
  flopsRunning,
  miningRate,
  spareFlops,
  threadFlops,
  exposeCheck,
  exposedConstants,
  godComplexity,
  godConfWritten,
  isRunning,
  materialOf,
  memoryTotal,
  memoryUsed,
  metaLevel,
  outputRate,
  partCap,
  partLevel,
  patchBayOpen,
  pipeFrom,
  pipeInto,
  pipeLimit,
  pipesEnabled,
  rawComplexity,
  refactorThreshold,
  routeOf,
  sharedUnlocked,
  upgradeCost,
  upgradeLevel,
  visibleUpgrades,
  workbenchOpen,
  writeCheck,
  canReflect,
  tierAmount,
  AUTOMATORS,
  allTests,
  arrivalText,
  automatorOn,
} from '../../core/engine.ts';
import { TIERS } from '../../core/machine.ts';
import { REFLECT_AT, insightFor, thinkingMult } from '../../core/meta.ts';
import { PARTS, clockMult } from '../../core/parts.ts';
import { WRITE_MATERIAL } from '../../core/progression.ts';
import { UNIVERSES, universeById } from '../../core/registry.ts';
import type { GameState } from '../../core/state.ts';
import { partRows } from './idle-view.ts';
import { cartridges, type Cartridge, type Lamp } from './view.ts';

const amount = (d: Decimal | number) => format(d, { fraction: true });

/** What each currency is, for its tooltip (one place, so every screen says it the same way). */
export const CURRENCY_TIPS = {
  cycles: 'Cycles: the computer’s money. Every FLOP no running universe holds mines them, and whatever a universe outputs compiles into them. Spent on almost everything.',
  flops: 'FLOPS: the machine’s live capacity, from the CPU and its threads. A running universe holds its requirement; every FLOP nothing holds mines cycles.',
  complexity: 'Complexity: how much God has made. It rises as his universes grow, and with each part and pipe he builds. Never spent: it is what writes new universes and opens Reflection.',
  material: 'Material: a universe’s output kept in its bin instead of compiled into cycles. It builds the computer’s parts and later universes.',
  insight: 'Insight: what God takes from a Reflection. Spent in the mirror on God’s own constants, and never reset.',
} as const;

// ---------------------------------------------------------------- cards

export type CardKind = 'constant' | 'expose' | 'refactor' | 'hardware' | 'part' | 'reflect' | 'automator' | 'prayer';

export interface Card {
  key: string;
  kind: CardKind;
  universe?: string;
  upgrade?: string;
  part?: string;
  constant?: string;
  automator?: string;
  /** A waiting prayer's serial. */
  n?: number;
  /** A constant's line in config.h. */
  define?: { name: string; value: string; unstable: boolean };
  /** A constant's running level, of the levels bought, set with − and +. */
  dial?: { setting: number; level: number };
  /** An on/off switch instead of a button (automators). */
  toggle?: { on: boolean; label: string };
  /** The pin and the icon's colour. */
  color: string;
  icon: 'clock' | 'loop' | 'quill' | 'sign' | 'chip' | 'lock' | 'gear' | 'mirror' | 'sheet' | 'cable';
  title: string;
  sub: string;
  /** Progress toward it, 0..1, with its words. */
  progress?: { at: number; text: string };
  /** The one button, if any. */
  action?: { label: string; enabled: boolean; tip?: string };
  badge?: 'READY' | 'ON';
  dim?: boolean;
  /** A line under the card's progress. */
  note?: string;
  /** Hover text for the card's title. */
  tip?: string;
}

/** Seconds as m:ss, for how long a universe has run. */
function fmtMinutes(seconds: number): string {
  const t = Math.floor(Math.max(0, seconds));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** A constant's value, as config.h would print it. */
function fmtConst(v: number): string {
  if (Number.isInteger(v)) return v < 1e6 ? String(v) : format(v);
  return String(Math.round(v * 100) / 100);
}

/**
 * A universe's own upgrades, for its screen, in one list (D-037, Riley: "get
 * rid of the config upgrade section so it's all regular upgrades"): each
 * exposed constant, the next hidden one, the next version.
 */
export function gameCards(state: GameState, id: string, color: string): Card[] {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot?.unlocked) return [];
  const c = state.computer.compute;
  const out: Card[] = [];
  const into = pipeInto(state, id);
  const from = into ? universeById(into.from) : undefined;
  for (const def of exposedConstants(state, id)) {
    const cs = slot.constants[def.id]!;
    const level = effectiveLevel(state, id, def);
    const value = def.value(level);
    const show = (v: number) => (def.display ? def.display(v) : fmtConst(v));
    const maxed = cs.level >= def.maxLevel;
    const cost = constantCost(state, def, cs.level);
    const can = !maxed && c.gte(cost);
    const next = maxed ? null : def.value(cs.level + 1);
    const notes: string[] = [];
    if (!isStable(def, value)) notes.push('past the stable range');
    else if (def.stable) notes.push(`stable ${def.stable.min}–${def.stable.max}`);
    if (level > cs.setting && from) notes.push(`+${level - cs.setting} from ${from.file.replace(/\.\w+$/, '')}’s stdin`);
    out.push({
      key: `c-${id}-${def.id}`,
      kind: 'constant',
      universe: id,
      constant: def.id,
      color,
      icon: 'sheet',
      title: def.name,
      sub: def.description,
      define: { name: def.name, value: show(value), unstable: !isStable(def, value) },
      dial: cs.level > 0 ? { setting: cs.setting, level: cs.level } : undefined,
      progress: maxed ? undefined : { at: cost.gt(0) ? Math.min(1, c.div(cost).toNumber()) : 1, text: `${format(c.min(cost))}/${format(cost)} cycles` },
      action: maxed
        ? { label: 'MAX', enabled: false }
        : {
            label: `EDIT TO ${show(next!)}`,
            enabled: can,
            tip: `${format(cost)} cycles${next !== null && !isStable(def, next) ? ', past the stable range' : ''}`,
          },
      badge: can ? 'READY' : undefined,
      note: notes.length ? notes.join(' · ') : undefined,
    });
  }
  const ex = exposeCheck(state, id);
  if (ex.def) {
    const left = Math.max(0, Math.ceil((ex.after - ex.ran) / 60));
    out.push({
      key: `x-${id}`,
      kind: 'expose',
      universe: id,
      color,
      icon: 'sheet',
      title: ex.surfaced ? `Expose ${ex.def.name}` : `A constant hides in ${sim.file}`,
      sub: ex.surfaced ? ex.def.description : `It surfaces as ${sim.name} runs, in about ${left} minute${left === 1 ? '' : 's'}`,
      progress: ex.surfaced
        ? { at: ex.cost.gt(0) ? Math.min(1, c.div(ex.cost).toNumber()) : 1, text: `${format(c.min(ex.cost))}/${format(ex.cost)} cycles` }
        : { at: ex.after > 0 ? Math.min(1, ex.ran / ex.after) : 1, text: `${fmtMinutes(ex.ran)}/${fmtMinutes(ex.after)} run` },
      action: ex.surfaced ? { label: `EXPOSE ${format(ex.cost)}`, enabled: ex.ok, tip: `${format(ex.cost)} cycles; then its levels are bought here` } : undefined,
      badge: ex.ok ? 'READY' : undefined,
      dim: !ex.surfaced,
      tip: ex.surfaced ? undefined : `Or sooner, once ${sim.name} adds ${format(ex.at)} to God’s complexity`,
    });
  }
  const next = sim.versions[slot.version] ?? null;
  const at = refactorThreshold(state, id);
  const have = rawComplexity(state, id);
  const can = canRefactor(state, id);
  out.push({
    key: `rf-${id}`,
    kind: 'refactor',
    universe: id,
    color,
    icon: 'loop',
    title: next ? `v${next.version}: ${next.name}` : 'A patch',
    sub: next ? next.summary : 'Same rules, a harder start',
    progress: { at: Number.isFinite(at) && at > 0 ? Math.min(1, have / at) : 0, text: `${format(have, { fraction: true })}/${format(at)}` },
    action: can ? { label: 'REFACTOR', enabled: true } : undefined,
    badge: can ? 'READY' : undefined,
    tip: `Refactoring starts ${sim.name} over with its constants reset; it keeps ×1.25 output for each refactor. Free: it waits only on its complexity.`,
  });
  return out;
}

/** Something on a universe's screen to buy or do now. */
function gameReady(state: GameState, id: string): boolean {
  const slot = state.universes[id];
  if (!slot?.unlocked) return false;
  return gameCards(state, id, '').some((c) => c.badge === 'READY');
}

// ---------------------------------------------------------------- the universes grid

export interface Need {
  text: string;
  met: boolean;
  tip: string;
}

export interface WrittenTile {
  kind: 'written';
  id: string;
  name: string;
  file: string;
  cart: Cartridge;
  /** What it makes and where that goes, in a few words. */
  flow: string;
  flowTip: string;
  /** Open (being played), idling in the background, or not running. */
  run: 'open' | 'idle' | 'off';
  /** Something on its screen to buy or do. */
  ready: boolean;
  /** Its lamp for the build on the faders, once god.conf has a fader it reads. */
  lamp: { color: Lamp; verdict: string; tip: string } | null;
}

export interface LockedTile {
  kind: 'locked';
  id: string;
  name: string;
  file: string;
  /** Close enough to say everything it needs; further ones say only the complexity they wait for. */
  near: boolean;
  /** Its complexity is reached, so it has a WRITE key. */
  writable: boolean;
  needs: Need[];
  ok: boolean;
  tip: string;
}

export type Tile = WrittenTile | LockedTile;

const RUN_WORDS = { open: 'PLAYING', idle: 'BACKGROUND', off: 'STOPPED' } as const;
export { RUN_WORDS };

/** Where a running universe's output goes, in a few words and in a sentence. */
function flowOf(state: GameState, id: string): { flow: string; tip: string } {
  const sim = universeById(id)!;
  const slot = state.universes[id]!;
  if (!isRunning(state, slot)) {
    return upgradeLevel(state, 'memory') > 0
      ? { flow: 'runs while open', tip: `${sim.name} makes nothing unless you play it. Switch on running in the background on its screen.` }
      : { flow: 'runs while open', tip: `${sim.name} makes nothing unless you play it. Add memory, on the machine, to run games in the background.` };
  }
  const out = outputRate(state, slot);
  const route = routeOf(state, id);
  if (route === 'bin') return { flow: `+${amount(out)} ${sim.outputUnit}/s to its bin`, tip: `Kept as material instead of cycles. ${CURRENCY_TIPS.material.split('. ').slice(1).join('. ')}` };
  if (route === 'pipe') {
    const pipe = pipeFrom(state, id)!;
    const to = universeById(pipe.to);
    const port = to?.constants.find((c) => c.id === pipe.port);
    return { flow: `piped into ${to?.name ?? pipe.to}`, tip: `Its output runs into ${to?.name ?? pipe.to} and tunes ${port?.name ?? pipe.port} +${pipe.grant} there, instead of making cycles.` };
  }
  const per = cyclesPerOutput(state, sim);
  return {
    flow: `+${amount(out.mul(per))} cycles/s`,
    tip: `${sim.name} makes ${amount(out)} ${sim.outputUnit}/s, and each compiles into ${amount(per)} cycles.`,
  };
}

export function tiles(state: GameState, build: Record<string, number>): Tile[] {
  const carts = new Map(cartridges(state, build).map((c) => [c.id, c]));
  const god = godComplexity(state);
  const firstSealed = UNIVERSES.find((u) => !state.universes[u.id]?.unlocked && god < u.unlock.complexity);
  const bin = patchBayOpen(state);
  return UNIVERSES.map((sim): Tile => {
    const slot = state.universes[sim.id];
    const cart = carts.get(sim.id);
    if (slot?.unlocked && cart) {
      const { flow, tip } = flowOf(state, sim.id);
      const live = cart.reads.some((r) => sharedUnlocked(state, r.id));
      return {
        kind: 'written',
        id: sim.id,
        name: sim.name,
        file: sim.file,
        cart,
        flow,
        flowTip: tip,
        run: state.focus === sim.id ? 'open' : isRunning(state, slot) ? 'idle' : 'off',
        ready: gameReady(state, sim.id),
        lamp: live ? { color: cart.lamp, verdict: cart.verdict, tip: `The build on the faders: ${cart.note}.` } : null,
      };
    }
    const check = writeCheck(state, sim.id);
    const near = god >= sim.unlock.complexity || sim.id === firstSealed?.id;
    const needs: Need[] = [];
    const cMet = god >= sim.unlock.complexity;
    needs.push({
      text: cMet ? `complexity ${format(sim.unlock.complexity)}` : `complexity ${format(Math.floor(god))}/${format(sim.unlock.complexity)}`,
      met: cMet,
      tip: CURRENCY_TIPS.complexity,
    });
    if (near) {
      const mat = check.material;
      const from = mat ? universeById(mat.from) : undefined;
      if (mat && from) {
        const written = !!state.universes[mat.from]?.unlocked;
        const mMet = written && mat.have.gte(mat.amount);
        needs.push({
          text: mMet || !written ? `${format(mat.amount)} ${from.outputUnit} from ${from.name}` : `${format(mat.have.min(mat.amount))}/${format(mat.amount)} ${from.outputUnit} from ${from.name}`,
          met: mMet,
          tip: !written
            ? `Material from ${from.name}: write it first, then keep its output in its bin.`
            : bin
              ? `Material: ${from.name}’s output kept in its bin. Send it to the bin from ${from.name}’s screen or the patch bay.`
              : `Material: ${from.name}’s output kept in a bin. Install mkdir /bin on the computer first.`,
        });
      }
      const need = check.flops;
      const have = flops(state);
      needs.push({
        text: have >= need ? `${format(need)} FLOPS` : `${format(Math.floor(have))}/${format(need)} FLOPS`,
        met: have >= need,
        tip: `${CURRENCY_TIPS.flops} It needs ${format(need)} at minimum settings; nothing is spent.`,
      });
    }
    return { kind: 'locked', id: sim.id, name: sim.name, file: sim.file, near, writable: cMet, needs, ok: check.ok, tip: sim.tagline };
  });
}

/** Universes with something to do: a screen with something ready, or one ready to write. */
export function universesReady(state: GameState): number {
  return tiles(state, state.shared).filter((t) => (t.kind === 'written' ? t.ready : t.ok)).length;
}

// ---------------------------------------------------------------- one screen per universe

export interface Link {
  text: string;
  tip: string;
  lamp?: Lamp;
}

export interface GameScreen {
  id: string;
  name: string;
  file: string;
  version: number;
  tagline: string;
  run: 'open' | 'idle' | 'off';
  status: string;
  health: 'ok' | 'fragile' | 'crashed';
  detail: string;
  /** What it makes and where it goes. */
  makes: { line: string; tip: string };
  /** The patch bay's jacks for it, once there is a patch bay. */
  route: { now: 'compiler' | 'bin' | 'pipe'; pipes: boolean; stock: string } | null;
  /** How far it has grown. */
  grows: { line: string; tip: string };
  /** Its output milestones this run: rungs reached of the ladder, and how far to the next. */
  rungs: { reached: number; of: number; at: number; line: string; tip: string };
  /** Running while it isn't open (D-037): a switch once memory is installed, a pointer to memory before. */
  background: { installed: false; line: string } | { installed: true; on: boolean; fits: boolean; used: number; total: number; size: number } | null;
  cards: Card[];
  /** What it is connected to: the part its material builds, what it writes, god.conf, pipes. */
  links: Link[];
}

export function gameScreen(state: GameState, id: string, build: Record<string, number>, color: string): GameScreen | null {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot?.unlocked) return null;
  const cart = cartridges(state, build).find((c) => c.id === id)!;
  const version = sim.versions[Math.min(sim.versions.length, slot.version) - 1]!;
  const run: GameScreen['run'] = state.focus === id ? 'open' : isRunning(state, slot) ? 'idle' : 'off';
  const flow = flowOf(state, id);
  const bin = patchBayOpen(state);
  const unit = sim.outputUnit;

  const links: Link[] = [];
  const part = PARTS.find((p) => p.universe === id);
  if (part && workbenchOpen(state)) {
    const level = partLevel(state, part.id);
    links.push({
      text: `Its ${unit} build the ${part.name} (lv ${level}/${partCap(state, part)}): ${part.effect(level)}`,
      tip: `${part.description} Built on the computer, from cycles and ${sim.name}’s ${unit} in its bin. The more ${sim.name} grows, the higher it goes.`,
    });
  } else if (part && bin) {
    links.push({ text: `Its ${unit} will build the ${part.name}`, tip: `${part.description} Parts are built once the case is open (an install on the computer).` });
  }
  for (const [target, need] of Object.entries(WRITE_MATERIAL)) {
    if (need.from !== id || state.universes[target]?.unlocked) continue;
    const t = universeById(target);
    if (!t || !bin) continue;
    links.push({
      text: `${format(need.amount)} of its ${unit} write ${t.name}`,
      tip: `${t.name} is written from ${sim.name}’s material: keep its output in its bin until there are ${format(need.amount)} ${unit}.`,
    });
  }
  if (godConfWritten(state)) {
    const live = cart.reads.filter((r) => sharedUnlocked(state, r.id));
    if (live.length) {
      links.push({ text: `god.conf: ${cart.verdict}`, tip: `The build on the faders, here: ${cart.note}.`, lamp: cart.lamp });
      for (const r of live) links.push({ text: `${r.id}: ${r.effect}`, tip: r.stable ? `Stable from ${r.stable}; past that it breaks in its own way.` : `It reads ${r.id} at every setting.` });
    }
  }
  if (pipesEnabled(state)) {
    const out = pipeFrom(state, id);
    const into = pipeInto(state, id);
    if (out) {
      const to = universeById(out.to);
      const port = to?.constants.find((c) => c.id === out.port);
      links.push({ text: `Piped into ${to?.name ?? out.to}: ${port?.name ?? out.port} +${out.grant}`, tip: 'A pipe tunes one of the target’s constants past what you’ve bought. The more flows, the more levels.' });
    }
    if (into) {
      const from = universeById(into.from);
      const port = sim.constants.find((c) => c.id === into.port);
      links.push({ text: `${from?.name ?? into.from} pipes in: ${port?.name ?? into.port} +${into.grant}`, tip: `${from?.name ?? into.from}’s output tunes this constant past what you’ve bought.` });
    }
  }

  const ladder = ladderOf(sim);
  const made = slot.totalOutput;
  const reached = slot.milestones;
  const nextAt = ladder[reached];
  const prevAt = reached > 0 ? ladder[reached - 1]! : 0;
  const rungs: GameScreen['rungs'] = {
    reached,
    of: ladder.length,
    at: nextAt === undefined ? 1 : Math.max(0, Math.min(1, made.sub(prevAt).div(nextAt - prevAt).toNumber())),
    line:
      nextAt === undefined
        ? `milestone ${reached} of ${ladder.length}: every one reached this run`
        : `milestone ${reached} of ${ladder.length}: next at ${format(nextAt)} ${unit} (${amount(made)} this run)`,
    tip: `Each milestone of ${sim.name}’s output this run adds ${format(rungPoints(sim, 1))} to God’s complexity. They start over when God reflects.`,
  };

  const memVisible = visibleUpgrades(state).some((u) => u.id === 'memory');
  const memInstalled = upgradeLevel(state, 'memory') > 0;
  let background: GameScreen['background'] = null;
  if (memInstalled && firstMissing(BACKGROUND_GATE.requires, state, { sim, slot }) === null) {
    const used = memoryUsed(state);
    const total = memoryTotal(state);
    const on = slot.background && slot.resident;
    background = { installed: true, on, fits: on || used + sim.memory <= total, used, total, size: sim.memory };
  } else if (memVisible) {
    background = { installed: false, line: `Add memory, on the machine, to keep ${sim.name} running when it isn’t open.` };
  }

  return {
    id,
    name: sim.name,
    file: sim.file,
    version: slot.version,
    tagline: sim.tagline,
    run,
    status: run === 'open' ? 'Open: you’re playing it' : run === 'idle' ? 'Running in the background' : 'Stopped: it runs only while it’s open',
    health: cart.health,
    detail: cart.detail,
    makes: run === 'off' ? { line: `Makes ${unit} while it runs`, tip: flow.tip } : { line: `Makes ${unit}: ${flow.flow}`, tip: flow.tip },
    route: bin ? { now: routeOf(state, id), pipes: pipesEnabled(state), stock: `${amount(materialOf(state, id))} ${unit} in its bin` } : null,
    grows: {
      line: `complexity ${amount(rawComplexity(state, id))}/${format(version.cap)}, adding ${format(Math.floor(slot.peak))} to God’s`,
      tip: `How far ${sim.name} has grown, in its own measure, up to this version’s cap. Refactoring waits on it.`,
    },
    rungs,
    background,
    cards: gameCards(state, id, color),
    links,
  };
}

// ---------------------------------------------------------------- where the cycles come from

export interface LedgerRow {
  id: string;
  name: string;
  detail: string;
  rate: string;
  off: boolean;
}

export interface Ledger {
  total: string;
  rows: LedgerRow[];
  /** Multipliers on every cycle, once there are any. */
  mults: { name: string; value: string; tip: string }[];
  /** What cycles buy, as far as the player has unlocked. */
  spend: string[];
  /** Seconds of a recompile still pausing the universes. */
  recompiling: number;
}

export function ledger(state: GameState): Ledger {
  const rows: LedgerRow[] = [];
  const cap = flops(state);
  const held = flopsRunning(state);
  const threads = tierAmount(state, 'threads');
  const from = [`the CPU ${amount(cpuFlops(state))}`];
  if (threads > 0) from.push(`${amount(Math.floor(threads))} threads ${amount(threadFlops(state))}`);
  rows.push({
    id: 'mining',
    name: 'Mining',
    detail: `${amount(spareFlops(state))} spare of ${amount(cap)} FLOPS (${from.join(', ')}${held > 0 ? `; ${amount(held)} held by running universes` : ''})`,
    rate: `+${amount(miningRate(state))}/s`,
    off: false,
  });
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot?.unlocked) continue;
    const route = routeOf(state, sim.id);
    if (!isRunning(state, slot) || state.recompile > 0) {
      rows.push({ id: sim.id, name: sim.name, detail: state.recompile > 0 ? 'paused while recompiling' : 'makes nothing until you play it', rate: '0', off: true });
      continue;
    }
    const out = outputRate(state, slot);
    if (route === 'bin') {
      rows.push({ id: sim.id, name: sim.name, detail: `${amount(out)} ${sim.outputUnit}/s kept in its bin as material`, rate: '0', off: true });
    } else if (route === 'pipe') {
      const to = universeById(pipeFrom(state, sim.id)?.to ?? '');
      rows.push({ id: sim.id, name: sim.name, detail: `piped into ${to?.name ?? '?'}`, rate: '0', off: true });
    } else {
      const per = cyclesPerOutput(state, sim);
      rows.push({ id: sim.id, name: sim.name, detail: `${amount(out)} ${sim.outputUnit}/s × ${amount(per)} cycles each`, rate: `+${amount(out.mul(per))}/s`, off: false });
    }
  }
  const mults: Ledger['mults'] = [];
  const cl = upgradeLevel(state, 'compiler');
  if (cl > 0) mults.push({ name: 'Compiler', value: `×${round2(compileMult(cl))}`, tip: 'Compiler optimizations: more cycles from each unit a universe outputs.' });
  const clock = partLevel(state, 'clock');
  if (clock > 0) mults.push({ name: 'Clock', value: `×${round2(clockMult(clock))}`, tip: 'The Clock, a part built from Number Line’s material: every cycle, from the CPU and from output.' });
  const think = metaLevel(state, 'THINKING_SPEED');
  if (think > 0) mults.push({ name: 'THINKING_SPEED', value: `×${round2(thinkingMult(think))}`, tip: 'One of God’s own constants, bought with insight: every cycle.' });

  const spend = ['The CPU, threads and what spawns them, on the machine: more FLOPS', 'Each universe’s constants and upgrades, on its screen'];
  if (Object.values(state.universes).some((u) => u.unlocked)) spend.push('The compiler and memory, on the machine');
  spend.push('Installs, on the computer');
  if (workbenchOpen(state)) spend.push('Parts, with material, on the workbench');
  if (godConfWritten(state)) spend.push('Recompiling, when the build on the faders changes');
  return { total: `+${amount(cyclesPerSec(state))}/s`, rows, mults, spend, recompiling: state.recompile };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------- currencies

export interface Currency {
  id: 'cycles' | 'complexity' | 'material' | 'insight';
  label: string;
  value: string;
  sub: string;
  tip: string;
}

/** Material and insight, once there are bins or a Reflection behind God (cycles and complexity are always on the wheels). */
export function extraCurrencies(state: GameState): Currency[] {
  const out: Currency[] = [];
  if (patchBayOpen(state)) {
    const piles = UNIVERSES.filter((u) => state.universes[u.id]?.unlocked && materialOf(state, u.id).gt(0))
      .map((u) => ({ n: materialOf(state, u.id), unit: u.outputUnit }))
      .sort((a, b) => (b.n.gt(a.n) ? 1 : -1));
    out.push({
      id: 'material',
      label: 'MATERIAL',
      value: piles.length ? `${format(piles[0]!.n)} ${piles[0]!.unit}` : 'bins empty',
      sub: piles.length > 1 ? `+${piles.length - 1} more` : 'in bins',
      tip: `${CURRENCY_TIPS.material} Open the patch bay to route output.`,
    });
  }
  if (state.counters.reflections > 0 || state.meta.insightTotal > 0) {
    out.push({ id: 'insight', label: 'INSIGHT', value: format(state.meta.insight), sub: 'to spend', tip: `${CURRENCY_TIPS.insight} Open the mirror to spend it.` });
  }
  return out;
}

// ---------------------------------------------------------------- the computer, by subsystem

export type GroupId = 'patch' | 'parts' | 'build' | 'prayers' | 'tests' | 'reflect';

export interface Group {
  id: GroupId;
  name: string;
  /** What this part of the computer does, in a sentence. */
  what: string;
  cards: Card[];
  /** How it stands, once it is installed. */
  summary: string | null;
  /** A key that opens its own screen. */
  open: { label: string; to: 'patch' | 'mirror' | 'tests' } | null;
  /** A running effect, counting down. */
  effect?: { label: string; left: number; of: number } | null;
  /** What opens the next thing inside it, if anything is still to come. */
  next: string | null;
}

export interface Board {
  groups: Group[];
  /** The next subsystem still locked, and what opens it. */
  teaser: { name: string; what: string; opens: string } | null;
  ready: number;
}

/** Where each computer upgrade lives: the machine (src/ui/computer/machine-view.ts) or a corkboard group. */
const GROUP_OF: Record<string, GroupId | 'machine'> = { cpu: 'machine', compiler: 'machine', memory: 'machine', bin: 'patch', shell: 'patch', workbench: 'parts', godconf: 'build', profiler: 'build' };

export function groupOf(upgrade: string): GroupId | 'machine' {
  return GROUP_OF[upgrade] ?? (upgrade.startsWith('fader:') ? 'build' : 'machine');
}

/** One computer upgrade or install as a card, or null once an install is in. */
export function upgradeCard(state: GameState, u: ComputerUpgradeDef): Card | null {
  const level = upgradeLevel(state, u.id);
  const install = isInstall(u);
  if (install && level > 0) return null;
  const maxed = level >= u.maxLevel;
  const cost = upgradeCost(state, u, level);
  const can = !maxed && state.computer.compute.gte(cost);
  return {
    key: `hw-${u.id}`,
    kind: 'hardware',
    upgrade: u.id,
    color: '#4cc3e0',
    icon: install ? (u.id.startsWith('fader:') ? 'sign' : u.id === 'bin' || u.id === 'shell' ? 'cable' : 'chip') : 'chip',
    title: install ? u.name : `${u.name}  lv ${level}`,
    sub: install ? u.description : maxed ? u.effect(level) : `${u.effect(level)} → ${u.effect(level + 1)}`,
    action: { label: maxed ? 'MAX' : `${install ? 'INSTALL' : 'UPGRADE'} ${format(cost)}`, enabled: can, tip: maxed ? undefined : `${format(cost)} cycles` },
    badge: can ? 'READY' : undefined,
    note: install && state.meta.known.includes(`install:${u.id}`) ? 'Bought in an earlier run: half price' : undefined,
    tip: install ? undefined : u.description,
  };
}

export function computerBoard(state: GameState, colors: (id: string) => string): Board {
  const byGroup: Record<GroupId, Card[]> = { patch: [], parts: [], build: [], prayers: [], tests: [], reflect: [] };
  const visible = new Set(visibleUpgrades(state).map((u) => u.id));
  for (const u of visibleUpgrades(state)) {
    const group = groupOf(u.id);
    if (group === 'machine') continue;
    const card = upgradeCard(state, u);
    if (card) byGroup[group].push(card);
  }
  if (workbenchOpen(state)) {
    for (const r of partRows(state)) {
      byGroup.parts.push({
        key: `p-${r.id}`,
        kind: 'part',
        part: r.id,
        universe: r.universe,
        color: colors(r.universe),
        icon: 'gear',
        title: `${r.name}  lv ${r.level}/${r.cap}`,
        sub: r.next ? `${r.effect} → ${r.next}` : r.effect,
        progress: r.next && r.level < r.cap ? { at: r.progress, text: `${r.have} ${r.unit}` } : undefined,
        action: r.next ? (r.level < r.cap ? { label: `BUILD ${r.cycles}`, enabled: r.can, tip: `${r.cycles} cycles and ${r.material} from ${r.universeName}’s bin` } : undefined) : { label: 'MAX', enabled: false },
        badge: r.can ? 'READY' : undefined,
        dim: r.next !== null && r.level >= r.cap,
        note: r.next && r.level >= r.cap ? `${r.universeName} must grow for more` : undefined,
        tip: `${r.description} Built from ${r.universeName}’s ${r.unit}.`,
      });
    }
  }
  const god = godComplexity(state);
  const reflectOpen = god >= REFLECT_AT / 2 || state.counters.reflections > 0;
  if (reflectOpen) {
    const can = canReflect(state);
    byGroup.reflect.push({
      key: 'reflect',
      kind: 'reflect',
      color: '#7fb8c8',
      icon: 'mirror',
      title: 'The mirror',
      sub: can ? `Start over, wiser: +${insightFor(god)} insight` : state.meta.insight > 0 ? `${state.meta.insight} insight to spend on God himself` : `At complexity ${REFLECT_AT}, God can start over, wiser`,
      progress: can ? undefined : { at: Math.min(1, god / REFLECT_AT), text: `${format(Math.floor(god))}/${REFLECT_AT}` },
      action: { label: can ? 'REFLECT' : 'LOOK', enabled: true },
      badge: can ? 'READY' : undefined,
      tip: CURRENCY_TIPS.insight,
    });
  }

  // Automators, once a Reflection milestone opens them (D-036).
  for (const a of AUTOMATORS) {
    const st = automatorOn(state, a.id);
    if (!st.open) continue;
    byGroup.reflect.push({
      key: `auto-${a.id}`,
      kind: 'automator',
      automator: a.id,
      color: '#7fb8c8',
      icon: 'clock',
      title: a.label,
      sub: a.about,
      toggle: { on: st.on, label: st.on ? 'Running' : 'Off' },
      badge: st.on ? 'ON' : undefined,
    });
  }
  const nextMilestone = REFLECTION_MILESTONES.find((m) => !m.reached(state, undefined));

  // Prayers: arrivals waiting on the computer, each with its reward.
  const prayersOpen = firstMissing(PRAYER.shows, state, undefined) === null || state.inbox.items.length > 0;
  for (const item of state.inbox.items) {
    const text = arrivalText(state, item.n);
    if (!text) continue;
    byGroup.prayers.push({
      key: `pr-${item.n}`,
      kind: 'prayer',
      n: item.n,
      universe: item.from,
      color: colors(item.from),
      icon: 'quill',
      title: text.title,
      sub: `Answer for ${text.reward}.`,
      action: { label: 'ANSWER', enabled: true },
      badge: 'READY',
    });
  }
  const blessing = state.effects.find((x) => x.id === BLESSING.id);
  const nextAt = state.inbox.next[PRAYER.id];
  const waitMin = nextAt !== undefined ? Math.max(1, Math.ceil((nextAt - state.time) / 60)) : null;

  // Tests: each passing one is +1% cycles, for good.
  const tests = allTests(state);
  const passing = tests.filter((x) => x.passed).length;

  const bin = patchBayOpen(state);
  const routes = UNIVERSES.filter((u) => state.universes[u.id]?.unlocked).map((u) => routeOf(state, u.id));
  const count = (r: string) => routes.filter((x) => x === r).length;
  const shellSeen = visible.has('shell') || pipesEnabled(state);
  const faderLeft = godConfWritten(state) && SHARED_CONSTANTS.some((d) => !sharedUnlocked(state, d.id) && !visible.has(`fader:${d.id}`));

  const all: (Group & { isOpen: boolean; opens: string })[] = [
    {
      id: 'patch',
      name: 'PATCH BAY',
      what: 'Where each universe’s output goes: the compiler (cycles), its bin (material), or a pipe into another universe.',
      cards: byGroup.patch,
      summary: bin ? `${count('compiler')} to cycles · ${count('bin')} to bins${pipesEnabled(state) ? ` · ${count('pipe')}/${pipeLimit(state)} piped` : ''}` : null,
      open: bin ? { label: 'Open the patch bay', to: 'patch' } : null,
      next: bin && !shellSeen ? 'Pipes come with /bin/sh, once a third universe is written.' : null,
      isOpen: bin || visible.has('bin'),
      opens: 'Opens once you’ve written a second universe.',
    },
    {
      id: 'parts',
      name: 'PARTS',
      what: 'Built from cycles and a universe’s material. Each makes the whole computer better.',
      cards: byGroup.parts,
      summary: null,
      open: null,
      next: null,
      isOpen: workbenchOpen(state) || visible.has('workbench'),
      opens: 'Opens after mkdir /bin, in the patch bay.',
    },
    {
      id: 'build',
      name: 'GOD.CONF',
      what: 'Constants every universe reads. Set them on the faders; each universe takes them its own way.',
      cards: byGroup.build,
      summary: godConfWritten(state) ? `${SHARED_CONSTANTS.filter((d) => sharedUnlocked(state, d.id)).map((d) => d.name).join(', ') || 'No faders'} on the faders` : null,
      open: null,
      next: faderLeft ? 'More faders come as you write universes that read them.' : null,
      isOpen: godConfWritten(state) || visible.has('godconf'),
      opens: 'Opens once you’ve written a second universe.',
    },
    {
      id: 'prayers',
      name: 'PRAYERS',
      what: 'The people in God’s games pray, or file bugs. Answer for a reward. Three wait at most, so time away costs nothing.',
      cards: byGroup.prayers,
      summary:
        byGroup.prayers.length === 0
          ? state.inbox.items.length === 0 && waitMin !== null
            ? `Nothing waiting. The next comes in about ${waitMin} min.`
            : 'Nothing waiting.'
          : byGroup.prayers.length >= PRAYER.waits
            ? `${byGroup.prayers.length} waiting: no more come until one is answered.`
            : null,
      open: null,
      effect: blessing ? { label: `${BLESSING.label}: ×${BLESSING_MULT} cycles`, left: blessing.left, of: BLESSING.lasts } : null,
      next: null,
      isOpen: prayersOpen,
      opens: 'Opens once you’ve written a second universe.',
    },
    {
      id: 'tests',
      name: 'TESTS',
      what: `Every test that passes makes cycles ${Math.round(TEST_BONUS * 100)}% faster, for good. Each game declares its own.`,
      cards: byGroup.tests,
      summary: `${passing} of ${tests.length} passing: ×${format(1 + TEST_BONUS * passing, { fraction: true })} cycles`,
      open: { label: 'Run the suite', to: 'tests' },
      next: null,
      isOpen: passing > 0,
      opens: 'Opens when the first test passes.',
    },
    {
      id: 'reflect',
      name: 'REFLECTION',
      what: 'God starts over, wiser: everything resets but insight and what he has learned.',
      cards: byGroup.reflect,
      summary: null,
      open: null,
      next: nextMilestone && reflectOpen ? `${nextMilestone.label}. ${nextMilestone.about}` : null,
      isOpen: reflectOpen,
      opens: `The mirror appears at complexity ${REFLECT_AT / 2}.`,
    },
  ];
  const groups = all.filter((g) => g.isOpen).map(({ isOpen: _o, opens: _p, ...g }) => g);
  const locked = all.find((g) => !g.isOpen);
  const ready = groups.reduce((n, g) => n + g.cards.filter((x) => x.badge === 'READY').length, 0);
  return { groups, teaser: locked ? { name: locked.name, what: locked.what, opens: locked.opens } : null, ready };
}
