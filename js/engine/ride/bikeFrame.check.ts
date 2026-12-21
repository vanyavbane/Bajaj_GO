import { assert, assertNear, log } from '../check.ts';
import {
  AXLE_Y,
  BIKE_FRAMES,
  type BikeFamily,
  ENGINE_FRONT_Z,
  FRONT_TIRE_R,
  HEAD_Y,
  MODEL_SCALE,
  REAR_TIRE_R,
  forkZ,
  gripOf,
} from './bikeFrame.ts';
import { TWO_WHEEL_COMMUTER_PROFILE, TWO_WHEEL_CRUISER_PROFILE, TWO_WHEEL_PROFILE } from './chassis.ts';

const profiles = {
  pulsar: TWO_WHEEL_PROFILE,
  boxer: TWO_WHEEL_COMMUTER_PROFILE,
  avenger: TWO_WHEEL_CRUISER_PROFILE,
};

for (const id of Object.keys(BIKE_FRAMES) as BikeFamily[]) {
  const f = BIKE_FRAMES[id];
  assertNear(f.rearZ - f.frontZ, profiles[id].wheelbaseM * MODEL_SCALE, `${id}: база модели — база физики`);
  // У настоящих мотоциклов база — 2–2.5 диаметра колеса.
  const ratio = (f.rearZ - f.frontZ) / (FRONT_TIRE_R + REAR_TIRE_R);
  assert(ratio > 1.95 && ratio < 2.6, `${id}: база к колесу ${ratio.toFixed(2)}`);
  assertNear(forkZ(f, AXLE_Y), f.frontZ, `${id}: вилка кончается на оси`);
  assert(f.frontZ + FRONT_TIRE_R < ENGINE_FRONT_Z - 0.08, `${id}: переднее колесо не задевает двигатель`);
  assert(forkZ(f, HEAD_Y) < -0.5 && forkZ(f, HEAD_Y) > -0.75, `${id}: колонка у переднего края бака`);
  assert(f.hip.z < f.rearZ - 0.3, `${id}: гонщик сидит перед задней осью`);
  // Рука 0.77 м, нога 0.82 м: до руля и подножек достают согнутыми.
  const bars = id === 'boxer' ? 'high' : id === 'avenger' ? 'cruiser' : 'flat';
  const grip = gripOf(f, bars);
  const shoulder = { x: 0.3, y: f.hip.y + 0.52 * Math.cos(f.lean), z: f.hip.z - 0.52 * Math.sin(f.lean) };
  const arm = Math.hypot(grip.x - shoulder.x, grip.y - shoulder.y, grip.z - shoulder.z);
  assert(arm > 0.45 && arm < 0.74, `${id}: до руля ${arm.toFixed(2)} м`);
  const leg = Math.hypot(f.peg.x - 0.13, f.peg.y + 0.16 - f.hip.y, f.peg.z - f.hip.z);
  assert(leg > 0.35 && leg < 0.79, `${id}: до подножки ${leg.toFixed(2)} м`);
}

log('bikeFrame ok');
