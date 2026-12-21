import * as THREE from 'three';
import { ScreenPass, type ScreenPassUniforms } from './screenPass.js';

/* ---------------------------------------------------------------------------
 * Motion Blur: 7 горизонтальных сэмплов с треугольными весами.
 * Сила зависит от скорости, растёт к краям, в центре ослаблена, верх/низ
 * не размываются. Приставка значения — доля от максимума (0…1).
 * ------------------------------------------------------------------------ */
const MOTION_BLUR_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tMask;
  uniform vec2 uResolution;
  uniform float uSpeedRatio;
  uniform float uIntensity;
  uniform float uComfort;
  varying vec2 vUv;

  void main() {
    float speedFactor = smoothstep(0.35, 1.0, uSpeedRatio);
    float radius = length(vUv - 0.5);
    float edgeFactor = smoothstep(0.28, 0.95, radius);
    float comfortCenter = smoothstep(0.55, 0.92, radius);
    float centerMask = mix(1.0, comfortCenter, uComfort);
    float verticalMask = smoothstep(0.13, 0.32, vUv.y) * smoothstep(0.96, 0.82, vUv.y);

    // Не больше ~7 px по ширине всего размытия на 1920 px.
    float blurPx = 7.0 * (uResolution.x / 1920.0);
    blurPx = min(blurPx, 9.0) * mix(1.0, 0.5, uComfort);
    float offset = blurPx * 0.5 * uIntensity * speedFactor * edgeFactor * centerMask * verticalMask;

    // Байк остаётся резким и не размазывается на дорогу.
    if (texture2D(tMask, vUv).r > 0.5) {
      gl_FragColor = texture2D(tDiffuse, vUv);
      return;
    }

    vec3 sum = vec3(0.0);
    float totalWeight = 0.0;
    for (int i = -3; i <= 3; i++) {
      float k = float(i);
      vec2 sampleUv = vUv + vec2((offset * k / 3.0) / uResolution.x, 0.0);
      sampleUv = clamp(sampleUv, vec2(0.001), vec2(0.999));
      float w = (1.0 - abs(k) / 4.0) * (1.0 - texture2D(tMask, sampleUv).r);
      sum += texture2D(tDiffuse, sampleUv).rgb * w;
      totalWeight += w;
    }
    gl_FragColor = vec4(totalWeight > 0.0 ? sum / totalWeight : texture2D(tDiffuse, vUv).rgb, 1.0);
  }
`;

export interface MotionBlurUniforms extends ScreenPassUniforms {
  uResolution: THREE.IUniform<THREE.Vector2>;
  uSpeedRatio: THREE.IUniform<number>;
  uIntensity: THREE.IUniform<number>;
  uComfort: THREE.IUniform<number>;
  tMask: THREE.IUniform<THREE.Texture | null>;
}

export class MotionBlurPass extends ScreenPass<MotionBlurUniforms> {
  constructor() {
    super(
      MOTION_BLUR_FRAGMENT,
      {
        tDiffuse: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uSpeedRatio: { value: 0 },
        uIntensity: { value: 0 },
        uComfort: { value: 0 },
        tMask: { value: null },
      },
      true
    );
    this.renderToScreen = false;
  }

  override setSize(width: number, height: number): void {
    this.uniforms.uResolution.value.set(width, height);
  }
}
