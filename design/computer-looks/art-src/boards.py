"""Thin design-canvas boards around the drawn PNGs."""
import os, sys
OUT = sys.argv[1]
TPL = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>
body{{margin:0;background:#000}}
.art{{display:block;width:{w}px;height:{h}px;{render}}}
</style>
</helmet>
<img class="art" src="./{img}" width="{w}" height="{h}" alt="{alt}">
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
  renderVals() {{
    return {{}};
  }}
}}
</script>
</body>
</html>
"""
PIX = "image-rendering:pixelated;image-rendering:crisp-edges"
BOARDS = [
    ("px-desktop", "px-desktop.png", 1440, 900, PIX, "God's Computer in pixel art, desktop",
     "Pixel art: God's computer, a cream console on a desk in the sky. Four game cartridges with lamps for how the build plays in each, three faders for Time, Gravity and Entropy with colored bands where each game plays best, a recompile meter showing 6,000 cycles and a Resume button, unlock cards on a corkboard and saved builds as floppy disks."),
    ("px-phone", "px-phone.png", 390, 844, PIX, "God's Computer in pixel art, phone",
     "Pixel art, phone: the same console stacked: cartridges, three faders side by side, recompile and Resume, saved-build floppies, and Computer and Unlocks keys."),
    ("px-phone-unlocks", "px-phone-unlocks.png", 390, 844, PIX, "God's Computer in pixel art, phone unlocks",
     "Pixel art, phone: the unlocks corkboard, three from your play and three from the computer."),
]
if len(sys.argv) > 2 and sys.argv[2] == "illo":
    BOARDS = [
        ("il-desktop", "il-desktop.png", 1440, 900, "", "God's Computer as an illustration, desktop",
         "Flat-shaded illustration: God's computer, a walnut cabinet with brass plates on a marble desk at dusk. A cream CRT says Momentum paused at the gap. Four game cartridges stand in sockets on top, Momentum pushed in and glowing, with lamps saying whether the build helps or hurts each game. Three brass-rimmed dials for Time, Gravity and Entropy with nixie readouts and colored arcs where each game plays best, a recompile panel with a 6,000-cycle odometer and a red mushroom Resume button, unlocks as luggage tags on a walnut board, and saved builds as punch cards."),
        ("il-phone", "il-phone.png", 390, 844, "", "God's Computer as an illustration, phone",
         "Flat-shaded illustration, phone: the walnut cabinet stacked: brass header with odometers, the CRT line, four cartridges with helps or hurts lamps, three slide rules with nixie readouts and colored bars, recompile with the Resume button, saved builds as punch cards, and Computer and Unlocks keys."),
        ("il-phone-unlocks", "il-phone-unlocks.png", 390, 844, "", "God's Computer as an illustration, phone unlocks",
         "Flat-shaded illustration, phone: the unlocks as luggage tags hanging on a walnut board, three from your play and three from the computer."),
    ]
if len(sys.argv) > 2 and sys.argv[2] == "px2":
    BOARDS = [
        ("px2-desktop", "px2-desktop.png", 1440, 900, PIX, "God's Computer in sharper pixel art, desktop",
         "Pixel art at a higher resolution: God's computer, a cream console on a desk in the sky, with larger lettering. Four game cartridges, Momentum pushed in, each with a lamp and a word for how the build plays there (helps, hurts, mixed) and a line on what changes. Three faders for Time, Gravity and Entropy with seven-segment readouts and colored bands where each game plays best, a recompile panel showing 6,000 of 18,400 cycles and a red Resume button, unlock cards on a corkboard, and saved builds as floppy disks."),
        ("px2-phone", "px2-phone.png", 390, 844, PIX, "God's Computer in sharper pixel art, phone",
         "Pixel art at a higher resolution, phone: the console stacked. Plate and counters, one status line, four cartridges with helps, hurts or mixed lamps and a line per game, three faders side by side, recompile with the Resume button, saved-build floppies, and Computer and Unlocks keys."),
        ("px2-phone-unlocks", "px2-phone-unlocks.png", 390, 844, PIX, "God's Computer in sharper pixel art, phone unlocks",
         "Pixel art at a higher resolution, phone: the unlocks corkboard, three from your play and three from the computer, with progress bars and a Turn on key."),
    ]
for name, img, w, h, render, title, alt in BOARDS:
    open(os.path.join(OUT, name + ".dc.html"), "w").write(TPL.format(title=title, img=img, w=w, h=h, render=render, alt=alt))
print("boards ok")
