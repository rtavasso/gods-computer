// The bird game's controls (src/birds/input.ts) and its controller
// (src/birds/loop.ts): keys, mouse and touch into StepInput and Avian pointer
// events (Space holds the hand out, the mouse counter-steers it, W/S raise and
// lower, Shift holds the breath, Tab reads Avian); the fixed step, autosave,
// the day's pages and time away.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, InputMapper, LOOK_LINGER_STEPS, type InputLayout, type TouchKey } from '../../src/birds/input.ts';
import { GameLoop, type SaveStore } from '../../src/birds/loop.ts';
import { SAVE_KEY, SAVE_VERSION, serialize, startDay, startGame } from '../../src/birds/sim/index.ts';
import { DT, HAND } from '../../src/birds/numbers.ts';
import { H as APP_H, W as APP_W } from '../../src/birds/avian/theme.ts';

/** A 1000 × 600 screen with the phone at (700, 100)-(895, 522) (half Avian size) and a few touch keys. */
function layout(): InputLayout {
  const keys: TouchKey[] = [
    { action: 'raise', x: 600, y: 100, w: 60, h: 60 },
    { action: 'shutter', x: 900, y: 250, w: 80, h: 80 },
    { action: 'lower', x: 900, y: 20, w: 60, h: 60 },
    { action: 'zoom', zoom: 2, x: 900, y: 400, w: 60, h: 40 },
  ];
  return {
    width: 1000,
    height: 600,
    toApp(x, y) {
      const r = { x: 700, y: 100, w: APP_W / 2, h: APP_H / 2 };
      if (x < r.x || y < r.y || x > r.x + r.w || y > r.y + r.h) return null;
      return { x: (x - r.x) * 2, y: (y - r.y) * 2 };
    },
    touchKeys(raised) {
      return keys.filter((k) => (raised ? k.action !== 'raise' : k.action === 'raise'));
    },
  };
}

describe('desktop controls', () => {
  it('Space holds the seed hand out and rests it; a held key does not flicker it', () => {
    const m = new InputMapper(layout());
    expect(m.keyDown('Space')).toBe(true);
    expect(m.step().handOut).toBe(true);
    m.keyDown('Space', true);
    expect(m.step().handOut).toBe(true);
    m.keyUp('Space');
    m.keyDown('Space');
    expect(m.step().handOut).toBe(false);
    expect(m.keyDown('KeyQ')).toBe(false);
  });

  it('the mouse counter-steers the hand while it is out (up is up), and only then', () => {
    const m = new InputMapper(layout());
    m.mouseMove(0, 0, 10, -5);
    let i = m.step();
    expect([i.steerX, i.steerY]).toEqual([0, 0]);
    m.keyDown('Space');
    m.mouseMove(0, 0, 10, -5);
    m.mouseMove(0, 0, 5, 0);
    i = m.step();
    expect(i.steerX).toBeCloseTo(15 * DEFAULT_SETTINGS.mouseSteer, 12);
    expect(i.steerY).toBeCloseTo(5 * DEFAULT_SETTINGS.mouseSteer, 12);
    // movement goes into one step only
    expect(m.step().steerX).toBe(0);
    m.settings.invertY = true;
    m.mouseMove(0, 0, 0, -5);
    expect(m.step().steerY).toBeCloseTo(-5 * DEFAULT_SETTINGS.mouseSteer, 12);
  });

  it('W or the right button raises while held, S lowers; A/D and the arrows frame; Shift holds the breath', () => {
    const m = new InputMapper(layout());
    m.keyDown('KeyW');
    expect(m.step().raise).toBe(1);
    m.keyUp('KeyW');
    expect(m.step().raise).toBe(0);
    m.mouseDown(2, 10, 10);
    expect(m.step().raise).toBe(1);
    m.keyDown('KeyS');
    expect(m.step().raise).toBe(0); // both: neither
    m.mouseUp(2, 10, 10);
    expect(m.step().raise).toBe(-1);
    m.keyUp('KeyS');
    m.keyDown('KeyD');
    m.keyDown('ArrowUp');
    let i = m.step();
    expect([i.frameX, i.frameY]).toEqual([1, 1]);
    m.keyDown('KeyA');
    i = m.step();
    expect(i.frameX).toBe(0);
    m.keyDown('ShiftLeft');
    expect(m.step().breath).toBe(true);
    m.keyUp('ShiftLeft');
    expect(m.step().breath).toBe(false);
  });

  it('1-5 ask for a seed once; Esc opens the menu and lets go of what is held', () => {
    const m = new InputMapper(layout());
    m.keyDown('Digit3');
    expect(m.step().seed).toBe('nyjer');
    expect(m.step().seed).toBeNull();
    m.keyDown('Numpad5');
    expect(m.step().seed).toBe('golden');
    m.keyDown('KeyW');
    m.keyDown('Escape');
    expect(m.step().raise).toBe(0);
    expect(m.takeMenu()).toBe(true);
    expect(m.takeMenu()).toBe(false);
  });

  it('a click fires the shutter once, even if released before the step; held, it keeps asking (burst)', () => {
    const m = new InputMapper(layout());
    m.keyDown('Space');
    m.mouseDown(0, 0, 0);
    m.mouseUp(0, 0, 0);
    expect(m.step().shutter).toBe(true);
    expect(m.step().shutter).toBe(false);
    m.mouseDown(0, 0, 0);
    expect(m.step().shutter).toBe(true);
    expect(m.step().shutter).toBe(true);
  });

  it('the wheel zooms in the yard and scrolls Avian while reading', () => {
    const m = new InputMapper(layout());
    m.wheel(-100);
    expect(m.step().zoomBy).toBeGreaterThan(1);
    expect(m.takeAvian()).toEqual([]);
    m.keyDown('Tab');
    m.wheel(100);
    expect(m.takeAvian()).toEqual([{ type: 'wheel', dy: 100 }]);
    expect(m.step().zoomBy).toBe(1);
  });

  it('Tab reads Avian: the mouse works the app, the hand goes uncorrected, and Tab or a click off the phone puts it back', () => {
    const m = new InputMapper(layout());
    m.keyDown('Space');
    m.keyDown('Tab');
    expect(m.looking).toBe(true);
    m.mouseMove(750, 200, 30, 0);
    m.mouseDown(0, 750, 200);
    m.mouseMove(760, 150, 10, -50);
    m.mouseUp(0, 760, 150);
    const i = m.step();
    expect(i.look).toBe(true);
    expect(i.handOut).toBe(true);
    expect([i.steerX, i.steerY]).toEqual([0, 0]);
    expect(i.shutter).toBe(false);
    expect(m.takeAvian()).toEqual([
      { type: 'move', x: 100, y: 200 },
      { type: 'down', x: 100, y: 200 },
      { type: 'move', x: 120, y: 100 },
      { type: 'up', x: 120, y: 100 },
    ]);
    m.keyUp('Tab');
    m.keyDown('Tab');
    expect(m.step().look).toBe(false);
    m.keyDown('Tab');
    m.mouseDown(0, 100, 100); // off the phone
    expect(m.step().look).toBe(false);
  });

  it('with the hand at rest and the phone down, clicking its screen brings it close', () => {
    const m = new InputMapper(layout());
    m.mouseDown(0, 750, 200);
    expect(m.looking).toBe(true);
    expect(m.step({ raise: 0 }).shutter).toBe(false);
    const r = new InputMapper(layout());
    r.keyDown('Space');
    r.mouseDown(0, 750, 200);
    expect(r.looking).toBe(false);
    expect(r.step().shutter).toBe(true);
  });

  it('putting the phone down mid-press ends the Avian press', () => {
    const m = new InputMapper(layout());
    m.keyDown('Tab');
    m.mouseDown(0, 750, 200);
    m.takeAvian();
    m.keyDown('Tab');
    expect(m.takeAvian()).toEqual([{ type: 'up', x: 100, y: 200 }]);
  });
});

describe('touch controls', () => {
  it('holding the left half holds the hand out, and the thumb steers it', () => {
    const m = new InputMapper(layout());
    m.touchStart(1, 200, 300);
    let i = m.step();
    expect(i.handOut).toBe(true);
    expect([i.steerX, i.steerY]).toEqual([0, 0]);
    m.touchMove(1, 210, 290);
    m.touchMove(1, 215, 295);
    i = m.step();
    expect(i.steerX).toBeCloseTo(15 * HAND.thumbGain, 12);
    expect(i.steerY).toBeCloseTo(5 * HAND.thumbGain, 12); // the sim's y is up
    m.touchEnd(1, 215, 295);
    expect(m.step().handOut).toBe(false);
  });

  it('the raise key raises while held; once up, the right half frames and the viewfinder keys zoom, shoot and lower', () => {
    const m = new InputMapper(layout());
    m.touchStart(2, 620, 120);
    expect(m.step({ raise: 0 }).raise).toBe(1);
    m.touchEnd(2, 620, 120);
    expect(m.step({ raise: 1 }).raise).toBe(0);
    m.touchStart(3, 600, 300);
    m.touchMove(3, 640, 300);
    expect(m.step({ raise: 1 }).frameX).toBeGreaterThan(0);
    m.touchEnd(3, 640, 300);
    m.touchStart(4, 920, 410);
    expect(m.step({ raise: 1 }).zoomTo).toBe(2);
    m.touchEnd(4, 920, 410);
    m.touchStart(5, 930, 280);
    m.touchEnd(5, 930, 280);
    expect(m.step({ raise: 1 }).shutter).toBe(true);
    m.touchStart(6, 920, 40);
    m.touchEnd(6, 920, 40);
    // the lower key lowers all the way, until the phone is down
    expect(m.step({ raise: 1 }).raise).toBe(-1);
    expect(m.step({ raise: 0.5 }).raise).toBe(-1);
    expect(m.step({ raise: 0 }).raise).toBe(0);
  });

  it('the seed thumb and a framing finger work together', () => {
    const m = new InputMapper(layout());
    m.step({ raise: 1 });
    m.touchStart(1, 100, 400);
    m.touchStart(2, 600, 400);
    m.touchMove(1, 100, 410);
    m.touchMove(2, 580, 400);
    const i = m.step({ raise: 1 });
    expect(i.handOut).toBe(true);
    expect(i.steerY).toBeCloseTo(-10 * HAND.thumbGain, 12);
    expect(i.frameX).toBeLessThan(0);
  });

  it('touching the phone’s screen reads Avian, and it lingers a moment after', () => {
    const m = new InputMapper(layout());
    m.touchStart(7, 750, 300);
    m.touchMove(7, 750, 250);
    m.touchEnd(7, 750, 250);
    expect(m.takeAvian()).toEqual([
      { type: 'down', x: 100, y: 400 },
      { type: 'move', x: 100, y: 300 },
      { type: 'up', x: 100, y: 300 },
    ]);
    const i = m.step();
    expect(i.handOut).toBe(false);
    expect(i.look).toBe(true);
    for (let k = 0; k < LOOK_LINGER_STEPS; k++) m.step();
    expect(m.step().look).toBe(false);
  });

  it('losing focus lets go of everything held; a new day or time away resets the toggles', () => {
    const m = new InputMapper(layout());
    m.keyDown('Space');
    m.keyDown('KeyW');
    m.keyDown('ShiftLeft');
    m.mouseDown(2, 0, 0);
    m.touchStart(1, 100, 100);
    m.releaseAll();
    let i = m.step();
    expect(i.raise).toBe(0);
    expect(i.breath).toBe(false);
    expect(i.handOut).toBe(true);
    m.reset();
    i = m.step();
    expect(i.handOut).toBe(false);
  });
});

describe('the game loop', () => {
  it('steps at the fixed rate with the player’s input, and autosaves', () => {
    const store = new MemoryStore();
    const c = clock();
    const input = new InputMapper(layout());
    const loop = new GameLoop({ seed: 5, storage: store, now: c.now, input });
    expect(loop.loaded).toBe(false);
    expect(loop.paperAct({ kind: 'startDay' })).toBe(true);
    expect(loop.state.day.phase).toBe('yard');
    store.data.clear();
    loop.frame();
    input.keyDown('Space');
    frames(loop, c, 3);
    expect(loop.state.t).toBeCloseTo(3, 1);
    expect(loop.state.hand.out).toBe(true);
    expect(store.getItem(SAVE_KEY)).toBeNull();
    frames(loop, c, 3);
    expect(store.getItem(SAVE_KEY)).not.toBeNull();
    expect(loop.model().timeOfDay).toBeGreaterThan(0);
  });

  it('the morning page sends you out, going in ends the yard, and bed brings the next morning', () => {
    const c = clock();
    const input = new InputMapper(layout());
    const loop = new GameLoop({ seed: 4, storage: null, now: c.now, input });
    loop.frame();
    input.keyDown('Space');
    frames(loop, c, 0.5);
    expect(loop.state.hand.out).toBe(false); // no yard input before the day starts
    loop.paperAct({ kind: 'startDay' });
    frames(loop, c, 0.5);
    expect(loop.state.hand.out).toBe(false); // the toggle was reset with the new phase
    input.keyDown('Space');
    frames(loop, c, 0.5);
    expect(loop.state.hand.out).toBe(true);
    expect(loop.paperAct({ kind: 'goInside' })).toBe(true);
    expect(loop.state.day.phase).toBe('evening');
    expect(loop.paperAct({ kind: 'sleep' })).toBe(true);
    expect(loop.state.day).toMatchObject({ n: 2, phase: 'morning' });
    expect(loop.paper()).toBe(loop.paper());
  });

  it('comes back from a save with the time away caught up', () => {
    const store = new MemoryStore();
    const c = clock();
    const s = startGame(6);
    startDay(s);
    store.setItem(SAVE_KEY, serialize(s, c.t));
    c.add(2 * 3600);
    const loop = new GameLoop({ storage: store, now: c.now });
    expect(loop.loaded).toBe(true);
    expect(loop.state.t).toBeCloseTo(2 * 3600, 3);
    expect(loop.away?.seconds).toBe(2 * 3600);
    expect(loop.away!.visits).toBeGreaterThan(0);
    // dusk came while you were away (a shorter absence than DAY.sleepAway lets no night pass)
    expect(loop.state.day).toMatchObject({ n: 1, phase: 'evening' });
    expect(loop.away!.nights).toBe(0);
    loop.dismissAway();
    expect(loop.away).toBeNull();
  });

  it('a short gap is played through, not reported', () => {
    const store = new MemoryStore();
    const c = clock();
    store.setItem(SAVE_KEY, serialize(startGame(7), c.t));
    c.add(10);
    const loop = new GameLoop({ storage: store, now: c.now });
    expect(loop.away).toBeNull();
    expect(loop.state.t).toBeCloseTo(10, 6);
  });

  it('slow frames on a slow device play slower and keep the hand out', () => {
    const c = clock();
    const input = new InputMapper(layout());
    const loop = new GameLoop({ seed: 8, storage: null, now: c.now, input });
    loop.paperAct({ kind: 'startDay' });
    loop.frame();
    input.keyDown('Space');
    for (let i = 0; i < 6; i++) {
      c.add(1.2);
      loop.frame();
    }
    expect(loop.state.hand.out).toBe(true);
    expect(loop.state.t).toBeGreaterThan(1.4);
    expect(loop.state.t).toBeLessThan(1.6);
  });

  it('a hidden tab catches up when frames resume, with the hand put down', () => {
    const c = clock();
    const input = new InputMapper(layout());
    const loop = new GameLoop({ seed: 8, storage: null, now: c.now, input });
    loop.paperAct({ kind: 'startDay' });
    loop.frame();
    input.keyDown('Space');
    frames(loop, c, 1);
    const t0 = loop.state.t;
    c.add(200);
    loop.frame();
    expect(loop.state.t).toBeCloseTo(t0 + 200, 3);
    expect(loop.away?.seconds).toBeCloseTo(200, 3);
    frames(loop, c, 0.5);
    expect(loop.state.hand.out).toBe(false);
  });

  it('keeps a save it can’t read instead of writing over it', () => {
    const store = new MemoryStore();
    store.setItem(SAVE_KEY, '{"version":99,"state":{}}');
    const c = clock();
    const loop = new GameLoop({ seed: 9, storage: store, now: c.now });
    expect(loop.loaded).toBe(false);
    expect(store.getItem(`${SAVE_KEY}.unreadable`)).toBe('{"version":99,"state":{}}');
    loop.save();
    expect(JSON.parse(store.getItem(SAVE_KEY)!).version).toBe(SAVE_VERSION);
  });

  it('Avian’s taps change the game, and a deleted photo is reported for its image', () => {
    const c = clock();
    const loop = new GameLoop({ seed: 10, storage: null, now: c.now });
    loop.state.money = 50;
    expect(loop.act({ kind: 'buy', itemId: 'sunflower' }).ok).toBe(true);
    expect(loop.model().shop.find((i) => i.id === 'sunflower')!.owned).toBe(true);
    loop.state.roll.unshift({
      id: 'px', takenAt: 0, species: null, birdId: null, indiv: null, q: 0, stars: 1, tags: [], seed: 'millet', posted: false, motionCam: false,
      blur: 0, filter: 0, product: false, day: 1, clock: 0, shot: { yaw: 0, pitch: 0, zoom: 1, place: null },
    });
    loop.act({ kind: 'deletePhotoFromRoll', photoId: 'px' });
    expect(loop.frame().dropped).toEqual(['px']);
    c.add(DT);
    expect(loop.frame().dropped).toEqual([]);
  });
});

class MemoryStore implements SaveStore {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

function clock(start = 1_700_000_000_000) {
  const c = { t: start, now: () => c.t, add: (s: number) => (c.t += s * 1000) };
  return c;
}

/** Play `seconds` of frames at 60 fps. */
function frames(loop: GameLoop, c: ReturnType<typeof clock>, seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    c.add(1 / 60);
    loop.frame();
  }
}
