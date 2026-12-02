// Watching (?watch=1): the opening plays itself, so the whole of it can be
// seen without playing. A scripted player moves a cursor and does what a
// player would do, through the same acts a click does: holds to grow
// structure, buys and places a generator and a condenser, saves up for more,
// places the universe, clicks it, goes in, plants three seeds, and after the
// house comes back out. While it only waits for structure to build up, time
// runs faster. Pure: the app supplies a host with the acts; a unit test plays
// it with a host of its own.
import { GARDEN_SEEDS, SAMPLE_SPOTS } from './samples.ts';
import * as N from './numbers.ts';
import type { Stage } from './save.ts';
import { canAfford, canUpgrade, cost, isBuilt, upgradeCost, universe, type Machine, type MachineKind, type Sim } from './sim.ts';

export interface DemoHost {
  readonly sim: Sim;
  mode(): 'noise' | 'field' | 'inside';
  stage(): Stage;
  plants(): number;
  /** The drawn cursor: at a world cell in the field, a garden cell inside. `down` on the field holds the button. */
  cursor(x: number, y: number, down: boolean): void;
  hideCursor(): void;
  /** Pick a recipe (null puts it back). */
  recipe(kind: MachineKind | null): void;
  place(kind: MachineKind, wx: number, wy: number): Machine | null;
  menu(id: number | null): void;
  upgrade(id: number): boolean;
  enter(): void;
  plant(gx: number, gy: number): void;
  back(): void;
}

export interface Demo {
  /** Advance by `dt` real seconds; returns how fast the field's time should run. */
  tick(dt: number): number;
  readonly done: boolean;
}

/** How much faster the field runs while the player only waits for structure. */
export const WAIT_SPEED = 10;
/** Cursor speed, in cells (field) a second. */
const MOVE_SPEED = 150;

type Script = Generator<number, void, number>;

export function createDemo(h: DemoHost): Demo {
  const sim = h.sim;
  let x = N.WORLD_W / 2 + 70;
  let y = N.WORLD_H / 2 + 50;
  let down = false;
  let inGarden = false;

  const total = (): number => sim.free + sim.held;
  const conds = (): Machine[] => sim.machines.filter((m) => m.kind === 'cond');
  const at = SAMPLE_SPOTS;

  /** Show the cursor where it is. */
  function show(): void {
    h.cursor(x, y, down);
  }

  function* frames(seconds: number, speed = 1): Script {
    let t = 0;
    while (t < seconds) {
      show();
      t += yield speed;
    }
  }

  function* moveTo(tx: number, ty: number): Script {
    const v = inGarden ? MOVE_SPEED / 4 : MOVE_SPEED;
    for (;;) {
      const d = Math.hypot(tx - x, ty - y);
      if (d < 0.5) break;
      show();
      const dt = yield 1;
      const k = Math.min(1, (v * dt) / d);
      x += (tx - x) * k;
      y += (ty - y) * k;
    }
    x = tx;
    y = ty;
    show();
  }

  /** Hold the button and stir in a small circle until `until` holds (or the time runs out). */
  function* hold(cx: number, cy: number, until: () => boolean, most = 40, speed = 1): Script {
    yield* moveTo(cx + 3, cy);
    down = true;
    let t = 0;
    while (!until() && t < most) {
      x = cx + Math.cos(t * 1.6) * 3;
      y = cy + Math.sin(t * 1.6) * 3;
      show();
      t += yield speed;
    }
    down = false;
    show();
  }

  /** Wait, with time running fast, until `until` holds (or the time runs out). */
  function* wait(until: () => boolean, most = 60): Script {
    let t = 0;
    while (!until() && t < most) {
      show();
      t += yield WAIT_SPEED;
    }
  }

  /** Pick the recipe in the panel, carry it over and place it; false if it could not be paid for by then. */
  function* buy(kind: MachineKind, at: { x: number; y: number }): Generator<number, boolean, number> {
    if (!canAfford(sim, kind)) return false;
    h.recipe(kind);
    yield* moveTo(at.x, at.y);
    yield* frames(0.12);
    const m = h.place(kind, at.x, at.y);
    if (!m) h.recipe(null);
    yield* frames(0.5);
    return m !== null;
  }

  /**
   * Get a machine: hold the button where it helps (if anywhere) until it can be
   * paid for with a little to spare, then buy it; or, holding nowhere, let time
   * run fast until it can. Tries again if the structure wore away on the way.
   */
  function* get(kind: MachineKind, at: { x: number; y: number }, holdAt: { x: number; y: number } | null, spare = 0): Script {
    for (let k = 0; k < 6; k++) {
      const enough = (): boolean => canAfford(sim, kind) && (kind === 'universe' || total() >= costOf(kind) + spare);
      if (holdAt) yield* hold(holdAt.x, holdAt.y, enough, 25);
      yield* wait(enough, holdAt ? 20 : 90);
      if (yield* buy(kind, at)) return;
    }
  }

  /** Click a machine, wait a moment on its menu, and buy its upgrade if it can. */
  function* upgradeIt(m: Machine): Script {
    yield* moveTo(m.x + 1, m.y + 1);
    h.menu(m.id);
    yield* frames(0.9);
    if (canUpgrade(m, sim) && sim.free + sim.held >= upgradeCost(m)) h.upgrade(m.id);
    yield* frames(0.6);
    h.menu(null);
  }

  const costOf = (kind: MachineKind): number => cost(sim, kind);

  function* play(): Script {
    while (h.mode() !== 'field') yield 1;
    const cx = N.WORLD_W / 2;
    const cy = N.WORLD_H / 2;
    // scene 2: a speck, held into a blob
    yield* frames(1.2);
    // scene 3: the generator, then the condenser beside it, held where the motes land
    yield* get('gen', at.gen, { x: cx, y: cy }, 30);
    yield* get('cond', at.cond, { x: at.gen.x + 14, y: at.gen.y - 6 }, 40);
    const first = conds()[0];
    if (first) yield* hold(first.x + 4, first.y + 2, () => false, 3);
    // saving up: more generators and condensers
    yield* get('gen', at.gen2, null);
    if (first) {
      yield* wait(() => total() >= upgradeCost(first) + 20);
      yield* upgradeIt(first);
    }
    yield* get('cond', at.cond2, null);
    yield* get('gen', at.gen3, null);
    const second = conds()[1];
    if (second) {
      yield* wait(() => total() >= upgradeCost(second) + 40, 40);
      yield* upgradeIt(second);
    }
    // scene 4: enough for a universe
    yield* wait(() => canAfford(sim, 'universe'), 240);
    yield* frames(2.5);
    yield* get('universe', at.universe, null);
    yield* wait(() => {
      const u = universe(sim);
      return !!u && isBuilt(u) && !sim.funnel;
    }, 20);
    yield* frames(1.8);
    const u = universe(sim);
    if (!u) return;
    // scene 5: click it, go in, put something in
    yield* moveTo(u.x + 2, u.y + 2);
    h.menu(u.id);
    yield* frames(1.2);
    h.enter();
    inGarden = true;
    x = N.GARDEN_N / 2;
    y = N.GARDEN_N / 2 + 10;
    yield* frames(2.6);
    for (const [gx, gy] of GARDEN_SEEDS) {
      if (h.stage() !== 'universe') break;
      yield* moveTo(gx, gy);
      h.plant(gx, gy);
      yield* frames(0.9);
    }
    // scene 6 plays in the room; scene 7: back at the desk, the garden has grown
    while (h.stage() !== 'garden') {
      h.hideCursor();
      yield 1;
    }
    yield* frames(5);
    h.back();
    inGarden = false;
    yield* frames(3);
    h.hideCursor();
  }

  const script = play();
  let done = false;
  let first = true;
  return {
    tick(dt: number): number {
      if (done) return 1;
      const r = first ? script.next(0) : script.next(dt);
      first = false;
      if (r.done) {
        done = true;
        return 1;
      }
      return r.value;
    },
    get done(): boolean {
      return done;
    },
  };
}
