/** Брошенный предмет бьёт по чужой машине: отскок от кузова и что от этого станет с машиной. Без Three.js и DOM. */
import { clamp } from '../math.ts';
import type { CarBox } from '../ride/ragdoll.ts';
import { THROWN_SPECS, type Thrown, type ThrownKind } from './thrown.ts';

/** Быстрее этого предмет от машины не отлетает, м/с: иначе гиря от лобового улетала бы пулей в игрока. */
const MAX_KICK_MS = 20;
/** Слабее этого водитель удара не замечает, м/с. */
const FELT_MS = 2;
/** Гиря в лоб сильнее этого — водитель не удержал машину, м/с. */
const FLIP_MS = 26;
/** Гиря сильнее этого сбивает мотоциклиста, м/с. */
const FALL_MS = 5;
/** Выше этого — фургон, грузовик или автобус: тяжёлую машину гиря не переворачивает, м. */
const HEAVY_ROOF_M = 2.3;
/** На столько предмет ставят от кузова после отскока, м. */
const SKIN_M = 0.02;

interface Spot {
  x: number;
  y: number;
  z: number;
}

/** Предмет в кадре машины: вдоль, поперёк (вправо) и над дорогой. */
type Local = [along: number, side: number, up: number];

function toLocal(at: Readonly<Spot>, car: CarBox, back: number): Local {
  const dx = at.x - (car.x - car.vx * back);
  const dz = at.z - (car.z - car.vz * back);
  return [dx * car.fx + dz * car.fz, dz * car.fx - dx * car.fz, at.y - car.y];
}

/** Где путь a → b входит в коробку. Null — мимо или начинается внутри: так предмет вылетает из окна бросившего. */
function enter(a: Local, b: Local, min: Local, max: Local): { t: number; axis: number; sign: 1 | -1 } | null {
  let t = -1;
  let axis = -1;
  let sign: 1 | -1 = 1;
  let out = 1;
  for (let i = 0; i < 3; i++) {
    const from = a[i]!;
    const step = b[i]! - from;
    const lo = min[i]!;
    const hi = max[i]!;
    if (Math.abs(step) < 1e-9) {
      if (from <= lo || from >= hi) return null;
      continue;
    }
    const near = ((step > 0 ? lo : hi) - from) / step;
    if (near > t) {
      t = near;
      axis = i;
      sign = step > 0 ? -1 : 1;
    }
    out = Math.min(out, ((step > 0 ? hi : lo) - from) / step);
  }
  return axis < 0 || t < 0 || t > out ? null : { t, axis, sign };
}

export interface CarHit {
  /** Скорость сближения поперёк кузова, м/с. */
  closing: number;
  /** Предмет ударил справа (1) или слева (−1) от оси машины. */
  side: 1 | -1;
}

/**
 * Удар предмета о машину за кадр: `from` — где предмет был до шага, `car` — где машина сейчас.
 * Считается весь путь за кадр, иначе на встречных скоростях предмет проскакивает кузов.
 * Меняет скорость, вращение и место предмета.
 */
export function bounceOffCar(item: Thrown, from: Readonly<Spot>, car: CarBox, dt: number): CarHit | null {
  const { radius, restitution } = THROWN_SPECS[item.kind];
  const { pos, vel, spin } = item;
  const a = toLocal(from, car, dt);
  const b = toLocal(pos, car, 0);
  const max: Local = [car.halfLength + radius, car.halfWidth + radius, car.roofHeight + radius];
  const hit = enter(a, b, [-max[0], -max[1], -0.5], max);
  if (!hit) return null;

  // Скорость относительно машины в её кадре.
  const rx = vel.x - car.vx;
  const rz = vel.z - car.vz;
  const rel: Local = [rx * car.fx + rz * car.fz, rz * car.fx - rx * car.fz, vel.y];
  const closing = -rel[hit.axis]! * hit.sign;
  if (closing <= 0) return null;
  for (let i = 0; i < 3; i++) rel[i] = i === hit.axis ? closing * restitution * hit.sign : rel[i]! * 0.8;
  // Удар в борт или бампер ещё и подбрасывает.
  if (hit.axis !== 2) rel[2] += Math.min(5, closing * 0.2);

  vel.x = car.vx + rel[0] * car.fx - rel[1] * car.fz;
  vel.y = rel[2];
  vel.z = car.vz + rel[0] * car.fz + rel[1] * car.fx;
  const kick = Math.hypot(vel.x, vel.z);
  if (kick > MAX_KICK_MS) {
    vel.x *= MAX_KICK_MS / kick;
    vel.z *= MAX_KICK_MS / kick;
  }
  const twist = Math.min(8, closing * 0.4);
  spin.x += vel.z >= 0 ? twist : -twist;
  spin.z += vel.x >= 0 ? -twist : twist;

  const at = a.map((v, i) => v + (b[i]! - v) * hit.t) as Local;
  at[hit.axis] = hit.sign * (max[hit.axis]! + SKIN_M);
  pos.x = car.x + at[0] * car.fx - at[1] * car.fz;
  pos.y = car.y + at[2];
  pos.z = car.z + at[0] * car.fz + at[1] * car.fx;
  return { closing, side: at[1] < 0 ? -1 : 1 };
}

/** Что стало с машиной: водитель дёрнулся, мотоциклист упал, машина перевернулась. */
export type HitOutcome = { kind: 'none' | 'fall' | 'flip' } | { kind: 'startle'; strength: number };

export function hitOutcome(
  kind: ThrownKind,
  closing: number,
  target: { moto: boolean; roofHeight: number }
): HitOutcome {
  if (!(closing >= FELT_MS)) return { kind: 'none' };
  const heavy = target.roofHeight >= HEAVY_ROOF_M;
  if (kind === 'kettlebell') {
    if (target.moto && closing >= FALL_MS) return { kind: 'fall' };
    if (!target.moto && !heavy && closing >= FLIP_MS) return { kind: 'flip' };
    return { kind: 'startle', strength: clamp(0.45 + closing / 40, 0, 1) * (heavy ? 0.6 : 1) };
  }
  // Мусор лёгкий: машине всё равно, пугается водитель.
  const scare = clamp(0.15 + closing / 70, 0, 0.5);
  return { kind: 'startle', strength: target.moto ? scare * 1.5 : heavy ? scare * 0.5 : scare };
}
