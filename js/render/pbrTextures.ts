import * as THREE from 'three';
import { G } from '../state.js';

export type PbrTextureSet = {
  map: string;
  normalMap: string;
  roughnessMap: string;
  metalnessMap?: string;
};

const whiteSandstoneBricks: PbrTextureSet = {
  map: new URL('../../assets/textures/concrete-sandstone/diff.webp', import.meta.url).href,
  normalMap: new URL('../../assets/textures/concrete-sandstone/nor.webp', import.meta.url).href,
  roughnessMap: new URL('../../assets/textures/concrete-sandstone/rough.webp', import.meta.url).href,
};

/** PBR-карты дорожного полотна (1024×1024 WebP). */
export const ROAD_PBR = {
  asphalt: {
    map: new URL('../../assets/textures/asphalt/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/asphalt/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/asphalt/rough.webp', import.meta.url).href,
  },
} satisfies Record<string, PbrTextureSet>;

export const CITY_PBR = {
  paving: {
    map: new URL('../../assets/textures/paving-slabs/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/paving-slabs/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/paving-slabs/rough.webp', import.meta.url).href,
  },
  concrete: {
    map: new URL('../../assets/textures/concrete-gravel/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/concrete-gravel/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/concrete-gravel/rough.webp', import.meta.url).href,
  },
  curb: whiteSandstoneBricks,
  bridgeMetal: {
    map: new URL('../../assets/textures/metal-plate/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/metal-plate/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/metal-plate/rough.webp', import.meta.url).href,
    metalnessMap: new URL('../../assets/textures/metal-plate/metal.webp', import.meta.url).href,
  },
  rustedMetal: {
    map: new URL('../../assets/textures/metal-rusted/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/metal-rusted/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/metal-rusted/rough.webp', import.meta.url).href,
  },
  brick: {
    map: new URL('../../assets/textures/brick-1/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/brick-1/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/brick-1/rough.webp', import.meta.url).href,
  },
  brick3: whiteSandstoneBricks,
  dirt: {
    map: new URL('../../assets/textures/dirt/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/dirt/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/dirt/rough.webp', import.meta.url).href,
  },
  grass: {
    map: new URL('../../assets/textures/grass/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/grass/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/grass/rough.webp', import.meta.url).href,
  },
  forestGround: {
    map: new URL('../../assets/textures/forest-leaves/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/forest-leaves/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/forest-leaves/rough.webp', import.meta.url).href,
  },
  brickAlt: {
    map: new URL('../../assets/textures/brick-2/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/brick-2/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/brick-2/rough.webp', import.meta.url).href,
  },
  roofMetal: {
    map: new URL('../../assets/textures/metal-roof/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/metal-roof/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/metal-roof/rough.webp', import.meta.url).href,
  },
} satisfies Record<string, PbrTextureSet>;

/** PBR-поверхности скал и камня для горного биома. */
export const MOUNTAIN_PBR = {
  rock: {
    map: new URL('../../assets/textures/rock-1/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/rock-1/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/rock-1/rough.webp', import.meta.url).href,
  },
  rockDark: {
    map: new URL('../../assets/textures/rock-2/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/rock-2/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/rock-2/rough.webp', import.meta.url).href,
  },
  cliff: {
    map: new URL('../../assets/textures/marble-cliff/diff.webp', import.meta.url).href,
    normalMap: new URL('../../assets/textures/marble-cliff/nor.webp', import.meta.url).href,
    roughnessMap: new URL('../../assets/textures/marble-cliff/rough.webp', import.meta.url).href,
  },
} satisfies Record<string, PbrTextureSet>;

const sharedLoader = new THREE.TextureLoader();
const baseTextureCache = new Map<string, Promise<THREE.Texture>>();
const configuredTextureCache = new Map<string, Promise<THREE.Texture>>();
const claimedBaseUrls = new Set<string>();

function configureTexture(
  texture: THREE.Texture,
  repeatX: number,
  repeatY: number,
  color: boolean,
  anisotropy: number
): THREE.Texture {
  const maxAniso = G.renderer?.capabilities?.getMaxAnisotropy?.() ?? 4;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(anisotropy, maxAniso);
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return texture;
}

export function loadPbrTexture(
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

  // Первый вариант использует саму загруженную текстуру; последующие клоны делят
  // общий texture.source без повторного tex.needsUpdate = true (без дубля загрузки в VRAM).
  const isFirstVariant = !claimedBaseUrls.has(url);
  if (isFirstVariant) claimedBaseUrls.add(url);

  const variantPromise = basePromise.then((base) => {
    const tex = isFirstVariant ? base : base.clone();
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
  loadPbrTexture(url, repeat, repeat, true, 4).then(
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

  // Загружаем все карты набора параллельно и применяем одним пакетом:
  // вместо 3–4 перекомпиляций шейдера на материал — максимум одна.
  const tasks: Array<Promise<(() => void) | null>> = [
    loadPbrTexture(maps.map, repeatX, repeatY, true, anisotropy).then(
      (texture) => () => {
        material.map = texture;
        if (options.fallbackColor != null) material.color.setHex(0xffffff);
        options.onDiffuseLoad?.();
      },
      (error) => {
        console.warn('[Bajaj GO] Не удалось загрузить PBR-карту:', maps.map, error);
        return null;
      }
    ),
    loadPbrTexture(maps.normalMap, repeatX, repeatY, false, anisotropy).then(
      (texture) => () => {
        material.normalMap = texture;
        material.normalScale.setScalar(options.normalScale ?? 0.65);
      },
      (error) => {
        console.warn('[Bajaj GO] Не удалось загрузить PBR-карту:', maps.normalMap, error);
        return null;
      }
    ),
    loadPbrTexture(maps.roughnessMap, repeatX, repeatY, false, anisotropy).then(
      (texture) => () => {
        material.roughnessMap = texture;
      },
      (error) => {
        console.warn('[Bajaj GO] Не удалось загрузить PBR-карту:', maps.roughnessMap, error);
        return null;
      }
    ),
  ];
  if (maps.metalnessMap) {
    const metalUrl = maps.metalnessMap;
    tasks.push(
      loadPbrTexture(metalUrl, repeatX, repeatY, false, anisotropy).then(
        (texture) => () => {
          material.metalnessMap = texture;
        },
        (error) => {
          console.warn('[Bajaj GO] Не удалось загрузить PBR-карту:', metalUrl, error);
          return null;
        }
      )
    );
  }

  void Promise.all(tasks).then((appliers) => {
    let applied = false;
    for (const apply of appliers) {
      if (!apply) continue;
      apply();
      applied = true;
    }
    if (!applied) return;
    material.needsUpdate = true;
    options.onUpdate?.();
  });
}
