/* =========================================================================
 * ЧЕМБЕР: 3D-ИСПЫТАТЕЛЬНЫЙ СТЕНД ФИЗИКИ МОТОЦИКЛА
 * -------------------------------------------------------------------------
 * Запускается через `npm run chamber` (/chamber.html).
 * Позволяет тестировать, отлаживать и тюнинговать physics engine в реальном
 * времени: ручное управление, авто-бенчмарки (0-100, 100-0, змейка, прыжок,
 * слипстрим), slow-mo, покадровый шаг, 3D-векторы сил и подгрузка GLB.
 * ========================================================================= */
import * as THREE from 'three';
import { draftFromCar, stepDraft } from '../engine/ride/draft.js';
import {
  BIKE_PRESETS,
  applyLandingImpulse,
  createDynamicsState,
  stepDynamics,
} from '../engine/ride/dynamics.js';
import { worldContactAt } from '../engine/world/surface.js';
import { loadGltfModel } from '../models/gltfLoader.js';
import { createChamberBikeRig } from './bikeRig.js';
import { createTelemetryViz } from './telemetry.js';

const $ = (id) => document.getElementById(id);

/* ---------- Three.js сцена полигона ---------- */
const viewport = $('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1019);
scene.fog = new THREE.FogExp2(0x0b1019, 0.0085);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 400);
scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9));
const sun = new THREE.DirectionalLight(0xfff7ed, 2.2);
sun.position.set(16, 28, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -24;
sun.shadow.camera.right = 24;
sun.shadow.camera.top = 24;
sun.shadow.camera.bottom = -24;
scene.add(sun, sun.target);

// Асфальтовая полоса с процедурной разметкой и шагом 10 м.
const roadCanvas = document.createElement('canvas');
roadCanvas.width = 512;
roadCanvas.height = 512;
const rctx = roadCanvas.getContext('2d');
rctx.fillStyle = '#1f2630';
rctx.fillRect(0, 0, 512, 512);
rctx.strokeStyle = 'rgba(148,163,184,0.16)';
rctx.lineWidth = 2;
for (let i = 0; i <= 512; i += 64) {
  rctx.beginPath();
  rctx.moveTo(i, 0);
  rctx.lineTo(i, 512);
  rctx.moveTo(0, i);
  rctx.lineTo(512, i);
  rctx.stroke();
}
rctx.fillStyle = '#e2e8f0';
rctx.fillRect(14, 0, 8, 512);
rctx.fillRect(490, 0, 8, 512);
rctx.fillStyle = '#facc15';
rctx.fillRect(253, 0, 6, 220);

const roadTex = new THREE.CanvasTexture(roadCanvas);
roadTex.wrapS = THREE.RepeatWrapping;
roadTex.wrapT = THREE.RepeatWrapping;
roadTex.repeat.set(1, 30);
roadTex.colorSpace = THREE.SRGBColorSpace;
const roadMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(18, 300),
  new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.78, metalness: 0.05 }),
);
roadMesh.rotation.x = -Math.PI / 2;
roadMesh.receiveShadow = true;
scene.add(roadMesh);

// Трамплин (переставляется каждые 120 м).
const rampMesh = new THREE.Mesh(
  new THREE.BoxGeometry(3.2, 0.9, 6.0),
  new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 }),
);
rampMesh.rotation.x = 0.16;
rampMesh.position.set(0, 0.25, -40);
rampMesh.castShadow = true;
scene.add(rampMesh);

// Фура-пейскар для теста слипстрима.
const truckGroup = new THREE.Group();
const trailer = new THREE.Mesh(
  new THREE.BoxGeometry(2.5, 3.2, 10.5),
  new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 }),
);
trailer.position.set(0, 1.9, 0);
trailer.castShadow = true;
const cab = new THREE.Mesh(
  new THREE.BoxGeometry(2.4, 2.5, 2.6),
  new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }),
);
cab.position.set(0, 1.5, -6.6);
truckGroup.add(trailer, cab);
truckGroup.visible = false;
scene.add(truckGroup);

/* ---------- Состояние стенда ---------- */
let params = { ...BIKE_PRESETS.pulsar };
let state = createDynamicsState(params);
let rig = createChamberBikeRig(params);
scene.add(rig.root);

let camMode = 'chase';
let paused = false;
let stepOnce = false;
let timeScale = 1.0;
let wet = 0;
/** @type {import('../engine/world/biomeTypes.ts').BiomeId} */
let biomeId = 'city';
let roadGrade = 0;
let onShoulder = false;
let showTruck = false;
let showBumps = false;
let showRamp = true;
let truckS = 22;
let truckSpeedMs = 115 / 3.6;
let draftSmooth = 0;
let jumpY = 0;
let jumpVy = 0;
let jumpPitch = 0;
let nextRampS = 120;

/** @type {{ kind: string, t0: number, s0: number, peakForkMm: number, peakFrontPct: number, maxSpeed: number } | null} */
let bench = null;

const keys = { gas: false, brake: false, left: false, right: false };
const viz = createTelemetryViz($('cv-gg'), $('cv-scope'));

function rebuildRig() {
  scene.remove(rig.root);
  rig = createChamberBikeRig(params);
  rig.vectors.visible = /** @type {HTMLInputElement} */ ($('chk-vectors')).checked;
  scene.add(rig.root);
}

function resetRun() {
  state = createDynamicsState(params);
  jumpY = 0;
  jumpVy = 0;
  jumpPitch = 0;
  draftSmooth = 0;
  truckS = 18;
  nextRampS = 120;
  bench = null;
  viz.clear();
  $('bench-result').textContent = 'Сброшено. Ручное управление или выберите бенчмарк.';
}

/* ---------- Авто-бенчмарки ---------- */
function startBenchmark(kind) {
  resetRun();
  if (kind === 'stop') return;
  bench = { kind, t0: 0, s0: 0, peakForkMm: 0, peakFrontPct: 0, maxSpeed: 0 };
  if (kind === 'brake') {
    state.vx = 100 / 3.6;
    state.gear = 4;
    $('bench-result').textContent = 'Тест 100→0 км/ч: полное торможение...';
  } else if (kind === 'accel') {
    $('bench-result').textContent = 'Тест 0→100 км/ч: полный газ...';
  } else if (kind === 'slalom') {
    state.vx = 95 / 3.6;
    state.gear = 4;
    $('bench-result').textContent = 'Тест «Змейка»: синусоидальный руль на 95+ км/ч...';
  } else if (kind === 'jump') {
    state.vx = 110 / 3.6;
    state.gear = 4;
    nextRampS = 35;
    showRamp = true;
    /** @type {HTMLInputElement} */ ($('chk-ramp')).checked = true;
    $('bench-result').textContent = 'Тест «Прыжок»: разгон на трамплин...';
  } else if (kind === 'draft') {
    state.vx = 112 / 3.6;
    state.gear = 5;
    showTruck = true;
    /** @type {HTMLInputElement} */ ($('chk-truck')).checked = true;
    truckS = 14;
    truckSpeedMs = 125 / 3.6;
    $('bench-result').textContent = 'Тест «Слипстрим»: держимся за фурой...';
  }
}

function benchmarkInput() {
  if (!bench) return null;
  const t = state.telemetry;
  bench.peakForkMm = Math.max(bench.peakForkMm, t.frontTravelMm);
  const fPct = (t.frontLoadN / Math.max(1, t.frontLoadN + t.rearLoadN)) * 100;
  bench.peakFrontPct = Math.max(bench.peakFrontPct, fPct);
  bench.maxSpeed = Math.max(bench.maxSpeed, t.speedKmh);

  if (bench.kind === 'accel') {
    if (t.speedKmh >= 100) {
      $('bench-result').textContent = `0→100 км/ч: ${state.time.toFixed(2)} с · путь ${state.s.toFixed(1)} м · передача ${t.gear}`;
      bench = null;
      return { throttle: 0, brake: 0, steer: 0 };
    }
    return { throttle: 1, brake: 0, steer: 0 };
  }
  if (bench.kind === 'brake') {
    if (state.vx <= 0.15) {
      $('bench-result').textContent = `100→0 км/ч: путь ${state.s.toFixed(1)} м за ${state.time.toFixed(2)} с · вес на перед ${bench.peakFrontPct.toFixed(0)}% · вилка ${bench.peakForkMm.toFixed(0)} мм`;
      bench = null;
      return { throttle: 0, brake: 0, steer: 0 };
    }
    return { throttle: 0, brake: 1, steer: 0 };
  }
  if (bench.kind === 'slalom') {
    if (state.time > 7) {
      $('bench-result').textContent = `Змейка завершена: пик скорости ${bench.maxSpeed.toFixed(0)} км/ч, крен и увод в графике.`;
      bench = null;
      return { throttle: 0, brake: 0, steer: 0 };
    }
    return { throttle: 0.7, brake: 0, steer: Math.sin(state.time * 2.2) };
  }
  if (bench.kind === 'jump') {
    if (state.s > nextRampS + 45 && jumpY <= 0.001) {
      $('bench-result').textContent = `Прыжок завершён: пик сжатия вилки ${bench.peakForkMm.toFixed(1)} мм (из ${(params.maxTravelM * 1000).toFixed(0)} мм).`;
      bench = null;
      return { throttle: 0, brake: 0, steer: 0 };
    }
    return { throttle: 0.85, brake: 0, steer: 0 };
  }
  if (bench.kind === 'draft') {
    if (state.time > 6) {
      $('bench-result').textContent = `Слипстрим: разгон до ${bench.maxSpeed.toFixed(1)} км/ч, мешок ${(draftSmooth * 100).toFixed(0)}%, аэро ${t.dragForceN.toFixed(0)} Н.`;
      bench = null;
      return { throttle: 0, brake: 0, steer: 0 };
    }
    return { throttle: 1, brake: 0, steer: 0 };
  }
  return null;
}

/* ---------- UI биндинги ---------- */
function syncSlidersFromParams() {
  const set = (id, outId, val, fmt) => {
    /** @type {HTMLInputElement} */ ($(id)).value = String(val);
    $(outId).textContent = fmt(val);
  };
  set('sl-mass', 'out-mass', params.massKg, (v) => String(v));
  set('sl-torque', 'out-torque', params.peakTorqueNm, (v) => String(v));
  set('sl-mu', 'out-mu', params.dryMu, (v) => Number(v).toFixed(2));
  set('sl-lean', 'out-lean', Math.round((params.maxLeanRad * 180) / Math.PI), (v) => String(v));
  set('sl-cg', 'out-cg', params.cgHeightM, (v) => Number(v).toFixed(2));
  set('sl-fk', 'out-fk', params.frontSpringK / 1000, (v) => Number(v).toFixed(1));
  set('sl-fc', 'out-fc', params.frontDamperC / 1000, (v) => Number(v).toFixed(2));
}

$('preset-select').addEventListener('change', (e) => {
  const key = /** @type {HTMLSelectElement} */ (e.target).value;
  params = { ...BIKE_PRESETS[key] };
  syncSlidersFromParams();
  rebuildRig();
  resetRun();
});

$('btn-reset').addEventListener('click', resetRun);
$('btn-pause').addEventListener('click', () => {
  paused = !paused;
  $('btn-pause').classList.toggle('active', paused);
});
$('btn-step').addEventListener('click', () => {
  paused = true;
  $('btn-pause').classList.add('active');
  stepOnce = true;
});

for (const btn of $('cam-buttons').querySelectorAll('button')) {
  btn.addEventListener('click', () => {
    camMode = btn.getAttribute('data-cam') || 'chase';
    for (const b of $('cam-buttons').querySelectorAll('button')) b.classList.toggle('active', b === btn);
  });
}

for (const btn of $('bench-buttons').querySelectorAll('button')) {
  btn.addEventListener('click', () => startBenchmark(btn.getAttribute('data-bench') || 'stop'));
}

const bindSlider = (id, outId, apply, fmt) => {
  $(id).addEventListener('input', (e) => {
    const v = Number(/** @type {HTMLInputElement} */ (e.target).value);
    apply(v);
    $(outId).textContent = fmt(v);
  });
};
bindSlider('sl-wet', 'out-wet', (v) => { wet = v; }, (v) => `${Math.round(v * 100)}%`);
bindSlider('sl-grade', 'out-grade', (v) => { roadGrade = v / 100; }, (v) => `${v > 0 ? '+' : ''}${v}%`);
bindSlider('sl-timescale', 'out-timescale', (v) => { timeScale = v; }, (v) => `${v.toFixed(1)}×`);
$('biome-select').addEventListener('change', (e) => {
  biomeId = /** @type {any} */ (/** @type {HTMLSelectElement} */ (e.target).value);
});
$('chk-shoulder').addEventListener('change', (e) => {
  onShoulder = /** @type {HTMLInputElement} */ (e.target).checked;
});
bindSlider('sl-mass', 'out-mass', (v) => { params.massKg = v; }, (v) => String(v));
bindSlider('sl-torque', 'out-torque', (v) => { params.peakTorqueNm = v; }, (v) => String(v));
bindSlider('sl-mu', 'out-mu', (v) => { params.dryMu = v; }, (v) => v.toFixed(2));
bindSlider('sl-lean', 'out-lean', (v) => { params.maxLeanRad = (v * Math.PI) / 180; }, (v) => String(v));
bindSlider('sl-cg', 'out-cg', (v) => { params.cgHeightM = v; }, (v) => v.toFixed(2));
bindSlider('sl-fk', 'out-fk', (v) => { params.frontSpringK = v * 1000; params.rearSpringK = v * 1120; }, (v) => v.toFixed(1));
bindSlider('sl-fc', 'out-fc', (v) => { params.frontDamperC = v * 1000; params.rearDamperC = v * 1120; }, (v) => v.toFixed(2));

$('chk-vectors').addEventListener('change', (e) => {
  rig.vectors.visible = /** @type {HTMLInputElement} */ (e.target).checked;
});
$('chk-truck').addEventListener('change', (e) => {
  showTruck = /** @type {HTMLInputElement} */ (e.target).checked;
  if (showTruck) truckS = state.s + 18;
});
$('chk-bumps').addEventListener('change', (e) => {
  showBumps = /** @type {HTMLInputElement} */ (e.target).checked;
});
$('chk-ramp').addEventListener('change', (e) => {
  showRamp = /** @type {HTMLInputElement} */ (e.target).checked;
});

$('glb-file').addEventListener('change', async (e) => {
  const file = /** @type {HTMLInputElement} */ (e.target).files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    const model = await loadGltfModel(url, { targetLength: params.wheelbaseM * 1.45, targetHeight: 1.18 });
    rig.setExternalModel(model);
    $('bench-result').textContent = `Загружена 3D-модель: ${file.name}`;
  } catch (err) {
    $('bench-result').textContent = `Ошибка GLB: ${err}`;
  }
});
$('btn-clear-glb').addEventListener('click', () => rig.setExternalModel(null));
$('btn-copy-json').addEventListener('click', () => {
  navigator.clipboard?.writeText(JSON.stringify(params, null, 2));
  $('bench-result').textContent = 'Параметры скопированы в буфер обмена (JSON).';
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.gas = true;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.brake = true;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = true;
  if (e.code === 'Space' && jumpY <= 0.001) {
    jumpVy = 5.4;
    jumpPitch = 0.22;
  }
  if (e.code === 'KeyR') resetRun();
  if (e.code === 'KeyP') {
    paused = !paused;
    $('btn-pause').classList.toggle('active', paused);
  }
  if (e.code === 'Period') {
    paused = true;
    $('btn-pause').classList.add('active');
    stepOnce = true;
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.gas = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.brake = false;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

syncSlidersFromParams();

/* ---------- Главный цикл ---------- */
let prevTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.05, (now - prevTime) / 1000);
  prevTime = now;
  const dt = paused ? (stepOnce ? 1 / 60 : 0) : rawDt * timeScale;
  stepOnce = false;

  if (dt > 0) {
    const auto = benchmarkInput();
    const throttle = auto ? auto.throttle : (keys.gas ? 1 : 0);
    const brake = auto ? auto.brake : (keys.brake ? 1 : 0);
    const steer = auto ? auto.steer : ((keys.right ? 1 : 0) - (keys.left ? 1 : 0));

    // Фура для слипстрима.
    let targetDraft = 0;
    if (showTruck) {
      truckS += truckSpeedMs * dt;
      if (truckS < state.s - 25) truckS = state.s + 26;
      const gapM = truckS - 5.25 - state.s;
      targetDraft = draftFromCar(state.vx * 3.6, {
        gapM,
        dLat: Math.abs(state.lat),
        halfWidth: 1.25,
        roofHeight: 3.5,
        oncoming: false,
      });
    }
    draftSmooth = stepDraft(draftSmooth, targetDraft, dt);

    // Физический контакт с миром (биом, уклон, обочина, ветер, стыки).
    const world = worldContactAt({
      biomeFrom: biomeId,
      weatherWet: wet,
      grade: roadGrade,
      curvature: 0,
      s: state.s,
      time: state.time,
      shoulderFrac: onShoulder ? 1 : 0,
    }, params.wheelbaseM);

    // Стиральная доска (дополнительные кочки 3 см каждые 4 м поверх неровностей биома).
    const extraBumpF = showBumps ? Math.sin(state.s * 1.6) * 0.03 : 0;
    const extraBumpR = showBumps ? Math.sin((state.s - params.wheelbaseM) * 1.6) * 0.03 : 0;

    // Трамплин.
    if (showRamp && jumpY <= 0.001 && state.vx > 12 && Math.abs(state.lat) < 1.8 && Math.abs(state.s - nextRampS) < 2.2) {
      jumpVy = Math.min(9.5, state.vx * 0.24);
      jumpPitch = 0.24;
      nextRampS = state.s + 120;
    }
    if (jumpY > 0 || jumpVy > 0) {
      jumpY += jumpVy * dt;
      jumpVy -= 14.5 * dt;
      jumpPitch += (-0.18 - jumpPitch) * Math.min(1, dt * 1.6);
      if (jumpY <= 0) {
        const impact = jumpVy;
        jumpY = 0;
        jumpVy = 0;
        jumpPitch = 0;
        state = applyLandingImpulse(state, impact, params);
      }
    }

    state = stepDynamics(state, {
      throttle,
      brake,
      steer,
      curvature: 0,
      wet,
      draft: draftSmooth,
      world,
      frontBumpM: world.frontBumpM + extraBumpF,
      rearBumpM: world.rearBumpM + extraBumpR,
      airborne: jumpY > 0.02,
    }, params, dt);

    // Ограничение ширины тестовой полосы ±7.5 м.
    if (Math.abs(state.lat) > 7.5) {
      state.lat = Math.sign(state.lat) * 7.5;
      state.vy *= -0.3;
    }

    rig.sync(state, params, jumpY, jumpPitch, dt, brake > 0.1 && state.vx > 0.5);
    viz.update(state.telemetry);
    updateHud(state.telemetry);
  }

  // Позиционирование байка, дороги, трамплина, фуры и камеры.
  rig.root.position.set(state.lat, 0, 0);
  roadTex.offset.y = -state.s / 10;
  roadMesh.material.roughness = 0.78 - wet * 0.55;
  rampMesh.visible = showRamp;
  rampMesh.position.z = -(nextRampS - state.s);
  truckGroup.visible = showTruck;
  truckGroup.position.set(0, 0, -(truckS - state.s));

  const bx = rig.root.position.x;
  const by = jumpY;
  if (camMode === 'side') {
    camera.position.set(bx + 4.2, 1.05 + by * 0.5, 0.3);
    camera.lookAt(bx, 0.65 + by * 0.5, 0);
  } else if (camMode === 'top') {
    camera.position.set(bx, 11.5, 2.0);
    camera.lookAt(bx, 0, -2.5);
  } else if (camMode === 'front') {
    camera.position.set(bx + 0.6, 1.15 + by * 0.5, -4.4);
    camera.lookAt(bx, 0.7 + by * 0.5, 0);
  } else {
    camera.position.set(bx * 0.85, 2.0 + by * 0.6, 4.6);
    camera.lookAt(bx, 0.85 + by * 0.4, -3.5);
  }

  renderer.render(scene, camera);
}

function updateHud(t) {
  $('t-speed').textContent = `${t.speedKmh.toFixed(1)} км/ч`;
  $('t-gear').textContent = `${t.gear === 0 ? 'N' : t.gear} · ${Math.round(t.rpm)}`;
  $('t-longg').textContent = `${t.longG >= 0 ? '+' : ''}${t.longG.toFixed(2)} g`;
  $('t-latg').textContent = `${t.latG >= 0 ? '+' : ''}${t.latG.toFixed(2)} g`;
  $('t-lean').textContent = `${t.leanDeg.toFixed(1)}°`;
  $('t-steer').textContent = `${t.steerDeg.toFixed(1)}° / ${t.slipAngleDeg.toFixed(1)}°`;
  const totalN = Math.max(1, t.frontLoadN + t.rearLoadN);
  $('t-load').textContent = `${Math.round((t.frontLoadN / totalN) * 100)}% / ${Math.round((t.rearLoadN / totalN) * 100)}%`;
  $('t-travel').textContent = `${t.frontTravelMm.toFixed(0)} / ${t.rearTravelMm.toFixed(0)} мм`;
  $('t-forces').textContent = `${Math.round(t.driveForceN)} / ${Math.round(t.dragForceN)} Н`;
  $('t-grip').textContent = `${Math.round(t.tireUtilization * 100)}% · ${t.effectiveMu.toFixed(2)}`;
  $('t-surface').textContent = t.surfaceKind;
  $('t-world').textContent = `${t.crosswindMs.toFixed(1)} м/с · ${t.gradePct >= 0 ? '+' : ''}${t.gradePct.toFixed(0)}%`;
}

requestAnimationFrame(animate);
