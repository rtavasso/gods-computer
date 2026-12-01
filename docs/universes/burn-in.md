# Burn-In (universe one)

The brief's circuit roguelike ("Universe one: the circuit roguelike"; D-039), played inside a universe held on the field (D-047). Hook: every board that holds becomes a chip for the next. Decisions: D-050. The standalone toy it grew from is still at `toy.html` (`docs/universes/circuit.md`).

Code: `src/burnin/` (`run.ts` the run's rules, `save.ts` reading a save back, `auto.ts` a simple player for samples and tests, `BurnIn.svelte` the screen). The board's physics are the toy's (`src/toys/circuit/sim.ts`), generalised for chips, pins that move and stresses. Tests: `tests/unit/burn-in.test.ts`, `tests/ui/burn-in.test.ts`, the universe flow in `tests/e2e/field.spec.ts`. Screenshots: the gallery's field section, `field-universe-grown` and `field-burn-in-deep`.

Every number is PROVISIONAL.

| | |
|---|---|
| Run | 8 rounds from a seed. 3 fuses. |
| Round | Draft, build, RUN. 96 ticks; IN sends 2 every 4 ticks and one surge. |
| Surges | 8, 10, 12, 12, 14, 16, 18, 24, at tick 38, 42, 46 or 50. |
| Pins | Round 1: IN left of row 2, OUT right of row 5. After that, each on any row. |
| Stresses | Round 1 none; rounds 2 to 7 one each, never the same twice running; round 8 two. |
| Noise | IN sends six stray pulses of 1 to 3, on odd ticks. |
| Brownout | From tick 60 IN's steady pulses are 1. |
| Heat | From tick 30 every part takes 2 less before it blows. |
| Twin surge | A second surge as big as the first, 6 ticks later. |
| Rush | OUT must first light by tick 24, or the board is LATE. |
| Draft | 3 offers of 2 parts (splitter, resistor, capacitor, clamp). Wire is free. Start: resistor, capacitor, clamp. |
| Held | Sealed into a chip, back in hand; the board clears; next round's draft. |
| Failed | A fuse goes, and every part that blew. At 0 fuses the run is over. |
| Chip | One cell, in at its dot and out the other pin, 4 turns. After `delay` ticks lets out `gain` of what it took, at most `cap`. Blows above its tolerance: the largest surge its board took with nothing blown, × 1.5. |

Milestones, each paid once in the universe that reaches it: hold a round (grows by half again); hold a round with a chip on the board (shelters twice as much); hold the fifth round (grows by half again); seal a chip with two chips in it (looms open); a run with no fuse lost (entropy slows a quarter); hold the eighth round (a larger universe can be held).

Running on its own (D-051): once a round is held, the universe grows on its own by a quarter of what it held an hour, up to an eighth of that for each round held in its best run. Every number is PROVISIONAL.
