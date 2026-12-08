"""The eighteen species' plans: body shape, bill, eyes, feet, wing and tail, and
plumage (bird_paint.py reads `paint`).

Sizes come from the species' measurements (total length from src/birds/species.ts;
tail, bill, tarsus and wing chord from AVONET's means) and the body plans were
fitted by laying each side silhouette over reference photographs (adult males in
breeding plumage where the sexes differ).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from bird_parts import Bill, TailPlan, Toes, WingPlan
from bird_shape import Shape, Trace, shape_from_trace


@dataclass
class Species:
    id: str
    shape: Shape
    bill: Bill
    eye: tuple                      # azimuth, elevation (deg from the bill axis), radius (cm)
    wing: WingPlan
    tail: TailPlan
    toes: Toes = field(default_factory=Toes)
    paint: dict = field(default_factory=dict)
    seed: int = 1
    trace: Trace | None = None
    plumage: object = None          # bird_paint.Plumage, from bird_plumage.py
    crest: bool = False             # a `crest` bone under `head` the game can raise or flatten

    def conv(self, p) -> tuple:
        """Pixels on the species' traced photo -> bird space (z, y), cm."""
        return self.trace.cm(p)


def _sp(id: str, shape: Shape, bill: dict, eye: tuple, wing: dict | None = None, tail: dict | None = None,
        toes: Toes | None = None, paint: dict | None = None, seed: int = 1, trace: Trace | None = None,
        crest: bool = False) -> Species:
    """bill: the bill's style (Bill's keywords past its size, which the shape gives)."""
    bill = Bill(shape.bill, shape.bill_depth, shape.bill_width, **bill)
    wp = WingPlan(chord=shape.wing, **(wing or {}))
    tp = TailPlan(length=shape.tail, width=shape.tail_w, notch=shape.tail_notch, **(tail or {}))
    import bird_plumage
    return Species(id, shape, bill, eye, wp, tp, toes or Toes(), paint or {}, seed, trace,
                   bird_plumage.PLUMAGE[id], crest)


SPECIES: dict[str, Species] = {}


def add(s: Species) -> None:
    SPECIES[s.id] = s


CHICKADEE = Trace(
    ref="chickadee/test1.jpg", foot=(150, 188), ppc=24.0,
    outline=((200, 28), (198, 18), (190, 10), (178, 7), (163, 9), (153, 18), (147, 32), (138, 45),
             (125, 58), (115, 68), (104, 83), (95, 100), (86, 116), (77, 132), (70, 146), (68, 151),
             (74, 157), (82, 159), (95, 159), (110, 158), (130, 158), (150, 155), (167, 150), (183, 143),
             (195, 133), (203, 117), (208, 100), (211, 83), (211, 67), (209, 50), (206, 42), (202, 36)),
    bill_tip=(217, 32), culmen_base=(200, 28), gape=(201, 35), eye=(180, 26), head=(175, 25, 20),
    tail_base=(72, 152), tail_tip=(3, 213), wrist=(158, 80), wing_tip=(58, 153))

add(_sp(
    "chickadee",
    shape_from_trace(CHICKADEE, 13, tarsus=1.7, bill_depth=0.36, bill_width=0.34, tail_w=0.55,
                     tail_notch=-0.06, toe=1.0, hallux=0.8, width=0.84, head_width=1.0, head_cap=1.2),
    dict(curve=0.05, taper=1.05, lower=0.44),
    eye=(62, 10, 0.2),
    trace=CHICKADEE,
))


HOUSE_SPARROW = Trace(
    ref="house-sparrow/cub12.jpg", foot=(245, 274), ppc=24.0,
    outline=((305, 84), (300, 72), (285, 62), (265, 58), (245, 64), (232, 79), (222, 101), (207, 119),
             (190, 139), (172, 161), (155, 183), (135, 203), (120, 219), (110, 231), (108, 240), (115, 250),
             (140, 251), (170, 256), (205, 261), (240, 261), (270, 251), (295, 231), (310, 201), (316, 170),
             (313, 140), (310, 115), (307, 98)),
    bill_tip=(331, 87), culmen_base=(305, 84), gape=(307, 97), eye=(285, 90), head=(271, 87, 24),
    tail_base=(112, 240), tail_tip=(28, 262), wrist=(238, 128), wing_tip=(100, 236))

add(_sp(
    "house-sparrow",
    shape_from_trace(HOUSE_SPARROW, 16, tarsus=1.9, bill_depth=0.84, bill_width=0.7, tail_w=0.62,
                     tail_notch=-0.02, toe=1.1, hallux=0.9, width=0.88, head_width=1.0),
    dict(curve=0.13, taper=0.7, lower=0.4),
    eye=(64, 8, 0.2),
    trace=HOUSE_SPARROW,
    seed=3,
))


CARDINAL = Trace(
    ref="cardinal/cub0.jpg", foot=(258, 248), ppc=20.0, flip=True,
    outline=((142, 70), (146, 59), (160, 45), (180, 35), (200, 26), (216, 22), (212, 37), (207, 52), (212, 70),
             (230, 95), (255, 120), (280, 145), (305, 170), (327, 192), (343, 210), (345, 224), (338, 234),
             (315, 236), (280, 236), (250, 235), (220, 232), (190, 220), (165, 195), (147, 165), (140, 135),
             (140, 110), (142, 97), (146, 94)),
    bill_tip=(121, 84), culmen_base=(142, 70), gape=(147, 94), eye=(162, 75), head=(171, 80, 27),
    tail_base=(340, 222), tail_tip=(472, 308), wrist=(192, 128), wing_tip=(338, 214))

add(_sp(
    "cardinal",
    shape_from_trace(CARDINAL, 22, tarsus=2.5, bill_depth=1.3, bill_width=1.0, tail_w=0.95,
                     tail_notch=-0.03, toe=1.5, hallux=1.2, width=0.86, head_width=0.95),
    dict(curve=0.12, taper=0.7, lower=0.45, gape_drop=0.08),
    eye=(62, 8, 0.27),
    trace=CARDINAL,
    seed=5,
    crest=True,
))


JUNCO = Trace(
    ref="junco/valid4.jpg", foot=(128, 216), ppc=22.0,
    outline=((202, 38), (197, 23), (187, 15), (173, 12), (160, 16), (148, 25), (140, 37), (127, 53), (113, 67),
             (100, 83), (87, 100), (73, 117), (60, 133), (47, 147), (38, 154), (40, 162), (50, 165), (73, 168),
             (90, 171), (110, 180), (130, 182), (150, 173), (167, 160), (180, 140), (187, 117), (192, 93),
             (195, 73), (197, 60), (200, 54)),
    bill_tip=(218, 48), culmen_base=(202, 38), gape=(200, 53), eye=(183, 35), head=(174, 40, 26),
    tail_base=(42, 159), tail_tip=(-38, 238), wrist=(140, 78), wing_tip=(50, 145))

add(_sp(
    "junco",
    shape_from_trace(JUNCO, 15, tarsus=2.0, bill_depth=0.55, bill_width=0.5, tail_w=0.6, tail_notch=-0.02,
                     toe=1.1, hallux=0.9, width=0.86, head_width=1.0),
    dict(curve=0.08, taper=0.85, lower=0.44),
    eye=(62, 10, 0.22),
    trace=JUNCO,
    seed=7,
))


HOUSE_FINCH = Trace(
    ref="house-finch/test4.jpg", foot=(148, 163), ppc=18.0,
    outline=((199, 40), (196, 33), (188, 29), (177, 28), (166, 30), (158, 36), (154, 45), (148, 58), (140, 70),
             (130, 83), (120, 97), (110, 110), (101, 124), (94, 134), (92, 141), (97, 148), (108, 150), (122, 147),
             (136, 143), (150, 138), (163, 133), (175, 127), (187, 120), (196, 113), (203, 102), (207, 90),
             (209, 78), (209, 66), (206, 57), (202, 51)),
    bill_tip=(212, 45), culmen_base=(199, 40), gape=(200, 49), eye=(184, 45), head=(177, 46, 18),
    tail_base=(95, 140), tail_tip=(37, 192), wrist=(152, 78), wing_tip=(86, 150))

add(_sp(
    "house-finch",
    shape_from_trace(HOUSE_FINCH, 14, tarsus=1.75, bill_depth=0.72, bill_width=0.66, tail_w=0.62,
                     tail_notch=-0.04, toe=1.05, hallux=0.85, width=0.84, head_width=1.0),
    dict(curve=0.16, taper=0.75, lower=0.42),
    eye=(62, 8, 0.21),
    trace=HOUSE_FINCH,
    seed=9,
))


# The side outline is a black-crested titmouse's (the photos of tufted titmice to hand
# show none standing side-on); the two are sister species of the same shape, and the
# crest is laid a little lower, as a tufted titmouse usually carries it.
TITMOUSE = Trace(
    ref="titmouse/test1.jpg", foot=(146, 168), ppc=17.0,
    outline=((199, 57), (200, 45), (195, 37), (186, 29), (176, 22), (167, 16), (160, 12), (158, 18), (154, 27),
             (148, 35), (140, 43), (130, 52), (120, 60), (108, 68), (96, 76), (85, 84), (75, 92), (66, 99),
             (60, 105), (61, 113), (70, 118), (82, 121), (95, 128), (110, 140), (125, 148), (140, 151), (155, 149),
             (168, 142), (180, 132), (190, 120), (197, 105), (201, 90), (203, 78), (203, 70), (201, 64)),
    bill_tip=(214, 62), culmen_base=(199, 57), gape=(200, 64), eye=(188, 49), head=(176, 52, 20),
    tail_base=(62, 110), tail_tip=(3, 143), wrist=(145, 72), wing_tip=(55, 108))

add(_sp(
    "titmouse",
    shape_from_trace(TITMOUSE, 15, tarsus=2.05, bill_depth=0.56, bill_width=0.5, tail=6.4, tail_w=0.68,
                     tail_notch=-0.03, toe=1.2, hallux=1.0, width=0.86, head_width=1.0, head_cap=1.0),
    dict(curve=0.08, taper=0.85, lower=0.44),
    eye=(60, 10, 0.25),
    trace=TITMOUSE,
    seed=11,
    crest=True,
))


NUTHATCH = Trace(
    ref="nuthatch/cub6.jpg", foot=(225, 270), ppc=30.0,
    outline=((355, 122), (345, 117), (330, 113), (315, 113), (300, 116), (285, 122), (270, 130), (250, 139),
             (230, 147), (208, 153), (185, 158), (160, 162), (135, 167), (112, 171), (104, 178), (108, 192),
             (122, 205), (140, 222), (160, 238), (185, 250), (210, 255), (235, 256), (260, 254), (282, 249),
             (300, 240), (315, 230), (327, 216), (336, 202), (344, 186), (351, 170), (357, 154), (361, 143),
             (363, 136)),
    bill_tip=(400, 112), culmen_base=(355, 122), gape=(362, 134), eye=(336, 141), head=(322, 142, 27),
    tail_base=(110, 180), tail_tip=(28, 196), wrist=(262, 166), wing_tip=(92, 195))

add(_sp(
    "nuthatch",
    shape_from_trace(NUTHATCH, 14, tarsus=1.85, bill_depth=0.6, bill_width=0.5, tail=4.4, tail_w=0.62,
                     tail_notch=0.0, toe=1.4, hallux=1.3, width=0.84, head_width=1.0, head_cap=1.0),
    dict(curve=-0.02, taper=1.1, lower=0.42),
    eye=(60, 12, 0.21),
    trace=NUTHATCH,
    seed=13,
))


GOLDFINCH = Trace(
    ref="goldfinch/cub2.jpg", foot=(272, 258), ppc=29.0,
    outline=((332, 101), (325, 92), (314, 87), (302, 86), (288, 89), (275, 96), (262, 108), (250, 120), (238, 133),
             (226, 148), (214, 163), (202, 178), (190, 194), (178, 210), (168, 226), (160, 240), (160, 250),
             (170, 256), (185, 254), (200, 247), (215, 243), (232, 246), (250, 247), (266, 242), (281, 230),
             (295, 214), (306, 197), (315, 178), (322, 160), (327, 143), (330, 128), (331, 122)),
    bill_tip=(352, 113), culmen_base=(332, 101), gape=(331, 120), eye=(320, 111), head=(305, 110, 23),
    tail_base=(163, 245), tail_tip=(122, 330), wrist=(280, 150), wing_tip=(140, 285))

add(_sp(
    "goldfinch",
    shape_from_trace(GOLDFINCH, 12, tarsus=1.35, bill_depth=0.62, bill_width=0.55, tail=4.6, tail_w=0.52,
                     tail_notch=-0.08, toe=0.95, hallux=0.8, width=0.86, head_width=1.0, head_cap=0.95),
    dict(curve=0.1, taper=0.8, lower=0.42),
    eye=(62, 8, 0.18),
    trace=GOLDFINCH,
    seed=15,
))


BLUEBIRD = Trace(
    ref="bluebird/valid5.jpg", foot=(100, 208), ppc=15.5, flip=True,
    outline=((43, 36), (50, 28), (60, 22), (72, 20), (86, 22), (98, 29), (106, 40), (111, 52), (116, 64),
             (122, 78), (129, 94), (137, 110), (146, 126), (156, 141), (167, 155), (178, 166), (186, 172),
             (184, 180), (172, 186), (155, 185), (138, 182), (122, 178), (106, 174), (90, 167), (76, 157),
             (66, 144), (58, 128), (53, 110), (50, 92), (49, 76), (48, 62), (47, 52), (46, 46)),
    bill_tip=(26, 43), culmen_base=(43, 36), gape=(45, 45), eye=(65, 41), head=(75, 42, 19),
    tail_base=(183, 174), tail_tip=(220, 208), wrist=(66, 82), wing_tip=(186, 176))

add(_sp(
    "bluebird",
    shape_from_trace(BLUEBIRD, 18, tarsus=1.97, bill_depth=0.55, bill_width=0.6, tail=6.0, tail_w=0.64,
                     tail_notch=-0.05, toe=1.2, hallux=1.0, width=0.86, head_width=1.0, head_cap=0.95),
    dict(curve=0.08, taper=0.95, lower=0.42),
    eye=(60, 10, 0.24),
    trace=BLUEBIRD,
    seed=17,
))


YELLOW_WARBLER = Trace(
    ref="yellow-warbler/cub8.jpg", foot=(205, 238), ppc=44.0, flip=True,
    outline=((80, 80), (88, 64), (100, 52), (115, 45), (132, 43), (150, 46), (168, 54), (185, 64), (205, 76),
             (230, 88), (255, 100), (280, 113), (305, 127), (330, 143), (352, 160), (370, 178), (380, 195),
             (378, 208), (365, 216), (340, 222), (310, 226), (280, 229), (250, 231), (220, 230), (190, 226),
             (160, 216), (135, 200), (116, 180), (103, 158), (95, 135), (90, 115), (86, 100), (84, 93)),
    bill_tip=(42, 89), culmen_base=(80, 80), gape=(82, 90), eye=(119, 79), head=(122, 84, 38),
    tail_base=(378, 200), tail_tip=(482, 265), wrist=(175, 82), wing_tip=(380, 190))

add(_sp(
    "yellow-warbler",
    shape_from_trace(YELLOW_WARBLER, 12, tarsus=2.0, bill_depth=0.42, bill_width=0.42, tail=3.8, tail_w=0.52,
                     tail_notch=-0.03, toe=1.0, hallux=0.85, width=0.86, head_width=1.0, head_cap=0.95),
    dict(curve=0.05, taper=1.05, lower=0.42),
    eye=(60, 8, 0.19),
    trace=YELLOW_WARBLER,
    seed=19,
))


PAINTED_BUNTING = Trace(
    ref="painted-bunting/test4.jpg", foot=(125, 134), ppc=17.0,
    outline=((202, 47), (198, 40), (190, 36), (180, 35), (170, 38), (162, 45), (155, 55), (147, 61), (135, 64),
             (120, 67), (105, 71), (90, 76), (78, 82), (69, 88), (66, 95), (72, 100), (80, 103), (90, 112),
             (103, 120), (117, 125), (132, 128), (147, 127), (162, 123), (175, 117), (185, 108), (192, 95),
             (196, 82), (198, 70), (199, 62), (200, 58)),
    bill_tip=(215, 55), culmen_base=(202, 47), gape=(200, 58), eye=(189, 47), head=(183, 52, 20),
    tail_base=(68, 93), tail_tip=(10, 104), wrist=(152, 83), wing_tip=(62, 91))

add(_sp(
    "painted-bunting",
    shape_from_trace(PAINTED_BUNTING, 13, tarsus=1.88, bill_depth=0.72, bill_width=0.62, tail=5.0, tail_w=0.55,
                     tail_notch=-0.02, toe=1.1, hallux=0.9, width=0.88, head_width=1.0, head_cap=0.95),
    dict(curve=0.12, taper=0.75, lower=0.42),
    eye=(62, 8, 0.19),
    wing=dict(up=0.09),
    trace=PAINTED_BUNTING,
    seed=21,
))


# The great tit has the black-capped chickadee's build (both Paridae), a little longer
# and longer-tailed with a flatter crown: no side-on photograph of one to hand is sharp
# enough to trace (Riley's, feeding from a palm, has the head lowered to the hand), so
# its outline is the chickadee's, the crown lowered, and the tail and size its own.
GREAT_TIT = Trace(
    ref="chickadee/test1.jpg", foot=(150, 188), ppc=24.0,
    outline=((200, 28), (198, 19), (190, 12), (178, 9.5), (163, 11), (153, 19), (147, 32), (138, 45),
             (125, 58), (115, 68), (104, 83), (95, 100), (86, 116), (77, 132), (70, 146), (68, 151),
             (74, 157), (82, 159), (95, 159), (110, 158), (130, 158), (150, 155), (167, 150), (183, 143),
             (195, 133), (203, 117), (208, 100), (211, 83), (211, 67), (209, 50), (206, 42), (202, 36)),
    bill_tip=(218, 32), culmen_base=(200, 28), gape=(201, 35), eye=(180, 26), head=(175, 26, 19),
    tail_base=(72, 152), tail_tip=(3, 213), wrist=(158, 80), wing_tip=(58, 153))

add(_sp(
    "great-tit",
    shape_from_trace(GREAT_TIT, 14, tarsus=1.84, bill_depth=0.4, bill_width=0.38, tail=6.6, tail_w=0.6,
                     tail_notch=-0.04, toe=1.1, hallux=0.95, width=0.84, head_width=1.0, head_cap=1.05),
    dict(curve=0.05, taper=1.05, lower=0.44),
    eye=(62, 10, 0.19),
    trace=GREAT_TIT,
    seed=23,
))


# ---------------------------------------------------------------- step 6: six more species
# Their outlines are traced off iNaturalist photographs (CC BY; the ref paths are under
# the birds2 references folder, never shipped) in each photo's own pixels.


SONG_SPARROW = Trace(
    ref="birds2/song-sparrow/large/74686.jpg", foot=(531.6, 538.4), ppc=41.54,
    outline=((674.7, 289.5), (663.2, 278.9), (652.6, 272.6), (636.8, 267.4), (621.1, 266.3), (605.3, 268.4),
             (589.5, 275.3), (568.4, 285.8), (542.1, 298.9), (515.8, 314.7), (484.2, 333.2), (457.9, 354.2),
             (431.6, 377.9), (405.3, 404.2), (378.9, 427.9), (357.9, 441.1), (348.4, 447.4), (352.6, 463.2),
             (378.9, 473.7), (410.5, 483.2), (442.1, 497.9), (473.7, 512.1), (505.3, 520.0), (536.8, 518.9),
             (568.4, 508.4), (600.0, 491.1), (628.9, 463.2), (643.2, 430.5), (647.4, 398.9), (650.0, 367.4),
             (653.7, 343.7), (663.2, 327.9), (673.7, 318.9)),
    bill_tip=(711.6, 309.5), culmen_base=(674.7, 289.5), gape=(673.7, 317.9), eye=(641.1, 293.7),
    head=(622.6, 298.9, 35.0), tail_base=(350.0, 454.2), tail_tip=(228.9, 483.2), wrist=(589.5, 398.9),
    wing_tip=(357.9, 443.7))

add(_sp(
    "song-sparrow",
    shape_from_trace(SONG_SPARROW, 15, tarsus=2.2, bill_depth=0.62, bill_width=0.55, tail=6.0, tail_w=0.62,
                     tail_notch=-0.04, toe=1.2, hallux=1.0, width=0.86, head_width=1.0),
    dict(curve=0.1, taper=0.8, lower=0.42),
    eye=(62, 8, 0.21),
    trace=SONG_SPARROW,
    seed=25,
))


# Perched level like the painted bunting, its closest relative here.
INDIGO_BUNTING = Trace(
    ref="birds2/indigo-bunting/large/358542.jpg", foot=(275.0, 284.0), ppc=33.15,
    outline=((389.2, 141.7), (381.7, 133.3), (369.2, 122.9), (352.5, 118.8), (337.9, 120.8), (323.3, 127.1),
             (306.7, 133.3), (281.7, 139.6), (256.7, 143.8), (231.7, 149.2), (206.7, 154.2), (177.5, 164.6),
             (154.6, 175.0), (144.2, 183.3), (146.2, 197.9), (160.8, 212.5), (177.5, 225.0), (206.7, 241.7),
             (231.7, 258.3), (256.7, 270.8), (281.7, 275.0), (306.7, 270.8), (331.7, 258.3), (352.5, 237.5),
             (369.2, 212.5), (377.5, 189.6), (383.8, 175.0), (390.0, 167.9)),
    bill_tip=(417.1, 158.3), culmen_base=(389.2, 141.7), gape=(390.0, 167.5), eye=(375.0, 140.0),
    head=(355.0, 146.0, 26.0), tail_base=(144.2, 189.6), tail_tip=(58.0, 213.0), wrist=(340.0, 189.6),
    wing_tip=(142.1, 179.2))

add(_sp(
    "indigo-bunting",
    shape_from_trace(INDIGO_BUNTING, 13, tarsus=1.75, bill_depth=0.72, bill_width=0.62, tail=5.2, tail_w=0.55,
                     tail_notch=-0.03, toe=1.1, hallux=0.9, width=0.88, head_width=1.0, head_cap=0.95),
    dict(curve=0.12, taper=0.75, lower=0.42),
    eye=(62, 8, 0.19),
    trace=INDIGO_BUNTING,
    seed=27,
))


RED_WINGED_BLACKBIRD = Trace(
    ref="birds2/red-winged-blackbird/large/135446.jpg", foot=(477.0, 612.0), ppc=40.15,
    outline=((625.7, 222.9), (616.4, 210.0), (598.6, 192.1), (570.0, 177.9), (541.4, 175.7), (512.9, 188.6),
             (495.0, 213.6), (484.3, 245.7), (470.0, 277.9), (441.4, 302.9), (398.6, 331.4), (348.6, 367.1),
             (305.7, 395.7), (262.9, 427.9), (227.1, 456.4), (205.7, 475.7), (197.1, 506.4), (198.6, 531.4),
             (234.3, 518.6), (291.4, 511.4), (341.4, 514.3), (384.3, 521.4), (420.0, 531.4), (448.6, 524.3),
             (484.3, 502.9), (520.0, 481.4), (562.9, 445.7), (598.6, 410.0), (620.0, 374.3), (630.7, 338.6),
             (632.9, 302.9), (630.7, 274.3), (630.7, 251.4)),
    bill_tip=(702.1, 244.3), culmen_base=(625.7, 222.9), gape=(630.7, 249.3), eye=(604.3, 227.9),
    head=(573.0, 230.0, 50.0), tail_base=(209.3, 502.9), tail_tip=(32.0, 572.0), wrist=(584.3, 367.1),
    wing_tip=(207.1, 520.7))

add(_sp(
    "red-winged-blackbird",
    shape_from_trace(RED_WINGED_BLACKBIRD, 22, tarsus=2.9, bill_depth=1.0, bill_width=0.8, tail=8.8, tail_w=0.95,
                     tail_notch=-0.04, toe=1.9, hallux=1.6, width=0.86, head_width=0.98, head_cap=0.95),
    dict(curve=0.02, taper=1.0, lower=0.44),
    eye=(60, 8, 0.27),
    trace=RED_WINGED_BLACKBIRD,
    seed=29,
))


COMMON_YELLOWTHROAT = Trace(
    ref="birds2/common-yellowthroat/large/355473.jpg", foot=(268.0, 285.0), ppc=26.82, flip=True,
    outline=((175.0, 124.3), (173.3, 119.0), (180.0, 111.7), (193.3, 105.7), (208.3, 104.3), (223.3, 106.7),
             (236.7, 115.0), (246.7, 128.3), (260.0, 141.7), (280.0, 153.3), (300.0, 165.0), (320.0, 178.3),
             (336.7, 190.0), (350.0, 198.3), (356.7, 202.3), (358.3, 215.0), (346.7, 226.7), (326.7, 235.0),
             (306.7, 245.0), (286.7, 255.0), (266.7, 258.3), (246.7, 255.0), (230.0, 245.0), (216.7, 228.3),
             (205.0, 208.3), (196.7, 188.3), (186.7, 168.3), (178.3, 151.7), (175.0, 140.0), (176.0, 134.3)),
    bill_tip=(154.0, 130.0), culmen_base=(175.0, 124.3), gape=(176.0, 134.3), eye=(201.7, 126.7),
    head=(207.0, 131.0, 26.0), tail_base=(356.7, 206.7), tail_tip=(451.7, 223.3), wrist=(223.3, 185.0),
    wing_tip=(343.3, 231.7))

add(_sp(
    "common-yellowthroat",
    shape_from_trace(COMMON_YELLOWTHROAT, 13, tarsus=2.05, bill_depth=0.4, bill_width=0.38, tail=5.1, tail_w=0.5,
                     tail_notch=-0.08, toe=1.0, hallux=0.85, width=0.86, head_width=1.0, head_cap=0.95),
    dict(curve=0.05, taper=1.05, lower=0.42),
    eye=(60, 8, 0.19),
    trace=COMMON_YELLOWTHROAT,
    seed=31,
))


@dataclass
class TurnedTrace(Trace):
    """A trace off a photo of a bird clinging upright to a trunk, turned forward by `turn`
    degrees about the feet to stand it on a perch as it would sit on a hand."""
    turn: float = 0.0

    def cm(self, p) -> tuple:
        z, y = Trace.cm(self, p)
        a = math.radians(self.turn)
        return (z * math.cos(a) + y * math.sin(a), -z * math.sin(a) + y * math.cos(a))


# Traced clinging beside a post, turned 40 degrees forward so it perches upright with the
# stiff tail hanging down and back as a propped woodpecker's does. The toes are
# zygodactyl: II and III forward, IV turned back beside the hallux.
DOWNY_WOODPECKER = TurnedTrace(
    ref="birds2/downy-woodpecker/large/10030691.jpg", foot=(390.0, 795.0), ppc=82.6, turn=40.0,
    outline=((340.0, 132.0), (330.0, 105.0), (300.0, 85.0), (260.0, 72.0), (210.0, 72.0), (160.0, 80.0),
             (120.0, 100.0), (90.0, 130.0), (80.0, 170.0), (85.0, 220.0), (95.0, 265.0), (85.0, 310.0),
             (80.0, 370.0), (85.0, 450.0), (100.0, 530.0), (130.0, 610.0), (170.0, 690.0), (220.0, 770.0),
             (270.0, 825.0), (320.0, 850.0), (370.0, 850.0), (420.0, 795.0), (450.0, 730.0), (460.0, 650.0),
             (460.0, 570.0), (455.0, 500.0), (440.0, 430.0), (420.0, 360.0), (395.0, 290.0), (370.0, 220.0),
             (355.0, 180.0), (350.0, 160.0)),
    bill_tip=(432.0, 120.0), culmen_base=(340.0, 132.0), gape=(348.0, 158.0), eye=(250.0, 185.0),
    head=(225.0, 182.0, 100.0), tail_base=(380.0, 840.0), tail_tip=(500.0, 985.0), wrist=(140.0, 380.0),
    wing_tip=(360.0, 930.0))

add(_sp(
    "downy-woodpecker",
    shape_from_trace(DOWNY_WOODPECKER, 16, tarsus=1.55, bill=1.4, bill_depth=0.48, bill_width=0.5, tail=6.0,
                     tail_w=0.62, tail_notch=-0.12, toe=1.25, hallux=0.9, width=0.92, head_width=0.96,
                     head_cap=0.95, tail_angle=-66.0, head_pitch=2.0),
    dict(curve=-0.01, taper=1.15, lower=0.42),
    eye=(58, 10, 0.24),
    toes=Toes(angles=(-20.0, 6.0, 158.0), lengths=(0.75, 1.0, 1.05), hallux_angle=192.0),
    trace=DOWNY_WOODPECKER,
    seed=33,
))


# The photo's bird is sleeked down; its belly, back and head are let out a little to the
# fluffed-up look of the others to hand, the way one usually sits on a hand in the cold.
CANADA_JAY = Trace(
    ref="birds2/canada-jay/large/13897419.jpg", foot=(515.0, 585.0), ppc=30.0,
    outline=((700.0, 182.0), (697.0, 170.0), (685.0, 153.0), (660.0, 140.0), (626.0, 142.0), (593.0, 156.0),
             (569.0, 180.0), (545.0, 214.0), (514.0, 248.0), (466.0, 280.0), (418.0, 313.0), (370.0, 350.0),
             (330.0, 388.0), (296.0, 418.0), (282.0, 440.0), (292.0, 466.0), (340.0, 468.0), (382.0, 468.0),
             (436.0, 490.0), (470.0, 506.0), (516.0, 514.0), (556.0, 498.0), (592.0, 462.0), (624.0, 396.0),
             (646.0, 330.0), (660.0, 282.0), (676.0, 242.0), (690.0, 213.0), (698.0, 198.0)),
    bill_tip=(740.0, 186.0), culmen_base=(700.0, 182.0), gape=(698.0, 198.0), eye=(654.0, 184.0),
    head=(641.0, 192.0, 53.0), tail_base=(284.0, 438.0), tail_tip=(32.0, 504.0), wrist=(532.0, 300.0),
    wing_tip=(308.0, 428.0))

add(_sp(
    "canada-jay",
    shape_from_trace(CANADA_JAY, 29, tarsus=3.5, bill=1.7, bill_depth=0.8, bill_width=0.8, tail=12.5, tail_w=1.2,
                     tail_notch=0.06, toe=2.2, hallux=1.9, width=1.08, head_width=1.08, head_cap=1.0, fluff=1.6),
    dict(curve=0.08, taper=0.9, lower=0.44),
    eye=(60, 10, 0.3),
    trace=CANADA_JAY,
    seed=35,
))
