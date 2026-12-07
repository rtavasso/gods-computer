"""Signed distance fields in numpy, and a mesher for them (the hands' own copy).

Copied from blender/sdf.py (God's body) so the birds assets don't depend on a
file another session owns, with a few additions for hands: elliptical round
cones (wrists, forearms), extruded polygons (the palm's outline), a bend warp
(the cupped palm) and a sparse sampler (fine grids only near the surface).

A field is a function from an (N, 3) float32 array of points to N signed
distances (negative inside). `mesh()` samples a field on a grid, extracts the
surface with naive surface nets (one vertex per surface cell, one quad per
crossed grid edge), then pulls each vertex onto the true surface with a few
Newton steps. The same field always gives the same mesh.
"""

from __future__ import annotations

import math
from typing import Callable

import numpy as np

Field = Callable[[np.ndarray], np.ndarray]
F32 = np.float32


def _v(x) -> np.ndarray:
    return np.asarray(x, dtype=F32)


def rx(a: float) -> np.ndarray:
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float64)


def ry(a: float) -> np.ndarray:
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)


def rz(a: float) -> np.ndarray:
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float64)


def basis(y, z_hint) -> np.ndarray:
    """A rotation whose columns are (x, y, z): y along `y`, z as close to `z_hint` as it can be."""
    y = np.asarray(y, dtype=np.float64)
    y = y / np.linalg.norm(y)
    z = np.asarray(z_hint, dtype=np.float64)
    z = z - (z @ y) * y
    z = z / np.linalg.norm(z)
    x = np.cross(y, z)
    return np.stack([x, y, z], axis=1)


def _local(p: np.ndarray, c: np.ndarray, M: np.ndarray | None) -> np.ndarray:
    q = p - c
    return q if M is None else q @ M.astype(F32)


# ---------------------------------------------------------------- primitives


def sphere(c, r: float) -> Field:
    c = _v(c)
    return lambda p: np.linalg.norm(p - c, axis=-1) - r


def ellipsoid(c, r, M: np.ndarray | None = None) -> Field:
    """An ellipsoid with semi-axes r (in its own frame M, columns = local axes). iq's bound: exact on the surface."""
    c, r = _v(c), _v(r)
    r2 = r * r

    def f(p):
        q = _local(p, c, M)
        k0 = np.linalg.norm(q / r, axis=-1)
        k1 = np.linalg.norm(q / r2, axis=-1)
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)

    return f


def cone(a, b, ra: float, rb: float) -> Field:
    """A round cone: a capsule from a (radius ra) to b (radius rb). iq's exact distance."""
    a, b = _v(a), _v(b)
    ba = b - a
    l2 = float(ba @ ba)
    rr = ra - rb
    a2 = l2 - rr * rr
    il2 = 1.0 / l2

    def f(p):
        pa = p - a
        y = pa @ ba
        z = y - l2
        xv = pa * l2 - y[:, None] * ba
        x2 = (xv * xv).sum(-1)
        y2 = y * y * l2
        z2 = z * z * l2
        k = math.copysign(1.0, rr) * rr * rr * x2
        d1 = np.sqrt(x2 + z2) * il2 - rb
        d2 = np.sqrt(x2 + y2) * il2 - ra
        d3 = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - ra
        return np.where(np.sign(z) * a2 * z2 > k, d1, np.where(np.sign(y) * a2 * y2 < k, d2, d3)).astype(F32)

    return f


def econe(a, b, ra, rb, zdir) -> Field:
    """A round cone with an elliptical section: semi-axes ra = (rx, rz) at a, rb at b; the section's z
    axis is `zdir` (made perpendicular to a->b). Approximate distance (exact for a circle)."""
    a, b = np.asarray(a, np.float64), np.asarray(b, np.float64)
    M = basis(b - a, zdir)
    L = float(np.linalg.norm(b - a))
    ra, rb = np.asarray(ra, np.float64), np.asarray(rb, np.float64)

    def f(p):
        q = (p - a.astype(F32)) @ M.astype(F32)
        t = np.clip(q[:, 1] / L, 0.0, 1.0)
        rxv = ra[0] + (rb[0] - ra[0]) * t
        rzv = ra[1] + (rb[1] - ra[1]) * t
        e = np.sqrt((q[:, 0] / rxv) ** 2 + (q[:, 2] / rzv) ** 2)
        rm = np.minimum(rxv, rzv)
        side = (e - 1.0) * rm
        # caps: rounded ends of radius about the smaller semi-axis
        over = np.maximum(-q[:, 1], 0) + np.maximum(q[:, 1] - L, 0)
        inside_d = np.maximum(side, -rm)
        return np.where(over > 0, np.sqrt(np.maximum(side + rm, 0) ** 2 + over ** 2) - rm, inside_d).astype(F32)

    return f


def eloft(a, b, stations, zdir) -> Field:
    """A straight limb from a to b with an elliptical section that changes along it: `stations` is a list of
    (s, rx, rz) with s from 0 (at a) to 1 (at b), sections interpolated linearly between them, so a
    tapering limb is one primitive with no bulge where two would have been blended. Rounded ends."""
    a, b = np.asarray(a, np.float64), np.asarray(b, np.float64)
    M = basis(b - a, zdir).astype(F32)
    L = float(np.linalg.norm(b - a))
    st = np.asarray(stations, np.float64)
    ss, sx, sz = st[:, 0], st[:, 1], st[:, 2]
    a32 = a.astype(F32)

    def f(p):
        q = (p - a32) @ M
        t = np.clip(q[:, 1] / L, 0.0, 1.0)
        rxv = np.interp(t, ss, sx).astype(F32)
        rzv = np.interp(t, ss, sz).astype(F32)
        e = np.sqrt((q[:, 0] / rxv) ** 2 + (q[:, 2] / rzv) ** 2)
        rm = np.minimum(rxv, rzv)
        side = (e - 1.0) * rm
        over = np.maximum(-q[:, 1], 0) + np.maximum(q[:, 1] - L, 0)
        return np.where(over > 0, np.sqrt(np.maximum(side + rm, 0) ** 2 + over ** 2) - rm,
                        np.maximum(side, -rm)).astype(F32)

    return f


def chain(points, radii, k: float = 0.0) -> Field:
    parts = [cone(points[i], points[i + 1], radii[i], radii[i + 1]) for i in range(len(points) - 1)]
    return union(k, *parts)


def box(c, half, r: float = 0.0, M: np.ndarray | None = None) -> Field:
    c, h = _v(c), _v(half) - r

    def f(p):
        q = np.abs(_local(p, c, M)) - h
        return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r

    return f


def polygon2d(pts) -> Callable[[np.ndarray, np.ndarray], np.ndarray]:
    """iq's signed distance to a closed polygon (any shape) in the plane: negative inside."""
    P = np.asarray(pts, np.float64)
    n = len(P)

    def f(x, y):
        x = x.astype(np.float64)
        y = y.astype(np.float64)
        d = (x - P[0, 0]) ** 2 + (y - P[0, 1]) ** 2
        s = np.ones_like(x)
        for i in range(n):
            j = i - 1
            ex, ey = P[j, 0] - P[i, 0], P[j, 1] - P[i, 1]
            wx, wy = x - P[i, 0], y - P[i, 1]
            t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
            bx, by = wx - ex * t, wy - ey * t
            d = np.minimum(d, bx * bx + by * by)
            c1 = y >= P[i, 1]
            c2 = y < P[j, 1]
            c3 = ex * wy > ey * wx
            flip = (c1 & c2 & c3) | (~c1 & ~c2 & ~c3)
            s = np.where(flip, -s, s)
        return s * np.sqrt(d)

    return f


def prism(pts, z0: float, z1: float, r: float) -> Field:
    """A polygon (in local x, y) extruded from z0 to z1, every edge rounded by r. In the caller's frame."""
    poly = polygon2d(pts)
    zc, hz = 0.5 * (z0 + z1), 0.5 * (z1 - z0)

    def f(p):
        d2 = poly(p[:, 0], p[:, 1]) + r
        dz = np.abs(p[:, 2] - zc) - hz + r
        w0, w1 = np.maximum(d2, 0), np.maximum(dz, 0)
        return (np.sqrt(w0 * w0 + w1 * w1) + np.minimum(np.maximum(d2, dz), 0) - r).astype(F32)

    return f


def torus(c, R: float, r: float, M: np.ndarray | None = None) -> Field:
    c = _v(c)

    def f(p):
        q = _local(p, c, M)
        a = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2) - R
        return np.sqrt(a * a + q[:, 2] ** 2) - r

    return f


def plane(n, d: float) -> Field:
    n = _v(n)
    n = n / np.linalg.norm(n)
    return lambda p: p @ n - d


# ---------------------------------------------------------------- combining


def smin(a: np.ndarray, b: np.ndarray, k: float) -> np.ndarray:
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a: np.ndarray, b: np.ndarray, k: float) -> np.ndarray:
    return -smin(-a, -b, k)


def union(k: float, *fs: Field) -> Field:
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            d = smin(d, g(p), k)
        return d

    return f


def cut(base: Field, k: float, *holes: Field) -> Field:
    def f(p):
        d = base(p)
        for g in holes:
            d = smax(d, -g(p), k)
        return d

    return f


def inter(k: float, *fs: Field) -> Field:
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            d = smax(d, g(p), k)
        return d

    return f


def framed(f: Field, origin, M) -> Field:
    """f built in a local frame (columns of M are its axes in the caller's frame, origin its origin)."""
    o = _v(origin)
    Mt = np.asarray(M, np.float64).astype(F32)
    return lambda p: f((p - o) @ Mt)


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the cupped palm


class Bend:
    """Bend flat space round an axis parallel to y through (x0, ., R): the plane z = 0 becomes a trough
    that rises toward +z on both sides (a cupped palm). Lengths along x are kept on z = 0."""

    def __init__(self, x0: float, R: float) -> None:
        self.x0, self.R = x0, R

    def fwd(self, q) -> np.ndarray:
        q = np.atleast_2d(np.asarray(q, np.float64))
        th = (q[:, 0] - self.x0) / self.R
        rho = self.R - q[:, 2]
        out = np.stack([self.x0 + rho * np.sin(th), q[:, 1], self.R - rho * np.cos(th)], axis=1)
        return out

    def inv(self, p: np.ndarray) -> np.ndarray:
        dx = p[:, 0] - self.x0
        dz = self.R - p[:, 2]
        th = np.arctan2(dx, dz)
        rho = np.sqrt(dx * dx + dz * dz)
        return np.stack([self.x0 + self.R * th, p[:, 1], self.R - rho], axis=1).astype(F32)

    def frame(self, x: float) -> np.ndarray:
        """The rotation the bend applies at flat x (the local frame of the palm there)."""
        return ry(-(x - self.x0) / self.R)

    def wrap(self, f: Field) -> Field:
        return lambda p: f(self.inv(p))


# ---------------------------------------------------------------- noise


def vnoise(p: np.ndarray, scale: float, seed: int = 0) -> np.ndarray:
    """Smooth value noise in -1..1 at `scale` cells per metre (deterministic)."""
    q = p.astype(np.float64) * scale + seed * 17.13
    i = np.floor(q)
    t = q - i
    t = t * t * (3 - 2 * t)
    i = i.astype(np.int64)

    def h(dx, dy, dz):
        x = (i[:, 0] + dx) * 73856093 ^ (i[:, 1] + dy) * 19349663 ^ (i[:, 2] + dz) * 83492791 ^ (seed * 2654435761)
        x = (x ^ (x >> 13)) * 1274126177
        x = x ^ (x >> 16)
        return ((x & 0xFFFF).astype(F32) / 32767.5) - 1.0

    out = np.zeros(len(p), dtype=F32)
    for dx in (0, 1):
        wx = t[:, 0] if dx else 1 - t[:, 0]
        for dy in (0, 1):
            wy = t[:, 1] if dy else 1 - t[:, 1]
            for dz in (0, 1):
                wz = t[:, 2] if dz else 1 - t[:, 2]
                out += (wx * wy * wz).astype(F32) * h(dx, dy, dz)
    return out


def fbm(p: np.ndarray, scale: float, octaves: int = 4, seed: int = 0) -> np.ndarray:
    out = np.zeros(len(p), dtype=F32)
    a, s, tot = 1.0, scale, 0.0
    for o in range(octaves):
        out += a * vnoise(p, s, seed + o * 7)
        tot += a
        a *= 0.5
        s *= 2.03
    return out / tot


# ---------------------------------------------------------------- meshing


def sample_sparse(f: Field, lo, hi, h: float, coarse: int = 6) -> tuple[np.ndarray, np.ndarray]:
    """The field on a fine grid (step h) from lo to hi, evaluated only in blocks of `coarse` cells that the
    coarse field says may hold surface; elsewhere a far value of the right sign."""
    lo = np.asarray(lo, np.float64)
    hi = np.asarray(hi, np.float64)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    nb = (n + coarse - 1) // coarse
    n = nb * coarse + 1
    H = h * coarse
    # coarse samples at block corners
    xs = [lo[a] + H * np.arange(nb[a] + 1) for a in range(3)]
    G = np.stack(np.meshgrid(*xs, indexing="ij"), axis=-1).reshape(-1, 3).astype(F32)
    C = f(G).reshape(nb[0] + 1, nb[1] + 1, nb[2] + 1)
    reach = H * math.sqrt(3) * 1.05
    near = np.abs(C) < reach
    blk = np.zeros(tuple(nb), bool)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                blk |= near[a:a + nb[0], b:b + nb[1], c:c + nb[2]]
    # a block wholly inside or outside takes the sign of its corners
    V = np.empty(tuple(n), dtype=F32)
    sgn = np.sign(C)
    # fill from nearest coarse corner (cheap): upsample by repetition
    up = np.repeat(np.repeat(np.repeat(sgn, coarse, 0), coarse, 1), coarse, 2)[:n[0], :n[1], :n[2]]
    V[:] = up * (2 * H)
    BI, BJ, BK = np.nonzero(blk)
    o = np.arange(coarse + 1)
    lo32 = lo.astype(np.float64)
    batch = 64
    for s in range(0, len(BI), batch):
        bi, bj, bk = BI[s:s + batch], BJ[s:s + batch], BK[s:s + batch]
        I = (bi[:, None, None, None] * coarse + o[None, :, None, None])
        J = (bj[:, None, None, None] * coarse + o[None, None, :, None])
        K = (bk[:, None, None, None] * coarse + o[None, None, None, :])
        I, J, K = np.broadcast_arrays(I, J, K)
        I, J, K = I.ravel(), J.ravel(), K.ravel()
        P = np.stack([lo32[0] + h * I, lo32[1] + h * J, lo32[2] + h * K], axis=1).astype(F32)
        V[I, J, K] = f(P)
    return V, lo.astype(F32)


_EDGES = [((0, 0, 0), (1, 0, 0)), ((0, 1, 0), (1, 1, 0)), ((0, 0, 1), (1, 0, 1)), ((0, 1, 1), (1, 1, 1)),
          ((0, 0, 0), (0, 1, 0)), ((1, 0, 0), (1, 1, 0)), ((0, 0, 1), (0, 1, 1)), ((1, 0, 1), (1, 1, 1)),
          ((0, 0, 0), (0, 0, 1)), ((1, 0, 0), (1, 0, 1)), ((0, 1, 0), (0, 1, 1)), ((1, 1, 0), (1, 1, 1))]


def surface_nets(V: np.ndarray, lo: np.ndarray, h: float) -> tuple[np.ndarray, np.ndarray]:
    """Vertices (M, 3) and quads (Q, 4) of the zero surface of a sampled field, wound outward."""
    s = V < 0
    nx, ny, nz = V.shape
    corners = [s[a:nx - 1 + a, b:ny - 1 + b, c:nz - 1 + c] for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    any_in = np.logical_or.reduce(corners)
    all_in = np.logical_and.reduce(corners)
    active = any_in & ~all_in
    I, J, K = np.nonzero(active)
    idx = np.full(active.shape, -1, dtype=np.int64)
    idx[I, J, K] = np.arange(len(I))
    acc = np.zeros((len(I), 3), dtype=np.float64)
    cnt = np.zeros(len(I), dtype=np.float64)
    for o0, o1 in _EDGES:
        v0 = V[I + o0[0], J + o0[1], K + o0[2]].astype(np.float64)
        v1 = V[I + o1[0], J + o1[1], K + o1[2]].astype(np.float64)
        x = (v0 < 0) != (v1 < 0)
        t = np.where(x, v0 / np.where(x, v0 - v1, 1.0), 0.0)
        for a in range(3):
            acc[:, a] += np.where(x, o0[a] + t * (o1[a] - o0[a]), 0.0)
        cnt += x
    pos = np.stack([I, J, K], axis=1) + acc / np.maximum(cnt, 1)[:, None]
    verts = lo[None, :] + pos * h
    quads = []
    e = s[:-1, 1:-1, 1:-1] != s[1:, 1:-1, 1:-1]
    i, j, k = np.nonzero(e)
    j, k = j + 1, k + 1
    q = np.stack([idx[i, j - 1, k - 1], idx[i, j, k - 1], idx[i, j, k], idx[i, j - 1, k]], axis=1)
    flip = ~s[i, j, k]
    q[flip] = q[flip][:, ::-1]
    quads.append(q)
    e = s[1:-1, :-1, 1:-1] != s[1:-1, 1:, 1:-1]
    i, j, k = np.nonzero(e)
    i, k = i + 1, k + 1
    q = np.stack([idx[i - 1, j, k - 1], idx[i - 1, j, k], idx[i, j, k], idx[i, j, k - 1]], axis=1)
    flip = ~s[i, j, k]
    q[flip] = q[flip][:, ::-1]
    quads.append(q)
    e = s[1:-1, 1:-1, :-1] != s[1:-1, 1:-1, 1:]
    i, j, k = np.nonzero(e)
    i, j = i + 1, j + 1
    q = np.stack([idx[i - 1, j - 1, k], idx[i, j - 1, k], idx[i, j, k], idx[i - 1, j, k]], axis=1)
    flip = ~s[i, j, k]
    q[flip] = q[flip][:, ::-1]
    quads.append(q)
    Q = np.concatenate(quads, axis=0)
    return verts.astype(F32), Q


def gradient(f: Field, p: np.ndarray, eps: float) -> np.ndarray:
    g = np.empty_like(p)
    for a in range(3):
        d = np.zeros(3, dtype=F32)
        d[a] = eps
        g[:, a] = (f(p + d) - f(p - d)) / (2 * eps)
    return g


def normals(f: Field, p: np.ndarray, eps: float) -> np.ndarray:
    g = gradient(f, p, eps)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def project(f: Field, p: np.ndarray, h: float, steps: int = 3) -> np.ndarray:
    p = p.copy()
    for _ in range(steps):
        d = f(p)
        g = gradient(f, p, h * 0.5)
        g2 = np.maximum((g * g).sum(-1), 1e-6)
        mv = -(d / g2)[:, None] * g
        ln = np.linalg.norm(mv, axis=-1)
        mv *= (np.minimum(ln, h) / np.maximum(ln, 1e-12))[:, None]
        p += mv
    return p


def mesh(f: Field, lo, hi, h: float, sparse: bool = True) -> tuple[np.ndarray, np.ndarray]:
    V, origin = sample_sparse(f, lo, hi, h)
    verts, quads = surface_nets(V, origin, h)
    # drop vertices no quad uses (the far fill can leave stray sign flips at block edges: none expected)
    used = np.unique(quads)
    remap = np.full(len(verts), -1, np.int64)
    remap[used] = np.arange(len(used))
    verts = verts[used]
    quads = remap[quads]
    verts = project(f, verts, h)
    return verts, quads


def occlusion(f: Field, p: np.ndarray, n: np.ndarray, step: float = 0.006, count: int = 5,
              strength: float = 1.0) -> np.ndarray:
    """Ambient occlusion from the field: how much nearer than expected the surface is along the normal (1 = open)."""
    occ = np.zeros(len(p), dtype=F32)
    w = 1.0
    for i in range(1, count + 1):
        t = step * i
        occ += w * np.maximum(t - f(p + n * t), 0) / t
        w *= 0.5
    return np.clip(1.0 - strength * occ, 0.0, 1.0)
