/* =========================================================================
 * РЕНДЕР: ПЛАВНЫЙ ПЕРЕХОД МЕЖДУ PMREM-СНИМКАМИ
 * -------------------------------------------------------------------------
 * Сцена читает новый PMREM, а предыдущий остаётся доступен шейдеру на время
 * короткого смешивания. Дополнительный cubemap sample выполняется только
 * пока blend < 1; отдельного render pass и покадровой пересборки PMREM нет.
 * ========================================================================= */
import * as THREE from 'three';
import { ShaderChunk } from 'three';
import { G } from '../state.js';

const BLEND_DURATION_S = 2;
const previousEnvironment = { value: null as THREE.CubeTexture | null };
const blendAmount = { value: 1 };
let blendStartedAt = -Infinity;
let installed = false;

const SAMPLE_REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
  [
    'vec4 envMapColor = textureLod( envMap, envMapRotation * worldNormal, ENVMAP_MAX_LOD );',
    `vec4 envMapColor = textureLod( envMap, envMapRotation * worldNormal, ENVMAP_MAX_LOD );
			if ( uEnvMapBlend < 0.999 ) {
				vec4 previousEnvMapColor = textureLod( uEnvMapPrevious, envMapRotation * worldNormal, ENVMAP_MAX_LOD );
				envMapColor = mix( previousEnvMapColor, envMapColor, uEnvMapBlend );
			}`,
  ],
  [
    'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );',
    `vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );
			if ( uEnvMapBlend < 0.999 ) {
				vec4 previousEnvMapColor = textureLod( uEnvMapPrevious, envMapRotation * reflectVec, roughnessToMip( roughness ) );
				envMapColor = mix( previousEnvMapColor, envMapColor, uEnvMapBlend );
			}`,
  ],
  [
    'vec4 envMapColor = textureLod( envMap, envMapRotation * retroVec, roughnessToMip( roughness ) );',
    `vec4 envMapColor = textureLod( envMap, envMapRotation * retroVec, roughnessToMip( roughness ) );
				if ( uEnvMapBlend < 0.999 ) {
					vec4 previousEnvMapColor = textureLod( uEnvMapPrevious, envMapRotation * retroVec, roughnessToMip( roughness ) );
					envMapColor = mix( previousEnvMapColor, envMapColor, uEnvMapBlend );
				}`,
  ],
];

function blendedEnvironmentChunk(): string | null {
  let chunk = ShaderChunk.envmap_physical_pars_fragment;
  for (const [source, replacement] of SAMPLE_REPLACEMENTS) {
    if (!chunk.includes(source)) return null;
    chunk = chunk.replace(source, replacement);
  }
  const marker = '#ifdef USE_ENVMAP';
  if (!chunk.includes(marker)) return null;
  return chunk.replace(
    marker,
    `${marker}
	uniform samplerCube uEnvMapPrevious;
	uniform float uEnvMapBlend;`
  );
}

const environmentChunk = blendedEnvironmentChunk();

/** Один раз до warmAll: все PBR-материалы получают вариант с двумя PMREM-снимками. */
export function installEnvironmentBlend(): void {
  if (installed) return;
  installed = true;
  if (!environmentChunk) {
    console.warn('[Bajaj GO] IBL blend отключён: формат Three.js envmap shader изменился.');
    return;
  }

  const materials = new Set<THREE.MeshStandardMaterial>();
  G.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) {
      if (
        material instanceof THREE.MeshStandardMaterial &&
        material.envMap === null &&
        material.envMapIntensity > 0.5 &&
        (material.metalness > 0.08 || material.envMapIntensity > 1.05)
      ) {
        materials.add(material);
      }
    }
  });

  for (const material of materials) {
    const originalCompile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      originalCompile.call(material, shader, renderer);
      const include = '#include <envmap_physical_pars_fragment>';
      if (!shader.fragmentShader.includes(include)) return;
      shader.fragmentShader = shader.fragmentShader.replace(include, environmentChunk);
      shader.uniforms.uEnvMapPrevious = previousEnvironment;
      shader.uniforms.uEnvMapBlend = blendAmount;
    };
    const originalCacheKey = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${originalCacheKey()}|bajaj-ibl-pmrem-blend-v1`;
    material.needsUpdate = true;
  }
}

/** Вызывается только после успешной сборки нового PMREM. */
export function beginEnvironmentBlend(
  previous: THREE.CubeTexture | null,
  current: THREE.CubeTexture,
  now: number
): void {
  previousEnvironment.value = previous ?? current;
  blendStartedAt = now;
  blendAmount.value = previous ? 0 : 1;
}

/** Плавный переход обновляется из уже существующего paintEnvironment/flush. */
export function updateEnvironmentBlend(now: number): void {
  if (blendAmount.value >= 1) return;
  const t = Math.max(0, Math.min(1, (now - blendStartedAt) / BLEND_DURATION_S));
  blendAmount.value = t * t * (3 - 2 * t);
}

/** При выходе из PMREM-режима не оставляем незавершённый переход. */
export function finishEnvironmentBlend(current: THREE.CubeTexture | null): void {
  if (current) previousEnvironment.value = current;
  blendAmount.value = 1;
}
