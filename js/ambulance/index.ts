/* =========================================================================
 * СКОРАЯ: РАНТАЙМ
 * -------------------------------------------------------------------------
 * Появляется после взятия «Больницы» в 10–20 м впереди игрока, едет по
 * попутным полосам, просит трафик уступить, через 1500 м плавно встаёт у
 * обочины и через 3–5 с исчезает. При съезде игрока на другой сегмент
 * завершается досрочно. Модель, материалы и звук переиспользуются.
 * ========================================================================= */
import { clamp } from '../engine/math.js';
import { runStream } from '../engine/random.js';
import { worldMeters } from '../engine/ride/bike.js';
import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import { besideWithLane, outerLane } from '../engine/road/lanes.js';
import type { Road, RoadLane } from '../engine/road/road.js';
import {
  AMBULANCE_SPAWN_AHEAD_MAX_M,
  AMBULANCE_SPAWN_AHEAD_MIN_M,
  type AmbulanceState,
  ambulanceBeacon,
  ambulanceContact,
  ambulanceKnockOffset,
  ambulanceLeadCorridor,
  ambulanceShouldKnock,
  ambulanceShouldYield,
  ambulanceStopSpeedKmh,
  ambulanceTargetSpeedKmh,
  createAmbulanceState,
  stepAmbulance,
} from '../engine/traffic/ambulance.js';
import { beginKnockedTumble } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.js';
import { G } from '../state.js';
import { type AmbulanceModel, ambulanceModel, setBeaconGlow } from './model.js';
import { setSirenActive, startSiren, stopSiren } from './siren.js';
import { selectedBike } from '../catalog.js';
import { crashGame } from '../ui/run.js';
import { placeOnNetwork } from '../road.js';

/** Случайность подсистемы «ambulance»: свой поток от зерна заезда. */
const ambulanceRandom = runStream('ambulance');

const BLOCK_LOOK_M = 34;
const LANE_CHANGE_SPEED = 3.4;
const SHOULDER_OFFSET_M = 1.1;
const PLAYER_CORRIDOR_M = 80;
const SAME_LANE_M = 1.6;
const LIGHTS_OFF = { left: 0, right: 0 };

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

const roadOf = (id: string): Road | null => (G.roads.net.has(id) ? G.roads.net.get(id) : null);
const coreLanes = (road: Road, s: number): RoadLane[] =>
  road.section(s).lanes.filter((lane) => lane.aux == null && lane.direction === 'with');
const round1 = (v: number): number => Math.round(v * 10) / 10;

function pickLane(lanes: RoadLane[], lat: number | null = null): RoadLane | null {
  if (!lanes.length) return null;
  if (lat == null) return outerLane(lanes, 'right', 'with') || lanes[lanes.length - 1];
  let best = lanes[0];
  for (const lane of lanes) {
    if (Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
  }
  return best;
}

function isLaneClear(
  roadId: string,
  roadS: number,
  lat: number,
  rangeM: number,
  ignore?: TrafficCar,
  checkTarget = false
): boolean {
  for (const car of G.trafficPool) {
    if (car === ignore || !car.active || car.roadId !== roadId) continue;
    if (Math.abs(car.roadS - roadS) > rangeM) continue;
    if (Math.abs(car.lateralOffset - lat) < SAME_LANE_M) return false;
    if (checkTarget && car.changingLane) {
      const target = roadOf(car.roadId)?.section(car.roadS).lanes[car.targetLaneIdx];
      if (target && Math.abs(target.offset - lat) < 0.5) return false;
    }
  }
  return true;
}

function settleLane(a: Ambulance, lanes: RoadLane[]): boolean {
  const here = lanes.find((lane) => lane.index === a.laneIdx);
  if (!here || (a.changingLane && !lanes.some((lane) => lane.index === a.targetLaneIdx))) {
    const pick = pickLane(lanes, a.lateralOffset);
    if (!pick) return false;
    a.laneIdx = pick.index;
    a.targetLaneIdx = pick.index;
    a.lateralOffset = pick.offset;
    a.changingLane = false;
    a.steerAngle = 0;
  }
  return true;
}

function tryChangeLane(a: Ambulance, lanes: RoadLane[]): boolean {
  if (a.changingLane) return false;
  const alt = besideWithLane(lanes, a.laneIdx);
  if (!alt || alt.direction !== 'with' || !isLaneClear(a.roadId, a.roadS, alt.offset, 20, undefined, true)) {
    return false;
  }
  a.targetLaneIdx = alt.index;
  a.changingLane = true;
  return true;
}

function blockerAhead(a: Ambulance): { car: TrafficCar; gap: number } | null {
  let best: { car: TrafficCar; gap: number } | null = null;
  let bestGap = Infinity;
  for (const car of G.trafficPool) {
    if (!car.active || car.roadId !== a.roadId) continue;
    // Уже сбитая машина не блокер: она летит на обочину и там остаётся.
    if (car.oncoming.phase === 'tumble' || car.oncoming.phase === 'down') continue;
    if (Math.abs(car.lateralOffset - a.lateralOffset) > SAME_LANE_M) continue;
    const ahead = car.roadS - a.roadS;
    if (ahead <= 0 || ahead > BLOCK_LOOK_M + car.model.halfLength) continue;
    const gap = ahead - car.model.halfLength - a.model.halfLength;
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
  const shoulderLat = road.section(car.roadS).right + SHOULDER_OFFSET_M + 0.3;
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
function askTrafficToYield(a: Ambulance): void {
  for (const car of G.trafficPool) {
    car.ambulanceYield = false;
    if (!car.active || car.roadId !== a.roadId || car.changingLane) continue;
    if (Math.abs(car.lateralOffset - a.lateralOffset) > SAME_LANE_M) continue;
    if (!ambulanceShouldYield(car.roadS, a.roadS)) continue;
    car.ambulanceYield = true;
    const road = roadOf(car.roadId);
    const lanes = road?.section(car.roadS).lanes;
    const here = lanes?.[car.laneIdx];
    if (!road || !lanes || !here || here.direction !== 'with') continue;
    const alt = besideWithLane(
      lanes.filter((lane) => lane.aux == null && lane.direction === 'with'),
      here.index
    );
    if (alt?.direction === 'with' && isLaneClear(car.roadId, car.roadS, alt.offset, 24, car)) {
      car.targetLaneIdx = alt.index;
      car.changingLane = true;
    }
  }
}

function resetLaneAssist(a: Ambulance | null): void {
  if (a && a.assist != null && G.laneAssistTarget === a.assist) G.laneAssistTarget = null;
}

function syncSiren(a: Ambulance, want: boolean): void {
  if (want === a.sirenOn) return;
  if (want) {
    a.sirenOn = startSiren();
  } else {
    setSirenActive(false);
    a.sirenOn = false;
  }
}

export function resetAmbulance(): void {
  if (amb) {
    setBeaconGlow(amb.model, LIGHTS_OFF);
    amb.model.root.visible = false;
    resetLaneAssist(amb);
    amb = null;
  }
  stopSiren();
  for (const car of G.trafficPool) car.ambulanceYield = false;
}

export function startAmbulance(): void {
  resetAmbulance();
  const model = ambulanceModel();
  const spawnS =
    G.playerS +
    AMBULANCE_SPAWN_AHEAD_MIN_M +
    ambulanceRandom() * (AMBULANCE_SPAWN_AHEAD_MAX_M - AMBULANCE_SPAWN_AHEAD_MIN_M);
  const at = G.roads.locate(spawnS);
  const place = at.s > at.road.length ? G.roads.locate(G.playerS + AMBULANCE_SPAWN_AHEAD_MIN_M) : at;
  const lane = pickLane(coreLanes(place.road, place.s));
  if (!lane) return;

  // Не рождаться в машине: ищем свободную точку в том же окне впереди.
  let roadS = place.s;
  for (let i = 0; i < 4; i++) {
    if (isLaneClear(place.road.id, roadS, lane.offset, 9)) break;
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
  setBeaconGlow(model, LIGHTS_OFF);
  placeOnNetwork(model.root, place.road, roadS, lane.offset, 0.02, 0);
  amb.sirenOn = startSiren();
}

function steerAmbulance(a: Ambulance, lanes: RoadLane[], dt: number): void {
  const phase = a.state.phase;
  // Цель по полосе: крайняя правая попутная, при остановке — её обочина.
  if (phase === 'stopping' || phase === 'lingering') {
    const here = lanes.find((lane) => lane.index === a.laneIdx) || pickLane(lanes, a.lateralOffset);
    if (here) {
      const diff = here.offset + SHOULDER_OFFSET_M - a.lateralOffset;
      a.lateralOffset += Math.sign(diff) * Math.min(Math.abs(diff), 1.8 * dt);
      a.steerAngle = clamp(diff * 0.2, -0.18, 0.18);
    }
    a.changingLane = false;
    return;
  }
  if (!a.changingLane) {
    a.steerAngle *= 0.86;
    return;
  }
  const targetLane = lanes.find((lane) => lane.index === a.targetLaneIdx);
  if (!targetLane) {
    a.changingLane = false;
    a.targetLaneIdx = a.laneIdx;
    return;
  }
  const diff = targetLane.offset - a.lateralOffset;
  a.lateralOffset += Math.sign(diff) * Math.min(Math.abs(diff), LANE_CHANGE_SPEED * dt);
  a.steerAngle = clamp(diff * 0.22, -0.3, 0.3);
  if (Math.abs(diff) < 0.06) {
    a.lateralOffset = targetLane.offset;
    a.laneIdx = targetLane.index;
    a.changingLane = false;
    a.steerAngle = 0;
  }
}

function targetAmbulanceSpeed(a: Ambulance, lanes: RoadLane[], dt: number): number {
  const phase = a.state.phase;
  if (phase === 'lingering' || phase === 'done') return 0;
  if (phase === 'stopping') return ambulanceStopSpeedKmh(a.speedKmh, dt);
  let target = ambulanceTargetSpeedKmh(G.speed);
  const blocker = blockerAhead(a);
  if (!blocker) return target;
  // Свободная соседняя полоса — перестраиваемся. Если её нет, скорая
  // не встаёт за блокером, а догоняет и выбивает его на обочину.
  if (a.changingLane || tryChangeLane(a, lanes)) {
    return Math.min(target, Math.max(0, blocker.car.speedKmh + 4));
  }
  target = Math.max(target, blocker.car.speedKmh + 12);
  if (ambulanceShouldKnock(blocker.gap, false)) knockBlocker(blocker.car);
  return target;
}

export function updateAmbulance(dt: number): void {
  const a = amb;
  if (!a) return;
  // Пауза, меню и модальное окно: симуляция и звук стоят, мигалки не мигают.
  if (!G.started || G.ended || G.paused || G.uiModal) {
    syncSiren(a, false);
    setBeaconGlow(a.model, LIGHTS_OFF);
    return;
  }

  askTrafficToYield(a);
  const road = roadOf(a.roadId);
  const lanes = road ? coreLanes(road, a.roadS) : [];
  if (!road || !settleLane(a, lanes)) {
    resetAmbulance();
    return;
  }

  // Дорога скорой может на время выпасть из прогноза маршрута — узел,
  // развязка, смена биома. Это не конец: скорая продолжает ехать по сети.
  a.s = G.roads.odoOf(a.roadId, a.roadS);

  steerAmbulance(a, lanes, dt);
  const targetSpeed = targetAmbulanceSpeed(a, lanes, dt);
  const blend = a.state.phase === 'stopping' ? 1 : Math.min(1, dt * 2.1);
  a.speedKmh += (targetSpeed - a.speedKmh) * blend;
  if (a.speedKmh < 0.25) a.speedKmh = 0;

  const move = worldMeters(a.speedKmh, dt);
  if (move > 0.001) {
    const moved = G.roads.net.advance({ roadId: a.roadId, s: a.roadS, lat: a.lateralOffset }, move);
    if (moved.events.length) {
      a.laneIdx = -1;
      a.targetLaneIdx = -1;
      a.changingLane = false;
      a.steerAngle = 0;
    }
    a.roadId = moved.ride.roadId;
    a.roadS = moved.ride.s;
    a.lateralOffset = moved.ride.lat;
    a.s = G.roads.odoOf(a.roadId, a.roadS);
    for (const wheel of a.model.wheels) wheel.rotation.x -= move / a.model.wheelRadius;
  }

  // Одометр скорой считает только фактически пройденный путь.
  a.state = stepAmbulance(a.state, dt, move, a.speedKmh);

  // Байк задел скорую — смерть сразу, без окна лекарств и продолжения заезда.
  if (a.s != null) {
    const hitLat = G.roads.carry(a.lateralOffset, G.playerS, a.s);
    if (
      ambulanceContact({
        dS: Math.abs(a.s - G.playerS),
        dLat: Math.abs(hitLat - G.laneOffset),
        airborne: G.jumpState.airborne,
        height: G.jumpState.height,
        halfLength: a.model.halfLength,
        halfWidth: a.model.halfWidth,
        roofHeight: a.model.roofHeight,
        playerHalfW: resolveVehicleProfile(selectedBike()).hitHalfWidthM,
      })
    ) {
      crashGame(G.speed);
      return;
    }
  }

  // На остановке мигалки и сирена гаснут, объект ещё стоит 3–5 с.
  const lightsOn = a.state.phase === 'approach' || a.state.phase === 'stopping';
  syncSiren(a, lightsOn && !G.paused && !G.uiModal);
  setBeaconGlow(a.model, lightsOn ? ambulanceBeacon(a.state.beaconT) : LIGHTS_OFF);

  // Мягкий коридор: пока игрок позади скорой, lane-assist держит его в её полосе.
  if (
    lightsOn &&
    a.s != null &&
    G.playerS < a.s &&
    a.s - G.playerS < PLAYER_CORRIDOR_M &&
    ambulanceLeadCorridor(G.playerS, a.s)
  ) {
    const lat = G.roads.carry(a.lateralOffset, G.playerS, a.s);
    a.assist = lat;
    G.laneAssistTarget = lat;
  } else {
    resetLaneAssist(a);
  }

  const nowRoad = a.state.phase === 'done' ? null : roadOf(a.roadId);
  if (!nowRoad) {
    resetAmbulance();
    return;
  }
  placeOnNetwork(a.model.root, nowRoad, a.roadS, a.lateralOffset, 0.02, a.steerAngle * 0.25, 0, -a.steerAngle * 0.08);

  // Ушла на дорогу вне маршрута и скрылась из виду — только тогда заканчиваем.
  if (a.s == null) {
    const here = G.roads.embed(G.playerS, G.laneOffset);
    const p = a.model.root.position;
    if (Math.hypot(p.x - here.x, p.z - here.z) > 360) resetAmbulance();
  }
}

/** Снимок для отладки и проверок: фаза, одометр, полоса и дистанция до байка. */
export function ambulanceSnapshot() {
  if (!amb) return { active: false };
  return {
    active: true,
    phase: amb.state.phase,
    traveledM: Math.round(amb.state.traveledM),
    lingerS: round1(amb.state.lingerS),
    speedKmh: round1(amb.speedKmh),
    roadId: amb.roadId,
    roadS: round1(amb.roadS),
    s: amb.s == null ? null : round1(amb.s),
    gapM: amb.s == null ? null : round1(amb.s - G.playerS),
    laneIdx: amb.laneIdx,
    lateralOffset: Math.round(amb.lateralOffset * 100) / 100,
    changingLane: amb.changingLane,
    sirenOn: amb.sirenOn,
    visible: amb.model.root.visible,
  };
}
