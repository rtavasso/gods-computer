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

*Amended 2026-11-30 (taste.md, round 3 of the look):* Riley rejected the stand-in as reading like an AI-made website built from familiar React ingredients. The rule for the computer and every universe's UI is now bespoke assets and an intentional style of their own; no native browser controls or stock component styling in anything a player sees, and no system font as the game's face. Until the identity is chosen, the shell's chrome is built only from its own primitives (`src/ui/controls/`), themed from `src/ui/theme.css`, so the chosen look replaces it in one place.

## D-008 Hello, World design (2026-11-29, Duet; universe concepts are Riley's to approve, and the brief names this one first)

Details and numbers in `docs/universes/hello-world.md`. A teletype on green-bar paper. Type (keys or taps) to print "Hello, World!" one character at a time; finished lines go to stdout. Characters are bytes, spent on a better keyboard and on a for loop that types by itself. Constants: PRINT_SPEED, OUTPUT_RATE, LINE_LENGTH. Pushback against overpowered upgrades: fine-tuning (PRINT_SPEED is stable to 6; past that it builds instability and segfaults at 100%, and God restarts it by hand).

## D-009 Constant schema (2026-11-29, Duet)

A universe's own constant is a level-based upgrade with a dial: buying raises the level, and God can set the constant anywhere from its base up to that level (so a fragile constant can be turned back down). A shared constant (from Milestone 3) is a single setting with a min, max and step, and each universe declares a response curve to it; the optimizer in the brief reads those curves. *(Superseded by D-025: no response curves; each universe's rules read the setting directly.)*

## D-010 First pacing targets and tuning (2026-11-29, Duet)

`balance/targets.json`. Greedy player: writes hello.c within 15 s, first constant within 90 s, background running between 2 and 15 min, at least 30 decisions and no gap over 3 min in the first 30 min. Casual: first constant within 3 min, no gap over 5 min. Idle-only: background within 4 h.

Tuning (current values in the code): PRINT_SPEED 50×4^n, OUTPUT_RATE 1,000×12^n (doubles output per level), LINE_LENGTH 400×3.2^n, compiler 60×2^n (+25% yield per level), CPU 15×1.55^n, background 15,000.

The first pass ran away (1e40 cycles in 30 min); the second front-loaded everything into 5 minutes. With these numbers decisions thin out after about 30 minutes, which is intended: that's where the first Refactor (Milestone 4) and the second universe (Milestone 3) come in. The greedy bot clears any upgrade costing under 2% of its bank, as a real optimizer would.

## D-011 Verification without a local browser (2026-11-29, Duet)

This sandbox can't install Playwright's browsers. Locally: unit, property and happy-dom component tests (the real Svelte app mounted against sample states). In CI (GitHub Actions): Playwright end-to-end flows on desktop and phone, axe-core checks, and screenshots of every gallery frame, published with the balance chart at `<site>/_ci/`. Duet reviews screenshots from there.

## D-012 Hosting: GitHub Pages from Actions (2026-11-29, Riley approved Pages; Duet chose the setup)

Every push to main deploys `dist/` to GitHub Pages with the report under `_ci/`. It deploys even when a check fails, so the report shows what broke; `npm run check` gates commits locally. Needs Pages' source set to "GitHub Actions" once in the repo settings. CI also force-pushes the report (screenshots included) as a single commit to the `ci-report` branch, so a session that can't open the site or download artifacts can read it with `git fetch`. Rejected: Netlify/Vercel previews (new accounts, which need Riley's yes).

## D-013 What God wants: complexity, and the rules that enable it (2026-11-30, Riley decided the goal; the measure is Duet's PROVISIONAL proposal)

Riley: "He's interested in creating complexity. That's what God wants, and sort of the rules that enable that." This answers the brief's main open question and replaces the placeholder in D-005 as the game's goal.

Proposal for the measure, until Riley says otherwise:
- **Complexity** is God's headline number: what he has made. It is not spent. Cycles stay the computer's spendable power, the means.
- Each universe defines its own complexity from structure that emerged in it (distinct patterns in a cellular automaton, a combo chain in a rhythm game, a food web), on a shared rough scale. A universe's complexity is capped by its version and the rules it has, so the way to raise it is more rules (Refactor versions, libraries), not more grinding.
- God's complexity is the sum of the best complexity each universe reached since the last Reflection, so a Refactor or a crash doesn't erase what he made.
- Complexity thresholds unlock new universes and computer features (D-014). Reflection's insight comes from the complexity reached, not from lifetime cycles.

## D-014 Universes grow from simple to complex (2026-11-30, Riley; revised the same day)

Riley: games go "more simple ones to more complex ones", as lore: "God gets better at creating or borrows on ideas". Then, the same evening: "We really want to focus on creating compelling games themselves, not on the idea of like each universe has to be built from the code of the one before it."
- The arc is God getting better: more complex universes unlock as God's complexity grows (D-013), not by requiring another universe's code.
- Universes are not built from each other's code, in the game's rules or in how we write them. Shared engine code is fine where it helps, never a constraint on a game's design.
- Superseded: the first version of this decision, which gated universes on libraries extracted from earlier ones.

## D-015 Active play lives inside the universes; the computer is the quick optimizing layer (2026-11-30, Riley)

Riley: "when you are actively playing the game, most of your time is going to be spent within the games [...] A little bit of time, obviously, in the idle game to optimize the build." And the idle wrapper "is just a cherry on top", which "makes it more important that each game is individually compelling".
- The open universe gets the detailed simulation and most of the screen. Universes running in the background use a simpler rate model (`ctx.focused`).
- The computer's decisions should be few and worth making: the build, pipes, which universes are in memory, when to Refactor. Its panels should be quick to use and get out of the way.
- Every universe must be playable as a game in its own right, with or without the computer.

## D-016 No deadline for now (2026-11-30, Riley)

Riley: "let's not worry about a deadline right now. Let's just, think about the actual game concepts and worry less about everything else." The brief's December 31 beta target is set aside until Riley brings it back.

## D-017 Stand-in universes to build the wrapper against (2026-11-30, Duet; the roster is Riley's)

The roster isn't chosen: specs for about five universe games are being written with Riley in another thread, possibly for builders working in parallel. So the wrapper is built against the smallest set of stand-ins that exercises every part of the contract, each labelled as a draft in the game, and each replaceable without changing the wrapper:
- **Hello, World** (tier 1): the first program; a clicker with a crash risk.
- **Number Line** (tier 1): a rhythm stand-in, with notes on one to three lanes and a drum machine for when nobody plays.
- **A template** (src/universes/_template): the starting point a builder copies for a specced game.

Revised the same night: the coordinator passed on, for Riley, "don't deepen any stand-in; keep the universe contract and module boundaries clean so games drop in". So the earlier plan for more stand-ins (an automaton, an idle game inside the idle game, a locked open-world placeholder) is dropped: the specced games will cover that range.

Each stand-in is minimal: enough play to exercise output, complexity, constants, the build, Refactor and pipes. Neither is the standalone game Riley's bar asks for, and neither should be mistaken for one.

What "drops in" means, as tests: every universe in the registry passes tests/universes/contract.test.ts unchanged (metadata, save and load at every version, garbage input, determinism, one big unattended step matching many small ones, complexity within its cap). Views and samples are found by folder, so a new universe edits only its own folder and one line of src/core/registry.ts.

## D-018 Borrowing between universes: "proficiencies" (2026-11-30, Riley spitballing; undecided)

Riley: "you unlock these sort of code proficiencies in one game, maybe about a mechanic within that sub game, and you can integrate that mechanic in another game [...] Maybe that's a mechanic of the idol of God's computer, but maybe it's not". And: "if one game has like rhythm to it, another game can like have a rhythm system that you unlock because of something in another".
- Not built yet, and not to be built until the mechanic is worked out with Riley (Riley added later that evening: "I don't know how you would actually like get those systems into another game"). The contract leaves room only: the game state holds a list of proficiencies God has, and each universe can read it.
- This replaces the brief's "libraries" as the working name for cross-universe borrowing, and keeps it optional: no universe depends on another to be written or to be fun.

## D-019 Two loops: play inside a game, God developing it (2026-11-30, Riley's framing; matches the brief's Refactor)

Riley: "he is writing a game. And then there's progression within the game from the person playing it. And if you do really well in the game, maybe you like can prestige or something. And then you develop further on that game [...] God has proficiencies in writing code, and then there's like inner loop sort of progression within the games."
- Inner loop: the player's progression inside a universe, which should stand as a game on its own.
- Prestige: doing well (reaching the version's complexity) lets God Refactor the universe, resetting its progress into the next version with new rules. Past the last version, a patch refactor resets for knowledge.
- Outer loop: God's own growth (complexity, Reflection, meta-constants). How God's coding proficiencies tie the two together is still open (D-018).

## D-020 Bots or leaderboards (2026-11-30, Riley: an idea, not planned)

Riley: "We could create bots or potentially leaderboards. That could be fun." Not scheduled. The deterministic core (D-003) makes both cheaper later: a replay of seed plus actions can be verified, and bots can play through the same engine as the balance scripts.

## D-021 Answers passed on for Riley (2026-11-30, the main chat answering on Riley's behalf, at Riley's request)

Riley asked the main chat to answer Duet's open questions on Riley's behalf. From what Riley had said:
- **Second universe:** not picked. Game ideas are being drafted now; a separate thread is writing specs for about five universe games, to hand to builders (possibly in parallel) once Riley approves. So: don't deepen any stand-in, and keep the universe contract and module boundaries clean so a specced game drops in without touching the wrapper.
- **Hands or head:** both. His favourites are mostly mastery and skill games plus long-progression worlds (taste.md).
- **Deep or many:** quality per game matters more than count; no deadline.
- **What God wants:** complexity (D-013). The main chat suggested complexity could replace cycles as what universes produce, "if that's cleaner". Duet keeps two numbers: cycles are what the computer spends (means), complexity is what God wants and keeps (the end, never spent). A score you spend from would fall every time you used it, which reads wrong for "what God has made".
- **Sound:** not a goal to build around. Riley's own words were "I don't need my audio ML work to show". Universes still get whatever sound their game needs; a rhythm game needs music.
- **The computer's look** stays Duet's stand-in (D-007) until Riley weighs in.

## D-022 The five specced games, and complexity in each game's own unit (2026-11-30, the roster from the specs thread; the numbers are Duet's, provisional)

The specs thread wrote five universe games for builders, in "God's Computer: universe specs" (a Claude Doc): Number Line (tier 1, rhythm), Momentum (tier 1, momentum runner), Strata (tier 2, mining and crafting), Cooldown (tier 2, lane battler) and Tickworld (tier 3, a world that keeps ticking). Each is built by its own session on its own branch (CLAUDE.md, "Who owns what"). Hello, World stays as the tier 0 tutorial; the Number Line stand-in is replaced wholesale by its builder.

Complexity: each game measures complexity in its own unit, whatever suits it, capped per version. The computer scales it to God's complexity by tier: a universe at its final cap is worth COMPLEXITY_POINTS[tier] = 100, 150, 250 or 400 (tiers 0 to 3). So a builder never has to balance against another game, and harder games are worth more to God. Refactor thresholds compare the raw number; God's complexity and Reflection use the scaled one. The points are provisional until the balance harness runs each game's bots.

## D-023 Fast games: fine steps, stamped inputs, pause on blur, bots, solo runs (2026-11-30, the specs' asks for the wrapper)

- **Fine steps:** a universe with `realtime: { hz }` gets `simulate` with dt = 1/hz exactly while it's open, whatever the computer's step; what's left over carries in the slot's `lag`. Unattended (background, offline), it gets any dt, and one big step must match many small ones, as for every universe. The screen steps the whole computer at the open universe's rate.
- **Stamped inputs:** every action from the screen carries `at`, the real seconds since the last step; the universe reads it as `ctx.sinceStep` (plus any lag), clamped to one step. A replay is the seed, the setup and each input with its time.
- **Pause on blur:** a universe with fine steps or an `onFocusChange` hook pauses when the window loses focus, and is told; idle universes keep running. A pause is runtime only, never saved. Time away counts as looking away.
- **Bots:** `sim.bots`, each `decide(state, ctx, rng, view) → inputs`. They play only through `act`, so the same bot drives the balance script, CI and e2e (`runBot` alone, `playInComputer` inside the computer). The contract test checks every bot's run replays exactly from JSON.
- **Solo:** one universe without the computer (src/core/solo.ts), stepping by the same rules, for the single-universe page, bot runs and replays.

## D-024 An open universe gets the whole screen (2026-11-30, Riley)

Riley, on the mockups with a game framed by the computer's panels: "the subgames are full games in their own right, and they deserve the full screen, not to be cluttered with idle game chatter around it." So the shell has two modes. The computer is its own screen, for managing programs, the build and God's progress. Opening a universe gives it the whole window; the computer reduces to one small, quiet control to go back, and its panels open only on request, as an overlay over a paused-looking game. No idle-layer chatter (ticking cycles, log lines, upgrade prompts) sits around a game while it's played. The single-universe page is the same game with no computer at all.

## D-025 Shared constants act through each game's own rules (2026-11-30, Riley; the contract shape is Duet's)

Riley, on the mockups: "The constants having random different multipliers per universe doesn't make sense. We set the constants, each universe either benefits from it or not, maybe as a stability factor or a improvement in gameplay quality, for rhythm game, time being faster might be good, or might not."

- A shared constant (TIME, ENTROPY, GRAVITY) is physics God sets once for every program. Each universe reads the value in its own rules (`ctx.shared`), and whether a setting is good for it comes out of play: faster time runs hello.c's loop faster, and makes the rhythm game's notes come faster, which a good player may like and a weaker one won't.
- Gone: the per-universe response curves that multiplied output (`sharedResponses`, `buildMult`), and Reflection's random drift of their ideals. The computer puts no multiplier on output for the build.
- Each universe declares `sharedEffects`: for each constant it reads, one line on what it does there (shown in god.conf) and the range it stays stable in. Past the edge, the universe's own rules decide what breaks (Hello, World builds instability and segfaults). `pastStableEdge` lists who the current build pushes past an edge.
- The contract test checks that every declared constant exists and that an undeclared one changes nothing in play, so no effect is hidden from the player.
- Balance and the profiler measure builds by playing (each game's bots and background rates), instead of reading declared curves. What moves a universe's best setting over time (the brief's "Refactor versions, libraries, Reflection") now has to be a change in its rules, such as a version that handles fast time better; Reflection no longer moves anything at random.
- Hello, World: TIME runs its for loop at 2^TIME (your own keystrokes don't change), stable up to +1; ENTROPY above the default 0.3 garbles characters, which don't count toward the line, stable up to 0.7.
- Riley, later the same evening: "A subsystem of the idle game is the optimization of these constants across the games, mayube you need to get a set of constants optimal for 1 game to progress in it and it is at the detriment of another game which becomes harder, not necessarily by just arbitrarily making it harder, but like if time is a factor, a rhythm game is naturalyl harder if its faster while a grinding game benefits from faster time". So optimizing the build across games is a core subsystem of the idle layer, and the cost to the other games must come from their own rules, never an added penalty. D-025 already works this way; nothing changed.

## D-026 In and out of games constantly; unlocks both ways (2026-11-30, Riley; how the shell does it is Duet's)

Riley: "You should ocnstantly be able to go in and out of games to the main idle game, and set a configuration of constants and jump back into any game with the game affected. Doing things in main game feedbacks unlocks in idle, and vice versa"

How the shell meets it now (D-024's two screens):
- The computer is one tap away from inside any universe at any moment: the corner button, or Escape (or a game's own pause menu, `api.toComputer()`). "Back to <file>" returns. A fast game is paused while the computer is over it; its state is never reset by the hop.
- Any written universe opens from the computer's program list, and its state is as it was left.
- A changed build applies the moment you're back: every universe reads `ctx.shared` in its rules (D-025). Changing the build is a short recompile (a few seconds where running universes pause); whether that pause should fall while you're on the computer instead of after you jump back is a question for the idle-layer design pass.

Unlocks both ways, as the systems stand:
- Games to idle: each game's output compiles into cycles, and its complexity adds to God's, which unlocks new universes and computer features (D-013, D-014).
- Idle to games: cycles buy each game's local constants, the build changes its physics, and Refactor opens its next version (new rules and content).
- Open: richer links (a game milestone unlocking a computer feature, a computer feature unlocking content inside one game) belong to the idle-layer design pass Riley has asked for; the contract will grow a channel for them then rather than guessing now.

## D-027 Changing the build costs cycles (2026-11-30, Riley; the price is Duet's, provisional)

Riley: "Respecing shouldn't be free in the idle game, you have to earn enough currency to do it"

- Changing any shared constant (`setBuild`, and loading a saved preset) costs cycles: for each step any constant moves, 15 seconds of the computer's current income, and never less than 25 cycles a step (`respecPlan` in engine.ts; numbers in computer.ts). A small tweak is cheap; tearing up the whole build costs minutes of earning. Without the cycles, the change is refused and nothing moves.
- Pricing it by income keeps it meaningful from the first build to the late game without a separate currency. Whether it should be its own currency, or cost something the games produce, is for the idle-layer design pass.
- The few seconds of recompile (running universes pause) still follow a paid change. Reflection resets the build to its defaults for free.


## D-028 Tickworld is 2D isometric pixel art made in code (2026-11-30, Tickworld's builder, within Riley's word)

Riley: "2d or 3d doesn't matter to me, whatever is best for development speed and quality". Tickworld's builder chose 2D isometric pixel art on one canvas, every sprite, tile, glyph and panel drawn in code. Reasons (docs/universes/tickworld.md): pixel art made in code reads as hand-made at small sizes where code-made low-poly 3D reads as a tech demo; the whole interface, menus included, is drawn in the same style (taste.md, no generic web look); one canvas scaled by whole pixels is light on a phone. Other universes choose their own look; this binds only Tickworld.

## D-029 Prices by tier (2026-11-30, Duet, PROVISIONAL until the balance harness plays every game)

What writing a universe costs, by tier (D-014: simple to complex). A fully grown universe adds COMPLEXITY_POINTS[tier] to God's complexity (100, 150, 250, 400), so with the beta roster God has at most 900 before tier 3 (Hello World 100, Number Line and Momentum 150 each, Strata and Cooldown 250 each).

| Tier | Universes | Unlock (cycles, complexity) | Background | Memory |
|---|---|---|---|---|
| 0 | Hello World | 5, 0 | 15,000 | 1 |
| 1 | Number Line, Momentum | 3,000 to 5,000, 10 to 12 | 60,000 | 1 |
| 2 | Strata, Cooldown | 25,000 to 40,000, 25 to 30 | 150,000 to 200,000 | 2 |
| 3 | Tickworld | **1,000,000, 120** | **2,000,000** | **3** |

- Tier 3 asks for real time in the tier-1 and tier-2 games (120 is Hello World grown plus a fair share of the others, about an eighth of what's there), not all of them finished: Tickworld's proposed 350 would have demanded nearly everything.
- Memory 3 fits RAM level 2 (1,000,000 cycles); 4 would have needed level 3 at 25,000,000 before Tickworld could run alone in the background.
- Cycles per unit of output stay each game's own call, since only the game knows what its unit is worth.
- Set by hand from the table's pattern, not measured. The generic balance harness (every game's bots inside the computer) replaces them with measured numbers.

## D-030 A universe can keep running on its own page while you're away (2026-11-30, Duet, asked for by Tickworld)

Inside God's Computer, time away is played for universes with background running. On their own page (play.html) games used to wait for the player. A universe that sets `awayProgress: true` now has its time away played on return, unattended and capped like the computer's offline time (8 hours), whether the page was closed (the save carries `savedAt`) or the tab was hidden. The universe is told it was left and then that the player came back (`onFocusChange`), so it reports what happened in its own way. Songs and races leave it unset.

## D-031 The computer is drawn as pixel art, and a new build is paid for when you jump in (2026-11-30, Duet, Riley's approved round 6 look)

Riley approved the round 6 design (the pixel-art desk computer, design/computer-looks on the design branch) and asked for it on the live site. The computer screen is now that design, made in code: pixel fonts built from the design's glyphs (scripts/fonts), sprites drawn on small canvases scaled by whole pixels (src/ui/px), and the panels in src/ui/computer.

- One screen, not tabs: the cartridge bay (written games), the shared-constant faders, the recompile panel, saved builds on floppies, and an Unlocks corkboard (what your play and the computer unlock). On a phone the corkboard is a second panel behind a bottom bar.
- The faders set a draft build. Nothing is paid or applied while you move them; RESUME (or opening a cartridge, or Escape) recompiles with the D-027 price. Short of cycles, you go back on the old build and are told so. Undo puts the faders back on the running build.
- Each cartridge's lamp comes from the stable ranges its game declares: stable, mixed, past the edge, or untouched (it reads no unlocked constant). Whether a setting helps or hurts a game would need a new contract field and waits for the builders.
- The faders are drawn controls with slider semantics (keyboard, pointer, screen reader), keeping Riley's rule against stock controls.

## D-032 The idle layer for the beta: materials, parts, pipes that tune, lamps that measure (2026-11-30, Riley asked for it; the mechanics are Duet's proposal, PROVISIONAL until Riley approves)

Riley: "Now that we have rough versions of games, let's stop developing them for now and focus on the idle game itself, how things flow into and out of subgames, cross-connections and influences, subsystems, and actually interesting idle game complexity. I want to get the idle game in a completed beta state next."

- **The games are paused** as rough proofs of concept. The idle layer works through the contract as it stands (output, status, complexity, local constants, the build), so no game's code changes.
- **Out of the games:** each universe's output is its own material. Its cable on the patch bay goes to the compiler (cycles), to its bin (material), or into another universe (a pipe).
- **Subsystems:** each universe opens one part of the computer, built from cycles plus its material: Toolchain (lines), Clock (beats), Bus (metres), RAM (blocks), Cooling (gold), Scheduler (XP). How high a part goes depends on its universe's peak complexity, so playing a game well is what unlocks its part.
- **Into the games:** a pipe tunes one constant of the target (the port the player picks) past what was bought, more for a stronger flow and a better Bus. That changes play through the target's own rules, and can push it past its stable range. Crashes still leak corruption downstream.
- **Lamps:** stability from declared ranges; with the profiler, Helps or Hurts from the game's unattended output measured under the build against default physics.
- Details and the order of work: docs/idle-design.md.
- Rejected: per-universe multipliers from the build (D-025); cross-game rules that need each game to read new inputs (the games are paused); a separate respec currency (cycles stay the one spendable, D-027).

## D-033 Everything in the idle game is earned (2026-11-30, Riley asked for it; the numbers are Duet's, PROVISIONAL)

Riley: "The idle game should be a real idle game too. You have to earn unlocks and subsystems like constants and games and everything. Right now its all just handed to you."

- **A run starts with the CPU and hello.c.** The corkboard shows only what the run has earned the right to see, and each thing costs cycles or material to take.
- **Games:** only the next universe to write is shown, and from the third one on, writing it also takes material from an older game's bin (Momentum 400 beats, Strata 2,500 metres, Cooldown 2,000 lines, Tickworld 5,000 gold).
- **Constants:** one is shown when a universe is written; the next surfaces after the universe has run a while or reached a share of its complexity, and exposing it costs cycles. Hidden constants can't be bought, piped into or tuned.
- **Subsystems are a chain of installs:** mkdir /bin (patch bay), Open the case (parts), /etc/god.conf and then each fader, a profiler, /bin/sh (pipes). The old automatic unlocks (patch bay with the second universe, faders at a written count) are gone.
- **Reflection** resets installs and exposed constants; whatever was installed or exposed before costs half the next time (meta.known).
- **Save schema 4:** a schema 3 save is granted the installs, faders and exposed constants it had already reached, so nobody loses progress.
- **Pacing** is measured by `npm run whole-run` (four simulated players through the real engine) against balance/run-targets.json; numbers in docs/idle-design.md §0. REFLECT_AT is 400.
- Rejected: a separate unlock currency (cycles and material are enough); hiding the CPU and compiler (the first minutes stay as they were, so the early balance targets still hold).

## D-034 The computer screen says what is what (2026-11-30, Riley asked for it; the layout is Duet's)

Riley: "The subsystems need organized more clearly as what is what, what currency is what, what effects what. Like the config button I don't like for the game. I like the idea of clicking the game, that opens a screen with the upgrades or the ability to click play, so its all unified, the idea of unlocking a game shouldn't be in the list I don't think." And: "Progressive disclosure, keeping content on screens where relevant, rather than having endless numbers on one screen, helpful tooltips on hover, unlocking parts of the UI".

- **The universes grid** has a slot for every universe. Pressing a written one opens its screen: play, its output and where it goes, its upgrades and config.h, and how it connects to the rest. The separate Config button and the bay notes are gone.
- **Writing a universe is in its grey slot,** with what it needs, not a card on the corkboard.
- **The cycles readout opens a ledger** of what earns cycles, what multiplies them and what they're spent on. Material and insight readouts appear only once they exist.
- **The corkboard became the computer board,** grouped by subsystem (hardware, patch bay, parts, god.conf, reflection); each group appears when it unlocks, and the next one is one greyed line.
- **Tips** on hover and keyboard focus everywhere, one bespoke style (no native title).
- The phone tabs are Universes and Computer; the old ?tab= ids still work. ?dialog=ledger and ?dialog=game open those screens for review.
- Details in docs/idle-design.md §7.

## D-035 The economy is declared as data, and the map is drawn from it (2026-11-30, Riley asked for it; the shapes are Duet's)

Riley: "Is there a way to make this sort of like infra as code? Or like, draw these diagrams from code? To avoid drift, have clear tests? and verifiability of subsystems?" Then: "Yes refactor then rework".

- **src/core/economy/kernel.ts** holds the kinds (stat, cost, requirement and gate, purchasable, flow, reset, milestone and the rest); **defs.ts** declares every node of this game as data. The engine runs the declarations; the cycles ledger, the tips and the locked lines read them.
- **docs/economy.md** (Mermaid) and the /economy.html page are generated by `npm run economy`. A unit test fails if the committed map is stale, if an id repeats, if an edge names a missing node, or if a formula reads a node it didn't declare.
- **Every number stayed the same:** the golden ledgers and the whole-run targets passed unchanged through the refactor.
- The design notes behind it live in the Claude Doc "God's Computer: primitives and sight lines".

## D-036 Games are black boxes, and progress runs both ways across the contract (2026-11-30, Riley asked for it; the mechanics are Duet's, PROVISIONAL, no tuning yet)

Riley: "each subgame is a complete game that someone would play on its own, not just like a minigame. Our current games are standins". And: "playing the games has their own progression, but also progress in the games gates progress in the idle game ... progress in the game unlocks things in the idle game, as upgrades for the game within the idle game, or the complexities of all the worlds/game gating progress in the idle game itself."

- **Contract 2.** A game may declare output milestones, tests (achievements) with a `signals()` report, and an idle model (`rate`: while unopened it earns a set rate instead of being simulated). Contract 1 games keep working with defaults.
- **A game's save is its own,** under `games[id]` with its own version and random stream. Reflection keeps it; the computer never edits it. Save schema 5 moves the old fields there.
- **Complexity comes from milestones:** each game's output climbs 8 rungs this run, each worth an equal share of its tier. God's complexity is the sum, plus parts and pipes. The game's own complexity() still sets its refactor thresholds.
- **Games gate the computer:** the requirements `complexityAtLeast`, `gameReaches` and `gamePassed` (and the matching `Unlock` entries for installs) let any gate wait on all the worlds together, on one game's rung or on one of its tests.
- **The computer upgrades games only through declared knobs:** exposing and buying constants, pipes, and a prayer's free level, all inside the knob's range.
- **Three systems:** Reflection milestones (the 1st keeps the CPU, the 2nd the compiler, the 4th the installs; the 3rd opens auto-refactor, the 5th auto-upgrade); tests (+1% cycles each, kept forever); prayers (a seeded event every 3 to 6 minutes once two games are written, at most three waiting, paying a 30 s blessing, a burst of cycles or a free constant level).
- **New kinds:** record, timed effect, event, pool, automator. Automators only do computer actions and run on the 10 s tick, so replays and big steps stay exact.
- Left for later: challenges, a time bank, currency caps, items, a grid. The screens for these systems come with the rework (docs/idle-design.md §8).

## D-037 Memory is an install, and running in the background is a switch on each game's screen (2026-11-30, Riley asked for it; the price is Duet's, PROVISIONAL)

Riley: "should have to unlock memory or background running and integrate stopping/starting background into the game screen."

- **Add memory** is a computer install (12,000 cycles, shown once a game is written). It replaces buying background running per game.
- **The switch is free.** With memory installed, each written game's screen has a background on/off switch. It turns on only if the game fits in memory (MEMORY = 1 + RAM level + parallelism; each game declares its size). Off stops it when closed.
- **One action, `setBackground`,** replaces `buyBackground` and `setResident`; old actions in replays map to it. Gate `gate:background` (memory installed, game written) is on the economy map.
- **Saves (migration 4):** a game counts as in the background only if it was both bought and resident; any save that had background running gets memory installed for free.
- **Pacing:** balance targets all pass (greedy reaches background at 166 s). The whole run's first Reflection now comes at about 53 minutes against a 75 to 120 target; it already did (51) before this change, since the tests and prayers of D-036 add income. Not tuned, as Riley asked; the games are stand-ins.

## D-038 The machine has its own panel: a CLOCK key and generator tiers (2026-11-30, Riley asked for it; the mechanics and numbers are Duet's, PROVISIONAL, not tuned)

Riley: "The idle game should have its own susbsytems and screen beyond just a game selector", and asked for clicks and idle generation beyond plain upgrades.

- **A Machine panel** shares the console with the universes (a Universes | Machine tab row wider than a phone; a third bottom tab on a phone). It appears once the first game is written, so the first screen still has one thing to do. ?tab=machine opens it; the old ?tab=hardware does too.
- **CLOCK** ticks cycles by hand: one press is one second of the CPU, never less than one cycle (`stat:clock`). Presses are counted over every run (`counters.clocks`); a hundred pass a test.
- **Hardware moved there:** the CPU, the compiler and Add memory are bought on the machine. The corkboard keeps the subsystems (patch bay, parts, god.conf, prayers, tests, Reflection) and starts empty, with the patch bay teased.
- **Three generator tiers,** each making the one below it: threads compute cycles (2 a second each, times the cycle multiplier), processes spawn threads (0.1 a second each), cores fork processes (0.05 a second each). Each costs cycles, dearer each time (500 ×1.12, 100,000 ×1.18, 200M ×1.25). Each opens at God's complexity from every world together (10, 60, 200), so the games' progress opens the machine's (D-036).
- **Exact over any step:** rates are fixed within a step and the tiers are integrated in closed form, so time away and big test steps make what small steps would. They keep running during a recompile.
- **A Reflection clears the tiers** with the rest of the computer. Saves gain `computer.tiers` and `counters.clocks`; older saves load with none (no migration needed).
- **On the economy map:** sources `tier:*`, stats `stat:threadRate`, `stat:processRate`, `stat:coreRate` and `stat:clock`, generators `gen:clock`, `gen:threads`, `gen:processes` and `gen:cores`, and purchasables `machine:*` in a new store.
- **Pacing:** the balance bots don't press CLOCK or buy tiers, so every balance target reads as before. A player who uses them goes faster than the targets assume. Not tuned, as Riley asked.

## D-039 Universes first; base reality makes the compute and universes spend it (2026-12-01, Riley's design session of 30 November, from Riley's updated brief)

Riley sent an updated brief (now `docs/brief.md`). Its section "Design session, 30 November" records these as decided, and wins over older text:

- **Positioning.** Each universe should be good enough that someone starts God's Computer just to play it (Riley's bar: Vampire Survivors, Balatro). The idle layer, now called **base reality**, is optional depth with its own deep systems. A player who wants one universe never needs more of base reality than a simple upgrade shop.
- **Two upgrade layers.** Each universe's own screen sells power inside its rules, paid in that universe's own currency, as a standalone release would. Base reality sells the rules themselves (shared constants, rule changes, modules, anything across universes), paid with cycles, insights and other universes' yield.
- **First minutes.** A new player starts in base reality and creates the first universe within 5 to 10 minutes. After that, launch shows a **boot prompt**: boot into any universe, or into base reality.
- **Compute.** Two resources: **FLOPS** (live capacity, allocated across running universes) and **cycles** (stored, spent on upgrades). Each universe has a FLOPS requirement that unlocks it; below it, it won't boot. Base-reality upgrades such as clock speed raise a universe's requirement. **Compute comes from base reality only: universes consume it and never produce it.** Base reality is a deep idle game (generator hierarchies, tuning, builds, challenges).
- **What universes send up** is earned by progress in them, and spent on research, other universes' upgrades, wider constant ranges and generator boosts. Running in the background is an upgrade earned later.
- **Shared constants are abstract forces** (time speed, luck, scarcity, scale), each read in a universe's own way. The pull between universes is that A's best base-reality upgrades need B's output. Universes may run on very different timescales.
- **Universe one is a circuit-wiring roguelike:** draft components, wire a small grid from input to output, survive a forecast stress, and the surviving board becomes a chip for later boards. It is tested first as a toy (6x6 grid, five component types, pulses along wires, one surge). Kill condition: once packaging exists, knowing the board becomes a chip must change how round one is built; if not, a proven loop goes first.

What this overturns or reopens in this log:
- **D-032 and D-029:** a universe's output going to the compiler as cycles, and universes priced in cycles, are overturned (universes never produce compute; a FLOPS requirement gates them). Material, parts and pipes stay until the output type is settled.
- **D-015** stands (active play lives in the universes) but the computer is no longer only a quick optimizing layer: base reality is a deep idle game for the players who want one, and optional for the rest.
- **D-013 and D-036:** complexity built from milestones fits Riley's idea that complexity grows with progress, "possibly through insights"; it stays PROVISIONAL until Riley settles the output type.
- **D-037** fits (background running is earned). Whether a background universe costs FLOPS waits on the compute rules.
- **D-038** fits: CLOCK and the generator tiers are the start of base reality's generator hierarchy and of the proposed opening.
- **D-017:** the stand-in games stay paused; the circuit roguelike comes first. Whether the beta goes broad or deep is Riley's call.

Still Riley's to settle (PROVISIONAL until then): breadth or depth for the beta; the order of the first tests; insights plus yield as the output type; which proposed compute rules to adopt (unallocated FLOPS mining cycles; requirements that scale with what is installed).

## D-040 The circuit toy is a page of its own (2026-12-01, Duet; the toy itself is the brief's)

The brief asks to test universe one as a toy before committing (6x6 grid, five component types, pulses along wires, one surge). It lives at `toy.html` with its code in `src/toys/circuit/`, outside the universe contract and the computer, so the first check (is it satisfying with no goals?) is made on the game alone and the toy can change shape freely. The five parts are wire, splitter, resistor, capacitor and clamp; the rules and numbers are in docs/universes/circuit.md, all untuned. It joins the contract as a universe once it passes the brief's tests.

- Rejected: building it as a universe right away (the contract would add an economy, saves and a bot before we know the toy is fun); a canvas-only page (the board is 36 real buttons over the art, so it works by keyboard and screen reader and the browser tests can play it).

## D-041 The idle game first, with the stand-in games as placeholder universes (2026-12-01, Riley's answers to the four questions of D-039)

Riley: "Let's ignore the development of the circuit game for now. We have that as a potential game to build but lets focus on the idle game now and use our existing games as placeholders. Go on the rest".

- **Base reality comes first.** The work now is the idle game: the start in base reality, the boot prompt, FLOPS and requirements, what universes send up, and base reality's rule shop. The existing games stay paused as they are and stand in as placeholder universes (D-017 stands for them).
- **The circuit roguelike is parked** as a candidate universe. Its toy (D-040) stays on its own page at `toy.html` and in docs/universes/circuit.md, unchanged, untested by players.
- **Output: insights plus yield.** Universes send up insights (discrete, earned at milestones, spent on research and wider constant ranges) and yield (each universe's own currency as a flow, spent on other universes' upgrades and on generator boosts). They no longer send cycles.
- **Compute: both proposed rules.** FLOPS not allocated to a running universe mine cycles. A universe's FLOPS requirement is its base times what is installed on it, and every install has a turn-down setting so a universe can always boot at its minimum.
- **Deferred, not decided:** breadth or depth for the beta, and the order of the first tests. A shared-force test with two placeholder games is still open if it serves the idle game.
- The numbers that come with this are Duet's and PROVISIONAL; nothing is tuned yet.

## D-042 FLOPS: what boots a universe and what mines cycles (2026-12-01, Duet; the rules are the brief's, approved in D-041)

The two compute rules of D-041, as built. Every number here is Duet's and PROVISIONAL.

- **FLOPS are the machine's live capacity.** The CPU adds 1 + its level (Overclock CPU), and every thread adds 2. Processes spawn threads and cores fork processes, as before; the tiers now grow FLOPS, not cycles. The cycle multiplier does not apply to FLOPS.
- **A universe's requirement** is its tier's base (200, 1,500, 12,000, 150,000 FLOPS for tiers 0 to 3, then ×12 a tier) times 1 + 0.1 × the setting of each local constant (a constant set to 3 asks 30% more). Its minimum is every constant at level 0; grants piped in from other universes don't count.
- **Holding and running.** A universe holds its requirement while it is open (even paused) or running in the background. Opening one (boot), switching the background on, and turning a constant up while it holds all need that many FLOPS free. When universes hold more than there is (an old save, a Reflection), each runs at the share there is.
- **Spare FLOPS mine cycles:** 1 cycle a second per FLOP nothing running holds, times the cycle multiplier, worked out exactly over a step while threads grow. CLOCK ticks a second of the CPU's FLOPS, mined, and never less than 1.
- **Writing costs no cycles.** A universe can be written once the machine has its minimum requirement in FLOPS (complexity and material gates stay). `unlock.cycles` stays in the game contract, unread, so the paused games are untouched.
- **The opening.** A new game starts on the machine, with CLOCK, the CPU and threads; processes open after 10 threads. hello.c needs 200 FLOPS. The balance bots write it at about 4.5 minutes for a player pressing 5 keys a second and buying optimally, and 7.5 minutes for a casual one, inside the brief's 5 to 10 minutes. Until universes send up insights and yield, they still compile output to cycles.
- **Targets changed** (balance/targets.json): `writeHelloSec` is 240..600 for greedy and 300..600 for casual (was at most 15). The first constant is timed from writing hello.c (`helloToFirstConstantSec`): at most 90 s greedy, 600 s casual. Turning a constant up now costs FLOPS that would otherwise mine, so a casual player waits until hello.c's output outweighs them.

## D-043 Universes send up insight and yield, never cycles (2026-12-01, Duet; insights plus yield is the brief's, approved in D-041)

What a universe gives back to base reality, as built. Every number here is Duet's and PROVISIONAL.

- **Yield.** Everything a universe makes is kept as its yield, in its own unit (lines, beats, ore…), from the first universe on. There is no compiler and no /bin any more: the Compiler upgrade, `mkdir /bin`, routing a cable and the bins are gone, and old saves drop them. Yield builds parts on the workbench and writes later universes (`WRITE_MATERIAL`). In code it is still `state.materials`; the code calls it `YIELD`, `yieldOf` and `currency:yield`.
- **Cycles come only from the machine:** spare FLOPS mining, and CLOCK. A running universe holds its FLOPS and pays nothing in cycles, so every running universe has an opportunity cost (D-042). The ledger shows each running universe's yield and the cycles its FLOPS would mine.
- **Pipes.** A piped universe's idle output goes down the pipe instead of up as yield; its flow is its yield a second (no longer cycles), and the grant is worked out from that. Output from playing it is still kept as yield. Unpiping sends it up again.
- **Insight from milestones.** Each rung of a universe's ladder pays insight once per version, ever: 1 × the version (`INSIGHT_PER_RUNG`, `rungInsight`). The climb counts output since that version began (`versionOutput`, this run), so a Reflection does not pay the same rungs again; a refactor to a new version starts the climb over, each rung worth more. Paid rungs are kept in `meta.rungs` (`id@vN`) and survive Reflection. The log says so on the rung. Reflection still pays insight for God's complexity, into the same pool.
- **Installs.** The workbench (Open the case) shows with the second universe written; /bin/sh shows once the workbench is in and a third universe is written. The patch bay opens with /bin/sh. Every game screen shows its yield from the start.
- **Reflection milestones.** Reflection 2 now keeps the threads you spawned (it kept the compiler); the cron of Reflection 5 buys CPU, then threads.
- **The game contract.** `cyclesPerOutput` stays, read only by the bots and balance scripts as what a unit of output is worth to a player; the computer never converts output to cycles.
- **Bots.** The balance bots now go to the machine (mining, pressing CLOCK) while what they want next is out of reach, for up to 2 minutes, then play hello.c for at least 1 minute. They put progress first: what makes hello.c send up more, when the machine has the FLOPS for it; then the machine. `balance/targets.json` is unchanged and all of it passes: hello.c written at 279 s (greedy) and 441 s (casual), its first constant 17 s and 25 s later.
- **Whole run (by hand, `npm run whole-run`).** `install:bin` is gone from `balance/run-targets.json`. Measured now, engaged: first Reflection at 89 min and the second 66 min later (both pass); first part at 28 min, first pipe at 240 min (target 100), first refactor at 107 min (target 30..90), longest stretch with nothing new 17 min (target 15). The player who skips parts and pipes reflects at 91 min (target at least 130): with yield kept for everyone, parts and pipes barely speed a run. These are left as they are, for tuning later; the rule shop (base reality's own upgrades, paid in cycles, insight and yield) is where yield is meant to matter more.

## D-044 Base reality's rule shop: ranges widened with insight, top levels paid with another universe's yield (2026-12-01, Duet; the spending of insight and yield is the brief's, approved in D-041)

What base reality sells that no universe's own screen does, as built. Every number here is Duet's and PROVISIONAL (`src/core/rules.ts`).

- **Ranges (insight, research).** A universe's constants open three quarters of their levels to the computer (`RANGE_OPEN`, rounded up). Widening the universe's range opens an eighth more (`RANGE_STEP`); two widenings open every constant fully (`WIDEN_MAX`). A widening costs 3 × (tier + 1) × (widenings so far + 1) insight and is kept through Reflection (`meta.widened`). Grants piped in can still push a constant past its range, as before; levels a save already holds above the range are kept.
- **Pairs (yield).** From half a constant's levels on (`PAIRED_FROM`), each level also costs its universe's pair's yield, as much as the cycle price is worth: the price ÷ the pair's `cyclesPerOutput`, rounded up (`PAIRED_WORTH` = 1). Pairs go both ways: hello.c with Number Line, Momentum with Strata, Cooldown with Tickworld. This is the brief's "A's best base-reality upgrades need B's output", and gives each yield a use of its own. The computer now reads `cyclesPerOutput` for this one price (D-043 had it read by the bots only).
- **Generator boosts paid with yield** are the parts, unchanged: stepwise, and capped by how far their universe has grown.
- **On screen.** A RULES group on the computer opens with the first insight: one card per written universe, with its range and the next widening. A constant at its range says "WIDEN FIRST"; one in its top half says whose yield it also takes.
- **Kernel.** A cost can now pick its currency from what is bought (`currencyOf`) and apply only when something holds (`when`); the map draws the paired cost from the generic yield currency.
- **Bots.** The whole-run bots skip a constant at its range or short of its pair's yield, and widen a universe whose constants have reached its range, before God's own constants. The opening's targets (`balance/targets.json`) are unchanged and pass.
- **A bot bug found on the way.** Since D-043 the whole-run bots valued a constant by the cycles a second it added, which is now always nothing, so they bought no constants at all: D-043's whole-run figures are from players who never edited a constant. They now value a constant by what its universe makes a second, and when the cheapest thing can't be bought (a constant waiting on FLOPS room), they try the next.
- **Whole run (by hand, `npm run whole-run`), measured now.** Engaged: first refactor at 33 min (now passes 30..90), first Reflection at 88 min and the second 69 min later (pass), first part 30 min (pass), first pipe 245 min (target 100), longest stretch with nothing new 22 min (target 15). The player who skips parts and pipes reflects at 96 min (target at least 130). Evenings and idle pass. The bots take hello.c's constants to PRINT_SPEED 5, OUTPUT_RATE 13 and LINE_LENGTH 8: only LINE_LENGTH and Number Line's TEMPO reach their top half, and nothing reaches its range, so no bot widens yet. Nothing is tuned for this; the misses stay as they are.

## D-045 Base reality is the game, and then structure against entropy replaces the computer (2026-12-01, Riley)

Two messages from Riley on 1 December.

At 04:12 UTC, with a screenshot of the live computer screen: "The universes are a subsystem in the base reality game, just another thing to increment and augment systems. The fundamental goal of base reality is number go up (it's an idle game!) but the main screen is about universes not the base game. I hate the panel on the side and the way the different idle game units actually work or progress doesn't make sense. This needs to be a real idle game that has universes as a subsystem not an idle game with universes front and center." Duet answered with a machine proposal (cycles as the headline, a hardware generator ladder, universes as programs that boost it); nothing of it was built.

At 06:21 UTC Riley sent a new brief (saved verbatim in `docs/brief.md`). Its section "Current design: structure against entropy" wins over everything else, the 04:12 machine proposal included.

- **Premise and tone.** God is a force of organization against entropy; the tone is cosmic and sincere. Superseded: God as a quirky programmer, patch notes, commit-message log lines, file names like `hello.c` as the fiction, and the hardware vocabulary (CPU, threads, processes, cores, RAM, compiler, daemons, kernel config).
- **The idle layer is a noise field.** Clicks raise structure locally, entropy erodes it, and structure is the one currency. Generators are structures that make structure, placed on the field. A stabilized region becomes a universe, and its size picks the game. Superseded: the computer screen and its corkboard (D-031, D-034, D-038), FLOPS and cycles and compute requirements (D-042), the machine's CLOCK and generator tiers (D-038), memory as an install and background running as a late unlock (D-006, D-037: universes now run while the player is away), materials, parts, pipes and lamps (D-032), the rule shop (D-044), and the output loop of insight plus yield (D-043; the brief's own proposal is glow and form, Riley's lean is that milestones reward the idle game).
- **Still standing.** Universes are full standalone-quality games (D-024: an open one gets the whole screen); each keeps its own upgrade screen; the simulation-first build, its checks and hosting (D-001 to D-004, D-011, D-012, D-035, D-036's black-box contract). Not revisited by the brief: Refactor and Reflection, shared constants (one candidate: where a universe is founded sets its constants) and the boot prompt.
- **Burn-In is universe one again.** The brief keeps the circuit roguelike as the first universe, which reverses D-041's "the circuit roguelike is parked". Which is built first, the field or Burn-In, is put to Riley.
- **Playing is required.** Playing a universe is required to progress the idle game; after a while it can be automated at a slow rate. A player who only wants one game is still served.
- **Building was paused** until Riley agreed a plan for the field (Riley agreed it the same morning: D-046). The code for the computer stays until the field replaces it, then goes; it remains in git history.

## D-046 The field, stage 1: structure, entropy, seeds and weavers (2026-12-01, Riley's "go with recs"; the rules are Duet's)

At 06:27 UTC Riley answered the plan for the field with "go with recs": build the field first, with the circuit toy as the first universe and full Burn-In after it; anything placed draws on the structure near it, and upgrades draw on the whole field. Riley's prototypes were not in the project, so stage 1 is built from the brief alone. Every number here is Duet's and PROVISIONAL (`src/field/numbers.ts`); nothing is tuned.

- **On its own page first.** `field.html` holds the field until it does enough to replace the computer as the home screen; the computer stays live at `index.html` until then. Samples (`src/field/samples.ts`) are built by playing, like the computer's.
- **The field.** A 64 × 64 grid of loose structure. A click deposits structure (5, doubled per *Stronger hand*) over a disc two cells wide (*Wider hand* adds a cell), heaviest at its centre; nothing that lands off the edge counts.
- **Entropy.** Loose structure halves every 20 s (*Slower entropy* makes it last half again as long, per level) and spreads: each cell moves toward the mean of its four neighbours, so a raised patch blurs and thins at its edges. Spreading moves structure and never makes or loses any; the edges reflect. A source that raises `r` a second settles at about 1.44 × `r` × the half-life, so a field holds what its sources make for about one half-life and a half.
- **Structure is the one currency.** Placing something pays from the loose structure within 6 cells of where it goes, each cell in proportion to what it holds; if there isn't enough there, it can't go there, and the tray says how much is near and how much it needs. Upgrades pay from the whole field the same way.
- **Seeds** are the first structure that makes structure: 1 a second, raised around them, and they never fade (10, ×1.15 each). **Weavers** open at 5 seeds and make the seeds within 5 cells of them grow (each weaver adds 0.05 strength a second to each seed in reach; 250, ×1.25 each). One thing to a cell.
- **Time.** The rules are linear and run in fixed steps of 0.1 s; time away (up to 12 hours) is caught up in 5 s steps when the page opens, and the tray says how the field changed. The noise you see is drawn only, so the rules stay deterministic.
- **Controls.** Click or tap the field to act with the chosen tool (1 Raise, 2 Seed, 3 Weaver, U upgrades); arrow keys move a cursor over the field and Enter acts, for keyboard players. A ring shows the tool's reach and turns red where a placement can't be paid for.
- **Next stages, in order:** stabilizing a region into a universe (paid for at a premium from around it; its size picks the game, the circuit toy the smallest), reservoirs, glow and form from a universe's milestones, then the field becomes the home screen and the computer goes.

## D-047 The field, stage 2: holding a region as a universe, and Burn-In inside it (2026-12-01, Duet, under Riley's "go with recs")

What founding a universe is, as built. The premium's size is the brief's ("have 200, pay 100"); everything else here is Duet's and PROVISIONAL (`UNIVERSE` and `GAMES` in `src/field/numbers.ts`).

- **Founding.** The Universe tool (4) opens once 3 seeds stand on the field. A universe is a disc of radius 3 cells, the smallest size, which hosts Burn-In. A pocket forms only with at least 60 loose structure inside the disc. Holding it costs as much again as it holds, paid from the ring up to 4 cells beyond its edge, each cell in proportion to what it holds; nothing further out is touched. Clicking only on the site fills the disc faster than the ring, so a universe asks for a wide patch raised around it, the brief's over-reach. A site too near the edge, too near another universe or with automata on it can't be held; the tray says which, and how much is inside and around.
- **What it holds is a floor.** The loose structure inside is bound: it never fades, is never spent, and shows as held under the count. The region's face changes from noise to a fixed ordered pattern (an elementary cellular automaton, rule 30), so held order reads differently from glow.
- **It radiates.** A universe raises 0.02 structure a second around itself per unit it holds, so a first universe (about 60) makes about as much as a seed, and grows with it.
- **Its card.** Tapping a universe, with any tool, opens a small card beside it: its game, what it holds and radiates, its milestones and Enter. This is the brief's "small menus attach to local structures".
- **Inside.** Entering shows Burn-In (for now the circuit toy, D-040) over the whole screen with a way back (D-024); the field keeps running underneath. Each universe keeps its own board.
- **The first milestone.** Carrying the signal through the surge (a run that ends HELD) the first time in a universe grows it by half again: it holds and radiates half as much more. It pays once per universe; repeating it pays nothing (the brief: depth, not repetition). This is the brief's "growth" reward and the first way playing a universe moves the field.
- **Not built yet:** larger sizes and their games, reservoirs, form (new things to place, learned inside), tunnelling, and universes running on their own while the player is away. The field's own time already runs while away (D-046), and a universe radiates then too.

## D-048 Reservoirs: a universe shelters loose structure from entropy (2026-12-01, the brief's proposal, built by Duet under Riley's "go with recs")

The brief's reason: "Without this, a decaying currency stops growing minutes after the player leaves, which breaks the idle promise." As built; the numbers are Duet's and PROVISIONAL.

- **Capacity.** A universe's reservoir shelters up to twice what it holds (`UNIVERSE.shelter`), so a universe grown by its game shelters more, as the brief's glow proposes.
- **Filling.** What a universe radiates goes into its reservoir first and spills onto the field around it only once the reservoir is full. Loose structure that spreads into a universe's region is taken in too, while there is room, so seeds placed beside a universe feed it.
- **Sheltered structure never fades and is spendable.** It pays for things placed within reach of its universe (a universe counts when its centre is within reach of the spot), and for upgrades, in proportion like any other structure. It does not pay a new universe's premium, which comes from the open ring around the site (D-047). The count at the top is everything spendable: loose and sheltered. The universe's card shows how full its reservoir is.
- **Time away now settles where play does.** What a source raises during a step is counted net of what fades of it before the step ends, which is exact for any step length. Before this, catching up hours in 5-second steps left the field about 8% short of where it would have settled.

## D-049 The field is the home page; the computer is retired to its own page (2026-12-01, the plan Riley agreed with "go with recs")

- **Home.** `index.html` opens on the field. `field.html` stays as the same page, since it was linked first.
- **The computer** (the screen D-031 to D-044 built) moves to `computer.html`, unchanged and no longer linked from the game. Links into it still land there: `index.html` sends a computer sample, a tab, a dialog, the boot prompt or the dev tools on to `computer.html` with the same query. A save from the computer is not carried over; the field starts fresh.
- **Why the code stays for now.** The paused games' own checks still open their gallery frames through the computer (`tests/e2e/cooldown.spec.ts` loads `index.html?sample=…`), and the paused games' tests aren't to be changed. Removing the computer's code needs Riley's word on those checks first.
- **The gallery** shows the computer's frames from `computer.html` and the field's from `index.html`.

## D-050 Burn-In, universe one in full, and what its milestones do to the field (2026-12-01, the plan Riley agreed with "go with recs"; the rules are Duet's)

The brief's Burn-In ("Universe one: the circuit roguelike") on top of the toy's rules (D-040), as built. Every number is Duet's and PROVISIONAL (`src/burnin/run.ts`, `GAMES`, `LOOM` and `LARGE` in `src/field/numbers.ts`); nothing is tuned. Full rules: `docs/universes/burn-in.md`.

- **A run** is eight rounds from a seed: the same rounds and drafts every time for that seed. Round one is the toy's board with a surge of 8; the surges climb to 24 by round eight. IN and OUT move each round after the first. Rounds two to seven carry one stress each (never the same twice running), round eight two: noise, brownout, heat, twin surge, rush.
- **Rush** (OUT must light by tick 24) is there to break one strategy the simple player found: a chip of a chip of a chip, each half again as tough, wins every surge but adds delay each time.
- **The draft.** Each round opens with three offers of two parts; wire is free. A run starts with a resistor, a capacitor and a clamp in hand. Parts on the board come from hand and go back when taken off; turning one is free.
- **Held boards are sealed into chips.** A chip is one cell, one-way (in at its dot), and turns four ways. It is measured once, the same way for every board: its delay (a lone pulse's trip), gain (the share of the steady signal it passes), cap (the most it lets out) and the largest surge it takes with nothing blown, hardened by half again (`HARDEN`). Heat lowers a chip's tolerance like any part's.
- **Fuses.** A board that fails costs one of three fuses and every part that blew; the rest stay for another try. With no fuses left the run is over; chips and parts go with it, the record and milestones stay, and a new run starts from a new seed in the same universe.
- **RUN settles the round at once**; what plays on the board is a replay. Leaving mid-replay changes nothing, and the milestones it earned are told when the replay ends or the player leaves.
- **Milestones**, each paid once per universe:
  - Hold a round: the universe grows by half again (as D-047's).
  - Hold a round with a chip on the board: its reservoir shelters twice as much.
  - Hold the fifth round: it grows by half again.
  - Seal a chip with two chips in it: looms open on the field, automata that grow weavers (0.02 a second per loom to each weaver within 6 cells; 2000, ×1.3 each).
  - Hold all eight without losing a fuse: entropy slows everywhere, loose structure lasts a quarter longer.
  - Hold the eighth round: a larger region (radius 4, at least 120 inside) can be held as a universe. Its game isn't written yet; its card says so, and it still holds, radiates and shelters.
- **The save** goes to version 3: each Burn-In universe keeps its run. A version 2 save keeps its universes and milestones and starts each one's run fresh, since the toy's board doesn't carry over.
- **The simple player** (`src/burnin/auto.ts`, used by the samples and tests) lays parts in a row from IN and wires round to OUT. Over 40 seeds it finishes some runs and loses others, so the game has room either side of a player who doesn't think.
- **Not built yet:** universes playing on their own while the player is away, Burn-In's own idle layer, and the larger universe's game.

## D-052 The script replaces the field brief for the opening (2026-12-02, Riley's script draft 4; the defaults are Duet's under Riley's "go with its default unless I correct it")

Riley's script, draft 4, now decides how the game opens: God's room, the field (scenes 2 to 4), the first universe and its garden (scenes 5 and 7), with the house walk (scene 6) in the room. Where it disagrees with the field brief and the field built from it (D-045 to D-050), the script wins for the opening. The older field stays at `index.html`; the opening is `opening.html`, built in `src/opening/`.

- **What the script settles** is taken as written: textures on dim grain, free structure that flickers and wears away, held structure that is steady, the generator first and the condenser after, a recipes panel in the field's own pixels, free structure spent first, the player placing machines and the universe, and an empty universe the player seeds before God gets hungry.
- **What the script leaves open** (its gaps table) got a default for each gap, listed against its number in `docs/opening.md`. The main ones: everything free and held goes into the universe and machines survive (gap 16), and the first subgame is a garden that runs as a cellular automaton (gap 23).
- **Every number** is in `src/opening/numbers.ts` and is PROVISIONAL. The script says this version is about tone, look and interaction, not tuning.
- **Not carried over:** the field's economy, its universes and Burn-In (D-047 to D-050) aren't part of the opening. The opening's save is separate (`gods-computer.opening`, version 1).

## D-053 The loop after the opening: tiers, a garden that costs, universes by size (2026-12-02, Riley's answers to the four calls in `docs/after-the-opening.md`; the rules and numbers are Duet's under Riley's "go with its default")

Riley's answers, as written on 2 December: "1. sure 2. yes cost it. 3. game within a universe depends on its size/cost. so you can have multiple unioverses of same size that are same game. 4. prob"

- **Tiers (call 1, yes).** All loose structure is Grain, including what a generator throws. Held tier 1 is Rings, worth 1 a cell. Held tier 2 is Liquid, worth 6 a cell. Blocks are only ever a universe. A third tier waits for a texture.
- **Pressing.** Once tier 2 is unlocked (a garden milestone), each condenser's menu offers PRESS, bought once per condenser like an upgrade. A pressing condenser with a full patch folds its five outermost Rings into the innermost Ring nearest its core, which turns to Liquid worth 6, so nothing is lost; it does this about twice a second, and the five cells freed at the rim take new Rings. Spending takes loose structure first, then Rings from the outside of each patch in, then Liquid; a Liquid cell spent for less than its worth leaves the change behind as Rings.
- **Planting costs structure (call 2, yes).** The three seeds of the opening's guided segment (scene 5) stay free. From scene 7 on, a seed costs held structure (20, then 1.12 times the last), spent from the field while the player is inside.
- **The garden is bounded by its seeds.** A seed makes the ground within 10 cells of it fertile, and the maze grows only on fertile ground, so a garden fills by being planted rather than by itself. The three opening seeds cover about a third of the disc, so scene 7 still shows a garden that has grown. A universe's upgrade, SEEDS+, widens what each later seed makes fertile by 3.
- **A garden's milestones pay the field,** on how much of its disc is grown (the living share of the disc against a full maze's density): a quarter, generators within 40 cells of that universe throw twice as fast; a half, tier 2 is unlocked; three quarters, condensers can reach to 96; full, the large universe's recipe appears. The glow is per universe; the unlocks happen once, the first time any garden gets there.
- **A universe's game is set by its size (call 3).** Every universe of a size plays the same game. Small universes are gardens: after the first (which takes everything, as in the opening), a small universe costs 2000, then 1.5 times the last, so the field is never emptied again. The large universe (a wider disc on the field) plays Burn-In, the circuit game already built; it costs 9000, then 1.5 times the last. A new game comes with each new size.
- **The room comes back (call 4, "prob").** Default: a short scene in God's room the first time each new size is founded. Built on 3 December for the large universe (the first small one is the opening's own): the camera backs out of the monitor to God at his desk; GOD: "Oh. That's a big one."; MOM (from downstairs, muffled): "Are you still on that computer?"; GOD: "It's homework!" and "…Kind of."; then in through the monitor again as scene 1 ends, with no title. The script has no words for this, so the lines are the builder's. It plays once per save, when the first large universe is placed, and is not replayed after a reload; the field keeps running on God's monitor meanwhile. Without WebGL the field just carries on. Frames: `room.html?shot=big-out`, `big-whoa`, `big-mom`, `big-yell`, `big-zoom`; `room.html?size=large` plays it alone; the opening's sample `large-placing` holds the first large universe on the cursor.
- **Inside a small universe** the field's HELD, the next seed's price and how much of the disc has grown show top right, on a bar marked at the milestones; fertile ground shows as a faint dither. A milestone is told once, as a tip, after any tip the scene already shows. A large universe's Burn-In opens over the canvas with a BACK key (and Escape); how ordered it looks from the field is the most rounds one run has held.
- **The save** goes to version 2: each universe keeps its own game. A version 1 save keeps its one garden with the whole disc fertile.
- **Every number** is in `src/opening/numbers.ts` and is PROVISIONAL.
