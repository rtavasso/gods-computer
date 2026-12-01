// The field: the game's home page (index.html, through src/home.ts; also
// field.html), structure against entropy (docs/brief.md, "Current design:
// structure against entropy"; D-046 to D-049).
//   index.html                           your field, kept on this device
//   index.html?sample=<id>               start from a sample (src/field/samples.ts)
//   index.html?sample=<id>&freeze=1      hold still (screenshots)
//     &tool=seed|weaver&at=<x>,<y>        …with that tool's ring at a cell
//     &upgrades=1                         …with the upgrades open
//     &card=<i> / &enter=<i>              …with universe i's card open, or inside it
//     &enter=<i>&tick=<t>                 …inside, with the board on show replayed to tick t
import { mount } from 'svelte';
import './field.css';
import Field from './Field.svelte';
import { BIG_STEP, OFFLINE_CAP, SIZE } from './numbers.ts';
import { fieldSampleById } from './samples.ts';
import { FIELD_KEY, loadField, saveField } from './save.ts';
import { advance, createField, type Field as FieldState, heldTotal, spendable, storedTotal } from './sim.ts';
import { fmt } from './format.ts';

const params = new URLSearchParams(location.search);
const sample = fieldSampleById(params.get('sample') ?? '');
const frozen = params.get('freeze') === '1';
const tool = params.get('tool');
const TOOLS = ['seed', 'weaver', 'loom', 'universe', 'large'] as const;
const index = (name: string) => {
  const v = params.get(name);
  return v !== null && /^\d+$/.test(v) ? Number(v) : null;
};
const at = (params.get('at') ?? '').split(',').map(Number);
const start = {
  tool: TOOLS.find((t) => t === tool),
  at: at.length === 2 && at.every((n) => Number.isInteger(n) && n >= 0 && n < SIZE) ? { x: at[0]!, y: at[1]! } : null,
  upgrades: params.get('upgrades') === '1',
  card: index('card'),
  inside: index('enter'),
  tick: index('tick'),
};

function saved(): { field: FieldState; at: number } | null {
  try {
    const raw = localStorage.getItem(FIELD_KEY);
    return raw ? loadField(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function away(seconds: number): string {
  if (seconds < 90) return `${Math.round(seconds)} seconds`;
  if (seconds < 90 * 60) return `${Math.round(seconds / 60)} minutes`;
  return `${(seconds / 3600).toFixed(1)} hours`;
}

let field: FieldState;
let note: string | null = null;
if (sample) {
  field = sample.build();
} else {
  const s = saved();
  field = s?.field ?? createField();
  if (s) {
    const gone = Math.max(0, (Date.now() - s.at) / 1000);
    const seconds = Math.min(gone, OFFLINE_CAP);
    const before = spendable(field);
    const heldBefore = heldTotal(field);
    advance(field, seconds, BIG_STEP);
    if (seconds >= 10) {
      const after = spendable(field);
      const change = after >= before ? `grew from ${fmt(before)} to ${fmt(after)}` : `faded from ${fmt(before)} to ${fmt(after)}`;
      const sheltered = storedTotal(field);
      const grown = heldTotal(field) - heldBefore;
      note =
        `You were away ${away(gone)}. The field ${change}${sheltered > 0 ? `, ${fmt(sheltered)} of it sheltered in universes` : ''}.` +
        (fmt(grown) !== '0' ? ` Universes running on their own grew by ${fmt(grown)}.` : '');
    }
  }
}

const app = mount(Field, {
  target: document.getElementById('field')!,
  props: {
    field,
    frozen,
    note,
    start,
    onsave: (f: FieldState) => {
      if (frozen || sample) return;
      try {
        localStorage.setItem(FIELD_KEY, JSON.stringify(saveField(f, Date.now())));
      } catch {
        // Private browsing: the field just isn't kept.
      }
    },
  },
});

(window as unknown as { __field: unknown }).__field = { app, field };
