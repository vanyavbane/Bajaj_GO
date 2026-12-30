/* =========================================================================
 * ПОСТ-ЭФФЕКТЫ: ЭКРАННОЕ АМБИЕНТНОЕ ЗАТЕНЕНИЕ (КОНТАКТНЫЕ ТЕНИ)
 * -------------------------------------------------------------------------
 * Однопроходной SSAO-подобный пасс: нормали и позиции восстанавливаются из
 * карты глубины буфера сцены (SceneBuffers), поэтому сцена не рендерится
 * заново и слои камеры (байк на слое 1) не ломаются.
 *
 * Образцы берутся полусферой радиуса в МИРОВЫХ единицах вокруг точки на
 * поверхности и проецируются обратно на экран: радиус не «раздувается» у
 * камеры и одинаково работает и вблизи, и вдали.
 *
 * Исключения прозрачных объектов работают сами собой: небо, стёкла,
 * частицы и спрайты рисуются с depthWrite: false и глубину не пишут,
 * поэтому их пиксели остаются нетронутыми. Дальность обрывается
 * uMaxDistance — у горизонта и дальше AO нет, мерцание исключено.
 * ========================================================================= */
import * as THREE from 'three';
import { ScreenPass, type ScreenPassUniforms } from './screenPass.js';

/** Жёсткий потолок образцов в шейдере; фактическое число задаёт uSamples. */
const MAX_SAMPLES = 32;

const AO_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform float uRadius;
  uniform float uIntensity;
  uniform float uMaxDistance;
  uniform int uSamples;
  uniform float uNear;
  uniform float uFar;
  uniform mat4 uProjection;
  uniform mat4 uProjectionInverse;
  uniform vec2 uResolution;
  varying vec2 vUv;

  float depthAt(vec2 uv) {
    return texture2D(tDepth, uv).x;
  }

  // Линейная глубина в view-пространстве (отрицательная: -uNear .. -uFar)
  // для стандартной перспективной проекции OpenGL/Three.js (depth в [0, 1]).
  float viewZFromDepth(float depth01) {
    return (uNear * uFar) / ((uFar - uNear) * depth01 - uFar);
  }

  float viewZAt(vec2 uv) {
    return viewZFromDepth(depthAt(uv));
  }

  // Позиция в view-пространстве из NDC и viewZ. clip.w = -viewZ, поэтому
  // P^{-1} * (ndc.xy, ndc.z, 1) * (-viewZ) даёт точную точку в view-пространстве.
  vec3 viewPosAt(vec2 uv, float viewZ, float depth01) {
    vec4 clip = uProjectionInverse * vec4(uv * 2.0 - 1.0, depth01 * 2.0 - 1.0, 1.0);
    return clip.xyz * -viewZ;
  }

  void main() {
    vec4 src = texture2D(tDiffuse, vUv);
    float z01 = depthAt(vUv);
    if (z01 >= 0.9999) {
      gl_FragColor = src;
      return;
    }
    float viewZ = viewZFromDepth(z01);
    float dist = -viewZ;
    if (dist >= uMaxDistance) {
      gl_FragColor = src;
      return;
    }
    vec3 viewPos = viewPosAt(vUv, viewZ, z01);

    // Нормаль из конечных разностей глубины по экрану (берём ближайшую сторону,
    // чтобы не искажать нормаль на силуэтных краях).
    vec2 offX = vec2(1.0 / uResolution.x, 0.0);
    vec2 offY = vec2(0.0, 1.0 / uResolution.y);
    float dR = depthAt(vUv + offX);
    float dL = depthAt(vUv - offX);
    float dU = depthAt(vUv + offY);
    float dD = depthAt(vUv - offY);
    vec3 dx = abs(dR - z01) < abs(z01 - dL)
      ? viewPosAt(vUv + offX, viewZFromDepth(dR), dR) - viewPos
      : viewPos - viewPosAt(vUv - offX, viewZFromDepth(dL), dL);
    vec3 dy = abs(dU - z01) < abs(z01 - dD)
      ? viewPosAt(vUv + offY, viewZFromDepth(dU), dU) - viewPos
      : viewPos - viewPosAt(vUv - offY, viewZFromDepth(dD), dD);
    vec3 rawNormal = cross(dx, dy);
    float nLenSq = dot(rawNormal, rawNormal);
    if (nLenSq < 1e-10) {
      gl_FragColor = src;
      return;
    }
    vec3 normal = rawNormal * inversesqrt(nLenSq);
    if (dot(normal, viewPos) > 0.0) normal = -normal;

    // Безопасный базис на горизонтальных поверхностях (асфальт), где normal ≈ (0, 1, 0).
    vec3 refUp = abs(normal.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 tangent = normalize(cross(normal, refUp));
    vec3 bitangent = cross(normal, tangent);

    float sampleCount = max(float(uSamples), 1.0);
    float occ = 0.0;
    for (int i = 0; i < ${MAX_SAMPLES}; i++) {
      if (i >= uSamples) break;
      float fi = float(i) + 0.5;
      float t = fi / sampleCount;
      // Золотой угол: равномерное покрытие всей полусферы при любом uSamples.
      float ang = fi * 2.39996323;
      float ring = sqrt(t);
      float up = sqrt(max(1.0 - t, 0.0001));
      vec3 dir = tangent * (ring * cos(ang)) + bitangent * (ring * sin(ang)) + normal * up;
      // Распределяем радиус по объёму полусферы, а не только по её оболочке.
      float rScale = mix(0.25, 1.0, t);
      vec3 samplePos = viewPos + dir * (uRadius * rScale);

      vec4 clip = uProjection * vec4(samplePos, 1.0);
      if (clip.w <= 0.0) continue;
      vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;

      // Образец за видимой поверхностью — затенён; range check гасит ореолы
      // от далёкого фона за передними объектами (байк, трафик).
      float sampleDepthZ = viewZAt(suv);
      float delta = sampleDepthZ - samplePos.z;
      float rangeCheck = smoothstep(uRadius * 2.0, uRadius * 0.35, abs(viewZ - sampleDepthZ));
      occ += clamp((delta - 0.02) / (uRadius * 0.5), 0.0, 1.0) * rangeCheck;
    }
    float ao = 1.0 - clamp(occ / sampleCount, 0.0, 1.0) * uIntensity;

    // Плавный обрыв по дальности: горизонт и дальние объекты не мерцают.
    ao = mix(ao, 1.0, smoothstep(uMaxDistance * 0.6, uMaxDistance, dist));

    gl_FragColor = vec4(src.rgb * ao, src.a);
  }
`;

export interface AoUniforms extends ScreenPassUniforms {
  tDepth: THREE.IUniform<THREE.Texture | null>;
  uRadius: THREE.IUniform<number>;
  uIntensity: THREE.IUniform<number>;
  uMaxDistance: THREE.IUniform<number>;
  uSamples: THREE.IUniform<number>;
  uNear: THREE.IUniform<number>;
  uFar: THREE.IUniform<number>;
  uProjection: THREE.IUniform<THREE.Matrix4>;
  uProjectionInverse: THREE.IUniform<THREE.Matrix4>;
  uResolution: THREE.IUniform<THREE.Vector2>;
}

/** Образцы на пиксель по умолчанию (актуальное значение задаёт aoSamplesFor). */
const AO_SAMPLES_DEFAULT = 16;

export class AoPass extends ScreenPass<AoUniforms> {
  constructor() {
    super(AO_FRAGMENT, {
      tDiffuse: { value: null },
      tDepth: { value: null },
      // Контактные тени: радиус в мировых единицах, умеренная сила,
      // зона влияния ~24 м — дальше AO выключается полностью.
      uRadius: { value: 0.6 },
      uIntensity: { value: 0.85 },
      uMaxDistance: { value: 24 },
      uSamples: { value: AO_SAMPLES_DEFAULT },
      uNear: { value: 0.1 },
      uFar: { value: 560 },
      uProjection: { value: new THREE.Matrix4() },
      uProjectionInverse: { value: new THREE.Matrix4() },
      uResolution: { value: new THREE.Vector2(1, 1) },
    });
  }

  /** Камера меняется при смене ракурса/FOV/дальности — обновляем матрицы. */
  updateCamera(camera: THREE.PerspectiveCamera, width: number, height: number): void {
    const u = this.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uProjection.value.copy(camera.projectionMatrix);
    u.uProjectionInverse.value.copy(camera.projectionMatrixInverse);
    u.uResolution.value.set(width, height);
  }

  /** Карта глубины пересоздаётся при смене размера — перепривязываем. */
  setDepth(depth: THREE.Texture | null): void {
    this.uniforms.tDepth.value = depth;
  }
}
