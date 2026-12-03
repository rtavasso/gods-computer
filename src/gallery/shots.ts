// The frames the gallery shows and CI screenshots: every sample state at
// phone, tablet and desktop widths. A sample with a universe open shows the
// game full screen (D-024), so it also gets a frame of the computer screen
// summoned over it; on a phone, the computer's tabs that matter.
import { SAMPLES } from '../core/samples.ts';
import { FIELD_SAMPLES } from '../field/samples.ts';
import { OPENING_SAMPLES } from '../opening/samples.ts';

export const WIDTHS = [
  { id: 'phone', w: 360, h: 760 },
  { id: 'tablet', w: 820, h: 1000 },
  { id: 'desktop', w: 1366, h: 820 },
] as const;

/** Extra phone frames for the computer's own tab (the universes are the default tab). */
export const PHONE_TABS: Record<string, string[]> = {
  'first-launch': ['unlocks'],
  early: ['unlocks'],
  'two-universes': ['unlocks'],
  earning: ['unlocks'],
  'rule-shop': ['unlocks'],
  'idle-layer': ['unlocks'],
  systems: ['unlocks'],
  machine: ['unlocks'],
  late: ['unlocks'],
};

/** Frames of the machine panel (?tab=machine), at every width. */
export const MACHINE_TABS: readonly string[] = ['early', 'machine', 'late'];

/** Frames of the boot prompt a returning player sees (?boot=1), at every width. */
export const BOOT_FRAMES: readonly string[] = ['two-universes', 'late'];

/** Frames with one of the computer's dialogs open (?dialog=), at every width. */
export const DIALOGS: Record<string, string[]> = {
  early: ['game'],
  earning: ['ledger', 'game'],
  'rule-shop': ['game'],
  'idle-layer': ['patch', 'sheet', 'game'],
  'reflection-ready': ['sheet', 'mirror'],
  'after-reflection': ['mirror'],
  systems: ['tests', 'mirror', 'game'],
};

/** The circuit toy (toy.html), on its own page outside the computer, at every width. */
export const TOY_FRAMES: readonly { id: string; query: string; label: string }[] = [
  { id: 'empty', query: '', label: 'empty board' },
  { id: 'split-surge', query: 'example=split&t=44', label: 'split and rejoin, surge in flight' },
  { id: 'bare-blown', query: 'example=bare&t=45', label: 'bare wire, blown by the surge' },
  { id: 'reservoir-end', query: 'example=reservoir&t=96', label: 'reservoir, held' },
];
const TOY = {
  sample: 'circuit-toy',
  title: 'Circuit toy (universe one, first test)',
  checks: 'Reads as a circuit board, not a web page; the five parts tell apart at phone size; pulses and the surge are visible; the line under the board says what happened.',
};

/**
 * The noise field (field.html), structure against entropy, on its own page
 * before it becomes the home screen: every field sample at every width, and a
 * few extra frames with a tool's ring or the upgrades open.
 */
export const FIELD_EXTRA: Record<string, { id: string; query: string; label: string }[]> = {
  'field-first-light': [{ id: 'seed-ring', query: 'tool=seed&at=32,32', label: 'seed ring over thick structure' }],
  'field-seeds': [
    { id: 'seed-short', query: 'tool=seed&at=10,50', label: 'seed ring where it is too thin' },
    { id: 'upgrades', query: 'upgrades=1', label: 'upgrades open' },
  ],
  'field-weavers': [{ id: 'weaver-ring', query: 'tool=weaver&at=36,30', label: 'weaver ring' }],
  'field-universe': [
    { id: 'card', query: 'card=0', label: 'its card open' },
    { id: 'universe-ring', query: 'tool=universe&at=48,20', label: 'universe ring where it cannot hold' },
  ],
  'field-universe-grown': [
    { id: 'card', query: 'card=0', label: 'its card open, milestone done' },
    { id: 'inside', query: 'enter=0', label: 'inside: Burn-In, round 2, a chip on the board' },
    { id: 'inside-running', query: 'enter=0&tick=50', label: 'inside: the board mid-run, after the surge' },
    { id: 'inside-held', query: 'enter=0&tick=96', label: 'inside: the round held, its chip sealed' },
  ],
  'field-burn-in-deep': [
    { id: 'card', query: 'card=0', label: 'Burn-In\'s card, every milestone done' },
    { id: 'card-large', query: 'card=1', label: 'the larger universe\'s card: its game is still to be written' },
    { id: 'inside', query: 'enter=0', label: 'inside: a finished run' },
    { id: 'loom-ring', query: 'tool=loom&at=40,20', label: 'loom ring' },
  ],
};

const DIALOG_NAMES: Record<string, string> = { patch: 'patch bay', sheet: 'complexity', mirror: 'the mirror', ledger: 'cycles ledger', game: 'a universe’s screen', tests: 'the test suite' };

export interface Shot {
  sample: string;
  title: string;
  checks: string;
  /** File-safe name, e.g. early-phone-config. */
  name: string;
  label: string;
  w: number;
  h: number;
  tab?: string;
  dialog?: string;
  /** Path and query relative to the site root. */
  url: string;
  /** The page sets body[data-ready] once its frame is drawn (3D scenes load models first). */
  ready?: boolean;
}

/** The opening (script draft 4): God's room, scene 1, frozen at named moments (room.html?shot=). */
export const ROOM_SHOTS: readonly { id: string; label: string }[] = [
  { id: 'page', label: 'the web page' },
  { id: 'room', label: 'the room, first frame' },
  { id: 'mom', label: 'Mom in the doorway' },
  { id: 'deal', label: 'the deal' },
  { id: 'zoom', label: 'into the monitor' },
  { id: 'stomach', label: 'the stomach rumbles (scene 5)' },
  { id: 'hall', label: 'the hall (scene 6)' },
  { id: 'wrong-door', label: "a wrong door: Mom's room" },
  { id: 'void', label: 'a wrong door: the linen closet' },
  { id: 'bath', label: 'a wrong door: the bathroom' },
  { id: 'kitchen', label: 'the kitchen' },
  { id: 'sit', label: 'back at the desk (scene 7)' },
  { id: 'big-out', label: 'the first large universe: out of the screen' },
  { id: 'big-whoa', label: "the first large universe: God's line" },
  { id: 'big-mom', label: 'the first large universe: Mom from downstairs' },
  { id: 'big-yell', label: 'the first large universe: his answer' },
  { id: 'big-zoom', label: 'the first large universe: back into the monitor' },
];
/** The painted style of the same frozen moments (Riley, 3 Dec: a second look to compare with the pixel art). */
export const PAINT_SHOTS: readonly { id: string; label: string }[] = [
  { id: 'room', label: 'the room, first frame' },
  { id: 'look', label: 'God looks round at the door' },
  { id: 'mom', label: 'Mom in the doorway' },
  { id: 'hall', label: 'the hall (scene 6)' },
  { id: 'wrong-door', label: "a wrong door: Mom's room" },
  { id: 'bath', label: 'a wrong door: the bathroom' },
  { id: 'sit', label: 'back at the desk (scene 7)' },
];
const PAINT = {
  sample: 'opening-paint',
  title: "The opening, painted: the same frozen moments of God's room and house in the second style (?style=paint)",
  checks: 'Brushwork with flat colour fields; walls drawn in fine wavy lines over deep blue; rainbow cones under the lamps; a painted dusk with a red sun through the windows; the worlds behind the wrong doors and the nightstand curios stay photographic; the dialogue box is drawn in pixels.',
};

const ROOM = {
  sample: 'opening-room',
  title: "The opening: God's room and house (scenes 1, 5 to 7), and the room again for a new size",
  checks: '90s low-poly CG rendered down to dithered pixels; God reads plainly adult; Mom is an angel of wheels and eyes; the web page is a tame joke with no human figures; the dialogue box is drawn in pixels.',
};

/** The opening's 2D part (script draft 4): the field, the first universe and the garden, each built by playing (opening.html?sample=). */
export const OPENING_SHOTS: readonly { id: string; label: string }[] = OPENING_SAMPLES.map((s) => ({ id: s.id, label: s.label }));
const OPENING = {
  sample: 'opening-field',
  title: 'The opening: the field and the first universe (scenes 2 to 7)',
  checks:
    'Dim grain over slow clouds; loose structure is grey grain and flickers; generator specks are chrome; held structure is light blue with orange and crimson rings; the universe is a churning blob of saturated blocks in a dark disc that settles into bands as the garden grows; every word is drawn in pixels.',
};

export function allShots(filter: { only?: string | null; width?: string | null } = {}): Shot[] {
  const shots: Shot[] = [];
  for (const sample of SAMPLES) {
    if (filter.only && sample.id !== filter.only) continue;
    const open = sample.build().state.focus !== null;
    for (const size of WIDTHS) {
      if (filter.width && String(size.w) !== filter.width) continue;
      const tabs: (string | undefined)[] = [undefined];
      if (open) tabs.push('computer');
      if (size.id === 'phone') tabs.push(...(PHONE_TABS[sample.id] ?? []).filter((t) => !tabs.includes(t)));
      if (MACHINE_TABS.includes(sample.id)) tabs.push('machine');
      for (const tab of tabs) {
        const q = new URLSearchParams({ sample: sample.id, freeze: '1' });
        if (tab) q.set('tab', tab);
        shots.push({
          sample: sample.id,
          title: sample.title,
          checks: sample.checks,
          name: [sample.id, size.id, tab].filter(Boolean).join('-'),
          label: tab ? `${size.id} · computer${tab === 'computer' ? '' : `: ${tab}`}` : `${size.id} ${size.w}px`,
          w: size.w,
          h: size.h,
          tab,
          url: `computer.html?${q}`,
        });
      }
      if (BOOT_FRAMES.includes(sample.id)) {
        const q = new URLSearchParams({ sample: sample.id, freeze: '1', boot: '1' });
        shots.push({
          sample: sample.id,
          title: sample.title,
          checks: sample.checks,
          name: [sample.id, size.id, 'boot'].join('-'),
          label: `${size.id} · boot prompt`,
          w: size.w,
          h: size.h,
          url: `computer.html?${q}`,
        });
      }
      for (const dialog of DIALOGS[sample.id] ?? []) {
        const q = new URLSearchParams({ sample: sample.id, freeze: '1', dialog });
        shots.push({
          sample: sample.id,
          title: sample.title,
          checks: sample.checks,
          name: [sample.id, size.id, dialog].join('-'),
          label: `${size.id} · ${DIALOG_NAMES[dialog] ?? dialog}`,
          w: size.w,
          h: size.h,
          dialog,
          url: `computer.html?${q}`,
        });
      }
    }
  }
  if (!filter.only || filter.only === TOY.sample) {
    for (const size of WIDTHS) {
      if (filter.width && String(size.w) !== filter.width) continue;
      for (const f of TOY_FRAMES) {
        shots.push({
          ...TOY,
          name: `${TOY.sample}-${size.id}-${f.id}`,
          label: `${size.id} · ${f.label}`,
          w: size.w,
          h: size.h,
          url: `toy.html${f.query ? `?${f.query}` : ''}`,
        });
      }
    }
  }
  if (!filter.only || filter.only === ROOM.sample) {
    for (const size of WIDTHS) {
      if (filter.width && String(size.w) !== filter.width) continue;
      for (const f of ROOM_SHOTS) {
        shots.push({ ...ROOM, name: `${ROOM.sample}-${size.id}-${f.id}`, label: `${size.id} · ${f.label}`, w: size.w, h: size.h, url: `room.html?shot=${f.id}`, ready: true });
      }
    }
  }
  if (!filter.only || filter.only === PAINT.sample) {
    for (const size of WIDTHS) {
      if (filter.width && String(size.w) !== filter.width) continue;
      for (const f of PAINT_SHOTS) {
        shots.push({ ...PAINT, name: `${PAINT.sample}-${size.id}-${f.id}`, label: `${size.id} · ${f.label}`, w: size.w, h: size.h, url: `room.html?shot=${f.id}&style=paint`, ready: true });
      }
    }
  }
  if (!filter.only || filter.only === OPENING.sample) {
    for (const size of WIDTHS) {
      if (filter.width && String(size.w) !== filter.width) continue;
      for (const f of OPENING_SHOTS) {
        shots.push({
          ...OPENING,
          name: `${OPENING.sample}-${size.id}-${f.id}`,
          label: `${size.id} · ${f.label}`,
          w: size.w,
          h: size.h,
          url: `opening.html?sample=${f.id}&freeze=1`,
          ready: true,
        });
      }
    }
  }
  for (const sample of FIELD_SAMPLES) {
    if (filter.only && filter.only !== sample.id) continue;
    for (const size of WIDTHS) {
      if (filter.width && String(size.w) !== filter.width) continue;
      const frames = [{ id: '', query: '', label: `${size.w}px` }, ...(FIELD_EXTRA[sample.id] ?? [])];
      for (const f of frames) {
        shots.push({
          sample: sample.id,
          title: sample.title,
          checks: sample.checks,
          name: [sample.id, size.id, f.id].filter(Boolean).join('-'),
          label: `${size.id} · ${f.label}`,
          w: size.w,
          h: size.h,
          url: `field.html?sample=${sample.id}&freeze=1${f.query ? `&${f.query}` : ''}`,
        });
      }
    }
  }
  return shots;
}
