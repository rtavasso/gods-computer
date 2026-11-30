# Add a universe

1. Get Riley's yes on the concept (the brief: new universe concepts are his to approve).
2. Write `docs/universes/<id>.md`: core play, constants with numbers and stable ranges, pushback type, what each shared constant it reads does to its rules and where it stops being stable (D-025), versions, connections.
3. `src/universes/<id>/sim.ts` implementing `UniverseSim` (`src/core/universe.ts`). Pure: no DOM, clock or Math.random; use `ctx.rng`. Register it in `src/core/registry.ts` and give it a write cost in `src/core/computer.ts`.
4. Unit tests for its rules, then add it to the property-test action generator (`tests/property/arbitraries.ts`) so the invariants cover it.
5. Simulated players for it in `scripts/balance.ts`, targets in `balance/targets.json`.
6. `src/universes/<id>/view.ts` implementing `UniverseView`; add it to `VIEWS` in `src/universes/view.ts`. It only draws state and sends actions.
7. Sample states in `src/core/samples.ts` (fresh, mid, fragile, late) so the gallery and CI screenshot it.
8. e2e flow in `tests/e2e/`. Then the screenshot review.
