"""God's skeleton: the joints the game turns, where they sit, the pose his
body is modelled in, and how each part of his skin follows the joints.

The joints are exported as plain empties (the same names the cutscene has
always turned: Body, Torso, Head, ArmL, ForearmR, ThighL, ShinR ...) plus new
ones the game animates on its own (Chest, Neck, Jaw, eyes, lids, wrists,
hands, fingers, feet) and half-way helpers that take half of a joint's turn
so the skin keeps its volume where it bends. Every empty rests unrotated;
src/room/godrig.ts drives them, and binds the skinned meshes to them.

The body is modelled in a bind pose a little off the rest pose: arms away
from the sides, elbows and fingers softly bent, and the legs half-way between
sitting and standing (thighs 45 degrees down), so that no two parts touch that
must later move apart and the hips are shaped for both. Each joint's bind turn
is exported on it (userData "bind"); src/room/godrig.ts poses the joints into
it, binds the skin, and returns them to rest.
"""

from __future__ import annotations

import math

import numpy as np

# His proportions are a real man's, 1.775 m barefoot (1.80 m in his shoes), from the usual
# segment ratios of stature H (Drillis and Contini): hip joint 0.53H, knee 0.285H, ankle 0.039H,
# shoulder 0.818H, chin 0.87H, eyes 0.936H; sitting height 0.52H, seated eye height 0.45H.
#
# Where the leg joints are, relative to Body (rest pose, Blender axes). The
# rest pose is seated, on a 0.45 m seat: thighs level and forward, shins straight down,
# feet flat on the floor.
HIP_X, HIP_Z = 0.09, 0.535
KNEE = (0.02, 0.43, 0.0)       # knee relative to the hip joint: forward along +Y
ANKLE = (0.0, 0.0, -0.44)      # ankle relative to the knee: straight down
ANKLE_UP = 0.095               # the ankle joint above the shoe's sole
# Raising Body by this much, with the thighs turned straight down, stands him on the floor:
# hip height standing = thigh + shin + ankle-to-sole = 0.43 + 0.44 + 0.095.
STAND_LIFT = 0.43

SHOULDER = (0.19, -0.01, 0.15)     # shoulder joint relative to Chest (right side; +x)
UPPER_ARM = 0.3
FOREARM = 0.26

# The modelled pose, as three.js Euler XYZ offsets from rest (radians): halfway between
# the poses he is seen in most, so no joint bends far from where it was sculpted. The arms
# are well out from the sides and a little forward (the shirt's sleeves never touch its
# sides, so they part cleanly however he lifts his arms); the hips and knees are half bent,
# halfway between sitting and standing.
ARM_OUT = 0.45
ARM_FWD = 0.25
ELBOW_BEND = 0.45
LEG_BEND = math.pi / 4

# Fingers of the right hand (the left mirrors x): knuckle (MCP) relative to the
# wrist with the hand hanging, palm facing in (-x), thumb forward (+y); how far
# the finger fans out; the three bone lengths; the modelled curl at the
# knuckle and at the middle joint; the end joint's own fixed curl.
FINGERS = {
    "Index": ((0.003, 0.027, -0.092), 0.07, (0.043, 0.026, 0.021), 0.22, 0.34),
    "Middle": ((0.004, 0.008, -0.096), 0.0, (0.048, 0.029, 0.022), 0.26, 0.38),
    "Ring": ((0.003, -0.01, -0.093), -0.07, (0.045, 0.027, 0.021), 0.3, 0.42),
    "Pinky": ((0.001, -0.026, -0.085), -0.15, (0.035, 0.02, 0.019), 0.36, 0.48),
}
DIP_CURL = 0.22
THUMB_CMC = (-0.01, 0.022, -0.026)
THUMB_MCP = (-0.009, 0.029, -0.028)   # from the CMC joint: the thumb's own palm bone
THUMB_LEN = (0.032, 0.027)
THUMB_BIND = (0.12, 0.28)

# three.js (x, y, z) = C @ Blender (x, y, z)
C = np.array([[1.0, 0, 0], [0, 0, 1], [0, -1, 0]])


def euler_three(e) -> np.ndarray:
    """three.js Euler XYZ as a matrix, in three.js axes."""
    a, b, c = e
    ca, sa, cb, sb, cc, sc = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(c), math.sin(c)
    Rx = np.array([[1, 0, 0], [0, ca, -sa], [0, sa, ca]])
    Ry = np.array([[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]])
    Rz = np.array([[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]])
    return Rx @ Ry @ Rz


def rot_b(e) -> np.ndarray:
    """A three.js Euler XYZ as a rotation in Blender axes."""
    return C.T @ euler_three(e) @ C


Z0 = (0.0, 0.0, 0.0)


def half(e) -> tuple[float, float, float]:
    return (e[0] * 0.5, e[1] * 0.5, e[2] * 0.5)


def joints() -> list[tuple[str, str, tuple[float, float, float], tuple[float, float, float]]]:
    """(name, parent, offset from the parent at rest in Blender axes, BIND rotation)."""
    J: list = [
        ("Body", "God", Z0, Z0),
        ("Torso", "Body", (0.0, -0.04, 0.635), Z0),         # the lower back, a hand above the hips
        ("Chest", "Torso", (0.0, 0.0, 0.22), Z0),            # mid-back, behind the breastbone
        ("Neck", "Chest", (0.0, 0.01, 0.24), Z0),            # the base of the neck (C7)
        ("Head", "Neck", (0.0, 0.025, 0.1165), Z0),          # the top of the neck, under the skull
        ("Lap", "Body", (0.0, 0.0, HIP_Z), (-LEG_BEND, 0.0, 0.0)),   # the shirt's front hem: the thighs' average
        ("Jaw", "Head", (0.0, 0.017, 0.018), Z0),
    ]
    for side, s in (("L", -1), ("R", 1)):
        eye = (s * 0.032, 0.0835, 0.0445)
        J += [(f"Eye{side}", "Head", eye, Z0), (f"Lid{side}", "Head", eye, Z0)]
        sh = (s * SHOULDER[0], SHOULDER[1], SHOULDER[2])
        arm = (ARM_FWD, 0.0, s * ARM_OUT)
        fore = (ELBOW_BEND, 0.0, 0.0)
        J += [
            (f"Arm{side}", "Chest", sh, arm),
            (f"HalfArm{side}", "Chest", sh, half(arm)),
            (f"Forearm{side}", f"Arm{side}", (0.0, 0.0, -UPPER_ARM), fore),
            (f"HalfForearm{side}", f"Arm{side}", (0.0, 0.0, -UPPER_ARM), half(fore)),
            (f"Twist{side}", f"Forearm{side}", (0.0, 0.0, -FOREARM * 0.5), Z0),
            (f"Wrist{side}", f"Forearm{side}", (0.0, 0.0, -FOREARM), Z0),
            (f"Hand{side}", f"Wrist{side}", Z0, Z0),
        ]
        for name, (mcp, spread, lens, c1, c2) in FINGERS.items():
            J += [
                (f"{name}{side}1", f"Hand{side}", (s * mcp[0], mcp[1], mcp[2]), (0.0, 0.0, -s * c1)),
                (f"{name}{side}2", f"{name}{side}1",
                 (0.0, lens[0] * math.sin(spread), -lens[0] * math.cos(spread)), (0.0, 0.0, -s * c2)),
            ]
        J += [
            (f"Thumb{side}1", f"Hand{side}", (s * THUMB_CMC[0], THUMB_CMC[1], THUMB_CMC[2]), (0.0, s * THUMB_BIND[0], 0.0)),
            (f"Thumb{side}2", f"Thumb{side}1", (s * THUMB_MCP[0], THUMB_MCP[1], THUMB_MCP[2]), (0.0, s * THUMB_BIND[1], 0.0)),
        ]
        hip = (s * HIP_X, 0.0, HIP_Z)
        knee = (s * KNEE[0], KNEE[1], KNEE[2])
        ankle = (s * ANKLE[0], ANKLE[1], ANKLE[2])
        thigh, shin = (-LEG_BEND, 0.0, 0.0), (LEG_BEND, 0.0, 0.0)
        J += [
            (f"Thigh{side}", "Body", hip, thigh),
            (f"HalfThigh{side}", "Body", hip, half(thigh)),
            (f"Shin{side}", f"Thigh{side}", knee, shin),
            (f"HalfShin{side}", f"Thigh{side}", knee, half(shin)),
            (f"Foot{side}", f"Shin{side}", ankle, Z0),
        ]
    return J


class Skeleton:
    """Forward kinematics of the joints in the modelled pose (God-local Blender coordinates)."""

    def __init__(self) -> None:
        self.table = joints()
        self.parent: dict[str, str] = {}
        self.offset: dict[str, np.ndarray] = {}
        self.bind: dict[str, tuple[float, float, float]] = {}
        self.R: dict[str, np.ndarray] = {"God": np.eye(3)}
        self.Pos: dict[str, np.ndarray] = {"God": np.zeros(3)}
        for name, parent, off, bind in self.table:
            self.parent[name] = parent
            self.offset[name] = np.array(off, dtype=float)
            self.bind[name] = bind
            Rp, Pp = self.R[parent], self.Pos[parent]
            self.Pos[name] = Pp + Rp @ np.array(off, dtype=float)
            self.R[name] = Rp @ rot_b(bind)

    def P(self, name: str) -> np.ndarray:
        return self.Pos[name].copy()

    def at(self, name: str, local) -> np.ndarray:
        """A point given in a joint's own (modelled-pose) frame."""
        return self.Pos[name] + self.R[name] @ np.asarray(local, dtype=float)

    def axis(self, name: str, local=(0.0, 0.0, -1.0)) -> np.ndarray:
        return self.R[name] @ np.asarray(local, dtype=float)

    def finger(self, side: str, name: str) -> list[np.ndarray]:
        """Knuckle, middle joint, end joint and fingertip of a finger, in the modelled pose."""
        s = 1 if side == "R" else -1
        if name == "Thumb":
            a, b = self.P(f"Thumb{side}1"), self.P(f"Thumb{side}2")
            d = self.axis(f"Thumb{side}2", np.array([s * THUMB_MCP[0], THUMB_MCP[1], THUMB_MCP[2]]) / np.linalg.norm(THUMB_MCP))
            c = b + d * THUMB_LEN[0]
            tip_dir = rot_axis(self.axis(f"Thumb{side}2", (0.0, 0.0, 1.0)), s * 0.2) @ d
            return [a, b, c, c + tip_dir * THUMB_LEN[1]]
        mcp, spread, lens, _, _ = FINGERS[name]
        a, b = self.P(f"{name}{side}1"), self.P(f"{name}{side}2")
        d = self.axis(f"{name}{side}2", (0.0, math.sin(spread), -math.cos(spread)))
        c = b + d * lens[1]
        # the end joint's fixed curl, about the finger's own hinge
        hinge = self.axis(f"{name}{side}2", (0.0, 1.0, 0.0))
        d2 = rot_axis(hinge, s * DIP_CURL) @ d
        return [a, b, c, c + d2 * lens[2]]


def rot_axis(axis, ang: float) -> np.ndarray:
    """Rotation matrix about `axis` by `ang` (right-handed)."""
    a = np.asarray(axis, dtype=float)
    a = a / np.linalg.norm(a)
    x, y, z = a
    c, s, t = math.cos(ang), math.sin(ang), 1 - math.cos(ang)
    return np.array([[t * x * x + c, t * x * y - s * z, t * x * z + s * y],
                     [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
                     [t * x * z - s * y, t * y * z + s * x, t * z * z + c]])


# ---------------------------------------------------------------- skin weights


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


class Seg:
    """A bone as a line segment the skin near it follows. `r` scales distance
    (a thick bone claims skin further out); the skin within `w` of the joint
    at `a` blends with `parent`, through `helper` (half the turn) if given.

    The blend runs across a plane through the joint. For a joint that is bent in the model
    (a seated hip or knee, a curled finger) that plane halves the angle between the bone
    coming in and the bone going out, so the skin on the inside of the bend is shared
    evenly when the joint straightens. `into` is the direction of the bone coming in,
    for a joint that branches off the middle of its parent (a hip off the pelvis);
    otherwise it is the parent's own direction when the parent ends at this joint.
    `normal` sets the plane outright, for a joint whose bone hangs back along its parent
    (a shoulder: a plane square to the hanging arm would cut across the chest)."""

    def __init__(self, bone: str, a, b, r: float, parent: str | None = None,
                 helper: str | None = None, w: float = 0.04, into=None, normal=None) -> None:
        self.bone, self.a, self.b, self.r = bone, np.asarray(a, float), np.asarray(b, float), r
        self.parent, self.helper, self.w = parent, helper, w
        d = self.b - self.a
        self.len = float(np.linalg.norm(d))
        self.axis = d / self.len
        self.into = None if into is None else np.asarray(into, float) / np.linalg.norm(into)
        self.n = self.axis
        self.fixed = normal is not None
        if self.fixed:
            self.n = np.asarray(normal, float) / np.linalg.norm(normal)

    def settle(self, segs: list["Seg"]) -> None:
        """Find the blend plane's normal at this joint (see the class note)."""
        if self.fixed:
            return
        into = self.into
        if into is None:
            par = next((p for p in segs if p.bone == self.parent), None)
            if par is not None and np.linalg.norm(par.b - self.a) < 1e-6:
                into = par.axis
        if into is not None:
            m = into + self.axis
            if np.linalg.norm(m) > 1e-6:
                self.n = m / np.linalg.norm(m)

    def dist(self, V: np.ndarray) -> np.ndarray:
        t = np.clip((V - self.a) @ self.axis, 0, self.len)
        return np.linalg.norm(V - (self.a + t[:, None] * self.axis), axis=1)


def _blend(base: np.ndarray, k: np.ndarray, helper: bool) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Split weight `base` across a joint: (before, helper, after)."""
    if helper:
        return base * (1 - k) ** 2, base * 2 * k * (1 - k), base * k * k
    return base * (1 - k), np.zeros_like(base), base * k


def seg_weights(V: np.ndarray, segs: list[Seg]) -> dict[str, np.ndarray]:
    """Each vertex follows its nearest bone, blended across the joints at either end."""
    N = len(V)
    W: dict[str, np.ndarray] = {}

    def add(name: str | None, idx: np.ndarray, w: np.ndarray) -> None:
        if name is None:
            return
        if name not in W:
            W[name] = np.zeros(N)
        np.add.at(W[name], idx, w)

    for s in segs:
        s.settle(segs)
    D = np.stack([s.dist(V) / s.r for s in segs], axis=1)
    prim = D.argmin(axis=1)
    for i, s in enumerate(segs):
        idx = np.nonzero(prim == i)[0]
        if len(idx) == 0:
            continue
        v = V[idx]
        wb = np.ones(len(idx))
        if s.parent:
            k = smoothstep(-s.w, s.w, (v - s.a) @ s.n)
            before, mid, wb = _blend(wb, k, s.helper is not None)
            add(s.parent, idx, before)
            add(s.helper, idx, mid)
        kids = [c for c in segs if c.parent == s.bone]
        if kids:
            dj = np.stack([np.linalg.norm(v - c.a, axis=1) for c in kids], axis=1)
            ci = dj.argmin(axis=1)
            for j, c in enumerate(kids):
                mm = np.nonzero(ci == j)[0]
                if len(mm) == 0:
                    continue
                k = smoothstep(-c.w, c.w, (v[mm] - c.a) @ c.n)
                keep, mid, after = _blend(wb[mm], k, c.helper is not None)
                wb[mm] = keep
                add(c.helper, idx[mm], mid)
                add(c.bone, idx[mm], after)
        add(s.bone, idx, wb)
    return W


def top4(W: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    """Keep each vertex's four strongest bones, normalised."""
    names = list(W)
    M = np.stack([W[n] for n in names], axis=1)
    if M.shape[1] > 4:
        order = np.argsort(-M, axis=1)
        mask = np.zeros_like(M, dtype=bool)
        np.put_along_axis(mask, order[:, :4], True, axis=1)
        M = np.where(mask, M, 0)
    M = M / np.maximum(M.sum(axis=1, keepdims=True), 1e-9)
    return {n: M[:, i] for i, n in enumerate(names) if M[:, i].max() > 1e-4}
