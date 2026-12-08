"""Build the first-person props of the Birds universe in Blender (bpy, headless):

    public/birds/models/hand-left.glb   the left hand, palm up, rigged, clip `close`  (hand_left.py)
    public/birds/models/phone.glb       the right hand holding the phone               (phone_hand.py)
    public/birds/models/seeds.glb       five seed piles                                (seeds_piles.py)

    python3 blender/birds/build_hands.py                  # all three
    python3 blender/birds/build_hands.py --only=hand,phone,seeds
    python3 blender/birds/build_hands.py --review         # also render review images (hand_review_scenes.py)

Every build is seeded, so a rebuild gives the same file. Run heavy work with `nice -n 10`.
"""

from __future__ import annotations

import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # keep __pycache__ out of the repo
sys.path.insert(0, HERE)

import bpy  # noqa: E402,F401  (bpy before bmesh, numpy-heavy modules below)

REPO = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(REPO, "public", "birds", "models")


def main(argv: list[str]) -> None:
    only = {"hand", "phone", "seeds"}
    review = False
    quick = False
    for a in argv:
        if a.startswith("--only="):
            only = {s.strip() for s in a.split("=", 1)[1].split(",") if s.strip()}
        elif a == "--review":
            review = True
        elif a == "--quick":
            quick = True
    os.makedirs(OUT, exist_ok=True)
    if "hand" in only:
        import hand_left
        t = time.time()
        r = hand_left.build(os.path.join(OUT, "hand-left.glb"), quick=quick)
        print(f"hand-left.glb {r} in {time.time() - t:.0f}s", flush=True)
    if "phone" in only:
        import phone_hand
        t = time.time()
        r = phone_hand.build(os.path.join(OUT, "phone.glb"), quick=quick)
        print(f"phone.glb {r} in {time.time() - t:.0f}s", flush=True)
    if "seeds" in only:
        import seeds_piles
        t = time.time()
        r = seeds_piles.build(os.path.join(OUT, "seeds.glb"))
        print(f"seeds.glb {r} in {time.time() - t:.0f}s", flush=True)
    if review:
        import hand_review_scenes
        hand_review_scenes.main(OUT)


if __name__ == "__main__":
    main(sys.argv[1:])
