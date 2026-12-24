/* =========================================================================
 * ЛОКАЛИЗАЦИЯ: МИР
 * -------------------------------------------------------------------------
 * Подписи локаций и уровней сложности для HUD и меню.
 * ========================================================================= */
import { type Key, t } from './core.js';

/** Короткие русские имена из каталога локаций → ключи словаря. */
const BIOME_KEYS: Record<string, Key> = {
  Город: 'biomeCity',
  Поля: 'biomeFields',
  Лес: 'biomeForest',
  Горы: 'biomeMountain',
  МКАД: 'biomeMkad',
  Набережная: 'biomeEmbankment',
  Мост: 'biomeBridge',
  Тоннель: 'biomeTunnel',
};

/** Название локации по её короткому имени; неизвестные строки остаются как есть. */
export function biomeTitle(short: string): string {
  return Object.hasOwn(BIOME_KEYS, short) ? t(BIOME_KEYS[short]) : short;
}

/** Локализованный уровень сложности; пороги совпадают с biomeDifficultyLabel. */
export function difficultyTier(difficulty: number): string {
  const clamped = Number.isFinite(difficulty) ? Math.max(0, Math.min(100, difficulty)) : 0;
  if (clamped < 35) return t('tierEasy');
  if (clamped < 60) return t('tierMedium');
  if (clamped < 80) return t('tierHard');
  return t('tierInsane');
}
