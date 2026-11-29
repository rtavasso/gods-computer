# Decisions

Newest at the bottom. Each entry: what, why, what was rejected, date, and who decides. **PROVISIONAL** means it stands in for something that is Riley's call (see `docs/brief.md`, "Open questions"); build on it, but expect it to change.

The brief's own "Decided" list (premise and name, Refactor and Reflection, the computer upgrading universe constants, shared constants with tradeoffs, a look per universe, gated unlocks, web first, simulation first with automated checks, paid product) stands and isn't repeated here.

---

## D-001 Stack: TypeScript, Vite, Svelte 5, Canvas per universe (2026-11-29, Duet)

TypeScript everywhere, Vite for dev and build, Svelte 5 (runes) for the computer's interface, and each universe draws itself (Canvas 2D for Hello, World; WebGL or Three.js later where a universe needs it).

Why: the interface is a lot of small panels that re-render from simulation state every few frames; Svelte's compiled updates are cheap and its components stay short. Universes need full control of drawing, so they mount their own view into a host element.

Rejected: React (more runtime and memoization plumbing for a tick-driven UI); plain DOM (hand-syncing state to many panels is where bugs hide).

## D-002 Big numbers: break_eternity.js (2026-11-29, Duet)

All resources are `Decimal` from break_eternity.js, which goes far past 1e308 (to tetration). Saved as strings. Formatting: grouped integers below 1e6, suffixes K…Dc up to 1e36, scientific to e1e9, then tower notation (`e10B`).

Rejected: native doubles (overflow at 1e308, which idle games pass); break_infinity.js (faster but tops out around 1e9e15, too low for nested prestige layers).

## D-003 Deterministic, headless core (2026-11-29, Duet; the brief decided "simulation first")

Fixed 0.1 s tick. Randomness from a seeded sfc32 generator stored in the game state (and per universe), so any run replays exactly. No DOM, clock or `Math.random` in `src/core` or any `sim.ts`, enforced by `tests/unit/headless.test.ts`. Offline catch-up runs the same `step` with larger steps; anything with a threshold (Hello, World's crash) computes the exact crossing time, so big steps match small ones (property-tested).

## D-004 Save format (2026-11-29, Duet)

JSON `{format: "gods-computer-save", schema, savedAt, game}`. `schema` is the whole-file version with a migrations map (`src/core/save.ts`); each universe also stores its own `stateVersion` and migrates its own state in `load`. Saves from a newer schema are refused with a message, never half-loaded. Export text is `GC1:` + base64. Stored in localStorage (memory fallback when storage is blocked); autosave every 10 s and when the tab hides.

## D-005 Core loop placeholder: universes print output, the computer compiles it into cycles (2026-11-29, PROVISIONAL, Riley decides)

What God wants and what universes produce is the brief's most important open question. Until Riley answers: each universe produces output (Hello, World prints stdout lines), the computer compiles output into **cycles**, and cycles pay for constants, hardware and writing new universes. Each universe also has its own currency for its own progression (Hello, World: bytes).

Why this placeholder: it fits the fiction (a computer runs programs), it's neutral about God's goal, and swapping it later means changing the conversion and the names, not the architecture.

Rejected for now: a single universal currency with no in-universe economy (universes wouldn't feel like their own games); output that is the goal itself (that is the open question).

## D-006 Background running is an earned upgrade; offline progress only for those universes (2026-11-29, Duet proposes per the brief; Riley leans this way)

At the start only the computer idles (its CPU makes cycles whenever the game is open or away). A universe keeps running when it isn't open, and while the player is away, only after buying background running for it (`nohup ./hello &`, 15,000 cycles for Hello, World). Offline time is capped at 8 hours (PROVISIONAL) and the welcome-back report says what was earned and what crashed.

## D-007 The computer's look (2026-11-29, PROVISIONAL, Riley decides the identity)

A dark workstation where everything God edits reads as source: constants are `#define` lines in `hello/config.h`, history is a `git log`, programs live in `~/universes`, hardware in `/dev/hardware`. Monospace for code and numbers (tabular figures), system sans for prose. One warm accent (amber) means cycles. No gradients, glass, glow, neon or emoji. Three layouts: desktop three columns (≥1100 px), tablet universe plus side tabs (≥720 px), phone bottom tabs.

This is a placeholder good enough to test with; the brief calls the computer the brand, so its real identity is Riley's.

## D-008 Hello, World design (2026-11-29, Duet; universe concepts are Riley's to approve, and the brief names this one first)

Details and numbers in `docs/universes/hello-world.md`. A teletype on green-bar paper. Type (keys or taps) to print "Hello, World!" one character at a time; finished lines go to stdout. Characters are bytes, spent on a better keyboard and on a for loop that types by itself. Constants: PRINT_SPEED, OUTPUT_RATE, LINE_LENGTH. Pushback against overpowered upgrades: fine-tuning (PRINT_SPEED is stable to 6; past that it builds instability and segfaults at 100%, and God restarts it by hand).

## D-009 Constant schema (2026-11-29, Duet)

A universe's own constant is a level-based upgrade with a dial: buying raises the level, and God can set the constant anywhere from its base up to that level (so a fragile constant can be turned back down). A shared constant (from Milestone 3) is a single setting with a min, max and step, and each universe declares a response curve to it; the optimizer in the brief reads those curves.

## D-010 First pacing targets and tuning (2026-11-29, Duet)

`balance/targets.json`. Greedy player: writes hello.c within 15 s, first constant within 90 s, background running between 2 and 15 min, at least 30 decisions and no gap over 3 min in the first 30 min. Casual: first constant within 3 min, no gap over 5 min. Idle-only: background within 4 h.

Tuning (current values in the code): PRINT_SPEED 50×4^n, OUTPUT_RATE 1,000×12^n (doubles output per level), LINE_LENGTH 400×3.2^n, compiler 60×2^n (+25% yield per level), CPU 15×1.55^n, background 15,000.

The first pass ran away (1e40 cycles in 30 min); the second front-loaded everything into 5 minutes. With these numbers decisions thin out after about 30 minutes, which is intended: that's where the first Refactor (Milestone 4) and the second universe (Milestone 3) come in. The greedy bot clears any upgrade costing under 2% of its bank, as a real optimizer would.

## D-011 Verification without a local browser (2026-11-29, Duet)

This sandbox can't install Playwright's browsers. Locally: unit, property and happy-dom component tests (the real Svelte app mounted against sample states). In CI (GitHub Actions): Playwright end-to-end flows on desktop and phone, axe-core checks, and screenshots of every gallery frame, published with the balance chart at `<site>/_ci/`. Duet reviews screenshots from there.

## D-012 Hosting: GitHub Pages from Actions (2026-11-29, Riley approved Pages; Duet chose the setup)

Every push to main deploys `dist/` to GitHub Pages with the report under `_ci/`. It deploys even when a check fails, so the report shows what broke; `npm run check` gates commits locally. Needs Pages' source set to "GitHub Actions" once in the repo settings. CI also force-pushes the report (screenshots included) as a single commit to the `ci-report` branch, so a session that can't open the site or download artifacts can read it with `git fetch`. Rejected: Netlify/Vercel previews (new accounts, which need Riley's yes).
