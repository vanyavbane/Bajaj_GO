/* =========================================================================
 * КАСТОМИЗАЦИЯ: ХРАНЕНИЕ, ПОКУПКА НАКЛЕЕК, ЧТО ОТКРЫТО
 * -------------------------------------------------------------------------
 * Данные приходят проверенными схемой (js/engine/save/schemas.ts), поэтому
 * здесь и у читателей проверок формы нет.
 * ========================================================================= */

import { playSfx } from '../audio/sfx.js';
import { reportDailyQuestAction } from '../dailyQuests.js';
import { isQuteBody } from '../engine/ride/vehicle.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { SAVE_KEYS } from '../engine/save/keys.js';
import { type BikeCustomization, CustomizationSave, defaultLook } from '../engine/save/schemas.js';
import type { BikeStats } from '../game-state.d.ts';
import { ACHIEVEMENT_KEYS } from '../i18n/achievementKeys.js';
import { t } from '../i18n/index.js';
import { levelOf } from '../playerStats.js';
import { readJsonStorage, readSave, writeJsonStorage } from '../storage.js';
import { pay } from '../wallet.js';
import { STICKER_PRICE, STICKERS, type UnlockRule } from './catalog.js';
import { PLACE_VERSION, upgradePlacement } from './oldSave.js';
import { customization } from './state.js';

const STORE_KEY = SAVE_KEYS.customization;

/** Что проверяется на «открыто»: строка любого каталога кастомизации. */
export interface Unlockable {
  id: string;
  unlock: UnlockRule | null;
}

const ownedSticker = (id: string): boolean => customization.stickers.includes(id);

export function isCustomizationUnlocked({ id, unlock }: Unlockable): boolean {
  if (!unlock) return true;
  return unlock.reward ? ownedSticker(id) : levelOf(unlock.achievement) >= unlock.level;
}

export function unlockLabel({ unlock }: Unlockable): string {
  if (!unlock) return '';
  if (unlock.reward) return t('customSeasonReward');
  const title = t(ACHIEVEMENT_KEYS[unlock.achievement].title);
  return t('customUnlockedBy', { how: t('outfitLevelHint', { level: unlock.level, title }) });
}

/** Наклейку можно ставить: куплена, получена в награду или открыта достижением. */
export function isStickerOwned(option: Unlockable): boolean {
  return ownedSticker(option.id) || (option.unlock !== null && isCustomizationUnlocked(option));
}

/** Наклейка теперь у игрока. false — уже была. */
export function ownSticker(id: string): boolean {
  if (ownedSticker(id)) return false;
  customization.stickers.push(id);
  saveBikeCustomization();
  return true;
}

/** false — не хватило денег. */
export function purchaseSticker(id: string): boolean {
  if (!pay(STICKER_PRICE)) return false;
  ownSticker(id);
  playSfx('purchase');
  return true;
}

/** Мотоцикл, которого не касались, — в заводском виде. */
export function getBikeCustomization(bikeId: string): Readonly<BikeCustomization> {
  return customization.bikes[bikeId] ?? defaultLook();
}

export function setBikeCustomization(bikeId: string, patch: Partial<BikeCustomization>): void {
  customization.bikes[bikeId] = { ...getBikeCustomization(bikeId), ...patch };
  saveBikeCustomization();
  reportDailyQuestAction('customChange');
}

function saveBikeCustomization(): void {
  writeJsonStorage(STORE_KEY, {
    placeVersion: PLACE_VERSION,
    bikeCustomization: customization.bikes,
    ownedStickers: customization.stickers,
  });
}

export function loadBikeCustomization(): void {
  const raw = upgradePlacement(readJsonStorage<unknown>(STORE_KEY, null));
  if (raw) writeJsonStorage(STORE_KEY, raw);
  const saved = readSave(STORE_KEY, CustomizationSave, { bikeCustomization: {}, ownedStickers: [] });
  const known = new Set(STICKERS.map((s) => s.id));
  customization.bikes = saved.bikeCustomization;
  customization.stickers = saved.ownedStickers.filter((id) => known.has(id));
  for (const look of Object.values(customization.bikes)) look.stickers = look.stickers.filter((p) => known.has(p.id));
}

/** Наклейки, фары и шины есть только у мотоциклов: не у Qute и не у пешего. */
export function canCustomizeBike(bike: Pick<BikeStats, 'id' | 'vType'>): boolean {
  return !isWalkerBike(bike) && !isQuteBody(bike.vType);
}
