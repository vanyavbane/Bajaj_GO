import { assert } from '../check.ts';
/** Окно вдоль дороги: объект переставляется только при смене точки или позы. */
import { placeIfMoved } from './stream.ts';

const placed: number[] = [];
const place = (at: number) => {
  placed.push(at);
};

let key: number | string | undefined;
key = placeIfMoved(key, 120, place);
assert(key === 120 && placed.length === 1, 'первый вызов ставит объект');
key = placeIfMoved(key, 120, place);
assert(placed.length === 1, 'та же точка — не переставляет');
key = placeIfMoved(key, 180, place);
assert(key === 180 && placed.at(-1) === 180, 'новая точка — переставляет');

let posed: number | string | undefined = placeIfMoved(undefined, 50, place, 'left');
const before = placed.length;
posed = placeIfMoved(posed, 50, place, 'left');
assert(placed.length === before, 'та же точка и поза — не переставляет');
posed = placeIfMoved(posed, 50, place, 'right');
assert(posed === '50|right' && placed.length === before + 1, 'смена позы при той же точке — переставляет');
assert(placeIfMoved(50, 50, place, null) === 50, 'pose null ведёт себя как без позы');
