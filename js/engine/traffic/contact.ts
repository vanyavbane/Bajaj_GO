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
