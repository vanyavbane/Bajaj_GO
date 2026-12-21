/* =========================================================================
 * ОСТАНОВКИ: ТИП И МЕСТО
 * -------------------------------------------------------------------------
 * Что за остановка (АЗС, СТО, тюнинг, ресторан) и на какой обочине; сброс
 * на новый заезд и аварийная АЗС при пустом баке.
 * ========================================================================= */
import { EXIT_ZONE_OFFSET } from '../../engine/ride/rules.js';
import { outerLane } from '../../engine/road/lanes.js';
import { G } from '../../state.js';
import {
  EXIT_MAX_GAP,
  EXIT_MIN_GAP,
  type ExitType,
  HOSPITAL_EXIT_TYPE,
  RESTAURANT_EXIT_TYPES,
  type RestaurantExitType,
  SERVICE_EXIT_TYPES,
  isRestaurantExit,
} from '../catalog.js';
import { eco } from '../store.js';
import { type ExitStop, exitPool, updateExitSign } from './models.js';
import { runStream } from '../../engine/random.js';

/** Случайность подсистемы «stops»: свой поток от зерна заезда. */
const stopsRandom = runStream('stops');

type PoiSideMode = 'right' | 'left' | 'both';

/**
 * На какой обочине стоят остановки. 'right' — все на правой обочине:
 * маркер «левой» точки падал на внутреннюю попутную полосу посреди дороги.
 */
const POI_SIDES: PoiSideMode = 'right';

/** Сторона точки интереса. Съезд не переносит их на другую обочину. */
export function exitSideAt(_s: number): 1 | -1 {
  if (POI_SIDES === 'left') return -1;
  if (POI_SIDES !== 'right') return stopsRandom() < 0.5 ? 1 : -1;
  return 1;
}

/** Попутная полоса у обочины дороги маршрута. Справа крайняя правая, слева крайняя левая попутная. */
export function stopLane(s: number, side: number): number {
  const lanes = G.roads.section(s).lanes.filter((lane) => lane.aux == null);
  if (side >= 0) return outerLane(lanes, 'right', 'with')?.offset ?? 0;
  const left = outerLane(lanes, 'left', 'with');
  if (left) return left.offset;
  const forward = lanes.find((lane) => lane.direction === 'with');
  return forward ? forward.offset : 0;
}

/** Остановка вне маршрута: для игры её нет (одометр далеко позади). */
export const OFF_ROUTE_S = -1e9;

/**
 * Ставит остановку на дорогу маршрута в точке odo: щит у обочины и зона в
 * крайней попутной полосе — якоря на дороге (G.roads.anchorAt). Дальше
 * остановка живёт на этой дороге: ушёл байк на съезд — она не перескакивает.
 * За концом известной дороги не встаёт (false): ждёт, пока сеть дорастёт.
 */
export function seatStop(e: ExitStop, odo: number): boolean {
  // Тоннель/запрещённые биомы: POI не ставим, откладываем вперёд.
  if (G.roads.poiAllowed && !G.roads.poiAllowed(odo)) {
    e.anchor = null;
    e.pendingS = odo + 80;
    e.s = OFF_ROUTE_S;
    e.group.visible = false;
    e.marker.visible = false;
    return false;
  }
  // Остановка могла ждать места или переехать вперёд: проверяем биом уже
  // в точке установки, а не только там, где тип выбирали.
  if (e.type === HOSPITAL_EXIT_TYPE && !G.roads.hospitalAllowed(odo)) {
    e.type = randomRestaurantType();
    updateExitSign(e);
  }
  const at = G.roads.locate(odo);
  if (at.s > at.road.to) {
    e.anchor = null;
    e.pendingS = odo;
    e.s = OFF_ROUTE_S;
    e.group.visible = false;
    e.marker.visible = false;
    return false;
  }
  const sign = e.side < 0 ? -1 : 1;
  const zoneOdo = odo - EXIT_ZONE_OFFSET;
  e.anchor = G.roads.anchorAt(odo, G.roads.edge(odo, sign) + sign * 3.1);
  e.zoneAnchor = G.roads.anchorAt(zoneOdo, stopLane(zoneOdo, e.side));
  e.markerLat = e.zoneAnchor.lat;
  e.pendingS = null;
  e.s = odo;
  e.group.visible = true;
  G.roads.placeAtAnchor(e.group, e.anchor, 0);
  G.roads.placeAtAnchor(e.marker, e.zoneAnchor, 0.07);
  return true;
}

/** Ближайшее место не раньше `odo` вне развязки: там полоса торможения и съезд. */
export function clearStopS(odo: number): number {
  let s = odo;
  for (let tries = 0; tries < 25 && G.roads.nearJunction(s, 80); tries++) s += 120;
  return s;
}

function randomRestaurantType(): RestaurantExitType {
  const ahead = exitPool.filter((o) => o.s > G.playerS - 10).map((o) => o.type);
  const free = RESTAURANT_EXIT_TYPES.filter((t) => !ahead.includes(t));
  const pool = free.length ? free : RESTAURANT_EXIT_TYPES;
  return pool[Math.floor(stopsRandom() * pool.length)];
}

/** Приоритет: АЗС → больница (где биом разрешает) → ресторан (если нет заказа) → СТО → тюнинг. */
export function chooseExitType(s = G.playerS + 600): ExitType {
  const ahead = exitPool.filter((o) => o.s > G.playerS - 10).map((o) => o.type);
  if (!ahead.includes('fuel')) return 'fuel';
  if (G.roads.hospitalAllowed(s) && !ahead.includes(HOSPITAL_EXIT_TYPE)) return HOSPITAL_EXIT_TYPE;
  if (!eco.order && !ahead.some(isRestaurantExit)) return randomRestaurantType();
  if (!ahead.includes('sto')) return 'sto';
  if (!ahead.includes('tuning')) return 'tuning';
  // Когда все типы уже впереди, держим перевес в сторону сервиса,
  // но иногда подкидываем ещё один ресторан.
  if (!eco.order && stopsRandom() < 0.45) return randomRestaurantType();
  return SERVICE_EXIT_TYPES[Math.floor(stopsRandom() * SERVICE_EXIT_TYPES.length)];
}

/** Начало заезда: сервисы, больница (где можно) и рестораны впереди. */
export function resetStops(): void {
  let s = G.playerS + 360;
  const restOrder = RESTAURANT_EXIT_TYPES.slice().sort(() => stopsRandom() - 0.5);
  // Больница не встаёт в поле, горах и на вантовом мосту: там её место
  // занимает второй ресторан, как было до неё.
  const rotation: ExitType[] = G.roads.hospitalAllowed(s)
    ? ['fuel', HOSPITAL_EXIT_TYPE, 'sto', restOrder[0], 'tuning']
    : ['fuel', restOrder[0], 'sto', restOrder[1], 'tuning'];
  for (let i = 0; i < exitPool.length; i++) {
    s = clearStopS(s);
    const e = exitPool[i];
    let type = rotation[i % rotation.length];
    // Больница не встаёт в поле, горы или на вантовый мост: место остановки
    // может оказаться в запрещённом биоме уже после первого шага ротации.
    if (type === HOSPITAL_EXIT_TYPE && !G.roads.hospitalAllowed(s)) type = restOrder[1];
    e.type = type;
    e.side = exitSideAt(s);
    e.used = false;
    e.zoneFlash = 0;
    e.pulsePhase = stopsRandom() * Math.PI * 2;
    updateExitSign(e);
    seatStop(e, s);
    s += EXIT_MIN_GAP + stopsRandom() * (EXIT_MAX_GAP - EXIT_MIN_GAP);
  }
}

/** Пустой бак: ближайшая остановка впереди становится АЗС в 70 м. */
export function spawnEmergencyFuelStop(): void {
  let best: ExitStop | null = null;
  for (const e of exitPool) {
    if (e.s < G.playerS + 20) continue;
    if (!best || e.s < best.s) best = e;
  }
  if (!best) best = exitPool[0];
  if (!best) return;
  best.type = 'fuel';
  best.side = 1;
  best.used = false;
  updateExitSign(best);
  seatStop(best, G.playerS + 70);
}
