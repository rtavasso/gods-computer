# Build a universe

For a builder session making one game. Each universe is a whole game you could sell on its own (Riley); the computer only runs it, saves it and turns its output into cycles. Who owns what is in `CLAUDE.md`; in short, you touch only your own folder, your tests, your doc and your two lines in the registry. New universe concepts are Riley's to approve.

## Start

1. Branch `universe/<id>` from `main`. Rebase on `main` often: the core moves.
2. Copy `src/universes/_template/` to `src/universes/<id>/` and rename everything that says "template". The template passes the whole contract and shows every part of it in a tiny tap-on-the-beat game.
3. Uncomment your two reserved lines in `src/core/registry.ts` (one import, one list entry). Nothing else outside your folder needs editing: the view, samples and the single-universe page find your universe by its folder.
4. Write `docs/universes/<id>.md`: core play, versions, constants with numbers and stable ranges, what each shared constant does to your rules (below), what your bots are.

## The simulation (`sim.ts`)

The contract is `src/core/universe.ts`; read its comments, they're the spec.

- **Pure.** No DOM, no clock, no `Math.random`. Randomness comes from `ctx.rng`; time comes only from `dt` in `simulate` and `ctx.sinceStep` in `act`.
- **Unattended play.** When `ctx.focused` is false (in the background, offline), one big step must equal many small ones, so offline catch-up can take hours in a few steps. Use a rate model there; `status().outputPerSec` must agree with it.
- **Time away on its own page.** Set `awayProgress: true` if your game keeps going while the player is away (an idle or AFK game): play.html then plays the time away unattended on return, capped at 8 hours, and calls `onFocusChange(false)` then `onFocusChange(true)` so you can report it (D-030). Leave it out if the game waits for the player.
- **Prices** (`unlock`, `backgroundCost`, `memory`) follow your tier's row in D-029.
- **Fast games:** set `realtime: { hz }` (10 to 240). While open and watched, `simulate` gets exactly `1/hz`. Every input is stamped: in `act`, `ctx.sinceStep` is the real seconds between your last step and the moment the key went down, so judge timing at `clock + ctx.sinceStep × your speed`.
- **Pausing:** with `realtime` or `onFocusChange`, your game pauses when the window loses focus or the computer opens over it. `onFocusChange(state, focused)` is where a song, race or match stops and resumes.
- **Shared constants are physics (D-025).** Read `ctx.shared.TIME`, `ENTROPY`, `GRAVITY` in your own rules (your clock's speed, your noise, your gravity), so whether a setting is good for your game comes out of play. There is no multiplier from the build. Declare each one you read in `sharedEffects` with a one-line `effect` (shown in god.conf) and, if some settings break it, a `stable` range; the default build must sit inside it, and past the edge your rules decide what breaks (`pastEdge` helps). The contract test fails if an undeclared constant changes your game.
- **Local constants** (`constants`) are what the computer upgrades with cycles: levels, costs, an optional stable range.
- **Versions** are Refactors: each has a `cap` on complexity and a `refactorAt`. Complexity is in your own unit (stars, skill levels...), capped by version, so growing it takes new rules, not grinding. The computer scales it by your tier (D-022).
- **Bots** (`bots`): players that use only `act`, with their own error model and their own `rng` (never `Math.random`, never `ctx.rng`). Each returns `{ action, at }` per step, `at` within the step. The contract test replays every bot run from its inputs and needs the exact same save; balance and property tests use them too.
- **Saves:** `save` returns plain JSON; `load` must accept anything (old versions, junk) and fall back to sane values. Bump `stateVersion` when the shape changes and migrate in `load`.

## The view (`view.ts`)

- It only draws state and sends actions with `api.dispatch` (stamped for you). It never changes state.
- **Its look is its own, never a website's** (Riley, taste.md 2026-11-30: "We need bespoke assets and stylings, not a generic web look"). Draw your controls, menus, HUD, icons and type treatment in your universe's style, made in code. No native browser controls (`<select>`, range, checkbox or number inputs), no component-kit look (one-radius rounded cards, pill buttons, stock toggles, tabs or toasts), and no system UI font as the game's face. If something looks the way it does because that's how the browser draws it, redraw it.
- **It gets the whole window (D-024).** Either leave the top-left corner (`HOST_CORNER`, 48 px) to the host's button back to the computer, or set `ownsPause: true` and draw your own pause button and menu, with "Back to God's Computer" calling `api.toComputer()` and `api.setPaused(on)` while your menu is open. With `ownsPause`, Escape is yours; without it, leave Escape alone.
- Draw between steps with `api.sinceTick()` (0 when paused or frozen). Ignore keys while `api.visible()` is false. `api.frozen` means draw one still frame and stop.
- **Sound:** `api.audio()` gives the page's shared `AudioContext`; connect to `out` (volume and mute apply) and schedule with `latency()` in mind. It is null in tests and stills.
- **Settings:** `api.settings()` and `api.setSettings()` keep your own per-device options (control scheme and the like), never in the save.
- Unmount frees everything: canvases, listeners, GPU memory, audio nodes.

## Samples (`samples.ts`)

Still frames for the gallery and fixtures for tests: at least first moments, mid-game, a fragile or failing state, and late. Each has a `checks` line saying what a reviewer should see. They're found by folder.

## Play and check

- `npm run dev`, then `play.html?u=<id>` plays your game alone, full screen, with a menu for version, free constants, the build sliders, sound and starting over (`&fresh=1` for a new run, `&seed=<n>` for a seed). `/?dev=1` is the whole computer with dev tools.
- `npm run check` must be green before a PR: typecheck, unit and property tests, the contract suite (`tests/universes/contract.ts`, run on every registered universe), balance, build. Put your own tests in `tests/universes/<id>*.test.ts`.
- Browser tests and screenshots run in CI only. If you need one, `tests/e2e/<id>*.spec.ts`.
- Packages: install whatever you need on your machine. A new dependency in `package.json` goes through the core session.

## Pull request

Open a PR from `universe/<id>` to `main` with what the game is, how to play it on `play.html?u=<id>`, and what's still scaffold. Open it as a draft as soon as you want CI's eyes on it: every PR run publishes its report, screenshots included, to the branch `ci-report-pr/<your branch>` (`B=ci-report-pr/$(git branch --show-current); git fetch origin +$B:refs/remotes/origin/$B && git worktree add -f /tmp/pr-report origin/$B`), so you can check your own screens and browser-test output before asking for a merge. The core session reviews and merges, and keeps `main` green. If you need something from the core (a contract field, a host feature), ask in the PR rather than editing core files.
