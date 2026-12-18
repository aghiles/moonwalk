// Key data model: one flat Float64Array per key, root position (metres, Y up) then one quaternion per bone.
import { sampleCyclic } from './interp.js';

export function buildKeyset(json) {
  const quatCount = json.bones.length;
  const values = json.keys.map((key) => {
    const flat = new Float64Array(3 + 4 * quatCount);
    flat.set(key.root, 0);
    key.quats.forEach((quat, boneIndex) => flat.set(quat, 3 + 4 * boneIndex));
    return flat;
  });
  let low = Infinity;
  let high = -Infinity;
  for (const flat of values) {
    low = Math.min(low, flat[1]);
    high = Math.max(high, flat[1]);
  }
  return {
    duration: json.duration,
    speed: json.speed,
    forward: json.forward,
    bones: json.bones,
    frames: json.keys.map((key) => key.frame),
    times: json.keys.map((key) => key.t),
    values,
    quatOffset: 3,
    quatCount,
    low,
    high,
    stride: json.speed * json.duration,
    timeScale: 1,
  };
}

export const samplePose = sampleCyclic;
