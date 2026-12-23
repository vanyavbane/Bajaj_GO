import { assert, log } from '../check.ts';
import { foldOf, foldSlope } from './fold.ts';
import { Path } from './path.ts';
import { Highway } from './road.ts';
import { slopeHeight, slopeOf } from './shoulder.ts';

/** Прямая, разворот радиусом 30 м с подъёмом и снова прямая. */
const R = 30;
const TURN_M = Math.PI * R;
const points = [];
for (let s = 0; s <= 400 + TURN_M; s += 2) {
  const y = s * 0.04;
  if (s <= 200) points.push({ x: 0, z: -s, y });
  else if (s <= 200 + TURN_M) {
    const a = (s - 200) / R;
    points.push({ x: R - R * Math.cos(a), z: -200 - R * Math.sin(a), y });
  } else points.push({ x: 2 * R, z: -200 + (s - 200 - TURN_M), y });
}
const path = Path.fromPoints(points);
const road = new Highway('h', { path, stretches: [{ from: 0, biome: 3 }], bridge: null });
const slope = slopeOf(9, 0);

assert(foldOf(road, 20, 1, slope) == null, 'на прямой откос целый');
assert(foldOf(road, 200 + TURN_M / 2, -1, slope) == null, 'снаружи поворота откос целый');

// Внутри разворота ветки идут в 60 м друг от друга: земля каждой — до середины.
const here = 180;
const there = 200 + TURN_M + 20;
const a = foldOf(road, here, 1, slope);
const b = foldOf(road, there, 1, slope);
if (!a || !b) throw new Error('внутри разворота откосы встречаются');
assert(Math.abs(a.reach - R) < 2 && Math.abs(b.reach - R) < 2, 'земля делится пополам');
const seam = road.pose(here).y + a.y - (road.pose(there).y + b.y);
assert(Math.abs(seam) < 0.3, `на середине обе половины на одной высоте: ${seam}`);

const cut = foldSlope(slope, a);
assert(cut[0].lat <= cut[1].lat && cut[1].lat <= cut[2].lat && cut[2].lat === a.reach, 'откос идёт от кромки наружу');
assert(Math.abs(slopeHeight(a.reach, cut) - a.y) < 1e-9, 'у края высота стыка');
assert(foldSlope(slope, null) === slope, 'без складки откос прежний');
log('fold ok');
