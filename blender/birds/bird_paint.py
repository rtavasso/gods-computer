"""Paints a species' plumage into the shared texture atlas (1024 x 1024, sRGB).

The body's rect is painted on the surface itself: every texel is mapped back to
its point on the body (through the loft grid the texture coordinates came
from), so a species' patterns are drawn in bird space: patches traced off the
side of a reference photo (bird_plumage.py holds them, in that photo's pixels;
the photo is only looked at), bands around the body (`u`: 0 on the back's
midline, 1 on the belly's), distances to the eye. Over the colours goes a
lattice of overlapping feathers that follows the way they grow (rows from the
bill to the tail, smaller on the head), with a soft shadow under each feather's
edge, fine barbs, and per-feather variation; species add shaft streaks and
fringes on the same lattice.

The flight feathers, tail feathers and coverts are painted in their own slots
(across the vane, along the shaft), the bill, legs and eye in theirs.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Callable

import numpy as np

import bird_parts as BP
import bird_sdf as S

ATLAS = BP.ATLAS


def C(h) -> np.ndarray:
    """'#rrggbb' -> sRGB in 0..1."""
    if isinstance(h, np.ndarray):
        return h.astype(np.float32)
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def sm(a: float, b: float, x):
    t = np.clip((np.asarray(x, np.float32) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(base: np.ndarray, col, m) -> np.ndarray:
    m = np.clip(np.asarray(m, np.float32), 0, 1)[..., None]
    return base * (1 - m) + C(col) * m


def noise2(a: np.ndarray, b: np.ndarray, seed: int = 0) -> np.ndarray:
    p = np.stack([a, b, np.zeros_like(a)], axis=-1).reshape(-1, 3).astype(np.float32)
    return S.vnoise(p, 1.0, seed).reshape(a.shape)


def fbm2(a, b, seed=0, octaves=3) -> np.ndarray:
    out = np.zeros(np.shape(a), np.float32)
    amp, f, tot = 1.0, 1.0, 0.0
    for o in range(octaves):
        out += amp * noise2(a * f, b * f, seed + 31 * o)
        tot += amp
        amp *= 0.5
        f *= 2.03
    return out / tot


def hash01(i: np.ndarray, j: np.ndarray, seed: int) -> np.ndarray:
    x = (i.astype(np.int64) * 73856093) ^ (j.astype(np.int64) * 19349663) ^ (seed * 83492791)
    x = (x ^ (x >> 13)) * 1274126177
    x = x ^ (x >> 16)
    return ((x & 0xFFFF).astype(np.float32) / 65535.0)


# ---------------------------------------------------------------- styles


@dataclass
class Feather:
    """A feather's colours. Across the feather u runs from the outer vane's edge
    (0) over the shaft (0.5) to the inner vane's edge (1); along it w runs from
    the base (0) to the tip (1)."""
    base: str
    edge: str | None = None          # fringe on the outer vane
    edge_w: float = 0.0              # its width, share of the outer vane
    inner: str | None = None         # inner vane colour (default base)
    inner_from: float = 0.0          # the inner colour starts this far along (spots)
    inner_edge: str | None = None
    inner_edge_w: float = 0.0
    tip: str | None = None           # fringe round the tip
    tip_w: float = 0.0               # its width, share of the length
    shaft: str | None = None
    dark: float = 0.0                # darkens toward the tip (0..1)


@dataclass
class Coverts:
    lesser: str
    median: str
    greater: str
    median_tip: str | None = None
    median_tip_w: float = 0.0
    greater_tip: str | None = None
    greater_tip_w: float = 0.0
    greater_edge: str | None = None
    greater_edge_w: float = 0.0
    alula: str | None = None         # alula and primary coverts, low at the bend of the wing


@dataclass
class Plumage:
    body: Callable                   # body(ctx): paints ctx.rgb
    primaries: Callable              # i (0 = P1 .. 8 = P9) -> Feather
    secondaries: Callable            # i (0 = S1 .. 5 = S6) -> Feather
    tertials: Callable               # i (0 = S7 .. 2 = S9) -> Feather
    tail: Callable                   # i (0 = central .. 5 = outer) -> Feather
    coverts: Coverts
    bill: tuple = ("#2a2a2c", "#3a3a3c", "#4a4a4e")   # upper base, upper tip, lower
    legs: str = "#5b5f6a"
    claws: str = "#2b2a2a"
    iris: str = "#1c120c"
    lattice: float = 1.0             # body feather size multiplier
    shadow: float = 0.08             # shade under each feather's edge
    barbs: float = 0.05


# ---------------------------------------------------------------- the body's texels


class BodyCtx:
    """Every texel of the body's rect, as a point on the (left half of the) body."""

    def __init__(self, asm, conv: Callable | None):
        body = asm.body
        bu = asm.body_uv
        P, ring_v, nh, R, pad = bu["P"], bu["ring_v"], bu["nh"], bu["R"], bu["pad"]
        x0, y0, x1, y1 = BP.BODY_RECT
        xs = np.arange(x0, x1) + 0.5
        ys = np.arange(y0, y1) + 0.5
        X, Y = np.meshgrid(xs, ys)
        self.hw = (y1 - y0, x1 - x0)
        u = np.clip((X - x0 - pad) / (x1 - x0 - 2 * pad), 0, 1).ravel()
        vv = np.clip((Y - y0 - pad) / (y1 - y0 - 2 * pad), 0, 1).ravel()
        col = u * nh
        ring = np.interp(vv, ring_v, np.arange(R))
        # per grid vertex: normals, metric coordinates around (A) and along (L)
        Pf = P.reshape(-1, 3)
        Nv = S.normals(body.f, Pf, eps=0.01).reshape(P.shape)
        dA = np.linalg.norm(np.diff(P, axis=1), axis=2)
        A = np.concatenate([np.zeros((R, 1)), np.cumsum(dA, axis=1)], axis=1)
        dL = np.linalg.norm(np.diff(P, axis=0), axis=2)
        Lm = np.concatenate([np.zeros((1, nh + 1)), np.cumsum(dL, axis=0)], axis=0)
        # feather size: small on the head, full on the body
        hd = np.linalg.norm((P - body.H) @ body.Mh / body.Hr, axis=2)
        size = (0.42 + 0.58 * sm(0.9, 1.7, hd)) * 0.024 * asm.sp.shape.length * asm.sp.plumage.lattice
        Ls = np.concatenate([np.zeros((1, nh + 1)), np.cumsum(dL / (0.5 * (size[1:] + size[:-1])), axis=0)], axis=0)
        As = A / size
        r0 = np.clip(np.floor(ring).astype(np.int64), 0, R - 2)
        c0 = np.clip(np.floor(col).astype(np.int64), 0, nh - 1)
        tr = (ring - r0)[:, None]
        tc = (col - c0)[:, None]

        def bil(G):
            G = G if G.ndim == 3 else G[..., None]
            v = (G[r0, c0] * (1 - tr) * (1 - tc) + G[r0, c0 + 1] * (1 - tr) * tc
                 + G[r0 + 1, c0] * tr * (1 - tc) + G[r0 + 1, c0 + 1] * tr * tc)
            return v if v.shape[1] > 1 else v[:, 0]

        self.p = bil(P).astype(np.float32)
        n = bil(Nv)
        self.n = (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)).astype(np.float32)
        self.u = u.astype(np.float32)
        self.A, self.L = bil(A).astype(np.float32), bil(Lm).astype(np.float32)
        self.As, self.Ls = bil(As).astype(np.float32), bil(Ls).astype(np.float32)
        self.size = bil(size).astype(np.float32)
        # how far out from the midline, as a share of the ring's half-width (0 midline .. 1 widest)
        hw = np.maximum(np.abs(P[..., 0]).max(axis=1, keepdims=True), 1e-6)
        self.xr = np.clip(bil(np.abs(P[..., 0]) / hw), 0, 1).astype(np.float32)
        self.body = body
        self.asm = asm
        self.conv = conv
        self.z, self.y, self.x = self.p[:, 2], self.p[:, 1], self.p[:, 0]
        self.hd = np.linalg.norm((self.p - body.H) @ body.Mh / body.Hr, axis=1).astype(np.float32)
        eye = next(c for nm, c, nrm in asm.eyes if nm == "eye_L")
        self.eye = eye
        self.de = np.linalg.norm(self.p - eye, axis=1).astype(np.float32)
        self.rgb = np.full((len(u), 3), 0.5, np.float32)
        self._lattice()

    # --- feather lattice ------------------------------------------------------
    def _lattice(self):
        Ls, As = self.Ls, self.As
        ca = 1.3
        r = 0.66 * ca
        i0 = np.floor(Ls).astype(np.int64)
        chosen = np.full(len(Ls), -1, np.int64)
        own = np.zeros(len(Ls), np.float32)
        across = np.zeros(len(Ls), np.float32)
        cid = np.zeros(len(Ls), np.int64)
        prev_tip = np.full(len(Ls), -9.0, np.float32)
        tips = {}
        for di in (-2, -1, 0, 1):
            i = i0 + di
            off = (i % 2) * 0.5 * ca
            j = np.round((As - off) / ca)
            jit = hash01(i, j.astype(np.int64), 3) - 0.5
            dA = As - (j * ca + off) - 0.25 * ca * jit
            rr = r * (1 + 0.25 * (hash01(i, j.astype(np.int64), 4) - 0.5))
            arc = np.sqrt(np.maximum(rr * rr - dA * dA, 0.0))
            tip = i + 0.3 + 0.75 * arc + 0.3 * jit
            tips[di] = (tip, dA / rr * r, j)
        for di in (-1, 0, 1):
            tip, dA, j = tips[di]
            take = (chosen < 0) & (Ls < tip)
            chosen[take] = di
            own[take] = (tip - Ls)[take]
            across[take] = (dA / r)[take]
            cid[take] = ((i0 + di) * 7919 + j.astype(np.int64))[take]
            prev_tip[take] = tips[di - 1][0][take]
        self.f_own = own                      # lattice units to this feather's tip edge
        self.f_prev = np.maximum(Ls - prev_tip, 0)   # past the edge of the feather above
        self.f_across = across                # -1 .. 1 across the feather
        self.f_rand = hash01(cid, cid * 3 + 1, 5)

    # --- masks --------------------------------------------------------------
    def poly(self, pts, soft: float = 0.05, warp: float = 0.06, seed: int = 0, facing: float | None = None,
             ragged: float = 0.06):
        """Inside a patch traced on the side photo (pixels) or given in cm (z, y). Its
        edge is soft, wanders a little, and is ragged feather by feather."""
        cm = np.array([self.conv(p) for p in pts], np.float64) if self.conv else np.array(pts, np.float64)
        poly = S.closed_spline(cm, 6)
        lo, hi = poly.min(0) - 0.3, poly.max(0) + 0.3
        out = np.zeros(len(self.z), np.float32)
        z = self.z + warp * noise2(self.A * 3.1, self.L * 3.1, seed)
        y = self.y + warp * noise2(self.A * 3.1 + 7.7, self.L * 3.1, seed + 1)
        sel = (z > lo[0]) & (z < hi[0]) & (y > lo[1]) & (y < hi[1])
        if sel.any():
            d = S.poly_sdist(poly, np.stack([z[sel], y[sel]], 1))
            d = d + ragged * (self.f_rand[sel] - 0.5) * 2
            out[sel] = sm(-soft, soft, d)
        if facing is not None:
            out *= sm(facing - 0.25, facing + 0.1, self.n[:, 0])
        return out

    def band(self, lo: float, hi: float, soft: float = 0.06, warp: float = 0.04, seed: int = 3):
        """Between two values of u (0 back midline .. 1 belly midline)."""
        u = self.u + warp * noise2(self.A * 2.7, self.L * 2.7, seed) + 0.25 * warp * (self.f_rand - 0.5)
        return sm(lo - soft, lo + soft, u) * (1 - sm(hi - soft, hi + soft, u))

    def mid(self, half: float, soft: float = 0.06):
        """A strip down the front midline (throat, face, breast) out to `half` of the
        ring's half-width each side. On the head u bunches up across the face, so a
        bib or a cheek's edge seen from the front is set with this, not with band."""
        return (1 - sm(half - soft, half + soft, self.xr)) * sm(0.55, 0.7, self.u)

    def px(self, p):
        return self.conv(p)

    def fill(self, col, m=None, vary: float = 0.0, scale: float = 1.5, seed: int = 0):
        c = C(col)[None].repeat(len(self.rgb), 0)
        if vary:
            c = c * (1 + vary * fbm2(self.A * scale, self.L * scale, seed))[:, None]
        if m is None:
            self.rgb = c
        else:
            self.rgb = mix(self.rgb, c, m)

    def streaks(self, col, m, width: float = 0.25, length: float = 0.85, seed: int = 9, amount: float = 1.0):
        """A dark (or pale) streak down each feather's middle, where m says."""
        s = (1 - sm(width * 0.6, width, np.abs(self.f_across))) * sm(0.05, 0.4, self.f_own) * \
            (1 - sm(length, length + 0.3, self.f_own + 0.25 * self.f_rand))
        s *= (self.f_rand > 0.15)
        self.rgb = mix(self.rgb, C(col)[None], s * m * amount)

    def long_streaks(self, col, m, scale: float = 1.0, cover: float = 0.35, sharp: float = 0.12, seed: int = 13,
                     amount: float = 1.0):
        """Streaks running with the feathers (along the body), as on a sparrow's back."""
        n = noise2(self.As * 0.9 / scale, self.Ls * 0.16 / scale, seed) + 0.35 * noise2(self.As * 2.3, self.Ls * 0.5, seed + 1)
        t = 1 - cover * 2
        s = sm(t - sharp, t + sharp, n / 1.35)
        self.rgb = mix(self.rgb, C(col)[None], s * m * amount)

    def fringes(self, col, m, width: float = 0.22, amount: float = 1.0):
        """Pale (or dark) fringes round each feather's tip."""
        f = 1 - sm(width * 0.4, width, self.f_own)
        self.rgb = mix(self.rgb, C(col)[None], f * m * amount)

    def finish(self, pl: Plumage):
        """Feather texture over the colours: shadow under each edge, barbs, variation."""
        sh = 1 - pl.shadow * np.exp(-self.f_prev / 0.12) * sm(0.0, 0.08, self.f_prev + 0.02)
        barb = 1 + pl.barbs * noise2(self.As * 9.0 + self.f_across * 3, self.Ls * 1.4, 21)
        var = 1 + 0.05 * (self.f_rand - 0.5) + 0.04 * fbm2(self.A * 1.2, self.L * 1.2, 33)
        soft = 1 - 0.05 * sm(0.75, 1.0, np.abs(self.f_across)) * sm(0.0, 0.5, self.f_own)
        self.rgb = np.clip(self.rgb * (sh * barb * var * soft)[:, None], 0, 1)

    def image(self) -> np.ndarray:
        return self.rgb.reshape(self.hw[0], self.hw[1], 3)


# ---------------------------------------------------------------- slots


def _slot(rect):
    x0, y0, x1, y1 = rect
    nx, ny = x1 - x0, y1 - y0
    u = (np.arange(nx) + 0.5) / nx
    w = (np.arange(ny) + 0.5) / ny
    U, Wt = np.meshgrid(u, w)
    return U.astype(np.float32), Wt.astype(np.float32)


def paint_feather(F: Feather, rect, seed: int, length_px: float = 200.0, asym: float = 0.4) -> np.ndarray:
    U, W = _slot(rect)
    rgb = np.empty(U.shape + (3,), np.float32)
    rgb[:] = C(F.base)
    outer = U < 0.5
    ov = U / 0.5                       # 0 at the outer edge .. 1 at the shaft
    iv = (1 - U) / 0.5                 # 0 at the inner edge .. 1 at the shaft
    if F.inner:
        m = (~outer) * sm(F.inner_from - 0.04, F.inner_from + 0.04, W) * sm(0.02, 0.1, 1 - iv)
        rgb = mix(rgb, F.inner, m)
    if F.dark:
        rgb = rgb * (1 - F.dark * sm(0.5, 1.0, W))[..., None]
    if F.edge and F.edge_w > 0:
        n = 0.04 * noise2(W * 30, U * 3, seed)
        m = outer * (1 - sm(F.edge_w * 0.75, F.edge_w, ov + n)) * sm(0.05, 0.15, W)
        rgb = mix(rgb, F.edge, m)
    if F.inner_edge and F.inner_edge_w > 0:
        m = (~outer) * (1 - sm(F.inner_edge_w * 0.7, F.inner_edge_w, iv)) * sm(0.05, 0.15, W)
        rgb = mix(rgb, F.inner_edge, m)
    if F.tip and F.tip_w > 0:
        # follows the rounded tip: distance to the end, measured round the outline
        d = (1 - W) + 0.35 * F.tip_w * (np.abs(U - 0.5) * 2) ** 3
        m = 1 - sm(F.tip_w * 0.65, F.tip_w, d)
        rgb = mix(rgb, F.tip, m)
    # shaft
    sw = 0.022
    shaft = (1 - sm(sw * 0.5, sw, np.abs(U - 0.5))) * (1 - sm(0.9, 1.0, W))
    sc = C(F.shaft) if F.shaft else np.clip(C(F.base) * 0.75 + 0.08, 0, 1)
    rgb = mix(rgb, sc, shaft * 0.85)
    # barbs: fine lines leaving the shaft toward the tip
    ang = np.abs(U - 0.5) * 2.2
    b = np.sin((W * length_px / 3.2 - ang * 9.0) * 2 * math.pi / 3.0 + 1.5 * noise2(W * 20, U * 2, seed))
    rgb = rgb * (1 + 0.045 * b)[..., None]
    # a little sheen variation along
    rgb = rgb * (1 + 0.04 * noise2(W * 4, U * 1.5, seed + 3))[..., None]
    # the downy base, mostly hidden
    rgb = mix(rgb, np.clip(C(F.base) * 0.85 + 0.12, 0, 1), 1 - sm(0.0, 0.12, W))
    return np.clip(rgb, 0, 1)


def paint_coverts(cv: Coverts, rect, seed: int) -> np.ndarray:
    """The coverts' patch: u from the bend of the wing (0) back to the greater
    coverts' tips (1), w from the top (0) to the bottom (1)."""
    U, W = _slot(rect)
    rgb = np.empty(U.shape + (3,), np.float32)
    rgb[:] = C(cv.lesser)
    n = 0.025 * noise2(U * 25, W * 25, seed)
    # greater coverts: a column of slats from u 0.42 to the tips at u 1, stacked down w
    ng = 7
    gi = np.floor(W * ng)
    gw = W * ng - gi                    # 0 top .. 1 bottom of a slat; the outer vane is below
    greater = U > 0.44 + 0.05 * np.sin(gi * 1.7) + n
    gcol = np.empty_like(rgb)
    gcol[:] = C(cv.greater)
    gcol = gcol * (1 + 0.05 * (hash01(gi, gi, seed)[..., None] - 0.5))
    if cv.greater_edge:
        gcol = mix(gcol, cv.greater_edge, sm(1 - cv.greater_edge_w, 1 - cv.greater_edge_w * 0.5, gw) * sm(0.55, 0.7, U))
    # each slat's rounded tip
    tipd = 1 - U + 0.06 * (2 * np.abs(gw - 0.5)) ** 2
    if cv.greater_tip:
        gcol = mix(gcol, cv.greater_tip, 1 - sm(cv.greater_tip_w * 0.7, cv.greater_tip_w, tipd + n))
    gshade = 1 - 0.18 * sm(0.75, 1.0, gw) * sm(0.5, 0.7, U)       # shadow under the slat above
    gcol = gcol * gshade[..., None] * (1 - 0.12 * (1 - sm(0.0, 0.06, tipd)))[..., None]
    rgb = np.where(greater[..., None], gcol, rgb)
    # median coverts: a row whose round tips lie over the greater coverts' bases
    nm = 6
    mi = np.floor(W * nm)
    mw = W * nm - mi
    mtip = 0.56 + 0.04 * np.sin(mi * 2.3) - 0.07 * (2 * mw - 1) ** 2
    median = (U < mtip + n) & (U > 0.2 + n)
    mcol = np.empty_like(rgb)
    mcol[:] = C(cv.median)
    if cv.median_tip:
        mcol = mix(mcol, cv.median_tip, 1 - sm(cv.median_tip_w * 0.6, cv.median_tip_w, mtip - U))
    mcol = mcol * (1 - 0.15 * (1 - sm(0.0, 0.05, mtip - U)))[..., None] * (1 - 0.1 * sm(0.8, 1.0, mw))[..., None]
    rgb = np.where(median[..., None], mcol, rgb)
    # lesser coverts: small scales at the front
    lu, lw = U * 9, W * 11
    li = np.floor(lw)
    lu2 = lu + (li % 2) * 0.5
    fr = lu2 - np.floor(lu2)
    lesser = U < 0.24 + n
    sc = 1 - 0.1 * sm(0.7, 1.0, fr)
    rgb = np.where(lesser[..., None], rgb * sc[..., None], rgb)
    if cv.alula:
        m = sm(0.72, 0.85, W) * (1 - sm(0.3, 0.42, U))
        rgb = mix(rgb, cv.alula, m)
    rgb = rgb * (1 + 0.04 * noise2(U * 30, W * 6, seed + 2))[..., None]
    return np.clip(rgb, 0, 1)


def paint_bill(up_rect, lo_rect, cols, seed: int):
    out = []
    for rect, part in ((up_rect, "upper"), (lo_rect, "lower")):
        U, W = _slot(rect)
        rgb = np.empty(U.shape + (3,), np.float32)
        if part == "upper":
            rgb[:] = C(cols[0])
            rgb = mix(rgb, cols[1], sm(0.45, 1.0, W))
            ridge = 1 - sm(0.0, 0.12, np.abs(U - 0.5))
            rgb = rgb * (1 + 0.1 * ridge)[..., None]
            edge = sm(0.0, 0.15, np.minimum(U, 1 - U))
            rgb = rgb * (0.8 + 0.2 * edge)[..., None]
        else:
            rgb[:] = C(cols[2])
            rgb = mix(rgb, cols[1], sm(0.6, 1.0, W) * 0.6)
        rgb = rgb * (1 + 0.03 * noise2(U * 8, W * 20, seed))[..., None]
        out.append(np.clip(rgb, 0, 1))
    return out


def paint_legs(rect, col, claws, seed: int):
    U, W = _slot(rect)
    rgb = np.empty(U.shape + (3,), np.float32)
    rgb[:] = C(col)
    # scutes: bands along the tarsus (u < 0.3) and the toes
    tars = U < 0.3
    band = np.where(tars, np.sin(W * 2 * math.pi * 7), np.sin(W * 2 * math.pi * 10))
    rgb = rgb * (1 - 0.1 * sm(0.6, 1.0, band))[..., None]
    rgb = rgb * (1 + 0.05 * noise2(U * 30, W * 30, seed))[..., None]
    claw = (~tars) & (W > 0.72)
    rgb = np.where(claw[..., None], C(claws) * (1 + 0.15 * (W - 0.72))[..., None], rgb)
    return np.clip(rgb, 0, 1)


def paint_eye(rect, iris):
    U, W = _slot(rect)
    r = np.hypot(U - 0.5, W - 0.5) * 2
    rgb = np.empty(U.shape + (3,), np.float32)
    rgb[:] = C(iris)
    rgb = mix(rgb, "#050404", 1 - sm(0.36, 0.42, r))
    ang = np.arctan2(W - 0.5, U - 0.5)
    rgb = rgb * (1 + 0.12 * np.sin(ang * 23) * sm(0.42, 0.5, r) * (1 - sm(0.6, 0.7, r)))[..., None]
    rgb = mix(rgb, "#0b0908", sm(0.62, 0.7, r))
    return np.clip(rgb, 0, 1)


# ---------------------------------------------------------------- the atlas


def paint(asm) -> np.ndarray:
    sp = asm.sp
    pl: Plumage = sp.plumage
    A = np.zeros((ATLAS, ATLAS, 3), np.float32)
    ctx = BodyCtx(asm, sp.conv)
    pl.body(ctx)
    ctx.finish(pl)
    x0, y0, x1, y1 = BP.BODY_RECT
    A[y0:y1, x0:x1] = ctx.image()
    mean = ctx.rgb.mean(0)
    A[:, BP.BODY_RECT[2]:] = mean
    wing = asm.wing
    for cd in wing["cards"]:
        if cd.kind == "primary":
            F = pl.primaries(cd.index)
        elif cd.kind == "secondary":
            F = pl.secondaries(cd.index)
        else:
            F = pl.tertials(cd.index)
        x0, y0, x1, y1 = cd.slot
        A[y0:y1, x0:x1] = paint_feather(F, cd.slot, sp.seed + 11 * cd.index + len(cd.kind))
    for cd in asm.tail_cards:
        if cd.name.startswith("tail_L"):
            x0, y0, x1, y1 = cd.slot
            A[y0:y1, x0:x1] = paint_feather(pl.tail(cd.index), cd.slot, sp.seed + 7 * cd.index + 100)
    x0, y0, x1, y1 = BP.COVERT_RECT
    A[y0:y1, x0:x1] = paint_coverts(pl.coverts, BP.COVERT_RECT, sp.seed + 200)
    up, lo = paint_bill(BP.BILL_UP_RECT, BP.BILL_LO_RECT, pl.bill, sp.seed + 300)
    x0, y0, x1, y1 = BP.BILL_UP_RECT
    A[y0:y1, x0:x1] = up
    x0, y0, x1, y1 = BP.BILL_LO_RECT
    A[y0:y1, x0:x1] = lo
    x0, y0, x1, y1 = BP.LEG_RECT
    A[y0:y1, x0:x1] = paint_legs(BP.LEG_RECT, pl.legs, pl.claws, sp.seed + 400)
    x0, y0, x1, y1 = BP.EYE_RECT
    A[y0:y1, x0:x1] = paint_eye(BP.EYE_RECT, pl.iris)
    return (np.clip(A, 0, 1) * 255 + 0.5).astype(np.uint8)
