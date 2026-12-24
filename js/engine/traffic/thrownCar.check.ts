import { assert, log } from '../check.ts';
/** Проверки ударов гири и мусора по чужим машинам и испуга водителя. */
import type { CarBox } from '../ride/ragdoll.ts';
import { createStartle, hazardLights, startle, startledSpeed, stepStartle } from './startle.ts';
import { type ThrownKind, throwItem } from './thrown.ts';
import { bounceOffCar, hitOutcome } from './thrownCar.ts';

const DT = 1 / 60;
/** Машина в нуле, смотрит в −z, едет v м/с. */
const box = (v: number): CarBox => ({
  x: 0,
  y: 0,
  z: 0,
  fx: 0,
  fz: -1,
  halfLength: 2.2,
  halfWidth: 0.9,
  roofHeight: 1.5,
  vx: 0,
  vz: -v,
});
const at = (kind: ThrownKind, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0) => {
  const item = throwItem({ kind, from: { x, y, z }, groundY: 0, dirX: 1, dirZ: 0, carryX: 0, carryZ: 0 }, () => 0.5);
  Object.assign(item.vel, { x: vx, y: vy, z: vz });
  return item;
};
/** Предмет пришёл в точку за кадр со своей скоростью. */
const came = (item: ReturnType<typeof at>, dt = DT) => ({
  x: item.pos.x - item.vel.x * dt,
  y: item.pos.y - item.vel.y * dt,
  z: item.pos.z - item.vel.z * dt,
});

for (const kind of ['kettlebell', 'trash'] as const) {
  // Лоб в лоб на 70 м/с: за кадр предмет проходит больше метра.
  const head = at(kind, 0.3, 0.8, -1.6, 0, 0, 35);
  const hit = bounceOffCar(head, came(head), box(35), DT);
  assert(hit !== null && Math.abs(hit.closing - 70) < 1e-6, `${kind}: встречная скорость складывается`);
  assert(head.pos.z < -2.2, `${kind}: предмет остался перед бампером`);
  assert(head.vel.z < 0 && Math.hypot(head.vel.x, head.vel.z) <= 20 + 1e-6, `${kind}: отлетает вперёд, но не пулей`);
  assert(bounceOffCar(head, { ...head.pos }, box(0), DT) === null, `${kind}: после отскока второй раз не бьёт`);
}
// Длинный кадр: предмет за шаг проскочил бы машину насквозь.
const fast = at('kettlebell', 0, 0.8, 4, 0, 0, 40);
assert(bounceOffCar(fast, came(fast, 0.25), box(0), 0.25) !== null, 'удар виден и за длинный кадр');

const side = at('trash', -1.02, 0.8, 0, 5, 0, 0);
const sideHit = bounceOffCar(side, came(side), box(0), DT);
assert(sideHit?.side === -1 && side.vel.x < 0, 'в левый борт: отскок влево');
const roof = at('kettlebell', 0, 1.6, 0, 0, -9, 0);
assert(bounceOffCar(roof, came(roof), box(0), DT) !== null && roof.vel.y > 0, 'о крышу — подскакивает');
const over = at('trash', 0, 2.4, 0, 0, 0, 30);
assert(bounceOffCar(over, came(over), box(20), DT) === null, 'над крышей пролетает');
const thrown = at('trash', 0.4, 1, 0, 30, 0, 0);
assert(bounceOffCar(thrown, { x: 0.4, y: 1, z: 0 }, box(15), DT) === null, 'из своего окна вылетает свободно');

const sedan = { moto: false, roofHeight: 1.5 };
const truck = { moto: false, roofHeight: 2.9 };
const moto = { moto: true, roofHeight: 1.58 };
const force = (kind: ThrownKind, closing: number, target: typeof sedan) => {
  const outcome = hitOutcome(kind, closing, target);
  return outcome.kind === 'startle' ? outcome.strength : outcome.kind;
};
assert(force('kettlebell', 40, sedan) === 'flip', 'гиря в лоб переворачивает легковую');
assert(typeof force('kettlebell', 40, truck) === 'number', 'грузовик от гири не переворачивается');
assert(force('kettlebell', 12, moto) === 'fall', 'гиря сбивает мотоциклиста');
assert(typeof force('trash', 60, moto) === 'number', 'мусор мотоциклиста не роняет');
assert(force('trash', 30, sedan) < force('kettlebell', 20, sedan), 'гиря страшнее мусора');
assert(force('kettlebell', 0.5, sedan) === 'none', 'едва коснулась — ничего');
assert(force('kettlebell', Number.NaN, sedan) === 'none', 'NaN не пугает');

const state = createStartle();
startle(state, 1, 1, 60);
assert(startledSpeed(state, 60) < 20 && hazardLights(state), 'сильный удар: тормоз и аварийка');
let widest = 0;
let jump = 0;
for (let i = 0; i < 200; i++) {
  const was = state.lateral;
  stepStartle(state, DT);
  widest = Math.max(widest, Math.abs(state.lateral));
  jump = Math.max(jump, Math.abs(state.lateral - was));
}
assert(widest > 0.2 && widest < 0.6, `виляет, но в своей полосе: ${widest}`);
assert(jump < 0.06, `виляет плавно: ${jump}`);
assert(state.left === 0 && state.lateral === 0 && startledSpeed(state, 60) === 60, 'успокоился и едет дальше');
startle(state, 0.6, -1, 60);
stepStartle(state, 0.3);
const mid = state.lateral;
startle(state, 1, 1, 60);
assert(state.lateral === mid && state.strength === 1, 'второй удар усиливает испуг, кузов не прыгает');
startle(state, 0.2, 1, 60);
assert(state.strength === 1, 'слабый удар сильного не перебивает');

log('thrownCar ok');
