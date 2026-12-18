/* =========================================================================
 * РЕНДЕР: ОКРУЖЕНИЕ (ОТРАЖЕНИЯ НЕБА НА МАТЕРИАЛАХ)
 * -------------------------------------------------------------------------
 * Небо рисуется градиентом в маленький equirect-холст (256×128); его видят
 * хром, стекло, мокрая дорога. На High/Ultra из него строится PMREM — более
 * мягкие и правильные отражения, но построение стоит ~6 мс процессора и
 * несколько проходов видеокарты.
 *
 * Атмосфера зовёт paintEnvironment каждый кадр, а цвет неба меняется почти
 * каждый кадр (время суток, смешение биомов, дождь). Раньше на каждый такой
 * сдвиг PMREM пересобирался заново с новыми текстурами — 2 кадра из 3 на High.
 * Теперь:
 *   - цвета округляются до 1/48: микросдвиги не считаются изменением;
 *   - холст перерисовывается не чаще ENV_REPAINT_S;
 *   - PMREM пересобирается не чаще ENV_PMREM_S, одним генератором и в тот же
 *     render target — без выделения памяти и без смены текстуры у материалов.
 * Последний цвет не теряется: «грязный» флаг дождётся своего окна.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';

/** Перерисовка холста неба не чаще, с. */
const ENV_REPAINT_S = 0.5;
/** Пересборка PMREM не чаще, с. */
const ENV_PMREM_S = 2;
/** Шаг округления цвета неба (на канал). */
const ENV_STEP = 48;

const q = (v) => Math.round(v * ENV_STEP);

export function initEnvironment() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  G.scene.environment = equirect;

  const hold = {
    top: new THREE.Color(),
    mid: new THREE.Color(),
    bot: new THREE.Color(),
    ground: new THREE.Color(),
    key: '',
    painted: '',
  };
  let mode = 'static';
  /** @type {THREE.PMREMGenerator | null} */
  let generator = null;
  /** @type {THREE.WebGLRenderTarget | null} */
  let pmrem = null;
  let pmremKey = '';
  let lastRepaint = -Infinity;
  let lastPmrem = -Infinity;
  const stats = { repaints: 0, pmremBuilds: 0 };

  function repaint() {
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, hold.top.getStyle());
    g.addColorStop(0.4, hold.mid.getStyle());
    g.addColorStop(0.5, hold.bot.getStyle());
    g.addColorStop(0.56, hold.ground.getStyle());
    g.addColorStop(1, '#0b0e14');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    equirect.needsUpdate = true;
    hold.painted = hold.key;
    stats.repaints += 1;
  }

  function buildPmrem() {
    if (!G.renderer) return;
    try {
      if (!generator) {
        generator = new THREE.PMREMGenerator(G.renderer);
        generator.compileEquirectangularShader();
      }
      // Тот же render target: текстура у материалов не меняется, памяти не выделяем.
      pmrem = generator.fromEquirectangular(equirect, pmrem);
      pmremKey = hold.painted;
      stats.pmremBuilds += 1;
    } catch {
      pmrem = null;
    }
  }

  function apply() {
    G.scene.environment = mode === 'pmrem' && pmrem ? pmrem.texture : equirect;
  }

  /** Обновить по времени: перерисовать холст и PMREM, если цвет сменился и окно прошло. */
  function flush(now = performance.now() / 1000, force = false) {
    if (hold.key !== hold.painted && (force || now - lastRepaint >= ENV_REPAINT_S)) {
      lastRepaint = now;
      repaint();
    }
    if (mode === 'pmrem' && (!pmrem || (pmremKey !== hold.painted && (force || now - lastPmrem >= ENV_PMREM_S)))) {
      lastPmrem = now;
      const had = !!pmrem;
      buildPmrem();
      if (!had) apply();
    }
  }

  /** Цвета неба на этот кадр. Дёшево: дальше округления не идёт, если ничего не сменилось. */
  function paintEnvironment(top, mid, bot) {
    if (top && mid && bot) {
      const key = `${q(top.r)},${q(top.g)},${q(top.b)}|${q(mid.r)},${q(mid.g)},${q(mid.b)}|${q(bot.r)},${q(bot.g)},${q(bot.b)}`;
      if (key !== hold.key) {
        hold.key = key;
        hold.top.copy(top);
        hold.mid.copy(mid);
        hold.bot.copy(bot);
        hold.ground.copy(bot).multiplyScalar(0.28);
      }
    }
    flush();
  }

  /** 'pmrem' (High/Ultra) или 'static'. Переключается только из настроек, не на ходу. */
  function setEnvironmentMode(next) {
    const want = next === 'pmrem' ? 'pmrem' : 'static';
    if (want === mode && (want !== 'pmrem' || pmrem)) return;
    mode = want;
    if (mode === 'pmrem') flush(performance.now() / 1000, true);
    apply();
  }

  hold.top.set(0x121a30);
  hold.mid.set(0x1e2a44);
  hold.bot.set(0x2c3a58);
  hold.ground.copy(hold.bot).multiplyScalar(0.28);
  hold.key = 'init';
  repaint();

  G.paintEnvironment = paintEnvironment;
  G.setEnvironmentMode = setEnvironmentMode;
  /** Для отладки: сколько раз перерисовано небо и собран PMREM. */
  G.environmentStats = stats;
}
