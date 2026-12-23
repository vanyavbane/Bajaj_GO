/* =========================================================================
 * ПОСТ-ЭФФЕКТЫ: БАЗОВЫЙ ПОЛНОЭКРАННЫЙ ПРОХОД
 * -------------------------------------------------------------------------
 * Общий вершинный шейдер и база для однопроходных экранных эффектов
 * (яркость, резкость, HDR+, бодикам, motion blur, FXAA): без дублирования
 * FullScreenQuad, ShaderMaterial, render() и dispose().
 * ========================================================================= */
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

/** Общий вершинный шейдер полноэкранных проходов. */
export const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Добавляет после эффекта перевод цвета для экрана: тональную кривую и sRGB.
 * Three включает их, только когда рисует на экран; при рисовании в буфер
 * эти строки пустые, и цвет не переводится дважды.
 *
 * `main` эффекта становится обычной функцией: ранний `return` в нём (байк в
 * размытии) иначе проскочил бы перевод, и на экран попал бы сырой цвет.
 */
export function withOutput(fragmentShader: string): string {
  return `${fragmentShader.replace(/void\s+main\s*\(\s*\)/, 'void effect()')}
  void main() {
    effect();
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
}

export type ScreenPassUniforms = Record<string, THREE.IUniform> & {
  tDiffuse: THREE.IUniform<THREE.Texture | null>;
};

export class ScreenPass<U extends ScreenPassUniforms> extends Pass {
  uniforms: U;
  material: THREE.ShaderMaterial;
  fsQuad: FullScreenQuad;

  constructor(fragmentShader: string, uniforms: U, enabled = false) {
    super();
    this.enabled = enabled;
    this.needsSwap = true;
    this.uniforms = uniforms;
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: withOutput(fragmentShader),
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.fsQuad.render(renderer);
  }

  override dispose(): void {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}
