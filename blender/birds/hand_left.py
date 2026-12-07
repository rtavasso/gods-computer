"""The player's left hand, palm up with a handful of seed: public/birds/models/hand-left.glb.

    python3 blender/birds/build_hands.py --only=hand

The hand (hand_anatomy.py) is meshed from its field, reduced in Blender, unwrapped, and its skin baked from
procedural detail (hand_skin.py); a rib-knit sleeve (hand_sleeve.py) covers the forearm. It is rigged with
a forearm bone, a wrist bone and three bones for each finger and the thumb, skinned by distance along each
digit, and given one clip, `close` (about a second: the hand closing to a loose fist over the seed).

Placed in the game's world (eyes at (0, 1.6, 0) looking toward -Z, metres, Y up): the palm's centre sits at
(-0.13, 1.28, -0.42) under the root node `HandLeft`, whose origin is that point and whose axes are the
world's, so the game can move and tilt the hand about its palm.

Nodes: HandLeft > HandRig (bones: forearm > wrist > index_1..3, middle_1..3, ring_1..3, pinky_1..3,
thumb_1..3), meshes HandSkin and Sleeve, empties Seeds (on the wrist bone) and Perch_0..3.
"""

from __future__ import annotations

import math
import os
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

import hand_anatomy as A
import hand_mesh as HM
import hand_pack
import hand_sdf as S
import hand_skin as SK
import hand_sleeve as SL

F32 = np.float32
D = math.radians

# the palm's centre in the game's world (x, y up, z) and in Blender's (x, -z, y)
PALM_GAME = (-0.13, 1.28, -0.42)
PALM_BLENDER = np.array([PALM_GAME[0], -PALM_GAME[2], PALM_GAME[1]])
# the hand's attitude: fingers turned right of straight ahead (yaw), raised a little (pitch), and rolled so
# the palm faces up and a little toward the eyes (roll: thumb side up)
YAW, PITCH, ROLL = -18.0, 2.0, 12.0
SKIN_TRIS = 8000
TEX = 1024
CUT = 9.0          # cm up the forearm from the wrist where the skin stops (well inside the sleeve)
CUFF = 3.0         # cm from the wrist to the sleeve's edge
CUFF_END = 8.8
SLEEVE_END = 21.0

# the loose fist of the `close` clip: absolute flexion (degrees) at MCP, PIP, DIP for index..pinky
CLOSED_MCP = (68.0, 72.0, 76.0, 80.0)
CLOSED_PIP = (86.0, 88.0, 88.0, 86.0)
CLOSED_DIP = (40.0, 42.0, 42.0, 40.0)
CLOSED_THUMB = (22.0, 28.0, 32.0)      # extra flexion of thumb_1..3 toward the fingers


def world_rotation() -> np.ndarray:
    return S.rz(D(YAW)) @ S.rx(D(PITCH)) @ S.ry(D(ROLL))


class Frame:
    """From the hand's frame (cm) to HandLeft's (metres, Blender axes, origin at the palm's centre)."""

    def __init__(self, hand: A.Hand, R: np.ndarray | None = None) -> None:
        self.pc, self.pn = hand.palm_centre()
        self.R = world_rotation() if R is None else R

    def pt(self, p) -> np.ndarray:
        p = np.asarray(p, np.float64)
        return ((p - self.pc) * 0.01) @ self.R.T

    def dir(self, d) -> np.ndarray:
        return np.asarray(d, np.float64) @ self.R.T


# ---------------------------------------------------------------- skin weights

BONES = ["forearm", "wrist"] + [f"{f}_{k}" for f in list(A.FINGERS) + ["thumb"] for k in (1, 2, 3)]


def _chain_param(p: np.ndarray, joints: list[np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
    """Arc length along a chain of joints of the nearest point to each p, and the distance to it."""
    best = np.full(len(p), 1e9)
    s = np.zeros(len(p))
    acc = 0.0
    for a, b in zip(joints[:-1], joints[1:]):
        ab = b - a
        L = float(np.linalg.norm(ab))
        t = np.clip(((p - a) @ ab) / (L * L), 0, 1)
        d = np.linalg.norm(p - (a + t[:, None] * ab), axis=1)
        m = d < best
        best = np.where(m, d, best)
        s = np.where(m, acc + t * L, s)
        acc += L
    return s, best


def skin_weights(hand: A.Hand, v: np.ndarray, t: np.ndarray) -> np.ndarray:
    """Weights (N, len(BONES)) for skin vertices v (cm, the hand's frame)."""
    N = len(v)
    W = np.zeros((N, len(BONES)))
    bi = {b: i for i, b in enumerate(BONES)}
    digit = SK.membership(hand, v.astype(F32))
    # along the forearm: wrist bone on the hand, forearm bone up the arm
    p0 = np.array([0.2, 0.3, 0.15])
    sf = (v - p0) @ hand.forearm_dir
    w_fore = S.smoothstep(-0.6, 2.2, sf)
    W[:, bi["forearm"]] = w_fore
    W[:, bi["wrist"]] = 1 - w_fore
    for di, name in enumerate(SK.NAMES):
        m = digit == di
        bones = [hand.bones[f"{name}_{k}"] for k in (1, 2, 3)]
        joints = [bones[0].head, bones[1].head, bones[2].head, bones[2].tail]
        s, _ = _chain_param(v[m], joints)
        L = np.cumsum([0] + [np.linalg.norm(joints[i + 1] - joints[i]) for i in range(3)])
        # blends: into the palm at the knuckle (wide), and across each joint
        wpalm = 1 - S.smoothstep(-0.9 if name != "thumb" else 0.6, 0.7 if name != "thumb" else 2.2, s)
        w1 = S.smoothstep(-0.9 if name != "thumb" else 0.6, 0.7 if name != "thumb" else 2.2, s) * \
            (1 - S.smoothstep(L[1] - 0.35, L[1] + 0.35, s))
        w2 = S.smoothstep(L[1] - 0.35, L[1] + 0.35, s) * (1 - S.smoothstep(L[2] - 0.3, L[2] + 0.3, s))
        w3 = S.smoothstep(L[2] - 0.3, L[2] + 0.3, s)
        W[m] = 0
        W[m, bi["wrist"]] = wpalm
        W[m, bi[f"{name}_1"]] = w1
        W[m, bi[f"{name}_2"]] = w2
        W[m, bi[f"{name}_3"]] = w3
    # the palm under each finger's base, and the ball of the thumb, follow their digits a little
    body = digit < 0
    for name in SK.NAMES:
        b = hand.bones[f"{name}_1"]
        if name == "thumb":
            s, d = _chain_param(v[body], [b.head, b.tail])
            w = np.exp(-(d / 1.9) ** 2) * S.smoothstep(0.5, 2.5, s) * 0.55
        else:
            d = np.linalg.norm(v[body] - b.head, axis=1)
            w = np.exp(-(d / 1.3) ** 2) * 0.35
        Wb = W[body]
        Wb *= (1 - w)[:, None]
        Wb[:, bi[f"{name}_1"]] += w
        W[body] = Wb
    # smooth over the mesh a little (fingers aren't joined except through the palm, so nothing leaks)
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    for _ in range(3):
        acc = W.copy()
        cnt = np.ones(N)
        np.add.at(acc, e[:, 0], W[e[:, 1]])
        np.add.at(cnt, e[:, 0], 1)
        W = 0.5 * W + 0.5 * acc / cnt[:, None]
    # at most four bones a vertex
    order = np.argsort(-W, axis=1)
    keep = np.zeros_like(W, bool)
    np.put_along_axis(keep, order[:, :4], True, axis=1)
    W = np.where(keep, W, 0)
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    return W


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


# ---------------------------------------------------------------- the build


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


def build(out_path: str, tmp: str | None = None, quick: bool = False) -> dict:
    tmp = tmp or tempfile.mkdtemp(prefix="hand-left-")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 30
    hand = A.Hand()
    fr = Frame(hand)

    # ---- the skin
    f, vd, td = skin_surface(hand, SKIN_TRIS if not quick else 5000, 0.075 if not quick else 0.11)
    cuv = HM.unwrap(vd, td)
    src, uv, tri = HM.split_by_uv(vd, td, cuv)
    size = TEX if not quick else 512
    albedo, nmap = bake_skin(hand, f, vd[src], tri, uv, size)
    a_path = _webp(albedo, os.path.join(tmp, "hand_albedo.webp"), 82)
    n_path = _webp(nmap, os.path.join(tmp, "hand_normal.webp"), 80)
    W = skin_weights(hand, vd.astype(np.float64), td)[src]

    # ---- the sleeve
    sv, sq, scuv, sm = sleeve_parts(hand)
    rib_h, stock_h = SL.knit_tiles(256)
    rib_a, rib_n = SL.tile_maps(rib_h, SL.colour_srgb())
    st_a, st_n = SL.tile_maps(stock_h, SL.colour_srgb(), seed=11)
    paths = {k: _webp(img, os.path.join(tmp, f"{k}.webp"), q) for k, img, q in
             (("rib_albedo", rib_a, 80), ("rib_normal", rib_n, 78), ("knit_albedo", st_a, 80), ("knit_normal", st_n, 78))}

    # ---- Blender scene
    # the root is built at the origin (Blender writes skinned positions in world space, and these must fit in
    # -1..1 m to quantize); the packer then moves HandLeft to the palm's place in the world
    root = empty("HandLeft", size=0.05)
    bones = {}
    for bn in BONES:
        b = hand.bones[bn]
        z = fr.dir(b.frame[:, 2])
        bones[bn] = (b.parent, fr.pt(b.head), fr.pt(b.tail), z)
    arm_ob = armature("HandRig", root, bones)

    m_skin = material("skin", a_path, n_path, 0.64)
    skin_ob = mesh_object("HandSkin", fr.pt(vd[src]), tri, uv, [m_skin])
    bind(skin_ob, arm_ob, W, BONES)

    m_rib = material("knit_rib", paths["rib_albedo"], paths["rib_normal"], 0.95)
    m_knit = material("knit", paths["knit_albedo"], paths["knit_normal"], 0.95)
    # sleeve quads -> triangles with per-corner UVs
    tri_s, uv_s, mat_s = [], [], []
    for q, c, m in zip(sq, scuv, sm):
        tri_s += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
        uv_s += [(c[0], c[1], c[2]), (c[0], c[2], c[3])]
        mat_s += [m, m]
    tri_s = np.array(tri_s)
    uv_s = np.array(uv_s, F32)
    ssrc, suv, stri = HM.split_by_uv(sv, tri_s, uv_s)
    sleeve_ob = mesh_object("Sleeve", fr.pt(sv[ssrc]), stri, suv, [m_rib, m_knit], mat_s)
    Ws = np.zeros((len(ssrc), len(BONES)))
    Ws[:, 0] = 1.0
    bind(sleeve_ob, arm_ob, Ws, BONES[:1])

    # ---- empties
    pc_l = np.zeros(3)
    n_l = fr.dir(fr.pn)
    fwd = fr.dir(hand.bones["middle_1"].head - hand.bones["wrist"].head)
    seeds = empty("Seeds")
    attach(seeds, arm_ob, "wrist", frame_matrix(pc_l, n_l, fwd))
    perches = perch_points(hand, fr, f)
    for i, (bone, pos, up, facing) in enumerate(perches):
        e_ = empty(f"Perch_{i}")
        attach(e_, arm_ob, bone, frame_matrix(pos, up, facing))
    # where a sponsor's watch goes (sponsor-props.glb's Watch is built round this section): glTF +Y out of the
    # palm side of the wrist, +Z along the forearm toward the hand
    wc, wy, wz, wa, wb = wrist_frame(hand)
    wrist = empty("Wrist")
    attach(wrist, arm_ob, "forearm", frame_matrix(fr.pt(wc), fr.dir(wy), fr.dir(wz)))

    # ---- the clip
    close_action(arm_ob, hand)

    export(out_path)
    before, after = hand_pack.pack(out_path, translate={"HandLeft": PALM_GAME})
    return {"bytes": after, "skin_verts": len(src), "skin_tris": len(tri), "sleeve_verts": len(ssrc)}


def perch_points(hand: A.Hand, fr: Frame, f) -> list:
    """Where a small bird can stand: across the index and middle fingers, the fingertips, the heel of the palm
    and the thumb. Each is (bone, position, up, facing) in HandLeft's frame. A bird stands upright whatever the
    skin's slope, so up is the world's up and the position is the top of the skin there (found from above);
    facing is level, toward the seeds in the palm (on the heel, across the hand, so the player sees a profile)."""
    pc = fr.pc
    up_h = fr.R[2, :].astype(np.float64)  # the world's up, in the hand's frame

    def on_top(p):
        """The skin's highest point above p: march down from 3 cm above until inside, then refine."""
        p = np.asarray(p, np.float64)
        ts = np.linspace(0.0, 4.0, 801)
        P = (p[None, :] + (3.0 - ts)[:, None] * up_h[None, :]).astype(F32)
        d = f(P)
        assert d[0] > 0, "the march must start outside the skin"
        i = int(np.argmax(d < 0))
        lo, hi = 3.0 - ts[i - 1], 3.0 - ts[i]
        for _ in range(30):
            m = 0.5 * (lo + hi)
            if f((p + m * up_h)[None, :].astype(F32))[0] > 0:
                lo = m
            else:
                hi = m
        return p + lo * up_h

    def across(b1, b2, frac):
        """Between two neighbouring digits (each at frac of its bone): the higher of their tops, centred."""
        a1 = b1.head + frac * (b1.tail - b1.head)
        a2 = b2.head + frac * (b2.tail - b2.head)
        mid = 0.5 * (a1 + a2)
        tops = [on_top(a) for a in (a1, a2, mid)]
        h = max(float(t @ up_h) for t in tops)
        return mid + (h - float(mid @ up_h)) * up_h

    out = []
    out.append(("index_1", across(hand.bones["index_1"], hand.bones["middle_1"], 0.6)))
    out.append(("middle_3", across(hand.bones["middle_3"], hand.bones["ring_3"], 0.3)))
    heel = hand.bend.fwd(np.array([0.6, 2.2, 0.0]))[0]
    out.append(("wrist", on_top(heel)))
    t2 = hand.bones["thumb_2"]
    out.append(("thumb_2", on_top(t2.head + 0.45 * (t2.tail - t2.head))))
    res = []
    for bone, q in out:
        face = fr.dir(pc - q)
        face[2] = 0.0
        face /= np.linalg.norm(face)
        if bone == "wrist":
            # toward the seeds from the heel would show the player its back: stand across the hand instead,
            # in profile, turned the way that faces the player more (Blender -Y is toward the eyes)
            a, b = np.array([-face[1], face[0], 0.0]), np.array([face[1], -face[0], 0.0])
            face = a if a[1] < b[1] else b
        res.append((bone, fr.pt(q), np.array([0.0, 0.0, 1.0]), face))
    return res


WATCH_AT = 1.7  # cm from the wrist end of the forearm (the sleeve's start) toward the elbow: where a watch sits


def wrist_frame(hand: A.Hand) -> tuple[np.ndarray, np.ndarray, np.ndarray, float, float]:
    """Where a watch goes, in the hand's frame (cm): the centre of the forearm's section WATCH_AT from the
    wrist, the palm side's outward direction (y), the direction along the forearm toward the hand (z), and the
    section's half width (across, x) and half thickness (y). The watch is worn face in, on the palm side, so a
    player holding seed out can read it."""
    e = D(hand.pose.wrist_ext)
    fd = hand.forearm_dir.astype(np.float64)
    zdir = np.array([0.0, math.sin(e), math.cos(e)])
    along = -fd / np.linalg.norm(fd)
    y = zdir - (zdir @ along) * along
    y /= np.linalg.norm(y)
    x = np.cross(y, along)
    p0 = np.array([0.2, 0.3, 0.15]) + fd * WATCH_AT
    f = hand.f_skin

    def reach(c, d):
        ts = np.linspace(0, 6, 2401)
        v = f((c[None] + ts[:, None] * d[None]).astype(F32))
        return float(ts[int(np.argmax(v > 0))])

    # centre the section (two passes), then measure it
    c = p0.copy()
    for _ in range(2):
        c = c + x * 0.5 * (reach(c, x) - reach(c, -x)) + y * 0.5 * (reach(c, y) - reach(c, -y))
    a = 0.5 * (reach(c, x) + reach(c, -x))
    b = 0.5 * (reach(c, y) + reach(c, -y))
    return c, y, along, a, b


def close_action(arm_ob: bpy.types.Object, hand: A.Hand, frames: int = 30) -> None:
    """`close`: the fingers curl from the little finger first, the thumb folds in last, over about a second."""
    P = hand.pose
    bpy.context.view_layer.objects.active = arm_ob
    act = bpy.data.actions.new("close")
    arm_ob.animation_data_create()
    arm_ob.animation_data.action = act
    pb = arm_ob.pose.bones
    for b in pb:
        b.rotation_mode = "QUATERNION"
    delays = {"pinky": 0, "ring": 2, "middle": 4, "index": 6, "thumb": 8}
    targets = {}
    for i, fn in enumerate(A.FINGERS):
        targets[fn] = (CLOSED_MCP[i] - P.mcp[i], CLOSED_PIP[i] - P.pip[i], CLOSED_DIP[i] - P.dip[i])
    targets["thumb"] = CLOSED_THUMB

    def ease(x):
        x = min(max(x, 0.0), 1.0)
        return x * x * (3 - 2 * x)

    for fr_ in range(0, frames + 1):
        for fn, ang in targets.items():
            d = delays[fn]
            x = ease((fr_ - d) / max(1, frames - d))
            for k in (1, 2, 3):
                b = pb[f"{fn}_{k}"]
                b.rotation_quaternion = Quaternion((1, 0, 0), D(ang[k - 1] * x))
                b.keyframe_insert("rotation_quaternion", frame=fr_)
        for bn in ("forearm", "wrist"):
            pb[bn].rotation_quaternion = Quaternion((1, 0, 0, 0))
            pb[bn].keyframe_insert("rotation_quaternion", frame=fr_)
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = frames
    bpy.context.scene.frame_set(0)
    for b in pb:
        b.rotation_quaternion = Quaternion((1, 0, 0, 0))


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
