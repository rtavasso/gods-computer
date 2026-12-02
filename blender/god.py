"""God, a placeholder: a grown man with a full beard and broad shoulders, in
a flannel shirt with rolled sleeves and jeans, seated in an office chair.

No skeleton. Parts are separate nodes with their pivots at the joints, so the
game poses him by turning nodes:
  God (root, on the floor under the chair; turning it swivels the chair)
    Chair
    Body (hips and legs)
      Torso (pivot at the small of the back)
        Head (pivot at the top of the neck)
        ArmL / ArmR (pivot at the shoulder; rest pose hangs straight down)
          ForearmL / ForearmR (pivot at the elbow)
He faces +Y in Blender, which is -Z in three.js.
"""

from __future__ import annotations

import math

from common import (MeshBuilder, box_minmax, empty, frustum, hexrgb, image, mat, prism, segment, sphere,
                    xform)
from layout import GOD_ROOT


def tex_plaid():
    red, dark, line, light = hexrgb("#a8302c"), hexrgb("#5a1a1c"), hexrgb("#1c1016"), hexrgb("#d05a40")
    px = []
    for y in range(8):
        for x in range(8):
            c = red
            if x in (2, 3) or y in (2, 3):
                c = dark
            if (x in (2, 3)) and (y in (2, 3)):
                c = line
            if x == 6 or y == 6:
                c = light if (x + y) % 2 == 0 else red
            px.append(c)
    return image("plaid", 8, 8, px)


def build() -> None:
    skin = mat("skin", hexrgb("#c98e64"))
    skin_dark = mat("skin_dark", hexrgb("#a06a48"))
    hair = mat("hair", hexrgb("#3a2418"))
    plaid = mat("plaid", (1, 1, 1), tex=tex_plaid())
    tee = mat("tee", hexrgb("#d8d0c4"))
    jeans = mat("jeans", hexrgb("#2b3a5c"))
    jeans_dark = mat("jeans_dark", hexrgb("#1f2a44"))
    shoe = mat("shoe", hexrgb("#4a2e1e"))
    sole = mat("sole", hexrgb("#d8d0c4"))
    eye = mat("eye", hexrgb("#16121e"))
    chair_m = mat("chair", hexrgb("#26222e"))
    chair_metal = mat("chair_metal", hexrgb("#6a6478"))

    root = empty("God", loc=GOD_ROOT)

    # ------------------------------------------------------------ chair
    ch = MeshBuilder()
    for k in range(5):
        a = math.pi / 2 + 2 * math.pi * k / 5
        tip = (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.05)
        ch.add(segment((0, 0, 0.08), tip, 0.022, 0.016, n=4), chair_metal)
        ch.add(sphere(6, 3, 0.028, c=(tip[0], tip[1], 0.028)), chair_m)
    ch.add(prism(6, 0.03, 0.025, 0.36, c=(0, 0, 0.07)), chair_metal)
    ch.add(frustum(0.5, 0.48, 0.48, 0.46, 0.07, c=(0, -0.01, 0.42)), chair_m)
    ch.add(segment((0, -0.22, 0.47), (0, -0.28, 0.62), 0.02, 0.02, n=4), chair_metal)
    back = frustum(0.42, 0.06, 0.4, 0.05, 0.42, c=(0, -0.29, 0.58), dy1=-0.05)
    ch.add(back, chair_m)
    ch.build("Chair", parent=root)

    # ------------------------------------------------------------ hips and legs
    body = empty("Body", parent=root)
    lg = MeshBuilder()
    lg.add(frustum(0.38, 0.28, 0.4, 0.26, 0.15, c=(0, -0.03, 0.48)), jeans)
    for s in (-1, 1):
        hip = (s * 0.1, -0.0, 0.565)
        knee = (s * 0.12, 0.42, 0.57)
        ankle = (s * 0.13, 0.46, 0.1)
        lg.add(segment(hip, knee, 0.09, 0.068, n=6), jeans)
        lg.add(sphere(6, 4, 0.068, c=knee), jeans)
        lg.add(segment(knee, ankle, 0.062, 0.048, n=6), jeans)
        lg.add(box_minmax(ankle[0] - 0.055, ankle[1] - 0.06, 0.0, ankle[0] + 0.055, ankle[1] + 0.2, 0.03), sole)
        lg.add(frustum(0.1, 0.25, 0.08, 0.18, 0.07, c=(ankle[0], ankle[1] + 0.07, 0.03), dy1=-0.03), shoe)
        lg.add(prism(6, 0.05, 0.05, 0.05, c=(ankle[0], ankle[1], 0.08)), jeans_dark)  # hem
    lg.build("Legs", parent=body)

    # ------------------------------------------------------------ torso
    torso = empty("Torso", parent=body, loc=(0, -0.04, 0.6))
    tb = MeshBuilder()
    tb.add(frustum(0.37, 0.25, 0.5, 0.28, 0.38, c=(0, 0, -0.02)), plaid, uv_scale=10.0)
    tb.add(frustum(0.5, 0.28, 0.4, 0.22, 0.13, c=(0, 0, 0.36)), plaid, uv_scale=10.0)
    tb.add(box_minmax(-0.19, -0.13, -0.04, 0.19, 0.13, 0.0), mat("belt", hexrgb("#2e1a14")))
    tb.add(box_minmax(-0.012, 0.139, 0.0, 0.012, 0.145, 0.42), mat("placket", hexrgb("#5a1a1c")))
    # open collar showing the t-shirt
    tb.add(frustum(0.12, 0.02, 0.16, 0.02, 0.1, c=(0, 0.12, 0.4)), tee)
    for s in (-1, 1):
        tb.add(xform(frustum(0.07, 0.02, 0.02, 0.02, 0.09), loc=(s * 0.09, 0.115, 0.43), rot=(0.3, s * 0.5, 0)),
               plaid, uv_scale=10.0)
    tb.add(segment((0, 0.0, 0.46), (0, 0.02, 0.58), 0.06, 0.056, n=6), skin)
    tb.build("Chest", parent=torso)

    # ------------------------------------------------------------ head
    head = empty("Head", parent=torso, loc=(0, 0.02, 0.56))
    hd = MeshBuilder()
    hd.add(sphere(8, 6, 1.0, c=(0, 0.0, 0.125), s=(0.094, 0.11, 0.13)), skin)
    # full beard over the jaw and chin, sideburns up to the hair
    hd.add(sphere(8, 6, 1.0, c=(0, 0.018, 0.09), s=(0.1, 0.11, 0.12), zmax=0.0), hair)
    hd.add(box_minmax(-0.094, -0.03, 0.07, -0.078, 0.04, 0.16), hair)
    hd.add(box_minmax(0.078, -0.03, 0.07, 0.094, 0.04, 0.16), hair)
    hd.add(box_minmax(-0.04, 0.094, 0.082, 0.04, 0.112, 0.1), hair)  # moustache
    # hair: one shell set back from the face, so the back of the head is all hair
    hd.add(sphere(8, 6, 1.0, c=(0, -0.03, 0.14), s=(0.102, 0.112, 0.135)), hair)
    # brows, eyes, nose, ears
    for s in (-1, 1):
        hd.add(box_minmax(s * 0.012 - (0.034 if s < 0 else 0), 0.09, 0.158, s * 0.012 + (0.034 if s > 0 else 0),
                          0.106, 0.172), hair)
        hd.add(box_minmax(s * 0.033 - 0.012, 0.096, 0.134, s * 0.033 + 0.012, 0.104, 0.146), eye)
        hd.add(box_minmax(min(s * 0.09, s * 0.108), -0.012, 0.1, max(s * 0.09, s * 0.108), 0.028, 0.155), skin_dark)
    hd.add(segment((0, 0.1, 0.145), (0, 0.124, 0.104), 0.016, 0.02, n=4), skin)
    hd.build("HeadMesh", parent=head)

    # ------------------------------------------------------------ arms
    for side, s in (("L", -1), ("R", 1)):
        arm = empty(f"Arm{side}", parent=torso, loc=(s * 0.275, 0.0, 0.45))
        ab = MeshBuilder()
        ab.add(sphere(6, 4, 0.07, c=(0, 0, 0)), plaid, uv_scale=10.0)
        ab.add(segment((0, 0, 0), (0, 0, -0.29), 0.066, 0.058, n=6), plaid, uv_scale=10.0)
        ab.build(f"UpperArm{side}", parent=arm)
        fore = empty(f"Forearm{side}", parent=arm, loc=(0, 0, -0.29))
        fb = MeshBuilder()
        fb.add(prism(6, 0.064, 0.064, 0.07, c=(0, 0, -0.04), phase=math.pi / 6), plaid, uv_scale=10.0)  # cuff
        fb.add(segment((0, 0, 0), (0, 0, -0.26), 0.05, 0.04, n=6), skin)
        fb.add(box_minmax(-0.025, -0.045, -0.36, 0.025, 0.045, -0.255), skin)  # hand
        fb.add(segment((-s * 0.0, 0.04, -0.27), (-s * 0.0, 0.075, -0.33), 0.012, 0.011, n=4), skin)  # thumb
        fb.build(f"ForearmMesh{side}", parent=fore)
