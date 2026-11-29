/* =========================================================================
 * ПОЛОТНО: ОТБОЙНИКИ ВДОЛЬ КРОМКИ АСФАЛЬТА
 * -------------------------------------------------------------------------
 * Балка тянется по фактической кромке, вместе с полосой торможения,
 * поэтому силуэт дороги повторяется без изломов. Живёт только в городе
 * и на МКАД: толщина и высота гаснут вместе с весом биома.
 * ========================================================================= */
import * as THREE from 'three';
import { stripSeam } from '../engine/road/shoulder.js';
import { G } from '../state.js';
import { RIBBON_BEHIND, RIBBON_LEN, ROW, dummy, pinchRow, rowEdge, sampleS, sampleY, seamAt } from './rows.js';

const GUARD_OFFSET = 0.55;
const GUARD_HALF = 0.09;
const GUARD_MID = 0.52;
const GUARD_LOW = 0.40;
const GUARD_HIGH = 0.64;
const GUARD_POST_STEP = 8;
const MAX_GUARD_POSTS = 128;

function metroWeight(s) {
  return Math.max(G.roads.cityWeight(s), G.roads.mkadWeight(s));
}

function metroAhead() {
  for (let r = 0; r < ROW; r += 4) if (metroWeight(sampleS[r]) > 0.02) return true;
  return false;
}

export function initGuards() {
  const guardMat = G.M.chrome.clone();
  guardMat.side = THREE.DoubleSide;

  function makeGuardRibbon() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ROW * 4 * 3), 3));
    const idx = [];
    for (let r = 0; r < ROW - 1; r++) {
      const a = r * 4;
      const b = (r + 1) * 4;
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        idx.push(a + k, a + k2, b + k2, a + k, b + k2, b + k);
      }
    }
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, guardMat);
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.visible = false;
    G.scene.add(mesh);
    return mesh;
  }

  const guardLeftMesh = makeGuardRibbon();
  const guardRightMesh = makeGuardRibbon();

  const guardPostMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.22, 0.62, 0.22), guardMat, MAX_GUARD_POSTS
  );
  guardPostMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  guardPostMesh.frustumCulled = false;
  guardPostMesh.castShadow = true;
  G.scene.add(guardPostMesh);

  function updateGuardRibbon(mesh, side) {
    if (!metroAhead()) {
      mesh.visible = false;
      return;
    }
    const pos = mesh.geometry.attributes.position;
    const arr = pos.array;
    let maxWeight = 0;
    let prevEdge = null;
    for (let r = 0; r < ROW; r++) {
      const s = sampleS[r];
      const weight = metroWeight(s);
      if (weight > maxWeight) maxWeight = weight;
      const edge = rowEdge(r, side);
      const jumped = seamAt(r) || stripSeam(prevEdge, edge);
      prevEdge = edge;
      const vis = jumped ? 0 : (weight > 0.02 ? weight : 0);
      const lat = edge + (side < 0 ? -GUARD_OFFSET : GUARD_OFFSET);
      const half = GUARD_HALF * vis;
      const low = GUARD_MID + (GUARD_LOW - GUARD_MID) * vis;
      const high = GUARD_MID + (GUARD_HIGH - GUARD_MID) * vis;
      const cy = sampleY[r];
      const left = G.roads.embed(s, lat - half);
      const right = G.roads.embed(s, lat + half);
      const o = r * 12;
      const put = (slot, point, h) => {
        const p = o + slot * 3;
        arr[p] = point.x;
        arr[p + 1] = cy + h;
        arr[p + 2] = point.z;
      };
      put(0, left, low);
      put(1, right, low);
      put(2, right, high);
      put(3, left, high);
      if (jumped) pinchRow(pos, r, 4);
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.visible = maxWeight > 0.02;
  }

  function updateGuardPosts(playerS) {
    const start = Math.floor((playerS - RIBBON_BEHIND) / GUARD_POST_STEP) * GUARD_POST_STEP;
    const end = playerS - RIBBON_BEHIND + RIBBON_LEN;
    let used = 0;
    for (let s = start; s <= end && used + 2 <= MAX_GUARD_POSTS; s += GUARD_POST_STEP) {
      const weight = metroWeight(s);
      if (weight <= 0.02) continue;
      for (const side of [-1, 1]) {
        if (used >= MAX_GUARD_POSTS) break;
        const lat = G.roads.edge(s, side) + (side < 0 ? -GUARD_OFFSET : GUARD_OFFSET);
        dummy.scale.set(weight, weight, weight);
        G.placeBeside(dummy, s, lat, 0.31 * weight);
        dummy.updateMatrix();
        guardPostMesh.setMatrixAt(used++, dummy.matrix);
      }
    }
    guardPostMesh.count = used;
    guardPostMesh.visible = used > 0;
    if (used > 0) guardPostMesh.instanceMatrix.needsUpdate = true;
  }

  return function updateGuards(playerS) {
    updateGuardRibbon(guardLeftMesh, -1);
    updateGuardRibbon(guardRightMesh, 1);
    updateGuardPosts(playerS);
  };
}
