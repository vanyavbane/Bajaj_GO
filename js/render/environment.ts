/* =========================================================================
 * РЕНДЕР: ОКРУЖЕНИЕ (ОТРАЖЕНИЯ НЕБА НА МАТЕРИАЛАХ)
 * -------------------------------------------------------------------------
 * Небо рисуется градиентом в маленький equirect-холст (256×128); на High/Ultra
 * из него строится PMREM не чаще ENV_PMREM_S одним генератором и в тот же
 * render target (без выделения памяти и без смены текстуры у материалов).
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';

const ENV_REPAINT_S = 0.5;
const ENV_PMREM_S = 2;
const ENV_STEP = 48;

const q = (v: number): number => Math.round(v * ENV_STEP);

export type EnvironmentMode = 'pmrem' | 'static';

export interface EnvironmentStats {
  repaints: number;
  pmremBuilds: number;
}

export function initEnvironment(): void {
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
  let mode: EnvironmentMode = 'static';
  let generator: THREE.PMREMGenerator | null = null;
  let pmrem: THREE.WebGLRenderTarget | null = null;
  let pmremKey = '';
  let lastRepaint = -Infinity;
  let lastPmrem = -Infinity;
  const stats: EnvironmentStats = { repaints: 0, pmremBuilds: 0 };

  function repaint(): void {
    if (!ctx) return;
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

  function buildPmrem(): void {
    if (!G.renderer) return;
    try {
      if (!generator) {
        generator = new THREE.PMREMGenerator(G.renderer);
        generator.compileEquirectangularShader();
      }
      pmrem = generator.fromEquirectangular(equirect, (pmrem ?? undefined) as unknown as THREE.WebGLCubeRenderTarget | undefined);
      pmremKey = hold.painted;
      stats.pmremBuilds += 1;
    } catch {
      pmrem = null;
    }
  }

  function apply(): void {
    G.scene.environment = mode === 'pmrem' && pmrem ? pmrem.texture : equirect;
  }

  function flush(now = performance.now() / 1000, force = false): void {
    if (hold.key !== hold.painted && (force || now - lastRepaint >= ENV_REPAINT_S)) {
      lastRepaint = now;
      repaint();
    }
    if (mode === 'pmrem' && (!pmrem || (pmremKey !== hold.painted && (force || now - lastPmrem >= ENV_PMREM_S)))) {
      lastPmrem = now;
      const had = Boolean(pmrem);
      buildPmrem();
      if (!had) apply();
    }
  }

  function paintEnvironment(top?: THREE.Color, mid?: THREE.Color, bot?: THREE.Color): void {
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

  function setEnvironmentMode(next: string): void {
    const want: EnvironmentMode = next === 'pmrem' ? 'pmrem' : 'static';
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
  G.environmentStats = stats;
}
