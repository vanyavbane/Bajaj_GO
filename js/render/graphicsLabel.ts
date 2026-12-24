/** Как набор графики назван на экране. */
import type { GraphicsPreset } from '../engine/graphics/quality.js';
import { type Key, t } from '../i18n/index.js';
import { G } from '../state.js';

const PRESET_KEYS: Record<GraphicsPreset, Key> = {
  low: 'gQualityLow',
  medium: 'gQualityMedium',
  high: 'gQualityHigh',
  ultra: 'gQualityUltra',
  custom: 'autoPresetCustom',
};

export const presetName = (): string => t(PRESET_KEYS[G.graphics.preset]).toLowerCase();

export function graphicsLabel(): string {
  const { auto, preset } = G.graphics;
  return auto && preset !== 'custom' ? `${presetName()} · ${t('gQualityAuto').toLowerCase()}` : presetName();
}
