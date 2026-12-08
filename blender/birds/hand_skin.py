"""The skin's surface detail, as functions of a point on the skin (the hand's own frame, cm).

`detail(hand, p, n)` returns, for points p on the skin with normals n:
  height  in cm (creases cut in, veins and tendons stand up, the fine grain of skin), for the normal map;
  albedo  in sRGB 0..1: a neutral medium-light skin, the palm paler and pinker than the back, creases and
          knuckles darker, mottling, veins faintly blue, nails pink with pale lunulae and free edges.

The creases are placed where they are on a real hand: on the fingers' palm side the proximal digital
crease, the double PIP crease and the DIP crease; on the palm the distal and proximal transverse creases
and the thenar crease round the ball of the thumb; three creases across the wrist; wrinkles over the
knuckles on the back; and many faint short lines between them.
"""

from __future__ import annotations

import math

import numpy as np

import hand_anatomy as A
import hand_sdf as S

F32 = np.float32


def _polyline_dist(x: np.ndarray, y: np.ndarray, pts) -> tuple[np.ndarray, np.ndarray]:
    """Distance in the plane to a polyline, and the fraction along it (0..1) of the nearest point."""
    P = np.asarray(pts, np.float64)
    seg = np.diff(P, axis=0)
    ln = np.linalg.norm(seg, axis=1)
    cum = np.concatenate([[0], np.cumsum(ln)])
    best = np.full(x.shape, 1e9)
    frac = np.zeros(x.shape)
    for i in range(len(seg)):
        ax, ay = P[i]
        ex, ey = seg[i]
        t = np.clip(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.hypot(x - ax - ex * t, y - ay - ey * t)
        m = d < best
        best = np.where(m, d, best)
        frac = np.where(m, (cum[i] + t * ln[i]) / cum[-1], frac)
    return best, frac


def _groove(d: np.ndarray, width: float) -> np.ndarray:
    return np.exp(-(d / width) ** 2)


def _taper(frac: np.ndarray, a: float = 0.12, b: float = 0.12) -> np.ndarray:
    """1 along a line, fading out at its two ends."""
    return S.smoothstep(0.0, a, frac) * S.smoothstep(1.0, 1.0 - b, frac)


NAMES = list(A.FINGERS) + ["thumb"]


def membership(hand: A.Hand, p: np.ndarray) -> np.ndarray:
    """Which digit each point is on (0..4: index, middle, ring, pinky, thumb), or -1 for the palm and arm:
    a point belongs to a digit when that digit's own surface is nearer than the palm's (with a margin)."""
    fields = [hand.f_fingers[k] for k in A.FINGERS] + [hand.f_thumb]
    d = np.stack([f(p) for f in fields], axis=1)
    body = hand.f_palm(p)
    best = np.argmin(d, axis=1)
    dmin = d[np.arange(len(p)), best]
    return np.where(dmin < body + 0.02, best, -1)


class _R:
    def __init__(self, digit):
        self.digit = digit
        self.names = NAMES


def detail(hand: A.Hand, p: np.ndarray, n: np.ndarray, seed: int = 7, digit: np.ndarray | None = None,
           colour: bool = True):
    p = p.astype(F32)
    N = len(p)
    R = _R(membership(hand, p) if digit is None else digit)
    H = np.zeros(N, F32)           # height (cm)
    crease = np.zeros(N, F32)      # 0..1: how much a point sits in a crease (darkens the albedo)
    knuckle = np.zeros(N, F32)     # redness over the joints
    pal = np.zeros(N, F32)         # 1 on the palm side, 0 on the back
    nail = np.zeros(N, F32)
    lunula = np.zeros(N, F32)
    free_edge = np.zeros(N, F32)
    vein = np.zeros(N, F32)

    # ------------------------------------------------ the digits
    for di, name in enumerate(R.names):
        m = R.digit == di
        if not m.any():
            continue
        is_thumb = name == "thumb"
        L = A.THUMB_LEN if is_thumb else A.LEN[name]
        pm = p[m]
        Hm = np.zeros(len(pm), F32)
        cm = np.zeros(len(pm), F32)
        km = np.zeros(len(pm), F32)
        palm_side = np.zeros(len(pm), F32)
        for k in (1, 2, 3):
            b = hand.bones[f"{name}_{k}"]
            q = ((pm - b.head.astype(F32)) @ b.frame.astype(F32))
            ln = L[k - 1]
            inseg = (q[:, 1] > -0.35) & (q[:, 1] < ln + 0.35)
            phi = np.arctan2(q[:, 0], q[:, 2])                 # 0 on the palm side, pi on the back
            w = np.maximum(np.hypot(q[:, 0], q[:, 2]), 0.3)
            palmar = S.smoothstep(1.45, 1.05, np.abs(phi))
            dorsal = S.smoothstep(1.7, 2.3, np.abs(phi))
            palm_side = np.where(inseg & (q[:, 1] > 0), S.smoothstep(2.0, 1.1, np.abs(phi)), palm_side)
            xs = q[:, 0] / w
            lines = []
            if k == 1:
                if is_thumb:
                    lines += [(0.35, 0.05, 0.045)]
                else:
                    pdc = {"index": 1.75, "middle": 1.95, "ring": 1.85, "pinky": 1.55}[name]
                    lines += [(pdc, 0.05, 0.05), (pdc + 0.17, 0.03, 0.035)]
                if not is_thumb:
                    lines += [(ln - 0.12, 0.045, 0.04), (ln - 0.3, 0.04, 0.035)]     # the double PIP crease
            if k == 2:
                if is_thumb:
                    lines += [(ln - 0.1, 0.05, 0.045), (ln - 0.28, 0.035, 0.035)]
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
            # wrinkles over the knuckles on the back: a handful of curved lines across the joint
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
                # the nail: where the plate the geometry raises is the surface
                w5 = (A.SEC[name][5][0] if not is_thumb else 1.02)
                t5 = (A.SEC[name][5][1] if not is_thumb else 0.78)
                ax = w5 * 0.74
                ay = ln * 0.47
                cy = ln * 0.6
                u = q[:, 0] / ax
                v = (q[:, 1] - cy) / ay
                rr = np.sqrt(u * u + v * v)
                on_back = q[:, 2] < -0.25 * t5
                plate = S.smoothstep(1.02, 0.9, rr) * on_back
                nm = plate
                lun = S.smoothstep(-0.55, -0.85, v) * S.smoothstep(0.62, 0.35, np.abs(u)) * plate
                fe = S.smoothstep(0.62, 0.86, v) * plate
                cut = _groove(np.abs(rr - 1.0), 0.06) * on_back * S.smoothstep(0.4, -0.2, v)
                Hm -= 0.02 * cut
                nail[np.nonzero(m)[0]] = np.maximum(nail[m], nm)
                lunula[np.nonzero(m)[0]] = np.maximum(lunula[m], lun)
                free_edge[np.nonzero(m)[0]] = np.maximum(free_edge[m], fe)
                cm = np.maximum(cm, 0.6 * cut)
        H[m] += Hm
        crease[m] = np.maximum(crease[m], cm)
        knuckle[m] = np.maximum(knuckle[m], km)
        pal[m] = palm_side

    # ------------------------------------------------ the palm (flat coordinates of the cupped palm)
    body = R.digit < 0
    pb = p[body]
    qf = hand.bend.inv(pb)
    x, y, z = qf[:, 0].astype(np.float64), qf[:, 1].astype(np.float64), qf[:, 2].astype(np.float64)
    palmar = S.smoothstep(0.45, 1.1, z).astype(F32)
    Hb = np.zeros(len(pb), F32)
    cb = np.zeros(len(pb), F32)
    creases = [
        # (points, depth, width): distal transverse ("heart"), proximal transverse ("head"), thenar ("life")
        ([(4.3, 7.45), (3.1, 7.85), (1.9, 8.3), (0.7, 8.85), (-0.45, 9.55), (-1.35, 10.25)], 0.06, 0.05),
        ([(-3.75, 8.35), (-2.5, 7.75), (-1.1, 7.15), (0.5, 6.65), (1.9, 6.25), (2.95, 6.0)], 0.06, 0.05),
        ([(-3.6, 8.2), (-2.7, 7.35), (-2.1, 6.1), (-1.8, 4.7), (-1.65, 3.3), (-1.45, 1.9), (-1.05, 0.7)], 0.065, 0.055),
        # the faint vertical crease up the middle of the palm, and the short one under the little finger
        ([(0.55, 1.2), (0.45, 3.0), (0.3, 4.8), (0.1, 6.4)], 0.02, 0.04),
        ([(3.6, 8.9), (3.0, 9.15)], 0.02, 0.035),
    ]
    # a palm crease is a soft fold: a shallow valley a few millimetres wide round a fine dark line, wandering
    # a little and stronger in some places than others
    xw = x + 0.07 * S.vnoise(pb, 1.3, seed + 4).astype(np.float64) + 0.025 * S.vnoise(pb, 4.0, seed + 5)
    yw = y + 0.07 * S.vnoise(pb, 1.3, seed + 6).astype(np.float64) + 0.025 * S.vnoise(pb, 4.0, seed + 7)
    for ci, (pts, depth, width) in enumerate(creases):
        dist, frac = _polyline_dist(xw, yw, pts)
        strength = 0.8 + 0.35 * S.vnoise(pb, 1.1, seed + 40 + ci).astype(np.float64)
        tap = _taper(frac, 0.12, 0.16) * palmar * strength
        core = _groove(dist, width * 0.7) * tap
        valley = _groove(dist, width * 3.2) * tap
        Hb -= (depth * (0.35 * core + 0.4 * valley)).astype(F32)
        cb = np.maximum(cb, (core * depth / 0.065 * 0.9 + valley * depth / 0.065 * 0.25).astype(F32))
    # faint short creases all over the palm
    rng = np.random.default_rng(seed)
    for _ in range(150):
        cx, cy = rng.uniform(-3.4, 3.9), rng.uniform(0.5, 10.0)
        a = rng.uniform(0, math.pi)
        ln = rng.uniform(0.25, 0.9)
        p0 = (cx - math.cos(a) * ln / 2, cy - math.sin(a) * ln / 2)
        p1 = (cx + math.cos(a) * ln / 2, cy + math.sin(a) * ln / 2)
        dist, frac = _polyline_dist(x, y, [p0, p1])
        g = _groove(dist, 0.022) * _taper(frac, 0.3, 0.3) * palmar
        d = rng.uniform(0.004, 0.012)
        Hb -= (d * g).astype(F32)
        cb = np.maximum(cb, (g * d / 0.03).astype(F32))
    # wrist creases (across the palm side of the wrist, in the hand frame)
    X, Y, Z = pb[:, 0].astype(np.float64), pb[:, 1].astype(np.float64), pb[:, 2].astype(np.float64)
    wpal = S.smoothstep(0.6, 1.4, Z)
    for yc, depth, width, half in ((0.45, 0.032, 0.08, 2.6), (-0.15, 0.024, 0.07, 2.4), (-0.85, 0.015, 0.06, 2.2)):
        yy = Y - yc - 0.05 * X * X
        g = _groove(np.abs(yy), width) * S.smoothstep(half, half - 0.6, np.abs(X)) * wpal
        Hb -= (depth * g).astype(F32)
        cb = np.maximum(cb, (g * depth / 0.05).astype(F32))
    # tendons on the palm side of the wrist (flexor carpi radialis, palmaris longus) and the veins beside them
    for xc, h, w in ((-0.85, 0.05, 0.28), (0.2, 0.035, 0.22)):
        g = np.exp(-((X - xc - 0.02 * Y) / w) ** 2) * S.smoothstep(0.3, -0.6, Y) * S.smoothstep(-7.0, -4.0, Y) * wpal
        Hb += (h * g).astype(F32)
    vb = np.zeros(len(pb))
    for pts in ([(-1.9, -8.5), (-1.6, -5.5), (-1.2, -2.8), (-0.6, -0.9)],
                [(1.6, -8.5), (1.3, -5.0), (1.5, -2.5), (1.1, -0.6)],
                [(-1.5, -4.4), (0.0, -3.2), (1.3, -2.7)]):
        dist, frac = _polyline_dist(X, Y, pts)
        vb = np.maximum(vb, _groove(dist, 0.11) * _taper(frac, 0.15, 0.25) * wpal)
    # veins on the back of the hand, between the metacarpals, and their bulge
    back = S.smoothstep(-0.2, -0.9, z)
    for pts in ([(-1.9, 8.2), (-1.6, 6.0), (-1.0, 3.6), (-0.6, 1.0), (-0.9, -2.0)],
                [(0.45, 8.6), (0.5, 6.4), (0.9, 4.2), (1.2, 2.4), (1.0, -0.5)],
                [(2.4, 7.8), (2.2, 5.6), (1.5, 3.8), (1.2, 2.4)],
                [(-2.7, 5.5), (-2.1, 3.0), (-1.0, 3.6)]):
        dist, frac = _polyline_dist(x + 0.12 * S.vnoise(pb, 1.5, seed + 9), y, pts)
        g = _groove(dist, 0.22) * _taper(frac, 0.15, 0.15) * back
        Hb += (0.022 * g).astype(F32)
        vb = np.maximum(vb, 0.6 * g)
    # the fine diamond grain on the back of the hand
    grain = (np.abs(np.sin((x + y) * 9.0 + 2.0 * S.vnoise(pb, 3.0, seed))) +
             np.abs(np.sin((x - y) * 9.0 + 2.0 * S.vnoise(pb, 3.0, seed + 1))))
    Hb -= (0.0018 * (2.0 - grain) * back).astype(F32)
    H[body] += Hb
    crease[body] = np.maximum(crease[body], cb)
    pal[body] = np.maximum(palmar, (wpal * S.smoothstep(1.0, -1.0, Y)).astype(F32))
    vein[body] = vb.astype(F32)
    # knuckles on the back of the hand
    for fn in A.FINGERS:
        mc = np.array(A.MCP[fn])
        dk = np.hypot(x - mc[0], y - mc[1])
        knuckle[body] = np.maximum(knuckle[body], (np.exp(-(dk / 1.0) ** 2) * back).astype(F32))

    # ------------------------------------------------ everywhere: pores and fine grain
    H += (0.0035 * S.fbm(p, 14.0, 3, seed + 21) + 0.002 * S.vnoise(p, 40.0, seed + 22)).astype(F32)

    if not colour:
        return H

    # ------------------------------------------------ colour
    back_col = np.array([0.74, 0.5, 0.39], F32)
    palm_col = np.array([0.83, 0.56, 0.47], F32)
    col = back_col[None, :] * (1 - pal[:, None]) + palm_col[None, :] * pal[:, None]
    # mottling: the palm blotchy pink, the back a little uneven
    mot = S.fbm(p, 0.9, 4, seed + 31)
    col *= (1.0 + 0.1 * mot[:, None] * np.array([0.6, 1.0, 1.2], F32))
    # the hollow of the palm paler and a touch yellow (thicker skin, less blood near the surface)
    hollow = np.exp(-(np.linalg.norm(p - hand.palm_centre()[0].astype(F32), axis=1) / 2.6) ** 2) * pal * 0.35
    col = col * (1 - hollow[:, None]) + np.array([0.86, 0.68, 0.55], F32) * hollow[:, None]
    blotch = S.smoothstep(-0.1, 0.5, S.fbm(p, 1.6, 3, seed + 33)) * pal
    col = col * (1 - 0.26 * blotch[:, None]) + np.array([0.84, 0.47, 0.42], F32) * 0.26 * blotch[:, None]
    speck = S.smoothstep(0.55, 0.85, S.vnoise(p, 7.0, seed + 35)) * pal
    col = col * (1 - 0.08 * speck[:, None]) + np.array([0.9, 0.72, 0.64], F32) * 0.08 * speck[:, None]
    # fingertips and the thenar a little redder
    for name in list(A.FINGERS) + ["thumb"]:
        tip = hand.tips[name]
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
    nail_col = np.array([0.88, 0.67, 0.63], F32)
    col = col * (1 - nl) + nail_col * nl
    lu = lunula[:, None] * 0.7
    col = col * (1 - lu) + np.array([0.93, 0.85, 0.8], F32) * lu
    fe = free_edge[:, None] * 0.85
    col = col * (1 - fe) + np.array([0.95, 0.91, 0.84], F32) * fe
    # a soft occlusion between the fingers and in the web of the thumb
    occ = S.occlusion(hand.f_skin, p, n.astype(F32), step=0.25, count=4, strength=0.45)
    col *= (0.82 + 0.18 * occ)[:, None]
    # nails are shinier than skin; creases a little rougher
    rough = (0.62 - 0.25 * nail + 0.08 * np.clip(crease, 0, 1)).astype(F32)
    return H, np.clip(col, 0, 1).astype(F32), rough


def bake_maps(hand: A.Hand, p: np.ndarray, n_geo: np.ndarray, t1: np.ndarray, seed: int = 7, eps: float = 0.012):
    """Albedo, roughness and the detailed normal at skin points p (on the surface) with geometric normals n_geo
    and a tangent t1 (any direction in the surface)."""
    digit = membership(hand, p)
    H, col, rough = detail(hand, p, n_geo, seed, digit)
    t1 = t1 - (t1 * n_geo).sum(1, keepdims=True) * n_geo
    t1 /= np.maximum(np.linalg.norm(t1, axis=1, keepdims=True), 1e-9)
    t2 = np.cross(n_geo, t1)
    dh = []
    for t in (t1, t2):
        hp = detail(hand, p + eps * t, n_geo, seed, digit, colour=False)
        hm = detail(hand, p - eps * t, n_geo, seed, digit, colour=False)
        dh.append((hp - hm) / (2 * eps))
    nh = n_geo - dh[0][:, None] * t1 - dh[1][:, None] * t2
    nh /= np.maximum(np.linalg.norm(nh, axis=1, keepdims=True), 1e-9)
    return col, rough, nh.astype(F32), H, digit
