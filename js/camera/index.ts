import * as THREE from 'three';
import { loadCamProfiles } from './profile.js';

export let camPosSmooth: THREE.Vector3;

export let camLookSmooth: THREE.Vector3;

/** Удерживается ли клавиша взгляда назад (B). */
export let lookBackActive = false;

export function setLookBack(active: boolean): void {
  lookBackActive = active;
}

/**
 * Камера: profile.ts — FOV и высота кокпита по мотоциклу, follow.ts —
 * слежение и видимость моделей, dashboard.ts — приборка, settings.ts —
 * экран настроек. Здесь только стартовое состояние.
 */
export function initCamera(): void {
  camPosSmooth = new THREE.Vector3(0, 3.1, 6.4);
  camLookSmooth = new THREE.Vector3(0, 1.2, -32);
  lookBackActive = false;
  loadCamProfiles();
}
