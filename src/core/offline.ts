// Offline progress. When the game reopens, the time away is simulated with
// large steps. Nobody is watching while you're away, so only the computer and
// universes that earned background running make progress.
import { Decimal } from './bignum.ts';
import { OFFLINE_CAP_SECONDS } from './computer.ts';
import { advance, setPaused, universeStatus } from './engine.ts';
import { UNIVERSES } from './registry.ts';
import type { GameState } from './state.ts';

export interface OfflineReport {
  awaySeconds: number;
  simulatedSeconds: number;
  capped: boolean;
  cycles: Decimal;
  outputs: { id: string; name: string; unit: string; amount: Decimal }[];
  /** Universes that crashed while you were away. */
  crashed: string[];
}

/** Steps used for catch-up never exceed this many, whatever the time away. */
const MAX_STEPS = 20_000;

export function catchUp(state: GameState, awaySeconds: number, cap = OFFLINE_CAP_SECONDS): OfflineReport {
  const away = Number.isFinite(awaySeconds) ? Math.max(0, awaySeconds) : 0;
  const simulated = Math.min(away, cap);
  const cyclesBefore = state.computer.totalCompute;
  const outputsBefore = new Map<string, Decimal>();
  const healthBefore = new Map<string, string>();
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot) continue;
    outputsBefore.set(sim.id, slot.totalOutput);
    healthBefore.set(sim.id, universeStatus(state, sim.id)?.health ?? 'ok');
  }
  // Nobody was looking: the open universe counts as left (a song pauses),
  // and comes back when the player does.
  const paused = state.paused;
  setPaused(state, true);
  advance(state, simulated, Math.max(1, simulated / MAX_STEPS));
  setPaused(state, paused);

  const outputs: OfflineReport['outputs'] = [];
  const crashed: string[] = [];
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot) continue;
    const gained = slot.totalOutput.sub(outputsBefore.get(sim.id) ?? 0);
    if (gained.gt(0)) outputs.push({ id: sim.id, name: sim.name, unit: sim.outputUnit, amount: gained });
    const now = universeStatus(state, sim.id)?.health;
    if (now === 'crashed' && healthBefore.get(sim.id) !== 'crashed') crashed.push(sim.name);
  }
  return {
    awaySeconds: away,
    simulatedSeconds: simulated,
    capped: away > cap,
    cycles: state.computer.totalCompute.sub(cyclesBefore),
    outputs,
    crashed,
  };
}
