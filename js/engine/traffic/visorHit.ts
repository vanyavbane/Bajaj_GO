/** Мусор на визоре: пятно держится и сходит, руль коротко дёргает. Без Three.js и DOM. */
import { smoothstep } from '../math.ts';
import { driverRandom } from './driver.ts';
import { TRASH_VARIANTS } from './thrown.ts';

/** Пятно держится плотно, потом сходит, с. */
export const VISOR_HOLD_S = 1.8;
export const VISOR_FADE_S = 0.6;
/** Сколько после попадания дёргает руль, с. */
const NUDGE_S = 1;

/** Один короткий боковой рывок руля. */
interface SteerJab {
  startS: number;
  durationS: number;
  dir: -1 | 1;
  strength: number;
}

export interface VisorHit {
  /** Секунды от попадания. */
  age: number;
  variant: number;
  /** [0, 1): от него зависит, где легли пятна. */
  splatSeed: number;
  jabs: readonly SteerJab[];
}

/** Попадание: пятно и 2–3 рывка руля в разные стороны. */
export function visorHit(variant: number, rng: () => number = driverRandom): VisorHit {
  const splatSeed = rng();
  const jabCount = rng() < 0.45 ? 2 : 3;
  const first: -1 | 1 = rng() < 0.5 ? -1 : 1;
  const second = first === 1 ? -1 : 1;
  const jab = (
    dir: -1 | 1,
    start: number,
    startVar: number,
    dur: number,
    durVar: number,
    min: number,
    extra: number
  ) => ({
    startS: start + rng() * startVar,
    durationS: dur + rng() * durVar,
    dir,
    strength: min + rng() * extra,
  });
  let jabs: SteerJab[];
  if (jabCount === 2) {
    jabs = [jab(first, 0.02, 0.05, 0.28, 0.08, 0.8, 0.2), jab(second, 0.46, 0.08, 0.28, 0.08, 0.72, 0.24)];
  } else {
    const third = rng() < 0.75 ? first : second;
    jabs = [
      jab(first, 0.02, 0.04, 0.22, 0.06, 0.78, 0.22),
      jab(second, 0.34, 0.06, 0.22, 0.06, 0.74, 0.24),
      jab(third, 0.67, 0.06, 0.2, 0.06, 0.62, 0.24),
    ];
  }
  return { age: 0, variant: variant % TRASH_VARIANTS, splatSeed, jabs };
}

/** Шаг: насколько видно пятно и куда сейчас дёргает руль. `opacity: 0` — визор чист. */
export function stepVisorHit(hit: VisorHit, dt: number): { opacity: number; steer: number } {
  const sample = hit.age + dt * 0.5;
  let steer = 0;
  if (hit.age < NUDGE_S) {
    for (const jab of hit.jabs) {
      const u = (sample - jab.startS) / jab.durationS;
      if (u > 0 && u < 1) steer += jab.dir * jab.strength * Math.sin(Math.PI * u);
    }
  }
  hit.age += dt;
  return { opacity: 1 - smoothstep(VISOR_HOLD_S, VISOR_HOLD_S + VISOR_FADE_S, hit.age), steer };
}
