/* =========================================================================
 * СЛУЧАЙНОСТЬ: ОДНО МЕСТО НА ВСЮ ИГРУ
 * -------------------------------------------------------------------------
 * `Math.random` разрешён только здесь (это проверяет scripts/check-design.mjs).
 * На каждом вызове видно намерение:
 *
 *   runRandom()   — всё, что влияет на заезд: трафик, остановки, заказы,
 *                   ремонт дороги, пешеходы, расписание дождя, скорая.
 *                   Идёт от зерна заезда: тот же seed — тот же заезд, поэтому
 *                   баг можно повторить (`?seed=…`, `__bajaj.runSeed()`).
 *   makeRandom(s) — облик мира от координаты (лес, горы, насыпь): один и тот
 *                   же участок дороги выглядит одинаково при каждом проезде.
 *   fxRandom()    — чисто визуальное и звук: частицы, дым, облака, капли,
 *                   шум текстур. На игру не влияет, повторять не нужно.
 * ========================================================================= */

/** Генератор mulberry32 от 32-битного зерна: быстрый, равномерный, детерминированный. */
export function makeRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Новое случайное 32-битное зерно (для заезда без заданного seed). */
export function freshSeed(): number {
  return Math.floor(Math.random() * 4294967296) >>> 0;
}

let runSeed = freshSeed();
let runRng = makeRandom(runSeed);
/** Потоки подсистем: у каждой своё зерно из зерна заезда (см. runStream). */
const streams = new Map<string, () => number>();

/** 32-битный хеш строки (FNV-1a) — зерно потока по имени. */
function hashName(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Задаёт зерно заезда; дальше runRandom() и все потоки повторяют ту же последовательность. */
export function seedRun(seed: number): void {
  runSeed = seed >>> 0;
  runRng = makeRandom(runSeed);
  streams.clear();
}

/**
 * Поток случайности подсистемы заезда («traffic», «stops», «repair»…). У
 * каждого потока своё зерно из зерна заезда, поэтому лишний бросок в одной
 * подсистеме (повтор подбора места, другой порядок) не сдвигает остальные.
 */
export function runStream(name: string): () => number {
  return () => {
    let rng = streams.get(name);
    if (!rng) {
      rng = makeRandom((runSeed ^ hashName(name)) >>> 0);
      streams.set(name, rng);
    }
    return rng();
  };
}

/** Зерно текущего заезда — чтобы повторить его. */
export function currentRunSeed(): number {
  return runSeed;
}

/** Случайное число [0, 1) для всего, что влияет на заезд. */
export function runRandom(): number {
  return runRng();
}

/** Случайное число [0, 1) для визуального и звука: на игру не влияет. */
export function fxRandom(): number {
  return Math.random();
}
