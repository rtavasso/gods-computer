// The economy map as a debug page (economy.html): every node the economy
// declares (src/core/economy/defs.ts), what each reads and feeds, and every
// number worked out in a sample state with the terms that made it.
//   ?sample=<id>   work the numbers out in a gallery sample (default: a new game)
// docs/economy.md has the same map as a Mermaid picture.
import { format } from '../core/bignum.ts';
import { BACKGROUND_GATE, CONSTANT, CYCLES_PER_OUTPUT, GRANT, KNOWLEDGE, META_BUYS, OUTPUT_MULT, PART_BUYS, REFACTOR_AT, REQUIREMENT, STATS, UPGRADES, amountOf, notEnough } from '../core/economy/defs.ts';
import { economyGraph, checkGraph, toMermaid, type GraphNode } from '../core/economy/graph.ts';
import { explain, firstMissing, quote, type Purchasable, type Stat, type Term } from '../core/economy/kernel.ts';
import { exposeCheck, newGame, pipeFlow, refactorProblem, writeCheck, canReflect } from '../core/engine.ts';
import { UNIVERSES } from '../core/registry.ts';
import { SAMPLES, sampleById } from '../core/samples.ts';
import type { GameState } from '../core/state.ts';

const params = new URLSearchParams(location.search);
const sample = sampleById(params.get('sample') ?? '');
const state: GameState = sample?.build().state ?? newGame(1);

const style = document.createElement('style');
style.textContent = `
  :root { --bg:#121417; --panel:#1a1d21; --line:#2f343b; --text:#e9e6df; --dim:#a3a9b1; --faint:#8a919a; --cycles:#ffb547; --good:#7fd18b; --bad:#ff6b5e; --kw:#8fb8ff; --num:#f2c879; --mono: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; }
  body { margin:0; background:var(--bg); color:var(--text); font: 13px/1.45 var(--mono); }
  main { max-width: 1180px; margin: 0 auto; padding: 16px; }
  h1 { font-size: 17px; margin: 0 0 4px; }
  h2 { font-size: 14px; margin: 28px 0 8px; color: var(--cycles); border-bottom: 1px solid var(--line); padding-bottom: 4px; }
  h3 { font-size: 13px; margin: 16px 0 6px; color: var(--kw); }
  p { color: var(--dim); margin: 4px 0; }
  a { color: var(--kw); text-decoration: none; } a:hover { text-decoration: underline; }
  .keys { display:flex; flex-wrap:wrap; gap:6px; margin: 8px 0; }
  .key { border:1px solid var(--line); border-bottom-width:3px; border-radius:5px; padding:2px 8px; background:var(--panel); color:var(--text); }
  .key[aria-current="true"] { border-color: var(--cycles); color: var(--cycles); }
  .grid { display:grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:6px; padding:8px 10px; }
  .card:target { border-color: var(--cycles); }
  .card .id { color: var(--faint); font-size: 11px; }
  .card .about { color: var(--dim); margin: 4px 0; }
  .edges { font-size: 11px; color: var(--faint); }
  .edges b { color: var(--dim); font-weight: 600; }
  table { border-collapse: collapse; width: 100%; }
  td, th { border-bottom: 1px solid var(--line); padding: 3px 6px; text-align: left; vertical-align: top; }
  th { color: var(--faint); font-weight: 600; }
  .n { color: var(--num); white-space: nowrap; }
  .ok { color: var(--good); } .no { color: var(--bad); }
  .terms { color: var(--faint); font-size: 11px; }
  pre { background: var(--panel); border:1px solid var(--line); padding: 8px; overflow:auto; font-size: 11px; }
  .problems { color: var(--bad); }
`;
document.head.appendChild(style);

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const anchor = (id: string) => `n-${id.replace(/[^A-Za-z0-9]/g, '-')}`;
const num = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 1e4) / 1e4));
const OPS: Record<string, string> = { base: '', mul: '×', add: '+', max: 'at least', min: 'at most', ceil: 'round up', floor: 'round down' };

function termsText(terms: Term[]): string {
  return terms.map((t) => (t.op === 'ceil' || t.op === 'floor' ? OPS[t.op] : `${OPS[t.op]} ${num(t.value)} ${t.label}`.trim())).join(' ');
}

const g = economyGraph();
const byId = new Map(g.nodes.map((n) => [n.id, n]));
const link = (id: string) => `<a href="#${anchor(id)}">${esc(byId.get(id)?.label ?? id)}</a>`;

function nodeCard(n: GraphNode): string {
  const ins = g.edges.filter((e) => e.to === n.id);
  const outs = g.edges.filter((e) => e.from === n.id);
  const list = (label: string, items: string[]) => (items.length ? `<div class="edges"><b>${label}</b> ${items.join(', ')}</div>` : '');
  return `<div class="card" id="${anchor(n.id)}">
    <div>${esc(n.label)}</div><div class="id">${esc(n.kind)} · ${esc(n.id)}</div>
    <div class="about">${esc(n.about)}</div>
    ${list('paid with', ins.filter((e) => e.kind === 'pays').map((e) => link(e.from)))}
    ${list('opened by', ins.filter((e) => e.kind === 'opens').map((e) => link(e.from)))}
    ${list('reads', ins.filter((e) => e.kind === 'reads').map((e) => link(e.from)))}
    ${list('takes', ins.filter((e) => e.kind === 'takes').map((e) => link(e.from)))}
    ${list('made by', ins.filter((e) => e.kind === 'makes').map((e) => link(e.from)))}
    ${list('makes', outs.filter((e) => e.kind === 'makes').map((e) => link(e.to)))}
    ${list('feeds', outs.filter((e) => e.kind !== 'makes').map((e) => `${link(e.to)} <span>(${e.kind})</span>`))}
  </div>`;
}

const GROUPS: [string, (n: GraphNode) => boolean][] = [
  ['Currencies and scores', (n) => n.kind === 'currency' || n.kind === 'score'],
  ['Flows: generators, converters, the reset', (n) => n.kind === 'generator' || n.kind === 'converter' || n.kind === 'reset'],
  ['Stats', (n) => n.kind === 'stat'],
  ['Computer upgrades and installs', (n) => n.group === 'upgrades'],
  ['The machine: generator tiers', (n) => n.group === 'machine'],
  ['Parts', (n) => n.group === 'parts'],
  ['God’s constants', (n) => n.group === 'meta'],
  ['Each game', (n) => n.group === 'constants' || n.kind === 'source'],
  ['Gates', (n) => n.kind === 'gate'],
  ['Systems: milestones, records, events, effects, pools, automators', (n) => ['milestone', 'record', 'event', 'effect', 'pool', 'automator'].includes(n.kind)],
];

// ---------------------------------------------------------------- numbers in this state

function statRows(): string {
  const rows: string[] = [];
  const row = <A>(st: Stat<A>, a: A, who = '') => {
    const terms = explain(st, state, a);
    rows.push(`<tr><td>${link(st.id)}${who ? ` <span class="id">${esc(who)}</span>` : ''}</td><td class="n">${num(terms.at(-1)!.result)}</td><td class="terms">${esc(termsText(terms))}</td></tr>`);
  };
  const written = UNIVERSES.filter((sim) => state.universes[sim.id]?.unlocked);
  for (const st of STATS) {
    if (st === CYCLES_PER_OUTPUT) for (const sim of written) row(CYCLES_PER_OUTPUT, { sim }, sim.name);
    else if (st === OUTPUT_MULT || st === KNOWLEDGE) for (const sim of written) row(st as Stat<{ slot: (typeof state.universes)[string] }>, { slot: state.universes[sim.id]! }, sim.name);
    else if (st === REFACTOR_AT) for (const sim of written) row(REFACTOR_AT, { sim, slot: state.universes[sim.id]! }, sim.name);
    else if (st === REQUIREMENT) for (const sim of UNIVERSES) row(REQUIREMENT, { sim, slot: state.universes[sim.id]?.unlocked ? state.universes[sim.id] : undefined }, sim.name);
    else if (st === GRANT) for (const p of state.pipes) row(GRANT, { flow: pipeFlow(state, p) }, `${p.from} | ${p.to}`);
    else row(st as Stat<undefined>, undefined);
  }
  return `<table><tr><th>Stat</th><th>Now</th><th>Made of</th></tr>${rows.join('')}</table>`;
}

function buyRow<A>(p: Purchasable<A>, a: A, who = ''): string {
  const q = quote(p, state, a, (c) => amountOf(state, c), notEnough);
  const level = p.level(state, a);
  const what = q.ok ? `<span class="ok">can buy</span> for ${q.paid.map((x) => `${format(x.amount)} ${x.currency.replace(/^currency:/, '')}`).join(' + ')}` : `<span class="no">${esc(q.reason)}</span>`;
  return `<tr><td>${link(p.id)}${who ? ` <span class="id">${esc(who)}</span>` : ''}</td><td class="n">${level}/${p.maxLevel(a)}</td><td>${what}</td></tr>`;
}

function buyRows(): string {
  const rows = [...UPGRADES.values(), ...PART_BUYS.values(), ...META_BUYS.values()].map((p) => buyRow(p, undefined));
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot?.unlocked) continue;
    for (const def of sim.constants) rows.push(buyRow(CONSTANT, { sim, slot, def }, `${sim.name} ${def.name}`));
  }
  return `<table><tr><th>Purchasable</th><th>Level</th><th>Now</th></tr>${rows.join('')}</table>`;
}

function gateRows(): string {
  const rows: string[] = [];
  const row = (id: string, who: string, missing: string | null) => rows.push(`<tr><td>${link(id)} <span class="id">${esc(who)}</span></td><td>${missing === null ? '<span class="ok">open</span>' : `<span class="no">${esc(missing)}</span>`}</td></tr>`);
  for (const sim of UNIVERSES) {
    row('gate:write', sim.name, writeCheck(state, sim.id).missing);
    if (!state.universes[sim.id]?.unlocked) continue;
    row('gate:expose', sim.name, exposeCheck(state, sim.id).missing);
    row('gate:refactor', sim.name, refactorProblem(state, sim.id));
    row('gate:background', sim.name, firstMissing(BACKGROUND_GATE.requires, state, { sim, slot: state.universes[sim.id]! }));
  }
  row('gate:reflect', 'God', canReflect(state) ? null : 'needs more complexity');
  return `<table><tr><th>Gate</th><th>Now</th></tr>${rows.join('')}</table>`;
}

const problems = checkGraph(g);
const samples = SAMPLES.filter((x) => !x.universe);
document.getElementById('economy')!.innerHTML = `<main>
  <h1>God's Computer · the economy map (${esc(__BUILD__)})</h1>
  <p>Drawn from <code>src/core/economy/defs.ts</code>: the same declarations the engine runs. ${g.nodes.length} nodes, ${g.edges.length} edges. The picture is in <code>docs/economy.md</code>.</p>
  ${problems.length ? `<p class="problems">Problems: ${problems.map(esc).join('; ')}</p>` : '<p class="ok">The map checks out: every read declared, every currency made and spent, no unlock deadlock.</p>'}
  <h2>Numbers in ${esc(sample?.title ?? 'a new game')}</h2>
  <div class="keys"><a class="key" href="?" aria-current="${!sample}">a new game</a>${samples.map((x) => `<a class="key" href="?sample=${encodeURIComponent(x.id)}" aria-current="${sample?.id === x.id}">${esc(x.id)}</a>`).join('')}</div>
  <h3>Stats</h3>${statRows()}
  <h3>Purchasables</h3>${buyRows()}
  <h3>Gates</h3>${gateRows()}
  <h2>The map</h2>
  ${GROUPS.map(([title, has]) => `<h3>${esc(title)}</h3><div class="grid">${g.nodes.filter(has).map(nodeCard).join('')}</div>`).join('')}
  <h2>Mermaid</h2>
  <pre>${esc(toMermaid(g))}</pre>
</main>`;
