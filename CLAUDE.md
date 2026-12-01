# God's Computer

A set of standalone-quality games (universes) wrapped in an idle game (base reality, God's computer), where you play God writing, running and refactoring them. Universes are the main attraction; base reality is optional depth that makes the compute and changes the universes' rules (D-039). Web first, paid product. No deadline for now (Riley, 2026-11-30, D-016). Duet (Claude) owns the code, architecture and plan; Riley owns vision, taste and fun.

- Design brief (Riley's, verbatim): `docs/brief.md`. Changes to it go through `docs/decisions.md`, never edits to the brief.
- Where things stand: `docs/progress.md` (newest first) and `docs/features.json`.
- Riley's taste and patterns to avoid: `docs/taste.md`. Per-universe design: `docs/universes/<id>.md`.
- **Nothing a player sees may look like a generic website** (Riley, 2026-11-30): bespoke, code-made assets and an intentional style, no native browser controls or stock component styling, no system font as the game's face. The shell uses only its own controls (`src/ui/controls/`, styled in `src/ui/theme.css`); a test fails on native controls outside dev tools.

## Run and verify

```
git clone https://github.com/rtavasso/gods-computer && cd gods-computer
npm ci
npm run check      # typecheck, unit/property/component tests, balance targets, build (+ e2e if a browser exists)
npm run dev        # http://localhost:5173  (?dev=1 dev tools, /gallery.html every screen)
npm run report     # reports/out/index.html: tests, balance chart, screenshots
```

This sandbox has no Playwright browser and can't download one, so end-to-end tests and screenshots run in GitHub Actions on every push to main (`.github/workflows/ci.yml`). CI deploys the game to GitHub Pages with the review report at `<site>/_ci/` (`_ci/summary.json` for a quick read). Site: https://gods-computer.rileytavassoli.com/

The same report, screenshots included, is force-pushed to the `ci-report` branch on every push to main: `git fetch origin +ci-report:refs/remotes/origin/ci-report`, then `git show origin/ci-report:summary.json` or `git worktree add /tmp/ci-report origin/ci-report` (the explicit refspec matters: in a single-branch clone a plain `git fetch origin ci-report` leaves `origin/ci-report` stale). A pull request from a branch in this repo gets its own report branch, `ci-report-pr/<head branch>` (for example `ci-report-pr/claude/project-thread-ygw5nx`), force-pushed on every PR run and deleted when the PR closes: `B=ci-report-pr/<your branch>; git fetch origin +$B:refs/remotes/origin/$B`. `gh run view <id> --log` shows test output; artifact downloads are blocked in this sandbox.

## Code map

- `src/core/` headless, deterministic simulation: no DOM, no clock, no `Math.random` (a test enforces this). Fixed 0.1 s tick, seeded RNG in the state, big numbers via break_eternity (`bignum.ts`). `engine.ts` holds the actions, `save.ts` the versioned save, `offline.ts` the catch-up, `samples.ts` the gallery states.
- `src/universes/<id>/sim.ts` a universe's rules behind the `UniverseSim` contract (`src/core/universe.ts`); `view.ts` its renderer, which only draws state and sends actions.
- `src/ui/` the computer's interface (Svelte 5). `game.svelte.ts` is the bridge: real-time loop, autosave, offline report.
- `scripts/balance.ts` simulated players checked against `balance/targets.json`.
- `tests/unit`, `tests/property` (fast-check invariants), `tests/ui` (happy-dom component tests), `tests/e2e` (Playwright, CI only).

## Who owns what (2026-11-30)

Several sessions work in this repo at once. The universe games are specced in the Claude Doc "God's Computer: universe specs" (one tab per game; its Overview tab has the rules for every builder).

- **The core session** (the "Build God's Computer beta" thread) owns `src/core/`, `src/ui/`, `src/gallery/`, the universe contract (`src/core/universe.ts`, `src/universes/view.ts`, `src/core/bot.ts`), Hello, World, the shared tests (`tests/unit`, `tests/property`, `tests/fixtures`, `tests/universes/contract.ts` and `contract.test.ts`, `tests/e2e` outside a game's own spec file), `scripts/`, CI, docs outside `docs/universes/`, and `main`. It reviews and merges every PR and keeps `main` green.
- **A universe builder** owns one game: it works only in `src/universes/<id>/`, `tests/universes/<id>*.test.ts` (and `tests/e2e/<id>*.spec.ts` if it needs one), `docs/universes/<id>.md`, plus its own two reserved lines in `src/core/registry.ts` (one import, one list entry, already there as comments: uncomment them). Views, samples and the single-universe page find a universe by its folder, so nothing else needs editing. It works on its own branch, `universe/<id>`, rebases on `main`, and opens a PR to `main` when its checks pass (`npm run check` green, including the contract test). Start from the template (`src/universes/_template/`, a tiny game that passes the whole contract) and the runbook, `docs/runbooks/add-universe.md`. Browser tests are blocking in CI, PRs included.
- **Contract changes** go through the core session: a builder who needs one asks through the coordinator, never edits a shared file in its PR. The core session changes the contract on `main`, and builders rebase.
- The stand-ins (D-017) retire as the specced games land; the Number Line builder replaces `src/universes/number-line/` wholesale.

## Session routine

1. Read `docs/progress.md` (top entry) and the open items in `docs/features.json`. Check the last CI run's `_ci/summary.json`.
2. Run `npm run check` before changing anything, to catch what the last session left broken.
3. One feature at a time: rules as numbers in the universe doc → sim + tests → balance run → UI against sample states → e2e and screenshots in CI → review screenshots.
4. Commit after each verified step (commits end with the Co-Authored-By line). Push to main; CI deploys.
5. Flip a feature's `passes` in `features.json` only after its checks were actually verified, and say how in `verifiedBy`. Don't edit a feature's checks to make it pass.
6. End: add a `docs/progress.md` entry (done, how verified, next, open issues). Record decisions in `docs/decisions.md`. Delete notes that are out of date.

Runbooks for repeated procedures: `docs/runbooks/`.

## What needs Riley

Duet decides architecture, tools, tests, task order and numbers within a design Riley approved. Bring to Riley: new universe concepts and which get built, the core loop and what God wants, connections between universes, story/tone and the computer's identity, sound, monetization, the name. Until Riley answers, use a placeholder marked PROVISIONAL in `decisions.md` and keep building what doesn't depend on it.

Installing packages: any session can install whatever packages it needs, whenever, on its own cloud machine, from the lockfile or new ones (Riley, 2026-11-30: "they can install whenever and whatever they need"). Don't ask again. A new dependency in `package.json` still goes through the core session, since it lands on `main` for everyone.

Ask Riley first before anything public, paid or irreversible: making the repo public, buying assets or services, creating accounts, publishing to a store. GitHub Pages deploys of the preview are approved (Riley, 2026-11-29).

Outside assets, fonts or samples must be cleared for commercial use.
