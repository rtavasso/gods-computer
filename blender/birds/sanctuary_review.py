"""Review renders for the sanctuary: Cycles stills of the exported
sanctuary.glb (imported back, so what is checked is what ships) from its
own cameras, with every building in one state (all built, all under
construction, all planned) and the map with a mix.

    python3 blender/birds/sanctuary_review.py [--out=DIR] [--only=map,close]

Small and quick on purpose (<= 900 px, 24 samples, 2 threads). The look in
the game comes from its own pencil renderer; these check form, scale,
placement and textures.
"""

from __future__ import annotations

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import yard_review as R  # noqa: E402

MODEL = os.path.join(os.path.dirname(os.path.dirname(HERE)), "public", "birds", "models", "sanctuary.glb")
IDS = ["cam", "meadow", "hall", "shop", "pond", "woods", "center", "banding"]
STATES = {"built": "Bldg", "scaffold": "Scaffold", "plan": "Plan"}
# a lot partway through the game: a mix of states
MIX = {"cam": "Bldg", "meadow": "Bldg", "hall": "Bldg", "shop": "Scaffold", "pond": "Plan", "woods": "Plan", "center": "Plan",
       "banding": "Plan"}


def load() -> dict:
    R.reset()
    objs = R.import_glb(MODEL)
    return {o.name.split(".")[0]: o for o in objs if o.parent is None}


def show(roots: dict, pick: dict) -> None:
    """Show the Lot and, per building, only the variant in pick (id -> prefix)."""
    def vis(o, on: bool) -> None:
        o.hide_render = not on
        for c in o.children_recursive:
            c.hide_render = not on
    for name, o in roots.items():
        if name.startswith(("Bldg_", "Scaffold_", "Plan_")):
            pre, bid = name.split("_", 1)
            vis(o, pick.get(bid) == pre)


def light() -> None:
    R.world_and_sun(sun_az=-35.0, sun_el=38.0, strength=3.4, sun_color=(1.0, 0.93, 0.82))


def render_cam(roots: dict, cam: str, path: str, w: int, h: int, samples: int = 24) -> None:
    sc = bpy.context.scene
    sc.camera = roots[cam]
    R.setup_render(w, h, samples)
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = -0.5
    R.render(path)


def main(argv: list[str]) -> None:
    out = next((a.split("=", 1)[1] for a in argv if a.startswith("--out=")), "/home/user/scratch/review/sanctuary")
    only = next((a.split("=", 1)[1].split(",") for a in argv if a.startswith("--only=")), ["map", "close"])
    os.makedirs(out, exist_ok=True)
    roots = load()
    light()
    if "map" in only:
        for state, pre in STATES.items():
            show(roots, {k: pre for k in IDS})
            render_cam(roots, "Cam_map", os.path.join(out, f"cy_map_{state}.png"), 900, 600)
        show(roots, MIX)
        render_cam(roots, "Cam_map", os.path.join(out, "cy_map_mix.png"), 900, 600)
    if "close" in only:
        for state, pre in STATES.items():
            show(roots, {k: pre for k in IDS})
            for k in IDS:
                render_cam(roots, f"Cam_{k}", os.path.join(out, f"cy_{k}_{state}.png"), 480, 320, 16)


if __name__ == "__main__":
    main(sys.argv[1:])
