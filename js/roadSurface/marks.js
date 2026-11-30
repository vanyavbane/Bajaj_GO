/* =========================================================================
 * ПОЛОТНО: ШТРИХИ МЕЖДУ ПОЛОСАМИ И БЕТОННЫЙ ОТБОЙНИК МКАД
 * -------------------------------------------------------------------------
 * Штрихи — инстансы по G.roads.routeDashes: рисунок по s каждой дороги
 * (js/engine/road/marking.ts), как у дорог вне маршрута.
 * Отбойник стоит на границе направлений МКАД: сплошной участок 90 м,
 * проезд 10 м. Сетка привязана к общему пробегу, поэтому проезд не съезжает.
 * G.medianBlocksBike — тот же отбойник для столкновения байка.
 * ========================================================================= */
import * as THREE from 'three';
import { DASH_LEN_M, LINE_WIDTH_M } from '../engine/road/marking.js';
import { G } from '../state.js';
import { RIBBON_BEHIND, RIBBON_LEN, dummy, placeAlongLane } from './rows.js';

const MAX_DASHES = 768;

const BARRIER_PERIOD = 100;
const BARRIER_GAP = 10;
const BARRIER_HALF_W = 0.31;
const MAX_BLOCKS = 192;

function barrierGapAt(s) {
  const meters = G.roads.odometer + s;
  const local = ((meters % BARRIER_PERIOD) + BARRIER_PERIOD) % BARRIER_PERIOD;
  return local >= BARRIER_PERIOD - BARRIER_GAP;
}

/** Бетон стоит на границе направлений дороги МКАД. */
function barrierLats(s) {
  if (G.roads.mkadWeight(s) < 0.08) return [];
  const axis = G.roads.marks(s).axis;
  return axis == null ? [] : [axis];
}

/** Отбойник под байком: куда его оттолкнуть, или null. */
function medianBlocksBike(s, lat, halfPlayer) {
  const weight = G.roads.mkadWeight(s);
  if (weight < 0.55 || barrierGapAt(s)) return null;
  const reach = BARRIER_HALF_W + halfPlayer;
  let nearest = null;
  let best = Infinity;
  for (const at of barrierLats(s)) {
    const gap = Math.abs(lat - at);
    if (gap < reach && gap < best) {
      best = gap;
      nearest = at;
    }
  }
  if (nearest == null) return null;
  return { lat: nearest, clear: reach + 0.12 };
}

export function initMarks() {
  const dashGeo = new THREE.BoxGeometry(LINE_WIDTH_M, 0.035, DASH_LEN_M);
  const dashMesh = new THREE.InstancedMesh(dashGeo, G.M.lineWhite, MAX_DASHES);
  dashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dashMesh.frustumCulled = false;
  dashMesh.receiveShadow = true;
  G.scene.add(dashMesh);

  const blockGeo = new THREE.BoxGeometry(0.62, 0.92, 3.6);
  const blockMesh = new THREE.InstancedMesh(blockGeo, G.M.concrete, MAX_BLOCKS);
  blockMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  blockMesh.frustumCulled = false;
  blockMesh.castShadow = true;
  G.scene.add(blockMesh);

  G.medianBlocksBike = medianBlocksBike;

  function updateDashes(playerS) {
    let used = 0;
    for (const dash of G.roads.routeDashes(playerS - RIBBON_BEHIND + 2, playerS + RIBBON_LEN - RIBBON_BEHIND)) {
      if (used >= MAX_DASHES) break;
      dummy.scale.set(1, 1, 1);
      placeAlongLane(dummy, dash.s, dash.lat, 0.03);
      dummy.updateMatrix();
      dashMesh.setMatrixAt(used++, dummy.matrix);
    }
    dashMesh.count = used;
    if (used > 0) dashMesh.instanceMatrix.needsUpdate = true;
  }

  function updateBarrier(playerS) {
    const spacing = 4.2;
    const startS = Math.floor((playerS - 20) / spacing) * spacing;
    let used = 0;
    for (let k = 0; k < 80; k++) {
      if (used >= MAX_BLOCKS) break;
      const s = startS + k * spacing;
      if (s < playerS - RIBBON_BEHIND + 2) continue;
      const weight = G.roads.mkadWeight(s);
      const vis = weight > 0.08 && !barrierGapAt(s) ? weight : 0;
      if (vis <= 0.02) continue;
      for (const lat of barrierLats(s)) {
        if (used >= MAX_BLOCKS) break;
        dummy.scale.set(1, vis, 1);
        G.placeOnRoad(dummy, s, lat, 0.46 * vis);
        dummy.updateMatrix();
        blockMesh.setMatrixAt(used++, dummy.matrix);
      }
    }
    blockMesh.count = used;
    if (used > 0) blockMesh.instanceMatrix.needsUpdate = true;
  }

  return { updateDashes, updateBarrier };
}
