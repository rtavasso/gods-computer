"""Helpers shared by the three habitats you can build (step 6: the meadow,
the pond, the woods), each its own first-person place like the yard.

Blender coordinates throughout (Z up, +Y away from the player, eyes at
(0, 0, 1.6)); the exported file is Y up with the player looking down -Z,
exactly like yard.glb (see yard_scene and yard_lib, reused here unchanged).

- `Mats` registers each material with what it is painted with, so the
  `Tracer` can tell what a ray really sees: an alpha-cut card's clear parts
  let it through. The tracer checks that a perch is in plain sight from the
  eyes, and paints the pond's reflection.
- `Perches` collects perches by stage (tree, fence, hedge, near, ground) and
  writes them as Perch_<stage>_<n> empties numbered left to right, the way
  the yard does; `slot()` writes Slot_product / Slot_bag.
- `cards()`, `far_line()`, `grid_ground()`: cutout cards, the distant tree
  line (FarTrees, FarTreeLine: the scene draws those as 'far'), ground.
"""

from __future__ import annotations

import math
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils import geometry as mgeo

import yard_lib as L

EYE = Vector((0.0, 0.0, 1.6))
# the seed hand's palm (glTF (-0.13, 1.28, -0.42))
PALM = Vector((-0.13, 0.42, 1.28))
# the game's eyes at rest (game.ts REST_PITCH, REST_YAW, REST_VFOV): a little
# down and a little left, toward the seed hand; 16:10 is the frame judged
PITCH = 0.27
YAW = 0.11
VFOV = math.radians(58.0)
ASPECT = 1.6
STAGES = ("tree", "fence", "hedge", "near", "ground")


# ---------------------------------------------------------------- noise (as yard_scene's)


def _hash(ix: int, iy: int, iz: int, seed: int) -> float:
    h = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791) ^ (seed * 2654435761)
    h &= 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def vnoise(x: float, y: float, z: float, seed: int = 0) -> float:
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - ix, y - iy, z - iz
    ux, uy, uz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
    out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (ux if dx else 1 - ux) * (uy if dy else 1 - uy) * (uz if dz else 1 - uz)
                out += w * _hash(ix + dx, iy + dy, iz + dz, seed)
    return out * 2 - 1


def fbm3(p, seed: int = 0, octaves: int = 3, freq: float = 1.0) -> float:
    a, f, s = 1.0, freq, 0.0
    for o in range(octaves):
        s += a * vnoise(p[0] * f, p[1] * f, p[2] * f, seed + o * 17)
        a *= 0.5
        f *= 2.03
    return s


# ---------------------------------------------------------------- the view


def project(p: Vector, aspect: float = ASPECT, vfov: float = VFOV):
    """Screen position of p for the game camera: (x, y) in -1..1 across the
    frame, and depth; None if behind."""
    cy, sy = math.cos(YAW), math.sin(YAW)
    f = Vector((-sy * math.cos(PITCH), cy * math.cos(PITCH), -math.sin(PITCH)))
    u = Vector((-sy * math.sin(PITCH), cy * math.sin(PITCH), math.cos(PITCH)))
    rgt = Vector((cy, sy, 0.0))
    d = p - EYE
    z = d.dot(f)
    if z <= 0.05:
        return None
    th = math.tan(vfov / 2)
    return d.dot(rgt) / z / (th * aspect), d.dot(u) / z / th, z


def in_view(p: Vector, margin: float = 0.9, aspect: float = ASPECT) -> bool:
    s = project(p, aspect)
    return s is not None and abs(s[0]) < margin and abs(s[1]) < margin


def toward_player(p: Vector) -> Vector:
    d = EYE - p
    d.z = 0
    return d.normalized()


def near_eye_line(q: Vector, target: Vector, deg: float) -> bool:
    """q is within `deg` degrees of the line from the eyes to `target` (and
    nearer than it plus a little)."""
    v = q - EYE
    t = target - EYE
    if v.length < 1e-6 or v.length > t.length + 0.3:
        return False
    return v.normalized().dot(t.normalized()) > math.cos(math.radians(deg))


def on_sight_line(q: Vector, target: Vector, lateral: float, frm: Vector = EYE) -> bool:
    """q lies within `lateral` metres of the segment from `frm` (the eyes)
    to `target`, short of the target."""
    t = target - frm
    L2 = t.length_squared
    if L2 < 1e-9:
        return False
    s = (q - frm).dot(t) / L2
    if s <= 0.02 or s >= 1.0:
        return False
    return (frm + t * s - q).length < lateral


def stage_ok(p: Vector, stage: str) -> bool:
    """Where each approach stage may stand (the bounds the tests hold the
    yard and the places to, with a little margin): far stages 1.6-7.8 m
    ahead, 0.25-3.4 m up and within 38 degrees of straight ahead; near
    stems 0.85-1.55 m from the palm, near its height, left of it; ground on
    the ground 1.6-5.8 m ahead, within 28 degrees and 16 below the eyes."""
    d = p - EYE
    h = math.degrees(math.atan2(d.x, d.y))
    v = math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))
    if stage in ("tree", "fence", "hedge"):
        return 1.6 < p.y < 7.8 and 0.25 < p.z < 3.4 and abs(h) < 38
    if stage == "near":
        q = (p - PALM).length
        return 0.85 < q < 1.55 and abs(p.z - PALM.z) < 0.32 and p.x < PALM.x - 0.02 and h > -38
    if stage == "ground":
        return abs(p.z) < 0.045 and 1.6 < p.y < 5.8 and abs(h) < 28 and v < -16
    return False


def sight_clear(points: list, spots: list = (), palm_deg: float = 13.0):
    """A test for cards (p, d, size) -> True where a card would hide the
    hand, stand on or in front of a perch in `points`, or on a spot in
    `spots` [(centre, radius)]."""
    pts = [q.copy() for q in points]

    def clear(p: Vector, d: Vector, size: float) -> bool:
        top = p + d * size
        mid = p + d * size * 0.55
        if near_eye_line(mid, PALM, palm_deg) or near_eye_line(top, PALM, palm_deg):
            return True
        for c, rad in spots:
            if (Vector((p.x, p.y, 0)) - Vector((c.x, c.y, 0))).length < rad:
                return True
        for q in pts:
            if (Vector((p.x, p.y, 0)) - Vector((q.x, q.y, 0))).length < 0.28 and top.z > q.z - 0.3:
                return True
            e2q = q - EYE
            dist = e2q.length
            t = (p - EYE).dot(e2q) / (dist * dist)
            if 0.05 < t < 1.0:
                c = EYE + e2q * t
                lateral = math.hypot(c.x - p.x, c.y - p.y)
                if lateral < size * 0.45 + 0.08 and c.z < top.z + 0.08:
                    return True
        return False

    return clear


# ---------------------------------------------------------------- materials


class Mats:
    """Materials, each remembered with its painted image (or flat colour), so
    a ray can be coloured and an alpha-cut card seen through."""

    def __init__(self) -> None:
        self.info: dict[str, tuple] = {}

    def add(self, name: str, arr: np.ndarray | None = None, quality: int = 76, color=(1.0, 1.0, 1.0),
            rough: float = 0.9, clip: bool = False, double: bool = False, img_name: str | None = None,
            metal: float = 0.0):
        img = None
        key = img_name or name
        if arr is not None:
            img = bpy.data.images.get(key) if key in L.TEXTURES else None
            if img is None:
                img = L.texture(key, arr, quality)
        m = L.pbr(name, color=color, tex=img, rough=rough, clip=clip, double=double, metal=metal)
        self.info[m.name] = (key if arr is not None else None, tuple(color), clip)
        return m

    def sample(self, mat_name: str, u: float, v: float):
        """(r, g, b) 0..255 and alpha 0..1 of a material at a texture coordinate."""
        key, tint, clip = self.info.get(mat_name, (None, (0.5, 0.5, 0.5), False))
        if key is None:
            return np.array(tint) * 255.0, 1.0
        arr = L.TEXTURES[key][0]
        h, w = arr.shape[:2]
        x = int((u % 1.0) * w) % w
        y = int((1.0 - (v % 1.0)) * h) % h
        px = arr[y, x].astype(np.float64)
        a = px[3] / 255.0 if arr.shape[2] == 4 else 1.0
        return px[:3] * np.array(tint), a


# ---------------------------------------------------------------- what a ray sees


class Tracer:
    """Rays against the built scene that see through an alpha-cut card's clear
    parts. Build it once everything is in the scene."""

    def __init__(self, mats: Mats, skip: tuple[str, ...] = ()):
        self.mats = mats
        self.skip = set(skip)
        self.dg = bpy.context.evaluated_depsgraph_get()
        self.cache: dict[str, tuple] = {}

    def _data(self, ob):
        d = self.cache.get(ob.name)
        if d is None:
            me = ob.data
            mw = ob.matrix_world
            n = len(me.vertices)
            co = np.empty(n * 3)
            me.vertices.foreach_get("co", co)
            co = co.reshape(-1, 3)
            M = np.array(mw)
            co = co @ M[:3, :3].T + M[:3, 3]
            ls = np.empty(len(me.polygons), np.int64)
            lt = np.empty(len(me.polygons), np.int64)
            mi = np.empty(len(me.polygons), np.int64)
            me.polygons.foreach_get("loop_start", ls)
            me.polygons.foreach_get("loop_total", lt)
            me.polygons.foreach_get("material_index", mi)
            lv = np.empty(len(me.loops), np.int64)
            me.loops.foreach_get("vertex_index", lv)
            uv = np.zeros(len(me.loops) * 2)
            if me.uv_layers:
                me.uv_layers[0].data.foreach_get("uv", uv)
            uv = uv.reshape(-1, 2)
            names = [m.name if m else "" for m in me.materials]
            d = (co, ls, lt, mi, lv, uv, names)
            self.cache[ob.name] = d
        return d

    def look(self, ob, poly: int, p: Vector):
        """Colour and alpha of object `ob`'s polygon at world point p."""
        co, ls, lt, mi, lv, uv, names = self._data(ob)
        s, t = int(ls[poly]), int(lt[poly])
        vs = [Vector(co[lv[s + k]]) for k in range(t)]
        us = [Vector((uv[s + k][0], uv[s + k][1], 0.0)) for k in range(t)]
        best = None
        for k in range(1, t - 1):
            a, b, c = vs[0], vs[k], vs[k + 1]
            q = mgeo.intersect_point_tri(p, a, b, c)
            if q is not None:
                best = mgeo.barycentric_transform(p, a, b, c, us[0], us[k], us[k + 1])
                break
        if best is None:  # on an edge: the nearest corner's coordinate
            j = min(range(t), key=lambda k: (vs[k] - p).length)
            best = us[j]
        name = names[int(mi[poly])] if names else ""
        return self.mats.sample(name, best.x, best.y)

    def cast(self, o: Vector, d: Vector, dist: float = 1e4, through: float = 0.5):
        """The first thing a ray meets that isn't see-through there:
        (location, object, rgb, depth) or None."""
        d = d.normalized()
        o = o.copy()
        gone = 0.0
        for _ in range(48):
            ok, loc, nrm, idx, ob, _m = bpy.context.scene.ray_cast(self.dg, o, d, distance=dist - gone)
            if not ok:
                return None
            step = (loc - o).length
            gone += step + 1e-4
            o = loc + d * 1e-4
            if ob.name in self.skip:
                continue
            rgb, a = self.look(ob, idx, loc)
            if a < through:
                continue
            return loc, ob, rgb, gone
        return None

    def seen(self, q: Vector, slack: float = 0.015, frm: Vector = EYE) -> bool:
        """Nothing solid between the eyes (or `frm`) and q."""
        d = q - frm
        return self.cast(frm, d, d.length - slack) is None

    def bird_seen(self, p: Vector) -> bool:
        """A small bird standing at p (12 cm across, 8 high) in plain sight."""
        return all(self.seen(p + Vector(o)) for o in ((0, 0, 0.02), (-0.045, 0, 0.045), (0.045, 0, 0.045), (0, 0, 0.08)))


# ---------------------------------------------------------------- perches and slots


class Perches:
    def __init__(self) -> None:
        self.items: list[tuple[Vector, Vector, Vector, str]] = []

    def add(self, p: Vector, stage: str, face: Vector | None = None, up=(0, 0, 1)) -> None:
        assert stage in STAGES, stage
        f = face if face is not None else toward_player(p)
        f = Vector((f.x, f.y, 0)).normalized()
        self.items.append((p.copy(), Vector(up), f, stage))

    def count(self, stage: str | None = None) -> int:
        return sum(1 for q in self.items if stage is None or q[3] == stage)

    def points(self, stage: str | None = None) -> list[Vector]:
        return [q[0] for q in self.items if stage is None or q[3] == stage]

    def prune(self, keep, apart: float = 0.18) -> int:
        """Drop the perches `keep(p, stage)` rejects, and any closer than
        `apart` to one kept before it (two birds can't share a spot);
        returns how many went."""
        before = len(self.items)
        kept = []
        for q in self.items:
            if keep(q[0], q[3]) and all((q[0] - k[0]).length >= apart for k in kept):
                kept.append(q)
        self.items = kept
        return before - len(self.items)

    def write(self) -> dict:
        """Perch_<stage>_<n>, numbered from 1 left to right."""
        by: dict[str, list] = {}
        for p, up, face, stage in self.items:
            by.setdefault(stage, []).append((p, up, face))
        for stage, ps in by.items():
            ps.sort(key=lambda q: (round(q[0].x, 3), q[0].y))
            for i, (p, up, face) in enumerate(ps):
                L.oriented_empty(f"Perch_{stage}_{i + 1}", p, up, face)
        return {k: len(v) for k, v in by.items()}


def tree_perches(t, perches: "Perches", depth_max: int, zr, limit: int, chosen: list | None = None, near_side=None) -> list:
    """Spots on top of the tree's branches where a bird stands across the
    branch, in view, spaced out."""
    cands = []
    for br in t.branches:
        if br.depth > depth_max or br.depth == 0:
            continue
        Lb = br.length()
        s = 0.1
        while s < Lb - 0.05:
            p, tg, rad = br.at(s)
            s += 0.04
            if not (0.008 <= rad <= 0.045) or abs(tg.z) > 0.45 or not (zr[0] < p.z < zr[1]):
                continue
            top = p + Vector((0, 0, rad))
            if not in_view(top, 0.86) or not stage_ok(top, "tree") or (near_side is not None and not near_side(top)):
                continue
            score = (1 - abs(tg.z)) + (0.3 if br.depth == 1 else 0) - 0.2 * abs(p.z - 2.0)
            cands.append((score, top, across(tg, top, 0.4)))
    cands.sort(key=lambda c: -c[0])
    chosen = chosen if chosen is not None else []
    n0 = len(chosen)
    for score, top, face in cands:
        if any((top - q).length < 0.32 for q in chosen):
            continue
        chosen.append(top)
        perches.add(top, "tree", face)
        if len(chosen) - n0 >= limit:
            break
    return chosen


def across(tg: Vector, p: Vector, turn: float = 0.5) -> Vector:
    """How a bird stands on a branch with tangent tg: across it, turned a
    little toward the player."""
    face = tg.cross(Vector((0, 0, 1)))
    if face.length < 1e-4:
        return toward_player(p)
    face.normalize()
    tow = toward_player(p)
    if face.dot(tow) < 0:
        face = -face
    return (face + tow * turn).normalized()


def slot(name: str, pos: Vector, face: Vector | None = None) -> None:
    f = face if face is not None else toward_player(pos)
    L.oriented_empty(name, pos, (0, 0, 1), Vector((f.x, f.y, 0)).normalized())


# ---------------------------------------------------------------- cards


def card_quad(p: Vector, d: Vector, n: Vector, w: float, h: float, uvr) -> L.Part:
    """A card standing on p, growing along d, its face normal n, w wide and h
    tall, showing atlas rect uvr = (u0, v0, u1, v1)."""
    x = d.cross(n).normalized()
    u0, v0, u1, v1 = uvr
    e = 0.002
    pts = [p - x * w / 2, p + x * w / 2, p + x * w / 2 + d * h, p - x * w / 2 + d * h]
    return L.quad(*pts, uv=((u0 + e, v0 + e), (u1 - e, v0 + e), (u1 - e, v1 - e), (u0 + e, v1 - e)))


def cards(cells: dict, items: list, seed: int, face_player: float = 0.0, mirror: bool = True) -> L.Part:
    """Upright cutout cards: each (p, d, size, cell) grows from p along d,
    spun at random about d (or turned toward the player by `face_player`),
    sized to its atlas cell's shape. Mirrored at random."""
    r = random.Random(seed)
    parts = []
    for it in items:
        p, d, size, cell = it[:4]
        u0, v0, u1, v1 = cells[cell]
        aspect = (u1 - u0) / (v1 - v0) * (cells.get("_aspect", 1.0))
        n = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 0.3)))
        if face_player > 0:
            tow = EYE - p
            tow.z = 0
            n = n.normalized() * (1 - face_player) + tow.normalized() * face_player
        n = n - d * n.dot(d)
        if n.length < 1e-3:
            n = Vector((0, -1, 0))
        n.normalize()
        uvr = (u1, v0, u0, v1) if (mirror and r.random() < 0.5) else (u0, v0, u1, v1)
        parts.append(card_quad(p, d, n, size * aspect, size, uvr))
    return L.merge(*parts) if parts else ([], [], None)


def remap_tree_leaves(part: L.Part, cell0, cell1) -> L.Part:
    """yard_tree's leaf cards use the top two cells of a yard-style atlas
    ((0, .5, .5, 1) and (.5, .5, 1, 1)); point them at other atlas rects."""
    v, f, uv = part
    out = []
    for face in uv:
        nf = []
        for (u, vv) in face:
            cell = cell0 if u < 0.5 else cell1
            lu = (u - (0.0 if u < 0.5 else 0.5)) / 0.5
            lv = (vv - 0.5) / 0.5
            nf.append((cell[0] + (cell[2] - cell[0]) * lu, cell[1] + (cell[3] - cell[1]) * lv))
        out.append(tuple(nf))
    return v, f, out


# ---------------------------------------------------------------- ground


def grid_ground(name: str, mat, h, xs: list[float], ys: list[float], tile: float) -> None:
    """A height-field ground over the given grid lines."""
    mb = L.MeshBuilder()
    part = L.grid(len(xs) - 1, len(ys) - 1, lambda i, j: (xs[i], ys[j], h(xs[i], ys[j])),
                  lambda i, j: (xs[i] * tile, ys[j] * tile))
    mb.add(part, mat)
    mb.build(name)


def far_line(far_mat, mid_mat, cells: dict, mid: list, seed: int = 99, x_range=(-38.0, 38.0),
             y_range=(25.0, 33.0), h_range=(10.0, 15.0), kinds=("oak", "lime", "spruce", "oak", "lime"),
             names=("FarTrees", "FarTreeLine"), base_z=-0.3, step=(3.2, 5.0)) -> None:
    """Whole-tree cards facing the player: `mid` [(x, y, h, cell)] nearer,
    and a hazier line spread across `x_range` at `y_range`."""
    r = random.Random(seed)
    far = []
    x = x_range[0]
    k = 0
    while x < x_range[1]:
        far.append((x, r.uniform(*y_range), r.uniform(*h_range), kinds[k % len(kinds)]))
        x += r.uniform(*step)
        k += 1
    for name, trees, mat in ((names[0], mid, mid_mat), (names[1], far, far_mat)):
        if not trees:
            continue
        parts = []
        for x, y, hh, cell in trees:
            u0, v0, u1, v1 = cells[cell]
            base = Vector((x, y, base_z(x, y) if callable(base_z) else base_z))
            tow = EYE - base
            tow.z = 0
            tow.normalize()
            side = Vector((0, 0, 1)).cross(tow).normalized()
            w = hh * (u1 - u0) / (v1 - v0) * cells.get("_aspect", 1.0)
            ua, ub = (u1, u0) if r.random() < 0.5 else (u0, u1)
            parts.append(L.quad(base - side * w / 2, base + side * w / 2, base + side * w / 2 + Vector((0, 0, hh)),
                                base - side * w / 2 + Vector((0, 0, hh)), uv=((ua, v0), (ub, v0), (ub, v1), (ua, v1))))
        mb = L.MeshBuilder()
        mb.add(L.merge(*parts), mat)
        mb.build(name)


# ---------------------------------------------------------------- small shapes


def blade(base: Vector, d: Vector, length: float, width: float, bend: Vector, side: Vector, uvr, segs: int = 3) -> L.Part:
    """A grass blade or a long leaf: a tapering strip from base along d,
    curving toward `bend`, its flat side across `side`."""
    u0, v0, u1, v1 = uvr
    v = []
    f = []
    uv = []
    for k in range(segs + 1):
        t = k / segs
        c = base + d * (length * t) + bend * (length * t * t)
        w = width * (1 - t) ** 0.7 * 0.5 if k < segs else 0.0005
        v.append(c - side * w)
        v.append(c + side * w)
        vv = v0 + (v1 - v0) * t
        uv.append(((u0, vv), (u1, vv)))
    for k in range(segs):
        a = 2 * k
        f.append((a, a + 1, a + 3, a + 2))
    fuv = []
    for k in range(segs):
        fuv.append((uv[k][0], uv[k][1], uv[k + 1][1], uv[k + 1][0]))
    return v, f, fuv


def stem(points, r0: float, r1: float, n: int = 4, uv_tile: float | None = None) -> L.Part:
    """A thin round stem along a polyline, tapering r0 -> r1."""
    k = len(points)
    radii = [r0 + (r1 - r0) * i / (k - 1) for i in range(k)]
    return L.tube(points, radii, n=n, caps=False, uv_tile=uv_tile)


def bezier(p0: Vector, p1: Vector, p2: Vector, n: int) -> list[Vector]:
    return [p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t for t in (i / n for i in range(n + 1))]


def rot_z(v: Vector, a: float) -> Vector:
    ca, sa = math.cos(a), math.sin(a)
    return Vector((v.x * ca - v.y * sa, v.x * sa + v.y * ca, v.z))


def mat_frame(origin: Vector, z: Vector, x_hint: Vector | None = None) -> Matrix:
    return L.frame(origin, z, x_hint if x_hint is not None else (0, 0, 1))
