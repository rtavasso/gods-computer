"""A chunky knit sweater sleeve: a 2x2 rib cuff that hugs the wrist, then the looser body of the sleeve
bunched over it. Built as a tube of rings round the forearm's axis (centimetres, in the hand's frame), with
the ribs in the geometry (so the cuff's edge shows them in silhouette) and the stitches in small tiling
textures (albedo and normal, made here from a stitch-by-stitch height field).

Knit references: a 2x2 rib is two raised knit columns (each a chain of V-shaped stitches) then two sunken
purl columns (rows of little horizontal bumps); a chunky yarn makes columns about 5-6 mm wide and rows
about 4-5 mm tall.
"""

from __future__ import annotations

import math

import numpy as np

import hand_sdf as S

F32 = np.float32

RIB_REPEAT = 2.2       # cm round the cuff for one knit-knit-purl-purl repeat
ROW = 0.46             # cm per row of stitches
ROWS_PER_TILE = 4


def colour_srgb() -> tuple[float, float, float]:
    """A warm, muted rust (sRGB)."""
    return (0.56, 0.31, 0.22)


def tube(o, fd, xdir, zdir, section, s0: float, s_cuff_end: float, s1: float, seed: int = 3, per: int = 8):
    """The sleeve's surfaces. `section(s)` gives the skin's semi-axes (rx, rz) at distance s along fd from o.
    Returns vertices (cm), quads, per-corner UVs (u round in rib repeats, v along in tile heights) and a
    material index per quad (0 = rib cuff, 1 = body)."""
    o, fd = np.asarray(o, np.float64), np.asarray(fd, np.float64)
    fd = fd / np.linalg.norm(fd)
    zdir = np.asarray(zdir, np.float64)
    zdir = zdir - (zdir @ fd) * fd
    zdir /= np.linalg.norm(zdir)
    xdir = np.cross(fd, zdir) if np.cross(fd, zdir) @ np.asarray(xdir) > 0 else -np.cross(fd, zdir)
    rx0, rz0 = section(s0)
    perim = math.pi * (3 * (rx0 + rz0) - math.sqrt((3 * rx0 + rz0) * (rx0 + 3 * rz0)))
    repeats = max(6, int(round((perim + 2 * math.pi * 0.7) / RIB_REPEAT)))
    NU = repeats * per
    th = np.arange(NU) * 2 * math.pi / NU

    def rib(theta):
        """Raised knit columns (1) and sunken purl columns (0) round the cuff, softened."""
        ph = (theta / (2 * math.pi) * repeats) % 1.0
        # knit columns over the first half of each repeat
        return 0.5 + 0.5 * np.cos(2 * math.pi * (ph - 0.25)) ** 1 * 1.0

    rings = []        # (s, inner/outer, thickness offset, rib amount, mat, v)
    # the rolled lip at the cuff's edge: from inside, round the front, to outside
    lip = [(-0.38, 0.45, 0.0), (-0.2, 0.15, 0.0), (-0.05, 0.03, 0.4), (0.0, 0.0, 0.7), (0.0, -0.03, 1.0)]
    # (offset along s from s0, radial position as a fraction of the knit's thickness from the outer face
    #  inward (1 = inner face), how much rib shows)
    T = 0.55          # knit thickness (cm)
    clear = 0.1
    verts, uvs_v = [], []
    ring_info = []
    # inner surface (visible just inside the opening), then the lip, then the outer surface back to s1
    inner_s = [s0 + 1.6, s0 + 0.8, s0 + 0.35]
    for s in inner_s:
        ring_info.append((s, 1.0, 0.25, 0))
    for ds, _, _ in lip[:0]:
        pass
    ring_info += [(s0 + 0.14, 0.92, 0.5, 0), (s0 + 0.02, 0.62, 0.75, 0), (s0, 0.3, 0.9, 0), (s0 + 0.04, 0.05, 1.0, 0)]
    # the cuff: rings denser near the edge
    cs = [0.25, 0.6, 1.1, 1.8, 2.6, 3.5, 4.4, 5.2]
    for c in cs:
        s = s0 + c * (s_cuff_end - s0) / 5.2
        ring_info.append((s, 0.0, 1.0, 0))
    # the body bunched over the end of the cuff, then the sleeve on up the arm
    span = s1 - s_cuff_end
    for c in (0.12, 0.35, 0.65, 1.0):
        ring_info.append((s_cuff_end + c * 1.6, 0.0, -1.0, 1))
    for c in (0.18, 0.36, 0.56, 0.78, 1.0):
        ring_info.append((s_cuff_end + 1.6 + c * (span - 1.6), 0.0, -1.0, 1))

    rng = np.random.default_rng(seed)
    fold_ph = rng.uniform(0, 2 * math.pi, 4)
    V = []
    UV = []
    MAT = []
    for ri, (s, depth, ribamt, mat) in enumerate(ring_info):
        rx, rz = section(min(max(s, 0.0), 30.0))
        if mat == 0:
            base_in = np.array([rx + clear, rz + clear])
            outer_extra = T
            r_amt = ribamt * 0.16
        else:
            # the body: looser, and fuller where it bunches over the cuff
            sb = s - s_cuff_end
            puff = 0.55 + 0.35 * math.exp(-((sb - 0.8) / 1.0) ** 2)
            base_in = np.array([rx + clear + puff, rz + clear + puff * 0.8])
            outer_extra = T * 0.85
            r_amt = 0.0
        # radial offset round the ring
        rb = rib(th) - 0.5
        fold = np.zeros_like(th)
        if mat == 1:
            for k, (n_, a) in enumerate(((3, 0.22), (5, 0.12), (2, 0.18), (7, 0.06))):
                fold += a * np.sin(n_ * th + fold_ph[k] + 0.35 * s)
            fold *= min(1.0, (s - s_cuff_end) / 1.2)
        t_out = outer_extra * (1 - depth)
        ex = base_in[0] + t_out + r_amt * rb * (1 - depth) + fold
        ez = base_in[1] + t_out + r_amt * rb * (1 - depth) + fold
        c = o + fd * s
        P = c[None, :] + np.cos(th)[:, None] * ex[:, None] * xdir[None, :] + np.sin(th)[:, None] * ez[:, None] * zdir[None, :]
        V.append(P)
        UV.append(s / (ROW * ROWS_PER_TILE))
        MAT.append(mat)
    V = np.array(V)                                    # (R, NU, 3)
    R = len(V)
    verts = V.reshape(-1, 3)
    # duplicate the seam column so u can run 0..repeats without wrapping
    seam = V[:, :1, :]
    verts = np.concatenate([V, seam], axis=1).reshape(-1, 3)
    NU1 = NU + 1
    quads, cuv, qmat = [], [], []
    for r in range(R - 1):
        for i in range(NU):
            a, b = r * NU1 + i, r * NU1 + i + 1
            c_, d = (r + 1) * NU1 + i + 1, (r + 1) * NU1 + i
            # orientation: outward normals (the ring order runs inner surface -> lip -> outer surface)
            quads.append((a, d, c_, b))
            u0, u1 = i / per, (i + 1) / per
            v0, v1 = UV[r], UV[r + 1]
            cuv.append(((u0, v0), (u0, v1), (u1, v1), (u1, v0)))
            qmat.append(MAT[r + 1] if MAT[r] != MAT[r + 1] else MAT[r])
    quads = np.array(quads)
    # outward on the outside: check one quad of the last ring against the radial direction
    r = R - 2
    q = quads[r * NU]
    nq = np.cross(verts[q[1]] - verts[q[0]], verts[q[3]] - verts[q[0]])
    radial = verts[q[0]] - (o + fd * ((verts[q[0]] - o) @ fd))
    if nq @ radial < 0:
        quads = quads[:, ::-1]
        cuv = [tuple(reversed(c)) for c in cuv]
    return verts.astype(F32), quads, np.array(cuv, F32), np.array(qmat), repeats


# ---------------------------------------------------------------- textures


def _ellipse_bump(X, Y, cx, cy, ax, ay, ang):
    c, s = math.cos(ang), math.sin(ang)
    dx, dy = X - cx, Y - cy
    u = (dx * c + dy * s) / ax
    v = (-dx * s + dy * c) / ay
    r2 = u * u + v * v
    return np.sqrt(np.clip(1 - r2, 0, 1))


def knit_tiles(size: int = 256, seed: int = 5):
    """Two tiling height fields: the 2x2 rib (one repeat wide, ROWS_PER_TILE rows tall) and stockinette
    (four columns wide). Returns (height_rib, height_stock), each (size, size) in 0..1, rows top first."""
    out = []
    for kind in ("rib", "stock"):
        cols = 4
        W = 1.0 / cols
        Hh = 1.0 / ROWS_PER_TILE
        yy, xx = np.mgrid[0:size, 0:size]
        X = (xx + 0.5) / size
        Y = 1.0 - (yy + 0.5) / size            # v up
        h = np.zeros((size, size))
        for ci in range(cols):
            knit = kind == "stock" or ci < 2
            for ri in range(-1, ROWS_PER_TILE + 1):
                for wrap in (-1, 0, 1):
                    x0 = ci * W + wrap
                    y0 = ri * Hh
                    if knit:
                        # a V: two legs leaning in, meeting at the bottom
                        for side in (-1, 1):
                            b = _ellipse_bump(X, Y, x0 + W * (0.5 + side * 0.22), y0 + Hh * 0.55,
                                              W * 0.25, Hh * 0.68, side * math.radians(-28))
                            h = np.maximum(h, 0.85 * b)
                    else:
                        # purl: horizontal bumps, staggered
                        off = 0.5 * Hh if (ri % 2) else 0.0
                        b = _ellipse_bump(X, Y, x0 + W * 0.5, y0 + Hh * 0.5 + off * 0, W * 0.46, Hh * 0.34, 0)
                        h = np.maximum(h, 0.55 * b)
        # fibres: fine streaks along the yarn and a little fuzz
        rng = np.random.default_rng(seed)
        fib = np.zeros_like(h)
        for _ in range(3):
            ph = rng.uniform(0, 2 * math.pi)
            fib += np.sin((X * 60 + Y * 35) * 2 * math.pi / 1.0 * 0.15 + ph)
        noise = rng.normal(0, 1, (size // 4, size // 4))
        noise = np.kron(noise, np.ones((4, 4)))
        noise = (noise + np.roll(noise, 2, 0) + np.roll(noise, 2, 1)) / 3
        h = h * (1 + 0.04 * fib / 3) + 0.03 * noise * (h > 0.05)
        if kind == "rib":
            # the purl columns sit lower
            h = np.where(X % 1.0 >= 0.5, h * 0.7, h)
        out.append(np.clip(h, 0, 1))
    return out


def tile_maps(h: np.ndarray, colour, strength: float = 6.0, seed: int = 9):
    """Albedo (sRGB) and tangent-space normal (0..1) for a tiling height field (x = u right, rows top first)."""
    size = h.shape[0]
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy_up = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * 0.5 * strength     # rows go down; v goes up
    n = np.stack([-dx, -dy_up, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    nrm = n * 0.5 + 0.5
    rng = np.random.default_rng(seed)
    c = np.array(colour)[None, None, :]
    heather = rng.normal(0, 1, (size, size, 1))
    heather = (heather + np.roll(heather, 1, 1) + np.roll(heather, 1, 0)) / 3
    shade = 0.55 + 0.45 * np.clip(h, 0, 1)[..., None]
    alb = c * shade * (1 + 0.07 * heather) + np.array([0.06, 0.04, 0.03]) * (heather > 1.3)
    return np.clip(alb, 0, 1).astype(F32), nrm.astype(F32)
