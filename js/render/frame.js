/* =========================================================================
 * РЕНДЕР: КАДР
 * -------------------------------------------------------------------------
 * Единственная точка входа отрисовки (G.renderFrame), порядок шагов:
 *
 *   1. регулятор нагрузки  — render/governor.js: FPS → уровень 1 / 0.5 / 0;
 *   2. пасы постобработки  — postfx/index.js updatePasses: что включено;
 *   3. зеркало мокрой дороги — roadReflection.js: свой RT, до основного кадра;
 *   4. мир + байк + пост    — postfx/index.js renderComposited.
 *
 * Окружение (PMREM) обновляет атмосфера через render/environment.js — не
 * чаще раза в пару секунд. Если что-то тормозит, смотреть по шагам:
 * G.frameProfile держит время каждого шага последнего кадра.
 * ========================================================================= */
import { G } from '../state.js';

export function initFrame() {
  const profile = { governor: 0, passes: 0, reflection: 0, render: 0, total: 0 };
  G.frameProfile = profile;

  function renderFrame(dt) {
    const t0 = performance.now();
    if (G.updateGovernor) G.updateGovernor(dt);
    const t1 = performance.now();
    G.postFx.updatePasses(dt);
    const t2 = performance.now();
    if (G.updateRoadReflection) G.updateRoadReflection(dt);
    const t3 = performance.now();
    G.postFx.renderComposited();
    const t4 = performance.now();
    profile.governor = t1 - t0;
    profile.passes = t2 - t1;
    profile.reflection = t3 - t2;
    profile.render = t4 - t3;
    profile.total = t4 - t0;
  }

  G.renderFrame = renderFrame;

  /**
   * Компиляция шейдеров заранее. При загрузке — материалы сцены и все пасы
   * постобработки; после смены настроек графики (тени, окружение) — сцена
   * асинхронно, пока игрок в меню. Иначе первый кадр с новым набором
   * определений компилируется прямо в езде: замер дал 1.45 с на один кадр.
   */
  let warming = false;
  function warmShaders() {
    const r = G.renderer;
    if (!r || warming) return;
    if (typeof r.compileAsync === 'function') {
      warming = true;
      r.compileAsync(G.scene, G.camera).catch(() => {}).finally(() => { warming = false; });
    } else {
      r.compile(G.scene, G.camera);
    }
  }
  G.warmShaders = warmShaders;

  try {
    G.renderer.compile(G.scene, G.camera);
    if (G.postFx && G.postFx.warmUp) G.postFx.warmUp();
  } catch {
    // Прогрев — только ускорение: без него игра работает, просто компилирует позже.
  }
}
