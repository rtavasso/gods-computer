"""A perched passerine's shape: landmarks and a signed distance field, from a
species' body plan.

Everything here is in bird space, glTF axes (x = the bird's left, y = up,
z = the way it faces), in centimetres; build_birds.py scales to metres at the
end. The feet stand at the origin. The body is a smooth union of anatomical
masses (head, forehead, jowls, neck, body, breast, belly, rump, undertail,
crest); the folded wing, the tail, the bill, the eyes and the legs are separate
parts placed on the landmarks computed here. The plans were fitted by laying
the side silhouette over reference photographs (see bird_species.py).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

import bird_sdf as S


def v(*a) -> np.ndarray:
    return np.array(a, dtype=np.float32)


def unit(a) -> np.ndarray:
    a = np.asarray(a, dtype=np.float32)
    return a / max(float(np.linalg.norm(a)), 1e-9)


def pitch_dir(deg: float) -> np.ndarray:
    """A direction in the midplane: 0 = forward (+z), +90 = up, -90 = down, 180 = back."""
    a = math.radians(deg)
    return v(0.0, math.sin(a), math.cos(a))


@dataclass
class Shape:
    """A species' body plan: cm for lengths, degrees for angles. Positions are
    (z, y) in the midplane, relative to the feet."""

    length: float                 # beak tip to tail tip along the midline (field-guide length)
    tail: float                   # tail length from where it leaves the body
    bill: float                   # exposed culmen
    bill_depth: float             # at the base
    bill_width: float             # at the base
    tarsus: float
    wing: float                   # folded wing chord, wrist to tip
    B: tuple = (-0.3, 2.6)        # body centre
    body: tuple = (1.75, 2.0, 2.4)  # half width, half height, half length
    tilt: float = 35.0            # body axis above horizontal at the front
    H: tuple = (1.4, 4.7)         # head centre
    head: tuple = (1.2, 1.15, 1.25)  # head radii x, y, z
    head_pitch: float = 4.0       # bill axis below horizontal
    forehead: float = 0.0         # 0 rounded .. 1 flat and sloping
    crest: float = 0.0            # crest length (cm)
    crest_angle: float = 30.0     # crest's rake above the head's backward axis
    crest_r: float = 0.45         # crest base radius (head radii)
    crown: float = 0.0            # lifts the crown's back
    cheek: float = 0.25           # jowl fullness
    breast: float = 1.0
    belly: float = 1.0
    neck: float = 0.75            # neck thickness (head radii)
    rump: float = 1.0             # rump and undertail fullness
    T: tuple = (-3.0, 1.6)        # tail base
    tail_angle: float = -38.0     # tail below horizontal
    tail_w: float = 0.62          # one tail feather's width
    tail_notch: float = 0.0       # outer feathers longer (+) or shorter (-), share of the tail
    leg_spread: float = 0.42      # half the distance between the feet
    toe: float = 1.0              # middle toe with claw
    hallux: float = 0.8
    fluff: float = 1.0            # soft outline noise
    wing_at: tuple = (0.62, 0.30)   # wrist along/up the body (shares of half length/height)
    wing_tip: tuple = (0.0, 0.0)  # nudge the folded wingtip (z, y)
    outline: tuple = ()           # side outline (z, y), traced: replaces the anatomical masses
    width: float = 0.86           # a body section's width over its depth (outline bodies)
    head_width: float = 0.9
    head_cap: float = 0.95           # the head's half width, share of its radius (side view); 0: none
    eye_at: tuple = ()            # eye centre seen from the side (z, y)
    wrist_at: tuple = ()          # bend of the folded wing seen from the side (z, y)
    wtip_at: tuple = ()           # folded wingtip seen from the side (z, y)
    extra: dict = field(default_factory=dict)


@dataclass
class Body:
    shape: Shape
    f: object                     # the body's SDF (cm)
    H: np.ndarray                 # head centre
    Hr: np.ndarray                # head radii (x, y, z)
    Mh: np.ndarray                # head frame (columns: x, up, bill direction)
    B: np.ndarray                 # body centre
    axis: np.ndarray              # body axis (unit, forward-up)
    up: np.ndarray                # body's up
    bill_base: np.ndarray         # centre of the bill's base
    bill_dir: np.ndarray          # unit, along the culmen
    T: np.ndarray                 # tail base (where the rectrices leave the body)
    tail_dir: np.ndarray
    foot: np.ndarray              # left foot (base of the toes, on the perch)
    spine: np.ndarray             # (n, 3) from H to T
    wing_support: object          # SDF the folded wing lies on
    wrist: np.ndarray             # left wrist, midplane (z, y) only; x found on the support
    wing_tip: np.ndarray


def _catmull(points: list[np.ndarray], n: int) -> np.ndarray:
    P = [points[0] * 2 - points[1]] + points + [points[-1] * 2 - points[-2]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(points[-1])
    return np.array(out, dtype=np.float32)


def resample(poly: np.ndarray, n: int) -> np.ndarray:
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(poly, axis=0), axis=1))]
    t = np.linspace(0, d[-1], n)
    return np.stack([np.interp(t, d, poly[:, a]) for a in range(3)], axis=1).astype(np.float32)


def frame_x(z_axis: np.ndarray) -> np.ndarray:
    """A frame whose local x is the bird's x and local z is z_axis (in the midplane)."""
    z = unit(z_axis)
    y = unit(np.cross(z, v(1, 0, 0)))
    return np.stack([v(1, 0, 0), y, z], axis=1)


def build(s: Shape) -> Body:
    """Landmarks and the body's field for a species (cm, feet at the origin)."""
    bw, bh, bl = s.body
    B = v(0.0, s.B[1], s.B[0])
    ax = pitch_dir(s.tilt)
    Mb = frame_x(ax)
    up = Mb[:, 1]
    H = v(0.0, s.H[1], s.H[0])
    Hr = v(*s.head)
    bill_dir = pitch_dir(-s.head_pitch)
    Mh = frame_x(bill_dir)
    T = v(0.0, s.T[1], s.T[0])
    ta = math.radians(s.tail_angle)
    tail_dir = v(0, math.sin(ta), -math.cos(ta))
    k = 0.42 * Hr[0]
    if s.outline:
        return _build_outline(s, B, ax, Mb, up, H, Hr, bill_dir, Mh, T, tail_dir)
    parts = [S.ellipsoid(H, Hr, Mh)]
    # forehead: toward the bill base; flat heads slope straight into the culmen
    fh = H + bill_dir * Hr[2] * 0.5 + Mh[:, 1] * Hr[1] * (0.12 - 0.12 * s.forehead)
    parts.append(S.ellipsoid(fh, v(Hr[0] * 0.6, Hr[1] * (0.58 - 0.2 * s.forehead), Hr[2] * (0.55 + 0.2 * s.forehead)), Mh))
    # jowls and throat under the bill
    jw = H + bill_dir * Hr[2] * 0.22 - Mh[:, 1] * Hr[1] * 0.42
    parts.append(S.ellipsoid(jw, v(Hr[0] * (0.74 + 0.2 * s.cheek), Hr[1] * 0.55, Hr[2] * 0.66), Mh))
    if s.crown > 0:
        cp = H + Mh[:, 1] * Hr[1] * 0.5 - bill_dir * Hr[2] * 0.3
        parts.append(S.ellipsoid(cp, v(Hr[0] * 0.6, Hr[1] * (0.45 + 0.3 * s.crown), Hr[2] * 0.6), Mh))
    # neck: head centre to the body's front top
    nb = B + ax * bl * 0.45 + up * bh * 0.35
    parts.append(S.cone(H - bill_dir * Hr[2] * 0.2, nb, Hr[0] * s.neck, bw * 0.85))
    # body, breast, belly
    parts.append(S.ellipsoid(B, v(bw, bh, bl), Mb))
    br = B + ax * bl * 0.42 - up * bh * 0.2
    parts.append(S.ellipsoid(br, v(bw * 0.94, bh * 0.78 * s.breast, bl * 0.58), Mb))
    bly = B - ax * bl * 0.3 - up * bh * 0.38
    parts.append(S.ellipsoid(bly, v(bw * 0.78, bh * 0.58 * s.belly, bl * 0.6), Mb))
    # rump (upper) and undertail coverts (lower) tapering to the tail base
    rw = 0.42 * s.tail_w / 0.62
    parts.append(S.cone(B - ax * bl * 0.3 + up * bh * 0.2, T - tail_dir * 0.2, bw * 0.72 * s.rump, rw))
    ut = T + tail_dir * min(1.4, 0.24 * s.tail) - Mb[:, 1] * 0.32
    parts.append(S.cone(bly - ax * bl * 0.1, ut, bw * 0.62 * s.rump, 0.2 * s.tail_w / 0.62))
    f = S.union(k, *parts)
    if s.crest > 0:
        base = H + Mh[:, 1] * Hr[1] * 0.55 - bill_dir * Hr[2] * 0.05
        cd = pitch_dir(180 - s.crest_angle)
        tip = base + cd * s.crest
        f = S.union(0.32 * Hr[0], f, S.cone(base, tip, Hr[0] * s.crest_r, Hr[0] * 0.08))
    amp = 0.03 * s.fluff
    f_final = S.displace(f, lambda p: amp * S.vnoise(p, 2.4, 7))
    # bill base: where the bill axis leaves the face
    o = (H + Mh[:, 1] * (-0.1 * Hr[1]))[None]
    t = S.raycast(f, o, bill_dir[None], 4 * Hr[2], steps=200)[0]
    bill_base = o[0] + bill_dir * (t - 0.12 * s.bill_depth)
    # spine: from the head centre straight down through the neck to the body, then
    # along the body to the tail base. Kept nearly straight so the loft's sections
    # never cross; the head's front is closed by a half-sphere of rays from H.
    hb = B + (H - B) * 0.5
    spine = _catmull([H, hb, B + up * 0.05, B - ax * bl * 0.5 + up * 0.08, T - tail_dir * 0.3 - up * 0.05], 24)
    spine = resample(spine, 300)
    foot = v(s.leg_spread, 0.0, 0.0)
    # folded wing: wrist on the breast's side, tip over the tail
    wrist = B + ax * bl * s.wing_at[0] + up * bh * s.wing_at[1]
    wtip = wrist + unit(-ax * 0.8 + tail_dir * 0.6 + v(0, -0.05, 0)) * s.wing * 0.97 + v(0, s.wing_tip[1], s.wing_tip[0])
    tip_c = wtip + v(0, -0.15, 0.3)
    support = S.union(0.8, S.ellipsoid(B, v(bw * 1.0, bh * 1.0, bl * 1.0), Mb),
                      S.cone(B - ax * bl * 0.1 + up * bh * 0.25, tip_c, bw * 0.75, 0.22))
    return Body(s, f_final, H, Hr, Mh, B, ax, up, bill_base, bill_dir, T, tail_dir, foot, spine,
                support, wrist, wtip)


def _finish(s: Shape, f, B, ax, Mb, up, H, Hr, bill_dir, Mh, T, tail_dir, wrist, wtip) -> Body:
    """Landmarks shared by both kinds of body: bill base, spine, foot, wing support."""
    bw, bh, bl = s.body
    o = (H + Mh[:, 1] * (-0.1 * Hr[1]))[None]
    t = S.raycast(f, o, bill_dir[None], 4 * Hr[2], steps=200)[0]
    bill_base = o[0] + bill_dir * (t - 0.08 * s.bill_depth)
    hb = B + (H - B) * 0.5
    spine = _catmull([H, hb, B + up * 0.05, B - ax * bl * 0.5 + up * 0.08, T - tail_dir * 0.3 - up * 0.05], 24)
    spine = resample(spine, 300)
    foot = v(s.leg_spread, 0.0, 0.0)
    tip_c = wtip + v(0, -0.15, 0.3)
    support = S.union(0.8, S.offset(f, -0.02),
                      S.cone(B - ax * bl * 0.1 + up * bh * 0.25, tip_c, bw * 0.6, 0.22))
    return Body(s, f, H, Hr, Mh, B, ax, up, bill_base, bill_dir, T, tail_dir, foot, spine,
                support, wrist, wtip)


def _build_outline(s: Shape, B, ax, Mb, up, H, Hr, bill_dir, Mh, T, tail_dir) -> Body:
    """A body inflated from its traced side outline (see bird_sdf.inflate)."""
    poly = S.closed_spline(np.array(s.outline, np.float64), 10)
    hz, hy, hr = float(H[2]), float(H[1]), float(Hr[1])

    def width(z, y):
        d = np.hypot(z - hz, y - hy) / hr
        t = np.clip((d - 1.0) / 0.6, 0, 1)
        return s.width + (s.head_width - s.width) * (1 - t * t * (3 - 2 * t))

    def cap(z, y):
        # a head is about as wide as it is deep: the side outline's thickness at
        # the eye includes the throat, so the head's half width is capped
        d = np.hypot(z - hz, y - hy) / hr
        return hr * s.head_cap + np.maximum(d - 0.95, 0) ** 1.5 * hr * 1.6

    f0, W, D = S.inflate(poly, width, cap=cap if s.head_cap else None)
    parts = [f0]
    if "face" in s.extra:
        # keeps the face round where a deep bill meets it
        fz, fy = s.extra["face"]
        fc = v(0.0, fy, fz) - bill_dir * 0.5 * s.bill_depth
        parts.append(S.ellipsoid(fc, v(s.bill_width * 0.66, s.bill_depth * 0.62, s.bill_depth * 0.42), Mh))
    f = S.union(0.12, *parts) if len(parts) > 1 else f0
    amp = 0.025 * s.fluff
    f = S.displace(f, lambda p: amp * S.vnoise(p, 2.4, 7))
    wrist = v(0.0, s.wrist_at[1], s.wrist_at[0])
    wtip = v(0.0, s.wtip_at[1], s.wtip_at[0])
    return _finish(s, f, B, ax, Mb, up, H, Hr, bill_dir, Mh, T, tail_dir, wrist, wtip)


@dataclass
class Trace:
    """Landmarks traced by eye off a side-on reference photo, in the photo's pixels
    (the photo is only looked at; these numbers are all the model keeps of it).
    outline: the body without bill, tail and legs, the folded wing included but
    not the wingtips past the rump, as a closed curve."""
    ref: str
    foot: tuple                   # where the toes meet the perch, under the body
    outline: tuple
    bill_tip: tuple
    culmen_base: tuple            # where the culmen leaves the forehead feathers
    gape: tuple                   # lower edge of the bill's base
    eye: tuple
    head: tuple                   # head centre x, y and radius
    tail_base: tuple              # where the rectrices leave the rump (on the tail's axis)
    tail_tip: tuple
    wrist: tuple                  # bend of the folded wing
    wing_tip: tuple
    ppc: float = 24.0             # pixels per cm (only a starting scale: assemble sets the length)
    flip: bool = False            # the bird faces left in the photo

    def cm(self, p) -> tuple:
        """Photo pixels -> bird space (z, y) in cm, the feet at the origin."""
        sg = -1.0 if self.flip else 1.0
        return (sg * (p[0] - self.foot[0]) / self.ppc, (self.foot[1] - p[1]) / self.ppc)


def shape_from_trace(tr: Trace, length: float, **kw) -> Shape:
    """A Shape whose outline and landmarks come from a trace; kw sets the rest."""
    cm = tr.cm

    def vec(a, b):
        pa, pb = np.array(cm(a)), np.array(cm(b))
        return pb - pa

    outline = tuple(cm(p) for p in tr.outline)
    hz, hy = cm(tr.head[:2])
    hr = tr.head[2] / tr.ppc
    base = ((tr.culmen_base[0] + tr.gape[0]) / 2, (tr.culmen_base[1] + tr.gape[1]) / 2)
    bv = vec(base, tr.bill_tip)
    bill = float(np.linalg.norm(vec(tr.culmen_base, tr.bill_tip)))
    depth = float(np.linalg.norm(vec(tr.culmen_base, tr.gape)))
    head_pitch = -math.degrees(math.atan2(bv[1], bv[0]))
    tv = vec(tr.tail_base, tr.tail_tip)
    tail_vis = float(np.linalg.norm(tv))
    tail_angle = math.degrees(math.atan2(tv[1], -tv[0]))
    # the body proper: the outline less the head, its centre and principal axes
    poly = S.closed_spline(np.array(outline), 10)
    lo, hi = poly.min(0), poly.max(0)
    zz, yy = np.meshgrid(np.linspace(lo[0], hi[0], 120), np.linspace(lo[1], hi[1], 120))
    q = np.stack([zz.ravel(), yy.ravel()], 1)
    inside = (S.poly_sdist(poly, q) > 0) & (np.hypot(q[:, 0] - hz, q[:, 1] - hy) > 1.25 * hr)
    pts = q[inside]
    c = pts.mean(0)
    ev, evec = np.linalg.eigh(np.cov((pts - c).T))
    major = evec[:, 1] if evec[1, 1] >= 0 else -evec[:, 1]
    if major[0] < 0 and major[1] < 0.3:
        major = -major
    tilt = math.degrees(math.atan2(major[1], major[0]))
    bl, bh = 2 * math.sqrt(ev[1]), 2 * math.sqrt(ev[0])
    args = dict(length=length, tail=tail_vis / 0.8, bill=bill, bill_depth=depth, tarsus=1.7,
                wing=float(np.linalg.norm(vec(tr.wrist, tr.wing_tip))),
                B=(float(c[0]), float(c[1])), body=(bh * 0.86, bh, bl), tilt=tilt,
                H=(hz, hy), head=(hr * 0.9, hr, hr * 1.05), head_pitch=head_pitch,
                T=cm(tr.tail_base), tail_angle=tail_angle, outline=outline,
                eye_at=cm(tr.eye), wrist_at=cm(tr.wrist), wtip_at=cm(tr.wing_tip),
                extra={"face": cm(base)})
    args.update(kw)
    if "bill_width" not in kw:
        args["bill_width"] = depth * 0.85
    return Shape(**args)


def silhouette_points(body: Body) -> dict:
    """Points that bound the bird in side view, for lining it up over a photo."""
    s = body.shape
    return {"bill_tip": body.bill_base + body.bill_dir * s.bill,
            "tail_tip": body.T + body.tail_dir * tail_visible(s)}


def tail_visible(s: Shape) -> float:
    """The tail beyond the coverts: a fifth of a passerine's tail (as measured, from the
    pygostyle) is hidden under them."""
    return s.tail * 0.8
