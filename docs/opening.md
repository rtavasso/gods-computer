# The opening, scenes 2 to 7 (2D)

This is the 2D part of the opening as built from Riley's script, draft 4. Scene 1 and scene 6 (God's room and the walk through the house) are the room's (`src/room/`). Everything here is in `src/opening/`. Every number is in `src/opening/numbers.ts` and is PROVISIONAL (D-052): none of it is tuned.

The script's gaps table numbers what a builder would still have to guess. Each default below is listed against its gap. Gaps 1 to 3 and 19 to 21 belong to the room, and gaps 13 and 15 are about the game after the opening, so none of those is answered here.

## How it plays

- **Scene 1.** The room plays first, with this page's canvas on God's monitor showing only dim noise.
- **Scenes 2 to 4.** The field fills the window. Holding the button grows grainy structure that wears away. Machines are bought from a recipes panel. At 1500 total structure the player can make a universe.
- **Scene 5.** Clicking the universe and choosing ENTER zooms in. Inside is an empty garden. The player plants a few seeds, then God gets hungry.
- **Scene 6.** The room walks God through the house while the garden keeps running on the monitor.
- **Scene 7.** Back at the desk, the garden has grown, and the player can add to it. BACK or Escape returns to the field, where the universe now looks more ordered.

## Defaults against the script's gaps

**Gap 4, what free structure looks like (resolved in the script).** It is grown from a speck in the textures, on dim grain over clouds. Hand-grown structure is Grain. Generator specks are Liquid. Held structure is Rings. The universe is Blocks.

**Gap 5, how fast a hand raises structure and how long it lasts.** Free structure wears away from its exposed edges, and a cell with more open sides goes sooner. A blob of about 800 cells lasts about 16 seconds and a speck about 2. A hand held still in one place tops out at about 400 cells, so a bigger blob means moving the hand. Holding grows 80 cells a second within 7 cells of the cursor.

**Gap 6, what held structure looks like.** Held structure is steady, while free structure flickers, most at its open edges. Neither runs as a cellular automaton. Only the garden inside the universe does.

**Gap 7, rows and columns.** These stay dropped, as the script has them. Structure gathers around condensers.

**Gap 8, where the recipe is shown and how much is enough.** The recipes panel sits top right, drawn in the field's own pixels: bitmap font, dark-dot backing, broken grain border. A generator costs 120 and a condenser 160. Each further machine of a kind costs 1.35 times the last.

**Gap 9, what spending looks like.** Spending takes free structure first, from nearest the spot, then held structure, from the outer edge of each condenser's patch. The cells fly to the spot, and the machine is built when they have all arrived. A recipe stays listed after it is bought, so the player can buy more at the rising price.

**Gap 10, when the condenser is offered.** The script's order is kept. LOOSE appears at 30 free cells. The recipes panel appears at 60, half a generator's cost, and lists only the generator. The condenser joins the list once the first generator is built. HELD appears when the first cell is held.

**Gap 11, the first universe's threshold and what the player sees first.** At 1500 total structure (free plus held), a tooltip says "THERE IS ENOUGH HERE FOR A UNIVERSE." and a UNIVERSE recipe appears costing ALL.

**Gap 12, choosing where and the moment of creation.** The player places the universe like any machine. All their structure then spirals into it through a funnel over about 2.6 seconds (at least 60 cells a second), with a breath-in sound.

**Gap 14, the transition into a universe.** It is a 0.9-second zoom on the universe with an ordered-dither dissolve into the garden. Coming back is the same in reverse over 0.7 seconds.

**Gap 16, what the universe consumes.** It consumes everything free and held. Generators and condensers survive and start filling again. Cells that wear away before the funnel reaches them simply lower what it needs.

**Gap 17, a universe's own styling.** It is a dark disc holding a churning blob of saturated Blocks (violet, lime, orange, blue, magenta). As the garden inside fills, the churn settles into ordered sliding bands. A "CLICK IT." tooltip ("TAP IT." on touch) points at it until it is opened. Its menu has ENTER and a greyed "UPGRADE --".

**Gap 18, the guided segment in an empty universe.** The garden starts empty, with dark grain and a dotted rim, and the prompt "PUT SOMETHING IN.". Each tap plants a pulsing 5-by-5 seed. God gets hungry after 3 seeds or 20 seconds, whichever is first, and never within 1.2 seconds of the last seed. If the player planted nothing, three seeds are planted for them so the garden has something to grow.

**Gap 22, how the room's screen becomes the game screen again.** This is mostly left to the room. When its house walk ends, the room is removed and the field canvas fills the window again with a hard cut. The canvas keeps a fixed size while the room is showing it, since the room's monitor texture can't change size.

**Gap 23, the first subgame.** It is something new, a garden: a cellular automaton on a 64-by-64 grid inside a disc, using the Mazectric rule (born with 3 neighbours, survives with 1 to 4). It grows into corridors from small seeds and fills the disc in about 100 generations. Life, Coral, Amoeba and Day & Night were tried and die out from small seeds. It runs 7 generations a second, and it is deterministic for a given seed. On return in scene 7 it has run at least 260 generations, so it has visibly grown. The lines there are "IT GREW WHILE YOU WERE GONE." and "THIS IS A GAME YOU CAN PLAY. CLICK TO ADD LIFE." ("TAP" on touch), until the player plants. A drawn "< BACK" key, or Escape, goes back to the field.

**Gap 24, clicks, holding or both.** Both. A click adds a burst of 6 cells. Holding grows 80 a second, and dragging moves the growth with the hand.

## Other defaults

- **The words.** Field text is terse and sincere, in capitals. The comedy stays in the room.
- **One hint the script doesn't ask for.** If nothing has been grown after 5 seconds, "PRESS AND HOLD." shows at the bottom. The script says nothing about hints, so this may need to go.
- **Pixels.** The field is a fixed world of 512 by 384 cells. A cell is at least 3 CSS pixels on screens under 700 pixels wide and 4 on wider ones, and grows so that about 130 cells fit across a phone and about 340 across a desktop (more if the window is bigger than the world). The view is centred on the world. The universe's Blocks slide in bands: churning and uneven in a new universe, steady and evenly spaced as the garden inside fills.
- **Generator.** It is a pink and gold ring throwing white motes 2.5 a second, 6 to 22 cells away. Each lands as a speck of up to 4 Liquid cells, which are free and wear away like any other. Its upgrade, RATE+, multiplies the rate by 1.5.
- **Condenser.** It is a spiral with a dotted reach circle, radius 14. It pulls loose structure from up to 10 cells beyond its reach, 3 cells a second per cell, at most 60 a second, and the pulled cells swirl in and settle as held Rings. Hand-grown structure inside the reach is held directly. The patch fills from 2 cells out, leaving the spiral clear. Its upgrade, REACH+, adds 4 to the reach, up to 64.
- **Upgrades.** Each machine has one upgrade. It costs 80, then 1.6 times more each time, and is paid the same way as a machine. The menu sits on a dotted line beside the machine, clear of its reach.
- **The settle sound.** It plays a click for each settled piece, at most 12 a second.
- **Time away.** Up to 30 seconds is played out in full. Longer than that, free structure is gone, and each condenser holds what its generators would have landed within its pull, keeping 80% of it, up to what its patch can hold. A garden left running advances 4 generations a second while away, at most 1500.
- **The save.** It is stored in the browser under `gods-computer.opening`, version 1, every 5 seconds and when the tab is hidden. It holds the stage, every cell and machine, what has been revealed, and the garden. A reload after scene 1 resumes where the player was, without the cutscene. `window.godsComputer.exportSave()` and `importSave(text)` move a save as text, and `?reset=1` clears it.
- **No house walk yet.** If the room has no `playHouse`, God's line "I gotta get some food. I'll just leave this open." types out in field pixels, the screen goes dark for 6 seconds, and scene 7 follows.

## For checking

- `opening.html?scene=field`, `?scene=universe` (the empty garden) and `?scene=garden` (scene 7) start at that scene.
- `?sample=<id>` starts at a state reached by playing. The ids are fresh, blob, generator, recipes, condenser, prompt, funnel, universe, universe-menu, empty-universe, garden and ordered.
- `&freeze=1` draws one deterministic frame.
- `?watch=1` plays the whole opening by itself, from the room to the garden and back out, with the house walked and every wrong door opened. Any click or key in the field takes over. CI plays it on every build (`tests/e2e/opening-watch.spec.ts`), and a run started by hand also keeps a video.
- None of these reads or writes the save.
- The gallery's opening frames are `opening-field-<width>-<id>` for each sample.

## After the opening

- The idle loop after the opening and its tiers (gaps 13 and 15) are built as D-053 (`docs/decisions.md`); the proposal it came from is `docs/after-the-opening.md`. Samples of the loop: `pressed`, `garden-paid`, `two-universes`, `large-placing`, `large` and `large-inside`.
- The room comes back once, for a short scene, when the first large universe is placed (D-053; `room.html?size=large`).

## Not built yet

- Keyboard play beyond Escape.
- The universe's upgrade during the opening (it shows greyed; after the opening a small universe offers SEEDS+, D-053).
