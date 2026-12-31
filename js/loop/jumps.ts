/* =========================================================================
 * ЦИКЛ: ТРАМПЛИНЫ И ПРЫЖКИ В ЗАЕЗДЕ
 * -------------------------------------------------------------------------
 * Взлёт с трамплина, живая строка бонуса в полёте и посадка: ровная хранит
 * скорость и платит больше, жёсткая режет скорость и раскачивает байк.
 * Сальто крутит игрок (engine/ride/flight.ts); посадка на голову — авария.
 * ========================================================================= */

import { playSfx } from '../audio/sfx.js';
import { pushEvent } from '../effects/feed.js';
import { endSlowMo, resetSlowMoJump } from '../effects/slowMo.js';
import { meters, rubles } from '../engine/economy/money.js';
import { flipBonus, flipsOf, judgeLanding, offWheels, stepFlight, touchdownOf } from '../engine/ride/flight.js';
import { jumpLaunchVy, LAUNCH_MIN_KMH, rampPitch, rampUnderBike, stepGroundedPose } from '../engine/ride/jump.js';
import {
  jumpBonus,
  scrapeSpeed,
  TUNNEL_CEILING_CRASH_SPEED,
  TUNNEL_CEILING_Y,
  TUNNEL_RIDER_TOP_M,
} from '../engine/ride/rules.js';
import { STUNT } from '../engine/ride/stunts.js';
import { impulseLanding } from '../engine/ride/suspension.js';
import type { BikeStats } from '../game-state.d.ts';
import { buzz } from '../haptics.js';
import { noteChirk } from '../runStats.js';
import { t } from '../i18n/index.js';
import { track } from '../playerStats.js';
import { noteJump } from '../runStats.js';
import { G } from '../state.js';
import { rampsPool } from '../structures/index.js';
import { crashGame } from '../ui/runEnd.js';
import { hintTrick } from './hints.js';
import { motion } from './state.js';

const $ = G.$;
/** Короче этого прыжок не считается и не хвалится, м. */
const MIN_JUMP_M = 16;
/** Подсказка о сальто — когда на него хватит высоты, км/ч. */
const FLIP_HINT_KMH = 100;
/** Столько скорости остаётся после посадки на голову, поверх потери за жёсткую. */
const SAVED_LANDING_KEEP = 0.7;
/** Последний текст строки «Машин · Дист · бонус», чтобы не трогать DOM каждый кадр. */
let jumpLineShown = '';
/** Угол настила, на котором байк стоял последним. */
let deckPitch = 0;

function landingName({ how, flips }: ReturnType<typeof judgeLanding>): string {
  if (how === 'hard' || how === 'crash') return `${t('feedHardLanding')} ·`;
  if (flips === 0) return how === 'perfect' ? `${t('feedJump')}, ${t('feedClean')} ·` : t('feedJump');
  const name = `${t('feedFlip').toLowerCase()}${flips > 1 ? ` ×${flips}` : ''}`;
  return how === 'perfect' ? `${name}, ${t('feedClean')} ·` : `${name} ·`;
}

function finishJumpLanding(impact: number): void {
  endSlowMo();
  playSfx('jump_land');
  const jumpDist = Math.max(0, G.playerS - G.jumpState.startS);
  const landing = judgeLanding(G.jumpState.pitch, G.jumpState.flipping, impact);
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
  if (!hardPitch && jumpDist > MIN_JUMP_M) noteJump();
  G.suspension = impulseLanding(G.suspension, impact, hardPitch, offWheels(G.jumpState.pitch));
  const { keep, settleS, wobbleS } = touchdownOf(landing, impact, G.lateralVelocity);
  G.speed *= keep;
  motion.settleS = settleS;
  if (!hardPitch) motion.justLandedS = 0.45;
  G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer, wobbleS);
  if (hardPitch) buzz(45);
  else buzz(landing.how === 'perfect' ? [10, 30, 10] : 14);

  track('flips', flips);

  if (G.jumpState.carsJumped > 0 || jumpDist > MIN_JUMP_M || flips > 0 || hardPitch) {
    const count = G.jumpState.carsJumped;
    const totalBonus = jumpBonus(count, jumpDist, !hardPitch, landing.how === 'perfect') + flipBonus(landing);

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
 * Трамплины под байком за шаг prevS → playerS. Въезд на кромку запускает прыжок. Возвращает высоту настила под колёсами.
 */
export function rideRamps(prevS: number, bike: BikeStats): number {
  let surfaceRampHeight = 0;
  for (const ramp of rampsPool) {
    if (!ramp.anchor || !ramp.mesh.visible) continue;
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
      deckPitch = rampPitch(ramp);

      if (contact.launch && !ramp.triggeredThisPass && G.speed > LAUNCH_MIN_KMH) {
        ramp.triggeredThisPass = true;
        G.jumpState.airborne = true;
        G.jumpState.height = surfaceRampHeight + 0.08;
        G.jumpState.vy = jumpLaunchVy(G.speed, rampPitch(ramp), bike.massFactor);
        G.jumpState.pitch = rampPitch(ramp);
        G.jumpState.spin = 0;
        G.jumpState.flipping = false;
        if (G.speed > FLIP_HINT_KMH) hintTrick('flip');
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
function checkTunnelCeiling(dt: number): void {
  const roof = G.roads.roof(G.playerS);
  if (roof <= 0.1 || !G.jumpState.airborne) return;
  const limit = TUNNEL_CEILING_Y - TUNNEL_RIDER_TOP_M;
  if (G.jumpState.height < limit) return;

  if (G.speed > TUNNEL_CEILING_CRASH_SPEED) {
    const impactSpeed = G.speed;
    G.jumpState.height = limit;
    G.jumpState.vy = Math.min(0, G.jumpState.vy);
    $('jump-live').hidden = true;
    crashGame(impactSpeed);
    return;
  }

  // Чирк о потолок: гасим подъём, держим в пределах тоннеля, штрафуем как скрейп.
  const hitUpward = G.jumpState.vy > 0;
  G.jumpState.height = limit;
  if (hitUpward) {
    G.jumpState.vy = -G.jumpState.vy * 0.2;
    noteChirk();
    buzz(18);
  } else {
    G.jumpState.vy = Math.min(0, G.jumpState.vy);
  }
  G.speed = scrapeSpeed(G.speed, dt);
}

export function stepAirOrGround(dt: number, surfaceRampHeight: number, roadUp: number): void {
  if (G.jumpState.airborne) {
    const preVy = G.jumpState.vy;
    const air = stepFlight(G.jumpState, dt, G.keys.gas, G.keys.brake, G.stunt.flip, roadUp);
    G.jumpState.vy = air.vy;
    G.jumpState.height = air.height;
    G.jumpState.pitch = air.pitch;
    G.jumpState.spin = air.spin;
    G.jumpState.flipping = air.flipping;

    checkTunnelCeiling(dt);
    if (G.ended) return;

    if (air.landed) {
      finishJumpLanding(Math.max(0, -preVy));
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
    const pose = stepGroundedPose(G.jumpState, dt, surfaceRampHeight, deckPitch, G.accelPitchOffset);
    G.jumpState.height = pose.height;
    G.jumpState.pitch = pose.pitch;
  }
}
