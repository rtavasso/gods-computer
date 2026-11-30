// The expert bot: a beam search over button presses on the deterministic
// physics. Offline only (it takes seconds): tools/build-tracks.ts runs it and
// stores the line it finds with the track. Every `every` ticks each line in
// the beam tries each button set; lines that fall are dropped, near-identical
// states keep only the best, and the best `beam` by progress (plus a little
// credit for speed, which turns into progress later) go on.
import { DEFAULT_RULES, GRAPPLE, JUMP, LEFT, RIGHT, SLIDE, speedOf, type Rules } from '../physics.sim.ts';
import { cloneRun, isOver, newRun, press, stepRun, type Run } from '../race.sim.ts';
import { ROUTE_SEED } from '../route.sim.ts';
import { compileTrack, type TrackData } from '../track.sim.ts';

export const EXPERT_ACTIONS = [RIGHT, RIGHT | JUMP, RIGHT | SLIDE, RIGHT | GRAPPLE, GRAPPLE, LEFT, LEFT | JUMP, 0, RIGHT | JUMP | GRAPPLE];
export const SAFE_ACTIONS = [RIGHT, RIGHT | JUMP, LEFT, LEFT | JUMP];

export interface SearchOptions {
  rules?: Rules;
  actions?: readonly number[];
  /** Ticks between decisions. */
  every?: number;
  beam?: number;
  /** Seconds of speed counted as progress when ranking. */
  speedWeight?: number;
  /** Metres of progress a tick in the air costs (the safe line only jumps when it must). */
  airCost?: number;
  /** Metres each change of buttons costs (breaks ties toward calmer lines). */
  changeCost?: number;
  /** Replace the track's guide (to aim at a secret). */
  guide?: [number, number][];
  /** Stop when this returns true for a line (instead of at the finish). */
  goal?: (r: Run) => boolean;
  maxSeconds?: number;
}

interface Hist {
  parent: Hist | null;
  tick: number;
  b: number;
}

interface Cand {
  run: Run;
  hist: Hist | null;
  score: number;
  cost: number;
}

export interface SearchResult {
  inputs: number[];
  time: number | null;
  reached: boolean;
  /** Where the best line in the beam was when the search stopped (for authoring). */
  furthest: { x: number; y: number; progress: number; seconds: number; inputs: number[] };
}

function inputsOf(h: Hist | null): number[] {
  const out: number[] = [];
  for (let n = h; n; n = n.parent) out.push(n.b, n.tick);
  return out.reverse();
}

export function search(data: TrackData, opts: SearchOptions = {}): SearchResult {
  const rules = opts.rules ?? DEFAULT_RULES;
  const actions = opts.actions ?? EXPERT_ACTIONS;
  const every = opts.every ?? 4;
  const width = opts.beam ?? 160;
  const sw = opts.speedWeight ?? 0.3;
  const track = compileTrack(opts.guide ? { ...data, guide: opts.guide } : data);
  const maxTicks = Math.round((opts.maxSeconds ?? 150) * 120);
  const airCost = opts.airCost ?? 0;
  const changeCost = opts.changeCost ?? 0.002;
  let beam: Cand[] = [{ run: newRun(track, 0, ROUTE_SEED, rules, 0), hist: null, score: 0, cost: 0 }];
  type Best = { time: number; hist: Hist | null; reached: boolean };
  let best = null as Best | null;
  let lead: Cand = beam[0]!;
  while (beam.length > 0 && beam[0]!.run.tick < maxTicks) {
    const next = new Map<string, Cand>();
    for (const n of beam) {
      for (const a of actions) {
        const r = cloneRun(n.run);
        const hist = r.held === a ? n.hist : { parent: n.hist, tick: r.tick, b: a };
        press(r, a);
        let dead = false;
        let reached = false;
        for (let k = 0; k < every && !isOver(r); k++) {
          const info = stepRun(r, track);
          if (info.fell) {
            dead = true;
            break;
          }
          if (opts.goal?.(r)) {
            reached = true;
            break;
          }
        }
        if (dead || r.dnf) continue;
        if (reached || r.finished !== null) {
          const t = reached ? r.tick / 120 : r.finished!;
          if (!best || t < best.time) best = { time: t, hist, reached };
          continue;
        }
        const ru = r.runner;
        const cost = n.cost + (hist !== n.hist ? changeCost : 0) + (ru.seg < 0 && ru.rope < 0 ? airCost * every : 0);
        const score = r.progress + sw * speedOf(ru) - cost;
        const key = `${Math.round(ru.x * 8)},${Math.round(ru.y * 8)},${Math.round(ru.vx * 2)},${Math.round(ru.vy * 2)},${ru.rope},${ru.seg >= 0 ? 1 : 0},${r.held & (JUMP | GRAPPLE)}`;
        const old = next.get(key);
        if (!old || old.score < score) next.set(key, { run: r, hist, score, cost });
      }
    }
    if (best) break;
    beam = [...next.values()].sort((a, b) => b.score - a.score).slice(0, width);
    if (beam[0] && beam[0].run.progress >= lead.run.progress) lead = beam[0];
  }
  const lr = lead.run;
  const furthest = { x: lr.runner.x, y: lr.runner.y, progress: lr.progress, seconds: lr.tick / 120, inputs: inputsOf(lead.hist) };
  const found = best as Best | null;
  if (!found) return { inputs: [], time: null, reached: false, furthest };
  return { inputs: inputsOf(found.hist), time: found.time, reached: found.reached, furthest };
}
