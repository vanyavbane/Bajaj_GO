import * as THREE from 'three';
import { applyBodycamValue, sanitizeBodycam } from './engine/graphics/bodycam.js';
import {
  type DeviceHint,
  GRAPHICS_LABELS,
  type GraphicsSettings,
  applyGraphicsValue,
  copyPreset,
  detectAutoPreset,
  effectiveGraphics,
  materialTier,
  sanitizeGraphics,
} from './engine/graphics/quality.js';
import { G } from './state.js';
import { readStorage as readStored, writeStorage as writeStored } from './storage.js';
import { saveGarage } from './catalog.js';
import { syncVehicleAndCameraVisibility } from './camera/follow.js';
import { warmShaders } from './render/warmup.js';
import { applyMaterialTier } from './render/materialTier.js';
import { paintEnvironment, setEnvironmentMode } from './render/environment.js';
import { resizeRoadReflection } from './roadReflection.js';
import { postFx } from './postfx/index.js';
import { sunLight } from './sky.js';

export let trafficLodDistance: number;

export let shadowQuality: GraphicsSettings['shadows'] | undefined;

export let graphicsLabel: string;

export let activeLampBudget: number;

export let fogRangeScale: number;

export let fogEnabled: boolean;

export let decorDensityFactor: number;

export let drawDistanceMeters: number;

const GRAPHICS_KEY = 'bajajGO_lighting';
const BODYCAM_KEY = 'bajajGO_bodycam';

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

/** Уровень адаптивного снижения: 1 — как выбрано, 0.5 и 0 — по FPS. */
const runtime = { level: 1 };
let shadowKey = '';

export function saveBodycam(): void {
  writeStored(BODYCAM_KEY, JSON.stringify(G.bodycam));
}

export function setBodycamValue(key: string, value: unknown): void {
  if (!applyBodycamValue(G.bodycam, key, value)) return;
  saveBodycam();
  syncVehicleAndCameraVisibility(!G.started || G.ended);
  if (key === 'enabled') applyGraphics();
}

/** Производные значения нужны декору, туману и LOD даже до создания рендерера. */
function publishDerived(draw: GraphicsSettings): void {
  shadowQuality = draw.shadows;
  activeLampBudget = draw.lamps;
  trafficLodDistance = draw.lodDistance;
  drawDistanceMeters = draw.drawDistance;
  // Процедурный туман скрывает границу: чем дальше обзор, тем реже дымка.
  const fogMul = (draw.fogDensity || 100) / 100;
  fogRangeScale = draw.fog ? (560 / draw.drawDistance) * fogMul : 1000;
  fogEnabled = !!draw.fog;
  decorDensityFactor = draw.density === 'low' ? 0.55 : draw.density === 'medium' ? 0.8 : 1;
  graphicsLabel =
    GRAPHICS_LABELS[G.graphics.preset] + (G.graphics.auto && G.graphics.preset !== 'custom' ? ' · авто' : '');
}

export function applyGraphics(): void {
  const draw = effectiveGraphics(G.graphics, runtime.level);
  publishDerived(draw);

  const dpr = window.devicePixelRatio || 1;
  G.renderer.setPixelRatio(Math.min(dpr, draw.pixelRatio));
  G.renderer.setSize(innerWidth, innerHeight);

  // Тонмаппинг/экспозиция (задача 26).
  const tone = draw.toneMapping || 'aces';
  const toneMap =
    tone === 'linear' ? THREE.LinearToneMapping : tone === 'off' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  if (G.renderer.toneMapping !== toneMap) G.renderer.toneMapping = toneMap;
  G.renderer.toneMappingExposure = G.graphics.exposure;

  const shadowsOn = draw.shadows !== 'off';
  G.renderer.shadowMap.enabled = shadowsOn;
  sunLight.castShadow = shadowsOn;
  const shadowType = THREE.PCFShadowMap;
  const key = `${draw.shadows}:${draw.shadowSize}:${shadowType}:${draw.shadowDistance}`;
  if (key !== shadowKey) {
    shadowKey = key;
    G.renderer.shadowMap.type = shadowType;
    sunLight.shadow.mapSize.set(draw.shadowSize, draw.shadowSize);
    const d = Math.max(60, draw.shadowDistance);
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = Math.max(180, d * 2.2);
    sunLight.shadow.bias = draw.shadows === 'ultra' ? -0.00025 : -0.0005;
    sunLight.shadow.normalBias = draw.shadows === 'off' ? 0 : 0.02;
    sunLight.shadow.camera.updateProjectionMatrix();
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
  G.skyDome.scale.setScalar((draw.drawDistance * 0.95) / 490);
  // Туман/окружение применяются через атмосферу (учитывает fog toggle и плотность).
  paintEnvironment();

  setEnvironmentMode(draw.reflectionMode);
  // Ярус материалов — по выбору игрока (G.graphics), не по уровню регулятора.
  applyMaterialTier(materialTier(G.graphics));
  const crisp = G.graphics.exposure === 1.18;
  const boost = draw.reflectionMode === 'pmrem' ? 1.25 : draw.reflectionMode === 'static' ? 1 : 0.65;
  const envMul = Math.max(0, (draw.envIntensity ?? 100) / 100);
  const roadEnv = (G.graphics.reflections ? (crisp ? 1.15 : 0.7) * boost : 0.45) * envMul;
  G.M.road.envMapIntensity = roadEnv;
  G.M.road.userData.baseEnvIntensity = roadEnv;
  G.M.chrome.envMapIntensity = (G.graphics.reflections ? (crisp ? 1.65 : 1.1) * boost : 0.8) * envMul;
  G.M.glass.envMapIntensity = (G.graphics.reflections ? (crisp ? 1.75 : 1.2) * boost : 0.85) * envMul;

  // Composer и буферы пост-эффектов должны совпадать с новым размером/DPR.
  postFx.applySize();
  resizeRoadReflection();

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
  fx.fxaaPass.enabled = postfxOn && !!draw.fxaa;
  fx.bloomPass.enabled = postfxOn && !!draw.bloom;
}

export function chooseGraphics(key: string, raw?: unknown): void {
  const changed = applyGraphicsValue(G.graphics, key, raw, deviceHint());
  if (!changed && key !== 'preset') return;
  applyGraphics();
  // Новые тени/окружение — новые варианты шейдеров: собрать сейчас, в меню.
  warmShaders();
  saveGarage();
}

export function setGraphicsValue(key: string, value: unknown): void {
  if (!applyGraphicsValue(G.graphics, key, value, deviceHint())) return;
  applyGraphics();
  saveGarage();
}

/** Адаптивное снижение качества по FPS: 1 — как выбрано, 0.5 и 0 — ниже. */
export function setGraphicsLoad(level: number): void {
  const next = level <= 0 ? 0 : level < 1 ? 0.5 : 1;
  if (runtime.level === next) return;
  runtime.level = next;
  applyGraphics();
}

/** Загружает настройки графики и бодикамеры, публикует производные значения. */
export function initGraphics(): void {
  G.graphics = loadGraphics();
  G.bodycam = sanitizeBodycam(
    (() => {
      try {
        return JSON.parse(readStored(BODYCAM_KEY) || 'null');
      } catch {
        return null;
      }
    })()
  );
  publishDerived(effectiveGraphics(G.graphics, 1));
}
