/** Проверки интерполяции реплея: wrap углов через ±π и slerp позы регдола. */
import { assert, log } from '../check.ts';
import { angleLerp, type ReplayPose, slerpPoseInto } from './interp.ts';

// 1. Кратчайшая дуга через ±π: переход с 170° на -170° идёт через 180°, а не через 0°.
const a = (170 * Math.PI) / 180;
const b = (-170 * Math.PI) / 180;
const mid = angleLerp(a, b, 0.5);
const cosMid = Math.cos(mid);
assert(cosMid < -0.999, `угол через ±π идёт кратчайшей дугой, получено cos=${cosMid}`);

// 2. slerpPoseInto: позиция интерполируется строго линейно даже при развороте на 180°.
const p0: ReplayPose = { x: 10, y: 2, z: -20, qx: 0, qy: 0, qz: 0, qw: 1 };
const p1: ReplayPose = { x: 30, y: 6, z: -60, qx: 0, qy: Math.SQRT1_2, qz: 0, qw: Math.SQRT1_2 };
const out: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
slerpPoseInto(p0, p1, 0.5, out);
assert(Math.abs(out.x - 20) < 1e-9 && Math.abs(out.y - 4) < 1e-9 && Math.abs(out.z + 40) < 1e-9, 'позиция линейна');
const qLen = Math.hypot(out.qx, out.qy, out.qz, out.qw);
assert(Math.abs(qLen - 1) < 1e-6, 'кватернион остаётся единичным');

// 3. Антиподальные кватернионы (q и -q) дают кратчайший путь без переворота.
const pAnti: ReplayPose = { x: 10, y: 2, z: -20, qx: 0, qy: 0, qz: 0, qw: -1 };
slerpPoseInto(p0, pAnti, 0.5, out);
assert(Math.abs(Math.abs(out.qw) - 1) < 1e-6, 'антиподальные кватернионы не вызывают лишнего оборота');

log('Проверка пройдена: интерполяция углов и поз реплея');
