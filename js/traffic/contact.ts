/* =========================================================================
 * ТРАФИК: ВСТРЕЧА С БАЙКОМ
 * -------------------------------------------------------------------------
 * Только машины на маршруте байка: под мостом и на соседнем шоссе их нет.
 * Перелёт — в счёт прыжка, авария — окно ДТП, near miss — комбо и очки.
 * ========================================================================= */
import { COMBO_WINDOW, nearMissPoints } from '../engine/ride/rules.js';
import { classifyCarContact } from '../engine/traffic/contact.js';
import type { TrafficCar } from '../game-state.d.ts';
import { noteChirk, noteCombo } from '../runStats.js';
import { G } from '../state.js';
import { trackMaxCombo } from '../playerStats.js';
import { playJumpSound, pushEvent, spawnOverflyParticles, triggerSlowMo } from '../effects.js';
import { handleAccident } from '../economy/accident.js';

/**
 * @param car машина
 * @param odo одометр машины на маршруте
 * @param carLat lat машины в кадре дороги байка
 * @param oncoming машина едет навстречу
 * @param playerHalfW половина ширины байка
 */
export function meetBike(car: TrafficCar, odo: number, carLat: number, oncoming: boolean, playerHalfW: number): void {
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
    nearMissAwarded: car.nearMissAwarded,
  });
  if (kind === 'overfly') {
    car.jumpedInCurrentJump = true;
    G.jumpState.carsJumped++;
    const cCount = G.jumpState.carsJumped;
    spawnOverflyParticles(car.model.root.position);
    // Цифры полёта уже на индикаторе прыжка: здесь только звук.
    playJumpSound('overfly', cCount);
    if (cCount >= 3) triggerSlowMo();
  } else if (kind === 'crash') {
    handleAccident(car);
  } else if (kind === 'graze') {
    // Боковое чиркание попутной машины: отскок в сторону, потеря части скорости и раскачка без ДТП.
    const pushDir = G.laneOffset >= carLat ? 1 : -1;
    const minClear = car.model.halfWidth + playerHalfW + 0.18;
    G.laneOffset = carLat + pushDir * minClear;
    G.lateralVelocity = pushDir * 4.2;
    G.speed = Math.max(25, G.speed * 0.84);
    G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer || 0, 0.38);
    G.accidentCooldown = 0.55;
    G.audio.playSfx('scrape');
    noteChirk();
    spawnOverflyParticles(G.bikeRoot.position);
    pushEvent({ kind: 'hard', key: 'graze', value: 'ЧИРК!', label: 'скользящее касание', level: 1 });
  } else if (kind === 'near') {
    car.nearMissAwarded = true;
    G.audio.playSfx('near_miss');
    G.comboCount++;
    G.comboTimer = COMBO_WINDOW;
    noteCombo();
    trackMaxCombo(G.comboCount);
    const pts = nearMissPoints(G.comboCount, G.roads.directionAt(G.playerS, G.laneOffset));
    G.score += pts;
    // Одна плашка на всю серию: «×5» растёт на месте, а не копится стопкой.
    pushEvent({
      kind: 'combo',
      key: 'combo',
      value: `×${G.comboCount}`,
      label: `комбо +${pts} ₽`,
      level: G.comboCount,
    });
  }
}
