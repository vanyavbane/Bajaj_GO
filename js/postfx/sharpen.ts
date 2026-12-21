import * as THREE from 'three';
import { ScreenPass, type ScreenPassUniforms } from './screenPass.js';

/* ---------------------------------------------------------------------------
 * Резкость: >0 — unsharp mask, <0 — мягкое размытие, 0 — проход отключён.
 * uAmount в [-1..1]. Защита от «звона» на резких краях.
 * ------------------------------------------------------------------------ */
const SHARPEN_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexel;
  uniform float uAmount;
  varying vec2 vUv;

  void main() {
    vec4 c = texture2D(tDiffuse, vUv);
    vec3 cN = texture2D(tDiffuse, clamp(vUv + vec2(0.0, uTexel.y), 0.001, 0.999)).rgb;
    vec3 cS = texture2D(tDiffuse, clamp(vUv - vec2(0.0, uTexel.y), 0.001, 0.999)).rgb;
    vec3 cE = texture2D(tDiffuse, clamp(vUv + vec2(uTexel.x, 0.0), 0.001, 0.999)).rgb;
    vec3 cW = texture2D(tDiffuse, clamp(vUv - vec2(uTexel.x, 0.0), 0.001, 0.999)).rgb;
    vec3 blur = (c.rgb + cN + cS + cE + cW) / 5.0;

    vec3 col;
    if (uAmount > 0.0) {
      vec3 d = c.rgb - blur;
      col = c.rgb + d * (uAmount * 1.6);
      // Анти-звон: не даём перескочить дальше разумного от соседей.
      vec3 hi = max(max(max(cN, cS), max(cE, cW)), c.rgb);
      vec3 lo = min(min(min(cN, cS), min(cE, cW)), c.rgb);
      vec3 margin = (hi - lo) * (0.6 + 0.8 * uAmount) + 0.02;
      col = clamp(col, lo - margin, hi + margin);
      col = max(col, 0.0);
    } else {
      col = mix(c.rgb, blur, clamp(-uAmount, 0.0, 1.0));
    }
    gl_FragColor = vec4(col, c.a);
  }
`;

export interface SharpenUniforms extends ScreenPassUniforms {
  uTexel: THREE.IUniform<THREE.Vector2>;
  uAmount: THREE.IUniform<number>;
}

export class SharpenPass extends ScreenPass<SharpenUniforms> {
  constructor() {
    super(SHARPEN_FRAGMENT, {
      tDiffuse: { value: null },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uAmount: { value: 0 },
    });
  }

  override setSize(width: number, height: number): void {
    this.uniforms.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }
}
