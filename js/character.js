// Rig loading, pose application and key-pose ghosts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { keyIndexAt } from './interp.js';

const FINGER = /Thumb|Index|Middle|Ring|Pinky|Eye|_End/;

// The rig ships as base64 inside a JSON file, since the host serves no .glb directly.
export async function loadRig(url) {
  const { bytes } = await (await fetch(url)).json();
  const binary = atob(bytes);
  const buffer = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) buffer[index] = binary.charCodeAt(index);
  return new Promise((resolve, reject) => new GLTFLoader().parse(buffer.buffer, '', resolve, reject));
}

export function createCharacter(gltf, boneNames, overlayColor) {
  const root = cloneSkeleton(gltf.scene);
  const meshes = [];
  root.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    object.frustumCulled = false;
    meshes.push(object);
  });
  const bones = boneNames.map((name) => root.getObjectByName(name));
  const hips = bones[0];
  root.updateMatrixWorld(true);
  const parentInverse = hips.parent.matrixWorld.clone().invert();
  const local = new THREE.Vector3();
  const skeleton = new THREE.SkeletonHelper(root);
  skeleton.material = new THREE.LineBasicMaterial({ color: overlayColor, depthTest: false, transparent: true, opacity: 0.85 });
  skeleton.renderOrder = 10;

  // O(bones) per call.
  function applyPose(flat) {
    local.set(flat[0], flat[1], flat[2]).applyMatrix4(parentInverse);
    hips.position.copy(local);
    for (let index = 0; index < bones.length; index++) {
      const offset = 3 + 4 * index;
      bones[index].quaternion.set(flat[offset], flat[offset + 1], flat[offset + 2], flat[offset + 3]);
    }
  }

  function setMeshVisible(visible) {
    meshes.forEach((mesh) => { mesh.visible = visible; });
  }

  return { root, bones, hips, skeleton, applyPose, setMeshVisible };
}

// Stick-figure ghosts of every key pose, laid along the path. The walker is pinned at the origin,
// so cycle n sits at forward * (n * stride - distance); four copies cover the visible window.
export function createGhosts(probe, color) {
  const boneIndex = new Map(probe.bones.map((bone, index) => [bone, index]));
  const pairs = [];
  probe.bones.forEach((bone, index) => {
    if (bone.parent && bone.parent.isBone && !FINGER.test(bone.name)) pairs.push([boneIndex.get(bone.parent), index]);
  });
  const copies = 4;
  const group = new THREE.Group();
  const lineMaterial = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false });
  const markerGeometry = new THREE.OctahedronGeometry(0.05);
  const dimMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7 });
  const activeMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const copyGroups = [];
  const markers = [];
  const world = new THREE.Vector3();
  const offset = new THREE.Vector3();
  let keyset = null;
  let geometry = null;

  // O(keys * bones).
  function rebuild(nextKeyset) {
    keyset = nextKeyset;
    if (geometry) geometry.dispose();
    const keyCount = keyset.times.length;
    const positions = new Float32Array(keyCount * pairs.length * 6);
    const hipsPositions = [];
    keyset.times.forEach((time, keyIndex) => {
      probe.applyPose(keyset.values[keyIndex]);
      probe.root.updateMatrixWorld(true);
      offset.fromArray(keyset.forward).multiplyScalar(keyset.speed * time);
      pairs.forEach(([parentIndex, childIndex], pairIndex) => {
        const base = (keyIndex * pairs.length + pairIndex) * 6;
        probe.bones[parentIndex].getWorldPosition(world).add(offset);
        positions[base] = world.x; positions[base + 1] = world.y; positions[base + 2] = world.z;
        probe.bones[childIndex].getWorldPosition(world).add(offset);
        positions[base + 3] = world.x; positions[base + 4] = world.y; positions[base + 5] = world.z;
      });
      probe.hips.getWorldPosition(world).add(offset);
      hipsPositions.push(world.clone());
    });
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    group.clear();
    copyGroups.length = 0;
    markers.length = 0;
    for (let copy = 0; copy < copies; copy++) {
      const copyGroup = new THREE.Group();
      copyGroup.add(new THREE.LineSegments(geometry, lineMaterial));
      markers.push(hipsPositions.map((position) => {
        const marker = new THREE.Mesh(markerGeometry, dimMaterial);
        marker.position.copy(position);
        copyGroup.add(marker);
        return marker;
      }));
      copyGroups.push(copyGroup);
      group.add(copyGroup);
    }
  }

  // O(copies * keys).
  function update(time) {
    const distance = keyset.speed * time;
    const baseCycle = Math.floor(time / keyset.duration);
    const activeKey = keyIndexAt(keyset.times, keyset.duration, time).index;
    copyGroups.forEach((copyGroup, copy) => {
      const cycle = baseCycle - 1 + copy;
      copyGroup.position.fromArray(keyset.forward).multiplyScalar(cycle * keyset.stride - distance);
      markers[copy].forEach((marker, keyIndex) => {
        const active = cycle === baseCycle && keyIndex === activeKey;
        marker.material = active ? activeMaterial : dimMaterial;
        marker.scale.setScalar(active ? 1.8 : 1);
      });
    });
  }

  return { group, rebuild, update };
}
