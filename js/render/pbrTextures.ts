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
  brick3: {
    map: new URL('../../assets/textures/brick_building_3/white_sandstone_bricks_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/brick_building_3/white_sandstone_bricks_nor_gl_1k.png', import.meta.url)
      .href,
    roughnessMap: new URL('../../assets/textures/brick_building_3/white_sandstone_bricks_rough_1k.jpg', import.meta.url)
      .href,
  },
  dirt: {
    map: new URL('../../assets/textures/dirt/farm_soil_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/dirt/farm_soil_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/dirt/farm_soil_rough_1k.png', import.meta.url).href,
  },
  grass: {
    map: new URL('../../assets/textures/grass_ground/grass_ground_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/grass_ground/grass_ground_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/grass_ground/grass_ground_rough_1k.png', import.meta.url).href,
  },
  forestGround: {
    map: new URL('../../assets/textures/forest_leaves/forest_leaves_02_diffuse_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/forest_leaves/forest_leaves_02_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/forest_leaves/forest_leaves_02_rough_1k.jpg', import.meta.url).href,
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

/** PBR-поверхности скал и камня для горного биома. */
export const MOUNTAIN_PBR = {
  rock: {
    map: new URL('../../assets/textures/dark_rock_1/dark_rock_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/dark_rock_1/dark_rock_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/dark_rock_1/dark_rock_rough_1k.png', import.meta.url).href,
  },
  rockDark: {
    map: new URL('../../assets/textures/dark_rock_2/dark_rock_02_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/dark_rock_2/dark_rock_02_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/dark_rock_2/dark_rock_02_rough_1k.png', import.meta.url).href,
  },
  cliff: {
    map: new URL('../../assets/textures/marble_cliff_05_1/marble_cliff_05_diff_1k.jpg', import.meta.url).href,
    normalMap: new URL('../../assets/textures/marble_cliff_05_1/marble_cliff_05_nor_gl_1k.png', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/marble_cliff_05_1/marble_cliff_05_rough_1k.png', import.meta.url).href,
  },
} satisfies Record<string, PbrTextureSet>;

const sharedLoader = new THREE.TextureLoader();
const baseTextureCache = new Map<string, Promise<THREE.Texture>>();
const configuredTextureCache = new Map<string, Promise<THREE.Texture>>();

function configureTexture(
  texture: THREE.Texture,
  repeatX: number,
  repeatY: number,
  color: boolean,
  anisotropy: number
): THREE.Texture {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = anisotropy;
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return texture;
}

function loadCachedTexture(
  url: string,
  repeatX: number,
  repeatY: number,
  color: boolean,
  anisotropy: number
): Promise<THREE.Texture> {
  const variantKey = `${url}|${color ? 1 : 0}|${repeatX}|${repeatY}|${anisotropy}`;
  const cachedVariant = configuredTextureCache.get(variantKey);
  if (cachedVariant) return cachedVariant;

  let basePromise = baseTextureCache.get(url);
  if (!basePromise) {
    basePromise = new Promise<THREE.Texture>((resolve, reject) => {
      sharedLoader.load(url, resolve, undefined, reject);
    });
    baseTextureCache.set(url, basePromise);
  }

  const variantPromise = basePromise.then((base) => {
    const tex = base.clone();
    tex.needsUpdate = true;
    return configureTexture(tex, repeatX, repeatY, color, anisotropy);
  });
  configuredTextureCache.set(variantKey, variantPromise);
  return variantPromise;
}

export function applyDiffuseMap(
  material: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
  url: string,
  repeat = 1
): void {
  loadCachedTexture(url, repeat, repeat, true, 4).then(
    (texture) => {
      material.map = texture;
      material.needsUpdate = true;
    },
    (error) => console.warn('[Bajaj GO] Не удалось загрузить diffuse-карту листвы:', url, error)
  );
}

export function applyPbrMaps(
  material: THREE.MeshStandardMaterial,
  maps: PbrTextureSet,
  options: {
    repeat?: number | [number, number];
    normalScale?: number;
    anisotropy?: number;
    onUpdate?: () => void;
    onDiffuseLoad?: () => void;
    fallbackColor?: number;
  } = {}
): void {
  if (options.fallbackColor != null) material.color.setHex(options.fallbackColor);
  const repeat = options.repeat ?? 1;
  const repeatX = Array.isArray(repeat) ? repeat[0] : repeat;
  const repeatY = Array.isArray(repeat) ? repeat[1] : repeat;
  const anisotropy = options.anisotropy ?? 4;
  const load = (url: string, color: boolean, assign: (texture: THREE.Texture) => void, onDone?: () => void): void => {
    loadCachedTexture(url, repeatX, repeatY, color, anisotropy).then(
      (texture) => {
        assign(texture);
        material.needsUpdate = true;
        options.onUpdate?.();
        onDone?.();
      },
      (error) => console.warn('[Bajaj GO] Не удалось загрузить PBR-карту:', url, error)
    );
  };

  load(
    maps.map,
    true,
    (texture) => {
      material.map = texture;
      if (options.fallbackColor != null) material.color.setHex(0xffffff);
    },
    options.onDiffuseLoad
  );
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
