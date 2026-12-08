"""Put a species together (pure numpy): body loft, bill, eyes, legs, wings, tail;
texture coordinates in the atlas; skin weights; the skeleton and its clips; and
the scale that makes beak tip to tail tip (along the midline) the species'
length. bird_paint.py paints the atlas from what this returns, and
build_birds.py turns it into a Blender scene and a GLB.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import bird_loft as BL
import bird_parts as BP
import bird_rig as BR
import bird_shape as BS
from bird_species import Species


@dataclass
class Assembly:
    sp: Species
    body: BS.Body
    loft: dict
    pieces: list                # BP.Piece (cm)
    skeleton: BR.Skeleton
    eyes: list                  # (name, centre, normal)
    clips: dict                 # name -> list of (time s, local pose {bone: (quat, t)})
    scale: float                # cm -> m including the length correction
    body_uv: dict               # what bird_paint needs to map the body rect back to the surface
    wing: dict
    tail_cards: list
    chains: dict


def mirror_piece(p: BP.Piece, name: str) -> BP.Piece:
    V = p.V.copy()
    V[:, 0] *= -1
    W = {k.replace("_L", "_R"): w for k, w in p.W.items()}
    return BP.Piece(name, V, p.T[:, ::-1].copy(), p.UV.copy(), W, p.material, dict(p.meta))


def card_piece(cd: BP.Card) -> BP.Piece:
    return BP.Piece(cd.name, cd.V, cd.T, cd.UV, BP.rigid(cd.name, len(cd.V)), meta={"kind": cd.kind, "index": cd.index})


def crest_weights(body, V: np.ndarray, weights: dict) -> tuple[np.ndarray, dict]:
    """Move the crest's share of the head weights to a `crest` bone. Its pivot sits
    inside the crown, a little behind the head centre; the weight grows along the
    line the crest leans (up and back) from there, so the forehead, the eyes, the
    bill and the nape stay with the head and the tip goes wholly with the crest."""
    Mh, Hr = body.Mh, body.Hr
    pivot = body.H + Mh[:, 1] * Hr[1] * 0.45 - Mh[:, 2] * Hr[2] * 0.15

    def sm(a, b, x):
        t = np.clip((x - a) / (b - a), 0, 1)
        return t * t * (3 - 2 * t)

    hl = (V - body.H) @ Mh / Hr
    q = (V - pivot) @ Mh / Hr
    along = 0.8 * q[:, 1] - 0.6 * q[:, 2]
    wc = sm(0.2, 0.95, along) * sm(0.3, 0.75, hl[:, 1]) * weights["head"]
    out = dict(weights)
    out["head"] = weights["head"] - wc
    out["crest"] = wc
    return pivot.astype(np.float32), out


def assemble(sp: Species) -> Assembly:
    body = BS.build(sp.shape)
    loft = BL.loft(body)
    V, T, G, side = BL.mesh_from_grid(loft["P"])
    nh, R = loft["nh"], loft["R"]
    # body texture: u = column across the half ring, v = ring by arclength
    P = loft["P"]
    seg = np.linalg.norm(np.diff(P, axis=0), axis=2).mean(axis=1)
    ring_v = np.r_[0, np.cumsum(seg)]
    ring_v = ring_v / ring_v[-1]
    x0, y0, x1, y1 = BP.BODY_RECT
    pad = 6
    u = G[:, 0] / nh
    vv = np.interp(G[:, 1], np.arange(R), ring_v)
    UV = np.stack([x0 + pad + (x1 - x0 - 2 * pad) * u, y0 + pad + (y1 - y0 - 2 * pad) * vv], axis=1).astype(np.float32)
    weights = BR.body_weights(body, loft, V, G)
    crest_pivot = None
    if sp.crest:
        crest_pivot, weights = crest_weights(body, V, weights)
    pieces = [BP.Piece("body", V, T, UV, weights, meta={"grid": G})]
    body_uv = {"P": P, "ring_v": ring_v, "nh": nh, "R": R, "pad": pad}
    # bill and jaw
    pieces += BP.bill(body, sp.bill)
    jaw_pivot = body.bill_base - body.bill_dir * (0.3 * sp.bill.length) - body.Mh[:, 1] * 0.1 * sp.bill.depth
    # eyes
    eye_pieces, eye_info = BP.eyes(body, *sp.eye)
    pieces += eye_pieces
    # legs and toes
    leg_pieces, chains = BP.legs(body, sp.toes)
    pieces += leg_pieces
    # wings
    wingd = BP.wing(body, sp.wing)
    for cd in wingd["cards"]:
        pl = card_piece(cd)
        pieces.append(pl)
        pieces.append(mirror_piece(pl, cd.name.replace("_L", "_R")))
    sh = wingd["shell"]
    pieces.append(sh)
    pieces.append(mirror_piece(sh, "coverts_R"))
    # tail
    tail_cards = BP.tail(body, sp.tail)
    for cd in tail_cards:
        pieces.append(card_piece(cd))
    sk = BR.build_skeleton(body, wingd, chains, tail_cards, jaw_pivot, eye_info)
    if crest_pivot is not None:
        # rests unrotated like every bone; turning it about its +x raises the
        # crest forward to upright, the other way lays it back along the nape
        sk.add("crest", "head", crest_pivot)
    # clips (cm, bird space)
    clips = {
        "spread": [(0.0, sk.local(BR.spread_pose(sk, wingd, tail_cards, body)))],
        "flap": [(t, sk.local(p)) for t, p in BR.flap_poses(sk, wingd, tail_cards, body)],
        "grip": [(0.0, sk.local(BR.grip_pose(sk, chains)))],
    }
    # scale: beak tip -> bill base -> along the spine -> tail base -> tail tip
    s = sp.shape
    sp_len = float(np.linalg.norm(np.diff(body.spine, axis=0), axis=1).sum())
    mid = s.bill + float(np.linalg.norm(body.bill_base - body.H)) + sp_len + float(np.linalg.norm(body.T - body.spine[-1])) + BS.tail_visible(s)
    corr = s.length / mid
    return Assembly(sp, body, loft, pieces, sk, eye_info, clips, 0.01 * corr, body_uv, wingd, tail_cards, chains)
