import * as THREE from 'three';
import { isNightish } from './engine/sound/audio.js';
import { BIOMES, biomeIndexOf } from './engine/world/biomes.js';
import { G } from './state.js';
import { weather } from './weather.js';
import { clamp, lerp, smoothstep } from './engine/math.js';
import { paintEnvironment } from './render/environment.js';
import { cloudMat, cloudNodes, stormCloudGroup, stormCloudMat, stormClouds, syncCloudInstances } from './clouds.js';
import { junctionView } from './biomeState.js';
import { fogEnabled, fogRangeScale } from './render/graphicsState.js';
import { setPlayerInTunnel } from './roads/roof.js';
import { hemiLight, moonBody, skyDomeMat, sunBody, sunLight, skyDome } from './sky.js';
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

interface TodPalette {
  top: THREE.Color;
  mid: THREE.Color;
  bot: THREE.Color;
  fog: THREE.Color;
  cloud: THREE.Color;
  storm: THREE.Color;
  sunCol: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  sunInt: number;
  hemiInt: number;
}

type BiomeColorKey = 'top' | 'mid' | 'bot' | 'fog' | 'cloud';

/** Шаги, которые собирает init вместе с мешами и текстурами (живые привязки ESM). */
export let updateAtmosphereAndTimeOfDay: (dt: number, playerS: number) => void = () => {
  throw new Error('updateAtmosphereAndTimeOfDay: модуль не инициализирован');
};

export function initAtmosphere(): void {
  /* =========================================================================
   * 12. СМЕНА ВРЕМЕНИ СУТОК (И ЗАКАТНАЯ СЦЕНА ДЛЯ ГЛАВНОГО МЕНЮ)
   * ========================================================================= */
  /* -------------------------------------------------------------------------
   * ПАЛИТРА ВРЕМЕНИ СУТОК
   * Источник: референс `Cover art.bmp`. Доминирующие цвета обложки:
   *   #181830 15%  #303030 13%  #486090 9%  #181818 7%  #303048 5.5%
   *   #183018 5%   #303018 4%  #304878 4%  #483030 3%
   * Характер: тёмная холодная ночь с засветкой города, низкая насыщенность,
   * без неона. Небо и туман держим в сине-серых тонах, свет — нейтрально-холодный.
   * Меняя эти значения, обновляйте docs/STYLE.md.
   * ---------------------------------------------------------------------- */
  const todPalettes: Record<'day' | 'sunset' | 'night', TodPalette> = {
    day: {
      top: new THREE.Color(0x2a5c94),
      mid: new THREE.Color(0x7fa9c9),
      bot: new THREE.Color(0xc9dae8),
      fog: new THREE.Color(0x9ab8ce),
      cloud: new THREE.Color(0xe8eef5),
      storm: new THREE.Color(0x3f4b5e),
      sunCol: new THREE.Color(0xfff0d6),
      hemiSky: new THREE.Color(0xd6e6f2),
      hemiGround: new THREE.Color(0x2b3640),
      sunInt: 2.3,
      hemiInt: 1.25,
    },
    sunset: {
      top: new THREE.Color(0x241a3a),
      mid: new THREE.Color(0xa85a68),
      bot: new THREE.Color(0xd98455),
      fog: new THREE.Color(0x8f5a68),
      cloud: new THREE.Color(0xc98a74),
      storm: new THREE.Color(0x3b2438),
      sunCol: new THREE.Color(0xe08a5a),
      hemiSky: new THREE.Color(0xb48c86),
      hemiGround: new THREE.Color(0x2a2320),
      sunInt: 1.65,
      hemiInt: 0.85,
    },
    night: {
      top: new THREE.Color(0x121a30),
      mid: new THREE.Color(0x1e2a44),
      bot: new THREE.Color(0x2c3a58),
      fog: new THREE.Color(0x1b2740),
      cloud: new THREE.Color(0x36445e),
      storm: new THREE.Color(0x10151f),
      sunCol: new THREE.Color(0x9aabc4),
      hemiSky: new THREE.Color(0x5a6a86),
      hemiGround: new THREE.Color(0x141a26),
      sunInt: 0.4,
      hemiInt: 0.3,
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

  const _tintTop = new THREE.Color();
  const _tintMid = new THREE.Color();
  const _tintBot = new THREE.Color();
  const _tintFog = new THREE.Color();
  const _tintCloud = new THREE.Color();
  let _biomeFogMul = 1;
  let _biomeCloudY = 0;
  let _biomeCloudScale = 1;
  let _biomeField = 0;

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
    mix(_tintTop, 'top');
    mix(_tintMid, 'mid');
    mix(_tintBot, 'bot');
    mix(_tintFog, 'fog');
    mix(_tintCloud, 'cloud');
    _biomeFogMul = 0;
    _biomeCloudY = 0;
    _biomeCloudScale = 0;
    for (let i = 0; i < biomeAtmos.length; i++) {
      const wi = w[i] || 0;
      if (wi <= 0) continue;
      _biomeFogMul += biomeAtmos[i].fogMul * wi;
      _biomeCloudY += biomeAtmos[i].cloudY * wi;
      _biomeCloudScale += biomeAtmos[i].cloudScale * wi;
    }
    if (_biomeFogMul <= 0) _biomeFogMul = 1;
    if (_biomeCloudScale <= 0) _biomeCloudScale = 1;
    _biomeField = w[FIELD];
  }

  const FOG_BASE = 0.0024;
  const _skyTop = new THREE.Color();
  const _skyMid = new THREE.Color();
  const _skyBot = new THREE.Color();
  const _fogCol = new THREE.Color();
  const _cloudBase = new THREE.Color();
  const _stormCol = new THREE.Color();

  /** Скорость, с которой поле облаков доворачивается за курсом маршрута, 1/с. */
  const CLOUD_FOLLOW = 0.15;
  let cloudHeading = 0;

  function updateAtmosphereAndTimeOfDayImpl(dt: number, playerS: number): void {
    // Отладочная страница держит сутки на месте: цикл и меню их не сдвигают.
    if (heldTime !== null) {
      todCycleTime = heldTime;
    } else if (!G.started && !G.ended) {
      todCycleTime = 0.385;
    } else if (G.started && !G.ended) {
      todCycleTime = (todCycleTime + dt * 0.0085) % 1;
    }

    let pA: TodPalette;
    let pB: TodPalette;
    let t: number;
    if (todCycleTime < 0.4) {
      pA = todPalettes.day;
      pB = todPalettes.sunset;
      t = smoothstep(0.25, 0.4, todCycleTime);
    } else if (todCycleTime < 0.7) {
      pA = todPalettes.sunset;
      pB = todPalettes.night;
      t = smoothstep(0.4, 0.55, todCycleTime);
    } else {
      pA = todPalettes.night;
      pB = todPalettes.day;
      t = smoothstep(0.82, 0.98, todCycleTime);
    }
    // Звуковое окружение читает тот же флаг, что и иконка времени суток.
    todIsNight = isNightish(todCycleTime);

    let shortTunnel = false;
    for (const ms of megaStructures) {
      if (ms.visible === false) continue;
      if (
        ms.userData.type === 'tunnel' &&
        Math.abs(playerS - (ms.userData.s as number)) < (ms.userData.length as number) * 0.55
      ) {
        shortTunnel = true;
        break;
      }
    }
    const roof = G.roads.roof(playerS);
    const shade = shortTunnel ? 1 : roof;
    setPlayerInTunnel(shade > 0.45);

    // В тоннеле дождь не идёт (крыша/потолок), но влажность на выезде гасим плавно через weather.
    const wcRaw = clamp(weather.cloud, 0, 1);
    const wc = wcRaw * (1 - clamp((roof - 0.1) / 0.5, 0, 1));

    _skyTop.copy(pA.top).lerp(pB.top, t);
    _skyMid.copy(pA.mid).lerp(pB.mid, t);
    _skyBot.copy(pA.bot).lerp(pB.bot, t);
    _fogCol.copy(pA.fog).lerp(pB.fog, t);

    // Локация накладывает свой оттенок поверх времени суток.
    blendBiomeAtmosphere(playerS, roof);
    _skyTop.multiply(_tintTop);
    _skyMid.multiply(_tintMid);
    _skyBot.multiply(_tintBot);
    _fogCol.multiply(_tintFog);

    // Дождь приглушает небо и сгущает дымку, но оставляет дорогу читаемой.
    if (wc > 0.001) {
      _skyTop.multiplyScalar(1 - 0.55 * wc);
      _skyMid.multiplyScalar(1 - 0.45 * wc);
      _skyBot.multiplyScalar(1 - 0.32 * wc);
      _fogCol.multiplyScalar(1 - 0.3 * wc);
    }

    skyDomeMat.uniforms.topColor.value.copy(_skyTop);
    skyDomeMat.uniforms.midColor.value.copy(_skyMid);
    skyDomeMat.uniforms.botColor.value.copy(_skyBot);
    paintEnvironment(_skyTop, _skyMid, _skyBot);
    const fog = G.scene.fog as THREE.FogExp2;
    fog.color.copy(_fogCol);
    const junction = junctionView ? 0.62 : 1;
    const rangeScale = fogRangeScale || 1;
    const fogOn = fogEnabled !== false;
    fog.density = fogOn ? FOG_BASE * rangeScale * _biomeFogMul * (1 + 0.85 * wc) * junction : 0.00001;
    if (skyDomeMat.uniforms.fogColor) {
      skyDomeMat.uniforms.fogColor.value.copy(_fogCol);
      skyDomeMat.uniforms.fogDensity.value = fogOn ? fog.density : 0;
    }
    const envMul = Math.max(0, ((G.graphics && G.graphics.envIntensity) ?? 100) / 100);
    if ('environmentIntensity' in G.scene) G.scene.environmentIntensity = envMul;

    _cloudBase.copy(pA.cloud).lerp(pB.cloud, t);
    _stormCol.copy(pA.storm).lerp(pB.storm, t);
    cloudMat.color.copy(_cloudBase).lerp(_stormCol, wc).multiply(_tintCloud);
    if (stormCloudMat) {
      stormCloudMat.color.copy(_stormCol);
      stormCloudMat.opacity = wc * 0.92;
    }

    sunLight.color.copy(pA.sunCol).lerp(pB.sunCol, t);
    hemiLight.color.copy(pA.hemiSky).lerp(pB.hemiSky, t);
    hemiLight.groundColor.copy(pA.hemiGround).lerp(pB.hemiGround, t);

    const baseSunInt = lerp(pA.sunInt, pB.sunInt, t);
    sunLight.intensity = baseSunInt * lerp(1 - 0.5 * wc, 0.25, shade);
    hemiLight.intensity = lerp(lerp(pA.hemiInt, pB.hemiInt, t) * (1 + 0.18 * wc), 0.35, shade);

    const px = G.bikeRoot.position.x;
    const pz = G.bikeRoot.position.z;
    skyDome.position.set(px, 0, pz);
    // Облака лежат впереди по курсу маршрута. После поворота на съезде поле облаков
    // медленно доворачивается за дорогой, а не крутится вместе с камерой.
    const routeHeading = G.roads ? G.roads.embed(G.playerS, 0).heading : 0;
    let turn = routeHeading - cloudHeading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    // Разница больше радиана бывает только после нового заезда: тогда сразу на место.
    cloudHeading += Math.abs(turn) > 1 ? turn : turn * Math.min(1, dt * CLOUD_FOLLOW);
    const cfx = Math.sin(cloudHeading);
    const cfz = -Math.cos(cloudHeading);
    // ox — вправо от курса, oz — вдоль: отрицательный oz впереди, как на прямой вдоль −Z.
    const cloudAt = (ox: number, oz: number): [number, number] => [px + -cfz * ox - cfx * oz, pz + cfx * ox - cfz * oz];

    // Палитра считает 0.385 закатом, а синус без сдвига опускает солнце
    // к горизонту только к 0.5. Из-за этого старт заезда гасил окна и фонари,
    // хотя меню на тех же часах держало солнце низко. Сдвиг 0.115 совпадает
    // с этой высотой и для меню, и для заезда.
    const sunAngle = (todCycleTime + 0.115) * Math.PI * 2;
    const sunLift = Math.sin(sunAngle) * 140 + 35;
    const moonLift = -Math.sin(sunAngle) * 140 + 35;
    const tunnelHide = clamp((roof - 0.2) / 0.5, 0, 1);
    sunBody.position.set(px + Math.cos(sunAngle) * 180, sunLift, pz - 260);
    sunBody.visible = sunLift > -10 && tunnelHide < 0.98;
    moonBody.position.set(px - Math.cos(sunAngle) * 180, moonLift, pz - 260);
    moonBody.visible = moonLift > -10 && tunnelHide < 0.98;

    for (let ci = 0; ci < cloudNodes.length; ci++) {
      const c = cloudNodes[ci];
      c.drift.ox += c.drift.driftSpeed * dt;
      if (c.drift.ox > 230) c.drift.ox = -230;
      // В поле облака реже: половина слоёв скрывается.
      c.visible = (_biomeField < 0.55 || ci % 2 === 0) && tunnelHide < 0.98;
      const [cx, cz] = cloudAt(c.drift.ox, c.drift.oz);
      c.position.set(cx, c.drift.oy - 12 * wc + _biomeCloudY, cz);
      c.rotation.y = -cloudHeading;
      c.scale.setScalar((1 + 0.16 * wc) * _biomeCloudScale);
    }

    // Грозовой слой плавно проявляется/рассеивается вместе с влажностью.
    if (stormClouds) {
      const stormVisible = wc > 0.015;
      stormCloudGroup.visible = stormVisible;
      if (stormVisible) {
        for (const c of stormClouds) {
          c.drift.ox += c.drift.driftSpeed * dt;
          if (c.drift.ox > 260) c.drift.ox = -260;
          const [cx, cz] = cloudAt(c.drift.ox, c.drift.oz);
          c.position.set(cx, c.drift.oy - 15 * wc, cz);
          c.rotation.y = -cloudHeading;
        }
      }
    }
    syncCloudInstances();
  }
  updateAtmosphereAndTimeOfDay = updateAtmosphereAndTimeOfDayImpl;
}
