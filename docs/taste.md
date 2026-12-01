# Taste

Riley's feedback goes here in his own words, dated, with what it changed. Read this before any UI or universe work, and at each milestone.

## Riley's feedback

**2026-11-30**, on bots, leaderboards and how proficiencies might work:
> "We could create bots or potentially leaderboards. That could be fun. And when I talk about proficiencies, we have to think about the actual game mechanic of that. Like, this is the story of God's computer. And so he is writing a game. And then there's progression within the game from the person playing it. And if you do really well in the game, maybe you like can prestige or something. And then you develop further on that game, and maybe like in the development, God is writing sort of code for different systems. And I don't know how you would actually like get those systems into another game. You know, like, we're thinking about this from the perspective of like God's compute. Like, God has proficiencies in writing code, and then there's like inner loop sort of progression within the games. You see what I mean? I don't know how this works together exactly."

What it changed:
- **Two loops:** the player's progression inside a game (inner), and God's proficiency at writing code (outer). Doing really well in a game lets God prestige it and develop it further, which is the Refactor-and-versions model (D-019).
- **How systems move between games is open.** Proficiencies stay unbuilt until that's worked out with Riley (D-018).
- **Bots or leaderboards could be fun** (D-020): an idea, not planned work.


**2026-11-30**, on how universes relate, and the games he's sunk time into:
> "It's possible that like one of the mechanics of the game is that you unlock these sort of code proficiencies in one game, maybe about a mechanic within that sub game, and you can integrate that mechanic in another game, maybe. Or like you unlock a different system in a game if you've unlocked it in another or something. Maybe that's a mechanic of the idol of God's computer, but maybe it's not, you know, like I'm just kind of spitballing. We really want to focus on creating compelling games themselves, not on the idea of like each universe has to be built from the code of the one before it. It's like maybe there's like borrowing of the ideas and concepts and things of like rhythm carries over to another game, but like, you know, we don't want to constrain ourselves in that way. We want like compelling games themselves. Which 3 games have you actually sunk 20 hours into? I've played Speedrunners, which is a racing platformer. I've played Overwatch. I've played CSGO and CSGO Surfing. World of Warcraft, old school RuneScape. Osu, Guitar Hero. Minecraft. League of Legends. So like for these, like these are just like rough things that I've been inspired by. We don't want to constrain ourselves and like require on like the actual code we write to like reuse things, but we can also like, you know, potentially create sort of, if one game has like rhythm to it, another game can like have a rhythm system that you unlock because of something in another, or I don't know."

What it changed:
- **Universes don't have to be built from each other's code**, as a rule of the game or as a rule for how we write them. Compelling standalone games come first (D-014 revised).
- **Borrowing is welcome but undecided:** a "proficiency" earned in one game (a mechanic, like rhythm) might unlock or integrate a system in another. Maybe a computer-layer mechanic, maybe not. The universe contract leaves room for it; it isn't built out yet (D-018).
- **Games he's sunk 20+ hours into:** Speedrunners, Overwatch, CS:GO and CS:GO surfing, World of Warcraft, Old School RuneScape, osu!, Guitar Hero, Minecraft, League of Legends. "Rough things that I've been inspired by."

Duet's reading of that list, to check with Riley, not settled: most of it rewards mechanical skill you can feel improving (osu!, Guitar Hero, surfing, Speedrunners, CS:GO aim); the rest are deep worlds you live in for months (OSRS, WoW, Minecraft) or competitive team games with a high skill ceiling (Overwatch, League). Movement shows up twice (surfing, Speedrunners). Nothing on the list is a menu-driven idle game.


**2026-11-30**, answering Duet's questions about what the universes should be:
> "The games are likely probably going to be developed more simple ones to more complex ones, and we can make that part of the sort of lore and narrative as God gets better at creating or borrows on ideas, or maybe as the library of code that he writes gets larger, that the games get potential to be more complex or something. I don't know exactly. And I want the games to be like stimulating on their own. I want you to be able to just like play them as they are, and the idle game sort of wrapping around multiple games like this is just a cherry on top. It, if anything, makes it more important that each game is individually compelling rather than being thought of like a mini game. He's interested in creating complexity. That's what God wants, and sort of the rules that enable that. I'm not sure what games should be, though. I mean, I've got the idea of like, something as complex as like old school RuneScape or like WoW as one of the games, or something as simple as like a rhythm game or like a 2D style thing, or maybe it's a platformer, or maybe one of them is an idle game within an idle game. Yeah. So I mean, like, when you are actively playing the game, most of your time is going to be spent within the games, the sub games. A little bit of time, obviously, in the idle game to optimize the build or whatever. I don't need my audio ML work to show. Like, it doesn't have to use that at all. Like, trying to shoehorn that in is not the goal. What the goal is to create like a really compelling game. And let's not worry about a deadline right now. Let's just, think about the actual game concepts and worry less about everything else."

What it changed:
- **God wants complexity, and the rules that enable it.** That is the game's goal (D-013). The idle layer's long-run measure becomes the complexity God has created, not cycles.
- **Simple to complex is the arc, and it can be lore.** God gets better, borrows ideas, and his library of code grows; a bigger library lets him write more complex universes (D-014). Riley's "I don't know exactly" means the mechanism is a proposal, not settled.
- **Each universe has to be worth playing on its own.** The idle wrapper is "a cherry on top", which makes each game's own quality matter more, not less.
- **Active play happens inside the universes.** The computer is where you spend "a little bit of time" optimizing the build (D-015). Its panels should be quick to use and get out of the way.
- **The range:** from a rhythm game, a 2D game or a platformer, through an idle game inside the idle game, up to something as complex as Old School RuneScape or WoW. The roster is not settled; concepts are still being worked out with Riley.
- **Audio ML doesn't need to show.** Don't shoehorn it in.
- **No deadline for now** (D-016). Concepts first, everything else second.

**2026-11-30**, after Milestones 1–2 (before playing the preview):
> "I want each game to feel like an actual game that you would just buy standalone, not like a shallow minigame. [...] Can you work autonomously to build this app completely, leaving the complexity of the actual games as scaffold we can develop on, just so you aren't sitting idle while we are working out the subgame ideas"

What it changed:
- The bar for every universe is a standalone game someone would pay for: its own progression, depth, look and versions. A minigame is a failure, even a polished one.
- Build the whole wrapper now (computer, shared constants, connections, Refactor, versions, libraries, Reflection, saves, balance, gallery). Universes are scaffolds behind the contract, designed so each can grow into a full game without changing the wrapper. Their real designs are worked out with Riley.

**2026-11-30**, on the computer-look mockups, where a game sat framed by the computer's panels:
> "Don't like these. Remember the the subgames are full games int heir own right, and they deserve the full screen, not to be cluttered with idle game chatter around it."

What it changed:
- **An open universe takes the whole screen** (D-024). The computer shrinks to one small, quiet way back, and its panels come only when summoned, as an overlay the player opens and closes. Nothing from the idle layer (cycles ticking, log lines, upgrade prompts) sits around a game while it's being played.
- **The computer is its own screen.** You go to it to optimize the build and manage programs, then go back into a game. The two don't share the screen.
- The single-universe page (`play.html`) is the same game with no computer at all.

**2026-11-30**, on the computer-look mockups again, about shared constants:
> "Bench is closest, but still not very close. The constants having random different multipliers per universe doesn't make sense. We set the constants, each universe either benefits from it or not, maybe as a stability factor or a improvement in gameplay quality, for rhythm game, time being faster might be good, or might not."

What it changed (D-025):
- **A shared constant is physics, not a bonus.** God sets it once; each universe reads the value in its own rules, and whether that's good for it comes out of what it does there: faster time means faster notes in the rhythm game, a quicker loop in hello.c, and so on.
- **No hidden multiplier per universe**, and no random drift of one at Reflection.
- **Stability is part of it:** each universe says what range it stays stable in, and its own rules decide what breaks past the edge.

**2026-11-30**, asked what feels off about the computer-look mockups (which showed the current screens):
> "Visual styling, the actual content and structure of what we do in the idle game itself"

What it changed:
- **The idle layer's design isn't settled**, in look or in what the player actually does there. A design pass on what the idle layer is comes later. Until then the core systems stay flexible, and the computer's panels and their layout get no polish beyond working and passing their checks.

**2026-11-30**, on the shapes the idle layer could take:
> "You should ocnstantly be able to go in and out of games to the main idle game, and set a configuration of constants and jump back into any game with the game affected. Doing things in main game feedbacks unlocks in idle, and vice versa"

What it changed (D-026):
- **The hop is constant and cheap.** From inside any game, at any moment, God's Computer is one tap (or Escape) away, and back again; the game waits as it was.
- **The build is felt straight away.** Set the constants on the computer, jump back into any game, and it plays differently.
- **Unlocks flow both ways** between the games and the idle layer.

**2026-11-30**, two more notes on the idle layer:
> "A subsystem of the idle game is the optimization of these constants across the games, mayube you need to get a set of constants optimal for 1 game to progress in it and it is at the detriment of another game which becomes harder, not necessarily by just arbitrarily making it harder, but like if time is a factor, a rhythm game is naturalyl harder if its faster while a grinding game benefits from faster time"

> "Respecing shouldn't be free in the idle game, you have to earn enough currency to do it"

What it changed: optimizing the build across games is a core part of the idle layer, with each game's cost coming from its own rules (D-025); changing the build now costs cycles (D-027).

**2026-11-30**, on the computer-look mockups, round 3:
> "This looks like AI generated website. Like it isn't stylized in an intentional way with its own assets. It feels like generic web dev stuff because it uses all the familiar react components and ingredients. We need bespoke assets and stylings, not a generic web look"

What it changed (a rule for the computer and for every universe's UI):
- **Nothing should read as a website.** No stock component look: no native browser controls (sliders, checkboxes, number boxes, selects) in anything a player sees, no component-library ingredients (rounded cards with one radius, pill buttons, toggles, tabs, toasts, modals that look like any web app's), no system UI font as the face of the game.
- **Bespoke assets, made for this game.** Its own drawn controls, frames, icons, cursors, type treatment and sound, made in code where that suits (taste.md, "styles that suit code-made assets"). Each universe's UI, menus included, is drawn in that universe's own style, not in shared web chrome.
- **Intentional styling:** every visual choice should come from the game's fiction (God's machine, the universe's world), not from a web default. If a piece looks the way it does because that's how the browser or a component kit draws it, it's wrong.
- The shell's chrome is built only from the game's own primitives (one set of drawn controls, themed from one place) so the identity Riley picks can replace the placeholder without touching every panel.

## From the brief (Riley, 2026-11-29)

- The computer's interface is the brand: it appears in every screenshot, trailer and store page, so it needs a real identity even though its job is menus and numbers.
- Each universe looks different; the variety is part of the appeal. Complexity, fun and beauty grow as you progress.
- Tone to explore: programmer humour (commit messages, changelogs, patch notes, bug reports filed by inhabitants), God as a relatable developer, inhabitants who notice when the rules change.
- The shared-constant optimizing feeling is central.
- Styles that suit code-made assets first: flat-shaded low-poly, geometric or vector, voxel, shader-heavy, abstract, pixel art made in code.

## Reference games

Games Riley has sunk 20+ hours into (2026-11-30): Speedrunners, Overwatch, CS:GO and CS:GO surfing, World of Warcraft, Old School RuneScape, osu!, Guitar Hero, Minecraft, League of Legends. Earlier the same day he named a range: Old School RuneScape and WoW as the most complex a universe might get; a rhythm game, a 2D game or a platformer as the simplest; an idle game inside the idle game. What hooked him in each is still to ask. Duet's working references for the idle layer's feel, to confirm with him: Universal Paperclips (a text-first interface that keeps revealing new systems), Antimatter Dimensions (clean big-number presentation and layered prestige), Kittens Game (dense but readable panels).

## Patterns to avoid (Duet's list, until Riley adds his)

- Purple-to-blue gradients, glassmorphism, frosted panels, neon glow, drop shadows on everything.
- Emoji as icons, sparkle icons, "AI" magic-wand motifs.
- Every element a rounded card with the same radius; pill buttons everywhere.
- Generic dashboard chrome: KPI tiles, donut charts, sidebars with icon rails.
- Fake terminal clichés: green-on-black matrix rain, typing effects that slow the player down, scanlines over UI text.
- Numbers that jitter in width (use tabular figures), and numbers shown as NaN, Infinity or 1e+308.
- Long tooltips standing in for clear labels. Each panel should show what the player can decide right now.

**2026-12-01**, on the live computer screen (with a screenshot):
> "I really dislike the organization of this and what its communicating the base reality is not about the universes. The universes are a subsystem in the base reality game, just another thing to increment and augment systems. The fundamental goal of base reality is number go up (it's an idle game!) but the main screen is about universes not the base game. I hate the panel on the side and the way the different idle game units actually work or progress doesn't make sense."

What it changed: the idle layer is a real idle game in its own right, with its number going up on the home screen and universes as one subsystem in it; no side panel. Two hours later Riley's new brief replaced the computer with the noise field (D-045), and its tone is cosmic and sincere, which retires the programmer humour listed under "From the brief" below.
