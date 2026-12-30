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
import type * as THREE from 'three';
import { postFx } from '../postfx/index.js';
import { G } from '../state.js';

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
  r.setRenderTarget(postFx.sceneRT);
  try {
    return asyncMode ? r.compileAsync(G.scene, G.camera) : r.compile(G.scene, G.camera);
  } finally {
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
  compileScene(false);
  for (const program of G.renderer.info.programs ?? []) program.getUniforms();
  postFx.warmUp();
}
