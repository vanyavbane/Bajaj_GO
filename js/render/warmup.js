/* =========================================================================
 * РЕНДЕР: ПРОГРЕВ ШЕЙДЕРОВ
 * -------------------------------------------------------------------------
 * Компиляция заранее, чтобы ни один шейдер не собирался посреди езды (замер
 * до этого: 1.45 с на кадр при смене графики, 40–60 мс при первом съезде).
 *
 *   G.warmAll()     — конец загрузки (main.js): вся сцена, включая скрытые
 *                     шаблоны, + пасы постобработки, синхронно, с линковкой;
 *   G.warmShaders() — после смены настроек графики (graphics.js): сцена
 *                     асинхронно, пока игрок в меню.
 *
 * Проверка: npm run frames — «шейдеров скомпилировано в езде» ≤ 2.
 * ========================================================================= */
import { G } from '../state.js';

export function initWarmup() {

  /*
   * renderer.compile обходит только видимое (traverseVisible). Скрытые
   * шаблоны — табличка и спрайты съезда, запасные машины, варианты байка —
   * иначе компилируются в кадре, где впервые появились (замер: 40–60 мс
   * посреди езды). На время компиляции показываем их. Источники света не
   * трогаем: число ламп входит в ключ шейдера, лишняя лампа — не тот шейдер.
   */
  function revealHidden(scene) {
    const shown = [];
    scene.traverse((o) => {
      if (o.visible || o.isLight) return;
      let hasLight = false;
      o.traverse((c) => { if (c.isLight) hasLight = true; });
      if (hasLight) return;
      o.visible = true;
      shown.push(o);
    });
    return () => { for (const o of shown) o.visible = false; };
  }

  /**
   * compile / compileAsync со скрытыми шаблонами; материалы собираются
   * синхронно. Цель — буфер сцены постобработки: в ключ шейдера входят
   * цветовое пространство и тонмаппинг вывода, а сцена рисуется не на экран,
   * а в sceneRT (linear, без тонмаппинга). Скомпилированное под экран в
   * езде не пригодилось бы.
   */
  function compileScene(async) {
    const r = G.renderer;
    const target = G.postFx && G.postFx.sceneRT;
    const prevTarget = r.getRenderTarget();
    const prevLayers = G.camera.layers.mask;
    // Как в renderComposited: мир (слой 0) и байк (слой 1).
    G.camera.layers.set(0);
    G.camera.layers.enable(1);
    const restore = revealHidden(G.scene);
    if (target) r.setRenderTarget(target);
    try {
      return async ? r.compileAsync(G.scene, G.camera) : r.compile(G.scene, G.camera);
    } finally {
      if (target) r.setRenderTarget(prevTarget);
      restore();
      G.camera.layers.mask = prevLayers;
    }
  }

  let warming = false;
  function warmShaders() {
    const r = G.renderer;
    if (!r || warming) return;
    if (typeof r.compileAsync === 'function') {
      warming = true;
      compileScene(true).catch(() => {}).finally(() => { warming = false; });
    } else {
      compileScene(false);
    }
  }
  G.warmShaders = warmShaders;

  /**
   * Полный прогрев: вызывается в конце загрузки (main.js), когда в сцене уже
   * свет, атмосфера и все пулы. Раньше — часть шейдеров собралась бы под
   * другой набор ламп и перекомпилировалась в первом кадре.
   */
  G.warmAll = () => {
    try {
      compileScene(false);
      // compile только отдаёт шейдеры драйверу; линковка доводится при первом
      // обращении к программе — без этого оно случается в кадре, где объект
      // впервые виден (замер: 3 программы съезда, ~50 мс на 144-м кадре).
      // getUniforms опрашивает программу и дожидается линковки здесь, в меню.
      for (const program of G.renderer.info.programs || []) program.getUniforms();
      if (G.postFx && G.postFx.warmUp) G.postFx.warmUp();
    } catch {
      // Прогрев — только ускорение: без него игра работает, просто компилирует позже.
    }
  };
}
