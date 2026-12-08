"""Spots and bars on a feather, for the plumages that need them (a woodpecker's
chequered wings and barred outer tail feathers).

`Marked` is a Feather with marks; importing this module wraps
bird_paint.paint_feather so a Marked feather gets its marks painted over the
plain feather. Plain Feathers go through untouched, so every other species
paints exactly as before.

A mark is (w, half, side, colour): centred w along the feather (0 base .. 1 tip),
`half` of the length either side, on the outer vane ("o"), the inner vane ("i")
or right across ("b", a bar). Spots on one vane are round-ended, with a ragged
edge; a bar runs from edge to edge.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import bird_paint as BPT
from bird_paint import C, Feather, mix, noise2, sm


@dataclass
class Marked(Feather):
    marks: tuple = ()


def paint_marks(rgb: np.ndarray, F: Marked, rect, seed: int) -> np.ndarray:
    U, W = BPT._slot(rect)
    # keep the feather's barbs and sheen on the marks: its texture relative to its base colour
    lum = lambda c: c[..., 0] * 0.3 + c[..., 1] * 0.59 + c[..., 2] * 0.11
    tex = np.clip(lum(rgb) / max(float(lum(C(F.base))), 1e-3), 0.85, 1.15)[..., None]
    for k, (wc, half, side, col) in enumerate(F.marks):
        n = 0.03 * noise2(U * 14 + k, W * 14, seed + 17 * k)
        if side == "b":
            m = 1 - sm(half * 0.7, half, np.abs(W - wc) + n)
        else:
            uc, ur = (0.25, 0.2) if side == "o" else (0.75, 0.2)
            d = np.hypot((U - uc) / ur, (W - wc) / max(half, 1e-3))
            m = (1 - sm(0.75, 1.0, d + n * 6)) * ((U < 0.5) if side == "o" else (U > 0.5))
        rgb = mix(rgb, np.clip(C(col) * tex, 0, 1), m * sm(0.06, 0.14, W))
    return np.clip(rgb, 0, 1)


_plain = BPT.paint_feather


def paint_feather(F, rect, seed: int, length_px: float = 200.0, asym: float = 0.4) -> np.ndarray:
    rgb = _plain(F, rect, seed, length_px, asym)
    if isinstance(F, Marked) and F.marks:
        rgb = paint_marks(rgb, F, rect, seed)
    return rgb


if getattr(BPT.paint_feather, "__module__", None) != __name__:
    BPT.paint_feather = paint_feather
