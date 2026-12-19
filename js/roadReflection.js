import * as THREE from 'three';
import { G } from './state.js';
import { effectiveGraphics } from './engine/graphics/quality.js';

/* =========================================================================
 * ПЛАНАРНЫЕ ОТРАЖЕНИЯ МОКРОЙ ДОРОГИ (без ray tracing)
 * -------------------------------------------------------------------------
 * Зеркальная камера рендерит сцену в RT (half-res), дорога сэмплирует его в
 * onBeforeCompile с искажением рябью и маской луж. Планарное отражение
 * включается только на High/Ultra (по пресету/настройке); на Low/Medium
 * остаётся PBR-wetness из weather.js. Сила/рябь/частота берутся из graphics.
 * ========================================================================= */

const ROAD_Y = 0.02; // плоскость отражения (чуть выше дороги, чтобы избежать z-fight артефактов)
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _up = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _target = new THREE.Vector3();
const _bufSize = new THREE.Vector2();
const _clipQ = new THREE.Vector4();
const _clipC = new THREE.Vector3();
const _clipPlane = new THREE.Plane();

export function initRoadReflection() {
  const renderer = G.renderer;
  const scene = G.scene;
  const camera = G.camera;
  if (!renderer || !scene || !camera) return;

  const mirrorCamera = camera.clone();
  mirrorCamera.layers.mask = camera.layers.mask;
  // HalfFloat нужен только для ярких источников; если расширение недоступно —
  // обычный RGBA8 (старые мобильные GPU всё равно получают мокрую дорогу).
  const ext = renderer.extensions;
  const halfFloatOk = renderer.capabilities.isWebGL2
    ? !!(ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'))
    : !!(ext.has('OES_texture_half_float') && ext.has('EXT_color_buffer_half_float'));
  const rtOptions = {
    format: THREE.RGBAFormat,
    type: halfFloatOk ? THREE.HalfFloatType : THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter
  };
  let rt;
  try {
    rt = new THREE.WebGLRenderTarget(2, 2, rtOptions);
  } catch {
    rtOptions.type = THREE.UnsignedByteType;
    rt = new THREE.WebGLRenderTarget(2, 2, rtOptions);
  }
  rt.texture.name = 'RoadReflection';

  let frame = 0;
  let lastW = 0;
  let lastH = 0;
  let lastScale = 0;
  let enabledApplied = false;

  // Общие uniform'ы для всех road-материалов (road + ramp).
  const uniforms = {
    uReflectionTex: { value: rt.texture },
    uReflectionMatrix: { value: new THREE.Matrix4() },
    uReflectionStrength: { value: 0.0 },
    uWetness: { value: 0.0 },
    uRippleStrength: { value: 0.0 },
    uTime: { value: 0.0 },
    uHasReflection: { value: 0.0 },
    uCamPos: { value: new THREE.Vector3() },
    uReflectionTexel: { value: new THREE.Vector2(0.5, 0.5) },
    uReflectionSharpness: { value: 0.0 }
  };
  G.roadReflection = { rt, uniforms, camera: mirrorCamera, enabled: false };

  function roadMats() {
    const mats = (G.roadWetMats && G.roadWetMats.length) ? G.roadWetMats : (G.M && G.M.road ? [G.M.road] : []);
    return mats;
  }

  function patchMaterial(mat) {
    if (!mat || mat.userData._roadReflectionPatched) return;
    mat.userData._roadReflectionPatched = true;
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader) => {
      if (prev) prev(shader);
      shader.uniforms.uReflectionTex = uniforms.uReflectionTex;
      shader.uniforms.uReflectionMatrix = uniforms.uReflectionMatrix;
      shader.uniforms.uReflectionStrength = uniforms.uReflectionStrength;
      shader.uniforms.uWetness = uniforms.uWetness;
      shader.uniforms.uRippleStrength = uniforms.uRippleStrength;
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uHasReflection = uniforms.uHasReflection;
      shader.uniforms.uCamPos = uniforms.uCamPos;
      shader.uniforms.uReflectionTexel = uniforms.uReflectionTexel;
      shader.uniforms.uReflectionSharpness = uniforms.uReflectionSharpness;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
         varying vec3 vRoadWorldPos;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uReflectionTex;
         uniform mat4 uReflectionMatrix;
         uniform float uReflectionStrength;
         uniform float uWetness;
         uniform float uRippleStrength;
         uniform float uTime;
         uniform float uHasReflection;
         uniform vec3 uCamPos;
         uniform vec2 uReflectionTexel;
         uniform float uReflectionSharpness;
         varying vec3 vRoadWorldPos;

         float rr_hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453123); }
         float rr_noise(vec2 p){
           vec2 i=floor(p); vec2 f=fract(p);
           float a=rr_hash(i); float b=rr_hash(i+vec2(1.0,0.0));
           float c=rr_hash(i+vec2(0.0,1.0)); float d=rr_hash(i+vec2(1.0,1.0));
           vec2 u=f*f*(3.0-2.0*f);
           return mix(a,b,u.x)+(c-a)*u.y*(1.0-u.x)+(d-b)*u.x*u.y;
         }`
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          float wet = clamp(uWetness, 0.0, 1.0);
          if (wet > 0.001) {
            vec2 wxz = vRoadWorldPos.xz;
            // Процедурная маска луж (world-space, стабильна по сегментам).
            float puddle = rr_noise(wxz * 0.045);
            puddle += rr_noise(wxz * 0.12 + 7.3) * 0.5;
            puddle = puddle / 1.5;
            float puddleMask = smoothstep(0.38, 0.68, puddle) * wet;
            // Глобальное затемнение/roughness уже делает weather.js (base wetness).
            // Здесь только локальная вариация луж: лужа чуть темнее и заметно глаже.
            diffuseColor.rgb *= mix(1.0, 0.88, puddleMask);
            roughnessFactor = mix(roughnessFactor, 0.04, puddleMask * 0.9);

            if (uHasReflection > 0.5 && uReflectionStrength > 0.001) {
              float dist = distance(vRoadWorldPos.xz, uCamPos.xz);
              // Дальше отражаем без резкого обрыва: фары/фонари видны по всей дороге.
              float distFade = 1.0 - smoothstep(35.0, 110.0, dist);
              // Рябь только в лужах: сухой участок асфальта даёт чёткое зеркало.
              float ripple = 0.0;
              if (uRippleStrength > 0.001) {
                float t = uTime;
                ripple += sin(wxz.x * 1.6 + t * 2.4) * sin(wxz.y * 1.3 + t * 2.0);
                ripple += sin(wxz.x * 3.1 - t * 1.7) * sin(wxz.y * 2.7 + t * 1.3) * 0.6;
                ripple += sin((wxz.x + wxz.y) * 2.2 + t * 2.8) * 0.35;
                ripple *= 0.005 * uRippleStrength * mix(0.05, 1.0, puddleMask) * (0.5 + 0.5 * distFade);
              }
              vec4 rcp = uReflectionMatrix * vec4(vRoadWorldPos, 1.0);
              vec2 ruv = (rcp.xy / max(0.0001, rcp.w)) * 0.5 + 0.5;
              ruv += vec2(ripple, ripple * 0.7);
              ruv = clamp(ruv, 0.002, 0.998);

              // RT половинного разрешения добираем лёгким unsharp mask:
              // 5 выборок только там, где reflection реально включён.
              vec3 refl = texture2D(uReflectionTex, ruv).rgb;
              if (uReflectionSharpness > 0.001) {
                vec2 tx = uReflectionTexel;
                vec3 blur = texture2D(uReflectionTex, ruv + vec2(tx.x, 0.0)).rgb;
                blur += texture2D(uReflectionTex, ruv - vec2(tx.x, 0.0)).rgb;
                blur += texture2D(uReflectionTex, ruv + vec2(0.0, tx.y)).rgb;
                blur += texture2D(uReflectionTex, ruv - vec2(0.0, tx.y)).rgb;
                blur *= 0.25;
                refl = clamp(refl + (refl - blur) * uReflectionSharpness, 0.0, 4.0);
              }

              // RT ночью почти чёрный: добираем процедурным градиентом неба
              // (без текстур/HDRI), чтобы мокрый асфальт читался как зеркало.
              vec3 viewDir = normalize(vRoadWorldPos - uCamPos);
              vec3 reflDir = reflect(viewDir, vec3(0.0, 1.0, 0.0));
              float skyT = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
              // Тёмный fill: даёт зеркальность, но не выбеливает ночную дорогу.
              vec3 skyRefl = mix(vec3(0.02, 0.028, 0.04), vec3(0.09, 0.12, 0.16), skyT);
              skyRefl *= mix(0.55, 0.38, uWetness);

              // Fresnel: на скользящем угле (1-е лицо / даль) отражение сильнее,
              // сверху (3-е лицо) слабее — иначе дорога белеет.
              float NdotV = max(dot(vec3(0.0, 1.0, 0.0), -viewDir), 0.0);
              float fresnel = pow(1.0 - NdotV, 2.0);

              // Усиление ярких источников (фары/неон/мигалки) без выжигания.
              float rawLuma = dot(refl, vec3(0.2126, 0.7152, 0.0722));
              float boost = 1.0 + pow(clamp(rawLuma, 0.0, 1.0), 0.5) * 1.25
                + smoothstep(0.35, 0.9, rawLuma) * 1.8;
              // Тёмные участки RT подсвечиваем небом, яркие оставляем как есть.
              refl = refl * 1.25 + skyRefl * (1.0 - smoothstep(0.0, 0.28, rawLuma));
              float reflMask = (1.0 - roughnessFactor) * uReflectionStrength * wet * distFade * boost;
              reflMask *= mix(0.28, 1.0, fresnel);
              reflMask *= mix(0.75, 1.0, puddleMask);
              totalEmissiveRadiance += refl * reflMask;
            }
          }
        }`
      );
    };
    mat.needsUpdate = true;
  }

  function ensurePatched() {
    for (const m of roadMats()) patchMaterial(m);
  }

  function resizeForQuality(draw) {
    const scale = (draw.preset === 'ultra' || draw.reflectionEvery === 1) ? 0.75 : 0.5;
    const size = renderer.getDrawingBufferSize(_bufSize);
    const w = Math.max(2, Math.floor(size.x * scale));
    const h = Math.max(2, Math.floor(size.y * scale));
    if (w === lastW && h === lastH && scale === lastScale) return;
    lastW = w; lastH = h; lastScale = scale;
    rt.setSize(w, h);
    uniforms.uReflectionTexel.value.set(1 / w, 1 / h);
  }

  function updateReflectionMatrix() {
    // Матрица проекции * вид зеркальной камеры для проекции в шейдере.
    // Важно: вызывать ПОСЛЕ oblique clip, иначе он будет перезаписан.
    uniforms.uReflectionMatrix.value.multiplyMatrices(mirrorCamera.projectionMatrix, mirrorCamera.matrixWorldInverse);
  }

  function applyObliqueClip() {
    // Oblique near clip plane в пространстве зеркальной камеры.
    _normal.set(0, 1, 0);
    // плоскость в world space: y = ROAD_Y => normal(0,1,0), constant -ROAD_Y
    _clipPlane.set(_normal, -ROAD_Y);
    _clipPlane.applyMatrix4(mirrorCamera.matrixWorldInverse);

    const proj = mirrorCamera.projectionMatrix;
    _clipQ.set(
      (Math.sign(_clipPlane.normal.x) + proj.elements[8]) / proj.elements[0],
      (Math.sign(_clipPlane.normal.y) + proj.elements[9]) / proj.elements[5],
      -1.0,
      (1.0 + proj.elements[10]) / proj.elements[14]
    );

    // Calculate the scaled plane vector
    _clipC.copy(_clipPlane.normal);
    const ndotq = _clipC.x * _clipQ.x + _clipC.y * _clipQ.y + _clipC.z * _clipQ.z + _clipPlane.constant * _clipQ.w;
    if (Math.abs(ndotq) < 1e-6) return;
    const scale = 2.0 / ndotq;
    _clipC.multiplyScalar(scale);
    // Replace the third row of the projection matrix
    proj.elements[2] = _clipC.x;
    proj.elements[6] = _clipC.y;
    proj.elements[10] = _clipC.z + 1.0;
    proj.elements[14] = _clipPlane.constant * scale - 1.0;
  }

  /*
   * Меши дороги и разметки, которые прячем на время зеркального прохода.
   * Раньше каждый проход дважды обходил всю сцену (тысячи мешей) с поиском
   * материала в массиве. Теперь список собирается один раз и пересобирается
   * только когда сменился состав сцены (счётчики roadChunks.stats и число
   * детей сцены), а не каждый кадр.
   */
  /** @type {THREE.Object3D[]} */
  let roadMeshes = [];
  let roadMeshesKey = '';

  function collectRoadMeshes() {
    const chunks = G.roadChunks;
    // Состав сцены: куски дорог пересобираются, развязки и мосты приходят и уходят.
    const key = `${chunks ? `${chunks.stats.built}|${chunks.stats.decorBuilt}|${chunks.group.children.length}` : ''}|${scene.children.length}`;
    if (key === roadMeshesKey) return roadMeshes;
    roadMeshesKey = key;
    const mats = new Set(roadMats());
    const M = G.M;
    if (M && M.lineWhite) mats.add(M.lineWhite);
    if (M && M.lineYellow) mats.add(M.lineYellow);
    const list = [];
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.material || Array.isArray(obj.material)) return;
      if (mats.has(obj.material) || (obj.material.userData && obj.material.userData._rrRoadMark)) list.push(obj);
    });
    roadMeshes = list;
    return list;
  }

  function setRoadVisible(visible) {
    // Прячем дорогу и разметку: иначе в зеркальном RT остаются «плавающие»
    // полосы, которые мерцают на дороге.
    for (const obj of collectRoadMeshes()) {
      if (!visible) {
        obj.userData._rrVisSaved = obj.visible;
        obj.visible = false;
      } else if (obj.userData._rrVisSaved !== undefined) {
        obj.visible = obj.userData._rrVisSaved;
        delete obj.userData._rrVisSaved;
      }
    }
  }

  function update(dt) {
    const draw = G.graphics ? effectiveGraphics(G.graphics, G.loadLevel ?? 1) : {};
    const wet = G.weather ? (G.weather.wet || 0) : 0;
    uniforms.uTime.value += dt || 0;
    uniforms.uWetness.value = wet;
    uniforms.uRippleStrength.value = Math.max(0, Math.min(1, (draw.puddleRipple ?? 0) / 100));
    uniforms.uReflectionStrength.value = Math.max(0, Math.min(1, (draw.reflectionStrength ?? 0) / 100));
    // Лёгкая резкость только для Ultra/full-rate; агрессивный unsharp даёт мерцание.
    uniforms.uReflectionSharpness.value = draw.reflectionEvery === 1 ? 0.25 : 0.1;
    camera.updateMatrixWorld();
    camera.getWorldPosition(_pos);
    uniforms.uCamPos.value.copy(_pos);

    ensurePatched();

    // Зеркальная камера — только для High/Ultra (PMREM в пресетах); на
    // Low/Medium остаётся PBR-wetness из weather.js.
    const planarTier = draw.reflectionMode === 'pmrem';
    const want = planarTier && !!draw.roadReflections && (draw.postfx !== false)
      && wet > 0.01 && uniforms.uReflectionStrength.value > 0.001;
    uniforms.uHasReflection.value = want ? 1.0 : 0.0;
    if (!want) {
      if (enabledApplied) { enabledApplied = false; }
      return;
    }
    enabledApplied = true;

    frame++;
    const every = Math.max(1, Math.min(3, Number(draw.reflectionEvery) || 2));

    resizeForQuality(draw);

    // Зеркальная камера: отражаем позицию и ориентацию относительно y=ROAD_Y.
    // Важно: world-позиция, а не local (в кокпите камера — child riderPivot).
    camera.getWorldPosition(_pos);
    const camWorldY = _pos.y;
    _pos.y = 2 * ROAD_Y - camWorldY;
    mirrorCamera.position.copy(_pos);

    // Отражаем направление взгляда и up (иначе отражение перевернётся).
    camera.getWorldQuaternion(_q);
    camera.getWorldPosition(_target);
    const targetOffset = _up.set(0, 0, -1).applyQuaternion(_q);
    _target.add(targetOffset);
    _target.y = 2 * ROAD_Y - _target.y;
    _up.set(0, 1, 0).applyQuaternion(_q);
    _up.y = -_up.y;
    mirrorCamera.up.copy(_up);
    mirrorCamera.lookAt(_target);
    mirrorCamera.scale.copy(camera.scale);
    mirrorCamera.updateMatrixWorld();
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    mirrorCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

    mirrorCamera.layers.mask = camera.layers.mask;
    // В зеркале видны и мир, и байк с фарами (слой 1) — иначе на дороге
    // остаются только чужие блики и нет отражения собственного света.
    mirrorCamera.layers.set(0);
    mirrorCamera.layers.enable(1);

    // Oblique clip plane чтобы не рендерить под дорогой.
    try { applyObliqueClip(); } catch { /* fallback: без oblique clip */ }

    mirrorCamera.projectionMatrixInverse.copy(mirrorCamera.projectionMatrix).invert();
    updateReflectionMatrix();

    // Матрицу обновляем каждый кадр, рендер RT можно пропускать по настройке.
    // Так отражение не "плывёт" при движении камеры.
    if (frame % every !== 0) return;

    const prevRT = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;

    setRoadVisible(false);
    // Скрываем дождевые капли в отражении (мелочь, но дешевле).
    const rainMesh = G.rainMesh;
    const rainWasVisible = rainMesh ? rainMesh.visible : false;
    if (rainMesh) rainMesh.visible = false;

    renderer.setRenderTarget(rt);
    renderer.clear(true, true, true);
    renderer.render(scene, mirrorCamera);

    if (rainMesh) rainMesh.visible = rainWasVisible;
    setRoadVisible(true);

    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.xr.enabled = prevXr;
    renderer.setRenderTarget(prevRT);
  }

  G.updateRoadReflection = update;
  G.resizeRoadReflection = () => { lastW = 0; lastH = 0; resizeForQuality(G.graphics ? effectiveGraphics(G.graphics, G.loadLevel ?? 1) : {}); };

  // Патчим материалы сразу, если они уже есть.
  ensurePatched();
}
