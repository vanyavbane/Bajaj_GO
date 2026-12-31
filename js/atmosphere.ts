import * as THREE from 'three';
import { isNightish } from './engine/sound/audio.js';
import { BIOMES, biomeIndexOf } from './engine/world/biomes.js';
import { G } from './state.js';
import { weather } from './weather.js';
import { clamp, lerp, smoothstep } from './engine/math.js';
import { paintEnvironment } from './render/environment.js';
import { getRenderFocus } from './render/focus.js';
import {
  type CloudNode,
  cloudMat,
  cloudNodes,
  stormCloudGroup,
  stormCloudMat,
  stormClouds,
  syncCloudInstances,
} from './clouds.js';
import { junctionView } from './biomeState.js';
import { drawDistanceMeters, fogEnabled, fogRangeScale } from './render/graphicsState.js';
import { setPlayerInTunnel } from './roads/roof.js';
import { hemiLight, moonBody, skyDomeMat, sunBody, sunLight, skyDome, updateSkyVisuals } from './sky.js';
import { megaStructures } from './structures.js';

export let todIsNight: boolean;
/** Время суток, доля цикла 0…1. */
export let todCycleTime = 0.38;
let heldTime: number | null = null;

/** Отладка: остановить сутки на этом времени; null — снова идут. */
export function holdTimeOfDay(time: number | null): void {
  heldTime = time;
}

const TUNNEL = biomeIndexOf('tunnel');
const FIELD = biomeIndexOf('field');
const CITY = biomeIndexOf('city');

/** Состояние суток. Рассвет встаёт между ночью и днём последнего сегмента цикла. */
export type TodState = 'day' | 'night' | 'sunset' | 'dawn';

interface TodPalette {
  top: THREE.Color;
  mid: THREE.Color;
  bot: THREE.Color;
  fog: THREE.Color;
  cloud: THREE.Color;
  storm: THREE.Color;
  /** Свечение облаков из цвета солнца/луны: тёплая подсветка заката и
   *  рассвета, слабый лунный отсвет ночью, ноль днём (0…0.3). */
  cloudGlow: number;
  sunCol: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  sunInt: number;
  hemiInt: number;
  /** Целевой уровень ночной подсветки (0 — день, 1 — ночь). lighting.ts
   *  считает свой уровень от высоты солнца; этот — сглаженная цель для UI и меню. */
  glow: number;
}

type BiomeColorKey = 'top' | 'mid' | 'bot' | 'fog' | 'cloud';

/* -------------------------------------------------------------------------
 * ПАЛИТРА ВРЕМЕНИ СУТОК
 * Источник: референс `Cover art.bmp`. Доминирующие цвета обложки:
 *   #181830 15%  #303030 13%  #486090 9%  #181818 7%  #303048 5.5%
 *   #183018 5%   #303018 4%  #304878 4%  #483030 3%
 * Характер: тёмная холодная ночь с засветкой города, низкая насыщенность,
 * без неона. Небо и туман держим в сине-серых тонах, свет — нейтрально-холодный.
 * Меняя эти значения, обновляйте docs/STYLE.md.
 * ---------------------------------------------------------------------- */
const todPalettes: Record<TodState, TodPalette> = {
  day: {
    top: new THREE.Color(0x2a5c94),
    mid: new THREE.Color(0x7fa9c9),
    bot: new THREE.Color(0xc9dae8),
    fog: new THREE.Color(0x9ab8ce),
    cloud: new THREE.Color(0xe8eef5),
    storm: new THREE.Color(0x3f4b5e),
    cloudGlow: 0,
    sunCol: new THREE.Color(0xfff0d6),
    hemiSky: new THREE.Color(0xd6e6f2),
    hemiGround: new THREE.Color(0x2b3640),
    sunInt: 2.3,
    hemiInt: 1.25,
    glow: 0,
  },
  sunset: {
    top: new THREE.Color(0x241a3a),
    mid: new THREE.Color(0xa85a68),
    bot: new THREE.Color(0xd98455),
    fog: new THREE.Color(0x8f5a68),
    cloud: new THREE.Color(0xc98a74),
    storm: new THREE.Color(0x3b2438),
    cloudGlow: 0.3,
    sunCol: new THREE.Color(0xe08a5a),
    hemiSky: new THREE.Color(0xb48c86),
    hemiGround: new THREE.Color(0x2a2320),
    sunInt: 1.65,
    hemiInt: 0.85,
    glow: 0.35,
  },
  night: {
    top: new THREE.Color(0x121a30),
    mid: new THREE.Color(0x1e2a44),
    bot: new THREE.Color(0x2c3a58),
    fog: new THREE.Color(0x1b2740),
    cloud: new THREE.Color(0x36445e),
    storm: new THREE.Color(0x10151f),
    cloudGlow: 0.06,
    sunCol: new THREE.Color(0x9aabc4),
    hemiSky: new THREE.Color(0x5a6a86),
    hemiGround: new THREE.Color(0x141a26),
    sunInt: 0.4,
    hemiInt: 0.3,
    glow: 1,
  },
  // Рассвет: холодное индиго сверху, тёплый персиковый у горизонта, фонари ещё горят.
  dawn: {
    top: new THREE.Color(0x1e2444),
    mid: new THREE.Color(0x7c6080),
    bot: new THREE.Color(0xe0a078),
    fog: new THREE.Color(0x5e5268),
    cloud: new THREE.Color(0xb498a2),
    storm: new THREE.Color(0x262134),
    cloudGlow: 0.18,
    sunCol: new THREE.Color(0xf2ad80),
    hemiSky: new THREE.Color(0x948296),
    hemiGround: new THREE.Color(0x201c24),
    sunInt: 0.75,
    hemiInt: 0.5,
    glow: 0.55,
  },
};

/* Небо локации читается из каталога, в том же порядке, что и веса биома. */
const biomeAtmos = BIOMES.map((biome) => ({
  top: new THREE.Color(biome.sky.top),
  mid: new THREE.Color(biome.sky.mid),
  bot: new THREE.Color(biome.sky.bot),
  fog: new THREE.Color(biome.sky.fog),
  cloud: new THREE.Color(biome.sky.cloud),
  fogMul: biome.sky.fogMul,
  cloudY: biome.sky.cloudY,
  cloudScale: biome.sky.cloudScale,
}));

const tintTop = new THREE.Color();
const tintMid = new THREE.Color();
const tintBot = new THREE.Color();
const tintFog = new THREE.Color();
const tintCloud = new THREE.Color();
let biomeFogMul = 1;
let biomeCloudY = 0;
let biomeCloudScale = 1;
let biomeField = 0;

function blendBiomeAtmosphere(playerS: number, roof: number): void {
  const w = G.roads.weights(playerS);
  // Тёмное небо тоннеля — только под сводом. На развязке без стен небо нейтральное, городское.
  const open = Math.max(0, w[TUNNEL] - roof);
  w[TUNNEL] -= open;
  w[CITY] += open;
  const mix = (target: THREE.Color, key: BiomeColorKey): void => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < biomeAtmos.length; i++) {
      const wi = w[i] || 0;
      if (wi <= 0) continue;
      const c = biomeAtmos[i][key];
      r += c.r * wi;
      g += c.g * wi;
      b += c.b * wi;
    }
    target.setRGB(r, g, b);
  };
  mix(tintTop, 'top');
  mix(tintMid, 'mid');
  mix(tintBot, 'bot');
  mix(tintFog, 'fog');
  mix(tintCloud, 'cloud');
  biomeFogMul = 0;
  biomeCloudY = 0;
  biomeCloudScale = 0;
  for (let i = 0; i < biomeAtmos.length; i++) {
    const wi = w[i] || 0;
    if (wi <= 0) continue;
    biomeFogMul += biomeAtmos[i].fogMul * wi;
    biomeCloudY += biomeAtmos[i].cloudY * wi;
    biomeCloudScale += biomeAtmos[i].cloudScale * wi;
  }
  if (biomeFogMul <= 0) biomeFogMul = 1;
  if (biomeCloudScale <= 0) biomeCloudScale = 1;
  biomeField = w[FIELD];
}

const FOG_BASE = 0.0024;
const skyTop = new THREE.Color();
const skyMid = new THREE.Color();
const skyBot = new THREE.Color();
const fogCol = new THREE.Color();
const stormCol = new THREE.Color();

/** Скорость, с которой поле облаков доворачивается за курсом маршрута, 1/с. */
const CLOUD_FOLLOW = 0.15;
let cloudHeading = 0;

/** Время суток: в меню стоит закат, в заезде идёт, отладка может его остановить. */
function advanceTimeOfDay(dt: number): void {
  if (heldTime !== null) todCycleTime = heldTime;
  else if (!G.started && !G.ended) todCycleTime = 0.385;
  else if (G.started && !G.ended) todCycleTime = (todCycleTime + dt * 0.0085) % 1;
  // Звуковое окружение читает тот же флаг, что и иконка времени суток.
  todIsNight = isNightish(todCycleTime);
}

/** Между какими состояниями суток время и где между ними. */
interface TodBlend {
  from: TodState;
  to: TodState;
  t: number;
}

function blendNow(): TodBlend {
  const t = todCycleTime;
  if (t < 0.4) return { from: 'day', to: 'sunset', t: smoothstep(0.25, 0.4, t) };
  if (t < 0.7) return { from: 'sunset', to: 'night', t: smoothstep(0.4, 0.55, t) };
  // Ночью палитра держится до 0.82, затем уходит в рассвет и дальше в день.
  if (t < 0.9) return { from: 'night', to: 'dawn', t: smoothstep(0.82, 0.9, t) };
  return { from: 'dawn', to: 'day', t: smoothstep(0.9, 0.98, t) };
}

/**
 * Доминирующее состояние суток: палитра, у которой доля больше половины
 * (границы — середины сегментов blendNow). Чистая функция — для меню и отладки.
 */
function todStateAt(cycleTime: number): TodState {
  const t = ((cycleTime % 1) + 1) % 1;
  if (t < 0.325) return 'day';
  if (t < 0.475) return 'sunset';
  if (t < 0.86) return 'night';
  if (t < 0.94) return 'dawn';
  return 'day';
}

/* -------------------------------------------------------------------------
 * СГЛАЖИВАНИЕ ПАЛИТРЫ
 * -------------------------------------------------------------------------
 * Цель считается из todCycleTime каждый кадр, но рисуемые значения подплывают
 * к ней: постоянная времени 0.7 с, скачки времени (отладка, hold) не щёлкают
 * небом, а размягчаются. dt = 0 — путь реплея: там время уже двигается плавно
 * покадрово, палитра ставится напрямую. Буферы — модульные, аллокаций нет.
 * ---------------------------------------------------------------------- */
const ATMO_TAU = 0.7;
const palTop = new THREE.Color();
const palMid = new THREE.Color();
const palBot = new THREE.Color();
const palFog = new THREE.Color();
const palCloud = new THREE.Color();
const palStorm = new THREE.Color();
const palSunCol = new THREE.Color();
const palHemiSky = new THREE.Color();
const palHemiGround = new THREE.Color();
const smTop = new THREE.Color();
const smMid = new THREE.Color();
const smBot = new THREE.Color();
const smFog = new THREE.Color();
const smCloud = new THREE.Color();
const smStorm = new THREE.Color();
let smCloudGlow = 0;
const smSunCol = new THREE.Color();
const smHemiSky = new THREE.Color();
const smHemiGround = new THREE.Color();
let smSunInt = 1;
let smHemiInt = 1;
let smGlow = 0;
let paletteReady = false;

function easePalette(dt: number): void {
  const blend = blendNow();
  const pf = todPalettes[blend.from];
  const pt = todPalettes[blend.to];
  // Первый кадр ставит палитру сразу; dt = 0 (реплей) тоже ставит напрямую.
  const k = !paletteReady || dt <= 0 ? 1 : 1 - Math.exp(-dt / ATMO_TAU);
  paletteReady = true;
  palTop.lerpColors(pf.top, pt.top, blend.t);
  smTop.lerp(palTop, k);
  palMid.lerpColors(pf.mid, pt.mid, blend.t);
  smMid.lerp(palMid, k);
  palBot.lerpColors(pf.bot, pt.bot, blend.t);
  smBot.lerp(palBot, k);
  palFog.lerpColors(pf.fog, pt.fog, blend.t);
  smFog.lerp(palFog, k);
  palCloud.lerpColors(pf.cloud, pt.cloud, blend.t);
  smCloud.lerp(palCloud, k);
  palStorm.lerpColors(pf.storm, pt.storm, blend.t);
  smStorm.lerp(palStorm, k);
  smCloudGlow = lerp(smCloudGlow, lerp(pf.cloudGlow, pt.cloudGlow, blend.t), k);
  palSunCol.lerpColors(pf.sunCol, pt.sunCol, blend.t);
  smSunCol.lerp(palSunCol, k);
  palHemiSky.lerpColors(pf.hemiSky, pt.hemiSky, blend.t);
  smHemiSky.lerp(palHemiSky, k);
  palHemiGround.lerpColors(pf.hemiGround, pt.hemiGround, blend.t);
  smHemiGround.lerp(palHemiGround, k);
  smSunInt = lerp(smSunInt, lerp(pf.sunInt, pt.sunInt, blend.t), k);
  smHemiInt = lerp(smHemiInt, lerp(pf.hemiInt, pt.hemiInt, blend.t), k);
  smGlow = lerp(smGlow, lerp(pf.glow, pt.glow, blend.t), k);
}

/** Камера внутри короткого тоннеля. По месту в мире: в реплее одометр у тоннелей чужой. */
function inShortTunnel(): boolean {
  const { x, z } = getRenderFocus();
  return megaStructures.some(
    (ms) =>
      ms.visible &&
      ms.userData.type === 'tunnel' &&
      Math.hypot(x - ms.position.x, z - ms.position.z) < (ms.userData.length as number) * 0.55
  );
}

/** Купол, туман и окружение: сутки × биом × дождь. sm* уже сглажены и содержат
 *  интерполяцию состояний суток; биомный оттенок и дождь накладываются здесь. */
function paintSky(storm: number): void {
  // Локация накладывает свой оттенок поверх времени суток.
  skyTop.copy(smTop).multiply(tintTop);
  skyMid.copy(smMid).multiply(tintMid);
  skyBot.copy(smBot).multiply(tintBot);
  fogCol.copy(smFog).multiply(tintFog);
  // Дождь приглушает небо и сгущает дымку, но оставляет дорогу читаемой.
  if (storm > 0.001) {
    skyTop.multiplyScalar(1 - 0.55 * storm);
    skyMid.multiplyScalar(1 - 0.45 * storm);
    skyBot.multiplyScalar(1 - 0.32 * storm);
    fogCol.multiplyScalar(1 - 0.3 * storm);
  }
  paintEnvironment(skyTop, skyMid, skyBot);

  const fog = G.scene.fog as THREE.FogExp2;
  const junction = junctionView ? 0.62 : 1;
  fog.color.copy(fogCol);
  fog.density = fogEnabled ? FOG_BASE * fogRangeScale * biomeFogMul * (1 + 0.85 * storm) * junction : 0.00001;
  const sky = skyDomeMat.uniforms;
  sky.topColor.value.copy(skyTop);
  sky.midColor.value.copy(skyMid);
  sky.botColor.value.copy(skyBot);
  sky.fogColor.value.copy(fogCol);
  sky.fogDensity.value = fogEnabled ? fog.density : 0;
  // Интенсивность IBL плавно следует за временем суток и погодой. Это меняет
  // только uniform Scene.environmentIntensity: новые варианты шейдеров и проходы
  // рендера не создаются. Ползунок envIntensity остаётся базовым множителем.
  const dayNightIbl = 1 - 0.38 * smGlow;
  const weatherIbl = 1 - 0.12 * storm;
  const userIbl = G.graphics.envIntensity / 100;
  G.scene.environmentIntensity =
    G.graphics.reflectionMode === 'off' ? 0 : userIbl * dayNightIbl * weatherIbl;
}

function paintLight(storm: number, shade: number): void {
  stormCol.copy(smStorm);
  cloudMat.color.copy(smCloud).lerp(stormCol, storm).multiply(tintCloud);
  // Свечение облаков по состоянию суток: тёплый низ заката и рассвета, слабый
  // лунный отсвет ночью (силуэты читаются, а не тонут в небе), днём ноль.
  // Дождь и тоннель гасят его вместе с остальным светом.
  cloudMat.emissive.copy(smSunCol).multiplyScalar(smCloudGlow * (1 - 0.7 * storm) * (1 - 0.85 * shade));
  stormCloudMat.color.copy(smStorm);
  stormCloudMat.opacity = storm * 0.92;

  sunLight.color.copy(smSunCol);
  sunLight.intensity = smSunInt * lerp(1 - 0.5 * storm, 0.25, shade);
  hemiLight.color.copy(smHemiSky);
  hemiLight.groundColor.copy(smHemiGround);
  hemiLight.intensity = lerp(smHemiInt * (1 + 0.18 * storm), 0.35, shade);
}

function moveSunAndMoon(px: number, pz: number, hidden: boolean): void {
  // Палитра считает 0.385 закатом, а синус без сдвига опускает солнце
  // к горизонту только к 0.5. Из-за этого старт заезда гасил окна и фонари,
  // хотя меню на тех же часах держало солнце низко. Сдвиг 0.115 совпадает
  // с этой высотой и для меню, и для заезда.
  const angle = (todCycleTime + 0.115) * Math.PI * 2;
  const sunLift = Math.sin(angle) * 140 + 35;
  const moonLift = -Math.sin(angle) * 140 + 35;
  // На малой дальности прорисовки (Low = 300 м) притягиваем светила внутрь купола и camera.far,
  // сохраняя sunLift/moonLift для порогов nightGlow и лучей.
  const horizScale = drawDistanceMeters > 0 ? Math.min(1, (drawDistanceMeters * 0.72) / 260) : 1;
  sunBody.position.set(px + Math.cos(angle) * 180 * horizScale, sunLift, pz - 260 * horizScale);
  sunBody.visible = sunLift > -10 && !hidden;
  moonBody.position.set(px - Math.cos(angle) * 180 * horizScale, moonLift, pz - 260 * horizScale);
  moonBody.visible = moonLift > -10 && !hidden;
}

/** Облака лежат впереди по курсу маршрута и медленно доворачиваются за дорогой, а не за камерой. */
function moveClouds(dt: number, focusS: number, px: number, pz: number, storm: number, hidden: boolean): void {
  let turn = G.roads.embed(focusS, 0).heading - cloudHeading;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  // Разница больше радиана бывает только после нового заезда: тогда сразу на место.
  cloudHeading += Math.abs(turn) > 1 ? turn : turn * Math.min(1, dt * CLOUD_FOLLOW);
  const fx = Math.sin(cloudHeading);
  const fz = -Math.cos(cloudHeading);
  // ox — вправо от курса, oz — вдоль: отрицательный oz впереди, как на прямой вдоль −Z.
  const drift = (cloud: CloudNode, limit: number, y: number): void => {
    const d = cloud.drift;
    d.ox += d.driftSpeed * dt;
    if (d.ox > limit) d.ox = -limit;
    cloud.position.set(px - fz * d.ox - fx * d.oz, d.oy + y, pz + fx * d.ox - fz * d.oz);
    cloud.rotation.y = -cloudHeading;
  };

  cloudNodes.forEach((cloud, i) => {
    drift(cloud, 230, biomeCloudY - 12 * storm);
    // В поле облака реже: половина слоёв скрывается.
    cloud.visible = (biomeField < 0.55 || i % 2 === 0) && !hidden;
    cloud.scale.setScalar((1 + 0.16 * storm) * biomeCloudScale);
  });
  // Грозовой слой плавно проявляется и рассеивается вместе с влажностью.
  stormCloudGroup.visible = storm > 0.015;
  if (stormCloudGroup.visible) for (const cloud of stormClouds) drift(cloud, 260, -15 * storm);
  syncCloudInstances();
}

/**
 * Снимок атмосферы текущего кадра: состояние суток и сглаженные параметры.
 * Обновляется на месте каждый кадр внутри updateAtmosphereAndTimeOfDay —
 * забирайте его из возврата функции, аллокаций нет. Цвета без биомного
 * оттенка (оттенок локации накладываются внутри отрисовки неба).
 */
export interface AtmosphereSnapshot {
  /** Доминирующее состояние суток (палитра, у которой доля больше половины). */
  state: TodState;
  /** Сглаженные цвета неба: зенит, середина, горизонт. */
  skyTop: THREE.Color;
  skyMid: THREE.Color;
  skyBot: THREE.Color;
  /** Сглаженный цвет тумана. */
  fog: THREE.Color;
  /** Сглаженный цвет облаков. */
  cloud: THREE.Color;
  /** Сглаженные интенсивности солнца и hemisphere-света. */
  sunIntensity: number;
  hemiIntensity: number;
  /** Уровень ночной подсветки, 0 — день, 1 — ночь. */
  glow: number;
}

const atmosphereSnapshot: AtmosphereSnapshot = {
  state: 'day',
  skyTop: new THREE.Color(),
  skyMid: new THREE.Color(),
  skyBot: new THREE.Color(),
  fog: new THREE.Color(),
  cloud: new THREE.Color(),
  sunIntensity: 1,
  hemiIntensity: 1,
  glow: 0,
};

// Пересечение с { state: TodState } держит TodState в публичной сигнатуре
// (knip иначе не видит его через вложенное поле интерфейса).
export function updateAtmosphereAndTimeOfDay(dt: number, playerS: number): AtmosphereSnapshot & { state: TodState } {
  advanceTimeOfDay(dt);
  const roof = G.roads.roof(playerS);
  const shade = inShortTunnel() ? 1 : roof;
  setPlayerInTunnel(shade > 0.45);
  // В тоннеле дождь не идёт (крыша), влажность на выезде плавно гасит weather.
  const storm = clamp(weather.cloud, 0, 1) * (1 - clamp((roof - 0.1) / 0.5, 0, 1));

  blendBiomeAtmosphere(playerS, roof);
  easePalette(dt);
  paintSky(storm);
  paintLight(storm, shade);

  atmosphereSnapshot.state = todStateAt(todCycleTime);
  atmosphereSnapshot.skyTop.copy(smTop);
  atmosphereSnapshot.skyMid.copy(smMid);
  atmosphereSnapshot.skyBot.copy(smBot);
  atmosphereSnapshot.fog.copy(smFog);
  atmosphereSnapshot.cloud.copy(smCloud);
  atmosphereSnapshot.sunIntensity = smSunInt;
  atmosphereSnapshot.hemiIntensity = smHemiInt;
  atmosphereSnapshot.glow = smGlow;

  const focus = getRenderFocus();
  const { x, z } = focus;
  const hidden = clamp((roof - 0.2) / 0.5, 0, 1) >= 0.98;
  skyDome.position.set(x, 0, z);
  moveSunAndMoon(x, z, hidden);
  // Купол и светила читают уже готовые позиции: звёзды, ореол, цвета дисков.
  updateSkyVisuals(smGlow);
  moveClouds(dt, focus.s, x, z, storm, hidden);
  return atmosphereSnapshot;
}
