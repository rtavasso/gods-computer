"""Build the twelve bird models (public/birds/models/bird-<id>.glb) in Blender.

    python3 blender/birds/build_birds.py                    # every species
    python3 blender/birds/build_birds.py --only=chickadee,cardinal
    python3 blender/birds/build_birds.py --keep-png         # also save each atlas as PNG in /tmp/birds-atlas

Each bird is generated from its plan in bird_species.py (seeded, so a rebuild
gives the same file): bird_assemble.py makes the geometry, skin and clips,
bird_paint.py paints the plumage atlas, and this script builds the Blender
scene (an armature named after the bones in docs/universes/birds.md, one skinned
mesh, the eye nodes, three actions), exports it with Blender's glTF exporter and
packs it (bird_pack.py: WebP texture, quantized attributes, only the keyed
channels in each clip).
"""

from __future__ import annotations

import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # keep __pycache__ out of the repo
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Quaternion, Vector  # noqa: E402

import bird_assemble as BA  # noqa: E402
import bird_pack  # noqa: E402
import bird_paint  # noqa: E402
from bird_parts import ATLAS  # noqa: E402
from bird_species import SPECIES  # noqa: E402

REPO = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(REPO, "public", "birds", "models")
FPS = 96

# glTF (x, y, z) -> Blender (x, -z, y)
C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], dtype=np.float64)


def to_b(p) -> tuple:
    return (float(p[0]), float(-p[2]), float(p[1]))


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def make_image(name: str, rgb8: np.ndarray) -> bpy.types.Image:
    h, w, _ = rgb8.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    px = np.ones((h, w, 4), np.float32)
    px[:, :, :3] = rgb8[::-1].astype(np.float32) / 255.0
    img.pixels.foreach_set(px.ravel())
    img.file_format = "PNG"
    img.pack()
    return img


def make_material(name: str, img: bpy.types.Image, rough: float, double: bool) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Linear"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.0
    m.use_backface_culling = not double
    return m


def build_scene(asm: BA.Assembly, atlas: np.ndarray) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.frame_start = 0
    k = asm.scale
    sk = asm.skeleton
    # armature: every bone points up (Blender +Z) with no roll, so in glTF every
    # joint rests unrotated and its local axes are the bird's
    arm = bpy.data.armatures.new("bird_rig")
    ob = bpy.data.objects.new("bird", arm)
    sc.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for nm in sk.names:
        b = arm.edit_bones.new(nm)
        p = Vector(to_b(sk.pivot[nm] * k))
        b.head = p
        b.tail = p + Vector((0, 0, 0.004))
        b.roll = 0.0
        b.use_deform = True
        par = sk.parent[nm]
        if par:
            b.parent = eb[par]
            b.use_connect = False
        eb[nm] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    # one mesh
    verts, faces, uvs, mats, groups = [], [], [], [], {}
    base = 0
    for p in asm.pieces:
        verts.extend(to_b(x * k) for x in p.V)
        for t in p.T:
            faces.append(tuple(int(i) + base for i in t))
            uvs.append([(float(p.UV[i][0]) / ATLAS, 1.0 - float(p.UV[i][1]) / ATLAS) for i in t])
            mats.append(p.material)
        for bone, w in p.W.items():
            g = groups.setdefault(bone, [])
            for i, wi in enumerate(w):
                if wi > 1e-4:
                    g.append((base + i, float(wi)))
        base += len(p.V)
    me = bpy.data.meshes.new("bird_mesh")
    me.from_pydata(verts, [], faces)
    layer = me.uv_layers.new(name="UVMap")
    li = 0
    for poly, uv in zip(me.polygons, uvs):
        for c in uv:
            layer.data[li].uv = c
            li += 1
    img = make_image("bird_atlas", atlas)
    me.materials.append(make_material("plumage", img, 0.82, True))
    me.materials.append(make_material("eye", img, 0.12, False))
    me.polygons.foreach_set("material_index", mats)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.validate()
    me.update()
    mo = bpy.data.objects.new("bird_mesh", me)
    sc.collection.objects.link(mo)
    mo.parent = ob
    for bone in sk.names:
        vg = mo.vertex_groups.new(name=bone)
        for i, w in groups.get(bone, []):
            vg.add([i], w, "REPLACE")
    md = mo.modifiers.new("Armature", "ARMATURE")
    md.object = ob
    # eye nodes on the head: +z looks out of the eye, +y is up
    bpy.context.view_layer.update()
    for name, c, n in asm.eyes:
        e = bpy.data.objects.new(name, None)
        e.empty_display_size = 0.003
        sc.collection.objects.link(e)
        e.parent = ob
        e.parent_type = "BONE"
        e.parent_bone = "head"
        z = np.asarray(n, np.float64)
        y = np.array([0, 1, 0.0]) - z * z[1]
        y /= np.linalg.norm(y)
        x = np.cross(y, z)
        Rg = np.stack([x, y, z], axis=1)
        Rb = C @ Rg @ C.T
        Mw = Matrix([list(Rb[0]) + [0], list(Rb[1]) + [0], list(Rb[2]) + [0], [0, 0, 0, 1]])
        Mw.translation = Vector(to_b(c * k))
        bpy.context.view_layer.update()
        e.matrix_world = Mw
    bpy.context.view_layer.update()
    # clips
    ob.animation_data_create()
    for clip, keys in asm.clips.items():
        act = bpy.data.actions.new(clip)
        ob.animation_data.action = act
        for t, pose in keys:
            frame = round(t * FPS)
            for bn, (q, tr) in pose.items():
                pb = ob.pose.bones[bn]
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = Quaternion((float(q[0]), float(q[1]), float(q[2]), float(q[3])))
                pb.keyframe_insert("rotation_quaternion", frame=frame)
                if np.abs(tr).max() > 1e-6:
                    pb.location = Vector((float(tr[0] * k), float(tr[1] * k), float(tr[2] * k)))
                    pb.keyframe_insert("location", frame=frame)
        tr_ = ob.animation_data.nla_tracks.new()
        tr_.name = clip
        tr_.strips.new(clip, 0, act)
        ob.animation_data.action = None
        for pb in ob.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
    act_keys = {clip: sorted({bn for _, pose in keys for bn in pose}) for clip, keys in asm.clips.items()}
    ob["birds"] = {"lengthCm": asm.sp.shape.length}
    return act_keys


def export(path: str) -> None:
    for o in bpy.context.scene.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_materials="EXPORT", export_vertex_color="NONE",
        export_cameras=False, export_lights=False, export_extras=False, export_image_format="WEBP",
        export_image_quality=90, export_animations=True, export_animation_mode="ACTIONS",
        export_force_sampling=False, export_optimize_animation_size=True, export_skins=True,
        export_def_bones=False, export_leaf_bone=False, export_rest_position_armature=True,
    )


def build(sid: str, keep_png: bool = False) -> dict:
    sp = SPECIES[sid]
    t0 = time.time()
    asm = BA.assemble(sp)
    atlas = bird_paint.paint(asm)
    if keep_png:
        from PIL import Image
        os.makedirs("/tmp/birds-atlas", exist_ok=True)
        Image.fromarray(atlas).save(f"/tmp/birds-atlas/{sid}.png")
    keys = build_scene(asm, atlas)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"bird-{sid}.glb")
    tmp = f"/tmp/bird-{sid}-raw.glb"
    export(tmp)
    info = bird_pack.pack(tmp, path, atlas, keys, asm)
    ntri = sum(len(p.T) for p in asm.pieces)
    print(f"[birds] {sid}: {os.path.getsize(path) / 1024:.1f} KB, {ntri} tris, {len(asm.skeleton.names)} bones, "
          f"scale x{asm.scale * 100:.3f}, {time.time() - t0:.1f} s")
    return info


def main() -> None:
    only = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--only=")), None)
    for sid in SPECIES:
        if only and sid not in only:
            continue
        build(sid, keep_png="--keep-png" in sys.argv)


if __name__ == "__main__":
    main()
