"""A human hand and forearm as a signed distance field, posed by a skeleton.

Everything here is in centimetres, in the hand's own frame H:
  +y  along the hand, from the wrist joint toward the middle fingertip,
  +z  out of the palm (the palmar side),
  +x  toward the little finger of a LEFT hand (its thumb is on -x).
A right hand is the same hand mirrored in x (see `Hand(side="R")`).

The skeleton is laid out from real proportions (an adult hand about 18.5 cm
from the wrist crease to the middle fingertip and 8.3 cm across the knuckles;
phalanx lengths from anthropometric tables), then posed by joint angles. The
skin is built from that skeleton: round cones along the bones, fat pads on the
palmar side of every phalanx, the palm as a rounded outline bent into a cup,
the thenar and hypothenar eminences, the webs, knuckles, nails, the wrist and
forearm. Each finger blends into the palm but never into its neighbour, so
fingers held together keep the small gap real fingers have.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

import hand_sdf as S

F32 = np.float32
D = math.radians
FINGERS = ("index", "middle", "ring", "pinky")


@dataclass
class Pose:
    # per finger (index, middle, ring, pinky): flexion at MCP, PIP, DIP (degrees, + toward the palm)
    mcp: tuple = (9.0, 10.0, 12.0, 13.0)
    pip: tuple = (11.0, 13.0, 15.0, 16.0)
    dip: tuple = (6.0, 7.0, 8.0, 9.0)
    # abduction at the MCP (degrees, + toward the thumb) and axial roll (+ turns the pad toward the thumb)
    spread: tuple = (-1.2, 0.0, 1.0, 1.5)
    roll: tuple = (-3.0, 0.0, 3.0, 4.0)
    # thumb: metacarpal direction (radial and palmar abduction), roll of the pad, MP and IP flexion
    t_radial: float = 27.0
    t_palmar: float = 17.0
    t_roll: float = 62.0
    t_mp: float = 14.0
    t_ip: float = 22.0
    # the cupped palm: bend radius across the hand (cm), and wrist extension (+ = back of the hand toward the forearm)
    cup: float = 11.0
    wrist_ext: float = 22.0
    wrist_dev: float = 0.0     # + toward the little finger (ulnar deviation)


# phalanx lengths, joint centre to joint centre; the last one runs to the fingertip (cm)
LEN = {
    "index": (3.95, 2.35, 2.05),
    "middle": (4.35, 2.7, 2.2),
    "ring": (4.1, 2.6, 2.12),
    "pinky": (3.3, 1.95, 1.9),
}
# radii at MCP, PIP, DIP and the tip (cm): fingers are about 2 cm across at the base
RAD = {
    "index": (1.0, 0.92, 0.82, 0.72),
    "middle": (1.03, 0.95, 0.85, 0.74),
    "ring": (0.96, 0.88, 0.78, 0.69),
    "pinky": (0.85, 0.77, 0.69, 0.61),
}
# half width and half thickness of each finger's section (cm) at: the base of the proximal phalanx, its middle,
# the PIP joint, the middle phalanx's waist, the DIP joint, and the fingertip
_SEC = {
    "index": ((1.0, 0.9), (0.95, 0.84), (1.0, 0.84), (0.88, 0.74), (0.86, 0.72), (0.78, 0.6)),
    "middle": ((1.04, 0.93), (0.99, 0.87), (1.03, 0.86), (0.91, 0.76), (0.89, 0.74), (0.8, 0.62)),
    "ring": ((0.97, 0.88), (0.92, 0.82), (0.96, 0.81), (0.85, 0.71), (0.83, 0.69), (0.75, 0.58)),
    "pinky": ((0.85, 0.78), (0.8, 0.72), (0.83, 0.71), (0.74, 0.62), (0.72, 0.6), (0.66, 0.52)),
}
# widths a little under the tables' at the knuckles (fingers held together then sit side by side without
# fanning out), and a little over them along the middle and last phalanges, whose soft sides press together in a
# hand held closed: so a cupped hand's fingers meet all along, not only at the knuckles
_SCALE = (0.93, 0.93, 0.93, 1.04, 1.06, 1.06)
SEC = {k: tuple((w * f, t) for f, (w, t) in zip(_SCALE, v)) for k, v in _SEC.items()}
# MCP joint centres in the flat palm (x, y, z)
MCP = {
    "index": (-2.62, 9.25, 0.05),
    "middle": (-0.55, 9.62, 0.0),
    "ring": (1.42, 9.2, 0.05),
    "pinky": (3.2, 8.15, 0.15),
}
# metacarpal bases (carpometacarpal joints)
CMC = {
    "index": (-1.35, 1.75, -0.1),
    "middle": (-0.25, 1.9, -0.15),
    "ring": (0.85, 1.75, -0.1),
    "pinky": (1.85, 1.45, 0.0),
}
THUMB_CMC = (-2.15, 1.55, 0.75)
THUMB_LEN = (4.5, 3.3, 2.9)
THUMB_RAD = (1.0, 1.08, 1.02, 0.9)
# the thumb's sections are scaled by this (the right hand that holds the phone, seen close, sets it a little lower)
THUMB_SCALE = 1.0


@dataclass
class Bone:
    name: str
    parent: str | None
    head: np.ndarray
    tail: np.ndarray
    frame: np.ndarray        # columns: x (flexion axis), y (along the bone), z (palmar)


@dataclass
class Hand:
    pose: Pose = field(default_factory=Pose)
    side: str = "L"

    def __post_init__(self) -> None:
        self.bend = S.Bend(x0=0.2, R=self.pose.cup)
        self.bones: dict[str, Bone] = {}
        self.spread = list(self.pose.spread)
        self._skeleton()
        self._separate()
        self._fields()

    def _gap(self, a: str, b: str) -> float:
        """The smallest gap (cm) between fingers a and b, sampled along b: from b's axis toward a's, step out
        of b, then read how far a is. Negative when they overlap."""
        fa, fb = self._finger(a), self._finger(b)
        Ab = [self.bones[f"{a}_{k}"] for k in (1, 2, 3)]
        best = 1e9
        for k in (1, 2, 3):
            bb = self.bones[f"{b}_{k}"]
            for s in (np.linspace(0.45, 1.0, 5) if k == 1 else np.linspace(0.0, 1.0, 6)):
                p = bb.head + (bb.tail - bb.head) * s
                # nearest point on a's chain
                q, dq = None, 1e9
                for ba in Ab:
                    ab = ba.tail - ba.head
                    t = np.clip((p - ba.head) @ ab / (ab @ ab), 0, 1)
                    c = ba.head + ab * t
                    if np.linalg.norm(c - p) < dq:
                        q, dq = c, np.linalg.norm(c - p)
                d = (q - p) / max(dq, 1e-9)
                ts = np.linspace(0.0, 2.0, 201)
                P = (p[None, :] + ts[:, None] * d[None, :]).astype(F32)
                vb = fb(P)
                i = int(np.argmax(vb > 0))
                best = min(best, float(fa(P[i:i + 1])[0]))
        return best

    def _separate(self, gap: float = 0.1) -> None:
        """Fingers held together touch but don't run into each other: turn each one (from the middle finger
        out) just far enough at its knuckle to leave `gap` at the closest point."""
        order = [("middle", "index", +1), ("middle", "ring", -1), ("ring", "pinky", -1)]
        for a, b, sgn in order:
            i = FINGERS.index(b)
            for _ in range(40):
                g = self._gap(a, b)
                if g >= gap:
                    # don't leave them further apart than needed either
                    if g < gap + 0.12:
                        break
                    self.spread[i] -= sgn * 0.25
                else:
                    self.spread[i] += sgn * 0.5
                self._skeleton()

    # ------------------------------------------------------------ skeleton

    def _skeleton(self) -> None:
        P = self.pose
        B = self.bend
        e = D(P.wrist_ext)
        # the forearm runs back from the wrist joint, tilted by the wrist's extension (toward -z, the back)
        fdir = np.array([math.sin(D(P.wrist_dev)) * 0.0, -math.cos(e), -math.sin(e)])
        self.elbow = fdir * 26.0
        self.forearm_dir = fdir
        fr = S.basis(-fdir, np.array([0.0, math.sin(e), math.cos(e)]))
        self.bones["forearm"] = Bone("forearm", None, self.elbow * (11.0 / 26.0), np.zeros(3), fr)
        self.bones["wrist"] = Bone("wrist", "forearm", np.zeros(3), np.array([-0.4, 6.0, 0.1]), np.eye(3))
        self.mcp = {}
        self.tips = {}
        for i, fn in enumerate(FINGERS):
            flat = np.array(MCP[fn], np.float64)
            j0 = B.fwd(flat)[0]
            base = B.frame(flat[0])
            F = base @ S.rz(D(self.spread[i])) @ S.ry(D(P.roll[i])) @ S.rx(D(P.mcp[i]))
            L = LEN[fn]
            j1 = j0 + F[:, 1] * L[0]
            F1 = F @ S.rx(D(P.pip[i]))
            j2 = j1 + F1[:, 1] * L[1]
            F2 = F1 @ S.rx(D(P.dip[i]))
            j3 = j2 + F2[:, 1] * L[2]
            self.bones[fn + "_1"] = Bone(fn + "_1", "wrist", j0, j1, F)
            self.bones[fn + "_2"] = Bone(fn + "_2", fn + "_1", j1, j2, F1)
            self.bones[fn + "_3"] = Bone(fn + "_3", fn + "_2", j2, j3, F2)
            self.mcp[fn] = j0
            self.tips[fn] = j3
        # thumb: the metacarpal leaves the trapezium radially (-x) and toward the palm (+z)
        c = np.array(THUMB_CMC, np.float64)
        d = np.array([-math.sin(D(P.t_radial)), math.cos(D(P.t_radial)), 0.0])
        d = d * math.cos(D(P.t_palmar)) + np.array([0, 0, 1.0]) * math.sin(D(P.t_palmar))
        # the pad faces back across the palm (+x) and a little up; t_roll turns it from flat (0) toward the fingers
        T0 = S.basis(d, np.array([0.0, 0.0, 1.0])) @ S.ry(D(P.t_roll))
        L = THUMB_LEN
        j1 = c + T0[:, 1] * L[0]
        T1 = T0 @ S.rx(D(P.t_mp))
        j2 = j1 + T1[:, 1] * L[1]
        T2 = T1 @ S.rx(D(P.t_ip))
        j3 = j2 + T2[:, 1] * L[2]
        self.bones["thumb_1"] = Bone("thumb_1", "wrist", c, j1, T0)
        self.bones["thumb_2"] = Bone("thumb_2", "thumb_1", j1, j2, T1)
        self.bones["thumb_3"] = Bone("thumb_3", "thumb_2", j2, j3, T2)
        self.tips["thumb"] = j3

    # ------------------------------------------------------------ the skin

    def _finger(self, fn: str) -> S.Field:
        b1, b2, b3 = (self.bones[f"{fn}_{k}"] for k in (1, 2, 3))
        s = SEC[fn]
        L = LEN[fn]
        F1, F2, F3 = b1.frame, b2.frame, b3.frame
        j0, j1, j2, j3 = b1.head, b2.head, b3.head, b3.tail
        tipc = j3 - F3[:, 1] * s[5][1] * 0.98
        st = lambda *rows: [(r[0], r[1][0], r[1][1]) for r in rows]  # noqa: E731
        core = S.union(
            0.12,
            S.eloft(j0 - F1[:, 1] * 0.5, j1, st((0, s[0]), (0.5, s[1]), (1, s[2])), F1[:, 2]),
            S.eloft(j1, j2, st((0, s[2]), (0.5, s[3]), (1, s[4])), F2[:, 2]),
            S.eloft(j2, tipc, st((0, s[4]), (0.55, (s[4][0] * 0.97, s[4][1] * 0.95)), (1, s[5])), F3[:, 2]),
        )
        parts = []
        # fat pads on the palmar side of each phalanx; the pulp of the fingertip is the fullest
        for b, (w, t), ln in ((b1, s[1], L[0]), (b2, s[3], L[1])):
            c = b.head + b.frame[:, 1] * ln * 0.56 + b.frame[:, 2] * t * 0.36
            parts.append(S.ellipsoid(c, (w * 0.84, ln * 0.4, t * 0.68), b.frame))
        w, t = s[5]
        c = j2 + F3[:, 1] * L[2] * 0.56 + F3[:, 2] * t * 0.36
        parts.append(S.ellipsoid(c, (w * 0.95, L[2] * 0.42, t * 0.84), F3))
        f_pads = S.union(0.3, *parts)
        # the nail: a slightly raised, flattened plate on the back of the last phalanx
        tn = 0.5 * (s[4][1] + t)
        nc = j2 + F3[:, 1] * L[2] * 0.6 - F3[:, 2] * (tn - 0.2)
        nail = S.ellipsoid(nc, (w * 0.74, L[2] * 0.47, 0.24), F3)

        def f(p):
            d = S.smin(core(p), f_pads(p), 0.4)
            return S.smin(d, nail(p), 0.1)
        return f

    def _thumb(self) -> S.Field:
        b1, b2, b3 = (self.bones[f"thumb_{k}"] for k in (1, 2, 3))
        L = THUMB_LEN
        T1, T2, T3 = b1.frame, b2.frame, b3.frame
        # (half width, half thickness): the thumb is broad and a little flat
        k = THUMB_SCALE
        s_mp, s_mid, s_ip, s_tip = ((w * k, t * k) for w, t in ((1.14, 1.0), (1.08, 0.92), (1.14, 0.92), (1.02, 0.78)))
        tipc = b3.tail - T3[:, 1] * s_tip[1] * 0.95
        w2 = b2.head + T2[:, 1] * L[1] * 0.5
        core = S.union(
            0.12,
            S.eloft(b1.head + T1[:, 1] * 1.2, b1.tail, [(0, 1.0, 0.9), (1, s_mp[0], s_mp[1])], T1[:, 2]),
            S.eloft(b2.head, b3.head, [(0, s_mp[0], s_mp[1]), (0.5, s_mid[0], s_mid[1]), (1, s_ip[0], s_ip[1])], T2[:, 2]),
            S.eloft(b3.head, tipc, [(0, s_ip[0], s_ip[1]), (0.5, s_ip[0] * 0.97, s_ip[1] * 0.95), (1, s_tip[0], s_tip[1])],
                    T3[:, 2]),
        )
        pads = S.union(
            0.3,
            S.ellipsoid(b2.head + T2[:, 1] * L[1] * 0.52 + T2[:, 2] * 0.3, (0.95, L[1] * 0.42, 0.66), T2),
            S.ellipsoid(b3.head + T3[:, 1] * L[2] * 0.52 + T3[:, 2] * 0.26, (1.02, L[2] * 0.44, 0.7), T3),
        )
        nc = b3.head + T3[:, 1] * L[2] * 0.6 - T3[:, 2] * (0.82 - 0.2)
        nail = S.ellipsoid(nc, (0.76, L[2] * 0.46, 0.25), T3)

        def f(p):
            d = S.smin(core(p), pads(p), 0.4)
            return S.smin(d, nail(p), 0.1)
        return f

    def _palm(self) -> S.Field:
        """The palm in flat coordinates (bent by the caller)."""
        # outline of the palm seen from the front: wrist, the radial edge up to the index knuckle, the knuckle
        # row, the ulnar edge down the hypothenar
        outline = [(-2.55, 0.0), (-3.25, 3.0), (-3.65, 7.0), (-3.6, 9.4), (-2.85, 10.65), (-0.6, 11.05),
                   (1.45, 10.65), (3.25, 9.7), (4.05, 8.4), (4.15, 5.5), (3.75, 2.2), (2.95, 0.0)]
        slab = S.prism(outline, -1.2, 1.6, 1.0)
        # the back of the hand stops at the knuckles; only the palm side runs on under the fingers
        back = S.plane((0.0, 1.0, -0.55), 10.15)
        parts = []
        # metacarpal shafts (the back of the hand) and heads (the knuckles)
        for fn in FINGERS:
            a, b = np.array(CMC[fn]), np.array(MCP[fn])
            parts.append(S.cone(a + np.array([0, 0, -0.15]), b + np.array([0, 0, -0.1]), 0.62, 0.95))
        # the hypothenar eminence along the little-finger edge, and the heel of the palm
        parts.append(S.ellipsoid((2.85, 3.9, 0.95), (1.4, 3.4, 1.1), S.rz(D(-5))))
        parts.append(S.ellipsoid((0.35, 1.3, 0.75), (2.5, 1.5, 1.05)))
        f_parts = S.union(0.9, *parts)
        # the hollow of the palm
        hollow = S.ellipsoid((0.25, 5.6, 3.55), (2.5, 3.0, 1.3))

        def f(p):
            d = S.smax(slab(p), back(p), 0.9)
            d = S.smin(d, f_parts(p), 0.9)
            return S.smax(d, -hollow(p), 1.2)
        return f

    def _palm_posed(self) -> S.Field:
        """Parts of the palm that follow the fingers: the pads under the knuckles and the webs between fingers."""
        parts = []
        base = {}
        for fn in FINGERS:
            b = self.bones[fn + "_1"]
            w, t = SEC[fn][0]
            c = b.head + b.frame[:, 1] * 0.55 + b.frame[:, 2] * (t * 0.62)
            parts.append(S.ellipsoid(c, (w * 1.0, 1.25, 0.6), b.frame))
            base[fn] = b.head + b.frame[:, 1] * 0.75 + b.frame[:, 2] * (t * 0.35)
        names = list(FINGERS)
        for a, b in zip(names[:-1], names[1:]):
            A, B = base[a], base[b]
            Fa, Fb = self.bones[a + "_1"].frame, self.bones[b + "_1"].frame
            M = S.basis(Fa[:, 1] + Fb[:, 1], Fa[:, 2] + Fb[:, 2])
            c = 0.5 * (A + B)
            parts.append(S.ellipsoid(c, (0.5 * np.linalg.norm(A - B) + 0.3, 0.95, 0.5), M))
        return S.union(0.6, *parts)

    def _thenar(self) -> S.Field:
        """The ball of the thumb, along the thumb's metacarpal, in posed coordinates."""
        b1 = self.bones["thumb_1"]
        T = b1.frame
        c = b1.head + T[:, 1] * 2.1 + T[:, 2] * 0.4 + np.array([0.4, 0.0, 0.15])
        M = S.basis(T[:, 1] * 0.7 + np.array([0.0, 0.3, 0.0]), np.array([0.0, 0.0, 1.0]))
        a = S.ellipsoid(c, (2.0, 3.0, 1.3), M)
        # the deep part toward the palm's centre
        b = S.ellipsoid((-1.05, 3.5, 1.05), (1.5, 2.2, 0.95), S.rz(D(22)))
        # the web between thumb and index, on the back
        w = S.ellipsoid(b1.tail * 0.55 + np.array(MCP["index"]) * 0.45 + np.array([0.3, -0.6, -0.35]),
                        (1.2, 1.9, 0.62), S.rz(D(-30)))
        return S.union(0.9, a, b, w)

    def _forearm(self) -> S.Field:
        fd = self.forearm_dir
        e = D(self.pose.wrist_ext)
        zdir = np.array([0.0, math.sin(e), math.cos(e)])
        p0 = np.array([0.2, 0.3, 0.15])
        arm = S.eloft(p0, p0 + fd * 18.0,
                      [(0, 2.85, 1.85), (0.25, 2.95, 1.95), (0.55, 3.25, 2.3), (1.0, 3.7, 2.85)], zdir)
        # the head of the ulna (little-finger side, back) and the radial styloid (thumb side)
        ulna = S.ellipsoid(p0 + fd * 1.6 + np.array([2.0, 0, 0]) - zdir * 0.6, (0.65, 0.95, 0.6))
        styl = S.ellipsoid(p0 + fd * 0.8 + np.array([-2.2, 0, 0]) - zdir * 0.15, (0.5, 1.0, 0.6))
        return S.union(0.9, arm, ulna, styl)

    def _fields(self) -> None:
        palm_flat = self._palm()
        palm = self.bend.wrap(palm_flat)
        posed = self._palm_posed()
        thenar = self._thenar()
        forearm = self._forearm()
        fingers = {fn: self._finger(fn) for fn in FINGERS}
        thumb = self._thumb()

        def hand_body(p):
            d = S.smin(palm(p), posed(p), 0.8)
            d = S.smin(d, thenar(p), 1.2)
            return S.smin(d, forearm(p), 1.8)

        self.f_palm = hand_body
        self.f_fingers = fingers
        self.f_thumb = thumb

        def skin(p):
            body = hand_body(p)
            d = S.smin(body, thumb(p), 1.3)
            for fn in FINGERS:
                d = np.minimum(d, S.smin(body, fingers[fn](p), 0.6))
            return d

        self.f_skin = skin

    # ------------------------------------------------------------ helpers

    def field(self) -> S.Field:
        """The skin in this hand's own frame (mirrored for a right hand)."""
        if self.side == "L":
            return self.f_skin

        def g(p):
            q = p.copy()
            q[:, 0] = -q[:, 0]
            return self.f_skin(q)
        return g

    def mirror(self, v: np.ndarray) -> np.ndarray:
        if self.side == "L":
            return v
        v = np.array(v, np.float64, copy=True)
        v[..., 0] = -v[..., 0]
        return v

    def palm_centre(self) -> tuple[np.ndarray, np.ndarray]:
        """The middle of the hollow of the palm, on the skin, and the skin's normal there (this hand's frame)."""
        q = self.bend.fwd(np.array([0.3, 5.6, 0.0]))[0]
        n = self.bend.frame(0.3)[:, 2]
        ts = np.linspace(-1.0, 5.0, 1201)
        P = (q[None, :] + ts[:, None] * n[None, :]).astype(F32)
        d = self.f_skin(P)
        i = int(np.argmax(d > 0))
        c = P[i].astype(np.float64)
        g = S.gradient(self.f_skin, c[None, :].astype(F32), 0.02)[0]
        g = g / np.linalg.norm(g)
        return self.mirror(c), self.mirror(g)

    def bounds(self) -> tuple[np.ndarray, np.ndarray]:
        pts = [b.head for b in self.bones.values()] + [b.tail for b in self.bones.values()]
        pts += [self.elbow * 0.75]
        P = np.array(pts)
        lo, hi = P.min(0) - 2.2, P.max(0) + 2.2
        if self.side == "R":
            lo[0], hi[0] = -hi[0], -lo[0]
        return lo, hi


def metres(f: S.Field) -> S.Field:
    """A field written in centimetres, read in metres."""
    return lambda p: f(p * F32(100.0)) * F32(0.01)
