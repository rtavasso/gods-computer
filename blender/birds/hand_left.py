"""The player's left hand, palm up offering a handful of seed: public/birds/models/hand-left.glb.

    python3 blender/birds/build_hands.py --only=hand

The hand is MakeHuman's left hand and forearm (CC0 1.0; blender/birds/third_party/makehuman), sized to an
adult's (18.7 cm from the wrist to the middle fingertip, 8.3 cm across the knuckles), rigged with anatomical
joints and posed in hand_mh.py: fingers loosely together and a little curled, the thumb low at the side of
the palm, the palm cupped, the wrist bent back. The posed mesh is subdivided once and reduced, its UVs are
unwrapped, and its skin is baked from procedural detail (hand_mh_skin.py: palm and finger creases, nails,
the palm paler and pinker than the back). A rib-knit sleeve (hand_sleeve.py), fitted to the forearm's
measured sections, covers the forearm.

It is rigged with a forearm bone, a wrist bone and three bones for each finger and the thumb (the thumb's
first is its metacarpal), skinned by Blender's bone heat on the unposed hand, and given one clip, `close`
(about a second: the hand closing to a loose fist over the seed).

Placed in the game's world (eyes at (0, 1.6, 0) looking toward -Z, metres, Y up): the palm's centre sits at
(-0.13, 1.28, -0.42) under the root node `HandLeft`, whose origin is that point and whose axes are the
world's, so the game can move and tilt the hand about its palm.

Nodes: HandLeft > HandRig (bones: forearm > wrist > index_1..3, middle_1..3, ring_1..3, pinky_1..3,
thumb_1..3), meshes HandSkin and Sleeve, empties Seeds (on the wrist bone), Perch_0..3 and Wrist (on the
forearm: where a sponsor's watch goes).
"""

from __future__ import annotations

import math
import os
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

import hand_mesh as HM
import hand_mh as MH
import hand_mh_skin as MS
import hand_pack
import hand_sdf as S
import hand_sleeve as SL
from hand_common import (  # noqa: F401 (the shared helpers, also reached as hand_left.*)
    _webp,
    armature,
    attach,
    bind,
    empty,
    export,
    frame_matrix,
    material,
    mesh_object,
)

F32 = np.float32
D = math.radians

# the palm's centre in the game's world (x, y up, z) and in Blender's (x, -z, y)
PALM_GAME = (-0.13, 1.28, -0.42)
PALM_BLENDER = np.array([PALM_GAME[0], -PALM_GAME[2], PALM_GAME[1]])
# the hand's attitude: fingers turned right of straight ahead (yaw), raised a little (pitch), and rolled so
# the palm faces up and a little toward the eyes (roll: thumb side up)
YAW, PITCH, ROLL = -18.0, 2.0, 12.0
# the palm's centre, where the seed sits (the hand's frame, cm): between the balls of the thumb and the
# little finger, a little short of the knuckles
PALM_AT = (0.45, 5.5)
SKIN_TRIS = 9000
TEX = 1024
# along the forearm from the wrist joint (cm)
CUT = 7.5          # where the skin stops (well inside the sleeve)
CUFF = 3.0         # the sleeve's edge
CUFF_END = 8.8
SLEEVE_END = 21.0
WATCH_AT = 1.7     # where a watch sits

BONES = ["forearm", "wrist"] + [f"{f}_{k}" for f in MH.DIGITS for k in (1, 2, 3)]


def world_rotation() -> np.ndarray:
    return S.rz(D(YAW)) @ S.rx(D(PITCH)) @ S.ry(D(ROLL))


class Frame:
    """From the hand's frame (cm) to HandLeft's (metres, Blender axes, origin at the palm's centre)."""

    def __init__(self, pc: np.ndarray, pn: np.ndarray, R: np.ndarray | None = None) -> None:
        self.pc, self.pn = np.asarray(pc, np.float64), np.asarray(pn, np.float64)
        self.R = world_rotation() if R is None else R

    def pt(self, p) -> np.ndarray:
        p = np.asarray(p, np.float64)
        return ((p - self.pc) * 0.01) @ self.R.T

    def dir(self, d) -> np.ndarray:
        return np.asarray(d, np.float64) @ self.R.T


def _unit(v) -> np.ndarray:
    v = np.asarray(v, np.float64)
    return v / np.linalg.norm(v)


# ---------------------------------------------------------------- the skin


def _bvh(v: np.ndarray, tris: np.ndarray) -> BVHTree:
    return BVHTree.FromPolygons([tuple(map(float, p)) for p in v], [tuple(map(int, t)) for t in tris])


def reduce(P: MH.Posed, tris: int, cut: float) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """The posed skin cut off up the forearm and reduced to about `tris` triangles by Blender's collapse
    decimation. Every kept vertex takes its rest position and weights from the point of the full skin it lies
    on. Returns posed and rest vertices, triangles and weights (on the posing bones)."""
    fd = _unit(P.bones["forearm"].tail - P.bones["forearm"].head)
    keep = (P.v @ fd)[P.quads].min(1) < cut
    q = P.quads[keep]
    t_full = MH.to_tris(q, P.v)
    me = bpy.data.meshes.new("dec")
    me.from_pydata(P.v.astype(float).tolist(), [], t_full.tolist())
    me.update()
    ob = bpy.data.objects.new("dec", me)
    bpy.context.scene.collection.objects.link(ob)
    md = ob.modifiers.new("dec", "DECIMATE")
    md.decimate_type = "COLLAPSE"
    md.ratio = min(1.0, tris / len(t_full))
    md.use_collapse_triangulate = True
    v, faces = MH._evaluated(ob)
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.meshes.remove(me)
    t = np.array(faces)
    used = np.unique(t)
    rm = np.full(len(v), -1, np.int64)
    rm[used] = np.arange(len(used))
    v, t = v[used], rm[t]
    # rest positions and weights: barycentric on the nearest triangle of the full posed skin that faces the same
    # way (where two fingers touch, the nearest triangle can be the other finger's, whose weights would tear
    # this vertex off toward it as the hand closes)
    tree = _bvh(P.v, t_full)
    vn = HM.vertex_normals(v, t)
    rest = np.zeros_like(v)
    W = np.zeros((len(v), P.W.shape[1]))
    for i, p in enumerate(v):
        loc, n, fi, _ = tree.find_nearest(Vector(p))
        if np.dot(np.array(n), vn[i]) < 0.0:
            near = [h for h in tree.find_nearest_range(Vector(p), 0.6) if np.dot(np.array(h[1]), vn[i]) > 0.2]
            if near:
                loc, n, fi, _ = min(near, key=lambda h: h[3])
        a, b, c = (P.v[j] for j in t_full[fi])
        T = np.stack([b - a, c - a], 1)
        uv = np.linalg.lstsq(T, np.array(loc) - a, rcond=None)[0]
        bar = np.array([1 - uv.sum(), uv[0], uv[1]])
        bar = np.clip(bar, 0, None)
        bar /= bar.sum()
        idx = t_full[fi]
        rest[i] = bar @ P.rest[idx]
        W[i] = bar @ P.W[idx]
        v[i] = np.array(loc)
    return v, rest, t, W


def occlusion(v: np.ndarray, t: np.ndarray, rays: int = 48, reach: float = 2.5) -> np.ndarray:
    """Ambient occlusion at each vertex (1 open, 0 closed in): the share of rays over its hemisphere that leave
    within `reach` cm, cosine-weighted."""
    tree = _bvh(v, t)
    n = HM.vertex_normals(v, t).astype(np.float64)
    rng = np.random.default_rng(5)
    u = rng.uniform(0, 1, (rays, 2))
    r, ph = np.sqrt(u[:, 0]), 2 * math.pi * u[:, 1]
    local = np.stack([r * np.cos(ph), r * np.sin(ph), np.sqrt(1 - u[:, 0])], 1)
    out = np.zeros(len(v))
    for i, (p, nn) in enumerate(zip(v, n)):
        a = np.array([1.0, 0, 0]) if abs(nn[0]) < 0.9 else np.array([0, 1.0, 0])
        tx = _unit(np.cross(nn, a))
        ty = np.cross(nn, tx)
        dirs = local @ np.stack([tx, ty, nn])
        o = Vector(p + nn * 0.02)
        free = 0
        for d in dirs:
            if tree.ray_cast(o, Vector(d), reach)[0] is None:
                free += 1
        out[i] = free / rays
    return out


def member(W: np.ndarray, names: list[str]) -> np.ndarray:
    """Each vertex's weight on each digit's own bones (the thumb: its two phalanges)."""
    cols = []
    for d in MH.DIGITS:
        ks = (2, 3) if d == "thumb" else (1, 2, 3)
        cols.append(sum(W[:, names.index(f"{d}_{k}")] for k in ks))
    return np.stack(cols, 1)


def bake(P: MH.Posed, v: np.ndarray, rest: np.ndarray, tri: np.ndarray, W: np.ndarray, src: np.ndarray,
         uv: np.ndarray, tri_s: np.ndarray, size: int):
    """The skin's albedo and normal map, baked on the rest mesh (the normal map's tangent frame follows the
    surface, so what is baked at rest holds when posed). v, rest, tri, W: the unsplit mesh; src, uv, tri_s:
    its split by UV (HM.split_by_uv)."""
    B = HM.Bake(rest[src], tri_s, uv, size)
    # normals and occlusion from the unsplit mesh, so they agree across the UV seams
    nr = HM.vertex_normals(rest, tri).astype(np.float64)[src]
    n_t = B.interp(nr)
    B.n = (n_t / np.linalg.norm(n_t, axis=1, keepdims=True)).astype(F32)
    mem_t = B.interp(member(W, P.names)[src])
    ao_t = B.interp(occlusion(v, tri)[src])
    lm = MS.landmarks(P.src, MH.rest_bones(P.src), P.rest, member(P.W, P.names))
    col, nh, _ = MS.maps(lm, B.p.astype(np.float64), B.n.astype(np.float64), B.gu.astype(np.float64), mem_t, ao_t)
    return B.image(col), B.image(B.encode_normals(nh))


# ---------------------------------------------------------------- rig and weights


def export_bones(P: MH.Posed, fr: Frame) -> dict:
    """The exported rig, in HandLeft's frame: the posed bones (the pose is the rest pose of the file)."""
    B = P.bones
    fdir = _unit(B["forearm"].tail - B["forearm"].head)
    palmar = -B["forearm"].z          # the posing rig's forearm runs up the arm with z on the back
    joint = B["wrist"].head
    out = {"forearm": (None, fr.pt(joint + 11.0 * fdir), fr.pt(joint), fr.dir(palmar)),
           "wrist": ("forearm", fr.pt(joint), fr.pt(B["wrist"].tail), fr.dir(B["wrist"].z))}
    for d in MH.DIGITS:
        for k in (1, 2, 3):
            b = B[f"{d}_{k}"]
            out[f"{d}_{k}"] = ("wrist" if k == 1 else f"{d}_{k - 1}", fr.pt(b.head), fr.pt(b.tail), fr.dir(b.z))
    return out


def export_weights(W: np.ndarray, names: list[str]) -> np.ndarray:
    """The posing rig's weights on the exported bones (the metacarpals ride on the wrist), at most four a vertex."""
    out = np.zeros((len(W), len(BONES)))
    for j, n in enumerate(names):
        tgt = "wrist" if n.startswith("mc_") else n
        out[:, BONES.index(tgt)] += W[:, j]
    order = np.argsort(-out, axis=1)
    keep = np.zeros_like(out, bool)
    np.put_along_axis(keep, order[:, :4], True, axis=1)
    out = np.where(keep & (out > 0.01), out, 0)
    return out / np.maximum(out.sum(1, keepdims=True), 1e-9)


# ---------------------------------------------------------------- the sleeve


def forearm_axis(P: MH.Posed) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, list]:
    """The forearm's axis fitted through its sections' centres (origin at the wrist joint's level, direction up
    the arm), the axes across it (x toward the little finger's side, z out of the palm's side) and the
    sections: (s, half width, half depth) at steps along it, each measured as the smallest ellipse round the
    skin on that axis."""
    B = P.bones
    fd = _unit(B["forearm"].tail - B["forearm"].head)
    zd = -B["forearm"].z
    zd = _unit(zd - (zd @ fd) * fd)
    xd = np.cross(fd, zd)
    if xd[0] < 0:
        xd = -xd
    tree = _bvh(P.v, MH.to_tris(P.quads, P.v))
    o = B["wrist"].head.astype(np.float64)
    th = np.linspace(0, 2 * math.pi, 72, endpoint=False)

    def radii(c):
        r = np.zeros(len(th))
        for i, a in enumerate(th):
            d = math.cos(a) * xd + math.sin(a) * zd
            hit = tree.ray_cast(Vector(c + d * 8.0), Vector(-d), 8.0)
            r[i] = 8.0 - hit[3] if hit[0] is not None else np.nan
        return r

    steps = np.arange(0.0, 11.5, 1.0)
    for _ in range(2):
        centres = []
        for s in steps:
            c = o + fd * s
            r = radii(c)
            px, pz = r * np.cos(th), r * np.sin(th)
            ok = np.isfinite(r)
            centres.append(c + xd * 0.5 * (px[ok].max() + px[ok].min()) + zd * 0.5 * (pz[ok].max() + pz[ok].min()))
        C = np.array(centres)
        m = C.mean(0)
        fd = _unit(np.linalg.svd(C - m)[2][0])
        if fd @ (B["forearm"].tail - B["forearm"].head) < 0:
            fd = -fd
        o = m + fd * ((B["wrist"].head - m) @ fd)
        zd = _unit(zd - (zd @ fd) * fd)
        xd = np.cross(fd, zd)
        if xd[0] < 0:
            xd = -xd
    secs = []
    for s in steps:
        r = radii(o + fd * s)
        ok = np.isfinite(r)
        a = np.abs(r[ok] * np.cos(th[ok])).max()
        b = np.abs(r[ok] * np.sin(th[ok])).max()
        # grow the ellipse until it holds every sample
        e = np.sqrt((r[ok] * np.cos(th[ok]) / a) ** 2 + (r[ok] * np.sin(th[ok]) / b) ** 2).max()
        secs.append((s, a * e, b * e))
    return o, fd, xd, zd, secs


def sleeve_parts(P: MH.Posed, per: int = 8):
    o, fd, xd, zd, secs = forearm_axis(P)
    sa = np.array(secs)
    # beyond the measured skin the forearm keeps widening toward the elbow
    ga = np.polyfit(sa[-5:, 0], sa[-5:, 1], 1)[0]
    gb = np.polyfit(sa[-5:, 0], sa[-5:, 2], 1)[0]
    s_last = sa[-1, 0]

    def section(s):
        if s <= s_last:
            return float(np.interp(s, sa[:, 0], sa[:, 1])), float(np.interp(s, sa[:, 0], sa[:, 2]))
        return float(sa[-1, 1] + max(ga, 0.02) * (s - s_last)), float(sa[-1, 2] + max(gb, 0.02) * (s - s_last))

    v, quads, cuv, qmat, _ = SL.tube(o, fd, xd, zd, section, CUFF, CUFF_END, SLEEVE_END, per=per)
    return v, quads, cuv, qmat


# ---------------------------------------------------------------- empties


def perch_points(P: MH.Posed, fr: Frame, tree: BVHTree) -> list:
    """Where a small bird can stand: across the index and middle fingers, across the fingertips, the heel of
    the palm and the thumb. Each is (bone, position, up, facing) in HandLeft's frame. A bird stands upright
    whatever the skin's slope, so up is the world's up and the position is the top of the skin there (found
    from above); facing is level, toward the seeds in the palm (on the heel, across the hand, so the player
    sees a profile)."""
    B = P.bones
    up_h = fr.R[2, :].astype(np.float64)  # the world's up, in the hand's frame

    def on_top(p):
        p = np.asarray(p, np.float64)
        hit = tree.ray_cast(Vector(p + 5.0 * up_h), Vector(-up_h), 10.0)
        assert hit[0] is not None, "no skin under a perch"
        return np.array(hit[0])

    def across(b1, b2, frac):
        """Between two neighbouring digits (each at frac of its bone): the higher of their tops, centred."""
        a1 = b1.head + frac * (b1.tail - b1.head)
        a2 = b2.head + frac * (b2.tail - b2.head)
        mid = 0.5 * (a1 + a2)
        tops = [on_top(a) for a in (a1, a2, mid)]
        h = max(float(t @ up_h) for t in tops)
        return mid + (h - float(mid @ up_h)) * up_h

    out = [("index_1", across(B["index_1"], B["middle_1"], 0.6)),
           ("middle_3", across(B["middle_3"], B["ring_3"], 0.3)),
           ("wrist", on_top(np.array([0.6, 2.2, 0.0]))),
           ("thumb_2", on_top(B["thumb_2"].head + 0.45 * (B["thumb_2"].tail - B["thumb_2"].head)))]
    res = []
    for bone, q in out:
        face = fr.dir(fr.pc - q)
        face[2] = 0.0
        face /= np.linalg.norm(face)
        if bone == "wrist":
            # toward the seeds from the heel would show the player its back: stand across the hand instead,
            # in profile, turned the way that faces the player more (Blender -Y is toward the eyes)
            a, b = np.array([-face[1], face[0], 0.0]), np.array([face[1], -face[0], 0.0])
            face = a if a[1] < b[1] else b
        res.append((bone, fr.pt(q), np.array([0.0, 0.0, 1.0]), face))
    return res


def wrist_frame(P: MH.Posed, tree: BVHTree) -> tuple[np.ndarray, np.ndarray, np.ndarray, float, float]:
    """Where a watch goes, in the hand's frame (cm): the centre of the forearm's section WATCH_AT up the arm
    from the wrist joint, the palm side's outward direction (y), the direction along the forearm toward the
    hand (z), and the section's half width (across, x) and half thickness (y). The watch is worn face in, on
    the palm side, so a player holding seed out can read it."""
    o, fd, xd, zd, _ = forearm_axis(P)
    along = -fd
    y = zd
    x = np.cross(y, along)

    def reach(c, d):
        hit = tree.ray_cast(Vector(c), Vector(d), 10.0)
        return float(hit[3]) if hit[0] is not None else 0.0

    c = o + fd * WATCH_AT
    for _ in range(2):
        c = c + x * 0.5 * (reach(c, x) - reach(c, -x)) + y * 0.5 * (reach(c, y) - reach(c, -y))
    a = 0.5 * (reach(c, x) + reach(c, -x))
    b = 0.5 * (reach(c, y) + reach(c, -y))
    return c, y, along, a, b


def palm_centre(tree: BVHTree) -> tuple[np.ndarray, np.ndarray]:
    """The palm's centre on the skin (PALM_AT, found from above the palm) and the skin's mean normal within a
    centimetre of it."""
    x, y = PALM_AT
    hit = tree.ray_cast(Vector((x, y, 20.0)), Vector((0.0, 0.0, -1.0)), 40.0)
    n = np.zeros(3)
    for a in np.linspace(0, 2 * math.pi, 12, endpoint=False):
        for r in (0.4, 0.8):
            h = tree.ray_cast(Vector((x + r * math.cos(a), y + r * math.sin(a), 20.0)), Vector((0, 0, -1.0)), 40.0)
            n += np.array(h[1])
    n = _unit(n)
    return np.array(hit[0]), (n if n[2] > 0 else -n)


# ---------------------------------------------------------------- the clip


def fist_turns(P: MH.Posed) -> dict:
    """Each exported bone's turn (a quaternion in its own frame) from the offering pose (the file's rest pose)
    to the fist (hand_mh.Fist), parent by parent as the exported rig has them."""
    off = {n: b.frame for n, b in P.bones.items()}
    out = {}
    for d in MH.DIGITS:
        for k in (1, 2, 3):
            n = f"{d}_{k}"
            par = "wrist" if k == 1 else f"{d}_{k - 1}"
            Q = off[n].T @ off[par] @ P.fist[par].T @ P.fist[n]
            u, _, vt = np.linalg.svd(Q)
            out[n] = Matrix((u @ vt).tolist()).to_quaternion()
    return out


def close_action(arm_ob: bpy.types.Object, P: MH.Posed, frames: int = 30) -> None:
    """`close`: the fingers curl from the little finger first, the thumb folds in last, over about a second."""
    bpy.context.view_layer.objects.active = arm_ob
    act = bpy.data.actions.new("close")
    arm_ob.animation_data_create()
    arm_ob.animation_data.action = act
    pb = arm_ob.pose.bones
    for b in pb:
        b.rotation_mode = "QUATERNION"
    delays = {"pinky": 0, "ring": 2, "middle": 4, "index": 6, "thumb": 8}
    turns = fist_turns(P)
    ident = Quaternion((1, 0, 0, 0))

    def ease(x):
        x = min(max(x, 0.0), 1.0)
        return x * x * (3 - 2 * x)

    for fr_ in range(0, frames + 1):
        for d in MH.DIGITS:
            x = ease((fr_ - delays[d]) / max(1, frames - delays[d]))
            for k in (1, 2, 3):
                b = pb[f"{d}_{k}"]
                b.rotation_quaternion = ident.slerp(turns[f"{d}_{k}"], x)
                b.keyframe_insert("rotation_quaternion", frame=fr_)
        for bn in ("forearm", "wrist"):
            pb[bn].rotation_quaternion = ident
            pb[bn].keyframe_insert("rotation_quaternion", frame=fr_)
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = frames
    bpy.context.scene.frame_set(0)
    for b in pb:
        b.rotation_quaternion = ident


# ---------------------------------------------------------------- the build


def build(out_path: str, tmp: str | None = None, quick: bool = False) -> dict:
    tmp = tmp or tempfile.mkdtemp(prefix="hand-left-")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 30
    P = MH.pose_hand(MH.Pose())

    # ---- the skin
    v, rest, tri, Wp = reduce(P, SKIN_TRIS if not quick else 5000, CUT)
    tree = _bvh(v, tri)
    pc, pn = palm_centre(tree)
    fr = Frame(pc, pn)
    cuv = HM.unwrap(v, tri)
    src, uv, tri_s = HM.split_by_uv(v, tri, cuv)
    size = TEX if not quick else 512
    albedo, nmap = bake(P, v, rest, tri, Wp, src, uv, tri_s, size)
    a_path = _webp(albedo, os.path.join(tmp, "hand_albedo.webp"), 82)
    n_path = _webp(nmap, os.path.join(tmp, "hand_normal.webp"), 80)
    W = export_weights(Wp[src], P.names)

    # ---- the sleeve
    sv, sq, scuv, sm = sleeve_parts(P)
    rib_h, stock_h = SL.knit_tiles(256)
    rib_a, rib_n = SL.tile_maps(rib_h, SL.colour_srgb())
    st_a, st_n = SL.tile_maps(stock_h, SL.colour_srgb(), seed=11)
    paths = {k: _webp(img, os.path.join(tmp, f"{k}.webp"), q) for k, img, q in
             (("rib_albedo", rib_a, 80), ("rib_normal", rib_n, 78), ("knit_albedo", st_a, 80), ("knit_normal", st_n, 78))}

    # ---- Blender scene
    # the root is built at the origin (Blender writes skinned positions in world space, and these must fit in
    # -1..1 m to quantize); the packer then moves HandLeft to the palm's place in the world
    root = empty("HandLeft", size=0.05)
    arm_ob = armature("HandRig", root, export_bones(P, fr))

    m_skin = material("skin", a_path, n_path, 0.64)
    skin_ob = mesh_object("HandSkin", fr.pt(v[src]), tri_s, uv, [m_skin])
    # the unsplit mesh's normals, so the shading is smooth across the UV seams
    vn = HM.vertex_normals(v, tri).astype(np.float64)[src]
    skin_ob.data.normals_split_custom_set_from_vertices([tuple(fr.dir(n)) for n in vn])
    bind(skin_ob, arm_ob, W, BONES)

    m_rib = material("knit_rib", paths["rib_albedo"], paths["rib_normal"], 0.95)
    m_knit = material("knit", paths["knit_albedo"], paths["knit_normal"], 0.95)
    # sleeve quads -> triangles with per-corner UVs
    tri_q, uv_q, mat_q = [], [], []
    for q, c, m in zip(sq, scuv, sm):
        tri_q += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
        uv_q += [(c[0], c[1], c[2]), (c[0], c[2], c[3])]
        mat_q += [m, m]
    ssrc, suv, stri = HM.split_by_uv(sv, np.array(tri_q), np.array(uv_q, F32))
    sleeve_ob = mesh_object("Sleeve", fr.pt(sv[ssrc]), stri, suv, [m_rib, m_knit], mat_q)
    Ws = np.zeros((len(ssrc), len(BONES)))
    Ws[:, 0] = 1.0
    bind(sleeve_ob, arm_ob, Ws, BONES[:1])

    # ---- empties
    fwd = fr.dir(P.bones["middle_1"].head - P.bones["wrist"].head)
    seeds = empty("Seeds")
    attach(seeds, arm_ob, "wrist", frame_matrix(np.zeros(3), fr.dir(pn), fwd))
    for i, (bone, pos, up, facing) in enumerate(perch_points(P, fr, tree)):
        e_ = empty(f"Perch_{i}")
        attach(e_, arm_ob, bone, frame_matrix(pos, up, facing))
    # where a sponsor's watch goes (sponsor-props.glb's Watch is built round this section): glTF +Y out of the
    # palm side of the wrist, +Z along the forearm toward the hand
    wc, wy, wz, _, _ = wrist_frame(P, tree)
    wrist = empty("Wrist")
    attach(wrist, arm_ob, "forearm", frame_matrix(fr.pt(wc), fr.dir(wy), fr.dir(wz)))

    # ---- the clip
    close_action(arm_ob, P)

    export(out_path)
    _, after = hand_pack.pack(out_path, translate={"HandLeft": PALM_GAME})
    return {"bytes": after, "skin_verts": len(src), "skin_tris": len(tri_s), "sleeve_verts": len(ssrc)}
