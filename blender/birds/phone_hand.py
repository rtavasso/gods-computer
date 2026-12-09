"""The player's right hand holding a phone up to read: public/birds/models/phone.glb.

    python3 blender/birds/build_hands.py --only=phone

The phone is a modern slab with no marks: 68.6 x 143.5 x 8.0 mm, flat aluminium sides with softly rounded
edges, a glass front with a thin black border round a 64.0 x 138.5 mm screen (exactly 390:844), a frosted
glass back with a raised camera island (two lenses on a diagonal, a flash), side buttons and a speaker slit.

The hand is MakeHuman's right hand and forearm (CC0 1.0; blender/birds/third_party/makehuman), the seed
hand's twin: the same shape targets, the same adult size (18.7 cm from the wrist to the middle fingertip),
the same rig and the same baked skin (hand_mh.py, hand_mh_skin.py), so the two hands match. It holds the
phone as people hold one up to read it: the phone's back rests on the fingers and the heel of the hand, the
four fingers wrap its left edge loosely together, so only their tips show past the glass, the little finger
curled under the bottom corner, and the thumb lies along the right edge, low, its pad on the frame and off
the screen. A small solver (Rig, Grip, solve_finger) curls each finger just as far as it takes to lie on the
phone without going into it; where flesh still meets the phone it gives a little (press). The posed skin is
cut, reduced, unwrapped and baked as the seed hand's is, then mirrored into the phone's axes. A knit sleeve
like the left one covers the forearm.

Nodes (glTF axes, metres):
  PhoneHand  the root, at the phone's centre (0.17, 1.30, -0.33) in the game's world, rotated into the reading
             pose (the screen square to the eyes at (0, 1.6, 0), its top turned 6 degrees toward the middle of
             the view). Its local axes are the phone's: +X to the screen's right, +Y up the screen, +Z out of
             the screen toward the viewer.
  Phone      the body (frame, front glass, back glass, camera island, buttons).
  Screen     the display: a rounded rectangle 64.0 x 138.5 mm on the glass, UV u 0..1 left to right and
             v 0..1 bottom to top as three.js reads it (uv.y = 1 at the top), so a CanvasTexture or a render
             target with three's defaults shows upright.
  Lens       an empty at the main rear lens; its local -Z points out of the phone's back (the way the camera
             looks) and +Y up the phone, like a three.js camera.
  HandRight  the hand's skin (unrigged: it never lets go of the phone).  SleeveRight  the sleeve.
"""

from __future__ import annotations

import math
import os
import tempfile
from dataclasses import replace

import bpy
import numpy as np
from mathutils import Matrix, Vector

import hand_common as HL
import hand_left as LH
import hand_mesh as HM
import hand_mh as MH
import hand_mh_skin as MS
import hand_pack
import hand_sleeve as SL

F32 = np.float32
D = math.radians

# ---------------------------------------------------------------- the phone (cm, phone axes)

W, H, T = 6.86, 14.35, 0.80          # body
R_PLAN = 0.95                        # corner radius seen from the front
R_EDGE = 0.16                        # the rounding of the front and back edges
SCREEN_W, SCREEN_H = 6.40, 6.40 * 844 / 390
R_SCREEN = 0.55
ISLAND = (1.48, 5.22, 3.35, 0.72)    # camera island centre x, y, side, corner radius (on the back)
ISLAND_H = 0.13
LENSES = ((2.16, 5.9), (0.8, 4.54))   # main lens (upper, outer) and the second one
FLASH = (0.8, 5.9)

PHONE_GAME = (0.17, 1.30, -0.33)
EYE = np.array([0.0, 1.6, 0.0])
ROLL = 6.0                           # degrees: the phone's top turned toward the middle of the view

SKIN_TRIS = 5000          # the hand's skin, reduced (triangles)
TEX = 768                 # its albedo and normal map (texels a side)
SLEEVE_PER = 4            # the sleeve's vertices round per rib (hand_sleeve.tube; the left sleeve has 8)


def rounded_rect(hw: float, hh: float, r: float, n: int = 8) -> np.ndarray:
    """Outline of a rounded rectangle, counter-clockwise, n points per corner."""
    pts = []
    for cx, cy, a0 in ((hw - r, hh - r, 0.0), (-hw + r, hh - r, 90.0), (-hw + r, -hh + r, 180.0), (hw - r, -hh + r, 270.0)):
        for k in range(n + 1):
            a = D(a0 + 90.0 * k / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return np.array(pts)


def phone_sdf(p: np.ndarray, margin: float = 0.0) -> np.ndarray:
    """Signed distance (cm) to the phone's body, a box rounded in plan and at its edges (phone axes)."""
    q = np.abs(p) - np.array([W / 2 - R_PLAN, H / 2 - R_PLAN, 0.0])
    # plan: rounded rectangle; then the slab's thickness with rounded edges
    dxy = np.linalg.norm(np.maximum(q[:, :2], 0), axis=1) + np.minimum(np.maximum(q[:, 0], q[:, 1]), 0) - R_PLAN
    w = np.stack([dxy + R_EDGE, np.abs(p[:, 2]) - T / 2 + R_EDGE], 1)
    return np.linalg.norm(np.maximum(w, 0), axis=1) + np.minimum(np.maximum(w[:, 0], w[:, 1]), 0) - R_EDGE - margin


def _loft(outlines: list[np.ndarray], zs: list[float], cap_lo: bool, cap_hi: bool, flip: bool = False):
    """Stack equal-length closed outlines at heights zs into a tube, with optional fan caps."""
    n = len(outlines[0])
    v = []
    for o, z in zip(outlines, zs):
        v += [(x, y, z) for x, y in o]
    t = []
    for i in range(len(outlines) - 1):
        a, b = i * n, (i + 1) * n
        for k in range(n):
            k1 = (k + 1) % n
            t += [(a + k, a + k1, b + k1), (a + k, b + k1, b + k)]
    if cap_lo:
        c = len(v)
        v.append((*np.mean(outlines[0], 0), zs[0]))
        t += [(c, k1, k) for k, k1 in ((k, (k + 1) % n) for k in range(n))]
    if cap_hi:
        c = len(v)
        last = (len(outlines) - 1) * n
        v.append((*np.mean(outlines[-1], 0), zs[-1]))
        t += [(c, last + k, last + (k + 1) % n) for k in range(n)]
    t = np.array(t)
    if flip:
        t = t[:, [0, 2, 1]]
    return np.array(v, np.float64), t


def phone_parts() -> dict:
    """Meshes of the phone (cm, phone axes): name -> (vertices, triangles, material)."""
    parts = {}
    n = 6
    # the frame: from the back glass's edge round the rounded back edge, down the flat side, round the front edge
    prof = []
    for k in range(4):                                       # back edge, from the back face to the side
        a = D(90 * k / 3)
        prof.append((-T / 2 + R_EDGE * (1 - math.cos(a)), R_EDGE * (1 - math.sin(a))))
    for k in range(4):                                       # front edge, from the side to the front face
        a = D(90 * k / 3)
        prof.append((T / 2 - R_EDGE * (1 - math.sin(a)), R_EDGE * (1 - math.cos(a))))
    outs = [rounded_rect(W / 2 - inset, H / 2 - inset, R_PLAN - inset, n) for z, inset in prof]
    v, t = _loft(outs, [z for z, _ in prof], False, False)
    # faces near the front or back are glass (the glass runs round the edge's curve), the band between is metal
    zc = v[t].mean(1)[:, 2]
    parts["frame"] = (v, t[np.abs(zc) < T / 2 - 0.06], "frame")
    parts["front_edge"] = (v, t[zc >= T / 2 - 0.06], "glass_front")
    parts["back_edge"] = (v, t[zc <= -T / 2 + 0.06], "glass_back")
    # the front and back faces
    o = rounded_rect(W / 2 - R_EDGE, H / 2 - R_EDGE, R_PLAN - R_EDGE, n)
    fv, ft = _loft([o], [T / 2], False, True)
    parts["front"] = (fv, ft, "glass_front")
    bv, bt = _loft([o], [-T / 2], True, False)
    parts["back"] = (bv, bt, "glass_back")
    # the camera island: a rounded square standing off the back, with a soft top edge
    cx, cy, side, r = ISLAND
    outs, zs = [], []
    for z, inset in ((-T / 2 + 0.01, 0.0), (-T / 2 - ISLAND_H + 0.04, 0.0), (-T / 2 - ISLAND_H + 0.01, 0.025),
                     (-T / 2 - ISLAND_H, 0.06)):
        outs.append(rounded_rect(side / 2 - inset, side / 2 - inset, r - inset, 5) + np.array([cx, cy]))
        zs.append(z)
    iv, it = _loft(outs, zs, False, True, flip=True)
    parts["island"] = (iv, it, "glass_back")
    # lenses: a metal ring proud of the island, dark glass inside
    zi = -T / 2 - ISLAND_H
    for li, (lx, ly) in enumerate(LENSES):
        ring = [np.stack([np.cos(a), np.sin(a)], 1) for a in [np.linspace(0, 2 * math.pi, 20, endpoint=False)]][0]
        outs = [ring * 0.64 + (lx, ly), ring * 0.62 + (lx, ly), ring * 0.52 + (lx, ly), ring * 0.5 + (lx, ly)]
        zs = [zi + 0.005, zi - 0.09, zi - 0.1, zi - 0.07]
        lv, lt = _loft(outs, zs, False, False, flip=True)
        parts[f"ring{li}"] = (lv, lt, "frame")
        gv, gt = _loft([ring * 0.5 + (lx, ly), ring * 0.2 + (lx, ly)], [zi - 0.07, zi - 0.06], False, True, flip=True)
        parts[f"lens{li}"] = (gv, gt, "lens")
    ring = np.stack([np.cos(a := np.linspace(0, 2 * math.pi, 12, endpoint=False)), np.sin(a)], 1)
    fv2, ft2 = _loft([ring * 0.22 + FLASH, ring * 0.2 + FLASH], [zi + 0.005, zi - 0.01], False, True, flip=True)
    parts["flash"] = (fv2, ft2, "flash")
    # buttons: power on the right, two volume keys and a short key on the left
    for name, side_x, y0, y1 in (("power", 1, 1.8, 4.1), ("vol_up", -1, 2.9, 4.0), ("vol_down", -1, 1.5, 2.6),
                                 ("action", -1, 4.7, 5.35)):
        hw = (y1 - y0) / 2
        o = rounded_rect(0.11, hw, 0.1, 3)
        outs = [o * np.array([1, 1]) + (0, (y0 + y1) / 2), o * np.array([0.8, 0.97]) + (0, (y0 + y1) / 2)]
        bv2, bt2 = _loft(outs, [0.0, 0.0], False, True)
        # turn it to stand out of the side: local z -> phone x
        x0 = side_x * (W / 2 - 0.02)
        bv2 = np.stack([x0 + side_x * np.where(np.arange(len(bv2)) < len(o), 0.0, 0.06), bv2[:, 1], bv2[:, 0]], 1)
        if side_x < 0:
            bt2 = bt2[:, [0, 2, 1]]
        parts[name] = (bv2, bt2, "frame")
    # the earpiece: a thin dark slit in the top border
    o = rounded_rect(0.5, 0.03, 0.029, 3) + (0, SCREEN_H / 2 + (H / 2 - R_EDGE - SCREEN_H / 2) * 0.45 + 0.0)
    sv, st = _loft([o], [T / 2 + 0.015], False, True)
    parts["speaker"] = (sv, st, "lens")
    return parts


def screen_mesh() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The display: a fan over a rounded rectangle, a hair proud of the glass, with planar UVs (Blender's v,
    i.e. v = 0 at the top, which the glTF exporter writes as 1 - v)."""
    o = rounded_rect(SCREEN_W / 2, SCREEN_H / 2, R_SCREEN, 8)
    v = np.vstack([[0.0, 0.0], o])
    z = np.full(len(v), T / 2 + 0.02)      # 0.2 mm proud of the glass, so the two never fight for depth
    t = np.array([(0, 1 + k, 1 + (k + 1) % len(o)) for k in range(len(o))])
    uv = np.stack([v[:, 0] / SCREEN_W + 0.5, 1.0 - (v[:, 1] / SCREEN_H + 0.5)], 1)
    return np.column_stack([v, z]), t, uv


# ---------------------------------------------------------------- the grip

# MakeHuman's right hand is read in its mirror image, in the left hand's frame (extract.py, hand_mh.load_source):
# cm, origin at the wrist joint, +y toward the middle finger's knuckle, +z out of the palm, +x toward the
# little finger. A point crosses into the right hand's true frame (+x toward the thumb) with its x negated.
MIRROR = np.array([-1.0, 1.0, 1.0])


def _mat4(R: np.ndarray, t) -> np.ndarray:
    M = np.eye(4)
    M[:3, :3] = R
    M[:3, 3] = t
    return M


def _rot(axis, a) -> np.ndarray:
    """Rotations by angles `a` (radians, any shape) about one axis: shape a.shape + (3, 3)."""
    x, y, z = np.asarray(axis, np.float64) / np.linalg.norm(axis)
    a = np.asarray(a, np.float64)
    c, s = np.cos(a), np.sin(a)
    k = 1 - c
    R = np.empty(a.shape + (3, 3))
    R[..., 0, 0], R[..., 0, 1], R[..., 0, 2] = c + x * x * k, x * y * k - z * s, x * z * k + y * s
    R[..., 1, 0], R[..., 1, 1], R[..., 1, 2] = y * x * k + z * s, c + y * y * k, y * z * k - x * s
    R[..., 2, 0], R[..., 2, 1], R[..., 2, 2] = z * x * k - y * s, z * y * k + x * s, c + z * z * k
    return R


class Grip:
    """Where the phone sits against the hand.

    theta: the phone's long axis turned from straight across the hand toward the fingertips (degrees);
    tilt: the phone turned about its long axis (negative: its left edge, in the fingers, toward the palm, so
    its back lies on the fingers and the heel of the hand with the hollow of the palm clear of it);
    pitch: turned about its short axis; mcp_at: where the middle finger's knuckle joint is (phone axes, cm).
    Points come and go in the hand's (mirrored) frame."""

    def __init__(self, src: MH.Source, theta: float, tilt: float, pitch: float, mcp_at) -> None:
        th = D(theta)
        # rows: the phone's axes in the right hand's true frame (+x toward the thumb, +y along the fingers)
        R = np.array([[math.sin(th), -math.cos(th), 0.0], [math.cos(th), math.sin(th), 0.0], [0.0, 0.0, 1.0]])
        self.M = _rot([0, 1, 0], D(tilt)) @ _rot([1, 0, 0], D(pitch)) @ R
        self.o = np.asarray(src.mcp["middle"], np.float64) * MIRROR - np.asarray(mcp_at, np.float64) @ self.M

    def to_phone(self, p) -> np.ndarray:
        return (np.asarray(p, np.float64) * MIRROR - self.o) @ self.M.T

    def dir_to_phone(self, d) -> np.ndarray:
        return (np.asarray(d, np.float64) * MIRROR) @ self.M.T

    def from_phone(self, p) -> np.ndarray:
        return (np.asarray(p, np.float64) @ self.M + self.o) * MIRROR

    def dir_from_phone(self, d) -> np.ndarray:
        return (np.asarray(d, np.float64) @ self.M) * MIRROR

    def sdf(self, p) -> np.ndarray:
        return phone_sdf(self.to_phone(np.atleast_2d(p)))


class Rig:
    """The right hand at rest, read for the solver: each finger's joints and bone axes as hand_mh.pose_hand
    poses them, for many angles at once, and each phalanx's flesh as a run of balls along it (SAMPLES of its
    length), each centred on the palm's side of the bone and sized to the skin's thickness there."""

    SAMPLES = (0.0, 0.2, 0.4, 0.6, 0.8, 1.0)

    def __init__(self) -> None:
        self.src = MH.reshape("right")
        self.bones = MH.rest_bones(self.src)
        self.M = {n: _mat4(b.frame, b.head) for n, b in self.bones.items()}
        P = MH.pose_hand(MH.Pose(), side="right")
        self.caps = {}
        for d in MH.FINGERS:
            for k in (1, 2, 3):
                n = f"{d}_{k}"
                b = self.bones[n]
                ln = np.linalg.norm(b.tail - b.head)
                q = (P.rest - b.head) @ b.frame
                w = P.W[:, P.names.index(n)]
                caps = []
                for s in self.SAMPLES:
                    # the skin in a strip down the middle of the finger's palm and back, at this point of the bone
                    m = (np.abs(q[:, 1] - s * ln) < 0.12 * ln) & (np.abs(q[:, 0]) < 0.5) & (np.abs(q[:, 2]) < 2.2) & (w > 0.2)
                    pal, dor = np.percentile(q[m, 2], 98), -np.percentile(q[m, 2], 2)
                    caps.append((0.5 * (pal - dor), 0.5 * (pal + dor)))      # (offset toward the palm, radius)
                self.caps[n] = dict(zip(self.SAMPLES, caps))

    def finger(self, fn: str, cup: float, splay: float, roll: float, mcp, pip, dip):
        """The finger's joints (MCP, PIP, DIP, tip) and its phalanges' axes (columns x, y, z), for arrays of
        MCP, PIP and DIP flexion added to the rest pose (degrees); the metacarpal's cup, the finger's splay
        and its roll as hand_mh.Pose gives them."""
        Mmc = self.M[f"mc_{fn}"]
        M1, M2, M3 = (self.M[f"{fn}_{k}"] for k in (1, 2, 3))
        mcp, pip, dip = (np.atleast_1d(np.asarray(a, np.float64)) for a in (mcp, pip, dip))
        base = Mmc @ _mat4(_rot(Mmc[:3, :3].T @ [0, 1, 0], D(-cup)), 0) @ np.linalg.inv(Mmc) @ M1
        pre = _rot(M1[:3, :3].T @ [0, 0, 1], D(-splay))
        R1 = base[:3, :3] @ pre @ _rot([1, 0, 0], np.radians(mcp)) @ _rot([0, 1, 0], D(roll))
        rel2, rel3 = np.linalg.inv(M1) @ M2, np.linalg.inv(M2) @ M3
        tail3 = (np.linalg.inv(M3) @ np.r_[self.bones[f"{fn}_3"].tail, 1.0])[:3]
        h1 = np.broadcast_to(base[:3, 3], (len(mcp), 3))
        h2 = h1 + R1 @ rel2[:3, 3]
        R2 = R1 @ rel2[:3, :3] @ _rot([1, 0, 0], np.radians(pip))
        h3 = h2 + R2 @ rel3[:3, 3]
        R3 = R2 @ rel3[:3, :3] @ _rot([1, 0, 0], np.radians(dip))
        return (h1, h2, h3, h3 + R3 @ tail3), (R1, R2, R3)


# a relaxed finger's flexion at MCP, PIP and DIP (degrees), which the solver leans toward
RELAXED = (35.0, 70.0, 40.0)
# the little finger under the phone's bottom edge: only a little curled, the edge resting on its side
SHELF = (30.0, 35.0, 15.0)
# how far a finger's joints may stand out past the phone's left edge and in front of the glass (cm)
OUT_X, OUT_Z = 1.2, 1.2


def solve_finger(rig: Rig, fn: str, grip: Grip, splay: float, roll: float, cup: float,
                 shelf: bool = False) -> tuple[tuple, float]:
    """MCP, PIP and DIP flexion that lay one finger on the phone: its flesh out of the phone, the proximal
    phalanx against the back, the fingertip's pad hooked on the frame, not over the glass, and no joint
    standing far out past the edge; the DIP following the PIP (one tendon bends both), the curl near a relaxed
    one. With `shelf`, the finger lies under the bottom edge instead, the phone resting on its side, its pad
    on nothing. Returns the angles and their cost."""
    a1, a2, a3 = np.arange(0, 81, 2.5), np.arange(10, 106, 2.5), np.arange(0, 76, 3.0)
    G1, G2, G3 = (g.ravel() for g in np.meshgrid(a1, a2, a3, indexing="ij"))
    (j0, j1, j2, j3), (F1, F2, F3) = rig.finger(fn, cup, splay, roll, G1, G2, G3)
    n = len(G1)
    pen, back, pad = np.zeros(n), np.zeros(n), np.full(n, 1e9)
    for k, (a, b, F) in enumerate(((j0, j1, F1), (j1, j2, F2), (j2, j3, F3)), 1):
        for s in Rig.SAMPLES if k > 1 else Rig.SAMPLES[2:]:
            off, r = rig.caps[f"{fn}_{k}"][s]
            c = a + (b - a) * s + F[:, :, 2] * off
            d = grip.sdf(c)
            pen += np.maximum(0, r - d) ** 2
            if k == 1 and s >= 0.6:
                back += np.maximum(0, d - r - 0.03) ** 2
            if k == 3 and 0.4 <= s <= 0.8:
                # the pad against the phone's left side or its front edge, not round behind its back
                x = grip.to_phone(c)[:, 0]
                pad = np.minimum(pad, np.maximum(0, d - r - 0.02) + np.maximum(0, x + W / 2 + 0.2))
    over = np.zeros(n)           # the fingertip in front of the glass and in over the screen
    for s in (0.3, 0.6, 0.85, 1.0):
        q = grip.to_phone(j2 + (j3 - j2) * s)
        over += np.maximum(0, q[:, 2] - (T / 2 - 0.2)) * np.maximum(0, q[:, 0] + SCREEN_W / 2 + 0.1)
    out = np.zeros(n)            # a joint far out past the left edge or in front of the glass
    for jj in (j1, j2, j3):
        q = grip.to_phone(jj)
        out += np.maximum(0, -q[:, 0] - (W / 2 + OUT_X)) ** 2 + np.maximum(0, q[:, 2] - (T / 2 + OUT_Z)) ** 2
    coupled = np.where((G3 >= 0.45 * G2 - 10) & (G3 <= 0.85 * G2 + 8), 0.0, 50.0)
    rx = SHELF if shelf else RELAXED
    natural = ((G1 - rx[0]) ** 2 + (G2 - rx[1]) ** 2 + (G3 - rx[2]) ** 2) / 900.0
    if shelf:
        cost = 40 * pen + 30 * over + 6 * out + coupled + 2.0 * natural
    else:
        cost = 40 * pen + 2 * back + 20 * pad ** 2 + 30 * over + 6 * out + coupled + 0.3 * natural
    k = int(np.argmin(cost))
    return (float(G1[k]), float(G2[k]), float(G3[k])), float(cost[k])


def thumb_targets(grip: Grip, mp_at, tip_at, pad, t_mp: float, t_ip: float) -> dict:
    """hand_mh.Pose's thumb fields from places on the phone (phone axes, cm)."""
    return dict(t_mp_at=tuple(grip.from_phone(mp_at)), t_tip_at=tuple(grip.from_phone(tip_at)),
                t_pad=tuple(grip.dir_from_phone(pad)), t_mp=t_mp, t_ip=t_ip)


# how the phone sits in the hand (Grip): its long axis turned 35 degrees from straight across the hand toward
# the fingertips and 30 degrees about that axis, its left edge down in the fingers; the middle finger's knuckle
# behind the middle of the phone's back (0.4 cm right of its centre line, 4.4 cm below its middle, 2.6 cm behind
# its centre plane), so the fingers' first phalanges lie across the back and the rest wrap the left edge
GRIP = dict(theta=35.0, tilt=-30.0, pitch=0.0, mcp_at=(0.4, -4.4, -2.6))
# the hand round it (hand_mh.Pose): the palm cupped toward the little finger, the fingers fanned a little
# along the phone's edge (the little finger out, to curl under the bottom corner), the wrist bent back a
# little and turned toward the little finger, as a hand holding a phone up to the eyes is
HAND = dict(cup=(-4.0, 0.0, 6.0, 12.0), roll=(-3.0, 0.0, 2.0, 4.0), splay=(8.0, 0.0, -8.0, 12.0),
            wrist_ext=10.0, wrist_dev=22.0)
# the thumb along the right edge (phone axes, cm): its MP joint low beside the edge and behind the glass, its
# tip 2.5 cm below the phone's middle, its pad turned in against the frame, the joints a little bent
THUMB = dict(mp_at=(4.4, -6.0, -0.9), tip_at=(4.2, -2.5, 0.0), pad=(-1.0, 0.0, 0.3), t_mp=8.0, t_ip=15.0)


def posed_hand(rig: Rig, grip: Grip, rounds: int = 3) -> tuple[MH.Posed, MH.Pose]:
    """Pose the hand round the phone: solve each finger, re-pose (a curled finger moves its neighbours'
    knuckles a little through the palm), a few rounds."""
    flex = [[20.0, 40.0, 20.0] for _ in MH.FINGERS]
    thumb = thumb_targets(grip, **THUMB)
    for r in range(rounds + 1):
        pose = MH.Pose(mcp=tuple(f[0] for f in flex), pip=tuple(f[1] for f in flex), dip=tuple(f[2] for f in flex),
                       **HAND, **thumb)
        P = MH.pose_hand(pose, side="right")
        if r == rounds:
            break
        flex = [list(solve_finger(rig, fn, grip, P.splay[i], pose.roll[i], pose.cup[i], shelf=fn == "pinky")[0])
                for i, fn in enumerate(MH.FINGERS)]
    return P, pose


def press(P: MH.Posed, grip: Grip, give: float = 0.02, rounds: int = 6, ease: int = 4) -> tuple[MH.Posed, float]:
    """Flesh gives where it meets the phone: skin the pose leaves inside the phone is pushed back out to its
    surface (plus `give`), and the push eased into the skin round it, so a pad on the frame flattens a little
    instead of passing through. Returns the pressed hand and the deepest push (cm)."""
    v = P.v.astype(np.float64)
    e = np.concatenate([P.quads[:, [0, 1]], P.quads[:, [1, 2]], P.quads[:, [2, 3]], P.quads[:, [3, 0]]])
    e = np.unique(np.sort(e, 1), axis=0)
    deg = np.maximum(np.bincount(e.ravel(), minlength=len(v)), 1).astype(np.float64)[:, None]
    h = 1e-3

    def outward(p):
        q = grip.to_phone(p)
        g = np.stack([(phone_sdf(q + h * ax) - phone_sdf(q - h * ax)) / (2 * h) for ax in np.eye(3)], 1)
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
        return grip.dir_from_phone(g)

    deepest = float(max(0.0, -grip.sdf(v).min()))
    disp = np.zeros_like(v)
    for r in range(rounds + 1):
        p = v + disp
        need = np.maximum(0.0, give - grip.sdf(p))
        disp += outward(p) * need[:, None]
        if r == rounds:
            break
        for _ in range(ease):
            s = np.zeros_like(disp)
            np.add.at(s, e[:, 0], disp[e[:, 1]])
            np.add.at(s, e[:, 1], disp[e[:, 0]])
            disp = 0.5 * disp + 0.5 * s / deg
    return replace(P, v=(v + disp).astype(P.v.dtype)), deepest


def occlusion(v: np.ndarray, t: np.ndarray, others: list, rays: int = 48, reach: float = 2.5) -> np.ndarray:
    """Ambient occlusion at each vertex of the skin (v, t), as hand_left.occlusion finds it, with other meshes
    in the way too (here the phone): the cosine-weighted share of rays over the vertex's hemisphere that
    leave within `reach` cm."""
    allv, allt, off = [v], [t], len(v)
    for ov, ot in others:
        allv.append(ov)
        allt.append(ot + off)
        off += len(ov)
    tree = LH._bvh(np.vstack(allv), np.vstack(allt))
    n = HM.vertex_normals(v, t).astype(np.float64)
    rng = np.random.default_rng(5)
    u = rng.uniform(0, 1, (rays, 2))
    r, ph = np.sqrt(u[:, 0]), 2 * math.pi * u[:, 1]
    local = np.stack([r * np.cos(ph), r * np.sin(ph), np.sqrt(1 - u[:, 0])], 1)
    out = np.zeros(len(v))
    for i, (p, nn) in enumerate(zip(v, n)):
        a = np.array([1.0, 0, 0]) if abs(nn[0]) < 0.9 else np.array([0, 1.0, 0])
        tx = np.cross(nn, a)
        tx /= np.linalg.norm(tx)
        dirs = local @ np.stack([tx, np.cross(nn, tx), nn])
        o = Vector(p + nn * 0.02)
        out[i] = sum(tree.ray_cast(o, Vector(d), reach)[0] is None for d in dirs) / rays
    return out


def bake(P: MH.Posed, v: np.ndarray, rest: np.ndarray, tri: np.ndarray, W: np.ndarray, src: np.ndarray,
         uv: np.ndarray, tri_s: np.ndarray, size: int, ao: np.ndarray):
    """The skin's albedo and normal map, as the seed hand's are baked (hand_left.bake: on the rest mesh, the
    same procedural creases, nails and colours), with the occlusion `ao` given per vertex of v (here with the
    phone's shade on the fingers under it)."""
    B = HM.Bake(rest[src], tri_s, uv, size)
    n_t = B.interp(HM.vertex_normals(rest, tri).astype(np.float64)[src])
    B.n = (n_t / np.linalg.norm(n_t, axis=1, keepdims=True)).astype(F32)
    mem_t = B.interp(LH.member(W, P.names)[src])
    ao_t = B.interp(ao[src])
    lm = MS.landmarks(P.src, MH.rest_bones(P.src), P.rest, LH.member(P.W, P.names))
    col, nh, _ = MS.maps(lm, B.p.astype(np.float64), B.n.astype(np.float64), B.gu.astype(np.float64), mem_t, ao_t)
    return B.image(col), B.image(B.encode_normals(nh))


# ---------------------------------------------------------------- the reading pose


def reading_rotation() -> np.ndarray:
    """Columns: the phone's X, Y, Z in the game's world (glTF axes)."""
    c = np.array(PHONE_GAME)
    z = EYE - c
    z /= np.linalg.norm(z)
    up = np.array([0.0, 1.0, 0.0])
    y = up - (up @ z) * z
    y /= np.linalg.norm(y)
    x = np.cross(y, z)
    a = D(ROLL)
    x, y = math.cos(a) * x + math.sin(a) * y, -math.sin(a) * x + math.cos(a) * y
    return np.stack([x, y, z], 1)


def quat(Rm: np.ndarray) -> tuple[float, float, float, float]:
    """(x, y, z, w) of a rotation matrix."""
    from mathutils import Matrix as M3
    q = M3([list(r) for r in Rm]).to_quaternion()
    return (q.x, q.y, q.z, q.w)


C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], np.float64)   # glTF -> Blender


def to_blender(v_gltf: np.ndarray) -> np.ndarray:
    return np.asarray(v_gltf) @ C.T


# ---------------------------------------------------------------- the build


def build(out_path: str, tmp: str | None = None, quick: bool = False) -> dict:
    tmp = tmp or tempfile.mkdtemp(prefix="phone-")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rig = Rig()
    grip = Grip(rig.src, **GRIP)
    P, pose = posed_hand(rig, grip)
    P, deepest = press(P, grip)

    # ---- the skin, in the hand's (mirrored) frame, where the bake reads it; mirrored into the phone's axes last
    v, rest, tri, Wp = LH.reduce(P, SKIN_TRIS if not quick else 3000, LH.CUT)
    cuv = HM.unwrap(v, tri)
    src, uv, tri_s = HM.split_by_uv(v, tri, cuv)
    # occlusion with the phone in place: the fingers under its back and its edge are shaded where they touch it
    ao = occlusion(v, tri, [(grip.from_phone(pv_), pt_) for pv_, pt_, _ in phone_parts().values()])
    size = TEX if not quick else 256
    albedo, nmap = bake(P, v, rest, tri, Wp, src, uv, tri_s, size, ao)
    a_path = HL._webp(albedo, os.path.join(tmp, "hand_r_albedo.webp"), 80)
    n_path = HL._webp(nmap, os.path.join(tmp, "hand_r_normal.webp"), 72)
    hv = grip.to_phone(v[src]) * 0.01
    hn = grip.dir_to_phone(HM.vertex_normals(v, tri).astype(np.float64)[src])
    htri = tri_s[:, [0, 2, 1]]           # mirrored, so the winding turns

    # ---- the sleeve, like the left one, mirrored the same way
    sv, sq, scuv, sm = LH.sleeve_parts(P, per=SLEEVE_PER)
    tri_q, uv_q, mat_q = [], [], []
    for q, cc, m in zip(sq, scuv, sm):
        tri_q += [(q[0], q[2], q[1]), (q[0], q[3], q[2])]
        uv_q += [(cc[0], cc[2], cc[1]), (cc[0], cc[3], cc[2])]
        mat_q += [m, m]
    ssrc, suv, stri = HM.split_by_uv(sv, np.array(tri_q), np.array(uv_q, F32))
    rib_h, stock_h = SL.knit_tiles(256)
    rib_a, rib_n = SL.tile_maps(rib_h, SL.colour_srgb())
    st_a, st_n = SL.tile_maps(stock_h, SL.colour_srgb(), seed=11)
    paths = {k: HL._webp(img, os.path.join(tmp, f"{k}.webp"), q) for k, img, q in
             (("rib_albedo", rib_a, 78), ("rib_normal", rib_n, 74), ("knit_albedo", st_a, 78), ("knit_normal", st_n, 74))}

    # ---- Blender scene: everything below the root in the phone's axes (converted to Blender's)
    root = HL.empty("PhoneHand", size=0.05)
    Rg = reading_rotation()
    Mb = Matrix.Identity(4)
    Rb = C @ Rg @ C.T
    for r in range(3):
        for c in range(3):
            Mb[r][c] = Rb[r, c]
    Mb.translation = Vector(to_blender(np.array(PHONE_GAME)))
    root.matrix_world = Mb

    mats = {
        "frame": HL.material("phone_frame", None, None, 0.32, colour=(0.52, 0.53, 0.55)),
        "glass_front": HL.material("phone_glass_front", None, None, 0.08, colour=(0.012, 0.012, 0.014)),
        "glass_back": HL.material("phone_glass_back", None, None, 0.42, colour=(0.105, 0.125, 0.12)),
        "lens": HL.material("phone_lens", None, None, 0.05, colour=(0.004, 0.005, 0.008)),
        "flash": HL.material("phone_flash", None, None, 0.3, colour=(0.85, 0.8, 0.62)),
    }
    for nm in ("frame",):
        mats[nm].node_tree.nodes.get("Principled BSDF").inputs["Metallic"].default_value = 0.9
    parts = phone_parts()
    order = list(mats)
    V, Tt, Mi = [], [], []
    off = 0
    for name, (pv_, pt_, mat) in parts.items():
        V.append(pv_)
        Tt.append(pt_ + off)
        Mi += [order.index(mat)] * len(pt_)
        off += len(pv_)
    phone_ob = HL.mesh_object("Phone", to_blender(np.concatenate(V) * 0.01), np.concatenate(Tt), None,
                              [mats[k] for k in order], Mi, parent=root, smooth=True)
    _sharpen(phone_ob)

    scv, sct, scuv2 = screen_mesh()
    m_screen = HL.material("screen", None, None, 0.15, colour=(0.02, 0.03, 0.04))
    HL.mesh_object("Screen", to_blender(scv * 0.01), sct, scuv2, [m_screen], parent=root)

    lens = HL.empty("Lens", parent=root, size=0.01)
    lx, ly = LENSES[0]
    # local -Z (glTF) out of the back = phone -Z; with identity rotation the empty's axes are the phone's
    lens.location = Vector(to_blender(np.array([lx, ly, -T / 2 - ISLAND_H - 0.07]) * 0.01))
    lens.rotation_euler = (0, 0, 0)

    m_skin = HL.material("skin_right", a_path, n_path, 0.64)
    hand_ob = HL.mesh_object("HandRight", to_blender(hv), htri, uv, [m_skin], parent=root)
    # the unsplit mesh's normals, so the shading is smooth across the UV seams
    hand_ob.data.normals_split_custom_set_from_vertices([tuple(n) for n in to_blender(hn)])
    m_rib = HL.material("knit_rib_right", paths["rib_albedo"], paths["rib_normal"], 0.95)
    m_knit = HL.material("knit_right", paths["knit_albedo"], paths["knit_normal"], 0.95)
    HL.mesh_object("SleeveRight", to_blender(grip.to_phone(sv[ssrc]) * 0.01), stri, suv, [m_rib, m_knit], mat_q,
                   parent=root)

    HL.export(out_path)
    _, after = hand_pack.pack(out_path)
    return {"bytes": after, "hand_verts": len(src), "hand_tris": len(tri_s), "press_cm": round(deepest, 2),
            "flex": {fn: [round(a, 1) for a in (pose.mcp[i], pose.pip[i], pose.dip[i])]
                     for i, fn in enumerate(MH.FINGERS)}}


def _sharpen(ob: bpy.types.Object) -> None:
    """Flat-shade the faces whose neighbours turn sharply (the island's sides, the buttons), smooth the rest."""
    me = ob.data
    n = len(me.polygons)
    normals = np.zeros(n * 3, F32)
    me.polygons.foreach_get("normal", normals)
    normals = normals.reshape(n, 3)
    # a face is smooth unless it is small and steep against the phone's faces (cheap and good enough here)
    flat = np.abs(normals[:, 1]) > 0.97      # Blender y = -glTF z: faces square to the front or back
    me.polygons.foreach_set("use_smooth", (~flat).tolist())
