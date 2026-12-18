// Gravity transposition of a walk cycle's keys. Pure: returns a new keyset, O(keys * components).
//
// ratio = g / g_earth. Between two hip lows the hip arc is a parabola with effective gravity 8h/T^2.
// Scaling that gravity by ratio and the take-off velocity by ratio^(pushOff/2) gives:
//   time      x (1/ratio)^(1 - pushOff/2)
//   hip arc   x (1/ratio)^(1 - pushOff)
//   speed     x ratio^(pushOff/2)
// pushOff = 1 is dynamic similarity (constant Froude number): same stride and bob, slower.
// pushOff = 0 keeps Earth take-off velocities: the Apollo lope.
// Limb rotations are untouched. Only key times, root height and an optional forward lean of the
// torso change. The lean goes on the spine, not the pelvis, so the legs and feet stay as keyed.

export const GRAVITY = { earth: 9.81, mars: 3.71, moon: 1.62 };

const multiply = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const conjugate = (q) => [-q[0], -q[1], -q[2], q[3]];

export function transposeKeys(earth, { gravity, pushOff, lean }) {
  const ratio = gravity / GRAVITY.earth;
  const inverse = 1 / ratio;
  const timeScale = Math.pow(inverse, 1 - pushOff / 2);
  const hopScale = Math.pow(inverse, 1 - pushOff);
  const speedScale = Math.pow(ratio, pushOff / 2);
  const leanAngle = lean * (1 - ratio);
  // Pitch about the rig's X axis: negative tips the torso toward -Z, the walk direction. Expressed in
  // the hips frame and applied to the spine (bone 1), so the pelvis and legs keep their keyed pose.
  const pitch = [Math.sin(-leanAngle / 2), 0, 0, Math.cos(-leanAngle / 2)];
  const hipsOffset = earth.quatOffset;
  const spineOffset = earth.quatOffset + 4;
  const values = earth.values.map((source) => {
    const flat = new Float64Array(source);
    flat[1] = earth.low + (source[1] - earth.low) * hopScale;
    const hips = Array.from(source.subarray(hipsOffset, hipsOffset + 4));
    const spine = Array.from(source.subarray(spineOffset, spineOffset + 4));
    flat.set(multiply(multiply(multiply(conjugate(hips), pitch), hips), spine), spineOffset);
    return flat;
  });
  const duration = earth.duration * timeScale;
  const speed = earth.speed * speedScale;
  return {
    ...earth,
    times: earth.times.map((time) => time * timeScale),
    values,
    duration,
    speed,
    stride: speed * duration,
    high: earth.low + (earth.high - earth.low) * hopScale,
    timeScale,
    hopScale,
    speedScale,
    leanAngle,
    gravity,
  };
}
