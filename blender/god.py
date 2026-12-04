"""God: a grown man with a full beard and broad shoulders, in a red flannel
shirt over a t-shirt, sleeves rolled, jeans and leather shoes, sitting at his
desk. His office chair is its own model beside him, so he can get up and walk
away from it.

His body is sculpted, not assembled: each part (head with beard and hair,
shirt, t-shirt, jeans, shoes, forearms and hands) is a signed distance field
made of anatomical masses (skull, brow ridge, cheekbones, jaw, nose, lips,
ears; ribcage, pectorals, shoulder blades, deltoids; pelvis, thighs, knees,
shins; palm, knuckles, fingers) blended smoothly, with folds and clumps
pushed into the surface, then meshed (sdf.py) and reduced to a game budget.
What a texture would carry on skin and cloth (lips, a ruddy nose, nails,
denim fades, shadow in every crease) is baked into vertex colours from the
same fields.

The skin is weighted to the joints in godrig.py, which the game turns (see
its docstring). The rest pose is seated:
  God (root, on the floor; turning it swivels him, moving it walks him)
    Body (hips; raised by STAND_LIFT to stand)
      ThighL/R > ShinL/R > FootL/R
      Torso > Chest > Neck > Head > Jaw, EyeL/R, LidL/R
                    > ArmL/R > ForearmL/R > WristL/R > HandL/R > fingers
  Chair (its own root, at the same spot as God in scene 1)
He faces +Y in Blender, which is -Z in three.js.
"""

from __future__ import annotations

import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix

import sdf
from common import MeshBuilder, empty, frustum, hexrgb, image, mat, prism, segment, sphere as low_sphere
from godrig import ANKLE, ANKLE_UP, HIP_X, HIP_Z, KNEE, LEG_BEND, STAND_LIFT, Seg, Skeleton, seg_weights, smoothstep, top4  # noqa: F401
from layout import GOD_ROOT
from sdf import (box, chain, cone, cut, displace, ellipsoid, inter, mirror_x, offset, plane, rot, sphere, union,
                 vnoise)

S = Skeleton()
SEAT_TOP = 0.45   # the chair cushion (build_chair)
FAST = os.environ.get("GOD_FAST") == "1"   # coarser grids while sculpting


def F32(a) -> np.ndarray:
    return np.asarray(a, dtype=np.float32)


# ---------------------------------------------------------------- the chair


def build_chair(chair_m, chair_metal) -> None:
    root = empty("Chair", loc=GOD_ROOT)
    ch = MeshBuilder()
    for k in range(5):
        a = math.pi / 2 + 2 * math.pi * k / 5
        tip = (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.05)
        ch.add(segment((0, 0, 0.08), tip, 0.022, 0.016, n=4), chair_metal)
        ch.add(low_sphere(6, 3, 0.028, c=(tip[0], tip[1], 0.028)), chair_m)
    ch.add(prism(6, 0.03, 0.025, SEAT_TOP - 0.13, c=(0, 0, 0.07)), chair_metal)
    ch.add(frustum(0.5, 0.48, 0.48, 0.46, 0.07, c=(0, -0.01, SEAT_TOP - 0.07)), chair_m)
    ch.add(segment((0, -0.22, SEAT_TOP - 0.02), (0, -0.3, SEAT_TOP + 0.13), 0.02, 0.02, n=4), chair_metal)
    back = frustum(0.42, 0.06, 0.4, 0.05, 0.42, c=(0, -0.31, SEAT_TOP + 0.09), dy1=-0.05)
    ch.add(back, chair_m)
    ch.build("ChairMesh", parent=root)


# ---------------------------------------------------------------- textures


def tex_flannel():
    """A 16x16 tartan: red ground, a broad black band and a thin one, a warm line. Where two colours
    cross they mix (the weave is far finer than a texel), so the bands read as plaid, not noise."""
    R, K, L = np.array(hexrgb("#b0342c")), np.array(hexrgb("#1e1418")), np.array(hexrgb("#d8784a"))
    sett = [R, R, R, R, R, K, K, K, K, R, R, L, R, R, K, R]
    px = []
    for y in range(16):
        for x in range(16):
            px.append(tuple(0.5 * (sett[x] + sett[y])))
    return image("flannel", 16, 16, px)


FLANNEL_TILE = 0.15   # metres per repeat of the tartan


# ---------------------------------------------------------------- the head


def head_origin() -> np.ndarray:
    """Between the ear canals: the head is modelled around this point."""
    return S.P("Head") + np.array([0.0, 0.005, 0.03])


def ear(c: np.ndarray) -> sdf.Field:
    """The right ear (x > 0), its middle at c."""
    M = (rot(0.0, 0.0, 0.32) @ rot(0.26, 0.0, 0.0)).astype(np.float32)

    def loc(*a):
        return c + M @ np.array(a)

    shell = ellipsoid(c, (0.0078, 0.018, 0.03), M)
    lobe = ellipsoid(loc(-0.001, 0.005, -0.028), (0.006, 0.0095, 0.009), M)
    tragus = sphere(loc(-0.0005, 0.016, -0.007), 0.0042)
    e = union(0.005, shell, lobe, tragus)
    concha = ellipsoid(loc(0.0072, 0.005, -0.008), (0.006, 0.0095, 0.0115), M)
    fossa = ellipsoid(loc(0.0072, -0.004, 0.011), (0.0038, 0.0085, 0.014), M)
    return cut(e, 0.0025, concha, fossa)


def head_fields() -> dict[str, sdf.Field]:
    """The head in thirds: hairline to brow, brow to the base of the nose, nose to chin, each about 0.065 m."""
    O = head_origin()

    def at(x, y, z) -> np.ndarray:
        return O + np.array([x, y, z])

    E = S.P("EyeR") - O                      # the right eye's centre, relative to O
    skull = union(0.035,
                  ellipsoid(at(0, -0.016, 0.045), (0.073, 0.096, 0.087)),
                  ellipsoid(at(0, 0.048, 0.07), (0.061, 0.047, 0.064)))      # the broad, upright forehead
    temples = mirror_x(ellipsoid(at(0.071, 0.056, 0.042), (0.011, 0.02, 0.019)))
    brow = union(0.012,
                 mirror_x(cone(at(0.01, 0.099, 0.041), at(0.052, 0.084, 0.044), 0.0128, 0.0094)),
                 sphere(at(0, 0.099, 0.04), 0.0112))
    # the eye under its lids: the skin is shaped over the ball, then opened in an almond
    mound = mirror_x(ellipsoid(at(*E) + [0, 0.0005, 0.0005], (0.0188, 0.0148, 0.0132)))
    cheek = mirror_x(union(0.012,
                           ellipsoid(at(0.052, 0.064, -0.004), (0.021, 0.02, 0.015), rot(0, 0.25, 0.4)),
                           cone(at(0.058, 0.05, 0.0), at(0.069, 0.008, 0.004), 0.009, 0.0075)))
    maxilla = ellipsoid(at(0, 0.071, -0.032), (0.044, 0.036, 0.037))
    # a strong, square jaw: the ramus down from in front of the ear, a hard angle, the body out to a broad chin
    jaw = mirror_x(union(0.012,
                         cone(at(0.056, 0.014, -0.008), at(0.05, 0.004, -0.07), 0.011, 0.013),
                         cone(at(0.05, 0.004, -0.07), at(0.022, 0.078, -0.094), 0.013, 0.013)))
    chin = box(at(0, 0.087, -0.09), (0.017, 0.009, 0.009), 0.008)
    lowerface = ellipsoid(at(0, 0.04, -0.045), (0.05, 0.055, 0.052))
    # the masseter from the cheekbone down to the angle of the jaw, and the cheek in front of it, so the face
    # runs from cheekbone to jaw in one plane instead of dipping between them
    masseter = mirror_x(union(0.012,
                              cone(at(0.06, 0.03, -0.004), at(0.055, 0.022, -0.058), 0.012, 0.0115),
                              ellipsoid(at(0.043, 0.06, -0.034), (0.017, 0.021, 0.024))))
    # a straight, strong nose: the bridge, a full tip, wide wings
    nose = union(0.006,
                 cone(at(0, 0.098, 0.03), at(0, 0.117, -0.015), 0.0082, 0.0094),
                 sphere(at(0, 0.1185, -0.021), 0.0112),
                 mirror_x(sphere(at(0.0142, 0.104, -0.027), 0.0088)),
                 cone(at(0, 0.115, -0.029), at(0, 0.103, -0.037), 0.0045, 0.004),
                 ellipsoid(at(0, 0.088, 0.002), (0.016, 0.02, 0.028)))
    # full lips with a cupid's bow; the mouth line is 0.023 below the nose
    upper_lip = union(0.003,
                      ellipsoid(at(0, 0.097, -0.054), (0.024, 0.0095, 0.0066)),
                      mirror_x(ellipsoid(at(0.006, 0.0995, -0.0525), (0.008, 0.007, 0.005))))
    lower_lip = ellipsoid(at(0, 0.0938, -0.0662), (0.0212, 0.0103, 0.0078))
    # the neck leans a little forward from its base to the skull; the two strap muscles run from
    # behind the ears to the notch between the collarbones, and the nape thickens into the shoulders
    neck = union(0.02,
                 cone(at(0, -0.03, -0.25), at(0, -0.004, -0.03), 0.066, 0.058),
                 mirror_x(cone(at(0.05, -0.016, -0.03), at(0.016, 0.036, -0.2), 0.012, 0.013)),
                 cone(at(0, -0.042, -0.05), at(0, -0.05, -0.2), 0.03, 0.029))
    ears = mirror_x(ear(at(0.074, -0.013, 0.012)))

    face = union(0.024, skull, cheek, maxilla, jaw, chin, lowerface, masseter, neck)
    face = sdf.cut(face, 0.02, temples)
    face = union(0.012, face, brow)
    face = union(0.008, face, mound)
    face = union(0.008, face, nose)
    face = union(0.004, face, upper_lip, lower_lip)
    face = union(0.004, face, ears)
    bare = face
    sockets = mirror_x(ellipsoid(at(*E) + [0, 0.0125, 0.0017], (0.016, 0.0118, 0.0068), rot(0, -0.08, 0)))
    nostrils = mirror_x(ellipsoid(at(0.0072, 0.108, -0.0345), (0.0042, 0.0058, 0.0032), rot(0, 0, 0.35)))
    mouth = union(0.003,
                  box(at(0, 0.106, -0.0603), (0.0235, 0.009, 0.0004), 0.0004),
                  ellipsoid(at(0, 0.074, -0.0605), (0.023, 0.024, 0.011)))
    skin = cut(face, 0.003, sockets)
    skin = cut(skin, 0.002, nostrils)
    skin = cut(skin, 0.0012, mouth)
    O32 = F32(O)

    # ---- the beard: close-cropped, so the jaw still shows; over the jaw, cheeks, chin and upper lip
    def beard_thick(p):
        q = p - O32
        z, y = q[:, 2], q[:, 1]
        t = 0.0042 + 0.0045 * smoothstep(-0.03, -0.1, z) * smoothstep(0.0, 0.05, y) \
            + 0.002 * smoothstep(0.05, 0.085, y) * smoothstep(-0.07, -0.1, z)
        t = t + 0.0013 * vnoise(p, 160.0, 3) + 0.0007 * vnoise(p, 420.0, 4)
        return t * smoothstep(0.0, 0.0035, -beard_region(p)) - 0.0005

    beard_shell = displace(skin, beard_thick)
    lips_room = ellipsoid(at(0, 0.101, -0.0625), (0.0245, 0.03, 0.0122))

    def beard_region(p):
        q = p - O32
        y, z = q[:, 1], q[:, 2]
        ax = np.abs(q[:, 0])
        wob = 0.002 * vnoise(p, 140.0, 5)
        cheek_line = (z + 0.92 * y - 0.043 + 0.012 * smoothstep(0.03, 0.06, ax)) * 0.74 + wob
        neck_line = (-0.07 - 0.95 * (y + 0.01) - z) * 0.62 + wob
        back_line = -0.012 - y + 0.02 * smoothstep(-0.03, -0.09, z)
        beard = np.maximum.reduce([cheek_line, neck_line, back_line])
        # the moustache: under the nose, down past the corners of the mouth into the beard
        top = z - (-0.042 + 0.006 * smoothstep(0.008, 0.024, ax)) + wob * 0.5
        mous = np.maximum.reduce([top, ax - 0.034, 0.06 - y, -0.085 - z])
        return np.maximum.reduce([np.minimum(beard, mous), -lips_room(p), -ear_room(p) + 0.003])

    beard = beard_shell

    # ---- the hair: short, pushed back, clumped; it follows the skull
    def hair_thick(p):
        q = p - O32
        y, z = q[:, 1], q[:, 2]
        t = 0.005 + 0.009 * smoothstep(0.03, 0.12, z) + 0.003 * smoothstep(0.0, 0.08, y) * smoothstep(0.07, 0.12, z)
        clumps = 0.003 * vnoise(p * F32([1.0, 0.45, 1.0]), 120.0, 7)
        return t + clumps + 0.001 * vnoise(p, 380.0, 8)

    # over the skull and down the back of the neck to a nape line level with the mouth
    cap = displace(union(0.035, skull, brow, sdf.offset(neck, 0.005)), hair_thick)
    ear_room = mirror_x(ellipsoid(at(0.074, -0.012, 0.014), (0.03, 0.026, 0.036)))

    def hair_region(p):
        q = p - O32
        y, z = q[:, 1], q[:, 2]
        ax = np.abs(q[:, 0])
        line = 0.092 - 1.05 * np.maximum(0.055 - y, 0) + 0.2 * np.maximum(y - 0.055, 0)
        line = line + 0.014 * smoothstep(0.03, 0.058, ax) * smoothstep(0.02, 0.06, y)
        wob = 0.002 * vnoise(p, 150.0, 9)
        return np.maximum(line - z + wob, -ear_room(p) + 0.004)

    hair = inter(0.004, cap, hair_region)

    # ---- heavy brows: hair lying on the brow ridge, thick at the inner ends, arched two-thirds out
    def brow_region(p):
        q = p - O32
        ax, z = np.abs(q[:, 0]), q[:, 2]
        t = np.clip((ax - 0.006) / 0.05, 0, 1)
        zc = 0.0452 + 0.0055 * np.sin(t * np.pi * 0.85) - 0.004 * t
        half = 0.0062 * (1 - 0.5 * t) + 0.0012
        return np.maximum.reduce([np.abs(z - zc) - half, 0.0055 - ax, ax - 0.0575, 0.05 - q[:, 1]])

    def brow_thick(p):
        inside = np.clip(-brow_region(p) / 0.0045, 0, 1) * smoothstep(0.0055, 0.011, np.abs(p[:, 0] - O32[0]))
        return (0.0036 + 0.0012 * vnoise(p * F32([0.3, 1.0, 1.0]), 700.0, 10)) * np.sqrt(inside) - 0.0004

    brows = displace(skin, brow_thick)
    lips = union(0.0, upper_lip, lower_lip)

    # each hairy part as its own thin layer over the skin, so its edge is drawn where it meets the skin
    # Each hairy part is its own thin layer over the skin, so its edge is drawn where it meets the skin. Where
    # a layer thins out it would lie on the skin and flicker against it, so it stops wherever it is thinner
    # than `least`: its edge is a small clean step.
    def layer(f, region, depth, thick, least):
        return lambda p: np.maximum.reduce([f(p), -(skin(p) + depth), region(p), (least - thick(p)) * 0.5])

    return {"skin": skin, "beard": beard, "hair": hair, "brows": brows, "lips": lips, "mouth": mouth, "bare": bare,
            "beard_layer": layer(beard, beard_region, 0.0028, beard_thick, 0.0011),
            "hair_layer": layer(hair, lambda p: hair_region(p) + 0.0022, 0.0035, hair_thick, 0.0004),
            "brow_layer": layer(brows, lambda p: brow_region(p) - 0.0008, 0.002, brow_thick, 0.0009)}


# ---------------------------------------------------------------- the shirt, t-shirt, jeans


def body_core(drape: float = 0.0) -> sdf.Field:
    """The torso under the shirt (the t-shirt is this, a little in): a ribcage wider than the waist,
    with lats that widen the back under the arms, pecs, shoulder blades and the trapezius sloping
    from the neck to the shoulders. With drape > 0 the hollows are bridged, as cloth hangs across
    them: from the chest straight down onto the belly, with no waist."""
    ribs = ellipsoid((0, -0.035, 0.868), (0.152, 0.118, 0.17))
    lats = mirror_x(ellipsoid((0.098, -0.055, 0.885), (0.078, 0.095, 0.115)))
    belly = ellipsoid((0, -0.012, 0.7), (0.132, 0.088, 0.115))
    waist = ellipsoid((0, -0.035, 0.69), (0.14, 0.093, 0.115))
    hips = ellipsoid((0, -0.035, 0.605), (0.155, 0.104, 0.08))
    pecs = mirror_x(ellipsoid((0.066, 0.05, 0.925), (0.072, 0.033, 0.052), rot(0, 0.0, 0.25)))
    blades = mirror_x(ellipsoid((0.07, -0.118, 0.918), (0.066, 0.034, 0.076), rot(0, 0.2, 0)))
    traps = mirror_x(cone((0.04, -0.05, 1.07), (0.15, -0.047, 1.022), 0.042, 0.036))
    neckbase = cone((0, -0.035, 1.0), (0, -0.03, 1.08), 0.062, 0.058)
    t = union(0.06 + drape, ribs, lats, belly, waist, hips)
    t = union(0.035 + drape * 0.6, t, pecs, blades)
    return union(0.03, t, traps, neckbase)


def sleeve_field(side: str) -> sdf.Field:
    """A loose flannel sleeve over the shoulder and upper arm, rolled to just below the elbow."""
    s = 1 if side == "R" else -1
    A, E = S.P(f"Arm{side}"), S.P(f"Forearm{side}")
    f = S.axis(f"Forearm{side}")
    top, bot = E + f * 0.052, E + f * 0.118
    deltoid = ellipsoid(S.at(f"Arm{side}", (s * 0.008, 0.002, -0.04)), (0.054, 0.06, 0.064), F32(S.R[f"Arm{side}"]))
    upper = cone(A, E, 0.058, 0.051)
    fore = cone(E, top, 0.05, 0.051)
    roll = union(0.004, cone(top, top + f * 0.032, 0.059, 0.059), cone(top + f * 0.036, bot, 0.059, 0.058))
    sl = union(0.022, deltoid, upper)
    sl = union(0.008, sl, fore)
    E32, f32 = F32(E), F32(f)

    def wrinkle(p):
        u = (p - E32) @ f32
        return 0.0024 * np.sin(u * (2 * np.pi / 0.024)) * smoothstep(-0.07, -0.02, u) * smoothstep(0.06, 0.03, u)

    sl = displace(sl, wrinkle)
    sl = union(0.003, sl, roll)
    return inter(0.002, sl, plane(f, float(f @ bot)))


VEE_Z, VEE_SLOPE = 0.938, 0.6


def vee(p):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    n = 1 / math.sqrt(1 + VEE_SLOPE * VEE_SLOPE)
    return np.maximum.reduce([(x - VEE_SLOPE * (z - VEE_Z)) * n, (-x - VEE_SLOPE * (z - VEE_Z)) * n, 0.0 - y])


def local(joint: str, p: np.ndarray) -> np.ndarray:
    """Points in a joint's own modelled-pose frame."""
    return (p - F32(S.P(joint))) @ F32(S.R[joint])


def hips_core() -> sdf.Field:
    """The pelvis, the glutes and the tops of the thighs, under the jeans (and, further out, the shirt's skirt).
    The legs are modelled half bent, so the seat is round, neither sat on nor stood."""
    pelvis = ellipsoid((0, -0.03, HIP_Z + 0.035), (0.158, 0.116, 0.1))
    glutes = mirror_x(ellipsoid((0.072, -0.082, HIP_Z - 0.03), (0.084, 0.076, 0.088), rot(-0.35, 0, 0)))
    return union(0.045, pelvis, glutes)


def thigh_parts(side: str) -> list[sdf.Field]:
    """The thigh in its own frame (x out, y along the thigh to the knee, z its top): tapering from the hip,
    the quads on top, the outer thigh, the hamstrings under it."""
    s = 1 if side == "R" else -1
    H, K = S.P(f"Thigh{side}"), S.P(f"Shin{side}")
    Rt = F32(S.R[f"Thigh{side}"])
    thigh = cone(H, K, 0.086, 0.06)
    quad = ellipsoid(S.at(f"Thigh{side}", (s * 0.004, 0.21, 0.026)), (0.066, 0.2, 0.05), Rt)
    outer = ellipsoid(S.at(f"Thigh{side}", (s * 0.03, 0.12, 0.0)), (0.06, 0.15, 0.064), Rt)
    ham = ellipsoid(S.at(f"Thigh{side}", (0.0, 0.22, -0.03)), (0.06, 0.18, 0.05), Rt)
    return [union(0.03, thigh, quad, outer, ham)]


def jeans_field() -> sdf.Field:
    legs = []
    for side in ("L", "R"):
        K, A = S.P(f"Shin{side}"), S.P(f"Foot{side}")
        Rs = F32(S.R[f"Shin{side}"])
        up = S.axis(f"Shin{side}", (0, 0, 1))
        knee = ellipsoid(S.at(f"Shin{side}", (0, 0.016, 0.0)), (0.058, 0.054, 0.06), Rs)
        calf = ellipsoid(S.at(f"Shin{side}", (0, -0.016, -0.14)), (0.054, 0.052, 0.11), Rs)
        shin = cone(K, A + up * 0.03, 0.057, 0.051)
        hem = cone(A + up * 0.03, A - up * 0.03 + S.axis(f"Shin{side}", (0, 1, 0)) * 0.003, 0.051, 0.055)
        legs += [union(0.04, *thigh_parts(side), knee), union(0.03, shin, calf, hem)]
    j = union(0.045, hips_core(), *legs)

    def folds(p):
        out = 0.0006 * vnoise(p, 80.0, 12)
        for side in ("L", "R"):
            s = 1 if side == "R" else -1
            on = smoothstep(-0.02, 0.02, s * p[:, 0])
            t = local(f"Thigh{side}", p)
            # creases radiating from the hip across the top of the thigh, bunching behind the knee
            lap = 0.003 * np.sin((t[:, 1] * 0.8 + (s * t[:, 0] - 0.01) * 1.6) * (2 * np.pi / 0.035)) \
                * smoothstep(0.03, 0.08, t[:, 1]) * smoothstep(0.24, 0.14, t[:, 1]) * smoothstep(0.02, 0.05, t[:, 2])
            back = 0.0026 * np.sin(t[:, 1] * (2 * np.pi / 0.026)) * smoothstep(0.34, 0.39, t[:, 1]) * smoothstep(0.46, 0.42, t[:, 1]) \
                * smoothstep(0.0, -0.03, t[:, 2])
            # stacking at the hem
            q = local(f"Shin{side}", p)
            stack = 0.0032 * np.sin(q[:, 2] * (2 * np.pi / 0.02)) * smoothstep(-0.33, -0.38, q[:, 2]) * smoothstep(-0.45, -0.43, q[:, 2])
            out = out + on * (lap + back + stack)
        return out

    j = displace(j, folds)
    hem_z = float(S.P("FootR")[2]) - 0.025
    return inter(0.003, j, plane((0, 0, 1), HIP_Z + 0.115), plane((0, 0, -1), -hem_z))


def shirt_fields() -> dict[str, sdf.Field]:
    core = body_core()
    hung = body_core(0.05)
    SZ = float(S.P("ArmR")[2])

    def folds(p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        front = smoothstep(0.0, 0.06, y)
        belly = 0.0032 * np.sin(z * (2 * np.pi / 0.042) + 6 * np.sin(x * 9)) * front * smoothstep(0.585, 0.625, z) * smoothstep(0.785, 0.705, z)
        back = 0.0026 * np.sin(x * (2 * np.pi / 0.055) + 2 * np.sin(z * 12)) * smoothstep(-0.06, -0.1, y) * smoothstep(0.825, 0.665, z)
        side = 0.002 * np.sin((z + 0.6 * y) * (2 * np.pi / 0.03)) * smoothstep(0.12, 0.15, np.abs(x)) * smoothstep(0.945, 0.865, z)
        return 0.006 + belly + back + side + 0.0007 * vnoise(p, 90.0, 11)

    torso = displace(hung, folds)

    # the placket and two chest pockets with flaps, raised a little
    def details(p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        front = smoothstep(0.02, 0.06, y)
        placket = 0.0028 * smoothstep(0.0175, 0.0145, np.abs(x)) * smoothstep(0.953, 0.938, z) * front
        ax = np.abs(x)
        pocket = 0.0016 * smoothstep(0.046, 0.042, np.abs(ax - 0.088)) * smoothstep(0.828, 0.832, z) * smoothstep(0.915, 0.911, z)
        flap = 0.0048 * smoothstep(0.047, 0.043, np.abs(ax - 0.088)) * smoothstep(0.887, 0.891, z) * smoothstep(0.915, 0.911, z)
        return placket + (pocket + flap) * front

    torso = displace(torso, details)

    # below the belt the shirt hangs loose over the hips and the tops of the thighs; the cloth bridges
    # the hollows (between the thighs, under the seat) as cloth does
    tops = []
    for side in ("L", "R"):
        H = S.P(f"Thigh{side}")
        tops.append(cone(H, H + S.axis(f"Thigh{side}", (0, 1, 0)) * 0.17, 0.088, 0.083))
    skirt_core = union(0.07, hips_core(), *tops)

    def skirt_folds(p):
        q = local("Lap", p)
        hang = 0.004 * np.sin(p[:, 0] * (2 * np.pi / 0.07) + 3 * np.sin(q[:, 1] * 20)) * smoothstep(0.02, 0.1, q[:, 1])
        return 0.013 + hang + 0.0007 * vnoise(p, 90.0, 13)

    skirt = displace(skirt_core, skirt_folds)
    body = union(0.05, torso, skirt)

    # the hem: at the back and sides a hand below the hips; at the front it lies along the tops of the
    # thighs (it follows them, through the Lap joint, as he sits or stands)
    def hem(p):
        q = local("Lap", p)
        front = q[:, 1] - 0.15
        back = (HIP_Z - 0.1) - p[:, 2]
        w = smoothstep(-0.04, 0.05, p[:, 1])
        return front * w + back * (1 - w)

    body = inter(0.004, body, hem)
    sleeves = [sleeve_field("L"), sleeve_field("R")]

    def joined(p):
        # sleeves blend into the shoulders, but stay apart from the sides below the armpit
        d = body(p)
        k = 0.04 * smoothstep(SZ - 0.057, SZ - 0.002, p[:, 2])
        for sl in sleeves:
            a = sl(p)
            h = np.maximum(k - np.abs(d - a), 0) / np.maximum(k, 1e-6)
            d = np.minimum(d, a) - h * h * k * 0.25
        return d

    shirt = cut(joined, 0.004, vee)

    # the collar: a stand round the neck, open at the front, and two points lying on the chest
    Mc = rot(-0.38, 0, 0)
    cc = F32([0, -0.018, 1.056])

    def stand(p):
        q = (p - cc) @ Mc
        rad = np.sqrt(q[:, 0] ** 2 + (q[:, 1] / 0.92) ** 2)
        a = np.abs(rad - 0.073) - 0.005
        b = np.abs(q[:, 2] - 0.004) - 0.016
        return np.minimum(np.maximum(a, b), 0) + np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) - 0.002

    def lapel_region(p):
        x, z = np.abs(p[:, 0]), p[:, 2]
        top = (z - 1.068) + (x - 0.05) * 0.25
        outer = ((x - 0.074) * 2.6 - (z - 0.933)) * 0.36
        inner = ((z - 0.963) - (x - 0.02) * 1.6) * 0.53
        return np.maximum.reduce([top, outer, inner])

    lapels = inter(0.003, lambda p: np.abs(hung(p) - 0.0105) - 0.0045, lapel_region, lambda p: 0.012 - p[:, 1])
    collar = union(0.006, cut(stand, 0.003, vee), lapels)
    shirt = union(0.003, shirt, collar)

    # the t-shirt, seen inside the V: the torso a little in, with a crew neck
    neck_hole = cone((0, -0.024, 0.963), (0, -0.018, 1.163), 0.061, 0.061)
    tee = cut(offset(core, 0.0025), 0.004, neck_hole)
    tee = inter(0.004, tee, box((0, 0.085, 0.993), (0.1, 0.075, 0.08), 0.01))
    return {"shirt": shirt, "tee": tee, "torso": body, "sleeveL": sleeves[0], "sleeveR": sleeves[1], "collar": collar}


def shoe_fields() -> tuple[sdf.Field, sdf.Field]:
    """The right shoe and its sole (the left is the mirror image)."""
    A = S.P("FootR")
    M = rot(0, 0, -0.07)       # toes turned out a little
    A32 = F32(A)

    def at(x, y, z):
        return A + M @ np.array([x, y, z])

    heel = ellipsoid(at(0, -0.028, -0.052), (0.041, 0.047, 0.05), M)
    ball = ellipsoid(at(0.002, 0.112, -0.066), (0.051, 0.07, 0.032), M)
    toe = ellipsoid(at(0.0, 0.168, -0.071), (0.044, 0.052, 0.026), M)
    instep = cone(at(0, 0.0, -0.025), at(0, 0.11, -0.056), 0.041, 0.034)
    upper = union(0.03, heel, ball, toe, instep)

    def laces(p):
        q = (p - A32) @ M
        y = q[:, 1]
        on = smoothstep(0.012, 0.008, np.abs(q[:, 0])) * smoothstep(0.0, 0.01, y) * smoothstep(0.11, 0.09, y)
        bumps = 0.0018 * (0.5 + 0.5 * np.cos(y * (2 * np.pi / 0.018)))
        tongue = 0.002 * smoothstep(0.025, 0.012, np.abs(q[:, 0])) * smoothstep(-0.01, 0.02, y) * smoothstep(0.1, 0.08, y)
        welt = 0.0012 * smoothstep(0.13, 0.135, y) * smoothstep(0.145, 0.14, y)
        return on * bumps + tongue + welt

    upper = displace(upper, laces)
    opening = cone(at(0, -0.004, -0.03), at(0, -0.004, 0.08), 0.034, 0.036)
    upper = cut(upper, 0.006, inter(0.0, opening, plane((0, 0, -1), -(A[2] - 0.035))))
    SOLE = float(A[2]) - ANKLE_UP                  # the bottom of the sole
    upper = inter(0.003, upper, plane((0, 0, -1), -(SOLE + 0.02)))

    def outline(p):
        q = (p - A32) @ M
        x, y = q[:, 0], q[:, 1]
        h = (np.sqrt((x / 0.044) ** 2 + ((y + 0.028) / 0.052) ** 2) - 1) * 0.044
        b = (np.sqrt((x / 0.055) ** 2 + ((y - 0.115) / 0.072) ** 2) - 1) * 0.052
        t = (np.sqrt((x / 0.047) ** 2 + ((y - 0.165) / 0.058) ** 2) - 1) * 0.046
        return sdf.smin(sdf.smin(h, b, 0.04), t, 0.03)

    def sole(p):
        a = outline(p) - 0.003
        b = np.abs(p[:, 2] - (SOLE + 0.0135)) - 0.0135
        return np.minimum(np.maximum(a, b), 0) + np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) - 0.002

    return upper, sole


# ---------------------------------------------------------------- forearms and hands

FINGER_R = {"Index": (0.0098, 0.0088, 0.0078, 0.0068), "Middle": (0.0102, 0.0091, 0.008, 0.007),
            "Ring": (0.0096, 0.0085, 0.0076, 0.0066), "Pinky": (0.0084, 0.0074, 0.0066, 0.0058),
            "Thumb": (0.0125, 0.0108, 0.0098, 0.008)}


def arm_field() -> sdf.Field:
    """The right forearm and hand, from inside the rolled cuff (the left is the mirror image)."""
    side = "R"
    E, W = S.P("ForearmR"), S.P("WristR")
    Rh = F32(S.R["HandR"])
    Rf = F32(S.R["ForearmR"])
    f = S.axis("ForearmR")
    # forearm: the muscle belly near the elbow, flat and narrow at the wrist (deeper front to back, palm in)
    belly = ellipsoid(E + f * 0.1, (0.04, 0.045, 0.09), Rf)
    wrist = ellipsoid(W - f * 0.03, (0.023, 0.029, 0.05), Rf)
    fore = union(0.03, cone(E + f * 0.04, E + f * 0.15, 0.044, 0.037), belly, wrist)

    def hl(*a):
        return W + Rh @ np.array(a)

    palm = box(hl(0.001, 0.002, -0.05), (0.0125, 0.041, 0.043), 0.0115, Rh)
    thenar = ellipsoid(hl(-0.007, 0.024, -0.036), (0.0135, 0.016, 0.027), Rh)
    hypo = ellipsoid(hl(-0.006, -0.028, -0.055), (0.01, 0.012, 0.03), Rh)
    hand = union(0.012, palm, thenar, hypo)
    knuckles, fingers = [], []
    for name, r in FINGER_R.items():
        pts = S.finger(side, name)
        if name != "Thumb":
            knuckles.append(sphere(pts[0] + S.axis("HandR", (0.008, 0, 0)), 0.0095))
        d = (pts[3] - pts[2]) / np.linalg.norm(pts[3] - pts[2])
        tip = pts[3] - d * r[3] * 0.4
        fingers.append(union(0.003, chain([pts[0], pts[1], pts[2], tip], list(r), 0.002),
                             sphere(pts[1], r[1] + 0.0009), sphere(pts[2], r[2] + 0.0006)))
    hand = union(0.008, hand, *knuckles)
    hand = union(0.006, hand, *fingers[:4])
    hand = union(0.01, hand, fingers[4])
    a = union(0.018, fore, hand)
    return inter(0.002, a, plane(-f, float(-f @ (E + f * 0.075))))


# ---------------------------------------------------------------- meshing


def to_tris(name: str, f: sdf.Field, lo, hi, h: float, tris: int, sym: bool = True) -> tuple[np.ndarray, np.ndarray]:
    """Mesh a field, then reduce it to about `tris` triangles."""
    if FAST:
        h *= 1.6
    v, q = sdf.mesh(f, lo, hi, h)
    me = bpy.data.meshes.new(name + "_raw")
    me.from_pydata(v.astype(float).tolist(), [], q.tolist())
    me.update()
    ob = bpy.data.objects.new(name + "_raw", me)
    bpy.context.scene.collection.objects.link(ob)
    md = ob.modifiers.new("dec", "DECIMATE")
    md.ratio = min(1.0, tris / max(1, 2 * len(q)))
    md.use_collapse_triangulate = True
    if sym:
        md.use_symmetry = True
        md.symmetry_axis = "X"
    dg = bpy.context.evaluated_depsgraph_get()
    me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    verts = np.array([vv.co[:] for vv in me2.vertices], dtype=np.float32)
    out = []
    for poly in me2.polygons:
        fc = tuple(poly.vertices)
        for k in range(1, len(fc) - 1):
            out.append((fc[0], fc[k], fc[k + 1]))
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    bpy.data.meshes.remove(me2)
    verts = sdf.project(f, verts, h, steps=2)
    tri = np.array(out, dtype=np.int64)
    verts = relax(f, verts, tri, h)
    # decimation can fold a triangle over (most often on the mirror plane): turn any that faces into the
    # surface back out, by the field's own gradient
    # (the gradient is read at the corners, which lie on the surface: in a thin layer a triangle's middle
    # can sit inside the layer, where the gradient points through it)
    a, b, c = verts[tri[:, 0]], verts[tri[:, 1]], verts[tri[:, 2]]
    gn = np.cross(b - a, c - a)
    gv = sdf.gradient(f, verts, h * 0.25)
    gv /= np.maximum(np.linalg.norm(gv, axis=1, keepdims=True), 1e-9)
    grad = gv[tri[:, 0]] + gv[tri[:, 1]] + gv[tri[:, 2]]
    flip = (gn * grad).sum(axis=1) < 0
    tri[flip] = tri[flip][:, ::-1]
    print(f"[god] {name}: {len(q)} quads -> {len(out)} triangles ({int(flip.sum())} turned out)")
    return verts, tri


def relax(f: sdf.Field, v: np.ndarray, tri: np.ndarray, h: float, iters: int = 3, k: float = 0.45) -> np.ndarray:
    """Even out the triangles a collapse leaves (slivers, small folds): slide each vertex along the surface
    toward the middle of its neighbours, then back onto the field. Open edges stay where they are."""
    e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), axis=1)
    und, cnt = np.unique(e, axis=0, return_counts=True)
    fixed = np.zeros(len(v), bool)
    fixed[und[cnt == 1].ravel()] = True
    n = np.zeros(len(v))
    np.add.at(n, und[:, 0], 1)
    np.add.at(n, und[:, 1], 1)
    v = v.copy()
    for _ in range(iters):
        acc = np.zeros_like(v)
        np.add.at(acc, und[:, 0], v[und[:, 1]])
        np.add.at(acc, und[:, 1], v[und[:, 0]])
        d = acc / np.maximum(n, 1)[:, None] - v
        g = sdf.gradient(f, v, h * 0.5)
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
        d -= (d * g).sum(axis=1, keepdims=True) * g
        v = np.where(fixed[:, None], v, v + k * d).astype(np.float32)
        v = sdf.project(f, v, h, steps=2)
    return v


def mirror_mesh(v: np.ndarray, t: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    v2 = v.copy()
    v2[:, 0] *= -1
    return v2, t[:, ::-1].copy()


def mirror_field(f: sdf.Field) -> sdf.Field:
    def g(p):
        q = p.copy()
        q[:, 0] *= -1
        return f(q)

    return g


def normals_of(f: sdf.Field, v: np.ndarray) -> np.ndarray:
    g = sdf.gradient(f, v, 0.0015)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def bbox(points, margin: float):
    P = np.array(points)
    return P.min(axis=0) - margin, P.max(axis=0) + margin


class Part:
    """A finished mesh: vertices, triangles, a material per triangle, per-vertex colour and skin weights."""

    def __init__(self, name: str, v: np.ndarray, t: np.ndarray, mats: list, face_mat: np.ndarray,
                 col: np.ndarray, weights: dict[str, np.ndarray], uv: np.ndarray | None = None) -> None:
        self.name, self.v, self.t, self.mats, self.face_mat = name, v, t, mats, face_mat
        self.col, self.weights, self.uv = col, weights, uv


def mirrored(p: Part, name: str) -> Part:
    v, t = mirror_mesh(p.v, p.t)
    w = {}
    for bone, arr in p.weights.items():
        other = bone.replace("R", "\0").replace("L", "R").replace("\0", "L") if bone[-1] in "LR" or bone[-2:-1] in "LR" else bone
        w[_flip_side(bone)] = arr
        del other
    uv = None if p.uv is None else p.uv.reshape(len(p.t), 3, 2)[:, ::-1].reshape(-1, 2)
    return Part(name, v, t, p.mats, p.face_mat, p.col, w, uv)


def _flip_side(bone: str) -> str:
    for a, b in (("L", "R"), ("R", "L")):
        if bone.endswith(a):
            return bone[:-1] + b
        if len(bone) > 2 and bone[-2] == a and bone[-1].isdigit():
            return bone[:-2] + b + bone[-1]
    return bone


# ---------------------------------------------------------------- weights


def spine_segs() -> list[Seg]:
    T, Ch, N, H = S.P("Torso"), S.P("Chest"), S.P("Neck"), S.P("Head")
    return [
        Seg("Body", (0, -0.035, HIP_Z - 0.06), T, 0.16),
        Seg("Torso", T, Ch, 0.16, parent="Body", w=0.07),
        Seg("Chest", Ch, N, 0.15, parent="Torso", w=0.09),
        Seg("Neck", N, H, 0.06, parent="Chest", w=0.035),
        Seg("Head", H, H + np.array([0, 0, 0.15]), 0.09, parent="Neck", w=0.03),
    ]


def arm_segs(side: str) -> list[Seg]:
    A, E, W = S.P(f"Arm{side}"), S.P(f"Forearm{side}"), S.P(f"Wrist{side}")
    sgn = 1.0 if side == "R" else -1.0
    return [
        # the shoulder splits the shirt on a near-upright plane through the joint, tipped up a little
        # so the cap rides with the arm; square to the hanging arm it would hand the chest to the arm
        Seg(f"Arm{side}", A, E, 0.062, parent="Chest", helper=f"HalfArm{side}", w=0.055, normal=(sgn, 0.0, 0.25)),
        Seg(f"Forearm{side}", E, W, 0.045, parent=f"Arm{side}", helper=f"HalfForearm{side}", w=0.04),
    ]


def leg_segs(side: str) -> list[Seg]:
    H, K, A = S.P(f"Thigh{side}"), S.P(f"Shin{side}"), S.P(f"Foot{side}")
    toe = A + np.array([0, 0.2, -0.07])
    return [
        Seg(f"Thigh{side}", H, K, 0.078, parent="Body", helper=f"HalfThigh{side}", w=0.07, into=(0, 0, -1)),
        Seg(f"Shin{side}", K, A, 0.052, parent=f"Thigh{side}", helper=f"HalfShin{side}", w=0.05),
        Seg(f"Foot{side}", A, toe, 0.045, parent=f"Shin{side}", w=0.03),
    ]


def body_weights(v: np.ndarray, arms: bool, legs: bool) -> dict[str, np.ndarray]:
    segs = spine_segs()[:4]
    for side in ("L", "R"):
        if arms:
            segs += arm_segs(side)
        if legs:
            segs += leg_segs(side)
    return top4(seg_weights(v.astype(float), segs))


def shirt_weights(v: np.ndarray) -> dict[str, np.ndarray]:
    """The shirt follows the spine and the arms; below the crease of the hips, its front lies on the
    thighs and follows their average (Lap), forward onto the lap as he sits, down as he stands."""
    W = body_weights(v, True, False)
    y, z = v[:, 1], v[:, 2] - HIP_Z
    ang = np.arctan2(z, np.maximum(y, 1e-6))
    lap = smoothstep(0.42, 0.12, ang) * smoothstep(-0.02, 0.05, y)
    out = {k: w * (1 - lap) for k, w in W.items()}
    out["Lap"] = lap
    return top4(out)


def transfer_weights(v: np.ndarray, src: np.ndarray, W: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    """Each vertex takes the weights of the nearest vertex of another part (buttons on the shirt)."""
    near = np.empty(len(v), dtype=np.int64)
    for i in range(0, len(v), 256):
        d = ((v[i:i + 256, None, :] - src[None, :, :]) ** 2).sum(axis=2)
        near[i:i + 256] = d.argmin(axis=1)
    return {k: w[near] for k, w in W.items()}


def head_weights(v: np.ndarray) -> dict[str, np.ndarray]:
    O = head_origin()
    q = v.astype(float) - O
    y, z = q[:, 1], q[:, 2]
    # the head ends below the jaw: a plane rising from the throat to the nape
    above = (z + 0.115 - 0.55 * (y - 0.03)) / math.sqrt(1 + 0.3)
    head = smoothstep(-0.03, 0.02, above)
    chest = smoothstep(-0.17, -0.215, z) * (1 - head)
    neck = 1 - head - chest
    # the jaw: below the mouth, in front of the ear
    jaw = head * smoothstep(-0.0598, -0.0612, z) * smoothstep(-0.004, 0.022, y)
    jaw = jaw + head * smoothstep(-0.064, -0.089, z) * smoothstep(-0.02, 0.01, y) * (1 - smoothstep(-0.0598, -0.0612, z))
    jaw = np.minimum(jaw, head)
    return top4({"Head": head - jaw, "Jaw": jaw, "Neck": neck, "Chest": chest})


def hand_weights(v: np.ndarray) -> dict[str, np.ndarray]:
    """The right forearm and hand: the forearm twists along its length (Forearm, Twist, Wrist), the hand bends at the wrist."""
    side = "R"
    E, W = S.P("ForearmR"), S.P("WristR")
    segs = [Seg("WristR", E, W, 0.04)]
    hand_end = S.at("HandR", (0, 0, -0.085))
    segs.append(Seg("HandR", W, hand_end, 0.032, parent="WristR", w=0.016))
    for name in ("Index", "Middle", "Ring", "Pinky", "Thumb"):
        pts = S.finger(side, name)
        segs.append(Seg(f"{name}R1", pts[0], pts[1], 0.01, parent="HandR", w=0.009 if name != "Thumb" else 0.014))
        segs.append(Seg(f"{name}R2", pts[1], pts[3], 0.009, parent=f"{name}R1", w=0.007))
    W0 = seg_weights(v.astype(float), segs)
    # along the forearm: Forearm at the elbow, Twist (half the turn) in the middle, Wrist (all of it) at the wrist
    f = W - E
    u = np.clip(((v - E) @ f) / (f @ f), 0, 1)
    wr = W0.pop("WristR", np.zeros(len(v)))
    out = dict(W0)
    out["ForearmR"] = wr * (1 - u) ** 2
    out["TwistR"] = wr * 2 * u * (1 - u)
    out["WristR"] = wr * u * u
    return top4(out)


# ---------------------------------------------------------------- colour


def ao_of(everything: sdf.Field, v: np.ndarray, n: np.ndarray, strength: float = 0.9) -> np.ndarray:
    a = sdf.occlusion(everything, v, n, step=0.008, count=5, strength=strength)
    return 0.5 + 0.5 * a


def gauss(v: np.ndarray, c, r: float) -> np.ndarray:
    d = np.linalg.norm(v - np.asarray(c), axis=1)
    return np.exp(-(d / r) ** 2)


# ---------------------------------------------------------------- export


def build_part(p: Part, root, arm_ob) -> None:
    me = bpy.data.meshes.new(p.name)
    me.from_pydata(p.v.astype(float).tolist(), [], p.t.tolist())
    for m in p.mats:
        me.materials.append(m)
    me.polygons.foreach_set("material_index", p.face_mat.astype(np.int32).tolist())
    me.polygons.foreach_set("use_smooth", [True] * len(p.t))
    if p.uv is not None:
        layer = me.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", p.uv.reshape(-1).astype(float).tolist())
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "POINT")
    lin = np.clip(p.col, 0, 1)
    # byte colours are stored as sRGB and exported linear
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(np.maximum(lin, 1e-9), 1 / 2.4) - 0.055)
    rgba = np.concatenate([srgb, np.ones((len(p.v), 1))], axis=1)
    ca.data.foreach_set("color", rgba.reshape(-1).tolist())
    me.color_attributes.active_color = ca
    me.validate()
    me.update()
    if p.name.startswith("Eyelid"):
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    ob = bpy.data.objects.new(p.name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = root
    ob.matrix_parent_inverse = Matrix.Identity(4)
    for bone, w in p.weights.items():
        g = ob.vertex_groups.new(name="j_" + bone)
        for i in np.nonzero(w > 1e-4)[0].tolist():
            g.add([i], float(w[i]), "REPLACE")
    md = ob.modifiers.new("skin", "ARMATURE")
    md.object = arm_ob


def build_skeleton(root) -> bpy.types.Object:
    """The joints as empties (what the game turns), and an armature with the same names (what the skin is weighted to)."""
    nodes = {"God": root}
    for name, parent, off, bind in S.table:
        nodes[name] = empty(name, parent=nodes[parent], loc=tuple(off))
        if any(abs(c) > 1e-9 for c in bind):
            nodes[name]["bind"] = [float(c) for c in bind]   # the modelled pose, read by godrig.ts
    arm = bpy.data.armatures.new("GodSkeleton")
    ob = bpy.data.objects.new("GodSkeleton", arm)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = root
    ob.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bones = {}
    for name, parent, _, _ in S.table:
        b = arm.edit_bones.new("j_" + name)
        p = S.P(name)
        b.head = tuple(p)
        b.tail = tuple(p + np.array([0, 0, 0.02]))
        if parent in bones:
            b.parent = bones[parent]
        bones[name] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def eyeball(c: np.ndarray, r: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """A UV sphere looking along +Y: (vertices, triangles, 0 sclera / 1 iris / 2 pupil per triangle)."""
    rings = [0.0, 0.17, 0.32, 0.5, 0.72, 1.0, 1.4, 1.9, 2.5, math.pi]
    nu = 16
    v = []
    for a in rings:
        for k in range(nu):
            b = 2 * math.pi * k / nu
            v.append(c + r * np.array([math.sin(a) * math.cos(b), math.cos(a), math.sin(a) * math.sin(b)]))
    t, m = [], []
    for i in range(len(rings) - 1):
        kind = 2 if rings[i] < 0.16 else 1 if rings[i] < 0.49 else 0
        for k in range(nu):
            a0, a1 = i * nu + k, i * nu + (k + 1) % nu
            b0, b1 = a0 + nu, a1 + nu
            t += [(a0, b1, b0), (a0, a1, b1)]
            m += [kind, kind]
    return np.array(v, dtype=np.float32), np.array(t, dtype=np.int64), np.array(m)


def lid(c: np.ndarray, r_out: float, r_in: float, e0: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The upper eyelid, a closed shell on a sphere round the eye from elevation e0 up; returns (v, t, edge mask)."""
    nu, nv = 13, 6
    az = np.linspace(-1.3, 1.3, nu)
    el = np.linspace(e0, e0 + 1.35, nv)
    v, edge = [], []
    for r in (r_out, r_in):
        for j, e in enumerate(el):
            for a in az:
                # the lid's edge droops a little at the corners
                ee = e - (0.18 * (a / 1.3) ** 2 if j == 0 else 0.0)
                v.append(c + r * np.array([math.cos(ee) * math.sin(a), math.cos(ee) * math.cos(a), math.sin(ee)]))
                edge.append(1.0 if j == 0 else 0.0)
    n = nu * nv
    t = []
    for j in range(nv - 1):
        for i in range(nu - 1):
            a, b, cc, d = j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i
            t += [(a, b, cc), (a, cc, d)]
            t += [(n + a, n + cc, n + b), (n + a, n + d, n + cc)]
    # close the four sides
    loop = [i for i in range(nu)] + [j * nu + nu - 1 for j in range(1, nv)] + \
           [(nv - 1) * nu + i for i in range(nu - 2, -1, -1)] + [j * nu for j in range(nv - 2, 0, -1)]
    for k in range(len(loop)):
        a, b = loop[k], loop[(k + 1) % len(loop)]
        t += [(a, n + b, b), (a, n + a, n + b)]
    return np.array(v, dtype=np.float32), np.array(t, dtype=np.int64), np.array(edge)


def surface_point(f: sdf.Field, x: float, z: float, y0: float = 0.3, y1: float = -0.1) -> np.ndarray:
    """Where a line from the front along -Y first meets the surface of f."""
    lo, hi = y1, y0
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if f(F32([[x, mid, z]]))[0] < 0:
            lo = mid
        else:
            hi = mid
    return np.array([x, hi, z])


def build() -> None:
    M = {
        "skin": mat("soft_skin", hexrgb("#dca07a")),
        "hair": mat("soft_hair", hexrgb("#4a3020")),
        "beard": mat("soft_beard", hexrgb("#55382a")),
        "flannel": mat("soft_flannel", (1, 1, 1), tex=tex_flannel()),
        "tee": mat("soft_tee", hexrgb("#c8c0b4")),
        "jeans": mat("soft_jeans", hexrgb("#3e5480")),
        "shoe": mat("soft_shoe", hexrgb("#62402a")),
        "sole": mat("soft_sole", hexrgb("#dcd2c0")),
        "sclera": mat("soft_sclera", hexrgb("#cfc4b6")),
        "iris": mat("soft_iris", hexrgb("#4a2c1a")),
        "pupil": mat("soft_pupil", hexrgb("#0e0a0a")),
        "teeth": mat("soft_teeth", hexrgb("#d2c6b0")),
        "button": mat("soft_button", hexrgb("#e6dccc")),
    }
    chair_m = mat("chair", hexrgb("#26222e"))
    chair_metal = mat("chair_metal", hexrgb("#6a6478"))
    build_chair(chair_m, chair_metal)
    root = empty("God", loc=GOD_ROOT)
    arm_ob = build_skeleton(root)

    HF = head_fields()
    SF = shirt_fields()
    jeans = jeans_field()
    shoe, sole = shoe_fields()
    arm = arm_field()
    head = union(0.0015, HF["skin"], HF["beard"], HF["hair"], HF["brows"])
    O = head_origin()

    def everything(p):
        d = np.minimum.reduce([head(p), SF["shirt"](p), SF["tee"](p), jeans(p),
                               shoe(p), mirror_field(shoe)(p), sole(p), mirror_field(sole)(p),
                               arm(p), mirror_field(arm)(p)])
        return d

    parts: list[Part] = []

    # ---- the head's skin, then the beard, hair and brows as their own layers over it
    lo, hi = O + np.array([-0.096, -0.13, -0.27]), O + np.array([0.096, 0.145, 0.155])
    skin = HF["skin"]
    v, t = to_tris("HeadSkin", skin, lo, hi, 0.0015, 6400)
    n = normals_of(skin, v)
    ao = ao_of(everything, v, n)
    q = v - O
    col = np.ones((len(v), 3))
    lipm = smoothstep(0.0025, 0.0, HF["lips"](v))
    col *= 1 - lipm[:, None] * np.array([0.17, 0.4, 0.37])
    ruddy = (gauss(v, O + [0, 0.124, -0.02], 0.014) + 0.6 * gauss(q, [0.05, 0.075, -0.012], 0.02)
             + 0.6 * gauss(q, [-0.05, 0.075, -0.012], 0.02) + 0.5 * gauss(q, [0.074, -0.012, 0.015], 0.02)
             + 0.5 * gauss(q, [-0.074, -0.012, 0.015], 0.02))
    col *= 1 - np.clip(ruddy, 0, 1)[:, None] * np.array([0.0, 0.1, 0.13])
    under = gauss(q, [0.033, 0.09, 0.001], 0.01) + gauss(q, [-0.033, 0.09, 0.001], 0.01)
    col *= 1 - np.clip(under, 0, 1)[:, None] * np.array([0.1, 0.13, 0.1])
    inside = HF["mouth"](v) < 0.001
    col[inside] = [0.3, 0.12, 0.12]
    col *= ao[:, None]
    parts.append(Part("HeadSkin", v, t, [M["skin"]], np.zeros(len(t), int), col, head_weights(v)))

    for name, fld, lo2, hi2, h, tris, mkey in (
            ("Beard", HF["beard_layer"], [-0.092, -0.045, -0.2], [0.092, 0.14, 0.06], 0.0013, 3200, "beard"),
            ("Hair", HF["hair_layer"], [-0.1, -0.135, -0.095], [0.1, 0.13, 0.16], 0.0015, 2800, "hair"),
            ("Brows", HF["brow_layer"], [-0.066, 0.075, 0.025], [0.066, 0.125, 0.07], 0.0008, 600, "hair")):
        v, t = to_tris(name, fld, O + np.array(lo2), O + np.array(hi2), h, tris)
        n = normals_of(fld, v)
        var = 0.84 + 0.16 * vnoise(v * F32([1.0, 1.0, 0.5]), 320.0, 21) + 0.05 * vnoise(v, 900.0, 22)
        col = np.repeat(var[:, None], 3, 1) * ao_of(everything, v, n)[:, None]
        parts.append(Part(name, v, t, [M[mkey]], np.zeros(len(t), int), np.clip(col, 0, 1), head_weights(v)))

    # ---- eyes and lids
    for s in ("R",):
        c = S.P(f"Eye{s}")
        ev, et, em = eyeball(c, 0.0122)
        en = (ev - c) / 0.0122
        eao = ao_of(everything, ev + en * 0.0005, en, 0.6)
        lv, lt, ledge = lid(c, 0.0136, 0.0127, 0.26)
        ln = (lv - c) / np.linalg.norm(lv - c, axis=1, keepdims=True)
        lcol = (1 - ledge[:, None] * np.array([0.72, 0.78, 0.8])) * ao_of(everything, lv + ln * 0.001, ln, 0.5)[:, None]
        for side, flip in (("R", False), ("L", True)):
            vv, tt = (ev, et) if not flip else mirror_mesh(ev, et)
            parts.append(Part(f"Eyeball{side}", vv, tt, [M["sclera"], M["iris"], M["pupil"]], em,
                              np.repeat(eao[:, None], 3, 1), {f"Eye{side}": np.ones(len(vv))}))
            vv, tt = (lv, lt) if not flip else mirror_mesh(lv, lt)
            parts.append(Part(f"Eyelid{side}", vv, tt, [M["skin"]], np.zeros(len(tt), int), lcol, {f"Lid{side}": np.ones(len(vv))}))

    # ---- teeth (seen when he talks)
    up = box(O + [0, 0.089, -0.0575], (0.017, 0.0042, 0.0034), 0.002)
    dn = box(O + [0, 0.087, -0.0638], (0.015, 0.004, 0.003), 0.002)
    for name, fld, bone in (("TeethUpper", up, "Head"), ("TeethLower", dn, "Jaw")):
        v, t = to_tris(name, fld, O + [-0.025, 0.075, -0.074], O + [0.025, 0.1, -0.049], 0.0011, 160)
        parts.append(Part(name, v, t, [M["teeth"]], np.zeros(len(t), int), np.full((len(v), 3), 0.8), {bone: np.ones(len(v))}))

    # ---- the shirt
    shirt = SF["shirt"]
    v, t = to_tris("Shirt", shirt, (-0.47, -0.25, 0.3), (0.47, 0.36, 1.12), 0.0034, 5900)
    cen = v[t].mean(axis=1)
    kind = np.stack([SF["torso"](cen) + SF["collar"](cen) * 0, SF["sleeveL"](cen), SF["sleeveR"](cen)], axis=1).argmin(axis=1)
    shirt_w = shirt_weights(v)
    # the plaid is laid on the shirt as it hangs when he stands: the front of the skirt, modelled lying
    # on the thighs, is turned down about the hips first, so its checks run straight and not stretched
    lap = shirt_w.get("Lap", np.zeros(len(v)))[:, None]
    c, s_ = math.cos(-LEG_BEND), math.sin(-LEG_BEND)
    L = np.array([0.0, 0.0, HIP_Z])
    d = v - L
    hung_v = np.stack([d[:, 0], d[:, 1] * c - d[:, 2] * s_, d[:, 1] * s_ + d[:, 2] * c], axis=1) + L
    flat = v * (1 - lap) + hung_v * lap
    uv = np.zeros((len(t), 3, 2))
    for k in range(len(t)):
        pts = v[t[k]]
        if kind[k] == 0:
            pts = flat[t[k]]
            th = np.arctan2(pts[:, 1] + 0.035, pts[:, 0])
            th = np.where(th - th[0] > np.pi, th - 2 * np.pi, np.where(th - th[0] < -np.pi, th + 2 * np.pi, th))
            uv[k, :, 0] = th * 0.16 / FLANNEL_TILE
            uv[k, :, 1] = pts[:, 2] / FLANNEL_TILE
        else:
            side = "L" if kind[k] == 1 else "R"
            sgn = -1 if side == "L" else 1
            A = S.P(f"Arm{side}")
            ax = S.axis(f"Arm{side}")
            rel = pts - A
            along = rel @ ax
            perp = rel - along[:, None] * ax
            e1 = np.array([sgn * 1.0, 0, 0])
            e2 = np.cross(ax, e1)
            th = np.arctan2(perp @ e2, perp @ e1)
            th = np.where(th - th[0] > np.pi, th - 2 * np.pi, np.where(th - th[0] < -np.pi, th + 2 * np.pi, th))
            uv[k, :, 0] = th * 0.05 / FLANNEL_TILE + 0.37
            uv[k, :, 1] = -along / FLANNEL_TILE
    n = normals_of(shirt, v)
    col = np.repeat(ao_of(everything, v, n)[:, None], 3, 1)
    shirt_v = v
    parts.append(Part("Shirt", v, t, [M["flannel"]], np.zeros(len(t), int), col, shirt_w, uv.reshape(-1, 2)))

    # ---- buttons down the placket and on the pocket flaps
    spots = [surface_point(shirt, 0.0, z) for z in (0.913, 0.841, 0.769, 0.697, 0.625, 0.555)]
    spots += [surface_point(shirt, x, 0.899) for x in (-0.088, 0.088)]
    discs = []
    for p in spots:
        nn = normals_of(shirt, F32([p]))[0]
        discs.append(cone(p - nn * 0.002, p + nn * 0.0018, 0.0058, 0.0052))
    btn = union(0.0, *discs)
    v, t = to_tris("Buttons", btn, (-0.1, 0.05, 0.5), (0.1, 0.24, 0.94), 0.0011, 480)
    parts.append(Part("Buttons", v, t, [M["button"]], np.zeros(len(t), int), np.full((len(v), 3), 0.9),
                      transfer_weights(v, shirt_v, shirt_w)))

    # ---- the t-shirt in the V
    v, t = to_tris("Tee", SF["tee"], (-0.12, -0.07, 0.9), (0.12, 0.16, 1.1), 0.0024, 420)
    n = normals_of(SF["tee"], v)
    parts.append(Part("Tee", v, t, [M["tee"]], np.zeros(len(t), int), np.repeat(ao_of(everything, v, n)[:, None], 3, 1),
                      body_weights(v, False, False)))

    # ---- jeans
    v, t = to_tris("Jeans", jeans, (-0.27, -0.22, -0.26), (0.27, 0.43, 0.67), 0.0038, 4400)
    n = normals_of(jeans, v)
    col = np.repeat(ao_of(everything, v, n)[:, None], 3, 1)
    # worn lighter on top of the thighs and the knees, darker down the outer seams
    fade = np.zeros(len(v))
    for side in ("L", "R"):
        mid = S.at(f"Thigh{side}", (0, 0.24, 0.07))
        top = S.axis(f"Thigh{side}", (0, 0, 1))
        fade += gauss(v, mid, 0.09) * smoothstep(0.0, 0.6, n @ top) + 0.7 * gauss(v, S.at(f"Shin{side}", (0, 0.06, 0.01)), 0.045)
    col *= (0.88 + 0.14 * np.clip(fade, 0, 1))[:, None] * np.array([1.0, 1.0, 1.0])
    col[:, :2] *= (1 + 0.05 * np.clip(fade, 0, 1))[:, None]
    seam = smoothstep(0.006, 0.0, np.abs(np.abs(v[:, 0]) - 0.2 + 0.0 * v[:, 1]) - 0.0) * 0
    col *= (1 - 0.0 * seam)[:, None]
    col = np.clip(col, 0, 1)
    parts.append(Part("Jeans", v, t, [M["jeans"]], np.zeros(len(t), int), col, body_weights(v, False, True)))

    # ---- shoes
    A = S.P("FootR")
    lo, hi = A + np.array([-0.07, -0.1, -0.11]), A + np.array([0.08, 0.25, 0.04])
    v, t = to_tris("ShoeR", shoe, lo, hi, 0.0024, 1100, sym=False)
    n = normals_of(shoe, v)
    col = np.repeat(ao_of(everything, v, n)[:, None], 3, 1)
    segs = [Seg("FootR", A, A + np.array([0, 0.2, -0.07]), 0.05), Seg("ShinR", S.P("ShinR"), A, 0.05)]
    w = top4(seg_weights(v.astype(float), [segs[1], Seg("FootR", A, A + np.array([0, 0.2, -0.07]), 0.05, parent="ShinR", w=0.025)]))
    shoeR = Part("ShoeR", v, t, [M["shoe"]], np.zeros(len(t), int), col, w)
    v, t = to_tris("SoleR", sole, lo + np.array([0, 0, 0]), A + np.array([0.08, 0.25, -0.06]), 0.0022, 360, sym=False)
    soleR = Part("SoleR", v, t, [M["sole"]], np.zeros(len(t), int), np.full((len(v), 3), 0.92), {"FootR": np.ones(len(v))})
    parts += [shoeR, mirrored(shoeR, "ShoeL"), soleR, mirrored(soleR, "SoleL")]

    # ---- forearms and hands
    E, W = S.P("ForearmR"), S.P("WristR")
    tips = [S.finger("R", nm)[3] for nm in FINGER_R]
    lo, hi = bbox([E, W] + tips, 0.05)
    v, t = to_tris("ArmR", arm, lo, hi, 0.0017, 2600, sym=False)
    n = normals_of(arm, v)
    col = np.repeat(ao_of(everything, v, n)[:, None], 3, 1)
    # nails: pale on the backs of the fingertips; knuckles a little red
    back = S.axis("HandR", (1, 0, 0))
    for nm in FINGER_R:
        pts = S.finger("R", nm)
        nail = gauss(v, pts[3] - (pts[3] - pts[2]) * 0.25 + back * 0.006 * (1 if nm != "Thumb" else 0), 0.0065)
        col += nail[:, None] * np.array([0.08, 0.04, 0.06])
        col *= 1 - 0.6 * gauss(v, pts[1] + back * 0.008, 0.006)[:, None] * np.array([0.0, 0.1, 0.1])
    col = np.clip(col, 0, 1)
    armR = Part("ArmR", v, t, [M["skin"]], np.zeros(len(t), int), col, hand_weights(v))
    parts += [armR, mirrored(armR, "ArmL")]

    for p in parts:
        build_part(p, root, arm_ob)
