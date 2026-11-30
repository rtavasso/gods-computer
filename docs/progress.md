# Progress

Newest first.

## 2026-11-30 · Session 2: the core for five fast games

Done
- Fast games in the contract (D-023): fine steps while focused, inputs stamped with `ctx.sinceStep`, pause on blur, bots that return timed actions, solo runs and replays.
- Games fill the screen (D-024); the computer is its own screen, one tap or Escape away.
- `play.html?u=<id>` plays one universe alone, with its own menu (`fresh=1`, `freeze=1`, `seed=<n>`).
- Shared constants act through each game's own rules (D-025): no build multiplier, no drift. Universes declare `sharedEffects` with a stable range; the contract test checks undeclared constants change nothing.
- In and out of games at any time, unlocks both ways (D-026); changing the build costs cycles (D-027, `respecPlan`).
- Template universe (`src/universes/_template`) and the builders' runbook (`docs/runbooks/add-universe.md`).
- Browser tests now block CI.

Verified
- CI green on 0f86b82 (run 46340436616): typecheck, unit and contract tests, balance, Playwright on desktop and phone, deploy.

Next
- Review and merge the five builders' PRs (Number Line, Momentum, Strata, Cooldown, Tickworld). When Number Line lands, drop the deprecated `sharedResponses` field and the legacy skip in `tests/universes/contract.ts`.
- Computer panels wait for Riley's design pass on the idle layer; the build editor should then show respec cost, `sharedEffects` text and `pastStableEdge` warnings.
- Generic balance across games' bots (`scripts/balance.ts` is still Hello World only).

## 2026-11-29 · Session 1: Milestone 1 and most of Milestone 2

Done
- Repo at github.com/rtavasso/gods-computer, TypeScript/Vite/Svelte 5 stack (D-001), brief saved verbatim.
- Headless deterministic core: fixed tick, seeded RNG, big numbers, universe contract, engine and actions, versioned saves, offline catch-up, sample states.
- Hello, World v1: teletype view, typing and taps, bytes upgrades, three constants, fine-tuning crash and restart.
- The computer's interface: programs, hardware, config.h, git log, menu (save, export, import, wipe), welcome-back report, dev tools, three layouts.
- Balance script with four simulated players; targets pass after three tuning passes (D-010).
- Orientation kit, runbooks, CI workflow that runs e2e and screenshots, deploys to Pages with a report at `/_ci/`, and force-pushes the same report to the `ci-report` branch.

Verified
- `npm run check` locally: typecheck clean, 89 unit/property/component tests, balance targets pass, build.
- CI (run 46324471796): 25/25 Playwright tests on desktop and phone (boot, type, buy, reload, autosave, 2 h away, damaged save, dev tools, axe, touch targets), 30 gallery screenshots with no automatic problems.
- Screenshot review found and fixed: ambiguous "Edit to 4 800 cycles", segfault line off a 360 px screen, 1.5e400 shown as 1.49e400, near-invisible cost on the disabled first button, faint text under 4.5:1, an unlabelled progress bar.
- All M1 and M2 features pass except M1-preview (Pages is off).

Next
- Pages on (Riley), then check the live site and `/_ci/` in a real browser.
- Milestone 3 once Riley has weighed in on the core loop and the second universe.

Open issues
- (fixed 2026-11-30) Pages enabled by Riley; deploys work.
- Core loop, the computer's look and the beta roster are placeholders (D-005, D-007).
- After ~30 minutes Hello, World runs out of decisions by design, until Refactor (M4) and a second universe (M3).
