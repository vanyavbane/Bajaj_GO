/* =========================================================================
 * ЕДИНЫЙ РЕЕСТР КЛЮЧЕЙ ХРАНИЛИЩА (localStorage)
 * -------------------------------------------------------------------------
 * Все ключи сохранений и миграций в одном месте: нет дублей строк между
 * migrations.ts и runtime-хранилищами и нет риска тихой опечатки в ключе.
 * ========================================================================= */

export const SAVE_KEYS = {
  version: 'bajajGO_saveVersion',
  bank: 'bajajGO_bank',
  owned: 'bajajGO_owned',
  selected: 'bajajGO_selected',
  tuning: 'bajajGO_tuning',
  camera: 'bajajGO_camera',
  fuel: 'bajajGO_fuel',
  wear: 'bajajGO_wear',
  repairParts: 'bajajGO_repairParts',
  loot: 'bajajGO_loot',
  limp: 'bajajGO_limp',
  order: 'bajajGO_order',
  playerStats: 'bajajGO_playerStats',
  seasonPass: 'bajajGO_seasonPass',
  dailyQuests: 'bajajGO_dailyQuests',
  customization: 'bajajGO_customization',
  outfit: 'bajajgo.outfit',
  mileage: 'bajajGO_mileage',
  newYear: 'bajajGO_newYear',
  /** Устаревший ключ до миграции v2 (удаляется при миграции). */
  legacyColors: 'bajajGO_colors',
} as const;
