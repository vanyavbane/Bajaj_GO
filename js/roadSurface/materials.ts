/** Материалы полотна: создаются один раз в initRoadSurface. Лист без импорта кусков. */
import type * as THREE from 'three';

/** Все асфальты мокнут вместе (weather.ts) и отражают вместе (roadReflection.ts). Первый — шоссе. */
export const wetAsphalt: THREE.MeshStandardMaterial[] = [];

export const chunkMats: {
  /** Асфальт съезда лежит под асфальтом шоссе: где они касаются, шоссе главнее. */
  ramp: THREE.Material | null;
  guard: THREE.Material | null;
} = {
  ramp: null,
  guard: null,
};
