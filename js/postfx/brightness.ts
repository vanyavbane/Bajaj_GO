import type * as THREE from 'three';
import { ScreenPass, type ScreenPassUniforms } from './screenPass.js';

/* ---------------------------------------------------------------------------
 * Brightness + лёгкая виньетка/цветокоррекция. При нулях проход отключается.
 * ------------------------------------------------------------------------ */
const BRIGHTNESS_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uAmount;
  uniform float uVignette;
  uniform float uColorGrade;
  varying vec2 vUv;

  void main() {
    vec4 c = texture2D(tDiffuse, vUv);
    float e = exp2(uAmount * 1.2);
    vec3 col = c.rgb * e;
    float hi = max(uAmount, 0.0);
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = col / (1.0 + lum * 0.65 * hi);
    float lo = max(-uAmount, 0.0);
    vec3 lifted = 1.0 - exp(-col * 1.35);
    col = mix(col, lifted, 0.22 * lo);

    if (uColorGrade > 0.001) {
      float cg = uColorGrade;
      float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l2), col, 1.0 + cg * 0.18);
      col.r *= 1.0 + cg * 0.06;
      col.b *= 1.0 - cg * 0.04;
      col = (col - 0.5) * (1.0 + cg * 0.08) + 0.5;
    }
    if (uVignette > 0.001) {
      vec2 p = vUv - 0.5;
      float vig = smoothstep(0.85, 0.2, dot(p, p) * 1.8);
      col *= mix(1.0 - uVignette * 0.55, 1.0, vig);
    }
    // Сохраняем HDR-диапазон выше 1.0 для HDR+, Bloom и ACES Filmic.
    gl_FragColor = vec4(max(col, 0.0), c.a);
  }
`;

export interface BrightnessUniforms extends ScreenPassUniforms {
  uAmount: THREE.IUniform<number>;
  uVignette: THREE.IUniform<number>;
  uColorGrade: THREE.IUniform<number>;
}

export class BrightnessPass extends ScreenPass<BrightnessUniforms> {
  constructor() {
    super(BRIGHTNESS_FRAGMENT, {
      tDiffuse: { value: null },
      uAmount: { value: 0 },
      uVignette: { value: 0 },
      uColorGrade: { value: 0 },
    });
  }
}
