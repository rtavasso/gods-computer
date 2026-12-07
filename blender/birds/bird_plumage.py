"""Each species' plumage (adult male in breeding plumage where the sexes differ):
colours, patches and feather patterns for bird_paint.py.

Patches are traced by eye off the side of the species' reference photo (the
same photo its outline was traced from, bird_species.py), in that photo's
pixels; bird_paint maps them onto the body through the trace. Colours were
picked by eye against several photos of each species and are written here as
numbers; no photo's pixels are used.
"""

from __future__ import annotations

import numpy as np

from bird_marks import Marked
from bird_paint import Coverts, Feather, Plumage, sm

PLUMAGE: dict[str, Plumage] = {}


# ---------------------------------------------------------------- black-capped chickadee


def _chickadee_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#ecebe5", vary=0.02)
    # buff flanks, richest at the back
    fl = c.band(0.42, 0.84, soft=0.12) * sm(zx(196), zx(150), c.z)
    c.fill("#d6b78f", fl * 0.95, vary=0.05, seed=2)
    ut = c.band(0.55, 1.2) * sm(zx(112), zx(96), c.z)
    c.fill("#e4d8c4", ut)
    # grey back and wings' bed, the nape
    back = c.band(-1, 0.47, soft=0.08) * sm(1.0, 1.25, c.hd)
    c.fill("#8a8e88", back, vary=0.03, seed=4)
    # white cheeks (the side of the head), the black bib round the throat
    cheek = c.poly([(202, 32), (186, 32.5), (168, 34), (155, 35), (146, 39), (142, 48), (146, 58), (156, 63),
                    (168, 61), (174, 53), (184, 46), (195, 40), (205, 38), (214, 37), (214, 33), (202, 32)],
                   soft=0.04, facing=0.1)
    c.fill("#f4f3ee", cheek * (1 - c.mid(0.42)))
    bib = c.poly([(202, 35), (196, 40), (187, 45), (177, 49), (172, 56), (171, 63), (176, 69), (186, 66),
                  (192, 70), (200, 66), (206, 69), (213, 65), (217, 55), (215, 40), (207, 33)], soft=0.05, warp=0.08,
                 ragged=0.07)
    under = c.mid(0.34) * c.poly([(205, 33), (190, 40), (181, 48), (181, 64), (215, 68), (217, 40)],
                                                  soft=0.08, warp=0.08)
    # the face's front round the bill's base: black lores and chin
    front = c.poly([(198, 24), (214, 24), (214, 37), (198, 37)], soft=0.04) * (1 - sm(0.16, 0.4, c.n[:, 0]))
    shield = sm(c.px((0, 40))[1], c.px((0, 62))[1], c.y)   # the bib widens from the chin to its lower edge
    c.fill("#171717", (bib * c.mid(0.44 + 0.26 * shield) + under + front).clip(0, 1))
    cap = c.poly([(208, 31), (206, 18), (197, 6), (180, -2), (160, 0), (145, 12), (138, 28), (139, 40), (147, 37),
                  (157, 34), (168, 34), (178, 32.5), (187, 31.5), (196, 31), (203, 31.5)], soft=0.035, warp=0.04)
    c.fill("#191919", cap)


PLUMAGE["chickadee"] = Plumage(
    body=_chickadee_body,
    primaries=lambda i: Feather("#505457", edge="#aeb3b3", edge_w=0.28, tip="#454849", tip_w=0.0),
    secondaries=lambda i: Feather("#4b4f52", edge="#d9dbd7", edge_w=0.6, inner_edge="#6f7374", inner_edge_w=0.25),
    tertials=lambda i: Feather("#4f5355", edge="#dcded9", edge_w=0.45, inner_edge="#9a9e9d", inner_edge_w=0.2),
    tail=lambda i: Feather("#5d6164", edge="#c3c7c6" if i < 5 else "#eceeea", edge_w=0.3 + 0.08 * i),
    coverts=Coverts(lesser="#7d827f", median="#6f7473", greater="#5c6062", greater_edge="#d4d7d4",
                    greater_edge_w=0.35, median_tip="#a9adab", median_tip_w=0.05, alula="#45494b"),
    bill=("#1b1b1d", "#262628", "#2b2b2d"),
    legs="#50586a",
    claws="#26262a",
    iris="#120c09",
)


# ---------------------------------------------------------------- house sparrow (male)


def _sparrow_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#b9b8b2", vary=0.03)
    belly = c.band(0.76, 1.3, soft=0.15) * sm(zx(290), zx(250), c.z)
    c.fill("#cdccc5", belly)
    ut = c.band(0.6, 1.3) * sm(zx(165), zx(145), c.z)
    c.fill("#d6d0c2", ut)
    fl = c.band(0.45, 0.8, soft=0.12) * sm(zx(270), zx(200), c.z)
    c.fill("#b5ada1", fl * 0.7)
    # streaked brown mantle and scapulars, plainer grey-brown rump
    back = c.band(-1, 0.4, soft=0.08) * sm(1.0, 1.3, c.hd)
    c.fill("#86593a", back, vary=0.06, seed=5)
    rump = back * sm(zx(170), zx(145), c.z)
    c.fill("#887c6e", rump)
    mant = back * (1 - sm(zx(180), zx(155), c.z)) * c.band(-1, 0.36, soft=0.06)
    c.fill("#a77a4c", mant * c.band(0.12, 0.32, soft=0.05), vary=0.05)
    c.long_streaks("#221912", mant, cover=0.4, amount=0.95)
    c.long_streaks("#c9a675", mant, cover=0.14, seed=17, amount=0.6)
    # head: grey crown, chestnut from the eye round the nape, pale cheeks, black lores and bib
    nape = c.poly([(284, 84), (275, 76), (262, 70), (248, 63), (234, 66), (226, 80), (220, 96), (219, 112),
                   (226, 120), (238, 113), (246, 102), (258, 94), (272, 90)], soft=0.05) + \
        c.band(-1, 0.35) * sm(0.85, 1.2, c.hd) * (1 - sm(1.3, 1.7, c.hd))
    c.fill("#8a4924", nape.clip(0, 1), vary=0.05, seed=6)
    pale = c.poly([(290, 95), (282, 94), (270, 92), (258, 95), (248, 104), (240, 113), (228, 119), (225, 135),
                   (232, 148), (245, 150), (258, 140), (262, 126), (275, 113), (288, 106), (300, 104), (312, 103),
                   (312, 96), (298, 96)], soft=0.05, facing=0.08)
    c.fill("#d2d0c8", pale * (1 - c.mid(0.3)))
    crown = c.poly([(311, 82), (308, 66), (293, 52), (268, 47), (244, 52), (236, 64), (250, 69), (262, 72),
                    (274, 76), (286, 80), (298, 82)], soft=0.04)
    c.fill("#65686b", crown, vary=0.04, seed=7)
    spot = 1 - sm(0.035, 0.07, ((c.z - zx(281)) ** 2 * 0.5 + (c.y - c.px((0, 83))[1]) ** 2) ** 0.5)
    c.fill("#efeee8", spot * sm(0.2, 0.5, c.n[:, 0]))
    lores = c.poly([(309, 81), (298, 81), (290, 84), (287, 90), (290, 95), (300, 94), (309, 92)], soft=0.03)
    c.fill("#1a1817", lores)
    bib = c.poly([(308, 96), (300, 100), (292, 105), (286, 115), (282, 130), (282, 145), (287, 158), (296, 166),
                  (310, 168), (326, 166), (326, 95)], soft=0.05, warp=0.08, ragged=0.08)
    under = c.mid(0.22) * c.poly([(310, 92), (290, 100), (279, 112), (279, 166), (324, 168), (324, 92)],
                                       soft=0.08)
    front = c.poly([(300, 80), (320, 80), (320, 100), (300, 100)], soft=0.04) * (1 - sm(0.2, 0.45, c.n[:, 0]))
    taper = sm(c.px((0, 105))[1], c.px((0, 140))[1], c.y)
    wide = c.mid(0.34) * (1 - taper) + c.mid(0.72, soft=0.08) * taper
    c.fill("#1d1b1a", (bib * wide + under + front * 0.85).clip(0, 1))
    # the bib's lower edge breaks into pale-fringed black feathers
    lowbib = c.poly([(279, 148), (326, 148), (326, 178), (279, 178)], soft=0.06) * c.band(0.55, 1.3)
    c.fringes("#b9b8b2", lowbib * (c.f_rand > 0.45), width=0.3, amount=0.4)


PLUMAGE["house-sparrow"] = Plumage(
    body=_sparrow_body,
    primaries=lambda i: Feather("#46382d", edge="#9c7a55", edge_w=0.3, dark=0.15),
    secondaries=lambda i: Feather("#40332a", edge="#a68262", edge_w=0.45, inner_edge="#584638", inner_edge_w=0.2),
    tertials=lambda i: Feather("#2a211a", edge="#b38b5f", edge_w=0.55, inner_edge="#a8825a", inner_edge_w=0.3,
                               tip="#bf9c70", tip_w=0.07),
    tail=lambda i: Feather("#58493c", edge="#94805f", edge_w=0.3),
    coverts=Coverts(lesser="#8a4b28", median="#2a1f17", greater="#3a2a1f", median_tip="#efebe2", median_tip_w=0.16,
                    greater_edge="#a5683d", greater_edge_w=0.45, greater_tip="#bb8c5c", greater_tip_w=0.06,
                    alula="#3a2d24"),
    bill=("#18181a", "#232325", "#2a2a2c"),
    legs="#b48f7e",
    claws="#5a4a42",
    iris="#1a110b",
    shadow=0.1,
    lattice=1.2,
)


# ---------------------------------------------------------------- northern cardinal (male)


def _cardinal_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#c9212a", vary=0.05, seed=2)
    # duller, greyer red on the back, rump and the wings' bed
    back = c.band(-1, 0.42, soft=0.1) * sm(1.0, 1.4, c.hd)
    c.fill("#9b3530", back, vary=0.06, seed=4)
    c.fill("#a63c35", back * sm(zx(300), zx(330), c.z) * 0.6)
    belly = c.band(0.7, 1.3, soft=0.15) * sm(zx(200), zx(260), c.z)
    c.fill("#b8302a", belly * 0.6)
    # the crest and crown brightest
    crown = sm(1.1, 0.6, c.hd) + c.poly([(150, 60), (215, 18), (222, 40), (210, 62), (180, 64)], soft=0.1)
    c.fill("#d6262b", crown.clip(0, 1) * 0.7)
    c.fringes("#7a2a28", back * c.band(-1, 0.3), width=0.25, amount=0.35)
    # black mask round the bill, the eye and the throat
    face = c.poly([(136, 64), (148, 60), (158, 64), (167, 68), (171, 76), (167, 85), (160, 91), (150, 96),
                   (132, 96), (132, 78)], soft=0.035, ragged=0.04)
    chin = sm(c.px((0, 84))[1], c.px((0, 94))[1], c.y)
    face = face * (1 - chin * (1 - c.mid(0.62)))
    throat = c.poly([(132, 88), (160, 90), (157, 103), (154, 115), (148, 123), (138, 120), (132, 100)],
                    soft=0.035, ragged=0.04)
    taper = sm(c.px((0, 92))[1], c.px((0, 120))[1], c.y)
    throat = throat * (c.mid(0.44) * taper + c.mid(0.62) * (1 - taper))
    c.fill("#141010", (face + throat).clip(0, 1))


def _cardinal_flight(i: int, kind: str) -> Feather:
    if kind == "primary":
        return Feather("#7d2a26", edge="#b4342c", edge_w=0.6, inner="#5a3533", dark=0.12)
    if kind == "secondary":
        return Feather("#83302b", edge="#b93a30", edge_w=0.7, inner="#633a36")
    return Feather("#8f332d", edge="#b53b31", edge_w=0.5, inner_edge="#9b4a42", inner_edge_w=0.3)


PLUMAGE["cardinal"] = Plumage(
    body=_cardinal_body,
    primaries=lambda i: _cardinal_flight(i, "primary"),
    secondaries=lambda i: _cardinal_flight(i, "secondary"),
    tertials=lambda i: _cardinal_flight(i, "tertial"),
    tail=lambda i: Feather("#a02d27", edge="#bd3a2f", edge_w=0.5, inner="#7d2f2b", dark=0.1),
    coverts=Coverts(lesser="#a83630", median="#a3362f", greater="#9b332d", greater_edge="#bf3f33", greater_edge_w=0.5,
                    alula="#7a2c28"),
    bill=("#e2512d", "#e96a3a", "#de4c2c"),
    legs="#a3756a",
    claws="#5b4640",
    iris="#1a0e0a",
    shadow=0.1,
    lattice=1.1,
)


# ---------------------------------------------------------------- dark-eyed junco (slate-coloured male)


def _junco_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#41454c", vary=0.04, seed=3)
    head = sm(1.3, 0.9, c.hd)
    c.fill("#35383e", head)
    back = c.band(-1, 0.4) * sm(1.0, 1.4, c.hd)
    c.fill("#3d4148", back * 0.7)
    white = c.poly([(196, 116), (178, 122), (160, 127), (140, 132), (115, 138), (92, 147), (70, 156), (44, 165),
                    (40, 190), (110, 200), (170, 190), (205, 150), (206, 116)], soft=0.06, warp=0.07, ragged=0.07)
    white = white * c.band(0.5, 1.4, soft=0.1) + c.band(0.78, 1.4, soft=0.06) * sm(zx(185), zx(170), c.z)
    c.fill("#efeeea", white.clip(0, 1), vary=0.02)
    c.fringes("#5a5f67", back * c.band(-1, 0.3), width=0.25, amount=0.25)


PLUMAGE["junco"] = Plumage(
    body=_junco_body,
    primaries=lambda i: Feather("#33373d", edge="#5c626a", edge_w=0.35, dark=0.1),
    secondaries=lambda i: Feather("#363a40", edge="#5d636b", edge_w=0.4),
    tertials=lambda i: Feather("#3a3e45", edge="#5a6068", edge_w=0.4, inner_edge="#4e535a", inner_edge_w=0.25),
    tail=lambda i: (Feather("#2d3036", edge="#3d4147", edge_w=0.3) if i < 3 else
                    Feather("#f1f0ec", inner="#f1f0ec", shaft="#d8d7d2") if i >= 4 else
                    Feather("#2d3036", inner="#eeeeea", inner_from=0.35)),
    coverts=Coverts(lesser="#4a4f57", median="#454a51", greater="#3f434a", greater_edge="#5c626a",
                    greater_edge_w=0.4, alula="#33373d"),
    bill=("#e8bdb8", "#d4a8a6", "#efc8c2"),
    legs="#b89a8e",
    claws="#6a5a55",
    iris="#140c08",
    shadow=0.09,
)


# ---------------------------------------------------------------- house finch (male)


def _house_finch_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#ddd4c8", vary=0.03)
    fl = c.band(0.42, 0.86, soft=0.12)
    c.fill("#cbbcac", fl * 0.7, vary=0.04, seed=2)
    # brown, streaked upperparts and nape
    back = c.band(-1, 0.46, soft=0.1)
    c.fill("#7d675c", back, vary=0.06, seed=5)
    c.long_streaks("#3c2f29", back * c.band(-1, 0.42), cover=0.4, amount=0.85)
    c.fringes("#9a8a80", back * c.band(-1, 0.3), width=0.25, amount=0.3)
    # heavy, blurry brown streaks down the flanks and belly
    st = c.band(0.36, 1.3, soft=0.1) * sm(zx(200), zx(180), c.z) * (1 - sm(zx(108), zx(96), c.z))
    c.long_streaks("#5e4538", st, scale=0.34, cover=0.36, sharp=0.14, seed=21, amount=0.85)
    c.long_streaks("#7d6355", st * c.band(0.7, 1.3), scale=0.28, cover=0.25, sharp=0.2, seed=23, amount=0.5)
    # red: the head (a brown ear patch aside), throat and upper breast, paler and streaky below; the rump
    breast = c.poly([(204, 50), (192, 54), (182, 62), (175, 72), (171, 86), (174, 98), (186, 104), (200, 102),
                     (208, 94), (213, 80), (213, 60)], soft=0.08, warp=0.14, ragged=0.14)
    breast = breast * c.band(0.42, 1.4, soft=0.12)
    low = c.poly([(209, 88), (198, 100), (184, 104), (172, 96), (166, 116), (190, 122), (207, 110)], soft=0.08,
                 warp=0.12) * c.band(0.45, 1.4)
    c.long_streaks("#c25762", low, scale=0.4, cover=0.42, sharp=0.18, seed=27, amount=0.85)
    head = c.poly([(201, 38), (198, 30), (188, 24), (176, 22), (166, 25), (159, 33), (157, 45), (160, 58),
                   (165, 67), (172, 72), (186, 70), (198, 63), (206, 55), (204, 47)], soft=0.06, warp=0.1,
                  ragged=0.12)
    c.fill("#c23c44", breast, vary=0.07, seed=8)
    c.fill("#b0261e", head, vary=0.06, seed=9)
    throat = c.poly([(204, 50), (194, 54), (188, 64), (196, 70), (208, 64), (210, 54)], soft=0.06) * \
        c.band(0.5, 1.4)
    c.fill("#bb2a24", throat * 0.7)
    red = (head + breast).clip(0, 1)
    c.fill("#8a3e3a", red * (c.f_rand < 0.2) * 0.3)
    # the crown's middle duller and browner, the red brightest on the forehead and over the eye
    crown = c.poly([(194, 31), (188, 26), (178, 24), (168, 26), (162, 32), (172, 31), (184, 31)], soft=0.08,
                   warp=0.1) * c.band(-1, 0.22, soft=0.08)
    c.fill("#8d4038", crown * 0.6, vary=0.05, seed=29)
    c.long_streaks("#5e2e2a", crown * 0.7, cover=0.3, amount=0.5, seed=30)
    nape = c.poly([(170, 24), (160, 29), (152, 37), (149, 48), (152, 60), (158, 52), (163, 40), (171, 31)],
                  soft=0.07, warp=0.1, ragged=0.1)
    c.fill("#7e5a4e", nape * 0.85, vary=0.05, seed=31)
    c.long_streaks("#4a3830", nape * 0.8, cover=0.3, amount=0.6, seed=33)
    rump = c.band(-1, 0.3, soft=0.08) * sm(zx(128), zx(116), c.z) * (1 - sm(zx(100), zx(92), c.z))
    c.fill("#b0404b", rump * 0.85, vary=0.05)
    # the dull brown ear patch below and behind the eye
    ear = c.poly([(186, 50), (178, 51), (169, 51), (162, 54), (160, 60), (166, 65), (176, 64), (184, 59), (188, 54)],
                 soft=0.06, warp=0.08, ragged=0.06, facing=0.2)
    c.fill("#7c5044", ear * 0.78, vary=0.05, seed=35)
    eyeline = c.poly([(199, 43), (192, 43), (188, 45), (192, 47), (199, 47)], soft=0.03)
    c.fill("#6e3034", eyeline * 0.5)


PLUMAGE["house-finch"] = Plumage(
    body=_house_finch_body,
    primaries=lambda i: Feather("#56463e", edge="#9a887b", edge_w=0.3, dark=0.12),
    secondaries=lambda i: Feather("#57473e", edge="#ad9d8f", edge_w=0.45),
    tertials=lambda i: Feather("#4b3c35", edge="#b3a394", edge_w=0.4, inner_edge="#8f7f73", inner_edge_w=0.2),
    tail=lambda i: Feather("#5a4a41", edge="#8f7d71", edge_w=0.3),
    coverts=Coverts(lesser="#6f5b51", median="#58473f", greater="#58473f", median_tip="#e9dfd5", median_tip_w=0.13,
                    greater_tip="#ddd1c4", greater_tip_w=0.09, greater_edge="#9d897b", greater_edge_w=0.3,
                    alula="#4a3c35"),
    bill=("#8c827c", "#7a716c", "#ada29a"),
    legs="#a08378",
    claws="#5a4a44",
    iris="#140c08",
    shadow=0.09,
    lattice=1.1,
)


# ---------------------------------------------------------------- tufted titmouse


def _titmouse_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#e1dfd9", vary=0.02)
    belly = c.band(0.75, 1.3, soft=0.15)
    c.fill("#efede8", belly * 0.7)
    # peach-rust flanks, strongest behind the legs
    fl = c.band(0.42, 0.8, soft=0.14) * sm(zx(175), zx(130), c.z) * (1 - sm(zx(85), zx(70), c.z))
    c.fill("#d39a72", fl * 0.75, vary=0.05, seed=2)
    # soft blue-grey upperparts, crest and nape
    back = c.band(-1, 0.47, soft=0.1)
    c.fill("#868b93", back, vary=0.03, seed=4)
    head = c.poly([(200, 45), (195, 37), (186, 29), (176, 22), (166, 15), (158, 10), (156, 22), (150, 33), (140, 43),
                   (132, 52), (142, 58), (156, 54), (168, 47), (180, 43), (192, 46)], soft=0.09, warp=0.08)
    c.fill("#8c9199", head, vary=0.03, seed=5)
    # pale grey-white face round the big eye, the cheeks a touch greyer
    face = c.poly([(200, 50), (191, 45), (180, 45), (170, 49), (165, 56), (167, 65), (178, 71), (192, 71),
                   (202, 64)], soft=0.08, warp=0.07, facing=0.2)
    c.fill("#dbdcda", face * 0.9)
    ear = c.poly([(182, 55), (172, 53), (165, 58), (168, 65), (180, 65)], soft=0.07, facing=0.3)
    c.fill("#d3d5d4", ear * 0.6)
    # the black forehead, a band at the bill's base
    fore = c.poly([(207, 57), (205, 49), (203, 42), (198, 41), (196, 46), (198, 52), (201, 56)],
                  soft=0.03, warp=0.03) * (1 - sm(0.22, 0.46, c.n[:, 0]))
    c.fill("#151416", fore)
    c.fringes("#9ba0a7", back * c.band(-1, 0.35), width=0.25, amount=0.25)


PLUMAGE["titmouse"] = Plumage(
    body=_titmouse_body,
    primaries=lambda i: Feather("#686d74", edge="#9da2a8", edge_w=0.3, dark=0.1),
    secondaries=lambda i: Feather("#6c7178", edge="#9fa4aa", edge_w=0.4),
    tertials=lambda i: Feather("#747980", edge="#a2a7ad", edge_w=0.35, inner_edge="#8a8f96", inner_edge_w=0.2),
    tail=lambda i: Feather("#757a82", edge="#9a9fa6", edge_w=0.3, dark=0.08),
    coverts=Coverts(lesser="#868b93", median="#80858d", greater="#797e86", greater_edge="#a0a5ab",
                    greater_edge_w=0.3, alula="#62676e"),
    bill=("#2a2a2d", "#353538", "#3a3a3e"),
    legs="#7f8692",
    claws="#3c3d42",
    iris="#0b0807",
    shadow=0.07,
)


# ---------------------------------------------------------------- white-breasted nuthatch (male)


def _nuthatch_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#f1eee8", vary=0.02)
    belly = c.band(0.62, 1.3, soft=0.12) * sm(zx(250), zx(200), c.z)
    c.fill("#e7e3dc", belly * 0.6)
    # rusty chestnut on the lower belly, vent and undertail coverts, scaled white
    vent = c.band(0.55, 1.4, soft=0.1) * sm(zx(185), zx(150), c.z)
    c.fill("#a65b3d", vent, vary=0.05, seed=3)
    c.fringes("#efe6dc", vent * sm(zx(150), zx(125), c.z), width=0.3, amount=0.75)
    # blue-grey back
    back = c.band(-1, 0.47, soft=0.08)
    c.fill("#66778c", back, vary=0.04, seed=4)
    c.fringes("#7f8ea1", back * c.band(-1, 0.4), width=0.22, amount=0.25)
    # glossy black crown and nape down to the mantle's front edge
    cap = c.poly([(358, 124), (350, 116), (332, 109), (312, 109), (292, 114), (272, 123), (252, 134), (240, 142),
                  (246, 151), (262, 147), (278, 139), (295, 131), (312, 127), (328, 127), (345, 128), (356, 129)],
                 soft=0.03, warp=0.04)
    c.fill("#17191c", cap)
    c.fill("#262a33", cap * c.band(-1, 0.12) * 0.5)


PLUMAGE["nuthatch"] = Plumage(
    body=_nuthatch_body,
    primaries=lambda i: Feather("#2c2f34", edge="#5f6670", edge_w=0.3, dark=0.05),
    secondaries=lambda i: Feather("#3a4049", edge="#6c7d94", edge_w=0.55),
    tertials=lambda i: Feather("#66778d", inner="#1d2026", inner_from=0.25, edge="#7a8aa0", edge_w=0.3, shaft="#22252b"),
    tail=lambda i: (Feather("#66778c", edge="#7787a0", edge_w=0.3) if i == 0 else
                    Feather("#1d1f23", edge="#4e5966", edge_w=0.25) if i < 3 else
                    Feather("#1d1f23", inner="#f1efea", inner_from=0.55, tip="#1d1f23", tip_w=0.18)),
    coverts=Coverts(lesser="#66778c", median="#627389", greater="#22262c", greater_edge="#75869c",
                    greater_edge_w=0.45, median_tip="#8f9cad", median_tip_w=0.06, alula="#202328"),
    bill=("#2b2e33", "#1e2024", "#8a9098"),
    legs="#4a443f",
    claws="#2a2725",
    iris="#0e0a08",
    shadow=0.07,
)


# ---------------------------------------------------------------- american goldfinch (breeding male)


def _goldfinch_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#f0d71d", vary=0.04, seed=1)
    # a touch greener on the back, paler on the lower belly; white vent and undertail coverts
    back = c.band(-1, 0.4, soft=0.1)
    c.fill("#e4cc1e", back * 0.6)
    vent = c.band(0.5, 1.4, soft=0.1) * sm(zx(215), zx(190), c.z)
    c.fill("#f3f1e8", vent, vary=0.02)
    rump = c.band(-1, 0.35) * sm(zx(185), zx(170), c.z)
    c.fill("#f1ead0", rump * 0.7)
    # black cap: forehead and the front of the crown
    cap = c.poly([(334, 102), (330, 93), (320, 86), (309, 84), (300, 86), (294, 91), (295, 98), (302, 101),
                  (312, 102), (320, 104), (328, 106)], soft=0.025, warp=0.03)
    c.fringes("#f7dc3a", c.band(0.4, 1.3) * (1 - vent), width=0.25, amount=0.2)
    c.fill("#161515", cap)


PLUMAGE["goldfinch"] = Plumage(
    body=_goldfinch_body,
    primaries=lambda i: Feather("#1a1a1b", edge="#3a3a3a", edge_w=0.2),
    secondaries=lambda i: Feather("#1b1b1c", edge="#4a4a48", edge_w=0.2, tip="#e9e7de", tip_w=0.05),
    tertials=lambda i: Feather("#1c1c1d", edge="#f2f0e8", edge_w=0.16, tip="#f2f0e8", tip_w=0.06),
    tail=lambda i: (Feather("#1b1b1c", edge="#3b3b3b", edge_w=0.25) if i < 2 else
                    Feather("#1b1b1c", inner="#f1efe8", inner_from=0.35, tip="#1b1b1c", tip_w=0.18)),
    coverts=Coverts(lesser="#ead21c", median="#1c1c1d", greater="#1c1c1d", median_tip="#f1efe6",
                    median_tip_w=0.0, greater_tip="#f4f2ea", greater_tip_w=0.24, alula="#1a1a1b"),
    bill=("#ec8a3c", "#e0793a", "#f09a52"),
    legs="#c49a80",
    claws="#6a5448",
    iris="#120b07",
    shadow=0.07,
    lattice=0.95,
)


# ---------------------------------------------------------------- eastern bluebird (male)


def _bluebird_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#f1eee8", vary=0.02)
    # rusty orange throat, breast and flanks
    rust = c.poly([(30, 36), (40, 40), (50, 45), (62, 48), (78, 49), (96, 48), (112, 56), (122, 80), (132, 100),
                   (142, 122), (148, 136), (128, 142), (108, 148), (90, 147), (74, 140), (62, 126), (52, 105),
                   (46, 80), (38, 60)],
                  soft=0.08, warp=0.1, ragged=0.1)
    c.fill("#c3713a", rust, vary=0.05, seed=2)
    c.fill("#b9652f", rust * c.band(0.4, 0.75) * 0.5)
    # vivid blue upperparts, head and face to below the eye
    blue = c.band(-1, 0.45, soft=0.07) + c.poly([(34, 32), (48, 26), (60, 19), (74, 17), (90, 20), (102, 28),
                                                 (110, 40), (114, 52), (100, 55), (86, 54), (72, 54), (58, 52),
                                                 (48, 47), (41, 44), (35, 40)], soft=0.04, warp=0.04)
    c.fill("#2f60bf", blue.clip(0, 1), vary=0.06, seed=4)
    c.fill("#3a6fd0", c.band(-1, 0.2) * sm(1.0, 1.5, c.hd) * 0.5)
    c.fringes("#24468f", c.band(-1, 0.4) * sm(1.0, 1.4, c.hd), width=0.22, amount=0.3)
    # a dusky line through the lores
    lores = c.poly([(44, 36), (52, 37), (60, 40), (56, 44), (47, 44)], soft=0.03)
    c.fill("#1f3566", lores * 0.4)


PLUMAGE["bluebird"] = Plumage(
    body=_bluebird_body,
    primaries=lambda i: Feather("#2b58b6", inner="#1e2b47", edge="#3b6fd2", edge_w=0.5, dark=0.45),
    secondaries=lambda i: Feather("#2c5bbb", inner="#22355b", edge="#3d72d4", edge_w=0.6, dark=0.25),
    tertials=lambda i: Feather("#2d5cbc", inner="#233a66", edge="#3a6dcf", edge_w=0.5),
    tail=lambda i: Feather("#2d5bba", inner="#233759", edge="#3a6dd0", edge_w=0.5, dark=0.2),
    coverts=Coverts(lesser="#3266c6", median="#2f61c0", greater="#2d5dbc", greater_edge="#3c70d1",
                    greater_edge_w=0.4, alula="#22396b"),
    bill=("#1c1c1f", "#141416", "#2a2a2e"),
    legs="#26262a",
    claws="#18181a",
    iris="#0c0807",
    shadow=0.08,
)


# ---------------------------------------------------------------- yellow warbler (male)


def _yellow_warbler_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#efcc1a", vary=0.04, seed=1)
    # olive-yellow crown, nape and back
    back = c.band(-1, 0.44, soft=0.12)
    c.fill("#b9a72a", back, vary=0.05, seed=3)
    c.fill("#d6bd26", back * sm(1.4, 1.0, c.hd) * 0.6)
    # the face stays plain bright yellow round the big dark eye
    face = c.poly([(82, 76), (95, 62), (115, 56), (135, 60), (150, 72), (150, 95), (130, 108), (100, 108),
                   (86, 96)], soft=0.08, facing=0.2)
    c.fill("#f2cf1c", face * 0.8)
    # chestnut streaks on the breast and flanks
    st = c.band(0.42, 1.1, soft=0.1) * c.poly([(88, 118), (115, 108), (150, 112), (200, 126), (260, 146),
                                               (320, 180), (340, 215), (300, 232), (200, 234), (130, 212),
                                               (100, 175)], soft=0.1, warp=0.1)
    # fine shaft streaks, one down the middle of most breast feathers, so they run in rows down the breast
    c.long_streaks("#b8552c", st, scale=0.2, cover=0.17, sharp=0.07, seed=31, amount=0.75)
    c.streaks("#a8442a", st, width=0.13, length=0.95, amount=0.7)
    c.fringes("#f5da3a", c.band(0.4, 1.3), width=0.25, amount=0.18)


PLUMAGE["yellow-warbler"] = Plumage(
    body=_yellow_warbler_body,
    primaries=lambda i: Feather("#7f7a2c", edge="#e2cb36", edge_w=0.45, inner="#6f6a2a", dark=0.12),
    secondaries=lambda i: Feather("#857f2d", edge="#e7d03a", edge_w=0.6, inner="#77722c"),
    tertials=lambda i: Feather("#7d772b", edge="#e8d23c", edge_w=0.55, inner_edge="#d9c235", inner_edge_w=0.35),
    tail=lambda i: Feather("#8c862e", edge="#e3cc36", edge_w=0.45, inner="#e9cf33" if i > 0 else "#8c862e",
                           inner_from=0.0, dark=0.1),
    coverts=Coverts(lesser="#c8b42c", median="#a59b2e", greater="#958d2d", greater_edge="#e8d13a",
                    greater_edge_w=0.6, median_tip="#ecd43c", median_tip_w=0.2, alula="#7a752b"),
    bill=("#4d4a47", "#3c3a38", "#86817a"),
    legs="#c4a777",
    claws="#7c6a4c",
    iris="#0d0806",
    shadow=0.08,
)


# ---------------------------------------------------------------- painted bunting (male)


def _painted_bunting_body(c):
    zx = lambda x: c.px((x, 0))[0]
    # scarlet below, from the chin to the vent, and on the rump
    c.fill("#d6391a", vary=0.05, seed=1)
    c.fill("#c92e1c", c.band(0.7, 1.3, soft=0.15) * 0.5)
    c.fringes("#e8582e", c.band(0.4, 1.3), width=0.25, amount=0.22)
    # yellow-green mantle, greener on the scapulars and the back
    back = c.band(-1, 0.47, soft=0.08) * sm(zx(162), zx(150), c.z)
    c.fill("#6ea43a", back, vary=0.05, seed=3)
    mantle = c.poly([(160, 52), (150, 58), (135, 62), (118, 66), (108, 72), (118, 80), (135, 78), (150, 74),
                     (160, 68)], soft=0.08, warp=0.1) * c.band(-1, 0.42)
    c.fill("#c9d52f", mantle, vary=0.04, seed=4)
    rump = c.band(-1, 0.42, soft=0.06) * sm(zx(95), zx(82), c.z)
    c.fill("#cc361c", rump)
    # indigo-violet head and nape; the red reaches up to the chin
    head = c.poly([(204, 46), (199, 37), (189, 31), (176, 31), (164, 37), (156, 47), (152, 58), (158, 66),
                   (172, 68), (186, 64), (196, 58), (203, 56)], soft=0.035, warp=0.04)
    c.fill("#3d50c2", head, vary=0.06, seed=5)
    c.fill("#4a46b8", head * c.band(-1, 0.25) * 0.4)
    # the red eye-ring
    ring = (1 - sm(0.022, 0.04, np.abs(c.de - 0.205))) * sm(0.25, 0.5, c.n[:, 0])
    c.fill("#d8342c", ring)


PLUMAGE["painted-bunting"] = Plumage(
    body=_painted_bunting_body,
    primaries=lambda i: Feather("#4a4537", edge="#6d8b3a", edge_w=0.4, dark=0.15),
    secondaries=lambda i: Feather("#4d4a39", edge="#6f9a3c", edge_w=0.5),
    tertials=lambda i: Feather("#5a5a3a", edge="#78a03e", edge_w=0.45, inner_edge="#6d8f3a", inner_edge_w=0.25),
    tail=lambda i: Feather("#6e3a2f", edge="#b4473a", edge_w=0.4, dark=0.1),
    coverts=Coverts(lesser="#5d9b3d", median="#649f3c", greater="#5d8f3a", greater_edge="#86b142",
                    greater_edge_w=0.35, alula="#3f4a30"),
    bill=("#7f858d", "#6e737a", "#aeb2b7"),
    legs="#8b7c72",
    claws="#4d443f",
    iris="#120a08",
    shadow=0.08,
)


# ---------------------------------------------------------------- great tit (male)


def _great_tit_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#e2cb3a", vary=0.04, seed=1)
    flank = c.band(0.45, 0.8, soft=0.12)
    c.fill("#d4bf42", flank * 0.5)
    # olive-green mantle, blue-grey rump; white vent
    back = c.band(-1, 0.46, soft=0.08) * sm(1.0, 1.3, c.hd)
    c.fill("#7b883e", back, vary=0.05, seed=3)
    rump = back * sm(zx(100), zx(85), c.z)
    c.fill("#8a939a", rump)
    vent = c.band(0.55, 1.4) * sm(zx(100), zx(84), c.z)
    c.fill("#efeee8", vent)
    # glossy blue-black head, collar and throat, and a broad stripe down the belly
    cap = c.poly([(208, 31), (206, 18), (197, 6), (180, -2), (160, 0), (145, 12), (136, 28), (135, 44), (139, 56),
                  (147, 62), (157, 63.5), (166, 61), (173, 56), (184, 46), (195, 40), (203, 33)], soft=0.03,
                 warp=0.03)
    bib = c.poly([(202, 35), (195, 41), (186, 47), (178, 53), (175, 61), (186, 64), (200, 62), (212, 57),
                  (216, 46), (214, 38)], soft=0.035, warp=0.05) * c.mid(0.4)
    stripe = c.band(0.9, 1.4, soft=0.035, warp=0.04) * sm(zx(100), zx(112), c.z)
    stripe = stripe + c.band(0.86, 1.4, soft=0.04) * sm(zx(108), zx(120), c.z) * (1 - sm(zx(138), zx(152), c.z))
    front = c.poly([(198, 22), (216, 22), (216, 38), (198, 38)], soft=0.04) * (1 - sm(0.18, 0.42, c.n[:, 0]))
    neck = c.poly([(163, 59), (171, 53), (181, 50), (184, 62), (172, 67), (160, 65)], soft=0.03, ragged=0.02)
    # under the cheek's lower edge, from the bill's base back to the collar (the cheek is painted over it)
    jaw = c.poly([(156, 60), (168, 53), (178, 47), (188, 41), (198, 35), (206, 32), (211, 38), (204, 44),
                  (193, 50), (182, 57), (170, 63), (159, 66)], soft=0.03)
    c.fill("#151619", (cap + bib + stripe + front + neck + jaw).clip(0, 1), vary=0.04, seed=5)
    c.fill("#1d2638", cap * c.band(-1, 0.3) * 0.5)
    # white cheeks; a pale spot on the nape
    cheek = c.poly([(203, 32), (186, 33), (168, 34.5), (156, 36), (149, 40), (146, 48), (150, 56), (158, 59),
                    (168, 57), (177, 52), (188, 47), (198, 43), (208, 42), (217, 40), (217, 33), (207, 32)], soft=0.03,
                   facing=0.1, ragged=0.02)
    c.fill("#f2f1ec", cheek * (1 - c.mid(0.4)))
    nape = c.poly([(142, 14), (149, 10), (153, 17), (147, 22)], soft=0.03, warp=0.02) * c.band(-1, 0.22)
    c.fill("#f0e9c6", nape)


PLUMAGE["great-tit"] = Plumage(
    body=_great_tit_body,
    primaries=lambda i: Feather("#4e5862", edge="#a7b2ba", edge_w=0.3, dark=0.1),
    secondaries=lambda i: Feather("#4d5963", edge="#6f8aa0", edge_w=0.55),
    tertials=lambda i: Feather("#3f474f", edge="#e9ebe5", edge_w=0.3, inner_edge="#8796a3", inner_edge_w=0.25,
                               tip="#e8e9e2", tip_w=0.05),
    tail=lambda i: (Feather("#5a6a7a", inner="#3f4852", edge="#7489a0", edge_w=0.4) if i < 5 else
                    Feather("#3f4852", edge="#f0f0ea", edge_w=0.9, inner="#5a6672")),
    coverts=Coverts(lesser="#6b8093", median="#5f7488", greater="#4f6274", greater_tip="#eef0ea",
                    greater_tip_w=0.28, greater_edge="#7690a6", greater_edge_w=0.35, alula="#3a434c"),
    bill=("#1a1a1c", "#232325", "#2b2b2e"),
    legs="#5d6a7b",
    claws="#33373e",
    iris="#0e0907",
    shadow=0.08,
)


# ---------------------------------------------------------------- song sparrow


def _song_sparrow_body(c):
    zx = lambda x: c.px((x, 0))[0]
    zy = lambda y: c.px((0, y))[1]
    c.fill("#ebe8e1", vary=0.02)
    # buff-brown flanks, washed paler toward the vent
    fl = c.band(0.42, 0.86, soft=0.12) * sm(zx(640), zx(560), c.z)
    c.fill("#c9b7a0", fl * 0.9, vary=0.05, seed=2)
    # warm brown upperparts, streaked dark and grey-buff; the rump plainer
    back = c.band(-1, 0.46, soft=0.08) * sm(1.0, 1.3, c.hd)
    c.fill("#78624f", back, vary=0.06, seed=4)
    c.fill("#86593a", back * c.band(0.14, 0.42, soft=0.06) * 0.6)
    mant = back * (1 - sm(zx(420), zx(385), c.z))
    c.long_streaks("#2e2119", mant, cover=0.36, amount=0.9)
    c.streaks("#2b1f17", mant, width=0.28, length=0.9, amount=0.85)
    c.long_streaks("#aa9b86", mant, cover=0.15, seed=17, amount=0.6)
    # breast and flanks heavily streaked dark brown, gathered into a spot mid-breast
    st = c.band(0.4, 1.12, soft=0.1) * c.poly([(655, 330), (640, 345), (620, 380), (580, 420), (520, 460),
                                               (470, 490), (520, 525), (600, 500), (650, 440), (662, 380)],
                                              soft=0.12, warp=0.1) * sm(zx(470), zx(520), c.z)
    c.long_streaks("#5a3624", st, scale=0.24, cover=0.24, sharp=0.07, seed=31, amount=0.85)
    c.streaks("#4a2c1d", st, width=0.17, length=0.95, amount=0.9)
    spot = c.mid(0.3, soft=0.1) * c.poly([(660, 368), (645, 372), (636, 388), (642, 404), (660, 408)],
                                          soft=0.06, warp=0.1)
    c.fill("#4a2d1e", spot * 0.9)
    # grey face and supercilium, rufous-brown crown with a grey median stripe
    face = c.poly([(678, 284), (662, 282), (640, 282), (618, 284), (598, 290), (588, 300), (592, 318), (606, 330),
                   (630, 336), (652, 334), (670, 326), (680, 312)], soft=0.05, facing=0.05)
    c.fill("#948f87", face * (1 - c.mid(0.3)), vary=0.04, seed=6)
    cheek = c.poly([(634, 302), (614, 302), (598, 308), (600, 318), (620, 322), (646, 320), (660, 314), (650, 304)],
                   soft=0.04, ragged=0.05)
    c.fill("#7f6a59", cheek * 0.85, vary=0.05, seed=8)
    crown = c.poly([(680, 286), (672, 276), (655, 268), (630, 262), (605, 264), (585, 272), (572, 284), (575, 294),
                    (592, 292), (608, 288), (626, 286), (645, 285), (664, 286)], soft=0.035, warp=0.04)
    c.fill("#6d4530", crown, vary=0.06, seed=7)
    c.streaks("#2f1f16", crown, width=0.3, length=0.9, amount=0.8)
    c.fill("#8e8b85", crown * c.band(-1, 0.1, soft=0.04) * 0.9)
    # brown stripe back from the eye, and the cheek's dark lower border
    eyel = c.poly([(633, 295), (616, 296), (598, 300), (588, 306), (596, 309), (614, 304), (632, 301)], soft=0.03)
    c.fill("#5f4030", eyel)
    cheekb = c.poly([(598, 314), (612, 322), (632, 325), (650, 323), (662, 320), (660, 326), (640, 330),
                     (616, 330), (598, 322)], soft=0.03, ragged=0.04)
    c.fill("#5f4232", cheekb * 0.9)
    # whitish stripe from the gape, the dark malar under it, the white throat
    subm = c.poly([(672, 320), (655, 326), (632, 331), (612, 334), (614, 340), (634, 338), (656, 333), (672, 328)],
                  soft=0.03)
    c.fill("#ece9e2", subm)
    mal = c.poly([(672, 330), (656, 336), (640, 343), (628, 354), (634, 360), (646, 351), (660, 343), (674, 338)],
                 soft=0.03, ragged=0.05)
    c.fill("#4a3022", mal * (1 - c.mid(0.2)))
    throat = c.mid(0.24, soft=0.08) * c.poly([(676, 318), (660, 330), (655, 360), (690, 362), (690, 318)], soft=0.06)
    c.fill("#efede7", throat)


PLUMAGE["song-sparrow"] = Plumage(
    body=_song_sparrow_body,
    primaries=lambda i: Feather("#5a4535", edge="#94603a", edge_w=0.4, dark=0.12),
    secondaries=lambda i: Feather("#553f30", edge="#9a6640", edge_w=0.55, inner_edge="#6a5140", inner_edge_w=0.2),
    tertials=lambda i: Feather("#2f2219", edge="#a8774c", edge_w=0.55, inner_edge="#9c7251", inner_edge_w=0.3,
                               tip="#c2a582", tip_w=0.05),
    tail=lambda i: Feather("#6b4b37", edge="#93603d", edge_w=0.45, inner="#5d4536", dark=0.08),
    coverts=Coverts(lesser="#8a5c3c", median="#3f2d21", greater="#5a3f2e", median_tip="#c9b9a2", median_tip_w=0.08,
                    greater_edge="#9c6640", greater_edge_w=0.5, greater_tip="#b59472", greater_tip_w=0.05,
                    alula="#3e2e24"),
    bill=("#6d5e56", "#57493f", "#b3a296"),
    legs="#c9a08a",
    claws="#6e584c",
    iris="#140c08",
    shadow=0.1,
    lattice=1.15,
)


# ---------------------------------------------------------------- indigo bunting (breeding male)


def _indigo_bunting_body(c):
    c.fill("#2357b4", vary=0.07, seed=1)
    # deeper, more violet head; brighter, greener-blue back and breast in the light
    head = sm(1.45, 1.0, c.hd)
    c.fill("#2846a6", head * 0.7, vary=0.05, seed=2)
    c.fill("#2f63c8", c.band(-1, 0.3) * sm(1.0, 1.5, c.hd) * 0.5)
    c.fill("#2d61c4", c.band(0.55, 1.2) * sm(1.2, 1.6, c.hd) * 0.4)
    c.fringes("#1c3a85", c.band(-1, 0.45) * sm(1.0, 1.4, c.hd), width=0.24, amount=0.35)
    c.fringes("#3a74d6", c.band(0.4, 1.3), width=0.22, amount=0.2)
    # blackish lores in front of the eye
    lores = c.poly([(392, 141), (386, 140), (381, 144), (383, 151), (389, 156), (393, 157)], soft=0.025)
    c.fill("#151b3e", lores * 0.8)


PLUMAGE["indigo-bunting"] = Plumage(
    body=_indigo_bunting_body,
    primaries=lambda i: Feather("#202331", edge="#2f5bbd", edge_w=0.4, dark=0.15),
    secondaries=lambda i: Feather("#222638", edge="#3060c2", edge_w=0.55),
    tertials=lambda i: Feather("#1f2332", edge="#2d5ab9", edge_w=0.45, inner_edge="#283e7a", inner_edge_w=0.25),
    tail=lambda i: Feather("#1e2234", edge="#2d5ab9", edge_w=0.45, dark=0.1),
    coverts=Coverts(lesser="#2856ba", median="#2a52b0", greater="#232a45", greater_edge="#3262c4",
                    greater_edge_w=0.55, alula="#1d2131"),
    bill=("#6a7078", "#4c5158", "#b4bac0"),
    legs="#3a3434",
    claws="#1e1b1b",
    iris="#0d0907",
    shadow=0.09,
)


# ---------------------------------------------------------------- red-winged blackbird (male)


def _red_winged_body(c):
    c.fill("#141416", vary=0.04, seed=1)
    # a faint blue-green gloss where the light catches the back and breast
    c.fill("#1d2228", c.band(-1, 0.35) * 0.5, vary=0.05, seed=3)
    c.fringes("#262b33", c.band(-1, 1.3), width=0.25, amount=0.25)


PLUMAGE["red-winged-blackbird"] = Plumage(
    body=_red_winged_body,
    primaries=lambda i: Feather("#121214", edge="#1f2328", edge_w=0.3),
    secondaries=lambda i: Feather("#131315", edge="#22262b", edge_w=0.35),
    tertials=lambda i: Feather("#141416", edge="#24282e", edge_w=0.35),
    tail=lambda i: Feather("#121214", edge="#1e2227", edge_w=0.3),
    # the epaulet: scarlet lesser coverts over a buff-yellow border on the medians
    coverts=Coverts(lesser="#d8231b", median="#d8231b", greater="#131315", median_tip="#e8c65e",
                    median_tip_w=0.3, greater_edge="#1e2126", greater_edge_w=0.3, alula="#111113"),
    bill=("#121214", "#0d0d0f", "#1b1b1e"),
    legs="#1e1e21",
    claws="#121214",
    iris="#0a0807",
    shadow=0.07,
)


# ---------------------------------------------------------------- common yellowthroat (male)


def _yellowthroat_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#dcd5bd", vary=0.03)
    # buff-olive flanks, olive-brown upperparts and crown
    fl = c.band(0.42, 0.85, soft=0.12)
    c.fill("#c1b48b", fl * 0.85, vary=0.05, seed=2)
    back = c.band(-1, 0.47, soft=0.08)
    c.fill("#88844a", back, vary=0.05, seed=3)
    c.fill("#7d7a4a", back * sm(1.5, 1.0, c.hd) * 0.6)
    # bright yellow throat and breast, and yellow undertail coverts
    yel = c.poly([(170, 130), (178, 142), (190, 150), (205, 156), (214, 166), (210, 180), (198, 196), (184, 200),
                  (168, 190), (162, 160)], soft=0.06, warp=0.08, ragged=0.08)
    c.fill("#f1d22c", yel, vary=0.04, seed=4)
    ut = c.band(0.55, 1.4) * sm(zx(325), zx(345), c.z)
    c.fill("#ead66a", ut)
    # the black mask from the forehead through the eye to the cheek, bordered above in pale grey
    border = c.poly([(176, 113), (182, 109.5), (198, 107.5), (213, 111), (226, 120), (233, 130), (231, 137),
                     (224, 134), (212, 124), (198, 118), (184, 117)], soft=0.025, warp=0.02)
    c.fill("#c9c8bd", border, vary=0.02)
    mask = c.poly([(172, 120), (178, 113), (190, 115), (200, 118), (213, 124), (224, 132), (226, 142), (220, 152),
                   (209, 158), (198, 153), (188, 146), (180, 140), (174, 134)], soft=0.025, warp=0.03, ragged=0.04)
    c.fill("#131313", mask)


PLUMAGE["common-yellowthroat"] = Plumage(
    body=_yellowthroat_body,
    primaries=lambda i: Feather("#5d5a3c", edge="#94904f", edge_w=0.4, dark=0.12),
    secondaries=lambda i: Feather("#615e3e", edge="#9a9552", edge_w=0.55),
    tertials=lambda i: Feather("#66633f", edge="#9c9755", edge_w=0.5, inner_edge="#8a864e", inner_edge_w=0.3),
    tail=lambda i: Feather("#6b6840", edge="#8f8a4c", edge_w=0.45, dark=0.1),
    coverts=Coverts(lesser="#8b8749", median="#848047", greater="#76723f", greater_edge="#9a9552",
                    greater_edge_w=0.5, alula="#5a573a"),
    bill=("#2a2724", "#1e1c1a", "#5a514a"),
    legs="#c7a58d",
    claws="#76604f",
    iris="#120b07",
    shadow=0.08,
)


# ---------------------------------------------------------------- downy woodpecker (male)


def _downy_body(c):
    c.fill("#eae8e2", vary=0.02)
    # black upperparts with a white stripe down the middle of the back
    back = c.band(-1, 0.44, soft=0.06)
    c.fill("#161618", back, vary=0.04, seed=3)
    stripe = c.band(-1, 0.13, soft=0.05) * sm(1.5, 2.0, c.hd)
    c.fill("#efeee9", stripe, vary=0.02)
    # head: black crown, red nape patch, white stripe behind the eye, black ear stripe,
    # white cheek, and a black stripe from the bill down the side of the neck
    crown = c.poly([(345, 140), (332, 100), (300, 80), (250, 70), (200, 70), (150, 78), (110, 98), (85, 130),
                    (85, 160), (120, 156), (166, 152), (200, 146), (243, 142), (282, 146), (300, 146), (322, 144)],
                   soft=0.03, warp=0.03)
    c.fill("#151517", crown)
    nasal = c.poly([(340, 108), (348, 132), (348, 160), (328, 168), (306, 162), (302, 138), (314, 116)], soft=0.04)
    c.fill("#e6e0cf", nasal)
    sup = c.poly([(292, 158), (282, 147), (243, 143), (199, 147), (166, 154), (154, 170), (166, 182), (193, 181),
                  (232, 178), (271, 174), (294, 168)], soft=0.025, ragged=0.04)
    c.fill("#f0efea", sup)
    ear = c.poly([(296, 174), (284, 192), (266, 210), (227, 222), (182, 230), (143, 228), (106, 218), (92, 196),
                  (99, 182), (166, 184), (227, 180)], soft=0.025, ragged=0.04)
    c.fill("#141416", ear)
    neck = c.poly([(292, 214), (272, 230), (240, 252), (200, 276), (160, 300), (128, 322), (100, 348), (84, 385),
                   (95, 425), (124, 392), (152, 352), (186, 322), (222, 292), (257, 264), (282, 242), (300, 226)],
                  soft=0.03, ragged=0.05)
    c.fill("#141416", neck * (1 - c.mid(0.3)))
    red = c.poly([(84, 134), (98, 104), (130, 90), (152, 96), (162, 122), (166, 158), (150, 177), (112, 180),
                  (86, 162)], soft=0.035, ragged=0.05)
    c.fill("#d8302a", red, vary=0.05, seed=6)


def _downy_flight(i: int, kind: str) -> Feather:
    w = "#f1f0eb"
    if kind == "primary":
        marks = tuple((0.2 + 0.17 * k, 0.05, s, w) for k in range(4) for s in ("o", "i"))
        return Marked("#161618", inner="#161618", dark=0.05, marks=marks)
    if kind == "secondary":
        marks = tuple((0.18 + 0.2 * k, 0.06, s, w) for k in range(4) for s in ("o", "i"))
        return Marked("#18181a", marks=marks)
    return Marked("#18181a", marks=((0.35, 0.07, "i", w), (0.62, 0.07, "i", w), (0.5, 0.06, "o", w)))


def _downy_tail(i: int) -> Feather:
    if i < 3:
        return Feather("#151517", edge="#202024", edge_w=0.25)
    if i == 3:
        return Marked("#151517", marks=((0.88, 0.12, "b", "#eeede8"),))
    return Marked("#efeee9", inner="#efeee9", marks=((0.42, 0.05, "b", "#18181a"), (0.66, 0.05, "b", "#18181a")))


PLUMAGE["downy-woodpecker"] = Plumage(
    body=_downy_body,
    primaries=lambda i: _downy_flight(i, "primary"),
    secondaries=lambda i: _downy_flight(i, "secondary"),
    tertials=lambda i: _downy_flight(i, "tertial"),
    tail=_downy_tail,
    coverts=Coverts(lesser="#161618", median="#161618", greater="#18181a", median_tip="#f0efea",
                    median_tip_w=0.12, greater_tip="#f0efea", greater_tip_w=0.2, alula="#141416"),
    bill=("#3a3c40", "#2a2b2e", "#55585e"),
    legs="#5d6068",
    claws="#2e2f33",
    iris="#140b07",
    shadow=0.08,
    lattice=0.95,
)


# ---------------------------------------------------------------- canada jay


def _canada_jay_body(c):
    zx = lambda x: c.px((x, 0))[0]
    c.fill("#9b9b97", vary=0.04, seed=1)
    # darker grey back, paler buffy-grey underparts, whitish throat and face
    back = c.band(-1, 0.48, soft=0.12)
    c.fill("#686b6f", back, vary=0.05, seed=2)
    under = c.band(0.58, 1.3, soft=0.15)
    c.fill("#c0bcb4", under * 0.9, vary=0.04, seed=3)
    throat = c.poly([(700, 196), (690, 215), (672, 248), (656, 280), (690, 280), (720, 250), (720, 196)],
                    soft=0.1, warp=0.1)
    c.fill("#dcdad4", throat * c.band(0.45, 1.3, soft=0.1))
    # pale face and forehead; the dark grey hood from behind the eye over the nape
    face = c.poly([(704, 182), (700, 168), (688, 152), (668, 142), (652, 146), (646, 162), (640, 186), (636, 205),
                   (646, 224), (666, 230), (690, 222), (702, 205)], soft=0.05, warp=0.05)
    c.fill("#ebeae5", face, vary=0.02)
    hood = c.poly([(652, 146), (628, 150), (596, 164), (572, 184), (552, 212), (536, 232), (564, 238), (596, 228),
                   (620, 208), (636, 196), (642, 182), (650, 168), (658, 154)], soft=0.04, warp=0.05, ragged=0.06)
    c.fill("#2c2d30", hood, vary=0.05, seed=5)
    c.fill("#55585c", hood * sm(zx(590), zx(560), c.z) * 0.6)
    c.fringes("#8a8c8f", back * c.band(-1, 0.4), width=0.26, amount=0.2)


PLUMAGE["canada-jay"] = Plumage(
    body=_canada_jay_body,
    primaries=lambda i: Feather("#55585c", edge="#7a7d80", edge_w=0.35, tip="#a7a8a6", tip_w=0.03, dark=0.12),
    secondaries=lambda i: Feather("#5c5f63", edge="#7f8285", edge_w=0.45, tip="#d6d5d0", tip_w=0.06),
    tertials=lambda i: Feather("#64676b", edge="#878a8c", edge_w=0.4, tip="#d6d5d0", tip_w=0.07),
    tail=lambda i: Feather("#5f6266", edge="#7d8084", edge_w=0.4, tip="#d9d8d3", tip_w=0.08),
    coverts=Coverts(lesser="#6d7074", median="#666a6e", greater="#5f6266", greater_tip="#d3d2cd",
                    greater_tip_w=0.08, median_tip="#9a9c9c", median_tip_w=0.05, alula="#4c4f53"),
    bill=("#1b1b1d", "#121214", "#232326"),
    legs="#25252a",
    claws="#151518",
    iris="#0e0a08",
    shadow=0.1,
    lattice=1.25,
)
