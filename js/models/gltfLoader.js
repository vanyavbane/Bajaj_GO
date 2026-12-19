/* =========================================================================
 * ЗАГРУЗЧИК ВНЕШНИХ 3D-МОДЕЛЕЙ (GLB / GLTF)
 * -------------------------------------------------------------------------
 * Подключает GLTFLoader ленивым dynamic import(), поэтому не утяжеляет
 * стартовый бандл, пока внешние модели не используются.
 * Нормализует масштаб под габариты байка, ставит модель колёсами на y = 0,
 * включает тени и слой 1 (для мотоцикла игрока).
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';

/** @type {Promise<any> | null} */
let loaderPromise = null;
/** @type {Map<string, Promise<THREE.Group>>} */
const cache = new Map();
/** @type {THREE.Group | null} */
let externalBikeGroup = null;

async function getLoader() {
  if (!loaderPromise) {
    loaderPromise = import('three/examples/jsm/loaders/GLTFLoader.js').then((m) => new m.GLTFLoader());
  }
  return loaderPromise;
}

/**
 * Загружает GLB/GLTF по URL, центрирует по X/Z, ставит на y = 0 и масштабирует
 * до targetLength (по умолчанию 2.05 м — длина мотоцикла в игре).
 * @param {string} url
 * @param {{ targetLength?: number, targetHeight?: number, rotateY?: number, layer?: number }} [opts]
 * @returns {Promise<THREE.Group>}
 */
export async function loadGltfModel(url, opts = {}) {
  const targetLength = opts.targetLength ?? 2.05;
  const targetHeight = opts.targetHeight ?? 1.18;
  const rotateY = opts.rotateY ?? 0;
  const layer = opts.layer ?? 0;

  let basePromise = cache.get(url);
  if (!basePromise) {
    basePromise = (async () => {
      const loader = await getLoader();
      const gltf = await loader.loadAsync(url);
      const scene = gltf.scene || gltf.scenes?.[0];
      if (!scene) throw new Error(`GLTF не содержит сцены: ${url}`);

      const wrapper = new THREE.Group();
      wrapper.name = `gltf:${url}`;
      if (rotateY) scene.rotation.y = rotateY;
      wrapper.add(scene);

      // Нормализация габаритов и посадка на землю (minY = 0).
      wrapper.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(wrapper);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const scaleZ = size.z > 0.001 ? targetLength / size.z : 1;
      const scaleY = size.y > 0.001 ? targetHeight / size.y : 1;
      const scale = Math.min(scaleZ, scaleY);
      scene.scale.multiplyScalar(scale);

      wrapper.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(wrapper);
      scaledBox.getCenter(center);
      scene.position.x -= center.x;
      scene.position.z -= center.z;
      scene.position.y -= scaledBox.min.y;

      wrapper.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (mat instanceof THREE.MeshStandardMaterial && mat.envMapIntensity === 1) {
              mat.envMapIntensity = 1.1;
            }
          }
        }
      });

      return wrapper;
    })();
    cache.set(url, basePromise);
  }

  try {
    const base = await basePromise;
    const instance = base.clone(true);
    if (layer !== 0) {
      instance.traverse((obj) => {
        if (!(obj instanceof THREE.Light)) obj.layers.set(layer);
      });
    }
    return instance;
  } catch (err) {
    cache.delete(url);
    throw err;
  }
}

/**
 * Подключает API подмены модели байка игрока на внешний GLB/GLTF.
 * При ошибке загрузки или вызове clearExternalBikeModel() возвращает процедурную модель.
 */
export function initExternalModels() {
  G.clearExternalBikeModel = () => {
    if (externalBikeGroup && externalBikeGroup.parent) {
      externalBikeGroup.parent.remove(externalBikeGroup);
    }
    externalBikeGroup = null;
    if (G.bikeChassisGroup) G.bikeChassisGroup.visible = true;
  };

  G.loadExternalBikeModel = async (url, opts = {}) => {
    try {
      const model = await loadGltfModel(url, {
        targetLength: opts.targetLength ?? 2.05,
        targetHeight: opts.targetHeight ?? 1.18,
        layer: 1,
      });
      G.clearExternalBikeModel?.();
      externalBikeGroup = model;
      if (G.bikeChassisGroup) G.bikeChassisGroup.visible = false;
      G.bikeRoot.add(model);
      return model;
    } catch (err) {
      console.warn('bajaj GO: не удалось загрузить GLB/GLTF модель', url, err);
      G.clearExternalBikeModel?.();
      return null;
    }
  };
}
