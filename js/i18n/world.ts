/* =========================================================================
 * ЛОКАЛИЗАЦИЯ: МИР
 * -------------------------------------------------------------------------
 * Подписи локаций и уровней сложности для HUD и меню.
 * ========================================================================= */

import { type BiomeDef, type BiomeId, type DifficultyTier, difficultyTierOf } from '../engine/world/biomes.js';
import type { BikeStats } from '../game-state.d.ts';
import { type Key, t } from './core.js';

const BIOME_KEYS: Record<BiomeId, Key> = {
  city: 'biomeCity',
  field: 'biomeFields',
  forest: 'biomeForest',
  mountain: 'biomeMountain',
  mkad: 'biomeMkad',
  embankment: 'biomeEmbankment',
  cable_bridge: 'biomeBridge',
  tunnel: 'biomeTunnel',
};

const TIER_KEYS: Record<DifficultyTier, Key> = {
  easy: 'tierEasy',
  medium: 'tierMedium',
  hard: 'tierHard',
  insane: 'tierInsane',
};

export function biomeTitle(biome: Pick<BiomeDef, 'id'>): string {
  return t(BIOME_KEYS[biome.id]);
}

export function difficultyTier(difficulty: number): string {
  return t(TIER_KEYS[difficultyTierOf(difficulty)]);
}

export const bikeName = ({ name, nameKey }: BikeStats): string => (nameKey ? t(nameKey) : name);
