"""Helpers shared by the hand builders (hand_left.py, phone_hand.py): Blender objects, materials, WebP
textures and glTF export; and, for the hands modelled as signed distance fields (hand_anatomy.py: the
right hand that holds the phone), meshing a hand's skin, baking its textures and fitting its sleeve.
"""

from __future__ import annotations

import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

import hand_anatomy as A
import hand_mesh as HM
import hand_sdf as S
import hand_skin as SK
import hand_sleeve as SL

F32 = np.float32
D = math.radians

# an SDF hand's skin and sleeve, in cm along the forearm from the wrist
SKIN_TRIS = 8000
CUT = 9.0          # where the skin stops (well inside the sleeve)
CUFF = 3.0         # the sleeve's edge
CUFF_END = 8.8
SLEEVE_END = 21.0


# ---------------------------------------------------------------- Blender objects


def _webp(img: np.ndarray, path: str, quality: int, lossless: bool = False) -> str:
    from PIL import Image
    a = (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(a).save(path, "WEBP", quality=quality, method=6, lossless=lossless)
    return path


def material(name: str, albedo: str | None, normal: str | None, rough: float, colour=(1, 1, 1),
             normal_strength: float = 1.0) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes.get("Principled BSDF")
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Base Color"].default_value = (*colour, 1)
    if albedo:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(albedo)
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if normal:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(normal)
        t.image.colorspace_settings.name = "Non-Color"
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(t.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    return m


def mesh_object(name: str, v: np.ndarray, tris: np.ndarray, uv: np.ndarray | None, mats, mat_idx=None,
                parent=None, smooth: bool = True) -> bpy.types.Object:
    """Triangles (or quads) with per-vertex UVs (v up)."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.astype(float).tolist(), [], tris.tolist())
    if uv is not None:
        lay = me.uv_layers.new(name="UVMap")
        lay.data.foreach_set("uv", uv[tris].reshape(-1).astype(F32))
    for m in mats:
        me.materials.append(m)
    if mat_idx is not None:
        me.polygons.foreach_set("material_index", np.asarray(mat_idx, np.int32))
    me.polygons.foreach_set("use_smooth", [smooth] * len(me.polygons))
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
        ob.matrix_parent_inverse = Matrix.Identity(4)
    return ob


def empty(name: str, parent=None, size: float = 0.02) -> bpy.types.Object:
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = size
    ob.empty_display_type = "ARROWS"
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
        ob.matrix_parent_inverse = Matrix.Identity(4)
    return ob


def armature(name: str, parent, bones: dict) -> bpy.types.Object:
    """bones: name -> (parent name, head, tail, z axis) in the parent object's space."""
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    ob.matrix_parent_inverse = Matrix.Identity(4)
    for o in bpy.context.scene.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for bn, (par, head, tail, z) in bones.items():
        b = arm.edit_bones.new(bn)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.align_roll(Vector(z))
        b.use_deform = True
        if par is not None:
            b.parent = eb[par]
            b.use_connect = False
        eb[bn] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def bind(ob: bpy.types.Object, arm_ob: bpy.types.Object, W: np.ndarray, names: list[str]) -> None:
    for i, bn in enumerate(names):
        col = W[:, i]
        nz = np.nonzero(col > 1e-4)[0]
        if len(nz) == 0:
            continue
        g = ob.vertex_groups.new(name=bn)
        for lvl in np.unique(np.round(col[nz], 3)):
            idx = nz[np.round(col[nz], 3) == lvl].tolist()
            g.add(idx, float(lvl), "REPLACE")
    md = ob.modifiers.new("skin", "ARMATURE")
    md.object = arm_ob
    ob.parent = arm_ob
    ob.matrix_parent_inverse = Matrix.Identity(4)


def frame_matrix(pos, up, facing) -> Matrix:
    """A Blender matrix whose local +Z is `up` and local -Y is `facing` (glTF: +Y up, +Z facing)."""
    z = np.asarray(up, np.float64)
    z /= np.linalg.norm(z)
    f = np.asarray(facing, np.float64)
    f = f - (f @ z) * z
    f /= np.linalg.norm(f)
    y = -f
    x = np.cross(y, z)
    M = Matrix.Identity(4)
    for r in range(3):
        M[r][0], M[r][1], M[r][2], M[r][3] = x[r], y[r], z[r], pos[r]
    return M


def attach(ob: bpy.types.Object, arm_ob: bpy.types.Object, bone: str, M_world: Matrix) -> None:
    ob.parent = arm_ob
    ob.parent_type = "BONE"
    ob.parent_bone = bone
    bpy.context.view_layer.update()
    ob.matrix_world = M_world
    bpy.context.view_layer.update()


# ---------------------------------------------------------------- an SDF hand


def skin_surface(hand: A.Hand, tris: int = SKIN_TRIS, h: float = 0.075):
    f0 = hand.f_skin
    p0 = np.array([0.2, 0.3, 0.15], F32)
    fd = hand.forearm_dir.astype(F32)

    def f(p):
        return np.maximum(f0(p), (p - p0) @ fd - CUT)

    lo, hi = hand.bounds()
    v, q = HM.mesh_field(f, lo, hi, h)
    vd, td = HM.decimate(f, v, q, tris, h)
    return f, vd, td


def bake_skin(hand: A.Hand, f, v: np.ndarray, tri: np.ndarray, uv: np.ndarray, size: int, seed: int = 7):
    B = HM.Bake(v, tri, uv, size)
    p = S.project(f, B.p, 0.05, 2)
    ng = S.normals(f, p, 0.01)
    col, rough, nh, H, digit = SK.bake_maps(hand, p, ng, B.gu, seed=seed)
    return B.image(col), B.image(B.encode_normals(nh))


def sleeve_parts(hand: A.Hand, per: int = 8):
    e = D(hand.pose.wrist_ext)
    fd = hand.forearm_dir
    zdir = np.array([0.0, math.sin(e), math.cos(e)])
    p0 = np.array([0.2, 0.3, 0.15])
    st = np.array([(0, 2.85, 1.85), (0.25, 2.95, 1.95), (0.55, 3.25, 2.3), (1.0, 3.7, 2.85)])

    def section(s):
        t = min(max(s / 18.0, 0), 1)
        return float(np.interp(t, st[:, 0], st[:, 1])), float(np.interp(t, st[:, 0], st[:, 2]))

    v, quads, cuv, qmat, repeats = SL.tube(p0, fd, np.array([1.0, 0, 0]), zdir, section, CUFF, CUFF_END, SLEEVE_END,
                                          per=per)
    return v, quads, cuv, qmat


def export(path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for ob in bpy.context.scene.objects:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_vertex_color="NONE",
        export_cameras=False,
        export_lights=False,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_skins=True,
        export_def_bones=True,
        export_leaf_bone=False,
        export_rest_position_armature=True,
        export_morph=False,
        export_extras=False,
        export_image_format="AUTO",
    )
