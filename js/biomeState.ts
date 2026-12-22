/* =========================================================================
 * БИОМ: ТЕКУЩЕЕ СОСТОЯНИЕ КАДРА
 * -------------------------------------------------------------------------
 * Доминирующий биом, переход и видимость развязки. Пишет biome.ts, читают
 * атмосфера, статистика, ремонт и цикл без импорта декора и структур.
 * ========================================================================= */
import type { BiomeTransition } from './game-state.d.ts';

export let biomeDominant = 0;
export let biomeTransition: BiomeTransition | null = null;
export let junctionView: 0 | 1 = 0;

export function setBiomeState(dominant: number, transition: BiomeTransition, junction: 0 | 1): void {
  biomeDominant = dominant;
  biomeTransition = transition;
  junctionView = junction;
}
