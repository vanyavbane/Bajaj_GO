/**
 * Тело после аварии: гонщик или байк как один твёрдый брусок.
 * Полёт, отскоки от дороги, трение, кувырок, удары о машины и езда на крыше.
 * Без Three.js и DOM: землю и машины передаёт js/crash/.
 */
import { clamp } from '../math.ts';

/** Тяготение в масштабе игры: метры мира пробегаются в 1.45 раза быстрее спидометра. */
const RAGDOLL_GRAVITY = 14;
/** Длиннее этого шаг делится: быстрое тело не должно пролетать машину насквозь. */
const MAX_STEP_S = 0.012;
/** Удар слабее этого не отскакивает, м/с. */
const BOUNCE_MIN = 1.3;
const MAX_SPIN = 14;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat extends Vec3 {
  w: number;
}

export interface BodySpec {
  /** Полуразмеры бруска вдоль своих осей, м. */
  half: Vec3;
  /** Радиус для ударов о машины в плане, м. */
  radius: number;
  restitution: number;
  friction: number;
  /** Своя ось, которая смотрит вверх, когда тело улеглось: человек лежит на спине, байк на боку. */
  restAxis: 'x' | 'y' | 'z';
}

export interface RagdollBody {
  spec: BodySpec;
  pos: Vec3;
  vel: Vec3;
  /** Угловая скорость в мире, рад/с. */
  spin: Vec3;
  quat: Quat;
  /** Номер машины, на крыше которой лежит тело, иначе −1. */
  roofOf: number;
  /** Номер машины, которая ударила бортом за последний stepBody, иначе −1. */
  hitBy: number;
  grounded: boolean;
  /** Самый сильный удар за последний stepBody, м/с. */
  impact: number;
}

/** Земля под телом. `slope` — подъём на метр вдоль осей мира, `soft` — 0 асфальт, 1 грунт. */
export interface GroundContact {
  y: number;
  slopeX: number;
  slopeZ: number;
  soft: number;
}

/** Машина рядом: центр, направление вперёд, полуразмеры, крыша и скорость. */
export interface CarBox {
  x: number;
  y: number;
  z: number;
  fx: number;
  fz: number;
  halfLength: number;
  halfWidth: number;
  roofHeight: number;
  vx: number;
  vz: number;
}

export function createBody(spec: BodySpec, pos: Vec3, vel: Vec3, spin: Vec3, quat: Quat): RagdollBody {
  return {
    spec,
    pos: { ...pos },
    vel: { ...vel },
    spin: { ...spin },
    quat: { ...quat },
    roofOf: -1,
    hitBy: -1,
    grounded: false,
    impact: 0,
  };
}

/** Направление своей оси тела в мире. */
export function bodyAxis(q: Quat, axis: 'x' | 'y' | 'z'): Vec3 {
  const { x, y, z, w } = q;
  if (axis === 'x') return { x: 1 - 2 * (y * y + z * z), y: 2 * (x * y + w * z), z: 2 * (x * z - w * y) };
  if (axis === 'y') return { x: 2 * (x * y - w * z), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + w * x) };
  return { x: 2 * (x * z + w * y), y: 2 * (y * z - w * x), z: 1 - 2 * (x * x + y * y) };
}

/** От центра тела до его нижней точки при текущем повороте. */
export function bodyClearance(body: RagdollBody): number {
  const { half } = body.spec;
  return (
    half.x * Math.abs(bodyAxis(body.quat, 'x').y) +
    half.y * Math.abs(bodyAxis(body.quat, 'y').y) +
    half.z * Math.abs(bodyAxis(body.quat, 'z').y)
  );
}

function rotate(body: RagdollBody, dt: number): void {
  const { spin, quat: q } = body;
  const size = Math.hypot(spin.x, spin.y, spin.z);
  if (size > MAX_SPIN) {
    spin.x *= MAX_SPIN / size;
    spin.y *= MAX_SPIN / size;
    spin.z *= MAX_SPIN / size;
  }
  const h = dt / 2;
  const nx = q.x + h * (spin.x * q.w + spin.y * q.z - spin.z * q.y);
  const ny = q.y + h * (spin.y * q.w + spin.z * q.x - spin.x * q.z);
  const nz = q.z + h * (spin.z * q.w + spin.x * q.y - spin.y * q.x);
  const nw = q.w - h * (spin.x * q.x + spin.y * q.y + spin.z * q.z);
  const n = Math.hypot(nx, ny, nz, nw) || 1;
  q.x = nx / n;
  q.y = ny / n;
  q.z = nz / n;
  q.w = nw / n;
}

/** Касание плоскости (дорога или крыша), которая сама едет со скоростью vx, vz. */
function touchFloor(body: RagdollBody, floorY: number, vx: number, vz: number, soft: number, dt: number): void {
  const { spec, vel, spin } = body;
  body.pos.y = floorY + bodyClearance(body);
  const hit = Math.max(0, -vel.y);
  body.impact = Math.max(body.impact, hit);
  vel.y = hit > BOUNCE_MIN ? hit * spec.restitution * (1 - 0.6 * soft) : Math.max(0, vel.y);

  // Сухое трение: доля прижимающего импульса, но не больше, чем нужно до остановки.
  const grip = spec.friction * (1 + 0.7 * soft) * (RAGDOLL_GRAVITY * dt + hit * (1 + spec.restitution));
  const rx = vel.x - vx;
  const rz = vel.z - vz;
  const slide = Math.hypot(rx, rz);
  const keep = slide > grip ? 1 - grip / slide : 0;
  vel.x = vx + rx * keep;
  vel.z = vz + rz * keep;

  // Низ тормозит, верх летит дальше: тело закручивает в кувырок по ходу.
  const roll = 1 / Math.max(0.35, bodyClearance(body));
  const blend = clamp(dt * 5 + hit * 0.06, 0, 0.8);
  spin.x += (rz * keep * roll * 0.55 - spin.x) * blend;
  spin.z += (-rx * keep * roll * 0.55 - spin.z) * blend;
  spin.y *= 1 - clamp(dt * 3, 0, 1);

  // Чем медленнее, тем сильнее тело укладывается плашмя.
  const calm = clamp(1 - (slide * keep) / 7, 0, 1);
  const a = bodyAxis(body.quat, spec.restAxis);
  const up = a.y < 0 ? -1 : 1;
  spin.x += -a.z * up * calm * 70 * dt;
  spin.z += a.x * up * calm * 70 * dt;
  const damp = 1 - clamp(calm * 9 * dt, 0, 1);
  spin.x *= damp;
  spin.y *= damp;
  spin.z *= damp;
}

/** Отбойник, стена или борт машины: нормаль (nx, nz) смотрит на тело, depth — насколько оно зашло. */
export function hitWall(body: RagdollBody, nx: number, nz: number, depth: number, wallVx = 0, wallVz = 0): void {
  const { vel, spin, pos } = body;
  pos.x += nx * depth;
  pos.z += nz * depth;
  const into = (vel.x - wallVx) * nx + (vel.z - wallVz) * nz;
  if (into >= 0) return;
  const push = -into * (1 + body.spec.restitution);
  vel.x += nx * push;
  vel.z += nz * push;
  vel.y += Math.min(6, -into * 0.22);
  spin.x += nz * -into * 0.35;
  spin.z += -nx * -into * 0.35;
  spin.y += (nx * vel.z - nz * vel.x) * 0.12;
  body.impact = Math.max(body.impact, -into);
}

function meetCar(body: RagdollBody, car: CarBox, index: number, dt: number): void {
  const { pos, vel, spec } = body;
  const dx = pos.x - car.x;
  const dz = pos.z - car.z;
  const along = dx * car.fx + dz * car.fz;
  const side = dx * -car.fz + dz * car.fx;
  const overL = car.halfLength + spec.radius - Math.abs(along);
  const overW = car.halfWidth + spec.radius - Math.abs(side);
  if (overL <= 0 || overW <= 0) return;

  const clearance = bodyClearance(body);
  const roof = car.y + car.roofHeight;
  const bottom = pos.y - clearance;
  if (bottom > roof + 0.02) return;

  const aboveRoof = Math.abs(along) < car.halfLength && Math.abs(side) < car.halfWidth;
  if (bottom > roof - 0.35) {
    // Уже взлетает с крыши, или с краю, где опоры нет: тело сползает вниз само.
    if (vel.y > 0.5 || !aboveRoof) return;
    touchFloor(body, roof, car.vx, car.vz, 0, dt);
    body.roofOf = index;
    return;
  }
  // Гонщика, который выше капота, подбрасывает через машину. Фура и байк — это стена.
  if (pos.y > car.y + car.roofHeight * 0.5 && car.roofHeight < 2.3 && spec.restAxis === 'z') {
    const lift = Math.sqrt(2 * RAGDOLL_GRAVITY * (roof - bottom + 0.35));
    if (vel.y < lift) {
      body.impact = Math.max(body.impact, lift - vel.y);
      vel.y = lift;
    }
    return;
  }
  body.hitBy = index;
  if (overL < overW) {
    const s = along < 0 ? -1 : 1;
    hitWall(body, car.fx * s, car.fz * s, overL, car.vx, car.vz);
  } else {
    const s = side < 0 ? -1 : 1;
    hitWall(body, -car.fz * s, car.fx * s, overW, car.vx, car.vz);
  }
}

/** Шаг тела: полёт, затем машины, затем дорога. Меняет `body`. */
export function stepBody(body: RagdollBody, dt: number, ground: GroundContact, cars: readonly CarBox[]): void {
  body.impact = 0;
  body.hitBy = -1;
  const steps = Math.max(1, Math.ceil(dt / MAX_STEP_S));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const { pos, vel } = body;
    const fromX = pos.x;
    const fromZ = pos.z;
    vel.y -= RAGDOLL_GRAVITY * h;
    pos.x += vel.x * h;
    pos.y += vel.y * h;
    pos.z += vel.z * h;
    rotate(body, h);
    body.roofOf = -1;
    for (let k = 0; k < cars.length; k++) meetCar(body, cars[k], k, h);
    ground.y += (pos.x - fromX) * ground.slopeX + (pos.z - fromZ) * ground.slopeZ;
    body.grounded = pos.y - bodyClearance(body) <= ground.y;
    if (body.grounded) {
      vel.x -= RAGDOLL_GRAVITY * ground.slopeX * h;
      vel.z -= RAGDOLL_GRAVITY * ground.slopeZ * h;
      touchFloor(body, ground.y, 0, 0, ground.soft, h);
    }
    // Машины едут, пока тело летит.
    for (const car of cars) {
      car.x += car.vx * h;
      car.z += car.vz * h;
    }
  }
}
