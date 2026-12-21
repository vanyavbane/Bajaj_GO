/**
 * Геометрия мотоцикла: где оси, рулевая колонка, руль, подножки и седло.
 *
 * Единственный источник этих чисел. Отсюда их берут модель (рама, вилка,
 * колёса), посадка гонщика, витрина и физика. Система байка: x вправо, y вверх,
 * вперёд — −z, ноль под седоком. Модель крупнее настоящей в MODEL_SCALE раз.
 */

export type BikeFamily = 'pulsar' | 'boxer' | 'avenger';
export type BarsKind = 'flat' | 'high' | 'cruiser';

/** Модель крупнее настоящего мотоцикла: рядом с гонщиком и дорогой так читается лучше. */
export const MODEL_SCALE = 1.1;
export const FRONT_TIRE_R = 0.335;
export const REAR_TIRE_R = 0.345;
/** Высота обеих осей над асфальтом. */
export const AXLE_Y = 0.34;
/** Верх рулевой колонки. */
export const HEAD_Y = 1.05;
/** Носок двигателя: переднее колесо должно проходить перед ним. */
export const ENGINE_FRONT_Z = -0.46;

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface BikeFrame {
  /** База настоящего мотоцикла, м. Её же берёт физика. */
  readonly wheelbaseM: number;
  readonly frontZ: number;
  readonly rearZ: number;
  /** Наклон вилки назад от вертикали, рад. */
  readonly rake: number;
  /** Подножка справа (слева — зеркально). */
  readonly peg: Point;
  /** Таз сидящего гонщика и наклон корпуса вперёд, рад. */
  readonly hip: { readonly y: number; readonly z: number };
  readonly lean: number;
}

function frame(
  wheelbaseM: number,
  rearZ: number,
  rakeDeg: number,
  peg: Point,
  hip: BikeFrame['hip'],
  lean: number
): BikeFrame {
  return Object.freeze({
    wheelbaseM,
    rearZ,
    frontZ: rearZ - wheelbaseM * MODEL_SCALE,
    rake: (rakeDeg * Math.PI) / 180,
    peg,
    hip,
    lean,
  });
}

export const BIKE_FRAMES: Readonly<Record<BikeFamily, BikeFrame>> = Object.freeze({
  pulsar: frame(1.36, 0.5, 26, { x: 0.36, y: 0.36, z: 0.14 }, { y: 1.04, z: 0.1 }, 0.4),
  boxer: frame(1.29, 0.48, 26, { x: 0.36, y: 0.34, z: 0.04 }, { y: 1.04, z: 0.1 }, 0.24),
  avenger: frame(1.49, 0.56, 33, { x: 0.36, y: 0.33, z: -0.42 }, { y: 0.95, z: 0.12 }, 0.02),
});

/** z оси вилки на высоте y: внизу ось колеса, вверху — рулевая колонка. */
export function forkZ(f: BikeFrame, y: number): number {
  return f.frontZ + (y - AXLE_Y) * Math.tan(f.rake);
}

/** Правая рукоятка при прямом руле. Руль стоит на верху колонки. */
export function gripOf(f: BikeFrame, bars: BarsKind): Point {
  const z = barsZ(f);
  if (bars === 'high') return { x: 0.37, y: 1.1, z };
  if (bars === 'cruiser') return { x: 0.5, y: 1.25, z: z + 0.12 };
  return { x: 0.34, y: 1.05, z: z - 0.01 };
}

export function barsZ(f: BikeFrame): number {
  return forkZ(f, HEAD_Y) + 0.04;
}
