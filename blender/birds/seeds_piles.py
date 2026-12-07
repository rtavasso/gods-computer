"""Five small piles of bird food for the open palm: public/birds/models/seeds.glb.

    python3 blender/birds/build_hands.py --only=seeds

Each pile is a few hundred real-sized seeds (millimetres across, lying on and in a low mound about 5.5 cm wide
and 1.5 cm high), merged into one mesh with per-vertex colour, under a node named for its food:

  Seeds_millet     small round millet, beige and red
  Seeds_sunflower  pale sunflower hearts, whole and broken
  Seeds_nyjer      tiny black nyjer slivers
  Seeds_mealworm   dried mealworms, curled and tan
  Seeds_golden     the treat: nut pieces, dried berries, white millet and sunflower hearts

Every pile's origin is the centre of its base (it rises along +Y); in the file they stand in a row 8 cm apart
along X so a viewer shows them side by side (reset the translation when you attach one to the hand's `Seeds`
empty). A seeded generator places every seed, so a rebuild gives the same file.
"""

from __future__ import annotations

import math
import os

import bpy
import numpy as np

import hand_pack

F32 = np.float32
RADIUS = 2.75      # cm, the pile's footprint
HEIGHT = 1.5       # cm, the pile's height
SPACING = 8.0      # cm between the piles in the file


# ---------------------------------------------------------------- seed shapes (cm, long axis x, flat axis z)


def lowpoly(rings: list[tuple[float, float, float]], seg: int, half_len: float, rng, jitter: float = 0.0):
    """A closed spindle: two poles on the x axis and `rings` of `seg` vertices between them. Each ring is
    (x as a fraction of half_len, -1..1; radius across y; radius across z)."""
    v = [(-half_len, 0.0, 0.0)]
    for fx, ry, rz in rings:
        for k in range(seg):
            a = 2 * math.pi * (k + 0.5 * (len(v) % 2)) / seg
            v.append((fx * half_len, ry * math.cos(a), rz * math.sin(a)))
    v.append((half_len, 0.0, 0.0))
    v = np.array(v)
    if jitter:
        v += rng.normal(0, jitter, v.shape) * np.array([1, 1, 1])
    t = []
    n = len(rings)
    for k in range(seg):
        t.append((0, 1 + (k + 1) % seg, 1 + k))
    for r in range(n - 1):
        a, b = 1 + r * seg, 1 + (r + 1) * seg
        for k in range(seg):
            k1 = (k + 1) % seg
            t += [(a + k, a + k1, b + k1), (a + k, b + k1, b + k)]
    last = len(v) - 1
    a = 1 + (n - 1) * seg
    for k in range(seg):
        t.append((a + k, a + (k + 1) % seg, last))
    return v, np.array(t)


def millet(rng, white: bool = False):
    r = rng.uniform(0.095, 0.115)
    v, t = lowpoly([(0.0, r * 0.95, r * 0.85)], 4, r * 1.05, rng)
    if white:
        c = np.array([0.86, 0.8, 0.62]) * rng.uniform(0.92, 1.05)
    elif rng.random() < 0.32:
        c = np.array([0.55, 0.22, 0.13]) * rng.uniform(0.85, 1.12)           # red millet
    else:
        c = np.array([0.82, 0.68, 0.42]) * rng.uniform(0.88, 1.08)           # proso, golden beige
    return v, t, c, 0.55


def sunflower_heart(rng, broken: bool | None = None):
    """A hulled sunflower kernel: a flattened teardrop about 9 x 4 x 2.5 mm, or a broken half of one."""
    L = rng.uniform(0.38, 0.48)
    w = rng.uniform(0.17, 0.21)
    th = rng.uniform(0.11, 0.14)
    broken = rng.random() < 0.35 if broken is None else broken
    if broken:
        L *= rng.uniform(0.5, 0.7)
    rings = [(-0.45, w * 0.8, th * 0.88), (0.4, w * 0.9, th)]
    v, t = lowpoly(rings, 4, L, rng, jitter=0.012)
    v[:, 2] += 0.05 * (v[:, 0] / L) ** 2 * L          # a slight curl along the length
    if broken:
        v[v[:, 0] > 0.3 * L, 0] = 0.3 * L + rng.uniform(-0.02, 0.02)
    c = np.array([0.86, 0.8, 0.64]) * rng.uniform(0.9, 1.04) + rng.normal(0, 0.015, 3)
    return v, t, c, 0.6


def nyjer(rng):
    """Nyjer (niger) seed: a slim black sliver about 4.5 x 1.3 mm, paler at one end."""
    L = rng.uniform(0.19, 0.24)
    v, t = lowpoly([(0.1, 0.065, 0.05)], 4, L, rng, jitter=0.004)
    v[:, 1] += 0.06 * (v[:, 0] / L) ** 2 * L * rng.choice([-1, 1])   # gently curved
    c = np.array([0.07, 0.06, 0.055]) * rng.uniform(0.7, 1.4)
    return v, t, c, 0.45


def mealworm(rng):
    """A dried mealworm: a segmented tube about 2.2 cm long and 2.6 mm thick, curled into a C or an S."""
    L = rng.uniform(1.8, 2.5)
    r0 = rng.uniform(0.145, 0.17)
    seg, nring = 5, 11
    curl = rng.uniform(0.6, 2.2) * rng.choice([-1, 1])
    s_curve = rng.random() < 0.3
    # the centre line in the xy plane, flattened a little in z
    s = np.linspace(0, 1, nring)
    ang = curl * (s - 0.5) * (np.sign(s - 0.5) if s_curve else 1.0)
    d = np.stack([np.cos(ang), np.sin(ang)], 1)
    c = np.vstack([[0.0, 0.0], np.cumsum(d[:-1] * (L / (nring - 1)), 0)])
    c -= c.mean(0)
    tng = np.gradient(c, axis=0)
    tng /= np.linalg.norm(tng, axis=1, keepdims=True)
    nrm = np.stack([-tng[:, 1], tng[:, 0]], 1)
    v = []
    for i in range(nring):
        taper = np.clip(min(s[i], 1 - s[i]) / 0.08, 0.25, 1.0) ** 0.5
        bump = 1.0 + 0.09 * math.cos(i * math.pi)          # the segments
        rr = r0 * taper * bump
        for k in range(seg):
            a = 2 * math.pi * (k + 0.5 * (i % 2)) / seg
            v.append((c[i, 0] + nrm[i, 0] * rr * math.cos(a), c[i, 1] + nrm[i, 1] * rr * math.cos(a),
                      rr * 0.85 * math.sin(a)))
    v = [(c[0, 0] - tng[0, 0] * r0 * 0.3, c[0, 1] - tng[0, 1] * r0 * 0.3, 0.0)] + v + \
        [(c[-1, 0] + tng[-1, 0] * r0 * 0.3, c[-1, 1] + tng[-1, 1] * r0 * 0.3, 0.0)]
    v = np.array(v)
    t = []
    for k in range(seg):
        t.append((0, 1 + k, 1 + (k + 1) % seg))
    for i in range(nring - 1):
        a, b = 1 + i * seg, 1 + (i + 1) * seg
        for k in range(seg):
            k1 = (k + 1) % seg
            t += [(a + k, b + k1, a + k1), (a + k, b + k, b + k1)]
    last = len(v) - 1
    a = 1 + (nring - 1) * seg
    for k in range(seg):
        t.append((a + k, last, a + (k + 1) % seg))
    base = np.array([0.68, 0.46, 0.22]) * rng.uniform(0.8, 1.1)
    ring = np.repeat(np.where(np.arange(nring) % 2 == 0, 1.0, 0.8), seg)
    col = np.concatenate([[base * 0.8], base[None, :] * ring[:, None], [base * 0.8]])
    return v, np.array(t), col, 0.42


def nut_piece(rng):
    """A broken piece of peanut or tree nut: an irregular chunk about 5-8 mm, one face flat where it broke."""
    s = rng.uniform(0.22, 0.36)
    v, t = lowpoly([(-0.4, 0.8, 0.65), (0.4, 0.85, 0.7)], 5, 1.0, rng, jitter=0.09)
    v *= s * rng.uniform(0.8, 1.15, 3)
    v[:, 2] = np.maximum(v[:, 2], -0.28 * s)                  # the broken face
    if rng.random() < 0.5:
        c = np.array([0.8, 0.62, 0.38])                       # peanut
    else:
        c = np.array([0.9, 0.8, 0.6])                         # almond / cashew
    return v, t, c * rng.uniform(0.9, 1.05), 0.6


def berry(rng):
    """A dried berry: a wrinkled cranberry or a raisin, 6-9 mm."""
    s = rng.uniform(0.28, 0.42)
    v, t = lowpoly([(-0.4, 0.92, 0.78), (0.4, 0.92, 0.78)], 5, 1.0, rng, jitter=0.11)
    v *= s * np.array([1.0, 0.85, 0.6])
    if rng.random() < 0.55:
        c = np.array([0.5, 0.06, 0.08]) * rng.uniform(0.8, 1.1)      # cranberry
    else:
        c = np.array([0.22, 0.09, 0.08]) * rng.uniform(0.8, 1.2)     # raisin
    return v, t, c, 0.35


# ---------------------------------------------------------------- piles


def mound(r: np.ndarray) -> np.ndarray:
    """A round pile's surface height (cm) at distance r from its centre."""
    x = np.clip(r / RADIUS, 0, 1)
    return HEIGHT * (1 - x ** 2) ** 1.25


EXTENT = RADIUS * 1.15      # the heap texture covers -EXTENT..EXTENT in x and y
_shape = np.zeros(6)


def set_shape(rng) -> None:
    """Every pile is a little lopsided: a wobbly outline and a lumpy top (phases from the pile's seed)."""
    _shape[:] = rng.uniform(0, 2 * math.pi, 6)


def outline(th):
    p = _shape
    return RADIUS * (1 + 0.07 * np.sin(2 * th + p[0]) + 0.045 * np.sin(3 * th + p[1]))


def height(x, y):
    """The pile's surface (cm) above its base at (x, y)."""
    x, y = np.asarray(x, np.float64), np.asarray(y, np.float64)
    th = np.arctan2(y, x)
    rr = np.hypot(x, y) * RADIUS / outline(th)
    p = _shape
    lump = 0.09 * np.sin(1.4 * x + p[2]) * np.sin(1.2 * y + p[3]) + 0.06 * np.sin(2.3 * x - 1.7 * y + p[4])
    return np.maximum(mound(rr) + lump * np.clip(1 - (rr / RADIUS) ** 2, 0, 1), 0.0)


def heap_mesh(rings: int = 7, seg: int = 28):
    """The heap under the loose seeds: the pile's lumpy dome as rings round its centre, down to its outline,
    with planar texture coordinates (u along x, v along y; the texture covers -EXTENT..EXTENT)."""
    v = [(0.0, 0.0, float(height(0.0, 0.0)) - 0.05)]
    for i in range(1, rings + 1):
        f = (i / rings) ** 0.85
        for k in range(seg):
            th = 2 * math.pi * (k + 0.5 * (i % 2)) / seg
            r = float(outline(th)) * f
            x, y = r * math.cos(th), r * math.sin(th)
            v.append((x, y, max(float(height(x, y)) - 0.05, 0.0) if i < rings else 0.0))
    v = np.array(v)
    t = []
    for k in range(seg):
        t.append((0, 1 + k, 1 + (k + 1) % seg))
    for i in range(rings - 1):
        a, b = 1 + i * seg, 1 + (i + 1) * seg
        off = (i + 1) % 2        # the rings are staggered by half a step
        for k in range(seg):
            k1 = (k + 1) % seg
            if off:
                t += [(a + k, b + k, b + k1), (a + k, b + k1, a + k1)]
            else:
                t += [(a + k, b + (k - 1) % seg, b + k), (a + k, b + k, a + k1)]
    t = np.array(t)
    e1, e2 = v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]
    flip = np.cross(e1, e2)[:, 2] < 0
    t[flip] = t[flip][:, [0, 2, 1]]
    uv = (v[:, :2] / EXTENT + 1) * 0.5
    return v, t, uv


# what the heap's texture is painted with: (kind, weight, half length, half width, half height, colours)
SPLATS = {
    "millet": [("grain", 1.0, 0.105, 0.1, 0.09, [((0.82, 0.68, 0.42), 0.68), ((0.55, 0.22, 0.13), 0.32)])],
    "sunflower": [("grain", 0.65, 0.42, 0.19, 0.12, [((0.86, 0.8, 0.64), 0.8), ((0.76, 0.68, 0.52), 0.2)]),
                  ("grain", 0.35, 0.24, 0.18, 0.11, [((0.88, 0.82, 0.66), 1.0)])],
    "nyjer": [("grain", 1.0, 0.22, 0.065, 0.055, [((0.13, 0.11, 0.09), 0.5), ((0.24, 0.2, 0.15), 0.32),
                                                   ((0.42, 0.36, 0.27), 0.18)])],
    "mealworm": [("worm", 1.0, 1.1, 0.16, 0.13, [((0.7, 0.48, 0.24), 0.5), ((0.56, 0.37, 0.17), 0.35),
                                                 ((0.42, 0.26, 0.12), 0.15)])],
    "golden": [("chunk", 0.3, 0.3, 0.24, 0.18, [((0.8, 0.62, 0.38), 0.5), ((0.9, 0.8, 0.6), 0.5)]),
               ("chunk", 0.15, 0.32, 0.27, 0.16, [((0.5, 0.06, 0.08), 0.55), ((0.22, 0.09, 0.08), 0.45)]),
               ("grain", 0.35, 0.105, 0.1, 0.09, [((0.88, 0.82, 0.64), 1.0)]),
               ("grain", 0.2, 0.42, 0.19, 0.12, [((0.86, 0.8, 0.64), 1.0)])],
}


def heap_texture(name: str, rng, size: int = 192, cover: float = 2.6) -> np.ndarray:
    """The heap seen from above, painted as a height field of a few thousand seeds (each a little ellipsoid,
    each mealworm a row of them) lying on the dome, then shaded by its own relief: the seeds' rounded tops lit
    from above, the crevices between them dark. sRGB 0..1, rows from the top (v = 1 at y = +RADIUS)."""
    n = size
    dx = 2 * EXTENT / n
    xs = -EXTENT + (np.arange(n) + 0.5) * dx
    X, Y = np.meshgrid(xs, xs[::-1])
    H = height(X, Y) - 0.3
    C = np.zeros((n, n, 3))
    kinds = SPLATS[name]
    w = np.array([k[1] for k in kinds])
    area = math.pi * RADIUS ** 2
    mean_a = sum(k[1] * math.pi * k[2] * k[3] * (1.3 if k[0] == "worm" else 1) for k in kinds) / w.sum()
    count = int(cover * area / mean_a)
    for _ in range(count):
        kind, _, a, b, c, cols = kinds[rng.choice(len(kinds), p=w / w.sum())]
        sc = rng.uniform(0.85, 1.15)
        a, b, c = a * sc, b * sc, c * sc
        cw = np.array([q[1] for q in cols])
        col = np.array(cols[rng.choice(len(cols), p=cw / cw.sum())][0]) * rng.uniform(0.82, 1.1)
        th = rng.uniform(0, 2 * math.pi)
        r = float(outline(th)) * 1.02 * math.sqrt(rng.random())
        cx, cy = r * math.cos(th), r * math.sin(th)
        phi = rng.uniform(0, math.pi)
        if kind == "worm":
            # a curled row of beads
            curl = rng.uniform(0.6, 2.0) * rng.choice([-1, 1])
            pts = []
            for k in range(17):
                s_ = (k / 16 - 0.5)
                ang = phi + curl * s_
                taper = min(1.0, 0.55 + 4 * min(k, 16 - k) / 16)
                pts.append((cx + 2 * a * s_ * math.cos(ang), cy + 2 * a * s_ * math.sin(ang), b * taper))
            beads = [(px, py, rad, rad, c / b * rad, 0.0) for px, py, rad in pts]
        else:
            beads = [(cx, cy, a, b, c, phi)]
        z0 = float(height(cx, cy)) - 0.3 + rng.uniform(0.0, 0.32) - c * 0.3
        for bx, by, ba, bb, bc, bphi in beads:
            ext = max(ba, bb)
            i0 = int((EXTENT - by - ext) / dx) - 1
            i1 = int((EXTENT - by + ext) / dx) + 2
            j0 = int((bx + EXTENT - ext) / dx) - 1
            j1 = int((bx + EXTENT + ext) / dx) + 2
            i0, j0 = max(i0, 0), max(j0, 0)
            i1, j1 = min(i1, n), min(j1, n)
            if i0 >= i1 or j0 >= j1:
                continue
            lx = X[i0:i1, j0:j1] - bx
            ly = Y[i0:i1, j0:j1] - by
            u = lx * math.cos(bphi) + ly * math.sin(bphi)
            v = -lx * math.sin(bphi) + ly * math.cos(bphi)
            q = 1 - (u / ba) ** 2 - (v / bb) ** 2
            if kind == "chunk":
                q = q - 0.25 * np.abs(np.sin(5 * u / ba + 3 * v / bb + phi * 7))
            m = q > 0
            z = z0 + bc * np.sqrt(np.clip(q, 0, 1))
            hz = H[i0:i1, j0:j1]
            win = m & (z > hz)
            hz[win] = z[win]
            cc = C[i0:i1, j0:j1]
            shade = (0.8 + 0.2 * np.sqrt(np.clip(q, 0, 1)))[..., None]
            cc[win] = (col[None, None, :] * shade)[win]
    # shading from the relief: a soft light from above, and dark crevices
    gy, gx = np.gradient(H, dx)
    nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
    L = np.array([-0.35, 0.45, 1.0])
    L /= np.linalg.norm(L)
    lam = np.clip((-gx * L[0] + gy * L[1] + L[2]) * nz, 0, 1)
    k = 3
    pad = np.pad(H, k, mode="edge")
    blur = sum(pad[k + i:k + i + n, k + j:k + j + n] for i in range(-k, k + 1) for j in range(-k, k + 1)) / (2 * k + 1) ** 2
    ao = np.clip(1 - 4.0 * np.clip(blur - H, 0, None), 0.45, 1.0)
    img = C * (0.72 + 0.28 * lam)[..., None] * ao[..., None]
    # where nothing landed (gaps to the dome), a dark seedy shadow
    empty = C.sum(2) == 0
    base = np.mean([q[0] for kk in kinds for q in kk[5]], axis=0) * 0.35
    img[empty] = base
    return np.clip(img, 0, 1)


def _rot(rng, up: np.ndarray, flat: bool) -> np.ndarray:
    """A random orientation whose flat axis (z) leans toward `up` when the seed lies flat."""
    a = rng.uniform(0, 2 * math.pi)
    Rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
    if flat:
        z = up / np.linalg.norm(up)
        tilt = rng.normal(0, 0.18, 3)
        z = z + tilt - (tilt @ z) * z
        z /= np.linalg.norm(z)
        x = np.cross([0.0, 1.0, 0.0], z) if abs(z[1]) < 0.9 else np.cross([1.0, 0.0, 0.0], z)
        x /= np.linalg.norm(x)
        y = np.cross(z, x)
        return np.stack([x, y, z], 1) @ Rz
    q = rng.normal(size=4)
    q /= np.linalg.norm(q)
    w, x, y, z = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def scatter(rng, makers: list[tuple], n: int, min_gap: float) -> list:
    """Place n seeds on and in the mound: dart throwing over the footprint (denser in the middle), each seed
    sitting on the surface or a little sunk into it, lying flat, with a few tumbled out round the base."""
    parts = []
    placed = []
    weights = np.array([m[1] for m in makers], np.float64)
    weights /= weights.sum()
    tries = 0
    while len(parts) < n and tries < n * 60:
        tries += 1
        mk = makers[rng.choice(len(makers), p=weights)][0]
        a = rng.uniform(0, 2 * math.pi)
        if rng.random() < 0.06:
            r = float(outline(a)) * rng.uniform(0.92, 1.12)        # spilled round the edge
        else:
            r = float(outline(a)) * 0.95 * math.sqrt(rng.random()) ** 1.15
        x, y = r * math.cos(a), r * math.sin(a)
        p = np.array([x, y])
        if placed and np.min(np.linalg.norm(np.array(placed) - p, axis=1)) < min_gap * rng.uniform(0.75, 1.0):
            continue
        placed.append(p)
        v, t, c, sink = mk(rng)
        # the surface's normal there
        h = float(height(x, y))
        gx = (float(height(x + 0.01, y)) - h) / 0.01
        gy = (float(height(x, y + 0.01)) - h) / 0.01
        up = np.array([-gx, -gy, 1.0])
        R = _rot(rng, up, flat=True)
        vv = v @ R.T
        zmin = vv[:, 2].min()
        z = max(h - 0.05, 0.0) - zmin - sink * (vv[:, 2].max() - zmin) * rng.uniform(0.3, 0.9)
        vv = vv + np.array([x, y, z])
        vv[:, 2] = np.maximum(vv[:, 2], 0.0)
        parts.append((vv, t, c))
    return parts


def merge(parts: list) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    V, T, C = [], [], []
    off = 0
    for v, t, c in parts:
        V.append(v)
        T.append(t + off)
        c = np.asarray(c, np.float64)
        C.append(c if c.ndim == 2 else np.repeat(c[None, :], len(v), 0))
        off += len(v)
    V, T, C = np.concatenate(V), np.concatenate(T), np.concatenate(C)
    # a little occlusion: darker low in the pile and under its top layer
    ao = 0.55 + 0.45 * np.clip(V[:, 2] / HEIGHT + 0.25, 0, 1) ** 0.6
    C = C * ao[:, None]
    return V, T, np.clip(C, 0, 1)


PILES = {
    # name: (loose seeds on top with weights, how many, their spacing, roughness)
    "millet": ([(millet, 1.0)], 90, 0.26, 0.55),
    "sunflower": ([(sunflower_heart, 1.0)], 50, 0.5, 0.6),
    "nyjer": ([(nyjer, 1.0)], 80, 0.24, 0.45),
    "mealworm": ([(mealworm, 1.0)], 18, 0.8, 0.4),
    "golden": ([(nut_piece, 0.33), (berry, 0.2), (lambda r: millet(r, white=True), 0.3), (sunflower_heart, 0.17)],
               60, 0.36, 0.5),
}


def pile(name: str, seed: int):
    """(the heap: vertices, triangles, uv, texture), (the loose seeds: vertices, triangles, colours), roughness"""
    makers, n, gap, rough = PILES[name]
    rng = np.random.default_rng(seed)
    set_shape(rng)
    hv, ht, huv = heap_mesh()
    tex = heap_texture(name, rng, 256 if name == "nyjer" else 192)
    loose = scatter(rng, makers, n, gap)
    return (hv, ht, huv, tex), merge(loose), rough


# ---------------------------------------------------------------- Blender and export


def material(name: str, rough: float, texture: str | None = None) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes.get("Principled BSDF")
    b.inputs["Roughness"].default_value = rough
    if texture:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(texture)
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    else:
        a = nt.nodes.new("ShaderNodeVertexColor")
        a.layer_name = "Col"
        nt.links.new(a.outputs["Color"], b.inputs["Base Color"])
    return m


def to_object(name: str, heap, loose, rough: float, x: float, tmp: str):
    """One mesh, two primitives: the textured heap and the vertex-coloured loose seeds."""
    from PIL import Image
    hv, ht, huv, tex = heap
    V, T, C = loose
    path = os.path.join(tmp, f"{name}.webp")
    Image.fromarray((tex * 255 + 0.5).astype(np.uint8)).save(path, "WEBP", quality=78, method=6)
    nh = len(hv)
    allv = np.concatenate([hv, V]) * 0.01
    allt = np.concatenate([ht, T + nh])
    me = bpy.data.meshes.new(name)
    me.from_pydata(allv.tolist(), [], allt.tolist())
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.polygons.foreach_set("material_index", np.r_[np.zeros(len(ht), np.int32), np.ones(len(T), np.int32)])
    uv = np.concatenate([huv, np.zeros((len(V), 2))])
    lay = me.uv_layers.new(name="UVMap")
    lay.data.foreach_set("uv", uv[allt].reshape(-1).astype(F32))
    attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    cc = np.concatenate([np.ones((nh, 3)), C])
    lin = np.where(cc <= 0.04045, cc / 12.92, ((cc + 0.055) / 1.055) ** 2.4)
    rgba = np.concatenate([lin, np.ones((len(cc), 1))], 1).astype(F32)
    attr.data.foreach_set("color", rgba.ravel())
    me.color_attributes.active_color = attr
    me.materials.append(material(name.lower() + "_heap", 0.85, path))
    me.materials.append(material(name.lower(), rough))
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    ob.location = (x, 0, 0)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def build(out_path: str) -> dict:
    import tempfile
    tmp = tempfile.mkdtemp(prefix="seeds-")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    stats = {}
    names = list(PILES)
    for i, name in enumerate(names):
        heap, loose, rough = pile(name, 101 + i)
        to_object(f"Seeds_{name}", heap, loose, rough, (i - 2) * SPACING * 0.01, tmp)
        stats[name] = (len(heap[0]) + len(loose[0]), len(heap[1]) + len(loose[1]))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path, export_format="GLB", export_yup=True, export_apply=False, export_texcoords=True,
        export_normals=True, export_tangents=False, export_materials="EXPORT", export_vertex_color="MATERIAL",
        export_image_format="AUTO", export_cameras=False, export_lights=False, export_animations=False,
        export_skins=False, export_extras=False)
    before, after = hand_pack.pack(out_path)
    stats["bytes"] = after
    return stats
