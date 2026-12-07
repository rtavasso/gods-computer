"""Shrink a binary glTF from Blender without changing what it draws.

- Positions become normalised 16-bit integers (KHR_mesh_quantization, which
  three.js reads natively). Each mesh moves into a child node whose
  translation and uniform scale undo the quantization, so normals stay true.
- Normals become normalised bytes; texture coordinates that stay inside 0..1
  become normalised unsigned shorts. A material whose coordinates tile past
  0..1 (bark, boards, lawn) gets plain 16-bit integers in 1/K steps for all
  its primitives, and a KHR_texture_transform scale of 1/K on its textures
  (three.js and Blender read both).
- Every image is re-encoded as WebP from the source array registered in
  yard_lib.TEXTURES, at the quality given there.
- Nodes named in `keep` (Blender's .001 suffixes dropped, so several can
  share a name, like the sponsor props' Label meshes) keep their mesh on the
  node itself with float positions, so the game can reach its material.

The whole binary chunk is rewritten from the decoded accessors, so nothing
unused is carried along.
"""

from __future__ import annotations

import io
import json
import re
import struct

import numpy as np
from PIL import Image

FLOAT, BYTE, UBYTE, SHORT, USHORT, UINT = 5126, 5120, 5121, 5122, 5123, 5125
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
DTYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
ARRAY, ELEMENT = 34962, 34963


def _read(acc: dict, views: list, blob: bytes) -> np.ndarray:
    view = views[acc["bufferView"]]
    n, w, dt = acc["count"], WIDTH[acc["type"]], DTYPE[acc["componentType"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", 0)
    size = np.dtype(dt).itemsize * w
    if stride and stride != size:
        raw = np.frombuffer(blob, np.uint8, stride * (n - 1) + size, start)
        rows = np.lib.stride_tricks.as_strided(raw, (n, size), (stride, 1))
        return np.frombuffer(rows.copy().tobytes(), dt).reshape(n, w)
    return np.frombuffer(blob, dt, n * w, start).reshape(n, w).copy()


def webp_bytes(arr: np.ndarray, quality: int) -> bytes:
    mode = "RGBA" if arr.shape[2] == 4 else "RGB"
    im = Image.fromarray(np.ascontiguousarray(arr), mode)
    buf = io.BytesIO()
    if quality >= 100:
        im.save(buf, "WEBP", lossless=True, quality=100, method=6, exact=False)
    else:
        im.save(buf, "WEBP", quality=quality, method=6, alpha_quality=90)
    return buf.getvalue()


def pack(path: str, textures: dict | None = None, keep: tuple[str, ...] = ()) -> tuple[int, int]:
    textures = textures or {}
    data = open(path, "rb").read()
    assert data[:4] == b"glTF"
    jlen = struct.unpack("<I", data[12:16])[0]
    j = json.loads(data[20:20 + jlen])
    boff = 20 + jlen
    blen = struct.unpack("<I", data[boff:boff + 4])[0]
    blob = data[boff + 8:boff + 8 + blen]
    accs, views = j["accessors"], j["bufferViews"]

    out = bytearray()
    new_views: list[dict] = []

    def put(chunk: bytes, target: int | None = None, stride: int | None = None) -> int:
        while len(out) % 4:
            out.append(0)
        v = {"buffer": 0, "byteOffset": len(out), "byteLength": len(chunk)}
        if target:
            v["target"] = target
        if stride:
            v["byteStride"] = stride
        out.extend(chunk)
        new_views.append(v)
        return len(new_views) - 1

    decoded = {i: _read(a, views, blob) for i, a in enumerate(accs) if "bufferView" in a}
    # nodes kept whole: their names lose Blender's duplicate suffix, their meshes stay float
    kept_nodes: set[int] = set()
    kept_meshes: set[int] = set()
    for ni, nd in enumerate(j["nodes"]):
        base = re.sub(r"\.\d{3}$", "", nd.get("name", ""))
        if base in keep:
            nd["name"] = base
            kept_nodes.add(ni)
            if "mesh" in nd:
                kept_meshes.add(nd["mesh"])
                j["meshes"][nd["mesh"]]["name"] = base
    # materials whose texture coordinates tile: one integer scale K each
    amax: dict[int, float] = {}
    tiles: set[int] = set()
    for mesh in j.get("meshes", []):
        for p in mesh["primitives"]:
            ai = p["attributes"].get("TEXCOORD_0")
            if ai is None or "material" not in p:
                continue
            a = decoded[ai]
            mi = p["material"]
            amax[mi] = max(amax.get(mi, 0.0), float(np.abs(a).max()))
            if a.min() < 0.0 or a.max() > 1.0:
                tiles.add(mi)
    tiled: dict[int, int] = {}
    for mi in tiles:
        k = 4096
        while k > 1 and amax[mi] * k > 32767:
            k //= 2
        tiled[mi] = k
    done: set[int] = set()
    quant: dict[int, tuple[np.ndarray, float]] = {}  # mesh index -> (centre, half extent)

    # per mesh, one position quantization shared by its primitives
    for mi, mesh in enumerate(j.get("meshes", [])):
        ps = [decoded[p["attributes"]["POSITION"]] for p in mesh["primitives"]]
        allp = np.concatenate(ps).astype(np.float64)
        lo, hi = allp.min(0), allp.max(0)
        c = (lo + hi) / 2
        e = float(max((hi - lo).max() / 2, 1e-6))
        quant[mi] = (c, e)
        for p in mesh["primitives"]:
            for key, ai in p["attributes"].items():
                if ai in done:
                    continue
                done.add(ai)
                acc = accs[ai]
                a = decoded[ai].astype(np.float64)
                if key == "POSITION" and mi in kept_meshes:
                    f32 = decoded[ai].astype(np.float32)
                    acc["bufferView"] = put(f32.tobytes(), ARRAY, 12)
                    acc.update(componentType=FLOAT, min=f32.min(0).tolist(), max=f32.max(0).tolist())
                    acc.pop("normalized", None)
                elif key == "POSITION":
                    q = np.round((a - c) / e * 32767).clip(-32767, 32767).astype(np.int16)
                    pad = np.zeros((len(q), 4), np.int16)
                    pad[:, :3] = q
                    acc["bufferView"] = put(pad.tobytes(), ARRAY, 8)
                    acc.update(componentType=SHORT, normalized=True, min=q.min(0).tolist(), max=q.max(0).tolist())
                elif key == "NORMAL":
                    a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-12)
                    q = np.zeros((len(a), 4), np.int8)
                    q[:, :3] = np.round(a * 127).astype(np.int8)
                    acc["bufferView"] = put(q.tobytes(), ARRAY, 4)
                    acc.update(componentType=BYTE, normalized=True)
                    acc.pop("min", None)
                    acc.pop("max", None)
                elif key == "TEXCOORD_0" and p.get("material") in tiled:
                    k = tiled[p["material"]]
                    q = np.zeros((len(a), 2), np.int16)
                    q[:] = np.round(a * k).clip(-32767, 32767).astype(np.int16)
                    acc["bufferView"] = put(q.tobytes(), ARRAY, 4)
                    acc["componentType"] = SHORT
                    acc.pop("normalized", None)
                    acc.pop("min", None)
                    acc.pop("max", None)
                elif key.startswith("TEXCOORD") and a.min() >= 0.0 and a.max() <= 1.0:
                    q = np.round(a * 65535).astype(np.uint16)
                    acc["bufferView"] = put(q.tobytes(), ARRAY, 4)
                    acc.update(componentType=USHORT, normalized=True)
                    acc.pop("min", None)
                    acc.pop("max", None)
                else:
                    acc["bufferView"] = put(decoded[ai].tobytes(), ARRAY, decoded[ai].dtype.itemsize * decoded[ai].shape[1])
                acc.pop("byteOffset", None)
            if "indices" in p and p["indices"] not in done:
                ai = p["indices"]
                done.add(ai)
                acc = accs[ai]
                idx = decoded[ai].ravel().astype(np.uint32)
                if idx.max() < 65535:
                    acc["componentType"] = USHORT
                    chunk = idx.astype(np.uint16).tobytes()
                else:
                    acc["componentType"] = UINT
                    chunk = idx.tobytes()
                acc["bufferView"] = put(chunk, ELEMENT)
                acc.pop("byteOffset", None)
    # anything else (none expected without animation)
    for ai, acc in enumerate(accs):
        if "bufferView" in acc and ai not in done:
            d = decoded[ai]
            acc["bufferView"] = put(d.tobytes())
            acc.pop("byteOffset", None)

    # the tiled materials' textures undo the integer scale
    for mi, k in tiled.items():
        mat = j["materials"][mi]
        infos = [mat.get("pbrMetallicRoughness", {}).get("baseColorTexture"),
                 mat.get("pbrMetallicRoughness", {}).get("metallicRoughnessTexture"),
                 mat.get("normalTexture"), mat.get("occlusionTexture"), mat.get("emissiveTexture")]
        for info in infos:
            if not info or info.get("texCoord", 0) != 0:
                continue
            tt = info.setdefault("extensions", {}).setdefault("KHR_texture_transform", {})
            sc = tt.get("scale", [1.0, 1.0])
            tt["scale"] = [sc[0] / k, sc[1] / k]
    if tiled:
        for key in ("extensionsUsed", "extensionsRequired"):
            ext = j.setdefault(key, [])
            if "KHR_texture_transform" not in ext:
                ext.append("KHR_texture_transform")

    # images: re-encode from the source arrays
    for im in j.get("images", []):
        name = im.get("name", "")
        if name in textures:
            arr, q = textures[name]
            chunk = webp_bytes(arr, q)
        else:
            v = views[im["bufferView"]]
            chunk = blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
        im["bufferView"] = put(chunk)
        im["mimeType"] = "image/webp"

    # nodes: move each mesh into a child that dequantizes it
    nodes = j["nodes"]
    for ni in range(len(nodes)):
        nd = nodes[ni]
        if "mesh" not in nd or ni in kept_nodes:
            continue
        c, e = quant[nd["mesh"]]
        child = {"name": nd.get("name", "mesh") + "_q", "mesh": nd.pop("mesh"),
                 "translation": [float(x) for x in c], "scale": [e, e, e]}
        nodes.append(child)
        nd.setdefault("children", []).append(len(nodes) - 1)

    while len(out) % 4:
        out.append(0)
    j["bufferViews"] = new_views
    j["buffers"] = [{"byteLength": len(out)}]
    for key in ("extensionsUsed", "extensionsRequired"):
        ext = j.setdefault(key, [])
        if "KHR_mesh_quantization" not in ext:
            ext.append("KHR_mesh_quantization")
    j.get("asset", {}).pop("generator", None)
    j["asset"] = {"version": "2.0", "generator": "gods-computer blender/birds (yard)"}
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(out), 0x004E4942) + bytes(out))
    return len(data), total


def stats(path: str) -> dict:
    """Bytes of geometry and of each image, and the triangle count."""
    data = open(path, "rb").read()
    jlen = struct.unpack("<I", data[12:16])[0]
    j = json.loads(data[20:20 + jlen])
    img = {im.get("name", "?"): j["bufferViews"][im["bufferView"]]["byteLength"] for im in j.get("images", [])}
    tris = 0
    for m in j.get("meshes", []):
        for p in m["primitives"]:
            tris += j["accessors"][p["indices"]]["count"] // 3
    return {"bytes": len(data), "json": jlen, "images": img, "tris": tris,
            "geometry": len(data) - jlen - sum(img.values())}
