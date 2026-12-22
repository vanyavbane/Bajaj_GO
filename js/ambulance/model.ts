/* =========================================================================
 * СКОРАЯ: МОДЕЛЬ
 * -------------------------------------------------------------------------
 * Белый фургон «Газели» с красным крестом и двумя синими маячками.
 * Материалы маячков создаются один раз и только меняют прозрачность.
 * ========================================================================= */
import * as THREE from 'three';
import { mergeStatic } from '../mergeStatic.js';
import { buildGazelle } from '../models/vehicles/gazelle.js';
import { b, paint } from '../models/vehicles/kit.js';
import type { AmbulanceBeacon } from '../engine/traffic/ambulance.js';
import { G } from '../state.js';

const BEACON_BLUE = 0x1565ff;

/** Модель скорой: колёса и поворотники для анимации, маячки, габариты. */
export interface AmbulanceModel {
  root: THREE.Group;
  hiDetail: THREE.Group;
  loDetail: THREE.Group;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  blinkers: THREE.Object3D[];
  beacons: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; side: number }>;
  halfWidth: number;
  halfLength: number;
  roofHeight: number;
  wheelRadius: number;
}

let cached: AmbulanceModel | null = null;

function beaconMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: BEACON_BLUE,
    transparent: true,
    opacity: 0.04,
    depthWrite: false,
    toneMapped: false,
  });
}

function buildModel(): AmbulanceModel {
  const root = new THREE.Group();
  const hiDetail = new THREE.Group();
  const loDetail = new THREE.Group();
  root.add(hiDetail, loDetail);

  const wheels: THREE.Group[] = [];
  const frontPivots: THREE.Group[] = [];
  const blinkers: THREE.Object3D[] = [];
  const bodyMat = paint(0xf4f5f7);
  const redMat = paint(0xd32f2f);
  const crossMat = new THREE.MeshBasicMaterial({ color: 0xd32f2f, toneMapped: false });

  const bounds = buildGazelle({ hiDetail, loDetail, bodyMat, wheels, frontPivots, blinkers, idx: 91 }, true, false);

  // Красная полоса по бортам и красный крест — скорая, а не обычный фургон.
  const halfW = bounds.halfWidth;
  for (const side of [-1, 1]) {
    b(hiDetail, 0.04, 0.22, 3.6, redMat, side * (halfW + 0.035), 1.15, 1.0);
    b(hiDetail, 0.05, 0.62, 0.18, crossMat, side * (halfW + 0.045), 2.05, 0.55);
    b(hiDetail, 0.05, 0.18, 0.62, crossMat, side * (halfW + 0.045), 2.05, 0.55);
  }

  const beaconGeo = new THREE.BoxGeometry(0.56, 0.2, 0.46);
  const beacons: AmbulanceModel['beacons'] = [];
  for (const side of [-1, 1]) {
    const mat = beaconMaterial();
    const mesh = new THREE.Mesh(beaconGeo, mat);
    mesh.position.set(side * 0.52, bounds.roofHeight + 0.12, -1.15);
    root.add(mesh);
    beacons.push({ mesh, mat, side });
  }

  const moving = [...wheels, ...frontPivots, ...blinkers, ...beacons.map((x) => x.mesh)];
  mergeStatic(hiDetail, { keep: moving });
  loDetail.visible = false;
  for (const spin of wheels) mergeStatic(spin, { palette: 'one' });

  root.visible = false;
  return {
    root,
    hiDetail,
    loDetail,
    wheels,
    frontPivots,
    blinkers,
    beacons,
    halfWidth: bounds.halfWidth,
    halfLength: bounds.halfLength,
    roofHeight: bounds.roofHeight,
    wheelRadius: bounds.wheelRadius,
  };
}

/** Одна модель на игру: при повторном выезде она же и переиспользуется. */
export function ambulanceModel(): AmbulanceModel {
  if (!cached) {
    cached = buildModel();
    G.scene.add(cached.root);
  }
  return cached;
}

/** Синие маячки: яркость по таймеру, без создания материалов в кадре. */
export function setBeaconGlow(model: AmbulanceModel, glow: AmbulanceBeacon): void {
  for (const beacon of model.beacons) {
    beacon.mat.opacity = 0.04 + 0.9 * Math.max(0, Math.min(1, beacon.side < 0 ? glow.left : glow.right));
  }
}
