"""Shrink a binary glTF without changing what it draws.

Blender writes every vertex attribute as 32-bit floats. Three of them don't need it:
skin weights and vertex colours become normalised unsigned bytes (core glTF), and
normals become normalised signed bytes (KHR_mesh_quantization, which three.js reads).
That takes a skinned, vertex-coloured mesh from about 64 to about 28 bytes a vertex.
"""

from __future__ import annotations

import json
import struct
import sys

import numpy as np

FLOAT, BYTE, UBYTE, USHORT = 5126, 5120, 5121, 5123
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
DTYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def _read(acc: dict, view: dict, blob: bytes) -> np.ndarray:
    n, w, dt = acc["count"], WIDTH[acc["type"]], DTYPE[acc["componentType"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", 0)
    size = np.dtype(dt).itemsize * w
    if stride and stride != size:
        rows = [np.frombuffer(blob, dt, w, start + i * stride) for i in range(n)]
        return np.array(rows)
    a = np.frombuffer(blob, dt, n * w, start).reshape(n, w)
    if acc.get("normalized"):
        a = a.astype(np.float32) / float(np.iinfo(dt).max)
    return a


def _weights(w: np.ndarray) -> np.ndarray:
    """Weights to bytes that still sum to exactly 255 (the largest remainders take the slack)."""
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


def pack(path: str) -> tuple[int, int]:
    data = open(path, "rb").read()
    assert data[:4] == b"glTF"
    jlen = struct.unpack("<I", data[12:16])[0]
    j = json.loads(data[20:20 + jlen])
    boff = 20 + jlen
    blen = struct.unpack("<I", data[boff:boff + 4])[0]
    blob = data[boff + 8:boff + 8 + blen]
    accs, views = j["accessors"], j["bufferViews"]

    # what each accessor is used for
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
            if acc["componentType"] in (FLOAT, USHORT) and (r.startswith("WEIGHTS_") or r.startswith("COLOR_")):
                a = _read(acc, view, blob)
                if r.startswith("WEIGHTS_"):
                    q = _weights(a)
                else:
                    q = np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
                chunk = q.tobytes()
                stride = None
                acc.update(componentType=UBYTE, normalized=True)
                acc.pop("min", None)
                acc.pop("max", None)
                acc.pop("byteOffset", None)
            elif acc["componentType"] == FLOAT and r == "NORMAL":
                a = _read(acc, view, blob).astype(np.float64)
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
    if quantized:
        for key in ("extensionsUsed", "extensionsRequired"):
            ext = j.setdefault(key, [])
            if "KHR_mesh_quantization" not in ext:
                ext.append("KHR_mesh_quantization")
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(out), 0x004E4942) + bytes(out))
    return len(data), total


if __name__ == "__main__":
    for p in sys.argv[1:]:
        before, after = pack(p)
        print(f"[glbpack] {p}: {before / 1024:.1f} KB -> {after / 1024:.1f} KB")
