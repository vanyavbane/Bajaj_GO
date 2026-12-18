/* =========================================================================
 * ОБЛАКА
 * -------------------------------------------------------------------------
 * Два слоя: обычные облака и грозовые тучи (проявляются в дождь, weather.js).
 * Движение — atmosphere.js (дрейф, курс, видимость по биому), после него
 * G.syncCloudInstances переносит позы облаков в матрицы коробок.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from './state.js';

/*
 * Облака: каждое — 3–7 коробок случайного размера. Раньше облако было
 * отдельным мешем (34 + 26 грозовых — до 60 вызовов отрисовки). Теперь все
 * коробки слоя — один InstancedMesh единичного куба: облака-группы остались
 * точками трансформации (их двигает atmosphere.js, там же c.visible), а
 * syncCloudInstances после атмосферы пишет матрицы видимых коробок.
 * flatShading берёт нормаль из производных экрана — неравномерный масштаб
 * куба на свет не влияет.
 */
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();

/** Слой облаков: точки трансформации + один InstancedMesh на все коробки. */
function cloudLayer(count, material, shape) {
  const list = [];
  let blocks = 0;
  for (let i = 0; i < count; i++) {
    const cg = new THREE.Group();
    const s = shape(i);
    const local = [];
    for (let b = 0; b < s.blocks; b++) {
      _pos.set((b - s.blocks / 2) * s.stepX * s.scale, (b % 2) * s.stepY * s.scale, (Math.random() - 0.5) * s.jitterZ * s.scale);
      _scl.set(s.w() * s.scale, s.h() * s.scale, s.d() * s.scale);
      local.push(new THREE.Matrix4().compose(_pos, _q, _scl));
    }
    blocks += local.length;
    cg.userData = { ...s.drift, blocks: local };
    list.push(cg);
  }
  const mesh = new THREE.InstancedMesh(unitBox, material, blocks);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return { list, mesh };
}

function syncLayer(layer) {
  let n = 0;
  for (const c of layer.list) {
    if (!c.visible) continue;
    c.updateMatrix();
    for (const local of c.userData.blocks) {
      _m.multiplyMatrices(c.matrix, local);
      layer.mesh.setMatrixAt(n++, _m);
    }
  }
  layer.mesh.count = n;
  layer.mesh.instanceMatrix.needsUpdate = true;
}

export function initClouds() {
  const cloudGroup = new THREE.Group();
  G.scene.add(cloudGroup);
  G.cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const clouds = cloudLayer(34, G.cloudMat, (i) => {
    const layer = i % 3;
    return {
      scale: 0.8 + layer * 0.45 + Math.random() * 0.4,
      blocks: 3 + (i % 4),
      stepX: 5.5, stepY: 1.4, jitterZ: 4,
      w: () => 9 + Math.random() * 10,
      h: () => 2.4 + Math.random() * 2.2,
      d: () => 7 + Math.random() * 8,
      drift: {
        ox: (Math.random() - 0.5) * 440,
        oy: 46 + layer * 22 + Math.random() * 12,
        oz: -40 - Math.random() * 380,
        driftSpeed: 1.6 + layer * 0.9 + Math.random() * 0.8
      }
    };
  });
  cloudGroup.add(clouds.mesh);
  G.clouds = clouds.list;

  // Грозовой слой: предсозданные voxel-тучи, проявляются только в дождь.
  G.stormCloudMat = new THREE.MeshLambertMaterial({
    color: 0x2a3140,
    flatShading: true,
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  G.stormCloudGroup = new THREE.Group();
  G.stormCloudGroup.visible = false;
  G.scene.add(G.stormCloudGroup);
  const storm = cloudLayer(26, G.stormCloudMat, (i) => {
    const layer = i % 3;
    return {
      scale: 1.15 + layer * 0.42 + Math.random() * 0.55,
      blocks: 4 + (i % 4),
      stepX: 7.2, stepY: 1.8, jitterZ: 5,
      w: () => 12 + Math.random() * 14,
      h: () => 3.2 + Math.random() * 3.0,
      d: () => 9 + Math.random() * 11,
      drift: {
        ox: (Math.random() - 0.5) * 460,
        oy: 50 + layer * 18 + Math.random() * 14,
        oz: -30 - Math.random() * 390,
        driftSpeed: 2.0 + layer * 1.0 + Math.random() * 1.0
      }
    };
  });
  G.stormCloudGroup.add(storm.mesh);
  G.stormClouds = storm.list;

  /** После atmosphere: облака встали на места — переписать матрицы коробок. */
  G.syncCloudInstances = () => {
    syncLayer(clouds);
    if (G.stormCloudGroup.visible) syncLayer(storm);
  };
}
