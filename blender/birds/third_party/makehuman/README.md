# MakeHuman hand (CC0)

The seed hand (`public/birds/models/hand-left.glb`, built by `blender/birds/hand_left.py`) starts from the left
hand and forearm of MakeHuman's base mesh. Everything taken from MakeHuman is CC0 1.0 Universal, so it is
cleared for commercial use with no attribution required; the copyright lines are kept here anyway.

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

Downloaded 2026-12-09. The originals are not kept in the repo; only the cut-out is.

## Files here

- `extract.py` cuts the left hand and forearm (15 cm up the arm from the wrist joint) out of the base mesh with
  the targets above applied, and moves it into the seed hand's frame (centimetres, origin at the wrist joint,
  +y toward the middle knuckle, +z out of the palm, +x toward the little finger).
- `hand_left.obj` the cut-out quads (with the licence statement in its header).
- `hand_left_rig.json` the skeleton's arm and hand joints in that frame, and their weights on those vertices.

To redo the cut-out, put the seven files above in one directory and run

```
python3 -I blender/birds/third_party/makehuman/extract.py <that directory>
```

then rebuild the hand: `python3 blender/birds/build_hands.py --only=hand`.

What happens after the cut-out (scaling to an 18.7 cm hand, the offering pose, the fist, the baked creases,
nails and skin, the decimation and the sleeve) is in `blender/birds/hand_mh.py`, `hand_mh_skin.py` and
`hand_left.py`; none of it changes the licence.
