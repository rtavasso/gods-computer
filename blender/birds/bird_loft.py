"""The body's skin: a loft cast out from the spine onto the body's field.

The spine runs from the head centre down through the neck and along the body
to the tail base, nearly straight so its sections never cross. Rings of rays
leave the head centre (a half-sphere whose pole is on the crown), then the spine
(perpendicular to it), then the tail base (a half-sphere closing the back under
the tail). Each ray stops where it leaves the body. That gives one grid,
rings x half-ring (dorsal midline to ventral midline on the left), mirrored to
the right: clean quads, and texture coordinates for free (u around, v along),
which bird_paint.py uses to lay feathers along the body the way they grow.
"""

from __future__ import annotations

import math

import numpy as np

import bird_sdf as S
from bird_shape import Body, unit

X = np.array([1, 0, 0], dtype=np.float32)


def _ring_dirs(axis: np.ndarray, up: np.ndarray, phi: float, nh: int) -> np.ndarray:
    """Directions for one ring on the left half: theta 0 (up/dorsal) .. pi (ventral)."""
    th = np.linspace(0, math.pi, nh + 1, dtype=np.float32)
    side = np.cos(th)[:, None] * up[None] + np.sin(th)[:, None] * X[None]
    return (math.cos(phi) * axis[None] + math.sin(phi) * side).astype(np.float32)


def _tangents(sp: np.ndarray, sigma: float = 0.0) -> np.ndarray:
    """Unit tangents along the spine, optionally smoothed (a Gaussian over sigma
    samples), so the section planes turn gently through the neck's bend and the
    throat's rays don't cross."""
    t = np.gradient(sp, axis=0)
    t = t / np.linalg.norm(t, axis=1, keepdims=True)
    if sigma > 0:
        n = len(t)
        k = np.arange(-int(3 * sigma), int(3 * sigma) + 1)
        g = np.exp(-0.5 * (k / sigma) ** 2)
        tp = np.pad(t, ((len(k) // 2, len(k) // 2), (0, 0)), mode="edge")
        t = np.stack([np.convolve(tp[:, a], g / g.sum(), mode="valid") for a in range(3)], axis=1)[:n]
        t = t / np.linalg.norm(t, axis=1, keepdims=True)
    return t


def loft(body: Body, nh: int = 14, n_front: int = 9, n_spine: int = 34, n_back: int = 5,
         relax: int = 10, sigma: float = 22.0) -> dict:
    f = body.f
    sp = body.spine
    tan = _tangents(sp, sigma)
    rings_o, rings_d, kind = [], [], []
    # front cap: from the head centre, the pole where the spine would leave the crown
    a0 = -tan[0]
    up0 = np.cross(X, -a0)
    up0 = unit(up0 if up0[1] > 0 else -up0)
    for i in range(n_front):
        phi = (math.pi / 2) * i / n_front
        rings_o.append(np.repeat(sp[0][None], nh + 1, 0))
        rings_d.append(_ring_dirs(a0, up0, phi, nh))
        kind.append(0)
    # spine sections
    # stations by arclength, denser through the head
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(sp, axis=0), axis=1))]
    head_len = float(body.Hr.mean()) * 1.6
    dens = 1.0 + 0.8 * np.exp(-((d / max(head_len, 1e-3)) ** 4))
    cum = np.r_[0, np.cumsum(0.5 * (dens[1:] + dens[:-1]) * np.diff(d))]
    targets = np.linspace(0, cum[-1], n_spine)
    targets[0] = cum[-1] * 0.004
    idx = np.clip(np.searchsorted(cum, targets), 0, len(sp) - 1)
    for i in idx:
        t = tan[i]
        up = np.cross(X, t)
        up = unit(up if up[1] > 0 or i == 0 else up)
        if np.dot(up, np.array([0, 1, 0])) < -0.2:
            up = -up
        rings_o.append(np.repeat(sp[i][None], nh + 1, 0))
        rings_d.append(_ring_dirs(t, up, math.pi / 2, nh))
        kind.append(1)
    # back cap: from the last spine point toward the tail
    tb = tan[-1]
    upb = unit(np.cross(X, tb))
    if upb[1] < 0:
        upb = -upb
    for i in range(1, n_back + 1):
        phi = (math.pi / 2) * (1 - i / n_back)
        rings_o.append(np.repeat(sp[-1][None], nh + 1, 0))
        rings_d.append(_ring_dirs(tb, upb, phi, nh))
        kind.append(2)
    O = np.stack(rings_o)       # (R, nh+1, 3)
    D = np.stack(rings_d)
    R = O.shape[0]
    t = S.raycast(f, O.reshape(-1, 3), D.reshape(-1, 3), rmax=4.0 * float(max(body.shape.body)), steps=200)
    P = (O.reshape(-1, 3) + D.reshape(-1, 3) * t[:, None]).reshape(R, nh + 1, 3)
    # poles collapse to one point each
    P[0, :] = P[0].mean(0)
    P[-1, :] = P[-1].mean(0)
    # the crown's midline is held where the rays put it, so a crest keeps its peak
    hold = np.zeros(P.shape[:2], bool)
    hold[: n_front + 14, 0] = True
    P = _relax(f, P, relax, hold)
    P[:, 0, 0] = 0.0
    P[:, -1, 0] = 0.0
    return {"P": P, "nh": nh, "R": R, "kind": np.array(kind)}


def _relax(f, P: np.ndarray, iters: int, hold: np.ndarray | None = None) -> np.ndarray:
    """Even out the grid along the surface: move each vertex toward its neighbours'
    centre, then back onto the field. The poles and midline x stay put."""
    R, N = P.shape[0], P.shape[1]
    P0 = P.copy()
    for _ in range(iters):
        Q = P.copy()
        avg = np.zeros_like(P)
        avg[1:-1, 1:-1] = 0.25 * (P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:])
        # midline columns: neighbours along the ring and across (mirror)
        for j in (0, N - 1):
            jn = 1 if j == 0 else N - 2
            mir = P[1:-1, jn].copy()
            mir[:, 0] *= -1
            avg[1:-1, j] = 0.25 * (P[:-2, j] + P[2:, j] + P[1:-1, jn] + mir)
        Q[1:-1] = P[1:-1] * 0.5 + avg[1:-1] * 0.5
        Q[1:-1, 0, 0] = 0
        Q[1:-1, -1, 0] = 0
        flat = S.project(f, Q[1:-1].reshape(-1, 3), 0.05, steps=4)
        Q[1:-1] = flat.reshape(R - 2, N, 3)
        Q[1:-1, 0, 0] = 0
        Q[1:-1, -1, 0] = 0
        if hold is not None:
            Q[hold] = P0[hold]
        P = Q
    return P


def mesh_from_grid(P: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Both halves as one mesh: vertices, triangles, per-vertex (u, v) in grid units
    (u = column 0..nh, v = ring 0..R-1), and a side flag (+1 left, -1 right).
    Midline vertices are shared; poles are single vertices."""
    R, N = P.shape[0], P.shape[1]
    verts, uv, side = [], [], []
    index = {}

    def vid(r, j, sgn):
        if r == 0 or r == R - 1:
            key = (r, 0, 1)
        elif j == 0 or j == N - 1:
            key = (r, j, 1)
        else:
            key = (r, j, sgn)
        if key not in index:
            p = P[r, j].copy()
            if r in (0, R - 1):
                p = P[r].mean(0)
                p[0] = 0
            if sgn < 0:
                p[0] = -p[0]
            index[key] = len(verts)
            verts.append(p)
            uv.append((j if r not in (0, R - 1) else 0.5 * (N - 1), r))
            side.append(sgn)
        return index[key]

    tris = []
    for sgn in (1, -1):
        for r in range(R - 1):
            for j in range(N - 1):
                a, b = vid(r, j, sgn), vid(r, j + 1, sgn)
                c, d = vid(r + 1, j + 1, sgn), vid(r + 1, j, sgn)
                quad = [a, b, c, d]
                # winding: outward for the left half; mirrored for the right
                if sgn < 0:
                    quad = quad[::-1]
                qa, qb, qc, qd = quad
                if r == 0:
                    tris.append((qa, qc, qd) if sgn > 0 else (qa, qb, qc))
                elif r == R - 2:
                    tris.append((qa, qb, qc) if sgn > 0 else (qa, qc, qd))
                else:
                    tris.append((qa, qb, qc))
                    tris.append((qa, qc, qd))
    V = np.array(verts, dtype=np.float32)
    T = np.array(tris, dtype=np.int32)
    # fix winding so normals point away from the spine (check on the left half)
    return V, T, np.array(uv, dtype=np.float32), np.array(side, dtype=np.int8)
