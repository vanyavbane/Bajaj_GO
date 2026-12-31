import * as THREE from 'three';
import { initClouds } from './clouds.js';
import { smoothstep } from '../engine/math.js';
import { G } from '../state.js';
import { glowTex } from '../scene.js';

export let sunLight: THREE.DirectionalLight;

export let sunBody: THREE.Group;

export let skyDome: THREE.Mesh;

export let skyDomeMat: THREE.ShaderMaterial;

export let moonBody: THREE.Group;

export let lampLights: THREE.PointLight[];

export let hemiLight: THREE.HemisphereLight;

/** Пул фонарей уличного освещения (совпадает с верхним пределом lamps в quality.ts). */
export const MAX_ACTIVE_LAMPS = 25;

/** Уровень ночной подсветки (0 — день, 1 — ночь или тоннель; пишет lighting.ts). */
export let nightGlowLevel = 0;

export function setNightGlowLevel(value: number): void {
  nightGlowLevel = value;
}

/* Внутренние ссылки на визуальные части светил и общий буфер направления:
 * updateSkyVisuals только правит цвета, ореолы и униформы купола, не пересоздавая объекты. */
let sunMat: THREE.MeshBasicMaterial;
let sunGlowMat: THREE.SpriteMaterial;
let sunGlowSprite: THREE.Sprite;
let moonGlowMat: THREE.SpriteMaterial;
const sunDir = new THREE.Vector3();
const sunWarm = new THREE.Color(0xff8f42);
const sunBright = new THREE.Color(0xffe57f);

export function initSky(): void {
  /* =========================================================================
   * 4. НЕБО, КУПОЛ, ОБЪЁМНЫЕ VOXEL-ОБЛАКА, СОЛНЦЕ/ЛУНА И ОСВЕЩЕНИЕ
   * ========================================================================= */
  skyDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x121a30) },
      midColor: { value: new THREE.Color(0x1e2a44) },
      botColor: { value: new THREE.Color(0x2c3a58) },
      fogColor: { value: new THREE.Color(0x1b2740) },
      fogDensity: { value: 0.0024 },
      // Ночной слой: 0 — днём, 1 — глубокая ночь; мерцание звёзд через uTime.
      uStars: { value: 0 },
      uTime: { value: 0 },
      // Направление на солнце от центра купола (нормализовано) и ореол вокруг низкого солнца.
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunHalo: { value: 0 },
      uHaloColor: { value: new THREE.Color(0xffe57f) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 botColor;
      uniform vec3 fogColor;
      uniform float fogDensity;
      uniform float uStars;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uSunHalo;
      uniform vec3 uHaloColor;
      varying vec3 vWorldPos;

      float hash13(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 dir = normalize(vWorldPos - cameraPosition);
        float h = dir.y;
        // Плавный градиент зенит -> горизонт; цвета состояний суток приходят из палитр.
        vec3 col = mix(botColor, midColor, smoothstep(-0.05, 0.22, h));
        col = mix(col, topColor, smoothstep(0.22, 0.78, h));
        // Тёплый ореол вокруг солнца: выражен, когда солнце низко (закат, рассвет).
        float sd = max(dot(dir, uSunDir), 0.0);
        float halo = (pow(sd, 14.0) * 0.5 + pow(sd, 120.0) * 0.9) * uSunHalo;
        // Процедурные звёзды: редкая сетка ячеек направлений, у каждой свой
        // фаза и скорость мерцания; к горизонту гаснут, днём отключены совсем.
        if (uStars > 0.001) {
          vec3 sp = dir * 30.0;
          vec3 cell = floor(sp);
          float h1 = hash13(cell);
          if (h1 > 0.962) {
            vec3 f = fract(sp) - 0.5;
            vec2 jit = vec2(hash13(cell + 7.13), hash13(cell + 23.71)) - 0.5;
            float d = length(f - vec3(jit, 0.0) * 0.6);
            float tw = 0.62 + 0.38 * sin(uTime * (2.0 + 5.0 * h1) + h1 * 61.0);
            col += vec3(0.85, 0.9, 1.0) * smoothstep(0.16, 0.0, d) * tw * uStars
                   * smoothstep(0.02, 0.18, h) * 0.9;
          }
        }
        // Дорога растворяется в тумане, поэтому кромка неба — тот же цвет.
        float reach = clamp(fogDensity / 0.0024, 0.65, 2.4);
        float haze = 1.0 - smoothstep(-0.03, 0.14 * reach, h);
        col = mix(col, fogColor, haze);
        // Ореол поверх дымки: у горизонта он заметнее всего (закат, рассвет),
        // сквозь туман пробивается наполовину, а не гаснет совсем.
        col += uHaloColor * halo * (1.0 - 0.6 * haze);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  skyDome = new THREE.Mesh(new THREE.SphereGeometry(490, 24, 16), skyDomeMat);
  G.scene.add(skyDome);

  G.scene.fog = new THREE.FogExp2(0x1b2740, 0.0024);

  hemiLight = new THREE.HemisphereLight(0x5a6a86, 0x141a26, 0.3);
  G.scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0x9aabc4, 0.4);
  sunLight.castShadow = true;
  sunLight.shadow.bias = -0.00018;
  sunLight.shadow.normalBias = 0.05;
  G.scene.add(sunLight);
  G.scene.add(sunLight.target);

  const celestialGroup = new THREE.Group();
  G.scene.add(celestialGroup);

  sunBody = new THREE.Group();
  sunMat = new THREE.MeshBasicMaterial({ color: 0xffe57f });
  sunBody.add(new THREE.Mesh(new THREE.BoxGeometry(16, 16, 16), sunMat));
  sunBody.add(new THREE.Mesh(new THREE.BoxGeometry(20, 12, 12), sunMat));
  sunBody.add(new THREE.Mesh(new THREE.BoxGeometry(12, 20, 12), sunMat));
  sunGlowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffca28,
    transparent: true,
    blending: THREE.AdditiveBlending,
  });
  sunGlowSprite = new THREE.Sprite(sunGlowMat);
  sunGlowSprite.scale.set(74, 74, 1);
  sunBody.add(sunGlowSprite);
  celestialGroup.add(sunBody);

  moonBody = new THREE.Group();
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xdbeeff });
  moonBody.add(new THREE.Mesh(new THREE.BoxGeometry(13, 13, 13), moonMat));
  moonGlowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x80d8ff,
    transparent: true,
    blending: THREE.AdditiveBlending,
  });
  const moonGlow = new THREE.Sprite(moonGlowMat);
  moonGlow.scale.set(52, 52, 1);
  moonBody.add(moonGlow);
  celestialGroup.add(moonBody);

  initClouds();

  lampLights = [];
  for (let i = 0; i < MAX_ACTIVE_LAMPS; i++) {
    const pl = new THREE.PointLight(0xffb74d, 0, 28, 1.7);
    // Активное число источников задаёт applyGraphics() (до прогрева шейдеров),
    // чтобы не гонять лишние итерации PointLight в каждом фрагментном шейдере.
    pl.visible = false;
    G.scene.add(pl);
    lampLights.push(pl);
  }
}

/**
 * Обновление униформ купола и визуала светил под текущее состояние суток.
 * Вызывается из updateAtmosphereAndTimeOfDay после moveSunAndMoon — отдельного
 * цикла нет. glow — сглаженный уровень палитры (0 — день, 1 — ночь): звёзды
 * проявляются только в глубокую ночь, ореол раздувается, пока солнце низко
 * (закат/рассвет), у зенита гаснет. Цвет ореола берётся у sunLight — палитра
 * состояний уже раскрашивает его в paintLight, ничего дублировать не нужно.
 */
export function updateSkyVisuals(glow: number): void {
  const u = skyDomeMat.uniforms;
  u.uTime.value = performance.now() * 0.001;
  // Направление на солнце от центра купола; купол каждый кадр следует за фокусом.
  sunDir.set(sunBody.position.x - skyDome.position.x, sunBody.position.y, sunBody.position.z - skyDome.position.z);
  if (sunDir.lengthSq() < 1e-6) sunDir.set(0, 1, 0);
  else sunDir.normalize();
  const elev = sunDir.y;
  // Низкое солнце у горизонта: сильнее всего на закате/рассвете, у зенита нет.
  const lowSun = smoothstep(-0.28, 0, elev) * (1 - smoothstep(0.28, 0.6, elev));
  u.uSunDir.value.copy(sunDir);
  u.uSunHalo.value = lowSun;
  u.uHaloColor.value.copy(sunLight.color);
  const stars = smoothstep(0.62, 0.95, glow);
  u.uStars.value = stars;

  // Диск солнца: у горизонта тёплый, в зените бело-жёлтый; ореол растёт при посадке.
  sunMat.color.lerpColors(sunWarm, sunBright, smoothstep(-0.05, 0.45, elev));
  sunGlowSprite.scale.setScalar(74 + 52 * lowSun);
  sunGlowMat.opacity = 0.45 + 0.55 * lowSun;

  // Луна: холодное свечение проявляется вместе со звёздами.
  moonGlowMat.opacity = 0.2 + 0.8 * stars;
}
