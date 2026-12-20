import * as THREE from 'three';
import { fxRandom, runStream } from './engine/random.js';
import { thunderDelay } from './engine/sound/audio.js';
import type { WeatherState } from './game-state.d.ts';
import { G } from './state.js';

/** Случайность подсистемы «weather»: свой поток от зерна заезда. */
const weatherRandom = runStream('weather');

/* =========================================================================
 * 18. ДИНАМИЧЕСКАЯ ПОГОДА: ДОЖДЬ, ТУЧИ, МОКРАЯ ДОРОГА, МОЛНИИ
 * -------------------------------------------------------------------------
 * Модуль не создаёт объекты в кадре: капли живут в одном InstancedMesh,
 * грозовые тучи предсозданы в sky.ts. Все переходы — плавные (3–5 сек).
 * Таймеры тикают только в активном заезде; пауза/меню/гараж их морозят.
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

export function initWeather(): void {
  /* ---------- Состояние, которое читают атмосфера, свет и дорога ---------- */
  const state: WeatherState = {
    rain: 0,          // текущая сила дождя (0…1)
    cloud: 0,         // плотность грозовых туч (0…1)
    wet: 0,           // влажность дороги (0…1), сохнет медленнее
    raining: false,   // идёт ли запланированный эпизод дождя
    elapsed: 0,       // секунды активного заезда
    nextRainAt: 0,
    rainEndsAt: 0,
    flashes: [],
  };
  G.weather = state;

  /* ---------- Voxel-капли: один InstancedMesh на весь дождь ---------- */
  const dropGeo = new THREE.BoxGeometry(0.05, 1.15, 0.05);
  dropGeo.rotateX(0.13); // лёгкий наклон по направлению движения
  G.rainMat = new THREE.MeshBasicMaterial({
    color: 0xbfdcff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    fog: true,
  });
  G.rainMesh = new THREE.InstancedMesh(dropGeo, G.rainMat, MAX_DROPS);
  G.rainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  G.rainMesh.frustumCulled = false;
  G.rainMesh.castShadow = false;
  G.rainMesh.receiveShadow = false;
  G.rainMesh.count = 0;
  G.rainMesh.visible = false;
  G.scene.add(G.rainMesh);

  const dropX = new Float32Array(MAX_DROPS);
  const dropY = new Float32Array(MAX_DROPS);
  const dropZ = new Float32Array(MAX_DROPS);
  const dropVX = new Float32Array(MAX_DROPS);
  const dropVY = new Float32Array(MAX_DROPS);
  const dropVZ = new Float32Array(MAX_DROPS);
  const dropLen = new Float32Array(MAX_DROPS);
  const dummy = new THREE.Object3D();

  function seedDrops(): void {
    for (let i = 0; i < MAX_DROPS; i++) {
      dropX[i] = (fxRandom() - 0.5) * 100;
      dropY[i] = fxRandom() * 40;
      dropZ[i] = 20 - fxRandom() * 155;
      dropVX[i] = (fxRandom() - 0.5) * 2;
      dropVY[i] = -50 - fxRandom() * 20;
      dropVZ[i] = -5 - fxRandom() * 5;
      dropLen[i] = 0.65 + fxRandom() * 0.9;
    }
  }
  seedDrops();

  function respawnDrop(i: number, px: number, pz: number, groundY: number): void {
    dropX[i] = px + (fxRandom() - 0.5) * 100;
    dropY[i] = groundY + 20 + fxRandom() * 26;
    dropZ[i] = pz + 16 - fxRandom() * 156;
    // Скорость сохраняем, чтобы каждая капля падала стабильно.
  }

  const flashEl = document.getElementById('lightning-flash');

  /* ---------- Расписание дождя ---------- */
  function scheduleFirst(): void {
    state.nextRainAt = FIRST_MIN + weatherRandom() * (FIRST_MAX - FIRST_MIN);
  }
  scheduleFirst();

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
      if (flashT < 0.05) op = 0.20 * (flashT / 0.05);
      else if (flashT < 0.10) op = 0.05;
      else if (flashT < 0.16) op = 0.15;
      else op = Math.max(0, 0.15 * (1 - (flashT - 0.16) / 0.16));
      if (flashEl) flashEl.style.opacity = op.toFixed(3);
      if (flashT > 0.34) {
        flashT = -1;
        if (flashEl) flashEl.style.opacity = '0';
      }
    }
    if (thunderAt >= 0) {
      thunderAt -= dt;
      if (thunderAt < 0) {
        thunderAt = -1;
        G.playThunder();
      }
    }
  }

  /* ---------- Дорога: влажный асфальт ---------- */
  let wetPaint = Number.NaN;
  let envPaint = Number.NaN;

  function applyRoadWetness(): void {
    // Мочим всё покрытие: материалы асфальта всех видимых дорог.
    const mats = G.roadWetMats && G.roadWetMats.length
      ? G.roadWetMats
      : G.M && G.M.road
        ? [G.M.road]
        : [];
    if (!mats.length) return;
    const road = mats[0];
    const baseRough = (road.userData.baseRoughness as number | undefined) ?? 0.86;
    const baseMetal = (road.userData.baseMetalness as number | undefined) ?? 0.04;
    const baseEnv = (road.userData.baseEnvIntensity as number | undefined) ?? road.envMapIntensity ?? 0.35;
    road.userData.baseRoughness = baseRough;
    road.userData.baseMetalness = baseMetal;
    road.userData.baseEnvIntensity = baseEnv;
    // Базовый цвет запоминаем один раз: в дождь асфальт темнеет,
    // а не светлеет от буста окружения.
    if (!road.userData.baseColor) road.userData.baseColor = road.color.clone();
    const baseColor = road.userData.baseColor as THREE.Color;

    const w = state.wet;
    if (w === wetPaint && baseEnv === envPaint) return;
    wetPaint = w;
    envPaint = baseEnv;
    for (const mat of mats) {
      mat.roughness = baseRough - 0.44 * w;
      mat.metalness = baseMetal + 0.22 * w;
      // Еле заметное отражение неба: умеренный буст плюс затемнение цвета,
      // иначе полотно просто белеет.
      mat.envMapIntensity = baseEnv * (1 + 0.45 * w);
      mat.color.copy(baseColor).multiplyScalar(1 - 0.35 * w);
    }

    // Тротуар мочится тем же источником влаги, без второго блока в атмосфере.
    const walk = G.M && G.M.sidewalk;
    if (walk instanceof THREE.MeshStandardMaterial) {
      if (walk.userData.baseRoughness == null) walk.userData.baseRoughness = walk.roughness;
      if (!walk.userData.baseColor) walk.userData.baseColor = walk.color.clone();
      const walkWet = Math.max(w, state.rain * 0.85);
      const baseWalkRough = walk.userData.baseRoughness as number;
      walk.roughness = baseWalkRough - (baseWalkRough - 0.45) * walkWet * 0.7;
      walk.color.copy(walk.userData.baseColor as THREE.Color).multiplyScalar(1 - 0.12 * walkWet);
    }
  }

  /* ---------- Капли вокруг игрока ---------- */
  function updateDrops(dt: number): void {
    const mesh = G.rainMesh;
    const active = Math.min(MAX_DROPS, Math.round(MAX_DROPS * state.rain));
    mesh.visible = active > 0;
    mesh.count = active;
    if (active <= 0) return;

    const bike = G.bikeRoot;
    const px = bike ? bike.position.x : 0;
    const pz = bike ? bike.position.z : 0;
    const groundY = bike ? bike.position.y : 0;

    for (let i = 0; i < active; i++) {
      dropX[i] += dropVX[i] * dt;
      dropY[i] += dropVY[i] * dt;
      dropZ[i] += dropVZ[i] * dt;

      if (
        dropY[i] < groundY - 1.5
        || dropZ[i] > pz + 20
        || dropZ[i] < pz - 165
        || Math.abs(dropX[i] - px) > 58
      ) {
        respawnDrop(i, px, pz, groundY);
      }

      dummy.position.set(dropX[i], dropY[i], dropZ[i]);
      dummy.scale.set(1, dropLen[i], 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  /* ---------- Публичный сброс для старта/меню/аварии ---------- */
  function resetWeather(): void {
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
    if (flashEl) flashEl.style.opacity = '0';
    if (G.rainMesh) {
      G.rainMesh.count = 0;
      G.rainMesh.visible = false;
    }
    if (G.stormCloudGroup) G.stormCloudGroup.visible = false;
    if (G.stormCloudMat) G.stormCloudMat.opacity = 0;
    applyRoadWetness();
    G.setRainSound(0);
  }
  G.resetWeather = resetWeather;

  /* ---------- Кадровое обновление ---------- */
  function applyWeatherHold(): boolean {
    const hold = G.weatherHold;
    if (hold !== 'clear' && hold !== 'cloud' && hold !== 'rain') return false;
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
    if (flashEl) flashEl.style.opacity = '0';
    return true;
  }

  function updateWeather(dt: number): void {
    // Отладочная страница выбирает погоду сама и не отдаёт её расписанию.
    if (applyWeatherHold()) {
      updateDrops(dt);
      applyRoadWetness();
      G.setRainSound(state.rain);
      return;
    }

    // Расписание и молнии живут только в активном заезде.
    const inTunnel = !!(G.inTunnel || (G.tunnelBiomeWeight || 0) > 0.45);

    // В тоннеле дождь и молнии не запускаются, а дорога постепенно подсыхает.
    if (G.started && !G.ended && !G.paused && !G.uiModal) {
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
    // Внутри тоннеля дорога постепенно подсыхает (крыша), снаружи — обычная логика.
    const wetTarget = inTunnel ? 0 : target;
    state.wet = approach(state.wet, wetTarget, wetStep);

    updateDrops(dt);
    updateFlash(dt);
    applyRoadWetness();

    G.setRainSound(state.rain);
  }
  G.updateWeather = updateWeather;
}
