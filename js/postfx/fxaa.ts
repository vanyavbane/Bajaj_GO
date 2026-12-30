import * as THREE from 'three';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { ScreenPass, type ScreenPassUniforms } from './screenPass.js';

interface FxaaUniforms extends ScreenPassUniforms {
  resolution: THREE.IUniform<THREE.Vector2>;
}

/** Сглаживание краёв по готовой картинке. */
export class FxaaPass extends ScreenPass<FxaaUniforms> {
  constructor() {
    super(FXAAShader.fragmentShader, {
      tDiffuse: { value: null },
      resolution: { value: new THREE.Vector2(1, 1) },
    });
  }

  override setSize(width: number, height: number): void {
    this.uniforms.resolution.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }
}
