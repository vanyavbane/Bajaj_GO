/* =========================================================================
 * РЕНДЕР: ОКРУЖЕНИЕ (ОТРАЖЕНИЯ НЕБА НА МАТЕРИАЛАХ)
 * -------------------------------------------------------------------------
 * Небо рисуется градиентом в маленький equirect-холст (256×128); на High/Ultra
 * PMREM обновляется одним генератором в двух чередующихся render target.
 * Пока один target используется материалами сцены, второй готовит следующий
 * снимок окружения; после успешной сборки активный target атомарно меняется.
 * ========================================================================= */
import * as THREE from 'three';
import { beginEnvironmentBlend, finishEnvironmentBlend, updateEnvironmentBlend } from './iblBlend.js';
import { G } from '../state.js';

const ENV_REPAINT_S = 0.5;
const ENV_PMREM_S = 4;
const ENV_PMREM_MIN_FRAMES = 120;
const ENV_STEP = 48;

const q = (v: number): number => Math.round(v * ENV_STEP);

type EnvironmentMode = 'off' | 'static' | 'pmrem';

export interface EnvironmentStats {
  repaints: number;
  pmremBuilds: number;
}

function context2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Нет 2D-контекста для окружения');
  return ctx;
}

const canvas = document.createElement('canvas');
canvas.width = 256;
canvas.height = 128;
const ctx = context2d(canvas);
const equirect = new THREE.CanvasTexture(canvas);
equirect.mapping = THREE.EquirectangularReflectionMapping;
equirect.colorSpace = THREE.SRGBColorSpace;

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
const pmremTargets: [THREE.WebGLCubeRenderTarget | null, THREE.WebGLCubeRenderTarget | null] = [null, null];
let activePmrem = -1;
let pmremKey = '';
let lastRepaint = -Infinity;
let lastPmrem = -Infinity;
let lastPmremFrame = -Infinity;
/** Сколько раз перерисовано окружение и пересобран PMREM — для npm run frames. */
export const environmentStats: EnvironmentStats = { repaints: 0, pmremBuilds: 0 };
const stats = environmentStats;

function repaint(): void {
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

function buildPmrem(now: number): void {
  try {
    if (!generator) {
      generator = new THREE.PMREMGenerator(G.renderer);
      generator.compileEquirectangularShader();
    }
    // Не перезаписываем текстуру, которую прямо сейчас читает сцена.
    // Два target создаются по требованию и затем переиспользуются по очереди.
    const previous = activePmrem >= 0 ? (pmremTargets[activePmrem]?.texture ?? null) : null;
    const writeIndex = activePmrem === 0 ? 1 : 0;
    const target = generator.fromEquirectangular(equirect, pmremTargets[writeIndex]);
    pmremTargets[writeIndex] = target;
    activePmrem = writeIndex;
    beginEnvironmentBlend(previous, target.texture, now);
    pmremKey = hold.painted;
    stats.pmremBuilds += 1;
    apply();
  } catch {
    // При ошибке сохраняем последний рабочий target и продолжаем показывать
    // прежнее окружение; следующая попытка произойдёт по обычному таймеру.
  }
}

function apply(): void {
  const active = activePmrem >= 0 ? pmremTargets[activePmrem] : null;
  G.scene.environment = mode === 'pmrem' && active ? active.texture : equirect;
}

function flush(now = performance.now() / 1000, force = false): void {
  updateEnvironmentBlend(now);
  // В режимах off и static (где Three.js кэширует equirect один раз) лишние 2D-перерисовки не нужны.
  if (mode !== 'pmrem') return;
  if (hold.key !== hold.painted && (force || now - lastRepaint >= ENV_REPAINT_S)) {
    lastRepaint = now;
    repaint();
  }
  const frame = G.renderer?.info.render.frame ?? 0;
  const hasPmrem = activePmrem >= 0 && pmremTargets[activePmrem] !== null;
  if (
    !hasPmrem ||
    (pmremKey !== hold.painted &&
      (force || (now - lastPmrem >= ENV_PMREM_S && frame - lastPmremFrame >= ENV_PMREM_MIN_FRAMES)))
  ) {
    lastPmrem = now;
    lastPmremFrame = frame;
    buildPmrem(now);
  }
}

export function paintEnvironment(top?: THREE.Color, mid?: THREE.Color, bot?: THREE.Color): void {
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

export function setEnvironmentMode(next: string): void {
  const want: EnvironmentMode = next === 'pmrem' ? 'pmrem' : next === 'off' ? 'off' : 'static';
  if (want === mode && (want !== 'pmrem' || (activePmrem >= 0 && pmremTargets[activePmrem]))) return;
  mode = want;
  if (mode === 'pmrem') flush(performance.now() / 1000, true);
  else finishEnvironmentBlend(activePmrem >= 0 ? (pmremTargets[activePmrem]?.texture ?? null) : null);
  apply();
}

/** Окружение сцены — ночное небо до первого кадра атмосферы. */
export function initEnvironment(): void {
  finishEnvironmentBlend(null);
  G.scene.environment = equirect;
  hold.top.set(0x121a30);
  hold.mid.set(0x1e2a44);
  hold.bot.set(0x2c3a58);
  hold.ground.copy(hold.bot).multiplyScalar(0.28);
  hold.key = 'init';
  repaint();
}
