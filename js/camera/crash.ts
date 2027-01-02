/* =========================================================================
 * КАМЕРА ПОСЛЕ АВАРИИ
 * -------------------------------------------------------------------------
 * Мягко идёт за гонщиком сзади и чуть сбоку, потом медленно обходит его.
 * Окно итогов закрывает часть экрана, поэтому кадр сдвигается так, чтобы
 * гонщик остался в свободной части.
 * ========================================================================= */
import { crash } from '../crash/state.js';
import { G } from '../state.js';
import { onLifecycle } from '../lifecycle.js';
import { camLookSmooth, camPosSmooth } from './index.js';

const DISTANCE_M = 5;
const HEIGHT_M = 2.3;
/** Скорость обхода лежащего гонщика, рад/с. */
const DRIFT_RAD_S = 0.07;

/** Высота, с которой видно поверх машины, едущей на камеру; 0 — рядом никого. */
function clearOfCars(): number {
  let top = 0;
  for (const car of G.trafficPool) {
    if (!car.active) continue;
    const p = car.model.root.position;
    const dx = p.x - camPosSmooth.x;
    const dz = p.z - camPosSmooth.z;
    const along = Math.abs(dx * crash.dirX + dz * crash.dirZ);
    const side = Math.abs(dx * crash.dirZ - dz * crash.dirX);
    if (along < 16 && side < car.model.halfWidth + 1) top = Math.max(top, p.y + car.model.roofHeight + 0.7);
  }
  return top;
}

/** Доля сдвига кадра под окно итогов, 0…1. */
let shift = 0;

/** Камера начинает с того места, где была в заезде, в том числе в кокпите. */
export function beginCrashCamera(): void {
  G.camera.updateWorldMatrix(true, false);
  camPosSmooth.setFromMatrixPosition(G.camera.matrixWorld);
  G.camera.getWorldDirection(camLookSmooth).multiplyScalar(8).add(camPosSmooth);
  shift = 0;
}

export function endCrashCamera(): void {
  if (G.camera.view?.enabled) G.camera.clearViewOffset();
}

onLifecycle('enterMenu', endCrashCamera, 'crashCamera:menu');
onLifecycle('beforeRunStart', endCrashCamera, 'crashCamera:run');

function shiftForSheet(dt: number): void {
  if (crash.phase !== 'dead') return;
  shift += (1 - shift) * Math.min(1, dt * 4);
  const box = document.querySelector('#overlay .ds-sheet')?.getBoundingClientRect();
  if (!box) return;
  const w = innerWidth;
  const h = innerHeight;
  const beside = box.width < w * 0.75;
  const dx = beside ? (box.width / 2) * shift : 0;
  const dy = beside ? 0 : (box.height / 2) * shift;
  G.camera.setViewOffset(w, h, dx, dy, w, h);
}

export function updateCrashCamera(dt: number): void {
  const body = crash.rider;
  if (!body) return;
  if (G.camera.parent !== G.scene) G.scene.add(G.camera);
  if (Math.abs(G.camera.fov - 75) > 0.01) {
    G.camera.fov += (75 - G.camera.fov) * Math.min(1, dt * 4);
    G.camera.updateProjectionMatrix();
  }
  const turn = Math.max(0, crash.time - 1.5) * DRIFT_RAD_S + 0.35;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const backX = -(crash.dirX * c - crash.dirZ * s);
  const backZ = -(crash.dirX * s + crash.dirZ * c);
  const { x, y, z } = body.pos;

  // Летит вместе с гонщиком и плавно подбирает место: иначе на скорости он убегает из кадра.
  const { vel } = body;
  camPosSmooth.x += vel.x * dt;
  camPosSmooth.z += vel.z * dt;
  camLookSmooth.x += vel.x * dt;
  camLookSmooth.z += vel.z * dt;

  const follow = 1 - Math.exp(-dt * 2.6);
  camPosSmooth.x += (x + backX * DISTANCE_M - camPosSmooth.x) * follow;
  const over = clearOfCars();
  const lift = Math.max(y + HEIGHT_M, over);
  camPosSmooth.y += (lift - camPosSmooth.y) * (over > camPosSmooth.y ? 1 - Math.exp(-dt * 9) : follow);
  camPosSmooth.z += (z + backZ * DISTANCE_M - camPosSmooth.z) * follow;
  const look = 1 - Math.exp(-dt * 7);
  camLookSmooth.x += (x - camLookSmooth.x) * look;
  camLookSmooth.y += (y + 0.2 - camLookSmooth.y) * look;
  camLookSmooth.z += (z - camLookSmooth.z) * look;
  G.camera.position.copy(camPosSmooth);
  G.camera.lookAt(camLookSmooth);
  shiftForSheet(dt);
}
