import * as THREE from 'three';
import { bikeSpotLights } from '../bike.js';
import { type PlayerHeadlight, playerHeadlight } from '../customization/apply.js';
import { mkadGlassMat, mkadLightMat } from '../decor/scenery.js';
import { shadowHalfWidth } from '../engine/graphics/quality.js';
import { smoothstep } from '../engine/math.js';
import { highBeamOn } from '../highbeam.js';
import { motion } from '../loop/state.js';
import { tailLightBrakeMat } from '../models/playerMaterials.js';
import { amberMat, brakeMat, drlMat, headMat, reverseMat, tailMat, trafficGlowMat } from '../models/vehicles/kit.js';
import { getRenderFocus } from '../render/focus.js';
import { shadowQuality } from '../render/graphicsState.js';
import { updateVolumetricBeams } from '../render/volumetricBeams.js';
import { playerInTunnel } from '../roads/roof.js';
import { lampHeadMat, windowLitMat } from '../roadside/models.js';
import { moonBody, setNightGlowLevel, sunBody, sunLight } from './sky.js';
import { G } from '../state.js';
import { weather } from './weather.js';

/* =========================================================================
 * СВЕТ КАДРА
 * -------------------------------------------------------------------------
 * Небо и палитра остаются в atmosphere.ts. Здесь то, что светит на сцену:
 * направленный свет и его тень, фары, свечение окон и фонарей.
 * Область тени (камеру солнца) задаёт только этот модуль, graphics.ts — размер карты.
 * Вызывается после updateAtmosphereAndTimeOfDay, когда диск солнца уже стоит на месте.
 * ========================================================================= */

const BEAM_DAY = 0.7;
const BEAM_NIGHT = 4.8;
const BEAM_TUNNEL = 5.2;
const BEAM_SCALE = 6;

// Cookie-проекция Bi-LED: верхняя кромка маски — ровная СТГ,
// ниже неё остаётся широкая световая зона с мягким затуханием по краям.
function createBiLedCookie(): THREE.DataTexture {
  const width = 256;
  const height = 128;
  const pixels = new Uint8Array(width * height * 4);
  const smooth = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = (x / (width - 1)) * 2 - 1;
      const edgeFade = smooth(0.78, 0.99, Math.abs(u));
      const lowerFade = 1 - smooth(0.015, 0.12, v);
      // В верхней части маска полностью закрыта: получается чёткая горизонтальная граница.
      const cutoff = v > 0.56 ? 1 : 0;
      const mask = Math.max(cutoff, edgeFade, lowerFade);
      const i = (y * width + x) * 4;
      const lightTransmission = 255 - Math.round(mask * 255);
      pixels[i] = lightTransmission;
      pixels[i + 1] = lightTransmission;
      pixels[i + 2] = lightTransmission;
      pixels[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

const biLedCookie = createBiLedCookie();

function fadeEmissive(mat: THREE.Material | null | undefined, day: number, night: number, glow: number): void {
  if (mat && 'emissiveIntensity' in mat && typeof mat.emissiveIntensity === 'number') {
    mat.emissiveIntensity = day + (night - day) * glow;
  }
}

const sunFocus = new THREE.Vector3();
const sunDir = new THREE.Vector3();
const lastCelestialDir = new THREE.Vector3(-16, 42, -12).normalize();
const shadowRight = new THREE.Vector3();
const shadowUp = new THREE.Vector3();
let shadowFit = '';

function applyNightLights(glow: number): void {
  fadeEmissive(windowLitMat, 0.04, 0.85, glow);
  fadeEmissive(lampHeadMat, 0.05, 1.5, glow);
  fadeEmissive(mkadLightMat, 0.06, 1.8, glow);
  fadeEmissive(mkadGlassMat, 0.04, 0.9, glow);
  const headScale = playerHeadlight.glow;
  fadeEmissive(G.M.headlightMat, 0.12 * headScale, 1.55 * headScale, glow);
  fadeEmissive(G.M.drlMat, 0.45, 1.6, glow);
  fadeEmissive(G.M.amberMat, 0.16, 1.15, glow);
  fadeEmissive(headMat, 0.1, 1.7, glow);
  fadeEmissive(tailMat, 0.22, 1.15, glow);
  fadeEmissive(brakeMat, 0.25, 1.4, glow);
  fadeEmissive(reverseMat, 0.1, 0.45, glow);
  fadeEmissive(amberMat, 0.18, 1.25, glow);
  fadeEmissive(drlMat, 0.4, 1.5, glow);
  trafficGlowMat.opacity = 0.05 + 0.65 * glow;
  const braking = G.keys.brake || motion.isBraking;
  const tail = 0.35 + 0.75 * glow;
  tailLightBrakeMat.emissiveIntensity = braking ? tail * 3.1 : tail;
}

let beamWet = Number.NaN;
let beamNight = Number.NaN;
let beamHigh = false;
let beamTunnel = false;
let beamLamp: PlayerHeadlight | null = null;

function applyHeadlights(nightGlow: number): void {
  const wet = Math.min(1, Math.max(0, weather.wet));
  const highOn = highBeamOn();
  const inTunnel = playerInTunnel;
  if (
    wet === beamWet &&
    nightGlow === beamNight &&
    highOn === beamHigh &&
    inTunnel === beamTunnel &&
    playerHeadlight === beamLamp
  )
    return;
  beamWet = wet;
  beamNight = nightGlow;
  beamHigh = highOn;
  beamTunnel = inTunnel;
  beamLamp = playerHeadlight;
  const { intensity, reach, beamColor, pattern } = playerHeadlight;
  const beam = inTunnel ? BEAM_TUNNEL : BEAM_DAY + (BEAM_NIGHT - BEAM_DAY) * nightGlow;
  const wetBoost = 1 + 0.45 * wet * nightGlow;
  const high = highOn ? 3.8 : 1;
  const distance = (highOn ? 135 : 92) * reach;
  const biled = pattern === 'biled';
  bikeSpotLights.forEach((sp, i) => {
    if (biled) {
      // Для Bi-LED используем один центральный широкий проектор вместо двух круглых конусов.
      sp.position.x = 0;
      sp.target.position.x = 0;
      sp.angle = 0.68;
      sp.penumbra = 0.18;
      sp.map = i === 0 ? biLedCookie : null;
      // Cookie-проекция (sp.map) в Three.js обновляет spotLightMatrix без castShadow:
      // не рендерим лишний shadow-pass всей сцены и не перекомпилируем шейдеры теней.
      sp.castShadow = false;
      if (i === 0) {
        sp.shadow.camera.near = 0.1;
        sp.shadow.camera.far = distance;
        sp.shadow.camera.fov = (sp.angle * 360) / Math.PI;
        sp.shadow.camera.updateProjectionMatrix();
      }
    } else {
      const lx = i === 0 ? -0.28 : 0.28;
      sp.position.x = lx;
      sp.target.position.x = lx * 1.5;
      sp.angle = Math.PI / 5;
      sp.penumbra = 0.62;
      sp.map = null;
      sp.castShadow = false;
    }
    sp.intensity = biled && i > 0 ? 0 : beam * wetBoost * high * BEAM_SCALE * intensity;
    sp.distance = distance;
    sp.color.setHex(beamColor);
  });
}

function snapShadowFocus(): void {
  const light = sunLight;
  const cam = light.shadow.camera;
  const mapSize = light.shadow.mapSize.x;
  if (!light.castShadow || mapSize < 2) return;
  shadowUp.set(0, 1, 0);
  shadowRight.crossVectors(shadowUp, sunDir);
  if (shadowRight.lengthSq() < 1e-8) return;
  shadowRight.normalize();
  shadowUp.crossVectors(sunDir, shadowRight);
  const texelX = (cam.right - cam.left) / mapSize;
  const texelY = (cam.top - cam.bottom) / mapSize;
  if (!(texelX > 0) || !(texelY > 0)) return;
  const focus = light.target.position;
  const tx = shadowRight.dot(focus);
  const ty = shadowUp.dot(focus);
  const ox = Math.round(tx / texelX) * texelX - tx;
  const oy = Math.round(ty / texelY) * texelY - ty;
  focus.addScaledVector(shadowRight, ox).addScaledVector(shadowUp, oy);
  light.position.addScaledVector(shadowRight, ox).addScaledVector(shadowUp, oy);
}

function aimSunAtPlayer(): void {
  const focus = getRenderFocus();
  // Направление дороги вперёд (фокус всегда смотрит по курсу, без +Z разворота bikeRoot и без клевков на вилли).
  sunDir.set(focus.fx, 0, focus.fz);
  if (sunDir.lengthSq() < 1e-6) sunDir.set(0, 0, -1);
  sunFocus.set(focus.x, focus.y, focus.z).addScaledVector(sunDir, 16);

  const sun = sunBody;
  const moon = moonBody;
  const body = sun.visible && sun.position.y > 4 ? sun : moon.visible && moon.position.y > 4 ? moon : null;
  if (body) {
    sunDir.copy(body.position).sub(sunFocus);
    if (sunDir.lengthSq() < 1) sunDir.copy(lastCelestialDir);
    else {
      sunDir.normalize();
      lastCelestialDir.copy(sunDir);
    }
  } else {
    // В тоннеле светила скрыты — держим последнее направление, чтобы тень не прыгала на портале.
    sunDir.copy(lastCelestialDir);
  }
  if (sunDir.y < 0.18) {
    sunDir.y = 0.18;
    sunDir.normalize();
  }

  const quality =
    shadowQuality === 'off' ? 'off' : shadowQuality === 'high' || shadowQuality === 'ultra' ? 'high' : 'low';
  // Покрытие ортокамеры теней следует за настройкой shadowDistance (60…200 м):
  // low 60 м → ±24 м, medium 90 м → ±31 м, high 140 м → ±48 м, ultra 200 м → ±66 м.
  const shadowDist = G.graphics.shadowDistance || 90;
  const halfW = shadowHalfWidth(shadowDist);
  const halfH = halfW * 0.75;
  const distance = Math.max(quality === 'high' ? 72 : 56, halfW * 1.45);
  sunLight.position.copy(sunFocus).addScaledVector(sunDir, distance);
  sunLight.target.position.copy(sunFocus);

  const fitKey = `${quality}:${shadowDist}`;
  if (quality !== 'off' && fitKey !== shadowFit) {
    shadowFit = fitKey;
    const cam = sunLight.shadow.camera;
    cam.near = 4;
    cam.far = Math.max(120, distance + halfW * 1.6, shadowDist * 1.6);
    cam.left = -halfW;
    cam.right = halfW;
    cam.top = halfH;
    cam.bottom = -halfH;
    cam.updateProjectionMatrix();
  }
  if (quality !== 'off') snapShadowFocus();
}

let litGlow = -1;
let litBrake = false;
let litLamp: PlayerHeadlight | null = null;

export function updateFrameLighting(): void {
  const nightGlow = playerInTunnel ? 1 : 1 - smoothstep(20, 100, sunBody.position.y);
  setNightGlowLevel(nightGlow);
  const braking = G.keys.brake || motion.isBraking;
  if (nightGlow !== litGlow || braking !== litBrake || playerHeadlight !== litLamp) {
    litGlow = nightGlow;
    litBrake = braking;
    litLamp = playerHeadlight;
    applyNightLights(nightGlow);
  }
  applyHeadlights(nightGlow);
  updateVolumetricBeams(nightGlow, weather.wet, weather.cloud, playerHeadlight.pattern);
  aimSunAtPlayer();
}
