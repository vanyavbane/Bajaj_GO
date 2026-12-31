/* =========================================================================
 * ДОМЕН ОКРУЖЕНИЯ: НЕБО, ОБЛАКА, АТМОСФЕРА, ПОГОДА, СНЕГ И ОСВЕЩЕНИЕ КАДРА
 * -------------------------------------------------------------------------
 * Единая точка жизненного цикла (init / reset / step / replay) для всех
 * атмосферных подсистем, чтобы main.ts, loop/index.ts и ui/run.ts не
 * оркестрировали их по отдельности.
 * ========================================================================= */
import { updateAtmosphereAndTimeOfDay } from './atmosphere.js';
import { updateFrameLighting } from './lighting.js';
import { initSky } from './sky.js';
import { initSnow, resetSnow, updateSnow } from './snow.js';
import { initWeather, resetWeather, syncWeatherVisuals, updateWeather } from './weather.js';

/** Инициализация неба, облаков, света, погоды и зимнего снега при загрузке игры. */
export function initEnvironmentSystems(): void {
  initSky();
  initWeather();
  initSnow();
}

/** Сброс погоды и снега при старте нового заезда. */
export function resetEnvironment(): void {
  resetWeather();
  resetSnow();
}

/** Шаг атмосферы, освещения и снегопада в обычном кадре (погода уже обновлена до камеры). */
export function stepEnvironmentLighting(dt: number, focusS: number): void {
  updateAtmosphereAndTimeOfDay(dt, focusS);
  updateFrameLighting();
  updateSnow(dt);
}

/** Синхронизация погоды, снега, неба и освещения в read-only кадре реплея. */
export function stepReplayEnvironment(dt: number, focusS: number): void {
  syncWeatherVisuals(dt);
  updateAtmosphereAndTimeOfDay(0, focusS);
  updateFrameLighting();
  updateSnow(dt);
}

export { updateWeather };
