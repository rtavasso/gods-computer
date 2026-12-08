"""Plants built as geometry, for the ones close enough to need it (or that a
bird stands on): the meadow's dry teasel and mullein seedheads and purple
coneflowers, the pond's cattails. Each returns a list of (part, key), where
key names the material the place maps it to, and the spots a bird can
stand on. Blender coordinates (Z up, +Y away from the player).

Sizes from the plants: teasel (Dipsacus) 1.2-2 m, heads 5-9 cm by 3-4 cm
with long upcurved bracts, a candelabra of smaller heads below the main one;
common mullein (Verbascum thapsus) a stout 1.2-2 m stalk, its top third to
half a dense club of seed capsules 3-5 cm across, a rosette of big woolly
leaves at its foot; purple coneflower 0.6-1.2 m, a 3-4 cm orange-brown dome
with drooping rays 4-6 cm long; common cattail (Typha latifolia) 1.5-2.5 m,
its brown spike 15-25 cm by 2.5-3 cm with a bare tip above, strap leaves
1-2 cm wide as tall as the stem.
"""

from __future__ import annotations

import math
import random

from mathutils import Vector

import place_lib as P
import yard_lib as L

UP = Vector((0, 0, 1))


def _perp(d: Vector) -> Vector:
    s = d.cross(Vector((0, 0, 1)))
    if s.length < 1e-4:
        s = Vector((1, 0, 0))
    return s.normalized()


def ovoid(c: Vector, axis: Vector, h: float, rad: float, n: int = 10, rings: int = 8, uv_rep=(2.0, 1.0),
          shape: float = 0.8, lump=None) -> L.Part:
    """An egg/club shape from c along axis, `h` long, `rad` at its widest,
    closed at both ends, UVs round (u) and along (v)."""
    prof = []
    for k in range(rings + 1):
        t = k / rings
        rr = rad * math.sin(math.pi * (0.04 + 0.92 * t)) ** shape * (1.0 - 0.18 * t)
        prof.append((max(rr, 0.0015), h * t))
    m = L.frame(c, axis)
    part = L.lathe(prof, n, (0, 0, 0), uv_scale=uv_rep, close_top=True, close_bottom=True,
                   wobble=lump)
    return L.xmat(part, m)


def spikes(c: Vector, axis: Vector, h: float, rad: float, r: random.Random, count: int, length: float) -> L.Part:
    """Small fins standing out of an ovoid's surface, for a spiny outline."""
    ax = axis.normalized()
    s1 = _perp(ax)
    s2 = ax.cross(s1)
    parts = []
    for _ in range(count):
        t = r.uniform(0.1, 0.92)
        a = r.uniform(0, 2 * math.pi)
        rr = rad * math.sin(math.pi * (0.04 + 0.92 * t)) ** 0.8 * (1 - 0.18 * t)
        out = s1 * math.cos(a) + s2 * math.sin(a)
        p = c + ax * (h * t) + out * rr * 0.92
        d = (out + ax * 0.55).normalized()
        w = out.cross(d).normalized() * 0.0016
        tip = p + d * length * r.uniform(0.7, 1.2)
        parts.append(([p - w, p + w, tip], [(0, 1, 2)], [((0.1, 0.1), (0.2, 0.1), (0.15, 0.3))]))
    return L.merge(*parts)


# ---------------------------------------------------------------- teasel


def teasel(base: Vector, height: float, seed: int, lean: Vector | None = None, heads: int = 3,
           lod: int = 0) -> tuple[list, list]:
    """A dry teasel: a ridged stem, opposite pairs of dead leaves, and a
    candelabra of spiny heads with upcurved bracts. Returns (parts, tops):
    tops are (point on top of a head, its axis). `lod` 1 for plants a few
    metres off: fewer sides, spines and bracts."""
    r = random.Random(seed)
    lean = lean if lean is not None else Vector((r.gauss(0, 0.05), r.gauss(0, 0.05), 1))
    parts: list = []
    tops: list = []
    d = (lean + Vector((0, 0, 0))).normalized()
    top = base + d * height
    mid = base + d * height * 0.5 + Vector((r.gauss(0, 0.02), r.gauss(0, 0.02), 0))
    pts = P.bezier(base, mid, top, 8)
    parts.append((P.stem(pts, 0.0085, 0.0045, n=5 - lod, uv_tile=6.0), "drystem"))
    # dead leaves in opposite pairs, drooping
    for f in (0.22, 0.45):
        p = pts[int(f * 8)]
        a0 = r.uniform(0, math.pi)
        for k in (0, 1):
            a = a0 + k * math.pi
            out = Vector((math.cos(a), math.sin(a), 0))
            Ll = r.uniform(0.14, 0.24)
            bend = Vector((0, 0, -0.9)) + out * 0.2
            parts.append((P.blade(p, (out + Vector((0, 0, 0.6))).normalized(), Ll, 0.035, bend, Vector((0, 0, 1)).cross(out).normalized(),
                                  (0.0, 0.0, 1.0, 1.0), segs=4 - lod), "drystem"))

    def head(c: Vector, ax: Vector, hh: float, rad: float) -> None:
        parts.append((ovoid(c, ax, hh, rad, 10 - 3 * lod, 8 - 3 * lod, (2.0, 2.0)), "teasel"))
        parts.append((spikes(c, ax, hh, rad, r, 34 - 18 * lod, 0.008), "teasel"))
        # the bracts: thin, upcurved, from below the head
        s1 = _perp(ax)
        s2 = ax.cross(s1)
        for i in range(int(r.uniform(6, 9)) - 2 * lod):
            a = 2 * math.pi * i / 8 + r.gauss(0, 0.2)
            out = s1 * math.cos(a) + s2 * math.sin(a)
            Lb = hh * r.uniform(0.9, 1.5)
            parts.append((P.blade(c + ax * 0.004, (out * 0.9 + ax * 0.3).normalized(), Lb, 0.004, ax * 0.9 - out * 0.15,
                                  out.cross(ax).normalized(), (0.0, 0.0, 1.0, 1.0), segs=3 - lod), "drystem"))
        tops.append((c + ax * hh, ax))

    hh0 = r.uniform(0.065, 0.085)
    head(top, d, hh0, r.uniform(0.019, 0.023))
    # side branches from the top node, rising, each with a smaller head
    node = pts[6]
    for k in range(heads - 1):
        a = r.uniform(0, 2 * math.pi) if k == 0 else a + math.pi + r.gauss(0, 0.4)
        out = Vector((math.cos(a), math.sin(a), 0))
        Lb = r.uniform(0.14, 0.3)
        e = node + out * Lb * 0.45 + d * Lb * 0.95
        bp = P.bezier(node, node + out * Lb * 0.35 + d * Lb * 0.2, e, 5)
        parts.append((P.stem(bp, 0.0045, 0.003, n=4 - lod, uv_tile=6.0), "drystem"))
        ax = (e - bp[-2]).normalized()
        head(e, ax, hh0 * r.uniform(0.6, 0.8), 0.016)
    return parts, tops


# ---------------------------------------------------------------- mullein


def mullein(base: Vector, height: float, seed: int, branches: int = 1, rosette: bool = True,
            lod: int = 0) -> tuple[list, list]:
    """Common mullein in its second autumn: a stout, dead-brown stalk whose
    upper part is a dense club of seed capsules, maybe a side spike or two,
    and the grey woolly rosette at its foot. tops: (spike tip, axis)."""
    r = random.Random(seed)
    parts: list = []
    tops: list = []
    d = Vector((r.gauss(0, 0.04), r.gauss(0, 0.04), 1)).normalized()
    top = base + d * height
    s0 = 0.55 + r.uniform(-0.05, 0.08)
    pts = P.bezier(base, base + d * height * 0.5 + Vector((r.gauss(0, 0.03), r.gauss(0, 0.03), 0)), top, 12)
    k0 = int(s0 * 12)
    parts.append((P.stem(pts[:k0 + 1], 0.014, 0.011, n=6 - 2 * lod, uv_tile=5.0), "drystem_dark"))

    def club(ps: list, r0: float, r1: float) -> None:
        n = len(ps)
        radii = []
        for i in range(n):
            t = i / (n - 1)
            radii.append((r0 + (r1 - r0) * t) * (1 + 0.12 * math.sin(i * 2.1 + seed)) * (0.35 if i == n - 1 else 1.0))
        parts.append((L.tube(ps, radii, n=8 - 2 * lod, caps=True, uv_tile=7.0, u_rep=2), "mullein"))

    # the club: resample the top part finely
    club(P.bezier(pts[k0], pts[k0] + (top - pts[k0]) * 0.5 + Vector((r.gauss(0, 0.01), r.gauss(0, 0.01), 0)), top + d * 0.01, 10),
         0.024, 0.012)
    tops.append((top + d * 0.012, d))
    for b in range(branches):
        a = r.uniform(0, 2 * math.pi)
        out = Vector((math.cos(a), math.sin(a), 0))
        st = pts[k0 + 1]
        Lb = r.uniform(0.25, 0.45)
        e = st + out * Lb * 0.35 + d * Lb
        bp = P.bezier(st, st + out * Lb * 0.35, e, 8)
        club(bp, 0.015, 0.009)
        tops.append((e, (e - bp[-2]).normalized()))
    # small leaves running down the lower stalk
    for i in range(5):
        p = pts[1 + i * 2]
        a = r.uniform(0, 2 * math.pi)
        out = Vector((math.cos(a), math.sin(a), 0))
        parts.append((P.blade(p, (out + d * 1.4).normalized(), r.uniform(0.08, 0.14), 0.035, -d * 0.15, d.cross(out).normalized(),
                              (0.0, 0.0, 1.0, 1.0), segs=3), "drystem_dark"))
    if rosette:
        for i in range(9):
            a = 2 * math.pi * i / 9 + r.gauss(0, 0.15)
            out = Vector((math.cos(a), math.sin(a), 0))
            Ll = r.uniform(0.22, 0.34)
            parts.append((P.blade(base + Vector((0, 0, 0.02)) + out * 0.02, (out + Vector((0, 0, 0.45))).normalized(), Ll, 0.09,
                                  Vector((0, 0, -0.35)), Vector((0, 0, 1)).cross(out).normalized(), (0.0, 0.0, 1.0, 1.0), segs=4 - lod),
                          "mullein_leaf"))
    return parts, tops


# ---------------------------------------------------------------- coneflower


def coneflower(base: Vector, height: float, seed: int) -> list:
    """A purple coneflower stem with a few leaves and its head."""
    r = random.Random(seed)
    parts: list = []
    d = Vector((r.gauss(0, 0.08), r.gauss(0, 0.08), 1)).normalized()
    top = base + d * height
    pts = P.bezier(base, base + d * height * 0.5 + Vector((r.gauss(0, 0.03), r.gauss(0, 0.03), 0)), top, 6)
    parts.append((P.stem(pts, 0.0035, 0.0028, n=4, uv_tile=6.0), "greenstem"))
    for i in range(3):
        p = pts[1 + i]
        a = r.uniform(0, 2 * math.pi)
        out = Vector((math.cos(a), math.sin(a), 0))
        parts.append((P.blade(p, (out + d * 0.8).normalized(), r.uniform(0.09, 0.14), 0.02, out * 0.1 - d * 0.1,
                              d.cross(out).normalized(), (0.0, 0.0, 1.0, 1.0), segs=3), "greenstem"))
    cone = [(0.004, 0.0), (0.014, 0.004), (0.016, 0.012), (0.012, 0.02), (0.006, 0.026), (0.001, 0.028)]
    parts.append((L.xmat(L.lathe(cone, 10, close_bottom=True), L.frame(top, d)), "cone"))
    for i in range(13):
        a = 2 * math.pi * i / 13 + r.gauss(0, 0.08)
        out = Vector((math.cos(a), math.sin(a), 0))
        p = top + d * 0.006 + out * 0.012
        parts.append((P.blade(p, (out - d * 0.25).normalized(), r.uniform(0.04, 0.055), 0.011, -d * 0.6,
                              d.cross(out).normalized(), (0.0, 0.0, 1.0, 1.0), segs=3), "ray"))
    return parts


# ---------------------------------------------------------------- cattail


def cattail(base: Vector, height: float, seed: int, spike: bool = True, lean: Vector | None = None, tip: bool = True,
            leaf=(0.65, 1.05)) -> tuple[list, list]:
    """A cattail shoot: strap leaves sheathing the stem and arching out, and
    (if flowering) the round stem with its brown spike and bare tip.
    tops: (top of the spike, axis), and a spot on the stem below it."""
    r = random.Random(seed)
    parts: list = []
    tops: list = []
    d = (lean if lean is not None else Vector((r.gauss(0, 0.05), r.gauss(0, 0.05), 1))).normalized()
    nl = r.randint(5, 8)
    for i in range(nl):
        a = r.uniform(0, 2 * math.pi)
        out = Vector((math.cos(a), math.sin(a), 0))
        Ll = height * r.uniform(*leaf)
        lean_out = r.uniform(0.05, 0.25)
        parts.append((P.blade(base + out * 0.01, (d + out * lean_out).normalized(), Ll, r.uniform(0.014, 0.022),
                              out * r.uniform(0.15, 0.45) - Vector((0, 0, 0.1)), d.cross(out).normalized(),
                              (0.0, 0.0, 1.0, 1.0), segs=5), "cattail_leaf"))
    if spike:
        top = base + d * height
        pts = P.bezier(base, base + d * height * 0.5, top, 8)
        parts.append((P.stem(pts, 0.006, 0.004, n=5, uv_tile=4.0), "cattail_stem"))
        sl = r.uniform(0.15, 0.22)
        s0 = top - d * (sl + 0.12)
        sp = [s0 + d * (sl * t) for t in (0, 0.08, 0.5, 0.92, 1.0)]
        parts.append((L.tube(sp, [0.006, 0.0135, 0.015, 0.0135, 0.006], n=8, caps=True, uv_tile=5.0, u_rep=2), "cattail_spike"))
        if tip:
            parts.append((P.stem([s0 + d * sl, top], 0.003, 0.0015, n=4), "cattail_stem"))
        tops.append((s0 + d * (sl + 0.002), d))
    return parts, tops
