/* =========================================================================
 * ПОСТ-ЭФФЕКТЫ: БУФЕР СЦЕНЫ И МАСКА БАЙКА
 * -------------------------------------------------------------------------
 * Мир и мотоцикл рисуются в один буфер с общей глубиной. Байк помечает свои
 * видимые пиксели в трафарете, маска — один прямоугольник по этой пометке:
 * по ней размытие и лучи обходят байк.
 * ========================================================================= */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { G } from '../state.js';

/** Значение трафарета там, где виден байк. */
const BIKE_STENCIL = 1;

/**
 * Меш байка по ходу основного прохода помечает свои видимые пиксели в трафарете.
 * Материалы у байка с миром общие, поэтому пометка включается только на время его мешей.
 * Непрозрачные детали рисуются после мира: иначе то, что закроет байк, осталось бы помечено.
 */
export function markBikePixels(mesh: THREE.Mesh): void {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (materials.every((m) => !m.transparent)) mesh.renderOrder += 1;
  const prevBefore = mesh.onBeforeRender;
  const prevAfter = mesh.onAfterRender;
  mesh.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
    prevBefore.call(mesh, renderer, scene, camera, geometry, material, group);
    material.stencilWrite = true;
    material.stencilRef = BIKE_STENCIL;
    material.stencilZPass = THREE.ReplaceStencilOp;
  };
  mesh.onAfterRender = (renderer, scene, camera, geometry, material, group) => {
    material.stencilWrite = false;
    prevAfter.call(mesh, renderer, scene, camera, geometry, material, group);
  };
}

export class SceneBuffers {
  readonly scene = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: true,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearFilter,
  });
  readonly mask = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: true,
    stencilBuffer: true,
    magFilter: THREE.NearestFilter,
    minFilter: THREE.NearestFilter,
  });
  /** Маска: белым там, где байк пометил трафарет. Глубина и трафарет у буферов общие. */
  private readonly maskQuad = new FullScreenQuad(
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
  private readonly prevClear = new THREE.Color();

  constructor() {
    this.scene.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.scene.texture.name = 'BajajScene';
    this.mask.texture.generateMipmaps = false;
    this.mask.texture.name = 'BajajBikeMask';
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const { scene, mask } = this;
    const sameDepth = scene.width === w && scene.height === h && scene.depthTexture;
    scene.setSize(w, h);
    mask.setSize(w, h);
    if (sameDepth) return;
    const prevDepth = scene.depthTexture;
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type);
    depth.format = THREE.DepthStencilFormat;
    scene.depthTexture = depth;
    mask.depthTexture = depth;
    prevDepth?.dispose();
  }

  /** Мир (слой 0) и байк (слой 1) одним проходом. Тени обновляются только здесь. */
  drawScene(): void {
    const { renderer, camera } = G;
    renderer.shadowMap.autoUpdate = false;
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
    camera.layers.set(0);
    camera.layers.enable(1);
    renderer.setRenderTarget(this.scene);
    renderer.clear(true, true, true);
    renderer.render(G.scene, camera);
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(null);
    camera.layers.set(0);
  }

  drawBikeMask(): void {
    const { renderer } = G;
    renderer.getClearColor(this.prevClear);
    const prevAlpha = renderer.getClearAlpha();
    const prevAutoClear = renderer.autoClear;
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(this.mask);
    renderer.clear(true, false, false);
    renderer.autoClear = false;
    this.maskQuad.render(renderer);
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.prevClear, prevAlpha);
  }
}
