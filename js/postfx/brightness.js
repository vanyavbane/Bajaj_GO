import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FULLSCREEN_VERTEX } from './fullscreen.js';

/* ---------------------------------------------------------------------------
 * Brightness: мягкое изменение яркости без пересветов. uAmount в [-1..1].
 * При 0 проход отключается (пиксель-в-пиксель исходник).
 * ------------------------------------------------------------------------ */
const BRIGHTNESS_FRAGMENT = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform float uAmount;
  varying vec2 vUv;

  void main() {
    vec4 c = texture2D(tDiffuse, vUv);
    float e = exp2(uAmount * 1.2);
    vec3 col = c.rgb * e;
    float hi = max(uAmount, 0.0);
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    // Мягкое сжатие светов при повышении яркости — без «выжигания» в белое.
    col = col / (1.0 + lum * 0.65 * hi);
    // При затемнении чуть приподнимаем тени, чтобы не было «чёрных провалов».
    float lo = max(-uAmount, 0.0);
    vec3 lifted = 1.0 - exp(-col * 1.35);
    col = mix(col, lifted, 0.22 * lo);
    gl_FragColor = vec4(col, c.a);
  }
`;

export class BrightnessPass extends Pass {
  constructor() {
    super();
    this.enabled = false;
    this.needsSwap = true;
    this.uniforms = {
      tDiffuse: { value: null },
      uAmount: { value: 0 }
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
