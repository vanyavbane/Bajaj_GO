/** Кастомизация игрока: настройка каждого мотоцикла и купленные наклейки. Пишет store.ts. */
import type { BikeCustomization } from './catalog.js';

export const customization: { bikes: Record<string, BikeCustomization>; stickers: string[] } = {
  bikes: {},
  stickers: [],
};
