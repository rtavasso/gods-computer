# Art source for the computer mockups

Python (Pillow + numpy) that draws the mockups: round 5 in two styles, pixel art and flat-shaded illustration, and round 6, the pixel art at a higher resolution. Run from this folder:

```
python3 -c "from px_scene import *; P='../project/'; desktop().save(P+'px-desktop.png',1); phone().save(P+'px-phone.png',1); phone_unlocks().save(P+'px-phone-unlocks.png',1)"
python3 boards.py ../project
python3 il_scene.py ../project
python3 boards.py ../project illo
python3 px2_scene.py ../project
python3 boards.py ../project px2
```

- `pixlib.py`: canvas, the two bitmap fonts made for the game (5x7 with lowercase, 3x5 caps), dithering, 7-segment readouts.
- `content.py`: what the computer shows (round 4's structure), shared by both styles.
- `px_scene.py`: the pixel-art scenes. PNGs are saved at 1x and scaled up with `image-rendering: pixelated`.
- `strokefont.py`: the illustration's lettering, a monoline stroke font with squarish rounds, drawn as lines so it can be engraved, printed or glow.
- `il_scene.py`: the illustrated scenes, drawn at 3x and scaled down; glows are a blurred layer added on top.
- `headfont.py`: round 6's heading font, a heavy 9-pixel caps face with digits.
- `px2_scene.py`: round 6. Desktop drawn at 720x450 and shown at 2x, phone at 260x563 shown at 1.5x. No 3x5 text; numbers in chunkier 7-segment digits.
