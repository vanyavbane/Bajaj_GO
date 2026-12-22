import { assert, log } from '../check.ts';
/** Проверки правил мотоциклов в потоке: скорость, палитры, обгон, ДТП и разделение чирк/авария. */
import {
  MOTO_RIDER_COLORS,
  TRAFFIC_MOTO_COLORS,
  TRAFFIC_MOTO_SHARE,
  TRAFFIC_MOTO_SPEED_BONUS,
  classifyFallenMotoHit,
  isTrafficMoto,
  pickMotoColor,
  pickRiderPalette,
  shouldMotoCrashIntoLeader,
  shouldMotoOvertake,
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

assert(shouldMotoOvertake(12, 85, 70), 'догнал медленную машину — ищет обгон');
assert(!shouldMotoOvertake(30, 85, 70), 'слишком далеко для обгона');
assert(!shouldMotoOvertake(10, 85, 85), 'равная скорость — обгон не нужен');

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

log('moto ok');
