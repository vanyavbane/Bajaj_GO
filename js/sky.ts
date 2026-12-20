import * as THREE from 'three';
import { initClouds } from './clouds.js';
import { G } from './state.js';

export function initSky(): void {
  /* =========================================================================
   * 4. НЕБО, КУПОЛ, ОБЪЁМНЫЕ VOXEL-ОБЛАКА, СОЛНЦЕ/ЛУНА И ОСВЕЩЕНИЕ
   * ========================================================================= */
  G.skyDomeMat = new THREE.ShaderMaterial({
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
  G.skyDome = new THREE.Mesh(new THREE.SphereGeometry(490, 24, 16), G.skyDomeMat);
  G.scene.add(G.skyDome);

  G.scene.fog = new THREE.FogExp2(0x1b2740, 0.0024);

  G.hemiLight = new THREE.HemisphereLight(0x5a6a86, 0x141a26, 0.30);
  G.scene.add(G.hemiLight);

  G.sunLight = new THREE.DirectionalLight(0x9aabc4, 0.40);
  G.sunLight.castShadow = true;
  G.sunLight.shadow.bias = -0.00018;
  G.sunLight.shadow.normalBias = 0.05;
  G.scene.add(G.sunLight);
  G.scene.add(G.sunLight.target);

  const celestialGroup = new THREE.Group();
  G.scene.add(celestialGroup);

  G.sunBody = new THREE.Group();
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xffe57f });
  G.sunBody.add(new THREE.Mesh(new THREE.BoxGeometry(16, 16, 16), sunMat));
  G.sunBody.add(new THREE.Mesh(new THREE.BoxGeometry(20, 12, 12), sunMat));
  G.sunBody.add(new THREE.Mesh(new THREE.BoxGeometry(12, 20, 12), sunMat));
  const sunGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: G.glowTex, color: 0xffca28, transparent: true, blending: THREE.AdditiveBlending })
  );
  sunGlow.scale.set(74, 74, 1);
  G.sunBody.add(sunGlow);
  celestialGroup.add(G.sunBody);

  G.moonBody = new THREE.Group();
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xdbeeff });
  G.moonBody.add(new THREE.Mesh(new THREE.BoxGeometry(13, 13, 13), moonMat));
  const moonGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: G.glowTex, color: 0x80d8ff, transparent: true, blending: THREE.AdditiveBlending })
  );
  moonGlow.scale.set(52, 52, 1);
  G.moonBody.add(moonGlow);
  celestialGroup.add(G.moonBody);

  initClouds();

  // Пул фонарей рассчитан на МКАД: шесть ближайших источников, вне его
  // бюджет урезается настройками графики до 4.
  G.MAX_ACTIVE_LAMPS = 6;
  G.lampLights = [];
  for (let i = 0; i < G.MAX_ACTIVE_LAMPS; i++) {
    const pl = new THREE.PointLight(0xffb74d, 0, 28, 1.7);
    G.scene.add(pl);
    G.lampLights.push(pl);
  }
}
