"""The twelve species' plans: body shape, bill, eyes, feet, wing and tail, and
plumage (bird_paint.py reads `paint`).

Sizes come from the species' measurements (total length from src/birds/species.ts;
tail, bill, tarsus and wing chord from AVONET's means) and the body plans were
fitted by laying each side silhouette over reference photographs (adult males in
breeding plumage where the sexes differ).
"""

from __future__ import annotations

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
