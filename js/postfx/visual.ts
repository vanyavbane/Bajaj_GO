/** Сохранение Motion Blur и God Rays. Проходы эти ключи не читают сами. */
import type { VisualSettings } from '../game-state.d.ts';
import { readStorage, writeStorage } from '../storage.js';
import { clamp } from '../engine/math.js';

const KEY_MB = 'bajajGO_motionBlur';
const KEY_MB_INTENSITY = 'bajajGO_motionBlurIntensity';
const KEY_MB_COMFORT = 'bajajGO_motionBlurComfort';
const KEY_GR = 'bajajGO_godRays';
const KEY_GR_INTENSITY = 'bajajGO_godRaysIntensity';
const KEY_GR_LENGTH = 'bajajGO_godRaysLength';

const MB_DEFAULT_INTENSITY = 60;
const GR_DEFAULT_INTENSITY = 55;
const GR_DEFAULT_LENGTH = 50;

function readNumber(key: string, fallback: number, min: number, max: number): number {
  const raw = readStorage(key);
  const value = Number(raw);
  if (raw === null || raw === '' || !Number.isFinite(value)) return fallback;
  return clamp(value, min, max);
}

function readFlag(key: string, fallback: boolean): boolean {
  const raw = readStorage(key);
  if (raw === 'on' || raw === '1' || raw === 'true') return true;
  if (raw === 'off' || raw === '0' || raw === 'false') return false;
  return fallback;
}

export let visual: VisualSettings;

export function detectWeakDevice(): boolean {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  return coarse || cores < 4;
}

export function loadVisualSettings(weak: boolean): void {
  visual = {
    motionBlur: readFlag(KEY_MB, true),
    motionBlurIntensity: readNumber(KEY_MB_INTENSITY, weak ? 36 : MB_DEFAULT_INTENSITY, 0, 100),
    motionBlurComfort: readFlag(KEY_MB_COMFORT, false),
    godRays: readFlag(KEY_GR, true),
    godRaysIntensity: readNumber(KEY_GR_INTENSITY, GR_DEFAULT_INTENSITY, 0, 100),
    godRaysLength: readNumber(KEY_GR_LENGTH, GR_DEFAULT_LENGTH, 0, 100),
    weakDevice: weak,
  };
}

export function saveVisualSettings(): void {
  const v = visual;
  writeStorage(KEY_MB, v.motionBlur ? 'on' : 'off');
  writeStorage(KEY_MB_INTENSITY, String(Math.round(v.motionBlurIntensity)));
  writeStorage(KEY_MB_COMFORT, v.motionBlurComfort ? 'on' : 'off');
  writeStorage(KEY_GR, v.godRays ? 'on' : 'off');
  writeStorage(KEY_GR_INTENSITY, String(Math.round(v.godRaysIntensity)));
  writeStorage(KEY_GR_LENGTH, String(Math.round(v.godRaysLength)));
}
