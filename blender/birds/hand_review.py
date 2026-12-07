"""Review renders for the hands, phone and seeds (Cycles, small, CPU, two threads).

    python3 blender/birds/hand_review.py [out_dir]

Renders the exported files from the game camera (eyes at (0, 1.6, 0) looking
toward -Z, 8 degrees down, 55 degree vertical field of view) at 16:10 and at
portrait 9:19.5, plus close-ups and the `close` clip's end pose. Images go to
/home/user/scratch/review/hands by default (never into the repo).
"""

from __future__ import annotations

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

REPO = os.path.dirname(os.path.dirname(HERE))
MODELS = os.path.join(REPO, "public", "birds", "models")
OUT = "/home/user/scratch/review/hands"


def game_to_blender(p) -> Vector:
    x, y, z = p
    return Vector((x, -z, y))


def reset() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup(samples: int = 24, engine: str = "CYCLES") -> None:
    sc = bpy.context.scene
    sc.render.engine = engine
    if engine == "CYCLES":
        sc.cycles.device = "CPU"
        sc.cycles.samples = samples
        sc.cycles.use_denoising = True
        try:
            sc.cycles.denoiser = "OPENIMAGEDENOISE"
        except Exception:
            pass
        sc.cycles.max_bounces = 6
        sc.cycles.diffuse_bounces = 3
        sc.cycles.glossy_bounces = 2
        sc.cycles.transmission_bounces = 4
        sc.cycles.transparent_max_bounces = 6
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 2
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "AgX"
    try:
        sc.view_settings.look = "AgX - Base Contrast"
    except Exception:
        pass
    world = bpy.data.worlds.new("W")
    sc.world = world
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    sky = nt.nodes.new("ShaderNodeTexSky")
    try:
        sky.sky_type = "NISHITA"
        sky.sun_elevation = math.radians(35)
        sky.sun_rotation = math.radians(200)
        sky.sun_intensity = 0.4
    except Exception:
        pass
    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.3
    # a key light from above-left behind the viewer, and a soft fill
    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = 1.4
    sun.angle = math.radians(6)
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(40), math.radians(-25), math.radians(-30))
    sc.collection.objects.link(so)
    fill = bpy.data.lights.new("Fill", "AREA")
    fill.energy = 5
    fill.size = 1.5
    fo = bpy.data.objects.new("Fill", fill)
    fo.location = (0.6, -0.4, 1.9)
    fo.rotation_euler = (math.radians(50), 0, math.radians(50))
    sc.collection.objects.link(fo)


def ground(z: float = 0.0, color=(0.42, 0.45, 0.36)) -> None:
    me = bpy.data.meshes.new("Ground")
    s = 8.0
    me.from_pydata([(-s, -s, z), (s, -s, z), (s, s, z), (-s, s, z)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new("Ground", me)
    m = bpy.data.materials.new("ground")
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = 0.95
    me.materials.append(m)
    bpy.context.scene.collection.objects.link(ob)


def backdrop(color=(0.33, 0.52, 0.5)) -> None:
    """A big curved card behind the subject (like the teal paper in the great tit reference)."""
    me = bpy.data.meshes.new("Card")
    verts, faces = [], []
    n = 24
    for i in range(n + 1):
        a = i / n * math.pi / 2
        y = 3.0 + 1.0 * math.sin(a)
        z = 0.0 + 1.0 * (1 - math.cos(a))
        verts += [(-4, y - 1.0 + (1 - math.sin(a)) * 0, z), (4, y - 1.0, z)]
    for i in range(n):
        faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    me.from_pydata(verts, [], faces)
    ob = bpy.data.objects.new("Card", me)
    m = bpy.data.materials.new("card")
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = 1.0
    me.materials.append(m)
    bpy.context.scene.collection.objects.link(ob)


def camera(pos, look, vfov_deg: float, w: int, h: int, name: str = "Cam", up=(0, 0, 1)) -> bpy.types.Object:
    sc = bpy.context.scene
    cam = bpy.data.cameras.new(name)
    cam.sensor_fit = "VERTICAL"
    cam.angle_y = math.radians(vfov_deg)
    cam.clip_start = 0.01
    ob = bpy.data.objects.new(name, cam)
    sc.collection.objects.link(ob)
    ob.location = Vector(pos)
    d = (Vector(look) - Vector(pos)).normalized()
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    sc.camera = ob
    sc.render.resolution_x = w
    sc.render.resolution_y = h
    sc.render.resolution_percentage = 100
    return ob


def game_camera(w: int, h: int, down_deg: float = 8.0, vfov: float = 55.0) -> bpy.types.Object:
    eye = game_to_blender((0, 1.6, 0))
    a = math.radians(down_deg)
    look = eye + Vector((0, math.cos(a), -math.sin(a)))
    return camera(eye, look, vfov, w, h, "GameCam")


def render(path: str) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def import_glb(path: str) -> list:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def contact(paths: list[str], out: str, cols: int = 3, label: bool = True, height: int = 420) -> str:
    from PIL import Image, ImageDraw
    ims = []
    for p in paths:
        im = Image.open(p).convert("RGB")
        s = height / im.height
        ims.append(im.resize((max(1, int(im.width * s)), height)))
    rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
    W = max(sum(i.width for i in r) + 8 * (len(r) - 1) for r in rows)
    H = len(rows) * height + 8 * (len(rows) - 1)
    sheet = Image.new("RGB", (W, H), (245, 240, 230))
    y = 0
    k = 0
    for r in rows:
        x = 0
        for im in r:
            sheet.paste(im, (x, y))
            if label:
                ImageDraw.Draw(sheet).text((x + 6, y + 4), os.path.basename(paths[k]), fill=(20, 20, 20))
            x += im.width + 8
            k += 1
        y += height + 8
    sheet.save(out)
    return out


if __name__ == "__main__":
    import hand_review_scenes  # noqa: E402
    hand_review_scenes.main(sys.argv[1:])
