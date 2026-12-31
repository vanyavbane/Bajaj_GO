import * as THREE from 'three';
import { syncVehicleAndCameraVisibility } from './camera/follow.js';
import { applyBodycamValue } from './engine/graphics/bodycam.js';
import {
  applyGraphicsValue,
  copyPreset,
  type DeviceHint,
  detectAutoPreset,
  effectiveGraphics,
  type GraphicsSettings,
  materialTier,
  sanitizeGraphics,
} from './engine/graphics/quality.js';
import { postFx } from './postfx/index.js';
import { paintEnvironment, setEnvironmentMode } from './render/environment.js';
import {
  bodycamSettings,
  loadBodycam,
  loadLevel,
  publishGraphicsDerived,
  saveBodycam,
  setLoadLevel,
} from './render/graphicsState.js';
import { applyMaterialTier } from './render/materialTier.js';
import { warmShaders } from './render/warmup.js';
import { chunkMats } from './roadSurface/materials.js';
import { lampLights, skyDome, sunLight } from './environment/sky.js';
import { G } from './state.js';
import { readStorage as readStored, writeJsonStorage } from './storage.js';
import { syncTrafficHeadlightBudget } from './traffic/headlights.js';
import { setDryRoadEnv } from './environment/weather.js';

const GRAPHICS_KEY = 'bajajGO_lighting';
/** Ключи, меняющие набор директив/программ WebGL (требуют пересборки шейдеров в меню). */
const SHADER_KEYS = new Set(['preset', 'shadows', 'reflectionMode', 'reflections', 'fog', 'toneMapping', 'lamps']);
const rendererSizeScratch = new THREE.Vector2();

function deviceHint(): DeviceHint {
  return {
    cores: navigator.hardwareConcurrency || 4,
    dpr: window.devicePixelRatio || 1,
    coarse: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    webgl2: typeof window.WebGL2RenderingContext !== 'undefined',
  };
}

function loadGraphics(): GraphicsSettings {
  const saved = readStored(GRAPHICS_KEY);
  if (!saved) return copyPreset(detectAutoPreset(deviceHint()), true);
  if (saved === 'dlss') return copyPreset('high');
  if (saved === 'normal') return copyPreset('low');
  try {
    return sanitizeGraphics(JSON.parse(saved));
  } catch {
    return copyPreset(detectAutoPreset(deviceHint()), true);
  }
}

let shadowKey = '';
let activeLampCount = -1;

export function setBodycamValue(key: string, value: unknown): void {
  if (!applyBodycamValue(bodycamSettings, key, value)) return;
  saveBodycam();
  syncVehicleAndCameraVisibility(!G.started || G.ended);
  if (key === 'enabled') postFx.invalidateScene();
}

export function applyGraphics(): void {
  const draw = effectiveGraphics(G.graphics, loadLevel);
  publishGraphicsDerived(draw);

  const dpr = window.devicePixelRatio || 1;
  const targetPixelRatio = Math.min(dpr, draw.pixelRatio);
  const size = G.renderer.getSize(rendererSizeScratch);
  const needResize =
    Math.abs(G.renderer.getPixelRatio() - targetPixelRatio) > 0.001 || size.x !== innerWidth || size.y !== innerHeight;
  if (needResize) {
    G.renderer.setPixelRatio(targetPixelRatio);
    G.renderer.setSize(innerWidth, innerHeight);
  }

  // Тонмаппинг/экспозиция (задача 26).
  const tone = draw.toneMapping || 'aces';
  const toneMap =
    tone === 'linear' ? THREE.LinearToneMapping : tone === 'off' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  if (G.renderer.toneMapping !== toneMap) G.renderer.toneMapping = toneMap;
  G.renderer.toneMappingExposure = G.graphics.exposure;

  // Число видимых PointLight и SpotLight трафика синхронизируется только из настроек.
  syncTrafficHeadlightBudget(G.graphics.preset);
  const wantLamps = Math.max(0, Math.min(lampLights.length, draw.lamps));
  if (wantLamps !== activeLampCount) {
    activeLampCount = wantLamps;
    for (let i = 0; i < lampLights.length; i++) {
      const visible = i < wantLamps;
      lampLights[i].visible = visible;
      if (!visible) lampLights[i].intensity = 0;
    }
  }

  const shadowsOn = draw.shadows !== 'off';
  G.renderer.shadowMap.enabled = shadowsOn;
  sunLight.castShadow = shadowsOn;
  const shadowType = THREE.PCFShadowMap;
  const key = `${draw.shadows}:${draw.shadowSize}:${shadowType}`;
  if (key !== shadowKey) {
    shadowKey = key;
    G.renderer.shadowMap.type = shadowType;
    sunLight.shadow.mapSize.set(draw.shadowSize, draw.shadowSize);
    sunLight.shadow.bias = draw.shadows === 'ultra' ? -0.00025 : -0.0005;
    sunLight.shadow.normalBias = draw.shadows === 'off' ? 0 : 0.02;
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
  }
  if (G.renderer.shadowMap.type !== shadowType) G.renderer.shadowMap.type = shadowType;
  sunLight.shadow.radius = draw.shadows === 'ultra' ? 2 : draw.shadows === 'high' ? 1.5 : 1;

  // Дальность мира и туман меняются вместе, чтобы не было «стены» на краю.
  if (Math.abs(G.camera.far - draw.drawDistance) > 0.5) {
    G.camera.far = draw.drawDistance;
    G.camera.updateProjectionMatrix();
  }
  skyDome.scale.setScalar((draw.drawDistance * 0.95) / 490);
  // Туман/окружение применяются через атмосферу (учитывает fog toggle и плотность).
  paintEnvironment();

  setEnvironmentMode(draw.reflectionMode);
  // Ярус материалов — по выбору игрока (G.graphics), не по уровню регулятора.
  applyMaterialTier(materialTier(G.graphics));
  const crisp = G.graphics.exposure === 1.18;
  const boost = draw.reflectionMode === 'pmrem' ? 1.25 : draw.reflectionMode === 'static' ? 1 : 0.65;
  const envMul = Math.max(0, (draw.envIntensity ?? 100) / 100);
  const roadEnv = (G.graphics.reflections ? (crisp ? 1.15 : 0.7) * boost : 0.45) * envMul;
  setDryRoadEnv(roadEnv);
  const chromeEnv = (G.graphics.reflections ? (crisp ? 1.65 : 1.1) * boost : 0.8) * envMul;
  G.M.chrome.envMapIntensity = chromeEnv;
  if (chunkMats.guard instanceof THREE.MeshStandardMaterial) chunkMats.guard.envMapIntensity = chromeEnv;
  G.M.glass.envMapIntensity = (G.graphics.reflections ? (crisp ? 1.75 : 1.2) * boost : 0.85) * envMul;

  // Composer и буферы пост-эффектов должны совпадать с новым размером/DPR.
  postFx.applySize();

  const fx = postFx;
  const postfxOn = draw.postfx !== false;
  const b = (G.graphics.brightness || 0) / 100;
  const vignette = (draw.vignette || 0) / 100;
  const colorGrade = (draw.colorGrade || 0) / 100;
  fx.brightnessPass.uniforms.uAmount.value = b;
  fx.brightnessPass.uniforms.uVignette.value = vignette;
  fx.brightnessPass.uniforms.uColorGrade.value = colorGrade;
  fx.brightnessPass.enabled = postfxOn && (Math.abs(b) > 0.001 || vignette > 0.001 || colorGrade > 0.001);
  fx.hdrPlusPass.enabled = postfxOn && !!G.graphics.hdrPlus;
  const sh = (G.graphics.sharpness || 0) / 100;
  fx.sharpenPass.uniforms.uAmount.value = sh;
  fx.sharpenPass.enabled = postfxOn && Math.abs(sh) > 0.001;
}

export function chooseGraphics(key: string, raw?: unknown): void {
  const changed = applyGraphicsValue(G.graphics, key, raw, deviceHint());
  if (!changed && key !== 'preset') return;
  applyGraphics();
  // Пересборка шейдеров нужна только для параметров, меняющих WebGL-программы.
  if (SHADER_KEYS.has(key)) warmShaders();
  writeJsonStorage(GRAPHICS_KEY, G.graphics);
}

export function setGraphicsValue(key: string, value: unknown): void {
  if (!applyGraphicsValue(G.graphics, key, value, deviceHint())) return;
  applyGraphics();
  if (SHADER_KEYS.has(key)) warmShaders();
  writeJsonStorage(GRAPHICS_KEY, G.graphics);
}

/** Адаптивное снижение качества по FPS: 1 — как выбрано, 0.5 и 0 — ниже. */
export function setGraphicsLoad(level: number): void {
  const next = level <= 0 ? 0 : level < 1 ? 0.5 : 1;
  if (loadLevel === next) return;
  setLoadLevel(next);
  applyGraphics();
}

/** Загружает настройки графики и бодикамеры, публикует производные значения. */
export function initGraphics(): void {
  G.graphics = loadGraphics();
  loadBodycam();
  publishGraphicsDerived(effectiveGraphics(G.graphics, 1));
}
