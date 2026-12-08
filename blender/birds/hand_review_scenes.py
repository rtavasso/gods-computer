"""The review images for hand-left.glb, phone.glb and seeds.glb (rendered from the exported files).

    python3 blender/birds/build_hands.py --review          # after a build
    python3 blender/birds/hand_review_scenes.py [names]    # only some scenes: game, side, palm, close, phone, seeds

Cycles, CPU, two threads, at most 640 px on the long side and 24 samples, denoised. Images and contact sheets
go to /home/user/scratch/review/hands (never into the repo); the reference photos sit beside the close-ups.
"""

from __future__ import annotations

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import hand_review as R  # noqa: E402

REFS = ["/mnt/user-data/uploads/613068e2-ref-hand-tit.png", "/mnt/user-data/uploads/50efac44-ref-hand-warbler.png"]
OUT = R.OUT


def _scene(models: str, phone: bool = True, seeds: str | None = "Seeds_millet", frame: str = "start",
           ground: bool = True, card: bool = False) -> dict:
    """Load the exported props into a fresh scene (Blender axes: x right, y forward, z up)."""
    R.reset()
    R.setup(24)
    if ground:
        R.ground(0.0, color=(0.16, 0.22, 0.1))
    if card:
        _teal_backdrop()
    objs = {}
    hp = os.path.join(models, "hand-left.glb")
    if os.path.exists(hp):
        for o in R.import_glb(hp):
            objs[o.name] = o
    if phone and os.path.exists(os.path.join(models, "phone.glb")):
        for o in R.import_glb(os.path.join(models, "phone.glb")):
            objs[o.name] = o
    if seeds and os.path.exists(os.path.join(models, "seeds.glb")):
        new = R.import_glb(os.path.join(models, "seeds.glb"))
        for o in new:
            objs[o.name] = o
        for o in new:
            if o.parent is None and o.name != seeds and o.type == "EMPTY" and o.name.startswith("Seeds_"):
                pass
        for o in new:
            if o.name.startswith("Seeds_") and o.name != seeds:
                o.hide_render = True
                for c in o.children_recursive:
                    c.hide_render = True
    rig = next((o for o in objs.values() if o.type == "ARMATURE"), None)
    if rig is not None and rig.animation_data is not None:
        act = bpy.data.actions.get("close") or (bpy.data.actions[0] if bpy.data.actions else None)
        if act is not None:
            rig.animation_data.action = act
            a, b = act.frame_range
            bpy.context.scene.frame_set(int(round(a if frame == "start" else b)))
    bpy.context.view_layer.update()
    if seeds and seeds in objs and "Seeds" in objs:
        pile = objs[seeds]
        pile.parent = None
        pile.matrix_world = objs["Seeds"].matrix_world.copy()
        pile.hide_render = False
        for c in pile.children_recursive:
            c.hide_render = False
    bpy.context.view_layer.update()
    return objs


def _teal_backdrop(colour=(0.16, 0.36, 0.35)) -> None:
    """Seen directly, the world is a plain teal card (like the great tit photo); it still lights as the sky."""
    nt = bpy.context.scene.world.node_tree
    bg = nt.nodes.get("Background")
    src = bg.inputs["Color"].links[0].from_socket
    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Factor"])
    nt.links.new(src, mix.inputs[6])
    mix.inputs[7].default_value = (*(c / 0.3 for c in colour), 1)
    nt.links.new(mix.outputs[2], bg.inputs["Color"])


def _palm(objs: dict) -> Vector:
    return objs["HandLeft"].matrix_world.translation.copy() if "HandLeft" in objs else R.game_to_blender((-0.13, 1.28, -0.42))


def _look(objs: dict, target: Vector, offset, vfov: float, w: int, h: int, name: str) -> None:
    R.camera(target + Vector(offset), target, vfov, w, h, name)


def scene_game(models: str) -> list[str]:
    """From the player's eyes: the game's camera (8 degrees down), and looking further down at the hands."""
    out = []
    objs = _scene(models)
    for tag, (w, h) in (("16x10", (640, 400)), ("9x19.5", (296, 640))):
        for down in (8, 30):
            R.game_camera(w, h, down_deg=down)
            out.append(R.render(os.path.join(OUT, f"game_{tag}_down{down}.png")))
    return out


def scene_side(models: str) -> list[str]:
    """Like the great tit photo: the hand from its little-finger side, palm up, on a teal card."""
    objs = _scene(models, phone=False, card=True, ground=False)
    p = _palm(objs)
    hand = objs["HandLeft"].matrix_world.to_3x3()
    out = []
    # the hand's frame in the world: x toward the little finger, y toward the fingertips, z out of the palm
    rw = _hand_axes()
    d = (rw[0] * 1.0 + rw[2] * 0.22 + rw[1] * 0.05).normalized()
    R.camera(p + d * 0.42 + rw[1] * 0.02, p + rw[1] * 0.02, 32, 640, 400, "Side")
    out.append(R.render(os.path.join(OUT, "close_side.png")))
    d = (rw[0] * 0.55 + rw[2] * 0.75 + rw[1] * 0.35).normalized()
    R.camera(p + d * 0.36, p + rw[1] * 0.015, 34, 520, 640, "Three")
    out.append(R.render(os.path.join(OUT, "close_three.png")))
    return out


def _hand_axes() -> list[Vector]:
    import hand_left as HL
    M = HL.world_rotation()
    return [Vector(M[:, i].tolist()) for i in range(3)]


def scene_palm(models: str) -> list[str]:
    """Skin detail: the palm from above, the fingertips and nails, the thumb."""
    objs = _scene(models, phone=False, seeds=None, card=True, ground=False)
    p = _palm(objs)
    rw = _hand_axes()
    out = []
    R.camera(p + rw[2] * 0.25 + rw[1] * 0.02, p + rw[1] * 0.02, 34, 520, 640, "Palm")
    _up_cam(bpy.context.scene.camera, -rw[2], rw[1])
    out.append(R.render(os.path.join(OUT, "close_palm.png")))
    tip = p + rw[1] * 0.075
    R.camera(tip + (rw[1] * 0.9 - rw[2] * 0.35).normalized() * 0.2, tip, 30, 640, 400, "Nails")
    out.append(R.render(os.path.join(OUT, "close_nails.png")))
    return out


def _up_cam(cam, forward: Vector, up: Vector) -> None:
    f = forward.normalized()
    u = (up - f * up.dot(f)).normalized()
    r = f.cross(u)
    M = Matrix((r, u, -f)).transposed()
    cam.matrix_world = Matrix.Translation(cam.location) @ M.to_4x4()


def scene_close(models: str) -> list[str]:
    """The `close` clip's last frame: a loose fist over the seed."""
    objs = _scene(models, phone=False, frame="end", card=True, ground=False)
    p = _palm(objs)
    rw = _hand_axes()
    out = []
    d = (rw[0] * 1.0 + rw[2] * 0.35 + rw[1] * 0.25).normalized()
    R.camera(p + d * 0.42, p + rw[1] * 0.01, 32, 640, 400, "CloseSide")
    out.append(R.render(os.path.join(OUT, "close_end_side.png")))
    R.game_camera(640, 400, down_deg=30)
    out.append(R.render(os.path.join(OUT, "close_end_game.png")))
    return out


def scene_phone(models: str) -> list[str]:
    objs = _scene(models, seeds=None)
    if "PhoneHand" not in objs:
        return []
    out = []
    pm = objs["PhoneHand"].matrix_world
    c = pm.translation.copy()
    z = (pm.to_3x3() @ Vector((0, -1, 0))).normalized()     # glTF +Z (out of the screen) in Blender axes
    y = (pm.to_3x3() @ Vector((0, 0, 1))).normalized()      # glTF +Y (up the screen)
    x = y.cross(z)
    R.camera(c + z * 0.32, c, 34, 400, 640, "PhoneFront")
    _up_cam(bpy.context.scene.camera, -z, y)
    out.append(R.render(os.path.join(OUT, "phone_front.png")))
    d = (-z * 0.8 + x * 0.6 + y * 0.25).normalized()
    R.camera(c + d * 0.34, c, 34, 640, 400, "PhoneBack")
    _up_cam(bpy.context.scene.camera, -d, y)
    out.append(R.render(os.path.join(OUT, "phone_back.png")))
    d = (z * 0.6 + x * 0.75 + y * 0.1).normalized()
    R.camera(c + d * 0.32, c, 34, 640, 400, "PhoneSide")
    _up_cam(bpy.context.scene.camera, -d, y)
    out.append(R.render(os.path.join(OUT, "phone_side.png")))
    return out


def scene_seeds(models: str) -> list[str]:
    sp = os.path.join(models, "seeds.glb")
    if not os.path.exists(sp):
        return []
    R.reset()
    R.setup(24)
    R.ground(0.0, color=(0.55, 0.5, 0.42))
    objs = {o.name: o for o in R.import_glb(sp)}
    names = [n for n in ("Seeds_millet", "Seeds_sunflower", "Seeds_nyjer", "Seeds_mealworm", "Seeds_golden") if n in objs]
    out = []
    for n in names:
        for m in names:
            objs[m].hide_render = m != n
        o = objs[n]
        c = o.matrix_world.translation.copy() + Vector((0, 0, 0.006))
        R.camera(c + Vector((0, -0.11, 0.085)), c, 30, 480, 400, "Pile")
        out.append(R.render(os.path.join(OUT, f"seeds_{n[6:]}.png")))
    return out


SCENES = {"game": scene_game, "side": scene_side, "palm": scene_palm, "close": scene_close,
          "phone": scene_phone, "seeds": scene_seeds}


def main(models: str = R.MODELS, names: list[str] | None = None) -> None:
    os.makedirs(OUT, exist_ok=True)
    names = names or list(SCENES)
    done = {}
    for n in names:
        done[n] = SCENES[n](models)
        print("review", n, done[n], flush=True)
    sheets = []
    if "side" in done or "palm" in done or "close" in done:
        imgs = [p for p in REFS if os.path.exists(p)]
        for k in ("side", "palm", "close"):
            imgs += done.get(k, [])
        if imgs:
            sheets.append(R.contact(imgs, os.path.join(OUT, "sheet_hand.png"), cols=4, height=360))
    if done.get("game"):
        sheets.append(R.contact(done["game"], os.path.join(OUT, "sheet_game.png"), cols=4, height=400))
    if done.get("phone"):
        sheets.append(R.contact(done["phone"], os.path.join(OUT, "sheet_phone.png"), cols=3, height=400))
    if done.get("seeds"):
        sheets.append(R.contact(done["seeds"], os.path.join(OUT, "sheet_seeds.png"), cols=5, height=300))
    print("sheets", sheets)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    main(R.MODELS, args or None)
