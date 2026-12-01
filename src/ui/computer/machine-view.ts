// What the machine screen shows (Riley: "The idle game should have its own
// susbsytems and screen beyond just a game selector"): the CLOCK key, the
// hardware (the CPU, the compiler, memory), and the generator tiers, each
// made by the one above it. It is base reality's first screen (D-039): a new
// player builds FLOPS here until the first universe can be written.
// Worked out from the state with no DOM, like board.ts.
import { Decimal, format } from '../../core/bignum.ts';
import {
  clockCycles,
  cpuFlops,
  flops,
  flopsRunning,
  godComplexity,
  miningRate,
  memoryTotal,
  memoryUsed,
  threadFlops,
  tierAmount,
  tierBought,
  tierLocked,
  tierOutput,
  tierPrice,
  upgradeLevel,
  visibleUpgrades,
  writeCheck,
} from '../../core/engine.ts';
import { UNIVERSES } from '../../core/registry.ts';
import { TIERS, tierById, type TierDef } from '../../core/machine.ts';
import type { GameState } from '../../core/state.ts';
import { groupOf, upgradeCard, type Card } from './board.ts';

const amount = (d: Decimal | number) => format(d, { fraction: true });

/** Each tier's colour on the machine, from the bottom of the stack up. */
export const TIER_COLORS: Record<string, string> = { threads: '#7dff9a', processes: '#ffc94a', cores: '#ff8a5c' };

/** The key that buys one more of each tier, in the machine's words. */
const BUY_WORD: Record<string, string> = { threads: 'SPAWN', processes: 'START', cores: 'ADD' };

export interface TierRow {
  id: string;
  name: string;
  about: string;
  color: string;
  /** How many run now, in words ("12 threads"). */
  running: string;
  /** How many there are, for the rack's lamps. */
  count: number;
  bought: number;
  /** What they make each second, in words ("+24 cycles/s"). */
  makes: string;
  /** Who makes more of this tier, if a tier above runs ("made by 2 processes"). */
  madeBy: string | null;
  buy: { label: string; cost: string; enabled: boolean };
  /** What it waits for, with how close it is, or null once it is open. */
  locked: { text: string; at: number; progress: string } | null;
}

/** Before any universe exists: the first one to write, and how close the machine is to its requirement (D-039). */
export interface FirstGoal {
  id: string;
  file: string;
  name: string;
  need: string;
  have: string;
  /** 0 to 1. */
  at: number;
  ok: boolean;
  /** Why it can't be written yet, in words. */
  missing: string | null;
}

export interface MachineView {
  clock: { cycles: string; presses: number };
  /** The machine's own readout: what it makes each second, and memory once there is any. */
  readout: { label: string; value: string; tip: string }[];
  hardware: Card[];
  tiers: TierRow[];
  ready: number;
  /** The first universe to write, until one is written. */
  first: FirstGoal | null;
}

/** Whether the machine has a panel: always, since a new player starts there (D-039). */
export function machineOpen(_state: GameState): boolean {
  return true;
}

/** Has any universe been written this run? */
export function anyWritten(state: GameState): boolean {
  return Object.values(state.universes).some((slot) => slot.unlocked);
}

function firstGoal(state: GameState): FirstGoal | null {
  if (anyWritten(state)) return null;
  const sim = UNIVERSES[0];
  if (!sim) return null;
  const check = writeCheck(state, sim.id);
  const have = flops(state);
  return {
    id: sim.id,
    file: sim.file,
    name: sim.name,
    need: format(check.flops),
    have: format(Math.floor(Math.min(have, check.flops))),
    at: Math.min(1, check.flops > 0 ? have / check.flops : 1),
    ok: check.ok,
    missing: check.missing,
  };
}

function opensText(state: GameState, def: TierDef, god: number): { text: string; at: number; progress: string } {
  const o = def.opens;
  if (o && 'complexity' in o) return { text: `Opens at complexity ${o.complexity}`, at: Math.min(1, god / o.complexity), progress: `${format(Math.floor(god))}/${o.complexity}` };
  if (o) {
    const below = tierById(o.after)!;
    const have = tierBought(state, o.after);
    return { text: `Opens after ${o.bought} ${below.name.toLowerCase()}`, at: Math.min(1, have / o.bought), progress: `${Math.min(have, o.bought)}/${o.bought}` };
  }
  return { text: 'Open', at: 1, progress: '' };
}

function tierRow(state: GameState, def: TierDef, god: number): TierRow {
  const count = tierAmount(state, def.id);
  const whole = Math.floor(count);
  const unit = whole === 1 ? def.unit : def.name.toLowerCase();
  const out = tierOutput(state, def.id);
  const made = def.makes === 'flops' ? 'FLOPS' : `${tierById(def.makes)!.name.toLowerCase()}/s`;
  const above = TIERS.find((t) => t.makes === def.id);
  const aboveCount = above ? Math.floor(tierAmount(state, above.id)) : 0;
  const price = tierPrice(state, def);
  const why = tierLocked(state, def);
  return {
    id: def.id,
    name: def.name,
    about: def.about,
    color: TIER_COLORS[def.id] ?? '#7dff9a',
    running: `${amount(whole)} ${unit}`,
    count,
    bought: tierBought(state, def.id),
    makes: `+${amount(out)} ${made}`,
    madeBy: above && aboveCount > 0 ? `${amount(aboveCount)} ${aboveCount === 1 ? above.unit : above.name.toLowerCase()} make more` : null,
    buy: { label: BUY_WORD[def.id] ?? 'BUY', cost: format(price), enabled: why === null && state.computer.compute.gte(price) },
    locked: why === null ? null : opensText(state, def, god),
  };
}

export function machineView(state: GameState): MachineView {
  const hardware = visibleUpgrades(state)
    .filter((u) => groupOf(u.id) === 'machine')
    .flatMap((u) => upgradeCard(state, u) ?? []);
  const god = godComplexity(state);
  // Every open tier, and the next one still locked as a teaser.
  const firstLocked = TIERS.findIndex((t) => tierLocked(state, t) !== null);
  const shown = firstLocked === -1 ? TIERS : TIERS.slice(0, firstLocked + 1);
  const tiers = shown.map((def) => tierRow(state, def, god));
  const cap = flops(state);
  const held = flopsRunning(state);
  const readout: MachineView['readout'] = [
    {
      label: 'FLOPS',
      value: held > 0 ? `${amount(held)}/${amount(cap)}` : amount(cap),
      tip: `The machine’s live capacity: the CPU ${amount(cpuFlops(state))}${tierAmount(state, 'threads') > 0 ? `, threads ${amount(threadFlops(state))}` : ''}.${held > 0 ? ` Running universes hold ${amount(held)}.` : ''}`,
    },
    { label: 'MINING', value: `+${amount(miningRate(state))}/s`, tip: 'Cycles the FLOPS nothing holds mine each second.' },
  ];
  if (upgradeLevel(state, 'memory') > 0) readout.push({ label: 'MEMORY', value: `${memoryUsed(state)}/${memoryTotal(state)}`, tip: 'Memory in use by games running in the background, of what there is. RAM, a part, adds more.' });
  const ready = hardware.filter((c) => c.badge === 'READY').length + tiers.filter((t) => t.buy.enabled).length;
  const first = firstGoal(state);
  return { clock: { cycles: amount(clockCycles(state)), presses: state.counters.clocks }, readout, hardware, tiers, ready: ready + (first?.ok ? 1 : 0), first };
}
