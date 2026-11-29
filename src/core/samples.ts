// Sample states: the gallery page renders every screen against these, and
// tests use them as fixtures. Each is built from a fresh game so it stays in
// step with the real state shape.
import { Decimal } from './bignum.ts';
import { advance, dispatch, newGame } from './engine.ts';
import type { OfflineReport } from './offline.ts';
import type { GameState } from './state.ts';
import type { HelloState } from '../universes/hello-world/sim.ts';

export interface Sample {
  id: string;
  title: string;
  /** What the gallery reviewer should check on this screen. */
  checks: string;
  build(): { state: GameState; offline?: OfflineReport };
}

function hello(state: GameState): HelloState {
  return state.universes['hello-world']!.state as HelloState;
}

function written(seed = 7): GameState {
  const s = newGame(seed);
  s.computer.compute = new Decimal(5);
  dispatch(s, { type: 'write', universe: 'hello-world' });
  return s;
}

function typeLines(s: GameState, keys: number): void {
  for (let i = 0; i < keys; i += 30) {
    dispatch(s, { type: 'universe', universe: 'hello-world', action: { type: 'type', count: Math.min(30, keys - i) } });
  }
}

function setConst(s: GameState, id: string, level: number, setting = level): void {
  const c = s.universes['hello-world']!.constants[id]!;
  c.level = level;
  c.setting = setting;
}

export const SAMPLES: readonly Sample[] = [
  {
    id: 'first-launch',
    title: 'First launch',
    checks: 'Only the computer exists. One clear thing to do: wait for 5 cycles and write hello.c.',
    build: () => {
      const s = newGame(7);
      advance(s, 3.2);
      return { state: s };
    },
  },
  {
    id: 'first-program',
    title: 'First program written',
    checks: 'Hello, World is open and invites typing. Bytes and upgrades are readable.',
    build: () => {
      const s = written();
      advance(s, 4);
      typeLines(s, 32);
      return { state: s };
    },
  },
  {
    id: 'early',
    title: 'Five minutes in',
    checks: 'Several things to buy; costs and effects are clear; config file reads like code.',
    build: () => {
      const s = written();
      s.time = 300;
      const h = hello(s);
      h.keyboard = 4;
      h.loop = 3;
      h.bytes = new Decimal(64);
      h.chars = new Decimal(2400);
      h.lines = new Decimal(184);
      setConst(s, 'PRINT_SPEED', 2);
      setConst(s, 'OUTPUT_RATE', 1);
      s.computer.upgrades.cpu = 4;
      s.computer.upgrades.compiler = 1;
      s.computer.compute = new Decimal(137);
      s.computer.totalCompute = new Decimal(1900);
      typeLines(s, 7);
      return { state: s };
    },
  },
  {
    id: 'fragile',
    title: 'Past the stable range',
    checks: 'PRINT_SPEED 8 is past its edge: the instability warning is impossible to miss.',
    build: () => {
      const s = written();
      s.time = 900;
      const h = hello(s);
      h.keyboard = 9;
      h.loop = 12;
      h.bytes = new Decimal(820);
      h.chars = new Decimal(410_000);
      h.lines = new Decimal(51_250);
      setConst(s, 'PRINT_SPEED', 7);
      setConst(s, 'OUTPUT_RATE', 4);
      setConst(s, 'LINE_LENGTH', 5);
      s.universes['hello-world']!.background = true;
      s.computer.upgrades.cpu = 12;
      s.computer.upgrades.compiler = 5;
      s.computer.compute = new Decimal(4321);
      h.instability = 72;
      return { state: s };
    },
  },
  {
    id: 'crashed',
    title: 'Segfault',
    checks: 'Crash is obvious and the Restart action is easy to find.',
    build: () => {
      const s = written();
      const h = hello(s);
      h.loop = 8;
      h.chars = new Decimal(40_300);
      h.lines = new Decimal(3_100);
      setConst(s, 'PRINT_SPEED', 9);
      s.computer.compute = new Decimal(2048);
      h.instability = 99.9;
      advance(s, 1);
      return { state: s };
    },
  },
  {
    id: 'late',
    title: 'Late game, big numbers',
    checks: 'Suffix and scientific formats fit; nothing overflows its box.',
    build: () => {
      const s = written();
      s.time = 86400 * 3;
      const h = hello(s);
      h.keyboard = 58;
      h.loop = 117;
      h.bytes = new Decimal('4.56e21');
      h.chars = new Decimal('9.87e24');
      h.lines = new Decimal('1.2e24');
      setConst(s, 'PRINT_SPEED', 14, 6);
      setConst(s, 'OUTPUT_RATE', 38);
      setConst(s, 'LINE_LENGTH', 12);
      s.universes['hello-world']!.background = true;
      s.computer.upgrades.cpu = 180;
      s.computer.upgrades.compiler = 150;
      s.computer.compute = new Decimal('1.23e45');
      s.computer.totalCompute = new Decimal('4.4e47');
      return { state: s };
    },
  },
  {
    id: 'beyond-doubles',
    title: 'Numbers past 1e308',
    checks: 'Tower notation renders; no NaN or Infinity anywhere.',
    build: () => {
      const s = written();
      s.computer.compute = new Decimal('1e1000000');
      s.computer.totalCompute = new Decimal('ee12');
      hello(s).bytes = new Decimal('1.5e400');
      return { state: s };
    },
  },
  {
    id: 'offline-return',
    title: 'Back after 6 hours',
    checks: 'The welcome-back summary says what was earned and what crashed, then gets out of the way.',
    build: () => {
      const s = written();
      s.universes['hello-world']!.background = true;
      hello(s).loop = 10;
      s.computer.upgrades.cpu = 8;
      s.computer.compute = new Decimal(91234);
      return {
        state: s,
        offline: {
          awaySeconds: 6 * 3600 + 125,
          simulatedSeconds: 6 * 3600 + 125,
          capped: false,
          cycles: new Decimal(88210),
          outputs: [{ id: 'hello-world', name: 'Hello, World', unit: 'lines', amount: new Decimal(16620) }],
          crashed: [],
        },
      };
    },
  },
];

export function sampleById(id: string): Sample | undefined {
  return SAMPLES.find((s) => s.id === id);
}
