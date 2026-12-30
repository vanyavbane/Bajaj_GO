import * as THREE from 'three';
import { effectiveGraphics } from './engine/graphics/quality.js';
import { getRenderFocus } from './render/focus.js';
import { effectiveDraw, loadLevel } from './render/graphicsState.js';
import { wetAsphalt } from './roadSurface/materials.js';
import { G } from './state.js';
import { rainMesh, weather } from './weather.js';

/* =========================================================================
 * ПЛАНАРНЫЕ ОТРАЖЕНИЯ МОКРОЙ ДОРОГИ (без ray tracing)
 * -------------------------------------------------------------------------
 * Зеркальная камера рендерит сцену в RT (half-res), дорога сэмплирует его в
 * onBeforeCompile с искажением рябью и маской луж (только High/Ultra PMREM).
 * ========================================================================= */

/** Зеркало чуть выше полотна, метры. */
const LIFT_M = 0.02;
/** Наклон зеркала — по дороге от байка до этой точки впереди, метры. */
const SLOPE_AHEAD_M = 30;

const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _up = new THREE.Vector3();
const _target = new THREE.Vector3();
const _bufSize = new THREE.Vector2();
const _clipQ = new THREE.Vector4();
const _clipC = new THREE.Vector3();
const _clipPlane = new THREE.Plane();
/** Плоскость дороги под байком: на холмах и мостах она не на нуле и с уклоном. */
const _road = new THREE.Plane();

const FRAGMENT_COMMON_PATCH = `#include <common>
uniform sampler2D uReflectionTex;
uniform mat4 uReflectionMatrix;
uniform float uReflectionStrength, uWetness, uRippleStrength, uTime, uHasReflection, uReflectionSharpness;
uniform vec3 uCamPos;
uniform vec2 uReflectionTexel;
varying vec3 vRoadWorldPos;
float rr_hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453123); }
float rr_noise(vec2 p){
  vec2 i=floor(p), f=fract(p), u=f*f*(3.0-2.0*f);
  return mix(rr_hash(i), rr_hash(i+vec2(1.0,0.0)), u.x)
    + (rr_hash(i+vec2(0.0,1.0)) - rr_hash(i)) * u.y * (1.0 - u.x)
    + (rr_hash(i+vec2(1.0,1.0)) - rr_hash(i+vec2(1.0,0.0))) * u.x * u.y;
}
float rr_fbm(vec2 p){
  float value = 0.0;
  float amplitude = 0.5;
  mat2 turn = mat2(1.6, 1.2, -1.2, 1.6);
  for(int i = 0; i < 4; i++){
    value += rr_noise(p) * amplitude;
    p = turn * p * 2.03;
    amplitude *= 0.5;
  }
  return value / 0.9375;
}`;

const FRAGMENT_EMISSIVE_PATCH = `#include <emissivemap_fragment>
{
  float wet = clamp(uWetness, 0.0, 1.0);
  if (wet > 0.001) {
    vec2 wxz = vRoadWorldPos.xz;
    // Неровные водяные пятна: крупные формы искажены средним шумом,
    // мелкий слой разбивает их края, чтобы лужи не выглядели повторяющейся сеткой.
    vec2 puddleUv = wxz;
    vec2 warp = vec2(
      rr_noise(wxz * 0.052 + vec2(3.7, 8.1)),
      rr_noise(wxz * 0.052 + vec2(11.2, 2.4))
    ) - 0.5;
    puddleUv += warp * 4.2;
    float puddle = rr_fbm(puddleUv * 0.105);
    float breakup = rr_noise(wxz * 0.62 + 19.4);
    float puddleMask = smoothstep(0.49, 0.67, puddle) * wet;
    puddleMask *= mix(0.88, 1.0, breakup);
    float puddleEdge = smoothstep(0.37, 0.45, puddle)
      * (1.0 - smoothstep(0.51, 0.59, puddle)) * wet;
    // Вода темнее асфальта, а у кромки остаётся тонкий влажный ореол.
    diffuseColor.rgb *= 1.0 - puddleMask * 0.15 - puddleEdge * 0.035;
    roughnessFactor = mix(roughnessFactor, 0.028, puddleMask * 0.96);
    roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.16), puddleEdge * 0.3);

    if (uHasReflection > 0.5 && uReflectionStrength > 0.001) {
      float distFade = 1.0 - smoothstep(35.0, 110.0, distance(wxz, uCamPos.xz));
      float ripple = 0.0;
      if (uRippleStrength > 0.001) {
        float t = uTime;
        ripple = (sin(wxz.x * 1.6 + t * 2.4) * sin(wxz.y * 1.3 + t * 2.0)
          + sin(wxz.x * 3.1 - t * 1.7) * sin(wxz.y * 2.7 + t * 1.3) * 0.6
          + sin((wxz.x + wxz.y) * 2.2 + t * 2.8) * 0.35)
          * 0.007 * uRippleStrength * puddleMask * (0.5 + 0.5 * distFade);
      }
      vec4 rcp = uReflectionMatrix * vec4(vRoadWorldPos, 1.0);
      vec2 ruv = clamp((rcp.xy / max(0.0001, rcp.w)) * 0.5 + 0.5 + vec2(ripple, ripple * 0.7), 0.002, 0.998);
      vec3 refl = texture2D(uReflectionTex, ruv).rgb;
      if (uReflectionSharpness > 0.001) {
        vec2 tx = uReflectionTexel;
        vec3 blur = (texture2D(uReflectionTex, ruv + vec2(tx.x, 0.0)).rgb
          + texture2D(uReflectionTex, ruv - vec2(tx.x, 0.0)).rgb
          + texture2D(uReflectionTex, ruv + vec2(0.0, tx.y)).rgb
          + texture2D(uReflectionTex, ruv - vec2(0.0, tx.y)).rgb) * 0.25;
        refl = clamp(refl + (refl - blur) * uReflectionSharpness, 0.0, 4.0);
      }
      vec3 viewDir = normalize(vRoadWorldPos - uCamPos);
      float skyT = clamp(reflect(viewDir, vec3(0.0, 1.0, 0.0)).y * 0.5 + 0.5, 0.0, 1.0);
      vec3 skyRefl = mix(vec3(0.02, 0.028, 0.04), vec3(0.09, 0.12, 0.16), skyT) * mix(0.55, 0.38, uWetness);
      float fresnel = pow(1.0 - max(dot(vec3(0.0, 1.0, 0.0), -viewDir), 0.0), 2.0);
      float rawLuma = dot(refl, vec3(0.2126, 0.7152, 0.0722));
      float boost = 1.0 + pow(clamp(rawLuma, 0.0, 1.0), 0.5) * 1.25 + smoothstep(0.35, 0.9, rawLuma) * 1.8;
      refl = refl * 1.25 + skyRefl * (1.0 - smoothstep(0.0, 0.28, rawLuma));
      // Плёнка даёт слабый общий блик, а лужи получают основную чёткость отражения.
      float puddleReflectivity = mix(0.14, 1.0, puddleMask);
      float reflMask = (1.0 - roughnessFactor) * uReflectionStrength * wet * distFade * boost
        * mix(0.28, 1.0, fresnel) * puddleReflectivity;
      totalEmissiveRadiance += refl * reflMask;
      totalEmissiveRadiance += vec3(0.018, 0.024, 0.03) * puddleEdge * uReflectionStrength * distFade;
    }
  }
}`;

function createUniforms(texture: THREE.Texture) {
  return {
    uReflectionTex: { value: texture },
    uReflectionMatrix: { value: new THREE.Matrix4() },
    uReflectionStrength: { value: 0 },
    uWetness: { value: 0 },
    uRippleStrength: { value: 0 },
    uTime: { value: 0 },
    uHasReflection: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
    uReflectionTexel: { value: new THREE.Vector2(0.5, 0.5) },
    uReflectionSharpness: { value: 0 },
  };
}
type ReflectionUniforms = ReturnType<typeof createUniforms>;

function patchRoadMaterial(mat: THREE.Material, uniforms: ReflectionUniforms): void {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, activeRenderer) => {
    prev(shader, activeRenderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_COMMON_PATCH)
      .replace('#include <emissivemap_fragment>', FRAGMENT_EMISSIVE_PATCH);
  };
  mat.needsUpdate = true;
}

function applyObliqueClip(mirrorCamera: THREE.Camera): void {
  _clipPlane.copy(_road).applyMatrix4(mirrorCamera.matrixWorldInverse);
  const p = mirrorCamera.projectionMatrix.elements;
  _clipQ.set(
    (Math.sign(_clipPlane.normal.x) + p[8]) / p[0],
    (Math.sign(_clipPlane.normal.y) + p[9]) / p[5],
    -1,
    (1 + p[10]) / p[14]
  );
  _clipC.copy(_clipPlane.normal);
  const ndotq = _clipC.x * _clipQ.x + _clipC.y * _clipQ.y + _clipC.z * _clipQ.z + _clipPlane.constant * _clipQ.w;
  if (Math.abs(ndotq) < 1e-6) return;
  const scale = 2 / ndotq;
  _clipC.multiplyScalar(scale);
  p[2] = _clipC.x;
  p[6] = _clipC.y;
  p[10] = _clipC.z + 1;
  // Для перспективной камеры M4.w = 0 (в отличие от ортографической), поэтому без «- 1».
  p[14] = _clipPlane.constant * scale;
}

function placeRoadPlane(): void {
  const focus = getRenderFocus();
  const here = G.roads.embed(focus.s, 0);
  const slope = (G.roads.y(focus.s + SLOPE_AHEAD_M) - here.y) / SLOPE_AHEAD_M;
  _road.normal.set(-here.fx * slope, 1, -here.fz * slope).normalize();
  _road.constant = -_road.normal.dot(_pos.set(focus.x, here.y + LIFT_M, focus.z));
}

/** Точка по другую сторону плоскости дороги. */
const mirrorPoint = (p: THREE.Vector3): THREE.Vector3 => p.addScaledVector(_road.normal, -2 * _road.distanceToPoint(p));

function syncMirrorCamera(
  camera: THREE.PerspectiveCamera,
  mirror: THREE.PerspectiveCamera,
  uniforms: ReflectionUniforms
): void {
  placeRoadPlane();
  camera.getWorldQuaternion(_q);
  camera.getWorldPosition(_pos);
  mirrorPoint(_target.set(0, 0, -1).applyQuaternion(_q).add(_pos));
  mirror.position.copy(mirrorPoint(_pos));
  mirror.up.copy(_up.set(0, 1, 0).applyQuaternion(_q).reflect(_road.normal));
  mirror.lookAt(_target);
  mirror.scale.copy(camera.scale);
  mirror.updateMatrixWorld();
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

  applyObliqueClip(mirror);
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  uniforms.uReflectionMatrix.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
}

/** Зеркальная камера, буфер и униформы; создаёт initRoadReflection. */
let mirrorCamera!: THREE.PerspectiveCamera;
let rt!: THREE.WebGLRenderTarget;
let uniforms!: ReflectionUniforms;

/** Кадров с включения зеркала: первый рисуется всегда, дальше — каждый `reflectionEvery`. */
let frame = 0;

function fitTarget(sharp: boolean): void {
  const scale = sharp ? 0.75 : 0.5;
  const { x, y } = G.renderer.getDrawingBufferSize(_bufSize);
  rt.setSize(Math.max(2, Math.floor(x * scale)), Math.max(2, Math.floor(y * scale)));
  uniforms.uReflectionTexel.value.set(1 / rt.width, 1 / rt.height);
}

/** Прячет полотно и разметку: дорога не отражает саму себя (без аллокаций на кадр). */
const hiddenRoads: THREE.Object3D[] = [];

function isRoadSurfaceMaterial(mat: THREE.Material): boolean {
  if (mat === G.M.lineWhite || mat === G.M.lineYellow) return true;
  for (let i = 0; i < wetAsphalt.length; i++) {
    if (wetAsphalt[i] === mat) return true;
  }
  return false;
}

function hideRoads(): void {
  hiddenRoads.length = 0;
  G.roadChunks.group.traverseVisible((obj) => {
    if (obj instanceof THREE.Mesh && !Array.isArray(obj.material) && isRoadSurfaceMaterial(obj.material)) {
      hiddenRoads.push(obj);
    }
  });
  for (let i = 0; i < hiddenRoads.length; i++) hiddenRoads[i].visible = false;
}

/** Зеркало мокрой дороги: свой рендер-таргет до основного кадра. */
export function updateRoadReflection(dt: number): void {
  const draw = effectiveDraw ?? effectiveGraphics(G.graphics, loadLevel);
  const strength = draw.reflectionStrength / 100;
  const { wet } = weather;
  const want =
    draw.reflectionMode === 'pmrem' && draw.roadReflections && draw.postfx !== false && wet > 0.01 && strength > 0.001;
  uniforms.uTime.value += dt;
  uniforms.uWetness.value = wet;
  uniforms.uRippleStrength.value = draw.puddleRipple / 100;
  uniforms.uReflectionStrength.value = strength;
  uniforms.uReflectionSharpness.value = draw.reflectionEvery === 1 ? 0.25 : 0.1;
  uniforms.uHasReflection.value = want ? 1 : 0;
  G.camera.updateMatrixWorld();
  G.camera.getWorldPosition(uniforms.uCamPos.value);
  if (!want) {
    frame = 0;
    return;
  }
  // На паузе и в модалках основной буфер сцены не перерисовывается — зеркальный проход тоже пропускаем.
  if (G.paused || G.uiModal) return;
  // Матрица меняется вместе с картинкой: новая матрица на старой картинке дрожит.
  if (frame++ % draw.reflectionEvery !== 0) return;
  fitTarget(draw.reflectionEvery === 1);
  syncMirrorCamera(G.camera, mirrorCamera, uniforms);

  const { renderer } = G;
  const prevShadowAuto = renderer.shadowMap.autoUpdate;
  const rainVisible = rainMesh.visible;
  renderer.shadowMap.autoUpdate = false;
  rainMesh.visible = false;
  hideRoads();

  try {
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(G.scene, mirrorCamera);
  } finally {
    // Даже при ошибке зеркального прохода не оставляем дорогу скрытой
    // и возвращаем глобальное состояние рендера для основного кадра.
    renderer.setRenderTarget(null);
    for (let i = 0; i < hiddenRoads.length; i++) hiddenRoads[i].visible = true;
    hiddenRoads.length = 0;
    rainMesh.visible = rainVisible;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
  }
}

export function initRoadReflection(): void {
  mirrorCamera = G.camera.clone();
  mirrorCamera.layers.set(0);
  mirrorCamera.layers.enable(1);
  rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType });
  rt.texture.name = 'RoadReflection';
  uniforms = createUniforms(rt.texture);
  for (const mat of wetAsphalt) patchRoadMaterial(mat, uniforms);
}
