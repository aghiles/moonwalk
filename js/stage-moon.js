// Lunar surface: hard sun, regolith bounce, no atmosphere, black sky with stars and Earth overhead.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const TILE = 4; // metres per regolith texture repeat
const ROCK_PERIOD = 60;
const SUN_DIRECTION = new THREE.Vector3(0.58, 0.40, -0.70).normalize();

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function loadTexture(loader, url, colorSpace) {
  const texture = loader.load(url);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  if (colorSpace) texture.colorSpace = colorSpace;
  return texture;
}

function makeEnvironment(renderer) {
  const envScene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { sunDirection: { value: SUN_DIRECTION } },
      vertexShader: 'varying vec3 vDirection; void main(){ vDirection = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 sunDirection; varying vec3 vDirection;
        void main(){
          vec3 direction = normalize(vDirection);
          vec3 regolith = vec3(0.34, 0.33, 0.31) * (0.6 + 0.4 * max(dot(sunDirection, vec3(0.0, 1.0, 0.0)), 0.0));
          vec3 space = vec3(0.004, 0.006, 0.012);
          vec3 color = mix(regolith, space, smoothstep(-0.03, 0.05, direction.y));
          color += vec3(1.0, 0.96, 0.9) * 40.0 * pow(max(dot(direction, sunDirection), 0.0), 1500.0);
          gl_FragColor = vec4(color, 1.0);
        }`,
    }),
  );
  envScene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(envScene, 0.02).texture;
  pmrem.dispose();
  return texture;
}

function makeRock(random) {
  const geometry = mergeVertices(new THREE.IcosahedronGeometry(1, 2));
  const position = geometry.attributes.position;
  const vertex = new THREE.Vector3();
  const stretch = new THREE.Vector3(0.7 + random() * 0.8, 0.45 + random() * 0.5, 0.7 + random() * 0.8);
  for (let index = 0; index < position.count; index++) {
    vertex.fromBufferAttribute(position, index);
    const bump = 1 + (random() - 0.5) * 0.35;
    vertex.multiplyScalar(bump).multiply(stretch);
    position.setXYZ(index, vertex.x, vertex.y, vertex.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const RIDGE_SEGMENTS = 320;
const RIDGE_RADIUS = 420;
const EARTH_AZIMUTH = new THREE.Vector3(-0.87, 0, 0.5).normalize();

function makeMountains(random) {
  const segments = RIDGE_SEGMENTS;
  const radius = RIDGE_RADIUS;
  const positions = [];
  let height = 18;
  const heights = [];
  for (let segment = 0; segment < segments; segment++) {
    height += (random() - 0.5) * 9;
    height = Math.min(70, Math.max(6, height));
    heights.push(height);
  }
  // A level stretch of ridge under Earth, so the horizon cuts it cleanly.
  const earthSegment = Math.round(Math.atan2(EARTH_AZIMUTH.z, EARTH_AZIMUTH.x) / (Math.PI * 2) * segments + segments) % segments;
  const plateau = Math.max(20, heights[earthSegment]);
  for (let offset = -8; offset <= 8; offset++) {
    const segment = (earthSegment + offset + segments) % segments;
    const blend = 1 - Math.abs(offset) / 9;
    heights[segment] = heights[segment] + (plateau - heights[segment]) * Math.min(1, blend * 1.6);
  }
  for (let segment = 0; segment < segments; segment++) {
    const next = (segment + 1) % segments;
    const angleA = (segment / segments) * Math.PI * 2;
    const angleB = (next / segments) * Math.PI * 2;
    const ax = Math.cos(angleA) * radius, az = Math.sin(angleA) * radius;
    const bx = Math.cos(angleB) * radius, bz = Math.sin(angleB) * radius;
    positions.push(ax, -5, az, bx, -5, bz, bx, heights[next], bz, ax, -5, az, bx, heights[next], bz, ax, heights[segment], az);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return { geometry, ridgeHeight: heights[earthSegment] };
}

export function createMoonStage(renderer, forward) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.environment = makeEnvironment(renderer);
  const loader = new THREE.TextureLoader();
  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  const colorMap = loadTexture(loader, 'assets/textures/regolith_color.jpg', THREE.SRGBColorSpace);
  const normalMap = loadTexture(loader, 'assets/textures/regolith_normal.jpg');
  const roughnessMap = loadTexture(loader, 'assets/textures/regolith_rough.jpg');
  const displacementMap = loadTexture(loader, 'assets/textures/regolith_disp.jpg');
  const groundMaps = [colorMap, normalMap, roughnessMap, displacementMap];
  const groundSize = 400;
  groundMaps.forEach((map) => { map.repeat.set(groundSize / TILE, groundSize / TILE); map.anisotropy = anisotropy; });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, groundSize, 320, 320),
    new THREE.MeshStandardMaterial({
      map: colorMap, normalMap, roughnessMap, displacementMap,
      displacementScale: 0.05, displacementBias: -0.025,
      normalScale: new THREE.Vector2(0.9, 0.9), color: 0xa3a19c, roughness: 1, metalness: 0, envMapIntensity: 0.6,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const sun = new THREE.DirectionalLight(0xfff5e6, 4.2);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -9;
  sun.shadow.camera.right = sun.shadow.camera.top = 9;
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  // Regolith bounce from below, faint Earthshine from above. No atmosphere, so no other fill.
  scene.add(new THREE.HemisphereLight(0x0b1020, 0x5c5852, 1.1));

  const random = seededRandom(1969);
  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x6f6c67, roughness: 0.95, metalness: 0, envMapIntensity: 0.5 });
  const rockGeometries = Array.from({ length: 8 }, () => makeRock(random));
  const rocks = new THREE.Group();
  for (let copy = -1; copy <= 1; copy++) {
    for (let slot = 0; slot < 70; slot++) {
      const rock = new THREE.Mesh(rockGeometries[slot % rockGeometries.length], rockMaterial);
      const side = random() < 0.5 ? -1 : 1;
      const lateral = side * (3 + Math.pow(random(), 1.6) * 60);
      // Keep the near field to pebbles so nothing crowds the camera.
      const scale = (0.06 + Math.pow(random(), 2.6) * 1.6) * (Math.abs(lateral) < 9 ? 0.25 : 1);
      rock.position.set(lateral, scale * 0.3, random() * ROCK_PERIOD + copy * ROCK_PERIOD);
      rock.scale.setScalar(scale);
      rock.rotation.set(random() * 0.6, random() * Math.PI * 2, random() * 0.6);
      rock.castShadow = true;
      rock.receiveShadow = true;
      rocks.add(rock);
    }
  }
  scene.add(rocks);

  const mountains = makeMountains(random);
  scene.add(new THREE.Mesh(mountains.geometry, new THREE.MeshStandardMaterial({ color: 0x77736d, roughness: 1, metalness: 0, flatShading: true })));

  // Earth's centre sits on the ridge line, so the ridge hides its lower half.
  const earthDistance = 1400;
  const earthRadius = 115;
  const earthDirection = EARTH_AZIMUTH.clone().multiplyScalar(RIDGE_RADIUS).setY(mountains.ridgeHeight).normalize();
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(earthRadius, 64, 48),
    new THREE.MeshStandardMaterial({ map: loadTexture(loader, 'assets/textures/earth_color.jpg', THREE.SRGBColorSpace), roughness: 0.75, metalness: 0, envMapIntensity: 0 }),
  );
  earth.position.copy(earthDirection).multiplyScalar(earthDistance);
  earth.rotation.set(0.4, 2.2, 0);
  scene.add(earth);
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(earthRadius * 1.015, 64, 48),
    new THREE.MeshStandardMaterial({ map: loadTexture(loader, 'assets/textures/earth_clouds.png', THREE.SRGBColorSpace), transparent: true, roughness: 1, envMapIntensity: 0, depthWrite: false }),
  );
  earth.add(clouds);
  clouds.rotation.y = 0.5;

  function update(distance) {
    const offset = -forward[2] * distance / TILE;
    groundMaps.forEach((map) => { map.offset.y = offset; });
    rocks.position.fromArray(forward).multiplyScalar(-(distance % ROCK_PERIOD));
  }

  return { scene, update, exposure: 1.05 };
}
