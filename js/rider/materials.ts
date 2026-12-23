/** Материалы гонщика: экипировка, которую перекрашивают, и неизменные детали. */
import * as THREE from 'three';

const standard = (params: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(params);

export function createRiderMaterials() {
  return {
    helmet: standard({ color: 0x111111, roughness: 0.32, metalness: 0.18 }),
    jacket: standard({ color: 0x111111, roughness: 0.72, metalness: 0.06 }),
    pants: standard({ color: 0x111111, roughness: 0.78, metalness: 0.05 }),
    boots: standard({ color: 0x111111, roughness: 0.62, metalness: 0.08 }),
    stripe: standard({ color: 0xd9363e, roughness: 0.45, metalness: 0.15 }),
    visor: standard({
      color: 0x1a2230,
      roughness: 0.05,
      metalness: 0.25,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 1.2,
    }),
    glove: standard({ color: 0x1a1d22, roughness: 0.85, metalness: 0.04 }),
    sole: standard({ color: 0x0b0d10, roughness: 0.95, metalness: 0.02 }),
    skin: standard({ color: 0xc49a7c, roughness: 0.8, metalness: 0.02 }),
    dark: standard({ color: 0x15181d, roughness: 0.85, metalness: 0.1 }),
    pad: standard({ color: 0x23272e, roughness: 0.6, metalness: 0.25 }),
    chrome: standard({ color: 0xb8c0c8, roughness: 0.22, metalness: 0.9, envMapIntensity: 1.2 }),
  };
}

export type RiderMaterials = ReturnType<typeof createRiderMaterials>;

/** Материалы гонщика игрока: сюда пишет цвет экран экипировки (outfit.ts). */
export const playerRiderMaterials = createRiderMaterials();
