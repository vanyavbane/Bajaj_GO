/* =========================================================================
 * ТРАФИК: КАК МАШИНА ВЫГЛЯДИТ
 * -------------------------------------------------------------------------
 * Мигалка и поворотники, пока машина реагирует на дальний свет; LOD вдали;
 * колёса и руль вблизи.
 * ========================================================================= */
import { crazyStrobe } from '../engine/traffic/crazy.js';
import { DRIVER_PARAMS } from '../engine/traffic/driver.js';
import { ONCOMING_PARAMS } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';
import { drawDistanceMeters, trafficLodDistance } from '../render/graphicsState.js';
import { G } from '../state.js';

/** Дальше номер машины не прочитать: он пара точек на экране. */
const PLATE_VIEW_M = 50;

/** Вспышка дальнего: только scale своих спрайтов, общий материал не трогаем. */
export function setHeadGlow(car: TrafficCar, on: boolean): void {
  const glows = car.model.headGlows;
  if (!glows) return;
  const base = glows[0]?.userData.baseGlowScale as [number, number] | undefined;
  const k = on && base ? ONCOMING_PARAMS.flashScale : 1;
  for (const glow of glows) {
    const own = (glow.userData.baseGlowScale as [number, number] | undefined) || base;
    if (!own) continue;
    const x = own[0] * k;
    const y = own[1] * k;
    if (glow.scale.x !== x || glow.scale.y !== y) glow.scale.set(x, y, 1);
  }
}

/** Быстрый сброс при спавне, hide и уходе со встречки. */
export function clearHeadGlow(car: TrafficCar): void {
  setHeadGlow(car, false);
}

/** Поворотник во время манёвра встречки; общий amber-материал не трогаем. */
export function setOncomingBlinker(car: TrafficCar, on: boolean, now: number): void {
  if (!car.model.blinkers) return;
  const visible = on && Math.floor(now / 120) % 2 === 0;
  for (const blinker of car.model.blinkers) blinker.visible = visible;
}

export function clearOncomingBlinker(car: TrafficCar): void {
  if (!car.model.blinkers) return;
  for (const blinker of car.model.blinkers) blinker.visible = false;
}

/** Мигает, пока идёт реакция на дальний свет; по её концу гаснет. */
export function blinkAlert(car: TrafficCar, now: number): void {
  const blinkOn = Math.floor(now / 120) % 2 === 0;
  car.model.alertSprite.visible = blinkOn;
  if (car.model.blinkers) {
    for (const blinker of car.model.blinkers) blinker.visible = blinkOn;
  }
  if (car.flashReactTimer <= 0) {
    car.model.alertSprite.visible = false;
    if (car.model.blinkers) {
      for (const blinker of car.model.blinkers) blinker.visible = false;
    }
  }
}

/** Вблизи — детальная модель с крутящимися колёсами, вдали — простая, за дальностью прорисовки — скрыта. */
export function showDetail(
  car: TrafficCar,
  distToPlayer: number,
  move: number,
  flow: 1 | -1,
  showHeadGlows: boolean
): void {
  const maxDist = (drawDistanceMeters || 600) + 25;
  if (distToPlayer > maxDist) {
    car.model.root.visible = false;
    return;
  }
  const lodDistance = G.graphics.lod ? trafficLodDistance : Infinity;
  const useLod = distToPlayer > lodDistance;
  car.model.hiDetail.visible = !useLod;
  car.model.loDetail.visible = useLod;

  const glows = car.model.headGlows;
  if (glows) {
    const glowVis = !useLod && showHeadGlows;
    for (const glow of glows) glow.visible = glowVis;
  }

  if (!useLod) {
    for (const plate of car.model.plates) plate.visible = distToPlayer < PLATE_VIEW_M;
    const wheelSpin = move / car.model.wheelRadius;
    for (const w of car.model.wheels) w.rotation.x -= wheelSpin;
    for (const fp of car.model.frontPivots) fp.rotation.y = -flow * car.steerAngle;
  }
}

/** Водительская дверь: закрытую рисует кузов, открытая — отдельный меш на петле. */
export function poseDoor(car: TrafficCar): void {
  const { door } = car.model;
  if (!door) return;
  const open = car.driver.doorAngle;
  door.group.visible = open > 0;
  door.hinge.rotation.y = -open * DRIVER_PARAMS.doorOpenRad;
}

/** Визуальная маркировка неадекватного водителя: чередующийся строб и пульсация знака «!». */
export function updateCrazyVisual(car: TrafficCar, now: number): void {
  const visual = car.model.crazyVisual;
  if (!visual) return;
  const show = car.crazy && car.model.root.visible && !car.motoCrash && !car.scooterCrash;
  visual.root.visible = show;
  if (!show) return;
  const strobe = crazyStrobe(now, car.crazyPhase);
  visual.leftLamp.visible = strobe.left;
  visual.rightLamp.visible = strobe.right;
  const s = 0.94 + strobe.pulse * 0.14;
  visual.badge.scale.setScalar(s);
  visual.badge.position.y = visual.badgeBaseY + strobe.pulse * 0.08;
}
