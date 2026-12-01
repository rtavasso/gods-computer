// A new game and fresh slots: everything a run starts from.
// Part of the engine (src/core/engine.ts re-exports every module).
import { Decimal } from '../bignum.ts';
import { SHARED_CONSTANTS } from '../build.ts';
import { COMPUTER_UPGRADES } from '../computer.ts';
import { UNIVERSES } from '../registry.ts';
import { createRng, deriveSeed } from '../rng.ts';
import { type GameState, PRESET_SLOTS, type UniverseSlot } from '../state.ts';
import type { UniverseSim } from '../universe.ts';

export function freshSlot(sim: UniverseSim, seed: number, label: string): UniverseSlot {
  const uSeed = deriveSeed(seed, label);
  const constants: UniverseSlot['constants'] = {};
  for (const c of sim.constants) constants[c.id] = { level: 0, setting: 0 };
  return {
    id: sim.id,
    unlocked: false,
    version: 1,
    constants,
    exposed: 1,
    ran: 0,
    background: false,
    resident: false,
    refactors: 0,
    peak: 0,
    milestones: 0,
    corrupted: 0,
    rng: createRng(uSeed),
    state: sim.create(uSeed, 1),
    totalOutput: new Decimal(0),
    versionOutput: new Decimal(0),
    lag: 0,
  };
}

/** God's original physics: every shared constant at its default. */
export function defaultShared(): Record<string, number> {
  const shared: Record<string, number> = {};
  for (const s of SHARED_CONSTANTS) shared[s.id] = s.default;
  return shared;
}

export function freshUpgrades(): Record<string, number> {
  return Object.fromEntries(COMPUTER_UPGRADES.map((u) => [u.id, 0]));
}

export function newGame(seed = 1): GameState {
  const universes: Record<string, UniverseSlot> = {};
  for (const u of UNIVERSES) universes[u.id] = freshSlot(u, seed, u.id);
  return {
    seed,
    time: 0,
    runStarted: 0,
    effects: [],
    inbox: { items: [], next: {}, serial: 1 },
    ticks: 0,
    automatorsOff: [],
    computer: { compute: new Decimal(0), totalCompute: new Decimal(0), upgrades: freshUpgrades(), tiers: {} },
    universes,
    shared: defaultShared(),
    recompile: 0,
    presets: Array.from({ length: PRESET_SLOTS }, () => null),
    pipes: [],
    materials: {},
    parts: {},
    proficiencies: [],
    focus: null,
    paused: false,
    rng: createRng(deriveSeed(seed, 'computer')),
    log: [{ t: 0, kind: 'system', text: 'God’s Computer booted. Nothing is running yet.' }],
    commits: 0,
    counters: { refactors: {}, reflections: 0, answered: 0, clocks: 0 },
    meta: { insight: 0, insightTotal: 0, rungs: {}, levels: {}, widened: {}, bestComplexity: 0, known: [], tests: [] },
  };
}
