import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildKeyset, samplePose } from './keys.js';
import { transposeKeys, GRAVITY } from './transpose.js';
import { loadRig, createCharacter, createGhosts } from './character.js';
import { createEarthStage } from './stage-earth.js';
import { createMoonStage } from './stage-moon.js';
import { createTimeline } from './timeline.js';

const palette = { earth: '#f2a65a', moon: '#a9ccff', ink: '#ece9e2', muted: '#8d94a3', line: '#262c38' };
const defaults = { gravity: GRAVITY.moon, effort: 0.5, lean: 8, rate: 1, playing: true, mesh: true, skeleton: true, ghosts: true };
let settings = { ...defaults };
const element = (id) => document.getElementById(id);

const canvas = element('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const bodyName = (gravity) => {
  if (Math.abs(gravity - GRAVITY.moon) < 0.02) return 'Moon';
  if (Math.abs(gravity - GRAVITY.mars) < 0.02) return 'Mars';
  if (Math.abs(gravity - GRAVITY.earth) < 0.02) return 'Earth';
  return 'Custom';
};

async function start(saved) {
  settings = { ...defaults, ...saved };
  const [gltf, json] = await Promise.all([loadRig('assets/soldier_glb.json'), fetch('data/walk_keys.json').then((response) => response.json())]);
  const earthKeys = buildKeyset(json);
  const forward = earthKeys.forward;

  const earthStage = createEarthStage(renderer, forward);
  const moonStage = createMoonStage(renderer, forward);
  const earthCharacter = createCharacter(gltf, earthKeys.bones, palette.earth);
  const moonCharacter = createCharacter(gltf, earthKeys.bones, palette.moon);
  earthStage.scene.add(earthCharacter.root, earthCharacter.skeleton);
  moonStage.scene.add(moonCharacter.root, moonCharacter.skeleton);
  const probe = createCharacter(gltf, earthKeys.bones, 0xffffff);
  const earthGhosts = createGhosts(probe, palette.earth);
  const moonGhosts = createGhosts(probe, palette.moon);
  earthGhosts.rebuild(earthKeys);
  earthStage.scene.add(earthGhosts.group);
  moonStage.scene.add(moonGhosts.group);

  const earthCamera = new THREE.PerspectiveCamera(30, 1, 0.1, 4000);
  earthCamera.position.set(3.8, 1.5, -3.4);
  const moonCamera = earthCamera.clone();
  const controls = new OrbitControls(earthCamera, canvas);
  controls.target.set(0, 0.95, 0);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 2;
  controls.maxDistance = 16;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;

  let time = 0;
  let moonKeys = null;
  const earthPose = new Float64Array(earthKeys.values[0].length);
  const moonPose = new Float64Array(earthKeys.values[0].length);
  const timeline = createTimeline(element('timeline'), palette, (seconds) => {
    time = Math.floor(time / moonKeys.duration) * moonKeys.duration + seconds;
  });

  const metres = (value) => value.toFixed(2) + ' m';
  element('earth-stats').textContent = `cycle ${earthKeys.duration.toFixed(2)} s · ${earthKeys.speed.toFixed(2)} m/s · stride ${metres(earthKeys.stride)} · hip rise ${((earthKeys.high - earthKeys.low) * 100).toFixed(1)} cm · ${earthKeys.times.length} keys`;

  function retranspose() {
    moonKeys = transposeKeys(earthKeys, { gravity: settings.gravity, pushOff: 1 - settings.effort, lean: settings.lean * Math.PI / 180 });
    moonGhosts.rebuild(moonKeys);
    timeline.setData(earthKeys, moonKeys);
    element('moon-title').textContent = `${bodyName(settings.gravity)} · ${settings.gravity.toFixed(2)} m/s²`;
    element('moon-stats').textContent = `cycle ${moonKeys.duration.toFixed(2)} s (×${moonKeys.timeScale.toFixed(2)}) · ${moonKeys.speed.toFixed(2)} m/s · stride ${metres(moonKeys.stride)} · hip rise ${((moonKeys.high - moonKeys.low) * 100).toFixed(1)} cm (×${moonKeys.hopScale.toFixed(2)}) · lean ${(moonKeys.leanAngle * 180 / Math.PI).toFixed(1)}°`;
  }

  function applyVisibility() {
    [earthCharacter, moonCharacter].forEach((character) => {
      character.setMeshVisible(settings.mesh);
      character.skeleton.visible = settings.skeleton;
    });
    earthGhosts.group.visible = moonGhosts.group.visible = settings.ghosts;
    element('play').textContent = settings.playing ? 'Pause' : 'Play';
  }

  const gravityInput = element('gravity');
  const effortInput = element('effort');
  const leanInput = element('lean');
  const rateInput = element('rate');
  const syncInputs = () => {
    gravityInput.value = settings.gravity;
    element('gravity-out').textContent = settings.gravity.toFixed(2) + ' m/s²';
    effortInput.value = settings.effort;
    element('effort-out').textContent = Math.round(settings.effort * 100) + '%';
    leanInput.value = settings.lean;
    element('lean-out').textContent = settings.lean + '°';
    rateInput.value = String(settings.rate);
    element('mesh').checked = settings.mesh;
    element('skeleton').checked = settings.skeleton;
    element('ghosts').checked = settings.ghosts;
    document.querySelectorAll('[data-gravity]').forEach((button) => {
      button.setAttribute('aria-pressed', String(Math.abs(+button.dataset.gravity - settings.gravity) < 0.005));
    });
  };
  gravityInput.addEventListener('input', () => { settings.gravity = +gravityInput.value; syncInputs(); retranspose(); });
  effortInput.addEventListener('input', () => { settings.effort = +effortInput.value; syncInputs(); retranspose(); });
  leanInput.addEventListener('input', () => { settings.lean = +leanInput.value; syncInputs(); retranspose(); });
  rateInput.addEventListener('change', () => { settings.rate = +rateInput.value; });
  document.querySelectorAll('[data-gravity]').forEach((button) => button.addEventListener('click', () => {
    settings.gravity = +button.dataset.gravity; syncInputs(); retranspose();
  }));
  for (const id of ['mesh', 'skeleton', 'ghosts']) element(id).addEventListener('change', () => { settings[id] = element(id).checked; applyVisibility(); });
  element('play').addEventListener('click', () => { settings.playing = !settings.playing; applyVisibility(); });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space' && !/INPUT|SELECT|BUTTON/.test(document.activeElement.tagName)) { event.preventDefault(); settings.playing = !settings.playing; applyVisibility(); }
  });
  window.claude?.hot?.snapshot(() => settings);

  const stage = canvas.parentElement;
  function resize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    renderer.setSize(width, height, false);
    earthCamera.aspect = moonCamera.aspect = width / (height / 2);
    earthCamera.updateProjectionMatrix();
    moonCamera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);

  const clock = new THREE.Clock();
  function frame() {
    const delta = Math.min(clock.getDelta(), 0.1);
    if (settings.playing) time += delta * settings.rate;
    samplePose(earthKeys, time, earthPose);
    earthCharacter.applyPose(earthPose);
    samplePose(moonKeys, time, moonPose);
    moonCharacter.applyPose(moonPose);
    earthStage.update(earthKeys.speed * time);
    moonStage.update(moonKeys.speed * time);
    earthGhosts.update(time);
    moonGhosts.update(time);
    controls.update();
    moonCamera.position.copy(earthCamera.position);
    moonCamera.quaternion.copy(earthCamera.quaternion);

    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const half = Math.floor(height / 2);
    renderer.setScissorTest(true);
    renderer.setViewport(0, half, width, height - half);
    renderer.setScissor(0, half, width, height - half);
    renderer.toneMappingExposure = earthStage.exposure;
    renderer.render(earthStage.scene, earthCamera);
    renderer.setViewport(0, 0, width, half);
    renderer.setScissor(0, 0, width, half);
    renderer.toneMappingExposure = moonStage.exposure;
    renderer.render(moonStage.scene, moonCamera);
    timeline.setTime(((time % moonKeys.duration) + moonKeys.duration) % moonKeys.duration);
    requestAnimationFrame(frame);
  }

  syncInputs();
  retranspose();
  applyVisibility();
  resize();
  element('loading').hidden = true;
  frame();
}

const boot = (saved) => start(saved).catch((error) => {
  element('loading').textContent = 'Could not load the rig: ' + error.message;
  console.error(error);
});
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data ?? {});
