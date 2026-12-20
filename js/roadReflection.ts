import * as THREE from 'three';
import { type GraphicsSettings, effectiveGraphics } from './engine/graphics/quality.js';
import { G } from './state.js';

/* =========================================================================
 * ПЛАНАРНЫЕ ОТРАЖЕНИЯ МОКРОЙ ДОРОГИ (без ray tracing)
 * -------------------------------------------------------------------------
 * Зеркальная камера рендерит сцену в RT (half-res), дорога сэмплирует его в
 * onBeforeCompile с искажением рябью и маской луж (только High/Ultra PMREM).
 * ========================================================================= */

const ROAD_Y = 0.02;
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _up = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _target = new THREE.Vector3();
const _bufSize = new THREE.Vector2();
const _clipQ = new THREE.Vector4();
const _clipC = new THREE.Vector3();
const _clipPlane = new THREE.Plane();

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
}`;

const FRAGMENT_EMISSIVE_PATCH = `#include <emissivemap_fragment>
{
  float wet = clamp(uWetness, 0.0, 1.0);
  if (wet > 0.001) {
    vec2 wxz = vRoadWorldPos.xz;
    float puddle = (rr_noise(wxz * 0.045) + rr_noise(wxz * 0.12 + 7.3) * 0.5) / 1.5;
    float puddleMask = smoothstep(0.38, 0.68, puddle) * wet;
    diffuseColor.rgb *= mix(1.0, 0.88, puddleMask);
    roughnessFactor = mix(roughnessFactor, 0.04, puddleMask * 0.9);

    if (uHasReflection > 0.5 && uReflectionStrength > 0.001) {
      float distFade = 1.0 - smoothstep(35.0, 110.0, distance(wxz, uCamPos.xz));
      float ripple = 0.0;
      if (uRippleStrength > 0.001) {
        float t = uTime;
        ripple = (sin(wxz.x * 1.6 + t * 2.4) * sin(wxz.y * 1.3 + t * 2.0)
          + sin(wxz.x * 3.1 - t * 1.7) * sin(wxz.y * 2.7 + t * 1.3) * 0.6
          + sin((wxz.x + wxz.y) * 2.2 + t * 2.8) * 0.35)
          * 0.005 * uRippleStrength * mix(0.05, 1.0, puddleMask) * (0.5 + 0.5 * distFade);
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
      float reflMask = (1.0 - roughnessFactor) * uReflectionStrength * wet * distFade * boost
        * mix(0.28, 1.0, fresnel) * mix(0.75, 1.0, puddleMask);
      totalEmissiveRadiance += refl * reflMask;
    }
  }
}`;

function createReflectionTarget(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const ext = renderer.extensions;
  const halfFloatOk = renderer.capabilities.isWebGL2
    ? !!(ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'))
    : !!(ext.has('OES_texture_half_float') && ext.has('EXT_color_buffer_half_float'));
  const opts: THREE.RenderTargetOptions = {
    format: THREE.RGBAFormat,
    type: halfFloatOk ? THREE.HalfFloatType : THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  };
  let rt: THREE.WebGLRenderTarget;
  try { rt = new THREE.WebGLRenderTarget(2, 2, opts); }
  catch { rt = new THREE.WebGLRenderTarget(2, 2, { ...opts, type: THREE.UnsignedByteType }); }
  rt.texture.name = 'RoadReflection';
  return rt;
}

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
  if (!mat || mat.userData._roadReflectionPatched) return;
  mat.userData._roadReflectionPatched = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, activeRenderer) => {
    prev?.(shader, activeRenderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWorldPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAGMENT_COMMON_PATCH)
      .replace('#include <emissivemap_fragment>', FRAGMENT_EMISSIVE_PATCH);
  };
  mat.needsUpdate = true;
}

function applyObliqueClip(mirrorCamera: THREE.Camera): void {
  _clipPlane.set(_normal.set(0, 1, 0), -ROAD_Y).applyMatrix4(mirrorCamera.matrixWorldInverse);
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
  p[14] = _clipPlane.constant * scale - 1;
}

function syncMirrorCamera(camera: THREE.PerspectiveCamera, mirror: THREE.PerspectiveCamera, uniforms: ReflectionUniforms): void {
  camera.getWorldPosition(_pos);
  _pos.y = 2 * ROAD_Y - _pos.y;
  mirror.position.copy(_pos);

  camera.getWorldQuaternion(_q);
  camera.getWorldPosition(_target).add(_up.set(0, 0, -1).applyQuaternion(_q));
  _target.y = 2 * ROAD_Y - _target.y;
  _up.set(0, 1, 0).applyQuaternion(_q);
  _up.y = -_up.y;
  mirror.up.copy(_up);
  mirror.lookAt(_target);
  mirror.scale.copy(camera.scale);
  mirror.updateMatrixWorld();
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

  try { applyObliqueClip(mirror); } catch { /* fallback без oblique clip */ }
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  uniforms.uReflectionMatrix.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
}

const roadMats = (): THREE.Material[] => (G.roadWetMats?.length ? G.roadWetMats : G.M?.road ? [G.M.road] : []);
const getDraw = (): GraphicsSettings | null => (G.graphics ? effectiveGraphics(G.graphics, G.loadLevel ?? 1) : null);

export function initRoadReflection(): void {
  const { renderer, scene, camera } = G;
  if (!renderer || !scene || !camera) return;

  const mirrorCamera = camera.clone();
  mirrorCamera.layers.set(0);
  mirrorCamera.layers.enable(1);

  const rt = createReflectionTarget(renderer);
  const uniforms = createUniforms(rt.texture);

  let frame = 0;
  let lastW = 0;
  let lastH = 0;
  let lastScale = 0;
  let roadMeshes: THREE.Object3D[] = [];
  let roadMeshesKey = '';

  const ensurePatched = () => { for (const m of roadMats()) patchRoadMaterial(m, uniforms); };

  function resizeForQuality(draw: GraphicsSettings | null): void {
    const scale = draw?.preset === 'ultra' || draw?.reflectionEvery === 1 ? 0.75 : 0.5;
    const size = renderer.getDrawingBufferSize(_bufSize);
    const w = Math.max(2, Math.floor(size.x * scale));
    const h = Math.max(2, Math.floor(size.y * scale));
    if (w === lastW && h === lastH && scale === lastScale) return;
    lastW = w; lastH = h; lastScale = scale;
    rt.setSize(w, h);
    uniforms.uReflectionTexel.value.set(1 / w, 1 / h);
  }

  function setRoadVisible(visible: boolean): void {
    const chunks = G.roadChunks;
    const key = `${chunks ? `${chunks.stats.built}|${chunks.stats.decorBuilt}|${chunks.group.children.length}` : ''}|${scene.children.length}`;
    if (key !== roadMeshesKey) {
      roadMeshesKey = key;
      const mats = new Set<THREE.Material>(roadMats());
      if (G.M?.lineWhite) mats.add(G.M.lineWhite);
      if (G.M?.lineYellow) mats.add(G.M.lineYellow);
      roadMeshes = [];
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !Array.isArray(obj.material) && (mats.has(obj.material) || obj.material.userData?._rrRoadMark)) {
          roadMeshes.push(obj);
        }
      });
    }
    for (const obj of roadMeshes) {
      if (!visible) { obj.userData._rrVisSaved = obj.visible; obj.visible = false; }
      else if (obj.userData._rrVisSaved !== undefined) { obj.visible = Boolean(obj.userData._rrVisSaved); delete obj.userData._rrVisSaved; }
    }
  }

  function update(dt: number): void {
    const draw = getDraw();
    const wet = G.weather?.wet || 0;
    uniforms.uTime.value += dt || 0;
    uniforms.uWetness.value = wet;
    uniforms.uRippleStrength.value = Math.max(0, Math.min(1, (draw?.puddleRipple ?? 0) / 100));
    uniforms.uReflectionStrength.value = Math.max(0, Math.min(1, (draw?.reflectionStrength ?? 0) / 100));
    uniforms.uReflectionSharpness.value = draw?.reflectionEvery === 1 ? 0.25 : 0.1;
    camera.updateMatrixWorld();
    camera.getWorldPosition(uniforms.uCamPos.value);
    ensurePatched();

    const want = draw?.reflectionMode === 'pmrem' && !!draw.roadReflections && draw.postfx !== false
      && wet > 0.01 && uniforms.uReflectionStrength.value > 0.001;
    uniforms.uHasReflection.value = want ? 1 : 0;
    if (!want) return;

    frame++;
    resizeForQuality(draw);
    syncMirrorCamera(camera, mirrorCamera, uniforms);
    if (frame % Math.max(1, Math.min(3, Number(draw.reflectionEvery) || 2)) !== 0) return;

    const prevRT = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const rain = G.rainMesh;
    const rainVis = rain ? rain.visible : false;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    setRoadVisible(false);
    if (rain) rain.visible = false;

    renderer.setRenderTarget(rt);
    renderer.clear(true, true, true);
    renderer.render(scene, mirrorCamera);

    if (rain) rain.visible = rainVis;
    setRoadVisible(true);
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.xr.enabled = prevXr;
    renderer.setRenderTarget(prevRT);
  }

  G.updateRoadReflection = update;
  G.resizeRoadReflection = () => { lastW = 0; lastH = 0; resizeForQuality(getDraw()); };
  ensurePatched();
}
