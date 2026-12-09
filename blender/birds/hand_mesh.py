"""From a field to a light, textured mesh: mesh it finely, reduce it in Blender, unwrap it, and bake its
textures by sampling procedural fields at every texel (numpy, no render engine).

The normal maps are written for the tangent frame three.js builds on the fly when a glTF has no tangents
(screen-space derivatives of position and UV, with GLTFLoader flipping the green channel): x along the
surface gradient of u, y along the gradient of v measured upward in the image (Blender's v). That is
also what MikkTSpace gives for these UVs, so the maps read the same in Blender's renders.
"""

from __future__ import annotations

import math

import bpy  # noqa: I001 (bpy first: it makes bmesh importable)
import bmesh
import numpy as np

import hand_sdf as S

F32 = np.float32


# ---------------------------------------------------------------- meshing


def mesh_field(f: S.Field, lo, hi, h: float) -> tuple[np.ndarray, np.ndarray]:
    V, origin = S.sample_sparse(f, lo, hi, h)
    v, q = S.surface_nets(V, origin, h)
    used = np.unique(q)
    rm = np.full(len(v), -1, np.int64)
    rm[used] = np.arange(len(used))
    v, q = v[used], rm[q]
    v = S.project(f, v, h, steps=3)
    return v, q


def _keep_largest(v: np.ndarray, t: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Drop small floating pieces (a stray bubble from the sampler)."""
    n = len(v)
    parent = np.arange(n)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for a, b in np.concatenate([t[:, [0, 1]], t[:, [1, 2]]]):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
    roots = np.array([find(i) for i in range(n)])
    lab, cnt = np.unique(roots[t[:, 0]], return_counts=True)
    keep_root = lab[np.argmax(cnt)]
    keep_t = roots[t[:, 0]] == keep_root
    t = t[keep_t]
    used = np.unique(t)
    rm = np.full(n, -1, np.int64)
    rm[used] = np.arange(len(used))
    return v[used], rm[t]


def decimate(f: S.Field, v: np.ndarray, quads: np.ndarray, tris: int, h: float,
             weight: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """Reduce to about `tris` triangles with Blender's collapse decimation, then even the triangles out and
    put the vertices back on the field. `weight` (per input vertex, 0..1) keeps more detail where it is high."""
    me = bpy.data.meshes.new("dec_raw")
    me.from_pydata(v.astype(float).tolist(), [], quads.tolist())
    me.update()
    ob = bpy.data.objects.new("dec_raw", me)
    bpy.context.scene.collection.objects.link(ob)
    md = ob.modifiers.new("dec", "DECIMATE")
    md.ratio = min(1.0, tris / max(1, 2 * len(quads)))
    md.use_collapse_triangulate = True
    if weight is not None:
        g = ob.vertex_groups.new(name="keep")
        for lvl in np.unique(np.round(weight, 2)):
            idx = np.nonzero(np.round(weight, 2) == lvl)[0].tolist()
            g.add(idx, float(lvl), "REPLACE")
        md.vertex_group = "keep"
        md.vertex_group_factor = 4.0
        md.invert_vertex_group = False
    dg = bpy.context.evaluated_depsgraph_get()
    me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    out_v = np.array([vv.co[:] for vv in me2.vertices], dtype=F32)
    out = []
    for poly in me2.polygons:
        fc = tuple(poly.vertices)
        for k in range(1, len(fc) - 1):
            out.append((fc[0], fc[k], fc[k + 1]))
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    bpy.data.meshes.remove(me2)
    tri = np.array(out, dtype=np.int64)
    out_v, tri = _keep_largest(out_v, tri)
    out_v = S.project(f, out_v, h, steps=2)
    out_v = relax(f, out_v, tri, h)
    a, b, c = out_v[tri[:, 0]], out_v[tri[:, 1]], out_v[tri[:, 2]]
    gn = np.cross(b - a, c - a)
    gv = S.normals(f, out_v, h * 0.25)
    grad = gv[tri[:, 0]] + gv[tri[:, 1]] + gv[tri[:, 2]]
    flip = (gn * grad).sum(axis=1) < 0
    tri[flip] = tri[flip][:, ::-1]
    return out_v, tri


def relax(f: S.Field, v: np.ndarray, tri: np.ndarray, h: float, iters: int = 3, k: float = 0.45) -> np.ndarray:
    """Even out the triangles a collapse leaves: slide each vertex along the surface toward the middle of its
    neighbours, then back onto the field. Open edges stay where they are."""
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
        g = S.normals(f, v, h * 0.5)
        d -= (d * g).sum(axis=1, keepdims=True) * g
        v = np.where(fixed[:, None], v, v + k * d).astype(F32)
        v = S.project(f, v, h, steps=2)
    return v


def vertex_normals(v: np.ndarray, t: np.ndarray) -> np.ndarray:
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    fn = np.cross(b - a, c - a)
    n = np.zeros_like(v, dtype=np.float64)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    return (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)).astype(F32)


# ---------------------------------------------------------------- UVs


def unwrap(v: np.ndarray, t: np.ndarray, angle: float = 60.0, margin: float = 0.004,
           seams_fn=None) -> np.ndarray:
    """Per-corner UVs (T, 3, 2) in Blender's convention (v up), by Smart UV Project, islands packed into 0..1.
    `seams_fn(v, edges) -> bool mask` may mark extra seams first (then a plain angle-based unwrap is used)."""
    me = bpy.data.meshes.new("uv_tmp")
    me.from_pydata(v.astype(float).tolist(), [], t.tolist())
    me.update()
    ob = bpy.data.objects.new("uv_tmp", me)
    bpy.context.scene.collection.objects.link(ob)
    for o in bpy.context.scene.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    if seams_fn is not None:
        bm = bmesh.from_edit_mesh(me)
        ev = np.array([[e.verts[0].index, e.verts[1].index] for e in bm.edges])
        mask = seams_fn(v, ev)
        for e, m in zip(bm.edges, mask):
            e.seam = bool(m)
        bmesh.update_edit_mesh(me)
        bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=margin)
        bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    else:
        bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.0,
                                 correct_aspect=True, scale_to_bounds=False)
        bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.zeros((len(me.loops), 2), F32)
    me.uv_layers.active.data.foreach_get("uv", uv.ravel())
    # loops follow polygons in order, three per triangle
    out = uv.reshape(-1, 3, 2)
    order = np.array([list(p.vertices) for p in me.polygons])
    assert (order == t).all(), "Blender reordered the triangles"
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return out


def split_by_uv(v: np.ndarray, t: np.ndarray, cuv: np.ndarray):
    """One vertex per (position, uv) pair, as glTF needs: returns (vertex index into v, uv, triangles)."""
    key = np.concatenate([t.reshape(-1, 1).astype(np.float64), np.round(cuv.reshape(-1, 2) * 1e6)], axis=1)
    uniq, inv = np.unique(key, axis=0, return_inverse=True)
    src = uniq[:, 0].astype(np.int64)
    uv = np.zeros((len(uniq), 2), F32)
    uv[inv.ravel()] = cuv.reshape(-1, 2)
    return src, uv, inv.reshape(-1, 3)


# ---------------------------------------------------------------- baking


def rasterize(uv: np.ndarray, t: np.ndarray, size: int):
    """Which triangle covers each texel, and where: (tri id or -1, barycentrics). `uv` per vertex, Blender
    convention (v up); the image is returned top row first (glTF / file order)."""
    W = H = size
    tid = np.full((H, W), -1, np.int64)
    bar = np.zeros((H, W, 3), F32)
    P = uv[t] * np.array([W, H], F32)          # (T, 3, 2) texel coords, y up
    for i in range(len(t)):
        a, b, c = P[i]
        x0 = int(max(0, math.floor(min(a[0], b[0], c[0]) - 0.5)))
        x1 = int(min(W - 1, math.ceil(max(a[0], b[0], c[0]) + 0.5)))
        y0 = int(max(0, math.floor(min(a[1], b[1], c[1]) - 0.5)))
        y1 = int(min(H - 1, math.ceil(max(a[1], b[1], c[1]) + 0.5)))
        if x1 < x0 or y1 < y0:
            continue
        xs = np.arange(x0, x1 + 1) + 0.5
        ys = np.arange(y0, y1 + 1) + 0.5
        X, Y = np.meshgrid(xs, ys)
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        l0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d
        l1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d
        l2 = 1 - l0 - l1
        inside = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4)
        if not inside.any():
            continue
        yy, xx = np.nonzero(inside)
        rows = H - 1 - (yy + y0)
        cols = xx + x0
        tid[rows, cols] = i
        bar[rows, cols] = np.stack([l0[inside], l1[inside], l2[inside]], axis=1)
    return tid, bar


def dilate(img: np.ndarray, mask: np.ndarray, steps: int = 12) -> np.ndarray:
    """Grow the baked islands outward into empty texels so mipmaps don't bleed background into seams."""
    img = img.copy()
    m = mask.copy()
    for _ in range(steps):
        acc = np.zeros_like(img, dtype=np.float64)
        cnt = np.zeros(m.shape, np.float64)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            sm = np.roll(np.roll(m, dy, 0), dx, 1)
            si = np.roll(np.roll(img, dy, 0), dx, 1)
            acc += si * sm[..., None]
            cnt += sm
        grow = (~m) & (cnt > 0)
        img[grow] = (acc[grow] / cnt[grow][:, None]).astype(img.dtype)
        m = m | grow
    # whatever is left: the mean colour
    if (~m).any():
        img[~m] = img[m].mean(axis=0)
    return img


class Bake:
    """Per-texel surface samples of a mesh: position, interpolated normal and the tangent frame three.js uses."""

    def __init__(self, v: np.ndarray, t: np.ndarray, uv: np.ndarray, size: int) -> None:
        self.size = size
        tid, bar = rasterize(uv, t, size)
        self.mask = tid >= 0
        self.tid = tid
        idx = np.nonzero(self.mask)
        self.idx = idx
        ti = tid[idx]
        b = bar[idx]
        tv = t[ti]
        vn = vertex_normals(v, t)
        self.tv, self.bar = tv, b
        self.p = (v[tv] * b[:, :, None]).sum(1).astype(F32)
        n = (vn[tv] * b[:, :, None]).sum(1)
        self.n = (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)).astype(F32)
        # per-triangle surface gradients of u and v (v up)
        A, B, C = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
        ua, ub, uc = uv[t[:, 0]], uv[t[:, 1]], uv[t[:, 2]]
        e1, e2 = (B - A).astype(np.float64), (C - A).astype(np.float64)
        d1, d2 = (ub - ua).astype(np.float64), (uc - ua).astype(np.float64)
        fn = np.cross(e1, e2)
        area2 = np.maximum((fn * fn).sum(1, keepdims=True), 1e-30)
        # gradient of a linear function g on the triangle: (g1 * (e2 x fn) + g2 * (fn x e1)) / |fn|^2
        gu = (d1[:, :1] * np.cross(e2, fn) + d2[:, :1] * np.cross(fn, e1)) / area2
        gv = (d1[:, 1:] * np.cross(e2, fn) + d2[:, 1:] * np.cross(fn, e1)) / area2
        self.gu = gu[ti].astype(F32)
        self.gv = gv[ti].astype(F32)

    def interp(self, values: np.ndarray) -> np.ndarray:
        """Per-vertex values (N, ...) at every texel, interpolated across its triangle."""
        vals = np.asarray(values)
        b = self.bar.reshape(self.bar.shape + (1,) * (vals.ndim - 1))
        return (vals[self.tv] * b).sum(1)

    def encode_normals(self, nh: np.ndarray) -> np.ndarray:
        """World normals at the texels -> tangent-space normal map values in 0..1 (RGB)."""
        N = self.n.astype(np.float64)
        T = self.gu.astype(np.float64)
        Bv = self.gv.astype(np.float64)
        T = T - (T * N).sum(1, keepdims=True) * N
        Bv = Bv - (Bv * N).sum(1, keepdims=True) * N
        s = 1.0 / np.sqrt(np.maximum(np.maximum((T * T).sum(1), (Bv * Bv).sum(1)), 1e-30))
        T *= s[:, None]
        Bv *= s[:, None]
        M = np.stack([T, Bv, N], axis=2)            # columns
        x = np.linalg.solve(M, nh.astype(np.float64)[:, :, None])[:, :, 0]
        bad = ~np.isfinite(x).all(1)
        x[bad] = [0, 0, 1]
        x[:, 2] = np.maximum(x[:, 2], 0.05)
        x /= np.linalg.norm(x, axis=1, keepdims=True)
        return (x * 0.5 + 0.5).astype(F32)

    def image(self, values: np.ndarray, fill=None, dilate_steps: int = 16) -> np.ndarray:
        ch = values.shape[1]
        img = np.zeros((self.size, self.size, ch), F32)
        img[self.idx] = values
        return dilate(img, self.mask, dilate_steps)


def save_png(img: np.ndarray, path: str, srgb_from_linear: bool = False) -> None:
    from PIL import Image
    a = np.clip(img, 0, 1)
    if srgb_from_linear:
        a = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(a, 1 / 2.4) - 0.055)
    Image.fromarray((a * 255 + 0.5).astype(np.uint8)).save(path)
