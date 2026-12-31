/* =========================================================================
 * ЗАМЕР: ЧТО ТОРМОЗИТ НА ЭТОМ УСТРОЙСТВЕ
 * -------------------------------------------------------------------------
 * Байк сам едет за меню: заезда нет, баланс и пробег не меняются, регулятор
 * нагрузки стоит. Сначала обычные кадры: то, что видит игрок. Потом части
 * картинки по одной выключаются и включаются каждую дюжину кадров, а кадр
 * дожидается готовой картинки и не упирается в частоту экрана. Сравниваются
 * соседние дюжины: дорога в них одна и та же.
 *
 * Отключения выбраны так, чтобы не собирать новые шейдеры: иначе мерили бы
 * их сборку.
 * ========================================================================= */
import {
  average,
  type BaseResult,
  type BenchResult,
  type Gain,
  type PartId,
  pairedGain,
  steadyAverage,
  summarize,
} from '../engine/graphics/perfReport.js';
import { applyGraphics } from '../graphics.js';
import { postFx } from '../postfx/index.js';
import { sunLight } from '../environment/sky.js';
import { G } from '../state.js';

/** Замеры одного кадра, мс. */
export interface FrameSample {
  interval: number;
  cpu: number;
  calls: number;
}

const SETTLE_MS = 900;
const FREE_MS = 5000;
const FULL_MS = 1500;
const PART_MS = 6000;
/** Кадров в отрезке с частью или без неё; первые не в счёт: в них переключение и старая очередь. */
const BLOCK = 12;
const BLOCK_SKIP = 4;
/** Скорость для эффектов: размытие включается от неё. */
const BENCH_SPEED = 80;

interface Part {
  id: PartId;
  label: string;
  /** Есть ли часть в кадре: выключенное в настройках мерить незачем. */
  present: () => boolean;
  /** Отключает часть и возвращает, как вернуть её назад. */
  off: () => () => void;
}

function setPixels(ratio: number): void {
  G.renderer.setPixelRatio(ratio);
  postFx.applySize();
}

export const PARTS: readonly Part[] = [
  {
    id: 'pixels',
    label: 'Половина разрешения',
    present: () => true,
    off: () => {
      const ratio = G.renderer.getPixelRatio();
      setPixels(ratio / 2);
      return () => setPixels(ratio);
    },
  },
  {
    id: 'shadows',
    label: 'Без теней',
    present: () => G.renderer.shadowMap.enabled && sunLight.castShadow,
    off: () => {
      sunLight.shadow.autoUpdate = false;
      return () => {
        sunLight.shadow.autoUpdate = true;
      };
    },
  },
  {
    id: 'effects',
    label: 'Без эффектов',
    present: () => postFx.effects.some((pass) => pass.enabled),
    off: () => {
      const was = postFx.effects.map((pass) => ({ pass, enabled: pass.enabled }));
      postFx.bare = true;
      return () => {
        postFx.bare = false;
        for (const { pass, enabled } of was) pass.enabled = enabled;
      };
    },
  },
  {
    id: 'traffic',
    label: 'Без трафика',
    present: () => G.trafficPool.length > 0,
    off: () => {
      const roots = G.trafficPool.map((car) => ({ root: car.model.root, parent: car.model.root.parent }));
      for (const { root } of roots) root.removeFromParent();
      return () => {
        for (const { root, parent } of roots) parent?.add(root);
      };
    },
  },
];

export const BENCH_SECONDS = Math.round((SETTLE_MS + FREE_MS + FULL_MS + PARTS.length * PART_MS) / 1000);

let onSample: ((sample: FrameSample, started: number) => void) | null = null;

/** Кадр от js/perf/index.ts. */
export function feedBench(sample: FrameSample, started: number): void {
  onSample?.(sample, started);
}

function collect(ms: number, visit: (sample: FrameSample, started: number) => void): Promise<void> {
  const from = performance.now();
  return new Promise((resolve, reject) => {
    onSample = (sample, started) => {
      if (document.hidden || sample.interval > 1500) {
        onSample = null;
        reject(new Error('Замер прерван: игра была свёрнута'));
        return;
      }
      visit(sample, started);
      if (performance.now() - from < ms) return;
      onSample = null;
      resolve();
    };
  });
}

const pixel = new Uint8Array(4);
/** Ждёт, пока видеочип дорисует кадр: чтение пикселя нельзя выполнить раньше. */
function waitForPicture(): void {
  const gl = G.renderer.getContext();
  G.renderer.setRenderTarget(null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
}

async function measureBase(): Promise<BaseResult> {
  await collect(SETTLE_MS, () => {});
  const intervals: number[] = [];
  const calls: number[] = [];
  await collect(FREE_MS, (sample) => {
    intervals.push(sample.interval);
    calls.push(sample.calls);
  });
  const cpu: number[] = [];
  const full: number[] = [];
  await collect(FULL_MS, (sample, started) => {
    waitForPicture();
    cpu.push(sample.cpu);
    full.push(performance.now() - started);
  });
  // Первые кадры ещё дожидаются обычных, которые стояли в очереди.
  return {
    ...summarize(intervals),
    cpu: steadyAverage(cpu.slice(BLOCK_SKIP)),
    full: steadyAverage(full.slice(BLOCK_SKIP)),
    calls: Math.round(average(calls)),
  };
}

async function measurePart(part: Part): Promise<Gain> {
  const pairs: Array<[on: number, off: number]> = [];
  let block: number[] = [];
  let on = 0;
  let restore: (() => void) | null = null;
  try {
    await collect(PART_MS, (_sample, started) => {
      waitForPicture();
      block.push(performance.now() - started);
      if (block.length < BLOCK) return;
      const mean = steadyAverage(block.slice(BLOCK_SKIP));
      block = [];
      if (restore) {
        restore();
        restore = null;
        pairs.push([on, mean]);
      } else {
        on = mean;
        restore = part.off();
      }
    });
  } finally {
    (restore as (() => void) | null)?.();
  }
  return pairedGain(part.id, pairs);
}

/** Весь замер. `onStep` — название начавшегося шага. */
export async function runBench(onStep: (label: string) => void): Promise<BenchResult> {
  const speed = G.speed;
  G.speed = BENCH_SPEED;
  try {
    onStep('как сейчас');
    const base = await measureBase();
    const gains: Gain[] = [];
    for (const part of PARTS) {
      if (!part.present()) continue;
      onStep(part.label.toLowerCase());
      gains.push(await measurePart(part));
    }
    return { base, gains };
  } finally {
    onSample = null;
    G.speed = speed;
    applyGraphics();
  }
}
