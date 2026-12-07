"""A small deciduous garden tree (a crabapple, say) in late spring, for the
edge of the yard: a short trunk, a few scaffold limbs placed by hand so one
reaches into the view, and seeded branches and twigs off those, with leaf
cards on the outer twigs. Everything is in Blender coordinates (Z up, +Y
away from the player).

`Tree.limbs` keeps each branch's centreline so the yard can put perches on
top of real branches and hang feeders from them.
"""

from __future__ import annotations

import math
import random

import bpy  # noqa: F401  (loads mathutils)
from mathutils import Matrix, Quaternion, Vector

import yard_lib as L


class Branch:
    def __init__(self, pts: list[Vector], radii: list[float], depth: int, name: str = ""):
        self.pts = pts
        self.radii = radii
        self.depth = depth
        self.name = name
        self.leafy = True

    def length(self) -> float:
        return sum((self.pts[i + 1] - self.pts[i]).length for i in range(len(self.pts) - 1))

    def at(self, s: float) -> tuple[Vector, Vector, float]:
        """Point, tangent and radius at arc length s."""
        acc = 0.0
        for i in range(len(self.pts) - 1):
            seg = (self.pts[i + 1] - self.pts[i])
            ln = seg.length
            if acc + ln >= s or i == len(self.pts) - 2:
                t = 0.0 if ln < 1e-9 else max(0.0, min(1.0, (s - acc) / ln))
                return self.pts[i] + seg * t, seg.normalized(), self.radii[i] + (self.radii[i + 1] - self.radii[i]) * t
            acc += ln
        return self.pts[-1], (self.pts[-1] - self.pts[-2]).normalized(), self.radii[-1]


def catmull(ctrl: list[Vector], per: int) -> list[Vector]:
    """A smooth curve through control points (Catmull-Rom), `per` points a span."""
    P = [ctrl[0] + (ctrl[0] - ctrl[1])] + list(ctrl) + [ctrl[-1] + (ctrl[-1] - ctrl[-2])]
    out: list[Vector] = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(ctrl[-1].copy())
    return out


def rotate_about(v: Vector, axis: Vector, ang: float) -> Vector:
    return Quaternion(axis.normalized(), ang) @ v


class Tree:
    def __init__(self, seed: int, base: Vector):
        self.r = random.Random(seed)
        self.base = Vector(base)
        self.branches: list[Branch] = []
        self.leaves: list[tuple[Matrix, int, float]] = []  # frame, atlas cell, size

    # -------------------------------------------------------- growth

    def limb(self, ctrl, r0: float, r1: float, depth: int = 1, name: str = "", per: int = 4) -> Branch:
        pts = catmull([Vector(c) for c in ctrl], per)
        n = len(pts)
        radii = [r0 + (r1 - r0) * (i / (n - 1)) ** 0.9 for i in range(n)]
        b = Branch(pts, radii, depth, name)
        self.branches.append(b)
        return b

    def grow(self, start: Vector, d: Vector, length: float, r0: float, depth: int, up: float, wander: float,
             step: float, droop: float = 0.0) -> Branch:
        r = self.r
        pts = [start.copy()]
        d = d.normalized()
        n = max(2, int(length / step))
        for i in range(n):
            t = (i + 1) / n
            d = d + Vector((r.gauss(0, wander), r.gauss(0, wander), r.gauss(0, wander))) + Vector((0, 0, up - droop * t))
            d.normalize()
            pts.append(pts[-1] + d * (length / n))
        radii = [max(0.0025, r0 * (1 - 0.75 * (i / n) ** 1.1)) for i in range(n + 1)]
        b = Branch(pts, radii, depth)
        self.branches.append(b)
        return b

    def ramify(self, parent: Branch, depth: int, maxdepth: int, density: float, start_frac: float = 0.25,
               avoid=None, scale: float = 1.0) -> None:
        """Side branches off `parent`, recursively."""
        r = self.r
        Lp = parent.length()
        if Lp < 0.08:
            return
        spacing = {1: 0.3, 2: 0.17, 3: 0.13}.get(depth, 0.12) / density
        s = Lp * start_frac + r.uniform(0, spacing)
        phase = r.uniform(0, 6.28)
        while s < Lp * 0.96:
            p, t, rad = parent.at(s)
            phase += 2.4
            # a direction off the parent: tilted 35-65 degrees, spun round it
            side = t.cross(Vector((0, 0, 1)))
            if side.length < 1e-3:
                side = Vector((1, 0, 0))
            side.normalize()
            side = rotate_about(side, t, phase)
            ang = math.radians(r.uniform(32, 62))
            d = (t * math.cos(ang) + side * math.sin(ang)).normalized()
            if avoid is not None and avoid(p, d):
                s += spacing * r.uniform(0.7, 1.3)
                continue
            remain = Lp - s
            if depth == 1:
                length = min(remain * r.uniform(0.55, 0.85), 1.1) * scale
            elif depth == 2:
                length = min(remain * r.uniform(0.45, 0.8), 0.6) * scale
            else:
                length = r.uniform(0.08, 0.2) * scale
            if length < 0.06:
                s += spacing
                continue
            r0 = max(0.003, min(rad * r.uniform(0.45, 0.65), 0.03 / depth))
            up = {1: 0.07, 2: 0.05, 3: 0.02}.get(depth, 0.02)
            droop = {1: 0.06, 2: 0.08, 3: 0.04}.get(depth, 0.04)
            step = {1: 0.14, 2: 0.11, 3: 0.09}.get(depth, 0.09)
            start = p - d * rad * 0.5
            b = self.grow(start, d, length, r0, depth + 1, up, 0.09 + 0.03 * depth, step, droop)
            if depth + 1 <= maxdepth:
                self.ramify(b, depth + 1, maxdepth, density, 0.3, avoid, scale)
            s += spacing * r.uniform(0.7, 1.3)

    # -------------------------------------------------------- foliage

    def foliate(self, density: float = 1.0, size: float = 0.26, min_depth: int = 2, keep_clear=None) -> None:
        """Leaf cards along the outer part of thin branches. `keep_clear(p)`
        returns True where no leaves should go (perches, the view's middle)."""
        r = self.r
        for b in self.branches:
            if b.depth < min_depth or not b.leafy:
                continue
            Lb = b.length()
            s = Lb * (0.35 if b.depth >= 3 else 0.55)
            while s <= Lb + 1e-6:
                p, t, rad = b.at(s)
                if rad < 0.014 and (keep_clear is None or not keep_clear(p)):
                    for _k in range(1 if r.random() < 0.6 else 2):
                        self._card(p, t, size * r.uniform(0.75, 1.2), 0 if r.random() < 0.55 else 1)
                s += r.uniform(0.07, 0.13) / density
            # a card at the tip, pointing on
            p, t, rad = b.at(Lb)
            if keep_clear is None or not keep_clear(p):
                self._card(p, t, size * r.uniform(0.9, 1.2), 0)

    def _card(self, p: Vector, t: Vector, size: float, cell: int) -> None:
        r = self.r
        # grow outward along the twig, tilted up a little, spun at random
        d = (t + Vector((r.gauss(0, 0.5), r.gauss(0, 0.5), r.gauss(0.25, 0.35)))).normalized()
        n = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0.8, 0.6)))
        n = (n - d * n.dot(d)).normalized()
        x = d.cross(n).normalized()
        m = Matrix.Identity(4)
        for i in range(3):
            m[i][0], m[i][1], m[i][2], m[i][3] = x[i], d[i], n[i], p[i]
        self.leaves.append((m, cell, size))

    # -------------------------------------------------------- mesh

    def mesh_parts(self, bark_tile: float = 0.25):
        """(bark part, leaf part) as yard_lib parts."""
        wood = []
        for b in self.branches:
            r0 = b.radii[0]
            n = 10 if r0 > 0.05 else 8 if r0 > 0.025 else 6 if r0 > 0.012 else 4 if r0 > 0.006 else 3
            u_rep = max(1, round(2 * math.pi * r0 / bark_tile))
            # thin things don't need every point
            pts, radii = b.pts, b.radii
            if r0 < 0.008 and len(pts) > 4:
                keep = list(range(0, len(pts), 2))
                if keep[-1] != len(pts) - 1:
                    keep.append(len(pts) - 1)
                pts = [pts[i] for i in keep]
                radii = [radii[i] for i in keep]
            wood.append(L.tube(pts, radii, n=n, caps=False, uv_tile=1.0 / bark_tile, u_rep=u_rep,
                               v0=self.r.random()))
        leaves = []
        for m, cell, size in self.leaves:
            u0 = 0.5 * (cell % 2)
            v0 = 0.5 if cell < 2 else 0.0  # atlas rows: top row is v 0.5..1
            w = size
            h = size
            corners = [(-w / 2, 0), (w / 2, 0), (w / 2, h), (-w / 2, h)]
            pts = [m @ Vector((cx, cy, 0)) for cx, cy in corners]
            uv = ((u0 + 0.002, v0 + 0.002), (u0 + 0.498, v0 + 0.002), (u0 + 0.498, v0 + 0.498), (u0 + 0.002, v0 + 0.498))
            leaves.append(L.quad(*pts, uv=uv))
        return L.merge(*wood), (L.merge(*leaves) if leaves else None)
