"""Review renders of the built bird models (Cycles), beside reference photos.

    python3 blender/birds/bird_review.py --only=chickadee [--refs=DIR] [--out=DIR] [--size=360]

Imports public/birds/models/bird-<id>.glb (the shipped file, not the scene that
made it), renders it from the side, three-quarter front, front and above at
rest, then three-quarter and above in the `spread` pose and the side with
`grip`, and writes a contact sheet with up to four reference photos
(refs/<id>/*.jpg; reference photos are only looked at, never shipped).
Output goes to /tmp/birds-review unless --out says otherwise.
"""

from __future__ import annotations

import glob
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

REPO = os.path.dirname(os.path.dirname(HERE))
MODELS = os.path.join(REPO, "public", "birds", "models")


def arg(name: str, default=None):
    return next((a.split("=", 1)[1] for a in sys.argv if a.startswith(f"--{name}=")), default)


def load(sid: str):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 96          # the clips' keys land on whole frames
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, f"bird-{sid}.glb"))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh = next(o for o in bpy.data.objects if o.type == "MESH")
    return arm, mesh


def setup(size: int):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 32
    sc.cycles.use_denoising = True
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 2
    sc.render.resolution_x = size
    sc.render.resolution_y = size
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    sc.world = w
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.78, 0.8, 0.82, 1)
    bg.inputs["Strength"].default_value = 0.55
    key = bpy.data.objects.new("key", bpy.data.lights.new("key", "SUN"))
    key.data.energy = 3.2
    key.data.angle = math.radians(8)
    key.rotation_euler = (math.radians(50), math.radians(-15), math.radians(-35))
    sc.collection.objects.link(key)
    fill = bpy.data.objects.new("fill", bpy.data.lights.new("fill", "SUN"))
    fill.data.energy = 0.7
    fill.rotation_euler = (math.radians(70), math.radians(20), math.radians(150))
    sc.collection.objects.link(fill)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 85
    cam.data.clip_start = 0.005
    return cam


def pose(arm, clip: str | None, frame: int = 0):
    arm.animation_data_create()
    if clip is None:
        arm.animation_data.action = None
        for pb in arm.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
    else:
        arm.animation_data.action = None
        for pb in arm.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
        act = bpy.data.actions.get(clip) or next(a for a in bpy.data.actions if a.name.startswith(clip))
        arm.animation_data.action = act
        try:
            arm.animation_data.action_slot = act.slots[0]
        except Exception:
            pass
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()


def shoot(cam, target: Vector, d: tuple, dist: float, path: str):
    dv = Vector(d).normalized()
    cam.location = target + dv * dist
    cam.rotation_euler = (-dv).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


# Blender axes: the bird faces -y, up is +z, its left is +x.
VIEWS = {
    "side": (-1.0, 0.0, 0.08),         # its right side, facing right in the picture
    "q34": (-0.75, -0.62, 0.28),       # three-quarter front
    "front": (0.0, -1.0, 0.12),
    "top": (-0.25, -0.15, 1.0),
    "back34": (0.6, 0.75, 0.45),
}


def render(sid: str, out: str, size: int) -> list[str]:
    arm, mesh = load(sid)
    cam = setup(size)
    os.makedirs(out, exist_ok=True)
    files = []
    L = float(arm.get("lengthCm", 14)) / 100 if "lengthCm" in arm else 0.14
    for k in ("extras",):
        pass
    target = Vector((0, 0.01, 0.035))
    dist = 0.75
    pose(arm, None)
    bb = [mesh.matrix_world @ Vector(c) for c in mesh.bound_box]
    lo = Vector((min(p.x for p in bb), min(p.y for p in bb), min(p.z for p in bb)))
    hi = Vector((max(p.x for p in bb), max(p.y for p in bb), max(p.z for p in bb)))
    target = (lo + hi) / 2
    span = max(hi - lo)
    dist = span / (2 * math.tan(cam.data.angle / 2)) * 1.15
    for v in ("side", "q34", "front", "top"):
        p = f"{out}/{sid}_{v}.png"
        shoot(cam, target, VIEWS[v], dist, p)
        files.append(p)
    pose(arm, "spread")
    for v in ("q34", "back34"):
        p = f"{out}/{sid}_spread_{v}.png"
        shoot(cam, target + Vector((0, 0, 0.02)), VIEWS[v], dist * 1.5, p)
        files.append(p)
    pose(arm, "grip")
    p = f"{out}/{sid}_grip_side.png"
    shoot(cam, target, VIEWS["side"], dist, p)
    files.append(p)
    # the head, close
    pose(arm, None)
    eyes = [o for o in bpy.data.objects if o.name.startswith("eye_")]
    hc = sum((o.matrix_world.translation for o in eyes), Vector()) / max(len(eyes), 1)
    hc = hc + Vector((0, 0, 0.002)) * (span / 0.1)
    for v in ("side", "q34"):
        p = f"{out}/{sid}_head_{v}.png"
        shoot(cam, hc, VIEWS[v], dist * 0.38, p)
        files.append(p)
    return files


def sheet(sid: str, files: list[str], refs: str | None, out: str, size: int) -> str:
    from PIL import Image, ImageDraw
    ims = [Image.open(f).convert("RGB") for f in files]
    ref_ims = []
    if refs:
        for f in sorted(glob.glob(os.path.join(refs, sid, "*.jpg")))[:4]:
            im = Image.open(f).convert("RGB")
            im.thumbnail((size, size))
            ref_ims.append(im)
    cols = 4
    rows = math.ceil(len(ims) / cols) + (1 if ref_ims else 0)
    S = Image.new("RGB", (cols * size, rows * size), (235, 232, 225))
    for i, im in enumerate(ims):
        S.paste(im, ((i % cols) * size, (i // cols) * size))
    if ref_ims:
        y = (rows - 1) * size
        for i, im in enumerate(ref_ims):
            S.paste(im, (i * size, y))
    ImageDraw.Draw(S).text((4, 4), sid, fill=(0, 0, 0))
    path = os.path.join(out, f"sheet_{sid}.jpg")
    S.save(path, quality=88)
    return path


def main() -> None:
    only = (arg("only") or "").split(",")
    out = arg("out", "/tmp/birds-review")
    size = int(arg("size", "360"))
    refs = arg("refs")
    for sid in only:
        if not sid:
            continue
        files = render(sid, out, size)
        print("[review]", sheet(sid, files, refs, out, size))


if __name__ == "__main__":
    main()
