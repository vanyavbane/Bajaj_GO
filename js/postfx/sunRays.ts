/* =========================================================================
 * ПОСТ-ЭФФЕКТЫ: КОГДА ВИДНЫ ЛУЧИ СОЛНЦА
 * -------------------------------------------------------------------------
 * Лучи есть, пока солнце в кадре, над горизонтом, небо ясное и байк не в
 * тоннеле. Появляются плавно, за краем кадра и в тоннеле гаснут быстро.
 * ========================================================================= */
import * as THREE from 'three';
import { clamp, smoothstep } from '../engine/math.js';
import { loadLevel } from '../render/graphicsState.js';
import { playerInTunnel } from '../roads/roof.js';
import { sunBody, sunLight } from '../environment/sky.js';
import { G } from '../state.js';
import { weather } from '../environment/weather.js';
import type { GodRaysPass } from './godRays.js';
import { visual } from './visual.js';

const sunWorld = new THREE.Vector3();
const sunNdc = new THREE.Vector3();
const camWorld = new THREE.Vector3();
const camDir = new THREE.Vector3();
const sunDir = new THREE.Vector3();
let shown = 0;

/** Сила лучей для солнца в кадре: ясное небо = 1; тучи, дождь и ночь = 0. */
function clearSun(): number {
  const cloud = clamp(weather.cloud, 0, 1);
  const rain = clamp(weather.rain, 0, 1);
  const clearSky = (1 - smoothstep(0.12, 0.55, cloud)) * (1 - smoothstep(0.04, 0.3, rain));
  return sunBody.visible ? clearSky * smoothstep(-8, 6, sunWorld.y) : 0;
}

export function updateSunRays(pass: GodRaysPass, dt: number, postfxOn: boolean): void {
  const { camera } = G;
  sunBody.getWorldPosition(sunWorld);
  sunNdc.copy(sunWorld).project(camera);
  // Мировая позиция камеры: в кокпите camera.position локальна относительно riderPivot.
  camera.getWorldPosition(camWorld);
  camera.getWorldDirection(camDir);
  const inFront = sunDir.copy(sunWorld).sub(camWorld).dot(camDir) > 0;
  const onScreen = inFront && sunNdc.z < 1 && Math.abs(sunNdc.x) <= 1.5 && Math.abs(sunNdc.y) <= 1.5;

  const wanted = visual.godRays && visual.godRaysIntensity > 0.01;
  const canSee = onScreen && !playerInTunnel;
  const target = wanted && canSee ? clearSun() : 0;
  shown += (target - shown) * Math.min(1, dt * (canSee ? 0.75 : 7));
  if (shown < 0.001) shown = 0;

  const u = pass.uniforms;
  u.uSunScreenUV.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5);
  u.uSunColor.value.copy(sunLight.color);
  u.uIntensity.value = (visual.godRaysIntensity / 100) * loadLevel;
  u.uLength.value = visual.godRaysLength / 100;
  u.uSunVisible.value = shown;
  pass.enabled = postfxOn && wanted && loadLevel > 0 && shown > 0.01 && onScreen;
}
