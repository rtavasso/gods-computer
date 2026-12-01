# The field's pacing, measured (2026-12-01)

Measured with `npm run field-pace` (`scripts/field-pace.ts`): a simple player through the real engine, two hours of play, then eight hours away. Nothing was changed; every number below comes from PROVISIONAL numbers in `src/field/numbers.ts`. This is a list of where tuning is most needed before the Dec 31 beta, not a plan.

The player clicks 4 times a second while it plays (2 a second gives the same shape, a little later), founds its first universe among its first three seeds, and plays Burn-In the way the deep sample does at an assumed 90 seconds a round. With Burn-In's seed 1 it earns all six milestones in one run of eight rounds; a person will take longer.

## The run

| Time | What happens | Field | Making a second | Held in universes |
|---|---|---|---|---|
| 0.1 min | Third seed; the universe tool opens | 26 | 3 | 0 |
| 0.2 min | First universe | 53 | 4 | 64 |
| 0.2 to 12.2 min | A whole Burn-In run, all six milestones | 94 to 171 | 5 to 6 | 95 to 149 |
| 12.7 min | First loom | 309 | 9 | 150 |
| 15 min | | 16,063 | 92 | 151 |
| 23.5 min | Larger universe, the last unlock | 595,465 | 2,032 | 277 |
| 60 min | | 18,220,740 | 36,950 | 299 |
| 120 min | Leaves | 163,803,187 | 188,137 | 335 |
| 8 h later | Back | 4,910,548,402 | 5,597,282 | 407 |

## Where tuning is most needed, worst first

1. **The field runs away once weavers and looms stand.** From 171 at 12 minutes to 164 million at two hours, and thirty times that again over eight hours away. Weavers add to seeds and looms add to weavers with no ceiling, so output keeps climbing while nobody plays, and the Stronger hand doubles a click for four times the price. Numbers: `WEAVER.rate`, `LOOM.rate` and `LOOM.price`, `UPGRADES.power` (growth 4, max 12) and `UPGRADES.halfLife` (growth 5). The shape matters more than the numbers here: some ceiling or upkeep on generators that grow generators would bound it.
2. **Nothing is left to aim for after about 25 minutes.** The larger universe is the last thing to unlock, at 23.5 minutes, and after it prices fall far behind the field: at two hours the next seed costs 9,423 and the next weaver 954 against 164 million. Numbers: `SEED.growth` 1.15, `WEAVER.growth` 1.25, `LOOM.growth` 1.3, `LARGE.least` 120. This is mostly item 1 seen from the shop.
3. **The first universe comes in seconds.** Twelve seconds in at 4 clicks a second, thirty at 2: it opens at three seeds and needs 60 inside and 60 in the ring around it. Numbers: `UNIVERSE.opensAt` 3, `UNIVERSE.least` 60, `UNIVERSE.premium` 1.
4. **Universes stop mattering once the field takes off.** They hold 150 to 335 all session and radiate about 7 a second at two hours, next to 188,000 from generators. Running on its own (D-051) adds about 70 over eight hours away, which nobody would notice. A universe's value is set at founding from the structure near it and never follows the field after, so a universe founded at minute one and a whole Burn-In run end up a rounding error. Numbers: `UNIVERSE.radiance` 0.02, milestone growth 0.5, `GLOW`. The bigger question is a design one: whether a universe should grow with what is fed to it, or with how much the field holds when it is founded.
5. **The field stands still while Burn-In is played.** A whole run takes about 12 minutes at 90 seconds a round, and the field makes 5 to 6 a second throughout, so leaving the field for the universe costs nothing and gains little on the field until the looms open. Numbers: the milestone rewards in `GAMES['burn-in']`.

## What this run doesn't tell us

How long a person takes over a Burn-In round or run, how fast they click, or whether they buy upgrades the way this player does. Those need people playing, which is what the beta is for.
