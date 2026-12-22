import * as THREE from 'three';
import { amberMat, brakeMat, drlMat, headMat, reverseMat, tailMat, trafficGlowMat } from './models/vehicles/kit.js';
import { G } from './state.js';
import { weather } from './weather.js';
import { smoothstep } from './engine/math.js';
import { headlightBeam, headlightGlowScale, headlightVersion } from './customization/index.js';
import { bikeSpotLights } from './bike.js';
import { tailLightBrakeMat } from './models/playerMaterials.js';
import { mkadGlassMat, mkadLightMat } from './decor/scenery.js';
import { moonBody, setNightGlowLevel, sunBody, sunLight } from './sky.js';
import { shadowQuality } from './render/graphicsState.js';
import { stick } from './controls/state.js';
import { lampHeadMat, windowLitMat } from './roadside/models.js';
import { playerInTunnel } from './roads/roof.js';
import { highBeamOn } from './highbeam.js';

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

function fadeEmissive(mat: THREE.Material | null | undefined, day: number, night: number, glow: number): void {
  if (mat && 'emissiveIntensity' in mat && typeof mat.emissiveIntensity === 'number') {
    mat.emissiveIntensity = day + (night - day) * glow;
  }
}

const sunFocus = new THREE.Vector3();
const sunDir = new THREE.Vector3();
const shadowRight = new THREE.Vector3();
const shadowUp = new THREE.Vector3();
let shadowFit = '';

function applyNightLights(glow: number): void {
  fadeEmissive(windowLitMat, 0.04, 0.85, glow);
  fadeEmissive(lampHeadMat, 0.05, 1.5, glow);
  fadeEmissive(mkadLightMat, 0.06, 1.8, glow);
  fadeEmissive(mkadGlassMat, 0.04, 0.9, glow);
  const headScale = headlightGlowScale || 1;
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
  const braking = G.keys.brake || stick.brake;
  const tail = 0.35 + 0.75 * glow;
  tailLightBrakeMat.emissiveIntensity = braking ? tail * 3.1 : tail;
}

let beamWet = Number.NaN;
let beamNight = Number.NaN;
let beamHigh = false;
let beamTunnel = false;
let beamVersion = -1;

function applyHeadlights(nightGlow: number): void {
  const wet = Math.min(1, Math.max(0, weather.wet));
  const highOn = highBeamOn();
  const inTunnel = playerInTunnel;
  const version = headlightVersion || 0;
  if (
    wet === beamWet &&
    nightGlow === beamNight &&
    highOn === beamHigh &&
    inTunnel === beamTunnel &&
    version === beamVersion
  )
    return;
  beamWet = wet;
  beamNight = nightGlow;
  beamHigh = highOn;
  beamTunnel = inTunnel;
  beamVersion = version;
  const spec = headlightBeam || {};
  const intensityMult = Number(spec.intensityMult) || 1;
  const distanceMult = Number(spec.distanceMult) || 1;
  const beam = inTunnel ? BEAM_TUNNEL : BEAM_DAY + (BEAM_NIGHT - BEAM_DAY) * nightGlow;
  const wetBoost = 1 + 0.45 * wet * nightGlow;
  const high = highOn ? 3.8 : 1;
  const distance = (highOn ? 135 : 92) * distanceMult;
  for (const sp of bikeSpotLights) {
    sp.intensity = beam * wetBoost * high * BEAM_SCALE * intensityMult;
    sp.distance = distance;
    if (typeof spec.color === 'number') sp.color.setHex(spec.color);
  }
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
  G.bikeRoot.getWorldDirection(sunDir);
  if (sunDir.lengthSq() < 1e-6) sunDir.set(0, 0, -1);
  sunFocus.copy(G.bikeRoot.position).addScaledVector(sunDir, 16);

  const sun = sunBody;
  const moon = moonBody;
  const body = sun.visible && sun.position.y > 4 ? sun : moon.visible && moon.position.y > 4 ? moon : null;
  if (body) sunDir.copy(body.position).sub(sunFocus);
  else sunDir.set(-16, 42, -12);
  if (sunDir.lengthSq() < 1) sunDir.set(-16, 42, -12);
  sunDir.normalize();
  if (sunDir.y < 0.18) {
    sunDir.y = 0.18;
    sunDir.normalize();
  }

  const quality =
    shadowQuality === 'off' ? 'off' : shadowQuality === 'high' || shadowQuality === 'ultra' ? 'high' : 'low';
  const distance = quality === 'high' ? 72 : 56;
  sunLight.position.copy(sunFocus).addScaledVector(sunDir, distance);
  sunLight.target.position.copy(sunFocus);

  const fitKey = quality + ':' + G.graphics.shadowDistance;
  if (quality !== 'off' && fitKey !== shadowFit) {
    shadowFit = fitKey;
    const cam = sunLight.shadow.camera;
    const halfW = quality === 'high' ? 48 : 32;
    const halfH = quality === 'high' ? 36 : 24;
    cam.near = 4;
    cam.far = Math.max(120, G.graphics.shadowDistance * 1.6);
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
let litHeadVersion = -1;

export function updateFrameLighting(): void {
  const nightGlow = playerInTunnel ? 1 : 1 - smoothstep(20, 100, sunBody.position.y);
  setNightGlowLevel(nightGlow);
  const braking = G.keys.brake || stick.brake;
  const headVersion = headlightVersion || 0;
  if (nightGlow !== litGlow || braking !== litBrake || headVersion !== litHeadVersion) {
    litGlow = nightGlow;
    litBrake = braking;
    litHeadVersion = headVersion;
    applyNightLights(nightGlow);
  }
  applyHeadlights(nightGlow);
  aimSunAtPlayer();
}
