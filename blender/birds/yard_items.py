"""Things a player can buy for the yard, one .glb each, built to real sizes
from Riley's reference photos:

- feeder-tube: a yellow powder-coated mesh finch feeder full of nyjer, a
  clear dome on two hanger wires, a yellow seed tray (ref-feeder.png).
- feeder-pinecone: a big pine cone hung by jute twine, its lower half
  coated in peanut butter pressed full of seed (ref-pinecone.png).
- birdhouse: a cedar platform feeder house with round side openings, an
  open front over a seed tray and a pitched roof of bark-edged slabs, on a
  weathered post (ref-birdhouse.png).
- birdbath: a cast-stone pedestal basin with water.
- trailcam: a camouflaged trail camera (lens, PIR window, IR panel)
  strapped round a post with webbing. No marks.

Blender coordinates (Z up); each item faces -Y, which the exporter turns
into glTF +Z. Origins: the bottom of the hanging loop for the two feeders
(the loop wraps a branch running along X, up to 3 cm in radius, centred
3 cm above the origin; the loop's top rests on the branch's top), the floor's underside where the house sits on its
post (the post runs down 1.42 m to the ground), the foot of the bath, and
the middle of the camera's back (its strap wraps a post 7.2 cm in radius
behind it). Perch_* empties: glTF +Y up, +Z facing out from the item.
"""

from __future__ import annotations

import math
import random

import bpy  # noqa: F401  (loads mathutils)
from mathutils import Matrix, Vector

import yard_lib as L
import yard_tex as T
from yard_scene import fbm3, lumpy

LOOP_R = 0.03


def perch(i: int, p, face, up=(0, 0, 1)) -> None:
    L.oriented_empty(f"Perch_{i}", Vector(p), up, Vector(face))


def ellipsoid(c, s, rot: Matrix, nu=6, nv=4):
    v, f, _ = L.sphere(nu, nv, 1.0)
    out = [Vector(c) + rot @ Vector((p.x * s[0], p.y * s[1], p.z * s[2])) for p in v]
    return out, f, None


def hanging_loop(z_top: float = 0.0, r: float = LOOP_R, wire_r: float = 0.0016, n: int = 5):
    """A loop round a branch along X: a circle in the YZ plane centred r above
    z_top, closed at the bottom (the origin)."""
    pts = []
    for k in range(25):
        a = -math.pi / 2 + 2 * math.pi * k / 24
        pts.append((0.0 + 0.002 * math.sin(a * 2), math.cos(a) * r, z_top + r + math.sin(a) * r))
    return L.tube(pts, wire_r, n=n, caps=False)


# ---------------------------------------------------------------- tube feeder


def feeder_tube() -> dict:
    yellow = L.pbr("powder_yellow", color=(0.92, 0.66, 0.012), rough=0.4)
    mesh_m = L.pbr("tube_mesh", tex=L.texture("tube_mesh", T.nyjer_mesh(512), 82), rough=0.6)
    dome_m = L.pbr("dome_clear", color=(0.8, 0.85, 0.88), rough=0.03, alpha=0.13)
    rim_m = L.pbr("dome_rim", color=(0.9, 0.93, 0.95), rough=0.05, alpha=0.5)
    wire_m = L.pbr("wire", color=(0.7, 0.7, 0.68), rough=0.32, metal=0.9)
    seed_m = L.pbr("tray_seed", tex=L.texture("tray_seed", T.seed_mix(256, 93, scale=0.7, bg=(242, 198, 12), density=0.32,
                                                                       mix={"nyjer": 0.55, "sunflower": 0.3, "millet": 0.15}), 80), rough=0.6)
    zt = -0.20        # tube top
    R = 0.0425        # tube radius
    Lt = 0.325        # tube length
    zb = zt - Lt      # tube bottom
    circ = 2 * math.pi * R
    mb = L.MeshBuilder()
    # the mesh tube (open both ends, the caps close it)
    mb.add(L.lathe([(R, zb), (R, zt)], 32, uv_scale=(1, 1 / circ)), mesh_m)
    # top cap and bottom collar, powder-coated
    mb.add(L.lathe([(R + 0.002, zt - 0.012), (R + 0.0045, zt - 0.010), (R + 0.0045, zt + 0.003), (R * 0.85, zt + 0.010),
                    (0.014, zt + 0.013), (0.0, zt + 0.014)], 28, close_bottom=False), yellow)
    mb.add(L.lathe([(R + 0.0045, zb - 0.004), (R + 0.0045, zb + 0.014), (R + 0.002, zb + 0.016)], 28), yellow)
    # the tray: a wide shallow saucer with a flat rolled rim; the tube stands
    # on its floor
    zf = zb - 0.006
    zr = zb + 0.008
    Rt = 0.112
    mb.add(L.lathe([(0.0, zf - 0.024), (0.03, zf - 0.022), (0.06, zf - 0.016), (0.085, zf - 0.008), (0.098, zf - 0.001),
                    (Rt - 0.006, zr - 0.006), (Rt + 0.001, zr - 0.002), (Rt + 0.003, zr + 0.001), (Rt, zr + 0.003),
                    (Rt - 0.009, zr + 0.003), (Rt - 0.012, zr - 0.001), (0.094, zf + 0.004), (0.08, zf + 0.001),
                    (0.0, zf + 0.001)], 40), yellow)
    # seed in the tray, heaped a little towards the tube
    mb.add(L.lathe([(0.093, zf + 0.004), (0.08, zf + 0.006), (0.06, zf + 0.008), (R + 0.004, zf + 0.01), (0.0, zf + 0.01)],
                   30, uv_scale=(2, 1 / 0.06), close_top=True), seed_m)
    # the nut under the tray
    mb.add(L.lathe([(0.0, zf - 0.034), (0.011, zf - 0.034), (0.011, zf - 0.022)], 8, close_bottom=False), yellow)
    # the dome: a clear spherical cap sitting on the tube's top, with a rolled edge
    za = zt - 0.004   # the spherical cap's (virtual) apex: the tube passes through a hole in it
    zrim = zt - 0.072
    Rd = 0.163
    hd = za - zrim
    Rs = (Rd * Rd + hd * hd) / (2 * hd)
    prof = []
    for k in range(11):
        r_ = R + 0.003 + (Rd - R - 0.003) * (1 - k / 10) ** 0.9
        prof.append((r_, za - Rs + math.sqrt(max(0.0, Rs * Rs - r_ * r_))))
    mb.add(L.lathe(prof, 40), dome_m)
    mb.add(L.tube([(math.cos(2 * math.pi * k / 40) * Rd, math.sin(2 * math.pi * k / 40) * Rd, zrim) for k in range(41)], 0.0026, n=6, caps=False), rim_m)
    # the two hanger wires up through the dome to a bail over the top
    arc_c = -0.045
    wires = []
    for s in (-1, 1):
        pts = [(s * 0.03, 0.0, zt + 0.008), (s * 0.034, 0.0, zt + 0.06), (s * 0.04, 0.0, zt + 0.11), (s * 0.045, 0.0, arc_c)]
        wires.append(L.tube(pts, 0.0014, n=5, caps=False))
        # the yellow clips on the cap where the wires hook in
        zc = zt + 0.011
        mb.add(L.rounded_box(s * 0.034 - 0.006, -0.005, zc - 0.002, s * 0.034 + 0.006, 0.005, zc + 0.009, 0.002, 1), yellow)
    bail = [(math.cos(a) * 0.045, 0.0, arc_c + math.sin(a) * 0.045) for a in [math.pi * k / 16 for k in range(17)]]
    wires.append(L.tube(bail, 0.0014, n=5, caps=False))
    # the S-hook over the branch: from the bail's top round the branch
    hook = []
    for k in range(20):
        a = -math.pi / 2 + 1.75 * math.pi * k / 19
        hook.append((0.0, math.cos(a) * LOOP_R, LOOP_R + math.sin(a) * LOOP_R))
    wires.append(L.tube([(0.0, 0.0, arc_c + 0.045)] + hook, 0.0018, n=5, caps=False))
    mb.add(L.merge(*wires), wire_m)
    mb.build("FeederTube")
    # perches: round the tray rim, and two clinging on the mesh
    i = 0
    for k in range(6):
        a = -math.pi / 2 + 2 * math.pi * k / 6
        d = Vector((math.cos(a), math.sin(a), 0))
        perch(i, d * (Rt + 0.001) + Vector((0, 0, zr + 0.004)), d)
        i += 1
    for s in (-1, 1):
        d = Vector((s * 0.94, -0.34, 0)).normalized()
        perch(i, d * (R + 0.002) + Vector((0, 0, zb + Lt * 0.45)), d)
        i += 1
    return {"perches": i, "tris": L.count_tris()}


# ---------------------------------------------------------------- pinecone feeder


def feeder_pinecone() -> dict:
    r = random.Random(3131)
    scale_m = L.pbr("cone_scale", tex=L.texture("cone_scale", T.pine_scale(256), 80), rough=0.85)
    pb_m = L.pbr("peanut_butter_seed", tex=L.texture("pb_seed", T.peanut_butter(512), 74), rough=0.75)
    pb_plain = L.pbr("peanut_butter", color=(0.7, 0.36, 0.11), rough=0.5)
    twine_m = L.pbr("jute_twine", color=(0.43, 0.29, 0.13), rough=0.95)
    core_m = L.pbr("cone_core", color=(0.045, 0.018, 0.008), rough=0.9)
    seed_ms = {"sunflower": L.pbr("seed_sunflower", color=(0.011, 0.01, 0.01), rough=0.5),
               "striped": L.pbr("seed_striped", color=(0.19, 0.17, 0.15), rough=0.6),
               "safflower": L.pbr("seed_white", color=(0.8, 0.76, 0.62), rough=0.7),
               "millet": L.pbr("seed_millet", color=(0.67, 0.44, 0.14), rough=0.7),
               "corn": L.pbr("seed_corn", color=(0.8, 0.35, 0.017), rough=0.6)}
    zs = -0.13      # the cone's stem end, top
    Lc = 0.30       # stem to the coat's bottom
    t_coat = 0.4    # the coat covers the cone below this

    def env(t: float) -> float:
        """Radius of the open scales' tips at t (0 at the stem, 1 at the tip)."""
        t = max(0.0, min(1.0, t))
        return 0.018 + 0.057 * math.sin(math.pi / 2 * min(1.0, t / 0.42)) ** 0.8 * (1 - 0.18 * max(0.0, t - 0.42) / 0.58)

    def coat_r(t: float) -> float:
        """The coat's radius: as wide as the open scales where it starts,
        tapering to a rounded bottom (an egg narrowing downwards)."""
        u = (t - t_coat + 0.02) / (1.0 - t_coat + 0.02)   # 0 at its top, 1 at the bottom
        u = max(0.0, min(1.0, u))
        return 0.077 * math.sqrt(max(0.0, 1 - u ** 2.4)) * (1 - 0.1 * u)

    def coat_pt(az: float, t: float):
        d = Vector((math.cos(az), math.sin(az), 0.0))
        lump = 1 + 0.06 * fbm3((d.x * 3.5, d.y * 3.5, t * 9), 21, 3, 1.0)
        rr = coat_r(t) * lump
        z = zs - t * Lc
        return d * rr + Vector((0, 0, z)), d

    mb = L.MeshBuilder()
    # the woody core
    mb.add(L.lathe([(0.004, zs - Lc * 0.96), (0.02, zs - Lc * 0.8), (0.03, zs - Lc * 0.4), (0.026, zs - Lc * 0.15), (0.014, zs - 0.01), (0.006, zs + 0.006)], 10,
                   close_top=True, close_bottom=True), core_m)
    # scales on a 137.5 degree spiral; the ones above the coat stand open
    N = 190
    golden = math.radians(137.508)
    for i in range(N):
        t = (i + 0.5) / N
        if t > t_coat + 0.03:
            break
        z = zs - t * Lc
        az = i * golden
        rout = env(t) + 0.003
        rin = 0.013
        Ls = rout - rin + 0.006
        w = 0.009 + 0.027 * env(t) / 0.075
        lift = math.radians(12 + 30 * max(0.0, 1 - t / t_coat) ** 1.5)  # the top ones point up towards the stem
        d = Vector((math.cos(az), math.sin(az), 0))
        side = Vector((-math.sin(az), math.cos(az), 0))
        axis = (d * math.cos(lift) + Vector((0, 0, math.sin(lift)))).normalized()
        normal = side.cross(axis).normalized()
        if normal.z < 0:
            normal = -normal
        base = Vector((0, 0, z)) + d * rin
        segs = 4
        top, bot = [], []
        for k in range(segs + 1):
            u = k / segs
            ww = w * (0.35 + 0.65 * math.sin(math.pi * min(1.0, u * 0.85 + 0.1)) ** 0.7)
            th = 0.0025 + 0.009 * u ** 1.6
            curl = 0.005 * u * u
            c = base + axis * (Ls * u) + normal * curl
            for sd in (-1, 1):
                p = c + side * (sd * ww / 2)
                top.append(p + normal * th / 2)
                bot.append(p - normal * th / 2)
        v = top + bot
        nb = len(top)
        f, uv = [], []
        for k in range(segs):
            a0, a1, b0, b1 = 2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 3
            f.append((a0, a1, b1, b0))
            uv.append(((0, k / segs), (1, k / segs), (1, (k + 1) / segs), (0, (k + 1) / segs)))
            f.append((nb + a0, nb + b0, nb + b1, nb + a1))
            uv.append(((0, k / segs), (0, (k + 1) / segs), (1, (k + 1) / segs), (1, k / segs)))
            for e0, e1 in ((a0, b0), (b1, a1)):
                f.append((e0, e1, nb + e1, nb + e0))
                uv.append(((0.5, k / segs), (0.5, (k + 1) / segs), (0.45, (k + 1) / segs), (0.45, k / segs)))
        f.append((2 * segs, 2 * segs + 1, nb + 2 * segs + 1, nb + 2 * segs))
        uv.append(((0.4, 0.98), (0.6, 0.98), (0.6, 0.95), (0.4, 0.95)))
        mb.add((v, f, uv), scale_m)
    # the coat: peanut butter and seed pressed over the lower cone, its top
    # edge ragged and tucked under the open scales
    NU, NV = 26, 16
    rows = []
    for j in range(NV + 1):
        t = t_coat - 0.03 + (1.0 - t_coat + 0.03) * j / NV
        rows.append(t)

    def cfn(i, j):
        az = 2 * math.pi * i / NU
        t = rows[j]
        if j == 0:
            t += 0.025 * fbm3((math.cos(az) * 2, math.sin(az) * 2, 0.5), 23, 2, 1.0)
        p, _ = coat_pt(az, t)
        return p
    cv = [cfn(i, j) for j in range(NV) for i in range(NU)] + [Vector((0, 0, zs - Lc))]
    cf, cuv = [], []
    for j in range(NV):
        for i in range(NU):
            i1 = (i + 1) % NU
            u0, u1 = 2 * i / NU, 2 * (i + 1) / NU
            v0, v1 = 1.0 * j / NV, 1.0 * (j + 1) / NV
            if j < NV - 1:
                cf.append((j * NU + i, (j + 1) * NU + i, (j + 1) * NU + i1, j * NU + i1))
                cuv.append(((u0, v0), (u0, v1), (u1, v1), (u1, v0)))
            else:
                cf.append((j * NU + i, NV * NU, j * NU + i1))
                cuv.append(((u0, v0), ((u0 + u1) / 2, v1), (u1, v0)))
    mb.add((cv, cf, cuv), pb_m)
    # peanut butter smeared over the top scales and dripping between them
    mb.add(lumpy(Vector((0.004, -0.006, zs - 0.004)), (0.04, 0.036, 0.02), 699, 14, 8, 0.35, 2.6), pb_plain)
    for k in range(9):
        t = r.uniform(0.06, 0.24)
        az = r.uniform(-math.pi * 0.95, -math.pi * 0.05) if k < 6 else r.uniform(0, 2 * math.pi)
        rr = env(t) * r.uniform(0.75, 0.98)
        c = Vector((math.cos(az) * rr, math.sin(az) * rr, zs - t * Lc + 0.016))
        s = r.uniform(0.012, 0.02)
        mb.add(lumpy(c, (s * 1.4, s * 1.4, s * 0.55), 700 + k, 8, 5, 0.3, 3.0), pb_plain)
    for k in range(5):
        az = r.uniform(0, 2 * math.pi)
        t = r.uniform(0.3, 0.38)
        d = Vector((math.cos(az), math.sin(az), 0))
        top = d * env(t) * 0.95 + Vector((0, 0, zs - t * Lc + 0.006))
        drip = [top, top + d * 0.006 + Vector((0, 0, -0.018)), top + d * 0.008 + Vector((0, 0, -0.034))]
        mb.add(L.tube(drip, [0.007, 0.006, 0.0045], n=6, caps=True), pb_plain)
    # seeds stuck in the coat, proud of it
    kinds = ["sunflower"] * 5 + ["striped"] * 2 + ["safflower"] * 3 + ["millet"] * 4 + ["corn"] * 3
    seeds: dict[str, list] = {k: [] for k in seed_ms}
    for k in range(150):
        kind = kinds[r.randrange(len(kinds))]
        az = r.uniform(0, 2 * math.pi)
        t = t_coat + (1 - t_coat) * (1 - math.sqrt(r.uniform(0.0, 0.92)))
        p, d = coat_pt(az, t)
        p2, _ = coat_pt(az, t + 0.01)
        slope = (p2 - p).normalized()
        nrm = slope.cross(Vector((-d.y, d.x, 0))).normalized()
        if nrm.dot(d) < 0:
            nrm = -nrm
        tang = nrm.cross(Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1)))).normalized()
        bit = tang.cross(nrm)
        rot = Matrix((tang, bit, nrm)).transposed()
        if kind in ("sunflower", "striped"):
            sz = (0.0058, 0.003, 0.0018)
        elif kind == "safflower":
            sz = (0.0036, 0.0026, 0.002)
        elif kind == "corn":
            sz = (0.003, 0.0027, 0.0022)
        else:
            sz = (0.0023, 0.0021, 0.0019)
        seeds[kind].append(ellipsoid(p + nrm * sz[2] * 0.3, sz, rot, 5 if kind in ("sunflower", "striped") else 4, 3))
    for kind, parts in seeds.items():
        if parts:
            mb.add(L.merge(*parts), seed_ms[kind])
    # jute twine: knotted round the stem, up to a loop round the branch
    tw = [(0.0, 0.0, zs + 0.004), (0.002, 0.001, zs + 0.03), (0.003, -0.001, zs + 0.06), (0.001, 0.0, zs + 0.095), (0.0, 0.0, -0.002)]
    mb.add(L.tube(tw, 0.0025, n=5, caps=False), twine_m)
    mb.add(L.tube([(0.003, 0.0, zs + 0.03), (0.005, 0.003, zs + 0.06), (0.0, 0.003, zs + 0.09), (-0.001, 0.0, -0.002)], 0.002, n=4, caps=False), twine_m)
    mb.add(hanging_loop(0.0, LOOP_R, 0.0025), twine_m)
    mb.add(L.lathe([(0.009, zs - 0.004), (0.015, zs + 0.004), (0.009, zs + 0.012)], 10), twine_m)  # the knot
    mb.build("PineconeFeeder")
    # perches: clinging round the coat, and on the top scales
    i = 0
    for k in range(5):
        a = -math.pi / 2 + 2 * math.pi * k / 5
        d = Vector((math.cos(a), math.sin(a), 0))
        t = 0.6
        perch(i, d * (coat_r(t) + 0.004) + Vector((0, 0, zs - t * Lc)), d)
        i += 1
    for a in (-math.pi / 2 - 0.9, -math.pi / 2 + 0.9):
        d = Vector((math.cos(a), math.sin(a), 0))
        t = 0.2
        perch(i, d * env(t) * 0.9 + Vector((0, 0, zs - t * Lc + 0.014)), d)
        i += 1
    return {"perches": i, "tris": L.count_tris()}


# ---------------------------------------------------------------- bird house


def wall_with_hole(w: float, h_eave: float, h_peak: float, hole_r: float, hole_c: tuple, t: float, n: int = 20):
    """A side wall in the YZ plane (x = 0 outer face, -t inner): a pentagon
    w wide (along Y, centred) from z = 0 to the eave and up to a peak, with
    a round hole. Returns a part with UVs (grain vertical)."""
    hy, hz = hole_c
    outline = []
    # the outline as a function of angle round the hole centre, by casting rays
    poly = [(-w / 2, 0.0), (w / 2, 0.0), (w / 2, h_eave), (0.0, h_peak), (-w / 2, h_eave)]

    def ray(a):
        dx, dz = math.cos(a), math.sin(a)
        best = 1e9
        for k in range(len(poly)):
            (x0, z0), (x1, z1) = poly[k], poly[(k + 1) % len(poly)]
            ex, ez = x1 - x0, z1 - z0
            den = dx * ez - dz * ex
            if abs(den) < 1e-12:
                continue
            tt = ((x0 - hy) * ez - (z0 - hz) * ex) / den
            uu = ((x0 - hy) * dz - (z0 - hz) * dx) / den
            if tt > 0 and -1e-9 <= uu <= 1 + 1e-9:
                best = min(best, tt)
        return (hy + dx * best, hz + dz * best)

    angs = [2 * math.pi * k / n for k in range(n)]
    # make sure the outline passes through the polygon's corners
    corner_angs = sorted(math.atan2(z - hz, y - hy) % (2 * math.pi) for y, z in poly)
    angs = sorted(set([round(a, 6) for a in angs + corner_angs]))
    outer = [ray(a) for a in angs]
    inner = [(hy + math.cos(a) * hole_r, hz + math.sin(a) * hole_r) for a in angs]
    m = len(angs)
    v, f, uv = [], [], []
    tile = 1 / 0.25
    for xoff in (0.0, -t):
        for (y, z) in outer + inner:
            v.append(Vector((xoff, y, z)))
    o_out, o_in, i_out, i_in = 0, m, 2 * m, 3 * m
    for k in range(m):
        k1 = (k + 1) % m
        # outer face (x = 0, facing +x)
        f.append((o_out + k, o_out + k1, o_in + k1, o_in + k))
        uv.append(tuple((v[i].y * tile, v[i].z * tile) for i in (o_out + k, o_out + k1, o_in + k1, o_in + k)))
        # inner face
        f.append((i_out + k, i_in + k, i_in + k1, i_out + k1))
        uv.append(tuple((v[i].y * tile, v[i].z * tile) for i in (i_out + k, i_in + k, i_in + k1, i_out + k1)))
        # the hole's bore
        f.append((o_in + k, o_in + k1, i_in + k1, i_in + k))
        uv.append(((0, 0), (0.05, 0), (0.05, 0.05), (0, 0.05)))
        # the outline's edge
        f.append((o_out + k1, o_out + k, i_out + k, i_out + k1))
        uv.append(((v[o_out + k1].y * tile, 0), (v[o_out + k].y * tile, 0), (v[o_out + k].y * tile, 0.06), (v[o_out + k1].y * tile, 0.06)))
    return v, f, uv


def bark_edge(r: random.Random, p0: Vector, p1: Vector, out: Vector, up: Vector, rad: float = 0.012, n: int = 16):
    """A rough strip of bark along a slab's live edge, bulging outwards."""
    pts = []
    radii = []
    for k in range(n + 1):
        s = k / n
        wob = 0.005 * math.sin(s * 7 + p0.x * 3 + p0.y * 5) + 0.0025 * math.sin(s * 23 + 1.7) + r.gauss(0, 0.001)
        pts.append(p0 + (p1 - p0) * s + out * (wob + rad * 0.25) + up * (0.002 * math.sin(s * 13 + p0.z * 9)))
        radii.append(rad * (0.82 + 0.2 * math.sin(s * 11 + p0.y * 5 + p0.x) + 0.12 * r.random()))
    return L.tube(pts, radii, n=6, caps=True, uv_tile=1 / 0.12, u_rep=1)


def birdhouse() -> dict:
    r = random.Random(4545)
    cedar = L.pbr("cedar", tex=L.texture("cedar", T.wood(512, 33, weathered=False, lines=16), 80), rough=0.78)
    post_m = L.pbr("post_weathered", tex=L.texture("post_wood", T.wood(256, 35, weathered=True, lines=10), 78), rough=0.92)
    bark_m = L.pbr("slab_bark", tex=L.texture("slab_bark", T.bark_dark(256), 78), rough=0.95)
    seed_m = L.pbr("house_seed", tex=L.texture("house_seed", T.seed_mix(256, 95, scale=0.8), 80), rough=0.9)
    W, D = 0.50, 0.32      # outside width (x) and depth (y)
    tf = 0.03              # floor thickness
    tw = 0.034             # end wall thickness
    eave, peak = 0.255, 0.315
    hole_r, hole_z = 0.064, 0.135
    mb = L.MeshBuilder()
    # floor
    mb.add(L.board((-W / 2, 0, tf / 2), (W / 2, 0, tf / 2), D, tf, up=(0, 0, 1), tile=1 / 0.3), cedar)
    # the front lip of the tray, between the end walls
    lip_h, lip_t = 0.068, 0.022
    mb.add(L.board((-W / 2 + tw, -D / 2 + lip_t / 2, tf + lip_h / 2 - 0.006), (W / 2 - tw, -D / 2 + lip_t / 2, tf + lip_h / 2 - 0.006),
                   lip_h, lip_t, up=(0, -1, 0), tile=1 / 0.3, v0=0.4), cedar)
    # end walls with round holes (pentagons, the peak mid-depth)
    wd = D - 0.03
    for s in (-1, 1):
        v, f, uv = wall_with_hole(wd, eave - tf, peak - tf, hole_r, (-0.012, hole_z - tf), tw, 24)
        if s < 0:
            v = [Vector((-p.x, p.y, p.z)) for p in v]
            f = [tuple(reversed(x)) for x in f]
            uv = [tuple(reversed(x)) for x in uv]
        v = [p + Vector((s * W / 2, 0.015, tf)) for p in v]
        mb.add((v, f, uv), cedar)
    # back wall: three boards
    bt = 0.022
    bh = (eave - tf) / 3
    for k in range(3):
        z = tf + bh * (k + 0.5)
        mb.add(L.board((-W / 2 + tw, D / 2 - bt / 2, z), (W / 2 - tw, D / 2 - bt / 2, z), bt, bh - 0.003, up=(0, 0, 1), tile=1 / 0.3,
                       v0=r.random()), cedar)
    # a beam under the ridge, wall to wall
    mb.add(L.board((-W / 2 + tw, 0.015, peak - 0.03), (W / 2 - tw, 0.015, peak - 0.03), 0.04, 0.05, up=(0, 0, 1), tile=1 / 0.3), cedar)
    # roof: two thick slabs meeting over the ridge, bark along their live edges
    over_f, over_s = 0.085, 0.065
    tr = 0.034
    half = wd / 2
    yr = 0.015
    theta = math.atan2(peak - eave, half)
    ridge = Vector((0, yr, peak))
    for s in (-1, 1):
        dirv = Vector((0, s * math.cos(theta), -math.sin(theta)))
        upn = Vector((0, s * math.sin(theta), math.cos(theta)))
        ls = (half + over_f) / math.cos(theta)
        b = ridge + dirv * ls
        mid = (ridge + b) / 2 + upn * tr / 2
        mb.add(L.board((-W / 2 - over_s, mid.y, mid.z), (W / 2 + over_s, mid.y, mid.z), ls, tr, up=tuple(upn),
                       tile=1 / 0.35, u0=0.3 * s), cedar)
        eave_p = b + upn * tr * 0.45
        mb.add(bark_edge(r, Vector((-W / 2 - over_s, eave_p.y, eave_p.z)), Vector((W / 2 + over_s, eave_p.y, eave_p.z)),
                         Vector((0, s, 0)), upn, 0.019, 20), bark_m)
        for sx in (-1, 1):
            e0 = Vector((sx * (W / 2 + over_s), ridge.y, ridge.z)) + upn * tr * 0.45
            e1 = Vector((sx * (W / 2 + over_s), b.y, b.z)) + upn * tr * 0.45
            mb.add(bark_edge(r, e0, e1, Vector((sx, 0, 0)), upn, 0.016, 9), bark_m)
    ridge_top = peak + tr / math.cos(theta)
    mb.add(bark_edge(r, Vector((-W / 2 - over_s, yr, ridge_top - 0.004)), Vector((W / 2 + over_s, yr, ridge_top - 0.004)),
                     Vector((0, 0, 1)), Vector((0, 0, 1)), 0.016, 20), bark_m)
    # seed on the floor, heaped a little in the middle
    sv = []
    for i in range(13):
        for j in range(7):
            x = -W / 2 + tw + 0.004 + (W - 2 * tw - 0.008) * i / 12
            y = -D / 2 + lip_t + 0.002 + (D - lip_t - bt - 0.006) * j / 6
            hgt = 0.008 + 0.016 * math.exp(-((x / 0.2) ** 2 + ((y - 0.0) / 0.12) ** 2)) + 0.003 * fbm3((x * 20, y * 20, 0), 4, 2, 1)
            sv.append(Vector((x, y, tf + hgt)))
    seed_part = L.grid(12, 6, lambda i, j: sv[j * 13 + i], lambda i, j: (sv[j * 13 + i].x * 5, sv[j * 13 + i].y * 5))
    mb.add(seed_part, seed_m)
    # the post: a big weathered round post behind, from the ground to above
    # the roof, with a hanging block on its front over the ridge
    post_r = 0.075
    pc = Vector((0, D / 2 + post_r - 0.006, 0))
    top_z = peak + 0.17

    def post_wob(a, z):
        return 1 + 0.05 * math.sin(3 * a + 1) + 0.03 * math.sin(5 * a + z * 4)
    mb.add(L.lathe([(post_r, -1.47), (post_r * 1.02, -0.8), (post_r, 0.0), (post_r * 0.97, top_z - 0.01), (post_r * 0.85, top_z),
                    (0.0, top_z + 0.004)], 14, c=tuple(pc), uv_scale=(2, 1 / 0.35), wobble=post_wob), post_m)
    mb.add(L.board((0, pc.y - post_r - 0.012, ridge_top + 0.004), (0, pc.y - post_r - 0.012, top_z + 0.03), 0.07, 0.036,
                   up=(0, -1, 0), tile=1 / 0.2, v0=0.2), cedar)
    # a cleat under the floor screwed to the post
    mb.add(L.board((0, D / 2 - 0.08, -0.03), (0, D / 2 + 0.02, -0.03), 0.09, 0.06, up=(0, 0, 1), tile=1 / 0.2), cedar)
    mb.build("BirdHouse")
    # perches: the front lip, the end holes' sills and the ridge
    i = 0
    lip_top = tf + lip_h - 0.006
    for x in (-0.15, 0.0, 0.15):
        perch(i, (x, -D / 2 + lip_t / 2, lip_top + 0.002), (0, -1, 0))
        i += 1
    for s in (-1, 1):
        perch(i, (s * (W / 2 - tw / 2), 0.015 - 0.012, hole_z - hole_r + 0.001), (s, 0, 0))
        i += 1
    for x in (-0.15, 0.15):
        perch(i, (x, yr, ridge_top + 0.014), (0, -1, 0))
        i += 1
    return {"perches": i, "tris": L.count_tris()}


# ---------------------------------------------------------------- bird bath


def birdbath() -> dict:
    stone = L.pbr("cast_stone", tex=L.texture("cast_stone", T.concrete(512), 80), rough=0.9)
    water = L.pbr("water", color=(0.025, 0.035, 0.03), rough=0.03)
    # a turned cast-stone pedestal: stepped plinth, a column with two ring
    # mouldings, then the basin flaring out to a rolled rim
    prof = [(0.0, 0.0), (0.175, 0.0), (0.177, 0.022), (0.169, 0.03), (0.169, 0.042), (0.153, 0.05), (0.14, 0.062),
            (0.118, 0.071), (0.1, 0.083), (0.087, 0.1), (0.09, 0.114), (0.081, 0.124), (0.071, 0.148), (0.065, 0.24),
            (0.063, 0.33), (0.065, 0.388), (0.079, 0.398), (0.081, 0.416), (0.069, 0.428), (0.061, 0.45), (0.059, 0.48),
            (0.062, 0.505), (0.07, 0.522), (0.11, 0.548), (0.17, 0.58), (0.225, 0.608), (0.258, 0.632),
            (0.272, 0.648), (0.276, 0.664), (0.268, 0.674), (0.252, 0.675), (0.242, 0.664), (0.225, 0.648), (0.17, 0.622),
            (0.1, 0.605), (0.0, 0.6)]
    mb = L.MeshBuilder()

    def wob(a, z):
        return 1 + 0.006 * math.sin(7 * a + z * 10)
    mb.add(L.lathe(prof, 40, uv_scale=(4, 1 / 0.35), wobble=wob), stone)
    zw = 0.652
    # the water: a still disc just under the rim, meeting the bowl's inner wall
    rw = 0.232
    mb.add(L.lathe([(rw, zw), (0.0, zw)], 40), water)
    mb.build("BirdBath")
    i = 0
    for k in range(6):
        a = -math.pi / 2 + 2 * math.pi * k / 6
        d = Vector((math.cos(a), math.sin(a), 0))
        perch(i, d * 0.262 + Vector((0, 0, 0.676)), d)
        i += 1
    return {"perches": i, "tris": L.count_tris()}


# ---------------------------------------------------------------- trail camera


def trailcam() -> dict:
    camo_m = L.pbr("camo", tex=L.texture("camo", T.camo(512), 80), rough=0.7)
    black = L.pbr("rubber_black", color=(0.06, 0.06, 0.06), rough=0.6)
    lens_m = L.pbr("lens_glass", color=(0.04, 0.05, 0.07), rough=0.05)
    ring_m = L.pbr("lens_ring", color=(0.18, 0.18, 0.18), rough=0.35, metal=0.5)
    ir_m = L.pbr("ir_panel", tex=L.texture("ir_panel", ir_panel(), 85), rough=0.15)
    pir_m = L.pbr("pir_window", tex=L.texture("pir_window", pir_window(), 85), rough=0.55)
    strap_m = L.pbr("webbing", tex=L.texture("webbing", T.webbing(64), 90), rough=0.9)
    bw, bd, bh = 0.104, 0.072, 0.145
    yb = -0.006           # the back, a strap's thickness off the post
    yf = yb - bd          # the front
    mb = L.MeshBuilder()
    # the housing: a rounded box; a seam where front and back halves meet
    mb.add(L.rounded_box(-bw / 2, yf, -bh / 2, bw / 2, yb, bh / 2, 0.014, 2), camo_m, uv_scale=1 / 0.16)
    mb.add(L.rounded_box(-bw / 2 - 0.0012, yf + 0.03, -bh / 2 - 0.0012, bw / 2 + 0.0012, yf + 0.034, bh / 2 + 0.0012, 0.013, 2), black)
    # IR panel across the top of the front
    pz0, pz1 = 0.022, 0.064
    mb.add(L.rounded_box(-0.04, yf - 0.003, pz0, 0.04, yf + 0.004, pz1, 0.006, 1), black)
    mb.add(L.quad((-0.036, yf - 0.0032, pz0 + 0.004), (0.036, yf - 0.0032, pz0 + 0.004), (0.036, yf - 0.0032, pz1 - 0.004),
                  (-0.036, yf - 0.0032, pz1 - 0.004)), ir_m)
    # the lens, below the panel
    lc = Vector((0.0, yf, 0.0))
    ring = L.lathe([(0.0125, 0.0), (0.0125, 0.006), (0.0105, 0.0075), (0.0085, 0.0075)], 20)
    mb.add(L.xform(ring, tuple(lc), (math.radians(90), 0, 0)), ring_m)
    glass = L.lathe([(0.0086, 0.0062), (0.0, 0.0068)], 20)
    mb.add(L.xform(glass, tuple(lc), (math.radians(90), 0, 0)), lens_m)
    # a little light sensor beside it
    mb.add(L.xform(L.lathe([(0.0025, 0.0), (0.0025, 0.002), (0.0, 0.0022)], 8), (0.026, yf, 0.004), (math.radians(90), 0, 0)), lens_m)
    # the PIR window: a frosted rounded lens lower down
    mb.add(L.rounded_box(-0.019, yf - 0.002, -0.05, 0.019, yf + 0.004, -0.024, 0.004, 2), black)
    mb.add(ellipsoid((0.0, yf - 0.001, -0.037), (0.0155, 0.0075, 0.0105), Matrix.Identity(3), 10, 6), pir_m, uv_scale=1 / 0.035)
    # latches on the right side, a hinge on the left
    for z in (0.035, -0.035):
        mb.add(L.rounded_box(bw / 2 - 0.002, yf + 0.022, z - 0.009, bw / 2 + 0.006, yf + 0.044, z + 0.009, 0.002, 1), black)
    mb.add(L.lathe([(0.004, -0.05), (0.004, 0.05)], 8, c=(-bw / 2 - 0.002, yf + 0.032, 0.0), close_top=True, close_bottom=True), black)
    # strap guides on the back, and the strap round the post
    for x in (-0.03, 0.03):
        mb.add(L.rounded_box(x - 0.008, yb - 0.004, -0.018, x + 0.008, yb + 0.002, 0.018, 0.002, 1), black)
    post_r = 0.072
    pcy = post_r          # the post's centre, behind the origin
    sw, st = 0.025, 0.0018
    left = Vector((-bw / 2 + 0.01, yb + 0.001, 0))
    right = Vector((bw / 2 - 0.01, yb + 0.001, 0))
    arc = []
    for k in range(29):
        a = math.pi - math.pi * k / 28  # from the post's left, round its back, to its right
        arc.append(Vector((math.cos(a) * (post_r + st), pcy + math.sin(a) * (post_r + st), 0.0)))
    path = [Vector((-bw / 2 - 0.003, yf + 0.024, 0)), Vector((-bw / 2 - 0.003, yb - 0.005, 0)), left] + arc + \
           [right, Vector((bw / 2 + 0.003, yb - 0.005, 0)), Vector((bw / 2 + 0.003, yb - 0.02, 0))]
    band = []
    for k in range(len(path) - 1):
        p0, p1 = path[k], path[k + 1]
        if (p1 - p0).length < 1e-5:
            continue
        tdir = (p1 - p0).normalized()
        nrm = tdir.cross(Vector((0, 0, 1))).normalized()
        h = Vector((0, 0, sw / 2))
        q0, q1, q2, q3 = p0 - h, p1 - h, p1 + h, p0 + h
        v = [q0 + nrm * st / 2, q1 + nrm * st / 2, q2 + nrm * st / 2, q3 + nrm * st / 2,
             q0 - nrm * st / 2, q1 - nrm * st / 2, q2 - nrm * st / 2, q3 - nrm * st / 2]
        f = [(0, 1, 2, 3), (7, 6, 5, 4), (3, 2, 6, 7), (4, 5, 1, 0)]
        s0, s1 = k * 0.33, (k + 1) * 0.33
        band.append((v, f, [((s0, 0), (s1, 0), (s1, 0.4), (s0, 0.4))] * 4))
    mb.add(L.merge(*band), strap_m)
    # the buckle on the right
    mb.add(L.rounded_box(bw / 2 + 0.001, yb - 0.02, -0.017, bw / 2 + 0.008, yb + 0.004, 0.017, 0.002, 1), black)
    mb.build("TrailCam")
    perch(0, (0.0, yf + bd * 0.45, bh / 2 + 0.002), (0, -1, 0))
    return {"perches": 1, "tris": L.count_tris()}


def ir_panel():
    """Dark smoked cover over a grid of infrared LEDs."""
    import numpy as np
    w, h = 128, 64
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    c = np.zeros((h, w, 3)) + np.array([22, 22, 24.0])
    cols, rows = 12, 5
    for i in range(cols):
        for j in range(rows):
            cx = (i + 0.5) * w / cols
            cy = (j + 0.5) * h / rows
            d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
            c = np.where((d < 3.6)[..., None], np.array([46, 30, 32.0]), c)
            c = np.where((d < 1.6)[..., None], np.array([70, 40, 42.0]), c)
    return np.clip(c, 0, 255).astype(np.uint8)


def pir_window():
    """The frosted Fresnel lens of a motion sensor: fine ridges."""
    import numpy as np
    w = h = 64
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    ridges = 0.5 + 0.5 * np.cos(xx / w * 2 * np.pi * 10)
    c = np.array([188, 188, 180.0]) * (0.86 + 0.1 * ridges)[..., None]
    return np.clip(c, 0, 255).astype(np.uint8)
