"""The player's right hand holding a phone up to read: public/birds/models/phone.glb.

    python3 blender/birds/build_hands.py --only=phone

The phone is a modern slab with no marks: 68.6 x 143.5 x 8.0 mm, flat aluminium sides with softly rounded
edges, a glass front with a thin black border round a 64.0 x 138.5 mm screen (exactly 390:844), a frosted
glass back with a raised camera island (two lenses on a diagonal, a flash), side buttons and a speaker slit.

The right hand is the same anatomy as the left (hand_anatomy.py), mirrored, posed by a small solver so that
it really holds the phone: the phone's back rests on the fingers and the heel of the thumb, each finger curls
just far enough to hug the back and wrap the left edge, and the thumb lies along the right edge, low down,
off the screen. A knit sleeve like the left one covers the forearm.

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
  HandRight  the hand's skin.  SleeveRight  the sleeve.
"""

from __future__ import annotations

import math
import os
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector

import hand_anatomy as A
import hand_common as HL
import hand_mesh as HM
import hand_pack
import hand_sdf as S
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

SKIN_TRIS = 3600
TEX = 512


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

class Grip:
    """Where the phone sits in the right hand's frame Hr (the left hand's frame mirrored: +x toward the thumb,
    +y along the fingers, +z out of the palm), and the hand's pose that holds it.

    The phone's back faces the palm; its left edge lies across the fingers, which wrap it; its long axis runs
    across the hand, tilted `theta` from the thumb's direction toward the fingertips."""

    def __init__(self, theta: float = 24.0, centre=(4.4, 11.5, 2.92), tilt: float = 8.0, pivot: float = 0.0) -> None:
        th, tl = D(theta), D(tilt)
        Xp = np.array([math.sin(th), -math.cos(th), 0.0])
        Yp = np.array([math.cos(th), math.sin(th), 0.0])
        Zp = np.array([0.0, 0.0, 1.0])
        # tilt about the phone's long axis: its left edge (toward the fingertips) lower, toward the palm; about the
        # middle of the phone (pivot 0) or about its right edge (pivot 1), which then stays by the thumb
        c, s = math.cos(tl), math.sin(tl)
        Xt, Zp = c * Xp + s * Zp, -s * Xp + c * Zp
        self.M = np.stack([Xt, Yp, Zp])          # rows: phone axes in Hr
        self.o = np.array(centre, np.float64) + pivot * (W / 2) * (Xp - Xt)

    def to_phone(self, p_hr: np.ndarray) -> np.ndarray:
        return (np.asarray(p_hr, np.float64) - self.o) @ self.M.T

    def to_hr(self, p_ph: np.ndarray) -> np.ndarray:
        return np.asarray(p_ph, np.float64) @ self.M + self.o

    def sdf_left(self, p_left: np.ndarray) -> np.ndarray:
        """The phone's distance field read at points of the LEFT hand's frame (mirrored into Hr)."""
        q = np.array(p_left, np.float64, copy=True)
        q[:, 0] = -q[:, 0]
        return phone_sdf(self.to_phone(q))


def _rx(a):
    c, s = np.cos(a), np.sin(a)
    z, o = np.zeros_like(a), np.ones_like(a)
    return np.stack([np.stack([o, z, z], -1), np.stack([z, c, -s], -1), np.stack([z, s, c], -1)], -2)


# how hard the fingertips are kept off the screen (they curl round the left edge onto the frame, not the glass)
FINGER_OVER_W = 20.0


def solve_finger(hand: A.Hand, fn: str, grip: Grip) -> tuple[float, float, float]:
    """MCP, PIP and DIP flexion that wrap one finger round the phone: as close as can be along its whole length
    without going into it, the fingertip pad on the phone's edge."""
    i = A.FINGERS.index(fn)
    P = hand.pose
    flat = np.array(A.MCP[fn], np.float64)
    j0 = hand.bend.fwd(flat)[0]
    base = hand.bend.frame(flat[0]) @ S.rz(D(hand.spread[i])) @ S.ry(D(P.roll[i]))
    L = A.LEN[fn]
    a1 = np.radians(np.arange(0, 91, 3.0))
    a2 = np.radians(np.arange(0, 111, 3.0))
    a3 = np.radians(np.arange(0, 81, 4.0))
    G1, G2, G3 = np.meshgrid(a1, a2, a3, indexing="ij")
    G1, G2, G3 = G1.ravel(), G2.ravel(), G3.ravel()
    F1 = base[None] @ _rx(G1)
    F2 = F1 @ _rx(G2)
    F3 = F2 @ _rx(G3)
    j1 = j0 + F1[:, :, 1] * L[0]
    j2 = j1 + F2[:, :, 1] * L[1]
    j3 = j2 + F3[:, :, 1] * L[2]
    th = A.SEC[fn]
    segs = ((j0, j1, F1, th[1][1] * 0.95, (0.35, 0.6, 0.85)), (j1, j2, F2, th[3][1], (0.2, 0.5, 0.8)),
            (j2, j3, F3, th[5][1] * 1.1, (0.25, 0.55, 0.8)))
    pen = np.zeros(len(G1))
    gap = np.zeros(len(G1))
    for a, b, F, r, ss in segs:
        for s in ss:
            c = a + (b - a) * s if a.ndim == 2 else a[None] + (b - a[None]) * s
            # the pad sits on the palmar side of the bone
            pad = c + F[:, :, 2] * r * 0.15
            d = grip.sdf_left(pad)
            pen += np.maximum(0, r - d) ** 2
            gap += np.maximum(0, d - r - 0.05) ** 2
    # don't reach over the screen: the tip stays within ~6 mm of the front glass's edge
    tip = grip.to_phone(np.c_[-j3[:, 0], j3[:, 1], j3[:, 2]])
    # the tip above the front glass and in from the left edge would cover the screen
    over = np.maximum(0, tip[:, 2] - (T / 2 - 0.25)) * np.maximum(0, tip[:, 0] + W / 2 - 0.1) * 5
    # the finger hugs the phone: no knuckle far out past the left edge or in front of the glass
    out = np.zeros(len(G1))
    for jj in (j1, j2, j3):
        q = grip.to_phone(np.c_[-jj[:, 0], jj[:, 1], jj[:, 2]])
        out += np.maximum(0, -q[:, 0] - (W / 2 + 1.1)) ** 2 + np.maximum(0, q[:, 2] - (T / 2 + 0.7)) ** 2
    # the DIP follows the PIP (one tendon bends both): about two thirds as much
    coupled = np.where((G3 >= 0.5 * G2 - D(10)) & (G3 <= 0.8 * G2 + D(6)), 0.0, 50.0)
    cost = 40 * pen + gap + FINGER_OVER_W * over + 6 * out + coupled
    k = int(np.argmin(cost))
    return float(np.degrees(G1[k])), float(np.degrees(G2[k])), float(np.degrees(G3[k]))


# the thumb lies along the phone's right edge: its last two phalanges against the side, the pad a little toward
# the front, the tip about this far up the phone (cm, phone y), the joint at its base close to the edge too
THUMB_TIP_Y = -1.5
THUMB_FLEX = (10.0, 20.0)         # the least MP and IP flexion (degrees): a thumb at rest is never quite straight
THUMB_W = dict(pen=40.0, gap=4.0, edge=1.0, base=0.5, over=20.0, tip=0.25, align=3.0, flat=6.0)


def solve_thumb(hand: A.Hand, grip: Grip) -> dict:
    """Thumb angles that lay it along the phone's right edge, its pad against the side, off the screen."""
    c = np.array(A.THUMB_CMC, np.float64)
    L = A.THUMB_LEN
    Wt = THUMB_W
    best = None
    rad = np.radians(np.arange(0, 81, 4.0))
    pal = np.radians(np.arange(-30, 61, 5.0))
    mp = np.radians(np.arange(THUMB_FLEX[0], 61, 5.0))
    ip = np.radians(np.arange(THUMB_FLEX[1], 61, 5.0))
    RP = [(a, b) for a in rad for b in pal]
    Rr, Pp, M1, M2 = (g.ravel() for g in np.meshgrid(rad, pal, mp, ip, indexing="ij"))

    def ph(q):
        return grip.to_phone(np.c_[-q[:, 0], q[:, 1], q[:, 2]])

    for roll in (30.0, 50.0, 70.0, 90.0):
        T0u = []
        for a, b in RP:
            x = np.array([-math.sin(a), math.cos(a), 0.0]) * math.cos(b) + np.array([0, 0, 1.0]) * math.sin(b)
            T0u.append(S.basis(x, np.array([0.0, 0.0, 1.0])) @ S.ry(D(roll)))
        T0u = np.array(T0u)
        T0 = T0u[np.repeat(np.arange(len(RP)), len(mp) * len(ip))]
        j1 = c + T0[:, :, 1] * L[0]
        T1 = T0 @ _rx(M1)
        j2 = j1 + T1[:, :, 1] * L[1]
        T2 = T1 @ _rx(M2)
        j3 = j2 + T2[:, :, 1] * L[2]
        n = len(Rr)
        pen, gap, over, edge = (np.zeros(n) for _ in range(4))
        for a, b, Fm, r, ss, w_edge in ((c, j1, T0, 1.0, (0.6, 0.9), 0.0), (j1, j2, T1, 0.95, (0.2, 0.5, 0.8), 0.5),
                                        (j2, j3, T2, 0.85, (0.3, 0.6, 0.85), 1.0)):
            for s in ss:
                q = (a + (b - a) * s) if np.ndim(a) == 2 else a[None] + (b - a[None]) * s
                q = q + Fm[:, :, 2] * r * 0.1
                dd = grip.sdf_left(q)
                pen += np.maximum(0, r - dd) ** 2
                if w_edge:
                    qp = ph(q)
                    # in front of the glass and in over the screen: that would cover it
                    over += np.maximum(0, qp[:, 2] + r * 0.6 - (T / 2 + 0.05)) * np.maximum(0, (W / 2 + 0.6) - qp[:, 0])
                    # beside the right edge, a little toward the front
                    edge += w_edge * ((qp[:, 0] - (W / 2 + r * 0.8)) ** 2 + 0.5 * (qp[:, 2] - 0.2) ** 2)
                    if w_edge == 1.0:
                        gap += np.maximum(0, dd - r - 0.04) ** 2
        b1 = ph(j1)
        base = (b1[:, 0] - (W / 2 + 1.0)) ** 2 + 0.5 * np.maximum(0, b1[:, 2] - T / 2) ** 2
        tip = ph(j3)
        d3 = ph(j3) - ph(j2)
        d3 /= np.linalg.norm(d3, axis=1, keepdims=True)
        d2 = ph(j2) - b1
        d2 /= np.linalg.norm(d2, axis=1, keepdims=True)
        cost = (Wt["pen"] * pen + Wt["gap"] * gap + Wt["over"] * over + Wt["edge"] * edge + Wt["base"] * base
                + Wt["tip"] * (tip[:, 1] - THUMB_TIP_Y) ** 2 + Wt["align"] * (1 - d3[:, 1])
                + Wt["flat"] * (d3[:, 2] ** 2 + 0.5 * d2[:, 2] ** 2))
        k = int(np.argmin(cost))
        if best is None or cost[k] < best[0]:
            best = (float(cost[k]), dict(t_radial=float(np.degrees(Rr[k])), t_palmar=float(np.degrees(Pp[k])),
                                         t_roll=roll, t_mp=float(np.degrees(M1[k])), t_ip=float(np.degrees(M2[k]))))
    return best[1]


GRIP_POSE = dict(spread=(-1.0, 0.0, 1.0, 2.0), roll=(-4.0, 0.0, 4.0, 8.0), cup=9.0, wrist_ext=8.0, wrist_dev=0.0)


def posed_hand(grip: Grip, rounds: int = 3) -> A.Hand:
    """Solve the fingers and the thumb against the phone (a few rounds, since moving the fingers changes how
    they are spread apart), then lift the phone off the palm if the palm runs into it."""
    pose = A.Pose(**GRIP_POSE)
    hand = A.Hand(pose)
    for _ in range(rounds):
        ang = {fn: solve_finger(hand, fn, grip) for fn in A.FINGERS}
        th = solve_thumb(hand, grip)
        pose = A.Pose(mcp=tuple(ang[f][0] for f in A.FINGERS), pip=tuple(ang[f][1] for f in A.FINGERS),
                      dip=tuple(ang[f][2] for f in A.FINGERS), **th, **GRIP_POSE)
        hand = A.Hand(pose)
    return hand


def contact(hand: A.Hand, grip: Grip, body_only: bool = True) -> float:
    """The deepest the palm (or, with body_only False, any of the skin) goes into the phone (cm, positive =
    inside), sampled over the phone. A finger pad pressed a millimetre or two into an edge is flesh giving way;
    the palm in the phone's back is not."""
    rng = np.random.default_rng(1)
    p = rng.uniform([-W / 2, -H / 2, -T / 2], [W / 2, H / 2, T / 2], (40000, 3))
    p = p[phone_sdf(p) < 0]
    q = grip.to_hr(p)
    q[:, 0] = -q[:, 0]
    d = (hand.f_palm if body_only else hand.f_skin)(q.astype(F32))
    return float(max(0.0, -d.min()))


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


# where the phone sits in the right hand (see Grip)
# the lower half of the phone in the hand, its back across the fingers and the palm behind it, the fingertips round
# the left edge and the thumb up the right one; the phone turned 16 degrees on its long axis against the palm (its
# left edge down toward the fingers), as a hand holds it up to the eyes, so more of the palm stays behind it. (More
# turn hides more palm but sends the thumb, whose root is then far behind the phone, out toward the eye.)
GRIP = dict(theta=34.0, centre=(3.6, 10.6, 3.3), tilt=16.0)
# the right hand seen this close: slimmer fingers than the shared tables give the left hand (which holds the seed
# and reads from further off), the joints a little wider than the shafts between them, so the fingers read jointed
SEC_SCALE = (0.9, 0.84, 0.9, 0.8, 0.85, 0.84)
SEC_THICK = 0.93
THUMB_SCALE = 0.92


def build(out_path: str, tmp: str | None = None, quick: bool = False) -> dict:
    saved = A.SEC, A.THUMB_SCALE
    A.SEC = {k: tuple((w * f, t * SEC_THICK) for f, (w, t) in zip(SEC_SCALE, v)) for k, v in A._SEC.items()}
    A.THUMB_SCALE = THUMB_SCALE
    try:
        return _build(out_path, tmp, quick)
    finally:
        A.SEC, A.THUMB_SCALE = saved


def _build(out_path: str, tmp: str | None, quick: bool) -> dict:
    tmp = tmp or tempfile.mkdtemp(prefix="phone-")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    grip = Grip(**GRIP)
    hand = posed_hand(grip)
    lift = contact(hand, grip)
    if lift > 0.06:
        # the phone sits a little further out of the palm
        grip.o = grip.o + np.array([0, 0, 1.0]) * (lift + 0.02)
        hand = posed_hand(grip, 2)

    # ---- the skin, in the left hand's frame (the bake reads that frame), mirrored afterwards
    f, vd, td = HL.skin_surface(hand, SKIN_TRIS if not quick else 2500, 0.09 if not quick else 0.13)
    cuv = HM.unwrap(vd, td)
    src, uv, tri = HM.split_by_uv(vd, td, cuv)
    albedo, nmap = HL.bake_skin(hand, f, vd[src], tri, uv, TEX if not quick else 256, seed=11)
    a_path = HL._webp(albedo, os.path.join(tmp, "hand_r_albedo.webp"), 80)
    n_path = HL._webp(nmap, os.path.join(tmp, "hand_r_normal.webp"), 78)

    def hr_to_phone_m(p_left):
        q = np.array(p_left, np.float64, copy=True)
        q[..., 0] = -q[..., 0]
        return grip.to_phone(q) * 0.01

    hv = hr_to_phone_m(vd[src])
    htri = tri[:, [0, 2, 1]]           # mirrored, so the winding flips

    # ---- the sleeve (mirrored the same way)
    sv, sq, scuv, sm = HL.sleeve_parts(hand, per=4)
    tri_s, uv_s, mat_s = [], [], []
    for q, cc, m in zip(sq, scuv, sm):
        tri_s += [(q[0], q[2], q[1]), (q[0], q[3], q[2])]
        uv_s += [(cc[0], cc[2], cc[1]), (cc[0], cc[3], cc[2])]
        mat_s += [m, m]
    ssrc, suv, stri = HM.split_by_uv(sv, np.array(tri_s), np.array(uv_s, F32))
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
    for name, (v, t, mat) in parts.items():
        V.append(v)
        Tt.append(t + off)
        Mi += [order.index(mat)] * len(t)
        off += len(v)
    pv = np.concatenate(V) * 0.01
    pt = np.concatenate(Tt)
    phone_ob = HL.mesh_object("Phone", to_blender(pv), pt, None, [mats[k] for k in order], Mi, parent=root,
                              smooth=True)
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
    HL.mesh_object("HandRight", to_blender(hv), htri, uv, [m_skin], parent=root)
    m_rib = HL.material("knit_rib_right", paths["rib_albedo"], paths["rib_normal"], 0.95)
    m_knit = HL.material("knit_right", paths["knit_albedo"], paths["knit_normal"], 0.95)
    HL.mesh_object("SleeveRight", to_blender(hr_to_phone_m(sv[ssrc])), stri, suv, [m_rib, m_knit], mat_s,
                   parent=root)

    HL.export(out_path)
    before, after = hand_pack.pack(out_path)
    return {"bytes": after, "hand_verts": len(src), "lift": round(lift, 3),
            "finger_contact": round(contact(hand, grip, False), 3),
            "pose": {k: [round(x, 1) for x in v] if isinstance(v, tuple) else round(v, 1)
                     for k, v in vars(hand.pose).items()}, "spread": [round(x, 1) for x in hand.spread]}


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
