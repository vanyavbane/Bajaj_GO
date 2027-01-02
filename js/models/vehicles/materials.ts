/* =========================================================================
 * ТРАФИК: ТИПЫ И ОБЩИЕ МАТЕРИАЛЫ МАШИН
 * -------------------------------------------------------------------------
 * Краска кузова с кэшем по цвету, стекло, резина, оптика, катафоты,
 * таблички такси/автобуса и спрайт блика встречной фары.
 * ========================================================================= */
import * as THREE from 'three';
import { glowTex } from '../../scene.js';
import { vehicleRoughnessTexture } from '../../render/sceneAccents.js';

export let trafficGlowMat: THREE.SpriteMaterial;
export let trafficTailGlowMat: THREE.SpriteMaterial;

export interface VehicleBounds {
  halfWidth: number;
  halfLength: number;
  roofHeight: number;
  /** По нему крутятся колёса: оборот — это пройденная окружность. */
  wheelRadius: number;
  /** Водительская дверь; у мотоцикла и автобуса её нет. */
  door?: DoorSpec;
}

/** Где на левом борту водительская дверь: середина по длине и высоте, размеры, высота стекла над ней. */
export interface DoorSpec {
  z: number;
  len: number;
  y: number;
  height: number;
  window: number;
  /** Насколько передняя кромка окна сверху отступает назад вслед за стойкой. */
  rake?: number;
}

/** Открытая дверь: пока закрыта, скрыта — её рисует сам кузов. */
export interface DriverDoor {
  group: THREE.Group;
  /** Петля у передней кромки. */
  hinge: THREE.Group;
  len: number;
  /** Середина двери вдоль машины и верх над дорогой, метры. */
  z: number;
  top: number;
}

/** Визуальная маркировка неадекватного водителя: строб-балка и парящий знак «!». */
export interface CrazyVisual {
  root: THREE.Group;
  badge: THREE.Group;
  leftLamp: THREE.Object3D;
  rightLamp: THREE.Object3D;
  badgeBaseY: number;
}

/** Что получает сборщик каждой машины: куда класть детали и что двигается отдельно. */
export interface VehicleKit {
  hiDetail: THREE.Object3D;
  loDetail: THREE.Object3D;
  bodyMat: THREE.Material;
  wheels: THREE.Group[];
  frontPivots: THREE.Group[];
  blinkers: THREE.Object3D[];
  /** Номер машины в пуле: от него окрас, номер и мелкие отличия. */
  idx: number;
}

const paints = new Map<number, THREE.MeshStandardMaterial>();
export function paint(color: number): THREE.MeshStandardMaterial {
  let mat = paints.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.42,
      roughnessMap: vehicleRoughnessTexture(),
      metalness: 0.22,
      envMapIntensity: 1.2,
    });
    paints.set(color, mat);
  }
  return mat;
}

export const trafficTailGlowMat = new THREE.SpriteMaterial({
  map: glowTex,
  color: 0xff1028,
  transparent: true,
  opacity: 0.02,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

export const headMat = new THREE.MeshStandardMaterial({
  color: 0xfff8e1,
  emissive: 0xffe082,
  emissiveIntensity: 1.7,
  roughness: 0.18,
});
export const tailMat = new THREE.MeshStandardMaterial({
  color: 0xff1744,
  emissive: 0xd50000,
  emissiveIntensity: 1.15,
  roughness: 0.3,
});
export const brakeMat = new THREE.MeshStandardMaterial({
  color: 0xff5252,
  emissive: 0xff1744,
  emissiveIntensity: 1.4,
  roughness: 0.3,
});
export const reverseMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  emissive: 0xfff7e0,
  emissiveIntensity: 1.0,
  roughness: 0.25,
});
export const amberMat = new THREE.MeshStandardMaterial({
  color: 0xffb300,
  emissive: 0xff8f00,
  emissiveIntensity: 1.25,
  roughness: 0.35,
});
export const drlMat = new THREE.MeshStandardMaterial({
  color: 0xf4f8ff,
  emissive: 0xdfe9ff,
  emissiveIntensity: 1.5,
  roughness: 0.2,
});
export const redReflectorMat = new THREE.MeshStandardMaterial({
  color: 0xb71c1c,
  emissive: 0x7f0000,
  emissiveIntensity: 0.45,
  roughness: 0.4,
});
export const bedMat = new THREE.MeshStandardMaterial({ color: 0x5d646e, roughness: 0.72, metalness: 0.2 });
export const crateMat = new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.9 });
export const tentMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92 });
export const rubberDark = new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.95, metalness: 0.02 });
export const carGlassMat = new THREE.MeshStandardMaterial({
  color: 0x1a2a3a,
  roughness: 0.06,
  metalness: 0.55,
  envMapIntensity: 1.35,
  transparent: true,
  opacity: 0.62,
});
/** Стекло дальней модели: непрозрачное, поэтому склеивается с кузовом. */
export const farGlassMat = new THREE.MeshStandardMaterial({ color: 0x1a2a3a, roughness: 0.3, metalness: 0.55 });
export const doorReflectorMat = new THREE.MeshStandardMaterial({
  color: 0xff3b30,
  emissive: 0xff2a1a,
  emissiveIntensity: 1.4,
});
export const alertMat = new THREE.MeshBasicMaterial({ color: 0xffab00 });
export const crazyFrameMat = new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.75, metalness: 0.25 });
export const crazyRedMat = new THREE.MeshStandardMaterial({
  color: 0xff2a2a,
  emissive: 0xff1744,
  emissiveIntensity: 2.2,
  roughness: 0.2,
});
export const crazyAmberMat = new THREE.MeshStandardMaterial({
  color: 0xff9100,
  emissive: 0xff6d00,
  emissiveIntensity: 2.0,
  roughness: 0.2,
});
export const taxiSignMat = new THREE.MeshStandardMaterial({
  color: 0xffeb3b,
  emissive: 0xffa000,
  emissiveIntensity: 1.0,
  roughness: 0.3,
});
export const busSignMat = new THREE.MeshStandardMaterial({
  color: 0xfff3c0,
  emissive: 0xffd54f,
  emissiveIntensity: 0.9,
  roughness: 0.35,
});

// Блик фары встречной машины: additive-спрайт, а не постобработка.
let headGlowMat: THREE.SpriteMaterial | null = null;
export function getHeadGlowMat(): THREE.SpriteMaterial {
  if (!headGlowMat) {
    headGlowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffe6b0,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    trafficGlowMat = headGlowMat;
  }
  return headGlowMat;
}
