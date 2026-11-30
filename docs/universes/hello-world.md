# Hello, World (`hello-world`, file `hello.c`)

God's first program, with almost nothing in it. 0D/1D. Tutorial and joke: it teaches the loop (play a universe, compile its output into cycles, edit its constants from the computer) in the first minute.

Status: v1 ("putchar") built in Milestone 2. Rules in `src/universes/hello-world/sim.ts`, view in `view.ts`, tests in `tests/unit/hello-world.test.ts`.

## Core play (v1)

- A teletype on green-bar tractor paper. Each key press or tap prints the next character of "Hello, World!". A finished line goes to stdout.
- Every character typed is one **byte**, the universe's own currency.
- Bytes buy a **better keyboard** (+1 character per keystroke; 10×1.5^n bytes, max 60) and a **`for (;;) putchar`** loop (+1 character per second, typed by itself while the program runs; 25×1.45^n bytes, max 120).
- Keyboard input: any printable key types (no repeats, no modifiers, not while a field or dialog has focus). Pointer: the on-screen TYPE key.

## Output

stdout lines per second = characters per second ÷ LINE_LENGTH × OUTPUT_RATE. The computer compiles each line into cycles (2 per line at compiler level 0, +25% per compiler level). See D-005: this conversion is a placeholder for what universes really produce.

## Constants (edited from the computer, paid in cycles)

| Constant | Value | Cost | Notes |
|---|---|---|---|
| PRINT_SPEED | 1 + level (max 15) | 50×4^n | Multiplies characters per keystroke and per loop tick. Stable 1–6. |
| OUTPUT_RATE | 2^level (max 2^40) | 1,000×12^n | Lines sent to stdout per finished line. |
| LINE_LENGTH | 13 − level (min 1) | 400×3.2^n | How much of "Hello, World!" counts as a line. Displays the truncated string. |

Each is a dial: God can set it anywhere from its base up to the bought level.

## Pushback: fine-tuning

PRINT_SPEED past 6 runs faster but builds instability at 5 × (speed − 6)^1.5 per second; inside the stable range it sheds 20 per second. At 100 the program segfaults: output stops, a bug report from the inhabitants lands in `git log`, and God has to press RESTART. Offline and background runs crash the same way at the exact moment the gauge would fill, so leaving an unstable universe running unattended costs you.

## Background running

`nohup ./hello &`: 15,000 cycles, once. After it, hello.c keeps running (loop only, no typing) when closed and while away.

## Versions (proposal, Milestone 4)

v1 putchar (a single fixed string) → v2 printf (format strings: a template with slots God fills) → v3 a tiny language (God's first interpreter). Each Refactor should come quickly here, since the universe is simple (brief, "Refactor: timescales differ by universe").

## Connections (proposal, Milestone 3+)

Its stdout could seed the Number Line's notes (one character per beat). Not decided.

## Shared constants

Read straight into the rules (D-025); no multiplier from the build.

- **TIME:** the for loop runs on hello.c's clock, so it types 2^TIME times as fast. Your own keystrokes are your time and don't change. Stable from −2 to +1; past +1 the terminal can't keep up and instability builds (4 per point past, through the same curve as PRINT_SPEED).
- **ENTROPY:** hello.c shrugs off the default noise (0.3). Above it, 0.8 of each point past 0.3 is the share of characters that come out garbled; they're still bytes but don't count toward the line, and the printout shows them as noise. Stable up to 0.7; past it, noise reaches memory and instability builds (10 per point past). Less noise than 0.3 doesn't help it.
