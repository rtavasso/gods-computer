"""Build the Birds sanctuary: the empty lot beside the player's house and the
buildings the player funds on it, for the sketchbook's sanctuary spread.

    python3 blender/birds/build_sanctuary.py            # public/birds/models/sanctuary.glb
    python3 blender/birds/build_sanctuary.py --review   # then Cycles review stills

One file, seen from above at three-quarters. Top-level nodes:

- `Lot`: always drawn: the ground, street and sidewalk, the gravel paths,
  the corner of the player's house and the backyard (split-rail fence, the
  feeder on its pole), the old trees and scrub (sanctuary_lot).
- For each building id in src/birds/contract.ts (cam, meadow, hall, shop,
  pond, woods, center, banding): `Bldg_<id>` (finished), `Scaffold_<id>`
  (under construction) and `Plan_<id>` (marking paint, stakes and string);
  the renderer draws exactly one of the three (sanctuary_bldgs).
- `Site_<id>`: an empty on the ground at the middle of each footprint.
- Cameras (glTF perspective cameras): `Cam_map`, the whole lot from the
  south-south-west at three-quarters, and `Cam_<id>`, each building close
  (its Bldg_, Scaffold_ and Plan_ all fit the middle square of the frame,
  so a square or a landscape vignette both work).

Pencil kinds (glTF extras, read as userData.sketchKind; the scene keeps a
kind the art sets): each plan's marking paint is `Marking_<id>` ('subject',
crisp and in colour, so the outlines read on the map) and the turf over the
pond's hole `Turf_pond` ('yard', like the lot); everything else takes the
scene's ('yard', plans 'far').

Geometry is hand-written and seeded, textures painted with numpy
(sanctuary_tex, yard_tex), so a rebuild gives the same file.
"""

from __future__ import annotations

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # keep __pycache__ out of the repo
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import sanctuary_bldgs  # noqa: E402
import sanctuary_lot  # noqa: E402
import yard_lib as L  # noqa: E402
import yard_pack  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.dirname(HERE)), "public", "birds", "models", "sanctuary.glb")
ASPECT = 1.5  # the cameras' aspect ratio as exported (the game frames its own)

# camera framings: name -> (box lo, box hi, bearing of the camera from the
# target in degrees (0 south, 90 east), elevation in degrees, vertical fov,
# aspect the box must fit, fill)
CAMS = {
    "Cam_map": ((-7.0, -4.2, 0.0), (41.0, 35.0, 7.0), -12.0, 50.0, 36.0, ASPECT, 0.96),
    "Cam_cam": ((-4.2, 11.4, 0.0), (2.6, 15.2, 3.3), 72.0, 26.0, 30.0, ASPECT, 0.9),
    "Cam_meadow": ((2.0, 14.6, 0.0), (11.6, 29.4, 1.0), 38.0, 38.0, 30.0, ASPECT, 0.9),
    "Cam_hall": ((8.0, 0.6, 0.0), (20.6, 10.6, 5.0), 24.0, 26.0, 30.0, ASPECT, 0.9),
    "Cam_shop": ((2.6, 1.2, 0.0), (10.6, 7.8, 4.2), 18.0, 26.0, 30.0, ASPECT, 0.9),
    "Cam_pond": ((22.6, 14.2, -0.4), (36.6, 22.6, 1.2), -48.0, 36.0, 30.0, ASPECT, 0.9),
    "Cam_woods": ((23.6, 21.4, 0.0), (33.6, 30.6, 3.0), -36.0, 34.0, 30.0, ASPECT, 0.9),
    "Cam_center": ((22.6, -6.2, 0.0), (40.4, 14.2, 4.6), 214.0, 34.0, 30.0, ASPECT, 0.9),
    "Cam_banding": ((11.4, 24.6, 0.0), (24.8, 33.2, 2.8), 20.0, 32.0, 30.0, ASPECT, 0.9),
}


def fit_camera(name: str, lo, hi, bearing: float, elev: float, vfov: float, aspect: float, fill: float):
    """A camera looking along a fixed direction, placed so the box's eight
    corners sit centred in its frame and fill `fill` of the tighter of
    width (at `aspect`) and height."""
    az, el = math.radians(bearing), math.radians(elev)
    back = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))  # target -> camera
    f = -back
    r_ = f.cross(Vector((0, 0, 1))).normalized()
    u = r_.cross(f).normalized()
    lo, hi = Vector(lo), Vector(hi)
    corners = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    c = (lo + hi) / 2
    tv = math.tan(math.radians(vfov) / 2)
    th = tv * aspect
    pos = c + back * 60.0
    for _ in range(60):
        xs = [(q - pos).dot(r_) / (q - pos).dot(f) for q in corners]
        ys = [(q - pos).dot(u) / (q - pos).dot(f) for q in corners]
        cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        depth = (c - pos).dot(f)
        pos += r_ * cx * depth + u * cy * depth
        sx = (max(xs) - min(xs)) / 2 / th
        sy = (max(ys) - min(ys)) / 2 / tv
        s = max(sx, sy) / fill
        pos = pos + f * depth * (1 - s) * 0.7
    cam = bpy.data.cameras.new(name)
    cam.sensor_fit = "VERTICAL"
    cam.lens_unit = "FOV"
    cam.angle_y = math.radians(vfov)
    cam.clip_start = 0.5
    cam.clip_end = 400.0
    ob = bpy.data.objects.new(name, cam)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = pos
    ob.rotation_euler = f.to_track_quat("-Z", "Y").to_euler()
    return ob


def export(path: str) -> None:
    """Every object to one binary glTF with its cameras, then shrunk (yard_pack)."""
    sc = bpy.context.scene
    sc.render.resolution_x = int(1000 * ASPECT)
    sc.render.resolution_y = 1000
    for ob in sc.objects:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_materials="EXPORT", export_vertex_color="NONE",
        export_cameras=True, export_lights=False, export_animations=False, export_extras=True,
        export_image_format="WEBP", export_image_quality=90,
    )
    yard_pack.pack(path, L.TEXTURES, tuple(L.PACK_KEEP))


def build() -> dict:
    L.reset()
    M = sanctuary_lot.Mats()
    sanctuary_lot.build(M)
    sanctuary_bldgs.build(M)
    for name, spec in CAMS.items():
        fit_camera(name, *spec)
    return {"tris": L.count_tris()}


def main(argv: list[str]) -> None:
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    info = build()
    export(OUT)
    st = yard_pack.stats(OUT)
    imgs = ", ".join(f"{k} {v / 1024:.0f}" for k, v in sorted(st["images"].items(), key=lambda kv: -kv[1]))
    print(f"[sanctuary] sanctuary.glb {st['bytes'] / 1024:.1f} KB, {st['tris']} tris, geometry {st['geometry'] / 1024:.0f} KB; images (KB): {imgs}")
    print(f"[sanctuary]   {info}")
    if "--review" in argv:
        import sanctuary_review
        sanctuary_review.main([a for a in argv if a.startswith("--out=") or a.startswith("--only=")])


if __name__ == "__main__":
    main(sys.argv[1:])
