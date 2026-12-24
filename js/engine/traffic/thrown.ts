/** Предмет, брошенный водителем: полёт, отскоки и попадание в байк. Без Three.js и DOM. */
import { type DriverAction, driverRandom } from './driver.ts';

export type ThrownKind = Exclude<DriverAction, 'none' | 'door'>;

/** Сколько видов мусора: у каждого своя модель и пятно на визоре. */
export const TRASH_VARIANTS = 3;

/** Время жизни предмета, с. */
export const THROWN_TTL_S = 5;
const GRAVITY = -18;

interface ThrownSpec {
  radius: number;
  /** Упругость отскока: гиря глухо падает, мусор скачет. */
  restitution: number;
  /** Скорость броска вперёд и вверх, м/с: от и сколько добавит случай. */
  throwSpeed: readonly [number, number];
  upSpeed: readonly [number, number];
  spin: number;
  airDrag: number;
  rollDrag: number;
  bounceKeep: number;
  /** Прыжок выше этого перелетает предмет, м. */
  clearHeight: number;
  /** Предмет выше этого над дорогой пролетает над байком, м. */
  overhead: number;
}

export const THROWN_SPECS: Readonly<Record<ThrownKind, ThrownSpec>> = {
  kettlebell: {
    radius: 0.24,
    restitution: 0.22,
    throwSpeed: [5, 1.6],
    upSpeed: [3.6, 1],
    spin: 6.5,
    airDrag: 0.25,
    rollDrag: 3.2,
    bounceKeep: 0.62,
    clearHeight: 0.75,
    overhead: 2.1,
  },
  trash: {
    radius: 0.18,
    restitution: 0.58,
    throwSpeed: [4.2, 2.2],
    upSpeed: [3.2, 1.4],
    spin: 14,
    airDrag: 0.9,
    rollDrag: 2.2,
    bounceKeep: 0.78,
    clearHeight: 0.6,
    overhead: 1.8,
  },
};

/** Гиря валит с байка только на ходу, км/ч. */
const KETTLEBELL_MIN_KMH = 22;

interface Triple {
  x: number;
  y: number;
  z: number;
}

export interface Thrown {
  kind: ThrownKind;
  pos: Triple;
  vel: Triple;
  rot: Triple;
  spin: Triple;
  groundY: number;
  ttl: number;
  /** Предмет уже попал в байк: второй раз не считается. */
  spent: boolean;
}

export interface ThrowInit {
  kind: ThrownKind;
  from: Readonly<Triple>;
  groundY: number;
  /** Направление броска в плоскости дороги, любой длины. */
  dirX: number;
  dirZ: number;
  /** Скорость, доставшаяся от машины, м/с. */
  carryX: number;
  carryZ: number;
  /** Готовая скорость прицельного броска (leadThrow) вместо направления и случая. */
  aimed?: Readonly<Triple> | null;
}

/** Сильнее этого рукой из окна не бросить, м/с: сверх скорости самой машины. */
const ARM_MS = 13;
/** За сколько предмет долетает до соседней машины, с: от и до. */
const LEAD_FROM_S = 0.35;
const LEAD_TO_S = 1.2;

interface Moving extends Triple {
  vx: number;
  vz: number;
}

/**
 * Бросок с упреждением: скорость, с которой предмет встретит едущую цель.
 * `thrower` — скорость бросающей машины: предмет вылетает вместе с ней. Null — не добросить.
 */
export function leadThrow(
  kind: ThrownKind,
  from: Readonly<Triple>,
  thrower: { vx: number; vz: number },
  target: Readonly<Moving>
): Triple | null {
  const { airDrag } = THROWN_SPECS[kind];
  for (let t = LEAD_FROM_S; t <= LEAD_TO_S; t += 0.05) {
    // Воздух тормозит предмет в полёте: бросать надо чуть сильнее.
    const push = airDrag / (1 - Math.exp(-airDrag * t));
    const x = (target.x + target.vx * t - from.x) * push;
    const z = (target.z + target.vz * t - from.z) * push;
    const y = (target.y - from.y) / t - (GRAVITY * t) / 2;
    if (Math.hypot(x - thrower.vx, y, z - thrower.vz) <= ARM_MS) return { x, y, z };
  }
  return null;
}

export function throwItem(init: ThrowInit, rng: () => number = driverRandom): Thrown {
  const spec = THROWN_SPECS[init.kind];
  const len = Math.hypot(init.dirX, init.dirZ) || 1;
  const speed = spec.throwSpeed[0] + rng() * spec.throwSpeed[1];
  const up = spec.upSpeed[0] + rng() * spec.upSpeed[1];
  const triple = (next: () => number): Triple => ({ x: next(), y: next(), z: next() });
  return {
    kind: init.kind,
    pos: { x: init.from.x, y: init.from.y, z: init.from.z },
    vel: init.aimed
      ? { ...init.aimed }
      : {
          x: (init.dirX / len) * speed + init.carryX,
          y: up,
          z: (init.dirZ / len) * speed + init.carryZ,
        },
    rot: triple(() => rng() * Math.PI * 2),
    spin: triple(() => (rng() - 0.5) * spec.spin),
    groundY: init.groundY,
    ttl: THROWN_TTL_S,
    spent: false,
  };
}

function scale(v: Triple, k: number): void {
  v.x *= k;
  v.y *= k;
  v.z *= k;
}

/** Шаг полёта. False — предмет пора убрать. */
export function stepThrown(item: Thrown, dt: number): boolean {
  item.ttl -= dt;
  if (item.ttl <= 0) return false;
  const spec = THROWN_SPECS[item.kind];
  const { pos, vel, rot, spin } = item;

  vel.y += GRAVITY * dt;
  const air = Math.exp(-spec.airDrag * dt);
  vel.x *= air;
  vel.z *= air;
  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
  pos.z += vel.z * dt;
  rot.x += spin.x * dt;
  rot.y += spin.y * dt;
  rot.z += spin.z * dt;

  const floor = item.groundY + spec.radius;
  if (pos.y >= floor) return true;
  pos.y = floor;
  const bounces = vel.y < -0.35;
  vel.y = bounces ? -vel.y * spec.restitution : 0;
  const keep = bounces ? spec.bounceKeep : Math.exp(-spec.rollDrag * dt);
  vel.x *= keep;
  vel.z *= keep;
  scale(spin, bounces ? 0.75 : keep);
  return true;
}

export interface ThrownContact {
  /** Ближе всего за кадр предмет был на столько метров от байка (SweptGap). */
  distM: number;
  height: number;
  speed: number;
  playerHalfW: number;
  cooldown: number;
}

/** Попадание в байк: гиря валит, мусор залепляет визор. */
export function thrownHit(item: Readonly<Thrown>, bike: ThrownContact): 'crash' | 'graze' | null {
  const spec = THROWN_SPECS[item.kind];
  if (item.spent || bike.distM > bike.playerHalfW + spec.radius + 0.35) return null;
  if (bike.height >= spec.clearHeight || item.pos.y - item.groundY > spec.overhead) return null;
  if (item.kind === 'trash') return 'graze';
  return bike.speed > KETTLEBELL_MIN_KMH && bike.cooldown <= 0 ? 'crash' : null;
}
