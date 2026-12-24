/* =========================================================================
 * ЦИКЛ: ТРАМПЛИНЫ И ПРЫЖКИ В ЗАЕЗДЕ
 * -------------------------------------------------------------------------
 * Взлёт с трамплина (от 60 км/ч), живая строка бонуса в полёте и посадка:
 * мягкая даёт полный бонус, жёсткая режет скорость и раскачивает байк.
 * Сальто крутит игрок (engine/ride/flight.ts); посадка на голову — авария.
 * ========================================================================= */

import { playSfx } from '../audio/sfx.js';
import { pushEvent } from '../effects/feed.js';
import { endSlowMo, resetSlowMoJump } from '../effects/slowMo.js';
import { meters, rubles } from '../engine/economy/money.js';
import { jumpLaunchVy, rampUnderBike, stepGroundedPose } from '../engine/ride/bike.js';
import { flipBonus, flipsOf, judgeLanding, offWheels, stepFlight } from '../engine/ride/flight.js';
import { HARD_LANDING_WOBBLE, hardLandingSpeed, jumpBonus } from '../engine/ride/rules.js';
import { STUNT } from '../engine/ride/stunts.js';
import { impulseLanding } from '../engine/ride/suspension.js';
import type { BikeStats } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { track } from '../playerStats.js';
import { noteJump } from '../runStats.js';
import { G } from '../state.js';
import { rampsPool } from '../structures.js';
import { crashGame } from '../ui/runEnd.js';
import { hintTrick } from './hints.js';

const $ = G.$;
/** Столько скорости остаётся после посадки на голову, поверх потери за жёсткую. */
const SAVED_LANDING_KEEP = 0.7;
/** Последний текст строки «Машин · Дист · бонус», чтобы не трогать DOM каждый кадр. */
let jumpLineShown = '';

function landingName({ how, flips }: ReturnType<typeof judgeLanding>): string {
  if (how === 'hard' || how === 'crash') return `${t('feedHardLanding')} ·`;
  if (flips === 0) return t('feedJump');
  const name = `${t('feedFlip').toLowerCase()}${flips > 1 ? ` ×${flips}` : ''}`;
  return how === 'perfect' ? `${name}, ${t('feedClean')} ·` : `${name} ·`;
}

function finishJumpLanding(impactVy = -4): void {
  endSlowMo();
  playSfx('jump_land');
  const jumpDist = Math.max(0, G.playerS - G.jumpState.startS);
  const landing = judgeLanding(G.jumpState.pitch, G.jumpState.flipping);
  const headFirst = landing.how === 'crash';
  if (headFirst && G.stunt.shakenS > 0) {
    $('jump-live').hidden = true;
    crashGame(G.speed);
    return;
  }
  // Первую посадку на голову байк вытягивает, как и первый перебор в вилли.
  if (headFirst) {
    G.stunt.shakenS = STUNT.SHAKEN_S;
    G.speed *= SAVED_LANDING_KEEP;
    pushEvent({ kind: 'hard', value: t('feedBarely'), label: t('feedBarelyFlip') });
  }
  const hardPitch = landing.how === 'hard' || headFirst;
  const flips = headFirst ? 0 : landing.flips;
  if (!hardPitch) noteJump();
  G.suspension = impulseLanding(G.suspension, impactVy, hardPitch);

  track('flips', flips);

  if (G.jumpState.carsJumped > 0 || jumpDist > 16 || flips > 0 || hardPitch) {
    const count = G.jumpState.carsJumped;
    const totalBonus = jumpBonus(count, jumpDist, !hardPitch) + flipBonus(landing);

    if (hardPitch) {
      G.speed = hardLandingSpeed(G.speed);
      G.jumpState.wobbleTimer = HARD_LANDING_WOBBLE;
    }

    G.score += totalBonus;

    const flown = meters(jumpDist);
    const pay = rubles(totalBonus);
    pushEvent({
      kind: hardPitch ? 'hard' : count > 0 ? 'money' : 'land',
      value: `+${pay}`,
      label: `${landingName(landing)} ${flown}${!hardPitch && count > 0 ? ` · ×${count}` : ''}`,
      level: count + flips,
      long: count >= 3 || flips > 0,
    });
  }

  G.jumpState.airborne = false;
  G.jumpState.height = 0;
  G.jumpState.vy = 0;
  G.jumpState.pitch = offWheels(G.jumpState.pitch);
  G.jumpState.spin = 0;
  G.jumpState.flipping = false;
  G.jumpState.carsJumped = 0;
  G.jumpState.liveBonus = 0;
  $('jump-live').hidden = true;

  for (const c of G.trafficPool) c.jumpedInCurrentJump = false;
}

/**
 * Трамплины под байком за шаг prevS → playerS. На скорости выше 60 км/ч
 * въезд на кромку запускает прыжок. Возвращает высоту настила под колёсами.
 */
export function rideRamps(prevS: number, bike: BikeStats): number {
  let surfaceRampHeight = 0;
  for (const ramp of rampsPool) {
    const bikeLat = G.roads.carry(G.laneOffset, ramp.s);
    const rampLat = ramp.lateralOffset;
    const contact =
      !G.jumpState.airborne &&
      rampUnderBike(G.playerS, prevS, bikeLat, {
        s: ramp.s,
        length: ramp.length,
        width: ramp.width,
        height: ramp.height,
        lateralOffset: rampLat,
      });
    if (contact) {
      surfaceRampHeight = contact.height;

      if (contact.launch && !ramp.triggeredThisPass && G.speed > 60) {
        ramp.triggeredThisPass = true;
        G.jumpState.airborne = true;
        G.jumpState.height = surfaceRampHeight + 0.08;
        G.jumpState.vy = jumpLaunchVy(G.speed, bike.massFactor);
        G.jumpState.pitch = 0.2;
        G.jumpState.spin = 0;
        G.jumpState.flipping = false;
        hintTrick('flip');
        G.jumpState.startS = G.playerS;
        G.jumpState.carsJumped = 0;
        G.jumpState.liveBonus = 0;
        resetSlowMoJump();
        for (const c of G.trafficPool) c.jumpedInCurrentJump = false;
        $('jump-live').hidden = false;
        jumpLineShown = '+0 ₽';
        $('jump-live-text').textContent = jumpLineShown;
        playSfx('jump_launch');
      }
    }
  }
  return surfaceRampHeight;
}

/** Полёт (с бонусом в живой строке и посадкой) или посадка на дорогу/настил. */
export function stepAirOrGround(dt: number, surfaceRampHeight: number): void {
  if (G.jumpState.airborne) {
    const preVy = G.jumpState.vy;
    const air = stepFlight(G.jumpState, dt, G.keys.gas, G.keys.brake, G.stunt.flip);
    G.jumpState.vy = air.vy;
    G.jumpState.height = air.height;
    G.jumpState.pitch = air.pitch;
    G.jumpState.spin = air.spin;
    G.jumpState.flipping = air.flipping;

    if (air.landed) {
      finishJumpLanding(preVy);
    } else {
      const jumpDistNow = Math.max(0, G.playerS - G.jumpState.startS);
      const count = G.jumpState.carsJumped;
      G.jumpState.liveBonus = jumpBonus(count, jumpDistNow, false);
      const flips = flipsOf(air.pitch);
      const jumpLine = `+${rubles(G.jumpState.liveBonus)}${count > 0 ? ` · ×${count}` : ''}${flips > 0 ? ` · ${t('feedFlip').toLowerCase()} ×${flips}` : ''}`;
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
