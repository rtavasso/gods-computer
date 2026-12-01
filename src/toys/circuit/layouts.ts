// Boards drawn as text, one character a cell, so tests and examples read like
// the board itself. IN is left of row 2, OUT right of row 5 (IN_ROW, OUT_ROW).
//   .  empty
//   - |  wire, straight          └ ┌ ┐ ┘  wire, round a corner
//   ┬ ┤ ┴ ├  splitter (the side with no leg is the one the T points away from)
//   R r  resistor (across, down)   C c  capacitor   Z z  clamp
import { type Board, COLS, emptyBoard, type Kind, type Part, ROWS } from './sim.ts';

const CODES: Record<string, Part> = {
  '-': { kind: 'wire', turn: 0 },
  '|': { kind: 'wire', turn: 1 },
  '└': { kind: 'wire', turn: 2 },
  '┌': { kind: 'wire', turn: 3 },
  '┐': { kind: 'wire', turn: 4 },
  '┘': { kind: 'wire', turn: 5 },
  '┬': { kind: 'splitter', turn: 0 },
  '┤': { kind: 'splitter', turn: 1 },
  '┴': { kind: 'splitter', turn: 2 },
  '├': { kind: 'splitter', turn: 3 },
  R: { kind: 'resistor', turn: 0 },
  r: { kind: 'resistor', turn: 1 },
  C: { kind: 'capacitor', turn: 0 },
  c: { kind: 'capacitor', turn: 1 },
  Z: { kind: 'clamp', turn: 0 },
  z: { kind: 'clamp', turn: 1 },
};

export function parseBoard(rows: readonly string[]): (Part | null)[] {
  if (rows.length !== ROWS) throw new Error(`a board has ${ROWS} rows, not ${rows.length}`);
  const board = emptyBoard();
  rows.forEach((row, y) => {
    const cells = [...row];
    if (cells.length !== COLS) throw new Error(`row ${y + 1} has ${cells.length} cells, not ${COLS}`);
    cells.forEach((ch, x) => {
      if (ch === '.') return;
      const part = CODES[ch];
      if (!part) throw new Error(`unknown part "${ch}" at row ${y + 1}`);
      board[y * COLS + x] = { ...part };
    });
  });
  return board;
}

export function drawBoard(board: Board): string[] {
  const back = new Map<string, string>();
  for (const [ch, p] of Object.entries(CODES)) back.set(`${p.kind}:${p.turn}`, ch);
  const rows: string[] = [];
  for (let y = 0; y < ROWS; y++) {
    let row = '';
    for (let x = 0; x < COLS; x++) {
      const p = board[y * COLS + x];
      row += p ? (back.get(`${p.kind}:${p.turn}`) ?? '?') : '.';
    }
    rows.push(row);
  }
  return rows;
}

export interface Example {
  id: string;
  name: string;
  /** What to watch for. */
  note: string;
  rows: readonly string[];
}

export const EXAMPLES: readonly Example[] = [
  {
    id: 'bare',
    name: 'Bare wire',
    note: 'Carries the signal, then the surge burns the first wire.',
    rows: ['......', '-----┐', '.....|', '.....|', '.....└', '......'],
  },
  {
    id: 'clamped',
    name: 'Resistor and clamp',
    note: 'The resistor halves the surge and the clamp grounds the rest.',
    rows: ['......', 'RZ┐...', '..|...', '..|...', '..└---', '......'],
  },
  {
    id: 'split',
    name: 'Split and rejoin',
    note: 'Two clamped branches of the same length meet again in step.',
    rows: ['......', '┬Z┐...', 'z.|...', '|.|...', '└-┴---', '......'],
  },
  {
    id: 'reservoir',
    name: 'Reservoir',
    note: 'A capacitor soaks up the halved surge and lets it out slowly.',
    rows: ['......', 'RC┐...', '..|...', '..|...', '..└---', '......'],
  },
];

export const exampleById = (id: string): Example | undefined => EXAMPLES.find((e) => e.id === id);

export const KIND_KEYS: Readonly<Record<Kind, string>> = { wire: '1', splitter: '2', resistor: '3', capacitor: '4', clamp: '5' };
