"""Cut the left hand and forearm out of MakeHuman's CC0 base mesh (hm08) for the seed hand (hand_left.py).

    python3 -I blender/birds/third_party/makehuman/extract.py <dir with the downloaded files>

The directory must hold the files listed in README.md (the base mesh, the default skeleton and its weights,
and the shape targets). Writes, next to this script:

  hand_left.obj        the quads of the left hand and forearm (to TRIM cm up the arm), in the hand's frame:
                       centimetres, origin at the wrist joint (the default skeleton's wrist.L head), +y toward
                       the middle finger's knuckle, +z out of the palm, +x toward the little finger
  hand_left_rig.json   the default skeleton's arm and hand joints (head and tail of each bone) in that frame,
                       and its weights on those vertices

The shape targets are applied first, with the weights in TARGETS: an adult hand a little more male than
MakeHuman's neutral base, with slightly fuller fingers held a little closer together.
"""

from __future__ import annotations

import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TARGETS = (
    ("caucasian-male-young.target", 0.7),
    ("caucasian-female-young.target", 0.3),
    ("l-hand-fingers-diameter-incr.target", 0.45),
    ("l-hand-fingers-distance-decr.target", 0.6),
)
TRIM = 15.0   # cm from the wrist joint up the forearm
BONES = ["lowerarm01.L", "lowerarm02.L", "wrist.L", "metacarpal1.L", "metacarpal2.L", "metacarpal3.L",
         "metacarpal4.L"] + [f"finger{f}-{k}.L" for f in range(1, 6) for k in (1, 2, 3)]
HEADER = """# The left hand and forearm of MakeHuman's base mesh hm08, cut out and moved into the seed hand's frame
# (centimetres; origin at the wrist joint; +y toward the middle knuckle, +z out of the palm, +x toward the
# little finger) by extract.py, with the shape targets listed there applied.
#
# The original file's licence statement:
#   This asset was explicitly released as CC0 in september 2020. The license
#   text for CC0 can be found in the root of this repository.
#
#   The copyright holders at the point of the release to CC0 were:
#
#   Copyright (C) 2020 Data Collection AB, https://www.datacollection.se
#   Copyright (C) 2020 Joel Palmius
#   Copyright (C) 2020 Jonas Hauquier
#
# Source: https://github.com/makehumancommunity/makehuman (makehuman/data/3dobjs/base.obj, CC0 1.0)
"""


def load_obj(path: str):
    V, groups, group = [], {}, None
    for line in open(path, encoding="utf-8"):
        if line.startswith("v "):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith("g "):
            group = line.split()[1]
        elif line.startswith("f "):
            groups.setdefault(group, []).append([int(t.split("/")[0]) - 1 for t in line.split()[1:]])
    return np.array(V), groups


def apply_target(V: np.ndarray, path: str, w: float) -> None:
    for line in open(path, encoding="utf-8"):
        if line[:1].isdigit():
            i, dx, dy, dz = line.split()
            V[int(i)] += w * np.array([float(dx), float(dy), float(dz)])


def main(src: str) -> None:
    V, groups = load_obj(os.path.join(src, "base.obj"))
    for name, w in TARGETS:
        apply_target(V, os.path.join(src, name), w)
    sk = json.load(open(os.path.join(src, "default.mhskel"), encoding="utf-8"))
    J = {k: V[v].mean(0) for k, v in sk["joints"].items()}
    w0 = J["wrist.L____head"]
    y = J["finger3-1.L____head"] - w0
    y /= np.linalg.norm(y)
    a = J["finger2-1.L____head"] - J["finger5-1.L____head"]
    z = np.cross(a, y)
    z /= np.linalg.norm(z)
    x = np.cross(y, z)
    # MakeHuman's units are decimetres; flip x and z so +x runs toward the little finger and +z out of the palm
    R = np.stack([-x, y, -z])
    P = (V - w0) @ R.T * 10.0
    quads = np.array(groups["body"])
    keep = (P[:, 1] > -TRIM) & (np.linalg.norm(P - np.array([0.0, 4.0, 0.0]), axis=1) < 30.0)
    qk = quads[keep[quads].all(1)]
    # the left arm only: the piece that holds the middle fingertip
    parent = {int(u): int(u) for u in np.unique(qk)}

    def find(u: int) -> int:
        while parent[u] != u:
            parent[u] = parent[parent[u]]
            u = parent[u]
        return u
    for q in qk:
        r0 = find(int(q[0]))
        for k in q[1:]:
            r = find(int(k))
            if r != r0:
                parent[r] = r0
    used = np.unique(qk)
    root = find(int(used[np.argmax(P[used, 1])]))
    qk = np.array([q for q in qk if find(int(q[0])) == root])
    used = np.unique(qk)
    rm = -np.ones(len(V), np.int64)
    rm[used] = np.arange(len(used))
    with open(os.path.join(HERE, "hand_left.obj"), "w", encoding="utf-8") as f:
        f.write(HEADER)
        for p in P[used]:
            f.write(f"v {p[0]:.4f} {p[1]:.4f} {p[2]:.4f}\n")
        for q in rm[qk]:
            f.write("f " + " ".join(str(int(i) + 1) for i in q) + "\n")
    ww = json.load(open(os.path.join(src, "default_weights.mhw"), encoding="utf-8"))["weights"]
    weights = {}
    for b in BONES:
        pairs = [(int(rm[i]), round(float(w), 4)) for i, w in ww.get(b, []) if i < len(rm) and rm[i] >= 0]
        if pairs:
            weights[b] = sorted(pairs)
    joints = {}
    for b in BONES:
        joints[b] = {"head": [round(float(c), 4) for c in P[sk["joints"][sk["bones"][b]["head"]]].mean(0)],
                     "tail": [round(float(c), 4) for c in P[sk["joints"][sk["bones"][b]["tail"]]].mean(0)],
                     "parent": sk["bones"][b]["parent"]}
    rig = {
        "about": "MakeHuman's default skeleton (rigs/default.mhskel) and its weights (rigs/default_weights.mhw), "
                 "CC0 1.0, restricted to the vertices of hand_left.obj (0-based indices) in its frame.",
        "license": "CC0 1.0 Universal",
        "source": "https://github.com/makehumancommunity/makehuman (makehuman/data/rigs)",
        "targets": [[n, w] for n, w in TARGETS],
        "joints": joints,
        "weights": weights,
    }
    with open(os.path.join(HERE, "hand_left_rig.json"), "w", encoding="utf-8") as f:
        json.dump(rig, f, separators=(",", ":"))
    print(f"{len(used)} vertices, {len(qk)} quads")


if __name__ == "__main__":
    main(sys.argv[1])
