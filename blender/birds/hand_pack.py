"""Shrink a binary glTF without changing what it draws (the hands' own copy of blender/glbpack.py, extended).

Blender writes every vertex attribute as 32-bit floats. Here:
  skin weights and vertex colours  -> normalised unsigned bytes (core glTF);
  normals                           -> normalised signed bytes (KHR_mesh_quantization);
  positions                         -> normalised signed shorts, i.e. metres in -1..1 at 1/32767 m
                                       (KHR_mesh_quantization; every model here is modelled round its own
                                       origin, well inside a metre), only when they fit;
  texture coordinates in 0..1       -> normalised unsigned shorts (KHR_mesh_quantization).
three.js's GLTFLoader reads all of these natively. Animation and inverse bind matrices stay as floats.
"""

from __future__ import annotations

import json
import struct
import sys

import numpy as np

FLOAT, BYTE, UBYTE, SHORT, USHORT, UINT = 5126, 5120, 5121, 5122, 5123, 5125
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
DTYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def read_glb(path: str) -> tuple[dict, bytes]:
    data = open(path, "rb").read()
    assert data[:4] == b"glTF"
    jlen = struct.unpack("<I", data[12:16])[0]
    j = json.loads(data[20:20 + jlen])
    boff = 20 + jlen
    blen = struct.unpack("<I", data[boff:boff + 4])[0]
    return j, data[boff + 8:boff + 8 + blen]


def accessor(j: dict, blob: bytes, ai: int) -> np.ndarray:
    acc = j["accessors"][ai]
    view = j["bufferViews"][acc["bufferView"]]
    n, w, dt = acc["count"], WIDTH[acc["type"]], DTYPE[acc["componentType"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", 0)
    size = np.dtype(dt).itemsize * w
    if stride and stride != size:
        a = np.array([np.frombuffer(blob, dt, w, start + i * stride) for i in range(n)])
    else:
        a = np.frombuffer(blob, dt, n * w, start).reshape(n, w)
    if acc.get("normalized"):
        a = a.astype(np.float32) / float(np.iinfo(dt).max)
    return a


def _weights(w: np.ndarray) -> np.ndarray:
    w = np.clip(w.astype(np.float64), 0, None)
    s = w.sum(axis=1, keepdims=True)
    w = np.where(s > 0, w / np.maximum(s, 1e-12), np.array([[1.0, 0, 0, 0]]))
    x = w * 255.0
    q = np.floor(x).astype(np.int32)
    short = 255 - q.sum(axis=1)
    order = np.argsort(-(x - q), axis=1)
    for k in range(4):
        add = short > k
        q[np.arange(len(q))[add], order[add, k]] += 1
    return q.astype(np.uint8)


def _strip_static(j: dict, blob: bytes) -> None:
    """Drop animation channels that only hold their node's rest value (three.js leaves the node at rest)."""
    nodes = j["nodes"]
    rest = {"translation": [0, 0, 0], "rotation": [0, 0, 0, 1], "scale": [1, 1, 1]}
    for an in j.get("animations", []):
        chans, samplers, remap = [], [], {}
        for ch in an["channels"]:
            path, node = ch["target"]["path"], nodes[ch["target"]["node"]]
            smp = an["samplers"][ch["sampler"]]
            out = accessor(j, blob, smp["output"]).astype(np.float64)
            r = np.array(node.get(path, rest.get(path, [])), np.float64)
            if path in rest and np.abs(out - out[0]).max() < 1e-5 and (
                    np.abs(out[0] - r).max() < 1e-5 or (path == "rotation" and np.abs(out[0] + r).max() < 1e-5)):
                continue
            if ch["sampler"] not in remap:
                remap[ch["sampler"]] = len(samplers)
                samplers.append(smp)
            chans.append({**ch, "sampler": remap[ch["sampler"]]})
        an["channels"], an["samplers"] = chans, samplers


def _strip_unused_uv(j: dict) -> None:
    """Texture coordinates on a primitive whose material samples no texture are dead weight (unless the mesh is
    named Screen: the game draws its own texture there)."""
    mats = j.get("materials", [])
    for m in j.get("meshes", []):
        if m.get("name") == "Screen":
            continue
        for pr in m["primitives"]:
            mat = mats[pr["material"]] if "material" in pr else {}
            pbr = mat.get("pbrMetallicRoughness", {})
            textured = any(k in pbr for k in ("baseColorTexture", "metallicRoughnessTexture")) or any(
                k in mat for k in ("normalTexture", "occlusionTexture", "emissiveTexture"))
            if not textured:
                for k in [k for k in pr["attributes"] if k.startswith("TEXCOORD_")]:
                    del pr["attributes"][k]


def _strip_white_colour(j: dict, blob: bytes) -> None:
    """Vertex colours that are all white change nothing (base colour times one)."""
    for m in j.get("meshes", []):
        for pr in m["primitives"]:
            a = pr["attributes"].get("COLOR_0")
            if a is not None and np.all(accessor(j, blob, a)[:, :3] > 0.999):
                del pr["attributes"]["COLOR_0"]


def _texture_infos(mat: dict) -> list[dict]:
    pbr = mat.get("pbrMetallicRoughness", {})
    out = [pbr[k] for k in ("baseColorTexture", "metallicRoughnessTexture") if k in pbr]
    return out + [mat[k] for k in ("normalTexture", "occlusionTexture", "emissiveTexture") if k in mat]


def _tiling_ranges(j: dict, blob: bytes) -> dict:
    """Texture coordinates that tile (outside 0..1) on a material only they use: one whole-number range per
    material, written into its textures as a KHR_texture_transform, so the coordinates can be stored 0..1.
    Returns accessor -> (lo, hi)."""
    per_mat: dict[int, list[int]] = {}
    for m in j.get("meshes", []):
        for pr in m["primitives"]:
            a = pr["attributes"].get("TEXCOORD_0")
            if a is not None and "material" in pr and j["accessors"][a]["componentType"] == FLOAT:
                per_mat.setdefault(pr["material"], []).append(a)
    users: dict[int, int] = {}
    for m in j.get("meshes", []):
        for pr in m["primitives"]:
            if "material" in pr:
                users[pr["material"]] = users.get(pr["material"], 0) + 1
    out = {}
    for mi, accs in per_mat.items():
        if users[mi] != len(accs):
            continue
        vals = np.concatenate([accessor(j, blob, a) for a in accs])
        if vals.min() >= -1e-6 and vals.max() <= 1 + 1e-6:
            continue
        lo, hi = float(np.floor(vals.min())), float(np.ceil(vals.max()))
        if hi - lo > 64:
            continue
        infos = _texture_infos(j["materials"][mi])
        if not infos or any("extensions" in t for t in infos):
            continue
        for t in infos:
            t["extensions"] = {"KHR_texture_transform": {"offset": [lo, lo], "scale": [hi - lo, hi - lo]}}
        for a in accs:
            out[a] = (lo, hi)
    return out


def _compact(j: dict) -> None:
    """Remove accessors and buffer views that nothing refers to any more, renumbering the rest."""
    used = set()
    for m in j.get("meshes", []):
        for pr in m["primitives"]:
            used |= set(pr["attributes"].values())
            if "indices" in pr:
                used.add(pr["indices"])
            for t in pr.get("targets", []):
                used |= set(t.values())
    for sk in j.get("skins", []):
        if "inverseBindMatrices" in sk:
            used.add(sk["inverseBindMatrices"])
    for an in j.get("animations", []):
        for smp in an["samplers"]:
            used |= {smp["input"], smp["output"]}
    amap = {old: new for new, old in enumerate(sorted(used))}
    j["accessors"] = [j["accessors"][o] for o in sorted(used)]
    for m in j.get("meshes", []):
        for pr in m["primitives"]:
            pr["attributes"] = {k: amap[v] for k, v in pr["attributes"].items()}
            if "indices" in pr:
                pr["indices"] = amap[pr["indices"]]
            if "targets" in pr:
                pr["targets"] = [{k: amap[v] for k, v in t.items()} for t in pr["targets"]]
    for sk in j.get("skins", []):
        if "inverseBindMatrices" in sk:
            sk["inverseBindMatrices"] = amap[sk["inverseBindMatrices"]]
    for an in j.get("animations", []):
        for smp in an["samplers"]:
            smp["input"], smp["output"] = amap[smp["input"]], amap[smp["output"]]
    vused = {a["bufferView"] for a in j["accessors"] if "bufferView" in a}
    vused |= {im["bufferView"] for im in j.get("images", []) if "bufferView" in im}
    vmap = {old: new for new, old in enumerate(sorted(vused))}
    j["_keep_views"] = sorted(vused)
    for a in j["accessors"]:
        if "bufferView" in a:
            a["bufferView"] = vmap[a["bufferView"]]
    for im in j.get("images", []):
        if "bufferView" in im:
            im["bufferView"] = vmap[im["bufferView"]]


def pack(path: str, translate: dict | None = None, strip_static: bool = True) -> tuple[int, int]:
    """Quantize in place. translate: node name -> glTF translation to set after packing (a root exported at the
    origin, so that skinned positions, which Blender writes in world space, fit in -1..1 m)."""
    data = open(path, "rb").read()
    j, blob = read_glb(path)
    if strip_static:
        _strip_static(j, blob)
    _strip_unused_uv(j)
    _strip_white_colour(j, blob)
    old_views = j["bufferViews"]
    _compact(j)
    keep = j.pop("_keep_views")
    j["bufferViews"] = [old_views[v] for v in keep]
    accs, views = j["accessors"], j["bufferViews"]
    tiled = _tiling_ranges(j, blob)
    role: dict[int, str] = {}
    for m in j.get("meshes", []):
        for pr in m["primitives"]:
            for k, a in pr["attributes"].items():
                role[a] = k
    users: dict[int, list[int]] = {}
    for i, a in enumerate(accs):
        if "bufferView" in a:
            users.setdefault(a["bufferView"], []).append(i)

    out = bytearray()
    new_views = []
    quantized = False
    for vi, view in enumerate(views):
        start, length = view.get("byteOffset", 0), view["byteLength"]
        chunk = blob[start:start + length]
        nv = {k: v for k, v in view.items() if k not in ("byteOffset", "byteLength", "byteStride")}
        stride = view.get("byteStride")
        us = users.get(vi, [])
        if len(us) == 1 and accs[us[0]].get("sparse") is None:
            ai = us[0]
            acc = accs[ai]
            r = role.get(ai, "")
            ct = acc["componentType"]
            if ct in (FLOAT, USHORT) and (r.startswith("WEIGHTS_") or r.startswith("COLOR_")):
                a = accessor(j, blob, ai)
                q = _weights(a) if r.startswith("WEIGHTS_") else np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
                if r.startswith("COLOR_") and q.shape[1] == 3:
                    q = np.concatenate([q, np.full((len(q), 1), 255, np.uint8)], axis=1)
                    acc["type"] = "VEC4"
                chunk = q.tobytes()
                stride = None
                acc.update(componentType=UBYTE, normalized=True)
                acc.pop("min", None)
                acc.pop("max", None)
                acc.pop("byteOffset", None)
            elif ct == FLOAT and r == "NORMAL":
                a = accessor(j, blob, ai).astype(np.float64)
                a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-12)
                q = np.zeros((len(a), 4), np.int8)
                q[:, :3] = np.round(a * 127).astype(np.int8)
                chunk = q.tobytes()
                stride = 4
                acc.update(componentType=BYTE, normalized=True)
                acc.pop("min", None)
                acc.pop("max", None)
                acc.pop("byteOffset", None)
                quantized = True
            elif ct == FLOAT and r == "POSITION":
                a = accessor(j, blob, ai).astype(np.float64)
                if np.abs(a).max() < 0.999:
                    q = np.zeros((len(a), 4), np.int16)
                    q[:, :3] = np.round(a * 32767).astype(np.int16)
                    chunk = q.tobytes()
                    stride = 8
                    # min and max hold the stored integers (the spec: `normalized` has no effect on them)
                    acc.update(componentType=SHORT, normalized=True,
                               min=[int(x) for x in q[:, :3].min(0)], max=[int(x) for x in q[:, :3].max(0)])
                    acc.pop("byteOffset", None)
                    quantized = True
            elif ct == FLOAT and r.startswith("TEXCOORD_"):
                a = accessor(j, blob, ai).astype(np.float64)
                if ai in tiled:
                    # tiling coordinates: stored 0..1 over their range, scaled back by KHR_texture_transform
                    lo, hi = tiled[ai]
                    a = (a - lo) / (hi - lo)
                if a.min() >= -1e-6 and a.max() <= 1 + 1e-6:
                    q = np.round(np.clip(a, 0, 1) * 65535).astype(np.uint16)
                    chunk = q.tobytes()
                    stride = 4
                    acc.update(componentType=USHORT, normalized=True)
                    acc.pop("min", None)
                    acc.pop("max", None)
                    acc.pop("byteOffset", None)
                    quantized = True
        while len(out) % 4:
            out.append(0)
        nv["byteOffset"] = len(out)
        nv["byteLength"] = len(chunk)
        if stride:
            nv["byteStride"] = stride
        if nv["byteLength"] == 0:
            nv["byteLength"] = 1
            chunk = b"\0"
        out += chunk
        new_views.append(nv)
    while len(out) % 4:
        out.append(0)
    j["bufferViews"] = new_views
    j["buffers"] = [{"byteLength": len(out)}]
    if tiled:
        for key in ("extensionsUsed",):
            ext = j.setdefault(key, [])
            if "KHR_texture_transform" not in ext:
                ext.append("KHR_texture_transform")
    for n in j["nodes"]:
        if translate and n.get("name") in translate:
            n["translation"] = [float(x) for x in translate[n["name"]]]
    if quantized:
        for key in ("extensionsUsed", "extensionsRequired"):
            ext = j.setdefault(key, [])
            if "KHR_mesh_quantization" not in ext:
                ext.append("KHR_mesh_quantization")
    write_glb(path, j, bytes(out))
    return len(data), 12 + 8 + len(json.dumps(j, separators=(",", ":"))) + 8 + len(out)


def write_glb(path: str, j: dict, out: bytes) -> None:
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    out = out + b"\0" * ((4 - len(out) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(out), 0x004E4942) + out)


if __name__ == "__main__":
    for p in sys.argv[1:]:
        before, after = pack(p)
        print(f"[hand_pack] {p}: {before / 1024:.1f} KB -> {after / 1024:.1f} KB")
