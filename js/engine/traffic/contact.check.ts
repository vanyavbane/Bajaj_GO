import { assert } from '../check.ts';
import { classifyCarContact } from './contact.ts';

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
