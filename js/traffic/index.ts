/* =========================================================================
 * 9. ТРАФИК
 * -------------------------------------------------------------------------
 * Машина едет по своей дороге сети: {roadId, roadS, lateralOffset}.
 * Стыки дорог она проходит так же, как байк, через сеть: из полосы
 * торможения — на съезд, в конце съезда — в разгонную полосу B, в конце
 * шоссе — на продолжение. Если маршрут байка впереди сменился, машина
 * не исчезает: она едет дальше по своей дороге, пока её видно.
 * car.s — одометр маршрута, если дорога машины на маршруте, иначе null.
 *
 *   fleet.ts   — пул машин и какие работают в каком биоме
 *   spawn.ts   — где появляется машина: маршрут, шоссе вне маршрута, ремонт
 *   drive.ts   — полоса, съезд, очередь у ремонта, разворот, сдвиг по сети
 *   contact.ts — встреча с байком: перелёт, ДТП, near miss
 *   look.ts    — мигалка, LOD, колёса
 * ========================================================================= */
import { clamp } from '../engine/math.js';
import { runStream } from '../engine/random.js';
import { draftFromCar } from '../engine/ride/draft.js';
import {
  isTrafficMoto,
  shouldMotoCrashIntoLeader,
  shouldMotoOvertake,
  trafficMotoSpeed,
} from '../engine/traffic/moto.js';
import {
  ONCOMING_PARAMS,
  beginOncomingManeuver,
  chooseOncomingLane,
  inFlashRange,
  inReactionRange,
  rollOncoming,
  stepOncomingDown,
  stepOncomingFlash,
  stepOncomingManeuver,
  stepOncomingTumble,
} from '../engine/traffic/oncoming.js';
import { MIN_GAP_M, followSpeed, menuTrafficNudge, stepTrafficCar, trafficRecycle } from '../engine/traffic/traffic.js';
import type { TrafficCar } from '../game-state.d.ts';
import { riderDirection } from '../loop/state.js';
import { G } from '../state.js';
import { meetBike, meetFallenMoto } from './contact.js';
import {
  considerExit,
  considerMerge,
  faceTraffic,
  holdForRepair,
  laneFree,
  leaderOf,
  moveAlongNetwork,
  settleCarLane,
  tryMotoOvertake,
} from './drive.js';
import { initTrafficExhaust } from './exhaust.js';
import { activeMask, buildFleet } from './fleet.js';
import { blinkAlert, clearOncomingBlinker, setHeadGlow, setOncomingBlinker, showDetail } from './look.js';
import { stepMotoCrash, triggerMotoCrash } from './motoCrash.js';
import { OFF_ROUTE_KEEP_M, QUTE_TRAFFIC_SPEED, hide, lanesOf, resetTrafficVehicle, seedOffRoute } from './spawn.js';
import { placeOnNetwork } from '../road.js';

export let draftTarget: number | undefined;

/** Случайность подсистемы «traffic»: свой поток от зерна заезда. */
const trafficRandom = runStream('traffic');

/** Ближайшие встречные, которым включено моргание в этом кадре. */
function flashersOf(playerOnOncoming: boolean): Set<TrafficCar> {
  const chosen = new Set<TrafficCar>();
  if (!playerOnOncoming) return chosen;
  const found: Array<{ car: TrafficCar; ahead: number }> = [];
  for (const car of G.trafficPool) {
    if (!car.active || car.s == null || car.motoCrash) continue;
    if (car.oncoming.phase === 'tumble' || car.oncoming.phase === 'down') continue;
    const lane = lanesOf(car)[car.laneIdx];
    if (!lane || lane.direction !== 'against' || car.heading <= Math.PI / 2) continue;
    const ahead = car.s - G.playerS;
    if (!inFlashRange(ahead)) continue;
    found.push({ car, ahead });
  }
  found.sort((a, b) => a.ahead - b.ahead);
  for (const entry of found.slice(0, ONCOMING_PARAMS.maxFlashers)) chosen.add(entry.car);
  return chosen;
}

export function updateTraffic(dt: number, now: number, playerHalfW: number): void {
  const menuDemo = !G.started && !G.ended;
  const mask = activeMask[G.roads.dominant(G.playerS + 240)] || activeMask[0];
  const net = G.roads.net;
  const here = G.roads.embed(G.playerS, G.laneOffset);
  seedOffRoute(dt);

  // Поведения не запускаются в меню, на паузе и в модальном окне.
  const reactionActive = !!(G.started && !G.ended && !G.paused && !G.uiModal);
  const playerOnOncoming = reactionActive && riderDirection() === 'against';
  const flashers = flashersOf(playerOnOncoming);
  let bestDraft = 0;

  for (let i = 0; i < G.trafficPool.length; i++) {
    const car = G.trafficPool[i];
    if (car.active && !net.has(car.roadId)) hide(car);
    const biomeHere = car.active ? net.get(car.roadId).biome(car.roadS) : null;
    // Машины пробки у ремонта держатся, даже если биом их больше не просит.
    const wantActive =
      car.repairQueued ||
      (biomeHere ? activeMask[biomeHere.t < 0.5 ? biomeHere.from : biomeHere.to] || mask : mask)[i] === 1;

    if (!car.active) {
      if (!wantActive) continue;
      // Машина возвращается в биом далеко впереди, вне видимости игрока.
      car.active = true;
      car.retiring = false;
      resetTrafficVehicle(car, G.playerS + 230 + trafficRandom() * 130);
    } else if (!wantActive) {
      car.retiring = true;
    }

    // Упавший мотоцикл трафика: ragdoll-физика байка и райдера, отдельная проверка столкновений.
    if (car.motoCrash) {
      if (stepMotoCrash(car, dt)) {
        hide(car);
        continue;
      }
      if (!menuDemo && !G.ended) meetFallenMoto(car, playerHalfW);
      continue;
    }

    const isMoto = isTrafficMoto(car.model.type);

    // Кувыркающуюся машину не трогает обычная логика полос: она уже вне потока.
    const frozen = car.oncoming.phase === 'tumble' || car.oncoming.phase === 'down';
    const blinkerWasOn = car.oncoming.phase === 'maneuver';
    let maneuverEnded = false;
    let lanes = lanesOf(car);
    let squeezed = false;
    if (!frozen) {
      settleCarLane(car, lanes);
      considerExit(car, lanes);
      squeezed = considerMerge(car, lanes);
    }
    const lane = lanes[car.laneIdx];
    const target = lanes[car.targetLaneIdx];
    const flow = (!frozen && car.changingLane && target ? target.direction : lane?.direction) === 'against' ? -1 : 1;
    const oncoming = flow < 0;
    const aheadOdo = car.s == null ? Infinity : car.s - G.playerS;

    // Моргание — только визуал. Общий glow-материал не трогаем, меняем scale спрайтов.
    const canFlash =
      playerOnOncoming &&
      oncoming &&
      flashers.has(car) &&
      car.oncoming.phase !== 'tumble' &&
      car.oncoming.phase !== 'down';
    setHeadGlow(car, stepOncomingFlash(car.oncoming, dt, canFlash && inFlashRange(aheadOdo)));

    // Один бросок 2% за жизнь машины, в момент входа в зону реакции.
    if (
      reactionActive &&
      playerOnOncoming &&
      oncoming &&
      !car.changingLane &&
      car.oncoming.phase === 'idle' &&
      !car.oncoming.rolled &&
      inReactionRange(aheadOdo)
    ) {
      if (rollOncoming(car.oncoming)) {
        const alt = chooseOncomingLane(lanes, car.laneIdx, (candidate) => laneFree(car, candidate, lanes));
        const toLat = alt == null ? car.lateralOffset : (lanes[alt]?.offset ?? car.lateralOffset);
        beginOncomingManeuver(car.oncoming, alt, car.lateralOffset, toLat);
        if (alt != null) {
          car.targetLaneIdx = alt;
          car.changingLane = true;
        }
      }
    }

    // Кувырок и лежание: обычное движение выключено, но машина остаётся активной
    // и твёрдой для существующей коллизии meetBike.
    let step: ReturnType<typeof stepTrafficCar>;
    if (frozen) {
      car.speedKmh = 0;
      step = stepTrafficCar({ ...car, s: car.roadS }, 0, lanes, flow);
      const wasTumbling = car.oncoming.phase === 'tumble';
      stepOncomingTumble(car.oncoming, dt);
      if (wasTumbling && car.oncoming.phase === 'down' && car.oncoming.knocked) {
        // Приземлилась на обочине: переносим смещение в саму машину, чтобы
        // обычный трафик больше не считал её блокером полосы.
        car.lateralOffset += car.oncoming.lateral;
        car.oncoming.lateral = 0;
        car.changingLane = false;
        car.targetLaneIdx = car.laneIdx;
      }
      if (car.oncoming.phase === 'down' && stepOncomingDown(car.oncoming, dt)) {
        hide(car);
        continue;
      }
      // Сбитая скорая-жертва лежит, пока игрок не проедет мимо.
      if (car.oncoming.knocked && car.s != null && car.s < G.playerS - 220) {
        hide(car);
        continue;
      }
    } else {
      const baseSpeed = lane ? lane.speed : car.speedKmh;
      const laneSpeed =
        car.model.type === 'qute_traffic' ? QUTE_TRAFFIC_SPEED : isMoto ? trafficMotoSpeed(baseSpeed) : baseSpeed;
      // Дистанция до машины впереди в своей полосе: не догонять и не проезжать сквозь.
      const ahead = leaderOf(
        car,
        oncoming ? -1 : 1,
        undefined,
        (other) => other.oncoming.phase !== 'tumble' && other.oncoming.phase !== 'down' && !other.motoCrash
      );

      // Мотоцикл трафика: обгоняет медленную машину по свободной соседней полосе, иначе тормозит.
      if (isMoto && ahead && !car.changingLane && !car.repairQueued && !car.ambulanceYield) {
        if (shouldMotoOvertake(ahead.gap, laneSpeed, ahead.car.speedKmh)) {
          tryMotoOvertake(car, oncoming, lanes);
        }
      }

      // Столкновение мотоцикла трафика с машиной впереди → ragdoll-падение байка и райдера.
      if (
        isMoto &&
        ahead &&
        !menuDemo &&
        !car.repairQueued &&
        car.oncoming.phase === 'idle' &&
        shouldMotoCrashIntoLeader(ahead.gap, car.speedKmh, ahead.car.speedKmh)
      ) {
        const roadNow = net.get(car.roadId);
        const rp = roadNow.pose(car.roadS);
        if (Math.hypot(rp.x - here.x, rp.z - here.z) < 220) {
          placeOnNetwork(car.model.root, roadNow, car.roadS, car.lateralOffset, 0, car.heading, 0, 0);
          triggerMotoCrash(car, roadNow, flow);
          continue;
        }
      }

      let targetSpeed = ahead ? followSpeed(laneSpeed, ahead.gap, ahead.car.speedKmh) : laneSpeed;
      // Разгонная полоса кончается, а справа занято: сбросить скорость и встать за соседом.
      if (squeezed) targetSpeed = Math.min(targetSpeed, laneSpeed * 0.6);
      // Скорая просит полосу, а соседняя занята: притормозить и пропустить.
      if (car.ambulanceYield && !car.changingLane) targetSpeed = Math.min(targetSpeed, Math.max(0, car.speedKmh - 8));
      car.speedKmh += (targetSpeed - car.speedKmh) * Math.min(1, dt * 1.6);
      if (ahead && ahead.gap < MIN_GAP_M) car.speedKmh = Math.min(car.speedKmh, targetSpeed);

      const wasFlashing = car.flashReactTimer > 0;
      step = stepTrafficCar({ ...car, s: car.roadS }, dt, lanes, flow);
      faceTraffic(car, flow, dt);
      car.lateralOffset = step.lateralOffset;
      car.steerAngle = step.steerAngle;
      car.laneIdx = step.laneIdx;
      car.changingLane = step.changingLane;
      car.flashReactTimer = step.flashReactTimer;
      if (!moveAlongNetwork(car, step.s - car.roadS)) {
        hide(car);
        continue;
      }
      lanes = lanesOf(car);
      if (car.laneIdx < 0) settleCarLane(car, lanes);
      car.s = G.roads.odoOf(car.roadId, car.roadS);

      if (wasFlashing) blinkAlert(car, now);

      // На маршруте — привычное окно вокруг байка. Вне маршрута — пока машину видно.
      const recycledRoad = net.get(car.roadId);
      if (car.s != null) {
        const recycle = trafficRecycle(car.s, G.playerS);
        if (recycle) {
          if (car.retiring) {
            hide(car);
            continue;
          }
          resetTrafficVehicle(car, recycle.base + trafficRandom() * recycle.spread);
          continue;
        }
      } else {
        const rp = recycledRoad.pose(car.roadS);
        if (Math.hypot(rp.x - here.x, rp.z - here.z) > OFF_ROUTE_KEEP_M) {
          if (car.retiring) {
            hide(car);
            continue;
          }
          resetTrafficVehicle(car, G.playerS + 230 + trafficRandom() * 130);
          continue;
        }
      }

      const end = stepOncomingManeuver(car.oncoming, dt, car.changingLane, playerOnOncoming);
      maneuverEnded = end !== 'none';
      if (end === 'tumble') car.speedKmh = Math.min(car.speedKmh, 24);
    }

    if (car.oncoming.phase === 'maneuver') setOncomingBlinker(car, true, now);
    else if ((maneuverEnded || blinkerWasOn) && car.flashReactTimer <= 0) clearOncomingBlinker(car);

    const tumbling = car.oncoming.phase === 'tumble' || car.oncoming.phase === 'down';
    if (!tumbling) holdForRepair(car, oncoming, lanes);

    const road = net.get(car.roadId);
    // Lat машины в кадре дороги байка: только так их можно сравнить.
    const odo = car.s;
    const carVisualLat = car.lateralOffset + car.oncoming.lateral;
    const carLat = odo == null ? Number.NaN : G.roads.carry(carVisualLat, G.playerS, odo);
    if (odo != null && !tumbling) {
      const nudge = menuTrafficNudge(odo, carLat, G.playerS, G.laneOffset, menuDemo);
      if (nudge != null) {
        car.roadS += nudge - odo;
        car.s = nudge;
      }
    }

    const localSteer = flow * car.steerAngle;
    const vehicleYaw = car.heading + car.laneYaw - localSteer * 0.45;
    const motoRoll = isMoto && !tumbling ? clamp(-localSteer * 0.65, -0.35, 0.35) : 0;
    placeOnNetwork(
      car.model.root,
      road,
      car.roadS,
      carVisualLat,
      car.oncoming.height,
      vehicleYaw,
      car.oncoming.pitch,
      car.oncoming.roll + motoRoll
    );
    car.model.root.visible = true;

    const p = car.model.root.position;
    const distToPlayer = Math.hypot(p.x - here.x, p.z - here.z);
    // Машины, выбывшие из биома, доезжают и скрываются вдали.
    if (car.retiring && distToPlayer > 150) {
      hide(car);
      continue;
    }

    showDetail(car, distToPlayer, step, flow, odo == null || oncoming || tumbling);

    // Столкновения и слипстрим — только с машинами на маршруте байка.
    if (odo == null) continue;
    if (menuDemo || G.ended) continue;
    if (!isMoto && !oncoming && !tumbling && !G.jumpState.airborne) {
      const gapM = odo - car.model.halfLength - G.playerS;
      if (gapM > 0.5 && gapM < 30) {
        const d = draftFromCar(G.speed, {
          gapM,
          dLat: Math.abs(carLat - G.laneOffset),
          halfWidth: car.model.halfWidth,
          roofHeight: car.model.roofHeight,
          oncoming: false,
        });
        if (d > bestDraft) bestDraft = d;
      }
    }
    meetBike(car, odo, carLat, oncoming, playerHalfW);
  }
  draftTarget = bestDraft;
}

export function initTraffic(): void {
  buildFleet();
  initTrafficExhaust();
}
