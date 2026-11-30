import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { FULLSCREEN_VERTEX } from './fullscreen.js';

const FRAGMENT = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uDistortion;
  uniform float uVignette;
  uniform float uGrain;
  uniform float uColor;
  uniform float uStrength;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    vec2 c = vUv - 0.5;
    float r2 = dot(c, c);
    // Лёгкая бочкообразная дисторсия, как у экшн-камеры.
    float dist = 1.0 - uDistortion * 0.22 * r2;
    vec2 uv = c * dist + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    vec4 src = texture2D(tDiffuse, uv);
    vec3 col = src.rgb;

    // «Сырая» бодикам-картинка: чуть контраста и холодных теней.
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(lum), col, 1.0 + uColor * 0.25);
    col = (col - 0.5) * (1.0 + uColor * 0.18) + 0.5;
    col.b += uColor * 0.03 * (1.0 - lum);

    // Мягкая виньетка, сильнее по краям.
    float vig = smoothstep(0.85, 0.18, r2 * (1.3 + uVignette));
    col *= mix(1.0 - uVignette * 0.55, 1.0, vig);

    // Зерно маленькое и живёт только при включённом bodycam.
    float grain = (hash(uv * uResolution + uTime * 60.0) - 0.5) * uGrain * 0.12;
    col += grain;

    col = mix(src.rgb, col, uStrength);
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), src.a);
  }
`;

/** PostFX-проход бодикама: включается только в режиме bodycam. */
export class BodycamPass extends Pass {
  constructor() {
    super();
    this.enabled = false;
    this.needsSwap = true;
    this.uniforms = {
      tDiffuse: { value: null },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uDistortion: { value: 0.18 },
      uVignette: { value: 0.3 },
      uGrain: { value: 0.16 },
      uColor: { value: 0.35 },
      uStrength: { value: 1 }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: FRAGMENT,
      depthTest: false,
      depthWrite: false
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  setSize(width, height) {
    this.uniforms.uResolution.value.set(width, height);
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(/** @type {any} */ (this).renderToScreen ? null : writeBuffer);
    if (/** @type {any} */ (this).clear) renderer.clear();
    this.fsQuad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}
