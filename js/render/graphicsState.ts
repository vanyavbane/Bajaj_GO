/* =========================================================================
 * ГРАФИКА: ПРОИЗВОДНЫЕ ПАРАМЕТРЫ КАДРА
 * -------------------------------------------------------------------------
 * Скалярные величины, которые пересчитывает graphics.ts, а читают декор,
 * туман, свет, трафик и меню. Отдельный лист без импорта рендера и камеры.
 * ========================================================================= */
import { GRAPHICS_LABELS, type GraphicsSettings } from '../engine/graphics/quality.js';
import { G } from '../state.js';
import { writeStorage } from '../storage.js';

export const BODYCAM_KEY = 'bajajGO_bodycam';

export let trafficLodDistance: number;
export let shadowQuality: GraphicsSettings['shadows'] | undefined;
export let graphicsLabel: string;
export let activeLampBudget: number;
export let fogRangeScale: number;
export let fogEnabled: boolean;
export let decorDensityFactor: number;
export let drawDistanceMeters: number;

export function saveBodycam(): void {
  writeStorage(BODYCAM_KEY, JSON.stringify(G.bodycam));
}

/** Производные значения нужны декору, туману и LOD даже до создания рендерера. */
export function publishGraphicsDerived(draw: GraphicsSettings): void {
  shadowQuality = draw.shadows;
  activeLampBudget = draw.lamps;
  trafficLodDistance = draw.lodDistance;
  drawDistanceMeters = draw.drawDistance;
  // Процедурный туман скрывает границу: чем дальше обзор, тем реже дымка.
  const fogMul = (draw.fogDensity || 100) / 100;
  fogRangeScale = draw.fog ? (560 / draw.drawDistance) * fogMul : 1000;
  fogEnabled = !!draw.fog;
  decorDensityFactor = draw.density === 'low' ? 0.55 : draw.density === 'medium' ? 0.8 : 1;
  graphicsLabel =
    GRAPHICS_LABELS[G.graphics.preset] + (G.graphics.auto && G.graphics.preset !== 'custom' ? ' · авто' : '');
}
