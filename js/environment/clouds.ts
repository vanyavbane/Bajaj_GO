/* =========================================================================
 * ОБЛАКА
 * -------------------------------------------------------------------------
 * Два слоя: обычные облака и грозовые тучи (проявляются в дождь, weather.ts).
 * Движение — atmosphere.ts (дрейф, курс, видимость по биому), после него
 * syncCloudInstances переносит позы облаков в матрицы мягких сферических
 * лопастей. Перекрывающиеся эллипсоиды дают слоистый силуэт без raymarch и
 * дополнительных проходов; цвет и подсветку времени суток задаёт atmosphere.ts.
 * ========================================================================= */
import * as THREE from 'three';
import { fxRandom } from '../engine/random.js';
import { G } from '../state.js';

export let cloudNodes: CloudNode[];

export let stormClouds: CloudNode[];

export let stormCloudMat: THREE.MeshLambertMaterial;

export let stormCloudGroup: THREE.Group;

export let cloudMat: THREE.MeshLambertMaterial;

interface CloudDrift {
  ox: number;
  oy: number;
  oz: number;
  driftSpeed: number;
}

/** Облако: точка трансформации, его дрейф, лопасти в локальных координатах
 *  и коэффициент яркости каждой лопасти (0.78…1.2). */
export class CloudNode extends THREE.Group {
  constructor(
    readonly drift: CloudDrift,
    readonly blocks: THREE.Matrix4[],
    readonly shades: Float32Array
  ) {
    super();
  }
}

interface CloudShape {
  scale: number;
  blocks: number;
  stepX: number;
  stepY: number;
  jitterZ: number;
  w: () => number;
  h: () => number;
  d: () => number;
  drift: CloudDrift;
}

interface CloudLayer {
  list: CloudNode[];
  mesh: THREE.InstancedMesh;
}

/*
 * Облака: каждое — 3–7 перекрывающихся эллипсоидных лопастей. Раньше облако
 * было отдельным мешем (34 + 26 грозовых — до 60 вызовов отрисовки). Теперь
 * все лопасти слоя — один InstancedMesh общей низкополигональной сферы:
 * облака-группы остались
 * точками трансформации (их двигает atmosphere.ts, там же c.visible), а
 * syncCloudInstances после атмосферы пишет матрицы видимых лопастей.
 * Сферическая геометрия сохраняет плавные нормали при неравномерном масштабе;
 * центральная лопасть шире, соседние смещены по высоте и глубине, чтобы убрать
 * эффект ровной цепочки одинаковых шаров.
 */
const cloudLobe = new THREE.SphereGeometry(1, 12, 8);
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _shade = new THREE.Color();

/** Слой облаков: точки трансформации + один InstancedMesh на все лопасти. */
function cloudLayer(count: number, material: THREE.Material, shape: (i: number) => CloudShape): CloudLayer {
  const list: CloudNode[] = [];
  let blocks = 0;
  for (let i = 0; i < count; i++) {
    const s = shape(i);
    const local: THREE.Matrix4[] = [];
    for (let b = 0; b < s.blocks; b++) {
      const along = s.blocks > 1 ? b / (s.blocks - 1) - 0.5 : 0;
      const centerLobe = b === Math.floor(s.blocks / 2);
      _pos.set(
        along * s.stepX * s.scale,
        (Math.sin((along + 0.5) * Math.PI) * 0.34 + (b % 2 ? 0.16 : -0.08)) * s.stepY * s.scale,
        (fxRandom() - 0.5) * s.jitterZ * s.scale
      );
      const lobeBoost = centerLobe ? 1.28 : 1;
      _scl.set(s.w() * s.scale * lobeBoost, s.h() * s.scale * (centerLobe ? 1.12 : 1), s.d() * s.scale * lobeBoost);
      local.push(new THREE.Matrix4().compose(_pos, _q, _scl));
    }
    blocks += local.length;
    // Коэффициент яркости каждой лопасти: разброс внутри облака даёт ему
    // объём, а не плоский силуэт. Генерируется один раз при инициализации.
    const shades = new Float32Array(s.blocks);
    for (let b = 0; b < s.blocks; b++) shades[b] = 0.78 + fxRandom() * 0.42;
    list.push(new CloudNode({ ...s.drift }, local, shades));
  }
  const mesh = new THREE.InstancedMesh(cloudLobe, material, blocks);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return { list, mesh };
}

function syncLayer(layer: CloudLayer): void {
  let n = 0;
  for (const c of layer.list) {
    if (!c.visible) continue;
    c.updateMatrix();
    let b = 0;
    for (const local of c.blocks) {
      _m.multiplyMatrices(c.matrix, local);
      layer.mesh.setMatrixAt(n, _m);
      // Цвет пишем вместе с матрицей: укладка коробок меняется вместе с
      // видимостью облаков (поле, тоннель), коэффициент должен следовать
      // за лопастью, а не за устаревшим номером экземпляра.
      layer.mesh.setColorAt(n, _shade.setScalar(c.shades[b]));
      b++;
      n++;
    }
  }
  layer.mesh.count = n;
  if (n > 0) {
    layer.mesh.instanceMatrix.needsUpdate = true;
    if (layer.mesh.instanceColor) layer.mesh.instanceColor.needsUpdate = true;
  }
}

/** Слои облаков; создаёт initClouds. */
let clouds: CloudLayer;
let storm: CloudLayer;

/** После atmosphere: облака встали на места — переписать матрицы коробок. */
export function syncCloudInstances(): void {
  syncLayer(clouds);
  if (stormCloudGroup.visible) syncLayer(storm);
}

export function initClouds(): void {
  const cloudGroup = new THREE.Group();
  G.scene.add(cloudGroup);
  cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false });
  clouds = cloudLayer(34, cloudMat, (i) => {
    const layer = i % 3;
    return {
      scale: 0.8 + layer * 0.45 + fxRandom() * 0.4,
      blocks: 3 + (i % 4),
      stepX: 5.5,
      stepY: 1.4,
      jitterZ: 4,
      w: () => 9 + fxRandom() * 10,
      h: () => 2.4 + fxRandom() * 2.2,
      d: () => 7 + fxRandom() * 8,
      drift: {
        ox: (fxRandom() - 0.5) * 440,
        oy: 46 + layer * 22 + fxRandom() * 12,
        oz: -40 - fxRandom() * 380,
        driftSpeed: 1.6 + layer * 0.9 + fxRandom() * 0.8,
      },
    };
  });
  cloudGroup.add(clouds.mesh);
  cloudNodes = clouds.list;

  // Грозовой слой: предсозданные voxel-тучи, проявляются только в дождь.
  stormCloudMat = new THREE.MeshLambertMaterial({
    color: 0x2a3140,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  stormCloudGroup = new THREE.Group();
  stormCloudGroup.visible = false;
  G.scene.add(stormCloudGroup);
  storm = cloudLayer(26, stormCloudMat, (i) => {
    const layer = i % 3;
    return {
      scale: 1.15 + layer * 0.42 + fxRandom() * 0.55,
      blocks: 4 + (i % 4),
      stepX: 7.2,
      stepY: 1.8,
      jitterZ: 5,
      w: () => 12 + fxRandom() * 14,
      h: () => 3.2 + fxRandom() * 3.0,
      d: () => 9 + fxRandom() * 11,
      drift: {
        ox: (fxRandom() - 0.5) * 460,
        oy: 50 + layer * 18 + fxRandom() * 14,
        oz: -30 - fxRandom() * 390,
        driftSpeed: 2.0 + layer * 1.0 + fxRandom() * 1.0,
      },
    };
  });
  stormCloudGroup.add(storm.mesh);
  stormClouds = storm.list;
}
