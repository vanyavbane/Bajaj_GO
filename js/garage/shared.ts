import * as THREE from 'three';
import { makeRandom } from '../engine/random.js';

/**
 * Общие размеры, кэш материалов/текстур и строительные примитивы 3D-гаража.
 * Комната 12 × 12 × 3.2 м: байк стоит в центре (0, 0, 0), пол на y = 0.
 *   дальняя стена: z = -6, передняя: z = +6,
 *   левая стена:  x = -6, правая:  x = +6, потолок: y = 3.2.
 */
export const GARAGE_ROOM = {
  width: 12,
  depth: 12,
  height: 3.2,
} as const;

const materialCache = new Map<string, THREE.Material>();
const textureCache = new Map<string, THREE.CanvasTexture>();

export function cachedMaterial<T extends THREE.Material>(key: string, build: () => T): T {
  const hit = materialCache.get(key);
  if (hit) return hit as T;
  const mat = build();
  materialCache.set(key, mat);
  return mat;
}

export function cachedTexture(
  key: string,
  w: number,
  h: number,
  srgb: boolean,
  seed: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number) => void
): THREE.CanvasTexture {
  const hit = textureCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(`garage: canvas unavailable for "${key}"`);
  draw(ctx, w, h, makeRandom(seed));
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

/* ------------------------------ общие материалы ------------------------------ */

export const ledMat = (): THREE.MeshStandardMaterial =>
  cachedMaterial(
    'garage.led',
    () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xdcefff,
        emissiveIntensity: 2.5,
        roughness: 0.4,
      })
  );

export const steelDark = (): THREE.MeshStandardMaterial =>
  cachedMaterial(
    'props.steelDark',
    () => new THREE.MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.85, roughness: 0.42 })
  );

export const steelGray = (): THREE.MeshStandardMaterial =>
  cachedMaterial(
    'props.steelGray',
    () => new THREE.MeshStandardMaterial({ color: 0x5a6068, metalness: 0.8, roughness: 0.45 })
  );

export const steelLeg = (): THREE.MeshStandardMaterial =>
  cachedMaterial(
    'props.steelLeg',
    () => new THREE.MeshStandardMaterial({ color: 0x343941, metalness: 0.8, roughness: 0.5 })
  );

export const topSteel = (): THREE.MeshStandardMaterial =>
  cachedMaterial(
    'props.topSteel',
    () => new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.6, roughness: 0.35 })
  );

export const topDark = (): THREE.MeshStandardMaterial =>
  cachedMaterial(
    'props.topDark',
    () => new THREE.MeshStandardMaterial({ color: 0x22252a, metalness: 0.5, roughness: 0.4 })
  );

export const cardboard = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.cardboard', () => new THREE.MeshStandardMaterial({ color: 0xa8825a, roughness: 0.95 }));

export const cardboardDark = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.cardboardDark', () => new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.95 }));

export const plasticBlue = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.plasticBlue', () => new THREE.MeshStandardMaterial({ color: 0x2e6db4, roughness: 0.45 }));

export const plasticGreen = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.plasticGreen', () => new THREE.MeshStandardMaterial({ color: 0x3f8f4a, roughness: 0.5 }));

export const plasticRed = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.plasticRed', () => new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.45 }));

export const plasticWhite = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.plasticWhite', () => new THREE.MeshStandardMaterial({ color: 0xdcdcdc, roughness: 0.5 }));

export const plasticBlack = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.plasticBlack', () => new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.6 }));

export const fabricBeige = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.fabricBeige', () => new THREE.MeshStandardMaterial({ color: 0xd9c9a6, roughness: 0.95 }));

export const fabricLight = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.fabricLight', () => new THREE.MeshStandardMaterial({ color: 0xeae6dc, roughness: 0.95 }));

export const fabricBlue = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.fabricBlue', () => new THREE.MeshStandardMaterial({ color: 0x2b4f8e, roughness: 0.9 }));

export const fabricBlack = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.fabricBlack', () => new THREE.MeshStandardMaterial({ color: 0x191b1e, roughness: 0.9 }));

export const chrome = (): THREE.MeshStandardMaterial =>
  cachedMaterial(
    'props.chrome',
    () => new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.9, roughness: 0.25 })
  );

const frameMat = (): THREE.MeshStandardMaterial =>
  cachedMaterial(
    'props.frame',
    () => new THREE.MeshStandardMaterial({ color: 0x17191d, metalness: 0.4, roughness: 0.5 })
  );

export const purple = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.purple', () => new THREE.MeshStandardMaterial({ color: 0x6a3fa0, roughness: 0.7 }));

export const gateMetal = (): THREE.MeshStandardMaterial =>
  cachedMaterial(
    'props.gate',
    () => new THREE.MeshStandardMaterial({ color: 0x1b1e22, metalness: 0.7, roughness: 0.5 })
  );

/* ------------------------------ примитивы ------------------------------ */

interface BoxOpts {
  cast?: boolean;
  recv?: boolean;
  rot?: [number, number, number];
}

/** Быстрое создание коробчатого меша с позицией и флагами теней. */
export function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  opts: BoxOpts = {}
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  if (opts.rot) mesh.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
  mesh.castShadow = opts.cast ?? false;
  mesh.receiveShadow = opts.recv ?? true;
  return mesh;
}

/**
 * Постер в рамке: рамка + полотно с процедурной текстурой; ориентация задаётся rotY.
 * Группа ставится на плоскость стены: задняя грань рамки лежит ровно на ней (локальный z = 0).
 */
export function framedPoster(
  w: number,
  h: number,
  texture: THREE.Texture,
  x: number,
  y: number,
  z: number,
  rotY: number
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;
  const frame = box(w + 0.09, h + 0.09, 0.035, frameMat(), 0, 0, 0.0175, { cast: true });
  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.65, metalness: 0 })
  );
  art.position.z = 0.0375;
  group.add(frame, art);
  return group;
}

/** InstancedMesh для повторяющихся мелких деталей: матрицы задаются коллбэком. */
export function makeInstanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
  place: (dummy: THREE.Object3D, index: number) => void,
  castShadow = false
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    place(dummy, i);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}
