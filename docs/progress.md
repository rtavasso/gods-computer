# Progress

Newest first.

## 2026-11-29 · Session 1: Milestone 1 and most of Milestone 2

Done
- Repo at github.com/rtavasso/gods-computer, TypeScript/Vite/Svelte 5 stack (D-001), brief saved verbatim.
- Headless deterministic core: fixed tick, seeded RNG, big numbers, universe contract, engine and actions, versioned saves, offline catch-up, sample states.
- Hello, World v1: teletype view, typing and taps, bytes upgrades, three constants, fine-tuning crash and restart.
- The computer's interface: programs, hardware, config.h, git log, menu (save, export, import, wipe), welcome-back report, dev tools, three layouts.
- Balance script with four simulated players; targets pass after three tuning passes (D-010).
- Orientation kit, runbooks, CI workflow that runs e2e and screenshots and deploys to Pages with a report at `/_ci/`.

Verified
- `npm run check` locally: typecheck clean, 87 unit/property/component tests, balance targets pass, build.
- Not yet: Playwright e2e, axe and screenshots (need the first CI run; no browser in this sandbox).

Next
- Get the first CI run green and Pages live; review screenshots; flip the M1/M2 features that pass.
- Then Milestone 3 once Riley has weighed in on the core loop and the second universe.

Open issues
- Pages needs its source set to "GitHub Actions" in the repo settings (Riley).
- Core loop, the computer's look and the beta roster are placeholders (D-005, D-007).
- After ~30 minutes Hello, World runs out of decisions by design, until Refactor (M4) and a second universe (M3).
