import * as THREE from 'three';
import { initClouds } from './clouds.js';
import { G } from './state.js';
import { glowTex } from './scene.js';

export let sunLight: THREE.DirectionalLight;

export let sunBody: THREE.Group;

export let skyDome: THREE.Mesh;

export let skyDomeMat: THREE.ShaderMaterial;

export let moonBody: THREE.Group;

export let lampLights: THREE.PointLight[];

export let hemiLight: THREE.HemisphereLight;

/** Пул фонарей рассчитан на МКАД: шесть ближайших источников, вне его бюджет урезается настройками графики. */
export const MAX_ACTIVE_LAMPS = 6;

/** Уровень ночной подсветки (0 — день, 1 — ночь или тоннель; пишет lighting.ts). */
export let nightGlowLevel = 0;

export function setNightGlowLevel(value: number): void {
  nightGlowLevel = value;
}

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
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos - cameraPosition).y;
        vec3 col = mix(botColor, midColor, smoothstep(-0.05, 0.22, h));
        col = mix(col, topColor, smoothstep(0.22, 0.78, h));
        // Дорога растворяется в тумане, поэтому кромка неба — тот же цвет.
        float reach = clamp(fogDensity / 0.0024, 0.65, 2.4);
        float haze = 1.0 - smoothstep(-0.03, 0.14 * reach, h);
        col = mix(col, fogColor, haze);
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
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xffe57f });
  sunBody.add(new THREE.Mesh(new THREE.BoxGeometry(16, 16, 16), sunMat));
  sunBody.add(new THREE.Mesh(new THREE.BoxGeometry(20, 12, 12), sunMat));
  sunBody.add(new THREE.Mesh(new THREE.BoxGeometry(12, 20, 12), sunMat));
  const sunGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, color: 0xffca28, transparent: true, blending: THREE.AdditiveBlending })
  );
  sunGlow.scale.set(74, 74, 1);
  sunBody.add(sunGlow);
  celestialGroup.add(sunBody);

  moonBody = new THREE.Group();
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xdbeeff });
  moonBody.add(new THREE.Mesh(new THREE.BoxGeometry(13, 13, 13), moonMat));
  const moonGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, color: 0x80d8ff, transparent: true, blending: THREE.AdditiveBlending })
  );
  moonGlow.scale.set(52, 52, 1);
  moonBody.add(moonGlow);
  celestialGroup.add(moonBody);

  initClouds();

  lampLights = [];
  for (let i = 0; i < MAX_ACTIVE_LAMPS; i++) {
    const pl = new THREE.PointLight(0xffb74d, 0, 28, 1.7);
    G.scene.add(pl);
    lampLights.push(pl);
  }
}
