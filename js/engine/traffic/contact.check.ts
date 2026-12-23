import { assert } from '../check.ts';
import { classifyCarContact, hitsOpenDoor, SweptGap } from './contact.ts';

const base = {
  airborne: false,
  height: 0,
  roofHeight: 1.5,
  oncoming: false,
  alreadyJumped: false,
  halfLength: 2.2,
  halfWidth: 0.95,
  playerHalfW: 0.42,
  speed: 110,
  cooldown: 0,
  nearMissAwarded: false,
};

// 1. Прямой удар сзади — crash.
assert(classifyCarContact({ ...base, dS: 2.0, dLat: 0.2 }) === 'crash', 'прямой удар — crash');

// 2. Тонкое боковое чиркание попутной машины — graze.
// halfWidth + playerHalfW = 1.37; dLat = 1.25 → penetration = 0.12 <= 0.22.
assert(classifyCarContact({ ...base, dS: 1.0, dLat: 1.25 }) === 'graze', 'лёгкое боковое касание — graze');

// 3. То же боковое касание со встречной машиной — всё равно crash.
assert(classifyCarContact({ ...base, oncoming: true, dS: 1.0, dLat: 1.25 }) === 'crash', 'встречная — всегда crash');

// 4. Проезд рядом без контакта на скорости >80 — near.
assert(classifyCarContact({ ...base, dS: 1.0, dLat: 1.8 }) === 'near', 'проезд рядом — near');

// 5. Высокий перелёт — overfly.
assert(
  classifyCarContact({ ...base, airborne: true, height: 1.2, dS: 1.0, dLat: 0.2 }) === 'overfly',
  'перелёт — overfly'
);

/* ---------- Открытая дверь ---------- */
const door = { ahead: 0, closed: 0.5, beside: 0.5, reach: 0.8, top: 1.4 };
const rider = { height: 0, speed: 100, halfWidth: 0.38, cooldown: 0 };
assert(hitsOpenDoor(door, rider), 'байк у борта бьётся в дверь');
assert(!hitsOpenDoor({ ...door, beside: 1.3 }, rider), 'мимо двери байк проезжает');
assert(!hitsOpenDoor({ ...door, beside: -2.5 }, rider), 'с другой стороны машины двери нет');
assert(!hitsOpenDoor({ ...door, reach: 0.1 }, rider), 'приоткрытая дверь не бьёт');
assert(!hitsOpenDoor(door, { ...rider, height: 1.6 }), 'в прыжке байк выше двери');
assert(hitsOpenDoor({ ...door, ahead: -5, closed: 5.6 }, rider), 'за длинный кадр дверь не проскочить');
assert(!hitsOpenDoor({ ...door, ahead: -5 }, rider), 'позади дверь уже не бьёт');

/* ---------- Мелкий предмет не проскочить между кадрами ---------- */
for (let start = 0; start < 5.5; start += 0.5) {
  const gap = new SweptGap();
  let nearest = Number.POSITIVE_INFINITY;
  for (let z = 20 + start; z > -20; z -= 5.5) nearest = Math.min(nearest, gap.step(0.3, z));
  assert(Math.abs(nearest - 0.3) < 1e-9, 'предмет в 0.3 м от пути виден при шаге 5.5 м, где бы ни начался кадр');
}
const moved = new SweptGap();
moved.step(0, 40);
assert(moved.step(0, -40) === 40, 'байк переставили через предмет — это не удар');
