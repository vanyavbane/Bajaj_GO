import { assert, log } from '../check.ts';
/**
 * Трафик: дистанция до машины впереди и шаг по полосе.
 * Раньше у машин не было дистанции: одна полоса — одна скорость, и машины,
 * рождённые рядом или с разной скоростью (Qute 50, съезд 60, шоссе 70+),
 * проезжали друг сквозь друга.
 */
import { FOLLOW_LOOK_M, MIN_GAP_M, followSpeed, highbeamYieldLane, stepTrafficCar } from './traffic.ts';
import { worldMeters } from '../ride/bike.ts';

/* ---------- Правила ---------- */
assert(followSpeed(90, null, 0) === 90, 'впереди свободно — своя скорость');
assert(followSpeed(90, FOLLOW_LOOK_M + 1, 10) === 90, 'лидер далеко — своя скорость');
assert(
  followSpeed(90, 30, 50) < 90 && followSpeed(90, 30, 50) >= 50,
  'издалека подтягивается к лидеру, не быстрее полосы'
);
assert(followSpeed(90, 10, 50) < 50, 'ближе желаемой дистанции — медленнее лидера');
assert(followSpeed(90, MIN_GAP_M - 1, 50) <= 25, 'вплотную — почти стоп');
assert(followSpeed(40, 20, 80) === 40, 'лидер быстрее — своя скорость полосы не растёт');
assert(followSpeed(90, 0, 0) === 0, 'лидер стоит вплотную — стоп');

/* ---------- Быстрый за медленным: не насквозь, дистанция держится ---------- */
for (const [fast, slow, start] of [
  [90, 50, 30],
  [60, 50, 6],
  [70, 0, 40],
  [120, 55, 12],
] as const) {
  const dt = 1 / 60;
  let rear = 0;
  let front = start;
  let speed: number = fast;
  let minGap = Infinity;
  for (let i = 0; i < 60 * 60; i++) {
    const gap = front - rear - 4.5;
    const want = followSpeed(fast, gap, slow);
    speed += (want - speed) * Math.min(1, dt * 1.6);
    if (gap < MIN_GAP_M) speed = Math.min(speed, want);
    rear += worldMeters(speed, dt);
    front += worldMeters(slow, dt);
    minGap = Math.min(minGap, front - rear - 4.5);
  }
  assert(minGap > 0, `${fast} за ${slow} с ${start} м: проехал сквозь (дистанция ${minGap.toFixed(2)})`);
  const finalGap = front - rear - 4.5;
  assert(
    finalGap >= MIN_GAP_M - 0.5 && finalGap < FOLLOW_LOOK_M,
    `${fast} за ${slow}: дистанция после минуты ${finalGap.toFixed(1)} м`
  );
}

/* ---------- Перестроение и дальний свет: защита от пропавшей полосы и сдвига индексов ---------- */
const filteredLanes = [
  { index: 1, offset: -2.4, speed: 60, direction: 'against' as const, side: 'left' as const },
  { index: 2, offset: 2.4, speed: 70, direction: 'with' as const, side: 'right' as const },
  { index: 3, offset: 7.2, speed: 80, direction: 'with' as const, side: 'right' as const },
];
const safeStep = stepTrafficCar(
  {
    laneIdx: 2,
    targetLaneIdx: 99,
    lateralOffset: 2.4,
    speedKmh: 70,
    changingLane: true,
    flashReactTimer: 0,
    steerAngle: 0.2,
  },
  1 / 60,
  filteredLanes
);
assert(
  Number.isFinite(safeStep.lateralOffset) && !safeStep.changingLane,
  'пропавшая целевая полоса не даёт NaN и отменяет перестроение'
);
assert(
  highbeamYieldLane({ laneIdx: 2, changingLane: false, s: 120, lateralOffset: 2.4 }, 100, 2.4, filteredLanes) === 3,
  'дальний свет ищет полосу по lane.index, даже если массив отфильтрован'
);

const wide = [2.4, 7.2, 12].map((offset, index) => ({
  index,
  offset,
  speed: 70,
  direction: 'with' as const,
  side: 'right' as const,
}));
assert(
  highbeamYieldLane({ laneIdx: 2, changingLane: false, s: 120, lateralOffset: 12 }, 100, 7.2, wide) === null,
  'машина в соседней с байком полосе дальнему не уступает'
);

log('traffic ok');
