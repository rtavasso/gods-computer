// Scenes 5 to 7, God's house (src/room/house.ts): the way from God's chair to
// dinner and back is clear, the lines are the script's and can be drawn, the
// shots fall in real beats and frame what they name, frames are reproducible,
// the cameras stay in the house and out of God's head, and the models carry
// every node the house moves and stay small together.
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BLENDER_HOUSE,
  CHAIR_AWAY,
  DOORS,
  DOOR_HEADERS,
  EAT_SPOT,
  GOD_R,
  HOUSE_BEATS,
  HOUSE_BOXES,
  HOUSE_SHOTS,
  SEQUENCES,
  STAND_LIFT,
  STAND_SPOT,
  WALK_START_YAW,
  afterDoor,
  atChair,
  atTable,
  clearAt,
  doorContact,
  doorInReach,
  findPath,
  followCam,
  houseBeat,
  houseNodeStates,
  houseShotFrame,
  segmentClear,
  sequenceFrame,
  startCtx,
  stepWalker,
  walkFrame,
  walkerAt,
  type Box,
  type HouseFrame,
  type SequenceName,
  type Walker,
} from '../../src/room/house.ts';
import { HOUSE_LINES, WALK_HINT } from '../../src/room/script.ts';
import { hasGlyph } from '../../src/room/font.ts';
import { DOOR_OPEN } from '../../src/room/rig.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const ASPECTS = [360 / 760, 1366 / 820];

/** Walk God along a path (as the game does for a tap), returning where he got and how long it took. */
function walkPath(from: Walker, path: [number, number][], until: (w: Walker) => boolean, limit = 60): { w: Walker; time: number } {
  let w = from;
  let time = 0;
  const dt = 1 / 60;
  const left = [...path];
  while (time < limit) {
    if (until(w)) return { w, time };
    const wp = left[0];
    let dir: [number, number] | null = null;
    if (wp) {
      const dx = wp[0] - w.x;
      const dz = wp[1] - w.z;
      const d = Math.hypot(dx, dz);
      if (d < (left.length > 1 ? 0.2 : 0.1)) left.shift();
      else dir = [dx / d, dz / d];
    }
    w = stepWalker(w, dir, dt);
    time += dt;
    if (!wp && w.speed === 0) break;
  }
  return { w, time };
}

function boxDist(x: number, z: number, b: Box): number {
  return Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
}

/** Every frame of every sequence, at a step, for both screen shapes. */
function* allFrames(step = 0.1): Generator<{ seq: SequenceName; beat: string; t: number; aspect: number; f: HouseFrame }> {
  for (const aspect of ASPECTS) {
    for (const seq of Object.keys(SEQUENCES) as SequenceName[]) {
      const names = SEQUENCES[seq];
      for (const fed of [false, true]) {
        const ctx = startCtx(seq, { fed, roomDoor: DOOR_OPEN });
        for (let k = 0; k < names.length; k++) {
          const name = names[k]!;
          const dur = houseBeat(name)!.dur;
          for (let t = 0; t <= dur + 1e-9; t += step) yield { seq, beat: name, t, aspect, f: sequenceFrame(seq, k, t, aspect, ctx) };
        }
      }
    }
  }
}

describe('the house plan', () => {
  it('lets God stand where the scenes put him', () => {
    for (const [x, z] of [STAND_SPOT, EAT_SPOT, ...Object.values(DOORS).map((d) => d.spot)]) expect(clearAt(x, z), `${x}, ${z}`).toBe(true);
    for (const d of Object.values(DOORS)) {
      for (const fed of [false, true]) {
        const a = afterDoor(d, { fed, roomDoor: DOOR_OPEN });
        expect(clearAt(a.x, a.z), d.id).toBe(true);
        expect(doorContact(a), d.id).toBeNull();
      }
    }
  });

  it('leaves the way from the chair to the table clear, and back', () => {
    const there = findPath(STAND_SPOT, EAT_SPOT);
    expect(there).not.toBeNull();
    let at: readonly [number, number] = STAND_SPOT;
    for (const p of there!) {
      expect(segmentClear(at[0], at[1], p[0], p[1]), `${at} -> ${p}`).toBe(true);
      at = p;
    }
    // walking it (as a tap does) gets him to his plate in a sensible time
    const go = walkPath(walkerAt(STAND_SPOT[0], STAND_SPOT[1], WALK_START_YAW), there!, atTable);
    expect(atTable(go.w)).toBe(true);
    expect(go.time).toBeGreaterThan(4);
    expect(go.time).toBeLessThan(20);
    // and back to his chair
    const back = findPath(EAT_SPOT, CHAIR_AWAY);
    expect(back).not.toBeNull();
    const home = walkPath(walkerAt(EAT_SPOT[0], EAT_SPOT[1], Math.PI / 2), back!, atChair);
    expect(atChair(home.w)).toBe(true);
    expect(home.time).toBeLessThan(20);
  });

  it('opens the wrong doors on contact, with E when facing one, and not from the hall\'s middle', () => {
    for (const d of Object.values(DOORS)) {
      const [fx, fz] = [-Math.sin(d.yaw), -Math.cos(d.yaw)];
      // pressed against it
      expect(doorContact({ x: d.at[0], z: d.at[1] - fz * (GOD_R + 0.1) - fx * 0 })).toBe(d.id);
      expect(doorInReach({ x: d.spot[0], z: d.spot[1], yaw: d.yaw })).toBe(d.id);
      expect(doorInReach({ x: d.spot[0], z: d.spot[1], yaw: d.yaw + Math.PI })).toBeNull();
    }
    expect(doorContact({ x: 6.0, z: 1.475 })).toBeNull();
    expect(atTable({ x: STAND_SPOT[0], z: STAND_SPOT[1] })).toBe(false);
    expect(atTable({ x: EAT_SPOT[0], z: EAT_SPOT[1] })).toBe(true);
  });

  it('never lets God walk into anything', () => {
    let w = walkerAt(STAND_SPOT[0], STAND_SPOT[1], 0);
    let seed = 7;
    const rand = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
    let dir: [number, number] = [1, 0];
    for (let i = 0; i < 6000; i++) {
      if (i % 40 === 0) {
        const a = rand() * Math.PI * 2;
        // lean east so the walk covers the whole house
        dir = [Math.cos(a) * 0.8 + (i < 4000 ? 0.45 : -0.45), Math.sin(a)];
        const n = Math.hypot(dir[0], dir[1]);
        dir = [dir[0] / n, dir[1] / n];
      }
      w = stepWalker(w, dir, 1 / 60);
      for (const b of HOUSE_BOXES) expect(boxDist(w.x, w.z, b), `${b.name} at ${w.x.toFixed(2)}, ${w.z.toFixed(2)}`).toBeGreaterThan(GOD_R - 0.03);
    }
  });
});

describe('the house dialogue', () => {
  it("opens with God's line from the script, word for word", () => {
    expect(HOUSE_LINES[0]).toEqual({ speaker: 'GOD', text: "I gotta get some food. I'll just leave this open." });
  });

  it('has Mom say the one thing angels say, big, and a line from somewhere at dinner', () => {
    const big = HOUSE_LINES.filter((l) => l.big);
    expect(big).toEqual([{ speaker: 'MOM', text: 'BE NOT AFRAID', big: true }]);
    expect(HOUSE_LINES.some((l) => l.speaker === 'MOM' && /somewhere/.test(l.aside ?? ''))).toBe(true);
  });

  it('can draw every character of the lines and the hints in the bitmap font', () => {
    const all = HOUSE_LINES.map((l) => `${l.speaker}${l.aside ?? ''}${l.text}`).join('') + WALK_HINT.keys + WALK_HINT.touch;
    expect([...new Set(all)].filter((ch) => ch !== ' ' && !hasGlyph(ch))).toEqual([]);
  });

  it('speaks every line once, in order, in its own sequence', () => {
    const spoken = Object.values(SEQUENCES).flatMap((names) => names.flatMap((n) => (houseBeat(n)?.line === undefined ? [] : [houseBeat(n)!.line!])));
    expect(spoken).toEqual(HOUSE_LINES.map((_, i) => i));
  });
});

describe('the house beats', () => {
  it('names beats uniquely, uses each in one sequence, and keeps the scripted parts short', () => {
    const names = HOUSE_BEATS.map((b) => b.name);
    expect(new Set(names).size).toBe(names.length);
    const used = Object.values(SEQUENCES).flat();
    expect([...used].sort()).toEqual([...names].sort());
    for (const [seq, beats] of Object.entries(SEQUENCES)) {
      const total = beats.reduce((s, n) => s + houseBeat(n)!.dur, 0);
      expect(total, seq).toBeLessThan(15);
    }
  });

  it('has the named shots, each inside a real beat', () => {
    for (const name of ['stomach', 'hall', 'wrong-door', 'void', 'kitchen', 'eat', 'sit']) expect(HOUSE_SHOTS).toHaveProperty(name);
    for (const [name, shot] of Object.entries(HOUSE_SHOTS)) {
      if ('walk' in shot) {
        expect(clearAt(shot.walk.x, shot.walk.z), name).toBe(true);
        continue;
      }
      const names = SEQUENCES[shot.seq] as readonly string[];
      expect(names, name).toContain(shot.beat);
      expect(shot.t, name).toBeGreaterThanOrEqual(0);
      expect(shot.t, name).toBeLessThanOrEqual(houseBeat(shot.beat)!.dur);
    }
  });

  it('frames what each shot names', () => {
    const at = (n: string, aspect = 1366 / 820): HouseFrame => houseShotFrame(HOUSE_SHOTS[n]!, aspect);
    const stomach = at('stomach');
    expect(stomach.endMix).toBe(1);
    expect(stomach.box.line?.text).toBe(HOUSE_LINES[0]!.text);
    expect(stomach.god.lift).toBe(0);
    const hall = at('hall');
    expect(hall.box.line).toBeNull();
    expect(hall.cam.pos[0]).toBeGreaterThan(2.1);
    const mom = at('wrong-door');
    expect(mom.mom.visible).toBe(true);
    expect(mom.mom.scale).toBeGreaterThan(2);
    expect(mom.mom.aim).toBe(1);
    expect(mom.box.line?.text).toBe('BE NOT AFRAID');
    expect(mom.doors.mom).toBeCloseTo(DOORS.mom.open);
    const v = at('void');
    expect(v.lights.void).toBe(1);
    expect(v.doors.closet).toBeCloseTo(DOORS.closet.open);
    // from the hall's end, through the arch, onto dinner
    expect(at('kitchen').cam.look[0]).toBeGreaterThan(9.7);
    const eat = at('eat');
    expect(eat.food).toBeGreaterThan(0);
    expect(eat.food).toBeLessThan(4);
    const sit = at('sit');
    expect(sit.god.lift).toBeLessThan(0.05);
    expect(Math.hypot(sit.chair.x - 0.2, sit.chair.z + 1.22)).toBeLessThan(0.05);
    expect(at('return').food).toBe(0);
  });

  it('is deterministic and finite on phones and desktops', () => {
    for (const { seq, beat, t, aspect, f } of allFrames(0.25)) {
      const k = (SEQUENCES[seq] as readonly string[]).indexOf(beat);
      expect(sequenceFrame(seq, k, t, aspect, startCtx(seq, { fed: f.food === 0, roomDoor: DOOR_OPEN }))).toEqual(f);
      for (const v of [...f.cam.pos, ...f.cam.look, f.cam.fov, f.god.x, f.god.z, f.god.yaw, f.god.lift]) expect(Number.isFinite(v), `${beat} ${t}`).toBe(true);
      expect(f.cam.fov).toBeGreaterThan(10);
      expect(f.cam.fov).toBeLessThan(120);
    }
    for (const [name, shot] of Object.entries(HOUSE_SHOTS))
      for (const aspect of ASPECTS) {
        const a = houseShotFrame(shot, aspect);
        expect(houseShotFrame(shot, aspect), name).toEqual(a);
        expect(houseNodeStates(a, 1.5)).toEqual(houseNodeStates(houseShotFrame(shot, aspect), 1.5));
      }
  });

  it("keeps every camera inside the house's walls and out of God's head", () => {
    const walls = HOUSE_BOXES.filter((b) => b.wall);
    const check = (f: HouseFrame, what: string): void => {
      const [x, y, z] = f.cam.pos;
      expect(y, what).toBeGreaterThan(0.3);
      expect(y, what).toBeLessThan(2.5);
      for (const b of walls) expect(boxDist(x, z, b), `${what}: in ${b.name}`).toBeGreaterThan(0.03);
      // above door height, the tops of the open doorways are wall too
      if (y > 1.95) for (const b of DOOR_HEADERS) expect(boxDist(x, z, b), `${what}: in ${b.name}`).toBeGreaterThan(0.03);
      const g = f.god;
      const hx = g.x - 0.08 * Math.sin(g.yaw);
      const hz = g.z - 0.08 * Math.cos(g.yaw);
      expect(Math.hypot(x - hx, y - (1.27 + g.lift), z - hz), `${what}: in God's head`).toBeGreaterThan(0.25);
    };
    for (const { beat, t, aspect, f } of allFrames(0.1)) if (f.endMix < 1) check(f, `${beat} at ${t.toFixed(2)} (${aspect.toFixed(2)})`);
    // the follow camera, along the way to dinner, looking every which way
    const path = findPath(STAND_SPOT, EAT_SPOT)!;
    let at: readonly [number, number] = STAND_SPOT;
    for (const p of path) {
      for (let k = 0; k <= 1; k += 0.1) {
        const x = at[0] + (p[0] - at[0]) * k;
        const z = at[1] + (p[1] - at[1]) * k;
        for (let yaw = -Math.PI; yaw < Math.PI; yaw += Math.PI / 6)
          for (const aspect of ASPECTS) check(walkFrame(walkerAt(x, z, yaw), yaw, aspect, { fed: false, roomDoor: DOOR_OPEN }), `walking at ${x.toFixed(2)}, ${z.toFixed(2)} yaw ${yaw.toFixed(2)}`);
      }
      at = p;
    }
    expect(followCam({ x: 5, z: 1.475 }, -Math.PI / 2, 1.6).pos[0]).toBeLessThan(5);
  });

  it('keeps God standing while he walks, and seated at the desk', () => {
    const w = walkFrame(walkerAt(5, 1.475, 0, true, 0.25), 0, 1.6, { fed: false, roomDoor: DOOR_OPEN });
    expect(w.god.lift).toBeGreaterThan(STAND_LIFT - 0.06);
    expect(w.god.lift).toBeLessThanOrEqual(STAND_LIFT);
    const s = houseShotFrame(HOUSE_SHOTS.stomach!, 1.6);
    expect(s.god.pose.ThighL).toEqual([0, 0, 0]);
  });
});

/** The node names in a .glb's JSON chunk. */
function glbNodeNames(path: string): Set<string> {
  const buf = readFileSync(path);
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + len)) as { nodes?: { name?: string }[] };
  return new Set((json.nodes ?? []).map((n) => n.name ?? ''));
}

describe('the house models', () => {
  const files = ['room', 'door', 'god', 'mom', 'house'].map((n) => resolve(ROOT, 'public/models', `${n}.glb`));

  it('stay under 3 MB all together', () => {
    const total = files.reduce((s, f) => s + statSync(f).size, 0);
    expect(total).toBeLessThan(3 * 1024 * 1024);
  });

  it('have every node the house moves', () => {
    const names = new Set(files.flatMap((f) => [...glbNodeNames(f)]));
    const states = houseNodeStates(houseShotFrame(HOUSE_SHOTS['wrong-door']!, 1.6), 0);
    expect(Object.keys(states).filter((n) => !names.has(n))).toEqual([]);
    for (const n of ['DoorMomSlab', 'DoorClosetSlab', 'DoorBathSlab', 'Void', 'Kitchen', 'Table', 'Milk', 'MomRoom', 'Bathroom']) expect(names.has(n), n).toBe(true);
  });

  it('agree with blender/layout.py', () => {
    const py = readFileSync(resolve(ROOT, 'blender/layout.py'), 'utf8');
    const num = (name: string): number[] => {
      const tuple = new RegExp(`^${name} = \\(([^)]*)\\)`, 'm').exec(py);
      if (tuple) return tuple[1]!.split(',').map(Number);
      for (const m of py.matchAll(/^([A-Z0-9_, ]+) = ([-0-9., ]+)$/gm)) {
        const keys = m[1]!.split(',').map((s) => s.trim());
        const vals = m[2]!.split(',').map(Number);
        const k = keys.indexOf(name);
        if (k >= 0) return [vals[k]!];
      }
      throw new Error(`${name} not found in layout.py`);
    };
    for (const [name, value] of Object.entries(BLENDER_HOUSE)) {
      expect(num(name), name).toEqual(typeof value === 'number' ? [value] : [...value]);
    }
  });
});
