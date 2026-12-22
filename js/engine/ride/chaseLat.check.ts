import { assert, assertNear } from '../check.ts';
/** Проверки бокового места камеры: на смене дороги она не двигается в мире. */
import { chasePoint, stepChaseLat } from './chaseLat.ts';

const DT = 1 / 60;
const SHARES = [0.42, 0.78];

// Байк давно едет в полосе торможения и переходит на ось съезда: отсчёт lat сдвинулся.
for (const shift of [-15.4, 19.5]) {
  const lat = shift < 0 ? -shift : 0;
  const before = { lat, axis: 0 };
  let after = stepChaseLat(before, lat + shift, shift, DT);
  for (const share of SHARES) {
    // В мире точка = lat в новом кадре минус сдвиг. За кадр линия проходит не больше 0.3 м.
    const moved = Math.abs(chasePoint(after, share) - shift - chasePoint(before, share));
    assert(moved < 0.3, `сдвиг ${shift}: точка камеры прыгнула на ${moved.toFixed(2)} м`);
  }
  for (let t = 0; t < 8; t += DT) after = stepChaseLat(after, lat + shift, 0, DT);
  assertNear(after.axis, 0, 'линия пришла к оси новой дороги', 0.02);
  assertNear(after.lat, lat + shift, 'камера осталась за байком', 0.02);
}

// Без переходов линия — ось дороги, как и была.
const plain = stepChaseLat({ lat: 0, axis: 0 }, 4, 0, DT);
assert(plain.axis === 0 && plain.lat > 0 && plain.lat < 4, 'на обычной дороге камера просто догоняет байк');
