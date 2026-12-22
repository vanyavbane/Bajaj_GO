/* =========================================================================
 * ЗАМЕР: ЖУРНАЛ ПОСЛЕДНЕГО ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Копит кадры обычного заезда, пока игрок просто едет, и помнит самые долгие:
 * где случились и сколько из них занял процессор.
 * ========================================================================= */
import { type FrameSummary, summarize } from '../engine/graphics/perfReport.js';
import { loadLevel } from '../render/graphicsState.js';
import { G } from '../state.js';
import type { FrameSample } from './bench.js';

interface Spike {
  ms: number;
  cpu: number;
  km: number;
}

/** 20 минут при 60 кадрах; дальше заезд уже ничего нового не скажет. */
const MAX_FRAMES = 72000;
const SPIKES = 5;

let intervals: number[] = [];
let spikes: Spike[] = [];
let lowest = 1;
let live = false;
let resumed = true;

export function logRide(sample: FrameSample): void {
  const riding = G.started && !G.ended;
  if (riding && !live) {
    intervals = [];
    spikes = [];
    lowest = 1;
  }
  live = riding;
  if (!riding || G.paused || G.uiModal || document.hidden) {
    resumed = true;
    return;
  }
  // Первый кадр после паузы мерит саму паузу.
  if (resumed) {
    resumed = false;
    return;
  }
  if (intervals.length >= MAX_FRAMES) return;
  intervals.push(sample.interval);
  lowest = Math.min(lowest, loadLevel);
  if (sample.interval <= 34 || (spikes.length === SPIKES && sample.interval <= spikes[SPIKES - 1].ms)) return;
  spikes.push({ ms: sample.interval, cpu: sample.cpu, km: G.distance });
  spikes.sort((a, b) => b.ms - a.ms);
  spikes.length = Math.min(spikes.length, SPIKES);
}

export interface RideReport {
  summary: FrameSummary;
  spikes: readonly Spike[];
  /** Самый низкий уровень автоснижения за заезд: 1, 0.5 или 0. */
  lowest: number;
}

/** Сводка заезда или null, если ехали меньше пары секунд. */
export function rideReport(): RideReport | null {
  if (intervals.length < 100) return null;
  return { summary: summarize(intervals), spikes, lowest };
}
