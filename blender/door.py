"""The bedroom door: a panelled slab whose origin is the hinge, so the game
turns it about its own vertical axis. Child 'Lock' is the thumb-turn on the
room side; it rotates about the door's normal (local X).

slab() builds any panelled door in the same local frame (thickness along +X,
width along +Y from the hinge, Z up), so the house reuses it for its doors."""

from __future__ import annotations

from common import MeshBuilder, box_minmax, empty, hexrgb, mat, segment, sphere
from layout import DOOR_HEIGHT, DOOR_HINGE, DOOR_WIDTH

T = 0.04


def slab(mb: MeshBuilder, w: float, h: float, paint, panel, brass) -> tuple[float, float]:
    """A door slab with four raised panels on each face and a knob on both
    sides. Returns the knob's (y, z)."""
    t = T
    mb.add(box_minmax(0.0, 0.0, 0.01, t, w, h), paint)
    pw = (w - 0.08 * 2 - 0.06) / 2
    for (z0, z1) in ((0.12, 0.88), (1.0, h - 0.13)):
        for (y0, y1) in ((0.08, 0.08 + pw), (0.14 + pw, 0.14 + 2 * pw)):
            mb.add(box_minmax(-0.008, y0, z0, 0.0, y1, z1), panel)
            mb.add(box_minmax(t, y0, z0, t + 0.008, y1, z1), panel)
    ky, kz = w - 0.08, 0.95
    for x_in, x_out in ((0.0, -0.055), (t, t + 0.055)):
        mb.add(segment((x_in, ky, kz), (x_out, ky, kz), 0.012, 0.012, n=6), brass)
        mb.add(sphere(8, 6, 0.03, c=(x_out, ky, kz)), brass)
    return ky, kz


def build() -> None:
    paint = mat("door_paint", hexrgb("#d8d0c4"))
    panel = mat("door_panel", hexrgb("#c4bba8"))
    brass = mat("brass", hexrgb("#c8961e"))
    h = DOOR_HEIGHT - 0.02
    w = DOOR_WIDTH
    root = empty("Door", loc=DOOR_HINGE)
    mb = MeshBuilder()
    ky, kz = slab(mb, w, h, paint, panel, brass)
    # thumb-turn plate on the room side, above the knob
    mb.add(box_minmax(-0.006, ky - 0.03, kz + 0.12, 0.0, ky + 0.03, kz + 0.2), brass)
    mb.build("DoorSlab", parent=root)
    lock = MeshBuilder()
    lock.add(box_minmax(-0.03, -0.006, -0.025, 0.0, 0.006, 0.025), mat("lock", hexrgb("#7a5a12")))
    lock.build("Lock", parent=root, loc=(-0.006, ky, kz + 0.16))
