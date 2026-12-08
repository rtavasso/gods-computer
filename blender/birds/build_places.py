"""Build the Birds habitats: places to stand that you build in step 6.

    python3 blender/birds/build_places.py               # all three
    python3 blender/birds/build_places.py --only=pond
    python3 blender/birds/build_places.py --review      # then Cycles review stills (place_review.py)

Writes public/birds/models/place-meadow.glb (a wildflower meadow at the edge
of a mown path: seedheads, an old worm fence, a lone hawthorn),
place-pond.glb (a boardwalk with a rail at a pond's edge: cattails, lily
pads, a dead snag, a willow on the far bank) and place-woods.glb (a woodland
trail: trunks of every age, a mossy log, a snag with woodpecker holes,
dogwood, a low limb reaching to you), then src/birds/place-perches.ts from
their Perch_* and Slot_* empties (place_perches.py). Each is laid out like
the yard (eyes at glTF 0, 1.6, 0 looking -Z, the seed hand at about -0.13,
1.28, -0.42) and built in a fresh empty scene from seeded, hand-written
geometry and numpy-painted textures, so a rebuild gives the same files.
"""

from __future__ import annotations

import importlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # keep __pycache__ out of the repo
sys.path.insert(0, HERE)

import place_perches  # noqa: E402
import yard_lib  # noqa: E402
import yard_pack  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.dirname(HERE)), "public", "birds", "models")
PLACES = ("meadow", "pond", "woods")
BUDGET = 1.5 * 1024 * 1024


def main(argv: list[str]) -> None:
    os.makedirs(OUT, exist_ok=True)
    only = next((a.split("=", 1)[1].split(",") for a in argv if a.startswith("--only=")), None)
    for name in PLACES:
        if only is not None and name not in only:
            continue
        mod = importlib.import_module(f"place_{name}")
        yard_lib.reset()
        info = mod.build() or {}
        path = os.path.join(OUT, f"place-{name}.glb")
        yard_lib.export_glb(path)
        st = yard_pack.stats(path)
        imgs = ", ".join(f"{k} {v / 1024:.0f}" for k, v in st["images"].items())
        print(f"[places] place-{name}.glb {st['bytes'] / 1024:.1f} KB, {st['tris']} tris, "
              f"geometry {st['geometry'] / 1024:.0f} KB; images (KB): {imgs}")
        if info:
            print(f"[places]   {info}")
        if st["bytes"] > BUDGET:
            raise SystemExit(f"place-{name}.glb is over its 1.5 MB budget")
    if all(os.path.exists(os.path.join(OUT, f"place-{p}.glb")) for p in PLACES):
        counts = place_perches.write()
        print(f"[places] perches {counts} -> src/birds/place-perches.ts")
    else:
        print("[places] not every place file exists yet: place-perches.ts left as it is")
    if "--review" in argv:
        import place_review
        place_review.main([a for a in argv if a.startswith(("--out=", "--only="))] + ["--marks"])


if __name__ == "__main__":
    main(sys.argv[1:])
