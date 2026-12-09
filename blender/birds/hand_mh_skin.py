"""The seed hand's skin detail (hand_mh.py's hand), baked at the texels of its rest (unposed) mesh.

`maps(lm, p, n, member, ao)` returns, for texels at rest positions p (cm, the hand's frame) with rest normals
n, digit memberships and ambient occlusion:
  height  in cm (creases cut in, tendons and veins stand up, the fine grain of skin), for the normal map;
  albedo  in sRGB 0..1: a neutral medium-light skin, the palm paler and pinker than the back, creases and
          knuckles darker, mottling, veins faintly blue, nails pink with pale lunulae and free edges;
and the normal it implies.

The creases are where they are on a real hand. On each finger's palm side: the crease at its base (about at
the web), the double crease just short of the middle joint and the single one at the last joint. On the
thumb: at the base of its first phalanx and a double one at its joint. On the palm: the distal transverse
crease (from the little finger's side of the palm, under the ring finger, up to between the index and middle
fingers), the proximal transverse crease (from the thumb's side of the palm, above the ball of the thumb,
across toward the little finger's side) and the thenar crease (from the same start round the ball of the
thumb toward the middle of the wrist), with the faint lines between. Across the wrist, three creases;
wrinkles over the finger joints on the back; and the knuckles reddened.

The hand's rest frame is MakeHuman's source hand (fingers apart, palm flat): +y along the hand, +z out of the
palm, +x toward the little finger, the wrist joint at the origin. Points on the palm are placed by eye
against the knuckles (hand_mh.Source.mcp).
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

import hand_mh as MH
import hand_sdf as S
from hand_skin import _groove, _polyline_dist, _taper

F32 = np.float32
NAMES = list(MH.FINGERS) + ["thumb"]

# the palm's creases and the back's veins, (x, y) in the rest frame: (points, depth cm, width cm)
PALM_CREASES = [
    # distal transverse ("heart"), proximal transverse ("head"), thenar ("life")
    ([(4.4, 7.3), (3.3, 7.4), (2.15, 7.6), (1.05, 8.0), (0.0, 8.65), (-0.85, 9.5)], 0.06, 0.05),
    ([(-3.1, 8.4), (-1.9, 7.5), (-0.6, 6.6), (0.85, 6.0), (2.15, 5.7), (3.15, 5.65)], 0.06, 0.05),
    ([(-2.95, 8.2), (-2.1, 7.15), (-1.55, 5.8), (-1.25, 4.45), (-1.1, 3.1), (-0.95, 1.8), (-0.55, 0.65)],
     0.065, 0.055),
    # the faint crease up the middle of the palm, and the short one under the little finger
    ([(0.9, 1.1), (0.8, 2.7), (0.7, 4.3), (0.5, 5.8)], 0.02, 0.04),
    ([(3.75, 8.5), (3.2, 8.6)], 0.02, 0.035),
]
BACK_VEINS = [
    [(-1.35, 7.75), (-1.1, 5.6), (-0.5, 3.3), (-0.15, 0.9), (-0.45, -1.8)],
    [(0.8, 7.75), (0.85, 5.75), (1.25, 3.8), (1.5, 2.15), (1.35, -0.45)],
    [(2.65, 7.2), (2.45, 5.15), (1.8, 3.45), (1.5, 2.15)],
    [(-2.1, 5.35), (-1.55, 2.85), (-0.5, 3.3)],
]
# the base crease of each finger, from its knuckle (just past the web)
BASE_CREASE = {fn: MH.MCP_BACK[fn] + 0.15 for fn in MH.FINGERS}

BACK_COL = (0.77, 0.53, 0.42)
PALM_COL = (0.83, 0.56, 0.47)


@dataclass
class Landmarks:
    bones: dict              # hand_mh.rest_bones(src)
    mcp: dict
    tips: dict
    palm_centre: np.ndarray  # on the palm's skin
    nail: dict               # per digit: (half width, centre across, dorsal half thickness) of the last bone


def landmarks(src: MH.Source, bones: dict, v: np.ndarray, member: np.ndarray) -> Landmarks:
    """v: rest vertices (cm); member (N, 5): each one's weight on each digit's own bones."""
    nail = {}
    for di, d in enumerate(NAMES):
        b = bones[f"{d}_3"]
        ln = float(np.linalg.norm(b.tail - b.head))
        q = (v - b.head) @ b.frame
        m = (member[:, di] > 0.6) & (q[:, 1] > 0.35 * ln) & (q[:, 1] < 0.7 * ln)
        x0, x1 = np.percentile(q[m, 0], [3, 97])
        zb = np.percentile(q[m, 2], 3)
        nail[d] = (0.5 * (x1 - x0), 0.5 * (x0 + x1), -zb)
    cx = float(np.mean([src.mcp[f][0] for f in MH.FINGERS]))
    surf = MH.Surface(src.v, MH.to_tris(src.quads))
    hits = surf.through((cx, 5.0, 20.0), (0.0, 0.0, -1.0))
    pc = np.array([cx, 5.0, 20.0 - hits[0]])
    return Landmarks(bones, src.mcp, src.tips, pc, nail)


def detail(lm: Landmarks, p: np.ndarray, n: np.ndarray, member: np.ndarray, ao: np.ndarray | None = None,
           seed: int = 7, colour: bool = True):
    """member (N, 5): weight of each digit's own bones (for the thumb, its two phalanges) at each point."""
    p = p.astype(F32)
    N = len(p)
    H = np.zeros(N, F32)           # height (cm)
    crease = np.zeros(N, F32)      # 0..1: how much a point sits in a crease (darkens the albedo)
    knuckle = np.zeros(N, F32)     # redness over the joints
    pal = np.zeros(N, F32)         # 1 on the palm side, 0 on the back
    nail = np.zeros(N, F32)
    lunula = np.zeros(N, F32)
    free_edge = np.zeros(N, F32)
    vein = np.zeros(N, F32)
    nz = n[:, 2].astype(np.float64)

    # ------------------------------------------------ the digits
    on_digit = np.zeros(N, F32)
    for di, name in enumerate(NAMES):
        wd = S.smoothstep(0.25, 0.6, member[:, di]).astype(F32)
        m = wd > 0
        if not m.any():
            continue
        on_digit = np.maximum(on_digit, wd)
        is_thumb = name == "thumb"
        pm = p[m]
        wm = wd[m]
        Hm = np.zeros(len(pm), F32)
        cm = np.zeros(len(pm), F32)
        km = np.zeros(len(pm), F32)
        palm_side = np.zeros(len(pm), F32)
        for k in ((2, 3) if is_thumb else (1, 2, 3)):
            b = lm.bones[f"{name}_{k}"]
            q = ((pm - b.head.astype(F32)) @ b.frame.astype(F32))
            ln = float(np.linalg.norm(b.tail - b.head))
            inseg = (q[:, 1] > -0.35) & (q[:, 1] < ln + 0.35)
            phi = np.arctan2(q[:, 0], q[:, 2])                 # 0 on the palm side, pi on the back
            w = np.maximum(np.hypot(q[:, 0], q[:, 2]), 0.3)
            palmar = S.smoothstep(1.45, 1.05, np.abs(phi))
            dorsal = S.smoothstep(1.7, 2.3, np.abs(phi))
            palm_side = np.where(inseg & (q[:, 1] > -0.2), S.smoothstep(2.0, 1.1, np.abs(phi)), palm_side)
            xs = q[:, 0] / w
            lines = []
            if k == 1:
                pdc = BASE_CREASE[name]
                lines += [(pdc, 0.05, 0.05), (pdc + 0.17, 0.03, 0.035)]
                lines += [(ln - 0.12, 0.045, 0.04), (ln - 0.3, 0.04, 0.035)]     # the double PIP crease
            if k == 2:
                if is_thumb:
                    lines += [(0.2, 0.045, 0.045), (ln - 0.1, 0.05, 0.045), (ln - 0.28, 0.035, 0.035)]
                else:
                    lines += [(ln - 0.1, 0.04, 0.035)]
            rng = np.random.default_rng(seed + 100 * di + k)
            sat = []
            for at, depth, width in lines:
                for _ in range(2):
                    sat.append((at + rng.choice([-1, 1]) * rng.uniform(0.06, 0.13), depth * rng.uniform(0.15, 0.3),
                                width * 0.6))
            for j, (at, depth, width) in enumerate(lines + sat):
                wav = 0.025 * S.vnoise(pm, 4.0, seed + 7 * j + di)
                dist = np.abs(q[:, 1] - at - 0.09 * xs * xs - wav)
                fade = S.smoothstep(1.0, 0.75, np.abs(xs)) if j >= len(lines) else 1.0
                strength = 0.75 + 0.25 * S.vnoise(pm, 6.0, seed + 13 * j + di)
                g = _groove(dist, width) * palmar * inseg * fade * strength
                Hm -= 0.72 * depth * g
                cm = np.maximum(cm, g * (depth / 0.05))
            # wrinkles over the joints on the back: a handful of curved lines across the joint
            if k in (2, 3):
                count = 7 if k == 2 else 5
                rng2 = np.random.default_rng(seed + 300 + 10 * di + k)
                at = -0.32 if k == 2 else -0.22
                for j in range(count):
                    at += rng2.uniform(0.07, 0.14)
                    curve = rng2.uniform(0.06, 0.2)
                    width_x = rng2.uniform(0.45, 0.9)
                    wav = 0.03 * S.vnoise(pm, 5.0, seed + 11 * k + j + 50 * di)
                    dist = np.abs(q[:, 1] - at + curve * xs * xs - wav)
                    wob = S.smoothstep(-0.3, 0.6, S.vnoise(pm, 7.0, seed + 11 * k + j + 70 * di) + 0.4)
                    g = _groove(dist, 0.016) * dorsal * S.smoothstep(width_x, width_x - 0.3, np.abs(xs)) * wob
                    d = rng2.uniform(0.005, 0.012) * (1.6 if j in (count // 2, count // 2 - 1) else 1.0)
                    Hm -= d * g
                    cm = np.maximum(cm, 0.3 * g)
                near = np.exp(-(q[:, 1] / 0.55) ** 2) * dorsal
                km = np.maximum(km, near)
            if k == 3:
                # the nail: an oval plate on the back of the last bone, its edge a fine groove
                hw, xc, th = lm.nail[name]
                ax = hw * 0.78
                ay = ln * 0.42
                cy = ln * 0.54
                u = (q[:, 0] - xc) / ax
                v = (q[:, 1] - cy) / ay
                rr = np.sqrt(u * u + v * v)
                on_back = S.smoothstep(-0.2 * th, -0.45 * th, q[:, 2])
                plate = S.smoothstep(1.02, 0.9, rr) * on_back
                lun = S.smoothstep(-0.55, -0.85, v) * S.smoothstep(0.62, 0.35, np.abs(u)) * plate
                fe = S.smoothstep(0.62, 0.86, v) * plate
                cut = _groove(np.abs(rr - 1.0), 0.05) * on_back * S.smoothstep(0.5, -0.2, v)
                Hm += 0.012 * plate - 0.02 * cut
                idx = np.nonzero(m)[0]
                nail[idx] = np.maximum(nail[idx], plate * wm)
                lunula[idx] = np.maximum(lunula[idx], lun * wm)
                free_edge[idx] = np.maximum(free_edge[idx], fe * wm)
                cm = np.maximum(cm, 0.6 * cut)
        H[m] += Hm * wm
        crease[m] = np.maximum(crease[m], cm * wm)
        knuckle[m] = np.maximum(knuckle[m], km * wm)
        pal[m] = pal[m] * (1 - wm) + palm_side * wm

    # ------------------------------------------------ the palm and the back of the hand
    wb = (1.0 - on_digit).astype(np.float64)
    x, y = p[:, 0].astype(np.float64), p[:, 1].astype(np.float64)
    palmar = (S.smoothstep(0.1, 0.5, nz) * wb).astype(F32)
    back = (S.smoothstep(-0.1, -0.5, nz) * wb)
    Hb = np.zeros(N, F32)
    cb = np.zeros(N, F32)
    # a palm crease is a soft fold: a shallow valley a few millimetres wide round a fine dark line, wandering
    # a little and stronger in some places than others
    xw = x + 0.07 * S.vnoise(p, 1.3, seed + 4).astype(np.float64) + 0.025 * S.vnoise(p, 4.0, seed + 5)
    yw = y + 0.07 * S.vnoise(p, 1.3, seed + 6).astype(np.float64) + 0.025 * S.vnoise(p, 4.0, seed + 7)
    for ci, (pts, depth, width) in enumerate(PALM_CREASES):
        dist, frac = _polyline_dist(xw, yw, pts)
        strength = 0.8 + 0.35 * S.vnoise(p, 1.1, seed + 40 + ci).astype(np.float64)
        tap = _taper(frac, 0.12, 0.16) * palmar * strength
        core = _groove(dist, width * 0.7) * tap
        valley = _groove(dist, width * 3.2) * tap
        Hb -= (depth * (0.35 * core + 0.4 * valley)).astype(F32)
        cb = np.maximum(cb, (core * depth / 0.065 * 0.9 + valley * depth / 0.065 * 0.25).astype(F32))
    # faint short creases all over the palm
    rng = np.random.default_rng(seed)
    for _ in range(150):
        cx, cy = rng.uniform(-2.9, 4.2), rng.uniform(0.5, 9.0)
        a = rng.uniform(0, math.pi)
        ln = rng.uniform(0.25, 0.9)
        p0 = (cx - math.cos(a) * ln / 2, cy - math.sin(a) * ln / 2)
        p1 = (cx + math.cos(a) * ln / 2, cy + math.sin(a) * ln / 2)
        dist, frac = _polyline_dist(x, y, [p0, p1])
        g = _groove(dist, 0.022) * _taper(frac, 0.3, 0.3) * palmar
        d = rng.uniform(0.004, 0.012)
        Hb -= (d * g).astype(F32)
        cb = np.maximum(cb, (g * d / 0.03).astype(F32))
    # the wrist's creases, across its palm side
    wpal = S.smoothstep(0.2, 0.6, nz) * wb
    for yc, depth, width, half in ((0.45, 0.024, 0.08, 2.7), (-0.15, 0.017, 0.07, 2.5), (-0.85, 0.009, 0.06, 2.3)):
        yy = y - yc - 0.05 * (x + 0.1) ** 2
        g = _groove(np.abs(yy), width) * S.smoothstep(half, half - 0.6, np.abs(x + 0.1)) * wpal
        Hb -= (depth * g).astype(F32)
        cb = np.maximum(cb, (g * depth / 0.05).astype(F32))
    # tendons on the palm side of the wrist (flexor carpi radialis, palmaris longus) and the veins beside them
    for xc, h, w in ((-0.85, 0.05, 0.28), (0.2, 0.035, 0.22)):
        g = np.exp(-((x - xc - 0.02 * y) / w) ** 2) * S.smoothstep(0.3, -0.6, y) * S.smoothstep(-7.0, -4.0, y) * wpal
        Hb += (h * g).astype(F32)
    vb = np.zeros(N)
    for pts in ([(-1.9, -8.5), (-1.6, -5.5), (-1.2, -2.8), (-0.6, -0.9)],
                [(1.6, -8.5), (1.3, -5.0), (1.5, -2.5), (1.1, -0.6)],
                [(-1.5, -4.4), (0.0, -3.2), (1.3, -2.7)]):
        dist, frac = _polyline_dist(x, y, pts)
        vb = np.maximum(vb, _groove(dist, 0.11) * _taper(frac, 0.15, 0.25) * wpal)
    # veins on the back of the hand, between the metacarpals, and their bulge
    for pts in BACK_VEINS:
        dist, frac = _polyline_dist(x + 0.12 * S.vnoise(p, 1.5, seed + 9), y, pts)
        g = _groove(dist, 0.22) * _taper(frac, 0.15, 0.15) * back
        Hb += (0.022 * g).astype(F32)
        vb = np.maximum(vb, 0.6 * g)
    # the fine diamond grain on the back of the hand
    grain = (np.abs(np.sin((x + y) * 9.0 + 2.0 * S.vnoise(p, 3.0, seed))) +
             np.abs(np.sin((x - y) * 9.0 + 2.0 * S.vnoise(p, 3.0, seed + 1))))
    Hb -= (0.0018 * (2.0 - grain) * back).astype(F32)
    H += Hb
    crease = np.maximum(crease, cb)
    pal = np.maximum(pal, np.maximum(palmar, (wpal * S.smoothstep(1.0, -1.0, y))).astype(F32))
    vein = np.maximum(vein, vb.astype(F32))
    # knuckles on the back of the hand
    for fn in MH.FINGERS:
        mc = lm.mcp[fn]
        dk = np.hypot(x - mc[0], y - mc[1])
        knuckle = np.maximum(knuckle, (np.exp(-(dk / 1.0) ** 2) * back).astype(F32))

    # ------------------------------------------------ everywhere: pores and fine grain
    H += (0.0035 * S.fbm(p, 14.0, 3, seed + 21) + 0.002 * S.vnoise(p, 40.0, seed + 22)).astype(F32)

    if not colour:
        return H

    # ------------------------------------------------ colour
    back_col = np.array(BACK_COL, F32)
    palm_col = np.array(PALM_COL, F32)
    col = back_col[None, :] * (1 - pal[:, None]) + palm_col[None, :] * pal[:, None]
    # mottling: the palm blotchy pink, the back a little uneven
    mot = S.fbm(p, 0.9, 4, seed + 31)
    col *= (1.0 + 0.1 * mot[:, None] * np.array([0.6, 1.0, 1.2], F32))
    # the hollow of the palm paler and a touch yellow (thicker skin, less blood near the surface)
    hollow = np.exp(-(np.hypot(x - lm.palm_centre[0], y - lm.palm_centre[1]) / 2.6) ** 2) * palmar * 0.35
    hollow = hollow.astype(F32)
    col = col * (1 - hollow[:, None]) + np.array([0.86, 0.68, 0.55], F32) * hollow[:, None]
    blotch = S.smoothstep(-0.1, 0.5, S.fbm(p, 1.6, 3, seed + 33)) * pal
    col = col * (1 - 0.26 * blotch[:, None]) + np.array([0.84, 0.47, 0.42], F32) * 0.26 * blotch[:, None]
    speck = S.smoothstep(0.55, 0.85, S.vnoise(p, 7.0, seed + 35)) * pal
    col = col * (1 - 0.08 * speck[:, None]) + np.array([0.9, 0.72, 0.64], F32) * 0.08 * speck[:, None]
    # fingertips and the ball of the thumb a little redder
    for name in NAMES:
        tip = lm.tips[name]
        dt = np.linalg.norm(p - tip.astype(F32), axis=1)
        red = np.exp(-(dt / 2.0) ** 2) * 0.32
        col = col * (1 - red[:, None]) + np.array([0.85, 0.5, 0.47], F32) * red[:, None]
    # knuckles: darker and redder
    kn = knuckle[:, None] * 0.14
    col = col * (1 - kn) + np.array([0.68, 0.45, 0.4], F32) * kn
    # creases: darker and a touch redder
    cr = np.clip(crease, 0, 1)[:, None]
    col = col * (1 - 0.3 * cr) + np.array([0.52, 0.3, 0.27], F32) * 0.3 * cr
    # veins: a cool cast
    col *= 1.0 - vein[:, None] * np.array([0.1, 0.06, -0.01], F32)
    # nails
    nl = nail[:, None]
    col = col * (1 - nl) + np.array([0.88, 0.67, 0.63], F32) * nl
    lu = lunula[:, None] * 0.7
    col = col * (1 - lu) + np.array([0.93, 0.85, 0.8], F32) * lu
    fe = free_edge[:, None] * 0.85
    col = col * (1 - fe) + np.array([0.95, 0.91, 0.84], F32) * fe
    # a soft occlusion between the fingers and in the web of the thumb (from the posed hand)
    if ao is not None:
        col *= (0.8 + 0.2 * np.clip(ao, 0, 1).astype(F32))[:, None]
    rough = (0.62 - 0.25 * nail + 0.08 * np.clip(crease, 0, 1)).astype(F32)
    return H, np.clip(col, 0, 1).astype(F32), rough


def maps(lm: Landmarks, p: np.ndarray, n: np.ndarray, t1: np.ndarray, member: np.ndarray,
         ao: np.ndarray | None = None, seed: int = 7, eps: float = 0.012):
    """Albedo and the detailed normal at rest points p with rest normals n and a tangent t1."""
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    H, col, rough = detail(lm, p, n, member, ao, seed)
    t1 = t1 - (t1 * n).sum(1, keepdims=True) * n
    t1 /= np.maximum(np.linalg.norm(t1, axis=1, keepdims=True), 1e-9)
    t2 = np.cross(n, t1)
    dh = []
    for t in (t1, t2):
        hp = detail(lm, p + eps * t, n, member, seed=seed, colour=False)
        hm = detail(lm, p - eps * t, n, member, seed=seed, colour=False)
        dh.append((hp - hm) / (2 * eps))
    nh = n - dh[0][:, None] * t1 - dh[1][:, None] * t2
    nh /= np.maximum(np.linalg.norm(nh, axis=1, keepdims=True), 1e-9)
    return col, nh.astype(F32), H
