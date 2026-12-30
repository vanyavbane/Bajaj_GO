/* =========================================================================
 * ТРАФИК: ЭЛЕКТРОСАМОКАТ С РАЙДЕРОМ
 * -------------------------------------------------------------------------
 * Геометрия самоката и райдера — js/models/scooter/* (скопировано из
 * quiet-harbor). Здесь только встраивание в конвейер createVehicleModel:
 * колёса крутятся (wheels), колонку поворачивают (frontPivots), райдер
 * отдельной группой для регдолла. Склейку статики и палитру делает
 * createVehicleModel (mergeStatic hiDetail/loDetail, palette: 'all').
 * ========================================================================= */
import * as THREE from 'three';
import { mergeStatic } from '../../mergeStatic.js';
import { G } from '../../state.js';
import { createOffroadScooter, DECK_TOP, FRONT_Z, REAR_Z, WHEEL_R, WHEEL_W } from '../scooter/scooterModel.js';
import { initPlayerMaterials } from '../playerMaterials.js';
import {
  addBlinker,
  addHeadGlow,
  addWheelShadow,
  b,
  headMat,
  tailMat,
  type VehicleBounds,
  type VehicleKit,
} from './kit.js';

interface ScooterExtras {
  riderGroup: THREE.Group;
  riderSeatPos: THREE.Vector3;
  riderSeatQuat: THREE.Quaternion;
  /** Меши с перекрашиваемыми зонами: у самоката зон нет, массив пуст. */
  painted: THREE.Mesh[];
  /** Пивоты суставов райдера для регдолл-анимации конечностей. */
  riderNodes: import('../scooter/scooterRider.js').RiderNodes;
}

export interface ScooterBuildResult {
  bounds: VehicleBounds;
  extras: ScooterExtras;
}

export function buildTrafficScooter(kit: VehicleKit): ScooterBuildResult {
  // tailLightBrakeMat и др. создаются идемпотентно (см. initPlayerMaterials).
  initPlayerMaterials();

  const { hiDetail, loDetail, wheels, frontPivots, blinkers } = kit;

  const scooter = createOffroadScooter();
  hiDetail.add(scooter.scooterGroup);

  // Райдер живёт отдельно от кузовной склейки: его выбрасывают из седла при
  // аварии (traffic/scooterRagdoll.ts). Суставы riderNodes сохраняем в keep,
  // чтобы процедурная анимация конечностей в полёте реально работала, а детали
  // внутри каждого сустава и внутри рулевой колонки склеиваем в один меш.
  const riderSeatPos = new THREE.Vector3(0, DECK_TOP, 0.06);
  const riderSeatQuat = new THREE.Quaternion();
  hiDetail.add(scooter.riderGroup);
  scooter.riderGroup.position.copy(riderSeatPos);
  scooter.riderGroup.quaternion.copy(riderSeatQuat);
  const riderJoints = Object.values(scooter.riderNodes) as THREE.Object3D[];
  for (const joint of riderJoints) {
    mergeStatic(joint, { keep: riderJoints.filter((other) => other !== joint), palette: 'all' });
  }
  mergeStatic(scooter.riderGroup, { keep: riderJoints, palette: 'all' });
  mergeStatic(scooter.stem, { keep: scooter.wheels, palette: 'all' });

  // Колёса крутятся по x, колонка с рулём поворачивается по y при перестроении.
  for (const wheel of scooter.wheels) wheels.push(wheel);
  frontPivots.push(scooter.stem);

  // Неподвижные тени колёс (внутри шины, склеиваются с кузовом).
  addWheelShadow(scooter.scooterGroup, 0, WHEEL_R, FRONT_Z, WHEEL_R, WHEEL_W);
  addWheelShadow(scooter.scooterGroup, 0, WHEEL_R, REAR_Z, WHEEL_R, WHEEL_W);

  // Ореол фары и задние поворотники (мигают при перестроении, как у всех).
  addHeadGlow(hiDetail, 0, 0.97, FRONT_Z - 0.1, 0.5);
  for (const s of [-1, 1]) addBlinker(hiDetail, blinkers, s * 0.1, 0.26, REAR_Z + 0.09, 0.05, 0.05);

  // Дальний LOD: узкий силуэт самоката и райдера, одна фара и один стоп
  // (склейку loDetail выполняет createVehicleModel в models/vehicles/index.ts).
  b(loDetail, 0.26, 0.16, 0.82, G.M.mattePlastic, 0, 0.13, 0.02);
  b(loDetail, 0.06, 0.86, 0.06, G.M.metalDark, 0, 0.55, FRONT_Z + 0.12);
  b(loDetail, 0.34, 0.6, 0.24, G.M.mattePlastic, 0, 1.12, 0.08);
  b(loDetail, 0.22, 0.26, 0.26, G.M.metalDark, 0, 1.6, 0.04);
  b(loDetail, 0.16, 0.05, 0.04, headMat, 0, 0.95, FRONT_Z - 0.06);
  b(loDetail, 0.08, 0.05, 0.03, tailMat, 0, 0.24, REAR_Z + 0.07);

  const bounds: VehicleBounds = {
    halfWidth: 0.36,
    halfLength: 0.6,
    roofHeight: 1.72,
    wheelRadius: WHEEL_R,
  };

  const extras: ScooterExtras = {
    riderGroup: scooter.riderGroup,
    riderSeatPos,
    riderSeatQuat,
    painted: [],
    riderNodes: scooter.riderNodes,
  };

  return { bounds, extras };
}
