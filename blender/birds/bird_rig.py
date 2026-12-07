"""The birds' one skeleton, the body's skin weights, and the three clips.

Every bone rests unrotated (in glTF each joint's rest rotation is identity), so
a joint's local axes are always the bird's own: x = its left, y = up, z = the way
it faces. A rotation keyed on a bone is a turn about those axes, taken at the
bone's pivot. Poses are designed in bird space (each bone's world rotation and
pivot), then turned into local rotations (and, for the tail feathers, small
translations) for the clips:

- spread: one pose. Wings open and raised as on landing, primaries fanned, tail
  fanned and lowered. Keys wing_*, pri_*, sec_*, tail, tail_*.
- flap: one wingbeat, looping (FLAP_SECONDS long). Keys wing_*, pri_*, sec_*,
  tail, tail_*.
- grip: one pose. Toes closed round a 1.5 cm perch whose top is at the origin.
  Keys toe_*.
"""

from __future__ import annotations

import math

import numpy as np

from bird_shape import Body, unit, v

FLAP_SECONDS = 0.125
FLAP_KEYS = 12
M = np.diag([-1.0, 1.0, 1.0]).astype(np.float32)   # mirror left -> right


def frame(axis, normal) -> np.ndarray:
    a = unit(axis)
    n = np.asarray(normal, np.float32)
    n = unit(n - a * float(n @ a))
    return np.stack([a, n, np.cross(a, n)], axis=1)


def rot_axis(axis, ang: float) -> np.ndarray:
    a = unit(axis)
    x, y, z = a
    c, s, C = math.cos(ang), math.sin(ang), 1 - math.cos(ang)
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]], np.float32)


def rot_between(a, b) -> np.ndarray:
    a, b = unit(a), unit(b)
    c = float(a @ b)
    ax = np.cross(a, b)
    s = float(np.linalg.norm(ax))
    if s < 1e-7:
        return np.eye(3, dtype=np.float32)
    return rot_axis(ax / s, math.atan2(s, c))


def quat(R: np.ndarray) -> np.ndarray:
    """Rotation matrix -> quaternion (w, x, y, z)."""
    m = R.astype(np.float64)
    t = m[0, 0] + m[1, 1] + m[2, 2]
    if t > 0:
        s = math.sqrt(t + 1.0) * 2
        q = [0.25 * s, (m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        q = [(m[2, 1] - m[1, 2]) / s, 0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s]
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        q = [(m[0, 2] - m[2, 0]) / s, (m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s]
    else:
        s = math.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        q = [(m[1, 0] - m[0, 1]) / s, (m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s]
    q = np.array(q)
    return q / np.linalg.norm(q)


def mat_from_quat(q) -> np.ndarray:
    w, x, y, z = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]], np.float32)


def slerp_R(R: np.ndarray, t: float) -> np.ndarray:
    """Rotation part way from identity to R."""
    q = quat(R)
    if q[0] < 0:
        q = -q
    ang = 2 * math.acos(min(1.0, q[0]))
    if ang < 1e-7:
        return np.eye(3, dtype=np.float32)
    axis = q[1:] / math.sin(ang / 2)
    return rot_axis(axis, ang * t)


class Skeleton:
    def __init__(self) -> None:
        self.names: list[str] = []
        self.parent: dict[str, str | None] = {}
        self.pivot: dict[str, np.ndarray] = {}

    def add(self, name: str, parent: str | None, pivot) -> None:
        self.names.append(name)
        self.parent[name] = parent
        self.pivot[name] = np.asarray(pivot, np.float32)

    def children(self, name: str) -> list[str]:
        return [n for n in self.names if self.parent[n] == name]

    def local(self, pose: dict) -> dict:
        """World pose {bone: (R, p)} -> local {bone: (quat wxyz, translation)} for the bones in pose."""
        out = {}
        for nm, (R, p) in pose.items():
            par = self.parent[nm]
            if par is not None and par in pose:
                Rp, pp = pose[par]
            else:
                Rp, pp = np.eye(3, dtype=np.float32), self.pivot[par] if par else np.zeros(3, np.float32)
            Rl = Rp.T @ R
            rest_off = self.pivot[nm] - (self.pivot[par] if par else 0)
            t = Rp.T @ (p - pp) - rest_off
            out[nm] = (quat(Rl), t.astype(np.float32))
        return out


def build_skeleton(body: Body, wingd: dict, chains: dict, tail_cards: list, jaw_pivot, eye_info) -> Skeleton:
    s = body.shape
    sk = Skeleton()
    sk.add("root", None, v(0, 0, 0))
    heel = chains["L"]["heel"]
    sk.add("body", "root", v(0, heel[1] + 0.35, heel[2] * 0.5 + body.B[2] * 0.3))
    nb = body.B + body.axis * s.body[2] * 0.45 + body.up * s.body[1] * 0.3
    sk.add("neck", "body", nb)
    Mh = body.Mh
    sk.add("head", "neck", body.H - Mh[:, 2] * body.Hr[2] * 0.3 - Mh[:, 1] * body.Hr[1] * 0.35)
    sk.add("jaw", "head", jaw_pivot)
    sk.add("tail", "body", body.T - body.tail_dir * s.tail * 0.2)
    j = wingd["joints"]
    for side, sg in (("L", 1), ("R", -1)):
        m = (lambda p: p) if sg > 0 else (lambda p: M @ p)
        sk.add(f"wing_{side}1", "body", m(j["shoulder"]))
        sk.add(f"wing_{side}2", f"wing_{side}1", m(j["elbow"]))
        sk.add(f"wing_{side}3", f"wing_{side}2", m(j["wrist"]))
    for side in ("L", "R"):
        ch = chains[side]
        sk.add(f"leg_{side}", "root", ch["heel"])
        sk.add(f"foot_{side}", f"leg_{side}", ch["foot"] + v(0, 0.0, 0))
        for bones, joints, pd, ln in ch["toes"]:
            par = f"foot_{side}"
            for b, p in zip(bones, joints):
                sk.add(b, par, p)
                par = b
    for side, sg in (("L", 1), ("R", -1)):
        for cd in wingd["cards"]:
            nm = cd.name.replace("_L", f"_{side}")
            par = cd.parent.replace("_L", f"_{side}")
            sk.add(nm, par, cd.base if sg > 0 else M @ cd.base)
    for cd in tail_cards:
        sk.add(cd.name, "tail", cd.base)
    return sk


def body_weights(body: Body, loft: dict, V: np.ndarray, uvgrid: np.ndarray) -> dict:
    """Head, neck, body and tail weights for the body skin. Each vertex is placed
    along the spine (0 at the head centre, 1 at the tail base) by its nearest
    spine point; the head takes what lies inside its ellipsoid, the neck the band
    from there to just past the neck joint, the tail what is near the tail base."""
    s = body.shape
    sp = body.spine[::3]
    nsp = len(sp)
    d = np.linalg.norm(V[:, None, :] - sp[None, :, :], axis=2)
    sig = d.argmin(axis=1) / (nsp - 1.0)
    nb = body.B + body.axis * s.body[2] * 0.45 + body.up * s.body[1] * 0.3
    s_nb = float(np.linalg.norm(sp - nb, axis=1).argmin() / (nsp - 1.0))

    def sm(a, b, x):
        t = np.clip((x - a) / (b - a), 0, 1)
        return t * t * (3 - 2 * t)

    d_head = np.linalg.norm((V - body.H) @ body.Mh / body.Hr, axis=1)
    w_head = 1 - sm(0.95, 1.4, d_head)
    w_head = np.where(uvgrid[:, 1] < int((loft["kind"] == 0).sum()), 1.0, w_head)
    rest = 1 - w_head
    w_neck = rest * (1 - sm(s_nb - 0.04, s_nb + 0.14, sig))
    d_tail = np.linalg.norm(V - body.T, axis=1)
    w_tail = (1 - sm(0.3, 1.2, d_tail)) * sm(0.75, 0.95, sig)
    w_tail = np.minimum(w_tail, rest - w_neck)
    w_body = np.clip(rest - w_neck - w_tail, 0, 1)
    tot = w_head + w_neck + w_body + w_tail
    return {"head": w_head / tot, "neck": w_neck / tot, "body": w_body / tot, "tail": w_tail / tot}


# ---------------------------------------------------------------- poses


def wing_spread_targets(sk: Skeleton, wingd: dict) -> dict:
    """World rotations of the left wing's bones, opened flat (before raising)."""
    j = wingd["joints"]
    rest = {
        "wing_L1": frame(j["elbow"] - j["shoulder"], v(1, 0.2, 0)),
        "wing_L2": frame(j["wrist"] - j["elbow"], v(1, 0.2, 0)),
        "wing_L3": frame(j["hand"] - j["wrist"], v(1, 0.2, 0)),
    }
    tgt = {
        "wing_L1": frame(v(0.72, 0.0, -0.52), v(0, 1, 0)),
        "wing_L2": frame(v(0.9, 0.0, 0.40), v(0, 1, 0)),
        "wing_L3": frame(v(0.97, 0.0, -0.2), v(0, 1, 0)),
    }
    out = {k: tgt[k] @ rest[k].T for k in rest}
    for cd in wingd["cards"]:
        rf = frame(cd.tip - cd.base, cd.normal)
        if cd.kind == "primary":
            th = math.radians(-70 + 63 * cd.index / 8.0)
            d = v(math.cos(th), 0.0, math.sin(th))
        elif cd.kind == "secondary":
            th = math.radians(-74 - 16 * cd.index / 5.0)
            d = v(math.cos(th), 0.0, math.sin(th))
        else:
            th = math.radians(-95 - 8 * cd.index)
            d = v(math.cos(th), 0.0, math.sin(th))
        out[cd.name] = frame(d, v(0, 1, 0)) @ rf.T
    return out


def wing_pose(sk: Skeleton, wingd: dict, targets: dict, ext: float, elev: float, sweep: float = 0.0,
              twist: float = 0.0) -> dict:
    """World pose of both wings: opened by ext (0 folded .. 1 spread), raised by elev
    (radians, + up) and swept forward by sweep about the shoulder."""
    pose = {}
    names = ["wing_L1", "wing_L2", "wing_L3"] + [cd.name for cd in wingd["cards"]]
    Rw = {n: slerp_R(targets[n], ext) for n in names}
    S = sk.pivot["wing_L1"]
    Rr = rot_axis(v(0, 0, 1), elev) @ rot_axis(v(0, 1, 0), sweep) @ rot_axis(v(1, 0, 0), twist)
    # forward kinematics for pivots
    P = {"wing_L1": S}
    order = ["wing_L1", "wing_L2", "wing_L3"] + [cd.name for cd in wingd["cards"]]
    for n in order[1:]:
        par = sk.parent[n]
        P[n] = P[par] + Rw[par] @ (sk.pivot[n] - sk.pivot[par])
    for n in order:
        R = Rr @ Rw[n]
        p = S + Rr @ (P[n] - S)
        pose[n] = (R, p)
        nr = n.replace("_L", "_R")
        pose[nr] = (M @ R @ M, M @ p)
    return pose


def tail_pose(sk: Skeleton, tail_cards: list, body: Body, fan: float, droop: float, open_fan: float) -> dict:
    """Tail bone lowered by droop (radians); feathers fanned by `fan` (0..1)."""
    td = body.tail_dir
    up = unit(np.cross(X_, td) * -1)
    if up[1] < 0:
        up = -up
    piv = sk.pivot["tail"]
    Rt = rot_axis(v(1, 0, 0), droop)
    pose = {"tail": (Rt, piv)}
    for cd in tail_cards:
        sgn = 1 if "_L" in cd.name else -1
        i = cd.index
        ang = math.radians(open_fan * (i + 0.5)) * sgn * fan
        Rf = rot_axis(up, ang)
        # bases slide apart along the pygostyle's width
        base = sk.pivot[cd.name] + v(sgn * 0.045 * i * fan, 0, 0)
        R = Rt @ Rf
        p = piv + Rt @ (base - piv)
        pose[cd.name] = (R, p)
    return pose


X_ = v(1, 0, 0)


def spread_pose(sk, wingd, tail_cards, body) -> dict:
    tg = wing_spread_targets(sk, wingd)
    pose = wing_pose(sk, wingd, tg, 1.0, math.radians(22), sweep=math.radians(8), twist=math.radians(-6))
    pose.update(tail_pose(sk, tail_cards, body, 1.0, math.radians(14), 11.0))
    return pose


def flap_poses(sk, wingd, tail_cards, body) -> list[tuple[float, dict]]:
    tg = wing_spread_targets(sk, wingd)
    out = []
    for k in range(FLAP_KEYS + 1):
        t = k / FLAP_KEYS
        ph = 2 * math.pi * t
        elev = math.radians(12 + 58 * math.cos(ph))              # top at t = 0, bottom at 0.5
        # downstroke fully open; the upstroke flexes the wrist (passerines tuck the hand)
        ext = 1.0 if t <= 0.5 else 1.0 - 0.45 * math.sin(math.pi * (t - 0.5) / 0.5)
        sweep = math.radians(10 * math.sin(ph))
        twist = math.radians(-10 * math.sin(ph))
        pose = wing_pose(sk, wingd, tg, ext, elev, sweep, twist)
        pose.update(tail_pose(sk, tail_cards, body, 0.35, math.radians(4), 11.0))
        out.append((t * FLAP_SECONDS, pose))
    return out


def grip_pose(sk: Skeleton, chains: dict, perch_r: float = 0.75) -> dict:
    pose = {}
    for side in ("L", "R"):
        for bones, joints, pd, ln in chains[side]["toes"]:
            r = perch_r + 0.07
            base = joints[0]
            nseg = len(bones)
            # target points of the wrapped toe (cylinder along x under the foot)
            def wrap(sv):
                lat = pd[0] * sv
                ang = (pd[2] * sv) / r
                return v(base[0] + lat, -perch_r + r * math.cos(ang), base[2] * 0 + r * math.sin(ang))
            p = base.copy()
            Rpar = np.eye(3, dtype=np.float32)
            for k, b in enumerate(bones):
                tgt = wrap(ln * (k + 1) / nseg)
                rest_dir = joints[k + 1] - joints[k] if k + 1 < len(joints) else pd
                R = rot_between(rest_dir, tgt - p)
                pose[b] = (R, p.copy())
                p = p + R @ (joints[k + 1] - joints[k]) if k + 1 < len(joints) else p
    return pose
