import * as THREE from 'three';
import { fxRandom, runStream } from './engine/random.js';
import { thunderDelay } from './engine/sound/audio.js';
import type { WeatherState } from './game-state.d.ts';
import { G } from './state.js';
import { playThunder, setRain } from './audio/weather.js';
import { stormCloudGroup, stormCloudMat } from './clouds.js';
import { getRenderFocus } from './render/focus.js';
import { playerInTunnel } from './roads/roof.js';
import { roadDryState, wetAsphalt } from './roadSurface/materials.js';

/** Случайность подсистемы «weather»: свой поток от зерна заезда. */
const weatherRandom = runStream('weather');

/* =========================================================================
 * 18. ДИНАМИЧЕСКАЯ ПОГОДА: ДОЖДЬ, ТУЧИ, МОКРАЯ ДОРОГА, МОЛНИИ
 * -------------------------------------------------------------------------
 * Модуль не создаёт объекты в кадре: капли живут в одном InstancedMesh,
 * грозовые тучи предсозданы в sky.ts. Все переходы — плавные (3–5 сек).
 * Расписание тикает только в заезде; после аварии начатый дождь идёт дальше.
 * ========================================================================= */

const RAIN_MIN = 25;
const RAIN_MAX = 65;
const GAP_MIN = 90;
const FIRST_MIN = 30;
const FIRST_MAX = 60;
const FADE_IN = 3.6;
const CLOUD_FADE = 4.2;
const DRY_RATE = 9.5;
const MAX_DROPS = 1000;

function approach(current: number, target: number, step: number): number {
  if (current < target) return Math.min(target, current + step);
  if (current > target) return Math.max(target, current - step);
  return target;
}

/* ---------- Состояние, которое читают атмосфера, свет и дорога ---------- */
/** Состояние погоды: его читают атмосфера, свет, дорога и физика. */
export const weather: WeatherState = {
  rain: 0, // текущая сила дождя (0…1)
  cloud: 0, // плотность грозовых туч (0…1)
  wet: 0, // влажность дороги (0…1), сохнет медленнее
  raining: false, // идёт ли запланированный эпизод дождя
  elapsed: 0, // секунды активного заезда
  nextRainAt: 0,
  rainEndsAt: 0,
  flashes: [],
  hold: null,
};
const state = weather;

/* ---------- Voxel-капли: один InstancedMesh на весь дождь ---------- */
const dropGeo = new THREE.BoxGeometry(0.05, 1.15, 0.05);
dropGeo.rotateX(0.13); // наклон по ветру: он в мире один и тот же, куда бы ни повернула дорога
const rainMat = new THREE.ShaderMaterial({
  uniforms: {
    uColor: { value: new THREE.Color(0xbfdcff) },
    uOpacity: { value: 0.55 },
    tDepth: { value: null },
    uNear: { value: 0.1 },
    uFar: { value: 560 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uSoftDistance: { value: 0.7 },
  },
  vertexShader: `
    varying float vViewDepth;
    #include <fog_pars_vertex>
    void main() {
      vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      vViewDepth = -mvPosition.z;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform sampler2D tDepth;
    uniform float uNear;
    uniform float uFar;
    uniform vec2 uResolution;
    uniform float uSoftDistance;
    varying float vViewDepth;
    #include <fog_pars_fragment>
    float linearDepth(float depth01) {
      return (uNear * uFar) / (uFar - (uFar - uNear) * depth01);
    }
    void main() {
      vec2 uv = gl_FragCoord.xy / uResolution;
      float sceneDepth = linearDepth(texture2D(tDepth, uv).x);
      float softFade = clamp((sceneDepth - vViewDepth) / max(0.001, uSoftDistance), 0.0, 1.0);
      float alpha = uOpacity * softFade;
      if (alpha < 0.003) discard;
      gl_FragColor = vec4(uColor, alpha);
      #include <fog_fragment>
      gl_FragColor.rgb *= alpha;
      #include <colorspace_fragment>
    }
  `,
  transparent: true,
  premultipliedAlpha: true,
  depthWrite: false,
  depthTest: false,
  fog: true,
  toneMapped: false,
});
export const rainMesh = new THREE.InstancedMesh(dropGeo, rainMat, MAX_DROPS);
rainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
rainMesh.layers.set(2);
rainMesh.frustumCulled = false;
rainMesh.castShadow = false;
rainMesh.receiveShadow = false;
rainMesh.count = 0;
rainMesh.visible = false;
for (let i = 0; i < MAX_DROPS; i++) rainMesh.setMatrixAt(i, new THREE.Matrix4());

const dropX = new Float32Array(MAX_DROPS);
const dropY = new Float32Array(MAX_DROPS);
const dropZ = new Float32Array(MAX_DROPS);
const dropVX = new Float32Array(MAX_DROPS);
const dropVY = new Float32Array(MAX_DROPS);
const dropVZ = new Float32Array(MAX_DROPS);
const dropLen = new Float32Array(MAX_DROPS);

/** Коробка дождя вокруг байка, метры: вдоль курса, в обе стороны и по высоте. */
const RAIN_BACK_M = 20;
const RAIN_LENGTH_M = 155;
const RAIN_WIDTH_M = 100;
const RAIN_HEIGHT_M = 42;
/** Капли исчезают чуть ниже дороги. */
const RAIN_FLOOR_M = -1.5;

function seedDrops(): void {
  for (let i = 0; i < MAX_DROPS; i++) {
    dropX[i] = fxRandom() * RAIN_LENGTH_M;
    dropY[i] = fxRandom() * RAIN_HEIGHT_M;
    dropZ[i] = fxRandom() * RAIN_LENGTH_M;
    dropVX[i] = (fxRandom() - 0.5) * 2;
    dropVY[i] = -50 - fxRandom() * 20;
    dropVZ[i] = -5 - fxRandom() * 5;
    dropLen[i] = 0.65 + fxRandom() * 0.9;
  }
}

/** Сколько прибавить к v, чтобы попасть в отрезок [from, from + size): целое число размеров. */
const wrapBy = (v: number, from: number, size: number): number => -Math.floor((v - from) / size) * size;

let flashEl!: HTMLElement;

/* ---------- Расписание дождя ---------- */
function scheduleFirst(): void {
  state.nextRainAt = FIRST_MIN + weatherRandom() * (FIRST_MAX - FIRST_MIN);
}

function beginRain(): void {
  state.raining = true;
  const duration = RAIN_MIN + weatherRandom() * (RAIN_MAX - RAIN_MIN);
  state.rainEndsAt = state.elapsed + duration;

  // 1–2 редкие вспышки за эпизод, не в первые секунды.
  state.flashes.length = 0;
  const count = weatherRandom() < 0.6 ? 1 : 2;
  for (let i = 0; i < count; i++) {
    state.flashes.push({
      at: state.elapsed + 5 + weatherRandom() * Math.max(1, duration - 9),
      fired: false,
    });
  }
  state.flashes.sort((a, b) => a.at - b.at);
}

function endRain(): void {
  state.raining = false;
  // Не чаще, чем раз в 90 секунд после окончания предыдущего эпизода.
  state.nextRainAt = state.elapsed + GAP_MIN + weatherRandom() * 25;
}

/* ---------- Молнии и гром ---------- */
let flashT = -1;
let thunderAt = -1;

function triggerFlash(): void {
  flashT = 0;
  thunderAt = thunderDelay();
}

function updateFlash(dt: number): void {
  if (flashT >= 0) {
    flashT += dt;
    let op = 0;
    if (flashT < 0.05) op = 0.2 * (flashT / 0.05);
    else if (flashT < 0.1) op = 0.05;
    else if (flashT < 0.16) op = 0.15;
    else op = Math.max(0, 0.15 * (1 - (flashT - 0.16) / 0.16));
    flashEl.style.opacity = op.toFixed(3);
    if (flashT > 0.34) {
      flashT = -1;
      flashEl.style.opacity = '0';
    }
  }
  if (thunderAt >= 0) {
    thunderAt -= dt;
    if (thunderAt < 0) {
      thunderAt = -1;
      playThunder();
    }
  }
}

/* ---------- Дорога: влажный асфальт ---------- */
/** Сухие базовые значения асфальта и тротуара (без клонирования материалов и удержания старых текстур). */
let dryRoadMetalness = 0.04;
const dryRoadColor = new THREE.Color(0xffffff);
let dryWalkRoughness = 0.92;
const dryWalkColor = new THREE.Color(0xffffff);
/** Отражение неба на сухом асфальте: зависит от графики. */
let dryRoadEnv = 0;
let paintedWet = Number.NaN;
let paintedDryVersion = -1;

/** Мочит все дороги и тротуар; материалы трогает, только когда влажность или базовый roughness изменились. */
function applyRoadWetness(): void {
  const w = state.wet;
  if (w === paintedWet && roadDryState.version === paintedDryVersion) return;
  paintedWet = w;
  paintedDryVersion = roadDryState.version;
  const baseRoughness = roadDryState.roughness;
  for (const mat of wetAsphalt) {
    mat.roughness = Math.max(0.08, baseRoughness - 0.44 * w);
    mat.metalness = dryRoadMetalness + 0.22 * w;
    // Еле заметное отражение неба: умеренный буст плюс затемнение цвета,
    // иначе полотно просто белеет.
    mat.envMapIntensity = dryRoadEnv * (1 + 0.45 * w);
    mat.color.copy(dryRoadColor).multiplyScalar(1 - 0.35 * w);
  }
  const { sidewalk } = G.M;
  // На слабой графике тротуар — Lambert: он только темнеет.
  if (sidewalk instanceof THREE.MeshStandardMaterial) {
    sidewalk.roughness = dryWalkRoughness - (dryWalkRoughness - 0.45) * w * 0.7;
  }
  sidewalk.color.copy(dryWalkColor).multiplyScalar(1 - 0.12 * w);
}

/** Настройки графики сменили силу отражений: влажность накладывается поверх новой. */
export function setDryRoadEnv(intensity: number): void {
  dryRoadEnv = intensity;
  paintedWet = Number.NaN;
  applyRoadWetness();
}

/* ---------- Капли вокруг игрока ---------- */
function updateDrops(dt: number): void {
  const active = Math.round(MAX_DROPS * state.rain);
  rainMesh.visible = active > 0;
  rainMesh.count = active;
  if (!active) return;

  const focus = getRenderFocus();
  const { x: px, y: py, z: pz, fx, fz } = focus;
  const matrices = rainMesh.instanceMatrix.array;

  for (let i = 0; i < active; i++) {
    dropX[i] += dropVX[i] * dt;
    dropY[i] += dropVY[i] * dt;
    dropZ[i] += dropVZ[i] * dt;
    // Коробка едет и поворачивает вместе с байком; капля, вышедшая через одну
    // грань, входит через противоположную, и дождь везде одинаково густой.
    const dx = dropX[i] - px;
    const dz = dropZ[i] - pz;
    const along = wrapBy(dx * fx + dz * fz, -RAIN_BACK_M, RAIN_LENGTH_M);
    const across = wrapBy(dz * fx - dx * fz, -RAIN_WIDTH_M / 2, RAIN_WIDTH_M);
    dropX[i] += along * fx - across * fz;
    dropZ[i] += along * fz + across * fx;
    dropY[i] += wrapBy(dropY[i], py + RAIN_FLOOR_M, RAIN_HEIGHT_M);
    // Капля не поворачивается: в матрице меняются только длина и место.
    const at = i * 16;
    matrices[at + 5] = dropLen[i];
    matrices[at + 12] = dropX[i];
    matrices[at + 13] = dropY[i];
    matrices[at + 14] = dropZ[i];
  }
  rainMesh.instanceMatrix.needsUpdate = true;
}

/* ---------- Публичный сброс для старта и меню ---------- */
export function resetWeather(): void {
  state.raining = false;
  state.elapsed = 0;
  state.rainEndsAt = 0;
  state.flashes.length = 0;
  state.rain = 0;
  state.cloud = 0;
  state.wet = 0;
  flashT = -1;
  thunderAt = -1;
  scheduleFirst();
  flashEl.style.opacity = '0';
  rainMesh.count = 0;
  rainMesh.visible = false;
  stormCloudGroup.visible = false;
  stormCloudMat.opacity = 0;
  applyRoadWetness();
  setRain(0);
}

/* ---------- Кадровое обновление ---------- */
function applyWeatherHold(): boolean {
  const hold = state.hold;
  if (!hold) return false;
  const rain = hold === 'rain';
  state.raining = rain;
  state.rain = rain ? 1 : 0;
  state.cloud = hold === 'clear' ? 0 : 1;
  state.wet = rain ? 1 : 0;
  state.flashes.length = 0;
  state.rainEndsAt = rain ? 1e12 : 0;
  state.nextRainAt = rain ? 0 : 1e12;
  flashT = -1;
  thunderAt = -1;
  flashEl.style.opacity = '0';
  return true;
}

/** Обновляет только визуал дождя и мокрого асфальта без расписания и звука (для реплея). */
export function syncWeatherVisuals(dt: number): void {
  updateDrops(dt);
  applyRoadWetness();
}

export function updateWeather(dt: number): void {
  // Отладочная страница выбирает погоду сама и не отдаёт её расписанию.
  if (applyWeatherHold()) {
    updateDrops(dt);
    applyRoadWetness();
    setRain(state.rain);
    return;
  }

  // Расписание и молнии живут только в активном заезде.
  const inTunnel = playerInTunnel;

  // В тоннеле дождь и молнии не запускаются, а дорога постепенно подсыхает.
  if (G.started) {
    state.elapsed += dt;

    if (!state.raining && !inTunnel && state.elapsed >= state.nextRainAt) beginRain();

    if (state.raining) {
      if (!inTunnel) {
        for (const f of state.flashes) {
          if (!f.fired && state.elapsed >= f.at) {
            f.fired = true;
            triggerFlash();
          }
        }
      }
      if (state.elapsed >= state.rainEndsAt) endRain();
    }
  }
  const target = state.raining && !inTunnel ? 1 : 0;
  const rainStep = dt / FADE_IN;
  const cloudStep = dt / CLOUD_FADE;
  const wetStep = dt / (target > state.wet ? FADE_IN : DRY_RATE);

  state.rain = approach(state.rain, target, rainStep);
  state.cloud = approach(state.cloud, inTunnel ? Math.min(state.cloud, 0.25) : target, cloudStep);
  state.wet = approach(state.wet, target, wetStep);

  updateDrops(dt);
  updateFlash(dt);
  applyRoadWetness();

  setRain(state.rain);
}

/** Капли в сцене, первое расписание дождя. Порядок вызовов случайности — как раньше. */
export function initWeather(): void {
  G.scene.add(rainMesh);
  seedDrops();
  flashEl = G.$('lightning-flash');
  roadDryState.roughness = G.M.road.roughness;
  dryRoadMetalness = G.M.road.metalness;
  dryRoadColor.copy(G.M.road.color);
  if (G.M.sidewalk instanceof THREE.MeshStandardMaterial) dryWalkRoughness = G.M.sidewalk.roughness;
  dryWalkColor.copy(G.M.sidewalk.color);
  scheduleFirst();
}
