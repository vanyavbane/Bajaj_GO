/* =========================================================================
 * ПОЛОТНО: ЕДИНЫЙ БЕСШОВНЫЙ МЕШ УЗЛА ВЕТВЛЕНИЯ (ForkMeshBuilder)
 * -------------------------------------------------------------------------
 * Строит весь узел ветвления (exit-right, exit-left, y-fork) из ForkNode
 * как сварную 3D-геометрию:
 *   - единый асфальт до открытия островка, затем две сварные ветки без щели
 *   - асфальтированный клин (gore) с чёткой штриховкой строго внутри V-линий
 *   - травяной островок безопасности с буфером и дорожным щитом
 *   - выходные продолжения обеих веток, сваренные вершинами с последним рядом
 *   - отбойники по внешним кромкам и островку
 * ========================================================================= */
import * as THREE from 'three';

const STEP_M = 2;

function buildRibbon(rows, material, receiveShadow = true) {
  if (rows.length < 2) return null;
  const pos = new Float32Array(rows.length * 6);
  const uv = new Float32Array(rows.length * 4);
  const idx = [];
  for (let i = 0; i < rows.length; i++) {
    const [l, r, v] = rows[i];
    pos.set([l.x, l.y, l.z, r.x, r.y, r.z], i * 6);
    uv.set([0, v, 1, v], i * 4);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

const lift = (p, dy) => ({ x: p.x, y: p.y + dy, z: p.z });

function lerpPt(a, b, t) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

/**
 * Строит 3D-группу бесшовного узла ветвления + продолжений веток.
 * @param {import('../engine/road/branch.ts').ForkNode} node
 * @param {{ asphalt: THREE.Material, lineWhite: THREE.Material, lineYellow: THREE.Material, grass: THREE.Material, guard: THREE.Material, bollard?: THREE.Material }} mats
 * @param {{ leadInM?: number, outLengthM?: number }} [opts]
 */
export function buildForkMesh(node, mats, opts = {}) {
  const leadInM = opts.leadInM ?? 80;
  const outLengthM = opts.outLengthM ?? 240;
  const spec = node.spec;
  const group = new THREE.Group();
  group.name = `fork:${spec.id}`;

  const add = (m) => { if (m) group.add(m); };

  // 1. Подводящий участок [-leadInM, 0], сваренный с u = 0.
  const s0 = node.slice(0);
  const fx = Math.sin(node.origin.heading);
  const fz = -Math.cos(node.origin.heading);
  const shiftPt = (p, d) => ({ x: p.x + fx * d, y: p.y, z: p.z + fz * d });
  const leadRows = [];
  const leadSteps = Math.max(1, Math.ceil(leadInM / STEP_M));
  for (let i = 0; i <= leadSteps; i++) {
    const d = -leadInM + (leadInM * i) / leadSteps;
    leadRows.push([shiftPt(s0.leftL, d), shiftPt(s0.rightR, d), d / 40]);
  }
  add(buildRibbon(leadRows, mats.asphalt));

  // 2. Внутренние срезы узла [0, splitLengthM] (с точными точками goreOpenU и noseU).
  const uSet = new Set([0, node.goreOpenU, node.noseU, spec.splitLengthM]);
  const nSteps = Math.max(1, Math.ceil(spec.splitLengthM / STEP_M));
  for (let i = 0; i <= nSteps; i++) uSet.add((spec.splitLengthM * i) / nSteps);
  const uList = [...uSet].sort((a, b) => a - b);
  const slices = uList.map((u) => node.slice(u));

  // Асфальт левой и правой веток внутри узла: до goreOpenU они касаются по общей линии (сварной шов!).
  const leftRows = [];
  const rightRows = [];
  const goreAsphaltRows = [];
  const goreGrassRows = [];
  const edgeLL = [];
  const edgeRR = [];
  const goreLineL = [];
  const goreLineR = [];

  /**
   * Добавляет строку полосы разметки с гарантированной правильной ориентацией
   * нормали вверх (+Y): для левой кромки (isRightEdge = false) — от кромки внутрь,
   * для правой кромки (isRightEdge = true) — изнутри к кромке (всегда слева направо).
   */
  const lineStrip = (rows, p, inward, w = 0.16, v = 0, isRightEdge = false, inset = 0.22) => {
    const dx = inward.x - p.x;
    const dz = inward.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dx / len;
    const nz = dz / len;
    const outer = { x: p.x + nx * inset, y: p.y + 0.03, z: p.z + nz * inset };
    const inner = { x: p.x + nx * (inset + w), y: p.y + 0.03, z: p.z + nz * (inset + w) };
    rows.push(isRightEdge ? [inner, outer, v] : [outer, inner, v]);
  };

  for (const sl of slices) {
    const v = sl.u / 40;
    if (sl.leftLatR - sl.leftLatL > 0.2) {
      leftRows.push([sl.leftL, sl.leftR, v]);
      lineStrip(edgeLL, sl.leftL, sl.leftR, 0.16, v, false);
    }
    if (sl.rightLatR - sl.rightLatL > 0.2) {
      rightRows.push([sl.rightL, sl.rightR, v]);
      lineStrip(edgeRR, sl.rightR, sl.rightL, 0.16, v, true);
    }
    if (sl.u >= node.goreOpenU - 1e-4 && sl.u <= node.noseU + 1e-4 && sl.goreGapM > 0.05) {
      goreAsphaltRows.push([lift(sl.leftR, -0.002), lift(sl.rightL, -0.002), v]);
      // Границы островка рисуем прямо на кромках leftR и rightL (сдвиг 0), чтобы они
      // сходились в чистый V-клин в точке goreOpenU и не пересекались.
      lineStrip(goreLineL, sl.leftR, sl.leftL, 0.16, v, true, 0);
      lineStrip(goreLineR, sl.rightL, sl.rightR, 0.16, v, false, 0);
    }
    if (sl.u >= node.noseU - 1e-4 && sl.goreGapM > 0.1) {
      // Плавное заострение носа травяного островка на первых 5 м после noseU.
      const noseT = Math.min(1, (sl.u - node.noseU) / 5);
      const mid = lerpPt(sl.leftR, sl.rightL, 0.5);
      const gL = lerpPt(mid, sl.leftR, 0.15 + 0.85 * noseT);
      const gR = lerpPt(mid, sl.rightL, 0.15 + 0.85 * noseT);
      goreGrassRows.push([lift(gL, 0.02), lift(gR, 0.02), v]);
    }
  }

  add(buildRibbon(leftRows, mats.asphalt));
  add(buildRibbon(rightRows, mats.asphalt));
  add(buildRibbon(goreAsphaltRows, mats.asphalt));
  add(buildRibbon(goreGrassRows, mats.grass));
  add(buildRibbon(edgeLL, mats.lineWhite, false));
  add(buildRibbon(edgeRR, mats.lineWhite, false));
  add(buildRibbon(goreLineL, mats.lineWhite, false));
  add(buildRibbon(goreLineR, mats.lineWhite, false));

  // 3. Штриховка клина строго внутри [leftR + pad, rightL - pad] от goreOpenU до noseU.
  for (let u = node.goreOpenU + 6; u < node.noseU - 2.5; u += 5.5) {
    const slA = node.slice(u - 1.1);
    const slB = node.slice(u + 1.1);
    if (slA.goreGapM < 0.7 || slB.goreGapM < 0.7) continue;
    const p1 = lift(lerpPt(slA.leftR, slA.rightL, 0.14), 0.035);
    const p2 = lift(lerpPt(slB.leftR, slB.rightL, 0.86), 0.035);
    const dirX = p2.x - p1.x;
    const dirZ = p2.z - p1.z;
    const len = Math.hypot(dirX, dirZ) || 1;
    const px = (-dirZ / len) * 0.14;
    const pz = (dirX / len) * 0.14;
    // Порядок вершин: нормаль строго вверх (+Y).
    add(buildRibbon([
      [{ x: p1.x - px, y: p1.y, z: p1.z - pz }, { x: p1.x + px, y: p1.y, z: p1.z + pz }, 0],
      [{ x: p2.x - px, y: p2.y, z: p2.z - pz }, { x: p2.x + px, y: p2.y, z: p2.z + pz }, 1],
    ], mats.lineWhite, false));
  }

  // 4. Выходные продолжения обеих веток, сваренные вершинами с последним срезом u = splitLengthM!
  const endSlice = slices[slices.length - 1];
  for (const branch of [node.leftBranch, node.rightBranch]) {
    const halfW = branch.widthM * 0.5;
    const len = Math.min(outLengthM, branch.path.length);
    const steps = Math.max(1, Math.ceil(len / STEP_M));
    const bRows = [];
    const bEdgeL = [];
    const bEdgeR = [];
    const bGuardL = [];
    const bGuardR = [];

    // Первая строка — точные вершины endSlice (100% сварка без щели!).
    const startL = branch.side === 'left' ? endSlice.leftL : endSlice.rightL;
    const startR = branch.side === 'left' ? endSlice.leftR : endSlice.rightR;
    bRows.push([startL, startR, spec.splitLengthM / 40]);
    lineStrip(bEdgeL, startL, startR, 0.16, 0, false);
    lineStrip(bEdgeR, startR, startL, 0.16, 0, true);

    for (let i = 1; i <= steps; i++) {
      const s = (len * i) / steps;
      const p = branch.path.pose(s);
      const l = { x: p.x - p.rx * halfW, y: p.y, z: p.z - p.rz * halfW };
      const r = { x: p.x + p.rx * halfW, y: p.y, z: p.z + p.rz * halfW };
      const v = (spec.splitLengthM + s) / 40;
      bRows.push([l, r, v]);
      lineStrip(bEdgeL, l, r, 0.16, v, false);
      lineStrip(bEdgeR, r, l, 0.16, v, true);

      // Отбойники по бокам выходных веток.
      const gL = { x: l.x - p.rx * 0.45, y: l.y, z: l.z - p.rz * 0.45 };
      const gR = { x: r.x + p.rx * 0.45, y: r.y, z: r.z + p.rz * 0.45 };
      bGuardL.push([lift(gL, 0.35), lift(gL, 0.78), v]);
      bGuardR.push([lift(gR, 0.35), lift(gR, 0.78), v]);
    }
    add(buildRibbon(bRows, mats.asphalt));
    add(buildRibbon(bEdgeL, mats.lineWhite, false));
    add(buildRibbon(bEdgeR, mats.lineWhite, false));
    add(buildRibbon(bGuardL, mats.guard, false));
    add(buildRibbon(bGuardR, mats.guard, false));
  }

  // 5. Сигнальная тумба точно на носу травяного островка.
  const nose = node.slice(node.noseU + 1.5);
  const nosePt = lerpPt(nose.leftR, nose.rightL, 0.5);
  const bollardMat = mats.bollard || new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.4,
    roughness: 0.45,
  });
  const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 1.0, 12), bollardMat);
  bollard.position.set(nosePt.x, nosePt.y + 0.5, nosePt.z);
  group.add(bollard);

  return group;
}
