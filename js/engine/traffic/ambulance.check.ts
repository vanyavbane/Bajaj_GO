/** Проверки скорой: скорость, дистанции, фазы, мигалки и уступка. */
import {
  AMBULANCE_BEACON_HZ,
  AMBULANCE_KNOCK_MAX_M,
  AMBULANCE_KNOCK_MIN_M,
  AMBULANCE_LINGER_S,
  AMBULANCE_RAM_GAP_M,
  AMBULANCE_RUN_M,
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
} from './ambulance.ts';

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

/* ---------- Скорость: не медленнее 55 и не медленнее игрока ---------- */
assert(ambulanceTargetSpeedKmh(30) === 55, 'минимум 55 км/ч');
assert(ambulanceTargetSpeedKmh(90) === 90, 'скорая не отстаёт от игрока');
assert(ambulanceTargetSpeedKmh(Number.NaN) === 55, 'нечисловая скорость даёт минимум');

/* ---------- Дистанции ---------- */
assert(!ambulanceShouldYield(5, 0) && ambulanceShouldYield(6, 0) && ambulanceShouldYield(60, 0) && !ambulanceShouldYield(61, 0), 'уступка 6–60 м впереди скорой');
assert(!ambulanceLeadCorridor(0, 7) && ambulanceLeadCorridor(0, 8) && ambulanceLeadCorridor(0, 15) && !ambulanceLeadCorridor(0, 16), 'коридор скорой 8–15 м');

/* ---------- Фазы: 1500 м → остановка → 4 с → конец ---------- */
let s = createAmbulanceState();
for (let i = 0; i < 1500; i++) {
  s = stepAmbulance(s, 0.1, 1, 55);
  if (s.phase !== 'approach') break;
}
assert(s.phase === 'stopping' && s.traveledM >= AMBULANCE_RUN_M, `после ${AMBULANCE_RUN_M} м идёт остановка`);
s = stepAmbulance(s, 0.1, 0, 0);
assert(s.phase === 'lingering', 'скорая стоит');
for (let i = 0; i < 100 && s.phase === 'lingering'; i++) s = stepAmbulance(s, 0.1, 0, 0);
assert(s.phase === 'done' && s.lingerS >= AMBULANCE_LINGER_S, 'стояла 4 секунды и исчезла');
const frozen = stepAmbulance(s, 1, 500, 60);
assert(frozen === s, 'завершённая скорая больше не считается');

/* ---------- Плавное торможение ---------- */
let kmh = 55;
for (let i = 0; i < 100; i++) kmh = ambulanceStopSpeedKmh(kmh, 0.1);
assert(kmh === 0, 'остановка без отрицательной скорости');
assert(ambulanceStopSpeedKmh(60, 1 / 60) < 60 && ambulanceStopSpeedKmh(60, 1 / 60) > 59, 'за кадр скорость падает плавно');

/* ---------- Синие мигалки: попеременно, ~3 Гц ---------- */
const left: number[] = [];
const right: number[] = [];
for (let i = 0; i < 120; i++) {
  const b = ambulanceBeacon(i / 120);
  left.push(b.left);
  right.push(b.right);
}
assert(left.filter((v) => v > 0.2).length > 10 && right.filter((v) => v > 0.2).length > 10, 'обе мигалки вспыхивают');
assert(AMBULANCE_BEACON_HZ === 3, 'частота 3 Гц');
assert(left.every((v, i) => !(v > 0.5 && right[i] > 0.5)), 'мигалки не горят одновременно');

/* ---------- Выбивание блокера с полосы ---------- */
assert(AMBULANCE_RAM_GAP_M > 0, 'зазор удара задан');
assert(ambulanceShouldKnock(1.0, false) && !ambulanceShouldKnock(1.4, false), 'бьёт только вплотную');
assert(!ambulanceShouldKnock(1.0, true), 'есть свободная полоса — не бьёт');
assert(!ambulanceShouldKnock(1.0, false, true), 'уже кувыркается — повторно не бьёт');
assert(!ambulanceShouldKnock(Number.NaN, false), 'нечисловой зазор не бьёт');

const knockRight = ambulanceKnockOffset(2, 6.5);
assert(knockRight.dir === 1 && knockRight.distanceM === 4.5, 'уносит вправо на обочину');
const knockLeft = ambulanceKnockOffset(2, -8);
assert(knockLeft.dir === -1 && knockLeft.distanceM === AMBULANCE_KNOCK_MAX_M, 'влево и не дальше предела');
const knockNear = ambulanceKnockOffset(4, 4.5);
assert(knockNear.distanceM === AMBULANCE_KNOCK_MIN_M, 'минимальный разлёт у самой обочины');

/* ---------- Байк задел скорую — смерть ---------- */
const contact = {
  dS: 1,
  dLat: 0.5,
  airborne: false,
  height: 0,
  halfLength: 2.7,
  halfWidth: 1.1,
  roofHeight: 2.4,
  playerHalfW: 0.38,
};
assert(ambulanceContact(contact), 'контакт с корпусом скорой — смерть');
assert(!ambulanceContact({ ...contact, dS: 6 }), 'далеко — не контакт');
assert(!ambulanceContact({ ...contact, dLat: 3 }), 'мимо — не контакт');
assert(!ambulanceContact({ ...contact, airborne: true, height: 2.0 }), 'высокий прыжок над крышей не убивает');
assert(ambulanceContact({ ...contact, airborne: true, height: 0.5 }), 'низкий полёт всё равно удар');
