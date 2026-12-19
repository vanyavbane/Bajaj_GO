/* =========================================================================
 * ROAD & FORK LAB: ИНТЕРАКТИВНЫЙ 3D-СТЕНД БЕСШОВНОГО ВЕТВЛЕНИЯ ДОРОГ
 * -------------------------------------------------------------------------
 * Запускается через `npm run forks` (/fork-lab.html).
 * Позволяет в реальном времени редактировать геометрию ForkNode (правый/левый
 * съезд, Y-развилка, угол, длина расхождения, ширина островка, число полос),
 * смотреть сетку треугольников и проверять сварку вершин.
 * ========================================================================= */
import * as THREE from 'three';
import { BRANCH_PRESETS, ForkNode } from '../engine/road/branch.js';
import { buildForkMesh } from '../roadSurface/forkMesh.js';

const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
$('viewport').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x162133);
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.2, 1600);
scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.1));
const sun = new THREE.DirectionalLight(0xfffbeb, 1.8);
sun.position.set(60, 120, 40);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1400, 1400),
  new THREE.MeshStandardMaterial({ color: 0x1b3a24, roughness: 0.95 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.06;
scene.add(ground);

const mats = {
  asphalt: new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.85, metalness: 0.05 }),
  lineWhite: new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
  lineYellow: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
  grass: new THREE.MeshStandardMaterial({ color: 0x245232, roughness: 0.95 }),
  guard: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.65, side: THREE.DoubleSide }),
};

let spec = { ...BRANCH_PRESETS.rightExit90 };
let node = new ForkNode({ x: 0, z: 0, heading: 0 }, spec);
/** @type {THREE.Group | null} */
let forkGroup = null;
let camMode = 'overhead';
let driveT = 0;

function rebuild() {
  if (forkGroup) {
    scene.remove(forkGroup);
    forkGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
  node = new ForkNode({ x: 0, z: 0, heading: 0 }, spec);
  forkGroup = buildForkMesh(node, mats, { leadInM: 70, outLengthM: 220 });
  scene.add(forkGroup);

  const end = node.slice(spec.splitLengthM);
  const l0 = node.leftBranch.path.pose(0);
  const r0 = node.rightBranch.path.pose(0);
  const lErr = Math.hypot((end.leftL.x + end.leftR.x) * 0.5 - l0.x, (end.leftL.z + end.leftR.z) * 0.5 - l0.z);
  const rErr = Math.hypot((end.rightL.x + end.rightR.x) * 0.5 - r0.x, (end.rightL.z + end.rightR.z) * 0.5 - r0.z);
  $('stats').textContent =
    `kind: ${spec.kind}\n`
    + `goreOpenU: ${node.goreOpenU.toFixed(1)} м\n`
    + `noseU: ${node.noseU.toFixed(1)} м\n`
    + `weld L / R: ${lErr.toFixed(4)} / ${rErr.toFixed(4)} м\n`
    + `left out: ${spec.leftLanes} пол. (${node.leftBranch.widthM.toFixed(1)} м)\n`
    + `right out: ${spec.rightLanes} пол. (${node.rightBranch.widthM.toFixed(1)} м)`;
}

function syncSliders() {
  const set = (id, oid, v, fmt) => {
    /** @type {HTMLInputElement} */ ($(id)).value = String(v);
    $(oid).textContent = fmt(v);
  };
  set('s-angle', 'o-angle', Math.round((spec.angleRad * 180) / Math.PI), String);
  set('s-split', 'o-split', spec.splitLengthM, String);
  set('s-gore', 'o-gore', spec.goreWidthM, (v) => Number(v).toFixed(1));
  set('s-ll', 'o-ll', spec.leftLanes, String);
  set('s-rl', 'o-rl', spec.rightLanes, String);
}

$('preset').addEventListener('change', (e) => {
  const key = /** @type {HTMLSelectElement} */ (e.target).value;
  spec = { ...BRANCH_PRESETS[key] };
  syncSliders();
  rebuild();
});

const bind = (id, oid, apply, fmt) => {
  $(id).addEventListener('input', (e) => {
    const v = Number(/** @type {HTMLInputElement} */ (e.target).value);
    apply(v);
    $(oid).textContent = fmt(v);
    rebuild();
  });
};
bind('s-angle', 'o-angle', (v) => { spec.angleRad = (v * Math.PI) / 180; }, String);
bind('s-split', 'o-split', (v) => { spec.splitLengthM = v; }, String);
bind('s-gore', 'o-gore', (v) => { spec.goreWidthM = v; }, (v) => v.toFixed(1));
bind('s-ll', 'o-ll', (v) => { spec.leftLanes = v; }, String);
bind('s-rl', 'o-rl', (v) => { spec.rightLanes = v; }, String);

$('chk-wire').addEventListener('change', (e) => {
  const on = /** @type {HTMLInputElement} */ (e.target).checked;
  mats.asphalt.wireframe = on;
  mats.grass.wireframe = on;
});

for (const btn of $('cams').querySelectorAll('button')) {
  btn.addEventListener('click', () => {
    camMode = btn.getAttribute('data-cam') || 'overhead';
    driveT = 0;
    for (const b of $('cams').querySelectorAll('button')) b.classList.toggle('active', b === btn);
  });
}

$('btn-copy').addEventListener('click', () => {
  navigator.clipboard?.writeText(JSON.stringify(spec, null, 2));
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

syncSliders();
rebuild();

let prev = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;

  const nose = node.slice(node.noseU);
  const cx = (nose.leftR.x + nose.rightL.x) * 0.5;
  const cz = (nose.leftR.z + nose.rightL.z) * 0.5;

  if (camMode === 'overhead') {
    camera.up.set(0, 0, -1);
    camera.position.set(cx, 320, cz - 75);
    camera.lookAt(cx, 0, cz - 75);
  } else if (camMode === 'closeup') {
    camera.up.set(0, 1, 0);
    camera.position.set(cx, 6.5, cz + 28);
    camera.lookAt(cx, 0.5, cz - 14);
  } else if (camMode === 'drive') {
    camera.up.set(0, 1, 0);
    driveT = (driveT + dt * 42) % (spec.splitLengthM + 160);
    if (driveT <= spec.splitLengthM) {
      const sl = node.slice(driveT);
      const x = spec.kind === 'exit-left' ? (sl.leftL.x + sl.leftR.x) * 0.5 : (sl.rightL.x + sl.rightR.x) * 0.5;
      const z = spec.kind === 'exit-left' ? (sl.leftL.z + sl.leftR.z) * 0.5 : (sl.rightL.z + sl.rightR.z) * 0.5;
      camera.position.set(x, 2.2, z + 6);
      camera.lookAt(x, 1.0, z - 24);
    } else {
      const side = spec.kind === 'exit-left' ? 'left' : 'right';
      const p = node.branchPose(side, driveT - spec.splitLengthM);
      camera.position.set(p.x - p.fx * 6, p.y + 2.2, p.z - p.fz * 6);
      camera.lookAt(p.x + p.fx * 20, p.y + 1.0, p.z + p.fz * 20);
    }
  } else {
    camera.up.set(0, 1, 0);
    camera.position.set(cx + 68, 52, cz + 85);
    camera.lookAt(cx, 0, cz - 25);
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
