import { clamp } from '../math.ts';

/** Контакт байка с машиной: перелёт, авария, near miss. Ветки те же, что были в кадре. */
export function crashOverlap(
  dS: number,
  dLat: number,
  halfLength: number,
  halfWidth: number,
  halfPlayer: number
): boolean {
  return dS < halfLength + 0.85 && dLat < halfWidth + halfPlayer;
}

function overflyOverlap(dS: number, dLat: number, halfLength: number, halfWidth: number): boolean {
  return dS < halfLength + 1.1 && dLat < halfWidth + 0.95;
}

function nearMissOverlap(dS: number, dLat: number, halfWidth: number): boolean {
  return dS < 2.2 && dLat < halfWidth + 1.15;
}

export interface CarContact {
  airborne: boolean;
  height: number;
  roofHeight: number;
  oncoming: boolean;
  alreadyJumped: boolean;
  dS: number;
  dLat: number;
  halfLength: number;
  halfWidth: number;
  playerHalfW: number;
  speed: number;
  cooldown: number;
  nearMissAwarded: boolean;
}

export type CarContactKind = 'overfly' | 'crash' | 'graze' | 'near';

/** Максимальное боковое перекрытие для лёгкого чиркания вместо жёсткого ДТП, м. */
const GRAZE_MAX_PENETRATION = 0.22;

/** 'overfly' | 'crash' | 'graze' | 'near' | null. Ветки те же, что были в кадре: высокий прыжок не бьёт машину. */
export function classifyCarContact(hit: CarContact): CarContactKind | null {
  if (hit.airborne && hit.height >= hit.roofHeight * 0.58) {
    if (!hit.oncoming && !hit.alreadyJumped && overflyOverlap(hit.dS, hit.dLat, hit.halfLength, hit.halfWidth)) {
      return 'overfly';
    }
    return null;
  }
  if (
    crashOverlap(hit.dS, hit.dLat, hit.halfLength, hit.halfWidth, hit.playerHalfW) &&
    hit.speed > 22 &&
    hit.cooldown <= 0
  ) {
    const penetration = hit.halfWidth + hit.playerHalfW - hit.dLat;
    // Лёгкое боковое касание попутной машины — чиркание с отскоком, а не мгновенное ДТП.
    if (!hit.oncoming && !hit.airborne && penetration <= GRAZE_MAX_PENETRATION && hit.dS < hit.halfLength + 0.35) {
      return 'graze';
    }
    return 'crash';
  }
  if (!hit.airborne && !hit.nearMissAwarded && nearMissOverlap(hit.dS, hit.dLat, hit.halfWidth) && hit.speed > 80) {
    return 'near';
  }
  return null;
}

/** Открытая дверь в кадре дороги байка. */
export interface OpenDoor {
  /** Метры от байка до двери вперёд по маршруту. */
  ahead: number;
  /** На сколько байк сблизился с машиной за кадр, метры. */
  closed: number;
  /** Метры от борта машины до байка в сторону двери: отрицательные — байк по другую сторону. */
  beside: number;
  /** На сколько дверь торчит от борта, метры. */
  reach: number;
  /** Верх двери над дорогой, метры. */
  top: number;
}

/** Половина длины байка и толщина двери вдоль дороги, метры. */
const DOOR_ALONG_M = 1;

/** Байк влетел в дверь. Дверь тонкая, поэтому считается весь путь за кадр: на 350 км/ч её не проскочить. */
export function hitsOpenDoor(
  door: OpenDoor,
  bike: { height: number; speed: number; halfWidth: number; cooldown: number }
): boolean {
  if (door.reach < 0.2 || bike.speed <= 22 || bike.cooldown > 0 || bike.height > door.top) return false;
  if (door.ahead > DOOR_ALONG_M || door.ahead < -DOOR_ALONG_M - Math.max(0, door.closed)) return false;
  return door.beside > 0 && door.beside < door.reach + bike.halfWidth;
}

/** Дальше этого за кадр не сближаются: байк или предмет переставили, путь между точками не считается, м. */
const TELEPORT_M = 12;

/**
 * Расстояние от байка до мелкого предмета, ближайшее за кадр. На 340 км/ч при
 * 25 кадрах байк проходит 5 м за кадр: по одной точке предмет оказался бы то
 * впереди, то уже позади.
 */
export class SweptGap {
  private x = Number.NaN;
  private z = Number.NaN;

  /** `x`, `z` — где предмет относительно байка в этом кадре. */
  step(x: number, z: number): number {
    const fromX = this.x;
    const fromZ = this.z;
    this.x = x;
    this.z = z;
    const dx = x - fromX;
    const dz = z - fromZ;
    const path = Math.hypot(dx, dz);
    // Первый кадр (NaN) сюда тоже попадает.
    if (!(path > 1e-6 && path < TELEPORT_M)) return Math.hypot(x, z);
    const t = clamp(-(fromX * dx + fromZ * dz) / (path * path), 0, 1);
    return Math.hypot(fromX + dx * t, fromZ + dz * t);
  }
}
