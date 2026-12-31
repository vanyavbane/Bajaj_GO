/* =========================================================================
 * РЕНДЕР: ОБЪЁМНЫЕ ПУЧКИ ФАР
 * -------------------------------------------------------------------------
 * Лёгкая геометрическая аппроксимация светового объёма: веер прозрачных
 * радиальных плоскостей с мягким затуханием. Не добавляет SpotLight,
 * fullscreen pass или обход сцены; максимум два меша игрока.
 * ========================================================================= */
import * as THREE from 'three';
import { loadLevel } from './graphicsState.js';
import { G } from '../state.js';

const BEAM_HALF_ANGLE = 0.18;
const RADIAL_SLICES = 20;
const LENGTH_SEGMENTS = 8;
const FORWARD = new THREE.Vector3(0, 0, -1);
const direction = new THREE.Vector3();

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vBeamUv;
  void main() {
    vBeamUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vBeamUv;

  void main() {
    float radialFade = 1.0 - smoothstep(0.42, 1.0, vBeamUv.x);
    float startFade = smoothstep(0.0, 0.06, vBeamUv.y);
    float endFade = 1.0 - smoothstep(0.82, 1.0, vBeamUv.y);
    float alpha = radialFade * startFade * endFade * uIntensity * 0.016;
    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createBeamGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const radiusAtEnd = Math.tan(BEAM_HALF_ANGLE);

  // Радиальные плоскости вместе заполняют конус; UV.x — от оси к краю,
  // UV.y — от фары к дальнему концу. Всё собрано в один draw call на фару.
  for (let slice = 0; slice < RADIAL_SLICES; slice++) {
    const angle = ((slice + 0.5) / RADIAL_SLICES) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    for (let step = 0; step < LENGTH_SEGMENTS; step++) {
      const z0 = step / LENGTH_SEGMENTS;
      const z1 = (step + 1) / LENGTH_SEGMENTS;
      const r0 = radiusAtEnd * z0;
      const r1 = radiusAtEnd * z1;
      const base = positions.length / 3;
      positions.push(0, 0, -z0, dx * r0, dy * r0, -z0, 0, 0, -z1, dx * r1, dy * r1, -z1);
      uvs.push(0, z0, 1, z0, 0, z1, 1, z1);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

const beamMeshes: THREE.Mesh[] = [];
const beamLights: THREE.SpotLight[] = [];
const beamMaterials: THREE.ShaderMaterial[] = [];

/** Создаётся один раз рядом с фарами игрока; геометрия не пересобирается в заезде. */
export function initVolumetricBeams(root: THREE.Group, lights: THREE.SpotLight[]): void {
  if (beamMeshes.length) return;
  const geometry = createBeamGeometry();
  beamLights.push(...lights);

  for (let i = 0; i < lights.length; i++) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xfff0cf) },
        uIntensity: { value: 0 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'PlayerVolumetricHeadlightBeam';
    mesh.visible = false;
    mesh.frustumCulled = true;
    mesh.renderOrder = 2;
    root.add(mesh);
    beamMeshes.push(mesh);
    beamMaterials.push(material);
  }
}

/** Вызывается после настройки SpotLight в updateFrameLighting. */
export function updateVolumetricBeams(nightGlow: number, wetLevel: number, cloudLevel: number): void {
  if (!beamMeshes.length) return;

  const enabled = G.graphics.preset !== 'low' && G.graphics.postfx && loadLevel > 0;
  const maxBeams = !enabled ? 0 : loadLevel < 1 || G.graphics.preset === 'medium' ? 1 : 2;
  const wet = THREE.MathUtils.clamp(wetLevel, 0, 1);
  const cloud = THREE.MathUtils.clamp(cloudLevel, 0, 1);
  const night = THREE.MathUtils.clamp(nightGlow, 0, 1);
  const scattering = 0.08 + wet * 0.45 + cloud * 0.22 + night * 0.25;

  const combinePair =
    maxBeams === 1 &&
    beamLights.length > 1 &&
    beamLights[0].visible &&
    beamLights[1].visible &&
    beamLights[0].intensity > 0.05 &&
    beamLights[1].intensity > 0.05;

  for (let i = 0; i < beamMeshes.length; i++) {
    const mesh = beamMeshes[i];
    const light = beamLights[i];
    const material = beamMaterials[i];
    const combined = i === 0 && combinePair;
    const active = i < maxBeams && (combined || (light.visible && light.intensity > 0.05));
    mesh.visible = active;
    if (!active) continue;

    let beamIntensity = light.intensity;
    if (combined) {
      const other = beamLights[1];
      mesh.position.copy(light.position).add(other.position).multiplyScalar(0.5);
      direction.copy(light.target.position).add(other.target.position).multiplyScalar(0.5).sub(mesh.position);
      material.uniforms.uColor.value.copy(light.color).lerp(other.color, 0.5);
      beamIntensity = Math.max(light.intensity, other.intensity);
    } else {
      mesh.position.copy(light.position);
      direction.copy(light.target.position).sub(light.position);
      material.uniforms.uColor.value.copy(light.color);
    }

    if (direction.lengthSq() < 1e-8) {
      mesh.visible = false;
      continue;
    }
    direction.normalize();
    mesh.quaternion.setFromUnitVectors(FORWARD, direction);
    const distance = Math.max(12, Math.min(140, light.distance || 90));
    const coneScale = Math.tan(light.angle) / Math.tan(BEAM_HALF_ANGLE);
    mesh.scale.set(distance * coneScale, distance * coneScale, distance);
    material.uniforms.uIntensity.value =
      THREE.MathUtils.clamp(beamIntensity / 4.8, 0, 1.25) * scattering * (loadLevel < 1 ? 0.7 : 1);
  }
}
