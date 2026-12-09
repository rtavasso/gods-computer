"""The seed hand's shape: MakeHuman's left hand and forearm (CC0, third_party/makehuman), measured, posed and
rigged in Blender.

Everything here is in centimetres, in the hand's own frame (as third_party/makehuman/hand_left.obj is):
  +y  along the hand, from the wrist joint toward the middle finger,
  +z  out of the palm,
  +x  toward the little finger (the thumb is on -x).

The source is MakeHuman's base mesh as its artists modelled it (fingers spread, a little bent), with its
default skeleton. Three things change before it is posed:
  - its size: scaled so the hand is HAND_LENGTH from the wrist to the middle fingertip (an adult hand is 18
    to 19 cm long and 8 to 9 cm across the knuckles);
  - the little finger, which on the base mesh ends well short of the ring finger's last crease (on most hands
    it reaches about that crease), is lengthened by PINKY_STRETCH;
  - the knuckle joints: MakeHuman puts each finger's first joint at the web between the fingers, where the
    finger leaves the palm. The real joint (the head of the metacarpal) sits about 1.5 to 2 cm further back,
    under the knuckle and the palm's distal crease, so the fingers bend there (MCP_BACK).

Then a rig of anatomical bones (forearm, wrist, the four metacarpals, three bones a finger, three for the
thumb) is weighted by Blender's bone heat on the spread-out source, where no finger touches another, and
posed into the offering pose (Pose): fingers turned in until they lie loosely side by side, each bent a
little at every joint, the thumb brought in beside the index finger with its pad turned toward the fingers,
the outer metacarpals turned up so the palm cups, the wrist bent back. The posed mesh is subdivided once.
"""

from __future__ import annotations

import json
import math
import os
from dataclasses import dataclass, field

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "third_party", "makehuman")
F32 = np.float32
D = math.radians

FINGERS = ("index", "middle", "ring", "pinky")
DIGITS = FINGERS + ("thumb",)
MH_FINGER = {"thumb": 1, "index": 2, "middle": 3, "ring": 4, "pinky": 5}
MH_MC = {"index": 1, "middle": 2, "ring": 3, "pinky": 4}

HAND_LENGTH = 18.7          # cm, wrist joint (about the distal wrist crease) to the middle fingertip
PINKY_STRETCH = 1.1         # the little finger's length from its knuckle
# how far behind MakeHuman's finger base joint the knuckle (MCP) is, along the metacarpal (cm, after scaling)
MCP_BACK = {"index": 1.65, "middle": 1.8, "ring": 1.7, "pinky": 1.45}
# the knuckle's centre, as a fraction of the hand's thickness there from the back of the hand
MCP_DEPTH = 0.42
# the wrist and forearm made wider (x) and deeper (z) by these fractions
WRIST_WIDEN = (0.13, 0.06)


@dataclass
class Pose:
    """The offering pose. Flexion is added to the source's own (degrees, + toward the palm); directions and
    places are in the hand's frame."""
    # per finger (index, middle, ring, pinky): flexion added at MCP, PIP and DIP, and roll about the finger
    mcp: tuple = (11.0, 9.0, 13.0, 14.0)
    pip: tuple = (-2.0, 3.5, 4.0, 5.0)
    dip: tuple = (3.0, 9.0, 3.5, 10.0)
    roll: tuple = (-3.0, 0.0, 2.0, 4.0)
    # where each finger points in the palm's plane (degrees from +y, + toward the little finger): the middle
    # finger's direction, and the others' relative to it (held together, fingers converge a little, since
    # they taper and the knuckles are wider apart than the fingertips)
    middle_dir: float = 4.0
    converge: tuple = (2.5, 0.0, -2.0, -5.0)
    # no finger comes closer than this to its neighbour (cm, on the cage): where it would, it opens out
    gap: float = 0.05
    # or each finger's turn about the palm's normal at its knuckle, given outright (degrees, + toward the
    # little finger; None: found from middle_dir and converge)
    splay: tuple | None = None
    # the metacarpals turned about the hand's long axis (+ lifts the outer edge: the palm's cup)
    cup: tuple = (-3.0, 0.0, 4.0, 9.0)
    # the thumb, beside the index finger: where its MP joint and its tip go, which way its pad faces, and
    # its MP and IP flexion
    t_mp_at: tuple = (-4.5, 5.9, 1.4)
    t_tip_at: tuple = (-4.5, 12.0, 2.4)
    t_pad: tuple = (1.0, 0.0, 0.5)
    t_mp: float = 6.0
    t_ip: float = 10.0
    # the wrist: + bends the back of the hand toward the forearm (the source is about straight); and its turn
    # in the palm's plane (+ toward the little finger: the hand turned that way off the forearm's line)
    wrist_ext: float = 18.0
    wrist_dev: float = 0.0


@dataclass
class Fist:
    """The loose fist the hand closes to (the `close` clip's end)."""
    # flexion (degrees, each bone against its parent) at MCP, PIP, DIP for index..pinky
    # (a closed fist's ranges: MCP 85-90, PIP 100-105, DIP 65-70, so the fingertips tuck in behind the middle
    # phalanges and the nails hide from the palm side, as in a reference fist)
    mcp: tuple = (84.0, 87.0, 89.0, 90.0)
    pip: tuple = (102.0, 104.0, 104.0, 100.0)
    dip: tuple = (66.0, 70.0, 70.0, 64.0)
    # the thumb: its MP joint brought in front of the palm, its tip laid across the back of the index
    # finger's middle phalanx (cm from that bone's axis toward the thumb's side, and toward its back)
    t_mp_at: tuple = (-3.0, 6.6, 3.9)
    t_tip_out: float = -0.6
    t_tip_back: float = 1.4
    t_pad: tuple = (1.0, 0.3, -0.2)
    t_mp: float = 18.0
    t_ip: float = 40.0


@dataclass
class Bone:
    name: str
    parent: str | None
    head: np.ndarray
    tail: np.ndarray
    z: np.ndarray                         # the palmar direction (perpendicular to the bone)
    frame: np.ndarray = field(default=None)  # columns: x (flexion axis), y (along), z (palmar)

    def __post_init__(self) -> None:
        y = self.tail - self.head
        y = y / np.linalg.norm(y)
        z = self.z - (self.z @ y) * y
        z = z / np.linalg.norm(z)
        self.z = z
        self.frame = np.stack([np.cross(y, z), y, z], axis=1)


# ---------------------------------------------------------------- the source


def load_source(side: str = "left"):
    """The cut-out hand: vertices (cm), quads, MakeHuman's joints {bone: (head, tail)} and weights {bone: (N,)}.
    side "right" reads MakeHuman's right hand, which extract.py wrote in the same (mirrored) frame; its bones
    are read under the left hand's names, so everything after this treats both hands alike."""
    v, q = [], []
    with open(os.path.join(SRC, f"hand_{side}.obj"), encoding="utf-8") as f:
        for line in f:
            if line.startswith("v "):
                v.append([float(x) for x in line.split()[1:4]])
            elif line.startswith("f "):
                q.append([int(x) - 1 for x in line.split()[1:]])
    v = np.array(v)
    rig = json.load(open(os.path.join(SRC, f"hand_{side}_rig.json"), encoding="utf-8"))

    def name(b: str) -> str:
        return b[:-2] + ".L" if b.endswith(".R") else b
    joints = {name(b): (np.array(j["head"]), np.array(j["tail"])) for b, j in rig["joints"].items()}
    weights = {}
    for b, pairs in rig["weights"].items():
        w = np.zeros(len(v))
        for i, x in pairs:
            w[i] = x
        weights[name(b)] = w
    return v, np.array(q), joints, weights


def _digit_weight(weights: dict, name: str) -> np.ndarray:
    n = MH_FINGER[name]
    return sum(weights.get(f"finger{n}-{k}.L", 0) for k in (1, 2, 3))


@dataclass
class Source:
    v: np.ndarray            # rest vertices (cm), reshaped
    quads: np.ndarray
    joints: dict             # MakeHuman joints, reshaped
    weights: dict            # MakeHuman weights
    mcp: dict                # the true knuckle joint of each finger
    tips: dict


def reshape(side: str = "left") -> Source:
    v, quads, J, W = load_source(side)
    tip = v[:, 1].max()
    s = HAND_LENGTH / tip
    v = v * s
    J = {b: (h * s, t * s) for b, (h, t) in J.items()}
    # the little finger, lengthened from its knuckle along its own axis, faded in across the web by its weight
    pw = np.clip(_digit_weight(W, "pinky"), 0, 1)
    h5 = J["finger5-1.L"][0]
    mc5 = J["metacarpal4.L"][0]
    base = h5 - MCP_BACK["pinky"] * (h5 - mc5) / np.linalg.norm(h5 - mc5)
    ft = J["finger5-3.L"][1]
    u = (ft - base) / np.linalg.norm(ft - base)
    k = PINKY_STRETCH - 1.0

    def stretch(p, w):
        p = np.asarray(p, np.float64)
        t = np.maximum((p - base) @ u, 0.0)
        return p + (np.asarray(w) * k * t)[..., None] * u

    v = stretch(v, pw)
    # the wrist and forearm, thickened to go with an adult hand of this length (the source's wrist is about
    # 4.9 by 3.6 cm, 13.5 cm round; an adult's whose hand is 18 to 19 cm long is nearer 5.5 by 3.9, 16 round),
    # faded in from the heel of the hand
    ua = J["lowerarm02.L"][0] / np.linalg.norm(J["lowerarm02.L"][0])
    ta = v @ ua
    f = np.clip((ta + 3.5) / 3.0, 0.0, 1.0)
    f = f * f * (3 - 2 * f)
    off = v - np.outer(ta, ua)
    v = np.outer(ta, ua) + off * np.stack([1 + WRIST_WIDEN[0] * f, np.ones_like(f), 1 + WRIST_WIDEN[1] * f], 1)
    J["finger5-1.L"] = (stretch(J["finger5-1.L"][0], 0.5), stretch(J["finger5-1.L"][1], 1.0))
    for b in ("finger5-2.L", "finger5-3.L"):
        J[b] = tuple(stretch(p, 1.0) for p in J[b])
    # the knuckles: back along the metacarpal, at MCP_DEPTH of the hand's thickness there
    surf = Surface(v, to_tris(quads))
    mcp = {}
    for fn in FINGERS:
        h1, _ = J[f"finger{MH_FINGER[fn]}-1.L"]
        mc, _ = J[f"metacarpal{MH_MC[fn]}.L"]
        u = (h1 - mc) / np.linalg.norm(h1 - mc)
        p = h1 - MCP_BACK[fn] * u
        hits = surf.through((p[0], p[1], 20.0), (0.0, 0.0, -1.0))
        z_palm, z_back = 20.0 - hits[0], 20.0 - hits[-1]
        p[2] = z_back + MCP_DEPTH * (z_palm - z_back)
        mcp[fn] = p
    tips = {}
    for d in DIGITS:
        n = MH_FINGER[d]
        h, t = J[f"finger{n}-3.L"]
        dw = W.get(f"finger{n}-3.L", np.zeros(len(v)))
        cand = v[dw > 0.5]
        u = (t - h) / np.linalg.norm(t - h)
        tips[d] = cand[np.argmax((cand - h) @ u)]
    return Source(v, quads, J, W, mcp, tips)


def _curl_axis(points: list[np.ndarray], fallback: np.ndarray) -> np.ndarray:
    """The axis a chain of joints curls about (+ rotation continues its curl), or fallback when straight."""
    segs = [b - a for a, b in zip(points[:-1], points[1:])]
    c = sum(np.cross(a, b) for a, b in zip(segs[:-1], segs[1:]))
    n = np.linalg.norm(c)
    if n < 0.05 * np.linalg.norm(segs[0]) ** 2:
        return fallback / np.linalg.norm(fallback)
    c = c / n
    return c if c @ fallback >= 0 else -c


def rest_bones(src: Source) -> dict[str, Bone]:
    """The posing rig on the source (rest pose): wrist at the root, the forearm its child running back up the
    arm (so bending the wrist moves the arm, not the hand), metacarpals, fingers and thumb."""
    J = src.joints
    zh = np.array([0.0, 0.0, 1.0])
    B: dict[str, Bone] = {}
    w_tail = 0.5 * (J["metacarpal1.L"][0] + J["metacarpal3.L"][0])
    B["wrist"] = Bone("wrist", None, np.zeros(3), w_tail, zh)
    elbow = J["lowerarm02.L"][0]
    B["forearm"] = Bone("forearm", "wrist", np.zeros(3), elbow, -zh)
    for fn in FINGERS:
        n = MH_FINGER[fn]
        mc_head = J[f"metacarpal{MH_MC[fn]}.L"][0]
        pts = [src.mcp[fn], J[f"finger{n}-2.L"][0], J[f"finger{n}-3.L"][0], src.tips[fn]]
        x = _curl_axis(pts, np.array([1.0, 0.0, 0.0]))
        B[f"mc_{fn}"] = Bone(f"mc_{fn}", "wrist", mc_head, src.mcp[fn], zh)
        for k in (1, 2, 3):
            y = pts[k] - pts[k - 1]
            z = np.cross(x, y)
            B[f"{fn}_{k}"] = Bone(f"{fn}_{k}", f"mc_{fn}" if k == 1 else f"{fn}_{k - 1}", pts[k - 1], pts[k], z)
    pts = [J["finger1-1.L"][0], J["finger1-2.L"][0], J["finger1-3.L"][0], src.tips["thumb"]]
    # the thumb curls about the axis its last two bones bend about
    x = _curl_axis(pts[1:], np.array([0.0, 0.6, -0.8]))
    for k in (1, 2, 3):
        y = pts[k] - pts[k - 1]
        B[f"thumb_{k}"] = Bone(f"thumb_{k}", "wrist" if k == 1 else f"thumb_{k - 1}", pts[k - 1], pts[k],
                               np.cross(x, y))
    return B


def _unit3(v) -> np.ndarray:
    v = np.asarray(v, np.float64)
    return v / np.linalg.norm(v)


def _flexion(chain: list[Bone]) -> list[float]:
    """Flexion along a chain of bones: each bone against its parent, in the parent's flexion plane (degrees)."""
    out = []
    for par, ch in zip(chain[:-1], chain[1:]):
        loc = par.frame.T @ (ch.tail - ch.head)
        out.append(math.degrees(math.atan2(loc[2], loc[1])))
    return out


# ---------------------------------------------------------------- Blender


def _link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _mesh(name: str, v: np.ndarray, faces: np.ndarray) -> bpy.types.Object:
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(v, float).tolist(), [], np.asarray(faces).tolist())
    me.update()
    return _link(bpy.data.objects.new(name, me))


def _armature(name: str, bones: dict[str, Bone]) -> bpy.types.Object:
    arm = bpy.data.armatures.new(name)
    ob = _link(bpy.data.objects.new(name, arm))
    for o in bpy.context.scene.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for b in bones.values():
        e = arm.edit_bones.new(b.name)
        e.head = Vector(b.head)
        e.tail = Vector(b.tail)
        e.align_roll(Vector(b.z))
        e.use_deform = True
        eb[b.name] = e
    for b in bones.values():
        if b.parent:
            eb[b.name].parent = eb[b.parent]
            eb[b.name].use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def _groups(ob: bpy.types.Object, names: list[str]) -> np.ndarray:
    W = np.zeros((len(ob.data.vertices), len(names)))
    gi = {g.index: names.index(g.name) for g in ob.vertex_groups if g.name in names}
    for v in ob.data.vertices:
        for g in v.groups:
            if g.group in gi:
                W[v.index, gi[g.group]] = g.weight
    return W


def _evaluated(ob: bpy.types.Object) -> tuple[np.ndarray, list]:
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    v = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v)
    faces = [tuple(p.vertices) for p in me.polygons]
    ev.to_mesh_clear()
    return v.reshape(-1, 3), faces


@dataclass
class Posed:
    """The posed hand: rest (source) and posed vertices, quads, weights on the posing bones, posed bones."""
    rest: np.ndarray
    v: np.ndarray
    quads: np.ndarray
    W: np.ndarray
    names: list
    bones: dict
    src: Source
    splay: tuple             # each finger's turn about the palm's normal (degrees, + toward the little finger)
    fist: dict = None        # each bone's axes (3x3, columns x, y, z) in the fist, in the hand's frame


def pose_hand(pose: Pose | None = None, subdivide: int = 1, smooth_weights: int = 2,
              fist: Fist | None = None, side: str = "left") -> Posed:
    """Weight the source by bone heat, pose it, subdivide it. Leaves nothing in the scene."""
    pose = pose or Pose()
    fist = fist or Fist()
    src = reshape(side)
    bones = rest_bones(src)
    names = list(bones)
    mesh_ob = _mesh("mh_hand", src.v, src.quads)
    arm_ob = _armature("mh_rig", bones)
    for o in bpy.context.scene.objects:
        o.select_set(False)
    mesh_ob.select_set(True)
    arm_ob.select_set(True)
    bpy.context.view_layer.objects.active = arm_ob
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    W = _groups(mesh_ob, names)
    # bone heat leaves the odd vertex unweighted (inside a fold): give it its neighbours' weights
    e = np.concatenate([src.quads[:, [0, 1]], src.quads[:, [1, 2]], src.quads[:, [2, 3]], src.quads[:, [3, 0]]])
    for _ in range(50):
        empty = W.sum(1) < 1e-6
        if not empty.any():
            break
        acc = np.zeros_like(W)
        np.add.at(acc, e[:, 0], W[e[:, 1]])
        np.add.at(acc, e[:, 1], W[e[:, 0]])
        W[empty] = acc[empty]
    for _ in range(smooth_weights):
        acc = W.copy()
        cnt = np.ones(len(W))
        np.add.at(acc, e[:, 0], W[e[:, 1]])
        np.add.at(acc, e[:, 1], W[e[:, 0]])
        np.add.at(cnt, e[:, 0], 1)
        np.add.at(cnt, e[:, 1], 1)
        W = 0.5 * W + 0.5 * acc / cnt[:, None]
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    for g in list(mesh_ob.vertex_groups):
        mesh_ob.vertex_groups.remove(g)
    for j, n in enumerate(names):
        g = mesh_ob.vertex_groups.new(name=n)
        nz = np.nonzero(W[:, j] > 1e-4)[0]
        for i in nz:
            g.add([int(i)], float(W[i, j]), "REPLACE")

    # ---- the pose
    pb = arm_ob.pose.bones
    for b in pb:
        b.rotation_mode = "QUATERNION"

    def rot(bone: str, axis_world, deg: float) -> Quaternion:
        """A turn of `deg` about a direction given in the hand's frame, as the bone's local rotation."""
        M = np.array(arm_ob.data.bones[bone].matrix_local.to_3x3())
        a = M.T @ np.asarray(axis_world, np.float64)
        return Quaternion(Vector(a / np.linalg.norm(a)), D(deg))

    def turn(bone: str, q: Quaternion) -> None:
        pb[bone].rotation_quaternion = q @ pb[bone].rotation_quaternion

    def update() -> None:
        bpy.context.view_layer.update()

    def at(n: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """A posed bone's head, tail and axes (columns x, y, z) in the hand's frame."""
        m = pb[n].matrix
        return np.array(pb[n].head), np.array(pb[n].tail), np.array(m.to_3x3())

    def set_world(n: str, R: np.ndarray) -> None:
        """Turn bone n about its head by R (in the hand's frame)."""
        update()
        h, _, M = at(n)
        m = Matrix(np.block([[R @ M, h[:, None]], [np.zeros((1, 3)), np.ones((1, 1))]]).tolist())
        pb[n].matrix = m
        update()

    def arc(u: np.ndarray, w: np.ndarray) -> np.ndarray:
        """The least rotation taking direction u to direction w."""
        return np.array(Vector(u).rotation_difference(Vector(w)).to_matrix())

    def about(axis: np.ndarray, deg: float) -> np.ndarray:
        return np.array(Matrix.Rotation(D(deg), 3, Vector(axis)))

    turn("forearm", Quaternion((1, 0, 0), D(pose.wrist_ext)))
    if pose.wrist_dev:
        # the forearm turns about the palm's normal, its far end toward the little finger's side, so the hand
        # turns toward the little finger off the forearm's line (ulnar deviation)
        turn("forearm", rot("forearm", [0, 0, 1], pose.wrist_dev))
    for i, fn in enumerate(FINGERS):
        turn(f"mc_{fn}", rot(f"mc_{fn}", [0, 1, 0], -pose.cup[i]))

    # ---- the fingers: bent at each joint, then turned about the palm's normal at the knuckle to point where
    # they should (the turn last, so a finger bends in its own plane wherever it points)
    splay = [0.0, 0.0, 0.0, 0.0]

    def set_finger(i: int) -> None:
        fn = FINGERS[i]
        q = rot(f"{fn}_1", [0, 0, 1], -splay[i])
        pb[f"{fn}_1"].rotation_quaternion = (q @ Quaternion((1, 0, 0), D(pose.mcp[i])) @
                                             Quaternion((0, 1, 0), D(pose.roll[i])))
        pb[f"{fn}_2"].rotation_quaternion = Quaternion((1, 0, 0), D(pose.pip[i]))
        pb[f"{fn}_3"].rotation_quaternion = Quaternion((1, 0, 0), D(pose.dip[i]))

    def palm_dir(fn: str) -> float:
        update()
        d = np.array(pb[f"{fn}_3"].tail) - np.array(pb[f"{fn}_1"].head)
        return math.degrees(math.atan2(d[0], d[1]))

    target = [pose.middle_dir + c for c in pose.converge]
    for i in (1, 0, 2, 3):
        if pose.splay is not None:
            # given outright (a hand curled round something, where the fingers' overall direction says little)
            splay[i] = pose.splay[i]
        else:
            for _ in range(5):
                set_finger(i)
                splay[i] += target[i] - palm_dir(FINGERS[i])
        set_finger(i)

    # where two fingers would press into each other, the outer one opens out until they clear by pose.gap,
    # measured along the proximal and middle phalanges, past the web (the skin between the fingers' bases
    # joins them)
    own = {}
    for fn in FINGERS:
        b1 = bones[f"{fn}_1"]
        along = (src.v - b1.head) @ b1.frame[:, 1] / np.linalg.norm(b1.tail - b1.head)
        m = (W[:, names.index(f"{fn}_1")] + W[:, names.index(f"{fn}_2")] > 0.85) & (along > 0.62)
        own[fn] = np.nonzero(m)[0]

    def gap(a: str, b: str) -> float:
        update()
        pv, _ = _evaluated(mesh_ob)
        kd = kdtree(pv[own[a]])
        return min(kd.find(Vector(p))[2] for p in pv[own[b]])

    for ref, fn in (("middle", "index"), ("middle", "ring"), ("ring", "pinky")):
        i = FINGERS.index(fn)
        if gap(ref, fn) >= pose.gap:
            continue
        out = float(np.sign(bones[f"{fn}_1"].head[0] - bones[f"{ref}_1"].head[0]))
        lo, hi = splay[i], splay[i] + out * 15.0
        for _ in range(12):
            splay[i] = 0.5 * (lo + hi)
            set_finger(i)
            if gap(ref, fn) >= pose.gap:
                hi = splay[i]
            else:
                lo = splay[i]
        splay[i] = hi
        set_finger(i)

    # ---- the thumb: its metacarpal aimed so the MP joint lands at t_mp_at, turned about itself so the pad
    # faces t_pad, then the rest of it aimed at t_tip_at
    pb["thumb_2"].rotation_quaternion = Quaternion((1, 0, 0), D(pose.t_mp))
    pb["thumb_3"].rotation_quaternion = Quaternion((1, 0, 0), D(pose.t_ip))
    update()
    h1, t1, _ = at("thumb_1")
    set_world("thumb_1", arc(t1 - h1, np.asarray(pose.t_mp_at) - h1))
    pad = np.asarray(pose.t_pad, np.float64)
    pad = pad / np.linalg.norm(pad)
    for _ in range(4):
        h1, t1, _ = at("thumb_1")
        ax = (t1 - h1) / np.linalg.norm(t1 - h1)
        z = at("thumb_3")[2][:, 2]
        zp, tp = z - (z @ ax) * ax, pad - (pad @ ax) * ax
        ang = math.degrees(math.atan2(ax @ np.cross(zp, tp), zp @ tp))
        set_world("thumb_1", about(ax, ang))
        h2 = at("thumb_2")[0]
        tip = at("thumb_3")[1]
        set_world("thumb_2", arc(tip - h2, np.asarray(pose.t_tip_at) - h2))
    update()

    md = mesh_ob.modifiers.get("Armature") or next(m for m in mesh_ob.modifiers if m.type == "ARMATURE")
    md.use_deform_preserve_volume = True
    posed_bones = {}
    for n, b in bones.items():
        m = arm_ob.pose.bones[n].matrix
        R = np.array(m.to_3x3())
        h = np.array(m.translation)
        L = np.linalg.norm(b.tail - b.head)
        posed_bones[n] = Bone(n, b.parent, h, h + R[:, 1] * L, R[:, 2])
    # the rest copy rides along through the same subdivision, so every subdivided vertex has a rest position
    rest_ob = _mesh("mh_rest", src.v, src.quads)
    if subdivide:
        for ob in (mesh_ob, rest_ob):
            s = ob.modifiers.new("sub", "SUBSURF")
            s.levels = subdivide
            s.render_levels = subdivide
            s.boundary_smooth = "PRESERVE_CORNERS"
    v_posed, faces = _evaluated(mesh_ob)
    v_rest, faces_r = _evaluated(rest_ob)
    assert faces == faces_r

    # ---- the fist: the fingers bent to its flexion (as turns from the source's own), the thumb aimed again
    rest_flex = {fn: _flexion([bones[f"mc_{fn}"]] + [bones[f"{fn}_{k}"] for k in (1, 2, 3)]) for fn in FINGERS}
    off = pose
    pose = Pose(**{**pose.__dict__,
                   "mcp": tuple(fist.mcp[i] - rest_flex[fn][0] for i, fn in enumerate(FINGERS)),
                   "pip": tuple(fist.pip[i] - rest_flex[fn][1] for i, fn in enumerate(FINGERS)),
                   "dip": tuple(fist.dip[i] - rest_flex[fn][2] for i, fn in enumerate(FINGERS))})
    for i in range(4):
        set_finger(i)
    update()
    h, t, M = at("index_2")
    tip_at = 0.5 * (h + t) - M[:, 0] * fist.t_tip_out - M[:, 2] * fist.t_tip_back
    for b in ("thumb_1", "thumb_2", "thumb_3"):
        pb[b].rotation_quaternion = Quaternion((1, 0, 0, 0))
    pb["thumb_2"].rotation_quaternion = Quaternion((1, 0, 0), D(fist.t_mp))
    pb["thumb_3"].rotation_quaternion = Quaternion((1, 0, 0), D(fist.t_ip))
    update()
    h1, t1, _ = at("thumb_1")
    set_world("thumb_1", arc(t1 - h1, np.asarray(fist.t_mp_at) - h1))
    pad = _unit3(fist.t_pad)
    for _ in range(4):
        h1, t1, _ = at("thumb_1")
        ax = (t1 - h1) / np.linalg.norm(t1 - h1)
        z = at("thumb_3")[2][:, 2]
        zp, tp = z - (z @ ax) * ax, pad - (pad @ ax) * ax
        ang = math.degrees(math.atan2(ax @ np.cross(zp, tp), zp @ tp))
        set_world("thumb_1", about(ax, ang))
        h2 = at("thumb_2")[0]
        tip = at("thumb_3")[1]
        set_world("thumb_2", arc(tip - h2, tip_at - h2))
    update()
    fist_m = {n: np.array(pb[n].matrix.to_3x3()) for n in names}
    pose = off
    # the weights through the subdivision: subdivide a copy of each group as a vertex colour would be costly;
    # instead read them off a subdivided copy whose groups Blender interpolates
    w_ob = _mesh("mh_w", src.v, src.quads)
    for j, n in enumerate(names):
        g = w_ob.vertex_groups.new(name=n)
        nz = np.nonzero(W[:, j] > 1e-4)[0]
        for i in nz:
            g.add([int(i)], float(W[i, j]), "REPLACE")
    if subdivide:
        s = w_ob.modifiers.new("sub", "SUBSURF")
        s.levels = subdivide
        s.boundary_smooth = "PRESERVE_CORNERS"
        bpy.context.view_layer.objects.active = w_ob
        for o in bpy.context.scene.objects:
            o.select_set(False)
        w_ob.select_set(True)
        bpy.ops.object.modifier_apply(modifier="sub")
    Ws = _groups(w_ob, names)
    Ws /= np.maximum(Ws.sum(1, keepdims=True), 1e-9)
    for ob in (mesh_ob, rest_ob, w_ob, arm_ob):
        data = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        if isinstance(data, bpy.types.Mesh):
            bpy.data.meshes.remove(data)
        else:
            bpy.data.armatures.remove(data)
    return Posed(v_rest, v_posed, np.array(faces), Ws, names, posed_bones, src, tuple(splay), fist_m)


# ---------------------------------------------------------------- queries on the posed skin


class Surface:
    """Ray casts and nearest points on a triangle mesh (cm)."""

    def __init__(self, v: np.ndarray, tris: np.ndarray) -> None:
        self.v = v
        self.t = tris
        self.bvh = BVHTree.FromPolygons([tuple(map(float, p)) for p in v], [tuple(map(int, t)) for t in tris])

    def ray(self, o, d, dist: float = 1e4):
        loc, n, i, t = self.bvh.ray_cast(Vector(o), Vector(d), dist)
        return (np.array(loc), np.array(n), t) if loc is not None else (None, None, None)

    def nearest(self, p):
        loc, n, i, d = self.bvh.find_nearest(Vector(p))
        return np.array(loc), np.array(n), d

    def through(self, o, d) -> list[float]:
        """Distances along a ray to every crossing of the skin."""
        o = np.asarray(o, np.float64)
        d = np.asarray(d, np.float64) / np.linalg.norm(d)
        out, t = [], 0.0
        for _ in range(16):
            loc, n, dist = self.ray(o + d * (t + 1e-4), d)
            if loc is None:
                break
            t = t + 1e-4 + dist
            out.append(t)
        return out


def kdtree(p: np.ndarray) -> KDTree:
    kd = KDTree(len(p))
    for i, x in enumerate(p):
        kd.insert(Vector(x), i)
    kd.balance()
    return kd


def to_tris(quads: np.ndarray, v: np.ndarray | None = None) -> np.ndarray:
    """Quads to triangles, split along the shorter diagonal when vertices are given."""
    q = np.asarray(quads)
    if v is None:
        return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    d02 = np.linalg.norm(v[q[:, 0]] - v[q[:, 2]], axis=1)
    d13 = np.linalg.norm(v[q[:, 1]] - v[q[:, 3]], axis=1)
    a = np.where((d02 <= d13)[:, None], q[:, [0, 1, 2]], q[:, [0, 1, 3]])
    b = np.where((d02 <= d13)[:, None], q[:, [0, 2, 3]], q[:, [1, 2, 3]])
    return np.concatenate([a, b])
