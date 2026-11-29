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
 *   fleet.js   — пул машин и какие работают в каком биоме
 *   spawn.js   — где появляется машина: маршрут, шоссе вне маршрута, ремонт
 *   drive.js   — полоса, съезд, очередь у ремонта, разворот, сдвиг по сети
 *   contact.js — встреча с байком: перелёт, ДТП, near miss
 *   look.js    — мигалка, LOD, колёса
 * ========================================================================= */
import { playerHalfWidth } from '../engine/ride/bike.js';
import { MIN_GAP_M, followSpeed, menuTrafficNudge, stepTrafficCar, trafficRecycle } from '../engine/traffic/traffic.js';
import { G } from '../state.js';
import { meetBike } from './contact.js';
import { considerExit, considerMerge, faceTraffic, holdForRepair, leaderOf, moveAlongNetwork, settleCarLane } from './drive.js';
import { activeMask, buildFleet } from './fleet.js';
import { blinkAlert, showDetail } from './look.js';
import { OFF_ROUTE_KEEP_M, QUTE_TRAFFIC_SPEED, hide, lanesOf, resetTrafficVehicle, seedOffRoute } from './spawn.js';

function updateTraffic(dt, now, isQute) {
  const playerHalfW = playerHalfWidth(isQute);
  const menuDemo = !G.started && !G.ended;
  const mask = activeMask[G.roads.dominant(G.playerS + 240)] || activeMask[0];
  const net = G.roads.net;
  const here = G.roads.embed(G.playerS, G.laneOffset);
  seedOffRoute(dt);
  for (let i = 0; i < G.trafficPool.length; i++) {
    const car = G.trafficPool[i];
    if (car.active && !net.has(car.roadId)) hide(car);
    const biomeHere = car.active
      ? net.get(car.roadId).biome(car.roadS)
      : null;
    // Машины пробки у ремонта держатся, даже если биом их больше не просит.
    const wantActive = car.repairQueued || (biomeHere
      ? activeMask[biomeHere.t < 0.5 ? biomeHere.from : biomeHere.to] || mask
      : mask)[i] === 1;

    if (!car.active) {
      if (!wantActive) continue;
      // Машина возвращается в биом далеко впереди, вне видимости игрока.
      car.active = true;
      car.retiring = false;
      resetTrafficVehicle(car, G.playerS + 230 + Math.random() * 130);
    } else if (!wantActive) {
      car.retiring = true;
    }

    let lanes = lanesOf(car);
    settleCarLane(car, lanes);
    considerExit(car, lanes);
    const squeezed = considerMerge(car, lanes);
    const lane = lanes[car.laneIdx];
    const laneSpeed = car.model.type === 'qute_traffic' ? QUTE_TRAFFIC_SPEED : (lane ? lane.speed : car.speedKmh);
    // Дистанция до машины впереди в своей полосе: не догонять и не проезжать сквозь.
    const ahead = leaderOf(car, lane && lane.direction === 'against' ? -1 : 1);
    let targetSpeed = ahead ? followSpeed(laneSpeed, ahead.gap, ahead.car.speedKmh) : laneSpeed;
    // Разгонная полоса кончается, а справа занято: сбросить скорость и встать за соседом.
    if (squeezed) targetSpeed = Math.min(targetSpeed, laneSpeed * 0.6);
    car.speedKmh += (targetSpeed - car.speedKmh) * Math.min(1, dt * 1.6);
    if (ahead && ahead.gap < MIN_GAP_M) car.speedKmh = Math.min(car.speedKmh, targetSpeed);

    const wasFlashing = car.flashReactTimer > 0;
    const target = lanes[car.targetLaneIdx];
    const flow = (car.changingLane && target ? target.direction : lane?.direction) === 'against' ? -1 : 1;
    const step = stepTrafficCar({ ...car, s: car.roadS }, dt, lanes, flow);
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
    const road = net.get(car.roadId);
    if (car.s != null) {
      const recycle = trafficRecycle(car.s, G.playerS);
      if (recycle) {
        resetTrafficVehicle(car, recycle.base + Math.random() * recycle.spread);
        continue;
      }
    } else {
      const p = road.pose(car.roadS);
      if (Math.hypot(p.x - here.x, p.z - here.z) > OFF_ROUTE_KEEP_M) {
        resetTrafficVehicle(car, G.playerS + 230 + Math.random() * 130);
        continue;
      }
    }

    const oncoming = flow < 0;
    holdForRepair(car, oncoming, lanes);

    // Lat машины в кадре дороги байка: только так их можно сравнить.
    const odo = car.s;
    const carLat = odo == null ? NaN : G.roads.carry(car.lateralOffset, G.playerS, odo);
    if (odo != null) {
      const nudge = menuTrafficNudge(odo, carLat, G.playerS, G.laneOffset, menuDemo);
      if (nudge != null) {
        car.roadS += nudge - odo;
        car.s = nudge;
      }
    }

    const vehicleYaw = car.heading - car.steerAngle * 0.45;
    G.placeOnNetwork(car.model.root, road, car.roadS, car.lateralOffset, 0, vehicleYaw);
    car.model.root.visible = true;

    const p = car.model.root.position;
    const distToPlayer = Math.hypot(p.x - here.x, p.z - here.z);
    // Машины, выбывшие из биома, доезжают и скрываются вдали.
    if (car.retiring && distToPlayer > 150) {
      hide(car);
      continue;
    }

    showDetail(car, distToPlayer, step);

    // Столкновения — только с машинами на маршруте байка: под мостом и на соседнем шоссе их нет.
    if (odo == null) continue;
    if (menuDemo || G.ended) continue;
    meetBike(car, odo, carLat, oncoming, playerHalfW);
  }
}

export function initTraffic() {
  buildFleet();
  G.resetTrafficVehicle = resetTrafficVehicle;
  G.updateTraffic = updateTraffic;
}
