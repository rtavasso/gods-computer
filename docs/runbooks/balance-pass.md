# Run a balance pass

1. `npm run balance`. It plays greedy, casual, idle-only and returning players through the real core and checks `balance/targets.json`.
2. Read `reports/out/balance.json` (per-strategy metrics) and `reports/out/balance-cycles.svg` (cycles over time, log scale).
3. Look at: when each thing is first bought, the longest wait between decisions per time window, whether growth explodes early or stalls, and whether one strategy runs away from the rest.
4. For a quick sweep of cost curves without editing files, override `cost` on the constant and upgrade objects in a throwaway script and call `runStrategy` (see D-010 for how the first pass was done).
5. Change numbers in the sim, rerun, then `npx vitest run` (some tests read prices).
6. Change a target only with a `decisions.md` entry saying why.
