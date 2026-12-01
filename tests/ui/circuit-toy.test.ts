// @vitest-environment happy-dom
// The circuit toy's page: building on the board's buttons, the tray, the
// examples, and a frozen frame's result. The canvas art isn't drawn here
// (happy-dom has no 2D context); CI screenshots cover the look.
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { drawBoard, exampleById, parseBoard } from '../../src/toys/circuit/layouts.ts';
import { emptyBoard, FORECAST, type Part } from '../../src/toys/circuit/sim.ts';
import Toy from '../../src/toys/circuit/Toy.svelte';

let toy: ReturnType<typeof mount> | null = null;
let changes: (Part | null)[][] = [];

function setup(board: (Part | null)[] = emptyBoard(), frozenAt: number | null = null) {
  document.body.innerHTML = '<div id="toy"></div>';
  changes = [];
  toy = mount(Toy, { target: document.getElementById('toy')!, props: { board, frozenAt, onchange: (b: (Part | null)[]) => changes.push(b) } });
  flushSync();
}

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement;
const click = (id: string) => {
  q(id).click();
  flushSync();
};

afterEach(() => {
  if (toy) unmount(toy);
  toy = null;
});

describe('the circuit toy page', () => {
  it('has a button for every cell, named for the board', () => {
    setup();
    expect(document.querySelectorAll('button.cell')).toHaveLength(36);
    expect(q('cell-A1').getAttribute('aria-label')).toBe('A1: empty');
    expect(q('status').textContent).toContain('READY');
  });

  it('places the chosen part, turns it on a second tap, and removes it', () => {
    setup();
    click('tool-resistor');
    expect(q('tool-resistor').getAttribute('aria-pressed')).toBe('true');
    click('cell-B2');
    expect(q('cell-B2').getAttribute('aria-label')).toBe('B2: resistor, across');
    click('cell-B2');
    expect(q('cell-B2').getAttribute('aria-label')).toBe('B2: resistor, down');
    expect(drawBoard(changes.at(-1)!)[1]).toBe('.r....');
    click('tool-remove');
    click('cell-B2');
    expect(q('cell-B2').getAttribute('aria-label')).toBe('B2: empty');
    expect(q('status').textContent).toContain('Pick a part');
  });

  it('keys 1 to 5 pick parts and X picks remove', () => {
    setup();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '4' }));
    flushSync();
    expect(q('tool-capacitor').getAttribute('aria-pressed')).toBe('true');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
    flushSync();
    expect(q('tool-remove').getAttribute('aria-pressed')).toBe('true');
  });

  it('an example loads onto the board, and CLEAR empties it', () => {
    setup();
    click('example-split');
    expect(drawBoard(changes.at(-1)!)).toEqual(exampleById('split')!.rows);
    expect(q('cell-A2').getAttribute('aria-label')).toBe('A2: splitter, legs ESW');
    click('clear');
    expect(changes.at(-1)!.every((p) => p === null)).toBe(true);
  });

  it('RUN locks the board until the run stops', () => {
    setup(parseBoard(exampleById('clamped')!.rows));
    click('run');
    expect(q('status').textContent).toContain('RUNNING');
    expect(q('cell-A2').disabled).toBe(true);
    click('stop');
    expect(q('cell-A2').disabled).toBe(false);
  });

  it('a frozen frame past the end shows how the board did', () => {
    setup(parseBoard(exampleById('bare')!.rows), FORECAST.length);
    expect(q('result').textContent).toBe('BLEW');
    expect(q('status').textContent).toContain('wire at A2');
    expect(q('cell-A2').getAttribute('aria-label')).toBe('A2: wire, across, blown');
  });

  it('a frozen frame mid-run shows the tick', () => {
    setup(parseBoard(exampleById('split')!.rows), 20);
    expect(q('status').textContent).toContain('tick 20 of');
  });
});
