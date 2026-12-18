// Cyclic cubic Hermite interpolation of keyed float arrays with non-uniform key times.
// Quaternion blocks are sign-aligned to the segment's first key before blending, then renormalised.

// Last key at or before the wrapped time. O(log keys).
export function keyIndexAt(times, duration, time) {
  const wrapped = ((time % duration) + duration) % duration;
  let low = 0;
  let high = times.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (times[mid] <= wrapped) low = mid; else high = mid - 1;
  }
  return { index: low, wrapped };
}

function dot4(first, second, offset) {
  return first[offset] * second[offset] + first[offset + 1] * second[offset + 1]
    + first[offset + 2] * second[offset + 2] + first[offset + 3] * second[offset + 3];
}

// keyset: { duration, times, values (Float64Array per key), quatOffset, quatCount }. O(components) per call.
export function sampleCyclic(keyset, time, out) {
  const { duration, times, values, quatOffset, quatCount } = keyset;
  const count = times.length;
  const { index, wrapped } = keyIndexAt(times, duration, time);
  const i0 = (index + count - 1) % count;
  const i2 = (index + 1) % count;
  const i3 = (index + 2) % count;
  const t0 = times[i0] - (index === 0 ? duration : 0);
  const t1 = times[index];
  const t2 = times[i2] + (index + 1 >= count ? duration : 0);
  const t3 = times[i3] + (index + 2 >= count ? duration : 0);
  const span = t2 - t1;
  const s = (wrapped - t1) / span;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = (s3 - 2 * s2 + s) * span;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = (s3 - s2) * span;
  const k02 = 1 / (t2 - t0);
  const k13 = 1 / (t3 - t1);
  const p0 = values[i0];
  const p1 = values[index];
  const p2 = values[i2];
  const p3 = values[i3];
  const blend = (component, f0, f2, f3) => {
    const a0 = p0[component] * f0;
    const a1 = p1[component];
    const a2 = p2[component] * f2;
    const a3 = p3[component] * f3;
    return h00 * a1 + h10 * (a2 - a0) * k02 + h01 * a2 + h11 * (a3 - a1) * k13;
  };
  for (let component = 0; component < quatOffset; component++) out[component] = blend(component, 1, 1, 1);
  for (let quat = 0; quat < quatCount; quat++) {
    const offset = quatOffset + 4 * quat;
    const f0 = dot4(p0, p1, offset) < 0 ? -1 : 1;
    const f2 = dot4(p2, p1, offset) < 0 ? -1 : 1;
    const f3 = dot4(p3, p2, offset) * f2 < 0 ? -1 : 1;
    let lengthSquared = 0;
    for (let component = offset; component < offset + 4; component++) {
      const value = blend(component, f0, f2, f3);
      out[component] = value;
      lengthSquared += value * value;
    }
    const inverseLength = 1 / Math.sqrt(lengthSquared);
    for (let component = offset; component < offset + 4; component++) out[component] *= inverseLength;
  }
  return out;
}
