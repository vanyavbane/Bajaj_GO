/* =========================================================================
 * ЭКОНОМИКА: ОСТАНОВКИ НА ТРАССЕ
 * -------------------------------------------------------------------------
 * Пять остановок (АЗС, СТО, тюнинг, рестораны) переиспользуются: ушедшая
 * назад переносится вперёд на 200–300 м. Остановка стоит на дороге (якорь),
 * а не на маршруте: ушёл байк на съезд — она остаётся на прямом шоссе. У каждой щит у обочины и светящаяся
 * зона в крайней попутной полосе. Медленнее 50 км/ч через зону — открывается
 * меню остановки (onStopEntered). В развязку остановка не встаёт.
 *
 *   textures.ts  — щиты и маркеры на canvas
 *   models.ts    — 3D-объекты и пул
 *   placement.ts — тип и место, сброс, аварийная АЗС
 *   hint.ts      — подсказка и въезд в зону
 * ========================================================================= */
import * as THREE from 'three';
import {
  EXIT_ENTER_SPEED,
  EXIT_ZONE_LENGTH,
  EXIT_ZONE_OFFSET,
  crossedExitBox,
  exitBoxCenter,
} from '../../engine/ride/rules.js';
import { G } from '../../state.js';
import { trackAnchor } from '../../roads/anchor.js';
import { EXIT_MAX_GAP, EXIT_MIN_GAP, isRestaurantExit } from '../catalog.js';
import { eco } from '../store.js';
import { getExitGlowLevel, grabRestaurantOrder, openExitFromBox, refreshExitHint } from './hint.js';
import { type ExitStop, clearWorkerSpeech, exitPool, showWorkerSpeech, updateExitSign } from './models.js';
import { OFF_ROUTE_S, chooseExitType, clearStopS, seatStop, stopLane, stopPlace } from './placement.js';
import { runStream } from '../../engine/random.js';
import { resetTrafficVehicle } from '../../traffic/spawn.js';
import { clamp } from '../../engine/math.js';

const _speechWorld = new THREE.Vector3();

/** Случайность подсистемы «stops»: свой поток от зерна заезда. */
const stopsRandom = runStream('stops');

let exitPulseT = 0;
let exitPrevS: number | null = null;

/** Запоминает точку байка: проезд коробки считается от неё до следующего кадра. */
export function syncStopTrack(): void {
  exitPrevS = G.playerS;
}

/** Дальше этого впереди остановка ещё может переехать из развязки, метры. */
const STOP_MOVE_AHEAD_M = 150;

export function updateStops(dt = 0): void {
  exitPulseT += dt;
  const fromS = exitPrevS == null ? G.playerS : exitPrevS;
  const glow = getExitGlowLevel();

  let maxS = G.playerS;
  for (const e of exitPool) maxS = Math.max(maxS, stopPlace(e));

  for (const e of exitPool) {
    // Ждёт места: дорога там, куда она встаёт, ещё не известна.
    if (!e.anchor) {
      if (e.pendingS == null || !seatStop(e, clearStopS(e.pendingS, e))) continue;
    }
    if (!e.anchor) continue;
    const { odo, stale } = trackAnchor(e.anchor, 50);
    if (stale) {
      maxS = clearStopS(maxS + EXIT_MIN_GAP + stopsRandom() * (EXIT_MAX_GAP - EXIT_MIN_GAP), e);
      e.type = chooseExitType(maxS);
      e.used = false;
      e.zoneFlash = 0;
      e.pulsePhase = stopsRandom() * Math.PI * 2;
      updateExitSign(e);
      if (!seatStop(e, maxS)) continue;
    } else {
      e.s = odo == null ? OFF_ROUTE_S : odo;
      // Развязку впереди сеть кладёт позже, чем встала остановка: если та
      // оказалась в развязке и ещё далеко, она переезжает дальше по маршруту.
      if (odo != null && odo - G.playerS > STOP_MOVE_AHEAD_M && G.roads.nearJunction(odo, 80)) {
        if (!seatStop(e, clearStopS(odo, e))) continue;
      }
    }
    const zoneS = e.s - EXIT_ZONE_OFFSET;
    const markerLat = e.markerLat;

    // Маркерная зона в полосе остановки: пульсирует, к ночи светится ярче
    const dist = zoneS - G.playerS;
    e.marker.visible = dist > -35 && dist < 270;

    if (e.marker.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(exitPulseT * 3.2 + e.pulsePhase);
      e.zoneMat.opacity = Math.min(0.95, (0.24 + 0.22 * glow) * (0.85 + 0.3 * pulse) + e.zoneFlash * 0.45);
      const iconScale = 2.1 * (1 + pulse * 0.05 + e.zoneFlash * 0.28);
      e.iconSprite.scale.set(iconScale, iconScale, 1);
      e.iconSprite.material.opacity = Math.min(1, 0.82 + 0.18 * glow);

      e.labelSprite.visible = dist > -8 && dist < 105;
      if (e.labelSprite.visible) {
        e.labelSprite.material.opacity = clamp((105 - dist) / 38, 0, 1) * (0.78 + 0.22 * glow);
      }
    } else {
      e.labelSprite.visible = false;
    }
    if (e.zoneFlash > 0) e.zoneFlash = Math.max(0, e.zoneFlash - dt * 1.7);

    // Работник ресторана: машет пакетом, кричит случайную реплику на подъезде, держит пузырь речи.
    const isFood = isRestaurantExit(e.type);
    if (isFood && e.restaurantScene.visible) {
      const waveAmp = e.used ? 0.35 : 0.22;
      const waveRate = e.used ? 10 : 6.5;
      e.workerArm.rotation.x = -0.35 + Math.sin(exitPulseT * waveRate + e.pulsePhase) * waveAmp;
      e.workerArm.rotation.z = Math.cos(exitPulseT * (waveRate * 0.6) + e.pulsePhase) * 0.14;

      if (G.started && !G.ended && !e.used && !e.spoke && !eco.order && dist > 6 && dist < 95) {
        showWorkerSpeech(e, 'call');
      }
      if (e.speechLife > 0) {
        e.speechLife -= dt;
        if (e.speechLife <= 0) {
          clearWorkerSpeech(e);
        } else {
          e.speechSprite.getWorldPosition(_speechWorld);
          const camDist = _speechWorld.distanceTo(G.camera.position);
          e.speechSprite.visible = camDist < 120;
          const h = Math.max(0.65, camDist * 0.068);
          e.speechSprite.scale.set(h * e.speechAspect, h, 1);
          e.speechMat.opacity = Math.min(1, e.speechLife / 0.35);
        }
      }
    }

    const canEnter = isFood ? !eco.order : G.speed < EXIT_ENTER_SPEED;
    if (
      G.started &&
      !G.ended &&
      !G.uiModal &&
      !G.paused &&
      !e.used &&
      canEnter &&
      crossedExitBox(fromS, G.playerS, G.roads.carry(G.laneOffset, zoneS), e.s, markerLat)
    ) {
      if (isFood) grabRestaurantOrder(e);
      else openExitFromBox(e);
      break;
    }
  }

  exitPrevS = G.playerS;
  refreshExitHint();
}

/** Отладка: байк у ближайшей остановки — перед зоной, в ней или рядом. */
export function placeAtStop(inside: boolean | 'before' | undefined, closeOverlay: () => void) {
  let best: ExitStop | null = null;
  let bestDist = Infinity;
  for (const e of exitPool) {
    const dist = exitBoxCenter(e.s) - G.playerS;
    if (dist < -EXIT_ZONE_LENGTH || dist >= bestDist) continue;
    best = e;
    bestDist = dist;
  }
  if (!best) best = exitPool[0] || null;
  if (!best) return null;
  if (G.uiModal) closeOverlay();
  G.started = true;
  G.ended = false;
  G.accidentCooldown = 2;
  best.used = false;
  G.speed = 0;
  const where = inside === 'before' ? 'before' : inside ? 'inside' : 'beside';
  G.playerS = exitBoxCenter(best.s) - (where === 'before' ? 30 : 0);
  G.roads.step(0);
  G.laneOffset = where === 'beside' ? 0 : stopLane(best.s);
  G.lateralVelocity = 0;
  G.slipDriftVel = 0;
  for (const car of G.trafficPool || []) {
    if (car.s != null && Math.abs(car.s - G.playerS) < 45) resetTrafficVehicle(car, G.playerS + 70);
  }
  syncStopTrack();
  return { type: best.type, s: best.s, inside: where === 'inside', where };
}

// Остальная экономика берёт остановки отсюда.
export { onStopEntered } from './hint.js';
export { ensureStopPool, exitPool } from './models.js';
export { resetStops, spawnEmergencyFuelStop, stopLane } from './placement.js';
export { buildStopTextures } from './textures.js';
