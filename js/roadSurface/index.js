/* =========================================================================
 * 5. ДОРОЖНОЕ ПОЛОТНО
 * -------------------------------------------------------------------------
 * Каждая дорога сети рисует себя сама кусками по своей длине: асфальт,
 * разметка, бордюр, тротуар, отбойник, разделитель МКАД, штриховка клина,
 * откосы. Маршрут байка и выбор съезда на вид дорог не влияют.
 *
 *   chunks.js    — какие куски каких дорог нужны, очередь сборки
 *   chunk.js     — сборка одного куска
 *   barrier.js   — разделитель МКАД: сетка проездов, столкновение байка
 *   crossings.js — мост развязки и земля вокруг
 *   gore.js      — указатель на носу клина, кусты, зебра через съезд
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';
import { initBarrier } from './barrier.js';
import { chunkMats } from './chunk.js';
import { initChunks } from './chunks.js';
import { initCrossings } from './crossings.js';
import { initGore } from './gore.js';

export function initRoadSurface() {
  // Асфальт съезда лежит под асфальтом шоссе: где они касаются, шоссе главнее.
  const rampMat = G.M.road.clone();
  rampMat.polygonOffset = true;
  rampMat.polygonOffsetFactor = 1;
  rampMat.polygonOffsetUnits = 1;
  chunkMats.ramp = rampMat;
  const guardMat = G.M.chrome.clone();
  guardMat.side = THREE.DoubleSide;
  chunkMats.guard = guardMat;
  // Все асфальты мокнут вместе: погода красит весь список через js/weather.js.
  G.roadWetMats = [G.M.road, rampMat];

  initBarrier();
  const updateChunks = initChunks();
  const updateCrossings = initCrossings();
  const updateGore = initGore();

  G.updateRoadSurface = (playerS) => {
    updateChunks(playerS);
    updateCrossings(playerS);
    updateGore();
  };
}
