/* =========================================================================
 * РЕНДЕР: ПРОГРЕВ ШЕЙДЕРОВ
 * -------------------------------------------------------------------------
 * Компиляция заранее, чтобы ни один шейдер не собирался посреди езды.
 *
 *   warmAll()     — конец загрузки (main.js): вся сцена, включая скрытые
 *                     шаблоны, + пасы постобработки, синхронно, с линковкой;
 *   warmShaders() — после смены настроек графики (graphics.js): сцена
 *                     асинхронно, пока игрок в меню.
 *
 * Проверка: npm run frames — «шейдеров скомпилировано в езде» ≤ 2.
 * ========================================================================= */
import * as THREE from 'three';
import { postFx } from '../postfx/index.js';
import { installEnvironmentBlend } from './iblBlend.js';
import { G } from '../state.js';
import { type PaletteLook, paletteMaterial } from './palette.js';

const PALETTE_LOOKS: readonly PaletteLook[] = ['matte', 'gloss', 'metal', 'glow', 'lambert', 'lambertFlat'];

/**
 * Временная группа с по-одному треугольнику на каждый материал палитры и
 * текстурированные PBR-варианты (map + normalMap + roughnessMap [+ metalnessMap]),
 * чтобы compileScene прогрел все шейдеры до выезда.
 */
function buildWarmupGroup(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.001, 0, 0, 0, 0.001, 0]), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 2));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1]), 3));
  geo.setAttribute('glowColor', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0]), 3));
  geo.setAttribute('glowCh', new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 1));
  geo.setAttribute('surface', new THREE.BufferAttribute(new Float32Array([0.5, 0, 0.5, 0, 0.5, 0]), 2));
  for (const look of PALETTE_LOOKS) {
    const mesh = new THREE.Mesh(geo, paletteMaterial(look, THREE.FrontSide));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.needsUpdate = true;
  const pbrMats = [
    new THREE.MeshStandardMaterial({ map: tex }),
    new THREE.MeshStandardMaterial({ map: tex, normalMap: tex, roughnessMap: tex }),
    new THREE.MeshStandardMaterial({ map: tex, normalMap: tex, roughnessMap: tex, metalnessMap: tex }),
    new THREE.MeshLambertMaterial({ map: tex }),
  ];
  for (const mat of pbrMats) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return {
    group,
    dispose: () => {
      geo.dispose();
      tex.dispose();
      for (const mat of pbrMats) mat.dispose();
    },
  };
}

function revealHidden(scene: THREE.Scene): () => void {
  const shown: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (o.visible || (o as THREE.Light).isLight) return;
    let hasLight = false;
    o.traverse((c) => {
      if ((c as THREE.Light).isLight) hasLight = true;
    });
    if (hasLight) return;
    o.visible = true;
    shown.push(o);
  });
  return () => {
    for (const o of shown) o.visible = false;
  };
}

function compileScene(asyncMode: boolean): unknown {
  const r = G.renderer;
  const prevTarget = r.getRenderTarget();
  const prevLayers = G.camera.layers.mask;
  G.camera.layers.set(0);
  G.camera.layers.enable(1);
  const restore = revealHidden(G.scene);
  const warmup = buildWarmupGroup();
  G.scene.add(warmup.group);
  r.setRenderTarget(postFx.sceneRT);
  try {
    return asyncMode ? r.compileAsync(G.scene, G.camera) : r.compile(G.scene, G.camera);
  } finally {
    G.scene.remove(warmup.group);
    warmup.dispose();
    r.setRenderTarget(prevTarget);
    restore();
    G.camera.layers.mask = prevLayers;
  }
}

let warming = false;
let warmQueued = false;
/** После смены настроек графики: сцена асинхронно, пока игрок в меню. Проходы — сразу: их мало. */
export function warmShaders(): void {
  // Тональная кривая зашита в шейдер прохода, который пишет на экран.
  postFx.warmUp();
  if (warming) {
    warmQueued = true;
    return;
  }
  warming = true;
  void Promise.resolve(compileScene(true)).finally(() => {
    warming = false;
    if (warmQueued) {
      warmQueued = false;
      warmShaders();
    }
  });
}

/** Конец загрузки: вся сцена со скрытыми шаблонами и пасы, синхронно. */
export function warmAll(): void {
  installEnvironmentBlend();
  compileScene(false);
  for (const program of G.renderer.info.programs ?? []) program.getUniforms();
  postFx.warmUp();
}
