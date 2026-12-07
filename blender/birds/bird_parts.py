"""The bird's parts besides the body: bill, eyes, legs and toes, the folded wing
(coverts and one card per flight feather) and the tail (one card per feather).

Each part is a Piece: vertices (cm, bird space), triangles, texture coordinates
in the shared atlas, and skin weights (bone name -> weight per vertex). Feather
cards are rigid on their own bone, so the wing can open into `spread` and beat in
`flap` without stretching; each card is laid on the body's side (the wing's
support field) one layer above the last, the way the feathers stack on a folded
wing: tertials on top, then the secondaries, then the primaries.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

import bird_sdf as S
from bird_shape import Body, unit, v

ATLAS = 1024
X = v(1, 0, 0)
Y = v(0, 1, 0)
Z = v(0, 0, 1)


@dataclass
class Piece:
    name: str
    V: np.ndarray
    T: np.ndarray
    UV: np.ndarray                      # atlas pixels (x right, y down)
    W: dict = field(default_factory=dict)   # bone -> (n,) weights
    material: int = 0                   # 0 plumage, 1 eye
    meta: dict = field(default_factory=dict)


def rigid(name: str, n: int) -> dict:
    return {name: np.ones(n, dtype=np.float32)}


# ---------------------------------------------------------------- atlas layout (pixels)
# The body's left half fills the left of the atlas (its mirror shares it); the
# feathers, bill, legs and eye share the right.
BODY_RECT = (0, 0, 600, 1024)                        # x0, y0, x1, y1
PRI_SLOT = lambda i: (600 + 47 * i, 4, 600 + 47 * i + 45, 214)        # 9 primaries
SEC_SLOT = lambda i: (600 + 47 * i, 220, 600 + 47 * i + 45, 420)      # 6 secondaries + 3 tertials
TAIL_SLOT = lambda i: (600 + 70 * i, 426, 600 + 70 * i + 68, 682)     # 6 rectrices (one side)
COVERT_RECT = (600, 688, 860, 880)
BILL_UP_RECT = (864, 688, 1020, 780)
BILL_LO_RECT = (864, 786, 1020, 878)
LEG_RECT = (600, 886, 860, 1020)
EYE_RECT = (866, 886, 930, 950)


def rect_uv(rect, u, w):
    """(u, w) in 0..1 across/along a slot -> atlas pixels."""
    x0, y0, x1, y1 = rect
    return np.stack([x0 + (x1 - x0) * np.asarray(u), y0 + (y1 - y0) * np.asarray(w)], axis=-1).astype(np.float32)


def grid_tris(nu: int, nv: int, closed_u: bool = False, flip: bool = False) -> np.ndarray:
    """Triangles of a (nv+1) x (nu or nu+1) vertex grid (row-major, rows along v)."""
    cols = nu if closed_u else nu + 1
    T = []
    for j in range(nv):
        for i in range(nu):
            i1 = (i + 1) % cols
            a, b, c, d = j * cols + i, j * cols + i1, (j + 1) * cols + i1, (j + 1) * cols + i
            if flip:
                T += [(a, c, b), (a, d, c)]
            else:
                T += [(a, b, c), (a, c, d)]
    return np.array(T, dtype=np.int32)


# ---------------------------------------------------------------- bill


@dataclass
class Bill:
    length: float
    depth: float
    width: float
    curve: float = 0.06        # culmen droop at the tip, share of length
    taper: float = 1.0         # 1 = straight cone; <1 = fuller (seed-cracker); >1 = needle
    lower: float = 0.45        # lower mandible's share of the depth
    gonys: float = 0.0         # lower edge turning up toward the tip (nuthatch)
    hook: float = 0.0          # upper tip over the lower
    gape_drop: float = 0.0     # gape line curving down at the base (cardinal)


def bill(body: Body, b: Bill) -> list[Piece]:
    base, d = body.bill_base, body.bill_dir
    up = unit(np.cross(d, X))
    if up[1] < 0:
        up = -up
    nt, nr = 7, 8
    ts = np.linspace(0, 1, nt + 1) ** 0.9
    out = []
    for part in ("upper", "lower"):
        Vs, UVs = [], []
        for t in ts:
            c = base + d * (t * b.length) - up * (b.curve * b.length * t * t)
            prof = (1 - t) ** b.taper
            hw = 0.5 * b.width * max(prof, 0.0) + 1e-3
            if part == "upper":
                h = b.depth * (1 - b.lower) * prof + 1e-3
                # the culmen arches; the cutting edge drops a little at the gape
                gape = -b.gape_drop * b.depth * (1 - t) ** 3
                for k in range(nr + 1):
                    a = math.pi * k / nr                  # 0 = right edge, pi = left edge
                    x = math.cos(a) * hw
                    y = math.sin(a) * h + gape
                    Vs.append(c + X * (-x) + up * y)
                    UVs.append((k / nr, t))
            else:
                h = b.depth * b.lower * prof * (1 - 0.25 * t) + 1e-3
                lift = b.gonys * b.depth * t * t
                tip_back = 0.04 * b.length
                cc = c - d * (tip_back * t) + up * lift
                for k in range(nr + 1):
                    a = math.pi * k / nr
                    x = math.cos(a) * hw * 0.96
                    y = -math.sin(a) * h
                    Vs.append(cc + X * x + up * y)
                    UVs.append((k / nr, t))
        V = np.array(Vs, dtype=np.float32)
        # the tip collapses to a point
        last = slice(nt * (nr + 1), (nt + 1) * (nr + 1))
        V[last] = V[last].mean(0)
        if part == "upper" and b.hook > 0:
            V[last] += -up * b.hook * b.depth
        T = grid_tris(nr, nt)
        # close the mouth side: a flat palate (upper) / floor (lower) along the gape line
        edge_r = np.arange(0, (nt + 1) * (nr + 1), nr + 1)
        edge_l = edge_r + nr
        cap = []
        for j in range(nt):
            a0, a1, b0, b1 = edge_r[j], edge_r[j + 1], edge_l[j], edge_l[j + 1]
            cap += [(a0, b1, a1), (a0, b0, b1)] if part == "upper" else [(a0, a1, b1), (a0, b1, b0)]
        T = np.concatenate([T, np.array(cap, np.int32)])
        uv = np.array(UVs, dtype=np.float32)
        rect = BILL_UP_RECT if part == "upper" else BILL_LO_RECT
        P = Piece(f"bill_{part}", V, T, rect_uv(rect, uv[:, 0], uv[:, 1]),
                  rigid("head" if part == "upper" else "jaw", len(V)), meta={"t": uv[:, 1]})
        out.append(P)
    return out


# ---------------------------------------------------------------- eyes


def eye_place(body: Body, azimuth: float, elevation: float, r: float):
    """Eye centre, outward normal (left eye) and its radius."""
    Mh = body.Mh
    a, e = math.radians(azimuth), math.radians(elevation)
    dloc = v(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))
    dw = unit(Mh @ dloc)
    if body.shape.eye_at:
        # traced from the side: find the head's side there; gaze as the plan says
        z, y = body.shape.eye_at
        o = v(0.0, y, z)[None]
        t = S.raycast(body.f, o, X[None], 4 * float(body.Hr.max()), steps=160)[0]
        hit = o[0] + X * t
        n = S.normals(body.f, hit[None])[0]
        n = unit(n * 0.5 + dw * 0.5)
        return hit - n * r * 0.45, n
    o = body.H[None]
    t = S.raycast(body.f, o, dw[None], 4 * float(body.Hr.max()), steps=160)[0]
    hit = body.H + dw * t
    n = S.normals(body.f, hit[None])[0]
    n = unit(n * 0.6 + dw * 0.4)
    c = hit - n * r * 0.5
    return c, n


def eyes(body: Body, azimuth: float, elevation: float, r: float) -> tuple[list[Piece], list[tuple]]:
    c, n = eye_place(body, azimuth, elevation, r)
    nu, nv = 12, 6
    # a sphere whose pole looks out along n
    up = unit(Y - n * float(Y @ n))
    side = np.cross(n, up)
    Vs, UVs = [], []
    for j in range(nv + 1):
        th = math.pi * j / nv          # 0 at the pupil
        for i in range(nu + 1):
            ph = 2 * math.pi * i / nu
            dirn = n * math.cos(th) + (up * math.cos(ph) + side * math.sin(ph)) * math.sin(th)
            Vs.append(c + dirn * r)
            rr = 0.5 * th / math.pi * 2
            UVs.append((0.5 + 0.5 * min(rr, 1) * math.cos(ph), 0.5 + 0.5 * min(rr, 1) * math.sin(ph)))
    V = np.array(Vs, np.float32)
    T = grid_tris(nu, nv, flip=True)
    uv = np.array(UVs, np.float32)
    left = Piece("eye_L", V, T, rect_uv(EYE_RECT, uv[:, 0], uv[:, 1]), rigid("head", len(V)), material=1)
    Vr = V.copy()
    Vr[:, 0] *= -1
    right = Piece("eye_R", Vr, T[:, ::-1].copy(), left.UV.copy(), rigid("head", len(V)), material=1)
    cr = c.copy()
    cr[0] *= -1
    nr_ = n.copy()
    nr_[0] *= -1
    return [left, right], [("eye_L", c, n), ("eye_R", cr, nr_)]


# ---------------------------------------------------------------- tubes (legs, toes)


def tube(points: np.ndarray, radii: np.ndarray, n: int = 6, cap_end: bool = True) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """A round tube along a polyline; returns verts, tris and (around, along) params."""
    P = np.asarray(points, np.float32)
    m = len(P)
    Vs, UVs = [], []
    ref = Y.copy()
    for k in range(m):
        t = unit(P[min(k + 1, m - 1)] - P[max(k - 1, 0)])
        r1 = ref - t * float(ref @ t)
        if np.linalg.norm(r1) < 1e-4:
            r1 = Z - t * float(Z @ t)
        r1 = unit(r1)
        r2 = np.cross(t, r1)
        for i in range(n + 1):
            a = 2 * math.pi * i / n
            Vs.append(P[k] + (r1 * math.cos(a) + r2 * math.sin(a)) * radii[k])
            UVs.append((i / n, k / (m - 1)))
    V = np.array(Vs, np.float32)
    T = grid_tris(n, m - 1, flip=True)
    if cap_end:
        tip = len(V)
        V = np.vstack([V, P[-1][None] + unit(P[-1] - P[-2]) * radii[-1] * 0.5])
        UVs.append((0.5, 1.0))
        base = (m - 1) * (n + 1)
        T = np.vstack([T, np.array([(base + i, tip, base + i + 1) for i in range(n)], np.int32)])
    return V, T, np.array(UVs, np.float32)


@dataclass
class Toes:
    """Plan angles (deg, + = outward) and lengths (share of the middle toe)."""
    angles: tuple = (-24.0, 4.0, 30.0)   # inner (II), middle (III), outer (IV)
    lengths: tuple = (0.72, 1.0, 0.8)
    hallux_angle: float = 186.0          # pointing back, a little inward
    radius: float = 0.075


def legs(body: Body, toes: Toes) -> tuple[list[Piece], dict]:
    """Tarsi and toes (left, then mirrored right). Returns pieces and the toe chains:
    {side: [(bone names, joint positions, plan direction)]} for the rig."""
    s = body.shape
    out, chains = [], {}
    tr = toes.radius * (s.tarsus / 1.8) ** 0.5
    for side, sgn in (("L", 1), ("R", -1)):
        foot = body.foot.copy()
        foot[0] *= sgn
        # heel: straight up from the foot (leaning a little back) into the belly feathers
        dup = unit(v(0.06 * sgn, 1.0, -0.22))
        t = S.raycast(lambda p: -body.f(p), (foot + v(0, tr * 1.2, 0))[None], dup[None], 8.0, steps=200)[0]
        surf = foot + v(0, tr * 1.2, 0) + dup * t
        heel = surf + dup * 0.35
        ankle = foot + v(0, tr * 1.05, -0.02)
        pts = np.stack([ankle + (heel - ankle) * a for a in np.linspace(0, 1, 5)])
        rad = np.array([tr * 1.05, tr * 1.0, tr * 1.0, tr * 1.1, tr * 1.4], np.float32)
        V, T, uv = tube(pts[::-1], rad[::-1], n=6, cap_end=False)
        w_leg = np.ones(len(V), np.float32)
        out.append(Piece(f"tarsus_{side}", V, T, rect_uv(LEG_RECT, uv[:, 0] * 0.3, uv[:, 1]),
                         {f"leg_{side}": w_leg}, meta={"heel": heel, "ankle": ankle}))
        chains[side] = {"heel": heel, "ankle": ankle, "foot": foot, "toes": []}
        # toes: three forward, the hallux back
        specs = [("2", toes.angles[0], toes.lengths[0] * s.toe, 3),
                 ("3", toes.angles[1], toes.lengths[1] * s.toe, 3),
                 ("4", toes.angles[2], toes.lengths[2] * s.toe, 3),
                 ("1", toes.hallux_angle, s.hallux, 2)]
        for k, (tname, ang, ln, nseg) in enumerate(specs):
            a = math.radians(ang)
            pd = v(math.sin(a) * sgn, 0, math.cos(a))
            nsamp = 3 * nseg + 1
            ss = np.linspace(0, 1, nsamp)
            # claw is the last quarter: thinner, curving down
            P = []
            for sv in ss:
                p = foot + pd * (ln * sv) + v(0, tr * 0.95, 0)
                if sv > 0.72:
                    q = (sv - 0.72) / 0.28
                    p = p + v(0, -tr * 0.9 * q * q, 0)
                P.append(p)
            P = np.array(P, np.float32)
            P[0] = P[0] - pd * tr * 0.4
            rr = np.where(ss < 0.72, tr * (0.95 - 0.25 * ss), tr * 0.75 * (1 - (ss - 0.72) / 0.28) * 0.9 + 0.006)
            rr = rr.astype(np.float32)
            V, T, uv = tube(P, rr, n=5)
            # weights: blend between segments at the joints
            bones = [f"toe_{side}{tname}_{j + 1}" for j in range(nseg)]
            along = np.clip(np.r_[uv[:-1, 1], 1.0], 0, 1)
            W = {b: np.zeros(len(V), np.float32) for b in bones}
            seg = along * nseg
            for j, b in enumerate(bones):
                c = j + 0.5
                w = np.clip(1.0 - (np.abs(seg - c) - 0.5) / 0.3, 0, 1)
                if j == 0:
                    w = np.where(seg < c, 1.0, w)
                if j == nseg - 1:
                    w = np.where(seg > c, 1.0, w)
                W[b] = w.astype(np.float32)
            tot = sum(W.values())
            for b in bones:
                W[b] = W[b] / np.maximum(tot, 1e-6)
            u0 = 0.32 + 0.17 * k
            out.append(Piece(f"toe_{side}{tname}", V, T, rect_uv(LEG_RECT, u0 + uv[:, 0] * 0.16, uv[:, 1]), W,
                             meta={"claw": along > 0.72}))
            joints = [foot + pd * (ln * j / nseg) + v(0, tr * 0.95, 0) for j in range(nseg + 1)]
            chains[side]["toes"].append((bones, joints, pd, ln))
    return out, chains


# ---------------------------------------------------------------- feather cards


@dataclass
class Card:
    """One flight feather (or covert row) as a curved card."""
    name: str                 # bone
    parent: str
    base: np.ndarray          # rest base position
    tip: np.ndarray           # rest tip position
    normal: np.ndarray        # rest dorsal normal
    width: float
    slot: tuple
    kind: str                 # primary, secondary, tertial, tail
    index: int
    asym: float = 0.3         # outer vane's share of the width (narrow on primaries)
    tip_shape: float = 0.5    # 0 pointed .. 1 square
    V: np.ndarray | None = None
    T: np.ndarray | None = None
    UV: np.ndarray | None = None


def card_mesh(c: Card, support=None, lift: float = 0.0, side: float = 1.0, nl: int = 5, anchor=None) -> None:
    """Lay the card's vertices: rows along the feather, three columns (outer edge,
    shaft, inner edge), a rounded tip. With a support field, each vertex is pushed
    onto the support's surface (along x) and lifted by `lift`: the folded wing
    hugs the body."""
    ax = c.tip - c.base
    L = float(np.linalg.norm(ax))
    ax = ax / L
    n = unit(c.normal - ax * float(c.normal @ ax))
    wdir = np.cross(ax, n)             # across the feather, toward the outer vane (the leading edge)
    Vs, UVs = [], []
    rows = np.linspace(0, 1, nl + 1)
    for t in rows:
        # width: narrow at the quill, full by a quarter, rounding off at the tip
        wprof = min(1.0, 0.35 + t * 2.6)
        if t > 0.78:
            q = (t - 0.78) / 0.22
            wprof *= math.sqrt(max(0.0, 1 - q * q)) * (1 - 0.45 * (1 - c.tip_shape) * q)
        wprof = max(wprof, 0.06)
        w_out = c.width * c.asym * wprof
        w_in = c.width * (1 - c.asym) * wprof
        shaft = c.base + ax * L * t
        camber = 0.05 * c.width * (1 - t)       # the shaft stands a little proud
        for k, off in enumerate((w_out, 0.0, -w_in)):
            p = shaft + wdir * off * side + n * (camber if k == 1 else 0.0)
            Vs.append(p)
            UVs.append((k / 2.0, t))
    tipp = c.base + ax * L * 1.015
    Vs.append(tipp)
    UVs.append((0.5 * (1 - c.asym) + 0.0, 1.0))
    V = np.array(Vs, np.float32)
    if support is not None:
        V = hug(support, V, lift, anchor)
    T = grid_tris(2, nl, flip=side > 0)
    last = nl * 3
    tip = len(V) - 1
    T = np.vstack([T, np.array([(last, last + 1, tip), (last + 1, last + 2, tip)] if side < 0 else
                               [(last, tip, last + 1), (last + 1, tip, last + 2)], np.int32)])
    c.V, c.T = V, T
    uv = np.array(UVs, np.float32)
    c.UV = rect_uv(c.slot, uv[:, 0], uv[:, 1])


def hug(support, V: np.ndarray, lift: float, anchor=None) -> np.ndarray:
    """Move points (left side) out along x onto the support's surface, plus lift.
    A point whose side view misses the support is first pulled toward `anchor`
    (in the midplane) until it lies over the support."""
    o = V.copy()
    o[:, 0] = 0.0
    if anchor is not None:
        an = np.asarray(anchor, np.float32).copy()
        an[0] = 0.0
        for _ in range(12):
            miss = support(o) >= -0.03
            if not miss.any():
                break
            o[miss] = o[miss] + (an - o[miss]) * 0.12
    d = np.repeat(X[None], len(V), 0)
    inside = support(o) < 0
    t = S.raycast(support, o, d, 6.0, steps=120)
    t = np.where(inside, t, 0.0)
    out = o + d * t[:, None]
    nrm = S.normals(support, out)
    out = out + nrm * lift
    # never inside the body side further than the original
    out[:, 0] = np.maximum(out[:, 0], 0.05 + lift)
    return out.astype(np.float32)


@dataclass
class WingPlan:
    chord: float
    sec_tip: float = 0.60          # where the secondaries' tips lie along the folded wing (share of the chord)
    ter_tip: float = 0.66          # tertials' tips
    pri_tips: tuple = (0.70, 0.75, 0.80, 0.85, 0.90, 0.95, 0.99, 1.0, 0.92)  # P1..P9 tips from the wrist
    width: float = 0.135           # flight feather width (share of the chord)
    covert_len: float = 0.34       # greater coverts' reach back from the wrist (share of the chord)
    up: float = 0.11               # the folded wing's extent above its wrist-tip line (share of the chord)
    down: float = 0.12             # and below it
    fan: float = 1.0


def wing(body: Body, plan: WingPlan) -> dict:
    """The folded left wing. Returns the arm joints (rest), the cards (rest) and the
    covert shell, all in bird space; bird_rig mirrors them for the right wing.

    In the wing's own side-view frame (a: wrist toward the tip, b: up toward the
    back, in chords) the folded wing spans b from -down to +up: primaries along
    the hand, lowest in the stack; secondaries along the forearm, their tips in a
    line under the tertials; tertials on top by the elbow; the coverts' patch
    over the front."""
    c = plan.chord
    W2 = body.wrist
    a = unit(body.wing_tip - W2)
    a[0] = 0
    a = unit(a)
    b = unit(np.cross(X, a))
    if b[1] < 0:
        b = -b
    P = lambda al, be: W2 + a * (al * c) + b * (be * c)
    sup = body.wing_support
    up, dn = plan.up, plan.down
    anchor = P(0.3, -0.02 * c)
    # arm joints in the side plane; x from the support (the shoulder sits inside)
    S2, E2, Wr, Ht = P(0.04, up * 1.1), P(0.30, up * 0.45), P(0.0, 0.0), P(0.24, -dn * 0.3)
    joints = {}
    for nm, p, lift in (("shoulder", S2, -0.35), ("elbow", E2, 0.15), ("wrist", Wr, 0.35), ("hand", Ht, 0.2)):
        joints[nm] = hug(sup, p[None], lift, anchor)[0]
    cards: list[Card] = []
    width = plan.width * c
    # primaries: bases along the hand (P1 at the wrist), P9 deepest and lowest
    for i in range(9):
        g = i / 8.0
        base2 = P(0.02 + 0.2 * g, -dn * (0.45 + 0.15 * g))
        ang = math.radians((-0.5 - 1.5 * g) * plan.fan)
        dirn = unit(a * math.cos(ang) + b * math.sin(ang))
        L = plan.pri_tips[i] * c - float((base2 - W2) @ a)
        cards.append(Card(f"pri_L{i + 1}", "wing_L3", base2, base2 + dirn * L, X, width * (0.88 + 0.06 * (1 - g)),
                          PRI_SLOT(i), "primary", i, asym=0.28 - 0.1 * g, tip_shape=0.55))
    # secondaries: bases along the forearm (S1 at the wrist, low), tips in a line
    for i in range(6):
        f = i / 5.0
        base2 = Wr + (E2 - Wr) * (0.08 + 0.84 * f) + b * (-dn * 0.45 * c * (1 - f) - 0.02 * c * f)
        ang = math.radians((-2.0 + 1.5 * f) * plan.fan)
        dirn = unit(a * math.cos(ang) + b * math.sin(ang))
        L = (plan.sec_tip + 0.012 * f) * c - float((base2 - W2) @ a)
        cards.append(Card(f"sec_L{i + 1}", "wing_L2", base2, base2 + dirn * L, X, width * 1.05,
                          SEC_SLOT(i), "secondary", i, asym=0.4, tip_shape=0.85))
    # tertials: by the elbow, broad, the top of the stack; S9 the smallest and highest
    for i in range(3):
        base2 = E2 + a * (0.015 * c * i) + b * (-0.03 * c + 0.03 * c * i)
        ang = math.radians((0.5 + 1.0 * i) * plan.fan)
        dirn = unit(a * math.cos(ang) + b * math.sin(ang))
        L = (plan.ter_tip - 0.035 * i) * c - float((base2 - W2) @ a)
        cards.append(Card(f"sec_L{7 + i}", "wing_L2", base2, base2 + dirn * L, X, width * (1.25 - 0.08 * i),
                          SEC_SLOT(6 + i), "tertial", i, asym=0.45, tip_shape=0.8))
    # lay them on the support, one layer above the other
    order = [f"pri_L{i}" for i in range(9, 0, -1)] + [f"sec_L{i}" for i in range(1, 7)] + [f"sec_L{i}" for i in (7, 8, 9)]
    lift0, step = 0.03, 0.011
    byname = {cd.name: cd for cd in cards}
    for k, nm in enumerate(order):
        cd = byname[nm]
        card_mesh(cd, sup, lift0 + step * k, anchor=anchor)
        # the card's rest frame: from its laid base to its laid tip; normal = support normal
        cd.base, cd.tip = cd.V[1].copy(), cd.V[-1].copy()
        cd.normal = S.normals(sup, cd.base[None])[0]
    top = lift0 + step * len(order)
    shell = covert_shell(body, plan, a, b, W2, top + 0.012, anchor)
    return {"joints": joints, "cards": cards, "shell": shell, "a": a, "b": b, "top": top}


def covert_shell(body: Body, plan: WingPlan, a, b, W2, lift: float, anchor=None) -> Piece:
    """The wing coverts: a patch over the front of the folded wing, from the bend
    of the wing back over the flight feathers' bases. Its top and front edges tuck
    under the body's feathers; its texture holds the covert rows (and wing bars)."""
    c = plan.chord
    nu, nv = 8, 6
    Vs, UVs = [], []
    for j in range(nv + 1):
        w = j / nv                       # 0 top .. 1 bottom
        for i in range(nu + 1):
            u = i / nu                   # 0 wrist .. 1 back (the greater coverts' tips)
            reach = plan.covert_len * c * (1.0 - 0.35 * w)
            # the bend of the wing is round: the front edge curves back at top and bottom
            front = -0.05 * c + 0.07 * c * (2 * w - 1) ** 2
            al = front + u * (reach - front)
            be = plan.up * c * 0.95 - w * (plan.up + plan.down) * 0.92 * c
            Vs.append(W2 + a * al + b * be)
            UVs.append((u, w))
    uv = np.array(UVs, np.float32)
    V = hug(body.wing_support, np.array(Vs, np.float32), lift, anchor)
    # tuck the front and top edges under the body's feathers
    tuck = np.maximum(1 - uv[:, 0] / 0.25, 0) ** 2 + np.maximum(1 - uv[:, 1] / 0.35, 0) ** 2 * 0.8
    V[:, 0] -= 0.28 * np.minimum(tuck, 1)
    T = grid_tris(nu, nv, flip=True)
    P = Piece("coverts_L", V, T, rect_uv(COVERT_RECT, uv[:, 0], uv[:, 1]), rigid("wing_L2", len(V)))
    P.meta["uv"] = uv
    return P


@dataclass
class TailPlan:
    length: float
    width: float
    notch: float = 0.0             # outer feathers longer (+) / shorter (-), share of the length
    closed_fan: float = 0.7        # degrees between neighbours when closed
    open_fan: float = 11.0         # when spread
    roof: float = 32.0             # outer feathers' roll when closed (degrees)
    drop: float = 0.12             # each pair out lies this much lower (share of a feather's width)


def _rot(axis, ang: float) -> np.ndarray:
    a = unit(axis)
    x, y, z = a
    c, s_, C = math.cos(ang), math.sin(ang), 1 - math.cos(ang)
    return np.array([[c + x * x * C, x * y * C - z * s_, x * z * C + y * s_],
                     [y * x * C + z * s_, c + y * y * C, y * z * C - x * s_],
                     [z * x * C - y * s_, z * y * C + x * s_, c + z * z * C]], np.float32)


def tail(body: Body, plan: TailPlan) -> list[Card]:
    T0, td = body.T, body.tail_dir
    up = unit(np.cross(X, td) * -1)
    if up[1] < 0:
        up = -up
    hidden = plan.length * 0.2
    cards = []
    for side, sgn in (("L", 1), ("R", -1)):
        for i in range(6):
            k = i / 5.0
            ang = math.radians(plan.closed_fan * (i + 0.5)) * sgn
            # rotate the tail direction toward the side about the tail's up
            dirn = unit(td * math.cos(ang) + X * math.sin(ang))
            L = plan.length * (1 + plan.notch * k ** 1.5)
            base = T0 - td * hidden + X * (sgn * (0.03 + 0.035 * i)) - up * (0.008 * i)
            cd = Card(f"tail_{side}{i + 1}", "tail", base, base + dirn * L, up, plan.width,
                      TAIL_SLOT(i), "tail", i, asym=0.5 - 0.25 * k, tip_shape=0.75)
            card_mesh(cd, None, side=sgn)
            # a closed tail folds like a roof: central pair on top, each pair out
            # lies a little lower and rolls its outer edge down
            sh = unit(cd.tip - cd.base)
            roll = math.radians(plan.roof * (0.6 + 0.4 * k)) * sgn
            R = _rot(sh, roll)
            cd.V = (cd.V - base) @ R.T + base - up * (plan.drop * plan.width * i)
            cd.base, cd.tip = cd.V[1].copy(), cd.V[-1].copy()
            cards.append(cd)
    return cards
