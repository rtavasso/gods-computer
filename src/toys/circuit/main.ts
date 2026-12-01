// The circuit toy on its own page (toy.html): the first test of universe one,
// with no God's Computer around it (docs/brief.md, "Universe one").
//   toy.html                     your board, kept on this device
//   toy.html?example=<id>        start from an example (bare, clamped, split, reservoir)
//   toy.html?example=<id>&t=<n>  run to tick n and hold still (screenshots)
import { mount } from 'svelte';
import './toy.css';
import { drawBoard, exampleById, parseBoard } from './layouts.ts';
import { emptyBoard, type Part } from './sim.ts';
import Toy from './Toy.svelte';

const KEY = 'gods-computer.circuit-toy';
const params = new URLSearchParams(location.search);
const example = exampleById(params.get('example') ?? '');
const t = params.get('t');
const frozenAt = t !== null && Number.isFinite(Number(t)) ? Math.max(0, Math.floor(Number(t))) : null;

function saved(): (Part | null)[] | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseBoard(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

const board = example ? parseBoard(example.rows) : (saved() ?? emptyBoard());
const toy = mount(Toy, {
  target: document.getElementById('toy')!,
  props: {
    board,
    frozenAt,
    onchange: (b: (Part | null)[]) => {
      if (frozenAt !== null) return;
      try {
        localStorage.setItem(KEY, JSON.stringify(drawBoard(b)));
      } catch {
        // Private browsing: the board just isn't kept.
      }
    },
  },
});

(window as unknown as { __toy: unknown }).__toy = toy;
