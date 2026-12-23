/* =========================================================================
 * КАСТОМИЗАЦИЯ: НАКЛЕЙКИ СТАРЫХ СОХРАНЕНИЙ
 * -------------------------------------------------------------------------
 * Место наклейки зависит от модели мотоцикла, поэтому перенос живёт здесь, а
 * не среди миграций движка: те о моделях не знают.
 * ========================================================================= */
import { BIKE_FRAMES } from '../engine/ride/bikeFrame.js';
import type { StickerPlacement } from '../engine/save/schemas.js';
import { BIKE_SPECS, tankOf } from '../models/motorcycle/specs.js';
import { stickerOnTank } from './placement.js';

/** 2 — после исправления колёсной базы моделей, 3 — после новых баков (12.2026). */
export const PLACE_VERSION = 3;
const WHEELBASE_VERSION = 2;

/**
 * Старые наклейки стояли на растянутом байке. Переносит их вдоль байка по
 * приметам: передняя ось, края бака, задняя ось. Высота и бок не изменились.
 */
function movedZ(z: number, bikeId: string): number {
  const spec = BIKE_SPECS[bikeId];
  if (!spec) return z;
  const { frontZ, rearZ } = BIKE_FRAMES[spec.family];
  const tank = tankOf(bikeId);
  const was = [spec.family === 'avenger' ? -1.78 : -1.42, -0.87, -0.17, 0.68];
  const now = [frontZ, tank.z - tank.len / 2, tank.z + tank.len / 2, rearZ];
  if (z <= was[0]) return z + now[0] - was[0];
  if (z >= was[3]) return z + now[3] - was[3];
  const i = z < was[1] ? 0 : z < was[2] ? 1 : 2;
  return now[i] + ((z - was[i]) / (was[i + 1] - was[i])) * (now[i + 1] - now[i]);
}

/** Наклейка с бока старого бака ложится на бок нового: он уже. */
function snapToTank(p: StickerPlacement, bikeId: string): void {
  if (!BIKE_SPECS[bikeId]) return;
  const { w, h, len, y, z } = tankOf(bikeId);
  if (Math.abs(p.nx) < 0.7 || Math.abs(p.y - y) > h / 2 || Math.abs(p.z - z) > len / 2) return;
  Object.assign(p, { x: (Math.sign(p.nx) * w) / 2, nx: Math.sign(p.nx), ny: 0, nz: 0 });
}

interface OldSave {
  placeVersion?: number;
  bikeCustomization?: Record<string, { sticker?: string; stickers?: (StickerPlacement | null)[] } | null>;
}

/** Сохранение с наклейками на новых местах; null — переносить нечего. */
export function upgradePlacement(raw: unknown): OldSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const save: OldSave = raw;
  if (save.placeVersion === PLACE_VERSION) return null;
  for (const [bikeId, look] of Object.entries(save.bikeCustomization ?? {})) {
    if (!look) continue;
    if (Array.isArray(look.stickers)) {
      for (const p of look.stickers) {
        if (typeof p?.z !== 'number') continue;
        if ((save.placeVersion ?? 0) < WHEELBASE_VERSION) p.z = movedZ(p.z, bikeId);
        snapToTank(p, bikeId);
      }
    } else if (look.sticker && look.sticker !== 'none') {
      // Первые дни наклейка была одна и без места.
      look.stickers = [stickerOnTank(bikeId, 0, look.sticker)];
    }
  }
  return { ...save, placeVersion: PLACE_VERSION };
}
