"""Render low-resolution stills of the exported models, lit and dithered the
way the game does it, to check them by eye without a browser.

    python3 blender/preview.py                      # a few fixed views
    python3 blender/preview.py --shots shots.json   # views described in JSON

Stills go to /tmp/gods-room-stills (never into the repo). The lighting copies
three.js's: Lambert surfaces, unshadowed point/directional lights with
inverse-square falloff, a hemisphere ambient term, unlit 'glow_' materials,
and no anti-aliasing. The result is then ordered-dithered to the palette in
src/room/palette.ts and scaled up with nearest-neighbour.

shots.json (all positions and rotations in three.js coordinates, Y up):
  { "size": [w, h], "scale": 3,
    "hemi": {"sky": "#hex", "ground": "#hex", "intensity": 1.5},
    "lights": [{"name", "type": "point"|"dir", "pos": [x,y,z], "color", "intensity"}],
    "shots": [{"name", "cam": {"pos", "look", "fov", "roll"},
               "nodes": {"Door": {"rot": [x,y,z]}, "Mom": {"pos": [..], "visible": false}},
               "lights": {"name": intensity}, "lightPos": {"name": [x,y,z]},
               "screen": "png", "overlay": "png", "page": "png", "pageMix": 0..1,
               "endMix": 0..1, "endImage": "png"}] }
  A node may also give "scale" and "aim"/"aimMix"/"spin" (see NodeState in
  src/room/director.ts).
"""

from __future__ import annotations

import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # keep __pycache__ out of the repo
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

REPO = os.path.dirname(HERE)
MODELS = os.path.join(REPO, "public", "models")
OUT = "/tmp/gods-room-stills"

# three (x, y, z) = C @ blender (x, y, z)
C = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))


def t2b(p) -> Vector:
    return C.transposed() @ Vector(p)


def rot_t2b(rot) -> Matrix:
    """three.js Euler XYZ (radians) -> the same rotation in Blender axes."""
    rx, ry, rz = rot
    Rx = Matrix.Rotation(rx, 3, "X")
    Ry = Matrix.Rotation(ry, 3, "Y")
    Rz = Matrix.Rotation(rz, 3, "Z")
    Rt = Rx @ Ry @ Rz
    return C.transposed() @ Rt @ C


def srgb_lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h: str):
    h = h.lstrip("#")
    return tuple(srgb_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def palette() -> np.ndarray:
    src = open(os.path.join(REPO, "src", "room", "palette.ts")).read()
    block = src[src.index("PALETTE"):src.index("];")]
    cols = re.findall(r"#([0-9a-fA-F]{6})", block)
    return np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for c in cols], dtype=np.float32) / 255.0


BAYER4 = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], dtype=np.float32) / 16.0 - 0.47


def dither(img: np.ndarray, pal: np.ndarray, spread: float) -> np.ndarray:
    """img: HxWx3 sRGB 0..1 (row 0 at the top). Same maths as the game's shader."""
    h, w, _ = img.shape
    ys, xs = np.mgrid[0:h, 0:w]
    # the shader counts rows from the bottom
    t = BAYER4[(h - 1 - ys) % 4, xs % 4][..., None]
    c = np.clip(img + t * spread, 0, 1)
    wts = np.array([0.299, 0.587, 0.114], dtype=np.float32) * 3
    d = ((c[:, :, None, :] - pal[None, None, :, :]) ** 2 * wts).sum(-1)
    return pal[np.argmin(d, axis=-1)]


# ------------------------------------------------------------------ scene


def load_models() -> dict[str, Matrix]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in ("room", "door", "god", "mom", "house"):
        path = os.path.join(MODELS, f"{name}.glb")
        if os.path.exists(path):
            bpy.ops.import_scene.gltf(filepath=path)
    base = {}
    for ob in bpy.data.objects:
        base[ob.name] = ob.matrix_basis.copy()
    return base


_HEMI_MIX: list = []


def set_hemi(hemi: dict) -> None:
    """Change the ambient of every lit material (a shot may light another part of the house)."""
    k = hemi["intensity"] / math.pi
    for mix in _HEMI_MIX:
        mix.inputs["A"].default_value = (*[c * k for c in hex_lin(hemi["ground"])], 1)
        mix.inputs["B"].default_value = (*[c * k for c in hex_lin(hemi["sky"])], 1)


def setup_materials(hemi: dict) -> dict[str, bpy.types.Material]:
    sky = hex_lin(hemi["sky"])
    ground = hex_lin(hemi["ground"])
    k = hemi["intensity"] / math.pi
    out = {}
    for m in bpy.data.materials:
        nt = m.node_tree
        if nt is None:
            continue
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        output = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if bsdf is None or output is None:
            continue
        base_link = bsdf.inputs["Base Color"].links
        base_src = base_link[0].from_socket if base_link else None
        base_col = tuple(bsdf.inputs["Base Color"].default_value)
        alpha = bsdf.inputs["Alpha"].default_value
        if m.name.startswith("glow_"):
            em = nt.nodes.new("ShaderNodeEmission")
            if base_src is not None:
                nt.links.new(base_src, em.inputs["Color"])
            else:
                em.inputs["Color"].default_value = base_col
            em.inputs["Strength"].default_value = 1.0
            nt.links.new(em.outputs["Emission"], output.inputs["Surface"])
        else:
            bsdf.inputs["Specular IOR Level"].default_value = 0.0
            bsdf.inputs["Roughness"].default_value = 1.0
            bsdf.inputs["Emission Strength"].default_value = 0.0
            # hemisphere ambient as emission: albedo * mix(ground, sky, 0.5 + 0.5 n.up) * I / pi
            geo = nt.nodes.new("ShaderNodeNewGeometry")
            sep = nt.nodes.new("ShaderNodeSeparateXYZ")
            nt.links.new(geo.outputs["Normal"], sep.inputs["Vector"])
            mr = nt.nodes.new("ShaderNodeMapRange")
            mr.inputs["From Min"].default_value = -1.0
            mr.inputs["From Max"].default_value = 1.0
            nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.inputs["A"].default_value = (*[c * k for c in ground], 1)
            mix.inputs["B"].default_value = (*[c * k for c in sky], 1)
            _HEMI_MIX.append(mix)
            nt.links.new(mr.outputs["Result"], mix.inputs["Factor"])
            mul = nt.nodes.new("ShaderNodeMix")
            mul.data_type = "RGBA"
            mul.blend_type = "MULTIPLY"
            mul.inputs["Factor"].default_value = 1.0
            nt.links.new(mix.outputs["Result"], mul.inputs["A"])
            if base_src is not None:
                nt.links.new(base_src, mul.inputs["B"])
            else:
                mul.inputs["B"].default_value = base_col
            em = nt.nodes.new("ShaderNodeEmission")
            nt.links.new(mul.outputs["Result"], em.inputs["Color"])
            add = nt.nodes.new("ShaderNodeAddShader")
            nt.links.new(bsdf.outputs["BSDF"], add.inputs[0])
            nt.links.new(em.outputs["Emission"], add.inputs[1])
            if alpha < 1.0:
                tr = nt.nodes.new("ShaderNodeBsdfTransparent")
                mx = nt.nodes.new("ShaderNodeMixShader")
                mx.inputs["Fac"].default_value = alpha
                nt.links.new(tr.outputs["BSDF"], mx.inputs[1])
                nt.links.new(add.outputs["Shader"], mx.inputs[2])
                nt.links.new(mx.outputs["Shader"], output.inputs["Surface"])
            else:
                nt.links.new(add.outputs["Shader"], output.inputs["Surface"])
        out[m.name] = m
    return out


def make_lights(lights: list[dict]) -> dict[str, bpy.types.Object]:
    out = {}
    for L in lights:
        if L["type"] == "point":
            data = bpy.data.lights.new(L["name"], "POINT")
            data.shadow_soft_size = 0.0
            # three: E = I / d^2 ; Blender point: E = P / (4 pi d^2)
            data.energy = L["intensity"] * 4 * math.pi
        else:
            data = bpy.data.lights.new(L["name"], "SUN")
            data.angle = 0.0
            data.energy = L["intensity"]
        data.color = hex_lin(L["color"])
        try:
            data.use_shadow = False
        except Exception:
            pass
        ob = bpy.data.objects.new(L["name"], data)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = t2b(L["pos"])
        if L["type"] == "dir":
            target = t2b(L.get("target", [0, 0, 0]))
            d = (target - ob.location).normalized()
            ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        ob["base_energy"] = data.energy
        ob["home"] = list(ob.location)
        out[L["name"]] = ob
    return out


def set_camera(cam: dict, w: int, h: int) -> None:
    scene = bpy.context.scene
    ob = scene.camera
    if ob is None:
        data = bpy.data.cameras.new("cam")
        ob = bpy.data.objects.new("cam", data)
        scene.collection.objects.link(ob)
        scene.camera = ob
    pos = t2b(cam["pos"])
    look = t2b(cam["look"])
    ob.location = pos
    q = (look - pos).normalized().to_track_quat("-Z", "Y")
    roll = cam.get("roll", 0.0)
    ob.rotation_euler = (q @ Matrix.Rotation(roll, 4, "Z").to_quaternion()).to_euler()
    ob.data.sensor_fit = "VERTICAL"
    ob.data.angle_y = math.radians(cam["fov"])
    ob.data.clip_start = 0.02
    ob.data.clip_end = 40


def set_screen_image(path: str | None, gain: float = 1.0) -> None:
    ob = bpy.data.objects.get("MonitorScreen")
    if ob is None or not path:
        return
    m = ob.material_slots[0].material
    nt = m.node_tree
    img = bpy.data.images.load(path, check_existing=True)
    tex = next((n for n in nt.nodes if n.type == "TEX_IMAGE"), None) or nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Closest"
    em = next(n for n in nt.nodes if n.type == "EMISSION")
    em.inputs["Strength"].default_value = gain
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])


def apply_nodes(nodes: dict, base: dict[str, Matrix]) -> None:
    for ob in bpy.data.objects:
        if ob.name in base:
            ob.matrix_basis = base[ob.name].copy()
            ob.hide_render = False
    for name, st in nodes.items():
        ob = bpy.data.objects.get(name)
        if ob is None:
            continue
        loc, rot, scl = base[name].decompose()
        if "pos" in st:
            loc = t2b(st["pos"])
        if "scale" in st:
            scl = Vector((st["scale"],) * 3)
        r = rot.to_matrix()
        if "rot" in st:
            r = r @ rot_t2b(st["rot"])
        if "aim" in st and st.get("aimMix", 0) > 0:
            # turn the node's +Y (three.js) toward `aim` in its parent's frame, spun about it
            from mathutils import Quaternion

            cur = (C @ r @ C.transposed()).to_quaternion()
            aim = Vector(st["aim"]).normalized()
            want = Vector((0, 1, 0)).rotation_difference(aim) @ Quaternion((0, 1, 0), st.get("spin", 0))
            q = cur.slerp(want, min(1.0, st["aimMix"]))
            r = C.transposed() @ q.to_matrix() @ C
        ob.matrix_basis = Matrix.Translation(loc) @ r.to_4x4() @ Matrix.Diagonal((*scl, 1))
        if st.get("visible") is False:
            ob.hide_render = True
            for ch in ob.children_recursive:
                ch.hide_render = True


def render(path: str, w: int, h: int, samples: int = 32) -> np.ndarray:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.cycles.filter_width = 0.01
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = path
    world = bpy.data.worlds.new("w") if scene.world is None else scene.world
    scene.world = world
    world.color = (0, 0, 0)
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :3]
    bpy.data.images.remove(img)
    return px


def load_png(path: str) -> np.ndarray:
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1]
    bpy.data.images.remove(img)
    return px


def save_png(arr: np.ndarray, path: str) -> None:
    h, w, _ = arr.shape
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    rgba = np.concatenate([arr, np.ones((h, w, 1), dtype=np.float32)], axis=2)[::-1]
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


DEFAULT = {
    "size": [400, 240],
    "scale": 2,
    "spread": 0.16,
    "hemi": {"sky": "#a99bd8", "ground": "#3a2e48", "intensity": 1.4},
    "lights": [
        {"name": "monitor", "type": "point", "pos": [0.2, 1.06, -1.75], "color": "#bfe8ff", "intensity": 0.9},
        {"name": "lamp", "type": "point", "pos": [-1.75, 0.8, -0.6], "color": "#f6d6a8", "intensity": 0.7},
    ],
    "shots": [
        {"name": "overview", "cam": {"pos": [-1.6, 1.9, 2.2], "look": [0.6, 0.7, -0.6], "fov": 62}},
        {"name": "desk", "cam": {"pos": [-0.55, 1.5, -0.5], "look": [0.25, 1.0, -1.9], "fov": 50}},
        {"name": "door", "cam": {"pos": [0.3, 1.3, -0.8], "look": [2.2, 1.1, 1.475], "fov": 55},
         "nodes": {"Door": {"rot": [0, 1.75, 0]}}},
        {"name": "god", "cam": {"pos": [0.75, 1.25, -1.95], "look": [0.2, 1.05, -1.2], "fov": 50}},
    ],
}


def main(argv: list[str]) -> None:
    cfg = DEFAULT
    if "--shots" in argv:
        cfg = json.load(open(argv[argv.index("--shots") + 1]))
    out = cfg.get("out", OUT)
    os.makedirs(out, exist_ok=True)
    w, h = cfg["size"]
    scale = cfg.get("scale", 2)
    pal = palette()
    base = load_models()
    setup_materials(cfg["hemi"])
    lights = make_lights(cfg["lights"])
    only = argv[argv.index("--only") + 1].split(",") if "--only" in argv else None
    for shot in cfg["shots"]:
        if only and shot["name"] not in only:
            continue
        sw, sh = shot.get("size", [w, h])
        apply_nodes(shot.get("nodes", {}), base)
        set_hemi(shot.get("hemi", cfg["hemi"]))
        for name, ob in lights.items():
            ob.data.energy = ob["base_energy"] * shot.get("lights", {}).get(name, 1.0)
            col = shot.get("lightColors", {}).get(name)
            if col:
                ob.data.color = hex_lin(col)
            pos = shot.get("lightPos", {}).get(name)
            if pos:
                ob.location = t2b(pos)
            elif "home" in ob:
                ob.location = Vector(ob["home"])
        set_screen_image(shot.get("screen"), shot.get("screenGain", 1.0))
        set_camera(shot["cam"], sw, sh)
        raw = render(os.path.join(out, f"_raw_{shot['name']}.png"), sw, sh, cfg.get("samples", 32))
        img = dither(raw, pal, cfg.get("spread", 0.16))
        ys, xs = np.mgrid[0:sh, 0:sw]
        th = (BAYER4[(sh - 1 - ys) % 4, xs % 4] + 0.47 + 0.5 / 16)[..., None]
        if shot.get("page") and shot.get("pageMix", 0) > 0:
            page = load_png(shot["page"])[:, :, :3]
            img = np.where(th < shot["pageMix"], page, img)
        if shot.get("endMix", 0) > 0 and shot.get("endImage"):
            end = load_png(shot["endImage"])[:, :, :3]
            img = np.where(th < shot["endMix"], end, img)
        # the dialogue layer goes on last, over the field too (as src/room/post.ts does)
        if shot.get("overlay"):
            ov = load_png(shot["overlay"])
            a = ov[:, :, 3:4]
            img = img * (1 - a) + ov[:, :, :3] * a
        scale = shot.get("scale", scale)
        big = np.repeat(np.repeat(img, scale, axis=0), scale, axis=1)
        dst = os.path.join(out, f"{shot['name']}.png")
        save_png(big, dst)
        print(f"[preview] {dst}")


if __name__ == "__main__":
    main(sys.argv[1:])
