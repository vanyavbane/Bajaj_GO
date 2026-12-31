/* =========================================================================
 * КАСТОМИЗАЦИЯ: НА МОТОЦИКЛЕ ИГРОКА
 * -------------------------------------------------------------------------
 * Переносит выбранные фары, шины, выхлоп и наклейки на модель игрока. Свет
 * фар читает lighting.ts, дым — traffic/exhaust.ts.
 * ========================================================================= */
import { selectedBike } from '../catalog.js';
import { bikePaint } from '../engine/ride/vehicle.js';
import type { BikeCustomization } from '../engine/save/schemas.js';
import { accentMat, playerTireMat, playerTreadMat, tankMat } from '../models/playerMaterials.js';
import { G } from '../state.js';
import { exhaustOption, headlightOption, smokeColorOption, tireOption } from './catalog.js';
import { initPlayerStickers, playerStickers, syncStickerGroup } from './stickers3d.js';
import { canCustomizeBike, getBikeCustomization, loadBikeCustomization } from './store.js';
import { getTreadTexture } from './textures.js';

/** Свет фары игрока относительно обычной. Новый объект — фару сменили. */
export interface PlayerHeadlight {
  /** Яркость самой фары на модели. */
  glow: number;
  /** Сила и дальность луча. */
  intensity: number;
  reach: number;
  beamColor: number;
  pattern: 'standard' | 'biled';
}

export let playerHeadlight: PlayerHeadlight = {
  glow: 1,
  intensity: 1,
  reach: 1,
  beamColor: 0xfff6d6,
  pattern: 'standard',
};

/** Дым из трубы игрока; null — чистый выхлоп. */
export interface PlayerSmoke {
  interval: number;
  size: number;
  colorHex: number;
}
export let playerSmoke: PlayerSmoke | null = null;

function setTireMap(map: typeof playerTireMat.map): void {
  for (const mat of [playerTireMat, playerTreadMat]) {
    if (mat.map === map) continue;
    mat.map = map;
    mat.needsUpdate = true;
  }
}

function dressBike(bikeId: string, look: Readonly<BikeCustomization>): void {
  const lamp = headlightOption(look.headlight);
  G.M.headlightMat.color.setHex(lamp.color);
  G.M.headlightMat.emissive.setHex(lamp.emissive);
  playerHeadlight = {
    glow: lamp.glow,
    intensity: lamp.intensity,
    reach: 1 + (lamp.intensity - 1) * 0.5,
    beamColor: lamp.color,
    pattern: lamp.beamPattern ?? 'standard',
  };
  setTireMap(getTreadTexture(tireOption(look.tires).tread));
  const pipe = exhaustOption(look.exhaust);
  const straight = pipe.id === 'straight';
  playerSmoke = pipe.smoke
    ? {
        interval: straight ? 0.16 : 0.32,
        size: straight ? 0.34 : 0.22,
        colorHex: smokeColorOption(look.smokeColor).hex,
      }
    : null;
  syncStickerGroup(playerStickers, look.stickers, bikeId);
}

/** Qute, Юра и пеший: заводской вид. */
function undress(): void {
  G.M.headlightMat.color.setHex(0xfff8e1);
  G.M.headlightMat.emissive.setHex(0xfff4d6);
  playerHeadlight = { glow: 1, intensity: 1, reach: 1, beamColor: 0xfff6d6, pattern: 'standard' };
  setTireMap(null);
  playerSmoke = null;
  syncStickerGroup(playerStickers, [], G.selectedBikeId);
}

/** Вид выбранного мотоцикла — на модель игрока. */
export function applyBikeCustomization(): void {
  const bike = selectedBike();
  // Окраска общая для внешнего кузова и кокпита всех моделей игрока.
  tankMat.color.setHex(bikePaint(bike, getBikeCustomization(bike.id)));
  accentMat.color.setHex(bike.accent);
  if (canCustomizeBike(bike)) dressBike(bike.id, getBikeCustomization(bike.id));
  else undress();
}

export function initBikeCustomization(): void {
  loadBikeCustomization();
  initPlayerStickers();
  applyBikeCustomization();
}
