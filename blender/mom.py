"""Mom: a biblical angel of the ophan kind. Interlocking gold rings covered in
eyes around a burning core with one great eye, six wings, and a fan of hard
rays. No skeleton; the game spins the rings, flaps the wings, turns the rays
and points the core's eye.

  Mom (root, centred on her core, facing -X: into the room through the door)
    Core          the great eye (looks along -X)
    RingA/B/C     each a torus in its own local XY plane (spin axis local Z)
    Wing0..5      pivot at the centre; the feathers fan out from it
    Rays          a flat star of light behind everything
"""

from __future__ import annotations

import math

from mathutils import Euler, Vector

from common import MeshBuilder, empty, hexrgb, mat, quad, rng, sphere, torus, tri, xform
from layout import MOM_POS


def eye(mb: MeshBuilder, pos, normal, size: float, white, iris, pupil) -> None:
    """An almond eye on a surface, looking along `normal`."""
    n = Vector(normal).normalized()
    q = Vector((0, 0, 1)).rotation_difference(n)
    body = sphere(6, 4, 1.0, s=(size * 1.5, size * 0.85, size * 0.45))
    v, f, _ = body
    mb.add(([q @ p + Vector(pos) for p in v], f, None), white)
    ir = sphere(6, 3, 1.0, s=(size * 0.6, size * 0.6, size * 0.2), zmin=0.0)
    v, f, _ = ir
    mb.add(([q @ (p + Vector((0, 0, size * 0.33))) + Vector(pos) for p in v], f, None), iris)
    pp = sphere(4, 2, 1.0, s=(size * 0.28, size * 0.28, size * 0.1), zmin=0.0)
    v, f, _ = pp
    mb.add(([q @ (p + Vector((0, 0, size * 0.48))) + Vector(pos) for p in v], f, None), pupil)


def build() -> None:
    r = rng(7)
    gold = mat("glow_gold", hexrgb("#c8961e"), emit=1.0)
    gold_hi = mat("glow_gold_hi", hexrgb("#f2d04a"), emit=1.0)
    white = mat("glow_eyewhite", hexrgb("#fff6c2"), emit=1.0)
    iris = mat("glow_iris", hexrgb("#2f74a0"), emit=1.0)
    pupil = mat("glow_pupil", hexrgb("#07060d"), emit=1.0)
    core_m = mat("glow_core", hexrgb("#fff6c2"), emit=1.0)
    feather = mat("glow_feather", hexrgb("#ece8f4"), emit=1.0)
    feather_mid = mat("glow_feather_mid", hexrgb("#f6d6a8"), emit=1.0)
    feather_tip = mat("glow_feather_tip", hexrgb("#c8961e"), emit=1.0)
    ray = mat("glow_ray", hexrgb("#fff6c2"), emit=1.0)
    ray2 = mat("glow_ray2", hexrgb("#f2d04a"), emit=1.0)

    root = empty("Mom", loc=MOM_POS)

    # ------------------------------------------------------------ core and its great eye (facing -X)
    core = MeshBuilder()
    core.add(sphere(10, 8, 0.15), gold_hi)
    eye(core, (-0.13, 0, 0), (-1, 0, 0), 0.075, white, iris, pupil)
    core.build("Core", parent=root)

    # ------------------------------------------------------------ three rings with eyes
    rings = [("RingA", 0.42, (0.0, math.pi / 2, 0.0)),      # faces the room (axis along X)
             ("RingB", 0.5, (math.pi / 2, 0.0, 0.0)),       # edge-on, axis along Y
             ("RingC", 0.36, (0.0, 0.35, 0.0))]          # nearly level, tilted toward the room
    for name, R, rot in rings:
        mb = MeshBuilder()
        mb.add(torus(R, 0.045, 24, 5), gold)
        mb.add(torus(R + 0.05, 0.012, 24, 3), gold_hi)
        n_eyes = 12
        for k in range(n_eyes):
            a = 2 * math.pi * (k + 0.5) / n_eyes
            for side in (1, -1):
                pos = (math.cos(a) * R, math.sin(a) * R, side * 0.04)
                eye(mb, pos, (0.0, 0.0, side), 0.032, white, iris, pupil)
        ob = mb.build(name, parent=root)
        ob.rotation_euler = rot

    # ------------------------------------------------------------ six wings in the frontal plane (YZ), behind
    # wing direction: angle in the YZ plane measured from up (+Z) toward +Y
    wings = [(0.45, 0.85), (-0.45, 0.85), (1.45, 0.78), (-1.45, 0.78), (2.45, 0.62), (-2.45, 0.62)]
    for k, (ang, length) in enumerate(wings):
        mb = MeshBuilder()
        side = 1 if ang > 0 else -1
        for j in range(7):
            spread = (j - 3) / 3  # -1..1 across the fan
            a = ang + spread * 0.42 * side
            ln = length * (1.0 - 0.28 * abs(spread)) * (1.0 + r.uniform(-0.04, 0.04))
            d = Vector((0.0, math.sin(a), math.cos(a)))
            perp = Vector((0.0, math.cos(a), -math.sin(a)))
            base = d * 0.22
            x = 0.06 + 0.01 * j
            p0 = Vector((x, 0, 0)) + base
            w = 0.07
            p1 = Vector((x, 0, 0)) + d * (ln * 0.55) + perp * w
            p2 = Vector((x, 0, 0)) + d * ln
            p3 = Vector((x, 0, 0)) + d * (ln * 0.55) - perp * w
            mid = Vector((x - 0.004, 0, 0)) + d * (ln * 0.78)
            m_in = feather if j % 2 == 0 else feather_mid
            mb.add(tri(p0, p1, p3), m_in)
            mb.add(tri(p0, p3, p1), m_in)
            mb.add(tri(p1, p2, mid), feather_tip)
            mb.add(tri(p3, mid, p2), feather_tip)
            mb.add(tri(p1, mid, p2), feather_tip)
            mb.add(tri(p3, p2, mid), feather_tip)
            mb.add(tri(p1, mid, p3), m_in)
            mb.add(tri(p1, p3, mid), m_in)
        mb.build(f"Wing{k}", parent=root)

    # ------------------------------------------------------------ rays: a hard star of light
    mb = MeshBuilder()
    n = 24
    for k in range(n):
        a = 2 * math.pi * k / n
        ln = 1.35 if k % 2 == 0 else 0.95
        if k % 3 == 0:
            ln *= 1.15
        w = 0.05 if k % 2 == 0 else 0.035
        d = Vector((0.0, math.sin(a), math.cos(a)))
        perp = Vector((0.0, math.cos(a), -math.sin(a)))
        x = 0.17
        p0 = Vector((x, 0, 0)) + d * 0.2 + perp * w
        p1 = Vector((x, 0, 0)) + d * ln
        p2 = Vector((x, 0, 0)) + d * 0.2 - perp * w
        m = ray if k % 2 == 0 else ray2
        mb.add(tri(p0, p1, p2), m)
        mb.add(tri(p0, p2, p1), m)
    mb.build("Rays", parent=root)
