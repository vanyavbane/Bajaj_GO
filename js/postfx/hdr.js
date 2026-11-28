import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FULLSCREEN_VERTEX } from './fullscreen.js';

/* ---------------------------------------------------------------------------
 * HDR+: локальное тональное сжатие с усилением деталей в тенях/светах.
 * Оценка локальной яркости — по окрестности (12 сэмплов), без тяжёлых
 * мультипроходных гауссов. При выключении проход отключается.
 * ------------------------------------------------------------------------ */
const HDR_PLUS_FRAGMENT = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform vec2 uTexel;
  varying vec2 vUv;

  void main() {
    vec4 c = texture2D(tDiffuse, vUv);
    vec3 lumW = vec3(0.2126, 0.7152, 0.0722);
    float L = dot(c.rgb, lumW);

    // Локальное среднее: центр + 12 сэмплов в два кольца.
    vec3 blur = c.rgb * 4.0;
    vec2 o1 = uTexel * 1.5;
    vec2 o2 = uTexel * 3.5;
    blur += texture2D(tDiffuse, clamp(vUv + vec2( o1.x,  0.0), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2(-o1.x,  0.0), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2( 0.0,  o1.y), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2( 0.0, -o1.y), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2( o2.x,  0.0), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2(-o2.x,  0.0), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2( 0.0,  o2.y), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2( 0.0, -o2.y), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2( o1.x,  o1.y), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2(-o1.x,  o1.y), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2( o1.x, -o1.y), 0.001, 0.999)).rgb;
    blur += texture2D(tDiffuse, clamp(vUv + vec2(-o1.x, -o1.y), 0.001, 0.999)).rgb;
    blur /= 16.0;
    float Lb = dot(blur, lumW);

    // Локальный контраст: усиливаем отличие от окружения.
    float detail = L - Lb;
    float Ld = Lb + detail * 1.45;

    // Мягкое тональное сжатие (без клиппинга).
    float Lc = Ld / (1.0 + max(Ld, 0.0) * 0.75);

    float scale = (L > 1e-5) ? (Lc / L) : 1.0;
    scale = clamp(scale, 0.2, 4.0);
    vec3 col = c.rgb * scale;

    // Лёгкое раскрытие теней без пересветов.
    col = mix(col, 1.0 - exp(-col * 1.15), 0.12);
    // Финальная защита от пересвета.
    float l2 = dot(col, lumW);
    col = col / (1.0 + max(l2 - 1.0, 0.0) * 0.35);

    gl_FragColor = vec4(max(col, 0.0), c.a);
  }
`;

export class HDRPlusPass extends Pass {
  constructor() {
    super();
    this.enabled = false;
    this.needsSwap = true;
    this.uniforms = {
      tDiffuse: { value: null },
      uTexel: { value: new THREE.Vector2(1, 1) }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: HDR_PLUS_FRAGMENT,
      depthTest: false,
      depthWrite: false
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  setSize(width, height) {
    this.uniforms.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(/** @type {any} */ (this).renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }
}
