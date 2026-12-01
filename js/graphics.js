import * as THREE from 'three';
import { applyBodycamValue, sanitizeBodycam } from './engine/graphics/bodycam.ts';
import {
  GRAPHICS_LABELS,
  applyGraphicsValue,
  copyPreset,
  detectAutoPreset,
  effectiveGraphics,
  sanitizeGraphics
} from './engine/graphics/quality.ts';
import { G } from './state.js';

const GRAPHICS_KEY = 'bajajGO_lighting';
const BODYCAM_KEY = 'bajajGO_bodycam';

function readStored(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeStored(key, value) {
  try { localStorage.setItem(key, value); } catch { /* приватный режим */ }
}

function deviceHint() {
  return {
    cores: navigator.hardwareConcurrency || 4,
    dpr: window.devicePixelRatio || 1,
    coarse: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    webgl2: typeof window.WebGL2RenderingContext !== 'undefined'
  };
}

function loadGraphics() {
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

export function initGraphics() {
  const graphics = loadGraphics();
  G.graphics = graphics;
  G.bodycam = sanitizeBodycam((() => {
    try { return JSON.parse(readStored(BODYCAM_KEY) || 'null'); } catch { return null; }
  })());

  let graphicsLabel = GRAPHICS_LABELS[graphics.preset];
  // 1 — как выбрано, 0.5 и 0 — адаптивное снижение по FPS.
  const runtime = { level: 1 };
  let shadowKey = '';

  function saveBodycam() {
    writeStored(BODYCAM_KEY, JSON.stringify(G.bodycam));
  }

  function setBodycamValue(key, value) {
    if (!applyBodycamValue(G.bodycam, key, value)) return;
    saveBodycam();
    if (G.syncVehicleAndCameraVisibility) G.syncVehicleAndCameraVisibility(!G.started || G.ended);
    if (key === 'enabled' && G.applyGraphics) G.applyGraphics();
  }

  /** Производные значения нужны декору, туману и LOD даже до создания рендерера. */
  function publishDerived(draw) {
    G.shadowQuality = draw.shadows;
    G.activeLampBudget = draw.lamps;
    G.lodDistance = draw.lodDistance;
    G.drawDistanceMeters = draw.drawDistance;
    // Процедурный туман скрывает границу: чем дальше обзор, тем реже дымка.
    G.fogRangeScale = 560 / draw.drawDistance;
    G.decorDensityFactor = draw.density === 'low' ? 0.55 : draw.density === 'medium' ? 0.8 : 1;
    graphicsLabel = GRAPHICS_LABELS[graphics.preset] + (graphics.auto && graphics.preset !== 'custom' ? ' · авто' : '');
    G.graphicsLabel = graphicsLabel;
  }

  function applyGraphics() {
    const draw = effectiveGraphics(graphics, runtime.level);
    publishDerived(draw);
    if (!G.renderer || !G.sunLight || !G.M) return;

    const dpr = window.devicePixelRatio || 1;
    G.renderer.setPixelRatio(Math.min(dpr, draw.pixelRatio));
    G.renderer.setSize(innerWidth, innerHeight);
    G.renderer.toneMappingExposure = graphics.exposure;

    const shadowsOn = draw.shadows !== 'off';
    G.renderer.shadowMap.enabled = shadowsOn;
    G.sunLight.castShadow = shadowsOn;
    const shadowType = (draw.shadows === 'high' || draw.shadows === 'ultra')
      ? THREE.PCFSoftShadowMap
      : THREE.PCFShadowMap;
    const key = `${draw.shadows}:${draw.shadowSize}:${shadowType}`;
    if (key !== shadowKey) {
      shadowKey = key;
      G.renderer.shadowMap.type = shadowType;
      G.sunLight.shadow.mapSize.set(draw.shadowSize, draw.shadowSize);
      G.sunLight.shadow.camera.far = Math.max(120, draw.shadowDistance * 1.6);
      G.sunLight.shadow.camera.updateProjectionMatrix();
      if (G.sunLight.shadow.map) {
        G.sunLight.shadow.map.dispose();
        G.sunLight.shadow.map = null;
      }
    }
    if (G.renderer.shadowMap.type !== shadowType) G.renderer.shadowMap.type = shadowType;

    // Дальность мира и туман меняются вместе, чтобы не было «стены» на краю.
    if (G.camera && Math.abs(G.camera.far - draw.drawDistance) > 0.5) {
      G.camera.far = draw.drawDistance;
      G.camera.updateProjectionMatrix();
    }
    if (G.skyDome) {
      const skyScale = (draw.drawDistance * 0.95) / 490;
      G.skyDome.scale.setScalar(skyScale);
    }

    if (G.setEnvironmentMode) G.setEnvironmentMode(draw.reflectionMode);
    const crisp = graphics.exposure === 1.18;
    const boost = draw.reflectionMode === 'pmrem' ? 1.25 : draw.reflectionMode === 'static' ? 1 : 0.65;
    const roadEnv = graphics.reflections ? (crisp ? 1.15 : 0.7) * boost : 0.45;
    G.M.road.envMapIntensity = roadEnv;
    G.M.road.userData.baseEnvIntensity = roadEnv;
    G.M.chrome.envMapIntensity = graphics.reflections ? (crisp ? 1.65 : 1.1) * boost : 0.8;
    G.M.glass.envMapIntensity = graphics.reflections ? (crisp ? 1.75 : 1.2) * boost : 0.85;

    // Composer и буферы пост-эффектов должны совпадать с новым размером/DPR.
    if (G.applyPostFxSize) G.applyPostFxSize();

    if (G.postFx) {
      const b = (graphics.brightness || 0) / 100;
      const vignette = (draw.vignette || 0) / 100;
      const colorGrade = (draw.colorGrade || 0) / 100;
      if (G.postFx.brightnessPass) {
        G.postFx.brightnessPass.uniforms.uAmount.value = b;
        G.postFx.brightnessPass.uniforms.uVignette.value = vignette;
        G.postFx.brightnessPass.uniforms.uColorGrade.value = colorGrade;
        G.postFx.brightnessPass.enabled = Math.abs(b) > 0.001 || vignette > 0.001 || colorGrade > 0.001;
      }
      if (G.postFx.hdrPlusPass) G.postFx.hdrPlusPass.enabled = !!graphics.hdrPlus;
      const sh = (graphics.sharpness || 0) / 100;
      if (G.postFx.sharpenPass) {
        G.postFx.sharpenPass.uniforms.uAmount.value = sh;
        G.postFx.sharpenPass.enabled = Math.abs(sh) > 0.001;
      }
    }
  }

  function chooseGraphics(key, raw) {
    const changed = applyGraphicsValue(graphics, key, raw, deviceHint());
    if (!changed && key !== 'preset') return;
    applyGraphics();
    G.saveGarage();
  }

  function setGraphicsValue(key, value) {
    if (!applyGraphicsValue(graphics, key, value, deviceHint())) return;
    applyGraphics();
    G.saveGarage();
  }

  G.setGraphicsValue = setGraphicsValue;
  G.chooseGraphics = chooseGraphics;
  G.setBodycamValue = setBodycamValue;
  G.saveBodycam = saveBodycam;
  G.applyGraphics = applyGraphics;
  G.setGraphicsLoad = (level) => {
    const next = level <= 0 ? 0 : level < 1 ? 0.5 : 1;
    if (runtime.level === next) return;
    runtime.level = next;
    applyGraphics();
  };

  publishDerived(effectiveGraphics(graphics, 1));
}
