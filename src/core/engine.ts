// The headless, deterministic simulation core. No DOM, no clock, no
// Math.random. The UI calls `advance` with real elapsed time and `dispatch`
// with player actions; tests and balance scripts call the same functions.
//
// What the computer does each step:
//  1. The FLOPS no running universe holds mine cycles (D-042).
//  2. A recompile in progress (after the build changed) pauses universes.
//  3. Every running universe simulates; its output is multiplied by how well
//     it suits the build, its knowledge, any stdin piped in, and corruption.
//  4. Output compiles into cycles, unless the universe's stdout is piped into
//     another universe, which takes it as a buff instead.
//  5. A crash leaks corruption downstream (interference).
//  6. Timed effects run down; on the computer's 10 s tick, prayers arrive,
//     automators act, output milestones are announced and tests are checked.
//
// The engine lives in src/core/engine/, one module per subsystem; this file
// re-exports all of it, so callers import from one place.
export * from './engine/setup.ts';
export * from './engine/read.ts';
export * from './engine/stats.ts';
export * from './engine/universes.ts';
export * from './engine/pipes.ts';
export * from './engine/complexity.ts';
export * from './engine/progress.ts';
export * from './engine/machine.ts';
export * from './engine/compute.ts';
export * from './engine/time.ts';
export * from './engine/actions.ts';
export * from './engine/systems.ts';
export type { UniverseSim } from './universe.ts';
