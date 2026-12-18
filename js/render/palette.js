/* =========================================================================
 * РЕНДЕР: ПАЛИТРА СКЛЕЙКИ
 * -------------------------------------------------------------------------
 * mergeStatic({ palette }) склеивает детали разных материалов в один меш,
 * перенося цвет материала в вершины. Детали группируются по виду поверхности,
 * у каждого вида — один общий материал на всю игру:
 *   matte — резина, пластик, шины (шероховатые, неметалл);
 *   gloss — краска, диски, глянцевый пластик;
 *   metal — хром, металл;
 *   glow  — светящееся (фары, габариты, стопы), только с { glow: true };
 *   lambert, lambertFlat — MeshLambert (деревья, листва): гладкое и плоское
 *           затенение отдельно.
 *
 * glow: цвет свечения тоже в вершинах, а яркость — по каналу. Каждый исходный
 * светящийся материал получает канал; перед отрисовкой (onBeforeRender
 * материала, раз на проход) его emissiveIntensity копируется в uniform. Поэтому
 * lighting.js по-прежнему гасит и зажигает исходные материалы, а склеенные огни
 * следуют за ними — в любом проходе: кадр, зеркало дороги, превью.
 * Условие для glow: свечение одинаково у всех деталей этого материала — меш
 * отдельно никто не прячет и цвет свечения на ходу не меняет.
 *
 * Не попадают: прозрачные, с текстурой, не MeshStandard, материалы яруса
 * (render/materialTier.js), со своим onBeforeCompile.
 * ========================================================================= */
import * as THREE from 'three';

const LOOK = {
  matte: { roughness: 0.85, metalness: 0.05 },
  gloss: { roughness: 0.4, metalness: 0.25 },
  metal: { roughness: 0.3, metalness: 0.8 },
  glow: { roughness: 0.3, metalness: 0 },
  lambert: null,
  lambertFlat: null,
};
/** Виды на MeshStandard — их palette: 'one' сводит в один «gloss». */
export const STANDARD_LOOKS = new Set(['matte', 'gloss', 'metal']);

/** Каналов свечения: материал → номер; яркости — в glowLevel. */
const MAX_GLOW = 32;
const glowSources = [];
const glowLevel = { value: new Float32Array(MAX_GLOW) };

/** @type {Map<string, THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>} */
const materials = new Map();

const isGlowing = (mat) => !!(mat.emissive && mat.emissive.getHex() !== 0);

/**
 * Вид поверхности материала или null, если в палитру он не идёт.
 * @param {THREE.Material} mat
 * @param {boolean} glow разрешено ли склеивать светящееся
 * @returns {'matte' | 'gloss' | 'metal' | 'glow' | 'lambert' | 'lambertFlat' | null}
 */
export function paletteLook(mat, glow) {
  if (!mat || mat.isMeshPhysicalMaterial) return null;
  if (!mat.isMeshStandardMaterial && !mat.isMeshLambertMaterial) return null;
  if (mat.transparent || mat.map || mat.normalMap || mat.roughnessMap || mat.metalnessMap || mat.alphaMap || mat.emissiveMap) return null;
  if (mat.vertexColors || mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
  if (mat.userData && mat.userData.tier) return null;
  if (mat.isMeshLambertMaterial) {
    if (isGlowing(mat)) return null;
    return mat.flatShading ? 'lambertFlat' : 'lambert';
  }
  if (isGlowing(mat)) return glow && glowChannel(mat) >= 0 ? 'glow' : null;
  if (mat.metalness >= 0.5) return 'metal';
  if (mat.roughness >= 0.6) return 'matte';
  return 'gloss';
}

function glowChannel(mat) {
  let ch = glowSources.indexOf(mat);
  if (ch < 0 && glowSources.length < MAX_GLOW) {
    ch = glowSources.push(mat) - 1;
    glowLevel.value[ch] = mat.emissiveIntensity;
  }
  return ch;
}

/** Общий материал вида (и стороны). */
export function paletteMaterial(look, side) {
  const key = look + '|' + side;
  let mat = materials.get(key);
  if (!mat) {
    mat = look === 'lambert' || look === 'lambertFlat'
      ? new THREE.MeshLambertMaterial({ vertexColors: true, side, flatShading: look === 'lambertFlat' })
      : new THREE.MeshStandardMaterial({ vertexColors: true, side, ...LOOK[look] });
    mat.name = 'palette:' + look;
    if (look === 'glow') patchGlow(mat);
    materials.set(key, mat);
  }
  return mat;
}

function patchGlow(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.glowLevel = glowLevel;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 glowColor;
attribute float glowCh;
uniform float glowLevel[${MAX_GLOW}];
varying vec3 vGlow;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vGlow = glowColor * glowLevel[int(glowCh + 0.5)];`);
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

function fill(geo, name, values) {
  const n = geo.getAttribute('position').count;
  const size = values.length;
  const arr = new Float32Array(n * size);
  for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) arr[i * size + k] = values[k];
  geo.setAttribute(name, new THREE.BufferAttribute(arr, size));
}

/** Цвет материала (и для glow — свечение и канал) в вершины геометрии. */
export function paintVertices(geo, mat, look) {
  const c = mat.color;
  fill(geo, 'color', [c.r, c.g, c.b]);
  if (look === 'glow') {
    const e = mat.emissive;
    fill(geo, 'glowColor', [e.r, e.g, e.b]);
    fill(geo, 'glowCh', [glowSources.indexOf(mat)]);
  }
}

/** Яркость исходных светящихся материалов → склеенные огни. */
function syncGlow() {
  for (let i = 0; i < glowSources.length; i++) glowLevel.value[i] = glowSources[i].emissiveIntensity;
}
