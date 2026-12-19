/* =========================================================================
 * РЕНДЕР: ПРОГРЕВ ШЕЙДЕРОВ
 * -------------------------------------------------------------------------
 * Компиляция заранее, чтобы ни один шейдер не собирался посреди езды.
 *
 *   G.warmAll()     — конец загрузки (main.js): вся сцена, включая скрытые
 *                     шаблоны, + пасы постобработки, синхронно, с линковкой;
 *   G.warmShaders() — после смены настроек графики (graphics.js): сцена
 *                     асинхронно, пока игрок в меню.
 *
 * Проверка: npm run frames — «шейдеров скомпилировано в езде» ≤ 2.
 * ========================================================================= */
import type * as THREE from 'three';
import { G } from '../state.js';

export function initWarmup(): void {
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
    const target = G.postFx?.sceneRT ?? null;
    const prevTarget = r.getRenderTarget();
    const prevLayers = G.camera.layers.mask;
    G.camera.layers.set(0);
    G.camera.layers.enable(1);
    const restore = revealHidden(G.scene);
    if (target) r.setRenderTarget(target);
    try {
      return asyncMode ? r.compileAsync(G.scene, G.camera) : r.compile(G.scene, G.camera);
    } finally {
      if (target) r.setRenderTarget(prevTarget);
      restore();
      G.camera.layers.mask = prevLayers;
    }
  }

  let warming = false;
  function warmShaders(): void {
    const r = G.renderer;
    if (!r || warming) return;
    if (typeof r.compileAsync === 'function') {
      warming = true;
      Promise.resolve(compileScene(true))
        .catch(() => {})
        .finally(() => {
          warming = false;
        });
    } else {
      compileScene(false);
    }
  }
  G.warmShaders = warmShaders;

  G.warmAll = () => {
    try {
      compileScene(false);
      for (const program of G.renderer.info.programs || []) program.getUniforms();
      if (G.postFx?.warmUp) G.postFx.warmUp();
    } catch {
      // Прогрев — только ускорение: без него игра работает, просто компилирует позже.
    }
  };
}
