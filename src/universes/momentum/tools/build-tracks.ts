// Writes tracks/data.ts: the six tracks' geometry from tools/tracks.ts plus
// the lines the bots follow, found by the expert search (tools/expert.ts).
//
//   node --experimental-strip-types src/universes/momentum/tools/build-tracks.ts
//
// Each track's searches run in a child process (four at a time); a big beam
// takes about a minute a track. The game never runs the search: it loads the
// recorded inputs and replays them.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_RULES, RIGHT } from '../physics.sim.ts';
import { isOver, newRun, press, stepRun } from '../race.sim.ts';
import { ROUTE_SEED } from '../route.sim.ts';
import { compileTrack, secretLedge, type TrackData } from '../track.sim.ts';
import { SAFE_ACTIONS, search } from './expert.ts';
import { allTracks } from './tracks.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'tracks', 'data.ts');

/** Search settings, chosen on Bubble Sort (beam 120: 33.4 s, 400: 30.1 s, 1600: 28.8 s). */
const EXPERT = { beam: 1600, every: 3, speedWeight: 0.4 };
const SAFE = { beam: 160, every: 4, speedWeight: 0.3, actions: SAFE_ACTIONS, airCost: 0.03 };
/** The secret: search until the runner is this far onto the skyway, then run it. */
const SECRET = { beam: 400, maxSeconds: 40, onto: 5 };

/** The secret's guide: the normal guide, but along the ledge where it overhangs. */
function secretGuide(data: TrackData): [number, number][] {
  const s = data.secret!;
  const { x0, x1 } = secretLedge(data);
  const before = data.guide.filter(([x]) => x < x0 - 2);
  const after = data.guide.filter(([x]) => x > x1 + 1);
  const along: [number, number][] = [];
  for (let x = x0; x <= x1; x += 1.5) along.push([Math.round(x * 100) / 100, Math.round((s.y + 1) * 100) / 100]);
  return [...before, ...along, ...after];
}

function routesFor(data: TrackData): NonNullable<TrackData['routes']> & { times: Record<string, number | null> } {
  const expert = search(data, EXPERT);
  const safe = search(data, SAFE);
  const routes: NonNullable<TrackData['routes']> & { times: Record<string, number | null> } = {
    expert: expert.inputs,
    safe: safe.inputs,
    times: { expert: expert.time, safe: safe.time },
  };
  if (data.secret) {
    // The secret's line ends once the runner is across the skyway.
    const ledge = secretLedge(data);
    const rules = { ...DEFAULT_RULES, gravity: data.secret.gravity };
    const guide = secretGuide(data);
    const onLedge = (r: { runner: { seg: number; x: number; y: number } }, x: number) => r.runner.seg >= 0 && Math.abs(r.runner.y - (ledge.y + 0.4)) < 0.05 && r.runner.x >= x;
    // The search finds the way up; along the skyway it would rank the faster
    // course below higher, so from there the line just runs across.
    const up = search(data, { ...EXPERT, beam: SECRET.beam, maxSeconds: SECRET.maxSeconds, rules, guide, goal: (r) => onLedge(r, ledge.x0 + SECRET.onto) });
    if (!up.reached) throw new Error(`${data.id}: the secret search found no way onto the skyway`);
    const track = compileTrack({ ...data, guide });
    const r = newRun(track, 0, ROUTE_SEED, rules, 0);
    const inputs = [...up.inputs];
    let j = 0;
    while (!isOver(r) && !onLedge(r, ledge.x0 + SECRET.onto)) {
      while (j < inputs.length && inputs[j]! <= r.tick) {
        press(r, inputs[j + 1]!);
        j += 2;
      }
      stepRun(r, track);
    }
    if (r.held !== RIGHT) inputs.push(r.tick, RIGHT);
    press(r, RIGHT);
    while (!isOver(r) && !onLedge(r, ledge.x1 - 3)) stepRun(r, track);
    if (!onLedge(r, ledge.x1 - 3)) throw new Error(`${data.id}: the secret line falls off the skyway`);
    routes.secret = inputs;
    routes.times.secret = r.tick / 120;
  }
  return routes;
}

async function main(): Promise<void> {
  const one = process.argv.indexOf('--one');
  if (one >= 0) {
    const id = process.argv[one + 1];
    const data = allTracks().find((t) => t.id === id)!;
    // Cached by the track and the physics source, so an unchanged track isn't searched again.
    const physics = ['physics.sim.ts', 'race.sim.ts', 'track.sim.ts'].map((f) => readFileSync(join(here, '..', f), 'utf8')).join('');
    const key = createHash('sha256').update(JSON.stringify([data, physics, EXPERT, SAFE, data.secret ? SECRET : null])).digest('hex').slice(0, 16);
    const dir = join(tmpdir(), 'momentum-routes');
    const file = join(dir, `${id}-${key}.json`);
    if (existsSync(file)) {
      process.stdout.write(readFileSync(file, 'utf8'));
      return;
    }
    const text = JSON.stringify(routesFor(data));
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, text);
    process.stdout.write(text);
    return;
  }
  const tracks = allTracks();
  const results: (ReturnType<typeof routesFor> | null)[] = tracks.map(() => null);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tracks.length) {
      const i = next++;
      const t0 = Date.now();
      const text = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', fileURLToPath(import.meta.url), '--one', tracks[i]!.id], {
          stdio: ['ignore', 'pipe', 'inherit'],
        });
        let buf = '';
        child.stdout.on('data', (d) => (buf += d));
        child.on('exit', (code) => (code === 0 ? resolve(buf) : reject(new Error(`${tracks[i]!.id} failed`))));
      });
      results[i] = JSON.parse(text);
      const r = results[i]!;
      console.log(`${tracks[i]!.id}: expert ${r.times.expert}, safe ${r.times.safe}${r.secret ? `, secret ${r.times.secret}` : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const full = tracks.map((t, i) => {
    const { expert, safe, secret } = results[i]!;
    const routes = { expert, safe, ...(secret ? { secret } : {}) };
    if (routes.expert.length === 0 || routes.safe.length === 0) throw new Error(`${t.id}: a line did not finish`);
    return { ...t, routes };
  });
  const body = [
    '// Generated by tools/build-tracks.ts from tools/tracks.ts. Do not edit by hand.',
    "import type { TrackData } from '../track.sim.ts';",
    '',
    'export const TRACKS: TrackData[] = [',
    ...full.map((t) => `  ${JSON.stringify(t)},`),
    '];',
    '',
  ].join('\n');
  writeFileSync(out, body);
  console.log(`wrote ${out}`);
}

void main();
