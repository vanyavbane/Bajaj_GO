/**
 * Трафик: дистанция до машины впереди и шаг по полосе.
 * Раньше у машин не было дистанции: одна полоса — одна скорость, и машины,
 * рождённые рядом или с разной скоростью (Qute 50, съезд 60, шоссе 70+),
 * проезжали друг сквозь друга.
 */
import { FOLLOW_LOOK_M, MIN_GAP_M, followSpeed } from './traffic.ts';
import { worldMeters } from '../ride/bike.ts';

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

const log = (globalThis as { console?: { log: (message: string) => void } }).console?.log;

/* ---------- Правила ---------- */
assert(followSpeed(90, null, 0) === 90, 'впереди свободно — своя скорость');
assert(followSpeed(90, FOLLOW_LOOK_M + 1, 10) === 90, 'лидер далеко — своя скорость');
assert(followSpeed(90, 30, 50) < 90 && followSpeed(90, 30, 50) >= 50, 'издалека подтягивается к лидеру, не быстрее полосы');
assert(followSpeed(90, 10, 50) < 50, 'ближе желаемой дистанции — медленнее лидера');
assert(followSpeed(90, MIN_GAP_M - 1, 50) <= 25, 'вплотную — почти стоп');
assert(followSpeed(40, 20, 80) === 40, 'лидер быстрее — своя скорость полосы не растёт');
assert(followSpeed(90, 0, 0) === 0, 'лидер стоит вплотную — стоп');

/* ---------- Быстрый за медленным: не насквозь, дистанция держится ---------- */
for (const [fast, slow, start] of [[90, 50, 30], [60, 50, 6], [70, 0, 40], [120, 55, 12]] as const) {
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
  assert(finalGap >= MIN_GAP_M - 0.5 && finalGap < FOLLOW_LOOK_M, `${fast} за ${slow}: дистанция после минуты ${finalGap.toFixed(1)} м`);
}

log?.('traffic ok');
