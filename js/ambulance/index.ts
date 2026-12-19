/* =========================================================================
 * СКОРАЯ: РАНТАЙМ
 * -------------------------------------------------------------------------
 * Появляется после взятия «Больницы» в 10–20 м впереди игрока, едет по
 * попутным полосам, просит трафик уступить, через 1500 м плавно встаёт у
 * обочины и через 3–5 с исчезает. При съезде игрока на другой сегмент
 * завершается досрочно. Модель, материалы и звук переиспользуются.
 * ========================================================================= */
import {
  AMBULANCE_SPAWN_AHEAD_MAX_M,
  AMBULANCE_SPAWN_AHEAD_MIN_M,
  ambulanceBeacon,
  ambulanceContact,
  ambulanceKnockOffset,
  ambulanceLeadCorridor,
  ambulanceShouldKnock,
  ambulanceShouldYield,
  ambulanceStopSpeedKmh,
  ambulanceTargetSpeedKmh,
  type AmbulanceState,
  createAmbulanceState,
  stepAmbulance,
} from '../engine/traffic/ambulance.js';
import { playerHalfWidth, worldMeters } from '../engine/ride/bike.js';
import { beginKnockedTumble } from '../engine/traffic/oncoming.js';
import { besideWithLane, outerLane } from '../engine/road/lanes.js';
import type { Road, RoadLane } from '../engine/road/road.js';
import type { TrafficCar } from '../game-state.js';
import { G } from '../state.js';
import { type AmbulanceModel, ambulanceModel, setBeaconGlow } from './model.js';
import { setSirenActive, startSiren, stopSiren } from './siren.js';
import { runStream } from '../engine/random.js';

/** Случайность подсистемы «ambulance»: свой поток от зерна заезда. */
const ambulanceRandom = runStream('ambulance');

const BLOCK_LOOK_M = 34;
const LANE_CHANGE_SPEED = 3.4;
const SHOULDER_OFFSET_M = 1.1;
const PLAYER_CORRIDOR_M = 80;
const SAME_LANE_M = 1.6;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

interface Ambulance {
  model: AmbulanceModel;
  state: AmbulanceState;
  roadId: string;
  roadS: number;
  /** Одометр игрока в точке скорой; null — её дорога вне маршрута. */
  s: number | null;
  laneIdx: number;
  targetLaneIdx: number;
  lateralOffset: number;
  speedKmh: number;
  changingLane: boolean;
  steerAngle: number;
  sirenOn: boolean;
  /** Цель lane-assist, которую поставила скорая: снимаем только свою. */
  assist: number | null;
}

let amb: Ambulance | null = null;

/** Снимок ссылки: внутри функции TypeScript помнит, что скорая есть. */
const current = (): Ambulance | null => amb;

function coreLanes(road: Road, s: number): RoadLane[] {
  return road.section(s).lanes.filter((lane) => lane.aux == null && lane.direction === 'with');
}

function pickLane(lanes: RoadLane[], lat: number | null = null): RoadLane | null {
  if (!lanes.length) return null;
  if (lat != null) {
    let best = lanes[0];
    for (const lane of lanes) {
      if (Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
    }
    return best;
  }
  return outerLane(lanes, 'right', 'with') || lanes[lanes.length - 1];
}

function roadOf(id: string): Road | null {
  return G.roads.net.has(id) ? G.roads.net.get(id) : null;
}

function settleLane(): boolean {
  const amb = current();
  if (!amb) return false;
  const road = roadOf(amb.roadId);
  if (!road) return false;
  const lanes = coreLanes(road, amb.roadS);
  const here = lanes.find((lane) => lane.index === amb.laneIdx);
  if (!here || amb.changingLane && !lanes.some((lane) => lane.index === amb.targetLaneIdx)) {
    const pick = pickLane(lanes, amb.lateralOffset);
    if (!pick) return false;
    amb.laneIdx = pick.index;
    amb.targetLaneIdx = pick.index;
    amb.lateralOffset = pick.offset;
    amb.changingLane = false;
    amb.steerAngle = 0;
  }
  return true;
}

function laneFree(lane: RoadLane): boolean {
  const amb = current();
  if (!amb) return false;
  for (const car of G.trafficPool) {
    if (!car.active || car.roadId !== amb.roadId) continue;
    if (Math.abs(car.roadS - amb.roadS) > 20) continue;
    if (Math.abs(car.lateralOffset - lane.offset) < SAME_LANE_M) return false;
    if (car.changingLane) {
      const lanes = roadOf(car.roadId)?.section(car.roadS).lanes;
      const target = lanes && lanes[car.targetLaneIdx];
      if (target && Math.abs(target.offset - lane.offset) < 0.5) return false;
    }
  }
  return true;
}

function tryChangeLane(): boolean {
  const amb = current();
  if (!amb || amb.changingLane) return false;
  const road = roadOf(amb.roadId);
  if (!road) return false;
  const lanes = coreLanes(road, amb.roadS);
  const alt = besideWithLane(lanes, amb.laneIdx);
  if (!alt || alt.direction !== 'with' || !laneFree(alt)) return false;
  amb.targetLaneIdx = alt.index;
  amb.changingLane = true;
  return true;
}

function blockerAhead(): { car: TrafficCar; gap: number } | null {
  const amb = current();
  if (!amb) return null;
  let best: { car: TrafficCar; gap: number } | null = null;
  let bestGap = Infinity;
  for (const car of G.trafficPool) {
    if (!car.active || car.roadId !== amb.roadId) continue;
    // Уже сбитая машина не блокер: она летит на обочину и там остаётся.
    if (car.oncoming.phase === 'tumble' || car.oncoming.phase === 'down') continue;
    if (Math.abs(car.lateralOffset - amb.lateralOffset) > SAME_LANE_M) continue;
    const ahead = car.roadS - amb.roadS;
    if (ahead <= 0 || ahead > BLOCK_LOOK_M + car.model.halfLength) continue;
    const gap = ahead - car.model.halfLength - amb.model.halfLength;
    if (gap < bestGap) {
      bestGap = gap;
      best = { car, gap };
    }
  }
  return best;
}

/** Выбивает блокера с полосы: кувырок на обочину, машина остаётся лежать. */
function knockBlocker(car: TrafficCar): void {
  const road = roadOf(car.roadId);
  if (!road) return;
  const sec = road.section(car.roadS);
  const shoulderLat = sec.right + SHOULDER_OFFSET_M + 0.3;
  const { dir, distanceM } = ambulanceKnockOffset(car.lateralOffset, shoulderLat);
  beginKnockedTumble(car.oncoming, dir, distanceM);
  car.speedKmh = 0;
  car.changingLane = false;
  car.targetLaneIdx = car.laneIdx;
  car.ambulanceYield = false;
  if (car.model.alertSprite) car.model.alertSprite.visible = false;
  if (car.model.blinkers) for (const blinker of car.model.blinkers) blinker.visible = false;
}

/** Трафик впереди на полосе скорой просит соседнюю попутную полосу. */
function askTrafficToYield(): void {
  const amb = current();
  for (const car of G.trafficPool) {
    car.ambulanceYield = false;
    if (!amb || !car.active || car.roadId !== amb.roadId || car.changingLane) continue;
    if (Math.abs(car.lateralOffset - amb.lateralOffset) > SAME_LANE_M) continue;
    if (!ambulanceShouldYield(car.roadS, amb.roadS)) continue;
    car.ambulanceYield = true;
    const lanes = roadOf(car.roadId)?.section(car.roadS).lanes;
    if (!lanes) continue;
    const here = lanes[car.laneIdx];
    if (!here || here.direction !== 'with') continue;
    const core = lanes.filter((lane) => lane.aux == null && lane.direction === 'with');
    const alt = besideWithLane(core, here.index);
    if (!alt || alt.direction !== 'with') continue;
    let free = true;
    for (const other of G.trafficPool) {
      if (other === car || !other.active || other.roadId !== car.roadId) continue;
      if (Math.abs(other.roadS - car.roadS) > 24) continue;
      if (Math.abs(other.lateralOffset - alt.offset) < SAME_LANE_M) { free = false; break; }
    }
    if (free) {
      car.targetLaneIdx = alt.index;
      car.changingLane = true;
    }
  }
}

/** Скорая встаёт к правому краю попутной полосы, не выезжая на встречку. */
function shoulderTarget(): number | null {
  const amb = current();
  if (!amb) return null;
  const road = roadOf(amb.roadId);
  if (!road) return null;
  const lanes = coreLanes(road, amb.roadS);
  const here = lanes.find((lane) => lane.index === amb.laneIdx) || pickLane(lanes, amb.lateralOffset);
  if (!here) return null;
  return here.offset + SHOULDER_OFFSET_M;
}

function resetLaneAssist(): void {
  if (amb && amb.assist != null && G.laneAssistTarget === amb.assist) G.laneAssistTarget = null;
}

export function resetAmbulance(): void {
  if (amb) {
    setBeaconGlow(amb.model, { left: 0, right: 0 });
    amb.model.root.visible = false;
    resetLaneAssist();
    amb = null;
  }
  stopSiren();
  for (const car of G.trafficPool) car.ambulanceYield = false;
}

export function startAmbulance(): void {
  resetAmbulance();
  const model = ambulanceModel();
  let spawnS = G.playerS + AMBULANCE_SPAWN_AHEAD_MIN_M
    + ambulanceRandom() * (AMBULANCE_SPAWN_AHEAD_MAX_M - AMBULANCE_SPAWN_AHEAD_MIN_M);
  const at = G.roads.locate(spawnS);
  if (at.s > at.road.length) spawnS = G.playerS + AMBULANCE_SPAWN_AHEAD_MIN_M;
  const place = G.roads.locate(spawnS);
  const lanes = place.road.section(place.s).lanes.filter((lane) => lane.aux == null && lane.direction === 'with');
  const lane = pickLane(lanes);
  if (!lane) return;

  // Не рождаться в машине: ищем свободную точку в том же окне впереди.
  let roadS = place.s;
  for (let i = 0; i < 4; i++) {
    const busy = G.trafficPool.some((car) => car.active && car.roadId === place.road.id
      && Math.abs(car.roadS - roadS) < 9
      && Math.abs(car.lateralOffset - lane.offset) < SAME_LANE_M);
    if (!busy) break;
    roadS = Math.min(place.road.length - 1, roadS + 6);
  }

  const s = G.roads.odoOf(place.road.id, roadS);
  if (s == null) return;
  amb = {
    model,
    state: createAmbulanceState(),
    roadId: place.road.id,
    roadS,
    s,
    laneIdx: lane.index,
    targetLaneIdx: lane.index,
    lateralOffset: lane.offset,
    speedKmh: ambulanceTargetSpeedKmh(G.speed),
    changingLane: false,
    steerAngle: 0,
    sirenOn: false,
    assist: null,
  };
  model.root.visible = true;
  setBeaconGlow(model, { left: 0, right: 0 });
  G.placeOnNetwork(model.root, place.road, roadS, lane.offset, 0.02, 0);
  amb.sirenOn = startSiren();
}

function finishAmbulance(): void {
  if (!amb) return;
  setBeaconGlow(amb.model, { left: 0, right: 0 });
  amb.model.root.visible = false;
  resetLaneAssist();
  for (const car of G.trafficPool) car.ambulanceYield = false;
  stopSiren();
  amb = null;
}

export function updateAmbulance(dt: number): void {
  const amb = current();
  if (!amb) return;
  // Пауза, меню и модальное окно: симуляция и звук стоят, мигалки не мигают.
  if (!G.started || G.ended || G.paused || G.uiModal) {
    if (amb.sirenOn) {
      setSirenActive(false);
      amb.sirenOn = false;
    }
    setBeaconGlow(amb.model, { left: 0, right: 0 });
    return;
  }


  askTrafficToYield();
  if (!settleLane()) {
    finishAmbulance();
    return;
  }

  // Дорога скорой может на время выпасть из прогноза маршрута — узел,
  // развязка, смена биома. Это не конец: скорая продолжает ехать по сети.
  amb.s = G.roads.odoOf(amb.roadId, amb.roadS);

  const road = roadOf(amb.roadId);
  if (!road) {
    finishAmbulance();
    return;
  }
  const lanes = coreLanes(road, amb.roadS);
  const phase = amb.state.phase;

  // Цель по полосе: крайняя правая попутная, при остановке — её обочина.
  if (phase === 'stopping' || phase === 'lingering') {
    const target = shoulderTarget();
    if (target != null) {
      const diff = target - amb.lateralOffset;
      amb.lateralOffset += Math.sign(diff) * Math.min(Math.abs(diff), 1.8 * dt);
      amb.steerAngle = clamp(diff * 0.2, -0.18, 0.18);
    }
    amb.changingLane = false;
  } else if (amb.changingLane) {
    const targetLane = lanes.find((lane) => lane.index === amb.targetLaneIdx);
    if (!targetLane) {
      amb.changingLane = false;
      amb.targetLaneIdx = amb.laneIdx;
    } else {
      const diff = targetLane.offset - amb.lateralOffset;
      amb.lateralOffset += Math.sign(diff) * Math.min(Math.abs(diff), LANE_CHANGE_SPEED * dt);
      amb.steerAngle = clamp(diff * 0.22, -0.3, 0.3);
      if (Math.abs(diff) < 0.06) {
        amb.lateralOffset = targetLane.offset;
        amb.laneIdx = targetLane.index;
        amb.changingLane = false;
        amb.steerAngle = 0;
      }
    }
  } else {
    amb.steerAngle *= 0.86;
  }

  const blocker = blockerAhead();
  let targetSpeed: number;
  if (phase === 'lingering' || phase === 'done') {
    targetSpeed = 0;
  } else if (phase === 'stopping') {
    targetSpeed = ambulanceStopSpeedKmh(amb.speedKmh, dt);
  } else {
    targetSpeed = ambulanceTargetSpeedKmh(G.speed);
    if (blocker) {
      // Свободная соседняя полоса — перестраиваемся. Если её нет, скорая
      // не встаёт за блокером, а догоняет и выбивает его на обочину.
      const laneFree = amb.changingLane || tryChangeLane();
      if (laneFree) {
        targetSpeed = Math.min(targetSpeed, Math.max(0, blocker.car.speedKmh + 4));
      } else {
        targetSpeed = Math.max(targetSpeed, blocker.car.speedKmh + 12);
        if (ambulanceShouldKnock(blocker.gap, false)) knockBlocker(blocker.car);
      }
    }
  }

  const blend = phase === 'stopping' ? 1 : Math.min(1, dt * 2.1);
  amb.speedKmh += (targetSpeed - amb.speedKmh) * blend;
  if (amb.speedKmh < 0.25) amb.speedKmh = 0;

  const move = worldMeters(amb.speedKmh, dt);
  if (move > 0.001) {
    const moved = G.roads.net.advance(
      { roadId: amb.roadId, s: amb.roadS, lat: amb.lateralOffset },
      move,
    );
    if (moved.events.length) {
      amb.laneIdx = -1;
      amb.targetLaneIdx = -1;
      amb.changingLane = false;
      amb.steerAngle = 0;
    }
    amb.roadId = moved.ride.roadId;
    amb.roadS = moved.ride.s;
    amb.lateralOffset = moved.ride.lat;
    amb.s = G.roads.odoOf(amb.roadId, amb.roadS);
    for (const wheel of amb.model.wheels) wheel.rotation.x -= move * 1.7;
  }

  // Одометр скорой считает только фактически пройденный путь.
  amb.state = stepAmbulance(amb.state, dt, move, amb.speedKmh);

  // Байк задел скорую — смерть сразу, без окна лекарств и продолжения заезда.
  if (amb.s != null) {
    const hitLat = G.roads.carry(amb.lateralOffset, G.playerS, amb.s);
    if (ambulanceContact({
      dS: Math.abs(amb.s - G.playerS),
      dLat: Math.abs(hitLat - G.laneOffset),
      airborne: G.jumpState.airborne,
      height: G.jumpState.height,
      halfLength: amb.model.halfLength,
      halfWidth: amb.model.halfWidth,
      roofHeight: amb.model.roofHeight,
      playerHalfW: playerHalfWidth(!!(G.frameStats && G.frameStats.isQute)),
    })) {
      G.crashGame();
      return;
    }
  }

  // На остановке мигалки и сирена гаснут, объект ещё стоит 3–5 с.
  const lightsOn = amb.state.phase === 'approach' || amb.state.phase === 'stopping';
  const wantSiren = lightsOn && !G.paused && !G.uiModal;
  if (wantSiren !== amb.sirenOn) {
    if (wantSiren) {
      amb.sirenOn = startSiren();
    } else {
      setSirenActive(false);
      amb.sirenOn = false;
    }
  }
  setBeaconGlow(amb.model, lightsOn ? ambulanceBeacon(amb.state.beaconT) : { left: 0, right: 0 });

  // Мягкий коридор: пока игрок позади скорой, lane-assist держит его в её полосе.
  if (!lightsOn || amb.s == null) {
    resetLaneAssist();
  } else if (G.playerS < amb.s && amb.s - G.playerS < PLAYER_CORRIDOR_M
      && ambulanceLeadCorridor(G.playerS, amb.s)) {
    const lat = G.roads.carry(amb.lateralOffset, G.playerS, amb.s);
    amb.assist = lat;
    G.laneAssistTarget = lat;
  } else {
    resetLaneAssist();
  }

  if (amb.state.phase === 'done') {
    finishAmbulance();
    return;
  }

  const nowRoad = roadOf(amb.roadId);
  if (!nowRoad) {
    finishAmbulance();
    return;
  }
  G.placeOnNetwork(
    amb.model.root, nowRoad, amb.roadS, amb.lateralOffset, 0.02,
    amb.steerAngle * 0.25, 0, -amb.steerAngle * 0.08,
  );

  // Ушла на дорогу вне маршрута и скрылась из виду — только тогда заканчиваем.
  if (amb.s == null) {
    const here = G.roads.embed(G.playerS, G.laneOffset);
    const p = amb.model.root.position;
    if (Math.hypot(p.x - here.x, p.z - here.z) > 360) finishAmbulance();
  }
}

/** Снимок для отладки и проверок: фаза, одометр, полоса и дистанция до байка. */
export function ambulanceSnapshot() {
  if (!amb) return { active: false };
  return {
    active: true,
    phase: amb.state.phase,
    traveledM: Math.round(amb.state.traveledM),
    lingerS: Math.round(amb.state.lingerS * 10) / 10,
    speedKmh: Math.round(amb.speedKmh * 10) / 10,
    roadId: amb.roadId,
    roadS: Math.round(amb.roadS * 10) / 10,
    s: amb.s == null ? null : Math.round(amb.s * 10) / 10,
    gapM: amb.s == null ? null : Math.round((amb.s - G.playerS) * 10) / 10,
    laneIdx: amb.laneIdx,
    lateralOffset: Math.round(amb.lateralOffset * 100) / 100,
    changingLane: amb.changingLane,
    sirenOn: amb.sirenOn,
    visible: amb.model.root.visible,
  };
}

