# God's Computer

An idle game where you play God on his computer, writing, running and refactoring universes, each a full game of its own. Web first, paid product. No deadline for now (Riley, 2026-11-30, D-016). Duet (Claude) owns the code, architecture and plan; Riley owns vision, taste and fun.

- Design brief (Riley's, verbatim): `docs/brief.md`. Changes to it go through `docs/decisions.md`, never edits to the brief.
- Where things stand: `docs/progress.md` (newest first) and `docs/features.json`.
- Riley's taste and patterns to avoid: `docs/taste.md`. Per-universe design: `docs/universes/<id>.md`.

## Run and verify

```
git clone https://github.com/rtavasso/gods-computer && cd gods-computer
npm ci
npm run check      # typecheck, unit/property/component tests, balance targets, build (+ e2e if a browser exists)
npm run dev        # http://localhost:5173  (?dev=1 dev tools, /gallery.html every screen)
npm run report     # reports/out/index.html: tests, balance chart, screenshots
```

This sandbox has no Playwright browser and can't download one, so end-to-end tests and screenshots run in GitHub Actions on every push to main (`.github/workflows/ci.yml`). CI deploys the game to GitHub Pages with the review report at `<site>/_ci/` (`_ci/summary.json` for a quick read). Site: https://rtavasso.github.io/gods-computer/

The same report, screenshots included, is force-pushed to the `ci-report` branch on every push to main: `git fetch origin ci-report && git worktree add /tmp/ci-report origin/ci-report` (or `git show origin/ci-report:summary.json`). `gh run view <id> --log` shows test output; artifact downloads are blocked in this sandbox.

## Code map

- `src/core/` headless, deterministic simulation: no DOM, no clock, no `Math.random` (a test enforces this). Fixed 0.1 s tick, seeded RNG in the state, big numbers via break_eternity (`bignum.ts`). `engine.ts` holds the actions, `save.ts` the versioned save, `offline.ts` the catch-up, `samples.ts` the gallery states.
- `src/universes/<id>/sim.ts` a universe's rules behind the `UniverseSim` contract (`src/core/universe.ts`); `view.ts` its renderer, which only draws state and sends actions.
- `src/ui/` the computer's interface (Svelte 5). `game.svelte.ts` is the bridge: real-time loop, autosave, offline report.
- `scripts/balance.ts` simulated players checked against `balance/targets.json`.
- `tests/unit`, `tests/property` (fast-check invariants), `tests/ui` (happy-dom component tests), `tests/e2e` (Playwright, CI only).

## Session routine

1. Read `docs/progress.md` (top entry) and the open items in `docs/features.json`. Check the last CI run's `_ci/summary.json`.
2. Run `npm run check` before changing anything, to catch what the last session left broken.
3. One feature at a time: rules as numbers in the universe doc → sim + tests → balance run → UI against sample states → e2e and screenshots in CI → review screenshots.
4. Commit after each verified step (commits end with the Co-Authored-By line). Push to main; CI deploys.
5. Flip a feature's `passes` in `features.json` only after its checks were actually verified, and say how in `verifiedBy`. Don't edit a feature's checks to make it pass.
6. End: add a `docs/progress.md` entry (done, how verified, next, open issues). Record decisions in `docs/decisions.md`. Delete notes that are out of date.

Runbooks for repeated procedures: `docs/runbooks/`.

## What needs Riley

Duet decides architecture, tools, tests, task order and numbers within a design Riley approved. Bring to Riley: new universe concepts and which get built, the core loop and what God wants, connections between universes, story/tone and the computer's identity, sound, monetization, the name. Until he answers, use a placeholder marked PROVISIONAL in `decisions.md` and keep building what doesn't depend on it.

Ask Riley first before anything public, paid or irreversible: making the repo public, buying assets or services, creating accounts, publishing to a store. GitHub Pages deploys of the preview are approved (Riley, 2026-11-29).

Outside assets, fonts or samples must be cleared for commercial use.
