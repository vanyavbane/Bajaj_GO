import { assert, log } from '../check.ts';
/** Проверки правил мотоциклов в потоке: скорость, палитры, обгон, ДТП и разделение чирк/авария. */
import {
  MOTO_MAX_LEAN_RAD,
  MOTO_RIDER_COLORS,
  TRAFFIC_MOTO_COLORS,
  TRAFFIC_MOTO_SHARE,
  TRAFFIC_MOTO_SPEED_BONUS,
  classifyFallenMotoHit,
  isTrafficMoto,
  motoLaneIsFaster,
  pickMotoColor,
  pickRiderPalette,
  shouldMotoCrashIntoLeader,
  shouldMotoOvertake,
  stepMotoLean,
  trafficMotoSpeed,
} from './moto.ts';

assert(isTrafficMoto('moto') && !isTrafficMoto('sedan'), 'тип moto отделён от машин');
assert(TRAFFIC_MOTO_SPEED_BONUS === 15, 'бонус скорости мотоциклов трафика +15 км/ч');
assert(trafficMotoSpeed(70) === 85, 'мотоцикл быстрее потока на TRAFFIC_MOTO_SPEED_BONUS');
assert(TRAFFIC_MOTO_SHARE >= 0.15 && TRAFFIC_MOTO_SHARE <= 0.25, 'доля спавна в заданном диапазоне 15–25%');

assert(TRAFFIC_MOTO_COLORS.length >= 6 && MOTO_RIDER_COLORS.length >= 6, 'палитры цветов достаточно разнообразны');
const c0 = pickMotoColor(0);
const c1 = pickMotoColor(0.5);
assert(c0 !== c1, 'разные броски дают разные цвета байка');
for (let i = 0; i < MOTO_RIDER_COLORS.length; i++) {
  const bike = MOTO_RIDER_COLORS[i]!.jacket;
  const rider = pickRiderPalette(i / MOTO_RIDER_COLORS.length, bike);
  assert(rider.jacket !== bike, 'куртка райдера не сливается с цветом байка');
}

assert(shouldMotoOvertake(22, 85, 70), 'догнал медленную машину — ищет обгон до торможения followSpeed');
assert(!shouldMotoOvertake(40, 85, 70), 'слишком далеко для обгона');
assert(!shouldMotoOvertake(10, 85, 85), 'равная скорость — обгон не нужен');

assert(motoLaneIsFaster(85, null, 65), 'соседняя полоса свободна и быстрее — обгоняет');
assert(!motoLaneIsFaster(85, 66, 65), 'в соседней полосе такая же медленная машина — остаётся');
assert(!motoLaneIsFaster(70, null, 65), 'выигрыш мал — не дёргается');

assert(shouldMotoCrashIntoLeader(0.3, 85, 50), 'упор на высокой относительной скорости — ДТП');
assert(!shouldMotoCrashIntoLeader(0.3, 55, 50), 'плавное сближение не вызывает падения');
assert(!shouldMotoCrashIntoLeader(5, 95, 40), 'на дистанции столкновения нет');

const baseHit = {
  airborne: false,
  height: 0,
  speed: 80,
  cooldown: 0,
  riderGrazed: false,
  playerHalfW: 0.42,
  bikeDistM: 10,
  riderDistM: 10,
};
assert(classifyFallenMotoHit({ ...baseHit, riderDistM: 0.5 }) === 'rider_chirk', 'упавший райдер даёт чирк');
assert(
  classifyFallenMotoHit({ ...baseHit, riderDistM: 0.5, riderGrazed: true }) === null,
  'повторного чирка по тому же телу нет'
);
assert(classifyFallenMotoHit({ ...baseHit, bikeDistM: 0.7 }) === 'bike_crash', 'упавший мотоцикл даёт аварию');
assert(
  classifyFallenMotoHit({ ...baseHit, bikeDistM: 0.7, riderDistM: 0.5 }) === 'bike_crash',
  'при одновременном попадании приоритет у аварии о байк'
);
assert(
  classifyFallenMotoHit({ ...baseHit, bikeDistM: 0.5, airborne: true, height: 1.2 }) === null,
  'высокий прыжок перелетает препятствие'
);

/* ---------- Плавный наклон мотоцикла трафика в поворотах и при перестроениях ---------- */
let rightCurveLean = 0;
for (let i = 0; i < 60; i++) rightCurveLean = stepMotoLean(rightCurveLean, 0, 0.015, 72, 1, 1 / 60);
assert(
  rightCurveLean < -0.25 && rightCurveLean >= -MOTO_MAX_LEAN_RAD,
  'попутный байк в правом повороте закладывается вправо (roll < 0)'
);

let oncomingCurveLean = 0;
for (let i = 0; i < 60; i++) oncomingCurveLean = stepMotoLean(oncomingCurveLean, 0, 0.015, 72, -1, 1 / 60);
assert(
  oncomingCurveLean > 0.25 && Math.abs(oncomingCurveLean + rightCurveLean) < 1e-4,
  'встречный байк на той же дуге закладывается внутрь своего поворота (противоположный roll)'
);

let fastCurveLean = 0;
let slowCurveLean = 0;
for (let i = 0; i < 60; i++) {
  fastCurveLean = stepMotoLean(fastCurveLean, 0, 0.01, 90, 1, 1 / 60);
  slowCurveLean = stepMotoLean(slowCurveLean, 0, 0.01, 40, 1, 1 / 60);
}
assert(Math.abs(fastCurveLean) > Math.abs(slowCurveLean) * 2, 'на большей скорости заклад в поворот глубже');

let extremeLean = 0;
for (let i = 0; i < 120; i++) extremeLean = stepMotoLean(extremeLean, 0.35, 0.1, 140, 1, 1 / 60);
assert(Math.abs(extremeLean) <= MOTO_MAX_LEAN_RAD + 1e-6, 'наклон ограничен максимумом MOTO_MAX_LEAN_RAD');

// Перестроение + плавный возврат без рывка при сбросе steerAngle в 0.
let laneLean = 0;
for (let i = 0; i < 40; i++) laneLean = stepMotoLean(laneLean, 0.35, 0, 70, 1, 1 / 60);
assert(laneLean < -0.2, 'перестроение вправо даёт наклон вправо');
const afterOneFrame = stepMotoLean(laneLean, 0, 0, 70, 1, 1 / 60);
assert(
  afterOneFrame < laneLean * 0.5 && afterOneFrame > laneLean,
  'после сброса steerAngle наклон затухает плавно, без мгновенного щелчка в 0'
);
let settledLean = afterOneFrame;
for (let i = 0; i < 90; i++) settledLean = stepMotoLean(settledLean, 0, 0, 70, 1, 1 / 60);
assert(Math.abs(settledLean) < 0.01, 'за ~1.5 с на прямой байк плавно выравнивается в ноль');

log('moto ok');
