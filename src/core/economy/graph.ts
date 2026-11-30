// The economy map, drawn from the declarations in defs.ts: every node and
// every edge between them, the checks that keep the map sound, and a Mermaid
// copy for docs/economy.md (regenerate with `npm run economy`; a unit test
// fails when the file is out of date).
import { AUTOMATORS } from '../engine/systems.ts';
import { CONSTANT, CURRENCIES, CYCLES, EFFECTS, EVENTS, FLOWS, GATE_SPENDS, GATES, MATERIAL, MILESTONE_NODES, POOLS, PURCHASABLES, RECORDS, REFLECTION_MILESTONES, SCORES, SOURCES, STATS } from './defs.ts';
import { costReads, gateReads, statReads, type NodeId, type NodeKind } from './kernel.ts';

export interface GraphNode {
  id: NodeId;
  kind: NodeKind;
  label: string;
  about: string;
  /** For purchasables, the store they live in. */
  group?: string;
}

/**
 * reads: the value at `to` is worked out from `from`.
 * opens: `from` must hold before `to` shows or can be done.
 * pays:  `to` is bought with the currency `from`.
 * takes: the flow `to` consumes `from`.
 * makes: the flow `from` produces `to`.
 */
export type EdgeKind = 'reads' | 'opens' | 'pays' | 'takes' | 'makes';

export interface GraphEdge {
  from: NodeId;
  to: NodeId;
  kind: EdgeKind;
}

export interface EconomyGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** A per-game currency (one game's material) is drawn as the currency itself. */
function canonical(id: NodeId): NodeId {
  return id.startsWith(`${MATERIAL}:`) ? MATERIAL : id;
}

export function economyGraph(): EconomyGraph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const edge = (from: NodeId, to: NodeId, kind: EdgeKind) => {
    const e = { from: canonical(from), to: canonical(to), kind };
    const key = `${e.from}|${e.to}|${e.kind}`;
    if (e.from === e.to || seen.has(key)) return;
    seen.add(key);
    edges.push(e);
  };

  for (const n of [...CURRENCIES, ...SCORES, ...SOURCES, ...MILESTONE_NODES]) {
    nodes.push({ id: n.id, kind: n.kind, label: n.label, about: n.about });
    for (const r of n.reads ?? []) edge(r, n.id, 'reads');
  }
  for (const st of STATS) {
    nodes.push({ id: st.id, kind: 'stat', label: st.label, about: st.about });
    for (const r of statReads(st)) edge(r, st.id, 'reads');
  }
  for (const p of PURCHASABLES) {
    nodes.push({ id: p.id, kind: 'purchasable', label: p.label, about: `Bought with ${p.costs.map((c) => c.currency.replace(/^currency:/, '').replace(/:.*/, '')).join(' and ')}.`, group: p.store });
    for (const r of [...p.shows, ...p.gates, ...p.caps].flatMap((q) => q.reads)) edge(r, p.id, 'opens');
    for (const c of p.costs) {
      edge(c.currency, p.id, 'pays');
      for (const r of costReads(c)) edge(r, p.id, 'reads');
    }
  }
  for (const g of GATES) {
    nodes.push({ id: g.id, kind: 'gate', label: g.label, about: g.requires.map((r) => r.label).join('; ') });
    for (const r of gateReads(g)) edge(r, g.id, 'opens');
    for (const c of GATE_SPENDS[g.id] ?? []) edge(c, g.id, 'pays');
  }
  for (const f of FLOWS) {
    nodes.push({ id: f.id, kind: f.kind, label: f.label, about: f.about });
    for (const t of f.takes) edge(t, f.id, 'takes');
    for (const m of f.makes) edge(f.id, m, 'makes');
    for (const r of f.reads) edge(r, f.id, 'reads');
  }
  // Milestones a reset reaches: each reads the reset, and the reset reads what it adds to keep.
  for (const m of REFLECTION_MILESTONES) {
    nodes.push({ id: m.id, kind: 'milestone', label: m.label, about: m.about });
    for (const r of m.reads) edge(r, m.id, 'reads');
    for (const k of m.keeps ?? []) edge(m.id, k.reset, 'reads');
  }
  for (const e of EFFECTS) nodes.push({ id: e.id, kind: 'effect', label: e.label, about: e.about });
  for (const ev of EVENTS) {
    nodes.push({ id: ev.id, kind: 'event', label: ev.label, about: ev.about });
    for (const r of ev.shows.flatMap((q) => q.reads)) edge(r, ev.id, 'opens');
    for (const w of ev.rewards) edge(ev.id, w.kind === 'effect' ? w.effect.id : w.kind === 'burst' ? CYCLES : CONSTANT.id, 'makes');
  }
  for (const r of RECORDS) {
    nodes.push({ id: r.id, kind: 'record', label: r.label, about: `${r.about}${r.clearedBy ? '' : ' Nothing clears it.'}` });
    edge(r.of.id, r.id, 'reads');
    if (r.clearedBy) edge(r.clearedBy, r.id, 'reads');
  }
  for (const p of POOLS) {
    nodes.push({ id: p.id, kind: 'pool', label: p.label, about: p.about });
    edge(p.size.id, p.id, 'reads');
    edge(p.id, 'gen:games', 'reads');
  }
  for (const a of AUTOMATORS) {
    nodes.push({ id: a.id, kind: 'automator', label: a.label, about: a.about });
    for (const r of a.shows.flatMap((q) => q.reads)) edge(r, a.id, 'opens');
    for (const r of a.reads) edge(r, a.id, 'reads');
  }
  return { nodes, edges };
}

// ---------------------------------------------------------------- checks

/**
 * What's wrong with the map, if anything:
 *  - every edge joins two declared nodes (no read of something undeclared);
 *  - no two nodes share an id;
 *  - every currency is made by something and spent or taken by something;
 *  - every node is joined to the rest;
 *  - nothing waits, through what opens it, on itself (no unlock deadlock).
 */
export function checkGraph(g: EconomyGraph = economyGraph()): string[] {
  const problems: string[] = [];
  const ids = new Map<string, number>();
  for (const n of g.nodes) ids.set(n.id, (ids.get(n.id) ?? 0) + 1);
  for (const [id, count] of ids) if (count > 1) problems.push(`${id} is declared ${count} times`);
  for (const e of g.edges) {
    if (!ids.has(e.from)) problems.push(`${e.to} ${e.kind === 'pays' ? 'is paid for with' : 'reads'} ${e.from}, which isn't declared`);
    if (!ids.has(e.to)) problems.push(`${e.from} ${e.kind} ${e.to}, which isn't declared`);
  }
  for (const n of g.nodes.filter((n) => n.kind === 'currency')) {
    if (!g.edges.some((e) => e.to === n.id && e.kind === 'makes')) problems.push(`nothing makes ${n.label}`);
    if (!g.edges.some((e) => e.from === n.id && (e.kind === 'pays' || e.kind === 'takes'))) problems.push(`nothing spends ${n.label}`);
  }
  for (const n of g.nodes) if (!g.edges.some((e) => e.from === n.id || e.to === n.id)) problems.push(`${n.id} is joined to nothing`);
  const cycle = opensCycle(g);
  if (cycle) problems.push(`unlock deadlock: ${cycle.join(' → ')}`);
  return problems;
}

/** A cycle through "opens" edges, if there is one. */
function opensCycle(g: EconomyGraph): NodeId[] | null {
  const next = new Map<NodeId, NodeId[]>();
  for (const e of g.edges) if (e.kind === 'opens') next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
  const state = new Map<NodeId, 'open' | 'done'>();
  const path: NodeId[] = [];
  const visit = (id: NodeId): NodeId[] | null => {
    if (state.get(id) === 'done') return null;
    if (state.get(id) === 'open') return [...path.slice(path.indexOf(id)), id];
    state.set(id, 'open');
    path.push(id);
    for (const to of next.get(id) ?? []) {
      const found = visit(to);
      if (found) return found;
    }
    path.pop();
    state.set(id, 'done');
    return null;
  };
  for (const id of next.keys()) {
    const found = visit(id);
    if (found) return found;
  }
  return null;
}

// ---------------------------------------------------------------- Mermaid

const SHAPES: Record<NodeKind, [string, string]> = {
  currency: ['(["', '"])'],
  score: ['[["', '"]]'],
  source: ['>"', '"]'],
  stat: ['["', '"]'],
  purchasable: ['[/"', '"/]'],
  gate: ['{"', '"}'],
  generator: ['(("', '"))'],
  converter: ['[("', '")]'],
  reset: ['{{"', '"}}'],
  milestone: ['>"', '"]'],
  effect: ['("', '")'],
  event: ['>"', '"]'],
  record: ['[["', '"]]'],
  pool: ['[("', '")]'],
  automator: ['[\\"', '"\\]'],
};

const ARROWS: Record<EdgeKind, string> = {
  makes: '-->',
  takes: '==>',
  pays: '==>',
  reads: '-.->',
  opens: '--o',
};

const GROUPS: { title: string; has: (n: GraphNode) => boolean }[] = [
  { title: 'Currencies and scores', has: (n) => n.kind === 'currency' || n.kind === 'score' },
  { title: 'Flows', has: (n) => n.kind === 'generator' || n.kind === 'converter' || n.kind === 'reset' },
  { title: 'Stats', has: (n) => n.kind === 'stat' },
  { title: 'Computer upgrades and installs', has: (n) => n.group === 'upgrades' },
  { title: 'The machine: generator tiers', has: (n) => n.group === 'machine' },
  { title: 'Parts', has: (n) => n.group === 'parts' },
  { title: 'God’s constants', has: (n) => n.group === 'meta' },
  { title: 'Each game', has: (n) => n.group === 'constants' || n.kind === 'source' },
  { title: 'Gates', has: (n) => n.kind === 'gate' },
  { title: 'Systems: milestones, records, events, effects, pools, automators', has: (n) => ['milestone', 'record', 'event', 'effect', 'pool', 'automator'].includes(n.kind) },
];

function mid(id: NodeId): string {
  return id.replace(/[^A-Za-z0-9]/g, '_');
}

function quote(text: string): string {
  return text.replace(/"/g, '#quot;');
}

/** The map as a Mermaid flowchart. */
export function toMermaid(g: EconomyGraph = economyGraph()): string {
  const out = ['flowchart LR'];
  const placed = new Set<NodeId>();
  GROUPS.forEach((group, i) => {
    const members = g.nodes.filter((n) => !placed.has(n.id) && group.has(n));
    if (members.length === 0) return;
    out.push(`  subgraph g${i}["${quote(group.title)}"]`);
    for (const n of members) {
      const [open, close] = SHAPES[n.kind];
      out.push(`    ${mid(n.id)}${open}${quote(n.label)}${close}`);
      placed.add(n.id);
    }
    out.push('  end');
  });
  for (const e of g.edges) out.push(`  ${mid(e.from)} ${ARROWS[e.kind]} ${mid(e.to)}`);
  return out.join('\n');
}

/** docs/economy.md: the map, a key, and every node with what it is. */
export function economyDoc(g: EconomyGraph = economyGraph()): string {
  const rows = g.nodes.map((n) => `| ${n.kind} | \`${n.id}\` | ${n.label} | ${n.about.replace(/\|/g, '\\|')} |`);
  return [
    '# The economy map',
    '',
    'Generated from `src/core/economy/defs.ts` by `npm run economy`. Don’t edit by hand: a unit test fails when this file is out of date.',
    '',
    'Arrows: `-->` makes, `==>` pays or takes, `-.->` reads (a number is worked out from it), `--o` opens (it must hold first).',
    'Shapes: stadium currency, double box score, box stat, parallelogram purchasable, diamond gate, circle generator, cylinder converter, hexagon reset, flag a game’s own fact or a milestone or event, rounded box an effect, double box a record, cylinder a pool, trapezoid an automator.',
    '',
    '```mermaid',
    toMermaid(g),
    '```',
    '',
    '| Kind | Id | Name | What it is |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}
