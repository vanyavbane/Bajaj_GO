/* ===========================================================================
 * ПОСТ-ЭФФЕКТЫ
 * ---------------------------------------------------------------------------
 * Порядок рендера:
 *   Мир и мотоцикл в один буфер (sceneBuffers.ts; глубина общая)
 *   → затенение из глубины → яркость → HDR+ → свечение → резкость →
 *   лучи солнца → размытие → бодикам → FXAA. Проходы гоняет chain.ts:
 *   последний включённый пишет на экран.
 *   Размытие и лучи не трогают пиксели байка. HUD — HTML.
 *
 * Важно: при рендере в буфер three не применяет tone mapping — его делает только
 * проход, который пишет на экран, поэтому цветовая цепочка не удваивается.
 *
 * Яркость, HDR+ и резкость настраивает graphics.ts при смене настроек,
 * остальные пасы — updatePasses каждый кадр.
 * ========================================================================= */
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { selectedBike } from '../catalog.js';
import { aoSamplesFor } from '../engine/graphics/quality.js';
import { clamp } from '../engine/math.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { frameStats } from '../loop/state.js';
import { bodycamSettings, loadLevel } from '../render/graphicsState.js';
import { sunLight } from '../sky.js';
import { G } from '../state.js';
import { AoPass } from './ao.js';
import { BodycamPass } from './bodycam.js';
import { BrightnessPass } from './brightness.js';
import { PassChain } from './chain.js';
import { FxaaPass } from './fxaa.js';
import { GodRaysPass } from './godRays.js';
import { HDRPlusPass } from './hdr.js';
import { MotionBlurPass } from './motionBlur.js';
import { SceneBuffers, markBikePixels } from './sceneBuffers.js';
import { SharpenPass } from './sharpen.js';
import { SoftParticlesPass } from './softParticles.js';
import { updateSunRays } from './sunRays.js';
import { detectWeakDevice, loadVisualSettings, visual } from './visual.js';

/** Мир — слой 0, байк с кокпитом — слой 1; свет и тени — на обоих. */
function assignLayers(): void {
  G.bikeRoot.traverse((obj) => {
    if (obj instanceof THREE.Light) return;
    obj.layers.set(1);
    if (obj instanceof THREE.Mesh) markBikePixels(obj);
  });
  G.scene.traverse((obj) => {
    if (obj instanceof THREE.Light) obj.layers.enable(1);
  });
  sunLight.shadow.camera.layers.enable(1);
  G.camera.layers.set(0);
}

class PostFx {
  readonly weak = detectWeakDevice();
  readonly aoPass = new AoPass();
  readonly brightnessPass = new BrightnessPass();
  readonly hdrPlusPass = new HDRPlusPass();
  readonly sharpenPass = new SharpenPass();
  private readonly buffers = new SceneBuffers();
  private readonly softParticlesPass = new SoftParticlesPass();
  private readonly bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.26, 0.55, 0.82);
  private readonly godRaysPass = new GodRaysPass();
  private readonly motionBlurPass = new MotionBlurPass();
  private readonly bodycamPass = new BodycamPass();
  private readonly fxaaPass = new FxaaPass();
  private readonly chain = new PassChain(this.buffers.scene, [
    this.softParticlesPass,
    this.aoPass,
    this.brightnessPass,
    this.hdrPlusPass,
    this.bloomPass,
    this.sharpenPass,
    this.godRaysPass,
    this.motionBlurPass,
    this.bodycamPass,
    this.fxaaPass,
  ]);
  private readonly sizeScratch = new THREE.Vector2();
  private lastWidth = 0;
  private lastHeight = 0;
  /** В буфере сцены есть кадр: на паузе его можно не перерисовывать. */
  private sceneReady = false;
  /** Замер (js/perf/): кадр без единого эффекта, шейдеры при этом те же. */
  bare = false;

  constructor() {
    loadVisualSettings(this.weak);
    assignLayers();
    const mask = this.buffers.mask.texture;
    this.motionBlurPass.uniforms.tMask.value = mask;
    this.godRaysPass.compositeMaterial.uniforms.tMask.value = mask;
  }

  /** Цель основного прохода: ключ шейдера зависит от неё, прогрев компилирует в неё же. */
  get sceneRT(): THREE.WebGLRenderTarget {
    return this.buffers.scene;
  }

  /** Эффекты: всё между кадром сцены и выводом на экран. */
  get effects() {
    return this.chain.passes;
  }

  /** Сбрасывает кэш паузы: следующий кадр перерисует сцену в буфер. */
  invalidateScene(): void {
    this.sceneReady = false;
  }

  /** Буферы и пасы под новый размер окна и DPR. */
  applySize(): void {
    this.sceneReady = false;
    const { x: width, y: height } = G.renderer.getDrawingBufferSize(this.sizeScratch);
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.lastWidth && h === this.lastHeight) return;
    this.lastWidth = w;
    this.lastHeight = h;
    this.buffers.setSize(w, h);
    this.chain.setSize(w, h);
    this.aoPass.setDepth(this.buffers.scene.depthTexture);
  }

  /** Уровень регулятора 1 / 0.5 / 0 (render/governor.ts) смягчает дорогие эффекты. */
  setLoadLevel(level: number): void {
    this.godRaysPass.setLowQuality(level < 1);
  }

  /** Пасы под текущий кадр: включены ли и с какими параметрами. */
  updatePasses(dt: number): void {
    const { postfx, bloom, fxaa } = G.graphics;
    updateSunRays(this.godRaysPass, dt, postfx);
    this.softParticlesPass.enabled = G.scene.children.some(
      (object) => object.visible && object.layers.isEnabled(2)
    );
    this.updateMotionBlur(postfx);
    this.updateBodycam(dt, postfx);
    this.bloomPass.enabled = postfx && bloom && loadLevel >= 1;
    this.fxaaPass.enabled = postfx && fxaa && loadLevel >= 0.5;
    this.updateAo(postfx);
    if (this.bare) for (const pass of this.effects) pass.enabled = false;
  }

  /**
   * Затенение: medium и выше (ключ `ao` в настройках), при просадке FPS —
   * выключается. Образцы: 16 на среднем, 32 на high/ultra. Матрицы камеры и
   * карта глубины привязываются каждый кадр: FOV и размер буфера меняются.
   */
  private updateAo(postfxOn: boolean): void {
    const depth = this.buffers.scene.depthTexture;
    const on = postfxOn && G.graphics.ao && loadLevel >= 0.5 && depth != null;
    this.aoPass.enabled = on;
    if (!on) return;
    this.aoPass.uniforms.uSamples.value = loadLevel < 1 ? 16 : aoSamplesFor(G.graphics);
    const size = G.renderer.getDrawingBufferSize(this.sizeScratch);
    this.aoPass.updateCamera(G.camera, size.x, size.y);
    this.aoPass.setDepth(depth);
  }

  private updateMotionBlur(postfxOn: boolean): void {
    const still = G.paused || G.uiModal;
    const speedRatio = still ? 0 : clamp(G.speed / Math.max(1, frameStats?.maxSpeed || 120), 0, 1);
    const u = this.motionBlurPass.uniforms;
    u.uSpeedRatio.value = speedRatio;
    u.uIntensity.value = (visual.motionBlurIntensity / 100) * loadLevel;
    u.uComfort.value = visual.motionBlurComfort ? 1 : 0;
    this.motionBlurPass.enabled =
      postfxOn && visual.motionBlur && visual.motionBlurIntensity > 0.01 && loadLevel > 0 && speedRatio > 0.01;
  }

  private updateBodycam(dt: number, postfxOn: boolean): void {
    const cfg = bodycamSettings;
    const firstPerson = cfg.firstPerson || G.cameraMode === 'cockpit';
    this.bodycamPass.enabled = postfxOn && cfg.enabled && firstPerson && !isWalkerBike(selectedBike());
    if (!this.bodycamPass.enabled) return;
    const u = this.bodycamPass.uniforms;
    u.uTime.value += dt;
    u.uDistortion.value = clamp(cfg.distortion / 100, 0, 1);
    u.uVignette.value = clamp(cfg.vignette / 100, 0, 1);
    u.uGrain.value = clamp(cfg.grain / 100, 0, 1);
    u.uColor.value = clamp(cfg.color / 100, 0, 1);
    u.uStrength.value = 1;
  }

  /** Мир и байк в один буфер, маска байка, затем цепочка постобработки. */
  renderComposited(): void {
    const still = G.paused || G.uiModal;
    const shadowReady = !G.renderer.shadowMap.enabled || sunLight.shadow.map != null;
    if (!still || !this.sceneReady || !shadowReady) {
      this.buffers.drawScene();
      if (this.godRaysPass.enabled || this.motionBlurPass.enabled) this.buffers.drawBikeMask();
      this.sceneReady = true;
    }
    this.chain.render(G.renderer);
  }

  /** Кадр с текущей камеры — в чужой холст, растянутый под его размер. Сам экран перерисует следующий кадр. */
  snapshot(canvas: HTMLCanvasElement): void {
    this.sceneReady = false;
    this.renderComposited();
    this.sceneReady = false;
    canvas.getContext('2d')?.drawImage(G.renderer.domElement, 0, 0, canvas.width, canvas.height);
  }

  /** Прогрев: шейдеры всех проходов и маски байка собираются при загрузке, а не в езде. */
  warmUp(): void {
    this.buffers.drawBikeMask();
    this.chain.warmUp(G.renderer);
  }
}

export let postFx: PostFx;

export function initPostFx(): void {
  postFx = new PostFx();
}
