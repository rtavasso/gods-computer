# Circuit roguelike (universe one)

Riley's pick for the first universe held to the standalone bar (docs/brief.md, "Universe one: the circuit roguelike"; D-039). Hook: every circuit you survive with becomes a chip in your next one.

**Parked (2026-12-01, D-041), then built as Burn-In (D-050).** The full game is played inside a universe on the field: see `docs/universes/burn-in.md`. The toy below is kept as it is on its own page.

## Stage 1: the toy (built 2026-12-01)

The brief's first test: is watching a layout survive satisfying with no goals attached? Play it at `toy.html` (on the live site once merged). It is a page of its own, outside God's Computer and outside the universe contract, so it can be thrown away or reshaped freely; it joins the contract once it earns a place.

Code: `src/toys/circuit/` (`sim.ts` the rules, pure and deterministic; `draw.ts` the look; `Toy.svelte` the page). Tests: `tests/unit/circuit-toy.test.ts` (rules, examples, a ledger that accounts for every unit sent on any random board), `tests/ui/circuit-toy.test.ts`, `tests/e2e/circuit-toy.spec.ts`. Screenshots: the gallery's "Circuit toy" section.

Rules, every number the toy's own and untuned:

| | |
|---|---|
| Board | 6 x 6. IN left of row 2, OUT right of row 5. |
| Pulses | One cell a tick (120 ms; ×3 on the speed key). A part adds up everything that arrives in a tick and sends it out of the sides that had nothing arrive: split evenly between two, joined when two arrive together, a fizzle when every side had something. |
| Forecast | IN sends 2 every 4 ticks, and one surge of 12 at tick 42 (5 s). A run is 96 ticks. |
| Wire | Straight or a corner (6 turns). Blows above 4. |
| Splitter | A T (4 turns). Blows above 12. |
| Resistor | Halves every pulse. Blows above 12. |
| Capacitor | Soaks up what arrives and lets out 2 a tick. Blows holding more than 8. |
| Clamp | Lets 2 through, grounds the rest. Blows above 6. |
| Losses | A pulse onto an empty cell, a side a part lacks, a blown part or the board's edge leaks. Under 0.25 is lost as heat. |
| OUT | Lights at 1 or more, burns out above 4. |
| Held | OUT never burnt and lit at least twice in the last 24 ticks. |

Examples: Bare wire (blows), Resistor and clamp, Split and rejoin, Reservoir (all hold).

Not in the toy yet: the draft, rounds, other stresses (heat, noise, a dead input), packaging a board into a chip. The kill condition comes with packaging: knowing the board becomes a chip must change how round one is built.
