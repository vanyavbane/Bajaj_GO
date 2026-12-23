import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { FULLSCREEN_VERTEX, withOutput } from './screenPass.js';

/* ---------------------------------------------------------------------------
 * God Rays: радиальный screen-space blur ярких пикселей от солнца.
 * Считается в буфере половинного (или четвертного) разрешения, затем
 * складывается с кадром. Тёплый цвет берётся из sunLight.color.
 * ------------------------------------------------------------------------ */
const GOD_RAYS_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uSunScreenUV;
  uniform float uLength;
  varying vec2 vUv;

  void main() {
    vec2 delta = (vUv - uSunScreenUV) * (0.15 + 0.85 * uLength);
    vec3 accum = vec3(0.0);
    float weight = 1.0;
    float totalWeight = 0.0;

    for (int i = 0; i < 16; i++) {
      vec2 suv = vUv - delta * (float(i) / 16.0);
      vec3 col = texture2D(tDiffuse, clamp(suv, vec2(0.001), vec2(0.999))).rgb;
      float bright = max(col.r, max(col.g, col.b));
      // Только солнце: яркие окна и фонари по всему кадру больше не дают лучей.
      // Берём пиксели в небольшом радиусе вокруг диска солнца.
      float nearSun = 1.0 - smoothstep(0.06, 0.30, distance(suv, uSunScreenUV));
      float mask = smoothstep(0.48, 1.0, bright) * nearSun;
      accum += col * mask * weight;
      totalWeight += weight;
      weight *= 0.94;
    }

    vec3 rays = totalWeight > 0.0 ? accum / totalWeight : vec3(0.0);
    gl_FragColor = vec4(rays, 1.0);
  }
`;

const GOD_RAYS_COMPOSITE = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tRays;
  uniform sampler2D tMask;
  uniform vec3 uSunColor;
  uniform float uIntensity;
  uniform float uSunVisible;
  varying vec2 vUv;

  void main() {
    vec4 scene = texture2D(tDiffuse, vUv);
    vec3 rays = texture2D(tRays, vUv).rgb;
    // Не светим на дорогу и приборку: нижняя половина кадра ослаблена.
    // Пиксели байка лучи не засвечивают.
    float verticalMask = smoothstep(0.10, 0.34, vUv.y);
    float bike = texture2D(tMask, vUv).r;
    vec3 add = rays * uSunColor * (uIntensity * uSunVisible * 0.55 * verticalMask) * (1.0 - bike);
    gl_FragColor = vec4(scene.rgb + add, 1.0);
  }
`;

export interface GodRaysUniforms {
  tDiffuse: THREE.IUniform<THREE.Texture | null>;
  tRays: THREE.IUniform<THREE.Texture>;
  uSunScreenUV: THREE.IUniform<THREE.Vector2>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uIntensity: THREE.IUniform<number>;
  uLength: THREE.IUniform<number>;
  uSunVisible: THREE.IUniform<number>;
}

export class GodRaysPass extends Pass {
  lowQuality = false;
  private _width = 1;
  private _height = 1;
  rt: THREE.WebGLRenderTarget;
  uniforms: GodRaysUniforms;
  rayMaterial: THREE.ShaderMaterial;
  compositeMaterial: THREE.ShaderMaterial;
  fsQuad: FullScreenQuad;

  constructor() {
    super();
    this.enabled = true;
    this.renderToScreen = false;
    this.needsSwap = true;
    this.rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.rt.texture.name = 'BajajGodRays';

    this.uniforms = {
      tDiffuse: { value: null },
      tRays: { value: this.rt.texture },
      uSunScreenUV: { value: new THREE.Vector2(0.5, 0.5) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uIntensity: { value: 0 },
      uLength: { value: 0.5 },
      uSunVisible: { value: 0 },
    };

    this.rayMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: this.uniforms.tDiffuse,
        uSunScreenUV: this.uniforms.uSunScreenUV,
        uLength: this.uniforms.uLength,
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: GOD_RAYS_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: this.uniforms.tDiffuse,
        tRays: this.uniforms.tRays,
        uSunColor: this.uniforms.uSunColor,
        uIntensity: this.uniforms.uIntensity,
        uSunVisible: this.uniforms.uSunVisible,
        tMask: { value: null },
      },
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: withOutput(GOD_RAYS_COMPOSITE),
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.rayMaterial);
    this._applyRenderTargetSize();
  }

  private _applyRenderTargetSize(): void {
    const scale = this.lowQuality ? 0.25 : 0.5;
    const w = Math.max(1, Math.floor(this._width * scale));
    const h = Math.max(1, Math.floor(this._height * scale));
    this.rt.setSize(w, h);
  }

  setLowQuality(low: boolean): void {
    if (this.lowQuality === low) return;
    this.lowQuality = low;
    this._applyRenderTargetSize();
  }

  override setSize(width: number, height: number): void {
    this._width = Math.max(1, width);
    this._height = Math.max(1, height);
    this._applyRenderTargetSize();
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    this.uniforms.tDiffuse.value = readBuffer.texture;

    // 1. Радиальное размытие ярких пикселей в маленький буфер.
    this.fsQuad.material = this.rayMaterial;
    renderer.setRenderTarget(this.rt);
    this.fsQuad.render(renderer);

    // 2. Наложение лучей на кадр.
    this.fsQuad.material = this.compositeMaterial;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  override dispose(): void {
    this.rt.dispose();
    this.rayMaterial.dispose();
    this.compositeMaterial.dispose();
    this.fsQuad.dispose();
  }
}
