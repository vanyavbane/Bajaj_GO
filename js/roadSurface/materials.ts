/** Материалы полотна: создаются один раз в initRoadSurface. Лист без импорта кусков. */
import type * as THREE from 'three';

/** Все асфальты мокнут вместе (weather.ts) и отражают вместе (roadReflection.ts). Первый — шоссе. */
export const wetAsphalt: THREE.MeshStandardMaterial[] = [];

/**
 * Базовый roughness сухого асфальта. Меняется с 0.86 на 1.0 после асинхронной
 * загрузки PBR roughnessMap в scene.ts; weather.ts отслеживает version.
 */
export const roadDryState = {
  roughness: 0.86,
  version: 0,
};

export const chunkMats: {
  /** Асфальт съезда лежит под асфальтом шоссе: где они касаются, шоссе главнее. */
  ramp: THREE.Material | null;
  guard: THREE.Material | null;
  /** Полупрозрачная пыль, песок и гравий для природных биомов. */
  debris: THREE.Material | null;
  /** Мелкая бумага, листва и фрагменты упаковки для городских биомов. */
  litter: THREE.Material | null;
} = {
  ramp: null,
  guard: null,
  debris: null,
  litter: null,
};
