/* =========================================================================
 * ПОСТ-ЭФФЕКТЫ: SOFT PARTICLES
 * -------------------------------------------------------------------------
 * Прозрачные частицы рисуются отдельным слоем поверх готовой глубины сцены.
 * Шейдеры самих частиц мягко гасят альфу у пересечений с геометрией мира.
 * ========================================================================= */
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { G } from '../state.js';

const COMPOSITE_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tParticles;
  varying vec2 vUv;
  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    vec4 particles = texture2D(tParticles, vUv);
    // В render target прозрачный слой хранит RGB уже с учётом alpha blending.
    gl_FragColor = vec4(base.rgb * (1.0 - particles.a) + particles.rgb, base.a);
  }
`;

export class SoftParticlesPass extends Pass {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  private readonly material = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      tParticles: { value: this.target.texture },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: COMPOSITE_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly quad = new FullScreenQuad(this.material);
  private readonly clearColor = new THREE.Color();

  constructor() {
    super();
    this.enabled = false;
    this.needsSwap = true;
    this.target.texture.name = 'BajajSoftParticles';
  }

  setSize(width: number, height: number): void {
    this.target.setSize(Math.max(1, width), Math.max(1, height));
  }

  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    const { scene, camera } = G;
    const { near, far } = camera;
    const previousLayerMask = camera.layers.mask;
    const previousAutoClear = renderer.autoClear;
    const previousTarget = renderer.getRenderTarget();
    renderer.getClearColor(this.clearColor);
    const previousAlpha = renderer.getClearAlpha();

    // Only objects explicitly assigned to layer 2 enter this pass.
    camera.layers.set(2);
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);

    camera.layers.mask = previousLayerMask;
    renderer.setClearColor(this.clearColor, previousAlpha);
    renderer.autoClear = previousAutoClear;

    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
    renderer.setRenderTarget(previousTarget);
    // Keep uniforms available to particle materials without allocating per frame.
    void near;
    void far;
  }

  override dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
