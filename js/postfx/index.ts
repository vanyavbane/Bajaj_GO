import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { TexturePass } from 'three/examples/jsm/postprocessing/TexturePass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { G } from '../state.js';
import { BodycamPass } from './bodycam.js';
import { BrightnessPass } from './brightness.js';
import { GodRaysPass } from './godRays.js';
import { HDRPlusPass } from './hdr.js';
import { MotionBlurPass } from './motionBlur.js';
import { SharpenPass } from './sharpen.js';
import { detectWeakDevice, loadVisualSettings, visual } from './visual.js';
import { selectedBike } from '../catalog.js';
import { weather } from '../weather.js';
import { clamp, smoothstep } from '../engine/math.js';
import { frameStats } from '../loop/state.js';
import { sunBody, sunLight } from '../sky.js';
import { playerInTunnel } from '../roads/roof.js';
import { bodycamSettings, loadLevel } from '../render/graphicsState.js';

export let postFx: PostFx;

/* ===========================================================================
 * 18. ПОСТ-ЭФФЕКТЫ: MOTION BLUR И GOD RAYS (ЛУЧИ ОТ СОЛНЦА)
 * ---------------------------------------------------------------------------
 * Порядок рендера:
 *   Мир и мотоцикл в один буфер (глубина общая, байк закрывается геометрией)
 *   → яркость → HDR+ → резкость → GodRays → MotionBlur → OutputPass.
 *   Размытие и лучи не трогают пиксели байка: в основном проходе он помечает их
 *   в трафарете, маска — один прямоугольник по этой пометке. Яркость, резкость и HDR+ красят весь кадр. HUD — HTML.
 *
 * Важно: при рендере в render target (EffectComposer) three не применяет
 * tone mapping — его делает только OutputPass (финальный проход в canvas),
 * поэтому цветовая цепочка не удваивается.
 * ========================================================================= */
/** Значение трафарета там, где виден байк. */
const BIKE_STENCIL = 1;

/**
 * Меш байка по ходу основного прохода помечает свои видимые пиксели в трафарете.
 * Материалы у байка с миром общие, поэтому пометка включается только на время его мешей.
 * Непрозрачные детали рисуются после мира: иначе то, что закроет байк, осталось бы помечено.
 */
function markBikePixels(mesh: THREE.Mesh): void {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (materials.every((m) => !m.transparent)) mesh.renderOrder += 1;
  mesh.onBeforeRender = (_renderer, _scene, _camera, _geometry, material) => {
    material.stencilWrite = true;
    material.stencilRef = BIKE_STENCIL;
    material.stencilZPass = THREE.ReplaceStencilOp;
  };
  mesh.onAfterRender = (_renderer, _scene, _camera, _geometry, material) => {
    material.stencilWrite = false;
  };
}

/** Собирает композер и проходы постобработки. */
function createPostFx() {
  const weak = detectWeakDevice();
  loadVisualSettings(weak);

  const renderer = G.renderer;
  const scene = G.scene;
  const camera = G.camera;

  /* ---------- Слой 1: мотоцикл, кокпит и приборка ---------- */
  G.bikeRoot.traverse((obj) => {
    if (obj instanceof THREE.Light) return;
    obj.layers.set(1);
    if (obj instanceof THREE.Mesh) markBikePixels(obj);
  });
  // Свет должен освещать и мир (слой 0), и байк (слой 1).
  scene.traverse((obj) => {
    if (obj instanceof THREE.Light) obj.layers.enable(1);
  });
  if (sunLight) {
    // Байк в том же проходе, что и мир, и тоже пишет в карту теней.
    sunLight.shadow.camera.layers.enable(1);
  }
  camera.layers.set(0);

  /* ---------- Composer ---------- */
  const composer = new EffectComposer(renderer);
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: true,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearFilter,
  });
  sceneRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
  sceneRT.texture.name = 'BajajScene';
  const maskRT = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: true,
    stencilBuffer: true,
    magFilter: THREE.NearestFilter,
    minFilter: THREE.NearestFilter,
  });
  maskRT.texture.generateMipmaps = false;
  maskRT.texture.name = 'BajajBikeMask';
  // Маска: белым там, где байк пометил трафарет. Глубина и трафарет у буферов общие.
  const maskQuad = new FullScreenQuad(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      fog: false,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      stencilWrite: true,
      stencilWriteMask: 0,
      stencilFunc: THREE.EqualStencilFunc,
      stencilRef: BIKE_STENCIL,
    })
  );
  const prevClear = new THREE.Color();

  function attachSceneDepth(width: number, height: number): void {
    const depth = new THREE.DepthTexture(width, height, THREE.UnsignedInt248Type);
    depth.format = THREE.DepthStencilFormat;
    sceneRT.depthTexture = depth;
    maskRT.depthTexture = depth;
  }

  const scenePass = new TexturePass(sceneRT.texture);
  const brightnessPass = new BrightnessPass();
  const hdrPlusPass = new HDRPlusPass();
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.55, 0.88);
  bloomPass.enabled = false;
  const godRaysPass = new GodRaysPass();
  const motionBlurPass = new MotionBlurPass();
  const sharpenPass = new SharpenPass();
  const fxaaPass = new ShaderPass(FXAAShader);
  fxaaPass.enabled = false;
  const bodycamPass = new BodycamPass();
  const outputPass = new OutputPass();

  composer.addPass(scenePass);
  composer.addPass(brightnessPass);
  composer.addPass(hdrPlusPass);
  composer.addPass(bloomPass);
  composer.addPass(sharpenPass);
  composer.addPass(godRaysPass);
  composer.addPass(motionBlurPass);
  composer.addPass(bodycamPass);
  composer.addPass(fxaaPass);
  composer.addPass(outputPass);

  motionBlurPass.uniforms.tMask.value = maskRT.texture;
  godRaysPass.compositeMaterial.uniforms.tMask.value = maskRT.texture;

  let sceneReady = false;

  function applySize(): void {
    sceneReady = false;
    const pr = renderer.getPixelRatio();
    composer.setPixelRatio(pr);
    composer.setSize(innerWidth, innerHeight);
    const width = composer.renderTarget1.width;
    const height = composer.renderTarget1.height;
    const sameDepth = sceneRT.width === width && sceneRT.height === height && sceneRT.depthTexture;
    sceneRT.setSize(width, height);
    maskRT.setSize(width, height);
    if (!sameDepth) attachSceneDepth(width, height);
    bloomPass.setSize(width, height);
    bodycamPass.setSize(width, height);
    if (fxaaPass.material?.uniforms?.resolution) {
      fxaaPass.material.uniforms.resolution.value.set(1 / width, 1 / height);
    }
    motionBlurPass.uniforms.tMask.value = maskRT.texture;
    godRaysPass.compositeMaterial.uniforms.tMask.value = maskRT.texture;
  }

  /* ---------- Регулятор нагрузки (render/governor.ts) ---------- */
  // Уровень 1 / 0.5 / 0 решает регулятор; здесь он только смягчает эффекты.
  const setLoadLevel = (level: number): void => godRaysPass.setLowQuality(level < 1);

  /* ---------- Видимость солнца и плавное появление лучей ---------- */
  const sunWorld = new THREE.Vector3();
  const sunNdc = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const sunDir = new THREE.Vector3();
  let sunVisible = 0;

  function computeSunState(): { onScreen: boolean; target: number; tunnel: boolean } {
    if (!sunBody) return { onScreen: false, target: 0, tunnel: false };
    sunBody.getWorldPosition(sunWorld);
    sunNdc.copy(sunWorld).project(camera);

    camera.getWorldDirection(camDir);
    sunDir.copy(sunWorld).sub(camera.position);
    const inFront = sunDir.dot(camDir) > 0;
    const onScreen = inFront && sunNdc.z < 1 && Math.abs(sunNdc.x) <= 1.5 && Math.abs(sunNdc.y) <= 1.5;

    const inTunnel = playerInTunnel;
    const cloud = clamp(weather.cloud, 0, 1);
    const rain = clamp(weather.rain, 0, 1);
    // Ясное небо = 1, плотные тучи или дождь = 0.
    const clearSky = (1 - smoothstep(0.12, 0.55, cloud)) * (1 - smoothstep(0.04, 0.3, rain));
    // Высота солнца: ночью (и глубоко за горизонтом) лучей нет.
    const elevation = sunBody.visible ? smoothstep(-8, 6, sunWorld.y) : 0;
    const enabled = !!visual.godRays && visual.godRaysIntensity > 0.01;
    const target = enabled && onScreen && !inTunnel ? clearSky * elevation : 0;

    return { onScreen, target, tunnel: inTunnel };
  }

  /** Пасы постобработки под текущий кадр: включены ли и с какими параметрами. */
  function updatePasses(dt: number): void {
    const autoLevel = loadLevel;

    const paused = G.paused || G.uiModal;

    /* ---------- God Rays ---------- */
    const sunState = computeSunState();
    const fadeRate = sunState.tunnel || !sunState.onScreen ? 7.0 : 0.75;
    sunVisible += (sunState.target - sunVisible) * Math.min(1, dt * fadeRate);
    if (sunVisible < 0.001) sunVisible = 0;

    const gr = godRaysPass.uniforms;
    gr.uSunScreenUV.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5);
    if (sunLight) gr.uSunColor.value.copy(sunLight.color);
    gr.uIntensity.value = (visual.godRaysIntensity / 100) * autoLevel;
    gr.uLength.value = visual.godRaysLength / 100;
    gr.uSunVisible.value = sunVisible;
    const g = G.graphics;
    const postfxOn = g.postfx !== false;
    godRaysPass.enabled =
      postfxOn &&
      !!visual.godRays &&
      visual.godRaysIntensity > 0.01 &&
      autoLevel > 0 &&
      sunVisible > 0.01 &&
      sunState.onScreen;

    /* ---------- Motion Blur ---------- */
    const maxSpeed = (frameStats && frameStats.maxSpeed) || 120;
    const speedRatio = paused ? 0 : clamp((G.speed || 0) / Math.max(1, maxSpeed), 0, 1);
    const mb = motionBlurPass.uniforms;
    mb.uSpeedRatio.value = speedRatio;
    mb.uIntensity.value = (visual.motionBlurIntensity / 100) * autoLevel;
    mb.uComfort.value = visual.motionBlurComfort ? 1 : 0;
    motionBlurPass.enabled =
      postfxOn && !!visual.motionBlur && visual.motionBlurIntensity > 0.01 && autoLevel > 0 && speedRatio > 0.01;

    /* ---------- Bloom / FXAA / мастер-тумблер ---------- */
    bloomPass.enabled = postfxOn && !!g.bloom && autoLevel >= 1;
    if (bloomPass.enabled) {
      bloomPass.strength = 0.26;
      bloomPass.radius = 0.55;
      bloomPass.threshold = 0.82;
    }
    fxaaPass.enabled = postfxOn && !!g.fxaa && autoLevel >= 0.5;
    if (!postfxOn) {
      brightnessPass.enabled = false;
      hdrPlusPass.enabled = false;
      sharpenPass.enabled = false;
    }

    /* ---------- Bodycam ---------- */
    const bc = bodycamSettings;
    const walker = isWalkerBike(selectedBike());
    const bcOn = postfxOn && bc.enabled && !walker && (bc.firstPerson || G.cameraMode === 'cockpit');
    bodycamPass.enabled = bcOn;
    if (bcOn) {
      bodycamPass.uniforms.uTime.value += dt;
      bodycamPass.uniforms.uDistortion.value = clamp((bc.distortion || 0) / 100, 0, 1);
      bodycamPass.uniforms.uVignette.value = clamp((bc.vignette || 0) / 100, 0, 1);
      bodycamPass.uniforms.uGrain.value = clamp((bc.grain || 0) / 100, 0, 1);
      bodycamPass.uniforms.uColor.value = clamp((bc.color || 0) / 100, 0, 1);
      bodycamPass.uniforms.uStrength.value = 1;
    }
  }

  /** Мир и байк в один буфер, маска байка, затем цепочка постобработки. */
  function renderComposited(): void {
    const worldStill = !!(G.paused || G.uiModal);
    const shadowReady = !renderer.shadowMap.enabled || !!(sunLight && sunLight.shadow.map);
    if (worldStill && sceneReady && shadowReady) {
      composer.render();
      camera.layers.set(0);
      return;
    }

    renderer.shadowMap.autoUpdate = false;
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;

    camera.layers.set(0);
    camera.layers.enable(1);
    renderer.setRenderTarget(sceneRT);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(null);

    const protectBike = godRaysPass.enabled || motionBlurPass.enabled;
    if (protectBike) {
      renderer.getClearColor(prevClear);
      const prevAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 1);
      renderer.setRenderTarget(maskRT);
      renderer.clear(true, false, false);
      const prevAutoClear = renderer.autoClear;
      renderer.autoClear = false;
      maskQuad.render(renderer);
      renderer.autoClear = prevAutoClear;
      renderer.setRenderTarget(null);
      renderer.setClearColor(prevClear, prevAlpha);
    }

    sceneReady = true;
    composer.render();
    camera.layers.set(0);
  }

  /**
   * Прогрев: все пасы один раз включены и прогнаны, чтобы их шейдеры
   * скомпилировались при загрузке, а не на первом кадре заезда (motion blur
   * включается от скорости, лучи — от солнца: раньше это был фриз в езде).
   */
  function warmUp(): void {
    const passes = composer.passes;
    const was = passes.map((pass) => pass.enabled);
    try {
      for (const pass of passes) pass.enabled = true;
      composer.render(0);
    } finally {
      passes.forEach((pass, i) => {
        pass.enabled = was[i];
      });
    }
  }

  return {
    sceneRT,
    composer,
    scenePass,
    brightnessPass,
    hdrPlusPass,
    bloomPass,
    godRaysPass,
    motionBlurPass,
    sharpenPass,
    fxaaPass,
    bodycamPass,
    outputPass,
    updatePasses,
    renderComposited,
    warmUp,
    /** Буферы и пасы под новый размер окна и DPR. */
    applySize,
    /** Уровень регулятора 1 / 0.5 / 0 смягчает дорогие эффекты. */
    setLoadLevel,
    weak,
  };
}

export type PostFx = ReturnType<typeof createPostFx>;

export function initPostFx(): void {
  postFx = createPostFx();
}
