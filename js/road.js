import * as THREE from 'three';
import { G } from './state.js';

/* =========================================================================
 * ПОСТАНОВКА ОБЪЕКТОВ НА ДОРОГУ
 * -------------------------------------------------------------------------
 * Точка, курс и высоту даёт маршрут (js/roads/): s — одометр, lat — метры
 * от оси дороги маршрута в этой точке, вправо положительные. Любой объект
 * на трассе ставится только через placeOnRoad / placeBeside, иначе он
 * «повиснет» в воздухе или уедет с полотна.
 * ========================================================================= */
export function initRoad() {
  G.roadY = (s) => G.roads.y(s);

  const _forward = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _zAxis = new THREE.Vector3();
  const _basis = new THREE.Matrix4();
  const _qRoad = new THREE.Quaternion();
  const _qExtra = new THREE.Quaternion();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  function orient(obj, fx, fy, fz, rx, rz, extraYaw, extraPitch, extraRoll) {
    _forward.set(fx, fy, fz);
    if (_forward.lengthSq() < 1e-8) _forward.set(0, 0, -1);
    else _forward.normalize();
    _right.set(rx, 0, rz);
    if (_right.lengthSq() < 1e-8) _right.set(1, 0, 0);
    else _right.normalize();
    _up.crossVectors(_right, _forward).normalize();
    _zAxis.copy(_forward).negate();
    _basis.makeBasis(_right, _up, _zAxis);
    _qRoad.setFromRotationMatrix(_basis);
    if (extraYaw !== 0 || extraPitch !== 0 || extraRoll !== 0) {
      _euler.set(extraPitch, extraYaw, extraRoll);
      _qExtra.setFromEuler(_euler);
      _qRoad.multiply(_qExtra);
    }
    obj.quaternion.copy(_qRoad);
  }

  /**
   * Объект на полотне. Нос смотрит вдоль курса дороги, тангаж — по уклону.
   * Смещение по полосе горизонтальное: полотно без крена.
   */
  function placeOnRoad(obj, s, lateralOffset = 0, heightOffset = 0, extraYaw = 0, extraPitch = 0, extraRoll = 0) {
    const here = G.roads.embed(s, lateralOffset);
    orient(obj, here.fx, G.roads.slope(s), here.fz, here.rx, here.rz, extraYaw, extraPitch, extraRoll);
    obj.position.set(here.x, here.y + heightOffset, here.z);
  }
  G.placeOnRoad = placeOnRoad;

  /**
   * Объект сбоку от дороги: lat уже снаружи кромки (G.roads.edge + зазор).
   * Курс и уклон — как у дороги в этой точке.
   */
  function placeBeside(obj, s, lat, heightOffset = 0, extraYaw = 0, extraPitch = 0, extraRoll = 0) {
    const here = G.roads.embed(s, lat);
    orient(obj, here.fx, G.roads.slope(s), here.fz, here.rx, here.rz, extraYaw, extraPitch, extraRoll);
    obj.position.set(here.x, here.y + heightOffset, here.z);
  }
  G.placeBeside = placeBeside;

  /**
   * Объект на конкретной дороге сети, не на маршруте: машина на шоссе B,
   * которое видно с моста, или на продолжении A после съезда.
   */
  function placeOnNetwork(obj, road, s, lat = 0, heightOffset = 0, extraYaw = 0, extraPitch = 0, extraRoll = 0) {
    const p = road.pose(s);
    const slope = road.path.y(s + 0.5) - road.path.y(s - 0.5);
    orient(obj, p.fx, slope, p.fz, p.rx, p.rz, extraYaw, extraPitch, extraRoll);
    obj.position.set(p.x + p.rx * lat, p.y + heightOffset, p.z + p.rz * lat);
  }
  G.placeOnNetwork = placeOnNetwork;
}
