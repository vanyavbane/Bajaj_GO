/* =========================================================================
 * РЕНДЕР: ПАЛИТРА СКЛЕЙКИ
 * -------------------------------------------------------------------------
 * mergeStatic({ palette }) склеивает детали разных материалов в один меш,
 * перенося цвет материала в вершины. У каждого вида поверхности — один
 * общий материал на всю игру (matte, gloss, metal, glow, lambert, lambertFlat).
 * ========================================================================= */
import * as THREE from 'three';

export type PaletteLook = 'matte' | 'gloss' | 'metal' | 'glow' | 'lambert' | 'lambertFlat';

const LOOK: Record<'matte' | 'gloss' | 'metal' | 'glow', { roughness: number; metalness: number }> = {
  matte: { roughness: 0.85, metalness: 0.05 },
  gloss: { roughness: 0.4, metalness: 0.25 },
  metal: { roughness: 0.3, metalness: 0.8 },
  glow: { roughness: 0.3, metalness: 0 },
};

/** Виды на MeshStandard — их palette: 'one' сводит в один «gloss». */
export const STANDARD_LOOKS = new Set<PaletteLook>(['matte', 'gloss', 'metal']);

/** Каналов свечения: материал → номер; яркости — в glowLevel. */
const MAX_GLOW = 32;
const glowSources: THREE.MeshStandardMaterial[] = [];
const glowLevel = { value: new Float32Array(MAX_GLOW) };

const materials = new Map<string, THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>();

const isGlowing = (mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial): boolean =>
  Boolean(mat.emissive && mat.emissive.getHex() !== 0);

/** Вид поверхности материала или null, если в палитру он не идёт. */
export function paletteLook(mat: THREE.Material, glow: boolean): PaletteLook | null {
  if (!mat || mat instanceof THREE.MeshPhysicalMaterial) return null;
  if (!(mat instanceof THREE.MeshStandardMaterial) && !(mat instanceof THREE.MeshLambertMaterial)) return null;
  if (
    mat.transparent ||
    mat.map ||
    mat.normalMap ||
    ('roughnessMap' in mat && mat.roughnessMap) ||
    ('metalnessMap' in mat && mat.metalnessMap) ||
    mat.alphaMap ||
    mat.emissiveMap
  ) {
    return null;
  }
  if (mat.vertexColors || mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
  if (mat.userData.tier || mat.userData.noPalette) return null;
  if (mat instanceof THREE.MeshLambertMaterial) {
    if (isGlowing(mat)) return null;
    return mat.flatShading ? 'lambertFlat' : 'lambert';
  }
  if (isGlowing(mat)) return glow && glowChannel(mat) >= 0 ? 'glow' : null;
  if (mat.metalness >= 0.5) return 'metal';
  if (mat.roughness >= 0.6) return 'matte';
  return 'gloss';
}

function glowChannel(mat: THREE.MeshStandardMaterial): number {
  let ch = glowSources.indexOf(mat);
  if (ch < 0 && glowSources.length < MAX_GLOW) {
    ch = glowSources.push(mat) - 1;
    glowLevel.value[ch] = mat.emissiveIntensity;
  }
  return ch;
}

/** Общий материал вида (и стороны). */
export function paletteMaterial(
  look: PaletteLook,
  side: THREE.Side
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  const key = `${look}|${side}`;
  let mat = materials.get(key);
  if (!mat) {
    if (look === 'lambert' || look === 'lambertFlat') {
      mat = new THREE.MeshLambertMaterial({ vertexColors: true, side, flatShading: look === 'lambertFlat' });
    } else {
      mat = new THREE.MeshStandardMaterial({ vertexColors: true, side, ...LOOK[look] });
      if (look === 'glow') patchGlow(mat);
    }
    mat.name = `palette:${look}`;
    materials.set(key, mat);
  }
  return mat;
}

function patchGlow(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.glowLevel = glowLevel;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 glowColor;
attribute float glowCh;
uniform float glowLevel[${MAX_GLOW}];
varying vec3 vGlow;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vGlow = glowColor * glowLevel[int(glowCh + 0.5)];`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vGlow;');
  };
  mat.customProgramCacheKey = () => 'palette-glow';
  let lastRender = -1;
  mat.onBeforeRender = (renderer) => {
    const n = renderer.info.render.frame;
    if (n === lastRender) return;
    lastRender = n;
    syncGlow();
  };
}

function fill(geo: THREE.BufferGeometry, name: string, values: readonly number[]): void {
  const n = geo.getAttribute('position').count;
  const size = values.length;
  const arr = new Float32Array(n * size);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < size; k++) arr[i * size + k] = values[k];
  }
  geo.setAttribute(name, new THREE.BufferAttribute(arr, size));
}

/** Цвет материала (и для glow — свечение и канал) в вершины геометрии. */
export function paintVertices(
  geo: THREE.BufferGeometry,
  mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial,
  look: PaletteLook
): void {
  const c = mat.color;
  fill(geo, 'color', [c.r, c.g, c.b]);
  if (look === 'glow' && mat instanceof THREE.MeshStandardMaterial) {
    const e = mat.emissive;
    fill(geo, 'glowColor', [e.r, e.g, e.b]);
    fill(geo, 'glowCh', [glowSources.indexOf(mat)]);
  }
}

/** Яркость исходных светящихся материалов → склеенные огни. */
function syncGlow(): void {
  for (let i = 0; i < glowSources.length; i++) glowLevel.value[i] = glowSources[i].emissiveIntensity;
}
