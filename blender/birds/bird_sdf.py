"""Signed distance fields for the birds (copied from blender/sdf.py, which another
model owns, plus what the birds need: ray casting from inside a shape out to its
surface, and projecting points onto it).

A field is a function from an (N, 3) array of points to N signed distances
(negative inside). Bird space is glTF's: x = the bird's left, y = up, z = the way
it faces, in metres.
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



# ---------------------------------------------------------------- bird additions


def gradient(f: Field, p: np.ndarray, eps: float) -> np.ndarray:
    g = np.empty_like(p)
    for a in range(3):
        d = np.zeros(3, dtype=F32)
        d[a] = eps
        g[:, a] = (f(p + d) - f(p - d)) / (2 * eps)
    return g


def project(f: Field, p: np.ndarray, h: float, steps: int = 4) -> np.ndarray:
    """Newton steps onto the zero surface, each move at most h."""
    p = p.astype(F32).copy()
    for _ in range(steps):
        d = f(p)
        g = gradient(f, p, h * 0.25)
        g2 = np.maximum((g * g).sum(-1), 1e-8)
        mv = -(d / g2)[:, None] * g
        ln = np.linalg.norm(mv, axis=-1)
        mv *= (np.minimum(ln, h) / np.maximum(ln, 1e-12))[:, None]
        p += mv
    return p


def raycast(f: Field, origins: np.ndarray, dirs: np.ndarray, rmax: float, steps: int = 96,
            refine: int = 14) -> np.ndarray:
    """Distance along each ray (origin inside the shape) to the first point where it leaves."""
    n = len(origins)
    ts = np.linspace(0.0, rmax, steps + 1, dtype=F32)
    vals = np.empty((steps + 1, n), dtype=F32)
    for i, t in enumerate(ts):
        vals[i] = f(origins + dirs * t)
    outside = vals > 0
    first = np.argmax(outside, axis=0)
    first[~outside.any(axis=0)] = steps
    lo = ts[np.maximum(first - 1, 0)].copy()
    hi = ts[first].copy()
    for _ in range(refine):
        mid = 0.5 * (lo + hi)
        v = f(origins + dirs * mid[:, None])
        out = v > 0
        hi = np.where(out, mid, hi)
        lo = np.where(out, lo, mid)
    return 0.5 * (lo + hi)


def normals(f: Field, p: np.ndarray, eps: float = 2e-4) -> np.ndarray:
    g = gradient(f, p, eps)
    return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-12)


# ---------------------------------------------------------------- a body from its side outline


def closed_spline(points: np.ndarray, per: int = 8) -> np.ndarray:
    """A closed Catmull-Rom curve through 2D points."""
    P = np.asarray(points, np.float64)
    n = len(P)
    out = []
    for i in range(n):
        p0, p1, p2, p3 = P[(i - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]
        for t in np.linspace(0, 1, per, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return np.array(out)


def poly_sdist(poly: np.ndarray, q: np.ndarray) -> np.ndarray:
    """Signed distance from 2D points q (N, 2) to a closed polygon: positive inside."""
    a = poly
    b = np.roll(poly, -1, axis=0)
    d = np.full(len(q), np.inf)
    inside = np.zeros(len(q), bool)
    for (ax, ay), (bx, by) in zip(a, b):
        ex, ey = bx - ax, by - ay
        wx, wy = q[:, 0] - ax, q[:, 1] - ay
        t = np.clip((wx * ex + wy * ey) / max(ex * ex + ey * ey, 1e-12), 0, 1)
        dx, dy = wx - ex * t, wy - ey * t
        d = np.minimum(d, dx * dx + dy * dy)
        cond = (ay > q[:, 1]) != (by > q[:, 1])
        xint = ax + (q[:, 1] - ay) * ex / np.where(abs(ey) < 1e-12, 1e-12, ey)
        inside ^= cond & (q[:, 0] < xint)
    d = np.sqrt(d)
    return np.where(inside, d, -d)


class Grid2:
    """A scalar on a regular 2D grid over (z, y), sampled bilinearly."""

    def __init__(self, z0: float, y0: float, res: float, a: np.ndarray, outside: float) -> None:
        self.z0, self.y0, self.res, self.a, self.outside = z0, y0, res, a.astype(np.float32), outside

    def __call__(self, z: np.ndarray, y: np.ndarray) -> np.ndarray:
        ny, nz = self.a.shape
        fz = (z - self.z0) / self.res
        fy = (y - self.y0) / self.res
        ok = (fz >= 0) & (fz <= nz - 1.001) & (fy >= 0) & (fy <= ny - 1.001)
        fz = np.clip(fz, 0, nz - 1.001)
        fy = np.clip(fy, 0, ny - 1.001)
        iz, iy = fz.astype(np.int64), fy.astype(np.int64)
        tz, ty = fz - iz, fy - iy
        a = self.a
        v = (a[iy, iz] * (1 - tz) * (1 - ty) + a[iy, iz + 1] * tz * (1 - ty)
             + a[iy + 1, iz] * (1 - tz) * ty + a[iy + 1, iz + 1] * tz * ty)
        return np.where(ok, v, self.outside).astype(np.float32)


def _blur(a: np.ndarray, sigma_px: float) -> np.ndarray:
    if sigma_px <= 0:
        return a
    r = int(3 * sigma_px) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma_px) ** 2)
    k /= k.sum()
    out = np.apply_along_axis(lambda m: np.convolve(np.pad(m, r, mode="edge"), k, mode="valid"), 0, a)
    return np.apply_along_axis(lambda m: np.convolve(np.pad(m, r, mode="edge"), k, mode="valid"), 1, out)


def inflate(outline: np.ndarray, width: Callable[[np.ndarray, np.ndarray], np.ndarray],
            res: float = 0.025, smooth: float = 0.25, cap: Callable | None = None) -> tuple[Field, Grid2, Grid2]:
    """A body from its side outline (closed curve in (z, y)): each point inside the
    outline gets the half width of a round section through it, sqrt(d (2R - d)),
    where d is its depth inside the outline and R the outline's local half
    thickness (the depth of the nearest point on its medial axis), times the
    width(z, y) factor. The field is |x| - half width (not a true distance, but
    rays and normals only need its sign and its gradient)."""
    poly = np.asarray(outline, np.float64)
    lo = poly.min(axis=0) - 0.6
    hi = poly.max(axis=0) + 0.6
    nz = int((hi[0] - lo[0]) / res) + 1
    ny = int((hi[1] - lo[1]) / res) + 1
    zz, yy = np.meshgrid(lo[0] + np.arange(nz) * res, lo[1] + np.arange(ny) * res)
    q = np.stack([zz.ravel(), yy.ravel()], axis=1)
    D = poly_sdist(poly, q).reshape(ny, nz)
    Dg = Grid2(lo[0], lo[1], res, D, -1.0)
    gy, gz = np.gradient(D, res)
    gn = np.maximum(np.hypot(gz, gy), 1e-6)
    Gz, Gy = Grid2(lo[0], lo[1], res, gz / gn, 0.0), Grid2(lo[0], lo[1], res, gy / gn, 0.0)
    # local half thickness: walk up the depth's gradient to the medial axis
    pz, py = zz.ravel().copy(), yy.ravel().copy()
    R = np.maximum(D.ravel(), 0).copy()
    step = res * 1.5
    for _ in range(int(D.max() / step) + 12):
        pz, py = pz + Gz(pz, py) * step, py + Gy(pz, py) * step
        R = np.maximum(R, Dg(pz, py))
    R = _blur(R.reshape(ny, nz), smooth / res)
    Dp = np.maximum(D, 0)
    hw = np.sqrt(Dp * np.maximum(2 * R - Dp, Dp)) * width(zz, yy)
    if cap is not None:
        c, k = cap(zz, yy), 0.1
        h = np.clip(0.5 + 0.5 * (c - hw) / k, 0, 1)
        hw = c + (hw - c) * h - k * h * (1 - h)
    hw = np.where(D > 0, hw, D)
    hw = _blur(hw, 0.04 / res)
    W = Grid2(lo[0], lo[1], res, hw, -1.0)
    f = lambda p: (np.abs(p[:, 0]) - W(p[:, 2], p[:, 1])).astype(np.float32)
    return f, W, Dg
