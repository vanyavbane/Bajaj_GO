/* ===========================================================================
 * ПОСТ-ЭФФЕКТЫ
 * ---------------------------------------------------------------------------
 * Порядок рендера:
 *   Мир и мотоцикл в один буфер (sceneBuffers.ts; глубина общая)
 *   → яркость → HDR+ → свечение → резкость → лучи солнца → размытие →
 *   бодикам → FXAA → OutputPass.
 *   Размытие и лучи не трогают пиксели байка. HUD — HTML.
 *
 * Важно: при рендере в render target (EffectComposer) three не применяет
 * tone mapping — его делает только OutputPass (финальный проход в canvas),
 * поэтому цветовая цепочка не удваивается.
 *
 * Яркость, HDR+ и резкость настраивает graphics.ts при смене настроек,
 * остальные пасы — updatePasses каждый кадр.
 * ========================================================================= */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { TexturePass } from 'three/examples/jsm/postprocessing/TexturePass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { selectedBike } from '../catalog.js';
import { clamp } from '../engine/math.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { frameStats } from '../loop/state.js';
import { bodycamSettings, loadLevel } from '../render/graphicsState.js';
import { sunLight } from '../sky.js';
import { G } from '../state.js';
import { BodycamPass } from './bodycam.js';
import { BrightnessPass } from './brightness.js';
import { GodRaysPass } from './godRays.js';
import { HDRPlusPass } from './hdr.js';
import { MotionBlurPass } from './motionBlur.js';
import { SceneBuffers, markBikePixels } from './sceneBuffers.js';
import { SharpenPass } from './sharpen.js';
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
  readonly brightnessPass = new BrightnessPass();
  readonly hdrPlusPass = new HDRPlusPass();
  readonly sharpenPass = new SharpenPass();
  private readonly buffers = new SceneBuffers();
  private readonly composer = new EffectComposer(G.renderer);
  private readonly bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.26, 0.55, 0.82);
  private readonly godRaysPass = new GodRaysPass();
  private readonly motionBlurPass = new MotionBlurPass();
  private readonly bodycamPass = new BodycamPass();
  private readonly fxaaPass = new ShaderPass(FXAAShader);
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
    for (const pass of [
      new TexturePass(this.buffers.scene.texture),
      this.brightnessPass,
      this.hdrPlusPass,
      this.bloomPass,
      this.sharpenPass,
      this.godRaysPass,
      this.motionBlurPass,
      this.bodycamPass,
      this.fxaaPass,
      new OutputPass(),
    ]) {
      this.composer.addPass(pass);
    }
  }

  /** Цель основного прохода: ключ шейдера зависит от неё, прогрев компилирует в неё же. */
  get sceneRT(): THREE.WebGLRenderTarget {
    return this.buffers.scene;
  }

  /** Эффекты: всё между кадром сцены и выводом на экран. */
  get effects() {
    return this.composer.passes.slice(1, -1);
  }

  /** Буферы и пасы под новый размер окна и DPR. */
  applySize(): void {
    this.sceneReady = false;
    const { composer } = this;
    composer.setPixelRatio(G.renderer.getPixelRatio());
    composer.setSize(innerWidth, innerHeight);
    const { width, height } = composer.renderTarget1;
    this.buffers.setSize(width, height);
    this.bloomPass.setSize(width, height);
    this.bodycamPass.setSize(width, height);
    this.fxaaPass.material.uniforms.resolution.value.set(1 / width, 1 / height);
  }

  /** Уровень регулятора 1 / 0.5 / 0 (render/governor.ts) смягчает дорогие эффекты. */
  setLoadLevel(level: number): void {
    this.godRaysPass.setLowQuality(level < 1);
  }

  /** Пасы под текущий кадр: включены ли и с какими параметрами. */
  updatePasses(dt: number): void {
    const { postfx, bloom, fxaa } = G.graphics;
    updateSunRays(this.godRaysPass, dt, postfx);
    this.updateMotionBlur(postfx);
    this.updateBodycam(dt, postfx);
    this.bloomPass.enabled = postfx && bloom && loadLevel >= 1;
    this.fxaaPass.enabled = postfx && fxaa && loadLevel >= 0.5;
    if (this.bare) for (const pass of this.effects) pass.enabled = false;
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
    this.composer.render();
  }

  /**
   * Прогрев: все пасы один раз включены и прогнаны, чтобы их шейдеры
   * скомпилировались при загрузке, а не на первом кадре заезда (размытие
   * включается от скорости, лучи — от солнца: раньше это был фриз в езде).
   */
  warmUp(): void {
    const { passes } = this.composer;
    const was = passes.map((pass) => pass.enabled);
    try {
      for (const pass of passes) pass.enabled = true;
      this.composer.render(0);
    } finally {
      passes.forEach((pass, i) => {
        pass.enabled = was[i] ?? true;
      });
    }
  }
}

export let postFx: PostFx;

export function initPostFx(): void {
  postFx = new PostFx();
}
