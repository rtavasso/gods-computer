// Strata: a side-on world of falling sand, stone and ore that you dig, build
// and light. Tier 2 (D-022).
//
// Core play: chop wood, craft tools, dig down through stone, slate and
// basalt, light the dark, wall yourself in before night. Iron smelts into
// bars; iron tools reach the crystal in the core.
//
// Complexity is what the player builds: distinct items crafted or smelted,
// plus two for every room (closed in, with a door and a light).
//
// Constants God edits: MINING_SPEED, REACH (stable to 8; past it crawlers
// bite from further), DAY_LENGTH. Shared: GRAVITY decides what falls,
// ENTROPY shapes the world when it is first generated, TIME speeds the day
// and the furnaces.
//
// Files: tiles (data), gen (world generation), world (falling, light,
// rooms), entities (body, crawlers), rules (the loop and actions), actions
// (parsing), state (shape and inventory), bot (bot players).
// Numbers: docs/universes/strata.md
import { Decimal } from '../../core/bignum.ts';
import { geometricCost, type LocalConstantDef } from '../../core/constants.ts';
import type { Json, UniverseContext, UniverseSim, UniverseStatus } from '../../core/universe.ts';
import { parseStrataAction, type StrataAction } from './actions.sim.ts';
import { STRATA_BOTS } from './bot.sim.ts';
import { daylightAt, isNight } from './entities.sim.ts';
import { act, advanceStrata, furnaceLit } from './rules.sim.ts';
import {
  bool,
  emptyInv,
  int,
  newPlayer,
  num,
  obj,
  readInv,
  readStack,
  str,
  writeStack,
  type Bag,
  type Chest,
  type Crawler,
  type Furnace,
  type StrataState,
} from './state.sim.ts';
import { CRAFTABLE, H, INVENTORY_SLOTS, ITEMS, SMELT_SECONDS, W } from './tiles.sim.ts';
import { diffEdits, encodeEdits, encodeIndices } from './world.sim.ts';

export type { StrataAction } from './actions.sim.ts';
export type { StrataState } from './state.sim.ts';

export const ROOM_POINTS = 2;
const ZERO = new Decimal(0);
export const COMPLEXITY_CAP = 40;

export const CONSTANTS: readonly LocalConstantDef[] = [
  {
    id: 'MINING_SPEED',
    name: 'MINING_SPEED',
    description: 'How fast rock gives way. ×1.48 a level, up to ×50.',
    value: (level) => Math.round(1.48 ** level * 100) / 100,
    cost: geometricCost(5000, 2.6),
    maxLevel: 10,
    display: (v) => `${v}  /* × */`,
  },
  {
    id: 'REACH',
    name: 'REACH',
    description: 'How far the player can dig and build, in tiles. Stable up to 8; past that, crawlers reach further too.',
    value: (level) => 4 + level,
    cost: geometricCost(8000, 2.4),
    maxLevel: 12,
    stable: { min: 4, max: 8 },
    display: (v) => `${v}  /* tiles */`,
  },
  {
    id: 'DAY_LENGTH',
    name: 'DAY_LENGTH',
    description: 'Minutes in a day. Longer days, shorter nights to wait out.',
    value: (level) => 10 + 5 * level,
    cost: geometricCost(3000, 2.2),
    maxLevel: 10,
    display: (v) => `${v}  /* min */`,
  },
];

function create(seed: number, version: number): StrataState {
  return {
    seed: seed >>> 0,
    version: Math.max(1, Math.floor(version) || 1),
    ekey: null,
    spawn: null,
    clock: 0.04,
    frames: 0,
    facc: 0,
    wtick: 0,
    wacc: 0,
    world: null,
    pendingEdits: '',
    pendingActive: '',
    pendingRegime: 1,
    player: newPlayer(200.5, 60),
    input: { left: false, right: false, jump: false, down: false },
    aim: null,
    mine: null,
    inv: emptyInv(),
    sel: 0,
    furnaces: [],
    chests: [],
    crawlers: [],
    bags: [],
    nextId: 1,
    crafted: [],
    rooms: 0,
    counts: { mined: 0, placed: 0, smelted: 0, deaths: 0, kills: 0 },
    rate: 0,
    spawnT: 0,
    ui: { panel: null, at: -1 },
    events: [],
  };
}

// ---------------------------------------------------------------- saving

function saveFurnace(f: Furnace): Json {
  return { at: f.at, input: writeStack(f.input), fuel: writeStack(f.fuel), out: writeStack(f.out), p: f.p, credits: f.credits, cooking: f.cooking };
}

function save(s: StrataState): Json {
  const w = s.world;
  const p = s.player;
  return {
    seed: s.seed,
    version: s.version,
    ekey: s.ekey,
    spawn: s.spawn ? [s.spawn.x, s.spawn.y] : null,
    clock: s.clock,
    frames: s.frames,
    facc: s.facc,
    wtick: s.wtick,
    wacc: s.wacc,
    edits: w ? encodeEdits(diffEdits(w)) : s.pendingEdits,
    active: w ? encodeIndices(w.active) : s.pendingActive,
    regime: w ? w.regime : s.pendingRegime,
    player: [p.x, p.y, p.vx, p.vy, p.ground, p.hp, p.face, p.coyote, p.jumpBuf, p.cut, p.peak, p.hurtT, p.regenT, p.buriedT, p.attackCd],
    input: [s.input.left, s.input.right, s.input.jump, s.input.down],
    aim: s.aim ? [s.aim.x, s.aim.y, s.aim.mining] : null,
    mine: s.mine ? [s.mine.i, s.mine.p] : null,
    inv: s.inv.map(writeStack),
    sel: s.sel,
    furnaces: s.furnaces.map(saveFurnace),
    chests: s.chests.map((c) => ({ at: c.at, items: c.items.map(writeStack) })),
    crawlers: s.crawlers.map((c) => [c.id, c.x, c.y, c.hp, c.cd, c.repath, c.path, c.stuck]),
    bags: s.bags.map((b) => ({ id: b.id, x: b.x, y: b.y, items: b.items.map((it) => [it.id, it.n]) })),
    nextId: s.nextId,
    crafted: [...s.crafted],
    rooms: s.rooms,
    counts: [s.counts.mined, s.counts.placed, s.counts.smelted, s.counts.deaths, s.counts.kills],
    rate: s.rate,
    spawnT: s.spawnT,
  };
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function load(data: Json, _fromStateVersion: number): StrataState {
  const d = obj(data);
  const s = create(int(d.seed, 1, 0, 2 ** 32 - 1), int(d.version, 1, 1, 1));
  s.ekey = d.ekey === null || d.ekey === undefined ? null : int(d.ekey, 6, 0, 20);
  const sp = arr(d.spawn);
  s.spawn = sp.length === 2 ? { x: num(sp[0], 200.5, 0, W), y: num(sp[1], 60, 2, H - 1) } : null;
  s.clock = num(d.clock, 0.04, 0, 1e9);
  s.frames = int(d.frames, 0, 0, 2 ** 52);
  s.facc = num(d.facc, 0, 0, 1);
  s.wtick = int(d.wtick, 0, 0, 2 ** 52);
  s.wacc = num(d.wacc, 0, 0, 1);
  if (s.ekey !== null) {
    s.pendingEdits = str(d.edits);
    s.pendingActive = str(d.active);
  }
  s.pendingRegime = int(d.regime, 1, 0, 3);
  const pl = arr(d.player);
  if (pl.length === 15) {
    const p = s.player;
    p.x = num(pl[0], p.x, 0, W);
    p.y = num(pl[1], p.y, 2, H - 1);
    p.vx = num(pl[2], 0, -100, 100);
    p.vy = num(pl[3], 0, -100, 100);
    p.ground = bool(pl[4]);
    p.hp = num(pl[5], 20, -100, 20);
    p.face = num(pl[6], 1) < 0 ? -1 : 1;
    p.coyote = num(pl[7], 0, 0, 1);
    p.jumpBuf = num(pl[8], 0, 0, 1);
    p.cut = bool(pl[9]);
    p.peak = num(pl[10], p.y, 0, H);
    p.hurtT = num(pl[11], 99, 0, 1e9);
    p.regenT = num(pl[12], 0, 0, 100);
    p.buriedT = num(pl[13], 0, 0, 100);
    p.attackCd = num(pl[14], 0, 0, 10);
  }
  const inp = arr(d.input);
  s.input = { left: bool(inp[0]), right: bool(inp[1]), jump: bool(inp[2]), down: bool(inp[3]) };
  const aim = arr(d.aim);
  s.aim = aim.length === 3 ? { x: int(aim[0], 0, 0, W - 1), y: int(aim[1], 0, 0, H - 1), mining: bool(aim[2]) } : null;
  const mine = arr(d.mine);
  s.mine = mine.length === 2 ? { i: int(mine[0], 0, 0, W * H - 1), p: num(mine[1], 0, 0, 1) } : null;
  s.inv = readInv(d.inv, INVENTORY_SLOTS);
  s.sel = int(d.sel, 0, 0, 9);
  const seenAt = new Set<number>();
  s.furnaces = arr(d.furnaces)
    .map((v): Furnace | null => {
      const f = obj(v);
      const at = int(f.at, -1, -1, W * H - 1);
      if (at < 0 || seenAt.has(at)) return null;
      seenAt.add(at);
      return {
        at,
        input: readStack(f.input),
        fuel: readStack(f.fuel),
        out: readStack(f.out),
        p: num(f.p, 0, 0, SMELT_SECONDS),
        credits: int(f.credits, 0, 0, 99),
        cooking: bool(f.cooking),
      };
    })
    .filter((f): f is Furnace => f !== null);
  for (const f of s.furnaces) if (f.cooking && !f.input) f.cooking = false;
  s.chests = arr(d.chests)
    .map((v): Chest | null => {
      const c = obj(v);
      const at = int(c.at, -1, -1, W * H - 1);
      if (at < 0 || seenAt.has(at)) return null;
      seenAt.add(at);
      return { at, items: readInv(c.items, 20) };
    })
    .filter((c): c is Chest => c !== null);
  s.crawlers = arr(d.crawlers)
    .map((v): Crawler | null => {
      const c = arr(v);
      if (c.length !== 7 && c.length !== 8) return null;
      const path = arr(c[6]).filter((i): i is number => typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < W * H);
      return { id: int(c[0], 0, 0, 2 ** 31), x: num(c[1], 0, 0, W), y: num(c[2], 0, 0, H), hp: num(c[3], 8, 0, 8), cd: num(c[4], 0, 0, 10), repath: num(c[5], 0, -10, 10), path, stuck: num(c[7], 0, 0, 60) };
    })
    .filter((c): c is Crawler => c !== null)
    .slice(0, 6);
  s.bags = arr(d.bags)
    .map((v): Bag | null => {
      const b = obj(v);
      const items = arr(b.items)
        .map((it) => {
          const v = arr(it);
          const id = v[0];
          if (typeof id !== 'string' || !ITEMS[id]) return null;
          const n = int(v[1], 0, 0, 1e6);
          return n > 0 ? { id, n } : null;
        })
        .filter((it): it is { id: string; n: number } => it !== null);
      if (!items.length) return null;
      return { id: int(b.id, 0, 0, 2 ** 31), x: num(b.x, 0, 0, W), y: num(b.y, 0, 0, H), items };
    })
    .filter((b): b is Bag => b !== null)
    .slice(-64);
  s.nextId = int(d.nextId, 1, 1, 2 ** 31);
  s.crafted = [...new Set(arr(d.crafted).filter((id): id is string => typeof id === 'string' && CRAFTABLE.includes(id)))];
  s.rooms = int(d.rooms, 0, 0, 1000);
  const c = arr(d.counts);
  s.counts = {
    mined: int(c[0], 0, 0, 2 ** 52),
    placed: int(c[1], 0, 0, 2 ** 52),
    smelted: int(c[2], 0, 0, 2 ** 52),
    deaths: int(c[3], 0, 0, 2 ** 52),
    kills: int(c[4], 0, 0, 2 ** 52),
  };
  s.rate = num(d.rate, 0, 0, 1e6);
  s.spawnT = num(d.spawnT, 0, 0, 1);
  return s;
}

// ---------------------------------------------------------------- status

function complexity(s: StrataState): number {
  return Math.min(COMPLEXITY_CAP, s.crafted.length + ROOM_POINTS * s.rooms);
}

function status(s: StrataState, ctx: UniverseContext): UniverseStatus {
  const lit = s.furnaces.filter(furnaceLit).length;
  const smeltRate = (lit * 2 ** (ctx.shared.TIME ?? 0)) / SMELT_SECONDS;
  const rate = ctx.focused ? Math.max(s.rate, smeltRate) : smeltRate;
  const when = s.ekey === null ? 'not started' : isNight(s.clock) ? 'night' : daylightAt(s.clock) < 1 ? 'dusk' : 'day';
  const detail = s.ekey === null ? 'not started' : `${when} ${Math.floor(s.clock) + 1}, ${lit} furnace${lit === 1 ? '' : 's'} lit`;
  return { outputPerSec: new Decimal(Number.isFinite(rate) ? Math.max(0, rate) : 0), health: 'ok', detail };
}

export const strata: UniverseSim<StrataState, StrataAction> = {
  id: 'strata',
  name: 'Strata',
  file: 'strata.c',
  tagline: 'Dig down. Light the dark. Build before nightfall.',
  tier: 2,
  // PROVISIONAL (Duet): until the balance harness plays it inside the computer.
  unlock: { cycles: 40_000, complexity: 25 },
  backgroundCost: 200_000,
  memory: 2,
  outputUnit: 'blocks',
  cyclesPerOutput: 5,
  versions: [{ version: 1, name: 'solid', summary: 'Stone, sand and ore; crawlers in the dark.', refactorAt: 30, cap: COMPLEXITY_CAP }],
  stateVersion: 1,
  realtime: { hz: 60 },
  bots: STRATA_BOTS,
  constants: CONSTANTS,
  // D-025: physics God sets once; what each does here comes out of play.
  sharedEffects: {
    GRAVITY: {
      effect: 'How hard sand and you fall, and how high you jump. Past 1.5 cave roofs give way; under 0.5 sand floats.',
      stable: { min: 0.5, max: 1.5 },
    },
    ENTROPY: {
      effect: 'How wild new worlds are: hills, caves and tunnels. Past 0.8 caves riddle the ground.',
      stable: { min: 0, max: 0.8 },
    },
    TIME: { effect: 'How fast the day turns and furnaces smelt.' },
  },
  create,
  simulate(state, dt, ctx) {
    const n = advanceStrata(state, dt, ctx);
    return { output: n > 0 ? new Decimal(n) : ZERO };
  },
  act,
  onFocusChange(state) {
    // Let go of every key: nobody is holding them now.
    state.input = { left: false, right: false, jump: false, down: false };
    if (state.aim) state.aim = { ...state.aim, mining: false };
    state.mine = null;
  },
  status,
  complexity,
  parseAction: parseStrataAction,
  save,
  load,
};

/** Item names for the screen. */
export function itemName(id: string): string {
  return ITEMS[id]?.name ?? id;
}
