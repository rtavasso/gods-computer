"""Review renders for the habitats (meadow, pond, woods): Cycles stills from
the game camera, imported back from the exported .glb files so what is
checked is what ships.

    python3 blender/birds/place_review.py [--out=DIR] [--only=meadow,pond] [--glb=DIR] [--marks]

`--marks` adds a second still with a small coloured ball on every perch
(tree red, fence orange, hedge yellow, near magenta, ground cyan) and the
two slots (white), to check that every perch is in view and sits on
something. Small and quick on purpose (<= 800 px, 32 samples, 2 threads):
the look in the game comes from its own pencil renderer; these check
form, scale, placement and textures.
"""

from __future__ import annotations

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)

import bpy  # noqa: E402

import yard_review as R  # noqa: E402

PLACES = ("meadow", "pond", "woods")
MARK = {"tree": (0.9, 0.1, 0.1), "fence": (1.0, 0.5, 0.0), "hedge": (1.0, 0.9, 0.0),
        "near": (0.9, 0.1, 0.9), "ground": (0.0, 0.9, 0.9), "Slot": (1.0, 1.0, 1.0)}


def marks(objs: list) -> None:
    import bmesh
    mats = {}
    for k, c in MARK.items():
        m = bpy.data.materials.new("mark_" + k)
        m.use_nodes = True
        nt = m.node_tree
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (*c, 1)
        em.inputs["Strength"].default_value = 2.0
        nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs[0])
        mats[k] = m
    for o in objs:
        name = o.name.split(".")[0]
        if name.startswith("Perch_"):
            key = name.split("_")[1]
        elif name.startswith("Slot_"):
            key = "Slot"
        else:
            continue
        me = bpy.data.meshes.new("mk")
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.035 if key == "near" else 0.06)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(mats[key])
        ob = bpy.data.objects.new("mk", me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = o.matrix_world.translation


def deep_cards() -> None:
    """Plant cards stack deep in these places; Cycles' default of 8
    transparent bounces turns the stacks black, which the game never does."""
    bpy.context.scene.cycles.transparent_max_bounces = 96


def views(place: str, glb_dir: str, out: str, with_marks: bool) -> None:
    path = os.path.join(glb_dir, f"place-{place}.glb")
    for tag in ("", "_marks") if with_marks else ("",):
        R.reset()
        objs = R.import_glb(path)
        R.hand_proxies()
        if tag:
            marks(objs)
        R.world_and_sun()
        cam = R.game_camera(16, 10, 58.0)
        cam.rotation_euler = (math.radians(90) - 0.27, 0, 0.11)  # game.ts REST_PITCH, REST_YAW
        R.setup_render(800, 500)
        deep_cards()
        R.render(os.path.join(out, f"{place}_view{tag}.png"))
    # a wider look from a step back and up, to judge the layout
    cam = bpy.context.scene.camera
    cam.location = (0.0, -3.5, 3.2)
    cam.rotation_euler = (math.radians(90 - 14), 0, 0)
    cam.data.angle_y = math.radians(70)
    R.render(os.path.join(out, f"{place}_wide.png"))


def main(argv: list[str]) -> None:
    out = next((a.split("=", 1)[1] for a in argv if a.startswith("--out=")), "/home/user/scratch/review/places")
    only = next((a.split("=", 1)[1].split(",") for a in argv if a.startswith("--only=")), list(PLACES))
    glb = next((a.split("=", 1)[1] for a in argv if a.startswith("--glb=")), R.MODELS)
    os.makedirs(out, exist_ok=True)
    for p in only:
        views(p, glb, out, "--marks" in argv)


if __name__ == "__main__":
    main(sys.argv[1:])
