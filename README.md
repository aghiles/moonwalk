# Moon gravity walk cycle

Interactive comparison of a keyed human walk on Earth and the same keys transposed to lower gravity.
Earth keys play on top; the transposed keys play on a lunar surface below. Gravity runs from Moon to
Earth, effort from Moon-born (muscles scaled to local gravity) to Earth-born (Earth push-off).

## Run

Any static server from this folder, for example:

    python3 -m http.server 8123

then open http://localhost:8123. Three.js loads from jsDelivr.

## Layout

- `js/transpose.js` the gravity transposition, one pure function over the keys
- `js/keys.js`, `js/interp.js` key model and cyclic Hermite sampling
- `js/character.js` rig loading, pose application, key ghosts
- `js/stage-earth.js`, `js/stage-moon.js` the two scenes
- `js/timeline.js` hip-height curves and key diamonds
- `data/walk_keys.json` 16 sparse keys extracted from the source walk
- `assets/soldier_glb.json` the rig, base64 glTF (the hosting target serves no .glb)

## Method

r = g / 9.81. Froude-number similarity keeps stride and hip arc while time stretches by 1/sqrt(r).
Effort e scales take-off velocity by r^((1-e)/2), giving cycle time x(1/r)^((1+e)/2), hip arc and
stride x(1/r)^e, speed x r^((1-e)/2). Limb rotations are untouched; only key times, root height and
torso lean change. Feet are not re-planted.

## Re-extracting keys

    cd tools && npm install
    node extract.mjs path/to/rig.glb ../data/walk_keys.json 5 0.015

Expects a Mixamo skeleton with a clip whose name contains "walk". Arguments: body tolerance in
degrees, root tolerance in metres.

## Assets

- Rig and walk: Soldier.glb from the three.js examples
- Regolith: ambientCG Ground080, CC0
- Earth textures: three.js planet textures
