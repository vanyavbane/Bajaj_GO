/* =========================================================================
 * 5. ДОРОЖНОЕ ПОЛОТНО
 * -------------------------------------------------------------------------
 * Каждая дорога сети рисует себя сама кусками по своей длине: асфальт,
 * разметка, бордюр, тротуар, отбойник, разделитель МКАД, штриховка клина,
 * откосы. Маршрут байка и выбор съезда на вид дорог не влияют.
 *
 *   chunks.ts    — какие куски каких дорог нужны
 *   buildQueue.ts — сборка по шагам в пределах времени кадра
 *   chunk.ts     — сборка одного куска: асфальт, тротуар, откос
 *   ribbon.ts    — ленты вдоль дороги
 *   lines.ts     — разметка и штриховка клина
 *   guard.ts     — отбойник: где стоит, балка, столбики
 *   barrier.ts   — разделитель МКАД: сетка проездов, столкновение байка
 *   crossings.ts — мост развязки и земля вокруг
 *   gore.ts      — указатель на носу клина, кусты, зебра через съезд
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';
import { chunkMats, wetAsphalt } from './materials.js';
import { initChunks } from './chunks.js';
import { initCrossings } from './crossings.js';
import { initGore } from './gore.js';
import { createRoadDebrisMaterial, createRoadLitterMaterial } from './debris.js';

type Step = (playerS: number) => void;
type ChunkStep = (playerS: number, now: number) => void;
const noop: Step = () => {};
/** Шаги кадра частей полотна; собираются в initRoadSurface вместе с мешами. */
let updateChunks: ChunkStep = () => {};
let updateCrossings: Step = noop;
let updateGore = (): void => {};

/** Куски дорог, мост и клин подстраиваются под место байка. */
export function updateRoadSurface(playerS: number, now = performance.now()): void {
  updateChunks(playerS, now);
  updateCrossings(playerS);
  updateGore();
}

export function initRoadSurface(): void {
  // Асфальт съезда лежит под асфальтом шоссе: где они касаются, шоссе главнее.
  const rampMat = G.M.road.clone();
  rampMat.polygonOffset = true;
  rampMat.polygonOffsetFactor = 1;
  rampMat.polygonOffsetUnits = 1;
  chunkMats.ramp = rampMat;
  chunkMats.debris = createRoadDebrisMaterial();
  chunkMats.litter = createRoadLitterMaterial();
  const guardMat = G.M.chrome.clone();
  guardMat.side = THREE.DoubleSide;
  chunkMats.guard = guardMat;
  wetAsphalt.push(G.M.road, rampMat);

  updateChunks = initChunks();
  updateCrossings = initCrossings();
  updateGore = initGore();
}
