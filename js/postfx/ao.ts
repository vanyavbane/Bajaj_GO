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

  float viewZAt(vec2 uv) {
    float z = depthAt(uv) * 2.0 - 1.0;
    return (uNear * uFar) / ((uNear - uFar) * z - uNear);
  }

  // Позиция в view-пространстве из NDC и viewZ. clip.w = -viewZ, поэтому
  // P^{-1} * (ndc.xy, ndc.z, 1) даёт точку в view-пространстве без деления.
  vec3 viewPosAt(vec2 uv, float viewZ, float ndcZ) {
    vec4 clip = uProjectionInverse * vec4(uv * 2.0 - 1.0, ndcZ, 1.0);
    return clip.xyz * -viewZ;
  }

  void main() {
    float z01 = depthAt(vUv);
    float viewZ = viewZAt(vUv);
    vec3 viewPos = viewPosAt(vUv, viewZ, z01 * 2.0 - 1.0);

    // Нормаль из конечных разностей глубины по экрану.
    vec2 offX = vec2(1.0 / uResolution.x, 0.0);
    vec2 offY = vec2(0.0, 1.0 / uResolution.y);
    vec3 dx = viewPosAt(vUv + offX, viewZAt(vUv + offX), depthAt(vUv + offX) * 2.0 - 1.0) - viewPos;
    vec3 dy = viewPosAt(vUv + offY, viewZAt(vUv + offY), depthAt(vUv + offY) * 2.0 - 1.0) - viewPos;
    vec3 normal = normalize(cross(dx, dy));
    if (dot(normal, viewPos) > 0.0) normal = -normal;

    vec3 tangent = normalize(cross(normal, vec3(0.0, 1.0, 0.0)));
    vec3 bitangent = cross(normal, tangent);

    float occ = 0.0;
    for (int i = 0; i < ${MAX_SAMPLES}; i++) {
      if (i >= uSamples) break;
      float fi = float(i) + 0.5;
      float t = fi / float(${MAX_SAMPLES});
      // Золотой угол: равномерное покрытие полусферы без шумовой текстуры.
      float ang = fi * 2.39996323;
      float ring = sqrt(t);
      float up = sqrt(max(1.0 - t, 0.0001));
      vec3 dir = tangent * (ring * cos(ang)) + bitangent * (ring * sin(ang)) + normal * up;
      vec3 samplePos = viewPos + dir * uRadius;

      vec4 clip = uProjection * vec4(samplePos, 1.0);
      if (clip.w <= 0.0) continue;
      vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;

      // Образец за видимой поверхностью — затенён; малый сдвиг гасит само-
      // затенение плоскостей.
      float delta = viewZAt(suv) - samplePos.z;
      occ += clamp((delta - 0.015) / (uRadius * 0.5), 0.0, 1.0);
    }
    float ao = 1.0 - clamp(occ / max(float(uSamples), 1.0), 0.0, 1.0) * uIntensity;

    // Плавный обрыв по дальности: горизонт и дальние объекты не мерцают.
    ao = mix(ao, 1.0, smoothstep(uMaxDistance * 0.6, uMaxDistance, -viewZ));

    gl_FragColor = vec4(clamp(texture2D(tDiffuse, vUv).rgb * ao, 0.0, 4.0), 1.0);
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

/** Образцы на пиксель: 16 — среднее качество, 32 — высокое. */
export const AO_SAMPLES_MEDIUM = 16;
export const AO_SAMPLES_HIGH = 32;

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
      uSamples: { value: AO_SAMPLES_MEDIUM },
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
