/* =========================================================================
 * ТРАФИК: КАК МАШИНА ВЫГЛЯДИТ
 * -------------------------------------------------------------------------
 * Мигалка и поворотники, пока машина реагирует на дальний свет; LOD вдали;
 * колёса и руль вблизи.
 * ========================================================================= */
import { G } from '../state.js';

/** Мигает, пока идёт реакция на дальний свет; по её концу гаснет. */
export function blinkAlert(car, now) {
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

/** Вблизи — детальная модель с крутящимися колёсами, вдали — простая. */
export function showDetail(car, distToPlayer, step) {
  const lodDistance = G.graphics && G.graphics.lod === false ? Infinity : (G.lodDistance || 145);
  const useLod = distToPlayer > lodDistance;
  car.model.hiDetail.visible = !useLod;
  car.model.loDetail.visible = useLod;

  if (!useLod) {
    const wheelSpin = step.move * 1.6;
    for (const w of car.model.wheels) w.rotation.x -= wheelSpin;
    for (const fp of car.model.frontPivots) fp.rotation.y = -car.steerAngle;
  }
}
