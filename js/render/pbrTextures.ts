import * as THREE from 'three';

export type PbrTextureSet = {
  map: string;
  normalMap: string;
  roughnessMap: string;
  metalnessMap?: string;
};

export const CITY_PBR = {
  paving: {
    map: new URL('../../assets/textures/paving slabs/japanese_stone_wall_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/paving slabs/japanese_stone_wall_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/paving slabs/japanese_stone_wall_rough_1k.png', import.meta.url).href,
  },
  concrete: {
    map: new URL('../../assets/textures/concrete 2/gravel_concrete_03_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/concrete 2/gravel_concrete_03_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/concrete 2/gravel_concrete_03_rough_1k.png', import.meta.url).href,
  },
  curb: {
    map: new URL('../../assets/textures/concrete/white_sandstone_bricks_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/concrete/white_sandstone_bricks_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/concrete/white_sandstone_bricks_rough_1k.jpg', import.meta.url).href,
  },
  bridgeMetal: {
    map: new URL('../../assets/textures/metal plate/metal_plate_02_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/metal plate/metal_plate_02_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/metal plate/metal_plate_02_rough_1k.png', import.meta.url).href,
    metalnessMap: new URL('../../assets/textures/metal plate/metal_plate_02_metal_1k.png', import.meta.url).href,
  },
  rustedMetal: {
    map: new URL('../../assets/textures/rusted metal/rusty_metal_sheet_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/rusted metal/rusty_metal_sheet_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/rusted metal/rusty_metal_sheet_rough_1k.png', import.meta.url).href,
  },
  brick: {
    map: new URL('../../assets/textures/brick_building_1/patterned_brick_wall_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/brick_building_1/patterned_brick_wall_nor_gl_1k.png', import.meta.url)
      .href,
    roughnessMap: new URL('../../assets/textures/brick_building_1/patterned_brick_wall_rough_1k.png', import.meta.url)
      .href,
  },
  brickAlt: {
    map: new URL('../../assets/textures/brick_building_2/brick_wall_07_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/brick_building_2/brick_wall_07_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/brick_building_2/brick_wall_07_rough_1k.png', import.meta.url).href,
  },
  roofMetal: {
    map: new URL('../../assets/textures/metal roof of a house/box_profile_metal_sheet_diff_1k.jpg', import.meta.url)
      .href,
    normalMap: new URL(
      '../../assets/textures/metal roof of a house/box_profile_metal_sheet_nor_gl_1k.png',
      import.meta.url
    ).href,
    roughnessMap: new URL(
      '../../assets/textures/metal roof of a house/box_profile_metal_sheet_rough_1k.png',
      import.meta.url
    ).href,
  },
} satisfies Record<string, PbrTextureSet>;

export function applyPbrMaps(
  material: THREE.MeshStandardMaterial,
  maps: PbrTextureSet,
  options: { repeat?: number | [number, number]; normalScale?: number; onUpdate?: () => void } = {}
): void {
  const loader = new THREE.TextureLoader();
  const repeat = options.repeat ?? 1;
  const repeatX = Array.isArray(repeat) ? repeat[0] : repeat;
  const repeatY = Array.isArray(repeat) ? repeat[1] : repeat;
  const anisotropy = 4;
  const load = (url: string, color = false, assign: (texture: THREE.Texture) => void): void => {
    loader.load(
      url,
      (texture) => {
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(repeatX, repeatY);
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.anisotropy = anisotropy;
        texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        assign(texture);
        material.needsUpdate = true;
        options.onUpdate?.();
      },
      undefined,
      (error) => console.warn('[Bajaj GO] Не удалось загрузить PBR-карту:', url, error)
    );
  };

  load(maps.map, true, (texture) => {
    material.map = texture;
  });
  load(maps.normalMap, false, (texture) => {
    material.normalMap = texture;
    material.normalScale.setScalar(options.normalScale ?? 0.65);
  });
  load(maps.roughnessMap, false, (texture) => {
    material.roughnessMap = texture;
  });
  if (maps.metalnessMap)
    load(maps.metalnessMap, false, (texture) => {
      material.metalnessMap = texture;
    });
}
