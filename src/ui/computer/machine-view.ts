// What the machine screen shows (Riley: "The idle game should have its own
// susbsytems and screen beyond just a game selector"): the CLOCK key, the
// hardware that makes cycles (the CPU, the compiler, memory), and the
// generator tiers, each made by the one above it. Worked out from the state
// with no DOM, like board.ts.
import { Decimal, format } from '../../core/bignum.ts';
import {
  clockCycles,
  cyclesPerSecFromCpu,
  godComplexity,
  memoryTotal,
  memoryUsed,
  threadCyclesPerSec,
  tierAmount,
  tierBought,
  tierLocked,
  tierOutput,
  tierPrice,
  upgradeLevel,
  visibleUpgrades,
} from '../../core/engine.ts';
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
  /** God's complexity it waits for, or null once it is open. */
  locked: { text: string; at: number; progress: string } | null;
}

export interface MachineView {
  clock: { cycles: string; presses: number };
  /** The machine's own readout: what it makes each second, and memory once there is any. */
  readout: { label: string; value: string; tip: string }[];
  hardware: Card[];
  tiers: TierRow[];
  ready: number;
}

/** Whether the machine has a screen yet: once the first universe is written. */
export function machineOpen(state: GameState): boolean {
  return Object.values(state.universes).some((slot) => slot.unlocked);
}

function tierRow(state: GameState, def: TierDef, god: number): TierRow {
  const count = tierAmount(state, def.id);
  const whole = Math.floor(count);
  const unit = whole === 1 ? def.unit : def.name.toLowerCase();
  const out = tierOutput(state, def.id);
  const made = def.makes === 'cycles' ? 'cycles' : tierById(def.makes)!.name.toLowerCase();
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
    makes: `+${amount(out)} ${made}/s`,
    madeBy: above && aboveCount > 0 ? `${amount(aboveCount)} ${aboveCount === 1 ? above.unit : above.name.toLowerCase()} make more` : null,
    buy: { label: BUY_WORD[def.id] ?? 'BUY', cost: format(price), enabled: why === null && state.computer.compute.gte(price) },
    locked: why === null ? null : { text: `Opens at complexity ${def.opensAt}`, at: Math.min(1, god / def.opensAt), progress: `${format(Math.floor(god))}/${def.opensAt}` },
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
  const readout: MachineView['readout'] = [{ label: 'CPU', value: `+${amount(cyclesPerSecFromCpu(state))}/s`, tip: `Overclock lv ${upgradeLevel(state, 'cpu')}: the CPU makes cycles on its own, whatever is running.` }];
  if (tierAmount(state, 'threads') > 0) readout.push({ label: 'THREADS', value: `+${amount(threadCyclesPerSec(state))}/s`, tip: 'Cycles the running threads compute each second.' });
  if (upgradeLevel(state, 'memory') > 0) readout.push({ label: 'MEMORY', value: `${memoryUsed(state)}/${memoryTotal(state)}`, tip: 'Memory in use by games running in the background, of what there is. RAM, a part, adds more.' });
  const ready = hardware.filter((c) => c.badge === 'READY').length + tiers.filter((t) => t.buy.enabled).length;
  return { clock: { cycles: amount(clockCycles(state)), presses: state.counters.clocks }, readout, hardware, tiers, ready };
}
