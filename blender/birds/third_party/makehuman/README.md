# MakeHuman hands (CC0)

Both of the player's hands start from MakeHuman's base mesh: the seed hand (`public/birds/models/hand-left.glb`,
built by `blender/birds/hand_left.py`) from its left hand and forearm, and the hand that holds the phone
(`HandRight` in `public/birds/models/phone.glb`, built by `blender/birds/phone_hand.py`) from its right hand and
forearm. Everything taken from MakeHuman is CC0 1.0 Universal, so it is cleared for commercial use with no
attribution required, for both hands; the copyright lines are kept here anyway.

## Licence

MakeHuman's licence (`LICENSE.md`, section C, "The license for the bundled assets"): the base mesh and
proxies, targets and modifiers, textures, clothes, poses and expressions "have been released under CC0 1.0
Universal". The skeleton files carry `"license": "CC0"` in their headers. Each target file's header reads:

> This asset was explicitly released as CC0 in september 2020. The license text for CC0 can be found in the
> root of this repository.

Copyright holders at the release to CC0: Data Collection AB (https://www.datacollection.se), Joel Palmius,
Jonas Hauquier (original copyright 2014 Manuel Bastioni, transferred to the team in 2016).

CC0 1.0 legal code: https://creativecommons.org/publicdomain/zero/1.0/legalcode

Only geometry, skeleton joints and weights are used. MakeHuman's program code (AGPL) is not used; the cut-out
and everything after it is our own code.

## Sources

Repository: https://github.com/makehumancommunity/makehuman (branch `master`), downloaded from
`https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data/...`:

| File | Path under `makehuman/data/` | Used for |
| --- | --- | --- |
| `base.obj` | `3dobjs/base.obj` | the base mesh hm08 (quads) |
| `default.mhskel` | `rigs/default.mhskel` | the arm and hand joints |
| `default_weights.mhw` | `rigs/default_weights.mhw` | the skin weights on those joints |
| `caucasian-male-young.target` | `targets/macrodetails/caucasian-male-young.target` | shape, weight 0.7 |
| `caucasian-female-young.target` | `targets/macrodetails/caucasian-female-young.target` | shape, weight 0.3 |
| `l-hand-fingers-diameter-incr.target` | `targets/armslegs/l-hand-fingers-diameter-incr.target` | fuller fingers, weight 0.45 |
| `l-hand-fingers-distance-decr.target` | `targets/armslegs/l-hand-fingers-distance-decr.target` | fingers closer together, weight 0.6 |
| `r-hand-fingers-diameter-incr.target` | `targets/armslegs/r-hand-fingers-diameter-incr.target` | the right hand's fuller fingers, weight 0.45 |
| `r-hand-fingers-distance-decr.target` | `targets/armslegs/r-hand-fingers-distance-decr.target` | the right hand's fingers closer together, weight 0.6 |

The left hand uses the first seven files, the right hand the first five and the last two. The `r-` targets carry
the same CC0 statement in their headers as the `l-` ones.

Downloaded 2026-12-09. The originals are not kept in the repo; only the cut-out is.

## Files here

- `extract.py` cuts a hand and forearm (15 cm up the arm from the wrist joint) out of the base mesh with the
  targets above applied, and moves it into the hand's frame (centimetres, origin at the wrist joint, +y toward
  the middle knuckle, +z out of the palm, +x toward the little finger). For the right hand (`--side=R`) that
  frame is a mirror image, so the code that shapes and poses the left hand poses the right one unchanged;
  `phone_hand.py` mirrors it back.
- `hand_left.obj`, `hand_right.obj` the cut-out quads (each with the licence statement in its header).
- `hand_left_rig.json`, `hand_right_rig.json` the skeleton's arm and hand joints in that frame, and their weights
  on those vertices.

To redo the cut-outs, put the nine files above in one directory and run

```
python3 -I blender/birds/third_party/makehuman/extract.py <that directory>            # hand_left.*
python3 -I blender/birds/third_party/makehuman/extract.py <that directory> --side=R   # hand_right.*
```

then rebuild the hands: `python3 blender/birds/build_hands.py --only=hand` (the seed hand) and
`python3 blender/birds/build_hands.py --only=phone` (the phone and the hand that holds it).

What happens after the cut-out (scaling to an 18.7 cm hand, the offering pose, the fist, the phone grip, the
baked creases, nails and skin, the decimation and the sleeves) is in `blender/birds/hand_mh.py`,
`hand_mh_skin.py`, `hand_left.py` and `phone_hand.py`; none of it changes the licence.
