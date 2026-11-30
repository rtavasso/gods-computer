# Art source for the computer mockups

Python (Pillow + numpy) that draws the round 5 mockups pixel by pixel. Run from this folder:

```
python3 -c "from px_scene import *; P='../project/'; desktop().save(P+'px-desktop.png',1); phone().save(P+'px-phone.png',1); phone_unlocks().save(P+'px-phone-unlocks.png',1)"
python3 boards.py ../project
```

- `pixlib.py`: canvas, the two bitmap fonts made for the game (5x7 with lowercase, 3x5 caps), dithering, 7-segment readouts.
- `content.py`: what the computer shows (round 4's structure), shared by both styles.
- `px_scene.py`: the pixel-art scenes. PNGs are saved at 1x and scaled up with `image-rendering: pixelated`.
