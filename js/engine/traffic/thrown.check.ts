import { assert, log } from '../check.ts';
/** Проверки брошенных предметов: полёт, отскок, попадание. */
import { THROWN_SPECS, THROWN_TTL_S, type ThrownKind, stepThrown, throwItem, thrownHit } from './thrown.ts';

const toss = (kind: ThrownKind) =>
  throwItem({ kind, from: { x: 0, y: 1.2, z: 0 }, groundY: 0, dirX: 1, dirZ: 0, carryX: 0, carryZ: 0 }, () => 0.5);

/** Высота первого отскока и низшая точка полёта. */
function fly(kind: ThrownKind) {
  const item = toss(kind);
  stepThrown(item, 0.05);
  assert(item.pos.y > 1.2, `${kind}: сначала летит вверх`);
  let lowest = item.pos.y;
  let bounce = 0;
  for (let i = 0; i < 120; i++) {
    const falling = item.vel.y < 0;
    stepThrown(item, 1 / 60);
    if (falling && item.vel.y > 0 && bounce === 0) bounce = item.vel.y;
    lowest = Math.min(lowest, item.pos.y);
  }
  assert(lowest >= THROWN_SPECS[kind].radius - 1e-6, `${kind}: не проваливается под асфальт`);
  assert(stepThrown(item, THROWN_TTL_S) === false, `${kind}: со временем исчезает`);
  return bounce;
}
const kettlebellBounce = fly('kettlebell');
assert(kettlebellBounce > 0 && fly('trash') > kettlebellBounce, 'мусор отскакивает выше гири');

const bike = { distM: 0.3, height: 0, speed: 60, playerHalfW: 0.45, cooldown: 0 };
const lying = (kind: ThrownKind) => {
  const item = toss(kind);
  item.pos.y = THROWN_SPECS[kind].radius;
  return item;
};
const kettlebell = lying('kettlebell');
assert(thrownHit(kettlebell, bike) === 'crash', 'гиря валит с байка');
assert(thrownHit(kettlebell, { ...bike, height: 0.85 }) === null, 'гирю можно перепрыгнуть');
assert(thrownHit(kettlebell, { ...bike, speed: 22 }) === null, 'на малом ходу гиря не валит');
assert(thrownHit(kettlebell, { ...bike, cooldown: 0.2 }) === null, 'после аварии байк неуязвим');
assert(thrownHit(kettlebell, { ...bike, distM: 5 }) === null, 'мимо — не попала');
kettlebell.pos.y = 3;
assert(thrownHit(kettlebell, bike) === null, 'гиря пролетает над головой');

const trash = lying('trash');
assert(thrownHit(trash, bike) === 'graze', 'мусор только залепляет визор');
assert(thrownHit(trash, { ...bike, height: 0.65 }) === null, 'мусор можно перепрыгнуть');
trash.spent = true;
assert(thrownHit(trash, bike) === null, 'один мусор попадает один раз');

log('thrown ok');
