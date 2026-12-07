"""The near part of the garden, where a bird stops on its way to your hand
(Riley's design doc stages the approach: tree -> branch -> ground -> hand):

- a serviceberry shrub at the front left, its lower limbs reaching to about a
  metre from the seed hand at hand height (`near` perches on bare stretches
  near their tips, so a bird there is clear against the lawn);
- three worn, bare patches in the lawn in front of you with a little seed
  scattered on them (`ground` perches);
- a few spots on top of the hedge (`hedge` perches), where a bird waits far
  off and the hedge can rustle as a clue.

Blender coordinates (Z up, +Y away from the player; eyes at (0, 0, 1.6));
see yard_scene for the conventions. Every perch is (position, up, facing,
kind) like the ones yard_scene makes.
"""

from __future__ import annotations

import math
import random

import bpy  # noqa: F401  (loads mathutils)
import numpy as np
from mathutils import Vector

import yard_lib as L
import yard_tex as T
from yard_tree import Tree

EYE = Vector((0.0, 0.0, 1.6))
# the seed hand's palm (glTF (-0.13, 1.28, -0.42))
PALM = Vector((-0.13, 0.42, 1.28))

# ---------------------------------------------------------------- the shrub

SHRUB_BASE = Vector((-1.55, 1.95, 0.0))


def _toward_player(p: Vector) -> Vector:
    d = EYE - p
    d.z = 0
    return d.normalized()


def near_shrub(M, perches: list, lawn_h) -> dict:
    """A young multi-stemmed serviceberry: six stems from one root crown,
    arching up and out, two low limbs reaching right towards the hand."""
    t = Tree(3301, SHRUB_BASE)
    r = t.r
    b = SHRUB_BASE + Vector((0, 0, lawn_h(SHRUB_BASE.x, SHRUB_BASE.y) - 0.04))

    def wob(v, a=0.03):
        return Vector((v[0] + r.gauss(0, a), v[1] + r.gauss(0, a), v[2] + r.gauss(0, a * 0.6)))

    # the two reaching limbs, placed by hand: each leaves the crown low, runs
    # out level at hand height and ends in a fine tip ~1 m from the palm
    reach_a = t.limb([b + Vector((0.04, -0.02, 0.0)), b + Vector((0.12, -0.06, 0.42)), Vector((-1.25, 1.72, 1.02)),
                      Vector((-1.02, 1.56, 1.24)), Vector((-0.86, 1.44, 1.34)), Vector((-0.74, 1.36, 1.37)),
                      Vector((-0.64, 1.31, 1.38))], 0.021, 0.0035, 1, "reach_a", per=4)
    reach_b = t.limb([b + Vector((0.06, 0.03, 0.0)), b + Vector((0.18, 0.02, 0.36)), Vector((-1.12, 1.95, 0.98)),
                      Vector((-0.86, 1.8, 1.16)), Vector((-0.64, 1.68, 1.25)), Vector((-0.48, 1.6, 1.28)),
                      Vector((-0.38, 1.56, 1.3))], 0.019, 0.0032, 1, "reach_b", per=4)
    for lb in (reach_a, reach_b):
        lb.leafy = False
    # the other stems: up and out, the crown's mass to the left, away from
    # the line from your eyes to the hand and the garden's open middle
    stems = [
        [(0.0, 0.0, 0.0), (-0.06, 0.02, 0.6), (-0.14, 0.05, 1.1), (-0.2, 0.1, 1.5), (-0.24, 0.16, 1.72)],
        [(0.02, 0.0, 0.0), (0.08, 0.1, 0.55), (0.14, 0.24, 1.05), (0.12, 0.38, 1.44), (0.06, 0.48, 1.62)],
        [(-0.02, 0.0, 0.0), (-0.2, -0.04, 0.5), (-0.42, -0.1, 0.95), (-0.62, -0.14, 1.28), (-0.76, -0.16, 1.45)],
        [(0.0, 0.02, 0.0), (-0.1, 0.18, 0.52), (-0.24, 0.36, 0.98), (-0.34, 0.5, 1.36), (-0.4, 0.58, 1.52)],
        [(0.03, -0.02, 0.0), (0.12, -0.12, 0.48), (0.2, -0.26, 0.9), (0.22, -0.36, 1.2), (0.2, -0.42, 1.36)],
    ]
    main = []
    for k, s in enumerate(stems):
        ctrl = [b + Vector(s[0])] + [wob(b + Vector(p)) for p in s[1:]]
        main.append(t.limb(ctrl, 0.017 + 0.003 * r.random(), 0.004, 1, f"stem{k}", per=4))

    hand_dir = (PALM - EYE).normalized()

    def avoid(p: Vector, d: Vector) -> bool:
        q = p + d * 0.25
        # keep the line from the eyes to the hand clear, and the middle of the garden
        v = q - EYE
        if v.length < 1.3:
            return True
        if v.normalized().dot(hand_dir) > math.cos(math.radians(14)):
            return True
        if q.x > -0.42:
            return True
        # no twigs crossing the reaching limbs' bare ends
        for lb in (reach_a, reach_b):
            tip = lb.pts[-1]
            if (q - tip).length < 0.3:
                return True
        return False

    for lb in main:
        t.ramify(lb, 1, 3, 1.25, 0.3, avoid, scale=0.55)
    # short side twigs along the reaching limbs' inner halves only
    for lb in (reach_a, reach_b):
        Lb = lb.length()
        s = 0.35
        while s < Lb - 0.42:
            p, tg, rad = lb.at(s)
            side = tg.cross(Vector((0, 0, 1))).normalized()
            if r.random() < 0.5:
                side = -side
            d = (tg * 0.6 + side * 0.6 + Vector((0, 0, 0.45))).normalized()
            if not avoid(p, d):
                tw = t.grow(p, d, r.uniform(0.12, 0.22), max(0.003, rad * 0.5), 3, 0.06, 0.12, 0.06, 0.03)
                tw.leafy = True
            s += r.uniform(0.12, 0.2)

    # perches: on the reaching limbs where they're level and still stout
    # enough to stand on, facing back along the limb (towards the crown is
    # away from you, so turn them to face your side)
    near = []
    for lb, fracs in ((reach_a, (0.78, 0.9)), (reach_b, (0.8, 0.91))):
        Lb = lb.length()
        for f in fracs:
            p, tg, rad = lb.at(Lb * f)
            top = p + Vector((0, 0, rad))
            face = tg.cross(Vector((0, 0, 1))).normalized()
            tow = _toward_player(top)
            if face.dot(tow) < 0:
                face = -face
            # a bird on a branch sits across it, turned a little to the hand
            face = (face + tow * 0.6).normalized()
            near.append((top, Vector((0, 0, 1)), face, "near"))
    perches.extend(near)

    keep = [q[0] for q in near]

    def keep_clear(p: Vector) -> bool:
        if any((p - q).length < 0.16 for q in keep):
            return True
        v = p - EYE
        return v.normalized().dot(hand_dir) > math.cos(math.radians(12))

    t.foliate(density=1.2, size=0.2, min_depth=2, keep_clear=keep_clear)
    wood, leaves = t.mesh_parts(0.16)
    mb = L.MeshBuilder()
    mb.add(wood, M.bark_young)
    mb.build("NearShrub")
    if leaves:
        mb = L.MeshBuilder()
        mb.add(leaves, M.leaves, smooth=True)
        mb.build("NearShrubLeaves")
    return {"near": len(near), "branches": len(t.branches), "leaves": len(t.leaves)}


# ---------------------------------------------------------------- bare patches with seed

# (glTF x, glTF z, radius x, radius y, turn, perches)
PATCHES = [
    (0.3, -2.62, 0.36, 0.27, 0.35, 2),
    (-0.8, -2.98, 0.33, 0.25, -0.5, 2),
    (-0.15, -3.32, 0.28, 0.21, 0.15, 1),
]


def bare_earth(n: int = 512, seed: int = 211) -> np.ndarray:
    """RGBA: a worn oval of bare, packed soil where birds have scratched,
    its edge ragged into the grass, a few grass blades over it, and a little
    seed scattered on it (millet, cracked sunflower, a few hulls). Alpha cuts
    the shape; the card is laid on the lawn."""
    r = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    rad = np.sqrt(xx ** 2 + yy ** 2)
    ang = np.arctan2(yy, xx)
    edge = 0.78 + 0.07 * np.sin(3 * ang + 0.7) + 0.05 * np.sin(5 * ang + 2.1) + 0.06 * T.fbm(n, seed, 1.2, hi=20)
    inside = T.sstep(edge + 0.04, edge - 0.08, rad)
    tone = T.norm01(T.blur(r.standard_normal((n, n)), 6) + 0.6 * T.fbm(n, seed + 1, 1.4))
    soil = T.lerp(np.array([92, 76, 58.0]), np.array([128, 110, 86.0]), tone)
    # darker, damper where it meets the grass; scuffs and scratch marks inside
    soil = soil * (0.82 + 0.18 * T.sstep(edge - 0.02, edge - 0.32, rad))[..., None]
    rgba = np.zeros((n, n, 4))
    rgba[..., :3] = soil
    rgba[..., 3] = 255 * (inside > 0.5)
    cv = T.Canvas(n, n, (0, 0, 0, 0), ss=2, mode="RGBA", wrap=False)
    from PIL import Image
    cv.im = Image.fromarray(T.to8(rgba)).resize((2 * n, 2 * n), Image.BILINEAR)
    from PIL import ImageDraw
    cv.d = ImageDraw.Draw(cv.im)
    # scratch marks: short arcs where birds raked the soil
    for _ in range(70):
        a = r.uniform(0, 2 * math.pi)
        d = math.sqrt(r.uniform(0, 1)) * 0.6
        x, y = (0.5 + 0.5 * d * math.cos(a)) * n, (0.5 + 0.5 * d * math.sin(a)) * n
        th = r.uniform(0, math.pi)
        Ls = r.uniform(5, 12)
        pts = [(x + math.cos(th + 0.25 * k) * Ls * k / 3, y + math.sin(th + 0.25 * k) * Ls * k / 3) for k in range(4)]
        cv.line(pts, (78, 62, 46, 255), r.uniform(0.8, 1.5))
    # pebbles
    for _ in range(40):
        a = r.uniform(0, 2 * math.pi)
        d = math.sqrt(r.uniform(0, 1)) * 0.7
        x, y = (0.5 + 0.5 * d * math.cos(a)) * n, (0.5 + 0.5 * d * math.sin(a)) * n
        s = r.uniform(1.6, 3.8)
        g = T.col((150, 142, 128), r.uniform(0.75, 1.15))
        cv.ellipse(x + s * 0.3, y + s * 0.35, s * 1.05, s * 0.8, (70, 56, 42, 255), r.random() * 3)
        cv.ellipse(x, y, s, s * r.uniform(0.6, 0.95), (*g, 255), r.random() * 3)
        cv.ellipse(x - s * 0.25, y - s * 0.25, s * 0.4, s * 0.3, (*T.col(g, 1.2), 255), 0)
    # the seed: thickest in the middle, thinning out
    for _ in range(260):
        a = r.uniform(0, 2 * math.pi)
        d = abs(r.normal(0, 0.32))
        if d > 0.66:
            continue
        x, y = (0.5 + 0.5 * d * math.cos(a)) * n, (0.5 + 0.5 * d * math.sin(a)) * n
        kind = r.choice(["millet", "millet", "redmillet", "sunflower", "striped"], p=[0.38, 0.17, 0.15, 0.2, 0.1])
        s = (3.6 if kind in ("sunflower", "striped") else 2.6) * r.uniform(0.85, 1.15)
        cv.ellipse(x + s * 0.35, y + s * 0.4, s * 1.05, s * 0.75, (60, 48, 36, 255), r.random() * 3)
        T.draw_seed(cv, x, y, str(kind), s, r.random() * math.pi * 2, r)
    # empty hulls, pale and split
    for _ in range(45):
        a = r.uniform(0, 2 * math.pi)
        d = abs(r.normal(0, 0.38))
        if d > 0.7:
            continue
        x, y = (0.5 + 0.5 * d * math.cos(a)) * n, (0.5 + 0.5 * d * math.sin(a)) * n
        th = r.uniform(0, math.pi)
        s = r.uniform(3.0, 4.2)
        pts = [(x + math.cos(th) * s * 1.2 * c - math.sin(th) * s * 0.35 * sn, y + math.sin(th) * s * 1.2 * c + math.cos(th) * s * 0.35 * sn)
               for c, sn in ((math.cos(k / 6 * math.pi), math.sin(k / 6 * math.pi)) for k in range(7))]
        cv.poly(pts, (*T.col((196, 190, 176), r.uniform(0.85, 1.1)), 255))
        cv.line([pts[0], pts[-1]], (90, 86, 80, 255), 0.7)
    # grass blades leaning in over the edge
    greens = [(62, 92, 34), (76, 108, 40), (92, 124, 48), (104, 134, 56)]
    for _ in range(420):
        a = r.uniform(0, 2 * math.pi)
        e = 0.78 + 0.07 * math.sin(3 * a + 0.7) + 0.05 * math.sin(5 * a + 2.1)
        d = e + r.normal(0.02, 0.05)
        x, y = (0.5 + 0.5 * d * math.cos(a)) * n, (0.5 + 0.5 * d * math.sin(a)) * n
        inward = a + math.pi + r.normal(0, 0.6)
        Lb = r.uniform(8, 18)
        w = r.uniform(1.0, 1.8)
        g = greens[int(r.integers(0, len(greens)))]
        tip = (x + math.cos(inward) * Lb, y + math.sin(inward) * Lb)
        nx, ny = -math.sin(inward) * w / 2, math.cos(inward) * w / 2
        cv.poly([(x + nx, y + ny), tip, (x - nx, y - ny)], (*T.col(g, r.uniform(0.8, 1.15)), 255))
    out = np.asarray(cv.im.resize((n, n), Image.LANCZOS)).copy()
    out[..., 3] = np.where(out[..., 3] > 127, 255, 0)
    return T.bleed(out) if hasattr(T, "bleed") else out


def ground_patches(M, perches: list, lawn_h) -> dict:
    """Each patch is a thin oval card lying on the lawn, a few millimetres
    up so it never flickers, following the lawn's small bumps."""
    mb = L.MeshBuilder()
    r = random.Random(919)
    n_ring = 20
    for (gx, gz, rx, ry, turn, k) in PATCHES:
        c = L.g2b((gx, 0.0, gz))
        ca, sa = math.cos(turn), math.sin(turn)
        rim = []
        for i in range(n_ring):
            a = 2 * math.pi * i / n_ring
            u, v = math.cos(a), math.sin(a)
            x = c.x + (u * rx * ca - v * ry * sa)
            y = c.y + (u * rx * sa + v * ry * ca)
            rim.append((x, y, u, v))
        verts = [Vector((c.x, c.y, lawn_h(c.x, c.y) + 0.004))]
        uvs = [(0.5, 0.5)]
        mid = []
        for x, y, u, v in rim:
            # a middle ring, so the card bends with the lawn
            xm, ym = c.x + (x - c.x) * 0.55, c.y + (y - c.y) * 0.55
            mid.append(len(verts))
            verts.append(Vector((xm, ym, lawn_h(xm, ym) + 0.004)))
            uvs.append((0.5 + 0.5 * 0.55 * u, 0.5 + 0.5 * 0.55 * v))
        outer = []
        for x, y, u, v in rim:
            outer.append(len(verts))
            verts.append(Vector((x, y, lawn_h(x, y) + 0.004)))
            uvs.append((0.5 + 0.5 * u, 0.5 + 0.5 * v))
        faces, fuv = [], []
        for i in range(n_ring):
            j = (i + 1) % n_ring
            faces.append((0, mid[i], mid[j]))
            fuv.append((uvs[0], uvs[mid[i]], uvs[mid[j]]))
            faces.append((mid[i], outer[i], outer[j], mid[j]))
            fuv.append((uvs[mid[i]], uvs[outer[i]], uvs[outer[j]], uvs[mid[j]]))
        mb.add((verts, faces, fuv), M.bare_earth)
        # perches: near the middle, where the seed is, facing roughly your way
        for i in range(k):
            off = 0.0 if k == 1 else (-0.09 if i == 0 else 0.1)
            p = Vector((c.x + off * ca, c.y + off * sa + r.uniform(-0.03, 0.03), 0.0))
            p.z = lawn_h(p.x, p.y) + 0.004
            tow = _toward_player(p)
            ang = r.uniform(-0.6, 0.6)
            face = Vector((tow.x * math.cos(ang) - tow.y * math.sin(ang), tow.x * math.sin(ang) + tow.y * math.cos(ang), 0))
            perches.append((p, Vector((0, 0, 1)), face, "ground"))
    mb.build("BarePatches")
    return {"patches": len(PATCHES)}


# ---------------------------------------------------------------- the hedge top


HEDGE_PERCH_X = (-1.45, 0.35, 1.25)


def hedge_perches(perches: list, hedge_y, crest, in_view) -> int:
    """Spots on the hedge top where a bird can wait, on its outer twigs (a
    couple of cm above the clipped surface), as far forward on the top as a
    bird there is still in plain sight from your eyes: found by casting rays
    at the built Hedge mesh. The hedge leaves out its front sprigs there, so
    they don't hide the bird either."""
    ob = bpy.data.objects["Hedge"]
    inv = ob.matrix_world.inverted()
    dg = bpy.context.evaluated_depsgraph_get()

    def seen(q: Vector) -> bool:
        """Nothing (any mesh, leaf cards too) between the eyes and q."""
        d = q - EYE
        ok, *_ = bpy.context.scene.ray_cast(dg, EYE, d.normalized(), distance=d.length - 0.015)
        return not ok

    def hit(a: Vector, b: Vector):
        d = b - a
        ok, loc, nrm, _ = ob.ray_cast(inv @ a, (inv.to_3x3() @ d).normalized(), distance=d.length)
        return (ok, ob.matrix_world @ loc, (ob.matrix_world.to_3x3() @ nrm).normalized()) if ok else (False, None, None)

    n = 0
    for x0 in HEDGE_PERCH_X:
        best = None
        for x in [x0 + s * 0.07 * ((k + 1) // 2) for k in range(13) for s in ((-1) ** k,)]:
            y0 = hedge_y(x)
            for k in range(18):
                y = y0 - 0.26 + 0.02 * k
                ok, loc, nrm = hit(Vector((x, y, 2.5)), Vector((x, y, 0.5)))
                if not ok or abs(nrm.z) < 0.9:
                    continue
                p = loc + Vector((0, 0, 0.02))
                # the whole bird (12 cm across, 8 high) must be in sight from the eyes
                if not all(seen(p + Vector(o)) for o in ((0, 0, 0.015), (-0.05, 0, 0.04), (0.05, 0, 0.04), (0, 0, 0.08))):
                    continue
                best = p
                break
            if best is not None:
                break
        if best is None:
            print(f"[yard] no clear hedge-top spot near x={x0}")
            best = Vector((x0, hedge_y(x0) - 0.08, crest(x0) + 0.02))
        if not in_view(best, 0.9):
            continue
        perches.append((best, Vector((0, 0, 1)), _toward_player(best), "hedge"))
        n += 1
    return n
