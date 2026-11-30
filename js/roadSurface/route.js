/* =========================================================================
 * ПОЛОТНО: АСФАЛЬТ, ТРОТУАРЫ, ЛИНИИ И ОТКОСЫ МАРШРУТА
 * -------------------------------------------------------------------------
 * Ленты по рядам: асфальт от кромки до кромки, бордюры и тротуары города,
 * двойная сплошная, краевые линии (из js/engine/road/marking.ts). Откосы — тот же профиль, что у декора
 * (G.shoulder); у развязки обрезаются у чужого асфальта.
 * ========================================================================= */
import * as THREE from 'three';
import { CURB_WIDTH_M, CURB_Y_M, SIDEWALK_WIDTH_M, SIDEWALK_Y_M } from '../engine/road/dressing.js';
import { AXIS_WIDTH_M, LINE_WIDTH_M } from '../engine/road/marking.js';
import { shoulderLats, stripSeam } from '../engine/road/shoulder.js';
import { G } from '../state.js';
import {
  RIBBON_LEN, RIBBON_SEGS, ROW, makeRibbon, pinchRow, rowEdge, rowLine, sampleBridge, sampleCity,
  sampleS, sampleY, seamAt, sections, shadeStrip
} from './rows.js';

/** Нормаль откоса берётся из уже поставленных вершин. */
function shadeSlope(geo) {
  const pos = geo.attributes.position.array;
  const norm = geo.attributes.normal.array;
  for (let r = 0; r < ROW; r++) {
    const ahead = r < ROW - 1;
    const r2 = ahead ? r + 1 : r - 1;
    const sign = ahead ? 1 : -1;
    for (let slot = 0; slot < 3; slot++) {
      const o = (r * 3 + slot) * 3;
      const n = (r2 * 3 + slot) * 3;
      const ax = (pos[n] - pos[o]) * sign;
      const ay = (pos[n + 1] - pos[o + 1]) * sign;
      const az = (pos[n + 2] - pos[o + 2]) * sign;
      const across = slot < 2 ? slot + 1 : slot - 1;
      const b = (r * 3 + across) * 3;
      const vx = pos[b] - pos[o];
      const vy = pos[b + 1] - pos[o + 1];
      const vz = pos[b + 2] - pos[o + 2];
      let nx = ay * vz - az * vy;
      let ny = az * vx - ax * vz;
      let nz = ax * vy - ay * vx;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const len = Math.hypot(nx, ny, nz) || 1;
      norm[o] = nx / len; norm[o + 1] = ny / len; norm[o + 2] = nz / len;
    }
  }
  geo.attributes.normal.needsUpdate = true;
}

/** Лента по рядам: центр и ширина — функции ряда. Null — линии здесь нет. На стыке рвётся. */
export function updateLateralStrip(mesh, latAt, width, yOffset) {
  const pos = mesh.geometry.attributes.position;
  const halfW = width * 0.5;
  let prev = null;
  for (let r = 0; r < ROW; r++) {
    const lat = latAt(r);
    const s = sampleS[r];
    const y = sampleY[r] + yOffset;
    const idx = r * 2;
    if (lat == null) {
      const c = prev ?? G.roads.embed(s, 0);
      pos.setXYZ(idx, c.x, y, c.z);
      pos.setXYZ(idx + 1, c.x, y, c.z);
      prev = c;
      continue;
    }
    const a = G.roads.embed(s, lat - halfW);
    const b = G.roads.embed(s, lat + halfW);
    pos.setXYZ(idx, a.x, y, a.z);
    pos.setXYZ(idx + 1, b.x, y, b.z);
    if (seamAt(r)) pinchRow(pos, r, 2);
    prev = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
  }
  pos.needsUpdate = true;
}

/** Тротуар и бордюр города: снаружи кромки. */
function updateCityStrip(mesh, side, baseWidth, width, yOffset) {
  let maxWeight = 0;
  for (let r = 0; r < ROW; r++) if (sampleCity[r] > maxWeight) maxWeight = sampleCity[r];
  mesh.visible = maxWeight > 0.02;
  if (!mesh.visible) return;
  const pos = mesh.geometry.attributes.position;
  let prevEdge = null;
  for (let r = 0; r < ROW; r++) {
    const cw = sampleCity[r];
    const s = sampleS[r];
    const edge = rowEdge(r, side);
    const jumped = seamAt(r) || stripSeam(prevEdge, edge);
    prevEdge = edge;
    const outward = side < 0 ? -1 : 1;
    const halfW = jumped ? 0 : width * 0.5 * cw;
    const center = edge + outward * (baseWidth * cw + halfW);
    const y = sampleY[r] + yOffset;
    const a = G.roads.embed(s, center - halfW);
    const b = G.roads.embed(s, center + halfW);
    pos.setXYZ(r * 2, a.x, y, a.z);
    pos.setXYZ(r * 2 + 1, b.x, y, b.z);
    if (jumped) pinchRow(pos, r, 2);
  }
  pos.needsUpdate = true;
}

function makeSlope() {
  const geo = new THREE.PlaneGeometry(85, RIBBON_LEN, 2, RIBBON_SEGS);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, G.M.grass);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  G.scene.add(mesh);
  return mesh;
}

/** Создаёт ленты маршрута. Возвращает обновление на кадр. */
export function initRouteStrips() {
  const roadMesh = makeRibbon(1, G.M.road);
  const sidewalkLeftMesh = makeRibbon(SIDEWALK_WIDTH_M, G.M.sidewalk);
  const sidewalkRightMesh = makeRibbon(SIDEWALK_WIDTH_M, G.M.sidewalk);
  const curbLeftMesh = makeRibbon(CURB_WIDTH_M, G.M.curbWhite);
  const curbRightMesh = makeRibbon(CURB_WIDTH_M, G.M.curbWhite);
  const centerDoubleLine1 = makeRibbon(AXIS_WIDTH_M, G.M.lineYellow);
  const centerDoubleLine2 = makeRibbon(AXIS_WIDTH_M, G.M.lineYellow);
  const edgeLineLeft = makeRibbon(LINE_WIDTH_M, G.M.lineWhite);
  const edgeLineRight = makeRibbon(LINE_WIDTH_M, G.M.lineWhite);
  for (const mesh of [sidewalkLeftMesh, sidewalkRightMesh, curbLeftMesh, curbRightMesh]) {
    mesh.receiveShadow = false;
  }
  const slopeLeftMesh = makeSlope();
  const slopeRightMesh = makeSlope();
  let lastSlopeShadeS = NaN;

  function updateRoadRibbon() {
    const pos = roadMesh.geometry.attributes.position;
    for (let r = 0; r < ROW; r++) {
      const s = sampleS[r];
      const y = sampleY[r];
      const sec = sections[r];
      const a = G.roads.embed(s, sec.left);
      const b = G.roads.embed(s, sec.right);
      pos.setXYZ(r * 2, a.x, y, a.z);
      pos.setXYZ(r * 2 + 1, b.x, y, b.z);
    }
    pos.needsUpdate = true;
    shadeStrip(roadMesh.geometry);
  }

  /**
   * Откосы маршрута. Профиль тот же, что у декора (G.shoulder).
   * У развязки откос обрезается у чужого асфальта и опускается к земле развязки,
   * под пролётом моста его нет совсем.
   */
  function updateSlopeRibbons() {
    const posL = slopeLeftMesh.geometry.attributes.position;
    const posR = slopeRightMesh.geometry.attributes.position;
    const sh = G.shoulder;
    for (let r = 0; r < ROW; r++) {
      const s = sampleS[r];
      const cy = sampleY[r];
      const sec = sections[r];
      const cityOuter = sh.cityEdge * sampleCity[r];
      const junction = G.roads.nearJunction(s, 200);
      const embW = Math.max(0, Math.min(1, G.roads.embankmentWeight(s)));
      const mix = (a, b) => a + (b - a) * embW;
      const idx = r * 3;
      for (const side of [-1, 1]) {
        const pos = side < 0 ? posL : posR;
        const edge = side < 0 ? sec.left : sec.right;
        const half = Math.abs(edge);
        const lats = shoulderLats(half, cityOuter, sh);
        let lip = lats.lip;
        let berm = lats.berm;
        let far = lats.far;
        let lipY = sh.lipY;
        let bermY = sh.bermY;
        let farY = sh.farY;
        if (side > 0 && embW > 0) {
          lip = mix(lip, half);
          berm = mix(berm, 17);
          far = mix(far, 30);
          lipY = mix(lipY, 0.08);
          bermY = mix(bermY, 0.08);
          farY = mix(farY, -6);
        }
        if (junction) {
          // У развязки земля ровная: откос спускается к нулю, а не поднимается бермой.
          bermY = Math.min(bermY, -cy + 0.02);
          farY = -cy - 0.05;
          const free = G.roads.freeSide(s, side);
          const limit = half + Math.max(0, free);
          lip = Math.min(lip, limit);
          berm = Math.min(berm, limit);
          far = Math.min(far, limit);
        }
        const dead = sampleBridge[r] === 1 || seamAt(r);
        const at = (fromCenter, height) => {
          const p = G.roads.embed(s, side * fromCenter);
          return [p.x, cy + height, p.z];
        };
        const pts = side < 0
          ? [at(far, farY), at(berm, bermY), at(lip, lipY)]
          : [at(lip, lipY), at(berm, bermY), at(far, farY)];
        if (dead) {
          const edgeP = side < 0 ? pts[2] : pts[0];
          for (let k = 0; k < 3; k++) pos.setXYZ(idx + k, ...edgeP);
          pinchRow(pos, r, 3);
        } else {
          for (let k = 0; k < 3; k++) pos.setXYZ(idx + k, ...pts[k]);
        }
      }
    }
    posL.needsUpdate = true;
    posR.needsUpdate = true;
  }

  return function updateRouteStrips(playerS) {
    updateRoadRibbon();

    // Тротуары и бордюры существуют только в городе.
    // Размеры — js/engine/road/dressing.ts, те же у дорог вне маршрута.
    updateCityStrip(curbLeftMesh, -1, 0.0, CURB_WIDTH_M, CURB_Y_M);
    updateCityStrip(curbRightMesh, 1, 0.0, CURB_WIDTH_M, CURB_Y_M);
    updateCityStrip(sidewalkLeftMesh, -1, CURB_WIDTH_M, SIDEWALK_WIDTH_M, SIDEWALK_Y_M);
    updateCityStrip(sidewalkRightMesh, 1, CURB_WIDTH_M, SIDEWALK_WIDTH_M, SIDEWALK_Y_M);

    // Линии — из разметки ряда (js/engine/road/marking.ts), тот же источник, что у дорог вне маршрута.
    updateLateralStrip(centerDoubleLine1, (r) => rowLine(r, 'axisL'), AXIS_WIDTH_M, 0.08);
    updateLateralStrip(centerDoubleLine2, (r) => rowLine(r, 'axisR'), AXIS_WIDTH_M, 0.08);
    updateLateralStrip(edgeLineLeft, (r) => rowLine(r, 'edgeL'), LINE_WIDTH_M, 0.025);
    updateLateralStrip(edgeLineRight, (r) => rowLine(r, 'edgeR'), LINE_WIDTH_M, 0.025);

    updateSlopeRibbons();
    if (Number.isNaN(lastSlopeShadeS) || Math.abs(playerS - lastSlopeShadeS) >= 4) {
      lastSlopeShadeS = playerS;
      shadeSlope(slopeLeftMesh.geometry);
      shadeSlope(slopeRightMesh.geometry);
    }
  };
}
