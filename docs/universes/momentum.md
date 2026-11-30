# Momentum (`momentum`, file `momentum.c`)

A 2D speed-racer in the spirit of Speedrunners and surf maps: a small runner on flat-vector courses, built around speed you keep. Spec: the Claude Doc "God's Computer: universe specs", tab "2 Momentum". Riley settled: 2D first for development speed and quality (surf is v3), music generated in code.

Status: v1 ("runner", the first playable) on branch `claude/project-thread-hijvbn`. Rules in `src/universes/momentum/*.sim.ts`, view in `view.ts`, tests in `tests/universes/momentum*.test.ts`, live flows in `tests/e2e/momentum.spec.ts`.

## Files

- `physics.sim.ts`: the runner at a fixed 120 Hz. Only + − × ÷ and sqrt, so a run replays the same everywhere.
- `track.sim.ts`: what a track is (one-sided segment chains, anchors, gates, kill plane, guide line) and its compiled form.
- `race.sim.ts`: one run: countdown, gates and splits, falls and respawns, finish. A run is its track, seed, rules and button changes.
- `route.sim.ts`: following a recorded line by position (the bots, and medal times under changed physics), with the reflexes an imperfect player has (below).
- `medals.sim.ts`: tracks as the game loads them, line marks, medal times.
- `bots.sim.ts`: the four rival bots. `sim.ts`: the universe. `view.ts` (canvas and panels), `ui.ts` (the drawn look), `samples.ts`.
- `tools/tracks.ts` authors the six tracks; `tools/expert.ts` is the expert beam search; `tools/build-tracks.ts` runs it and writes `tracks/data.ts` (about two minutes; cached per track in the OS temp folder).
- `tools/build-par.ts` races the bots and writes `tracks/par.ts`: each track's medal ratios and the bots' line plans (seconds). Run it after build-tracks, or after changing the bots or the physics.

## Movement (v1 numbers)

| | Value |
|---|---|
| Run | 30 m/s² up to 9 m/s; uphill run speed falls by 0.6 × sin(slope) |
| Ground friction, no input | 8 m/s² × FRICTION; faster than run speed bleeds 3 m/s² × FRICTION |
| Brake (input against motion) | 24 × FRICTION + 6 m/s² |
| Slide | friction × 0.2; keeps speed down slopes |
| Jump | 6.5 m/s up (at least 75% of it off a downslope); letting go early halves the rise; 0.1 s coyote time, 0.12 s buffer |
| Wall-jump | 5 m/s out, 6 m/s up; wall slide at most 4 m/s down |
| Air | 40 m/s² × AIR_CONTROL steering, never past run speed by itself; no drag below 25 m/s, then −0.5 × (v − 25) m/s² |
| Grapple | hooks the anchor in reach (GRAPPLE_LENGTH, 7 m) that is above and furthest ahead; a swing keeps its energy exactly; holding a direction pumps it (half of air steering); letting go keeps the velocity |
| Tunnelling | above 40 m/s a wall contact clips through with chance ((v − 40)/40)², drawn from the run's seed |
| Walls | a wall joined to the floor stops the runner at any speed below tunnelling; the start has a wall behind it |
| Out of the world | below the kill plane, 30 m above the track's highest point, or 5 m below a pit's lower lip: respawn at the last checkpoint after 0.6 s |
| Clock | countdown 3 s (1 s on a restart); DNF at 240 s |

## Constants (paid in cycles; PROVISIONAL costs)

| Constant | Value | Cost | Notes |
|---|---|---|---|
| FRICTION | 1.0 − 0.1 × level (0.0 at 10) | 600 × 2.4^n | At 0 a slide down 30° climbs the mirror slope to 99.9% of the height |
| AIR_CONTROL | 0.3 + 0.1 × level (1.5 at 12) | 400 × 2.1^n | |
| GRAPPLE_LENGTH | 7 + 2 × level m (25 at 9) | 500 × 2.2^n | |

A run takes its rules when it starts; a change mid-race applies from the next run (logged as patch notes).

## Shared constants (D-025: they act in the rules)

- **GRAVITY**: the runner falls at 9.8 × GRAVITY m/s². Lighter worlds jump higher and fly further; the Skylight secret (a ledge 3.4 m up) is reachable at 0.7 or less, not at 1.0. Stable 0.3 to 2: below 0.3 runners drift off the top of the world.
- **TIME**: races run at 2^TIME physics seconds per real second (a race at TIME 1 is over in half the real time and twice as hard to react to). Medal times count the universe's own seconds. An unattended runner laps 2^TIME faster, and its crash hazard per real second scales the same way.
- **ENTROPY**: not read in v1. The spec's wind and crumbling are deferred, so ENTROPY changes nothing here (the contract test checks).

## Tracks and medals

Six tracks in two cups (the spec's ten come later). Each ships two recorded lines: the expert's (the beam search: every 3 ticks it tries nine button sets, keeps 1,600 lines) and a calm safe line (no grapple, no slide, jumps only when it must). Skylight also ships the secret's line under GRAVITY 0.5.

| # | Track | Teaches | Expert | Safe |
|---|---|---|---|---|
| 1 | Warm Boot | run, jump gaps, carry speed down slopes | 27.6 s | 52.3 s |
| 2 | Tech Demo | slope boost, a grapple fling, a chimney wall-jump | 20.7 s | 41.6 s |
| 3 | Bubble Sort | rolling bubbles: slide down, jump the crests | 28.8 s | 60.9 s |
| 4 | Pendulum | let go at the bottom of the swing | 26.0 s | 47.0 s |
| 5 | Call Stack | three chimneys, then one long descent | 26.4 s | 39.7 s |
| 6 | Skylight | the long line, and a secret ledge for light worlds | 22.3 s | 37.8 s |

The Skylight secret: at GRAVITY 0.5 the search finds the way up onto the skyway (a ledge 3.4 m above the course), and the line runs across it (13.3 s to its end).

Medal times (PROVISIONAL, a deviation from the spec, which has the expert bot set Gold): the perfect follower of the expert line sets the **Developer** time under the rules a run is raced with (rounded up to 0.01 s). The other medals are fixed shares of it per track, measured by racing the bots on 61 seeds (`tools/build-par.ts`, `tracks/par.ts`):

- **Gold**: the time the mid bot beats one race in five (its 20th percentile), so a mid player needs about five tries (the spec's check 10).
- **Silver**: the mid bot's median.
- **Bronze**: the novice's median.
- Silver is at least 5% behind Gold and Bronze 10% behind Silver.

So when God changes the physics the medals move with the developer time. Today, as shares of the developer time:

| Track | Gold | Silver | Bronze |
|---|---|---|---|
| Warm Boot | 1.40 | 1.55 | 2.00 |
| Tech Demo | 1.43 | 1.68 | 2.43 |
| Bubble Sort | 1.64 | 1.87 | 3.58 |
| Pendulum | 1.76 | 1.85 | 2.34 |
| Call Stack | 1.32 | 1.39 | 2.45 |
| Skylight | 1.30 | 1.37 | 3.06 |

Gold sits at 1.3 to 1.8 times the developer line because the expert line is frame-perfect (it lands on the last centimetre of a lip, then buffers a jump); a player 40 ms late loses that line, not just 40 ms. Silver opens the next track. Medals are sticky.

## Bots (PROVISIONAL skills)

Route followers: each press fires when the runner passes the spot where the expert pressed, shifted by the bot's lateness (normal noise around its delay). Imperfect bots also play by feel where a line can't be followed by place:

- **Let go of a swing** at the rope angle where the expert let go (moved on by their lateness), or when the swing tops out.
- **Pits**: grounded and heading for a pit edge, they look 2 s ahead and jump in the middle of the window that clears it (late by their reaction); falling into one with an anchor in reach, they hook it and swing out.
- **Chimneys**: climb by wall-jumping when the line has them against a wall.
- **Line plans**: through the stretches where the safe line is faster at their skill (found per track by build-par), they take it from the start; after two falls in one stretch they take it anyway.

| Bot | Line | Delay | Jitter (σ) | Release error (σ) |
|---|---|---|---|---|
| novice | safe | 100 ms | 80 ms | 100 ms |
| mid | expert, with its plan | 40 ms | 35 ms | 50 ms |
| good | expert, with its plan | 10 ms | 20 ms | 20 ms |
| perfect | expert | 0 | 0 | 0 |

The view races your best and the novice, mid and good bots as ghosts.

## Output, complexity, idle

- Output: metres run, while racing (focused) and unattended. 1 cycle per metre before compiler upgrades.
- Unattended: metres per second = best average speed over any finished run × 0.25 × 2^TIME.
- Crash: if that best average is above 40 m/s, the background runner tunnels: hazard per second = ((v − 40)/40)² × 0.02 × 2^TIME. The crash comes when accumulated exposure passes a threshold fixed by the seed (0.5 to 2.0), so offline catch-up crashes at the same moment. A crash stops output and logs a bug until the player opens Momentum.
- Complexity: medal points (Bronze 1, Silver 2, Gold 3, Developer 5) per track. v1 holds six tracks: cap 30, Refactor at 15 (PROVISIONAL; the spec's 50 assumes ten tracks).

## Controls

Keyboard: arrows or A/D run, W, Up or Space jump, S, Down or Shift slide, J or mouse grapple, R restart, Esc pause menu; on track select, arrows pick and Enter starts. Gamepad: stick or D-pad, A jump, B/RB/RT grapple, X/LB/LT slide. Touch: the runner runs right by itself; Slide, Hook and Jump buttons. The game draws its own pause menu (with the way back to God's Computer).

## Look and sound

Flat vector silhouettes on a three-layer parallax skyline; the sky and the course's edge light warm from cool blue to orange as speed climbs past about 20 m/s (full at 38); speed lines past 11 m/s; the camera zooms out with speed. Sound is generated in code: blips for jump, wall-jump, hook, landing and checkpoints, and a kick-and-hat pulse whose tempo follows speed (112 to 160 BPM).

Everything around the course is drawn in code too (`ui.ts`), as race telemetry rather than a web page (taste.md, 2026-11-30): plates slanted at the speed lines' 12°, lettering on a fourteen-segment display face and numbers on seven-segment ones (unlit segments show faintly), medals as rank chevrons (one, two, three; Developer a diamond), each track's card art drawn from its own geometry (ground, ledges, anchors, finish), a speed tach from the edge light's cyan to heat, and hexagonal touch pads with drawn glyphs. One monospace face for small text, no browser controls.

## Not in v1

ENTROPY's wind and crumbling floors; SPEED_CAP and BOOST constants; tracks 7 to 10; v2 and v3 (surf).
