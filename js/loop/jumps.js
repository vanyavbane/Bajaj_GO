/* =========================================================================
 * ЦИКЛ: ТРАМПЛИНЫ И ПРЫЖКИ В ЗАЕЗДЕ
 * -------------------------------------------------------------------------
 * Взлёт с трамплина (от 60 км/ч), живая строка бонуса в полёте и посадка:
 * мягкая даёт полный бонус, жёсткая режет скорость и раскачивает байк.
 * ========================================================================= */
import { jumpBonus, HARD_LANDING_PITCH, HARD_LANDING_WOBBLE, hardLandingSpeed, overflyMultiplier } from '../engine/ride/rules.js';
import { jumpLaunchVy, rampUnderBike, stepGroundedPose, stepJump } from '../engine/ride/bike.js';
import { meters, rubles } from '../engine/economy/money.js';
import { G } from '../state.js';

const $ = G.$;
/** Последний текст строки «Машин · Дист · бонус», чтобы не трогать DOM каждый кадр. */
let jumpLineShown = '';

function finishJumpLanding() {
  G.endSlowMo();
  if (G.audio) G.audio.playSfx('jump_land');
  const jumpDist = Math.max(0, G.playerS - G.jumpState.startS);
  const hardPitch = Math.abs(G.jumpState.pitch) > HARD_LANDING_PITCH;

  if (G.jumpState.carsJumped > 0 || jumpDist > 16) {
    const count = G.jumpState.carsJumped;
    const totalBonus = jumpBonus(count, jumpDist, !hardPitch);

    if (hardPitch) {
      G.speed = hardLandingSpeed(G.speed);
      G.jumpState.wobbleTimer = HARD_LANDING_WOBBLE;
    }

    G.score += totalBonus;
    G.totalJumpBonusRun += totalBonus;
    G.totalCarsJumpedRun += count;

    const flown = meters(jumpDist);
    const pay = rubles(totalBonus);
    const text = hardPitch
      ? `Жёсткая посадка · ${flown} · +${pay}`
      : (count > 0
        ? `Прыжок ${flown} · перелёт ×${count} · мягкая посадка · +${pay}`
        : `Прыжок ${flown} · +${pay}`);
    G.pushFeed(text, hardPitch ? 'hard' : 'land', count);
  }

  G.jumpState.airborne = false;
  G.jumpState.height = 0;
  G.jumpState.vy = 0;
  G.jumpState.pitch = 0;
  G.jumpState.carsJumped = 0;
  G.jumpState.liveBonus = 0;
  $('jump-live').hidden = true;

  for (const c of G.trafficPool) c.jumpedInCurrentJump = false;
}

/**
 * Трамплины под байком за шаг prevS → playerS. На скорости выше 60 км/ч
 * въезд на кромку запускает прыжок. Возвращает высоту настила под колёсами.
 */
export function rideRamps(prevS, bike) {
  let surfaceRampHeight = 0;
  for (const ramp of G.rampsPool) {
    const bikeLat = G.roads.carry(G.laneOffset, ramp.s);
    const rampLat = ramp.lateralOffset;
    const contact = !G.jumpState.airborne && rampUnderBike(G.playerS, prevS, bikeLat, {
      s: ramp.s,
      length: ramp.length,
      width: ramp.width,
      height: ramp.height,
      lateralOffset: rampLat
    });
    if (contact) {
      surfaceRampHeight = contact.height;

      if (contact.launch && !ramp.triggeredThisPass && G.speed > 60) {
        ramp.triggeredThisPass = true;
        G.jumpState.airborne = true;
        G.jumpState.height = surfaceRampHeight + 0.08;
        G.jumpState.vy = jumpLaunchVy(G.speed, bike.massFactor);
        G.jumpState.pitch = 0.20;
        G.jumpState.startS = G.playerS;
        G.jumpState.carsJumped = 0;
        G.jumpState.liveBonus = 0;
        G.resetSlowMoJump();
        for (const c of G.trafficPool) c.jumpedInCurrentJump = false;
        $('jump-live').hidden = false;
        jumpLineShown = 'Машин: 0 · Бонус: +0 ₽';
        $('jump-live-text').textContent = jumpLineShown;
        G.playJumpSound('launch', 1);
      }
    }
  }
  return surfaceRampHeight;
}

/** Полёт (с бонусом в живой строке и посадкой) или посадка на дорогу/настил. */
export function stepAirOrGround(dt, surfaceRampHeight) {
  if (G.jumpState.airborne) {
    const air = stepJump(G.jumpState, dt, G.keys.gas, G.keys.brake);
    G.jumpState.vy = air.vy;
    G.jumpState.height = air.height;
    G.jumpState.pitch = air.pitch;

    if (air.landed) {
      finishJumpLanding();
    } else {
      const jumpDistNow = Math.max(0, G.playerS - G.jumpState.startS);
      const count = G.jumpState.carsJumped;
      G.jumpState.liveBonus = jumpBonus(count, jumpDistNow, false);
      const jumpLine = `Машин: ${count} (×${overflyMultiplier(count)}) · Дист: ${meters(jumpDistNow)} · +${rubles(G.jumpState.liveBonus)}`;
      if (jumpLine !== jumpLineShown) {
        jumpLineShown = jumpLine;
        $('jump-live-text').textContent = jumpLine;
      }
    }
  } else {
    const pose = stepGroundedPose(G.jumpState, dt, surfaceRampHeight, G.accelPitchOffset);
    G.jumpState.height = pose.height;
    G.jumpState.pitch = pose.pitch;
  }
}
