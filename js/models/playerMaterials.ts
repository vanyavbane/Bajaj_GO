/* =========================================================================
 * МОДЕЛИ: МАТЕРИАЛЫ И ПРИБОРКА ИГРОКА
 * -------------------------------------------------------------------------
 * Краска бака и акцента, стоп-сигнал, шины игрока и текстура приборки.
 * Создаются один раз в initPlayerMaterials() из initBike(), читаются всеми
 * сборщиками моделей, приборкой, освещением и кастомизацией без цикла на bike.ts.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';
import { vehicleRoughnessTexture } from '../render/sceneAccents.js';

export let tankMat: THREE.MeshStandardMaterial;
export let accentMat: THREE.MeshStandardMaterial;
export let tailLightBrakeMat: THREE.MeshStandardMaterial;
export let playerTireMat: THREE.MeshStandardMaterial;
export let playerTreadMat: THREE.MeshStandardMaterial;
export let dashCtx: CanvasRenderingContext2D;
export let dashTex: THREE.CanvasTexture;

export function initPlayerMaterials(): void {
  if (tankMat) return;
  tankMat = new THREE.MeshStandardMaterial({
    color: 0xcbd0d6,
    roughness: 0.4,
    roughnessMap: vehicleRoughnessTexture(),
    metalness: 0.28,
    envMapIntensity: 1.4,
  });
  accentMat = new THREE.MeshStandardMaterial({ color: 0xd9363e, roughness: 0.32, metalness: 0.35 });
  tailLightBrakeMat = new THREE.MeshStandardMaterial({ color: 0xff1744, emissive: 0xd50000, emissiveIntensity: 1.4 });

  // Отдельные материалы шин игрока: кастомизация меняет им map протектора,
  // не задевая колёса трафика, кокпита и кузова.
  playerTireMat = G.M.rubber.clone();
  playerTreadMat = G.M.rubberDark.clone();
  for (const m of [playerTireMat, playerTreadMat]) m.userData.ownMesh = true;

  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 256;
  const ctx = dashCanvas.getContext('2d');
  if (!ctx) throw new Error('Нет 2D-контекста для приборной панели');
  dashCtx = ctx;
  dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;
}
