// Writes docs/economy.md, the economy map drawn from src/core/economy/defs.ts.
// Run after changing the economy's declarations: `npm run economy`.
// (tests/unit/economy.test.ts fails while the file is out of date.)
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkGraph, economyDoc, economyGraph } from '../src/core/economy/graph.ts';

const g = economyGraph();
const problems = checkGraph(g);
if (problems.length > 0) {
  console.error(`The economy map has problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
const file = join(import.meta.dirname, '..', 'docs', 'economy.md');
writeFileSync(file, economyDoc(g));
console.log(`wrote ${file}: ${g.nodes.length} nodes, ${g.edges.length} edges`);
