"""Repack a bird GLB that Blender exported, smaller and with only what the game uses.

- Normals as signed bytes and texture coordinates as unsigned shorts
  (KHR_mesh_quantization, which three.js reads); skin weights and joints as bytes;
  indices as shorts.
- The atlas re-encoded as WebP from the painted pixels (EXT_texture_webp), at the
  best quality that keeps the file in budget.
- Each clip keeps only the channels of the bones it moves (so clips can be layered:
  grip on the toes while flap beats the wings).
- The root node carries extras: lengthCm (beak tip to tail tip along the midline)
  and flapSeconds.
"""

from __future__ import annotations

import io
import json
import struct

import numpy as np
from PIL import Image

FLOAT, BYTE, UBYTE, SHORT, USHORT, UINT = 5126, 5120, 5121, 5122, 5123, 5125
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
DTYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
ARRAY, ELEMENT = 34962, 34963
BUDGET = 300 * 1024


def _read(acc: dict, views: list, blob: bytes) -> np.ndarray:
    n, w, dt = acc["count"], WIDTH[acc["type"]], DTYPE[acc["componentType"]]
    view = views[acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    size = np.dtype(dt).itemsize * w
    stride = view.get("byteStride", 0) or size
    if stride != size:
        raw = np.frombuffer(blob, np.uint8, stride * (n - 1) + size, start)
        rows = np.lib.stride_tricks.as_strided(raw, (n, size), (stride, 1)).copy()
        a = rows.view(dt).reshape(n, w)
    else:
        a = np.frombuffer(blob, dt, n * w, start).reshape(n, w).copy()
    if acc.get("normalized"):
        a = a.astype(np.float32) / float(np.iinfo(dt).max)
    return a


def webp(rgb8: np.ndarray, quality: int) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb8).save(buf, "WEBP", quality=quality, method=6)
    return buf.getvalue()


def pack(src: str, dst: str, atlas: np.ndarray, clip_bones: dict, asm=None) -> dict:
    data = open(src, "rb").read()
    jlen = struct.unpack("<I", data[12:16])[0]
    j = json.loads(data[20:20 + jlen])
    boff = 20 + jlen
    blen = struct.unpack("<I", data[boff:boff + 4])[0]
    blob = data[boff + 8:boff + 8 + blen]
    accs, views = j["accessors"], j["bufferViews"]
    nodes = j["nodes"]
    dec = {i: _read(a, views, blob) for i, a in enumerate(accs) if "bufferView" in a}

    # prune animation channels to the bones each clip keys
    for an in j.get("animations", []):
        keep = set(clip_bones.get(an["name"], []))
        chans, samplers, remap = [], [], {}
        for ch in an["channels"]:
            nm = nodes[ch["target"]["node"]].get("name")
            if nm not in keep or ch["target"]["path"] == "scale":
                continue
            si = ch["sampler"]
            if si not in remap:
                remap[si] = len(samplers)
                smp = dict(an["samplers"][si])
                if smp.get("interpolation") == "CUBICSPLINE":
                    # keep the values, drop the tangents: (in, value, out) triplets
                    o = dec[smp["output"]]
                    dec[smp["output"]] = o.reshape(-1, 3, o.shape[1])[:, 1, :].copy()
                    accs[smp["output"]]["count"] = len(dec[smp["output"]])
                smp["interpolation"] = "STEP" if smp.get("interpolation") == "STEP" else "LINEAR"
                samplers.append(smp)
            chans.append({"sampler": remap[si], "target": ch["target"]})
        an["channels"], an["samplers"] = chans, samplers

    # which accessors are used, and how
    used: dict[int, str] = {}
    for m in j.get("meshes", []):
        for p in m["primitives"]:
            for k, a in p["attributes"].items():
                used[a] = k
            if "indices" in p:
                used[p["indices"]] = "INDICES"
    for s in j.get("skins", []):
        if "inverseBindMatrices" in s:
            used[s["inverseBindMatrices"]] = "IBM"
    for an in j.get("animations", []):
        for smp in an["samplers"]:
            used[smp["input"]] = "ANIM_IN"
            used[smp["output"]] = "ANIM_OUT"
    order = sorted(used)
    new_index = {a: i for i, a in enumerate(order)}
    out = bytearray()
    new_views, new_accs = [], []

    def put(chunk: bytes, target=None, stride=None) -> int:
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

    quantized = False
    for ai in order:
        acc = dict(accs[ai])
        role = used[ai]
        a = dec[ai]
        acc.pop("byteOffset", None)
        acc.pop("normalized", None)
        if role == "NORMAL":
            f = a.astype(np.float64)
            f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-12)
            q = np.zeros((len(f), 4), np.int8)
            q[:, :3] = np.round(f * 127).astype(np.int8)
            acc.update(componentType=BYTE, normalized=True)
            acc.pop("min", None)
            acc.pop("max", None)
            acc["bufferView"] = put(q.tobytes(), ARRAY, 4)
            quantized = True
        elif role.startswith("TEXCOORD"):
            q = np.round(np.clip(a, 0, 1) * 65535).astype(np.uint16)
            acc.update(componentType=USHORT, normalized=True)
            acc.pop("min", None)
            acc.pop("max", None)
            acc["bufferView"] = put(q.tobytes(), ARRAY, 4)
            quantized = True
        elif role.startswith("WEIGHTS"):
            w = np.clip(a.astype(np.float64), 0, None)
            s = w.sum(1, keepdims=True)
            w = np.where(s > 0, w / np.maximum(s, 1e-12), np.array([[1.0, 0, 0, 0]]))
            x = w * 255
            q = np.floor(x).astype(np.int32)
            short = 255 - q.sum(1)
            od = np.argsort(-(x - q), axis=1)
            for kk in range(4):
                add = short > kk
                q[np.arange(len(q))[add], od[add, kk]] += 1
            acc.update(componentType=UBYTE, normalized=True)
            acc.pop("min", None)
            acc.pop("max", None)
            acc["bufferView"] = put(q.astype(np.uint8).tobytes(), ARRAY, 4)
        elif role.startswith("JOINTS"):
            q = a.astype(np.uint8) if a.max() < 256 else a.astype(np.uint16)
            acc.update(componentType=UBYTE if q.dtype == np.uint8 else USHORT)
            acc.pop("min", None)
            acc.pop("max", None)
            acc["bufferView"] = put(q.tobytes(), ARRAY, 4 if q.dtype == np.uint8 else 8)
        elif role == "INDICES":
            q = a.ravel().astype(np.uint16 if a.max() < 65535 else np.uint32)
            acc.update(componentType=USHORT if q.dtype == np.uint16 else UINT)
            acc["bufferView"] = put(q.tobytes(), ELEMENT)
        elif role == "POSITION":
            acc["bufferView"] = put(a.astype(np.float32).tobytes(), ARRAY, 12)
        else:
            acc["bufferView"] = put(a.astype(DTYPE[acc["componentType"]]).tobytes())
        new_accs.append(acc)

    for m in j.get("meshes", []):
        for p in m["primitives"]:
            p["attributes"] = {k: new_index[a] for k, a in p["attributes"].items()}
            if "indices" in p:
                p["indices"] = new_index[p["indices"]]
    for s in j.get("skins", []):
        if "inverseBindMatrices" in s:
            s["inverseBindMatrices"] = new_index[s["inverseBindMatrices"]]
    for an in j.get("animations", []):
        for smp in an["samplers"]:
            smp["input"] = new_index[smp["input"]]
            smp["output"] = new_index[smp["output"]]

    # the atlas, re-encoded at the best quality that fits
    head = bytes(out)
    images = j.get("images", [])
    quality = 90
    while True:
        img_bytes = webp(atlas, quality)
        if len(head) + len(img_bytes) + 60_000 < BUDGET or quality <= 60:
            break
        quality -= 4
    for im in images:
        im.pop("uri", None)
        im["mimeType"] = "image/webp"
        im["bufferView"] = put(img_bytes)
        im["name"] = "bird_atlas"
    for t in j.get("textures", []):
        src = t.pop("source", None)
        ext = t.setdefault("extensions", {}).setdefault("EXT_texture_webp", {})
        if src is not None:
            ext["source"] = src
    for key in ("extensionsUsed", "extensionsRequired"):
        ext = j.setdefault(key, [])
        for e in (["KHR_mesh_quantization"] if quantized else []) + ["EXT_texture_webp"]:
            if e not in ext:
                ext.append(e)
    while len(out) % 4:
        out.append(0)
    j["accessors"] = new_accs
    j["bufferViews"] = new_views
    j["buffers"] = [{"byteLength": len(out)}]
    j["asset"] = {"version": "2.0", "generator": "gods-computer blender/birds"}
    for nd in nodes:
        nd.pop("extras", None)
    root = next(i for i, nd in enumerate(nodes) if nd.get("name") == "bird")
    if asm is not None:
        import bird_rig
        nodes[root]["extras"] = {"species": asm.sp.id, "lengthCm": asm.sp.shape.length,
                                 "flapSeconds": bird_rig.FLAP_SECONDS}
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(dst, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(out), 0x004E4942) + bytes(out))
    return {"bytes": total, "webp_quality": quality, "webp_bytes": len(img_bytes)}
