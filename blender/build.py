"""Rebuild every 3D asset of God's room and house and export it as binary glTF.

    python3 -m pip install bpy        # once (Blender as a Python module)
    python3 blender/build.py          # writes public/models/*.glb

Each asset is built in a fresh empty scene from seeded, hand-written vertex
lists, so a rebuild gives the same files. Add --preview to also render a few
low-resolution stills to /tmp/gods-room-stills (see preview.py). Add
--only=room,house (names from ASSETS) to rebuild just those files.
"""

from __future__ import annotations

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # keep __pycache__ out of the repo
sys.path.insert(0, HERE)

import common  # noqa: E402
import door  # noqa: E402
import god  # noqa: E402
import house  # noqa: E402
import glbpack  # noqa: E402
import mom  # noqa: E402
import room  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "public", "models")

ASSETS = {
    "room": room.build,
    "door": door.build,
    "god": god.build,
    "mom": mom.build,
    "house": house.build,
}


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    total = 0
    only = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--only=")), None)
    for name, build in ASSETS.items():
        if only is not None and name not in only:
            continue
        common.reset()
        build()
        path = os.path.join(OUT, f"{name}.glb")
        common.export_glb(path)
        if name == "god":
            glbpack.pack(path)   # bytes for weights, colours and normals: the only skinned, vertex-coloured model
        size = os.path.getsize(path)
        total += size
        print(f"[build] {name}.glb  {size / 1024:.1f} KB")
    print(f"[build] total {total / 1024:.1f} KB")
    if "--preview" in sys.argv:
        import preview  # noqa: E402
        preview.main([])


if __name__ == "__main__":
    main()
