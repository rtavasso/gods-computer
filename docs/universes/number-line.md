# Number Line (`number-line`, file `line.c`)

God's first universe with a clock in it. A one-lane rhythm game: notes are numbers counting down a number line to zero, and the player hits each one as it lands. The universe composes every song itself, cuts the charts from the music, and judges each press to the millisecond. 1D.

Spec: the "1 Number Line" tab of the Claude Doc "God's Computer: universe specs". This page is the rules as built, as numbers, and where they differ from the spec.

Status: v1 ("one line") first playable. Rules in `src/universes/number-line/` (`song.sim.ts` composer, `chart.sim.ts` charts and stars, `setlist.sim.ts` the 12 tracks, `play.sim.ts` judging and scoring, `bot.sim.ts` the timing bots, `sim.ts` the universe), sound in `scheduler.ts` and `synth.ts`, the look in `glyphs.ts` and `art.ts`, screens in `view.ts`. Tests in `tests/universes/number-line*.test.ts` and `tests/e2e/number-line.spec.ts`.

## Core play (v1)

- **Songs from a seed.** A song is a form (intro, verse, chorus, break, outro) of 4/4 bars on a 16th grid, in a key and mode, with a chord progression per section and four voices: drums (kick, snare, hats), bass, a lead built from repeated motifs, and a pad. Harder bands get faster tempos and busier, more syncopated parts. WebAudio plays it from code; there are no samples.
- **Charts from the music.** Each section follows its loudest voice (drums in the intro, bass or snare in the verse, lead in the chorus, long lead notes in the break), thinned to a density and grid set by the difficulty. Long notes become holds. Every note sits on a sound the player hears (checked to 1 ms).
- **The setlist.** 12 tracks in 4 bands of 3, made from the universe's seed. Each track picks a song and a difficulty so it lands near its target rating at the default build: 1.0, 1.05, 1.1 · 1.6, 1.9, 2.25 · 2.85, 3.05, 3.2 · 3.7, 4.05, 4.4 stars. Band 1 is open; 2 clears in a band open the next.
- **Input.** During a song every key is a key (Z and X are the suggested pair; Escape pauses, Tab is left alone), and each finger on the line is a key of its own. Holds are held to their tail. Two keys make streams and taps under a hold playable.
- **Judging.** Perfect, Great, Good, Miss. Great is 2× the Perfect window, Good 3.4×. A press up to 1.5× Good early still takes the note, as a Miss; earlier than that it is ignored. A note not hit by Good after its time is a Miss. Presses are judged at the time they were heard: the run's lag is the audio output latency plus the player's calibrated offset (at most ±800 ms).
- **Score.** 300, 180, 90, 0 per judgement, plus 300 for a hold's tail, times the combo multiplier: one step per 10 hits in a row, up to COMBO_CAP. Accuracy weights the judgements 1, 0.6, 0.3, 0.
- **Health.** A Miss costs 8% at ×1, rising with the multiplier to 40% at ×16. Hits heal 3%, 2.4%, 1.4%; a held tail 3%. Empty health fails the song (it stops). Practice mode never fails and records nothing.
- **Grades.** S at 95% with no miss, A 90%, B 80%, C 70%, else D. PROVISIONAL.
- **Pause.** The game draws its own pause menu (`ownsPause`): Escape or the corner button pauses; resuming counts in for 1.5 s. The lead-in before the first note is at least 2 s.
- **Calibration.** A click track at a fixed tempo; 16 taps asked for, 8 needed, the median is the offset. It is kept on the device (universe settings), never in the save.

## Star ratings and complexity

A rating is the precision a track needs: the timing error σ (ms) at which a human-like player would hit 90% of the notes, and 80% of the hardest stretch. 1★ is σ 64 ms; halving σ adds 2.1 stars. Per-note difficulty reads off-beats, broken pulses, density and short previews. The rating reads the rules in play, so a wider window lowers what a clear is worth and a faster tempo raises it.

Complexity (D-022) is in stars: the rating of the hardest track cleared at grade A or better, never more than its rating under the current rules, capped at 5 in v1.

## Output

Beats. While playing, each judgement adds its accuracy weight times the multiplier, and a held tail adds the multiplier. In the background (`backgroundCost` 60,000 cycles) it plays its setlist to itself: notes per second of the best band cleared × the average best accuracy there × 0.25, with no multiplier.

## Constants (edited from the computer, paid in cycles)

| Constant | Levels | Cost | Notes |
|---|---|---|---|
| TIMING_WINDOW | Perfect ±25, 30, 36, 44, 54, 66, 80, 100, 120 ms | 400×3^n | Wider is easier; every rating drops with it. |
| TEMPO | ×1 to ×2 in steps of 0.125 | 600×3.2^n | More notes a second, higher ratings. Stable to ×1.5 (with TIME). |
| APPROACH | 1.2, 1.4, 1.6, 1.8, 2 s | 300×3^n | Seconds a note is in view. Longer reads easier; ratings drop by (1.2/approach)^0.3. |
| COMBO_CAP | ×2, 3, 4, 6, 8, 12, 16 | 1,500×4^n | Highest multiplier. A miss at a high multiplier costs more health. |

Each is a dial: God can set it anywhere from its base up to the bought level.

## Pushback

- **Speed.** Song speed is TEMPO × 2^TIME (clamped ×0.25 to ×8). Past ×1.5, notes drift off the beat (±40 ms per 0.5× over) and instability builds: a full gauge in 40 s per 0.5× over. It drains in 40 s once back in range. Full, the scheduler crashes: the song stops, output stops, and God restarts line.c. Background runs crash at the exact moment the gauge would fill.
- **Noise.** ENTROPY past 0.6 drifts notes off the music too, up to 60 ms at ENTROPY 1.

## Shared constants (D-025)

- **TIME:** songs play at 2^TIME speed. Stable from −2 to the TIME where TEMPO × 2^TIME reaches ×1.5.
- **ENTROPY:** ghost notes, quiet off-beat snares in the music and in the chart (default 0.3). Stable up to 0.6; past it notes drift.
- **GRAVITY:** notes accelerate toward 0. More pull makes them rush in late: the rating's read factor is 2^(0.15 (g − 1)), g from 0 to 2 (default 1).

## The look

Riley (2026-11-30): no generic web look, no stock components; its own style and its own assets, made in code. Number Line is a printed score in black and red on paper:

- **Its own letters**: numerals and capitals drawn as strokes in code (`glyphs.ts`), a DIN-like face on a 100-unit cap height, used both on the canvas and as inline SVG. Every number, title, heading, label and button is set in it; the page keeps the words themselves, visually hidden, for screen readers and search. Only whole sentences (notes and explanations) are set in a plain text face.
- **Paper** grain generated in code (hash noise and fibres), crop marks at the corners, a vertical colophon, a colour bar and registration marks in the setlist footer.
- **The setlist** is itself a number line of the twelve songs, with a score strip per song (a tick per note, holds as bars, sections marked) and star cells. **Results** and **calibration** are printed sheets: a histogram on a ruler of milliseconds, a tap ledger. The **play screen** is the line, with a giant faint track number behind it.
- Ink #121212, paper #f2eee4, red #e4002b (#c8001f for small text and for fills under paper-coloured text, so it reads at 5.2:1), grey #8a857a (locked tracks only).

## Versions

| Version | Name | Summary | Refactor at | Cap |
|---|---|---|---|---|
| 1 | one line | One lane, taps and holds, 12 tracks in four bands. | 2.2★ | 5 |

refactorAt 2.2 is PROVISIONAL.

## Where this differs from the spec

- Good is 3.4× the Perfect window (spec: 3×), tuned against the balance checks.
- APPROACH only lengthens the preview; a two-sided dial (shorter for more stars) needs a contract change to let a constant go below its base.
- The device offset is kept in universe settings until the computer has a device audio setting.
- Background output leaves out the combo multiplier, so idling never pays like playing.
- Instability comes from speed (TEMPO with TIME), not from a separate gauge per song.
- σ70's 1★ check is measured once it has practised the track (its last 5 of 10 tries): the bots are 45% sloppier on a track they haven't played, fading over a few tries.
- Practice mode (no fail, nothing recorded) is added as the answer to "a failed song stops".
- The 60 fps check gates on the mean frame (under 17.5 ms) and the 99th percentile (under 20 ms), and fails only on a collapse: more than 2% of frames dropped (a frame over 25 ms missed its vsync) or one over 100 ms (spec: no frame over 33 ms). A shared CI runner drops 0 to 14 single frames a minute on runs of the same build, so the drops are logged with every run rather than held to zero.

## Bots and balance

Timing bots at σ 10, 20, 40 and 70 ms play only through `act`, like a person on a keyboard. Their error uses the same per-note difficulty the rating reads; each attempt has a form (lognormal, 0.12) and a 0.3% lapse chance. Checked on three setlists (`tests/universes/number-line-balance.test.ts`): σ20 clears all 12; σ70 clears every 1★ track with at least 80% hits and fails at least one 4★ track; σ40's hit rate falls as stars rise (Spearman ≤ −0.8); σ40 first clears each 3★ track in 2 to 6 tries.
