"""Review renders for the yard: Cycles stills from the game camera with
every bought item placed at its slot (imported back from the exported .glb
files, so what is checked is what ships), and close-ups of each item.

    python3 blender/birds/yard_review.py [--out=DIR] [--only=view,items]

Small and quick on purpose (<= 640 px, 32 samples, 2 threads). The look in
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
from mathutils import Matrix, Vector  # noqa: E402

MODELS = os.path.join(os.path.dirname(os.path.dirname(HERE)), "public", "birds", "models")
ITEMS = {"tube": "feeder-tube", "pinecone": "feeder-pinecone", "house": "birdhouse", "bath": "birdbath", "cam": "trailcam"}


def reset() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(path: str) -> list:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def roots(objs: list) -> list:
    return [o for o in objs if o.parent is None]


def setup_render(w: int, h: int, samples: int = 32) -> None:
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    sc.cycles.max_bounces = 4
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 2
    sc.render.resolution_x = w
    sc.render.resolution_y = h
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "None"
    sc.render.image_settings.file_format = "PNG"


def world_and_sun(sun_az: float = -55.0, sun_el: float = 16.0, strength: float = 3.2, sun_color=(1.0, 0.86, 0.7)) -> None:
    """An early-morning sky: pale warm horizon, soft blue overhead; a low
    warm sun from the left and a little in front."""
    sc = bpy.context.scene
    w = bpy.data.worlds.new("morning")
    sc.world = w
    nt = w.node_tree
    bg = nt.nodes["Background"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    cr = ramp.color_ramp
    cr.elements[0].position = 0.5
    cr.elements[0].color = (0.9, 0.82, 0.7, 1)
    cr.elements[1].position = 0.85
    cr.elements[1].color = (0.36, 0.52, 0.78, 1)
    el = cr.elements.new(0.56)
    el.color = (0.86, 0.84, 0.82, 1)
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.9
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = strength
    sun.color = sun_color
    sun.angle = math.radians(1.5)
    ob = bpy.data.objects.new("sun", sun)
    sc.collection.objects.link(ob)
    az, elv = math.radians(sun_az), math.radians(sun_el)
    d = Vector((math.sin(az) * math.cos(elv), -math.cos(az) * math.cos(elv), math.sin(elv)))  # towards the sun
    ob.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()


def game_camera(aspect_w: int, aspect_h: int, vfov_deg: float = 55.0) -> bpy.types.Object:
    cam = bpy.data.cameras.new("eye")
    cam.sensor_fit = "VERTICAL"
    cam.lens_unit = "FOV"
    cam.angle_y = math.radians(vfov_deg)
    cam.clip_start = 0.05
    cam.clip_end = 200
    ob = bpy.data.objects.new("eye", cam)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = (0, 0, 1.6)
    ob.rotation_euler = (math.radians(90 - 8), 0, 0)
    bpy.context.scene.camera = ob
    return ob


def place_items(yard_objs: list) -> dict:
    """Import each bought item and put its origin on its slot (matching the
    slot's full transform)."""
    slots = {o.name.split(".")[0][5:]: o for o in yard_objs if o.name.startswith("Slot_")}
    placed = {}
    for key, fname in ITEMS.items():
        path = os.path.join(MODELS, fname + ".glb")
        if not os.path.exists(path) or key not in slots:
            continue
        objs = import_glb(path)
        for r in roots(objs):
            r.matrix_world = slots[key].matrix_world @ r.matrix_world
        placed[key] = objs
    return placed


def hand_proxies() -> None:
    """Rough stand-ins for the player's seed hand (with forearm) and phone,
    so the framing can be judged with them in the picture."""
    import bmesh
    m = bpy.data.materials.new("proxy")
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.45, 0.33, 0.27, 1)
    # Blender coordinates: glTF (x, y, z) -> (x, -z, y)
    for loc, size in (((-0.13, 0.42, 1.27), (0.07, 0.1, 0.03)), ((-0.17, 0.25, 1.2), (0.05, 0.16, 0.045)),
                      ((0.17, 0.33, 1.30), (0.04, 0.012, 0.08)), ((0.2, 0.3, 1.22), (0.05, 0.05, 0.06))):
        me = bpy.data.meshes.new("p")
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(m)
        ob = bpy.data.objects.new("proxy", me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = loc
        ob.scale = size


def render(path: str) -> None:
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("[review]", path)


def view_renders(out: str, with_items: bool = True, tag: str = "") -> None:
    reset()
    objs = import_glb(os.path.join(MODELS, "yard.glb"))
    if with_items:
        place_items(objs)
        hand_proxies()
    world_and_sun()
    game_camera(16, 10)
    setup_render(640, 400)
    render(os.path.join(out, f"view_16x10{tag}.png"))
    # portrait: same vertical field of view, and a widened one (the game
    # will likely widen it on a phone so the feeders stay in frame)
    setup_render(296, 640)
    bpy.context.scene.camera.data.angle_y = math.radians(55)
    render(os.path.join(out, f"view_portrait_v55{tag}.png"))
    bpy.context.scene.camera.data.angle_y = math.radians(86)
    render(os.path.join(out, f"view_portrait_v86{tag}.png"))


def closeups(out: str) -> None:
    for key, fname in ITEMS.items():
        path = os.path.join(MODELS, fname + ".glb")
        if not os.path.exists(path):
            continue
        reset()
        objs = import_glb(path)
        world_and_sun(-40, 30, 3.0, (1.0, 0.96, 0.9))
        # frame the item: bounding box of its meshes
        lo = Vector((1e9, 1e9, 1e9))
        hi = -lo
        bpy.context.view_layer.update()
        for o in objs:
            if o.type == "MESH":
                for c in o.bound_box:
                    p = o.matrix_world @ Vector(c)
                    lo = Vector(map(min, lo, p))
                    hi = Vector(map(max, hi, p))
        if key == "house":
            lo.z = max(lo.z, -0.45)
        ctr = (lo + hi) / 2
        size = max(hi - lo)
        cam = bpy.data.cameras.new("c")
        cam.lens = 70
        ob = bpy.data.objects.new("c", cam)
        bpy.context.scene.collection.objects.link(ob)
        bpy.context.scene.camera = ob
        dist = size * 2.3 + 0.1
        d = Vector((0.35, -1.0, 0.16)).normalized()
        ob.location = ctr + d * dist
        ob.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        # a soft ground and backdrop
        me = bpy.data.meshes.new("bg")
        me.from_pydata([(-5, -5, lo.z - 0.002), (5, -5, lo.z - 0.002), (5, 5, lo.z - 0.002), (-5, 5, lo.z - 0.002)], [], [(0, 1, 2, 3)])
        mm = bpy.data.materials.new("bgm")
        mm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.42, 0.45, 0.36, 1)
        me.materials.append(mm)
        g = bpy.data.objects.new("bg", me)
        bpy.context.scene.collection.objects.link(g)
        setup_render(480, 600)
        # Standard (plain sRGB) here, so the colours read as they will in the game
        bpy.context.scene.view_settings.view_transform = "Standard"
        bpy.context.scene.view_settings.exposure = -0.6
        render(os.path.join(out, f"item_{fname}.png"))


def zoom_renders(out: str) -> None:
    """What the player sees of each bought item through a long lens from
    the eye (as the phone's camera zooms): the items in place, in the yard."""
    reset()
    objs = import_glb(os.path.join(MODELS, "yard.glb"))
    placed = place_items(objs)
    world_and_sun()
    cam = game_camera(4, 3, 14.0)
    setup_render(400, 300)
    bpy.context.view_layer.update()
    for key, items in placed.items():
        lo = Vector((1e9, 1e9, 1e9))
        hi = -lo
        for o in items:
            if o.type == "MESH":
                for c in o.bound_box:
                    p = o.matrix_world @ Vector(c)
                    lo = Vector(map(min, lo, p))
                    hi = Vector(map(max, hi, p))
        if key == "house":
            lo.z = max(lo.z, hi.z - 0.75)
        ctr = (lo + hi) / 2
        d = ctr - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        size = max(hi.z - lo.z, (hi.x - lo.x) * 0.75, 0.25)
        cam.data.angle_y = 2 * math.atan(size * 0.62 / d.length)
        render(os.path.join(out, f"zoom_{key}.png"))


def main(argv: list[str]) -> None:
    out = next((a.split("=", 1)[1] for a in argv if a.startswith("--out=")), "/home/user/scratch/review/yard")
    only = next((a.split("=", 1)[1].split(",") for a in argv if a.startswith("--only=")), ["view", "items", "zoom"])
    os.makedirs(out, exist_ok=True)
    if "view" in only:
        view_renders(out, True)
    if "bare" in only:
        view_renders(out, False, "_bare")
    if "items" in only:
        closeups(out)
    if "zoom" in only:
        zoom_renders(out)


if __name__ == "__main__":
    main(sys.argv[1:])
