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
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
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

  override setSize(width: number, height: number): void {
    this.target.setSize(Math.max(1, width), Math.max(1, height));
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    const { scene, camera } = G;
    const previousLayerMask = camera.layers.mask;
    const previousAutoClear = renderer.autoClear;
    const previousTarget = renderer.getRenderTarget();
    renderer.getClearColor(this.clearColor);
    const previousAlpha = renderer.getClearAlpha();

    try {
      // Only objects explicitly assigned to layer 2 enter this pass.
      camera.layers.set(2);
      renderer.autoClear = false;
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);

      // Bind the opaque depth before drawing any transparent particle.
      scene.traverse((object) => {
        if (!object.layers.isEnabled(2)) return;
        const materials =
          object instanceof THREE.Mesh || object instanceof THREE.Points
            ? Array.isArray(object.material)
              ? object.material
              : [object.material]
            : [];
        for (const candidate of materials) {
          if (!(candidate instanceof THREE.ShaderMaterial)) continue;
          const uniforms = candidate.uniforms;
          if (uniforms.tDepth) uniforms.tDepth.value = readBuffer.depthTexture;
          if (uniforms.uNear) uniforms.uNear.value = camera.near;
          if (uniforms.uFar) uniforms.uFar.value = camera.far;
          if (uniforms.uResolution) {
            uniforms.uResolution.value.set(this.target.width, this.target.height);
          }
        }
      });
      renderer.render(scene, camera);
    } finally {
      // Restore global renderer state even if a particle shader/render fails.
      camera.layers.mask = previousLayerMask;
      renderer.setClearColor(this.clearColor, previousAlpha);
      renderer.autoClear = previousAutoClear;
      renderer.setRenderTarget(previousTarget);
    }

    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    try {
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.quad.render(renderer);
    } finally {
      renderer.setRenderTarget(previousTarget);
    }
  }

  override dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
