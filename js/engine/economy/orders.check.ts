import { assert, log } from '../check.ts';
/** Проверки заказа: успеть можно на штатной максималке, запас времени оплачивается. */
import { worldMeters } from '../ride/bike.ts';
import { offerOrder, orderPayout } from './orders.ts';

const RIDERS = [
  { maxSpeed: 90, accel: 18, isWalker: false, speed: 40 },
  { maxSpeed: 150, accel: 31, isWalker: false, speed: 110 },
  { maxSpeed: 299, accel: 82, isWalker: false, speed: 0 },
  { maxSpeed: 10, accel: 6, isWalker: true, speed: 8 },
];

for (const rider of RIDERS) {
  const near = offerOrder(0, rider, 1);
  const far = offerOrder(1, rider, 1);
  const name = `${rider.maxSpeed} км/ч`;
  assert(far.distM > near.distM && far.baseReward > near.baseReward, `${name}: дальше — дороже`);
  for (const order of [near, far]) {
    const cruiseKmh = rider.isWalker ? Math.max(8, rider.maxSpeed - 1) : Math.max(12, rider.maxSpeed);
    const ideal = order.distM / worldMeters(cruiseKmh, 1);
    assert(order.timeLimit > ideal, `${name}: ${order.distM} м можно успеть даже в подъём`);
  }
  assert(offerOrder(0.5, rider, 2).baseReward > offerOrder(0.5, rider, 1).baseReward, `${name}: локация повышает цену`);
}

const paid = (timeLeft: number) => orderPayout({ timeLeft, timeLimit: 40, baseReward: 1000 });
assert(paid(0) === 500 && paid(-20) === 500, 'впритык и с опозданием — половина');
assert(paid(5) === 750, 'восьмая часть времени в запасе — три четверти');
assert(paid(10) === 1000 && paid(40) === 1000, 'с четвертью времени — вся база, больше не бывает');

log('Проверка пройдена: дистанция, таймер и награда заказа');
