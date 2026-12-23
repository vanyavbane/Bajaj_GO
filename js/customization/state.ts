/** Кастомизация игрока: вид каждого мотоцикла и купленные наклейки. Пишет store.ts. */
import type { BikeCustomization } from '../engine/save/schemas.js';

export const customization: { bikes: Record<string, BikeCustomization>; stickers: string[] } = {
  bikes: {},
  stickers: [],
};
