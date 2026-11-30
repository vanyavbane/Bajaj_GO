/* =========================================================================
 * ТРАФИК: ВСТРЕЧА С БАЙКОМ
 * -------------------------------------------------------------------------
 * Только машины на маршруте байка: под мостом и на соседнем шоссе их нет.
 * Перелёт — в счёт прыжка, авария — окно ДТП, near miss — комбо и очки.
 * ========================================================================= */
import { COMBO_WINDOW, nearMissPoints } from '../engine/ride/rules.js';
import { classifyCarContact } from '../engine/traffic/contact.js';
import { G } from '../state.js';

/**
 * @param car машина
 * @param odo одометр машины на маршруте
 * @param carLat lat машины в кадре дороги байка
 * @param oncoming машина едет навстречу
 * @param playerHalfW половина ширины байка
 */
export function meetBike(car, odo, carLat, oncoming, playerHalfW) {
  const kind = classifyCarContact({
    airborne: G.jumpState.airborne,
    height: G.jumpState.height,
    roofHeight: car.model.roofHeight,
    oncoming,
    alreadyJumped: car.jumpedInCurrentJump,
    dS: Math.abs(odo - G.playerS),
    dLat: Math.abs(carLat - G.laneOffset),
    halfLength: car.model.halfLength,
    halfWidth: car.model.halfWidth,
    playerHalfW,
    speed: G.speed,
    cooldown: G.accidentCooldown,
    nearMissAwarded: car.nearMissAwarded
  });
  if (kind === 'overfly') {
    car.jumpedInCurrentJump = true;
    G.jumpState.carsJumped++;
    const cCount = G.jumpState.carsJumped;
    G.spawnOverflyParticles(car.model.root.position);
    // Цифры полёта уже на индикаторе прыжка: здесь только звук.
    G.playJumpSound('overfly', cCount);
    if (cCount >= 3) G.triggerSlowMo();
  } else if (kind === 'crash') {
    G.handleAccident(car);
  } else if (kind === 'near') {
    car.nearMissAwarded = true;
    if (G.audio) G.audio.playSfx('near_miss');
    G.comboCount++;
    G.comboTimer = COMBO_WINDOW;
    if (G.trackMaxCombo) G.trackMaxCombo(G.comboCount);
    const pts = nearMissPoints(
      G.comboCount,
      G.roads.directionAt(G.playerS, G.laneOffset)
    );
    G.score += pts;
    // Одна плашка на всю серию: «×5» растёт на месте, а не копится стопкой.
    G.pushEvent({ kind: 'combo', key: 'combo', value: `×${G.comboCount}`, label: `комбо +${pts} ₽`, level: G.comboCount });
  }
}
