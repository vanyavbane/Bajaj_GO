import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FULLSCREEN_VERTEX } from './fullscreen.js';

/* ---------------------------------------------------------------------------
 * Brightness + лёгкая виньетка/цветокоррекция. При нулях проход отключается.
 * ------------------------------------------------------------------------ */
const BRIGHTNESS_FRAGMENT = /* glsl */`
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
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
  }
`;

export class BrightnessPass extends Pass {
  constructor() {
    super();
    this.enabled = false;
    this.needsSwap = true;
    this.uniforms = {
      tDiffuse: { value: null },
      uAmount: { value: 0 },
      uVignette: { value: 0 },
      uColorGrade: { value: 0 }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BRIGHTNESS_FRAGMENT,
      depthTest: false,
      depthWrite: false
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(/** @type {any} */ (this).renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }
}
