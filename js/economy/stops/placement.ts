/* =========================================================================
 * ОСТАНОВКИ: ТИП И МЕСТО
 * -------------------------------------------------------------------------
 * Что за остановка (АЗС, СТО, тюнинг, ресторан) и где встаёт; сброс
 * на новый заезд и аварийная АЗС при пустом баке.
 * ========================================================================= */

import { runStream } from '../../engine/random.js';
import { EXIT_ZONE_OFFSET } from '../../engine/ride/rules.js';
import { outerLane } from '../../engine/road/lanes.js';
import { signShift } from '../../engine/world/overpass.js';
import { G } from '../../state.js';
import { clearRoadPocket, pocketCenterLat, setRoadPocket } from '../../roadSurface/pockets.js';
import {
  EXIT_MAX_GAP,
  EXIT_MIN_GAP,
  type ExitType,
  HOSPITAL_EXIT_TYPE,
  isRestaurantExit,
  RESTAURANT_EXIT_TYPES,
  type RestaurantExitType,
  SERVICE_EXIT_TYPES,
} from '../catalog.js';
import { eco } from '../store.js';
import { type ExitStop, exitPool, updateExitSign } from './models.js';

/** Случайность подсистемы «stops»: свой поток от зерна заезда. */
const stopsRandom = runStream('stops');

/** Крайняя правая попутная полоса дороги маршрута: остановки стоят на правой обочине. */
export function stopLane(s: number): number {
  const lanes = G.roads.section(s).lanes.filter((lane) => lane.aux == null);
  return outerLane(lanes, 'right', 'with')?.offset ?? 0;
}

/** Остановка вне маршрута: для игры её нет (одометр далеко позади). */
export const OFF_ROUTE_S = -1e9;

/** Остановка ждёт места в точке odo: на дороге её пока нет. */
function waitAt(e: ExitStop, odo: number): false {
  clearRoadPocket(e);
  e.anchor = null;
  e.pendingS = odo;
  e.s = OFF_ROUTE_S;
  e.group.visible = false;
  e.marker.visible = false;
  return false;
}

/** Продольный запас под карман (до 60 м), здание и зону въезда: на этом отрезке не должно быть моста/тоннеля. */
const STOP_CLEAR_OFFSETS = [-45, -20, 0, 20, 45] as const;

function isStopSiteBlocked(odo: number): boolean {
  for (const offset of STOP_CLEAR_OFFSETS) {
    const sampleOdo = odo + offset;
    if (!G.roads.poiAllowed(sampleOdo)) return true;
    const hit = G.roads.locate(sampleOdo);
    if (hit.s > hit.road.to) continue;
    if (hit.road.bridgeWeight(hit.s) > 0) return true;
  }
  return false;
}

/**
 * Ставит остановку на дорогу маршрута в точке odo: щит у обочины и зона в
 * крайней попутной полосе — якоря на дороге (G.roads.anchorAt). Дальше
 * остановка живёт на этой дороге: ушёл байк на съезд — она не перескакивает.
 * За концом известной дороги не встаёт (false): ждёт, пока сеть дорастёт.
 */
export function seatStop(e: ExitStop, odo: number): boolean {
  // Сначала — известна ли дорога: за её концом биом ещё не настоящий, и остановка
  // убегала бы от тоннеля на километры вперёд.
  let placeOdo = odo;
  let at = G.roads.locate(placeOdo);
  if (at.s > at.road.to) return waitAt(e, placeOdo);
  // На вантовом мосту, эстакаде и в тоннеле POI и карманы запрещены.
  // Если кандидат (или его карман ±45 м) попадает в запретную зону,
  // сдвигаем вперёд; если не вышли за пределы шагов — откладываем через waitAt.
  for (let i = 0; i < 60 && isStopSiteBlocked(placeOdo); i++) {
    placeOdo += 25;
    at = G.roads.locate(placeOdo);
    if (at.s > at.road.to) return waitAt(e, placeOdo);
  }
  if (isStopSiteBlocked(placeOdo)) return waitAt(e, placeOdo + 80);
  // Остановка могла ждать места или переехать вперёд: проверяем биом уже
  // в точке установки, а не только там, где тип выбирали.
  if (e.type === HOSPITAL_EXIT_TYPE && !G.roads.hospitalAllowed(placeOdo)) {
    e.type = randomRestaurantType();
    updateExitSign(e);
  }
  const zoneOdo = placeOdo - EXIT_ZONE_OFFSET;
  // Карман принадлежит этой остановке и строится на той же дороге, что и POI.
  // Сторона остановок — правая; профиль регистрируется до следующей сборки чанка.
  setRoadPocket(e, at.road, at.s, 1);
  const zoneAt = G.roads.locate(zoneOdo);
  const markerLat = zoneAt.road === at.road ? pocketCenterLat(at.road, zoneAt.s, 1) : stopLane(zoneOdo);
  e.anchor = G.roads.anchorAt(placeOdo, G.roads.edge(placeOdo, 1) + 3.1);
  e.zoneAnchor = G.roads.anchorAt(zoneOdo, markerLat);
  e.markerLat = e.zoneAnchor.lat;
  e.pendingS = null;
  e.s = placeOdo;
  e.group.visible = true;
  G.roads.placeAtAnchor(e.group, e.anchor, 0);
  G.roads.placeAtAnchor(e.marker, e.zoneAnchor, 0.07);
  return true;
}

/** Ближе этого к другой остановке не встаём, м: иначе щиты и зоны лягут друг на друга. */
const STOP_CLEARANCE_M = 200;

/** Щит остановки стоит на столько раньше её точки, метры (models.ts). */
const SIGN_BACK_M = 5.5;

/** Точка не раньше `odo`, где щит остановки не входит в дом, рекламу или мост. */
function betweenHouses(odo: number): number {
  return odo + signShift(G.roads.locate(odo).s - SIGN_BACK_M);
}

/** Ближайшее место для `e` не раньше `odo`: вне развязки (там полоса торможения и съезд) и не вплотную к другой. */
export function clearStopS(odo: number, e: ExitStop): number {
  const taken = (s: number) => exitPool.some((o) => o !== e && Math.abs(stopPlace(o) - s) < STOP_CLEARANCE_M);
  let s = betweenHouses(odo);
  for (let tries = 0; tries < 25 && (G.roads.nearJunction(s, 80) || taken(s)); tries++) s = betweenHouses(s + 120);
  return s;
}

/** Где остановка стоит или встанет, когда дорога туда дорастёт. */
export function stopPlace(e: ExitStop): number {
  return e.pendingS ?? e.s;
}

/** Типы впереди. Ждущие места тоже считаются: иначе следующая повторит их тип. */
function typesAhead(): ExitType[] {
  return exitPool.filter((e) => stopPlace(e) > G.playerS - 10).map((e) => e.type);
}

function randomRestaurantType(): RestaurantExitType {
  const ahead = typesAhead();
  const free = RESTAURANT_EXIT_TYPES.filter((t) => !ahead.includes(t));
  const pool = free.length ? free : RESTAURANT_EXIT_TYPES;
  return pool[Math.floor(stopsRandom() * pool.length)];
}

/** Приоритет: АЗС → больница (где биом разрешает) → ресторан (если нет заказа) → СТО → тюнинг. */
export function chooseExitType(s = G.playerS + 600): ExitType {
  const ahead = typesAhead();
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
  // Места прошлого заезда новым не мешают.
  for (const e of exitPool) {
    clearRoadPocket(e);
    e.pendingS = null;
    e.s = OFF_ROUTE_S;
  }
  let s = G.playerS + 360;
  const restOrder = RESTAURANT_EXIT_TYPES.slice().sort(() => stopsRandom() - 0.5);
  // Больница не встаёт в поле, горах и на вантовом мосту: там её место
  // занимает второй ресторан, как было до неё.
  const rotation: ExitType[] = G.roads.hospitalAllowed(s)
    ? ['fuel', HOSPITAL_EXIT_TYPE, 'sto', restOrder[0], 'tuning']
    : ['fuel', restOrder[0], 'sto', restOrder[1], 'tuning'];
  for (let i = 0; i < exitPool.length; i++) {
    const e = exitPool[i];
    s = clearStopS(s, e);
    let type = rotation[i % rotation.length];
    // Больница не встаёт в поле, горы или на вантовый мост: место остановки
    // может оказаться в запрещённом биоме уже после первого шага ротации.
    if (type === HOSPITAL_EXIT_TYPE && !G.roads.hospitalAllowed(s)) type = restOrder[1];
    e.type = type;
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
  best.used = false;
  updateExitSign(best);
  seatStop(best, betweenHouses(G.playerS + 70));
}
