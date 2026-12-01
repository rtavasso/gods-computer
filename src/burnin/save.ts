// Burn-In's save, read back from the field's: anything malformed means a fresh
// run, never a broken one.
import { type Chip, COLS, KINDS, type Part, PARTS, ROWS, type Side } from '../toys/circuit/sim.ts';
import { type BurnIn, DRAFTED, FUSES, type MilestoneId, type Phase, ROUNDS } from './run.ts';

const MILESTONES: readonly MilestoneId[] = ['held', 'chip', 'round5', 'nested', 'clean', 'final'];
const PHASES: readonly Phase[] = ['draft', 'build', 'over', 'done'];

const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const isNum = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

function chipOf(raw: unknown): Chip | null {
  const c = obj(raw);
  if (!c) return null;
  const { id, pinIn, pinOut, delay, gain, cap, tolerance, parts, depth } = c;
  if (!isInt(id, 1, 1e6) || !isInt(pinIn, 0, 3) || !isInt(pinOut, 0, 3) || pinIn === pinOut) return null;
  if (!isInt(delay, 1, 999) || !isNum(gain, 0, 1) || !isNum(cap, 0, 1000) || !isInt(tolerance, 0, 1000)) return null;
  if (!isInt(parts, 0, 999) || !isInt(depth, 1, 64)) return null;
  return { id, pinIn: pinIn as Side, pinOut: pinOut as Side, delay, gain, cap, tolerance, parts, depth };
}

function partOf(raw: unknown): Part | null | undefined {
  if (raw === null) return null;
  const p = obj(raw);
  if (!p) return undefined;
  if (p.kind === 'chip') {
    const chip = chipOf(p.chip);
    return chip && isInt(p.turn, 0, 3) ? { kind: 'chip', turn: p.turn, chip } : undefined;
  }
  const kind = KINDS.find((k) => k === p.kind);
  if (!kind || !isInt(p.turn, 0, PARTS[kind].turns - 1)) return undefined;
  return { kind, turn: p.turn };
}

/** A Burn-In save read back, or null to start fresh. */
export function loadBurnIn(raw: unknown): BurnIn | null {
  const s = obj(raw);
  if (!s) return null;
  const { seed, round, phase, fuses, nextChip, runs, best } = s;
  if (!isInt(seed, 0, 2 ** 32 - 1) || !isInt(round, 0, ROUNDS) || !PHASES.includes(phase as Phase)) return null;
  if (!isInt(fuses, 0, FUSES) || !isInt(nextChip, 1, 1e6) || !isInt(runs, 1, 1e6) || !isInt(best, 0, ROUNDS)) return null;
  if ((phase === 'done') !== (round === ROUNDS)) return null;
  if ((phase === 'over') !== (fuses === 0)) return null;
  const st = obj(s.stock);
  if (!st || !DRAFTED.every((k) => isInt(st[k], 0, 99))) return null;
  const stock = Object.fromEntries(DRAFTED.map((k) => [k, st[k] as number])) as BurnIn['stock'];
  if (!Array.isArray(s.chips) || s.chips.length > 64) return null;
  const chips: Chip[] = [];
  for (const c of s.chips) {
    const chip = chipOf(c);
    if (!chip) return null;
    chips.push(chip);
  }
  if (!Array.isArray(s.board) || s.board.length !== COLS * ROWS) return null;
  const board: (Part | null)[] = [];
  for (const cell of s.board) {
    const p = partOf(cell);
    if (p === undefined) return null;
    board.push(p);
  }
  // Every chip is in one place: in hand or on the board, once.
  const ids = [...chips.map((c) => c.id), ...board.flatMap((p) => (p?.kind === 'chip' ? [p.chip.id] : []))];
  if (new Set(ids).size !== ids.length || ids.some((id) => id >= nextChip)) return null;
  const earned = Array.isArray(s.earned) ? [...new Set(s.earned.filter((m): m is MilestoneId => MILESTONES.includes(m as MilestoneId)))] : [];
  return { seed, round, phase: phase as Phase, stock, chips, fuses, board, nextChip, runs, best, earned };
}
