// Strata's own rules (the shared contract is in contract.ts). Acceptance
// checks from the spec are marked "spec #n".
import { describe, expect, it } from 'vitest';
import { Solo, runBot } from '../../src/core/solo.ts';
import type { UniverseBot } from '../../src/core/bot.ts';
import { STRATA_BOTS } from '../../src/universes/strata/bot.sim.ts';
import type { StrataAction } from '../../src/universes/strata/actions.sim.ts';
import { strata, type StrataState } from '../../src/universes/strata/sim.ts';
import { entropyKey, generate } from '../../src/universes/strata/gen.sim.ts';
import { ensureWorld, workFurnace, mineTime } from '../../src/universes/strata/rules.sim.ts';
import { H, ITEMS, T, W, tileDef } from '../../src/universes/strata/tiles.sim.ts';
import { addItem, countItem } from '../../src/universes/strata/state.sim.ts';
import {
  baseWorld,
  boxLight,
  canFall,
  decodeEdits,
  diffEdits,
  encodeEdits,
  fullLight,
  makeWorld,
  setTile,
  stepFalling,
  tickWorld,
  tileHash,
  countRooms,
  flushLight,
  N,
} from '../../src/universes/strata/world.sim.ts';
import { createRng, nextInt } from '../../src/core/rng.ts';

function solo(seed = 3, shared?: Record<string, number>, levels?: Record<string, number>): Solo<StrataState, unknown> {
  const s = new Solo(strata, { seed, ...(shared ? { shared } : {}), ...(levels ? { levels } : {}) }) as Solo<StrataState, unknown>;
  s.step(1 / 60);
  return s;
}

function tierOk(tile: number, toolTier: number): boolean {
  const d = tileDef(tile);
  return tile === T.AIR || (!d.solid && d.tier <= toolTier) || (Number.isFinite(d.hardness) && d.tier <= toolTier);
}

describe('world generation', () => {
  it('same seed, same world; under 300 ms each (spec #1)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const t0 = performance.now();
      const a = generate(seed * 7919, 6);
      const ms = performance.now() - t0;
      const b = generate(seed * 7919, 6);
      expect(tileHash(a.tiles)).toBe(tileHash(b.tiles));
      expect(ms).toBeLessThan(300);
    }
    expect(tileHash(generate(1, 6).tiles)).not.toBe(tileHash(generate(2, 6).tiles));
  });

  it('ENTROPY shapes the world', () => {
    expect(entropyKey(0.3)).toBe(6);
    expect(tileHash(generate(5, 0).tiles)).not.toBe(tileHash(generate(5, 20).tiles));
  });

  it('spawn is open ground with room to stand, and trees nearby', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const b = baseWorld(seed, 6);
      const { spawnX, spawnY } = b.terrain;
      expect(tileDef(b.tiles[spawnY * W + spawnX]!).solid).toBe(true);
      for (let k = 1; k <= 3; k++) expect(b.tiles[(spawnY - k) * W + spawnX]).toBe(T.AIR);
      let trunks = 0;
      for (let x = spawnX - 20; x <= spawnX + 20; x++) if (b.tiles[(spawnY - 1) * W + x] === T.TRUNK || b.tiles[(spawnY - 2) * W + x] === T.TRUNK) trunks++;
      expect(trunks, `seed ${seed}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('each ore has at least 20 tiles reachable from spawn with the tool before it, for 100 seeds (spec #2)', () => {
    // Coal needs a wooden pickaxe (tier 1), iron a stone one (2), crystal an iron one (3).
    const ores = [
      [T.COAL, 1],
      [T.IRON, 2],
      [T.CRYSTAL, 3],
    ] as const;
    const seen = new Uint8Array(N);
    const stack = new Int32Array(N);
    for (let seed = 1; seed <= 100; seed++) {
      const b = generate(seed * 31, entropyKey(0.3));
      for (const [ore, tool] of ores) {
        seen.fill(0);
        let sp = 0;
        const start = (b.spawnY - 1) * W + b.spawnX;
        stack[sp++] = start;
        seen[start] = 1;
        let found = 0;
        while (sp > 0) {
          const c = stack[--sp]!;
          if (b.tiles[c] === ore) found++;
          const cx = c % W;
          for (let k = 0; k < 4; k++) {
            const n = k === 0 ? c - W : k === 1 ? c + W : k === 2 ? (cx > 0 ? c - 1 : -1) : cx < W - 1 ? c + 1 : -1;
            if (n < 0 || n >= N || seen[n]) continue;
            if (!tierOk(b.tiles[n]!, tool)) continue;
            seen[n] = 1;
            stack[sp++] = n;
          }
        }
        expect(found, `seed ${seed * 31} ore ${ore}`).toBeGreaterThanOrEqual(20);
      }
    }
  }, 30_000);
});

describe('falling', () => {
  function sandCount(tiles: Uint8Array): number {
    let n = 0;
    for (const t of tiles) if (t === T.SAND) n++;
    return n;
  }

  it('sand keeps its count, settles, and never floats once settled (spec #5)', () => {
    const b = baseWorld(11, 6);
    const w = makeWorld(b);
    const rng = createRng(4);
    // Drop sand from the sky all over.
    for (let k = 0; k < 400; k++) {
      const x = 2 + nextInt(rng, W - 4);
      const y = 5 + nextInt(rng, 30);
      setTile(w, y * W + x, T.SAND, 1);
    }
    const before = sandCount(w.tiles);
    let ticks = 0;
    while (w.active.size && ticks < 2000) tickWorld(w, 1, ++ticks);
    expect(w.active.size).toBe(0);
    expect(sandCount(w.tiles)).toBe(before);
    for (let i = 0; i < N - W; i++) if (w.tiles[i] === T.SAND) expect(canFall(w.tiles, i, 1), `sand at ${i % W},${Math.floor(i / W)}`).toBe(false);
  });

  it('at GRAVITY under 0.5 sand hangs; gravel falls straight; above 1.5 loose rock with nothing beside it falls', () => {
    const w = makeWorld(baseWorld(12, 6));
    const x = 30;
    const y = 10;
    setTile(w, y * W + x, T.SAND, 0.3);
    expect(canFall(w.tiles, y * W + x, 0.3)).toBe(false);
    expect(canFall(w.tiles, y * W + x, 1)).toBe(true);
    setTile(w, y * W + x, T.STONE, 1);
    expect(canFall(w.tiles, y * W + x, 1)).toBe(false);
    expect(canFall(w.tiles, y * W + x, 1.6)).toBe(true);
    setTile(w, y * W + x + 1, T.STONE, 1.6);
    expect(canFall(w.tiles, y * W + x, 1.6)).toBe(false);
  });

  it('a column falls together, lowest first', () => {
    const tiles = new Uint8Array(N);
    for (let x = 0; x < W; x++) tiles[(H - 1) * W + x] = T.BEDROCK;
    const active = new Set<number>();
    for (let y = 10; y < 15; y++) {
      tiles[y * W + 50] = T.GRAVEL;
      active.add(y * W + 50);
    }
    const moved: number[] = [];
    stepFalling(tiles, active, 1, 1, (from) => moved.push(from));
    expect(moved.length).toBe(5);
    for (let y = 11; y < 16; y++) expect(tiles[y * W + 50]).toBe(T.GRAVEL);
  });
});

describe('light', () => {
  it('a torch lights 7 tiles out with falloff; a sealed cave stays dark (spec #6)', () => {
    const tiles = new Uint8Array(N).fill(T.STONE);
    // A sealed 21×9 cave deep underground.
    for (let y = 120; y < 129; y++) for (let x = 100; x < 121; x++) tiles[y * W + x] = T.AIR;
    const skyTop = new Int16Array(W);
    const sky = new Uint8Array(N);
    const blk = new Uint8Array(N);
    fullLight(tiles, skyTop, sky, blk);
    for (let y = 120; y < 129; y++) for (let x = 100; x < 121; x++) expect(Math.max(sky[y * W + x]!, blk[y * W + x]!)).toBe(0);
    tiles[128 * W + 110] = T.TORCH;
    fullLight(tiles, skyTop, sky, blk);
    expect(blk[128 * W + 110]).toBe(8);
    for (let d = 1; d <= 7; d++) expect(blk[128 * W + 110 - d], `distance ${d}`).toBe(8 - d);
    expect(blk[128 * W + 110 - 8]).toBe(0);
    // Rock beside the cave takes a little light; rock behind it none.
    expect(blk[129 * W + 110]).toBe(4);
    expect(blk[130 * W + 110]).toBe(0);
  });

  it('updating light in boxes gives exactly what a full recompute gives', () => {
    const w = makeWorld(baseWorld(13, 6));
    const rng = createRng(9);
    const choices = [T.AIR, T.STONE, T.TORCH, T.LEAVES, T.GLASS, T.LAMP, T.DIRT];
    for (let round = 0; round < 30; round++) {
      for (let k = 0; k < 6; k++) {
        const x = nextInt(rng, W);
        const y = nextInt(rng, 120);
        w.tiles[y * W + x] = T.STONE; // support anything placed
        setTile(w, y * W + x, choices[nextInt(rng, choices.length)]!, 1);
      }
      w.broken.length = 0;
      flushLight(w);
      const sky = new Uint8Array(N);
      const blk = new Uint8Array(N);
      const top = Int16Array.from(w.skyTop);
      fullLight(w.tiles, top, sky, blk);
      expect(Buffer.from(w.sky).equals(Buffer.from(sky)), `sky round ${round}`).toBe(true);
      expect(Buffer.from(w.blk).equals(Buffer.from(blk)), `block round ${round}`).toBe(true);
    }
    void boxLight;
  });
});

describe('rooms', () => {
  it('a closed room with a door and a torch counts; without the door it does not', () => {
    const tiles = new Uint8Array(N).fill(T.AIR);
    for (let x = 0; x < W; x++) tiles[150 * W + x] = T.STONE;
    // Walls: x 50..56, y 145..149 inside, ceiling 144.
    for (let x = 50; x <= 56; x++) tiles[144 * W + x] = T.PLANKS;
    for (let y = 145; y < 150; y++) {
      tiles[y * W + 50] = T.PLANKS;
      tiles[y * W + 56] = T.PLANKS;
    }
    tiles[147 * W + 53] = T.TORCH;
    expect(countRooms(tiles)).toBe(0);
    tiles[149 * W + 56] = T.DOOR;
    tiles[148 * W + 56] = T.DOOR_TOP;
    expect(countRooms(tiles)).toBe(1);
    tiles[145 * W + 50] = T.AIR; // a hole in the wall
    expect(countRooms(tiles)).toBe(0);
  });
});

describe('saving', () => {
  it('edits encode and decode', () => {
    const pairs: [number, number][] = [
      [0, 3],
      [5, 0],
      [400, 22],
      [N - 1, 8],
    ];
    expect(decodeEdits(encodeEdits(pairs))).toEqual(pairs);
  });

  it('a changed world saves only its edits and loads to the same tiles', () => {
    const a = solo(21);
    const s = a.state;
    const w = s.world!;
    for (let k = 0; k < 50; k++) setTile(w, (70 + k) * W + 120, T.AIR, 1);
    const hash = tileHash(w.tiles);
    const saved = strata.save(s);
    const loaded = strata.load(JSON.parse(JSON.stringify(saved)), 1);
    ensureWorld(loaded, a.context());
    expect(tileHash(loaded.world!.tiles)).toBe(hash);
    expect(strata.save(loaded)).toEqual(saved);
    expect(diffEdits(loaded.world!).length).toBe(diffEdits(w).length);
  });
});

describe('playing', () => {
  it('chopping a tree fells it and gives logs; logs make planks, a bench, a pickaxe', () => {
    const a = solo(3);
    const s = a.state;
    const w = s.world!;
    const sx = Math.floor(s.player.x);
    let trunk = -1;
    for (let d = 1; d < 25 && trunk < 0; d++) {
      for (const x of [sx + d, sx - d]) {
        const i = (s.spawn!.y - 1) * W + x;
        if (w.tiles[i] === T.TRUNK) trunk = i;
      }
    }
    expect(trunk).toBeGreaterThan(0);
    s.player.x = (trunk % W) + 0.5 + (trunk % W > sx ? -1 : 1);
    const tx = trunk % W;
    a.act({ type: 'aim', x: tx, y: Math.floor(trunk / W), mining: true });
    a.advance(2);
    expect(w.tiles[trunk]).toBe(T.AIR);
    const logs = countItem(s.inv, 'log');
    expect(logs).toBeGreaterThanOrEqual(4);
    expect(a.act({ type: 'craft', recipe: 'planks', n: 4 }).ok).toBe(true);
    expect(countItem(s.inv, 'planks')).toBe(16);
    expect(a.act({ type: 'craft', recipe: 'wood_pick', n: 1 }).ok).toBe(false); // no bench
    expect(a.act({ type: 'craft', recipe: 'workbench', n: 1 }).ok).toBe(true);
    expect(a.act({ type: 'craft', recipe: 'stick', n: 2 }).ok).toBe(true);
    // Place the bench on the ground beside the player.
    const slot = s.inv.findIndex((v) => v?.id === 'workbench');
    if (slot < 10) a.act({ type: 'select', slot });
    else a.act({ type: 'swap', a: 0, b: slot });
    a.act({ type: 'select', slot: slot < 10 ? slot : 0 });
    const bx = Math.floor(s.player.x) + 1;
    const by = Math.round(s.player.y) - 1;
    const r = a.act({ type: 'place', x: bx, y: by });
    expect(r.ok, r.reason).toBe(true);
    expect(a.act({ type: 'craft', recipe: 'wood_pick', n: 1 }).ok).toBe(true);
    expect(s.crafted).toEqual(expect.arrayContaining(['planks', 'workbench', 'stick', 'wood_pick']));
    expect(strata.complexity(s, a.context())).toBe(4);
  });

  it('rock needs a pickaxe, and gets harder with depth', () => {
    const a = solo(3);
    const s = a.state;
    const w = s.world!;
    const ctx = a.context();
    const stone = (y: number) => {
      const i = y * W + 10;
      w.tiles[i] = T.STONE;
      return i;
    };
    expect(mineTime(s, w, stone(70), ctx)).toBe(Infinity);
    addItem(s.inv, 'wood_pick', 1);
    const shallow = mineTime(s, w, stone(60), ctx);
    expect(shallow).toBeCloseTo(1.5 / 2);
    expect(mineTime(s, w, stone(110), ctx)).toBeCloseTo(shallow * 3);
    addItem(s.inv, 'stone_pick', 1);
    expect(mineTime(s, w, stone(60), ctx)).toBeCloseTo(0.5);
    expect(ITEMS.crystal_pick!.pick!.tier).toBe(4);
  });

  it('a furnace smelts exactly, so one long step equals many short ones', () => {
    const make = () => ({ at: 0, input: { id: 'iron_ore', n: 20 }, fuel: { id: 'coal', n: 2 }, out: null, p: 0, credits: 0, cooking: false });
    const a = make();
    const b = make();
    const made = workFurnace(a, 37.3);
    let madeB = 0;
    for (let k = 0; k < 373; k++) madeB += workFurnace(b, 0.1);
    expect(made).toBe(9);
    expect(madeB).toBe(made);
    expect(a.out).toEqual({ id: 'iron_bar', n: 9 });
    expect(b.out).toEqual(a.out);
    expect(Math.abs(a.p - b.p)).toBeLessThan(1e-9);
    // 2 coal smelt 16; the rest wait for fuel.
    workFurnace(a, 1000);
    expect(a.out).toEqual({ id: 'iron_bar', n: 16 });
    expect(a.input).toEqual({ id: 'iron_ore', n: 4 });
  });

  it('furnaces keep working while the universe is in the background', () => {
    const a = solo(5);
    const s = a.state;
    s.furnaces.push({ at: 1000, input: { id: 'sand', n: 10 }, fuel: { id: 'log', n: 4 }, out: null, p: 0, credits: 0, cooking: false });
    a.setFocused(false);
    const before = a.output.toNumber();
    a.step(41);
    expect(s.furnaces[0]!.out).toEqual({ id: 'glass', n: 10 });
    expect(a.output.toNumber() - before).toBe(10);
    expect(s.crafted).toContain('glass');
  });

  it('dying drops everything in a bag where you fell, and you wake at spawn', () => {
    const a = solo(6);
    const s = a.state;
    addItem(s.inv, 'stone', 30);
    s.player.x += 5;
    s.player.hp = 0;
    a.step(1 / 60);
    expect(s.counts.deaths).toBe(1);
    expect(countItem(s.inv, 'stone')).toBe(0);
    expect(s.bags.length).toBe(1);
    expect(s.player.x).toBe(s.spawn!.x);
    expect(s.player.hp).toBe(20);
  });
});

// The bots play whole sessions. By default a few seeds run; set STRATA_SEEDS=50
// to run the spec's full count (about 10 s).
const SEEDS = Math.max(1, Number(process.env.STRATA_SEEDS) || 8);
const progressBot = STRATA_BOTS.find((b) => b.id === 'progress')!;
const shelterBot = STRATA_BOTS.find((b) => b.id === 'shelter')!;
const idleBot: UniverseBot<StrataState, StrataAction> = { id: 'idle', label: 'Stands in the open', decide: () => [] };
const ironDone = (s: StrataState): boolean => countItem(s.inv, 'iron_pick') > 0 && countItem(s.inv, 'iron_sword') > 0;
/** A world's first night ends at clock 0.966; a world starts at 0.04 and a day is 600 s at TIME 0. */
const FIRST_NIGHT_OVER = (0.966 - 0.04) * 600 + 5;

describe('bots', () => {
  it(`the progression bot makes iron tools within 25 game minutes on at least 90% of ${SEEDS} seeds (spec #3)`, () => {
    let ok = 0;
    const failed: number[] = [];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const run = runBot(strata, { seed }, progressBot, 1500, 1, (solo) => ironDone(solo.state as StrataState));
      if (ironDone(run.solo.state as StrataState)) ok++;
      else failed.push(seed);
    }
    expect(ok / SEEDS, `failed seeds ${failed.join(', ')}`).toBeGreaterThanOrEqual(0.9);
  }, 120_000);

  it(`sealed in, the shelter bot lives through the first night on all ${SEEDS} seeds; standing in the open, most die (spec #4)`, () => {
    let idleDied = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const sheltered = runBot(strata, { seed }, shelterBot, FIRST_NIGHT_OVER, 1).solo.state as StrataState;
      expect(sheltered.counts.deaths, `seed ${seed}`).toBe(0);
      const open = runBot(strata, { seed }, idleBot, FIRST_NIGHT_OVER, 1).solo.state as StrataState;
      if (open.counts.deaths > 0) idleDied++;
    }
    expect(idleDied / SEEDS).toBeGreaterThanOrEqual(0.5);
  }, 120_000);

  it('after an hour of play the save is 200 KB or less and loads to the same tiles (spec #7)', () => {
    const run = runBot(strata, { seed: 1 }, progressBot, 3600, 1);
    const s = run.solo.state as StrataState;
    expect(s.counts.mined).toBeGreaterThan(300);
    const save = JSON.stringify(run.solo.save());
    expect(save.length).toBeLessThanOrEqual(200 * 1024);
    const back = Solo.load(strata, JSON.parse(save)) as Solo<StrataState, unknown>;
    back.advance(0.1);
    expect(tileHash(back.state.world!.tiles)).toBe(tileHash(s.world!.tiles));
  }, 60_000);
});

void H;
void ensureWorld;
