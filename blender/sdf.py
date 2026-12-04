"""Signed distance fields in numpy, and a mesher for them.

God's body is modelled as smooth unions of anatomical masses (round cones,
ellipsoids, rounded boxes) instead of hand-written vertex lists: a field is
a function from an (N, 3) array of points to N signed distances (negative
inside). `mesh()` samples a field on a grid, extracts the surface with naive
surface nets (one vertex per surface cell, one quad per crossed grid edge),
then pulls each vertex onto the true surface with a few Newton steps. The
result is watertight, and the same field always gives the same mesh.
"""

from __future__ import annotations

import math
from typing import Callable

import numpy as np

Field = Callable[[np.ndarray], np.ndarray]
F32 = np.float32


def _v(x) -> np.ndarray:
    return np.asarray(x, dtype=F32)


def rot(rx: float = 0.0, ry: float = 0.0, rz: float = 0.0) -> np.ndarray:
    """A rotation matrix (world from local), Euler XYZ in radians, as Blender applies it."""
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return (Z @ Y @ X).astype(F32)


def frame(a, b) -> np.ndarray:
    """A rotation whose local +Z points from a to b (local X stays as close to world X as it can)."""
    z = _v(b) - _v(a)
    z = z / np.linalg.norm(z)
    x = np.array([1, 0, 0], dtype=F32)
    if abs(float(x @ z)) > 0.9:
        x = np.array([0, 1, 0], dtype=F32)
    x = x - (x @ z) * z
    x = x / np.linalg.norm(x)
    y = np.cross(z, x)
    return np.stack([x, y, z], axis=1).astype(F32)


def _local(p: np.ndarray, c: np.ndarray, M: np.ndarray | None) -> np.ndarray:
    q = p - c
    return q if M is None else q @ M


# ---------------------------------------------------------------- primitives


def sphere(c, r: float) -> Field:
    c = _v(c)
    return lambda p: np.linalg.norm(p - c, axis=-1) - r


def ellipsoid(c, r, M: np.ndarray | None = None) -> Field:
    """An ellipsoid with semi-axes r (in its own frame M). The distance is iq's bound: exact on the surface."""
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


def chain(points, radii, k: float = 0.0) -> Field:
    """Round cones through a list of points, joined smoothly."""
    parts = [cone(points[i], points[i + 1], radii[i], radii[i + 1]) for i in range(len(points) - 1)]
    return union(k, *parts)


def box(c, half, r: float = 0.0, M: np.ndarray | None = None) -> Field:
    """A box with half-extents `half`, its edges rounded by r."""
    c, h = _v(c), _v(half) - r

    def f(p):
        q = np.abs(_local(p, c, M)) - h
        return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r

    return f


def torus(c, R: float, r: float, M: np.ndarray | None = None) -> Field:
    """A ring in its local XY plane."""
    c = _v(c)

    def f(p):
        q = _local(p, c, M)
        a = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2) - R
        return np.sqrt(a * a + q[:, 2] ** 2) - r

    return f


def plane(n, d: float) -> Field:
    """The half-space n.p < d (n need not be unit)."""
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
    """base minus each hole, the edges rounded by k."""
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


def offset(f: Field, by: float) -> Field:
    return lambda p: f(p) - by


def mirror_x(f: Field) -> Field:
    """Model one side (x > 0) and get both."""
    def g(p):
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        return f(q)

    return g


def displace(f: Field, fn: Callable[[np.ndarray], np.ndarray]) -> Field:
    """Push the surface out by fn(p) (folds, creases, clumps). Keep fn small and smooth."""
    return lambda p: f(p) - fn(p)


def warp(f: Field, fn: Callable[[np.ndarray], np.ndarray]) -> Field:
    """Evaluate f at moved points (fn returns the moved points)."""
    return lambda p: f(fn(p))


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- noise


def vnoise(p: np.ndarray, scale: float, seed: int = 0) -> np.ndarray:
    """Smooth value noise in -1..1 at `scale` cells per metre (deterministic)."""
    q = p * scale + seed * 17.13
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
                out += wx * wy * wz * h(dx, dy, dz)
    return out


# ---------------------------------------------------------------- meshing


def sample(f: Field, lo, hi, h: float) -> tuple[np.ndarray, np.ndarray]:
    """The field on a grid from lo to hi (step h). x is laid out symmetrically about 0 when lo.x = -hi.x."""
    lo, hi = np.asarray(lo, dtype=np.float64), np.asarray(hi, dtype=np.float64)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    if abs(lo[0] + hi[0]) < 1e-9:
        half = int(math.ceil(hi[0] / h))
        lo[0] = -half * h
        n[0] = 2 * half + 1
    xs = [lo[a] + h * np.arange(n[a]) for a in range(3)]
    V = np.empty(tuple(n), dtype=F32)
    Y, Z = np.meshgrid(xs[1], xs[2], indexing="ij")
    yz = np.stack([Y.ravel(), Z.ravel()], axis=1).astype(F32)
    for i, x in enumerate(xs[0]):
        p = np.empty((len(yz), 3), dtype=F32)
        p[:, 0] = x
        p[:, 1:] = yz
        V[i] = f(p).reshape(n[1], n[2])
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
    # edges along x: cells (i, j-1..j, k-1..k)
    e = s[:-1, 1:-1, 1:-1] != s[1:, 1:-1, 1:-1]
    i, j, k = np.nonzero(e)
    j, k = j + 1, k + 1
    q = np.stack([idx[i, j - 1, k - 1], idx[i, j, k - 1], idx[i, j, k], idx[i, j - 1, k]], axis=1)
    flip = ~s[i, j, k]
    q[flip] = q[flip][:, ::-1]
    quads.append(q)
    # edges along y: cells (i-1..i, j, k-1..k)
    e = s[1:-1, :-1, 1:-1] != s[1:-1, 1:, 1:-1]
    i, j, k = np.nonzero(e)
    i, k = i + 1, k + 1
    q = np.stack([idx[i - 1, j, k - 1], idx[i - 1, j, k], idx[i, j, k], idx[i, j, k - 1]], axis=1)
    flip = ~s[i, j, k]
    q[flip] = q[flip][:, ::-1]
    quads.append(q)
    # edges along z: cells (i-1..i, j-1..j, k)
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


def project(f: Field, p: np.ndarray, h: float, steps: int = 3) -> np.ndarray:
    """Newton steps onto the zero surface, each move at most h."""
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


def mesh(f: Field, lo, hi, h: float) -> tuple[np.ndarray, np.ndarray]:
    """The surface of f inside the box lo..hi, meshed at about h."""
    V, origin = sample(f, lo, hi, h)
    verts, quads = surface_nets(V, origin, h)
    verts = project(f, verts, h)
    return verts, quads


def occlusion(f: Field, p: np.ndarray, n: np.ndarray, step: float = 0.012, count: int = 5,
              strength: float = 1.0) -> np.ndarray:
    """Ambient occlusion from the field: how much nearer than expected the surface is along the normal (1 = open)."""
    occ = np.zeros(len(p), dtype=F32)
    w = 1.0
    for i in range(1, count + 1):
        t = step * i
        occ += w * np.maximum(t - f(p + n * t), 0) / t
        w *= 0.5
    return np.clip(1.0 - strength * occ, 0.0, 1.0)
