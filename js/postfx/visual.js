/** Сохранение Motion Blur и God Rays. Проходы эти ключи не читают сами. */
import { G } from '../state.js';

const KEY_MB = 'bajajGO_motionBlur';
const KEY_MB_INTENSITY = 'bajajGO_motionBlurIntensity';
const KEY_MB_COMFORT = 'bajajGO_motionBlurComfort';
const KEY_GR = 'bajajGO_godRays';
const KEY_GR_INTENSITY = 'bajajGO_godRaysIntensity';
const KEY_GR_LENGTH = 'bajajGO_godRaysLength';

const MB_DEFAULT_INTENSITY = 60;
const GR_DEFAULT_INTENSITY = 55;
const GR_DEFAULT_LENGTH = 50;
function readNumber(key, fallback, min, max) {
  let raw = null;
  try { raw = localStorage.getItem(key); } catch { raw = null; }
  const value = Number(raw);
  if (raw === null || raw === '' || !Number.isFinite(value)) return fallback;
  return G.clamp(value, min, max);
}

function readFlag(key, fallback) {
  let raw = null;
  try { raw = localStorage.getItem(key); } catch { raw = null; }
  if (raw === 'on' || raw === '1' || raw === 'true') return true;
  if (raw === 'off' || raw === '0' || raw === 'false') return false;
  return fallback;
}

export function detectWeakDevice() {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  return coarse || cores < 4;
}

export function loadVisualSettings(weak) {
  G.visual = {
    motionBlur: readFlag(KEY_MB, true),
    motionBlurIntensity: readNumber(KEY_MB_INTENSITY, weak ? 36 : MB_DEFAULT_INTENSITY, 0, 100),
    motionBlurComfort: readFlag(KEY_MB_COMFORT, false),
    godRays: readFlag(KEY_GR, true),
    godRaysIntensity: readNumber(KEY_GR_INTENSITY, GR_DEFAULT_INTENSITY, 0, 100),
    godRaysLength: readNumber(KEY_GR_LENGTH, GR_DEFAULT_LENGTH, 0, 100),
    weakDevice: weak
  };
}
export function saveVisualSettings() {
  const v = G.visual;
  if (!v) return;
  try {
    localStorage.setItem(KEY_MB, v.motionBlur ? 'on' : 'off');
    localStorage.setItem(KEY_MB_INTENSITY, String(Math.round(v.motionBlurIntensity)));
    localStorage.setItem(KEY_MB_COMFORT, v.motionBlurComfort ? 'on' : 'off');
    localStorage.setItem(KEY_GR, v.godRays ? 'on' : 'off');
    localStorage.setItem(KEY_GR_INTENSITY, String(Math.round(v.godRaysIntensity)));
    localStorage.setItem(KEY_GR_LENGTH, String(Math.round(v.godRaysLength)));
  } catch {
    // Приватный режим: настройки живут до перезагрузки.
  }
}
