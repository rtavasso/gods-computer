# Taste

Riley's feedback goes here in his own words, dated, with what it changed. Read this before any UI or universe work, and at each milestone.

## Riley's feedback

**2026-11-30**, after Milestones 1–2 (before playing the preview):
> "I want each game to feel like an actual game that you would just buy standalone, not like a shallow minigame. [...] Can you work autonomously to build this app completely, leaving the complexity of the actual games as scaffold we can develop on, just so you aren't sitting idle while we are working out the subgame ideas"

What it changed:
- The bar for every universe is a standalone game someone would pay for: its own progression, depth, look and versions. A minigame is a failure, even a polished one.
- Build the whole wrapper now (computer, shared constants, connections, Refactor, versions, libraries, Reflection, saves, balance, gallery). Universes are scaffolds behind the contract, designed so each can grow into a full game without changing the wrapper. Their real designs are worked out with Riley.

## From the brief (Riley, 2026-11-29)

- The computer's interface is the brand: it appears in every screenshot, trailer and store page, so it needs a real identity even though its job is menus and numbers.
- Each universe looks different; the variety is part of the appeal. Complexity, fun and beauty grow as you progress.
- Tone to explore: programmer humour (commit messages, changelogs, patch notes, bug reports filed by inhabitants), God as a relatable developer, inhabitants who notice when the rules change.
- The shared-constant optimizing feeling is central.
- Styles that suit code-made assets first: flat-shaded low-poly, geometric or vector, voxel, shader-heavy, abstract, pixel art made in code.

## Reference games

None named by Riley yet. Duet's working references for the idle layer's feel, to confirm with him: Universal Paperclips (a text-first interface that keeps revealing new systems), Antimatter Dimensions (clean big-number presentation and layered prestige), Kittens Game (dense but readable panels).

## Patterns to avoid (Duet's list, until Riley adds his)

- Purple-to-blue gradients, glassmorphism, frosted panels, neon glow, drop shadows on everything.
- Emoji as icons, sparkle icons, "AI" magic-wand motifs.
- Every element a rounded card with the same radius; pill buttons everywhere.
- Generic dashboard chrome: KPI tiles, donut charts, sidebars with icon rails.
- Fake terminal clichés: green-on-black matrix rain, typing effects that slow the player down, scanlines over UI text.
- Numbers that jitter in width (use tabular figures), and numbers shown as NaN, Infinity or 1e+308.
- Long tooltips standing in for clear labels. Each panel should show what the player can decide right now.
