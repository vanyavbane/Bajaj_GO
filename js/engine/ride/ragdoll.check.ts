import { assert } from '../check.ts';
import {
  type BodySpec,
  type CarBox,
  type GroundContact,
  type RagdollBody,
  bodyAxis,
  bodyClearance,
  createBody,
  stepBody,
} from './ragdoll.ts';

const RIDER: BodySpec = {
  half: { x: 0.28, y: 0.85, z: 0.2 },
  radius: 0.35,
  restitution: 0.4,
  friction: 0.6,
  restAxis: 'z',
};
const BIKE: BodySpec = {
  half: { x: 0.3, y: 0.55, z: 1 },
  radius: 0.6,
  restitution: 0.3,
  friction: 0.45,
  restAxis: 'x',
};
const DT = 1 / 60;
const flat = (soft = 0, slopeZ = 0): GroundContact => ({ y: 0, slopeX: 0, slopeZ, soft });
const upright = { x: 0, y: 0, z: 0, w: 1 };
const still = { x: 0, y: 0, z: 0 };
const thrown = (spec: BodySpec, speed: number, y = 1.2) =>
  createBody(spec, { x: 0, y, z: 0 }, { x: 0, y: 3, z: -speed }, { x: -2, y: 0.5, z: 0 }, upright);

function run(body: RagdollBody, seconds: number, soft = 0, cars: CarBox[] = [], slope = 0): number {
  let bounces = 0;
  for (let t = 0; t < seconds; t += DT) {
    stepBody(body, DT, { ...flat(soft, slope), y: body.pos.z * slope }, cars);
    if (body.impact > 1.3) bounces++;
  }
  return bounces;
}

for (const [name, spec] of [
  ['гонщик', RIDER],
  ['байк', BIKE],
] as const) {
  const body = thrown(spec, 35);
  const bounces = run(body, 12);
  assert(bounces >= 2, `${name}: отскакивает от дороги, было ${bounces}`);
  assert(body.pos.z < -15 && body.pos.z > -160, `${name}: улетел вперёд и остановился: ${body.pos.z}`);
  assert(Math.hypot(body.vel.x, body.vel.y, body.vel.z) < 0.4, `${name}: трение остановило`);
  assert(Math.abs(bodyAxis(body.quat, spec.restAxis).y) > 0.95, `${name}: улёгся плашмя`);
  assert(Math.abs(body.pos.y - bodyClearance(body)) < 0.05, `${name}: лежит на дороге, не висит`);
}

const asphalt = thrown(RIDER, 30);
const dirt = thrown(RIDER, 30);
run(asphalt, 10);
run(dirt, 10, 1);
assert(dirt.pos.z > asphalt.pos.z + 5, `грунт останавливает раньше: ${dirt.pos.z} и ${asphalt.pos.z}`);

const level = thrown(RIDER, 20);
const downhill = thrown(RIDER, 20);
run(level, 10);
run(downhill, 10, 0, [], 0.25);
assert(downhill.pos.z < level.pos.z - 3, `под горку катится дальше: ${downhill.pos.z} и ${level.pos.z}`);

const car = (z: number, speed: number, roofHeight = 1.5): CarBox => ({
  x: 0,
  y: 0,
  z,
  fx: 0,
  fz: -1,
  halfLength: 2.2,
  halfWidth: 0.95,
  roofHeight,
  vx: 0,
  vz: -speed,
});

// На крыше: машина увозит тело с собой, а после резкой остановки оно слетает вперёд.
const passenger = createBody(RIDER, { x: 0, y: 2.6, z: 0 }, { x: 0, y: 0, z: -20 }, still, {
  x: Math.SQRT1_2,
  y: 0,
  z: 0,
  w: Math.SQRT1_2,
});
const cab = car(0, 20);
run(passenger, 3, 0, [cab]);
assert(passenger.roofOf === 0, 'тело лежит на крыше');
assert(Math.abs(passenger.pos.z - cab.z) < 1.5, `едет вместе с машиной: ${passenger.pos.z - cab.z}`);
cab.vz = 0;
run(passenger, 4, 0, [cab]);
assert(passenger.roofOf === -1 && passenger.pos.y < 1, `слетел при остановке, высота ${passenger.pos.y}`);

// Фура — стена: сквозь неё не пролететь. Через легковую гонщика перебрасывает.
const intoTruck = thrown(RIDER, 30);
const truck = car(-8, 0, 3.4);
run(intoTruck, 4, 0, [truck]);
assert(intoTruck.pos.z > truck.z + truck.halfLength, `отскочил от фуры: ${intoTruck.pos.z}`);
const overSedan = thrown(RIDER, 30);
const sedan = car(-4, 0);
run(overSedan, 6, 0, [sedan]);
assert(overSedan.pos.z < sedan.z - sedan.halfLength, `перелетел легковую: ${overSedan.pos.z}`);

const struck = createBody(BIKE, { x: 0, y: 0.5, z: 0 }, still, still, upright);
run(struck, 1.5, 0, [car(8, 25)]);
assert(struck.pos.z < -5, `машина толкает лежащий байк вперёд: ${struck.pos.z}`);
