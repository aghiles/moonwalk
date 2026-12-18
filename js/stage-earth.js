// Earth reference stage: neutral studio, grid floor, soft three-point light.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const TILE = 4; // metres per grid texture repeat
const POST_PERIOD = 24;

function makeGridTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  context.fillStyle = '#2a2e36';
  context.fillRect(0, 0, size, size);
  const minor = size / (TILE * 4);
  context.strokeStyle = 'rgba(255,255,255,0.07)';
  context.lineWidth = 2;
  for (let line = 0; line <= TILE * 4; line++) {
    const at = Math.round(line * minor) + 0.5;
    context.beginPath(); context.moveTo(at, 0); context.lineTo(at, size); context.stroke();
    context.beginPath(); context.moveTo(0, at); context.lineTo(size, at); context.stroke();
  }
  const major = size / TILE;
  context.strokeStyle = 'rgba(255,255,255,0.22)';
  context.lineWidth = 4;
  for (let line = 0; line <= TILE; line++) {
    const at = Math.round(line * major) + 0.5;
    context.beginPath(); context.moveTo(at, 0); context.lineTo(at, size); context.stroke();
    context.beginPath(); context.moveTo(0, at); context.lineTo(size, at); context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createEarthStage(renderer, forward) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14171c);
  scene.fog = new THREE.Fog(0x14171c, 22, 70);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const grid = makeGridTexture();
  grid.repeat.set(160 / TILE, 160 / TILE);
  grid.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    new THREE.MeshPhysicalMaterial({ map: grid, roughness: 0.68, metalness: 0, envMapIntensity: 0.3 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const key = new THREE.DirectionalLight(0xfff0dc, 3.2);
  key.position.set(4, 7, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -6;
  key.shadow.camera.right = key.shadow.camera.top = 6;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 25;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xcfdcff, 0.9);
  fill.position.set(-6, 4, -4);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 1.4);
  rim.position.set(-1, 5, -8);
  scene.add(rim);

  const posts = new THREE.Group();
  const postGeometry = new THREE.CylinderGeometry(0.025, 0.025, 0.9, 12);
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x6f7682, roughness: 0.4, metalness: 0.5 });
  for (let copy = -1; copy <= 1; copy++) {
    for (let slot = 0; slot < POST_PERIOD / 4; slot++) {
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(postGeometry, postMaterial);
        post.position.set(side * 2.2, 0.45, slot * 4 + copy * POST_PERIOD);
        post.castShadow = true;
        posts.add(post);
      }
    }
  }
  scene.add(posts);

  // Treadmill: the walker stays at the origin, the world slides back by the distance walked.
  function update(distance) {
    grid.offset.y = -forward[2] * distance / TILE;
    posts.position.fromArray(forward).multiplyScalar(-(distance % POST_PERIOD));
  }

  return { scene, update, exposure: 1.0 };
}
