// Sample states: the gallery page renders every screen against these, and
// tests use them as fixtures. The computer's own screens are here; each
// universe keeps its screens in src/universes/<id>/samples.ts, found
// automatically (no list to edit when a universe is added).
import { Decimal, advance, dispatch, fitFlops, newGame, reachRungs, runInBackground, setConst, withUniverses, type Sample } from './sample-kit.ts';
import { BLESSING, PRAYER } from './economy/defs.ts';
import { checkTests } from './engine.ts';
import { RECOMPILE_SECONDS } from './computer.ts';
import type { GameState } from './state.ts';
import { UNIVERSES } from './registry.ts';
import type { HelloState } from '../universes/hello-world/sim.ts';

export type { Sample } from './sample-kit.ts';

function hello(state: GameState): HelloState {
  return state.universes['hello-world']!.state as HelloState;
}

/** The second universe on the ladder, whichever it is. These screens are
 * about the computer, so they touch nothing inside it: they only write it,
 * open it and run it. */
const SECOND = (UNIVERSES.find((u) => u.id !== 'hello-world') ?? UNIVERSES[0]!).id;
const THIRD = (UNIVERSES.find((u) => u.id !== 'hello-world' && u.id !== SECOND) ?? UNIVERSES[0]!).id;
const SECOND_FINAL = (UNIVERSES.find((u) => u.id === SECOND)!).versions.length;

/** hello.c and a second program written, plenty of cycles, the build unlocked. */
function twoUniverses(): GameState {
  const s = withUniverses(['hello-world', SECOND]);
  s.time = 2400;
  const h = hello(s);
  h.keyboard = 12;
  h.loop = 20;
  h.lines = new Decimal(30_000);
  h.chars = new Decimal(390_000);
  h.bytes = new Decimal(5200);
  s.computer.upgrades.cpu = 20;
  s.computer.compute = new Decimal(3.4e6);
  s.computer.totalCompute = new Decimal(9.1e6);
  s.focus = SECOND;
  advance(s, 0.1);
  return s;
}

const COMPUTER_SAMPLES: Sample[] = [
  {
    id: 'first-launch',
    title: 'First launch',
    checks: 'Base reality: the machine alone, with CLOCK, the CPU and threads. One clear goal: FLOPS toward hello.c’s 200, then write it.',
    build: () => {
      const s = newGame(7);
      advance(s, 3.2);
      return { state: s };
    },
  },
  {
    id: 'two-universes',
    title: 'Second universe written',
    checks: 'god.conf appears with TIME and ENTROPY; the second program is listed and open.',
    build: () => ({ state: twoUniverses() }),
  },
  {
    id: 'earning',
    title: 'Earning the computer',
    checks: 'Nothing is handed over: the computer board offers Open the case and /etc/god.conf to install, the second universe’s screen shows one constant with the next surfacing, and the next locked slot needs yield from the universe that makes it.',
    build: () => {
      const s = withUniverses(['hello-world', SECOND], 7, { earned: false });
      s.time = 640;
      const h = hello(s);
      h.keyboard = 4;
      h.loop = 3;
      h.lines = new Decimal(900);
      h.chars = new Decimal(11_700);
      h.bytes = new Decimal(180);
      s.computer.upgrades.cpu = 6;
      s.computer.compute = new Decimal(8200);
      s.computer.totalCompute = new Decimal(14_000);
      s.universes[SECOND]!.ran = 150;
      s.focus = null;
      advance(s, 0.1);
      return { state: s };
    },
  },
  {
    id: 'rule-shop',
    title: 'The rule shop',
    checks: 'RULES opens with the first insight: hello.c’s range card offers WIDEN for 3 insight. On hello.c’s screen, PRINT_SPEED at the edge of its range reads WIDEN FIRST, and LINE_LENGTH, in its top half, says it also takes Number Line’s beats.',
    build: () => {
      const s = withUniverses(['hello-world'], 7);
      s.time = 1500;
      setConst(s, 'hello-world', 'PRINT_SPEED', 11, 4);
      setConst(s, 'hello-world', 'LINE_LENGTH', 6);
      s.computer.upgrades.cpu = 12;
      s.computer.compute = new Decimal(3e7);
      s.computer.totalCompute = new Decimal(5e7);
      s.meta.insight = 3;
      s.meta.insightTotal = 3;
      s.meta.rungs = { 'hello-world@v1': 3 };
      fitFlops(s);
      advance(s, 0.1);
      return { state: s };
    },
  },
  {
    id: 'recompiling',
    title: 'Recompiling a new build, with the profiler',
    checks: 'The recompile is obvious and says universes are paused; curves show each universe’s ideal.',
    build: () => {
      const s = twoUniverses();
      s.computer.upgrades.profiler = 1;
      dispatch(s, { type: 'setBuild', values: { TIME: 0.75, ENTROPY: 0.25 } });
      advance(s, RECOMPILE_SECONDS / 2);
      dispatch(s, { type: 'savePreset', slot: 0 });
      return { state: s };
    },
  },
  {
    id: 'piped',
    title: 'hello.c piped into the second program, memory full',
    checks: 'The pipe reads as hello | the second program; memory shows full; the piped universe shows it no longer earns cycles.',
    build: () => {
      const s = twoUniverses();
      s.computer.upgrades.shell = 1;
      s.parts.ram = 1;
      runInBackground(s, 'hello-world');
      runInBackground(s, SECOND);
      dispatch(s, { type: 'pipe', from: 'hello-world', to: SECOND });
      s.focus = null;
      advance(s, 30);
      return { state: s };
    },
  },
  {
    id: 'idle-layer',
    title: 'Three universes on the patch bay',
    checks: 'Each cable says where its output goes (its yield or a pipe); the pipe says which constant it tunes and by how much; parts show what they cost in cycles and yield, and why a capped one is capped.',
    build: () => {
      const s = withUniverses(['hello-world', SECOND, THIRD]);
      s.time = 5400;
      const h = hello(s);
      h.keyboard = 18;
      h.loop = 5000;
      h.lines = new Decimal(80_000);
      h.chars = new Decimal(1.2e6);
      h.bytes = new Decimal(9000);
      s.computer.upgrades.cpu = 24;
      s.computer.upgrades.profiler = 1;
      s.computer.upgrades.shell = 1;
      s.computer.compute = new Decimal(4.1e6);
      s.computer.totalCompute = new Decimal(2.2e7);
      s.parts.ram = 2;
      s.parts.toolchain = 2;
      s.parts.clock = 1;
      s.universes['hello-world']!.peak = 70;
      s.universes[SECOND]!.peak = 45;
      s.universes[THIRD]!.peak = 20;
      for (const id of ['hello-world', SECOND, THIRD]) runInBackground(s, id);
      dispatch(s, { type: 'pipe', from: 'hello-world', to: SECOND });
      s.materials = { 'hello-world': new Decimal(2400), [SECOND]: new Decimal(310), [THIRD]: new Decimal(1800) };
      s.focus = null;
      advance(s, 30);
      return { state: s };
    },
  },
  {
    id: 'refactor-ready',
    title: 'hello.c can be refactored',
    checks: 'Refactor is offered, says what resets and what v2 changes, and needs a confirm.',
    build: () => {
      const s = withUniverses(['hello-world']);
      s.time = 3000;
      const h = hello(s);
      h.lines = new Decimal(70_000);
      h.keyboard = 20;
      h.loop = 30;
      s.computer.compute = new Decimal(2.2e6);
      advance(s, 0.1);
      return { state: s };
    },
  },
  {
    id: 'reflection-ready',
    title: 'God can reflect',
    checks: 'The mirror shows complexity, the insight a Reflection pays, and exactly what resets.',
    build: () => {
      const s = twoUniverses();
      s.universes[THIRD]!.unlocked = true;
      s.universes[THIRD]!.exposed = UNIVERSES.find((u) => u.id === THIRD)!.constants.length;
      s.universes['hello-world']!.peak = 100;
      s.universes['hello-world']!.version = 3;
      s.universes[SECOND]!.peak = 150;
      s.universes[SECOND]!.version = SECOND_FINAL;
      s.universes[THIRD]!.peak = 120;
      s.parts.toolchain = 2;
      s.parts.ram = 2;
      s.parts.clock = 2;
      s.focus = null;
      return { state: s };
    },
  },
  {
    id: 'systems',
    title: 'Prayers waiting, tests passing, cron jobs running',
    checks: 'Two prayers wait with ANSWER keys and their rewards; a blessing counts down; the tests group says how many pass and opens the suite; after five Reflections the mirror lists what each taught and the cron jobs have switches.',
    build: () => {
      const s = twoUniverses();
      s.universes[THIRD]!.unlocked = true;
      s.counters.reflections = 5;
      s.meta = { insight: 3, insightTotal: 14, rungs: {}, levels: { THINKING_SPEED: 2 }, widened: {}, bestComplexity: 410, known: [], tests: [] };
      runInBackground(s, 'hello-world');
      reachRungs(s, 'hello-world', 5);
      reachRungs(s, SECOND, 3);
      reachRungs(s, THIRD, 1);
      s.inbox.items = [
        { n: 7, event: PRAYER.id, from: SECOND, reward: 0 },
        { n: 8, event: PRAYER.id, from: 'hello-world', reward: 2 },
      ];
      s.inbox.serial = 9;
      s.inbox.next[PRAYER.id] = s.time + 200;
      s.effects = [{ id: BLESSING.id, left: 18 }];
      s.automatorsOff = ['auto:cron'];
      s.focus = null;
      advance(s, 0.1);
      checkTests(s);
      return { state: s };
    },
  },
  {
    id: 'machine',
    title: 'The machine: CLOCK, threads and processes running',
    checks: 'The machine panel shows the CLOCK key with what a press ticks, the readout (FLOPS, what is held, what mines), the hardware cards, and the rack: processes spawning threads, threads adding FLOPS, cores still locked with how far God’s complexity has to go.',
    build: () => {
      const s = withUniverses(['hello-world']);
      s.time = 900;
      const h = hello(s);
      h.keyboard = 6;
      h.loop = 8;
      s.computer.upgrades.cpu = 12;
      s.computer.upgrades.memory = 1;
      runInBackground(s, 'hello-world');
      reachRungs(s, 'hello-world', 2);
      s.computer.tiers = { threads: { bought: 14, amount: 123.6 }, processes: { bought: 2, amount: 2 } };
      s.counters.clocks = 42;
      s.computer.compute = new Decimal(18_000);
      s.computer.totalCompute = new Decimal(64_000);
      s.focus = null;
      advance(s, 0.1);
      return { state: s };
    },
  },
  {
    id: 'after-reflection',
    title: 'After a Reflection, insight to spend',
    checks: 'Meta-constants read as constants of God himself; costs in insight are clear.',
    build: () => {
      const s = newGame(7);
      s.counters.reflections = 1;
      s.meta = { insight: 4, insightTotal: 5, rungs: {}, levels: { THINKING_SPEED: 1 }, widened: {}, bestComplexity: 290, known: [], tests: [] };
      advance(s, 3.2);
      return { state: s };
    },
  },
];

const found = import.meta.glob<{ samples: readonly Sample[] }>('../universes/*/samples.ts', { eager: true });
// Every src/universes/<id>/samples.ts is found by itself (folders starting
// with _ are templates and skipped), so a new universe needs no edit here.
const UNIVERSE_SAMPLES: Sample[] = Object.keys(found)
  .filter((k) => !k.split('/')[2]!.startsWith('_'))
  .sort()
  .flatMap((k) => [...found[k]!.samples]);

/**
 * Every sample ends on a machine with room for what it runs (D-042): the
 * universes' own samples set constants and background switches after
 * building the computer, so the FLOPS are fitted last.
 */
function fitted(sample: Sample): Sample {
  return {
    ...sample,
    build() {
      const built = sample.build();
      fitFlops(built.state);
      return built;
    },
  };
}

export const SAMPLES: readonly Sample[] = [...COMPUTER_SAMPLES, ...UNIVERSE_SAMPLES].map(fitted);

export function sampleById(id: string): Sample | undefined {
  return SAMPLES.find((s) => s.id === id);
}
