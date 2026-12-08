"""Build the Birds yard and the items a player can buy for it.

    python3 blender/birds/build_yard.py             # every file below
    python3 blender/birds/build_yard.py --only=yard,birdbath
    python3 blender/birds/build_yard.py --review    # then Cycles review stills

Writes public/birds/models/yard.glb, feeder-tube.glb, feeder-pinecone.glb,
birdhouse.glb, birdbath.glb, trailcam.glb and sponsor-props.glb (yard_props.py:
the watch is fitted to hand-left.glb's wrist, so rebuild it after the hand),
then src/birds/yard-perches.ts from their perch empties (yard_perches.py), so
the sim's perches follow the art. Each model is built in a fresh empty scene from seeded, hand-written
geometry and numpy-painted textures, so a rebuild gives the same files.
"""

from __future__ import annotations

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # keep __pycache__ out of the repo
sys.path.insert(0, HERE)

import yard_items  # noqa: E402
import yard_lib  # noqa: E402
import yard_pack  # noqa: E402
import yard_perches  # noqa: E402
import yard_props  # noqa: E402
import yard_scene  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.dirname(HERE)), "public", "birds", "models")

ASSETS = {
    "yard": yard_scene.build,
    "feeder-tube": yard_items.feeder_tube,
    "feeder-pinecone": yard_items.feeder_pinecone,
    "birdhouse": yard_items.birdhouse,
    "birdbath": yard_items.birdbath,
    "trailcam": yard_items.trailcam,
    "sponsor-props": yard_props.build,
}


def main(argv: list[str]) -> None:
    os.makedirs(OUT, exist_ok=True)
    only = next((a.split("=", 1)[1].split(",") for a in argv if a.startswith("--only=")), None)
    for name, build in ASSETS.items():
        if only is not None and name not in only:
            continue
        yard_lib.reset()
        info = build() or {}
        path = os.path.join(OUT, f"{name}.glb")
        yard_lib.export_glb(path)
        st = yard_pack.stats(path)
        imgs = ", ".join(f"{k} {v / 1024:.0f}" for k, v in st["images"].items())
        print(f"[yard] {name}.glb {st['bytes'] / 1024:.1f} KB, {st['tris']} tris, geometry {st['geometry'] / 1024:.0f} KB; images (KB): {imgs}")
        if info:
            print(f"[yard]   {info}")
    if only is None or {"yard", "feeder-tube", "feeder-pinecone", "birdhouse", "birdbath", "trailcam"} & set(only):
        n = yard_perches.write()
        print(f"[yard] {n} perches -> src/birds/yard-perches.ts")
    if "--review" in argv:
        import yard_review
        yard_review.main([a for a in argv if a.startswith("--out=")])


if __name__ == "__main__":
    main(sys.argv[1:])
