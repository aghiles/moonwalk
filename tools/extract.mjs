// Extract sparse keys from the baked Walk clip. Greedy insertion: add the frame with the largest
// interpolation error (using the page's own Hermite sampler) until every frame is within tolerance.
// O(frames * bones) per pass, O(keys) passes.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';
import fs from 'fs';
import { sampleCyclic } from '../js/interp.js';
globalThis.self = globalThis;
const [,, glbPath, outPath, bodyTolDeg = '5', posTolM = '0.015'] = process.argv;
const fingerTolDeg = 25;
const buf = fs.readFileSync(glbPath);
new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', (gltf) => {
  const scene = gltf.scene;
  const clip = gltf.animations.find((candidate) => /walk/i.test(candidate.name));
  const fps = 30;
  const frameCount = Math.round(clip.duration * fps); // last frame equals the first (loop)
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(clip).play();
  const bones = [];
  scene.traverse((object) => { if (object.isBone) bones.push(object); });
  const isFinger = bones.map((bone) => /Thumb|Index|Middle|Ring|Pinky|Eye|_End/.test(bone.name));
  const hips = scene.getObjectByName('mixamorigHips');
  const toes = ['mixamorigLeftToeBase', 'mixamorigRightToeBase'].map((name) => scene.getObjectByName(name));
  const position = new THREE.Vector3();
  const frames = [];
  for (let frame = 0; frame < frameCount; frame++) {
    mixer.setTime(frame / fps);
    scene.updateMatrixWorld(true);
    const flat = new Float64Array(3 + 4 * bones.length);
    hips.getWorldPosition(position);
    flat.set(position.toArray(), 0);
    bones.forEach((bone, index) => flat.set(bone.quaternion.toArray(), 3 + 4 * index));
    frames.push({ t: frame / fps, flat, toes: toes.map((toe) => toe.getWorldPosition(new THREE.Vector3()).clone()) });
  }
  // Forward speed from planted toe travel: toe within 2 cm of its lowest point. Travel is opposite to walking.
  let travel = 0;
  let travelTime = 0;
  toes.forEach((toe, side) => {
    const floor = Math.min(...frames.map((frame) => frame.toes[side].y));
    for (let frame = 1; frame < frameCount; frame++) {
      const previous = frames[frame - 1].toes[side];
      const current = frames[frame].toes[side];
      if (previous.y < floor + 0.02 && current.y < floor + 0.02) { travel += current.z - previous.z; travelTime += 1 / fps; }
    }
  });
  const speed = Math.abs(travel) / travelTime;
  const forward = [0, 0, travel > 0 ? -1 : 1];
  const angleDeg = (a, b, offset) => {
    const dot = Math.abs(a[offset] * b[offset] + a[offset + 1] * b[offset + 1] + a[offset + 2] * b[offset + 2] + a[offset + 3] * b[offset + 3]);
    return 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI;
  };
  const chosen = new Set([0, Math.round(frameCount / 2)]);
  const sample = new Float64Array(3 + 4 * bones.length);
  for (;;) {
    const sorted = [...chosen].sort((a, b) => a - b);
    const keyset = { duration: clip.duration, times: sorted.map((index) => frames[index].t), values: sorted.map((index) => frames[index].flat), quatOffset: 3, quatCount: bones.length };
    let worst = -1;
    let worstError = 0;
    for (let frame = 0; frame < frameCount; frame++) {
      if (chosen.has(frame)) continue;
      sampleCyclic(keyset, frames[frame].t, sample);
      const truth = frames[frame].flat;
      let error = Math.hypot(sample[0] - truth[0], sample[1] - truth[1], sample[2] - truth[2]) / +posTolM;
      for (let bone = 0; bone < bones.length; bone++) error = Math.max(error, angleDeg(sample, truth, 3 + 4 * bone) / (isFinger[bone] ? fingerTolDeg : +bodyTolDeg));
      if (error > worstError) { worstError = error; worst = frame; }
    }
    if (worstError <= 1 || worst < 0) break;
    chosen.add(worst);
  }
  const sorted = [...chosen].sort((a, b) => a - b);
  const out = {
    source: 'three.js examples Soldier.glb, clip "Walk" (Mixamo rig). Keys extracted at ' + bodyTolDeg + ' deg body / ' + (+posTolM * 100) + ' cm root tolerance with cubic Hermite interpolation.',
    fps, duration: clip.duration, speed: +speed.toFixed(4), forward, units: 'metres, Y up',
    bones: bones.map((bone) => bone.name),
    keys: sorted.map((index) => ({ frame: index, t: +frames[index].t.toFixed(4), root: Array.from(frames[index].flat.slice(0, 3)).map((v) => +v.toFixed(4)), quats: bones.map((bone, boneIndex) => Array.from(frames[index].flat.slice(3 + 4 * boneIndex, 7 + 4 * boneIndex)).map((v) => +v.toFixed(5))) })),
  };
  fs.writeFileSync(outPath, JSON.stringify(out));
  console.log('speed', speed.toFixed(3), 'forward', forward, 'keys', sorted.length, 'of', frameCount, '->', sorted.join(','), 'bytes', fs.statSync(outPath).size);
}, console.error);
